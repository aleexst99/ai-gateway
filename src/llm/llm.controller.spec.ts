import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import type { AgentEvent } from './agent-event.js';
import { LlmController } from './llm.controller.js';
import type { LlmService } from './llm.service.js';

class FakeResponse extends EventEmitter {
  body = '';
  setHeader = vi.fn();
  flushHeaders = vi.fn();
  write = vi.fn((chunk: string) => (this.body += chunk));
  end = vi.fn();
}

describe('LlmController', () => {
  let res: FakeResponse;
  let signal: AbortSignal | undefined;

  function stream(agent: () => AsyncGenerator<AgentEvent>): Promise<void> {
    const service = {
      runAgentStream: (
        _messages: unknown,
        _system: unknown,
        received: AbortSignal,
      ) => {
        signal = received;
        return agent();
      },
    } as unknown as LlmService;
    const body = { messages: [{ role: 'user' as const, content: 'hola' }] };
    return new LlmController(service).agentStream(
      body,
      res as unknown as Response,
    );
  }

  beforeEach(() => {
    res = new FakeResponse();
    signal = undefined;
  });

  it('escribe cada evento en formato SSE y cierra la respuesta', async () => {
    await stream(async function* () {
      yield { type: 'text_delta', text: 'Hola' };
      yield { type: 'done' };
    });

    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/event-stream',
    );
    expect(res.body).toBe(
      'data: {"type":"text_delta","text":"Hola"}\n\ndata: {"type":"done"}\n\n',
    );
    expect(res.end).toHaveBeenCalledOnce();
  });

  it('envía los fallos como evento, porque las cabeceras ya han salido', async () => {
    await stream(async function* () {
      yield { type: 'text_delta', text: 'Ho' };
      throw new Error('sin saldo');
    });

    expect(res.body).toContain(
      'data: {"type":"error","message":"sin saldo"}\n\n',
    );
    expect(res.end).toHaveBeenCalledOnce();
  });

  it('cancela el agente si el cliente se desconecta, sin escribir nada más', async () => {
    await stream(async function* () {
      yield { type: 'text_delta', text: 'Ho' };
      res.emit('close');
      throw new Error('aborted');
    });

    expect(signal?.aborted).toBe(true);
    expect(res.body).not.toContain('error');
    expect(res.end).toHaveBeenCalledOnce();
  });
});

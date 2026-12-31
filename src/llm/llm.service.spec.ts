import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import type Anthropic from '@anthropic-ai/sdk';
import type { AgentEvent } from './agent-event.js';
import { LlmService } from './llm.service.js';

// Cliente de Anthropic falso: los tests no salen a internet ni gastan tokens
const { streamMock } = vi.hoisted(() => ({ streamMock: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { stream: streamMock };
  },
}));

type FakeReply = Pick<Anthropic.Message, 'stop_reason'> & {
  content: unknown[];
  text?: string[];
};

/** Imita lo que devuelve client.messages.stream(): eventos y mensaje final. */
function reply({ text = [], ...message }: FakeReply) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const chunk of text) {
        yield {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: chunk },
        };
      }
    },
    finalMessage: () => Promise.resolve(message),
  };
}

const askForRxjs = (id = 'tool-1') =>
  reply({
    stop_reason: 'tool_use',
    content: [
      {
        type: 'tool_use',
        id,
        name: 'get_npm_package',
        input: { name: 'rxjs' },
      },
    ],
  });

describe('LlmService', () => {
  let service: LlmService;
  const fetchMock = vi.fn();
  // history es un array que el servicio sigue modificando: guardamos una copia por llamada
  let sentMessages: Anthropic.MessageParam[][];

  const queue = (...replies: ReturnType<typeof reply>[]) => {
    for (const next of replies) {
      streamMock.mockImplementationOnce(
        (body: { messages: Anthropic.MessageParam[] }) => {
          sentMessages.push([...body.messages]);
          return next;
        },
      );
    }
  };

  async function run(signal?: AbortSignal): Promise<AgentEvent[]> {
    const events: AgentEvent[] = [];
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: 'hola' },
    ];
    for await (const event of service.runAgentStream(
      messages,
      'system',
      signal,
    ))
      events.push(event);
    return events;
  }

  beforeEach(async () => {
    sentMessages = [];
    streamMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);

    const module = await Test.createTestingModule({
      providers: [
        LlmService,
        { provide: ConfigService, useValue: { getOrThrow: () => 'test-key' } },
      ],
    }).compile();
    service = module.get(LlmService);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('emite cada trozo de texto y termina con done', async () => {
    queue(reply({ stop_reason: 'end_turn', content: [], text: ['Ho', 'la'] }));

    expect(await run()).toEqual([
      { type: 'text_delta', text: 'Ho' },
      { type: 'text_delta', text: 'la' },
      { type: 'done' },
    ]);
  });

  it('ejecuta la herramienta y le devuelve el resultado a Claude', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        name: 'rxjs',
        version: '7.8.2',
        description: 'Reactive',
        extra: 'no se envía',
      }),
    );
    queue(
      askForRxjs(),
      reply({ stop_reason: 'end_turn', content: [], text: ['7.8.2'] }),
    );

    expect((await run()).map((e) => e.type)).toEqual([
      'tool_start',
      'tool_end',
      'text_delta',
      'done',
    ]);

    const [, assistant, toolResult] = sentMessages[1];
    expect(assistant.role).toBe('assistant');
    expect(toolResult).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'tool-1',
          content: JSON.stringify({
            name: 'rxjs',
            version: '7.8.2',
            description: 'Reactive',
          }),
        },
      ],
    });
  });

  it('sigue la conversación si una herramienta falla', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    queue(askForRxjs(), reply({ stop_reason: 'end_turn', content: [] }));

    const events = await run();

    expect(events).toContainEqual({
      type: 'tool_end',
      id: 'tool-1',
      name: 'get_npm_package',
      isError: true,
    });
    expect(events.at(-1)).toEqual({ type: 'done' });
    expect(sentMessages[1][2].content).toEqual([
      expect.objectContaining({ tool_use_id: 'tool-1', is_error: true }),
    ]);
  });

  it('se detiene tras 5 iteraciones para limitar el coste', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ name: 'rxjs' })),
    );
    queue(...Array.from({ length: 6 }, (_, i) => askForRxjs(`tool-${i}`)));

    const events = await run();

    expect(streamMock).toHaveBeenCalledTimes(5);
    expect(events.at(-1)?.type).toBe('error');
  });

  it('avisa si la respuesta se corta por longitud', async () => {
    queue(
      reply({ stop_reason: 'max_tokens', content: [], text: ['a medias'] }),
    );

    expect((await run()).map((e) => e.type)).toEqual(['text_delta', 'error']);
  });

  it('pasa la señal de cancelación a Claude', async () => {
    const { signal } = new AbortController();
    queue(reply({ stop_reason: 'end_turn', content: [] }));

    await run(signal);

    expect(streamMock).toHaveBeenCalledWith(expect.anything(), { signal });
  });
});

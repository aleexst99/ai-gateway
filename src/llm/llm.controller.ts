import { Body, Controller, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { LlmService } from './llm.service.js';
import { ChatRequestDto } from './dto/chat-request.dto.js';
import { AccessCodeGuard } from '../auth/access-code.guard.js';

// Todas las rutas de /llm exigen el código de acceso
@UseGuards(AccessCodeGuard)
@Controller('llm')
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  @Post('agent/stream')
  @HttpCode(200)
  async agentStream(
    @Body() body: ChatRequestDto,
    @Res() res: Response,
  ) {
    // Cabeceras SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    // Pide a los proxies (Nginx, el de Render…) que no acumulen la respuesta:
    // sin esto, el texto puede llegar de golpe al final en lugar de en streaming
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // [1] Un AbortController propio para poder cancelar el agente
    const controller = new AbortController();

    // [2] Si el cliente se desconecta, cancelamos
    res.on('close', () => {
      controller.abort();
    });

    try {
      // [3] Recorremos los eventos del agente
      for await (const event of this.llmService.runAgentStream(
        body.messages,
        body.system,
        controller.signal,
      )) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      // [4] Solo avisamos si el cliente sigue ahí
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
      }
    } finally {
      res.end();
    }
  }
}

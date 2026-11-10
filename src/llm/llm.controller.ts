import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { LlmService } from './llm.service.js';
import { ChatRequestDto } from './dto/chat-request.dto.js';
import { searchRepositories } from './tools/github.tools.js';

@Controller('llm')
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  @Get('test')
  test() {
    return this.llmService.complete('Write a haiku about the ocean.');
  }
  @Get('tools-test')
  toolsTest(@Query('q') q: string) {
    return searchRepositories({ query: q, language: 'TypeScript' });
  }

  @Post('chat/stream')
  @HttpCode(200)
  async chatStream(
    @Body() body: ChatRequestDto,
    @Res() res: Response,
  ) {
    // 1. Cabeceras SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const stream = this.llmService.stream(body.messages, body.system);

    // 2. Si el cliente se desconecta, dejamos de generar (y de pagar)
    res.on('close', () => {
      console.log('Cliente desconectado: abortando stream');
      stream.abort();
    });

    try {
      // 3. Reenviamos cada evento en formato SSE
      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      // Si falla a mitad, avisamos al cliente con un evento de error
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.write(`data: ${JSON.stringify({ type: 'error', error: { message } })}\n\n`);
    } finally {
      // 4. Cerramos la respuesta pase lo que pase
      res.end();
    }
  }
}
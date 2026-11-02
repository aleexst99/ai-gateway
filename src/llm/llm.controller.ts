import { Controller, Get } from '@nestjs/common';
import { LlmService } from './llm.service.js';

@Controller('llm')
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  @Get('test')
  test() {
    return this.llmService.complete('Write a haiku about the ocean.');
  }
}
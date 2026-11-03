import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

@Injectable()
export class LlmService {
  private readonly client: Anthropic;

  constructor(private readonly configService: ConfigService) {
    this.client = new Anthropic({
      apiKey: this.configService.getOrThrow<string>('ANTHROPIC_API_KEY'),
    });
  }

  async complete(prompt: string): Promise<string> {
    const response = await this.client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    console.log('stop_reason:', response.stop_reason, 'usage:', response.usage);

    return response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
  }

  stream(messages: Anthropic.MessageParam[], system?: string) {
    return this.client.messages.stream({
      model: 'claude-haiku-5-5',
      max_tokens: 1024,
      system,
      messages,
    });
  }
}
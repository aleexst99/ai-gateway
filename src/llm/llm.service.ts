import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { searchRepositories, searchRepositoriesTool, getNpmPackage, getNpmPackageTool } from './tools/github.tools.js';


@Injectable()
export class LlmService {
  private readonly client: Anthropic;
  private readonly tools: Anthropic.Tool[] = [searchRepositoriesTool, getNpmPackageTool];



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


  private async executeTool(name: string, input: unknown): Promise<string> {
    switch (name) {
      case 'search_repositories':
        return searchRepositories(input as { query: string; language?: string });

      case 'get_npm_package':
        return getNpmPackage(input as { name: string });
      default:
        throw new Error(`Herramienta desconocida: ${name}`);
    }
  }

  async runAgent(prompt: string): Promise<string> {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: prompt }];
    const MAX_ITERATIONS = 5;

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const response = await this.client.messages.create({
        model: 'claude-haiku-5-5',
        max_tokens: 2048,
        tools: this.tools,
        messages,
      });

      console.log(`[agente] vuelta ${i + 1}: stop_reason=${response.stop_reason}`);

      // 1. La respuesta de Claude entra en el historial, entera
      messages.push({ role: 'assistant', content: response.content });

      // 2. Si no pide herramientas, ha terminado
      if (response.stop_reason !== 'tool_use') {
        return response.content
          .filter((block): block is Anthropic.TextBlock => block.type === 'text')
          .map((block) => block.text)
          .join('');
      }

      // 3. Ejecuta cada herramienta que ha pedido
      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;

        console.log(`[agente] ejecuta ${block.name}`, block.input);

        try {
          const result = await this.executeTool(block.name, block.input);
          toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: result });
        } catch (error) {
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: String(error),
            is_error: true,
          });
        }
      }

      // 4. Los resultados vuelven a Claude como mensaje del usuario
      messages.push({ role: 'user', content: toolResults });
    }

    return 'El agente ha alcanzado el límite de iteraciones sin terminar.';
  }
}
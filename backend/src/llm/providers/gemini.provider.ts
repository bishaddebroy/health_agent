import { GoogleGenerativeAI, Content, Part, FunctionDeclaration, Tool as GeminiTool } from '@google/generative-ai';
import {
  LLMProvider,
  Message,
  LLMConfig,
  Tool,
  StreamEvent,
} from '../types';

export class GeminiProvider implements LLMProvider {
  name = 'gemini';
  private client: GoogleGenerativeAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenerativeAI(apiKey);
  }

  private convertMessages(messages: Message[]): { systemInstruction?: string; contents: Content[] } {
    let systemInstruction: string | undefined;
    const contents: Content[] = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        systemInstruction = msg.content;
      } else {
        contents.push({
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: msg.content }],
        });
      }
    }

    return { systemInstruction, contents };
  }

  private convertTools(tools: Tool[]): GeminiTool[] {
    const functionDeclarations: FunctionDeclaration[] = tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters as unknown as FunctionDeclaration['parameters'],
    }));

    return [{ functionDeclarations }];
  }

  async streamChat(
    messages: Message[],
    config: LLMConfig,
    tools: Tool[] = [],
    onEvent: (event: StreamEvent) => void
  ): Promise<void> {
    const { systemInstruction, contents } = this.convertMessages(messages);

    const modelConfig: Parameters<GoogleGenerativeAI['getGenerativeModel']>[0] = {
      model: config.model || 'gemini-2.0-flash',
      systemInstruction,
    };

    const model = this.client.getGenerativeModel(modelConfig);

    const generationConfig = {
      temperature: config.temperature ?? 0.7,
      maxOutputTokens: config.maxOutputTokens ?? 4096,
    };

    try {
      // If thinking is enabled, emit simulated thinking tokens first
      if (config.thinkingEnabled) {
        onEvent({
          type: 'thinking',
          data: { content: 'Analyzing the request...' },
        });
      }

      const chatSession = model.startChat({
        generationConfig,
        history: contents.slice(0, -1),
        tools: tools.length > 0 ? this.convertTools(tools) : undefined,
      });

      const lastMessage = contents[contents.length - 1];
      const userMessage = lastMessage?.parts.map((p: Part) => ('text' in p ? p.text : '')).join('') || '';

      const result = await chatSession.sendMessageStream(userMessage);

      for await (const chunk of result.stream) {
        const candidate = chunk.candidates?.[0];
        
        if (!candidate) continue;

        for (const part of candidate.content?.parts || []) {
          // Handle text content
          if ('text' in part && part.text) {
            onEvent({
              type: 'text',
              data: { content: part.text },
            });
          }

          // Handle function calls
          if ('functionCall' in part && part.functionCall) {
            const toolCallId = `call_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            
            onEvent({
              type: 'tool_call',
              data: {
                toolName: part.functionCall.name,
                toolCallId,
                arguments: part.functionCall.args as Record<string, unknown>,
                status: 'started',
              },
            });
          }
        }
      }

      // Get final response for usage info
      const response = await result.response;
      const usage = response.usageMetadata;

      onEvent({
        type: 'done',
        data: {
          finishReason: 'stop',
          usage: usage ? {
            inputTokens: usage.promptTokenCount,
            outputTokens: usage.candidatesTokenCount,
          } : undefined,
        },
      });

    } catch (error) {
      onEvent({
        type: 'error',
        data: {
          message: error instanceof Error ? error.message : 'Unknown error occurred',
          code: 'GEMINI_ERROR',
        },
      });
    }
  }
}


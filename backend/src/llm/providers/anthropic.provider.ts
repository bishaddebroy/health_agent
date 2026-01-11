import Anthropic from '@anthropic-ai/sdk';
import type { RawMessageStreamEvent } from '@anthropic-ai/sdk/resources';
import {
  LLMProvider,
  Message,
  LLMConfig,
  Tool,
  StreamEvent,
} from '../types';

/**
 * Anthropic Provider - Full Implementation with Extended Thinking
 * 
 * Supports:
 * - Streaming text responses
 * - Extended thinking (reasoning tokens streamed separately)
 * - Tool/function calling with streaming
 */
export class AnthropicProvider implements LLMProvider {
  name = 'anthropic';
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  private convertMessages(messages: Message[]): { system?: string; messages: Anthropic.MessageParam[] } {
    let system: string | undefined;
    const anthropicMessages: Anthropic.MessageParam[] = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        system = msg.content;
      } else {
        anthropicMessages.push({
          role: msg.role as 'user' | 'assistant',
          content: msg.content,
        });
      }
    }

    return { system, messages: anthropicMessages };
  }

  private convertTools(tools: Tool[]): Anthropic.Tool[] {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters as Anthropic.Tool['input_schema'],
    }));
  }

  async streamChat(
    messages: Message[],
    config: LLMConfig,
    tools: Tool[] = [],
    onEvent: (event: StreamEvent) => void
  ): Promise<void> {
    const { system, messages: anthropicMessages } = this.convertMessages(messages);

    // Determine model - use claude-sonnet-4-20250514 for extended thinking support
    const model = config.model || 'claude-sonnet-4-20250514';
    
    // Check if this model supports extended thinking
    const supportsThinking = model.includes('claude-sonnet-4') || model.includes('claude-3-7');

    try {
      // Build request parameters
      const requestParams: Anthropic.MessageCreateParams = {
        model,
        max_tokens: config.maxOutputTokens ?? 8192,
        messages: anthropicMessages,
        stream: true,
      };

      // Add system message if present
      if (system) {
        requestParams.system = system;
      }

      // Add tools if present
      if (tools.length > 0) {
        requestParams.tools = this.convertTools(tools);
      }

      // Add temperature (not compatible with extended thinking)
      if (!config.thinkingEnabled && config.temperature !== undefined) {
        requestParams.temperature = config.temperature;
      }

      // Add extended thinking if enabled and supported
      // Note: max_tokens must be greater than thinking.budget_tokens
      if (config.thinkingEnabled && supportsThinking) {
        requestParams.max_tokens = 16000; // Increase max_tokens for thinking
        (requestParams as Anthropic.MessageCreateParams & { thinking?: { type: string; budget_tokens: number } }).thinking = {
          type: 'enabled',
          budget_tokens: 8000,
        };
      }

      // Create streaming message using raw stream for full control
      const stream = await this.client.messages.create({
        ...requestParams,
        stream: true,
      });

      let currentToolCallId: string | null = null;
      let currentToolName: string | null = null;
      let currentToolInput = '';
      let inputTokens = 0;
      let outputTokens = 0;

      // Process stream events
      for await (const event of stream as AsyncIterable<RawMessageStreamEvent>) {
        switch (event.type) {
          case 'message_start':
            if (event.message.usage) {
              inputTokens = event.message.usage.input_tokens;
            }
            break;

          case 'content_block_start':
            if (event.content_block.type === 'thinking') {
              // Thinking block started - content will come in deltas
            } else if (event.content_block.type === 'tool_use') {
              currentToolCallId = event.content_block.id;
              currentToolName = event.content_block.name;
              currentToolInput = '';
              
              onEvent({
                type: 'tool_call',
                data: {
                  toolName: event.content_block.name,
                  toolCallId: event.content_block.id,
                  arguments: {},
                  status: 'started',
                },
              });
            }
            break;

          case 'content_block_delta':
            if (event.delta.type === 'thinking_delta') {
              onEvent({
                type: 'thinking',
                data: { content: event.delta.thinking },
              });
            } else if (event.delta.type === 'text_delta') {
              onEvent({
                type: 'text',
                data: { content: event.delta.text },
              });
            } else if (event.delta.type === 'input_json_delta') {
              currentToolInput += event.delta.partial_json;
            }
            break;

          case 'content_block_stop':
            // If we were building a tool call, emit it as completed
            if (currentToolCallId && currentToolName) {
              try {
                const args = currentToolInput ? JSON.parse(currentToolInput) : {};
                onEvent({
                  type: 'tool_call',
                  data: {
                    toolName: currentToolName,
                    toolCallId: currentToolCallId,
                    arguments: args,
                    status: 'completed',
                  },
                });
              } catch {
                // JSON parse error, emit with empty args
                onEvent({
                  type: 'tool_call',
                  data: {
                    toolName: currentToolName,
                    toolCallId: currentToolCallId,
                    arguments: {},
                    status: 'completed',
                  },
                });
              }
              currentToolCallId = null;
              currentToolName = null;
              currentToolInput = '';
            }
            break;

          case 'message_delta':
            if (event.usage) {
              outputTokens = event.usage.output_tokens;
            }
            break;

          case 'message_stop':
            // Stream complete
            break;
        }
      }

      // Emit done event with usage
      onEvent({
        type: 'done',
        data: {
          finishReason: 'stop',
          usage: {
            inputTokens,
            outputTokens,
          },
        },
      });

    } catch (error) {
      onEvent({
        type: 'error',
        data: {
          message: error instanceof Error ? error.message : 'Unknown error occurred',
          code: 'ANTHROPIC_ERROR',
        },
      });
    }
  }
}

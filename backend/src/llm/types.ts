// Unified LLM Library Types

export type MessageRole = 'system' | 'user' | 'assistant';

export interface Message {
  role: MessageRole;
  content: string;
}

export interface LLMConfig {
  model: string;
  temperature?: number;
  maxOutputTokens?: number;
  thinkingEnabled?: boolean;
}

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

// Stream event types
export type StreamEventType = 'text' | 'thinking' | 'tool_call' | 'tool_result' | 'error' | 'done';

export interface StreamEvent {
  type: StreamEventType;
  data: TextEvent | ThinkingEvent | ToolCallEvent | ToolResultEvent | ErrorEvent | DoneEvent;
}

export interface TextEvent {
  content: string;
}

export interface ThinkingEvent {
  content: string;
}

export interface ToolCallEvent {
  toolName: string;
  toolCallId: string;
  arguments: Record<string, unknown>;
  status: 'started' | 'in_progress' | 'completed';
}

export interface ToolResultEvent {
  toolCallId: string;
  result: unknown;
}

export interface ErrorEvent {
  message: string;
  code?: string;
}

export interface DoneEvent {
  finishReason: 'stop' | 'max_tokens' | 'tool_use' | 'error';
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

// Provider interface
export interface LLMProvider {
  name: string;
  streamChat(
    messages: Message[],
    config: LLMConfig,
    tools: Tool[],
    onEvent: (event: StreamEvent) => void
  ): Promise<void>;
}

// Supported providers
export type ProviderName = 'gemini' | 'openai' | 'anthropic';

export interface ProviderConfig {
  provider: ProviderName;
  apiKey: string;
}


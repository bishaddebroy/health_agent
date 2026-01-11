// API Types
export interface Chat {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  created_at: string;
}

export interface Document {
  id: string;
  chat_id?: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

// Stream event types
export type StreamEventType = 'text' | 'thinking' | 'tool_call' | 'tool_result' | 'error' | 'done';

export interface StreamEvent {
  type: StreamEventType;
  data: unknown;
}

export interface TextEventData {
  content: string;
}

export interface ThinkingEventData {
  content: string;
}

export interface ToolCallEventData {
  toolName: string;
  toolCallId: string;
  arguments: Record<string, unknown>;
  status: 'started' | 'in_progress' | 'completed';
}

export interface ToolResultEventData {
  toolCallId: string;
  result: Document;
}

export interface ErrorEventData {
  message: string;
  code?: string;
}

export interface DoneEventData {
  finishReason: 'stop' | 'max_tokens' | 'tool_use' | 'error';
}

// UI State
export interface StreamingState {
  isStreaming: boolean;
  text: string;
  thinking: string;
  toolCalls: ToolCallEventData[];
  currentDocument?: Document;
}


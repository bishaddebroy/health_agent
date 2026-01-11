export interface Chat {
  id: string;
  title: string;
  created_at: Date;
  updated_at: Date;
}

export interface ChatMessage {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  created_at: Date;
}

export interface Document {
  id: string;
  chat_id?: string;
  title: string;
  content: string;
  created_at: Date;
  updated_at: Date;
}

export interface SendMessageDto {
  chatId?: string;
  content: string;
  provider?: 'gemini' | 'openai' | 'anthropic';
  model?: string;
  temperature?: number;
  thinkingEnabled?: boolean;
}


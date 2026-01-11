import type { Chat, ChatMessage, Document, StreamEvent } from './types';

const API_BASE = '/api';

// Chat API
export async function getChats(): Promise<Chat[]> {
  const res = await fetch(`${API_BASE}/chats`);
  return res.json();
}

export async function createChat(title?: string): Promise<Chat> {
  const res = await fetch(`${API_BASE}/chats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  return res.json();
}

export async function getChat(id: string): Promise<Chat> {
  const res = await fetch(`${API_BASE}/chats/${id}`);
  return res.json();
}

export async function deleteChat(id: string): Promise<void> {
  await fetch(`${API_BASE}/chats/${id}`, { method: 'DELETE' });
}

export async function getMessages(chatId: string): Promise<ChatMessage[]> {
  const res = await fetch(`${API_BASE}/chats/${chatId}/messages`);
  return res.json();
}

export async function getDocuments(chatId: string): Promise<Document[]> {
  const res = await fetch(`${API_BASE}/chats/${chatId}/documents`);
  return res.json();
}

export async function getDocument(id: string): Promise<Document> {
  const res = await fetch(`${API_BASE}/documents/${id}`);
  return res.json();
}

// Get available providers
export async function getProviders(): Promise<{ providers: string[]; default: string }> {
  const res = await fetch(`${API_BASE}/providers`);
  return res.json();
}

// Streaming chat
export async function* streamChat(
  chatId: string,
  content: string,
  options?: {
    provider?: 'gemini' | 'openai' | 'anthropic';
    model?: string;
    temperature?: number;
    thinkingEnabled?: boolean;
  }
): AsyncGenerator<StreamEvent> {
  const res = await fetch(`${API_BASE}/chats/${chatId}/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content,
      ...options,
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP error: ${res.status}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6).trim();
        if (data === '[DONE]') return;
        
        try {
          const event: StreamEvent = JSON.parse(data);
          yield event;
        } catch {
          // Skip invalid JSON
        }
      }
    }
  }
}


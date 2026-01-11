import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { LLMService, Message, Tool, StreamEvent, LLMConfig, ProviderName } from '../llm';
import { Chat, ChatMessage, Document } from './types';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class ChatService {
  // Document tools available to the LLM
  private readonly documentTools: Tool[] = [
    {
      name: 'createDocument',
      description: 'Create a new document with the specified title and content. Use this when the user asks to create, write, or generate a document, report, article, or any written content.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'The title of the document',
          },
          content: {
            type: 'string',
            description: 'The content of the document in markdown format',
          },
        },
        required: ['title', 'content'],
      },
    },
    {
      name: 'updateDocument',
      description: 'Update an existing document by appending or modifying its content. Use this when the user asks to update, add to, or modify an existing document.',
      parameters: {
        type: 'object',
        properties: {
          documentId: {
            type: 'string',
            description: 'The ID of the document to update',
          },
          content: {
            type: 'string',
            description: 'The new content to add or replace in the document',
          },
          mode: {
            type: 'string',
            enum: ['append', 'replace'],
            description: 'Whether to append to or replace the existing content',
          },
        },
        required: ['documentId', 'content', 'mode'],
      },
    },
  ];

  constructor(
    private readonly db: DatabaseService,
    private readonly llm: LLMService,
  ) {}

  // Chat CRUD operations
  async createChat(title?: string): Promise<Chat> {
    const result = await this.db.queryOne<Chat>(
      'INSERT INTO chats (title) VALUES ($1) RETURNING *',
      [title || 'New Chat']
    );
    return result!;
  }

  async getChat(id: string): Promise<Chat | null> {
    return this.db.queryOne<Chat>('SELECT * FROM chats WHERE id = $1', [id]);
  }

  async getAllChats(): Promise<Chat[]> {
    return this.db.query<Chat>('SELECT * FROM chats ORDER BY updated_at DESC');
  }

  async deleteChat(id: string): Promise<void> {
    await this.db.query('DELETE FROM chats WHERE id = $1', [id]);
  }

  // Message operations
  async getMessages(chatId: string): Promise<ChatMessage[]> {
    return this.db.query<ChatMessage>(
      'SELECT * FROM messages WHERE chat_id = $1 ORDER BY created_at ASC',
      [chatId]
    );
  }

  async saveMessage(chatId: string, role: string, content: string, thinking?: string): Promise<ChatMessage> {
    const result = await this.db.queryOne<ChatMessage>(
      'INSERT INTO messages (chat_id, role, content, thinking) VALUES ($1, $2, $3, $4) RETURNING *',
      [chatId, role, content, thinking || null]
    );
    
    // Update chat's updated_at
    await this.db.query(
      'UPDATE chats SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [chatId]
    );
    
    return result!;
  }

  // Document operations
  async createDocument(chatId: string | null, title: string, content: string): Promise<Document> {
    const result = await this.db.queryOne<Document>(
      'INSERT INTO documents (chat_id, title, content) VALUES ($1, $2, $3) RETURNING *',
      [chatId, title, content]
    );
    return result!;
  }

  async updateDocument(id: string, content: string, mode: 'append' | 'replace'): Promise<Document> {
    let result: Document | null;
    
    if (mode === 'append') {
      result = await this.db.queryOne<Document>(
        'UPDATE documents SET content = content || $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *',
        [id, content]
      );
    } else {
      result = await this.db.queryOne<Document>(
        'UPDATE documents SET content = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *',
        [id, content]
      );
    }
    
    return result!;
  }

  async getDocument(id: string): Promise<Document | null> {
    return this.db.queryOne<Document>('SELECT * FROM documents WHERE id = $1', [id]);
  }

  async getDocumentsByChat(chatId: string): Promise<Document[]> {
    return this.db.query<Document>(
      'SELECT * FROM documents WHERE chat_id = $1 ORDER BY created_at DESC',
      [chatId]
    );
  }

  // Stream chat with LLM
  async *streamChat(
    chatId: string,
    userMessage: string,
    config: {
      provider?: ProviderName;
      model?: string;
      temperature?: number;
      thinkingEnabled?: boolean;
    }
  ): AsyncGenerator<StreamEvent> {
    // Save user message
    await this.saveMessage(chatId, 'user', userMessage);

    // Get conversation history
    const messages = await this.getMessages(chatId);
    const llmMessages: Message[] = messages.map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system',
      content: m.content,
    }));

    // Add system message for document tool context
    const systemMessage: Message = {
      role: 'system',
      content: `You are a helpful AI assistant. You can create and update documents when asked. 
When creating documents, use markdown formatting for rich content.
When the user asks to create a document, report, or any written content, use the createDocument tool.
When updating existing documents, use the updateDocument tool with the document ID.`,
    };

    // Let LLMService determine the default model based on provider
    const llmConfig: LLMConfig = {
      model: config.model, // undefined = use provider's default
      temperature: config.temperature ?? 0.7,
      maxOutputTokens: 4096,
      thinkingEnabled: config.thinkingEnabled ?? true,
    };

    // Collect response data
    let fullContent = '';
    let thinkingContent = '';
    const pendingToolCalls: Map<string, { name: string; args: Record<string, unknown> }> = new Map();

    // Stream events from LLM
    const eventQueue: StreamEvent[] = [];
    let isComplete = false;
    let streamError: Error | null = null;

    // Start LLM streaming
    this.llm.streamChat([systemMessage, ...llmMessages], llmConfig, {
      provider: config.provider,
      tools: this.documentTools,
      onEvent: (event) => {
        eventQueue.push(event);
        if (event.type === 'done' || event.type === 'error') {
          isComplete = true;
          if (event.type === 'error') {
            streamError = new Error((event.data as { message: string }).message);
          }
        }
      },
    }).catch((err) => {
      streamError = err;
      isComplete = true;
    });

    // Yield events as they arrive
    while (!isComplete || eventQueue.length > 0) {
      if (eventQueue.length > 0) {
        const event = eventQueue.shift()!;
        
        // Process event
        if (event.type === 'text') {
          fullContent += (event.data as { content: string }).content;
        } else if (event.type === 'thinking') {
          thinkingContent += (event.data as { content: string }).content;
        } else if (event.type === 'tool_call') {
          const toolData = event.data as { toolName: string; toolCallId: string; arguments: Record<string, unknown> };
          pendingToolCalls.set(toolData.toolCallId, {
            name: toolData.toolName,
            args: toolData.arguments,
          });
        }

        yield event;
      } else {
        // Wait a bit for more events
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }

    if (streamError) {
      throw streamError;
    }

    // Execute any tool calls
    for (const [toolCallId, toolCall] of pendingToolCalls) {
      try {
        const result = await this.executeToolCall(chatId, toolCall.name, toolCall.args);
        
        yield {
          type: 'tool_result',
          data: {
            toolCallId,
            result,
          },
        };
      } catch (error) {
        yield {
          type: 'error',
          data: {
            message: `Tool execution failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
            code: 'TOOL_ERROR',
          },
        };
      }
    }

    // Save assistant message if we have content
    if (fullContent) {
      await this.saveMessage(chatId, 'assistant', fullContent, thinkingContent || undefined);
    }
  }

  private async executeToolCall(
    chatId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<Document> {
    switch (toolName) {
      case 'createDocument': {
        const { title, content } = args as { title: string; content: string };
        return this.createDocument(chatId, title, content);
      }
      case 'updateDocument': {
        const { documentId, content, mode } = args as {
          documentId: string;
          content: string;
          mode: 'append' | 'replace';
        };
        return this.updateDocument(documentId, content, mode);
      }
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }
}


import { Controller, Get, Post, Delete, Param, Body, Res, Query } from '@nestjs/common';
import { Response } from 'express';
import { ChatService } from './chat.service';
import { LLMService } from '../llm/llm.service';
import { SendMessageDto } from './types';

@Controller('api')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly llmService: LLMService,
  ) {}

  // Chat endpoints
  @Get('chats')
  async getAllChats() {
    return this.chatService.getAllChats();
  }

  @Post('chats')
  async createChat(@Body() body: { title?: string }) {
    return this.chatService.createChat(body.title);
  }

  @Get('chats/:id')
  async getChat(@Param('id') id: string) {
    const chat = await this.chatService.getChat(id);
    if (!chat) {
      return { error: 'Chat not found' };
    }
    return chat;
  }

  @Delete('chats/:id')
  async deleteChat(@Param('id') id: string) {
    await this.chatService.deleteChat(id);
    return { success: true };
  }

  @Get('chats/:id/messages')
  async getMessages(@Param('id') id: string) {
    return this.chatService.getMessages(id);
  }

  // Document endpoints
  @Get('chats/:id/documents')
  async getDocumentsByChat(@Param('id') id: string) {
    return this.chatService.getDocumentsByChat(id);
  }

  @Get('documents/:id')
  async getDocument(@Param('id') id: string) {
    const doc = await this.chatService.getDocument(id);
    if (!doc) {
      return { error: 'Document not found' };
    }
    return doc;
  }

  // SSE streaming chat endpoint
  @Post('chats/:id/stream')
  async streamMessage(
    @Param('id') chatId: string,
    @Body() dto: SendMessageDto,
    @Res() res: Response
  ) {
    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      const stream = this.chatService.streamChat(chatId, dto.content, {
        provider: dto.provider,
        model: dto.model,
        temperature: dto.temperature,
        thinkingEnabled: dto.thinkingEnabled,
      });

      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.write(`data: ${JSON.stringify({ type: 'error', data: { message: errorMessage } })}\n\n`);
      res.end();
    }
  }

  // Get available LLM providers
  @Get('providers')
  getProviders() {
    return {
      providers: this.llmService.getAvailableProviders(),
      default: 'gemini',
    };
  }

  // Health check
  @Get('health')
  health() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }
}


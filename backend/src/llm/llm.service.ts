import { Injectable } from '@nestjs/common';
import {
  LLMProvider,
  ProviderName,
  Message,
  LLMConfig,
  Tool,
  StreamEvent,
} from './types';
import { GeminiProvider } from './providers/gemini.provider';
import { OpenAIProvider } from './providers/openai.provider';
import { AnthropicProvider } from './providers/anthropic.provider';

/**
 * Unified LLM Service
 * 
 * This service provides a single interface to interact with multiple LLM providers.
 * 
 * Supported Features:
 * - Sending messages (system + user + assistant roles)
 * - Streaming events (text, thinking, tool_call, tool_result, error, done)
 * - Configuration: model name, temperature, max output tokens, thinking toggle
 * 
 * Providers:
 * - Gemini (fully implemented with tool calling)
 * - Anthropic (fully implemented with extended thinking + tool calling)
 * - OpenAI (stub - clear path to implementation)
 */
@Injectable()
export class LLMService {
  private providers: Map<ProviderName, LLMProvider> = new Map();
  private defaultProvider: ProviderName = 'gemini';

  constructor() {
    this.initializeProviders();
  }

  private initializeProviders(): void {
    // Initialize Gemini provider if API key is available
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      this.providers.set('gemini', new GeminiProvider(geminiKey));
    }

    // Initialize OpenAI provider if API key is available
    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      this.providers.set('openai', new OpenAIProvider(openaiKey));
    }

    // Initialize Anthropic provider if API key is available
    const anthropicKey = process.env.ANTHROPIC_API_KEY;
    if (anthropicKey) {
      this.providers.set('anthropic', new AnthropicProvider(anthropicKey));
    }
  }

  /**
   * Get a specific provider by name
   */
  getProvider(name: ProviderName): LLMProvider | undefined {
    return this.providers.get(name);
  }

  /**
   * Set the default provider
   */
  setDefaultProvider(name: ProviderName): void {
    if (!this.providers.has(name)) {
      throw new Error(`Provider ${name} is not configured`);
    }
    this.defaultProvider = name;
  }

  /**
   * Get list of available providers
   */
  getAvailableProviders(): ProviderName[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Stream a chat completion using the specified or default provider
   */
  async streamChat(
    messages: Message[],
    config: LLMConfig,
    options: {
      provider?: ProviderName;
      tools?: Tool[];
      onEvent: (event: StreamEvent) => void;
    }
  ): Promise<void> {
    const providerName = options.provider || this.defaultProvider;
    const provider = this.providers.get(providerName);

    if (!provider) {
      options.onEvent({
        type: 'error',
        data: {
          message: `Provider ${providerName} is not configured. Please set the appropriate API key.`,
          code: 'PROVIDER_NOT_CONFIGURED',
        },
      });
      return;
    }

    // Set default config values
    const finalConfig: LLMConfig = {
      model: config.model || this.getDefaultModel(providerName),
      temperature: config.temperature ?? 0.7,
      maxOutputTokens: config.maxOutputTokens ?? 4096,
      thinkingEnabled: config.thinkingEnabled ?? true,
    };

    await provider.streamChat(
      messages,
      finalConfig,
      options.tools || [],
      options.onEvent
    );
  }

  /**
   * Get default model for a provider
   */
  private getDefaultModel(provider: ProviderName): string {
    switch (provider) {
      case 'gemini':
        return 'gemini-2.0-flash';
      case 'openai':
        return 'gpt-4-turbo';
      case 'anthropic':
        return 'claude-sonnet-4-20250514';
      default:
        return 'gemini-2.0-flash';
    }
  }
}


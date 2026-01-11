import { useState, useEffect, useRef, useCallback } from 'react';
import type { Chat, ChatMessage, Document, StreamEvent, TextEventData, ThinkingEventData, ToolCallEventData, ToolResultEventData, ErrorEventData } from './types';
import { getChats, createChat, getMessages, getDocuments, streamChat, deleteChat, getProviders } from './api';

type Provider = 'gemini' | 'openai' | 'anthropic';

const PROVIDER_LABELS: Record<Provider, string> = {
  gemini: 'Gemini 2.0 Flash',
  anthropic: 'Claude Sonnet 4',
  openai: 'GPT-4 Turbo',
};

// Icons
const SendIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
  </svg>
);

const PlusIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const TrashIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
  </svg>
);

const BrainIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2a9 9 0 019 9c0 3.9-2.5 7.2-6 8.5M12 2a9 9 0 00-9 9c0 3.9 2.5 7.2 6 8.5M12 2v20M7 9h10M7 13h10" />
  </svg>
);

const DocIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg 
    width="16" height="16" 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2"
    style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

function App() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [currentChat, setCurrentChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [toolCalls, setToolCalls] = useState<ToolCallEventData[]>([]);
  const [showThinking, setShowThinking] = useState(true);
  const [activeDocument, setActiveDocument] = useState<Document | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<Provider>('gemini');
  const [availableProviders, setAvailableProviders] = useState<Provider[]>(['gemini']);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load chats and providers on mount
  useEffect(() => {
    loadChats();
    loadProviders();
  }, []);

  const loadProviders = async () => {
    try {
      const data = await getProviders();
      setAvailableProviders(data.providers as Provider[]);
      if (data.providers.length > 0) {
        setSelectedProvider(data.providers[0] as Provider);
      }
    } catch {
      // Default to gemini if can't load providers
    }
  };

  // Load messages when chat changes
  useEffect(() => {
    if (currentChat) {
      loadMessages(currentChat.id);
      loadDocuments(currentChat.id);
    }
  }, [currentChat?.id]);

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const loadChats = async () => {
    try {
      const data = await getChats();
      setChats(data);
      if (data.length > 0 && !currentChat) {
        setCurrentChat(data[0]);
      }
    } catch {
      setError('Failed to load chats');
    }
  };

  const loadMessages = async (chatId: string) => {
    try {
      const data = await getMessages(chatId);
      setMessages(data);
    } catch {
      setError('Failed to load messages');
    }
  };

  const loadDocuments = async (chatId: string) => {
    try {
      const data = await getDocuments(chatId);
      setDocuments(data);
      if (data.length > 0) {
        setActiveDocument(data[0]);
      }
    } catch {
      // Documents may not exist yet
    }
  };

  const handleNewChat = async () => {
    try {
      const chat = await createChat();
      setChats([chat, ...chats]);
      setCurrentChat(chat);
      setMessages([]);
      setDocuments([]);
      setActiveDocument(null);
    } catch {
      setError('Failed to create chat');
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await deleteChat(chatId);
      setChats(chats.filter(c => c.id !== chatId));
      if (currentChat?.id === chatId) {
        const remaining = chats.filter(c => c.id !== chatId);
        setCurrentChat(remaining[0] || null);
      }
    } catch {
      setError('Failed to delete chat');
    }
  };

  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming) return;
    
    // Create chat if none exists
    let chatId = currentChat?.id;
    if (!chatId) {
      const chat = await createChat();
      setChats([chat, ...chats]);
      setCurrentChat(chat);
      chatId = chat.id;
    }

    const userMessage = input.trim();
    setInput('');
    setIsStreaming(true);
    setStreamingText('');
    setThinkingText('');
    setToolCalls([]);
    setError(null);

    // Add user message immediately
    const tempUserMessage: ChatMessage = {
      id: `temp-${Date.now()}`,
      chat_id: chatId,
      role: 'user',
      content: userMessage,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, tempUserMessage]);

    try {
      const stream = streamChat(chatId, userMessage, { 
        provider: selectedProvider,
        thinkingEnabled: true 
      });
      
      for await (const event of stream) {
        handleStreamEvent(event, chatId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stream error');
    } finally {
      // Finalize the assistant message
      setMessages(prev => {
        const lastText = streamingText;
        if (!lastText) return prev;
        
        const assistantMessage: ChatMessage = {
          id: `assistant-${Date.now()}`,
          chat_id: chatId!,
          role: 'assistant',
          content: lastText,
          thinking: thinkingText || undefined,
          created_at: new Date().toISOString(),
        };
        return [...prev, assistantMessage];
      });
      
      setIsStreaming(false);
      setStreamingText('');
      setThinkingText('');
      
      // Reload messages from server
      if (chatId) {
        setTimeout(() => loadMessages(chatId), 500);
        setTimeout(() => loadDocuments(chatId), 500);
      }
    }
  }, [input, isStreaming, currentChat, chats, streamingText, thinkingText, selectedProvider]);

  const handleStreamEvent = (event: StreamEvent, _chatId: string) => {
    switch (event.type) {
      case 'text':
        setStreamingText(prev => prev + (event.data as TextEventData).content);
        break;
      case 'thinking':
        setThinkingText(prev => prev + (event.data as ThinkingEventData).content);
        break;
      case 'tool_call':
        setToolCalls(prev => [...prev, event.data as ToolCallEventData]);
        break;
      case 'tool_result':
        const result = event.data as ToolResultEventData;
        if (result.result) {
          setActiveDocument(result.result);
          setDocuments(prev => [result.result, ...prev.filter(d => d.id !== result.result.id)]);
        }
        break;
      case 'error':
        setError((event.data as ErrorEventData).message);
        break;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="gradient-bg min-h-screen flex">
      {/* Sidebar */}
      <aside className="w-72 border-r border-[var(--border)] flex flex-col bg-[var(--bg-secondary)]/50">
        <div className="p-4 border-b border-[var(--border)]">
          <button
            onClick={handleNewChat}
            className="w-full flex items-center gap-2 px-4 py-3 rounded-xl bg-[var(--accent)] text-white font-medium hover:bg-[var(--accent-light)] transition-colors"
          >
            <PlusIcon />
            New Chat
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {chats.map((chat) => (
            <div
              key={chat.id}
              className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                currentChat?.id === chat.id
                  ? 'bg-[var(--accent)]/20 text-[var(--accent-light)]'
                  : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
              }`}
              onClick={() => setCurrentChat(chat)}
            >
              <span className="flex-1 truncate text-sm">{chat.title}</span>
              <button
                onClick={(e) => { e.stopPropagation(); handleDeleteChat(chat.id); }}
                className="opacity-0 group-hover:opacity-100 p-1 hover:text-[var(--error)] transition-all"
              >
                <TrashIcon />
              </button>
            </div>
          ))}
          
          {chats.length === 0 && (
            <p className="text-center text-[var(--text-muted)] text-sm py-8">
              No chats yet. Start a new conversation!
            </p>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* Header */}
        <header className="h-16 border-b border-[var(--border)] flex items-center px-6 bg-[var(--bg-secondary)]/30">
          <h1 className="text-lg font-semibold">
            {currentChat?.title || 'LLM Chat'}
          </h1>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-[var(--text-muted)]">Provider:</span>
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value as Provider)}
              className="px-3 py-1.5 bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-lg text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
              disabled={isStreaming}
            >
              {availableProviders.map((provider) => (
                <option key={provider} value={provider}>
                  {PROVIDER_LABELS[provider] || provider}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Chat + Document Split */}
        <div className="flex-1 flex overflow-hidden">
          {/* Messages */}
          <div className="flex-1 flex flex-col">
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} showThinking={showThinking} />
              ))}
              
              {/* Streaming response */}
              {isStreaming && (streamingText || thinkingText || toolCalls.length > 0) && (
                <div className="animate-fade-in">
                  {thinkingText && showThinking && (
                    <ThinkingPanel content={thinkingText} isStreaming />
                  )}
                  
                  {toolCalls.map((tc, i) => (
                    <ToolCallBadge key={i} toolCall={tc} />
                  ))}
                  
                  {streamingText && (
                    <div className="bg-[var(--bg-tertiary)] rounded-2xl p-4 max-w-3xl">
                      <p className="text-[var(--text-primary)] whitespace-pre-wrap">{streamingText}</p>
                      <span className="inline-block w-2 h-4 bg-[var(--accent)] animate-pulse ml-1" />
                    </div>
                  )}
                </div>
              )}
              
              {error && (
                <div className="bg-[var(--error)]/20 border border-[var(--error)]/50 rounded-xl p-4 text-[var(--error)]">
                  {error}
                </div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="p-4 border-t border-[var(--border)] bg-[var(--bg-secondary)]/30">
              <div className="max-w-4xl mx-auto flex gap-3">
                <div className="flex-1 relative">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a message... (Try: 'Create a document with 5 jokes')"
                    className="w-full px-4 py-3 bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-xl resize-none focus:outline-none focus:border-[var(--accent)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    rows={1}
                    disabled={isStreaming}
                  />
                </div>
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || isStreaming}
                  className="px-4 py-3 bg-[var(--accent)] text-white rounded-xl hover:bg-[var(--accent-light)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <SendIcon />
                </button>
              </div>
              
              <div className="max-w-4xl mx-auto mt-2 flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-[var(--text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showThinking}
                    onChange={(e) => setShowThinking(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Show thinking
                </label>
              </div>
            </div>
          </div>

          {/* Document Panel */}
          {(activeDocument || documents.length > 0) && (
            <aside className="w-[480px] border-l border-[var(--border)] flex flex-col bg-[var(--bg-secondary)]/30">
              <div className="p-4 border-b border-[var(--border)] flex items-center gap-3">
                <DocIcon />
                <span className="font-medium">Documents</span>
                {isStreaming && activeDocument && (
                  <span className="ml-auto text-xs text-[var(--success)] flex items-center gap-1">
                    <span className="w-2 h-2 bg-[var(--success)] rounded-full animate-pulse" />
                    Live updating
                  </span>
                )}
              </div>
              
              {/* Document tabs */}
              {documents.length > 1 && (
                <div className="flex gap-1 p-2 border-b border-[var(--border)] overflow-x-auto">
                  {documents.map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => setActiveDocument(doc)}
                      className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors ${
                        activeDocument?.id === doc.id
                          ? 'bg-[var(--accent)]/20 text-[var(--accent-light)]'
                          : 'hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {doc.title}
                    </button>
                  ))}
                </div>
              )}
              
              {/* Document content */}
              <div className="flex-1 overflow-y-auto p-4">
                {activeDocument ? (
                  <div className="space-y-4">
                    <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                      {activeDocument.title}
                    </h2>
                    <div className="prose prose-invert prose-sm max-w-none">
                      <pre className="whitespace-pre-wrap font-sans text-[var(--text-secondary)] leading-relaxed">
                        {activeDocument.content}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-[var(--text-muted)] py-8">
                    No document selected
                  </p>
                )}
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}

// Message Bubble Component
function MessageBubble({ message, showThinking }: { message: ChatMessage; showThinking: boolean }) {
  const isUser = message.role === 'user';
  
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-3xl space-y-2 ${isUser ? 'items-end' : 'items-start'}`}>
        {message.thinking && showThinking && (
          <ThinkingPanel content={message.thinking} />
        )}
        
        <div
          className={`rounded-2xl px-4 py-3 ${
            isUser
              ? 'bg-[var(--accent)] text-white'
              : 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]'
          }`}
        >
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
        
        <span className="text-xs text-[var(--text-muted)]">
          {new Date(message.created_at).toLocaleTimeString()}
        </span>
      </div>
    </div>
  );
}

// Thinking Panel Component
function ThinkingPanel({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  
  return (
    <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl overflow-hidden mb-2">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] transition-colors"
      >
        <BrainIcon />
        <span>Thinking</span>
        {isStreaming && <span className="w-2 h-2 bg-[var(--warning)] rounded-full animate-pulse" />}
        <ChevronIcon open={isOpen} />
      </button>
      
      {isOpen && (
        <div className="px-3 pb-3 text-sm text-[var(--text-muted)] mono">
          {content}
        </div>
      )}
    </div>
  );
}

// Tool Call Badge Component
function ToolCallBadge({ toolCall }: { toolCall: ToolCallEventData }) {
  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[var(--warning)]/20 border border-[var(--warning)]/50 rounded-lg text-sm text-[var(--warning)] mb-2">
      <span className="w-2 h-2 bg-[var(--warning)] rounded-full animate-pulse" />
      Calling: {toolCall.toolName}
    </div>
  );
}

export default App;


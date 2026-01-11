# Technical Tradeoffs & Decisions

## Key Technical Decisions

### Unified LLM Library Interface
Used a provider pattern with a common `LLMProvider` interface and `StreamEvent` types—this allows swapping providers without changing application code while supporting provider-specific features like Claude's extended thinking.

### Streaming Design
Chose Server-Sent Events (SSE) over WebSockets because SSE is simpler for unidirectional streaming, works better with HTTP/2, handles reconnection automatically, and doesn't require connection management overhead.

### Database Approach
Used raw SQL with pg instead of an ORM (TypeORM/Prisma) to reduce setup complexity and dependencies—acceptable for a time-boxed assessment but would use Prisma in production for migrations and type safety.

### Tool Execution Flow
Tool calls are detected during streaming and executed server-side after the stream completes, with results sent as `tool_result` events—this keeps the frontend simple while enabling real-time document updates.

### Extended Thinking Implementation
Claude's extended thinking uses `thinking.budget_tokens: 8000` with `max_tokens: 16000`—Gemini simulates thinking with a static message since it doesn't have native reasoning tokens.

## What I Prioritized

1. **Core streaming UX**: Text, thinking, and tool-use all stream independently to the frontend with live updates
2. **Clean unified interface**: The LLM library abstracts provider differences behind a consistent API with configurable knobs
3. **Both required providers**: Full implementations for Gemini (tool calling) and Anthropic (extended thinking + tools)
4. **Multiple chat threads**: Users can create, switch between, and persist conversations (Bonus Tier 1)
5. **Document creation flow**: Full end-to-end tool calling from model decision to document display

## What I Intentionally Didn't Build

- **OpenAI full implementation**: Created a detailed stub with clear implementation path; focused on the two required providers
- **User authentication**: Skipped to prioritize core LLM functionality; would add NextAuth or Clerk in production
- **Document editing**: Frontend is read-only; adding editing would require conflict resolution and versioning
- **Production deployment**: No Docker/cloud config to maximize feature completeness within time constraints

## Biggest Risks/Limitations

- **Error recovery**: If streaming fails mid-response, the partial message may not be saved; production would need transaction boundaries and retry logic
- **Gemini thinking**: Simulated since Gemini doesn't have native reasoning tokens like Claude; shows "Analyzing..." placeholder
- **No rate limiting**: Both providers have rate limits that could cause errors under load; would add request queuing in production

## What I Would Do Next

1. Implement OpenAI provider to complete the trifecta of major LLM providers
2. Add user authentication with multi-tenant data isolation
3. Add document editing with optimistic updates and version history
4. Set up Docker Compose for consistent local development
5. Add comprehensive error boundaries, retry logic, and rate limit handling
6. Deploy to GCP Cloud Run or AWS ECS with PostgreSQL on managed service

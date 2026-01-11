# LLM Chat Application

A full-stack chat application with streaming LLM responses, a unified provider interface, and document creation tools.

## Features

- 🚀 **Real-time Streaming**: Watch responses appear character-by-character via SSE
- 🧠 **Thinking Display**: See the model's reasoning process in a collapsible panel (Claude extended thinking)
- 📄 **Document Tools**: Create and update documents via natural language commands
- 💬 **Multi-Chat Support**: Create, switch between, and delete chat threads (persisted in PostgreSQL)
- 🔌 **Unified LLM Interface**: Clean abstraction over Gemini + Anthropic (with OpenAI stub)
- 🎨 **Provider Selection**: Switch between Gemini and Claude from the UI

## Tech Stack

- **Frontend**: React 19 + TypeScript + Tailwind CSS 4 + Vite
- **Backend**: NestJS + TypeScript
- **Database**: PostgreSQL
- **LLM Providers**: Google Gemini (2.0 Flash) + Anthropic Claude (Sonnet 4)

## Quick Start

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- Gemini API key and/or Anthropic API key

### 1. Database Setup

```powershell
# Windows with PostgreSQL installed
$env:PGPASSWORD = "your_password"; & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE chat_app;"
```

Or via psql/pgAdmin: `CREATE DATABASE chat_app;`

### 2. Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Create .env file from template
cp env.example .env

# Edit .env with your API keys:
# - GEMINI_API_KEY (required for Gemini)
# - ANTHROPIC_API_KEY (required for Claude)
# - DB_PASSWORD (your PostgreSQL password)

# Start the server
npm run dev
```

The backend runs on http://localhost:3000 (or next available port)

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start the dev server
npm run dev
```

The frontend runs on http://localhost:5173

**Note**: The frontend proxies `/api` requests to the backend. Check the terminal output for the actual ports if defaults are in use.

## Environment Variables

### Backend (.env)

```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=your_password
DB_NAME=chat_app

# LLM API Keys (at least one required)
GEMINI_API_KEY=your_gemini_key
ANTHROPIC_API_KEY=your_anthropic_key

# Server
PORT=3000
FRONTEND_URL=http://localhost:5173
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/providers` | List available LLM providers |
| GET | `/api/chats` | List all chats |
| POST | `/api/chats` | Create new chat |
| GET | `/api/chats/:id` | Get chat details |
| DELETE | `/api/chats/:id` | Delete a chat |
| GET | `/api/chats/:id/messages` | Get chat messages |
| POST | `/api/chats/:id/stream` | Stream chat response (SSE) |
| GET | `/api/chats/:id/documents` | Get chat documents |
| GET | `/api/documents/:id` | Get document by ID |

## Usage Examples

### Create a Document
Type in the chat:
- "Create a document with five different jokes"
- "Write a short report about large language models"

### Switch Providers
Use the dropdown in the header to switch between Gemini and Claude.

### View Thinking (Claude only)
When using Claude, expand the "Thinking" panel to see the model's reasoning process.

## Architecture

```
├── backend/
│   ├── src/
│   │   ├── llm/                    # Unified LLM Library
│   │   │   ├── types.ts            # Core types (Message, LLMConfig, StreamEvent)
│   │   │   ├── llm.service.ts      # Main unified service
│   │   │   └── providers/
│   │   │       ├── gemini.provider.ts    # ✅ Full implementation
│   │   │       ├── anthropic.provider.ts # ✅ Full + extended thinking
│   │   │       └── openai.provider.ts    # 📝 Stub with implementation path
│   │   ├── chat/                   # Chat & document logic
│   │   │   ├── chat.service.ts     # Tool execution, message persistence
│   │   │   └── chat.controller.ts  # SSE streaming endpoint
│   │   ├── database/               # PostgreSQL service with auto-migrations
│   │   └── main.ts                 # App bootstrap
│   └── package.json
│
├── frontend/
│   └── src/
│       ├── App.tsx                 # Main chat UI with streaming
│       ├── api.ts                  # API client with SSE support
│       ├── types.ts                # TypeScript types
│       └── index.css               # Tailwind styles
│
├── README.md
└── TRADEOFFS.md
```

## Stream Event Types

The backend streams these event types via SSE:

| Type | Description |
|------|-------------|
| `text` | Assistant text content (streamed) |
| `thinking` | Model reasoning tokens (Claude only) |
| `tool_call` | Tool invocation started/completed |
| `tool_result` | Tool execution result (e.g., created document) |
| `error` | Error message |
| `done` | Stream complete with usage stats |

## License

MIT

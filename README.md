# Code Atlas

A codebase intelligence assistant. Connect a GitHub repository, index its source code, and ask questions about it. Answers cite the exact files and line ranges they are based on, and say so when the repository does not contain enough information.

Example questions:

- Where is authentication implemented?
- Explain this project to a new developer.
- What does this function do, and where is it used?

> **Status:** The app works locally: sign in with GitHub, add public repositories, ask questions and get cited answers. Still to do: automated tests with CI, a check of the answer grades by a person, and a public demo.

## What it does

- **Sign in with GitHub.** Every user has their own repository list and private chats.
- **Add a repository** from your own public ones on GitHub, or paste the URL of any public one.
- **Cancel, resume or delete it.** Resuming keeps the embeddings that are already done.
- **Ask questions** in as many chats as you like, and delete the ones you don't need. You see each search the agent makes. A click on a citation opens the cited lines.
- **Use it from an AI agent.** The same three search tools are available over MCP (off by default, because it has no sign-in yet).

## How indexing works

1. **Add:** the API saves the repository and a job in Postgres, and puts the job in a BullMQ queue on Redis.
2. **Chunk:** a worker downloads the latest commit and splits the code into chunks along its functions and classes, with Tree-sitter.
3. **Embed:** the chunks go to Gemini in batches of 100, and each batch is saved right away.
4. **Switch:** when everything is done, the chat starts to use the new version in one step.

Decisions behind it:

- **One index, many users.** A repository is indexed once, however many users have it in their list. The same text is embedded only once, even across repositories.
- **Postgres decides, Redis only delivers.** Cancelling changes the job's row. The worker checks it before each batch and can't overwrite it, so a cancel can't get lost.
- **Deleting is real, but doesn't reset the limits.** The text of the chats is erased. Empty rows stay, because the daily limits (20 questions, 3 new repositories) count them.
- **A used-up quota is a pause, not a failure.** Indexing continues the next day, and until then keyword search already works.

## Evaluation

### Search: does it find the right code?

Recall@8 is the share of the needed code that appears in the 8 results the LLM reads. Measured on 44 questions over two repositories, each labelled with the files and lines that hold the answer:

| Search | [workflow_automation](backend/eval/datasets/workflow_automation.json) (NestJS + Next.js) | [full-stack-fastapi-template](https://github.com/fastapi/full-stack-fastapi-template) (FastAPI + React) |
|---|---|---|
| Vector only | 0.80 | 0.73 |
| Keyword only | 0.64 | 0.23 |
| Hybrid, fused with RRF | 0.86 | 0.51 |
| **Hybrid + reranker (used by the app)** | **0.91** | **0.80** |

How a search works: vector and keyword search each find their 20 best chunks, a reranker (Voyage `rerank-3`) reads each one together with the question, and the best 8 go to the LLM. If the reranker fails or takes too long, the order of Reciprocal Rank Fusion (RRF) is used instead.

What the experiments showed:

- **Common words ruined keyword search.** "what" and "the" matched almost every chunk, and hybrid lost to vector search. Dropping them raised hybrid's Recall@5 from 0.65 to 0.77.
- **RRF is only as good as its weaker list.** On the second repository, poor keyword results pushed correct vector results out. The reranker reads the code itself, so it recovers.
- **BM25 was tried and dropped.** It gave no clear gain over Postgres's own `ts_rank` here.

### Answers: is the agent worth it?

The same 30 questions about the first repository, answered three ways. The scores go from 0 to 1.

| Strategy | Correct | Correct, several files needed | Citations support the claims | Tokens per question |
|---|---|---|---|---|
| One search, one answer (plain RAG) | 0.86 | 0.70 | 0.95 | 3,400 |
| Agent with `grep` and file reading only | **0.98** | **0.95** | 0.61 | 15,900 |
| Agent with all tools (used by the app) | 0.93 | 0.85 | **0.95** | 15,600 |

On questions with their answer in one place, plain RAG was just as good with less than half the tokens (3,400 against 8,200 for the app's agent). When several files were needed, the agents did better, because they can search again. All three said "not found" on all 8 questions the repository can't answer.

These answers were graded blind by an LLM (Claude) and have not been checked by a person yet. They were also written before the reranker was added, so they don't show its effect on answers.

These are small benchmarks, run once. Method, every experiment and limits: [backend/eval/README.md](backend/eval/README.md).

## Tech stack

| Part | Technology |
|---|---|
| Frontend | Next.js, React, Tailwind CSS, Base UI, TanStack Query, pnpm |
| Backend | FastAPI, Python 3.14, uv |
| Database | Postgres + pgvector on Neon, SQLAlchemy (async) + asyncpg, Alembic migrations |
| Queue and cache | Redis on Upstash, BullMQ |
| Sign-in | GitHub OAuth, JWT access token and rotating refresh token in HttpOnly cookies |
| AI models | Gemini `gemini-embedding-2` embeddings, Voyage AI `rerank-3` reranker, any chat LLM with an OpenAI-compatible API (Gemini by default) |
| Code quality | ruff (Python), ESLint + Prettier (frontend), husky + lint-staged pre-commit hook |
| Local development | Docker Compose |

## Project structure

```text
code-atlas/
├── frontend/              # Next.js app
├── backend/               # FastAPI app (uv project)
│   ├── main.py            # API routes
│   ├── auth.py            # GitHub sign-in, access and refresh tokens
│   ├── github.py          # reads repositories from GitHub
│   ├── limits.py          # daily limits per user
│   ├── conversations.py   # saves and erases chats
│   ├── jobs.py            # the queue, and the only way the worker changes a job
│   ├── worker.py          # background indexing jobs (BullMQ)
│   ├── indexing.py        # one indexing run: download, chunk, embed, save
│   ├── chunking.py        # splits code into chunks with Tree-sitter
│   ├── retrieval.py       # hybrid search, reranker, RRF fallback
│   ├── tools.py           # search_code, read_file and grep
│   ├── agent.py           # the agent loop and citation checks
│   ├── mcp_server.py      # the same tools for MCP clients
│   ├── models.py          # SQLAlchemy models
│   ├── eval/              # benchmark, datasets and results
│   └── migrations/        # Alembic migrations
├── .husky/pre-commit      # runs lint-staged on every commit
├── package.json           # root dev tools only (husky, lint-staged)
└── docker-compose.yml     # runs both apps for local development
```

## Getting started

### Requirements

- Docker Desktop
- [uv](https://docs.astral.sh/uv/) and [pnpm](https://pnpm.io/) on your machine (the pre-commit hook runs outside Docker)
- A [Neon](https://neon.tech) Postgres database and an [Upstash](https://upstash.com) Redis database (free tiers are enough)
- A [Gemini](https://aistudio.google.com) API key (the free tier is enough for small repositories)
- A [GitHub OAuth App](https://github.com/settings/applications/new) for signing in, with the callback URL `http://localhost:8000/auth/github/callback`
- Optional: a [Voyage AI](https://www.voyageai.com) API key for the reranker. The account needs a payment method for usable rate limits; the first 200 million tokens are free

### Setup

```bash
# 1. Secrets: copy the template and fill in real values
cp backend/.env.example backend/.env

# 2. Install the git hook (husky + lint-staged) and local tools
pnpm install
(cd backend && uv sync)
(cd frontend && pnpm install)

# 3. Build and start both apps (servers start automatically)
docker compose up -d --build

# 4. Create the database schema
docker compose exec backend alembic upgrade head
```

- Frontend: http://localhost:3000
- Backend: http://localhost:8000 (API docs at http://localhost:8000/docs)

Notes for `backend/.env`:

- `DATABASE_URL` must use the asyncpg driver and the direct (non-pooler) Neon host: `postgresql+asyncpg://USER:PASSWORD@HOST/DATABASE?ssl=require`
- `REDIS_URL` is the URL only, with `rediss://` for TLS, not the `redis-cli` command Upstash shows.
- `JWT_SECRET` signs the sign-in tokens and needs at least 32 characters. Make one with `openssl rand -hex 32`.
- Without `VOYAGE_API_KEY`, search works with RRF alone. With it, questions and the code found are sent to Voyage AI.

### Check that everything is connected

```bash
curl http://localhost:8000/health
# {"success":true,"message":"Healthy","data":{"database":"ok","redis":"ok"}}
```

## Development workflow

Code changes reload automatically: the source folders are mounted into the containers.

```bash
docker compose logs -f backend      # follow server output (or: frontend)
docker compose down                 # stop everything
```

| What changed | Command |
|---|---|
| `.py` / frontend code | nothing, hot reload |
| `backend/.env` | `docker compose restart backend` |
| `docker-compose.yml` | `docker compose up -d` |
| `Dockerfile` or dependencies | `docker compose up -d --build -V <service>` |

Adding packages (updates the lockfile and the running container):

```bash
docker compose exec backend uv add <package>
docker compose exec frontend pnpm add <package>
```

Database migrations:

```bash
docker compose exec backend alembic revision -m "describe change"
docker compose exec backend alembic upgrade head
docker compose exec backend alembic downgrade -1
```

### Pre-commit hook

On every `git commit`, lint-staged runs on the staged files only, re-stages any fixes, and blocks the commit if something can't be fixed automatically:

- Python: `ruff check --fix`, `ruff format`
- TypeScript / JavaScript: `eslint --fix`, `prettier --write`
- JSON / CSS / Markdown (frontend): `prettier --write`

## Roadmap

- [x] **Phase 0: Foundation.** Docker setup, Neon and Upstash connections, Alembic migrations, code-quality tooling.
- [x] **Phase 1: Repository ingestion.** Download public repositories, parse code with Tree-sitter, chunk and embed it.
- [x] **Phase 2: First working RAG chat.** Hybrid search (vector + keyword), an agent that answers with file and line citations, and an MCP server.
- [ ] **Phase 3: RAG evaluation.** A benchmark dataset and published retrieval and answer quality metrics. Left: a check of the answer grades by a person.
- [ ] **Phase 4: Users.** Done: GitHub sign-in, personal repository lists, private chats, daily limits, cancel, resume and delete. Left: automated tests and CI. Private repositories are not supported.
- [ ] **Phase 5: Advanced code intelligence.** Reference graph and agentic retrieval.
- [ ] **Phase 6: Production-style packaging.** Production images, automatic deployment.
- [ ] **Phase 7: AWS deployment.** A public demo.

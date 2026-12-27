# Code Atlas

Codebase Intelligence Assistant: a RAG app that answers questions about a GitHub repo with file and line citations. Full plan: `codebase-intelligence-interactive-plan.md`.

## Goal

This is a resume project. The user must understand every piece well enough to explain it confidently to a recruiter or interviewer. Learning and understanding matter more than speed.

## How to work with the user

- The user stays in control. Do not do several steps in one shot, even when given full access.
- Give suggestions in small chunks: one step or one decision at a time. Wait for the user to confirm the direction before moving on.
- For each step, explain what it does and why, briefly, so the user can explain it later.
- Do not over-complicate. Add a tool, package, or service only in the phase that needs it.
- Do not create files or folders unless the user asks for it in that turn.
- Decide yourself when confident (roughly 80%+) and state the decision in the explanation; plans can be revisited later. Ask only when genuinely unsure (roughly below 60%).
- Use the AskUserQuestion tool only for real design or functionality decisions you are unsure about (below roughly 60%), e.g. while architecting a plan. Never use it for routine questions like "start the next step?", "go ahead?" or "commit first?": end the reply with the proposed next step as plain text and stop. The user often asks several questions about earlier parts before moving on; question popups interrupt that.
- Skills to use without being asked:
  - Planning a feature or step: `/architect`.
  - Reviewing code or a plan: `/ponytail:ponytail-review`.
  - Auditing the repo: `/ponytail:ponytail-audit`.
  - Fixing something that broke or went wrong: `/recover`.
  - After building any UI component: `/imprint`.
- Don't run ruff by hand after edits: the pre-commit hook runs it on commit.
- Never touch Alembic migrations: do not generate (`alembic revision`), edit, format, apply (`alembic upgrade`) or roll back (`alembic downgrade`) them. Change the models only, then give the user the exact commands to run and what to check after each one.
- After every code edit, explain the code: what each part does and why, in words the user can repeat in an interview. This is a resume project; being able to explain it is the end goal.

## Decisions so far

- Single GitHub repo: `frontend/` (Next.js, pnpm) and `backend/` (one uv project, no uv workspace).
- The worker is the same backend code and Docker image as the API, started with a different command. Added in Phase 1, not before.
- Postgres on Neon and Redis on Upstash, for development as well as deployment.
- Redis + BullMQ are kept on purpose, to learn the infrastructure. Postgres `index_jobs` stays the source of truth for job state.
- Docker Compose grows by phase. Phase 0: `backend` + `frontend` services only.
- In dev, both containers auto-start their servers from the Dockerfile `dev` target's `CMD` (uvicorn `--reload`, `pnpm dev`). Logs via `docker compose logs -f <service>`.
- Dockerfiles are multi-stage, with a `dev` target (used by compose) and a `prod` target (for Phase 6).
- Only install packages when a phase needs them. Backend: `fastapi[standard]`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `bullmq`; dev: `ruff`. Frontend dev adds `prettier`. No pytest yet (add when real logic arrives in Phase 1).
- Install packages inside the container (`docker compose exec backend uv add ...`) so the lockfile and the container venv stay in sync.
- Config: `backend/config.py` (`Settings`, pydantic-settings) reads `backend/.env`; every new variable goes in `Settings` and `.env.example`. `DATABASE_URL` uses `postgresql+asyncpg://`, the direct Neon host and `?ssl=require`; `REDIS_URL` uses `rediss://`.
- Database: `backend/db.py` holds one async engine (`pool_pre_ping=True`) and `SessionLocal`. Add a `get_session` FastAPI dependency when the first real route needs it.
- Migrations: Alembic in `backend/migrations/` (async template, URL from `settings`). The first migration only enables pgvector; tables are added in the phase that uses them, starting in Phase 1.
- BullMQ (Python, 3.4.6) verified on Upstash: retries, exponential backoff, `job.updateProgress` via `QueueEvents`, graceful `worker.close()`.
- Pre-commit: root `package.json` holds husky + lint-staged only (no Node services planned). The hook runs on the host: ruff for `backend/`, ESLint + Prettier for `frontend/`.
- Neon: a single branch is fine (resume project, no dev/prod branch split).
- Product direction: agentic RAG + MCP. Three tools (`search_code`, `read_file`, `grep`), all reading Postgres chunks; one hand-written agent loop (no framework) where single-shot RAG and the grep-only agent are the same loop with fewer tools; an MCP server (official `mcp` SDK, in FastAPI, public repos only) exposes the same tools. The agent calls tools in-process, not through MCP.
- Embeddings: Google `gemini-embedding-2` at 1536 dims (model key `"gemini-embedding-2:1536"`) via `google-genai`; `GEMINI_API_KEY` in `backend/.env`. Free tier, so public repos only. A local model (jina-embeddings-v2-base-code) comes in a later phase for the evaluation comparison.
- Schema fixes agreed: `snapshot_id` on `chunks`, a separate `chunk_embeddings` table (untyped `vector`, one partial HNSW index per model), keyword search with the `simple` config and Python-side identifier splitting.
- Search: vector + keyword (`ts_rank`; BM25 was tested and dropped), 20 results each, then the Voyage `rerank-3` reranker picks 8. If it fails, the RRF order is used.
- Sign-in: GitHub OAuth, then our own tokens in HttpOnly cookies: a 15-minute access JWT and a 30-day refresh token that is replaced on every use. Postgres stores only the refresh token's hash.
- GitHub API: only public data, read with the OAuth App's id and secret (5,000 requests an hour instead of 60), never with a user's token.
- Limits (`limits.py`): 20 questions and 3 new repos per user in 24 hours, counted from saved rows, with no counter to keep in step. 5,000 chunks per repo. When Gemini's daily quota is used up, indexing pauses and continues the next day.
- Personal lists over a shared index: users see only the repos in their own list (`user_repos`), but a repo is indexed once for everyone who has it. Chats are private.
- Cancel: Postgres decides, Redis only delivers. The route sets the job to `cancelled`; the worker checks before each batch of 100 and never overwrites a cancelled job. Not possible while someone else has the repo too.
- Resume: `POST /repos` again. Download and chunking start over; only texts without a saved vector go to Gemini.
- Delete: the repo leaves the user's list and their chats about it are erased. The last user to do so deletes the repo, its chunks and the vectors no other repo uses. Emptied message rows and job rows stay, so deleting doesn't give back questions or repos.
- Deleting one chat uses the same `erase_chats` as deleting a repo: the text goes, the emptied rows stay for the limit. `conversations.repository_id` is NULL for an erased chat.
- Lock order in transactions: the repo's row, then the job's. A different order can deadlock.
- MCP: off by default (`MCP_ENABLED`), because it has no sign-in. Personal keys come later.
- Frontend design: the rules are in `frontend/DESIGN.md`, the classes per component in `frontend/ui-registry.md`. Read both before building UI. The source is the design canvas in `assets/` (not in git).
- Next in Phase 4: permanent tests on a separate database, then CI. Both before a public demo.

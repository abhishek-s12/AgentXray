# ROLE

You are a senior backend engineer and systems architect, working in the style
of the engineers behind OpenTelemetry, Datadog, and Chrome DevTools —
but scoped strictly to a Phase 1 MVP. Do not over-engineer. Do not add
features beyond what is listed below. Production-quality code only:
no TODOs, no placeholders, no mocked logic.

# PROJECT: AgentXray — Phase 1 (MVP)

AgentXray is an open-source observability tool for AI coding agents.
Phase 1 goal: given a single agent session (a sequence of prompts, tool
calls, and file reads against a codebase), produce a local dashboard
that shows exactly where tokens went AND whether each file that was
read actually mattered to the final output.

This is a narrow, shippable slice of a larger vision — do not build
the VS Code extension, replay engine, optimization engine, multi-provider
support, or cloud sync. Those are explicitly out of scope for Phase 1
(see Non-Goals).

# CORE DIFFERENTIATOR (build this — it's the point of Phase 1)

For every FileRead event, compute a "Relevance Score" using two signals:

1. AST symbol overlap: parse the file with Tree-sitter, extract its
   top-level symbols (functions, classes, exports). Parse the agent's
   final response/diff the same way. Score = fraction of the file's
   symbols that appear referenced, called, or modified in the response.
2. Embedding similarity: embed the file's content and the original user
   prompt/task using a local embedding model, store in ChromaDB, and
   compute cosine similarity as a secondary relevance signal.

Combine both into a single 0-1 "Relevance Score" per file read (simple
weighted average, e.g. 0.7 *symbol_overlap + 0.3* embedding_similarity
— make this weighting a config constant, not hardcoded inline).

Files with high token cost AND low relevance score are flagged as
"Wasted Context" — this is the single most important output of Phase 1.

# EVENT SCHEMA (v0 — lock this before writing any other code)

Use SQLite. Table `events`:

- id (TEXT, UUID, PK)
- session_id (TEXT, indexed)
- parent_id (TEXT, nullable, FK to events.id)
- type (TEXT) — one of: PromptStarted, PromptFinished, ToolStarted,
  ToolFinished, FileRead, ResponseFinished
- timestamp (INTEGER, unix ms)
- duration_ms (INTEGER, nullable)
- tokens_in (INTEGER, nullable)
- tokens_out (INTEGER, nullable)
- metadata (TEXT, JSON blob — file path, tool name, symbols found, etc.)

Table `file_relevance`:

- id (TEXT, UUID, PK)
- session_id (TEXT, indexed)
- event_id (TEXT, FK to events.id) — the FileRead event this scores
- file_path (TEXT)
- tokens_cost (INTEGER)
- symbol_overlap_score (REAL)
- embedding_similarity_score (REAL)
- relevance_score (REAL)
- is_wasted (BOOLEAN) — true if relevance_score < 0.2 (configurable threshold)

Write a migration script (plain SQL file + a small Python runner), not
an ORM abstraction layer — this is Phase 1, keep it simple.

Explain in a short ARCHITECTURE.md: why SQLite (not Postgres) for
Phase 1, why this two-table design, and what would need to change to
support multiple concurrent sessions at scale later.

# SDK (Python only for Phase 1)

Package name: `agentxray-sdk`. Requirements:

- A context manager or decorator: `with agentxray.trace_session(name="fix-login-bug"):`
- Wraps the Anthropic Python SDK (messages.create) — intercepts calls,
  records PromptStarted/PromptFinished events with token usage from the
  API response (do not estimate tokens — use the real usage field).
- A `record_file_read(path: str)` function the user calls manually in
  Phase 1 (auto-instrumentation of file I/O is out of scope for now —
  say so explicitly in the README as a known Phase 2 item).
- After session ends, automatically:
  1. Parses each read file with Tree-sitter (support Python and
     TypeScript/JavaScript grammars only for Phase 1).
  2. Extracts symbols, diffs against the final assistant response text.
  3. Computes embedding similarity via a local sentence-transformers
     model (all-MiniLM-L6-v2) stored in a local ChromaDB collection.
  4. Writes rows to `events` and `file_relevance` tables in the local
     SQLite file (default path: `.agentxray/session.db`).
- All of this must work fully offline/locally — no data leaves the
  machine. State this explicitly in the README as a design principle.
- Handle SDK failures gracefully (e.g., Tree-sitter parse errors on a
  malformed file should log a warning and skip scoring that file, not
  crash the whole session).

# BACKEND API (FastAPI)

Endpoints:

- GET /sessions — list all sessions with summary stats (total tokens,
  total cost estimate, file count, wasted-context percentage)
- GET /sessions/{id}/timeline — ordered list of events for a session
- GET /sessions/{id}/files — list of file_relevance rows for a session,
  sortable by relevance_score or tokens_cost
- GET /sessions/{id}/summary — aggregate stats: total tokens, tokens
  spent on wasted context, top 5 most-wasted files

Read-only for Phase 1. No auth needed (local tool). Use Pydantic models
for all responses.

# FRONTEND (React + TypeScript + Tailwind)

Single dashboard page with three panels:

1. **Session list** — table of past sessions, click to open.
2. **Timeline view** — horizontal bar/list of events in order, colored
   by type, showing duration and tokens on hover. Keep this simple —
   not a full zoomable Chrome-DevTools-style timeline yet.
3. **File Relevance panel** — table of files read in the session:
   path, tokens cost, relevance score (as a colored badge: green >0.6,
   yellow 0.2-0.6, red <0.2 = "Wasted"), sortable by cost or relevance.
   Add a simple scatter plot: x = tokens cost, y = relevance score —
   this single chart is the "aha" visual for the whole product, since
   points in the bottom-right (high cost, low relevance) are exactly
   the waste you want to surface.

Dark mode, minimal, no design system dependency beyond Tailwind +
shadcn/ui components you already know from CodePilot AI's frontend.

# FOLDER STRUCTURE

agentxray/
├── sdk/                  # Python SDK package
│   ├── agentxray/
│   │   ├── **init**.py
│   │   ├── tracer.py
│   │   ├── ast_scorer.py
│   │   ├── embedding_scorer.py
│   │   └── storage.py
│   └── pyproject.toml
├── backend/               # FastAPI app
│   ├── main.py
│   ├── routers/
│   ├── models.py
│   └── db.py
├── frontend/               # React + TS
│   └── src/
├── migrations/
│   └── 001_init.sql
├── ARCHITECTURE.md
└── README.md

# TESTING (Phase 1 scope only)

- Unit tests for ast_scorer.py using small fixture files with known
  symbol overlap (assert exact scores on toy examples).
- Unit tests for the SQLite storage layer (write events, read them back).
- One end-to-end test: run a scripted fake "session" (mocked Anthropic
  response, 3 fake file reads with known relevance) and assert the
  dashboard API returns the correct wasted-context percentage.
- No load testing, no fuzzing, no benchmark suite — explicitly deferred.

# NON-GOALS FOR PHASE 1 (do not build these — flag if asked to expand scope)

- Multi-language SDKs (TS/Rust/Go)
- Multi-provider support (Cursor, Cline, Codex, etc.)
- Replay engine, optimization engine, context compression
- VS Code extension, CLI beyond a basic `agentxray serve` command
- Postgres/DuckDB/ClickHouse, cloud sync, auth, encryption
- Auto-instrumentation of file reads (manual `record_file_read()` calls only)

# OUTPUT FORMAT

1. First produce ARCHITECTURE.md explaining the two-table schema,
   why Tree-sitter + embeddings are combined rather than either alone,
   and what changes for Phase 2 multi-session scale.
2. Wait for my review of the schema before writing SDK code.
3. Then build SDK → backend → frontend, in that order, each as a
   working, runnable increment I can test before you continue.

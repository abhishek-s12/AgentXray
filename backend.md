# ROLE

You are a senior backend engineer building a production-quality FastAPI
service. Write complete, working code — no TODOs, no placeholder logic,
no "implement this later" comments. Every function must actually do
what it says. Explain non-obvious decisions in short comments, but don't
pad the code with unnecessary abstraction layers for a Phase 1 MVP.

# PROJECT CONTEXT

This is the backend for AgentXray, a local-first observability tool for
AI coding agent sessions. A Python SDK (built separately) writes events
into a local SQLite database as an agent runs. This backend's job is to
read that data, serve it over a REST API, and run the relevance-scoring
pipeline that flags wasted context. Everything runs locally — no auth,
no multi-tenancy, no cloud dependency.

# TECH STACK

- Python 3.11+
- FastAPI
- SQLite via the standard `sqlite3` module, wrapped in a small repository
  layer — no ORM (SQLAlchemy is overkill for a two-table local DB; explain
  this decision in a one-paragraph comment in db.py)
- Pydantic v2 for request/response models
- pytest + httpx (TestClient) for tests
- uvicorn for local serving

# DATABASE SCHEMA (already fixed — implement exactly this, do not modify)

Table `events`:

- id TEXT PRIMARY KEY
- session_id TEXT NOT NULL
- parent_id TEXT NULL REFERENCES events(id)
- type TEXT NOT NULL  -- PromptStarted | PromptFinished | ToolStarted |
                          ToolFinished | FileRead | ResponseFinished
- timestamp INTEGER NOT NULL  -- unix ms
- duration_ms INTEGER NULL
- tokens_in INTEGER NULL
- tokens_out INTEGER NULL
- metadata TEXT NULL  -- JSON blob

Table `file_relevance`:

- id TEXT PRIMARY KEY
- session_id TEXT NOT NULL
- event_id TEXT NOT NULL REFERENCES events(id)
- file_path TEXT NOT NULL
- tokens_cost INTEGER NOT NULL
- symbol_overlap_score REAL NOT NULL
- embedding_similarity_score REAL NOT NULL
- relevance_score REAL NOT NULL
- is_wasted BOOLEAN NOT NULL

Add indexes on events(session_id), events(parent_id), and
file_relevance(session_id).

Write migrations as plain numbered SQL files in /migrations
(001_init.sql), plus a small `run_migrations.py` that applies any
un-applied migration files in order, tracked via a `_migrations`
table storing filename + applied_at. Idempotent — running it twice
must not error or duplicate schema.

# PROJECT STRUCTURE

backend/
├── main.py                 # FastAPI app instantiation, router mounting, CORS
├── config.py                # Settings via pydantic-settings (DB path, thresholds)
├── db.py                    # Connection handling + repository functions
├── models/
│   ├── __init__.py
│   ├── events.py            # Pydantic models: EventOut, EventCreate (if needed)
│   └── sessions.py          # SessionSummary, FileRelevanceOut, SessionDetail
├── routers/
│   ├── __init__.py
│   ├── sessions.py          # /sessions, /sessions/{id}/*
│   └── health.py            # /health
├── services/
│   ├── __init__.py
│   ├── scoring.py           # aggregate + threshold logic (wasted % calc)
│   └── stats.py             # summary statistics computation
├── migrations/
│   ├── 001_init.sql
│   └── run_migrations.py
├── tests/
│   ├── conftest.py           # test DB fixture (temp SQLite file, seeded rows)
│   ├── test_sessions_api.py
│   ├── test_scoring_service.py
│   └── test_migrations.py
├── requirements.txt
├── Dockerfile
└── README.md

# API ENDPOINTS (implement exactly these for Phase 1)

## GET /health

Returns {"status": "ok", "db_connected": bool}. Actually pings the DB,
don't just hardcode true.

## GET /sessions

Returns a list of session summaries:
[{
  "session_id": str,
  "started_at": int,          # timestamp of first event
  "ended_at": int | null,     # timestamp of last event, null if in progress
  "total_tokens_in": int,
  "total_tokens_out": int,
  "file_count": int,
  "wasted_context_pct": float,   # % of tokens_cost across files where is_wasted=true
  "estimated_cost_usd": float    # see cost calc note below
}]
Sort by started_at descending. Support optional query params:
?limit=50&offset=0 for pagination — default limit 50.

## GET /sessions/{session_id}/timeline

Returns ordered list of all events for that session:
[{
  "id": str, "type": str, "timestamp": int, "duration_ms": int | null,
  "tokens_in": int | null, "tokens_out": int | null,
  "parent_id": str | null, "metadata": dict  # parsed JSON, not raw string
}]
404 if session_id doesn't exist (check against events table, not just
return empty list — distinguish "session not found" from "session with
no events").

## GET /sessions/{session_id}/files

Returns file_relevance rows for the session:
[{
  "file_path": str, "tokens_cost": int, "symbol_overlap_score": float,
  "embedding_similarity_score": float, "relevance_score": float,
  "is_wasted": bool
}]
Support ?sort_by=relevance_score|tokens_cost and ?order=asc|desc,
default sort_by=tokens_cost, order=desc. Validate sort_by against an
allowlist — never interpolate the query param directly into SQL.

## GET /sessions/{session_id}/summary

Returns:
{
  "session_id": str,
  "total_tokens": int,
  "total_tokens_wasted": int,      # sum of tokens_cost where is_wasted=true
  "wasted_context_pct": float,
  "top_wasted_files": [             # top 5 by tokens_cost among is_wasted=true
    {"file_path": str, "tokens_cost": int, "relevance_score": float}
  ],
  "estimated_cost_usd": float
}
404 if session not found.

# COST ESTIMATION

Add a config constant for per-1K-token pricing (default: Claude Sonnet
pricing — make this a config value, not hardcoded in logic, since
pricing changes and users may use different models):
  input: $3.00 / 1M tokens, output: $15.00 / 1M tokens
estimated_cost_usd = (total_tokens_in / 1_000_000 *input_price) +
                     (total_tokens_out / 1_000_000* output_price)
Put these in config.py as overridable settings (env vars), not inline.

# ERROR HANDLING

- Wrap DB access in a repository layer that raises typed exceptions
  (SessionNotFoundError, etc.), caught in routers and converted to
  proper HTTP status codes (404, 500) via FastAPI exception handlers
  in main.py — not scattered try/except in every route.
- Return structured error bodies: {"error": str, "detail": str}.
- Log unexpected exceptions (use Python's `logging`, not print).

# CONFIG (config.py)

Use pydantic-settings, reading from environment variables with sane
defaults:

- DB_PATH (default: ".agentxray/session.db")
- WASTED_RELEVANCE_THRESHOLD (default: 0.2)
- COST_INPUT_PER_MILLION (default: 3.00)
- COST_OUTPUT_PER_MILLION (default: 15.00)
- CORS_ORIGINS (default: ["http://localhost:5173"])

# TESTING REQUIREMENTS

- conftest.py creates a temp SQLite file per test session, runs
  migrations against it, seeds 2 fake sessions with realistic event +
  file_relevance rows (include at least one wasted file and one
  high-relevance file per session), and overrides the DB_PATH setting
  via dependency override — not by monkeypatching global state.
- test_sessions_api.py: test all 4 endpoints, including the 404 cases
  and the sort/pagination params.
- test_scoring_service.py: unit test the wasted-context percentage
  calculation directly against known input rows.
- test_migrations.py: assert running migrations twice is a no-op and
  doesn't error.
- All tests must pass with `pytest` from the backend/ directory with
  zero manual setup beyond `pip install -r requirements.txt`.

# DOCKER

Write a Dockerfile that runs the backend with uvicorn, exposing port
8000, using a multi-stage build to keep the image small. Mount
.agentxray/ as a volume in the accompanying docker run comment in
the README (don't bake the DB into the image).

# README.md

Include: setup instructions (venv, install, run migrations, start
server), a description of each endpoint with example curl commands and
example JSON responses, and a one-paragraph explanation of the
wasted-context scoring model so a new contributor understands what
relevance_score means without reading scoring.py.

# NON-GOALS (do not implement — flag if you're tempted to add these)

- No write/ingest endpoints — the SDK writes directly to SQLite for
  Phase 1, the backend is read-only.
- No auth/API keys.
- No websockets/streaming — polling via GET is fine for Phase 1.
- No SQLAlchemy, no Alembic — the hand-rolled migration runner is
  intentional for this scale.

# OUTPUT ORDER

1. migrations/001_init.sql + run_migrations.py first — show me this
   runs cleanly against a fresh file before continuing.
2. db.py repository layer + config.py.
3. models/ (Pydantic schemas).
4. services/ (scoring.py, stats.py) with unit tests.
5. routers/ + main.py wiring, with integration tests.
6. Dockerfile + README last.
Each step should be a working, testable increment — don't write all
files at once and hand me a wall of code with no way to verify it
incrementally.

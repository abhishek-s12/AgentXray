# ROLE

You are a senior backend engineer extending an existing production
FastAPI service. Do not rewrite or restructure Phase 1 code unless
explicitly told to. Add Phase 2 capabilities cleanly alongside it.
No placeholders, no TODOs, no mocked logic — every function must
actually work.

# PROJECT CONTEXT

Phase 1 already exists: a FastAPI backend serving read-only endpoints
(/sessions, /sessions/{id}/timeline, /sessions/{id}/files,
/sessions/{id}/summary) reading events + file_relevance from a local
SQLite database that the Python SDK writes to directly.

Phase 2 goal: the SDK should be able to push events to this backend
over HTTP instead of writing to SQLite directly, and the frontend
should be able to watch a session's events arrive live via WebSocket.
This enables: remote/cross-machine use (SDK on one machine, dashboard
on another), and a live-updating dashboard while an agent is still
running — including the wasted-context scatter chart updating in
real time as files are scored.

This does NOT change the Phase 1 schema. It adds an ingestion path
and a broadcast path on top of it.

# WHAT'S NEW IN PHASE 2

1. HTTP ingestion API — SDK POSTs events (and file_relevance rows)
   instead of writing SQLite directly.
2. WebSocket endpoint — frontend subscribes to a session_id and
   receives events as they're ingested.
3. Idempotent writes — SDK may retry on network failure; duplicate
   event IDs must not create duplicate rows or double-count tokens.
4. Concurrency-safe SQLite writes — multiple sessions may ingest
   simultaneously; the existing single-file SQLite must handle this
   without corruption or lock errors.
5. Live session state — /sessions list must distinguish sessions that
   are still receiving events ("live") from ones that have ended.
6. Lightweight local auth — since this now accepts writes over a
   network interface (even if just localhost), require a simple
   bearer token, not open to the world by default.

# INGESTION API

## POST /ingest/events

Body: a single event OR a batch (support both — SDK should be able to
send one event immediately for low latency, or batch during high-
throughput bursts):
{
  "events": [
    {
      "id": "uuid",              // required, client-generated —
                                     this is the idempotency key
      "session_id": "string",
      "parent_id": "uuid | null",
      "type": "PromptStarted | PromptFinished | ToolStarted |
                ToolFinished | FileRead | ResponseFinished",
      "timestamp": 1234567890000,
      "duration_ms": 120 | null,
      "tokens_in": 500 | null,
      "tokens_out": 200 | null,
      "metadata": { ... }
    }
  ]
}
Behavior:

- Validate every event against the Phase 1 schema constraints (valid
  type enum, session_id present, timestamp is a reasonable unix ms
  value — reject obviously malformed timestamps rather than silently
  accepting garbage).
- Idempotent insert: use `INSERT OR IGNORE` keyed on event id (primary
  key already enforces uniqueness) — a retried event must not error
  and must not double-write. Return which event ids were newly
  inserted vs already-existed, so the SDK can confirm what landed.
- After successful insert, broadcast each new event to any WebSocket
  subscribers of that session_id (see WebSocket section).
- Response: { "accepted": [event_id, ...], "duplicates": [event_id, ...] }
- 401 if the bearer token is missing/invalid.
- 400 with per-event validation errors if any event in the batch is
  malformed — reject the whole batch atomically (don't partially
  apply a batch; the SDK should resend the corrected batch).

## POST /ingest/file-relevance

Same batch shape, body:
{ "rows": [ { id, session_id, event_id, file_path, tokens_cost,
    symbol_overlap_score, embedding_similarity_score, relevance_score,
    is_wasted }, ... ] }
Same idempotency, validation, and auth rules as above. Broadcast each
new row to WebSocket subscribers as a distinct message type so the
frontend can update the scatter chart incrementally.

## POST /ingest/session-end

Body: { "session_id": "string", "ended_at": 1234567890000 }
Marks a session as finished. Store this in a new small table
`session_status` (session_id PK, started_at, ended_at NULL until this
is called, last_event_at). This is how /sessions distinguishes live
vs ended sessions without inferring it from event gaps.

# SCHEMA ADDITIONS (new table only — do not modify Phase 1 tables)

Table `session_status`:

- session_id TEXT PRIMARY KEY
- started_at INTEGER NOT NULL       -- set on first ingested event
- last_event_at INTEGER NOT NULL    -- updated on every ingest
- ended_at INTEGER NULL             -- set by /ingest/session-end
- is_live BOOLEAN GENERATED ALWAYS AS (ended_at IS NULL) STORED
  (if the SQLite version available doesn't support generated columns,
  compute is_live in application code instead and note this tradeoff
  in a comment)

Write this as migration 002_session_status.sql, applied by the
existing run_migrations.py — do not create a second migration system.

Update GET /sessions to also return `is_live: bool` per session
(session considered "stale-live" and auto-closed if last_event_at is
more than 10 minutes old and session-end was never called — implement
this as a computed check at query time, not a background job, for
Phase 2 simplicity).

# WEBSOCKET API

## WS /ws/sessions/{session_id}

- On connect, validate the bearer token (pass as a query param
  ?token=... since browser WebSocket clients can't set custom headers
  easily — note this tradeoff in a comment and that this is acceptable
  for a local-first tool but would need revisiting for a hosted
  version).
- On connect, first send a backlog message containing all events for
  that session ingested so far (reuse the same repository function as
  the REST timeline endpoint — don't duplicate query logic), so a
  client that connects mid-session isn't missing history.
- After backlog, stream new messages as they're ingested:
  { "type": "event", "data": {...} } for new events
  { "type": "file_relevance", "data": {...} } for new relevance rows
  { "type": "session_ended", "data": { "ended_at": ... } } when
    /ingest/session-end is called for this session
- Handle disconnects cleanly — remove the connection from the
  broadcaster's subscriber list, don't leak references.
- Multiple simultaneous WebSocket clients on the same session_id must
  all receive the same broadcasts (e.g. two browser tabs watching the
  same live session).

Implement the broadcaster as a simple in-process pub/sub (a dict of
session_id → set of active WebSocket connections), not an external
message broker — that's out of scope for Phase 2's local-first scale.
Document this as the scaling limit to revisit if this ever needs to
run as multiple backend processes.

# CONCURRENCY SAFETY

SQLite with multiple concurrent writers (Phase 1 SDK direct-write path
still exists AND the new ingestion path both write to the same file)
needs:

- Enable WAL mode (`PRAGMA journal_mode=WAL;`) on connection setup —
  explain in a comment why WAL specifically fixes the "database is
  locked" errors under concurrent writers.
- Use a short busy_timeout (e.g. 5000ms) so concurrent writes retry
  briefly instead of failing immediately.
- Wrap multi-row batch inserts in a single transaction per request,
  not one transaction per row (explain the throughput difference in a
  comment).

# AUTH

Simple bearer token, not a full auth system:

- Config value AGENTXRAY_INGEST_TOKEN (env var, generated by the CLI
  on first run if not set — for Phase 2, generating this can just be
  documented as a manual step in README, don't build a full CLI yet).
- A FastAPI dependency `require_ingest_token` used only on the
  /ingest/*and /ws/* routes — Phase 1's read-only GET endpoints stay
  open (still a local tool, read access isn't the sensitive part).
- Return 401 with a clear error body if missing/invalid, not a raw
  500.

# UPDATED PROJECT STRUCTURE (additions to Phase 1's backend/)

backend/
├── routers/
│   ├── ingest.py            # NEW: /ingest/events, /ingest/file-relevance,
│   │                            /ingest/session-end
│   └── websocket.py         # NEW: /ws/sessions/{session_id}
├── services/
│   ├── broadcaster.py       # NEW: in-process pub/sub for WS
│   └── ingestion.py         # NEW: validation + idempotent insert logic
├── auth.py                  # NEW: bearer token dependency
├── migrations/
│   └── 002_session_status.sql   # NEW
└── tests/
    ├── test_ingest_api.py         # NEW
    ├── test_websocket.py          # NEW
    ├── test_idempotency.py        # NEW
    └── test_concurrency.py        # NEW

# TESTING REQUIREMENTS

- test_ingest_api.py: valid batch insert, malformed event rejected
  (whole batch), missing/invalid token → 401, session-end marks
  is_live=false correctly.
- test_idempotency.py: send the same event id twice, assert only one
  row exists and the second call reports it as a duplicate, not an error.
- test_websocket.py: connect, assert backlog is received first, then
  assert a new ingested event is pushed to the open connection (use
  FastAPI's TestClient WebSocket support); test two simultaneous
  connections both receive the same broadcast; test clean disconnect
  doesn't crash the broadcaster.
- test_concurrency.py: fire concurrent ingest requests for different
  session_ids using asyncio/threading and assert no "database is
  locked" errors and all rows land correctly. This is the test that
  actually validates the WAL-mode decision — make it real, not trivial.

# NON-GOALS FOR PHASE 2 (do not build)

- No external message broker (Redis/Kafka) for the WebSocket
  broadcaster — in-process only.
- No multi-backend-process support (the pub/sub is single-process by
  design; note this as the scaling ceiling).
- No API-key-per-user system — one shared token for local/small-team
  use is sufficient.
- No automatic session-end detection beyond the simple staleness
  check described above — no background scheduler/cron job yet.
- Postgres/DuckDB/ClickHouse migration — still SQLite, still Phase 3+.

# OUTPUT ORDER

1. migrations/002_session_status.sql — confirm it applies cleanly on
   top of the existing Phase 1 database before continuing.
2. auth.py + services/ingestion.py (validation + idempotent insert
   logic), with test_idempotency.py passing before moving on.
3. routers/ingest.py wired to services/ingestion.py, with
   test_ingest_api.py passing.
4. services/broadcaster.py + routers/websocket.py, with
   test_websocket.py passing.
5. WAL mode + connection tuning in db.py, with test_concurrency.py
   proving it holds up under concurrent writers.
6. Update README with the new ingest/WebSocket API docs and an
   updated architecture note explaining why in-process pub/sub is
   the right call for Phase 2 scale.
Each step must be a working, testable increment.

# ROLE

You are a senior backend engineer extending an existing production
FastAPI service (Phases 1 and 2 already exist and must not be
rewritten). Add Phase 3 capabilities cleanly on top. No placeholders,
no TODOs — every function must actually work and be tested.

# PROJECT CONTEXT

Phase 1: read-only session/timeline/files/summary API over SQLite.
Phase 2: HTTP ingestion + WebSocket live streaming, session_status
table tracking is_live.

Phase 3 goal: turn the flat, ordered event log into a genuine Replay
experience — step-by-step playback with running totals at each point,
time-range/type filtering (the "zoom" and "filter" from your original
Timeline spec), session comparison, bookmarking specific moments, and
exporting a full session bundle. This is read/analysis-layer work only
— no changes to how events are ingested or scored.

# WHAT'S NEW IN PHASE 3

1. GET /sessions/{id}/replay — paginated, filterable event stream
   where each event is annotated with cumulative stats (running token
   totals, running wasted-context % so far) computed at read time.
2. GET /sessions/compare?ids=a,b — side-by-side diff of two sessions'
   summary stats and file overlap.
3. Bookmarks — CRUD for marking specific events with a note, scoped
   per session.
4. GET /sessions/{id}/export — full JSON bundle (events, file
   relevance, summary, bookmarks) as a downloadable, streamed response.

# WHY COMPUTED-ON-READ, NOT PRECOMPUTED/STORED

Cumulative stats (running tokens, running wasted %) are derived
entirely from existing events + file_relevance rows. Storing them as
materialized columns would require invalidation logic every time
Phase 2's ingestion path writes a new event — real complexity for no
benefit at current scale (a single session is at most a few thousand
events). Compute them in a service function on each replay request.
Note in a code comment: if a future phase needs this at "millions of
events" scale (per your original benchmarks goals), the fix is an
incremental cumulative cache keyed by session_id, updated on each
ingest — explicitly deferred, not needed yet.

# SCHEMA ADDITIONS (new table only, no changes to Phase 1/2 tables)

Table `bookmarks`:

- id TEXT PRIMARY KEY
- session_id TEXT NOT NULL
- event_id TEXT NOT NULL REFERENCES events(id)
- note TEXT NOT NULL
- created_at INTEGER NOT NULL

Index on bookmarks(session_id).
Migration file: 003_bookmarks.sql, applied via the existing
run_migrations.py.

# ENDPOINTS

## GET /sessions/{session_id}/replay

Query params:

- cursor (opaque string, base64-encoded event id + timestamp — use
  cursor-based pagination, not offset, since events are append-only
  and offset pagination would produce inconsistent pages if new events
  land mid-scroll during a still-live session)
- limit (default 100, max 500)
- event_types (comma-separated, optional filter e.g.
  "FileRead,ToolStarted" — validate against the known enum, 400 on
  unknown type)
- start_time / end_time (unix ms, optional — filters events to this
  window; this is the backend support for "zoom" in the timeline UI)

Response:
{
  "events": [
    {
      ...all Phase 1 event fields...,
      "cumulative_tokens_in": int,
      "cumulative_tokens_out": int,
      "cumulative_wasted_pct": float   // among file_relevance rows
                                          associated with events up to
                                          and including this one
    }
  ],
  "next_cursor": string | null
}
Cumulative fields are computed by iterating events in session order up
to the current page boundary — implement this as a single service
function `compute_replay_page(session_id, cursor, limit, filters)` in
services/replay.py, fully unit-testable independent of FastAPI.
404 if session_id doesn't exist.

## GET /sessions/compare

Query param: ids (comma-separated, require exactly 2 for Phase 3 —
return 400 with a clear message if not exactly 2; note in a comment
that N-way compare is a natural Phase 4+ extension once the 2-way UI
proves useful, not built now to avoid overcomplicating the response
shape prematurely).
Response:
{
  "sessions": [
    { "session_id": str, "total_tokens": int, "wasted_context_pct": float,
      "estimated_cost_usd": float, "file_count": int, "duration_ms": int }
    // one entry per session_id, same order as requested
  ],
  "file_overlap": {
    "shared_files": [str],           // file_path present in both sessions
    "only_in_first": [str],
    "only_in_second": [str]
  },
  "deltas": {
    "tokens_diff": int,              // session[1].total - session[0].total
    "cost_diff_usd": float,
    "wasted_pct_diff": float
  }
}
404 if either session_id doesn't exist.

## POST /sessions/{session_id}/bookmarks

Body: { "event_id": str, "note": str }

- Validate event_id belongs to session_id (404 if not, don't allow
  cross-session bookmark creation via a stale event_id).
- Validate note is non-empty, cap length (e.g. 1000 chars) — return
  400 on violation.
Response: the created bookmark row, 201.

## GET /sessions/{session_id}/bookmarks

Returns all bookmarks for the session, ordered by created_at.

## DELETE /bookmarks/{bookmark_id}

204 on success, 404 if not found. No auth check beyond Phase 2's
existing pattern (bookmarks are a local-tool convenience feature, not
a security boundary — keep this consistent with Phase 1's read-side
being open).

## GET /sessions/{session_id}/export

Query param: format (only "json" supported in Phase 3 — 400 on
anything else, with a clear message that CSV/other formats are a
future addition).

- Returns a StreamingResponse (not loaded fully into memory) containing:
{
  "session_id": str,
  "exported_at": int,
  "summary": {...same shape as Phase 1 GET /summary...},
  "events": [...all events, unpaginated...],
  "file_relevance": [...all rows...],
  "bookmarks": [...all bookmarks...]
}
Stream by writing each top-level array as a JSON array incrementally
rather than building the whole dict in memory first — explain in a
comment why this matters once sessions have tens of thousands of
events (ties to your original spec's "large repositories, long
sessions" benchmark goals, even though full benchmarking itself is a
later phase).
Set Content-Disposition header so a browser download names the file
`agentxray-{session_id}.json`.

# PROJECT STRUCTURE (additions to existing backend/)

backend/
├── routers/
│   ├── replay.py             # NEW: /sessions/{id}/replay
│   ├── compare.py            # NEW: /sessions/compare
│   ├── bookmarks.py          # NEW: bookmark CRUD
│   └── export.py             # NEW: /sessions/{id}/export
├── services/
│   ├── replay.py              # NEW: compute_replay_page, cursor encode/decode
│   ├── compare.py             # NEW: diff computation
│   └── export.py              # NEW: streaming JSON serialization
├── migrations/
│   └── 003_bookmarks.sql      # NEW
└── tests/
    ├── test_replay_api.py
    ├── test_replay_service.py     # cumulative math tested directly, no HTTP
    ├── test_compare_api.py
    ├── test_bookmarks_api.py
    └── test_export_api.py

# CURSOR IMPLEMENTATION DETAIL

Encode cursor as base64(f"{last_event_timestamp}:{last_event_id}").
On decode, query events where (timestamp, id) > (cursor_timestamp,
cursor_id) using a compound comparison — this handles events sharing
the exact same millisecond timestamp correctly (tie-broken by id),
which naive timestamp-only cursors get wrong. Explain this in a code
comment since it's a subtle correctness point worth documenting for
future contributors.

# TESTING REQUIREMENTS

- test_replay_service.py: feed a known sequence of events + file_relevance
  fixtures directly into compute_replay_page (no HTTP), assert exact
  cumulative_tokens and cumulative_wasted_pct values at each step.
  Include a test for the timestamp-tie cursor edge case explicitly.
- test_replay_api.py: pagination across multiple pages returns all
  events with no duplicates or gaps; event_types filter excludes
  correctly; start_time/end_time window excludes correctly; 404 for
  unknown session.
- test_compare_api.py: exactly-2 validation (400 for 1 or 3 ids),
  file_overlap correctness against fixture sessions with known
  overlapping/non-overlapping files, 404 if either session missing.
- test_bookmarks_api.py: create/list/delete, cross-session event_id
  rejected with 404, note length validation.
- test_export_api.py: exported JSON is valid and complete against a
  fixture session; assert streaming doesn't buffer the entire payload
  in memory (can assert via response streaming behavior in the test
  client rather than literal memory profiling for Phase 3 scope).

# NON-GOALS FOR PHASE 3 (do not build)

- No N-way (3+) session compare — capped at exactly 2.
- No CSV/other export formats — JSON only.
- No materialized/cached cumulative stats — computed on read only.
- No full Context Engine graph (what entered/left context and why) —
  that's still a later phase per the original roadmap; Phase 3 only
  adds cumulative token/waste stats to the existing event stream.
- No playback speed control or video-like scrubbing UI — that's a
  frontend-only concern layered on top of this paginated API.

# OUTPUT ORDER

1. migrations/003_bookmarks.sql — confirm applies cleanly on top of
   the existing Phase 1+2 database.
2. services/replay.py + test_replay_service.py — get the cumulative
   math and cursor logic fully correct and tested before any HTTP layer.
3. routers/replay.py + test_replay_api.py.
4. services/compare.py + routers/compare.py + test_compare_api.py.
5. routers/bookmarks.py + test_bookmarks_api.py.
6. services/export.py + routers/export.py + test_export_api.py.
7. Update README with the new endpoints and a short note on why
   cumulative stats are computed on read.
Each step must be a working, testable increment.

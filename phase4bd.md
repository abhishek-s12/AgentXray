# ROLE

You are a senior backend engineer extending an existing production
FastAPI service (Phases 1-3 already exist and must not be rewritten).
Add Phase 4 capabilities cleanly on top. No placeholders, no TODOs —
every function must actually work and be tested.

# PROJECT CONTEXT

Phase 1: events + file_relevance tables, read-only session API.
Phase 2: HTTP ingestion, WebSocket live streaming, session_status.
Phase 3: cursor-paginated replay with cumulative stats, session
compare, bookmarks, export.

Phase 4 goal: two new capabilities.

1. Context Engine — track what was actually IN the agent's context
   window over time (files, tool outputs, memory, system prompt), when
   it entered, why, how long it stayed, and when/why it was removed —
   answering "why did my context balloon to 40K tokens by message 12?"
2. Waste Detector — a deterministic rule engine that scans a finished
   (or in-progress) session's events and produces concrete, explained
   findings like "README.md was read 4 times in this session" with an
   actionable suggestion, not a vague score.

Both are read/analysis-layer additions. Per your design principle
"store raw facts, never opinions" — the Context Engine stores only
what actually happened (ContextAdded/ContextRemoved as facts), and the
Waste Detector's findings are clearly separated from raw events as
derived, re-runnable analysis output, not baked into the event log
itself.

# PART A: CONTEXT ENGINE

## New event types (extends the existing `type` enum used across

Phases 1-3 — this is additive, not a breaking change, since `type` is
a validated string, not a DB-level constraint)

- ContextAdded — something entered the context window
- ContextRemoved — something left the context window (evicted,
  compressed, or explicitly dropped)

Both carry rich `metadata`:
ContextAdded metadata: { "item_type": "file" | "tool_output" |
  "memory" | "system_prompt" | "conversation_turn", "item_ref": string
  (e.g. file path, tool call id), "tokens": int, "reason": string
  (e.g. "read for symbol lookup", "included in initial system prompt") }
ContextRemoved metadata: { "item_type": ..., "item_ref": string,
  "reason": "evicted_lru" | "compressed" | "explicitly_dropped" |
  "session_ended", "tokens_freed": int }

The SDK (already built in Phase 1) needs a small addition here — note
this explicitly to the user, don't silently assume it exists:
`record_context_change(item_type, item_ref, tokens, added: bool, reason: str)`
This is a Phase 4 SDK follow-up, flag it clearly in your output rather
than assuming it's already wired up.

## GET /sessions/{session_id}/context

Response:
{
  "session_id": str,
  "timeline": [
    { "item_ref": str, "item_type": str, "entered_at": int,
      "removed_at": int | null,   // null = still in context at
                                      session end or currently live
      "duration_ms": int | null,
      "tokens": int,
      "add_reason": str,
      "remove_reason": str | null }
  ],
  "context_size_over_time": [
    { "timestamp": int, "total_tokens_in_context": int }
    // one point per ContextAdded/ContextRemoved event, running total
  ],
  "peak_context_tokens": int,
  "peak_context_at": int   // timestamp of the peak
}
Implementation: reconstruct this by scanning ContextAdded/
ContextRemoved events in order per session (same pattern as Phase 3's
cumulative replay math — computed on read, not materialized, for the
same reasons: no invalidation complexity at current scale). Pair each
ContextAdded with its corresponding ContextRemoved by item_ref (last
add before a given remove — if an item_ref is added, removed, then
added again, treat these as distinct timeline entries, not one merged
entry — a file re-read after eviction is a meaningfully different
event from continuous residency).
404 if session_id doesn't exist.

## GET /sessions/{session_id}/context/graph

A simplified dependency-style view for visualization: groups context
items by item_type and returns aggregate stats per type:
{
  "by_type": [
    { "item_type": str, "total_items": int, "total_tokens": int,
      "avg_duration_ms": float, "still_active_count": int }
  ]
}
This is the data backing a "where is my context budget actually going"
breakdown — deliberately simple aggregation, not a full graph
database; note in a comment that a true dependency/reference graph
between context items (e.g. "this file was added because that grep
found it") requires call-graph data from the Tree-sitter static
analysis work, which is out of scope for Phase 4 and belongs with the
File Analyzer's dependency graph work in a later phase.

# PART B: WASTE DETECTOR

## Design: deterministic rules, not ML/heuristic scoring

Each rule is a pure function: (events, file_relevance_rows) → list of
Finding. Rules run independently and their outputs are combined. This
keeps the system inspectable and debuggable — a user can see exactly
which rule fired and why, matching your "reproducible analysis"
principle. Do not build a generic scoring model here; that's explicitly
what makes this different from (and more trustworthy than) a black-box
"waste score."

## Rules to implement for Phase 4 (from your original spec's list —

this is the full set, not a subset):

1. `repeated_file_reads` — same file_path read 3+ times in one session
2. `repeated_tool_calls` — same tool name + same args (hash the args)
   called 3+ times
3. `repeated_grep_or_search` — Search/grep-type tool called with
   overlapping/identical query strings 2+ times
4. `unused_large_file` — file read with tokens_cost > configurable
   threshold (default 2000) AND relevance_score < wasted threshold
   (reuse Phase 1's WASTED_RELEVANCE_THRESHOLD config)
5. `huge_lockfile_read` — file_path matching known lockfile patterns
   (package-lock.json, yarn.lock, Cargo.lock, poetry.lock, etc. — keep
   this pattern list in config, not hardcoded inline) with tokens_cost
   above a threshold
6. `repeated_readme_or_docs` — same documentation-pattern file
   (README*, CHANGELOG*, docs/**) read multiple times across the session
7. `large_terminal_output` — ToolFinished event with output token count
   above a configurable threshold (default 5000)

Each rule returns Finding objects:
{
  "rule_id": str,
  "severity": "low" | "medium" | "high",
  "title": str,                    // e.g. "README.md read 4 times"
  "description": str,              // human-readable explanation
  "related_event_ids": [str],
  "estimated_wasted_tokens": int,
  "suggestion": str                 // concrete, actionable —
                                        e.g. "Cache this file's content
                                        after the first read within a
                                        session" not vague advice
}

## Rule engine service (services/waste_detector.py)

- `run_all_rules(session_id) -> list[Finding]` — fetches events +
  file_relevance for the session once, runs all 7 rules against the
  same data, concatenates findings.
- Each rule is its own function in the same file (or a rules/
  submodule if it grows — keep flat for Phase 4's 7 rules, don't
  over-engineer a plugin system yet; note in a comment that true
  plugin-based custom rules are the natural Phase 5+ extension once
  there's a concrete second consumer of this interface).
- Deterministic and side-effect-free — same input always produces
  same findings, critical for testability and for user trust in the
  tool.

## Schema addition

Table `waste_findings` (cached results, recomputed on demand — not a
raw fact log, explicitly a derived-analysis cache, store a
computed_at timestamp so staleness is visible):

- id TEXT PRIMARY KEY
- session_id TEXT NOT NULL
- rule_id TEXT NOT NULL
- severity TEXT NOT NULL
- title TEXT NOT NULL
- description TEXT NOT NULL
- related_event_ids TEXT NOT NULL   -- JSON array
- estimated_wasted_tokens INTEGER NOT NULL
- suggestion TEXT NOT NULL
- computed_at INTEGER NOT NULL
Index on waste_findings(session_id).
Migration: 004_waste_findings.sql.

## GET /sessions/{session_id}/waste-findings

- If findings exist and computed_at is after the session's
  last_event_at (from Phase 2's session_status), return the cached
  rows.
- Otherwise (stale or missing), run `run_all_rules`, delete old rows
  for this session_id, insert the new findings, and return them. This
  recompute-on-stale pattern keeps things simple without needing a
  background job scheduler — acceptable at Phase 4 scale, note the
  tradeoff in a comment.
- Response: list of Finding objects, sorted by severity (high first)
  then estimated_wasted_tokens descending.
- 404 if session doesn't exist.

## POST /sessions/{session_id}/waste-findings/recompute

Forces recomputation regardless of cache staleness — useful for
testing and for a "refresh" button in the UI. Same response shape.

# PROJECT STRUCTURE (additions)

backend/
├── routers/
│   ├── context.py             # NEW: /sessions/{id}/context, /context/graph
│   └── waste_findings.py      # NEW: GET + recompute POST
├── services/
│   ├── context_engine.py      # NEW: timeline reconstruction, aggregation
│   └── waste_detector.py      # NEW: rule engine + all 7 rules
├── config.py                  # MODIFY: add lockfile patterns, doc
│                                  patterns, large-output threshold,
│                                  large-file threshold as settings
├── migrations/
│   └── 004_waste_findings.sql # NEW
└── tests/
    ├── test_context_api.py
    ├── test_context_engine_service.py
    ├── test_waste_detector_rules.py    # one test per rule, each
    │                                      against a crafted fixture
    │                                      that should and shouldn't
    │                                      trigger it
    └── test_waste_findings_api.py

# TESTING REQUIREMENTS

- test_context_engine_service.py: construct fixture ContextAdded/
  ContextRemoved event sequences (including the "added, removed,
  re-added" case) and assert exact timeline entries, context_size_over_time
  values, and peak_context_tokens/peak_context_at.
- test_waste_detector_rules.py: for EACH of the 7 rules, one fixture
  that should trigger it and one that should NOT (e.g. 2 repeated
  reads should not trigger repeated_file_reads at a 3+ threshold, 3
  should). This is the most important test file in Phase 4 — these
  rules are the product's credibility, get every boundary condition right.
- test_waste_findings_api.py: cache hit vs recompute-on-stale behavior
  (mock/advance last_event_at to test staleness), recompute endpoint
  always recomputes regardless of cache state, 404 for unknown session.
- test_context_api.py: 404 handling, empty-context session (no
  ContextAdded events yet) returns empty timeline gracefully rather
  than erroring.

# NON-GOALS FOR PHASE 4 (do not build)

- No true dependency/call graph between context items — aggregate
  stats only, full graph work belongs with Tree-sitter File Analyzer
  work in a later phase.
- No plugin system for custom waste-detector rules — 7 built-in rules,
  flat file, no extension mechanism yet.
- No background job/scheduler for waste-finding computation — cache-
  and-recompute-on-read only.
- No automatic "fix this for me" actions — findings are suggestions
  only, per your original spec's "optimization must always be
  optional, never silently modify" principle. This is analysis, not
  the separate Optimization Engine from your roadmap (that's a later,
  distinct phase).

# OUTPUT ORDER

1. migrations/004_waste_findings.sql — confirm applies cleanly on top
   of the existing database.
2. config.py additions (thresholds, patterns) — these are referenced
   by both parts, get them right first.
3. services/context_engine.py + test_context_engine_service.py — get
   the timeline/pairing/peak-tracking logic fully correct and tested
   before any HTTP layer.
4. routers/context.py + test_context_api.py.
5. services/waste_detector.py (all 7 rules) + test_waste_detector_rules.py
   — do not move on until every rule has a passing trigger case and a
   passing non-trigger case.
6. routers/waste_findings.py + test_waste_findings_api.py.
7. Update README: document each of the 7 rules in plain language (so a
   user reading a finding understands what triggered it without
   reading source), and explain the context-timeline pairing logic.
Each step must be a working, testable increment.

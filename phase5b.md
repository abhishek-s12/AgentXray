# ROLE

You are a senior backend engineer extending an existing production
FastAPI service (Phases 1-4 already exist and must not be rewritten).
Add Phase 5 capabilities cleanly on top. No placeholders, no TODOs —
every function must actually work and be tested.

# PROJECT CONTEXT

Phases 1-4 exist: events/file_relevance/session_status/bookmarks/
waste_findings tables, ingestion API, WebSocket live streaming, replay
with cumulative stats, session compare, context engine, deterministic
waste-detector rules. All of this was built and tested against a
single implicit provider (Anthropic/Claude, via the Phase 1 Python SDK).

Phase 5 goal: make the backend genuinely provider-agnostic. Different
agent tools (Cursor, Cline, Codex, OpenHands, Aider, Continue, OpenAI
Responses API, Gemini API, Ollama, LangGraph, CrewAI) have different
event shapes, different token accounting (e.g. OpenAI's
prompt/completion/reasoning tokens vs Anthropic's input/output vs
Ollama having no cost at all), and different tool-call conventions.
The backend must accept a normalized event format regardless of
source, track provider/model explicitly (not just buried in metadata),
and support cost estimation per-provider instead of one hardcoded
Anthropic pricing constant.

This phase does NOT mean building 10 separate adapters here — adapters
are SDK-side (wrapping each provider's actual API/CLI). The backend's
job is: (1) accept a well-defined normalized event envelope with
explicit provider/model fields, (2) validate it per-provider where
shapes differ (e.g. reasoning_tokens only meaningful for o-series/
Gemini-thinking models), (3) do per-provider cost calculation, and
(4) support filtering/comparing sessions by provider. One reference
adapter (OpenAI Responses API) is built end-to-end here as the proof
this normalization actually works; the rest follow the same contract
in later SDK work.

# SCHEMA CHANGES

## Modify `events` table (new migration, do not alter existing columns)

Add columns via ALTER TABLE in migration 005:

- provider TEXT NOT NULL DEFAULT 'anthropic'   -- 'anthropic' | 'openai'
  | 'gemini' | 'ollama' | 'custom'
- model TEXT NULL                               -- e.g. "claude-sonnet-4-6",
                                                    "gpt-5", "gemini-3-pro"
- reasoning_tokens INTEGER NULL                 -- only populated for
                                                    providers/models that
                                                    expose this (o-series,
                                                    Gemini thinking mode)
Backfill existing rows with provider='anthropic' as part of the
migration (explicit UPDATE statement, don't leave existing rows NULL).
Add index on events(session_id, provider) since provider-filtered
queries will be common (per-provider dashboards, compare-across-provider).

## New table `provider_pricing`

Rather than hardcoding pricing constants in config.py (Phase 1's
approach, fine for one provider, wrong once there are several with
different and changing prices):

- provider TEXT NOT NULL
- model TEXT NOT NULL
- input_price_per_million REAL NOT NULL
- output_price_per_million REAL NOT NULL
- reasoning_price_per_million REAL NULL
- effective_from INTEGER NOT NULL   -- unix ms, supports price changes
                                        over time without losing
                                        historical cost accuracy
PRIMARY KEY (provider, model, effective_from)
Seed this table via migration with known current pricing for: Claude
Sonnet 4.6, Claude Opus 4.6, GPT-5, GPT-5-mini, Gemini 3 Pro, Gemini 3
Flash, and a $0/$0 "ollama"/"local" entry since local models have no
API cost. Note in a comment that this table is meant to be updated
via a small seed script when prices change, not via code deploys —
sketch a `scripts/update_pricing.py` that upserts a new
effective_from row (superseding, not deleting, old rows, so historical
sessions still cost-calculate against the price that was actually in
effect when they ran).

Migration file: 005_multi_provider.sql

# NORMALIZED EVENT ENVELOPE (the core Phase 5 contract)

Extend the existing POST /ingest/events schema (additive fields, all
optional except provider which now has a required-with-default
behavior — see validation below):
{
  "events": [
    {
      ...all Phase 1-2 fields (id, session_id, parent_id, type,
      timestamp, duration_ms, tokens_in, tokens_out, metadata)...,
      "provider": "anthropic" | "openai" | "gemini" | "ollama" | "custom",
      "model": "string | null",
      "reasoning_tokens": "int | null"
    }
  ]
}

- If provider is omitted, default to "anthropic" (preserves backward
  compatibility with existing Phase 1 SDK calls — do not break existing
  ingestion).
- Validate provider against the known enum; unknown values are
  accepted as "custom" with the literal string preserved in metadata
  rather than rejected outright — per your original spec's "language
  agnostic, provider agnostic" principle, an unrecognized provider
  should degrade gracefully, not hard-fail ingestion for a legitimate
  new integration someone is experimenting with.
- reasoning_tokens is accepted for any provider (don't restrict at the
  schema level which providers can send it — some future model might
  add reasoning tokens; validating this at the business-logic layer
  would be premature and brittle).

# COST CALCULATION SERVICE (services/cost_calculator.py)

Replace Phase 1's single hardcoded pricing constants with a lookup:
`get_cost(provider: str, model: str | None, timestamp: int,
  tokens_in: int, tokens_out: int, reasoning_tokens: int | None) -> float`

- Looks up provider_pricing for the given provider+model where
  effective_from <= timestamp, taking the most recent matching row.
- Falls back to a configurable default rate (config.py:
  DEFAULT_UNKNOWN_PROVIDER_COST_PER_MILLION, e.g. treat unknown/custom
  providers as $0 with a note, since we can't know their pricing —
  don't guess a number and silently misrepresent cost).
- If model is null or not found in provider_pricing for that provider,
  fall back to a per-provider average/default row (seed one
  "default" model row per provider in the migration) rather than
  erroring — cost estimation should degrade to "approximate" rather
  than break entirely.
- This function replaces the inline cost math currently duplicated
  across GET /sessions, GET /summary, and the Phase 2 frontend's
  client-side mirror calc — refactor those call sites to use this
  single service function. Flag this refactor explicitly since it
  touches Phase 1/2 code paths (allowed here, since it's fixing
  duplicated logic, not changing behavior for existing single-provider
  data).

# UPDATED ENDPOINTS

## GET /sessions — add provider filter

New query param: ?provider=anthropic (optional). Response objects gain
a `provider` field (the dominant/first provider used in that session —
sessions are expected to be single-provider in practice, but don't
hard-assume this at the schema level; if a session genuinely mixes
providers, report the provider of the first event and note this
edge case in a comment rather than silently picking one arbitrarily).

## GET /sessions/{id}/summary — add per-provider cost breakdown

Add field: "cost_by_provider": [{ "provider": str, "model": str | null,
  "tokens_in": int, "tokens_out": int, "reasoning_tokens": int,
  "cost_usd": float }] — a session could plausibly involve multiple
models within one agent run (e.g. a cheap model for search, a stronger
one for the final edit); this breakdown should reflect that accurately
rather than assuming one model per session.

## GET /sessions/compare — allow cross-provider comparison

No endpoint shape change needed (still exactly 2 session ids), but
add a `provider` field to each session's stats block in the response
so the frontend can visually flag when comparing across different
providers (e.g. "Claude vs GPT-5 on the same task") — this is
genuinely one of the most interesting uses of Compare once multi-
provider data exists, make sure nothing in the existing implementation
accidentally assumes same-provider comparison.

## NEW: GET /providers/pricing

Returns the current effective pricing table (most recent
effective_from row per provider+model) — used by the frontend to
display "as of" pricing transparently rather than hiding cost
assumptions. No auth needed (read-only, same as other GETs).

# REFERENCE ADAPTER: OpenAI Responses API (proof of concept)

Build one complete example showing the normalization actually works
end-to-end — a small standalone Python script/module
(sdk/agentxray/adapters/openai_responses.py) that:

- Wraps a call to the OpenAI Responses API.
- Extracts token usage from the actual response object (input tokens,
  output tokens, and reasoning tokens if present for o-series models —
  do not estimate, use the real usage field, same principle as Phase
  1's Anthropic wrapper).
- Emits events via the existing ingestion client with provider="openai",
  model=<actual model string from the response>, reasoning_tokens
  populated when available.
- Include one integration test that runs this against a real (or
  properly mocked, if no API key available in test environment)
  OpenAI Responses call and asserts the ingested event has correct
  provider/model/reasoning_tokens fields.
Note explicitly in output: this is the ONE reference adapter for
Phase 5; Cursor/Cline/Codex/Gemini/Ollama/LangGraph/CrewAI adapters
follow the identical pattern and are intentionally deferred to
follow-up work, not built now — building all of them before validating
the normalization contract with one real example would be premature.

# PROJECT STRUCTURE (additions)

backend/
├── routers/
│   └── providers.py            # NEW: GET /providers/pricing
├── services/
│   └── cost_calculator.py      # NEW: provider-aware cost lookup,
│                                    replaces inline calc in existing
│                                    sessions.py / summary logic
├── migrations/
│   └── 005_multi_provider.sql  # NEW: schema + provider_pricing seed
├── scripts/
│   └── update_pricing.py       # NEW: upsert new pricing rows
sdk/agentxray/adapters/
└── openai_responses.py         # NEW: reference adapter
tests/
├── test_multi_provider_ingest.py
├── test_cost_calculator.py
├── test_provider_pricing_api.py
└── test_openai_adapter.py       # in sdk/ test suite

# TESTING REQUIREMENTS

- test_cost_calculator.py: exact cost math for known
  provider+model+timestamp combos; correct fallback to default model
  row when model is null/unknown; correct historical pricing lookup
  when effective_from has multiple rows for the same provider+model
  (assert it picks the one in effect at the given timestamp, not
  always the latest).
- test_multi_provider_ingest.py: event with no provider field defaults
  to anthropic (backward compat); unknown provider string accepted as
  custom, not rejected; reasoning_tokens accepted for any provider.
- test_provider_pricing_api.py: returns current effective rows only,
  not superseded historical ones.
- test_openai_adapter.py: mocked OpenAI Responses call produces a
  correctly normalized event (provider, model, reasoning_tokens
  populated from the real response shape).
- Regression: existing Phase 1-4 tests must all still pass unchanged
  against the migrated schema (provider defaulting to 'anthropic'
  must not break any existing assertion) — run the full existing test
  suite as part of this phase's verification, not just new tests.

# NON-GOALS FOR PHASE 5 (do not build)

- Do not build Cursor/Cline/Codex/Gemini/Ollama/LangGraph/CrewAI
  adapters yet — one reference adapter (OpenAI Responses) only.
- No automatic provider detection/inference from raw API responses —
  the SDK/adapter always explicitly states its provider, never guessed
  from response shape.
- No per-organization custom pricing overrides — one global
  provider_pricing table, no multi-tenant pricing config.
- No UI for editing pricing — update_pricing.py script only, no admin
  panel.

# OUTPUT ORDER

1. migrations/005_multi_provider.sql — schema changes, backfill, and
   pricing seed data; confirm it applies cleanly on top of the
   existing database and all Phase 1-4 tests still pass afterward.
2. services/cost_calculator.py + test_cost_calculator.py — get pricing
   lookup and historical effective_from logic fully correct before
   refactoring existing call sites to use it.
3. Refactor GET /sessions, /summary to use cost_calculator.py instead
   of inline math — confirm no behavior change for existing
   single-provider data (same cost numbers as before migration).
4. Ingestion validation changes for provider/model/reasoning_tokens +
   test_multi_provider_ingest.py.
5. routers/providers.py + test_provider_pricing_api.py.
6. sdk/agentxray/adapters/openai_responses.py + test_openai_adapter.py.
7. Update README + ARCHITECTURE.md: document the provider-agnostic
   event contract so a future contributor building a Cline or Gemini
   adapter knows exactly what fields to populate without reading this
   whole prompt again.
Each step must be a working, testable increment.

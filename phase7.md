# ROLE

You are a senior backend engineer extending an existing production
FastAPI service (Phases 1-6 already exist and must not be rewritten
for their SQLite behavior — this phase makes storage swappable, it
does not force a migration on existing SQLite users). No placeholders,
no TODOs — every function must actually work and be tested against
both backends.

# PROJECT CONTEXT

Phases 1-6 exist, all built directly against raw SQLite (sqlite3
module, hand-rolled queries in db.py and scattered repository
functions). This has worked well for single-user local use, but every
query and migration file currently assumes SQLite-specific syntax
(e.g. INSERT OR IGNORE, generated columns) and a single-file,
single-writer model.

Phase 7 goal: introduce a storage abstraction layer so the backend can
run against SQLite (default, local/single-user) OR Postgres (opt-in,
for shared/team/server deployments), without changing any router or
service-layer code that calls the repository functions. This is
infrastructure work — no new user-facing features, no new endpoints.
Correctness and zero behavior change for existing SQLite users are the
success criteria.

# WHY POSTGRES ONLY FOR PHASE 7 (not DuckDB/ClickHouse)

Postgres solves the actual current limitation: concurrent multi-user
writes and a real network-accessible database for team deployments.
DuckDB (analytical/embedded, still single-machine) and ClickHouse
(distributed, enterprise-scale) solve different problems — read-heavy
analytics at very large event volumes — that AgentXray doesn't have
yet (no user is at "millions of events" scale). Building all three now
would mean testing and maintaining three storage implementations
against a use case that only needs one. Explicitly defer DuckDB/
ClickHouse to a future phase, revisited only once real usage data
shows SQLite+Postgres isn't enough.

# STORAGE ABSTRACTION DESIGN

## Interface (db/base.py)

Define an abstract `StorageBackend` class (Python ABC) with methods
matching every existing repository operation used across Phases 1-6 —
do not invent a generic ORM-style interface, mirror the actual
operations already in use:

- get_session(session_id) -> SessionRow | None
- list_sessions(provider filter, limit, offset) -> list[SessionRow]
- insert_events(events: list[EventRow]) -> InsertResult (accepted/duplicates)
- get_events_page(session_id, cursor, limit, filters) -> (events, next_cursor)
- insert_file_relevance(rows) -> InsertResult
- get_file_relevance(session_id, sort_by, order) -> list[FileRelevanceRow]
- upsert_session_status(session_id, ...) -> None
- get_session_status(session_id) -> SessionStatusRow | None
- ...continue for bookmarks, waste_findings, context events,
  optimization_plans, provider_pricing — every table/operation
  introduced across Phases 1-6.
Each method's signature and return type must exactly match what the
existing service layer already expects — this phase changes the
implementation underneath, not the contract above it.

## SQLite implementation (db/sqlite_backend.py)

Move the EXISTING SQLite logic from db.py into this class, implementing
StorageBackend. This should be close to a mechanical refactor — same
SQL, same WAL-mode/busy_timeout config from Phase 2 — organized behind
the interface rather than as free functions. Verify behavior is
byte-for-byte identical by running the full existing Phase 1-6 test
suite against this refactored implementation before writing any
Postgres code.

## Postgres implementation (db/postgres_backend.py)

- Use asyncpg or psycopg3 (pick one, explain the choice — prefer
  psycopg3 for its sync/async flexibility and mature ecosystem, note
  this as a judgment call in a comment) with a connection pool
  (not one connection per request).
- Translate SQLite-specific SQL to Postgres equivalents:
  - INSERT OR IGNORE -> INSERT ... ON CONFLICT DO NOTHING
  - AUTOINCREMENT/rowid patterns -> Postgres SERIAL/IDENTITY where used
  - Generated columns (Phase 2's is_live) -> Postgres GENERATED ALWAYS
    AS (...) STORED, supported natively — this actually gets cleaner
    on Postgres, note this in a comment
  - JSON metadata columns -> use Postgres JSONB instead of TEXT, and
    implement JSON parsing/serialization at the query boundary so the
    service layer still receives plain Python dicts either way
- Concurrency: no WAL-mode equivalent needed — Postgres's MVCC handles
  concurrent writers natively; note in a comment that this is precisely
  why Phase 7 exists, this is the concurrency ceiling SQLite hits that
  Postgres does not.
- Implement the exact same InsertResult idempotency semantics as
  SQLite's (accepted/duplicate ids returned identically) — the
  ingestion API's behavior (from Phase 2) must not change based on
  which backend is configured.

## Backend selection (config.py + db/factory.py)

- New config value: STORAGE_BACKEND ("sqlite" | "postgres"), default
  "sqlite" — existing deployments must work with zero config changes.
- If "postgres", require DATABASE_URL (standard postgres:// connection
  string) — fail fast at startup with a clear error if
  STORAGE_BACKEND=postgres but DATABASE_URL is missing, don't fail
  confusingly on the first query.
- `get_storage_backend() -> StorageBackend` factory function, called
  once at app startup (FastAPI lifespan/dependency), injected into
  routers via FastAPI's dependency injection — replace direct db.py
  imports across all Phase 1-6 routers with this injected dependency.
  This touches existing router files; flag this explicitly as an
  intentional Phase 7 refactor, not scope creep — it's required to
  make the abstraction real rather than cosmetic.

# MIGRATION SCHEMA FOR POSTGRES

Translate all 6 existing SQLite migration files (001-006) into an
equivalent Postgres migration set (db/migrations/postgres/001-006),
preserving the same logical schema (same tables, same columns, same
constraints) with Postgres-native types (JSONB not TEXT for metadata/
plan_json, proper BOOLEAN not SQLite's 0/1 integers, TIMESTAMP or
BIGINT consistently for the unix-ms timestamp fields — pick BIGINT to
match the existing unix-ms convention rather than switching to
Postgres TIMESTAMP, to avoid a timezone-handling rewrite across every
service function that currently does integer math on timestamps).
Use a real migration tool for Postgres rather than the hand-rolled
runner (recommend and use Alembic here — note in a comment that this
is a deliberate divergence from Phase 1's "no ORM/Alembic" decision,
justified because Postgres migrations benefit from proper up/down
support and schema versioning in ways a 2-table SQLite file didn't).

# SQLITE -> POSTGRES DATA MIGRATION TOOL (scripts/migrate_to_postgres.py)

A standalone script (not a service the API depends on) that:

- Reads all rows from an existing SQLite file across all Phase 1-6
  tables.
- Connects to a target Postgres database (already migrated to the
  Postgres schema via Alembic).
- Bulk-inserts all data, preserving exact ids/timestamps (do not
  regenerate ids — this is a data migration, not a re-ingestion).
- Runs in a single transaction per table; on any failure, rolls back
  that table's insert and reports which table failed, rather than
  leaving a partially migrated database with no clear indication of
  what succeeded.
- Prints a summary at the end: row counts migrated per table, and a
  final consistency check (row counts match between source SQLite and
  target Postgres per table).
- This is explicitly a one-time, manually-run tool — not something
  the API triggers automatically, since moving someone's existing
  local data is a deliberate action a user takes knowingly.

# PROJECT STRUCTURE (additions/reorganization)

backend/
├── db/
│   ├── base.py                    # NEW: StorageBackend ABC
│   ├── sqlite_backend.py          # NEW: existing logic, refactored
│   │                                  behind the interface
│   ├── postgres_backend.py        # NEW
│   ├── factory.py                 # NEW: get_storage_backend()
│   └── migrations/
│       ├── sqlite/                # MOVED: existing 001-006.sql
│       └── postgres/              # NEW: Alembic migration set
├── scripts/
│   └── migrate_to_postgres.py     # NEW
├── config.py                      # MODIFY: STORAGE_BACKEND, DATABASE_URL
└── tests/
    ├── test_storage_backend_contract.py  # NEW: shared test suite run
    │                                         against BOTH backends
    ├── test_postgres_backend.py           # NEW: Postgres-specific
    │                                         behavior (JSONB handling,
    │                                         connection pool config)
    └── test_migrate_to_postgres.py        # NEW

# CRITICAL TESTING REQUIREMENT: SHARED CONTRACT TEST SUITE

Write test_storage_backend_contract.py as a parametrized test suite
(pytest fixtures/parametrize) that runs the SAME set of assertions
against both SqliteBackend and PostgresBackend instances — insert
events, verify idempotency, paginate, filter, etc. This is the single
most important test file in Phase 7: it's the proof that the
abstraction is real and both backends behave identically from the
service layer's point of view, not just superficially similar.
Requires a real Postgres instance for CI (use a docker-compose test
service or testcontainers-python — do not skip Postgres tests in CI
just because it's more setup than SQLite; an untested backend
implementation is not a shippable one).

- test_postgres_backend.py: connection pool behaves correctly under
  concurrent requests (the actual point of this phase — prove
  concurrent writers work without SQLite's lock contention); JSONB
  metadata round-trips correctly as Python dicts, not raw strings.
- test_migrate_to_postgres.py: run against a small fixture SQLite
  file, migrate to a test Postgres instance, assert row counts and
  spot-check field values match exactly; assert a deliberately
  corrupted/partial source table causes a clean rollback with a clear
  error, not a silent partial migration.
- Regression: the FULL existing Phase 1-6 test suite must pass
  unchanged when run against SqliteBackend (default) — this proves
  the refactor didn't change SQLite behavior for existing users.

# DOCKER / DEPLOYMENT

Update the existing Dockerfile/docker-compose to support both modes:
add a docker-compose.postgres.yml variant with a Postgres service
alongside the backend, environment variables wired for
STORAGE_BACKEND=postgres + DATABASE_URL. Keep the existing SQLite
Docker setup as the default/simplest path — Postgres setup is opt-in,
documented as the "team/server deployment" path in README, not
presented as a required upgrade.

# NON-GOALS FOR PHASE 7 (do not build)

- No DuckDB or ClickHouse support — explicitly deferred, revisit only
  if real usage demands analytical query performance SQLite/Postgres
  can't provide.
- No automatic runtime switching between backends — one backend
  configured at startup, no hot-swapping.
- No cloud-hosted Postgres provisioning/management — bring-your-own
  DATABASE_URL, no Terraform/infra-as-code in this phase.
- No read-replica or sharding support — single Postgres instance only.
- No automatic background migration — the SQLite→Postgres tool is
  manual and explicit, never triggered by the API itself.

# OUTPUT ORDER

1. db/base.py (StorageBackend interface) — get every method signature
   right before implementing anything, since both backends must match
   it exactly.
2. db/sqlite_backend.py — refactor existing logic behind the
   interface; run the FULL existing Phase 1-6 test suite against it
   and confirm zero regressions before touching Postgres.
3. Postgres migrations (db/migrations/postgres/, via Alembic) —
   confirm schema applies cleanly against a real Postgres instance.
4. db/postgres_backend.py + test_postgres_backend.py.
5. test_storage_backend_contract.py — run against both backends,
   confirm identical behavior.
6. db/factory.py + config.py wiring, refactor routers to use injected
   dependency instead of direct db.py imports.
7. scripts/migrate_to_postgres.py + test_migrate_to_postgres.py.
8. Update Dockerfile/docker-compose + README documenting both
   deployment modes and when to choose which.
Each step must be a working, testable increment — step 2's full
regression pass in particular is a hard gate before continuing.

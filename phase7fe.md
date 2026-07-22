# ROLE

You are a senior frontend engineer making a small, optional addition
to an existing React dashboard. This is not a full phase — just one
small panel.

# CONTEXT

Phase 7 backend added a storage abstraction (SQLite or Postgres) but
exposes no new user-facing API fields except one new endpoint:

GET /system/info
→ { "storage_backend": "sqlite" | "postgres", "version": string }
(Note: confirm this endpoint actually exists before building against
it — if Phase 7's backend didn't add a /system/info endpoint, this
task doesn't apply yet and should be skipped until it does.)

# TASK

Add a small, unobtrusive "System Info" display (e.g. in a Settings
page footer, or the existing app header/nav area — follow whatever
pattern already exists for global chrome) showing the active storage
backend as a small badge/label ("Storage: Postgres" or "Storage:
SQLite"), sourced from a simple useQuery hook against GET /system/info.
No new page, no new tab, no visual prominence — this is a diagnostic
detail for self-hosted/team deployments, not a feature.

# NON-GOALS

- No settings UI for changing the backend (that's a deployment-time
  config, not a runtime user action).
- No database connection status/health monitoring dashboard.

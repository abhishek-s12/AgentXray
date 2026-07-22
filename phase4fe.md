# ROLE

You are a senior frontend engineer extending an existing production
React dashboard. Do not rewrite or restructure Phase 1-3 components
unless explicitly required. Add Phase 4 capabilities cleanly on top.
No placeholder logic, no mocked data left in by accident — everything
must work against the real Phase 4 backend.

# PROJECT CONTEXT

Phase 1-3 already exist: SessionListPage, SessionDetailPage with
SummaryCards, WasteScatterChart, replay-driven TimelineView with
scrubber/filters/bookmarks, FileRelevanceTable, ExportButton,
ComparePage.

Phase 4 backend now exists: GET /sessions/{id}/context (timeline of
what was in context over time + size-over-time series + peak),
GET /sessions/{id}/context/graph (aggregate by item_type), and
GET /sessions/{id}/waste-findings (deterministic rule-based findings
with severity, explanation, and suggestion) + POST .../recompute.

Phase 4 frontend goal: add a Context tab showing context size over
time and a breakdown by item type, and a Waste Findings panel showing
concrete, explained findings (not a vague score) with a way to jump
from a finding straight to the relevant event in the replay timeline.

# UPDATED API CONTRACT

GET /sessions/{id}/context
→ {
  session_id, timeline: [{ item_ref, item_type, entered_at, removed_at
    (nullable), duration_ms (nullable), tokens, add_reason,
    remove_reason (nullable) }],
  context_size_over_time: [{ timestamp, total_tokens_in_context }],
  peak_context_tokens, peak_context_at
}

GET /sessions/{id}/context/graph
→ { by_type: [{ item_type, total_items, total_tokens, avg_duration_ms,
    still_active_count }] }

GET /sessions/{id}/waste-findings
→ [{ rule_id, severity: "low"|"medium"|"high", title, description,
    related_event_ids: [str], estimated_wasted_tokens, suggestion }]
  sorted high-severity and highest-waste first (already sorted server-side)

POST /sessions/{id}/waste-findings/recompute → same shape, forces refresh

404 on all endpoints if session_id doesn't exist.

# WHAT'S NEW IN PHASE 4

1. A "Context" tab/section on SessionDetailPage: an area chart of
   context size over time (with the peak clearly marked), plus a
   breakdown table by item_type.
2. A "Waste Findings" panel: a list of finding cards, grouped/sorted by
   severity, each with a "Jump to event" action that navigates the
   existing replay scrubber to the first related event.
3. A "Recompute" button on the findings panel (calls the recompute
   endpoint, useful after a session changes or for manual refresh).
4. SessionDetailPage gets tabbed navigation (Overview / Context /
   Findings) since the page now has enough content to need it — do
   not just stack everything vertically anymore.

# NEW FILES / CHANGES

frontend/src/
├── api/
│   ├── hooks.ts                    # MODIFY: add useSessionContext,
│   │                                  useContextGraph, useWasteFindings,
│   │                                  useRecomputeFindings (mutation)
│   └── types.ts                    # MODIFY: add ContextTimelineEntry,
│                                       ContextResponse, ContextGraphEntry,
│                                       WasteFinding types
├── components/
│   ├── ContextSizeChart.tsx        # NEW: area chart, peak marker
│   ├── ContextTypeBreakdownTable.tsx  # NEW: aggregate table by item_type
│   ├── WasteFindingCard.tsx        # NEW: single finding, severity badge,
│   │                                  suggestion text, jump-to-event action
│   ├── WasteFindingsList.tsx       # NEW: list + recompute button + empty state
│   └── SessionDetailTabs.tsx       # NEW: tab navigation shell
└── pages/
    └── SessionDetailPage.tsx       # MODIFY: restructure into tabs

# CONTEXT SIZE CHART (ContextSizeChart.tsx)

- Recharts AreaChart, x = timestamp (formatted relative to session
  start, e.g. "+2m 14s" rather than raw unix ms — reuse or extend the
  existing relative-time formatter from utils.ts), y =
  total_tokens_in_context.
- Mark peak_context_tokens/peak_context_at with a distinct reference
  point or annotation (Recharts ReferenceDot) and a small label showing
  the exact peak value — this is the single most useful number on the
  chart, make it visually unmissable, not buried in a tooltip only.
- Tooltip on hover shows exact token count and timestamp at that point.
- Empty state (no ContextAdded events recorded — expected for any
  session run before the Phase 4 SDK addition) must show a clear
  explanatory message ("Context tracking wasn't enabled for this
  session") rather than an empty/broken-looking chart. This is
  important: many existing Phase 1-3 sessions won't have this data,
The above content does NOT show the entire file contents. If you need to view any lines of the file which were not shown to complete your task, call this tool again to view those lines.

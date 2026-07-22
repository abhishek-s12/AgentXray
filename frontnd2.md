# ROLE

You are a senior frontend engineer extending an existing production
React dashboard. Do not rewrite or restructure Phase 1 components
unless explicitly required. Add Phase 2 capabilities cleanly on top.
No placeholder logic, no mocked WebSocket behavior left in by accident
— everything must actually work against the real backend.

# PROJECT CONTEXT

Phase 1 already exists: a React + TypeScript dashboard with
SessionListPage and SessionDetailPage, fetching from a FastAPI backend
via TanStack Query (GET /sessions, /timeline, /files, /summary).

Phase 2 backend now exists too: it adds an ingestion API (SDK can push
events over HTTP) and a WebSocket endpoint
(WS /ws/sessions/{session_id}) that streams a backlog of existing
events followed by live events, file_relevance rows, and a
session_ended message, as a session runs.

Phase 2 frontend goal: SessionDetailPage should detect when a session
is_live (from the updated GET /sessions response) and, if so, open a
WebSocket connection and update the Timeline, Summary Cards, and Waste
Scatter Chart live as new data arrives — without a page refresh and
without breaking the existing polling-based behavior for finished
sessions.

# WHAT'S NEW IN PHASE 2

1. A `useLiveSession` hook that manages the WebSocket connection
   lifecycle for a given session_id.
2. Live-updating Timeline, SummaryCards, and WasteScatterChart when a
   session is live.
3. A visible "LIVE" indicator in the UI so it's never ambiguous
   whether you're looking at a live or finished session.
4. Graceful fallback: if the WebSocket fails to connect or drops, fall
   back to the existing Phase 1 polling behavior rather than showing a
   broken page.
5. SessionListPage shows live sessions distinctly (e.g. pulsing dot)
   and sorts them to the top regardless of started_at.

# UPDATED API CONTRACT

GET /sessions now includes `is_live: boolean` per session (already
built in Phase 2 backend).

WS /ws/sessions/{session_id}?token=<AGENTXRAY_INGEST_TOKEN>
Messages received, in order:

- Backlog: a sequence of { "type": "event", "data": {...} } messages
    for all existing events, sent immediately on connect.
- Then live: { "type": "event", "data": {...} } as new events land.
- { "type": "file_relevance", "data": {...} } as new relevance rows land.
- { "type": "session_ended", "data": { "ended_at": number } } once,
    when the session finishes.
The token is read from VITE_INGEST_TOKEN env var (a new env var,
separate from VITE_API_BASE_URL) — document in README that this is
acceptable for a local-first tool but would need a proper per-user
token model for a hosted version.

# NEW FILES / CHANGES

frontend/src/
├── api/
│   ├── hooks.ts                    # MODIFY: useSessions already exists,
│   │                                  no change needed to its shape,
│   │                                  is_live just flows through as a
│   │                                  new field on the existing type
│   ├── websocket.ts                # NEW: connection management,
│   │                                  reconnect-with-backoff logic
│   └── types.ts                    # MODIFY: add is_live to SessionSummary,
│   │                                  add WsMessage discriminated union type
├── hooks/
│   └── useLiveSession.ts           # NEW: the core Phase 2 hook
├── components/
│   ├── LiveIndicator.tsx           # NEW: small pulsing "LIVE" badge
│   ├── SessionTable.tsx            # MODIFY: show LiveIndicator, sort live
│   │                                  sessions to top
│   ├── TimelineView.tsx            # MODIFY: accept live-appended events
│   ├── SummaryCards.tsx            # MODIFY: accept live-updating summary
│   │                                  values, not just the initial fetch
│   └── WasteScatterChart.tsx       # MODIFY: accept live-appended points,
│   │                                  animate new points in rather than
│   │                                  a jarring re-render
└── pages/
    └── SessionDetailPage.tsx       # MODIFY: wire useLiveSession in,
                                        pass live data down when is_live

# useLiveSession HOOK — CORE LOGIC

Signature: `useLiveSession(sessionId: string, isLive: boolean)`

Returns:
{
  events: TimelineEvent[],              // backlog + live-appended, deduped by id
  fileRelevance: FileRelevanceRow[],    // backlog + live-appended, deduped by id
  summary: SessionSummary | null,       // recomputed client-side as events/files arrive
  connectionStatus: 'connecting' | 'open' | 'closed' | 'error',
  sessionEnded: boolean
}
The above content does NOT show the entire file contents. If you need to view any lines of the file which were not shown to complete your task, call this tool again to view those lines.

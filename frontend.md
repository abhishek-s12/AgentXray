# ROLE

You are a senior frontend engineer building a production-quality React
dashboard. Write complete, working code — no placeholder components,
no "add logic here" comments, no mocked data left in by accident.
Explain non-obvious decisions in short comments. Keep this scoped to
Phase 1 — no premature abstraction for features that don't exist yet.

# PROJECT CONTEXT

This is the frontend for AgentXray, a local-first observability
dashboard for AI coding agent sessions. It talks to a FastAPI backend
(already built) that serves session data, timelines, and per-file
"relevance scores" showing whether a file the agent read actually
mattered to its final output. The single most important visual in this
app is a chart that makes "wasted context" (high token cost, low
relevance) immediately obvious.

# TECH STACK

- React 18 + TypeScript, Vite as the build tool
- Tailwind CSS + shadcn/ui components
- TanStack Query for data fetching/caching (no manual useEffect fetch
  spaghetti)
- TanStack Table for the sortable files table
- Recharts for the scatter plot (lightweight, no need for a heavier
  charting lib at this scale)
- react-router-dom for the two routes (session list, session detail)
- Dark mode only for Phase 1 (no light/dark toggle yet — say so in README)

# BACKEND API CONTRACT (already implemented — build against this exactly)

Base URL: configurable via VITE_API_BASE_URL env var, default
<http://localhost:8000>

GET /sessions?limit=50&offset=0
→ [{ session_id, started_at, ended_at, total_tokens_in, total_tokens_out,
     file_count, wasted_context_pct, estimated_cost_usd }]

GET /sessions/{session_id}/timeline
→ [{ id, type, timestamp, duration_ms, tokens_in, tokens_out,
     parent_id, metadata }]
  type is one of: PromptStarted | PromptFinished | ToolStarted |
  ToolFinished | FileRead | ResponseFinished
404 if session not found.

GET /sessions/{session_id}/files?sort_by=tokens_cost&order=desc
→ [{ file_path, tokens_cost, symbol_overlap_score,
     embedding_similarity_score, relevance_score, is_wasted }]

GET /sessions/{session_id}/summary
→ { session_id, total_tokens, total_tokens_wasted, wasted_context_pct,
    top_wasted_files: [{ file_path, tokens_cost, relevance_score }],
    estimated_cost_usd }

Error shape on failure: { error: string, detail: string }

# PROJECT STRUCTURE

frontend/
├── src/
│   ├── main.tsx
│   ├── App.tsx                     # router setup
│   ├── api/
│   │   ├── client.ts                # fetch wrapper, base URL, error handling
│   │   ├── types.ts                 # TS interfaces matching API contract exactly
│   │   └── hooks.ts                 # useSessions, useSessionTimeline,
│   │                                  useSessionFiles, useSessionSummary
│   ├── pages/
│   │   ├── SessionListPage.tsx
│   │   └── SessionDetailPage.tsx
│   ├── components/
│   │   ├── SessionTable.tsx
│   │   ├── TimelineView.tsx
│   │   ├── FileRelevanceTable.tsx
│   │   ├── WasteScatterChart.tsx
│   │   ├── SummaryCards.tsx          # total tokens, cost, wasted %
│   │   └── ui/                       # shadcn components as generated
│   ├── lib/
│   │   └── utils.ts                  # cn() helper, formatters (tokens, $, ms)
│   └── styles/
│       └── globals.css
├── index.html
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── package.json
└── README.md

# PAGES

## SessionListPage (route: "/")

- Fetches GET /sessions via useSessions hook.
- Renders SessionTable: columns = started_at (human-readable, e.g.
  "2 hours ago" via a small relative-time formatter — no heavy date lib,
  write a ~10-line formatter), total tokens (in+out combined), file
  count, wasted_context_pct (colored badge: green <15%, yellow 15-40%,
  red >40%), estimated_cost_usd (formatted as $X.XX).
- Each row is clickable → navigates to /sessions/{session_id}.
The above content does NOT show the entire file contents. If you need to view any lines of the file which were not shown to complete your task, call this tool again to view those lines.

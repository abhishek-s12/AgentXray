# ROLE

You are a senior frontend engineer extending an existing production
React dashboard. Do not rewrite or restructure Phase 1/2 components
unless explicitly required. Add Phase 3 capabilities cleanly on top.
No placeholder logic, no mocked data left in by accident — everything
must work against the real Phase 3 backend.

# PROJECT CONTEXT

Phase 1: SessionListPage, SessionDetailPage with SummaryCards,
WasteScatterChart, TimelineView (simple vertical list), FileRelevanceTable.
Phase 2: useLiveSession hook, WebSocket live updates, LiveIndicator.

Phase 3 backend now exists: cursor-paginated /replay endpoint with
per-event cumulative stats, /sessions/compare for 2-session diffs,
bookmark CRUD, and a JSON export endpoint.

Phase 3 frontend goal: turn the static TimelineView into a real replay
experience — step through a session event-by-event or scrub through
time, watching cumulative tokens and wasted-context % change as you
go — plus a new Compare page for viewing two sessions side by side,
and bookmark/export actions on SessionDetailPage.

# UPDATED API CONTRACT

GET /sessions/{id}/replay?cursor=&limit=100&event_types=&start_time=&end_time=
→ { events: [...event fields..., cumulative_tokens_in,
    cumulative_tokens_out, cumulative_wasted_pct], next_cursor: string|null }

GET /sessions/compare?ids=a,b
→ { sessions: [...], file_overlap: { shared_files, only_in_first,
    only_in_second }, deltas: { tokens_diff, cost_diff_usd, wasted_pct_diff } }

POST /sessions/{id}/bookmarks  body: { event_id, note } → bookmark, 201
GET /sessions/{id}/bookmarks → bookmark[]
DELETE /bookmarks/{id} → 204

GET /sessions/{id}/export?format=json → triggers a file download

# WHAT'S NEW IN PHASE 3

1. Replace TimelineView's simple list with a Replay view: scrubber
   slider bound to time range, step forward/back controls, a running
   stats readout (cumulative tokens, cumulative wasted %) that updates
   as you scrub.
2. Event-type filter chips (toggle FileRead/ToolStarted/etc on or off)
   feeding the event_types query param.
3. Bookmark button on individual timeline events, with a note input;
   bookmarked events shown with a marker on the scrubber track.
4. New ComparePage: pick 2 sessions from a selector, show their
   summary stats side by side, deltas highlighted, and a file-overlap
   breakdown (shared vs unique files per session).
5. Export button on SessionDetailPage triggering a real file download.

# NEW FILES / CHANGES

frontend/src/
├── api/
│   ├── hooks.ts                     # MODIFY: add useSessionReplay
│   │                                   (infinite query via cursor),
│   │                                   useCompareSessionsQuery,
│   │                                   useBookmarks, useCreateBookmark,
│   │                                   useDeleteBookmark, useExportSession
│   └── types.ts                     # MODIFY: add ReplayEvent (extends
│                                        TimelineEvent with cumulative
│                                        fields), CompareResponse,
│                                        Bookmark types
├── hooks/
│   └── useReplayPlayback.ts         # NEW: scrubber/step state machine
├── components/
│   ├── ReplayScrubber.tsx           # NEW: slider + step controls +
│   │                                   bookmark markers
│   ├── EventTypeFilterChips.tsx     # NEW: toggleable filter chips
│   ├── BookmarkButton.tsx           # NEW: per-event bookmark action
│   ├── BookmarkList.tsx             # NEW: sidebar list of bookmarks,
│   │                                   click to jump scrubber to that event
│   ├── ExportButton.tsx             # NEW: triggers download
│   ├── CumulativeStatsReadout.tsx   # NEW: live-updating numbers as
│   │                                   scrubber moves
│   ├── TimelineView.tsx             # MODIFY: becomes the event list
│   │                                   driven by replay data + scrubber
│   │                                   position, instead of static list
│   └── SessionCompareCard.tsx       # NEW: one session's stats block
│                                       used twice in ComparePage
└── pages/
    ├── SessionDetailPage.tsx        # MODIFY: wire in replay/filter/
    │                                   bookmark/export
    └── ComparePage.tsx              # NEW, route: /compare?ids=a,b

# useSessionReplay (in hooks.ts)

Use TanStack Query's useInfiniteQuery, keyed by
[session_id, event_types_filter, start_time, end_time], pageParam =
cursor, getNextPageParam reads next_cursor from the response. Flatten
pages into a single ordered events array for consumption by the
replay hook. Refetch (reset to first page) when filters change —
don't try to patch an existing infinite cache when the filter set changes.

# useReplayPlayback HOOK — CORE LOGIC
The above content does NOT show the entire file contents. If you need to view any lines of the file which were not shown to complete your task, call this tool again to view those lines.

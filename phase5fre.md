# ROLE

You are a senior frontend engineer extending an existing production
React dashboard. Do not rewrite or restructure Phase 1-4 components
unless explicitly required. Add Phase 5 capabilities cleanly on top.
No placeholder logic, no mocked data left in by accident — everything
must work against the real Phase 5 backend.

# PROJECT CONTEXT

Phase 1-4 exist: SessionListPage, tabbed SessionDetailPage (Overview/
Context/Findings), replay scrubber, bookmarks, export, ComparePage
(exactly 2 sessions), WasteFindingsList.

Phase 5 backend now exists: events/sessions carry provider + model +
reasoning_tokens fields, GET /sessions supports ?provider= filtering,
GET /summary returns cost_by_provider breakdown, GET /sessions/compare
returns provider per session, and GET /providers/pricing exposes
current rates.

Phase 5 frontend goal: make provider/model visible everywhere
sessions are shown, add a provider filter to the session list, show
per-model cost breakdown on session detail, and make ComparePage
properly highlight and support cross-provider comparisons (e.g.
"Claude Sonnet 4.6 vs GPT-5 on the same task") — this is the most
compelling new capability this phase adds, treat it as a first-class
UI moment, not an afterthought badge.

# UPDATED API CONTRACT

GET /sessions?provider=anthropic (optional filter, existing pagination
params unchanged)
→ session objects now include `provider: string`

GET /sessions/{id}/summary
→ existing fields + `cost_by_provider: [{ provider, model, tokens_in,
  tokens_out, reasoning_tokens, cost_usd }]`

GET /sessions/compare?ids=a,b
→ each entry in `sessions[]` now includes `provider` and `model`

GET /providers/pricing
→ [{ provider, model, input_price_per_million,
  output_price_per_million, reasoning_price_per_million (nullable),
  effective_from }]

# WHAT'S NEW IN PHASE 5

1. Provider/model badge shown on session rows and session detail header.
2. Provider filter dropdown on SessionListPage.
3. A per-model cost breakdown table on the Overview tab (replacing the
   single estimated_cost_usd figure with a breakdown when a session
   used multiple models, while still showing the total prominently).
4. ComparePage gains a visually distinct "cross-provider" mode when
   the two selected sessions have different providers — same-task,
   different-model comparison is the headline feature, make it look
   intentional rather than incidental.
5. A small Pricing reference page/panel showing current rates from
   GET /providers/pricing, for transparency about how costs are calculated.

# NEW FILES / CHANGES

frontend/src/
├── api/
│   ├── hooks.ts                     # MODIFY: useSessions accepts a
│   │                                    provider filter param,
│   │                                    add usePricingTable
│   └── types.ts                     # MODIFY: add provider/model to
│                                        SessionSummary, add
│                                        CostByProviderEntry to
│                                        SessionSummaryDetail,
│                                        add PricingEntry type
├── components/
│   ├── ProviderBadge.tsx            # NEW: small labeled badge with
│   │                                    provider-specific color/icon
│   │                                    (anthropic, openai, gemini,
│   │                                    ollama, custom)
│   ├── ProviderFilterDropdown.tsx   # NEW: filter control for session list
│   ├── CostByProviderTable.tsx      # NEW: per-model cost breakdown
│   └── CrossProviderCompareBanner.tsx  # NEW: highlighted banner shown
│                                          on ComparePage when providers differ
├── pages/
│   ├── SessionListPage.tsx          # MODIFY: wire in provider filter
│   ├── SessionDetailPage.tsx        # MODIFY: show ProviderBadge in
│   │                                    header, CostByProviderTable
│   │                                    in Overview tab
│   ├── ComparePage.tsx              # MODIFY: show ProviderBadge per
│   │                                    session, render
│   │                                    CrossProviderCompareBanner
│   │                                    when applicable
│   └── PricingPage.tsx              # NEW, route: /pricing

# PROVIDER BADGE (ProviderBadge.tsx)

- Props: provider, model (optional).
- Fixed color/icon mapping per provider (not derived from arbitrary
  strings) so visuals stay consistent: anthropic, openai, gemini,
  ollama each get a distinct accent color; any other value (custom
  providers) falls back to a neutral gray badge with the literal
  provider string shown as-is — don't guess a color for unknown
The above content does NOT show the entire file contents. If you need to view any lines of the file which were not shown to complete your task, call this tool again to view those lines.

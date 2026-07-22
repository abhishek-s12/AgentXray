# ROLE

You are a senior frontend engineer extending an existing production
React dashboard. Do not rewrite or restructure Phase 1-5 components
unless explicitly required. Add Phase 6 capabilities cleanly on top.
No placeholder logic, no mocked data left in by accident — everything
must work against the real Phase 6 backend.

# PROJECT CONTEXT

Phase 1-5 exist: tabbed SessionDetailPage (Overview/Context/Findings),
replay, bookmarks, export, ComparePage, provider badges, cost-by-
provider breakdown.

Phase 6 backend now exists: POST /sessions/{id}/optimize/analyze (runs
a 7-stage pipeline, returns a plan showing include/compress/exclude
per file with reasons and estimated savings), GET .../optimize/plans
(list), GET /optimize/plans/{id} (detail), POST
/optimize/plans/{id}/export (JSON download).

Phase 6 frontend goal: a new "Optimize" tab where a user sets a token
budget, runs the analysis, and reviews a clear, inspectable plan — this
is explicitly a proposal the user reviews and exports manually, never
something the UI auto-applies. The UI's job is to make the reasoning
behind every include/exclude/compress decision transparent, and to
make the money-spending LLM-compression path impossible to trigger
accidentally.

# UPDATED API CONTRACT

POST /sessions/{id}/optimize/analyze
body: { token_budget: number, compress_with_llm?: boolean, confirm?: boolean }
→ if compress_with_llm=true and confirm not sent: returns a dry-run
  cost estimate instead of running the pipeline:
  { requires_confirmation: true, estimated_llm_cost_usd: number }
→ otherwise: full OptimizationPlan object:
  {
    id, session_id, token_budget, compress_with_llm, created_at,
    estimated_token_savings, estimated_cost_savings_usd,
    included: [{ file_path, effective_rank_score, boosted_by_dependency }],
    compressed: [{ file_path, original_tokens, estimated_compressed_tokens }],
    excluded: [{ file_path, reason: "excluded_for_relevance" |
                 "excluded_for_budget", relevance_score }],
    dependency_warnings: [string]   // e.g. cycle warnings
  }
400 if token_budget <= 0. 404 if session not found.

GET /sessions/{id}/optimize/plans → [{ id, token_budget,
  estimated_token_savings, estimated_cost_savings_usd, created_at }]
  (most recent first)

GET /optimize/plans/{id} → full plan (same shape as analyze response)

POST /optimize/plans/{id}/export?format=json → triggers file download

# WHAT'S NEW IN PHASE 6

1. A fourth tab on SessionDetailPage: "Optimize" (alongside Overview/
   Context/Findings).
2. A budget-input form that runs the analysis.
3. A plan results view: three clearly separated sections (Included /
   Compressed / Excluded) with the reasoning visible per file, plus a
   prominent savings summary.
4. A two-step confirmation modal for the LLM-compression option,
   showing estimated cost before any money is spent — this must be
   impossible to bypass accidentally (no "confirm" as a pre-checked
   default, no single click triggering a billed API call).
5. A history list of previously generated plans for the session, each
   openable and re-viewable, plus an export action.
6. Explicit, visible framing throughout that this is a proposal to
   review and use manually — no "Apply" button exists anywhere in this
   UI, and that absence should read as intentional, not incomplete.

# NEW FILES / CHANGES

frontend/src/
├── api/
│   ├── hooks.ts                        # MODIFY: add useRunOptimization
│   │                                      (mutation), usePlanHistory,
│   │                                      usePlanDetail, useExportPlan
│   └── types.ts                        # MODIFY: add OptimizationPlan,
│                                            IncludedFile, CompressedFile,
│                                            ExcludedFile, PlanSummary,
│                                            LlmCostEstimate types
├── components/
│   ├── OptimizeBudgetForm.tsx           # NEW: token budget input +
│   │                                       compress_with_llm toggle
│   ├── LlmCostConfirmModal.tsx          # NEW: two-step confirmation
│   │                                       dialog showing estimated cost
│   ├── OptimizationPlanView.tsx         # NEW: renders a full plan
│   │                                       (included/compressed/excluded)
│   ├── PlanFileSection.tsx              # NEW: one of the three sections,
│   │                                       reused for included/compressed/
│   │                                       excluded with different styling
│   ├── PlanSavingsSummary.tsx           # NEW: prominent savings stat block
│   ├── DependencyWarningsBanner.tsx     # NEW: shows cycle warnings if any
│   └── PlanHistoryList.tsx              # NEW: past plans for this session
└── pages/
    └── SessionDetailPage.tsx            # MODIFY: add Optimize tab

# OPTIMIZE BUDGET FORM (OptimizeBudgetForm.tsx)

- Number input for token_budget, with sensible default/placeholder
  (e.g. prefill with the session's actual total tokens used, so the
  user has a meaningful starting point rather than a blank field).
- A toggle/checkbox: "Use AI-powered compression (costs API credits)"
  — off by default. When on, clarify inline in small text that this
  will show a cost estimate before running, not charge immediately.
- "Run Analysis" button calls useRunOptimization.
- If the response comes back with requires_confirmation: true (dry-run
  cost estimate, no plan yet), open LlmCostConfirmModal instead of
  showing a plan — do not silently proceed.
- Loading state while analysis runs (the 7-stage pipeline may take a
  few seconds, especially with Tree-sitter parsing — show a
  determinate-feeling progress indicator, e.g. "Analyzing
  dependencies..." even if you can't get real per-stage progress from
  the API; a static spinner with no text reads as broken on a
  multi-second wait).

# LLM COST CONFIRM MODAL (LlmCostConfirmModal.tsx)

- Shows estimated_llm_cost_usd prominently, plain language: "This will
  cost approximately $X.XX in API usage to generate compressed
  summaries."
- Two explicit buttons: "Cancel" and "Confirm and run" — no default-
  focused/pre-selected confirm action, the user must deliberately click
  it. Do not make Enter-key submission trigger the confirm action
  (avoid accidental confirmation via keyboard).
- On confirm, re-calls useRunOptimization with confirm: true.
- This is the one place in the whole Phase 6 UI that spends real
  money — treat the copy and interaction design with real weight, not
  as a generic "are you sure?" dialog.

# OPTIMIZATION PLAN VIEW (OptimizationPlanView.tsx)

- PlanSavingsSummary at the top: estimated_token_savings and
  estimated_cost_savings_usd shown as large, prominent stats — this is
  the payoff number, make it the visual focal point of the tab.
- DependencyWarningsBanner below that, only rendered if
  dependency_warnings.length > 0 — a plain-language callout (e.g. "A
  circular dependency was detected between fileA.py and fileB.py — this
  doesn't block the plan but is worth reviewing").
- Three PlanFileSection blocks in order: Included, Compressed, Excluded.
  - Included: file path, effective_rank_score as a badge, a small
    "boosted by dependency" tag when true (reuse this same visual
    language as Phase 4's context breakdown, don't invent a new tag style).
  - Compressed: file path, original_tokens → estimated_compressed_tokens
    shown as a clear before/after (e.g. "4,200 → 1,680 tokens"), not
    just two separate numbers a user has to do math on.
  - Excluded: file path, relevance_score, and — critically — the
    reason shown as distinct text/styling for excluded_for_relevance
    ("not relevant to this task") vs excluded_for_budget ("relevant, but
    over budget — consider raising your token budget"). These must
    read as clearly different situations, not the same gray "excluded"
    label; a user who sees a lot of excluded_for_budget entries should
    immediately understand the fix is "raise the budget," not "these
    files are useless."
- Each section collapsible/expandable (start expanded for Included and
  Compressed, since those are the actionable output; Excluded can
  start collapsed with a count, e.g. "12 files excluded ▸", since it's
  usually the longest and least immediately actionable section).

# PLAN HISTORY LIST (PlanHistoryList.tsx)

- Compact list: token_budget used, created_at (relative time),
  estimated savings, per past plan.
- Clicking a row loads that plan's full detail into
  OptimizationPlanView (via usePlanDetail) rather than re-running analysis.
- Export button per row, calling useExportPlan (same download-via-blob
  pattern as Phase 3's ExportButton — reuse that implementation rather
  than writing a second download mechanism).
- Empty state: "No optimization plans yet — set a budget above and run
  your first analysis."

# SESSION DETAIL PAGE CHANGES

- Add "Optimize" as a fourth tab, following the same URL-reflected tab
  pattern from Phase 4 (?tab=optimize).
- Layout within the tab: OptimizeBudgetForm at top, then (once a plan
  exists in state) OptimizationPlanView below it, then PlanHistoryList
  at the bottom.
- For a live session (is_live true): disable the Optimize tab entirely
  with a tooltip/note ("Optimization analysis is available once the
  session ends") — unlike Context/Findings (which Phase 4 kept
  available live), optimization fundamentally needs the session's
  final file-relevance data to be complete, so gating this one on
  session completion is the correct call, not an oversight to fix later.

# TESTING

- Component test: OptimizeBudgetForm submits correct payload shape,
  including compress_with_llm toggle state.
- Component test: requires_confirmation response opens
  LlmCostConfirmModal rather than rendering a plan.
- Component test: LlmCostConfirmModal's confirm button is not
  keyboard-Enter-triggerable and requires explicit click (simulate and
  assert Enter key does not fire the confirm handler).
- Component test: PlanFileSection renders distinct styling/copy for
  excluded_for_relevance vs excluded_for_budget given fixture data.
- Component test: DependencyWarningsBanner renders only when warnings
  exist, hidden when the array is empty.
- Component test: SessionDetailPage's Optimize tab is disabled when
  is_live is true.
- Component test: PlanHistoryList row click loads plan detail via
  usePlanDetail, not a re-run of analysis.
- Mock all API calls via msw, consistent with existing test setup.

# NON-GOALS FOR PHASE 6 FRONTEND (do not build)

- No "Apply this plan" button or any UI path that modifies a session,
  a future prompt, or any agent's actual context — this tab is
  strictly view-and-export, matching the backend's read-only-against-
  existing-data guarantee.
- No editing a plan after generation — re-running analysis with a new
  budget creates a new plan; existing plans are immutable/read-only in
  the UI, same as the backend.
- No plan comparison view (comparing two optimization plans against
  each other) — that's a reasonable future addition once users are
  actually generating multiple plans per session, not needed now.
- No real-time pipeline-stage progress bar — a simple loading state
  with generic staged text is sufficient for Phase 6.

# OUTPUT ORDER

1. api/types.ts + hooks.ts additions — verify against real Phase 6
   backend (temporary console.log) before continuing.
2. OptimizeBudgetForm.tsx + LlmCostConfirmModal.tsx, confirm the
   two-step confirmation flow works correctly against the real API
   before building the plan display.
3. PlanSavingsSummary.tsx + DependencyWarningsBanner.tsx +
   PlanFileSection.tsx + OptimizationPlanView.tsx, wired to render a
   real returned plan.
4. PlanHistoryList.tsx, wired to real list/detail endpoints.
5. SessionDetailPage.tsx: add the Optimize tab, wire the live-session
   disable state.
6. Tests last, once the full flow is stable.
Each step must be a working, visually verifiable increment.

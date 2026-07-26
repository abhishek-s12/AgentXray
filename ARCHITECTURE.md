# AgentXray - System Architecture

AgentXray is a local-first observability and optimization dashboard for AI coding agent sessions.

## 7-Stage Optimization Engine

The optimization engine is a linear pipeline designed to inspect past completed coding sessions and output a concrete context optimization plan. It is strictly read-only against previous session events and writes to `optimization_plans` only when explicitly triggered by the user.

```mermaid
graph TD
    A[Intent Extraction] --> B[Dependency Analysis]
    B --> C[File Ranking]
    C --> D[Context Planning]
    D --> E[Budget Allocation]
    E --> F[Compression]
    F --> G[Validation]
    G --> H[Optimization Plan]
```

### Pipeline Overview
1. **Intent Extraction**: Resolves the original prompt or intent from the session's first `PromptStarted` event and creates a deterministic vector representation (for similarity scoring integration).
2. **Dependency Analysis**: Builds a directed import graph of files read in the session (supporting Python and JavaScript/TypeScript relative and module imports) and warns on import cycles.
3. **File Ranking**: Boosts base relevance scores for files that are imported by highly relevant files using the configurable `DEPENDENCY_BOOST_FACTOR`.
4. **Context Planning**: Performs a categorization pass categorizing files into `include`, `exclude`, and `compress` lists based on token size and relevance thresholds.
5. **Budget Allocation**: Greedily allocates context space within the requested token budget descending by adjusted rank.
6. **Compression**: Runs zero-cost local heuristic compression by default. If LLM compression is explicitly enabled and confirmed, calls the Anthropic Messages API to summarize the file.
7. **Validation**: Sanity-checks constraint bounds (overall budget limit, duplicate assignments, reasons for exclusion).

---

## Design Philosophy: Read-and-Propose Only

The Optimization Engine operates under a strict **manual-use / read-and-propose** design philosophy:

* **No Automated Side-Effects**: Generating an optimization plan will never automatically prune, mutate, or prepend anything to an active agent's prompt or context.
* **Separation of Concerns**: Observability tools must observe and advise. When they cross the boundary into acting automatically on live agent states, they introduce side-effects that are difficult to debug, audit, or test.
* **Reviewable & Exportable**: Plans are generated on demand, saved immutably, and must be explicitly exported by the user. The final choice of what to include in future prompts rests with the developer.
* **Why There is No "Auto-Apply" Button**: Any feature that automatically applies a plan directly to live contexts runs the risk of breaking agent codebases or silencing critical compiler warnings. Retaining a strict manual gap between suggestion and action keeps AgentXray safe and predictable.

---

## VS Code Extension (Phase 11) Dependency

Building the VS Code extension introduces a clean presentation separation layer:
* **Frontend Component Reuse**: Visual panels (such as `SummaryCards`, `WasteScatterChart`, `TimelineView`, `ReplayScrubber`, and `OptimizationPlanView`) are shared with the extension's webview UI. To run without the main dashboard's API querying hooks (which fail in the webview's postMessage sandbox), these components have been refactored to export presentational versions (e.g. `BookmarkButtonPresenter`, `BookmarkListPresenter`, `TimelineView`'s `renderBookmarkButton` callback override).
* **SDK Workspace Tracking**: The TypeScript SDK has been extended to append a `workspace_id` to event payloads matching `process.cwd()`. The extension's CodeLens provider and commands inspect this metadata in session events to match files with the most recent workspace session.


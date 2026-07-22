# AgentXray Backend

The backend service for **AgentXray**, a local-first observability tool for AI coding agent sessions. 

This service reads local session traces stored in a SQLite database, serves metadata over a REST API, and aggregates wasted-context percentages to surface inefficiencies where long files are loaded into agent context but rarely referenced in responses.

---

## Wasted-Context Scoring Model

To understand the core differentiator of AgentXray, it is helpful to understand the relevance scoring pipeline. For every file read by an agent during a session, the SDK computes a **Relevance Score** between `0.0` (completely irrelevant) and `1.0` (highly relevant). This score is a weighted average of two signals:
1. **AST Symbol Overlap** (typically 70% weight): Tree-sitter parses the file's top-level symbols (functions, classes, variables) and checks what fraction of them are explicitly referenced or modified in the agent's final output/diff.
2. **Embedding Similarity** (typically 30% weight): A local embeddings model computes the cosine similarity between the file's raw content and the agent's initial prompt.

Any file with a relevance score below the configured threshold (default `0.2`) is flagged as **Wasted Context** (`is_wasted = true`). Surface area calculations then calculate the percentage of total read file tokens that went to these wasted files, showing contributors exactly where they are paying token costs for context they did not use.

---

## Optimization Engine (Phase 6)

The **Optimization Engine** is a 7-stage linear pipeline designed to inspect past completed coding sessions and output a concrete context optimization plan. It runs when a user POSTs to `/sessions/{session_id}/optimize/analyze`.

### The 7-Stage Pipeline
1. **Intent Extraction**: Extracts prompt text from the session's first `PromptStarted` event and gets its deterministic 384-dimensional vector embedding.
2. **Dependency Analysis**: Builds a directed import graph of files read in the session (supporting Python imports and JS/TS imports/requires) and detects cycle warnings.
3. **File Ranking**: Boosts base relevance scores for files that are imported by highly relevant files using the configurable `DEPENDENCY_BOOST_FACTOR` (default `0.3`).
4. **Context Planning**: Categorizes files into preliminary `include`, `exclude`, and `compress` lists.
5. **Budget Allocation**: Greedily allocates context space within the requested token budget descending by adjusted rank.
6. **Compression**: Runs local zero-cost heuristic compression (strips comments/whitespace, reducing size by ~40%). Optionally (via `compress_with_llm=true` and explicit confirmation `confirm=true`), calls the Anthropic Messages API to generate a text summary.
7. **Validation**: Sanity-checks constraint bounds (overall budget limit, duplicate assignments, reasons for exclusion).

### Read-and-Propose Design Philosophy
The Optimization Engine operates under a strict **manual-use / read-and-propose** design philosophy. Generating a plan will **never** automatically apply changes, prune files from active agent sessions, or mutate any live agent context. All plans are saved immutably and must be explicitly exported by the user as manual reference files. This ensures complete observability without side effects.

---

## Local Setup

### 1. Requirements
Ensure you have Python 3.11+ installed.

### 2. Create Virtual Environment
```bash
python -m venv venv
# On Windows (cmd/powershell):
venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

### 4. Run Database Migrations
Migrations are applied idempotently using a custom python script:
```bash
python migrations/run_migrations.py
```
This will initialize the database schema in the default location (`.agentxray/session.db`) if it doesn't already exist.

### 5. Start the Server
Start the FastAPI server locally:
```bash
python -m uvicorn main:app --reload
```
The server will start on [http://localhost:8000](http://localhost:8000).

---

## API Endpoints

### 1. GET `/health`
Returns application status and checks the underlying SQLite connection.

**Example request:**
```bash
curl http://localhost:8000/health
```

**Example response:**
```json
{
  "status": "ok",
  "db_connected": true
}
```

---

### 2. GET `/sessions`
Lists session summaries sorted by start time descending. Supports pagination parameters `limit` and `offset`.

**Example request:**
```bash
curl "http://localhost:8000/sessions?limit=50&offset=0"
```

**Example response:**
```json
[
  {
    "session_id": "session-1",
    "started_at": 1710000000000,
    "ended_at": 1710000005000,
    "total_tokens_in": 500,
    "total_tokens_out": 150,
    "file_count": 2,
    "wasted_context_pct": 80.0,
    "estimated_cost_usd": 0.00375
  }
]
```

---

### 3. GET `/sessions/{session_id}/timeline`
Returns an ordered chronological timeline of trace events for a given session. Returns `404` if the session is not found.

**Example request:**
```bash
curl http://localhost:8000/sessions/session-1/timeline
```

**Example response:**
```json
[
  {
    "id": "evt-1-1",
    "type": "PromptStarted",
    "timestamp": 1710000000000,
    "duration_ms": null,
    "tokens_in": 500,
    "tokens_out": null,
    "parent_id": null,
    "metadata": {
      "prompt": "hello"
    }
  },
  {
    "id": "evt-1-2",
    "type": "FileRead",
    "timestamp": 1710000001000,
    "duration_ms": null,
    "tokens_in": null,
    "tokens_out": null,
    "parent_id": "evt-1-1",
    "metadata": {
      "file_path": "src/main.py"
    }
  }
]
```

---

### 4. GET `/sessions/{session_id}/files`
Retrieves file relevance records for the given session. Allows sorting by `tokens_cost` or `relevance_score` and ordering by `asc` or `desc`. Returns `404` if the session is not found.

**Example request:**
```bash
curl "http://localhost:8000/sessions/session-1/files?sort_by=tokens_cost&order=desc"
```

**Example response:**
```json
[
  {
    "file_path": "src/utils.py",
    "tokens_cost": 8000,
    "symbol_overlap_score": 0.0,
    "embedding_similarity_score": 0.1,
    "relevance_score": 0.03,
    "is_wasted": true
  },
  {
    "file_path": "src/main.py",
    "tokens_cost": 2000,
    "symbol_overlap_score": 0.8,
    "embedding_similarity_score": 0.7,
    "relevance_score": 0.77,
    "is_wasted": false
  }
]
```

---

### 5. GET `/sessions/{session_id}/summary`
Gets session-wide token totals, cost estimates, wasted context percentages, and top 5 most wasted files. Returns `404` if the session is not found.

**Example request:**
```bash
curl http://localhost:8000/sessions/session-1/summary
```

**Example response:**
```json
{
  "session_id": "session-1",
  "total_tokens": 650,
  "total_tokens_wasted": 8000,
  "wasted_context_pct": 80.0,
  "top_wasted_files": [
    {
      "file_path": "src/utils.py",
      "tokens_cost": 8000,
      "relevance_score": 0.03
    }
  ],
  "estimated_cost_usd": 0.00375
}
```

### 6. POST `/ingest/events`
Idempotently ingests events in batches or singular objects. Requires Bearer Token Auth.

**Headers:**
`Authorization: Bearer <token>`

**Example request:**
```bash
curl -X POST http://localhost:8000/ingest/events \
  -H "Authorization: Bearer local-dev-token" \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "id": "evt-ingest-1",
        "session_id": "session-ingest-test",
        "type": "PromptStarted",
        "timestamp": 1710000000000,
        "metadata": {"prompt": "ingest test"}
      }
    ]
  }'
```

**Example response:**
```json
{
  "accepted": ["evt-ingest-1"],
  "duplicates": []
}
```

---

### 7. POST `/ingest/file-relevance`
Idempotently ingests file relevance records. Requires Bearer Token Auth.

**Headers:**
`Authorization: Bearer <token>`

**Example request:**
```bash
curl -X POST http://localhost:8000/ingest/file-relevance \
  -H "Authorization: Bearer local-dev-token" \
  -H "Content-Type: application/json" \
  -d '{
    "rows": [
      {
        "id": "rel-ingest-1",
        "session_id": "session-ingest-test",
        "event_id": "evt-ingest-1",
        "file_path": "src/ingest.py",
        "tokens_cost": 4000,
        "symbol_overlap_score": 0.5,
        "embedding_similarity_score": 0.5,
        "relevance_score": 0.5,
        "is_wasted": false
      }
    ]
  }'
```

**Example response:**
```json
{
  "accepted": ["rel-ingest-1"],
  "duplicates": []
}
```

---

### 8. POST `/ingest/session-end`
Explicitly closes a session. Requires Bearer Token Auth.

**Headers:**
`Authorization: Bearer <token>`

**Example request:**
```bash
curl -X POST http://localhost:8000/ingest/session-end \
  -H "Authorization: Bearer local-dev-token" \
  -H "Content-Type: application/json" \
  -d '{
    "session_id": "session-ingest-test",
    "ended_at": 1710000005000
  }'
```

---

## WebSocket Live Streaming

### WS `/ws/sessions/{session_id}`
Establishes a WebSocket connection to stream live events for a given session.

**Query Parameters:**
- `token`: Auths the client. E.g. `?token=local-dev-token`

**Backlog Frame (Sent on Connection Open):**
```json
{
  "type": "backlog",
  "data": {
    "events": [...],
    "file_relevance": [...]
  }
}
```

**Incremental Frames (Sent Live):**
- **New Event:** `{ "type": "event", "data": { ... } }`
- **File Relevance:** `{ "type": "file_relevance", "data": { ... } }`
- **Session Ended:** `{ "type": "session_ended", "data": { "ended_at": 1710000005000 } }`

---

## Phase 3 Replay, Comparison, Bookmarks, & Export Endpoints

### 1. GET `/sessions/{session_id}/replay`
Returns a filterable, paginated event stream with dynamic running totals (`cumulative_tokens_in`, `cumulative_tokens_out`, `cumulative_wasted_pct`) computed on read.
- **Opaque Cursor**: Uses compound Base64 cursors `(timestamp_ms:event_id)` for stable sorting and scroll preservation.
- **Query Parameters**:
  - `cursor`: Opaque cursor for pagination.
  - `limit`: Number of items (default 100, max 500).
  - `event_types`: Comma-separated list of event type filters (e.g. `FileRead,ToolStarted`).
  - `start_time` / `end_time`: Millisecond window ranges.

### 2. GET `/sessions/compare`
Performs side-by-side diff analysis between exactly 2 session IDs.
- **Query Parameters**:
  - `ids`: Comma-separated pair of session IDs (e.g., `?ids=session-a,session-b`).
- **Response Includes**:
  - Total tokens, wasted percentage, costs, file count, and duration diff deltas.
  - File overlap sets (`shared_files`, `only_in_first`, `only_in_second`).

### 3. Bookmarks CRUD
Allows adding, listing, and deleting metadata highlights on top of the immutable event store:
- **POST `/sessions/{session_id}/bookmarks`**: Adds a note bookmark pointing to a valid event ID within that session. Note length capped at 1000 chars.
- **GET `/sessions/{session_id}/bookmarks`**: Returns all session bookmarks ordered by creation time.
- **DELETE `/bookmarks/{bookmark_id}`**: Deletes a specific bookmark (returns 204 No Content).

### 4. GET `/sessions/{session_id}/export`
Downloads a complete JSON bundle of a session including its summary metadata, event streams, file relevance, and bookmarks.
- **Incremental Streaming**: Uses Python generator streaming (`StreamingResponse`) to serialize records line-by-line, avoiding memory bloating on sessions with tens of thousands of logs.
- **Query Parameters**:
  - `format`: Only `"json"` is supported.

---

## Security & Concurrency

- **Bearer Token Security**: Configured via the `AGENTXRAY_INGEST_TOKEN` environment variable. By default, it is set to `"local-dev-token"`. If configured as an empty string, authentication check is skipped for easy local development.
- **SQLite Write-Ahead Logging (WAL)**: Enabled by default, ensuring concurrent write locks do not block HTTP readers or WebSocket subscriptions.
- **Dynamic Session Liveness**: Sessions that are active (`ended_at` is null) and have not received events for more than 10 minutes are dynamically flagged as stale (closed) at query time.

---

## Docker Support

We build using a multi-stage slim container configuration.

### 1. Build the Docker Image
```bash
docker build -t agentxray-backend .
```

### 2. Run the Docker Container
To ensure persistence of the database across container restarts, mount the `.agentxray/` directory as a volume. **Do not bake the SQLite file into the container image.**

```bash
docker run -d \
  -p 8000:8000 \
  -v $(pwd)/.agentxray:/app/.agentxray \
  --name agentxray-backend-service \
  agentxray-backend
```
*(On Windows Powershell, replace `$(pwd)` with `${PWD}`).*

---

## Phase 4: Context Engine & Waste Detector

### Context Engine

The Context Engine tracks what was **actually in the agent's context window** at every point during a session, answering "why did my context balloon to 40K tokens by message 12?"

#### Event Types

Two new event types are added (additive — no breaking changes):

- **`ContextAdded`** — something entered the context window. Metadata: `item_type` (`file`, `tool_output`, `memory`, `system_prompt`, `conversation_turn`), `item_ref` (path, tool call ID, etc.), `tokens`, `reason`.
- **`ContextRemoved`** — something left the context window. Metadata: `item_type`, `item_ref`, `tokens_freed`, `reason` (`evicted_lru`, `compressed`, `explicitly_dropped`, `session_ended`).

#### Timeline Pairing Logic

`GET /sessions/{id}/context` reconstructs the timeline by:
1. Scanning all `ContextAdded` and `ContextRemoved` events in chronological order.
2. Matching each `ContextRemoved` to the **oldest open `ContextAdded`** for the same `item_ref` (FIFO).
3. **Re-added items create distinct timeline entries** — if a file is added, removed (evicted), then re-added, this produces two separate records. A file re-read after eviction is a meaningfully different event from continuous residency.
4. Computing a running `total_tokens_in_context` total updated at every add/remove event.
5. Tracking `peak_context_tokens` and `peak_context_at` as the running total evolves.

#### SDK Note (Phase 4 follow-up)

The AgentXray SDK requires a new method:
```python
record_context_change(item_type, item_ref, tokens, added: bool, reason: str)
```
This emits `ContextAdded` / `ContextRemoved` events with the expected metadata structure. **This is not yet wired up** — it must be added to the SDK as a Phase 4 SDK follow-up task.

---

### Waste Detector

The Waste Detector is a **deterministic rule engine** — not ML, not heuristic scoring. Each rule is a pure function `(events, file_relevance_rows) → list[Finding]`, so the same session always produces the same findings. Users can see exactly which rule fired and why.

#### The 7 Built-In Rules

| Rule ID | Severity | Fires When |
|---|---|---|
| `repeated_file_reads` | medium | Same `file_path` read **3 or more times** in one session |
| `repeated_tool_calls` | medium | Same tool + identical arguments called **3 or more times** |
| `repeated_grep_or_search` | low | Search/grep tool called with identical query **2 or more times** (case-insensitive) |
| `unused_large_file` | high | File with `tokens_cost > 2000` AND `relevance_score < 0.2` (wasted threshold) |
| `huge_lockfile_read` | high | Lockfile (`package-lock.json`, `yarn.lock`, `Cargo.lock`, etc.) read with `tokens > 2000` |
| `repeated_readme_or_docs` | low | Documentation file (`README*`, `CHANGELOG*`, `*.md`, `docs/**`) read **2 or more times** |
| `large_terminal_output` | medium | `ToolFinished` event with output tokens **> 5000** |

All thresholds are configurable via settings (`unused_large_file_tokens_threshold`, `large_output_tokens_threshold`, `lockfile_patterns`, `doc_patterns`).

#### Cache-and-Recompute-on-Stale Pattern

`GET /sessions/{id}/waste-findings` uses a simple caching strategy:
- If cached findings exist and `computed_at >= last_event_at` for the session → return cache immediately.
- Otherwise (missing or stale) → run all 7 rules, save results, return fresh findings.

`POST /sessions/{id}/waste-findings/recompute` always recomputes regardless of cache state.

**Trade-off note**: This on-read recomputation strategy is correct at Phase 4 scale. A background job scheduler would be needed if rule computation becomes expensive or session volumes grow substantially.

#### Each Finding Contains

```json
{
  "rule_id": "repeated_file_reads",
  "severity": "medium",
  "title": "'src/utils.py' read 4 times in this session",
  "description": "Detailed human-readable explanation of what was detected",
  "related_event_ids": ["e1", "e2", "e3", "e4"],
  "estimated_wasted_tokens": 1500,
  "suggestion": "Concrete, actionable recommendation"
}
```

Findings are sorted **high → medium → low** severity, then by `estimated_wasted_tokens` descending.

#### Phase 5+ Extension Note

A plugin-based custom rule system is the natural next step once there is a concrete second consumer of this interface. Phase 4 uses a flat single-file rule layout (`services/waste_detector.py`) — no extension mechanism is needed yet.

---

## Phase 5: Multi-Provider Observability

### Multi-Provider Ingestion
The event schema has been extended with the following optional fields:
- `provider`: Specifies the LLM provider (`"anthropic"`, `"openai"`, `"gemini"`, `"ollama"`, or `"custom"`). If omitted during ingestion, it defaults to `"anthropic"` for backwards compatibility. Unknown provider strings are normalized to `"custom"` while preserving the original string inside `metadata["original_provider"]`.
- `model`: Identifies the exact model name.
- `reasoning_tokens`: Captured completion tokens dedicated to reasoning, which are subtracted from output token calculations to avoid double billing.

### Pricing DB Table (`provider_pricing`)
Supports temporal cost lookups per provider, model, and effective timestamp.
To add or update pricing rows, use the database update utility:
```bash
python scripts/update_pricing.py --provider <provider> --model <model> --input <input_price_per_m> --output <output_price_per_m> [--reasoning <reasoning_price_per_m>] [--effective-from <unix_ms_timestamp>] [--db-path <path>]
```

### Endpoints
- `GET /providers/pricing`: Returns the current effective pricing schema.
- `GET /sessions`: Extended with an optional `provider` query parameter for session filtering.

# AgentXray: Context Observability & Prompt Optimization for Developer Agents

AgentXray is a local-first context observability, token cost tracking, and prompt optimization platform designed specifically for developer agents. It allows you to monitor prompt timelines, detect redundant context/tool usage (waste findings), profile token expenditures, and optimize prompt file layouts to fit LLM budgets.

---

## Architecture Overview

```mermaid
graph TD
    subgraph Clients / SDKs
        PythonSDK[Python SDK]
        TSSDK[TypeScript SDK]
        RustCLI[Rust CLI client]
    end

    subgraph Backend Services
        FastAPI[FastAPI Gateway]
        CostCalculator[Cost Calculator]
        WasteDetector[Waste Detector Rules]
        Optimizer[Context Optimizer]
        PluginRegistry[Extensibility Plugin Registry]
    end

    subgraph Databases
        SQLite[(SQLite/Postgres)]
    end

    subgraph User Interface
        ReactApp[Vite + React Dashboard]
    end

    %% Flow connections
    PythonSDK -->|HTTP Ingest| FastAPI
    TSSDK -->|HTTP Ingest| FastAPI
    RustCLI -->|HTTP & WebSockets| FastAPI
    ReactApp -->|HTTP & WebSockets| FastAPI
    FastAPI --> CostCalculator
    FastAPI --> WasteDetector
    FastAPI --> Optimizer
    FastAPI --> PluginRegistry
    FastAPI --> SQLite
```

---

## Directory Structure

AgentXray is organized as a monorepo workspace containing the following components:

| Component | Path | Technology Stack | Description |
|---|---|---|---|
| **Backend** | [`/backend`](file:///e:/AgentXray/backend) | Python, FastAPI, SQLAlchemy | Core API server, database storage management, analysis rules execution, and optimization pipelines. |
| **Frontend** | [`/frontend`](file:///e:/AgentXray/frontend) | React, Vite, Vanilla CSS | Interactive dashboard displaying timelines, file relevance matrices, token expenditure metrics, and session summaries. |
| **Rust CLI** | [`/cli-rs`](file:///e:/AgentXray/cli-rs) | Rust, Clap, Ratatui, Reqwest | Self-contained, zero-dependency binary client featuring interactive playback debugging, websocket follow mode, and connection diagnostics. |
| **Python SDK** | [`/sdk`](file:///e:/AgentXray/sdk) | Python, Sentence-Transformers | Observability instrumentation adapter for Python-based developer agents (auto-wraps OpenAI/Anthropic clients). |
| **TypeScript SDK** | [`/packages/sdk-ts`](file:///e:/AgentXray/packages/sdk-ts) | TypeScript, Xenova/Transformers | Observability instrumentation adapter for Node.js developer agents using local ONNX models for offline embeddings. |

---

## Core Features

### 1. Observability and Cost Tracking
- **Automated Cost Calculation**: Computes exact token usage and USD cost for OpenAI, Anthropic, and other providers.
- **Side-by-Side Comparisons**: Evaluates token differences, file reads, and expenditures between two debugging runs.
- **Provider Costs Breakdown**: Visualizes reasoning tokens, input/output distributions, and pricing statistics.

### 2. Waste Findings Detector (7 Built-in Rules)
The platform audits session event histories to identify redundant actions and context blow-ups:
- **Duplicate File Reads**: Flagging files read multiple times without edits.
- **Large Terminal Output**: Capturing excessive console logging that leaks tokens.
- **Unused Large Files**: Catching huge context files included in prompts but never referenced in symbol calls.
- **Repeated Grep/Search**: Detecting redundant codebase search queries.
- **Repeated Tool Calls**: Highlighting identical tool invocations returning identical values.
- **Repeated README/Docs**: flagging unchanging documentation templates in context windows.

### 3. Extensible Plugin System
Add custom behaviors without touching core codebase logic:
- **Provider Plugins**: Support new LLM APIs and custom cost normalizations.
- **Waste Detector Rules**: Define custom regex or heuristic analyzers for context waste.
- **Exporter Plugins**: Create custom report generation output layouts (comes with built-in JSON and Tabular CSV).
- **Visualization Modules**: Render customized metrics charts inside the frontend dashboard.
- **Storage Backends**: Register new database storage adapters.

### 4. Budget Context Optimizer
- **Intelligent Ranking**: Ranks prompt source files using TF-IDF symbol overlap and vector embeddings similarity.
- **Compression Planner**: Uses LLMs or local parsers to compress low-relevance code files.
- **Confirmation Friction Guards**: Enforces typed confirmation in CLI and API boundaries before executing expensive AI compression.

---

## Quick Start

### 1. Run the Backend & Database
Launch the backend and database services using Docker Compose:
```bash
docker-compose up -d
```
The FastAPI backend will bind to `http://localhost:8000`.

### 2. Launch the Frontend UI Dashboard
Navigate to the frontend folder and run the Vite development server:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run connection checks and interactive debugs via Rust CLI
Configure the Rust CLI client to point to the local backend:
```bash
cd cli-rs
cargo install --path .

# Run diagnostics checks
agentxray doctor

# Start interactive ratatui playback debugger
agentxray replay <session_id>
```

---

## SDK Integrations

### Python SDK Usage
```python
from agentxray.sdk import trace_session
from openai import OpenAI

with trace_session("debug-login-flow") as session:
    client = session.wrap_openai(OpenAI())
    
    # Auto-recorded and tracked
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[{"role": "user", "content": "Explain async/await"}]
    )
    
    # Record filesystem observations
    session.record_file_read("src/auth.py", tokens=250)
```

### TypeScript SDK Usage
```typescript
import { traceSession } from '@agentxray/sdk';
import Anthropic from '@anthropic-ai/sdk';

await traceSession('debug-login-flow', async (session) => {
  const anthropic = session.wrapAnthropic(new Anthropic());
  
  // Auto-recorded and tracked
  const response = await anthropic.messages.create({
    model: 'claude-3-opus-20240229',
    max_tokens: 1000,
    messages: [{ role: 'user', content: 'Explain closures' }]
  });

  // Record filesystem observations
  session.recordFileRead('src/auth.ts');
});
```

---

## Documentation and Development
- **Extensibility Guide**: Refer to [PLUGIN_DEVELOPMENT.md](file:///e:/AgentXray/PLUGIN_DEVELOPMENT.md) to build custom rules, exporters, or providers.
- **Rust CLI Manual**: Refer to [cli-rs/README.md](file:///e:/AgentXray/cli-rs/README.md) for CLI commands reference and configuration overrides.
- **Backend Manual**: Refer to [backend.md](file:///e:/AgentXray/backend.md) for backend APIs.
- **Frontend Manual**: Refer to [frontend.md](file:///e:/AgentXray/frontend.md) for UI architectures.

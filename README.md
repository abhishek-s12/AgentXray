# AgentXray Workspace

This is the monorepo workspace for **AgentXray**, a local-first observability and context optimization tool for developer agents.

## Project Structure
- [/backend](file:///e:/AgentXray/backend): FastAPI-based observability data collector, database registry, and prompt optimization pipeline backend.
- [/frontend](file:///e:/AgentXray/frontend): Vite + React single page app visualizing prompt timelines, token waste, and interactive cost analysis graphs.
- [/sdk](file:///e:/AgentXray/sdk): Python Client SDK for logging events dynamically from developer agents.
- [/cli-rs](file:///e:/AgentXray/cli-rs): Zero-dependency Rust CLI client (`agentxray`) supporting interactive playback debugger (TUI), timeline follows, connection diagnostics, and optimization pipelines.

## Getting Started

### 1. Run the Backend
Refer to [backend/README.md](file:///e:/AgentXray/backend/README.md) or start via Docker:
```bash
docker-compose up
```

### 2. Run the Rust CLI
Compile or install the CLI client locally:
```bash
cargo install --path cli-rs/
agentxray --help
```
For full configuration instructions, read the [cli-rs/README.md](file:///e:/AgentXray/cli-rs/README.md).

# AgentXray Rust CLI

A local-first observability and context optimization CLI tool built in Rust. It interacts with the AgentXray backend to analyze token costs, visualize timelines, replay events in the terminal, audit context waste, and optimize prompt file layouts.

## Why Rust? (CLI Rationale)
- **Zero Runtime Dependencies**: Unlike Python-based CLI applications, the Rust binary is compiled into a single, self-contained executable. Users do not need to install Python, configure virtual environments, or manage pip packages.
- **Fast Execution**: Extremely low startup latency (~1ms), crucial for responsive terminal tooling and CI/CD pipelines.
- **Robustness**: Compile-time safety guarantees, strict type validation, and direct error recovery preventing abrupt crashes.
- **Easy Distribution**: Cross-compiled release binaries are built automatically via CI for macOS (x86_64, aarch64), Linux (x86_64, aarch64), and Windows (x86_64).

---

## Installation

### Method 1: Direct Binary Download (Recommended)
Download the pre-compiled binary for your system architecture from the [GitHub Releases](https://github.com/your-repo/agentxray/releases) page:
- **macOS (Apple Silicon)**: `agentxray-aarch64-apple-darwin.tar.gz`
- **macOS (Intel)**: `agentxray-x86_64-apple-darwin.tar.gz`
- **Linux (x86_64)**: `agentxray-x86_64-unknown-linux-gnu.tar.gz`
- **Linux (AArch64)**: `agentxray-aarch64-unknown-linux-gnu.tar.gz`
- **Windows**: `agentxray-x86_64-pc-windows-msvc.zip`

Extract the binary and place it in your system's PATH.

### Method 2: Cargo Install (From Source)
If you have the Rust toolchain installed, you can compile and install directly from the workspace:
```bash
cargo install --path cli-rs/
```

---

## Configuration

The CLI needs the base URL of your running AgentXray backend and (optionally) an ingestion token.

### 1. Interactive Setup
Run `init` to configure the credentials interactively:
```bash
agentxray init
```

### 2. Configuration File Paths
Configuration settings are saved to a platform-specific standard directory:
- **Windows**: `%APPDATA%\agentxray\agentxray\config\config.toml`
  (Typically `C:\Users\<Username>\AppData\Roaming\agentxray\agentxray\config\config.toml`)
- **macOS**: `~/Library/Application Support/com.agentxray.agentxray/config.toml`
- **Linux**: `~/.config/agentxray/config.toml`

**Example `config.toml` contents:**
```toml
api_base_url = "http://localhost:8000"
ingest_token = "your-auth-token-here"
```

### 3. Environment Variable Overrides
You can override the configured settings at runtime using the following environment variables:
- `AGENTXRAY_API_URL`: Directs the CLI to a specific backend base URL.
- `AGENTXRAY_TOKEN`: Overrides the authentication/ingestion token.

Example:
```bash
AGENTXRAY_API_URL=https://prod-xray.internal AGENTXRAY_TOKEN=secret agentxray inspect sess_123
```

---

## Commands

### `init`
Configure the backend connection base URL and token. Supports interactive prompt inputs as well as `--api-url`, `--token`, and `--non-interactive` flags.

### `doctor`
Run diagnostics on configuration directories and verify connections to the backend server.
```bash
agentxray doctor
```

### `inspect <session_id>`
Fetch and print the session summary details, total cost in USD, token counts, cost breakdown per provider, and file relevance rankings.
```bash
agentxray inspect sess_xyz
```

### `timeline <session_id>`
Sequentially print log events.
- Add `--follow` to tail live streaming events via WebSocket connection.
```bash
agentxray timeline sess_xyz --follow
```

### `replay <session_id>`
Interactive TUI terminal debugger built on `ratatui`. Walk through events step-by-step using keyboard controls (`Space`/`Enter` for next, `B` for back, `Q` to quit) and view live cumulative costs and token counts.
```bash
agentxray replay sess_xyz
```

### `analyze <session_id>`
Audits session waste findings. Categorizes findings into severity levels (High, Medium, Low).
- **Exit Code**: Exits with code `1` if a **High** severity waste finding is present (ideal for blocking waste in CI/CD pipeline tests), and `0` otherwise.

### `optimize <session_id> --budget <tokens>`
Run file context optimization pipelines.
- Supports `--compress-with-llm` to reduce file sizes using AI.
- Includes a typed safety confirmation ("yes") friction guard if actual Anthropic API costs are expected.
- Add `--export <path>` to save the generated optimization layout plan directly.

### `compare <session_id_a> <session_id_b>`
Compare session costs, input/output tokens, and file changes side-by-side.

### `export <session_id> --format <format> --output <file>`
Download the session log in custom formats (e.g., `json`, `csv`, or custom formats registered via backend plugins).

### `profile <session_id>`
Convenience wrapper running both `inspect` and `analyze` in one unified summary report.

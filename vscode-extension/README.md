# AgentXray VS Code Extension

Surface AI coding agent session telemetry, cost profiling, and context waste analysis directly in your editor.

## Key Features

1. **Session Explorer**: A sidebar tree view listing agent sessions from the backend, grouped by **Live Sessions** (currently running) and **Recent Sessions** (completed, ordered chronologically).
2. **Timeline / Replay Webview**: Select any session from the sidebar to open a rich interactive webview panel. Reuses the visual scatter charts, event trace timeline, and replay scrubber components.
3. **Inline File Annotations**: Adds a non-intrusive `CodeLens` at the top of files read during the *most recent* session for the workspace, showing their token cost and relevance score (flagging wasted files).
4. **Live Telemetry Status Bar**: Displays real-time token count and estimated cost in the status bar while a live session is active.
5. **Waste Findings Notifier**: Rate-limited warning notifications inside VS Code when a high severity waste rule is violated in a live session.

## Configuration Settings

Define backend connections via standard VS Code settings:

- `agentxray.apiBaseUrl`: FastAPI backend URL (default: `http://localhost:8000`).
- `agentxray.inlineAnnotations.enabled`: Toggle editor inline CodeLens annotations (default: `true`).
- `agentxray.pollIntervalSeconds`: Refresh rate for the Session Explorer and Live Notifiers (default: `30` seconds).

### Authentication Credentials

To configure secure access tokens (if the backend requires authentication):
- Run `AgentXray: Configure Backend Connection` from the Command Palette (`Ctrl+Shift+P`).
- This will prompt you for the base URL and the Ingest Token, saving the token securely in VS Code's `SecretStorage` keychain.

## Manual Packaging & early Testing

To package the extension into a sideloadable `.vsix` installer:

1. **Install global requirements**:
   ```bash
   npm install -g @vscode/vsce
   ```
2. **Build and Package**:
   ```bash
   npm run build-all
   npx vsce package
   ```
3. **Install manually**:
   - In VS Code, open Extensions View (`Ctrl+Shift+X`).
   - Click the `...` menu in the top right.
   - Choose **Install from VSIX...** and select the built `.vsix` file.

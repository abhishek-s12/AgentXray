import * as vscode from "vscode";
import * as path from "path";
import { ApiClient, FileRelevanceOut } from "../apiClient";

export class RelevanceCodeLensProvider implements vscode.CodeLensProvider {
  private _onDidChangeCodeLenses: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses: vscode.Event<void> = this._onDidChangeCodeLenses.event;

  // Cache settings
  private cachedSessionId: string | null = null;
  private cachedRelevance: Map<string, FileRelevanceOut> = new Map();
  private cachedReadCounts: Map<string, number> = new Map();
  private lastFetchTime = 0;
  private cacheTTL = 15000; // 15 seconds cache lifetime

  constructor() {
    // Refresh CodeLenses when active configuration changes
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("agentxray")) {
        this.invalidateCache();
        this._onDidChangeCodeLenses.fire();
      }
    });
  }

  public invalidateCache() {
    this.cachedSessionId = null;
    this.cachedRelevance.clear();
    this.cachedReadCounts.clear();
    this.lastFetchTime = 0;
  }

  public provideCodeLenses(
    document: vscode.TextDocument,
    token: vscode.CancellationToken
  ): vscode.CodeLens[] | Thenable<vscode.CodeLens[]> {
    const config = vscode.workspace.getConfiguration("agentxray");
    const enabled = config.get<boolean>("inlineAnnotations.enabled") ?? true;
    if (!enabled) {
      return [];
    }

    return this.getWorkspaceSessionData().then((data) => {
      if (!data || !this.cachedSessionId) {
        return [];
      }

      const relativePath = vscode.workspace.asRelativePath(document.uri).replace(/\\/g, "/");
      const relevance = this.cachedRelevance.get(relativePath);

      if (!relevance) {
        return [];
      }

      const readCount = this.cachedReadCounts.get(relativePath) || 1;
      const relevanceScore = relevance.relevance_score;
      const statusText = relevance.is_wasted ? "(wasted)" : "(relevant)";

      const title = `AgentXray: read ${readCount}x, relevance ${relevanceScore.toFixed(2)} ${statusText} — view session`;
      const range = new vscode.Range(0, 0, 0, 0);

      const codeLens = new vscode.CodeLens(range);
      codeLens.command = {
        title,
        command: "agentxray.inspectWorkspaceSession",
        arguments: [this.cachedSessionId],
      };

      return [codeLens];
    }).catch(() => []);
  }

  private async getWorkspaceSessionData(): Promise<boolean> {
    const now = Date.now();
    if (this.cachedSessionId && (now - this.lastFetchTime < this.cacheTTL)) {
      return true;
    }

    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return false;
    }

    const currentWorkspacePath = folders[0].uri.fsPath.replace(/\\/g, "/").toLowerCase();

    try {
      const sessions = await ApiClient.getSessions();
      if (sessions.length === 0) {
        return false;
      }

      // Scan the 10 most recent sessions to find one matching this workspace
      let matchingSessionId: string | null = null;
      for (const session of sessions.slice(0, 10)) {
        const timeline = await ApiClient.getSessionTimeline(session.session_id);
        const hasMatchingWorkspace = timeline.some((evt) => {
          const wsId = evt.metadata?.workspace_id;
          return typeof wsId === "string" && wsId.toLowerCase() === currentWorkspacePath;
        });

        if (hasMatchingWorkspace) {
          matchingSessionId = session.session_id;
          break;
        }
      }

      if (!matchingSessionId) {
        this.invalidateCache();
        return false;
      }

      // Fetch files and calculate read counts
      const files = await ApiClient.getSessionFiles(matchingSessionId);
      const timeline = await ApiClient.getSessionTimeline(matchingSessionId);

      this.cachedSessionId = matchingSessionId;
      this.cachedRelevance.clear();
      this.cachedReadCounts.clear();

      for (const file of files) {
        const normPath = file.file_path.replace(/\\/g, "/");
        this.cachedRelevance.set(normPath, file);
      }

      // Count FileRead events per relative file path
      for (const evt of timeline) {
        if (evt.type === "FileRead" && evt.metadata?.filePath) {
          const absPath = String(evt.metadata.filePath);
          const relPath = vscode.workspace.asRelativePath(vscode.Uri.file(absPath)).replace(/\\/g, "/");
          this.cachedReadCounts.set(relPath, (this.cachedReadCounts.get(relPath) || 0) + 1);
        }
      }

      this.lastFetchTime = now;
      return true;
    } catch {
      return false;
    }
  }
}

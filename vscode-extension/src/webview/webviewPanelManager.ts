import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import WebSocket from "ws";
import { ApiClient } from "../apiClient";
import { WebviewMessage } from "./messageProtocol";

export class WebviewPanelManager {
  public static currentPanel: WebviewPanelManager | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];
  private _ws: WebSocket | null = null;
  private _activeSessionId: string | null = null;

  public static createOrShow(extensionUri: vscode.Uri, sessionId: string) {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (WebviewPanelManager.currentPanel) {
      WebviewPanelManager.currentPanel._panel.reveal(column);
      WebviewPanelManager.currentPanel.loadSession(sessionId);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "agentxrayTimeline",
      "AgentXray Timeline",
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, "dist"),
          vscode.Uri.joinPath(extensionUri, "webview-ui", "dist"),
        ],
      }
    );

    WebviewPanelManager.currentPanel = new WebviewPanelManager(panel, extensionUri, sessionId);
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, sessionId: string) {
    this._panel = panel;
    this._extensionUri = extensionUri;

    this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      async (message: WebviewMessage) => {
        try {
          switch (message.type) {
            case "fetchSessionData":
              await this.handleFetchSessionData(message.sessionId);
              break;
            case "addBookmark":
              const b = await ApiClient.addBookmark(message.sessionId, message.eventId, message.note);
              this._panel.webview.postMessage({ type: "bookmarkAdded", bookmark: b });
              break;
            case "deleteBookmark":
              await ApiClient.deleteBookmark(message.bookmarkId);
              this._panel.webview.postMessage({ type: "bookmarkDeleted", bookmarkId: message.bookmarkId });
              break;
            case "runOptimization":
              const plan = await ApiClient.runOptimization(
                message.sessionId,
                message.budget,
                message.compressWithLlm,
                message.confirm
              );
              this._panel.webview.postMessage({ type: "optimizationResult", plan });
              break;
            case "openFile":
              await this.handleOpenFile(message.filePath, message.line);
              break;
          }
        } catch (err: any) {
          this._panel.webview.postMessage({
            type: "apiError",
            action: message.type,
            error: err.message || String(err),
          });
        }
      },
      null,
      this._disposables
    );

    this.loadSession(sessionId);
  }

  public loadSession(sessionId: string) {
    this._activeSessionId = sessionId;
    this._panel.webview.postMessage({ type: "sessionChanged", sessionId });
    this.handleFetchSessionData(sessionId);
  }

  private async handleFetchSessionData(sessionId: string) {
    try {
      const summary = await ApiClient.getSessionSummary(sessionId);
      const files = await ApiClient.getSessionFiles(sessionId);
      const events = await ApiClient.getSessionTimeline(sessionId);
      const bookmarks = await ApiClient.getBookmarks(sessionId);
      const wasteFindings = await ApiClient.getWasteFindings(sessionId);

      this._panel.webview.postMessage({
        type: "sessionData",
        sessionId,
        summary,
        files,
        events,
        bookmarks,
        wasteFindings,
      });

      // Handle Live WebSocket streaming if live
      this.closeWebSocket();
      
      // Let's check from sessions list if this one is live
      const sessions = await ApiClient.getSessions();
      const sessionSummary = sessions.find((s) => s.session_id === sessionId);
      if (sessionSummary && sessionSummary.is_live) {
        this.setupWebSocket(sessionId);
      }
    } catch (err: any) {
      this._panel.webview.postMessage({
        type: "apiError",
        action: "fetchSessionData",
        error: err.message || String(err),
      });
    }
  }

  private setupWebSocket(sessionId: string) {
    const config = vscode.workspace.getConfiguration("agentxray");
    const baseUrl = (config.get<string>("apiBaseUrl") || "http://localhost:8000")
      .replace(/\/+$/, "")
      .replace(/^http/, "ws"); // Map http -> ws, https -> wss
      
    ApiClient.getIngestToken().then((token) => {
      const wsUrl = `${baseUrl}/ws/sessions/${sessionId}?token=${token}`;
      this._ws = new WebSocket(wsUrl);

      this._ws.on("message", (data) => {
        try {
          const payload = JSON.parse(data.toString());
          if (payload.type === "backlog") {
            this._panel.webview.postMessage({
              type: "liveBacklog",
              sessionId,
              events: payload.data.events,
              fileRelevance: payload.data.file_relevance,
            });
          } else {
            this._panel.webview.postMessage({
              type: "liveUpdate",
              sessionId,
              event: payload,
            });
          }
        } catch {}
      });

      this._ws.on("error", () => {
        this.closeWebSocket();
      });
    }).catch(() => {});
  }

  private closeWebSocket() {
    if (this._ws) {
      try {
        this._ws.terminate();
      } catch {}
      this._ws = null;
    }
  }

  private async handleOpenFile(filePath: string, line?: number) {
    let fileUri: vscode.Uri | null = null;
    if (path.isAbsolute(filePath)) {
      fileUri = vscode.Uri.file(filePath);
    } else {
      const folders = vscode.workspace.workspaceFolders;
      if (folders && folders.length > 0) {
        fileUri = vscode.Uri.file(path.join(folders[0].uri.fsPath, filePath));
      }
    }

    if (fileUri) {
      try {
        const doc = await vscode.workspace.openTextDocument(fileUri);
        const editor = await vscode.window.showTextDocument(doc);
        if (line !== undefined && line > 0) {
          const pos = new vscode.Position(line - 1, 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
        }
      } catch (err: any) {
        vscode.window.showErrorMessage(`AgentXray: Failed to open file. ${err.message}`);
      }
    }
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "webview-ui", "dist", "assets", "index.js")
    );
    const cssUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this._extensionUri, "webview-ui", "dist", "assets", "index.css")
    );

    const nonce = getNonce();

    // CSP: Restrict script-src to our specific webview-ui dist bundle. Allow style unsafe-inline for React/Tailwind runtime injection.
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; script-src 'nonce-${nonce}' ${webview.cspSource}; style-src 'unsafe-inline' ${webview.cspSource}; font-src ${webview.cspSource};">
  <link rel="stylesheet" href="${cssUri}">
  <title>AgentXray Timeline</title>
</head>
<body class="bg-background text-foreground min-h-screen">
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }

  public dispose() {
    WebviewPanelManager.currentPanel = undefined;

    this.closeWebSocket();
    this._panel.dispose();

    while (this._disposables.length) {
      const x = this._disposables.pop();
      if (x) {
        x.dispose();
      }
    }
  }
}

function getNonce() {
  let text = "";
  const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

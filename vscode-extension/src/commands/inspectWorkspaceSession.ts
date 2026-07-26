import * as vscode from "vscode";
import { ApiClient } from "../apiClient";
import { WebviewPanelManager } from "../webview/webviewPanelManager";

export async function inspectWorkspaceSessionCommand(context: vscode.ExtensionContext, sessionIdArg?: string) {
  let sessionId = sessionIdArg;

  if (!sessionId) {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      vscode.window.showErrorMessage("AgentXray: No open workspaces found to inspect.");
      return;
    }

    const currentWorkspacePath = folders[0].uri.fsPath.replace(/\\/g, "/").toLowerCase();
    
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "AgentXray: Identifying latest workspace session...",
        cancellable: false,
      },
      async () => {
        try {
          const sessions = await ApiClient.getSessions();
          for (const s of sessions.slice(0, 15)) {
            const timeline = await ApiClient.getSessionTimeline(s.session_id);
            const matches = timeline.some((evt) => {
              const wsId = evt.metadata?.workspace_id;
              return typeof wsId === "string" && wsId.toLowerCase() === currentWorkspacePath;
            });

            if (matches) {
              sessionId = s.session_id;
              break;
            }
          }
        } catch (err: any) {
          vscode.window.showErrorMessage(`AgentXray: Failed to query sessions. ${err.message}`);
        }
      }
    );
  }

  if (sessionId) {
    WebviewPanelManager.createOrShow(context.extensionUri, sessionId);
  } else {
    vscode.window.showInformationMessage("AgentXray: No previous sessions found for this workspace.");
  }
}

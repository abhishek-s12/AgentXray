import * as vscode from "vscode";
import { ApiClient } from "../apiClient";
import { WebviewPanelManager } from "../webview/webviewPanelManager";

export async function runOptimizationCommand(context: vscode.ExtensionContext) {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    vscode.window.showErrorMessage("AgentXray: No open workspaces found to optimize.");
    return;
  }

  const currentWorkspacePath = folders[0].uri.fsPath.replace(/\\/g, "/").toLowerCase();
  let sessionId: string | null = null;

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
    vscode.window.showErrorMessage(`AgentXray: Failed to fetch sessions: ${err.message}`);
    return;
  }

  if (!sessionId) {
    vscode.window.showInformationMessage("AgentXray: No sessions found for this workspace to optimize.");
    return;
  }

  const budgetStr = await vscode.window.showInputBox({
    prompt: "Enter context token budget (number of tokens)",
    value: "10000",
    validateInput: (value) => {
      const parsed = parseInt(value);
      if (isNaN(parsed) || parsed <= 0) {
        return "Please enter a positive integer.";
      }
      return null;
    },
  });

  if (!budgetStr) return;
  const budget = parseInt(budgetStr);

  const compressSelection = await vscode.window.showQuickPick(
    ["No (Local heuristic only)", "Yes (Summarize files using Anthropic LLM)"],
    {
      placeHolder: "Use LLM-based file compression?",
    }
  );

  if (!compressSelection) return;
  const compressWithLlm = compressSelection.includes("Yes");

  // Show panel first
  WebviewPanelManager.createOrShow(context.extensionUri, sessionId);

  // Trigger optimization in progress
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "AgentXray: Generating optimization plan...",
      cancellable: false,
    },
    async () => {
      try {
        const plan = await ApiClient.runOptimization(sessionId!, budget, compressWithLlm, true);
        if (WebviewPanelManager.currentPanel) {
          // Send optimization result to webview
          (WebviewPanelManager.currentPanel as any)._panel.webview.postMessage({
            type: "optimizationResult",
            plan,
          });
        }
      } catch (err: any) {
        vscode.window.showErrorMessage(`AgentXray: Optimization failed. ${err.message}`);
      }
    }
  );
}

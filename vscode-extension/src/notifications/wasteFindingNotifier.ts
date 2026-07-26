import * as vscode from "vscode";
import { ApiClient } from "../apiClient";

export class WasteFindingNotifier {
  private pollTimer: NodeJS.Timeout | null = null;
  private notifiedRulesPerSession: Map<string, Set<string>> = new Map();
  private currentLiveSessionId: string | null = null;

  constructor() {
    this.startPolling();
  }

  private startPolling() {
    const config = vscode.workspace.getConfiguration("agentxray");
    const interval = (config.get<number>("pollIntervalSeconds") || 30) * 1000;

    this.checkWasteFindings();
    this.pollTimer = setInterval(() => {
      this.checkWasteFindings();
    }, interval);
  }

  private async checkWasteFindings() {
    try {
      const sessions = await ApiClient.getSessions();
      const liveSession = sessions.find((s) => s.is_live);

      if (!liveSession) {
        this.currentLiveSessionId = null;
        return;
      }

      const sessionId = liveSession.session_id;
      this.currentLiveSessionId = sessionId;

      const findings = await ApiClient.getWasteFindings(sessionId);
      const highFindings = findings.filter((f) => f.severity === "high");

      if (!this.notifiedRulesPerSession.has(sessionId)) {
        this.notifiedRulesPerSession.set(sessionId, new Set());
      }
      const notifiedSet = this.notifiedRulesPerSession.get(sessionId)!;

      for (const finding of highFindings) {
        if (!notifiedSet.has(finding.rule_id)) {
          notifiedSet.add(finding.rule_id);
          this.triggerNotification(sessionId, finding.title, finding.rule_id);
        }
      }
    } catch {
      // Ignore errors during polling
    }
  }

  private triggerNotification(sessionId: string, title: string, ruleId: string) {
    vscode.window
      .showWarningMessage(
        `AgentXray: High severity context waste detected (${ruleId}) - "${title}"`,
        "View Findings"
      )
      .then((selection) => {
        if (selection === "View Findings") {
          vscode.commands.executeCommand("agentxray.inspectWorkspaceSession", sessionId);
          // Wait, after inspectWorkspaceSession is executed, we can post a tab selection message to show "findings" tab.
          // The webview manager handles it since it opens or reveals the current panel.
        }
      });
  }

  public dispose() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
  }
}

import * as vscode from "vscode";
import WebSocket from "ws";
import { ApiClient } from "../apiClient";

export class LiveTelemetryStatusBar {
  private statusBarItem: vscode.StatusBarItem;
  private pollTimer: NodeJS.Timeout | null = null;
  private ws: WebSocket | null = null;
  private currentLiveSessionId: string | null = null;

  // Trackers
  private tokensIn = 0;
  private tokensOut = 0;
  private estimatedCost = 0.0;

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.statusBarItem.command = "agentxray.openSessionExplorer";
    this.startPolling();
  }

  public show() {
    this.statusBarItem.show();
  }

  public hide() {
    this.statusBarItem.hide();
  }

  private startPolling() {
    const config = vscode.workspace.getConfiguration("agentxray");
    const interval = (config.get<number>("pollIntervalSeconds") || 30) * 1000;

    this.checkLiveSessions();
    this.pollTimer = setInterval(() => {
      this.checkLiveSessions();
    }, interval);
  }

  private async checkLiveSessions() {
    try {
      const sessions = await ApiClient.getSessions();
      const liveSession = sessions.find((s) => s.is_live);

      if (liveSession) {
        if (this.currentLiveSessionId !== liveSession.session_id) {
          // Connect to the new live session
          this.currentLiveSessionId = liveSession.session_id;
          this.tokensIn = liveSession.total_tokens_in;
          this.tokensOut = liveSession.total_tokens_out;
          this.estimatedCost = liveSession.estimated_cost_usd;
          
          this.connectWebSocket(liveSession.session_id);
        }
        this.updateText();
        this.statusBarItem.show();
      } else {
        // No live session
        this.currentLiveSessionId = null;
        this.closeWebSocket();
        this.statusBarItem.hide();
      }
    } catch {
      this.statusBarItem.hide();
    }
  }

  private connectWebSocket(sessionId: string) {
    this.closeWebSocket();

    const config = vscode.workspace.getConfiguration("agentxray");
    const baseUrl = (config.get<string>("apiBaseUrl") || "http://localhost:8000")
      .replace(/\/+$/, "")
      .replace(/^http/, "ws");

    ApiClient.getIngestToken().then((token) => {
      if (this.currentLiveSessionId !== sessionId) return;

      const wsUrl = `${baseUrl}/ws/sessions/${sessionId}?token=${token}`;
      this.ws = new WebSocket(wsUrl);

      this.ws.on("message", (data) => {
        try {
          const payload = JSON.parse(data.toString());
          if (payload.type === "event" && payload.data) {
            const evt = payload.data;
            if (evt.tokens_in) this.tokensIn += evt.tokens_in;
            if (evt.tokens_out) this.tokensOut += evt.tokens_out;
            
            // Simple cost estimation helper
            // Anthropic Sonnet input 3.00, output 15.00
            const costIn = ((evt.tokens_in || 0) / 1000000) * 3.00;
            const costOut = ((evt.tokens_out || 0) / 1000000) * 15.00;
            this.estimatedCost += (costIn + costOut);

            this.updateText();
          } else if (payload.type === "backlog") {
            const bEvents = payload.data.events || [];
            let inT = 0;
            let outT = 0;
            for (const e of bEvents) {
              inT += (e.tokens_in || 0);
              outT += (e.tokens_out || 0);
            }
            this.tokensIn = inT;
            this.tokensOut = outT;
            this.updateText();
          }
        } catch {}
      });

      this.ws.on("error", () => {
        this.closeWebSocket();
      });

      this.ws.on("close", () => {
        this.closeWebSocket();
      });
    }).catch(() => {});
  }

  private closeWebSocket() {
    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {}
      this.ws = null;
    }
  }

  private updateText() {
    const total = this.tokensIn + this.tokensOut;
    const tokensText = total >= 1000000 ? `${(total / 1000000).toFixed(2)}M` : `${Math.round(total / 1000)}k`;
    this.statusBarItem.text = `$(sync~spin) AgentXray: ${tokensText} tokens ($${this.estimatedCost.toFixed(3)})`;
    this.statusBarItem.tooltip = `Live Session ID: ${this.currentLiveSessionId}\nTokens In: ${this.tokensIn}\nTokens Out: ${this.tokensOut}`;
  }

  public dispose() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.closeWebSocket();
    this.statusBarItem.dispose();
  }
}

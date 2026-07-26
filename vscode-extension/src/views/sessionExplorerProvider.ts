import * as vscode from "vscode";
import { ApiClient, SessionSummary } from "../apiClient";

export class SessionExplorerProvider implements vscode.TreeDataProvider<TreeItemNode> {
  private _onDidChangeTreeData: vscode.EventEmitter<TreeItemNode | undefined | null | void> =
    new vscode.EventEmitter<TreeItemNode | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<TreeItemNode | undefined | null | void> =
    this._onDidChangeTreeData.event;

  private pollTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.startPolling();
  }

  public refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  private startPolling(): void {
    const config = vscode.workspace.getConfiguration("agentxray");
    const intervalSeconds = config.get<number>("pollIntervalSeconds") || 30;

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }

    this.pollTimer = setInterval(() => {
      this.refresh();
    }, intervalSeconds * 1000);
  }

  public dispose(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
  }

  getTreeItem(element: TreeItemNode): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: TreeItemNode): Promise<TreeItemNode[]> {
    if (!element) {
      // Root level - Group by Live vs Recent
      try {
        const sessions = await ApiClient.getSessions();
        const liveSessions = sessions.filter((s) => s.is_live);
        const recentSessions = sessions.filter((s) => !s.is_live);

        const nodes: TreeItemNode[] = [];
        if (liveSessions.length > 0) {
          nodes.push(new CategoryNode("Live Sessions", liveSessions, vscode.TreeItemCollapsibleState.Expanded));
        } else {
          // If no live sessions, still show the group but collapsed
          nodes.push(new CategoryNode("Live Sessions (None Active)", [], vscode.TreeItemCollapsibleState.Collapsed));
        }
        nodes.push(new CategoryNode("Recent Sessions", recentSessions, vscode.TreeItemCollapsibleState.Expanded));
        return nodes;
      } catch (err) {
        vscode.window.showErrorMessage(`AgentXray: Failed to fetch sessions. ${err}`);
        return [new ErrorNode("Failed to load sessions")];
      }
    }

    return element.getChildren();
  }
}

export abstract class TreeItemNode extends vscode.TreeItem {
  abstract getChildren(): Promise<TreeItemNode[]>;
}

class CategoryNode extends TreeItemNode {
  constructor(
    label: string,
    private sessions: SessionSummary[],
    collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(label, collapsibleState);
    this.contextValue = "category";
  }

  async getChildren(): Promise<TreeItemNode[]> {
    if (this.sessions.length === 0) {
      return [new InfoNode("No sessions found")];
    }
    return this.sessions.map((s) => new SessionNode(s));
  }
}

class SessionNode extends TreeItemNode {
  constructor(public readonly session: SessionSummary) {
    super(
      `Session: ${session.session_id.substring(0, 13)}...`,
      vscode.TreeItemCollapsibleState.None
    );

    const normProvider = (session.provider || "custom").toLowerCase();
    let themeColor = "charts.foreground";
    if (normProvider === "anthropic") {
      themeColor = "charts.orange";
    } else if (normProvider === "openai") {
      themeColor = "charts.green";
    } else if (normProvider === "gemini") {
      themeColor = "charts.blue";
    } else if (normProvider === "ollama") {
      themeColor = "charts.purple";
    }

    const iconName = session.is_live ? "circle-large-filled" : "history";
    this.iconPath = new vscode.ThemeIcon(iconName, new vscode.ThemeColor(themeColor));

    const wasted = session.wasted_context_pct;
    const costText = session.estimated_cost_usd > 0 ? ` · $${session.estimated_cost_usd.toFixed(4)}` : "";
    this.description = `${session.is_live ? "Live" : "Finished"} · ${wasted.toFixed(1)}% waste · ${session.file_count} files${costText}`;

    const dateStr = new Date(session.started_at).toLocaleString();
    this.tooltip = `Session ID: ${session.session_id}\nStarted: ${dateStr}\nProvider: ${session.provider}\nTokens: ${session.total_tokens_in + session.total_tokens_out}\nWaste: ${wasted.toFixed(1)}%`;

    this.command = {
      command: "agentxray.inspectWorkspaceSession",
      title: "Inspect Session",
      arguments: [session.session_id],
    };

    this.contextValue = "session";
  }

  async getChildren(): Promise<TreeItemNode[]> {
    return [];
  }
}

class InfoNode extends TreeItemNode {
  constructor(label: string) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = "";
    this.iconPath = new vscode.ThemeIcon("info");
  }
  async getChildren(): Promise<TreeItemNode[]> {
    return [];
  }
}

class ErrorNode extends TreeItemNode {
  constructor(label: string) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon("error");
  }
  async getChildren(): Promise<TreeItemNode[]> {
    return [];
  }
}

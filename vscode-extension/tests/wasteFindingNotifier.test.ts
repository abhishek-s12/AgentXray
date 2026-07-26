import { describe, it, expect, vi, beforeEach } from "vitest";
import { WasteFindingNotifier } from "../src/notifications/wasteFindingNotifier";
import { ApiClient } from "../src/apiClient";
import * as vscode from "vscode";

vi.mock("vscode", () => {
  return {
    window: {
      showWarningMessage: vi.fn().mockResolvedValue("View Findings"),
    },
    commands: {
      executeCommand: vi.fn(),
    },
    workspace: {
      getConfiguration: () => ({
        get: (key: string) => {
          if (key === "pollIntervalSeconds") return 30;
          return null;
        },
      }),
    },
  };
});

describe("WasteFindingNotifier", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(vscode.window.showWarningMessage).mockClear();
    vi.mocked(vscode.commands.executeCommand).mockClear();
  });

  it("should trigger warning notification exactly once per rule_id per session", async () => {
    const mockSessions = [
      {
        session_id: "live-session-1",
        started_at: 1000,
        ended_at: null,
        is_live: true,
        total_tokens_in: 10,
        total_tokens_out: 10,
        file_count: 1,
        wasted_context_pct: 0.0,
        estimated_cost_usd: 0.0,
        provider: "anthropic",
      },
    ];

    const mockFindings = [
      {
        id: "finding-1",
        session_id: "live-session-1",
        rule_id: "rule-unused-large-files",
        title: "Unused large files in context",
        description: "Large files were read but not used",
        severity: "high",
        metadata: {},
      },
    ] as any[];

    vi.spyOn(ApiClient, "getSessions").mockResolvedValue(mockSessions);
    vi.spyOn(ApiClient, "getWasteFindings").mockResolvedValue(mockFindings);

    const notifier = new WasteFindingNotifier();
    
    // Trigger check manually (simulate polling event)
    await (notifier as any).checkWasteFindings();
    
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'AgentXray: High severity context waste detected (rule-unused-large-files) - "Unused large files in context"',
      "View Findings"
    );

    // Call again to verify rate-limiting prevents duplicate notifications for the same rule
    await (notifier as any).checkWasteFindings();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1); // Still 1

    // Add a new distinct rule and check that it fires a new notification
    mockFindings.push({
      id: "finding-2",
      session_id: "live-session-1",
      rule_id: "rule-large-outputs",
      title: "Excessively large outputs generated",
      description: "Outputs generated are too large",
      severity: "high",
      metadata: {},
    });

    await (notifier as any).checkWasteFindings();
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(2);
  });
});

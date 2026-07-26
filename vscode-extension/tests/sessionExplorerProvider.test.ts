import { describe, it, expect, vi, beforeEach } from "vitest";
import { SessionExplorerProvider } from "../src/views/sessionExplorerProvider";
import { ApiClient } from "../src/apiClient";

// Mock vscode module
vi.mock("vscode", () => {
  class ThemeIcon {
    constructor(public id: string, public color?: any) {}
  }
  class ThemeColor {
    constructor(public id: string) {}
  }
  class TreeItem {
    constructor(public label: string, public collapsibleState: any) {}
  }
  return {
    ThemeIcon,
    ThemeColor,
    TreeItem,
    TreeItemCollapsibleState: {
      None: 0,
      Collapsed: 1,
      Expanded: 2,
    },
    EventEmitter: class {
      fire() {}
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

describe("SessionExplorerProvider", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should group sessions into Live Sessions and Recent Sessions", async () => {
    const mockSessions = [
      {
        session_id: "live-1",
        started_at: 1000,
        ended_at: null,
        is_live: true,
        total_tokens_in: 100,
        total_tokens_out: 100,
        file_count: 5,
        wasted_context_pct: 0.0,
        estimated_cost_usd: 0.0,
        provider: "anthropic",
      },
      {
        session_id: "recent-1",
        started_at: 500,
        ended_at: 800,
        is_live: false,
        total_tokens_in: 200,
        total_tokens_out: 200,
        file_count: 3,
        wasted_context_pct: 25.0,
        estimated_cost_usd: 0.02,
        provider: "openai",
      },
    ];

    vi.spyOn(ApiClient, "getSessions").mockResolvedValue(mockSessions);

    const provider = new SessionExplorerProvider();
    const roots = await provider.getChildren();

    expect(roots.length).toBe(2);
    expect(roots[0].label).toBe("Live Sessions");
    expect(roots[1].label).toBe("Recent Sessions");

    const liveChildren = await roots[0].getChildren();
    const recentChildren = await roots[1].getChildren();

    expect(liveChildren.length).toBe(1);
    expect(liveChildren[0].label).toContain("live-1");
    expect(liveChildren[0].description).toContain("Live");

    expect(recentChildren.length).toBe(1);
    expect(recentChildren[0].label).toContain("recent-1");
    expect(recentChildren[0].description).toContain("Finished");
    expect(recentChildren[0].description).toContain("25.0% waste");
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { RelevanceCodeLensProvider } from "../src/codeLens/relevanceCodeLensProvider";
import { ApiClient } from "../src/apiClient";

// Mock vscode module
vi.mock("vscode", () => {
  class Range {
    constructor(public startLine: number, public startChar: number, public endLine: number, public endChar: number) {}
  }
  class CodeLens {
    command: any;
    constructor(public range: Range) {}
  }
  return {
    Range,
    CodeLens,
    EventEmitter: class {
      fire() {}
    },
    workspace: {
      getConfiguration: () => ({
        get: (key: string) => {
          if (key === "inlineAnnotations.enabled") return true;
          return null;
        },
      }),
      asRelativePath: (uri: any) => uri.fsPath,
      workspaceFolders: [
        {
          uri: { fsPath: "/workspace/root" },
        },
      ],
      onDidChangeConfiguration: () => ({
        dispose: () => {},
      }),
    },
    Uri: {
      file: (path: string) => ({ fsPath: path }),
    },
  };
});

describe("RelevanceCodeLensProvider", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should display CodeLens for matching workspace files in most recent session", async () => {
    const mockSessions = [
      {
        session_id: "sess-latest",
        started_at: 1000,
        ended_at: 2000,
        is_live: false,
        total_tokens_in: 10,
        total_tokens_out: 10,
        file_count: 1,
        wasted_context_pct: 50.0,
        estimated_cost_usd: 0.0,
        provider: "anthropic",
      },
    ];

    const mockTimeline = [
      {
        id: "evt-1",
        type: "PromptStarted",
        timestamp: 1050,
        parent_id: null,
        duration_ms: null,
        metadata: { workspace_id: "/workspace/root" },
      },
      {
        id: "evt-2",
        type: "FileRead",
        timestamp: 1100,
        parent_id: null,
        duration_ms: null,
        metadata: { filePath: "/workspace/root/src/index.ts" },
      },
    ];

    const mockFiles = [
      {
        file_path: "src/index.ts",
        tokens_cost: 1000,
        symbol_overlap_score: 0.1,
        embedding_similarity_score: 0.1,
        relevance_score: 0.1,
        is_wasted: true,
      },
    ];

    vi.spyOn(ApiClient, "getSessions").mockResolvedValue(mockSessions);
    vi.spyOn(ApiClient, "getSessionTimeline").mockResolvedValue(mockTimeline);
    vi.spyOn(ApiClient, "getSessionFiles").mockResolvedValue(mockFiles);

    const provider = new RelevanceCodeLensProvider();
    
    // Document mock
    const mockDoc = {
      uri: { fsPath: "src/index.ts" },
    } as any;

    const lenses = await provider.provideCodeLenses(mockDoc, {} as any);

    expect(lenses.length).toBe(1);
    expect(lenses[0].command.title).toContain("relevance 0.10 (wasted)");
    expect(lenses[0].command.command).toBe("agentxray.inspectWorkspaceSession");
    expect(lenses[0].command.arguments).toEqual(["sess-latest"]);
  });

  it("should return empty for files not in session relevance data", async () => {
    const mockSessions = [
      {
        session_id: "sess-latest",
        started_at: 1000,
        ended_at: 2000,
        is_live: false,
        total_tokens_in: 10,
        total_tokens_out: 10,
        file_count: 1,
        wasted_context_pct: 50.0,
        estimated_cost_usd: 0.0,
        provider: "anthropic",
      },
    ];

    vi.spyOn(ApiClient, "getSessions").mockResolvedValue(mockSessions);
    vi.spyOn(ApiClient, "getSessionTimeline").mockResolvedValue([
      {
        id: "evt-1",
        type: "PromptStarted",
        timestamp: 1050,
        parent_id: null,
        duration_ms: null,
        metadata: { workspace_id: "/workspace/root" },
      },
    ]);
    vi.spyOn(ApiClient, "getSessionFiles").mockResolvedValue([]);

    const provider = new RelevanceCodeLensProvider();
    
    // File not matching src/index.ts
    const mockDoc = {
      uri: { fsPath: "src/other.ts" },
    } as any;

    const lenses = await provider.provideCodeLenses(mockDoc, {} as any);
    expect(lenses.length).toBe(0);
  });
});

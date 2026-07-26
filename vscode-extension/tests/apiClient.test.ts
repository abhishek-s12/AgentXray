import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiClient } from "../src/apiClient";

// Mock vscode module
vi.mock("vscode", () => {
  return {
    workspace: {
      getConfiguration: () => ({
        get: (key: string) => {
          if (key === "apiBaseUrl") return "http://localhost:8000";
          return null;
        },
      }),
    },
    SecretStorage: class {},
  };
});

describe("ApiClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should retrieve sessions list correctly", async () => {
    const mockSessions = [
      {
        session_id: "sess-1",
        started_at: 1000,
        ended_at: 2000,
        is_live: false,
        total_tokens_in: 50,
        total_tokens_out: 50,
        file_count: 2,
        wasted_context_pct: 10.0,
        estimated_cost_usd: 0.01,
        provider: "anthropic",
      },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockSessions,
    });
    globalThis.fetch = fetchMock;

    const sessions = await ApiClient.getSessions();
    expect(sessions).toEqual(mockSessions);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/sessions",
      expect.any(Object)
    );
  });

  it("should handle HTTP errors gracefully", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: "Session not found" }),
    });
    globalThis.fetch = fetchMock;

    await expect(ApiClient.getSessionSummary("missing-sess")).rejects.toThrow(
      "Session not found"
    );
  });
});

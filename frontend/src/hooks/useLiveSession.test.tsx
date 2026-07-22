import { renderHook, act } from "@testing-library/react";
import { useLiveSession, computeSessionSummary } from "./useLiveSession";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock WebSocket global
class MockWebSocket {
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  static instances: MockWebSocket[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
    // Simulate connection open asynchronously
    setTimeout(() => {
      if (this.onopen) this.onopen();
    }, 0);
  }

  send(_data: string) {}
  close(code = 1000, reason = "Normal") {
    if (this.onclose) this.onclose({ code, reason });
  }

  triggerMessage(data: any) {
    if (this.onmessage) {
      this.onmessage({ data: JSON.stringify(data) });
    }
  }

  addEventListener(type: string, handler: any) {
    if (type === "open") this.onopen = handler;
    if (type === "message") this.onmessage = handler;
    if (type === "close") this.onclose = handler;
    if (type === "error") this.onerror = handler;
  }
  removeEventListener() {}
}

vi.stubGlobal("WebSocket", MockWebSocket);

describe("useLiveSession Hook & client calculations", () => {
  let queryClient: QueryClient;
  let wrapper: React.FC<{ children: React.ReactNode }>;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    wrapper = ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    MockWebSocket.instances = [];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should be no-op when isLive is false", () => {
    const { result } = renderHook(() => useLiveSession("sess-1", false), { wrapper });
    expect(result.current.connectionStatus).toBe("closed");
    expect(result.current.events).toEqual([]);
  });

  it("should connect, parse backlog, and append live events with 500ms debounce", async () => {
    const { result } = renderHook(() => useLiveSession("sess-1", true), { wrapper });

    // Allow websocket to connect
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(MockWebSocket.instances.length).toBe(1);
    const ws = MockWebSocket.instances[0];

    // Send backlog
    act(() => {
      ws.triggerMessage({
        type: "backlog",
        data: {
          events: [{ id: "evt-1", type: "PromptStarted", timestamp: 1710000000000 }],
          file_relevance: [],
        },
      });
    });

    expect(result.current.events).toHaveLength(1);

    // Send live event
    act(() => {
      ws.triggerMessage({
        type: "event",
        data: { id: "evt-2", type: "FileRead", timestamp: 1710000001000 },
      });
    });

    // Should not render/append immediately due to 500ms debounce
    expect(result.current.events).toHaveLength(1);

    // Advance timer to flush buffer
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(result.current.events).toHaveLength(2);
    expect(result.current.events[1].id).toBe("evt-2");
  });

  it("should deduplicate events by ID on reconnect backlog", async () => {
    const { result } = renderHook(() => useLiveSession("sess-1", true), { wrapper });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    const ws1 = MockWebSocket.instances[0];

    // Seed initial event
    act(() => {
      ws1.triggerMessage({
        type: "backlog",
        data: {
          events: [{ id: "evt-1", type: "PromptStarted", timestamp: 1710000000000 }],
          file_relevance: [],
        },
      });
    });
    expect(result.current.events).toHaveLength(1);

    // Simulate connection drop
    act(() => {
      ws1.close(1006, "Abnormal Close");
    });

    // Advance timers to trigger reconnect and open new socket
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000); // Backoff is 1s
    });

    expect(MockWebSocket.instances.length).toBe(2);
    const ws2 = MockWebSocket.instances[1];

    // Send backlog again, containing overlapping event
    act(() => {
      ws2.triggerMessage({
        type: "backlog",
        data: {
          events: [
            { id: "evt-1", type: "PromptStarted", timestamp: 1710000000000 },
            { id: "evt-2", type: "ResponseFinished", timestamp: 1710000002000 },
          ],
          file_relevance: [],
        },
      });
    });

    // Output length should be 2, deduping the overlapping "evt-1"
    expect(result.current.events).toHaveLength(2);
  });

  it("should recompute session summary stats client-side correctly", () => {
    const events = [
      { id: "e1", type: "PromptStarted", timestamp: 1000, tokens_in: 1000, tokens_out: 0, parent_id: null, metadata: {} },
      { id: "e2", type: "ResponseFinished", timestamp: 5000, tokens_in: 0, tokens_out: 500, parent_id: null, metadata: {} },
    ];
    const files = [
      { file_path: "src/main.py", tokens_cost: 10000, symbol_overlap_score: 0.8, embedding_similarity_score: 0.6, relevance_score: 0.7, is_wasted: false },
      { file_path: "src/utils.py", tokens_cost: 5000, symbol_overlap_score: 0.0, embedding_similarity_score: 0.0, relevance_score: 0.0, is_wasted: true },
    ];

    const summary = computeSessionSummary("session-test", events as any, files as any);

    expect(summary.total_tokens).toBe(1500);
    expect(summary.total_tokens_wasted).toBe(5000);
    expect(summary.wasted_context_pct).toBe(33.33); // 5000 / 15000 * 100
    // cost = (1000 / 1M * 3.0) + (500 / 1M * 15.0) = 0.003 + 0.0075 = 0.0105
    expect(summary.estimated_cost_usd).toBe(0.0105);
    expect(summary.top_wasted_files).toHaveLength(1);
    expect(summary.top_wasted_files[0].file_path).toBe("src/utils.py");
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RetryQueue } from "../ingestion/retry";
import { EventOut } from "../types";

describe("RetryQueue", () => {
  let originalFetch: any;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("buffers events and retries with backoff on failure, then succeeds", async () => {
    const queue = new RetryQueue(3, 10); // max 3 attempts, 10ms base delay
    const mockEvents: EventOut[] = [
      { id: "e-test", session_id: "s-1", parent_id: null, type: "FileRead", timestamp: Date.now(), duration_ms: 0 }
    ];

    let calls = 0;
    const mockFetch = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls < 2) {
        return { ok: false, status: 500, text: async () => "Internal Error" };
      }
      return { ok: true, json: async () => ({ status: "ok" }) };
    });

    globalThis.fetch = mockFetch as any;

    await queue.enqueueEvents(mockEvents);
    await queue.waitForDrain();

    expect(calls).toBe(2);
    expect(queue.getQueueLength()).toBe(0);
  });

  it("drops events after reaching max attempts", async () => {
    const queue = new RetryQueue(2, 5); // max 2 attempts, 5ms base delay
    const mockEvents: EventOut[] = [
      { id: "e-test-fail", session_id: "s-1", parent_id: null, type: "FileRead", timestamp: Date.now(), duration_ms: 0 }
    ];

    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "Permanent failure",
    });

    globalThis.fetch = mockFetch as any;

    await queue.enqueueEvents(mockEvents);
    await queue.waitForDrain();

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(queue.getQueueLength()).toBe(0);
  });
});

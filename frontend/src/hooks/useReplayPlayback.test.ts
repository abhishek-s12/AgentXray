import { renderHook, act } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { useReplayPlayback } from "./useReplayPlayback";
import type { ReplayEvent } from "../api/types";

const mockEvents: ReplayEvent[] = [
  { id: "e1", type: "PromptStarted", timestamp: 1000, cumulative_tokens_in: 10, cumulative_tokens_out: 5, cumulative_wasted_pct: 1.0, duration_ms: null, parent_id: null, metadata: {} },
  { id: "e2", type: "FileRead", timestamp: 2000, cumulative_tokens_in: 20, cumulative_tokens_out: 10, cumulative_wasted_pct: 2.5, duration_ms: null, parent_id: null, metadata: {} },
  { id: "e3", type: "ToolStarted", timestamp: 3000, cumulative_tokens_in: 30, cumulative_tokens_out: 15, cumulative_wasted_pct: 5.0, duration_ms: null, parent_id: null, metadata: {} },
  { id: "e4", type: "ResponseFinished", timestamp: 4000, cumulative_tokens_in: 40, cumulative_tokens_out: 20, cumulative_wasted_pct: 10.0, duration_ms: null, parent_id: null, metadata: {} },
];

describe("useReplayPlayback Hook", () => {
  it("defaults currentIndex to the last event on initial load", () => {
    const { result } = renderHook(() => useReplayPlayback(mockEvents));
    expect(result.current.currentIndex).toBe(3);
    expect(result.current.currentEvent?.id).toBe("e4");
    expect(result.current.cumulativeTokensIn).toBe(40);
    expect(result.current.cumulativeTokensOut).toBe(20);
    expect(result.current.cumulativeWastedPct).toBe(10.0);
    expect(result.current.isAtStart).toBe(false);
    expect(result.current.isAtEnd).toBe(true);
  });

  it("handles stepForward/stepBack correctly and clamps at boundaries", () => {
    const { result } = renderHook(() => useReplayPlayback(mockEvents));

    // Try stepForward at end (should clamp)
    act(() => {
      result.current.stepForward();
    });
    expect(result.current.currentIndex).toBe(3);
    expect(result.current.isAtEnd).toBe(true);

    // Step back
    act(() => {
      result.current.stepBack();
    });
    expect(result.current.currentIndex).toBe(2);
    expect(result.current.isAtEnd).toBe(false);
    expect(result.current.isAtStart).toBe(false);

    // Step back to start
    act(() => {
      result.current.stepBack();
    });
    act(() => {
      result.current.stepBack();
    });
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.isAtStart).toBe(true);

    // Step back at start (should clamp)
    act(() => {
      result.current.stepBack();
    });
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.isAtStart).toBe(true);
  });

  it("handles seekToTime correctly with binary search", () => {
    const { result } = renderHook(() => useReplayPlayback(mockEvents));

    // Seek exact timestamp
    act(() => {
      result.current.seekToTime(2000);
    });
    expect(result.current.currentIndex).toBe(1);

    // Seek between timestamps (should find nearest event <= target)
    act(() => {
      result.current.seekToTime(2500);
    });
    expect(result.current.currentIndex).toBe(1); // e2 at 2000 is nearest <= 2500

    // Seek before first timestamp
    act(() => {
      result.current.seekToTime(500);
    });
    expect(result.current.currentIndex).toBe(0); // Clamps/defaults to first candidate or 0

    // Seek after last timestamp
    act(() => {
      result.current.seekToTime(5000);
    });
    expect(result.current.currentIndex).toBe(3);
  });

  it("handles binary search correctly with duplicate timestamps", () => {
    const dupEvents: ReplayEvent[] = [
      { id: "e1", type: "PromptStarted", timestamp: 1000, cumulative_tokens_in: 10, cumulative_tokens_out: 5, cumulative_wasted_pct: 1.0, duration_ms: null, parent_id: null, metadata: {} },
      { id: "e2", type: "FileRead", timestamp: 2000, cumulative_tokens_in: 20, cumulative_tokens_out: 10, cumulative_wasted_pct: 2.5, duration_ms: null, parent_id: null, metadata: {} },
      { id: "e3", type: "ToolStarted", timestamp: 2000, cumulative_tokens_in: 30, cumulative_tokens_out: 15, cumulative_wasted_pct: 5.0, duration_ms: null, parent_id: null, metadata: {} },
      { id: "e4", type: "ResponseFinished", timestamp: 3000, cumulative_tokens_in: 40, cumulative_tokens_out: 20, cumulative_wasted_pct: 10.0, duration_ms: null, parent_id: null, metadata: {} },
    ];
    const { result } = renderHook(() => useReplayPlayback(dupEvents));

    act(() => {
      result.current.seekToTime(2000);
    });
    // With duplicates, binary search right-side preference should find the last occurrence (e3 at index 2)
    expect(result.current.currentIndex).toBe(2);
  });

  it("snaps to the nearest remaining event by timestamp when the events list changes", () => {
    const { result, rerender } = renderHook(({ events }) => useReplayPlayback(events), {
      initialProps: { events: mockEvents },
    });

    // Seek to index 1 (timestamp 2000)
    act(() => {
      result.current.seekToIndex(1);
    });
    expect(result.current.currentIndex).toBe(1);
    expect(result.current.currentEvent?.id).toBe("e2");

    // Change events list to remove e2 (events: 1000, 3000, 4000)
    rerender({ events: [mockEvents[0], mockEvents[2], mockEvents[3]] });

    // Index should snap to the event at 3000 (e3, now index 1 in the new list) because timestamp 3000 is closer to 2000 than 1000.
    expect(result.current.currentEvent?.id).toBe("e3");
    expect(result.current.currentIndex).toBe(1);
  });
});

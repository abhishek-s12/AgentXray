import { useState, useEffect, useRef } from "react";
import type { ReplayEvent } from "../api/types";

export interface ReplayPlayback {
  currentIndex: number;
  currentEvent: ReplayEvent | null;
  cumulativeTokensIn: number;
  cumulativeTokensOut: number;
  cumulativeWastedPct: number;
  stepForward: () => void;
  stepBack: () => void;
  seekToIndex: (i: number) => void;
  seekToTime: (timestamp: number) => void;
  isAtStart: boolean;
  isAtEnd: boolean;
}

// Find nearest event by timestamp using linear scan (minimal code, used on array change)
const findNearestIndex = (eventsList: ReplayEvent[], targetTime: number): number => {
  if (eventsList.length === 0) return -1;
  let nearestIdx = 0;
  let minDiff = Math.abs(eventsList[0].timestamp - targetTime);
  for (let i = 1; i < eventsList.length; i++) {
    const diff = Math.abs(eventsList[i].timestamp - targetTime);
    if (diff <= minDiff) {
      minDiff = diff;
      nearestIdx = i;
    }
  }
  return nearestIdx;
};

export function useReplayPlayback(events: ReplayEvent[]): ReplayPlayback {
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const lastTimestampRef = useRef<number | null>(null);

  // Sync / snap index when the events list changes (e.g. via filter change)
  useEffect(() => {
    if (events.length === 0) {
      setCurrentIndex(-1);
      return;
    }

    if (lastTimestampRef.current !== null) {
      // Find nearest remaining event by timestamp (explicit snapping requirement)
      const nearestIdx = findNearestIndex(events, lastTimestampRef.current);
      setCurrentIndex(nearestIdx);
    } else {
      // Default to last event on initial load (full session view)
      setCurrentIndex(events.length - 1);
    }
  }, [events]);

  // Keep track of the current event's timestamp to support snapping when events filter changes
  useEffect(() => {
    if (currentIndex >= 0 && currentIndex < events.length) {
      lastTimestampRef.current = events[currentIndex].timestamp;
    }
  }, [currentIndex, events]);

  const currentEvent = currentIndex >= 0 && currentIndex < events.length ? events[currentIndex] : null;

  const cumulativeTokensIn = currentEvent?.cumulative_tokens_in ?? 0;
  const cumulativeTokensOut = currentEvent?.cumulative_tokens_out ?? 0;
  const cumulativeWastedPct = currentEvent?.cumulative_wasted_pct ?? 0;

  const stepForward = () => {
    if (events.length === 0) return;
    setCurrentIndex((prev) => Math.min(events.length - 1, prev + 1));
  };

  const stepBack = () => {
    if (events.length === 0) return;
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  const seekToIndex = (i: number) => {
    if (events.length === 0) return;
    setCurrentIndex(Math.max(0, Math.min(events.length - 1, i)));
  };

  const seekToTime = (timestamp: number) => {
    if (events.length === 0) return;

    // Binary search to find the nearest event <= timestamp.
    // Note: Binary search is used here because sessions can contain thousands of events,
    // and a linear scan would perform poorly (O(N) vs O(log N)).
    let low = 0;
    let high = events.length - 1;
    let bestIdx = 0;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (events[mid].timestamp <= timestamp) {
        bestIdx = mid; // Candidate found, search right for any closer match <= timestamp
        low = mid + 1;
      } else {
        high = mid - 1; // Search left
      }
    }

    setCurrentIndex(bestIdx);
  };

  const isAtStart = events.length > 0 && currentIndex === 0;
  const isAtEnd = events.length > 0 && currentIndex === events.length - 1;

  return {
    currentIndex,
    currentEvent,
    cumulativeTokensIn,
    cumulativeTokensOut,
    cumulativeWastedPct,
    stepForward,
    stepBack,
    seekToIndex,
    seekToTime,
    isAtStart,
    isAtEnd,
  };
}

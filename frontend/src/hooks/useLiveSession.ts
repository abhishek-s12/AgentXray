import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { WebSocketClient } from "../api/websocket";
import type { EventOut, FileRelevanceOut, SessionDetail, WsMessage, WastedFileSummary } from "../api/types";
import { useProvidersPricing, type PricingRow } from "../api/hooks";

function getEventCost(event: EventOut, pricingList: PricingRow[] = []): number {
  const provider = event.provider || "anthropic";
  const model = event.model || null;
  const timestamp = event.timestamp;
  const tokensIn = event.tokens_in || 0;
  const tokensOut = event.tokens_out || 0;
  const reasoningTokens = event.reasoning_tokens || 0;

  if (!pricingList || pricingList.length === 0) {
    if (provider === "anthropic") {
      return (tokensIn / 1_000_000 * 3.0) + (tokensOut / 1_000_000 * 15.0);
    }
    return 0.0;
  }

  let matches = pricingList.filter(
    (p) => p.provider === provider && p.model === model && p.effective_from <= timestamp
  );

  if (matches.length === 0 && model !== "default") {
    matches = pricingList.filter(
      (p) => p.provider === provider && p.model === "default" && p.effective_from <= timestamp
    );
  }

  if (matches.length > 0) {
    matches.sort((a, b) => b.effective_from - a.effective_from);
    const row = matches[0];
    const inputPrice = row.input_price_per_million;
    const outputPrice = row.output_price_per_million;
    const reasoningPrice = row.reasoning_price_per_million ?? null;

    if (reasoningPrice !== null && reasoningTokens > 0) {
      const otherOut = Math.max(0, tokensOut - reasoningTokens);
      return (
        (tokensIn / 1_000_000 * inputPrice) +
        (otherOut / 1_000_000 * outputPrice) +
        (reasoningTokens / 1_000_000 * reasoningPrice)
      );
    } else {
      return (
        (tokensIn / 1_000_000 * inputPrice) +
        (tokensOut / 1_000_000 * outputPrice)
      );
    }
  }

  return 0.0;
}

export function computeSessionSummary(
  sessionId: string,
  events: EventOut[],
  fileRelevance: FileRelevanceOut[],
  pricingList?: PricingRow[]
): SessionDetail {
  let totalTokensIn = 0;
  let totalTokensOut = 0;

  for (const e of events) {
    if (e.tokens_in !== null && e.tokens_in !== undefined) {
      totalTokensIn += e.tokens_in;
    }
    if (e.tokens_out !== null && e.tokens_out !== undefined) {
      totalTokensOut += e.tokens_out;
    }
  }

  const totalTokens = totalTokensIn + totalTokensOut;

  let totalTokensCost = 0;
  let wastedTokensCost = 0;
  const wastedFiles: WastedFileSummary[] = [];

  for (const fr of fileRelevance) {
    totalTokensCost += fr.tokens_cost;
    if (fr.is_wasted) {
      wastedTokensCost += fr.tokens_cost;
      wastedFiles.push({
        file_path: fr.file_path,
        tokens_cost: fr.tokens_cost,
        relevance_score: fr.relevance_score
      });
    }
  }

  const wastedPct = totalTokensCost > 0 ? (wastedTokensCost / totalTokensCost) * 100.0 : 0.0;

  // Sort and take top 5 wasted files
  wastedFiles.sort((a, b) => b.tokens_cost - a.tokens_cost);
  const topWastedFiles = wastedFiles.slice(0, 5);

  let totalEstCost = 0;
  const groups: Record<string, { provider: string; model: string | null; tokens_in: number; tokens_out: number; reasoning_tokens: number; cost_usd: number }> = {};

  for (const e of events) {
    if (e.tokens_in || e.tokens_out) {
      const cost = getEventCost(e, pricingList);
      totalEstCost += cost;

      const provider = e.provider || "anthropic";
      const model = e.model || null;
      const key = `${provider}:${model || ""}`;
      if (!groups[key]) {
        groups[key] = {
          provider,
          model,
          tokens_in: 0,
          tokens_out: 0,
          reasoning_tokens: 0,
          cost_usd: 0
        };
      }
      groups[key].tokens_in += e.tokens_in || 0;
      groups[key].tokens_out += e.tokens_out || 0;
      groups[key].reasoning_tokens += e.reasoning_tokens || 0;
      groups[key].cost_usd += cost;
    }
  }

  const costByProvider = Object.values(groups).map((g) => ({
    provider: g.provider,
    model: g.model,
    tokens_in: g.tokens_in,
    tokens_out: g.tokens_out,
    reasoning_tokens: g.reasoning_tokens,
    cost_usd: Math.round(g.cost_usd * 1000000) / 1000000
  }));

  return {
    session_id: sessionId,
    total_tokens: totalTokens,
    total_tokens_wasted: wastedTokensCost,
    wasted_context_pct: Math.round(wastedPct * 100) / 100,
    top_wasted_files: topWastedFiles,
    estimated_cost_usd: Math.round(totalEstCost * 1000000) / 1000000,
    cost_by_provider: costByProvider
  };
}

export function useLiveSession(sessionId: string, isLive: boolean) {
  const queryClient = useQueryClient();
  const { data: pricingList } = useProvidersPricing();

  const [events, setEvents] = useState<EventOut[]>([]);
  const [fileRelevance, setFileRelevance] = useState<FileRelevanceOut[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "open" | "closed" | "error">("closed");
  const [sessionEnded, setSessionEnded] = useState(false);
  const [fallbackPoll, setFallbackPoll] = useState(false);

  // Throttling/Debouncing buffers for high-throughput live streams
  const eventBuffer = useRef<EventOut[]>([]);
  const relevanceBuffer = useRef<FileRelevanceOut[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track attempts to determine when to trigger the polling fallback
  const attemptCount = useRef(0);

  useEffect(() => {
    if (!isLive || !sessionId) {
      setEvents([]);
      setFileRelevance([]);
      setConnectionStatus("closed");
      setSessionEnded(false);
      setFallbackPoll(false);
      return;
    }

    setConnectionStatus("connecting");
    setSessionEnded(false);
    setFallbackPoll(false);
    attemptCount.current = 0;

    const flushBuffers = () => {
      const bufferedEvents = eventBuffer.current;
      const bufferedRelevance = relevanceBuffer.current;
      eventBuffer.current = [];
      relevanceBuffer.current = [];

      if (bufferedEvents.length > 0) {
        setEvents((prev) => {
          const updated = [...prev];
          for (const e of bufferedEvents) {
            if (!updated.some((x) => x.id === e.id)) {
              updated.push(e);
            }
          }
          return updated;
        });
      }

      if (bufferedRelevance.length > 0) {
        setFileRelevance((prev) => {
          const updated = [...prev];
          for (const r of bufferedRelevance) {
            const isDup = updated.some((x) => 
              (r.id && x.id === r.id) || 
              (x.file_path === r.file_path && x.event_id === r.event_id)
            );
            if (!isDup) {
              updated.push(r);
            }
          }
          return updated;
        });
      }
    };

    const scheduleFlush = () => {
      if (flushTimer.current) return;
      flushTimer.current = setTimeout(() => {
        flushTimer.current = null;
        flushBuffers();
      }, 500);
    };

    const handleMessage = (msg: WsMessage) => {
      if (msg.type === "backlog") {
        // Process backlog immediately to show initial render state instantly
        if (flushTimer.current) {
          clearTimeout(flushTimer.current);
          flushTimer.current = null;
        }
        eventBuffer.current = [];
        relevanceBuffer.current = [];
        setEvents(msg.data.events);
        setFileRelevance(msg.data.file_relevance);
      } else if (msg.type === "event") {
        eventBuffer.current.push(msg.data);
        scheduleFlush();
      } else if (msg.type === "file_relevance") {
        relevanceBuffer.current.push(msg.data);
        scheduleFlush();
      } else if (msg.type === "session_ended") {
        // Flush any remaining buffers immediately
        if (flushTimer.current) {
          clearTimeout(flushTimer.current);
          flushTimer.current = null;
        }
        flushBuffers();

        setSessionEnded(true);
        client.disconnect();

        // Invalidate queries so TanStack query refetches complete POST-HOC REST state
        queryClient.invalidateQueries({ queryKey: ["sessions"] });
        queryClient.invalidateQueries({ queryKey: ["session-summary", sessionId] });
        queryClient.invalidateQueries({ queryKey: ["session-files", sessionId] });
        queryClient.invalidateQueries({ queryKey: ["session-timeline", sessionId] });
      }
    };

    const handleStatusChange = (status: "connecting" | "open" | "closed" | "error") => {
      setConnectionStatus(status);
      if (status === "open") {
        attemptCount.current = 0;
        setFallbackPoll(false);
      } else if (status === "error") {
        attemptCount.current++;
        if (attemptCount.current >= 5) {
          // Reconnection exhausted -> fallback to polling
          setFallbackPoll(true);
        }
      }
    };

    const client = new WebSocketClient({
      sessionId,
      onMessage: handleMessage,
      onStatusChange: handleStatusChange,
    });

    client.connect();

    return () => {
      client.disconnect();
      if (flushTimer.current) {
        clearTimeout(flushTimer.current);
      }
    };
  }, [sessionId, isLive, queryClient]);

  const summary = isLive && events.length > 0 ? computeSessionSummary(sessionId, events, fileRelevance, pricingList) : null;

  return {
    events,
    fileRelevance,
    summary,
    connectionStatus,
    sessionEnded,
    fallbackPollInterval: fallbackPoll ? 5000 : (false as const),
  };
}

import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./client";
import type {
  SessionSummary,
  EventOut,
  FileRelevanceOut,
  SessionDetail,
  ReplayResponse,
  CompareResponse,
  Bookmark,
  ContextResponse,
  ContextGraphResponse,
  WasteFinding,
  OptimizationPlan,
  PlanSummary,
  SystemInfo,
} from "./types";

export function useSessions(limit: number = 50, offset: number = 0, provider?: string) {
  return useQuery<SessionSummary[], Error>({
    queryKey: ["sessions", limit, offset, provider],
    queryFn: () => {
      const url = provider
        ? `/sessions?limit=${limit}&offset=${offset}&provider=${provider}`
        : `/sessions?limit=${limit}&offset=${offset}`;
      return apiFetch<SessionSummary[]>(url);
    },
    staleTime: 30000, // cache for 30s as local session data is stable
  });
}

export interface PricingRow {
  provider: string;
  model: string;
  input_price_per_million: number;
  output_price_per_million: number;
  reasoning_price_per_million?: number | null;
  effective_from: number;
}

export function useProvidersPricing() {
  return useQuery<PricingRow[], Error>({
    queryKey: ["providers-pricing"],
    queryFn: () => apiFetch<PricingRow[]>("/providers/pricing"),
    staleTime: 60000, // pricing doesn't change often
  });
}

export function useSessionTimeline(sessionId: string, refetchInterval?: number | false) {
  return useQuery<EventOut[], Error>({
    queryKey: ["session-timeline", sessionId],
    queryFn: () => apiFetch<EventOut[]>(`/sessions/${sessionId}/timeline`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useSessionFiles(
  sessionId: string,
  sortBy: string = "tokens_cost",
  order: string = "desc",
  refetchInterval?: number | false
) {
  return useQuery<FileRelevanceOut[], Error>({
    queryKey: ["session-files", sessionId, sortBy, order],
    queryFn: () =>
      apiFetch<FileRelevanceOut[]>(
        `/sessions/${sessionId}/files?sort_by=${sortBy}&order=${order}`
      ),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useSessionSummary(sessionId: string, refetchInterval?: number | false) {
  return useQuery<SessionDetail, Error>({
    queryKey: ["session-summary", sessionId],
    queryFn: () => apiFetch<SessionDetail>(`/sessions/${sessionId}/summary`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useSessionReplay(
  sessionId: string,
  eventTypesFilter?: string,
  startTime?: number,
  endTime?: number
) {
  return useInfiniteQuery<ReplayResponse, Error>({
    queryKey: ["session-replay", sessionId, eventTypesFilter, startTime, endTime],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) {
        params.set("cursor", pageParam as string);
      }
      params.set("limit", "100");
      if (eventTypesFilter) {
        params.set("event_types", eventTypesFilter);
      }
      if (startTime !== undefined && startTime !== null) {
        params.set("start_time", startTime.toString());
      }
      if (endTime !== undefined && endTime !== null) {
        params.set("end_time", endTime.toString());
      }
      return apiFetch<ReplayResponse>(`/sessions/${sessionId}/replay?${params.toString()}`);
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.next_cursor || null,
    enabled: Boolean(sessionId),
  });
}

export function useCompareSessionsQuery(ids: string[]) {
  return useQuery<CompareResponse, Error>({
    queryKey: ["compare-sessions", ids.join(",")],
    queryFn: () => apiFetch<CompareResponse>(`/sessions/compare?ids=${ids.join(",")}`),
    staleTime: 30000,
    enabled: ids.length === 2 && Boolean(ids[0]) && Boolean(ids[1]),
  });
}

export function useBookmarks(sessionId: string) {
  return useQuery<Bookmark[], Error>({
    queryKey: ["bookmarks", sessionId],
    queryFn: () => apiFetch<Bookmark[]>(`/sessions/${sessionId}/bookmarks`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
  });
}

export function useCreateBookmark(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation<Bookmark, Error, { eventId: string; note: string }, { previousBookmarks?: Bookmark[] }>({
    mutationFn: (variables) =>
      apiFetch<Bookmark>(`/sessions/${sessionId}/bookmarks`, {
        method: "POST",
        body: JSON.stringify({ event_id: variables.eventId, note: variables.note }),
      }),
    onMutate: async (newBookmarkInfo) => {
      await queryClient.cancelQueries({ queryKey: ["bookmarks", sessionId] });
      const previousBookmarks = queryClient.getQueryData<Bookmark[]>(["bookmarks", sessionId]);
      
      const tempBookmark: Bookmark = {
        id: `temp-${Date.now()}`,
        session_id: sessionId,
        event_id: newBookmarkInfo.eventId,
        note: newBookmarkInfo.note,
        created_at: Date.now(),
      };
      
      queryClient.setQueryData<Bookmark[]>(["bookmarks", sessionId], (old) => {
        return old ? [...old, tempBookmark] : [tempBookmark];
      });
      
      return { previousBookmarks };
    },
    onError: (_err, _newBookmark, context) => {
      queryClient.setQueryData(["bookmarks", sessionId], context?.previousBookmarks ?? []);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["bookmarks", sessionId] });
    },
  });
}

export function useDeleteBookmark(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, { bookmarkId: string }, { previousBookmarks?: Bookmark[] }>({
    mutationFn: ({ bookmarkId }) =>
      apiFetch<void>(`/bookmarks/${bookmarkId}`, {
        method: "DELETE",
      }),
    onMutate: async ({ bookmarkId }) => {
      await queryClient.cancelQueries({ queryKey: ["bookmarks", sessionId] });
      const previousBookmarks = queryClient.getQueryData<Bookmark[]>(["bookmarks", sessionId]);
      
      queryClient.setQueryData<Bookmark[]>(["bookmarks", sessionId], (old) => {
        return old ? old.filter((b) => b.id !== bookmarkId) : [];
      });
      
      return { previousBookmarks };
    },
    onError: (_err, _variables, context) => {
      queryClient.setQueryData(["bookmarks", sessionId], context?.previousBookmarks ?? []);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["bookmarks", sessionId] });
    },
  });
}

export function useExportSession(sessionId: string) {
  return useMutation<void, Error, void>({
    mutationFn: async () => {
      const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
      const url = `${apiBase}/sessions/${sessionId}/export?format=json`;
      
      const response = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      if (!response.ok) {
        throw new Error(`Export failed with status ${response.status}`);
      }
      
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.setAttribute("download", `agentxray-${sessionId}.json`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    },
  });
}

export function useSessionContext(sessionId: string, refetchInterval?: number | false) {
  return useQuery<ContextResponse, Error>({
    queryKey: ["session-context", sessionId],
    queryFn: () => apiFetch<ContextResponse>(`/sessions/${sessionId}/context`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useContextGraph(sessionId: string, refetchInterval?: number | false) {
  return useQuery<ContextGraphResponse, Error>({
    queryKey: ["context-graph", sessionId],
    queryFn: () => apiFetch<ContextGraphResponse>(`/sessions/${sessionId}/context/graph`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useWasteFindings(sessionId: string, refetchInterval?: number | false) {
  return useQuery<WasteFinding[], Error>({
    queryKey: ["waste-findings", sessionId],
    queryFn: () => apiFetch<WasteFinding[]>(`/sessions/${sessionId}/waste-findings`),
    staleTime: 30000,
    enabled: Boolean(sessionId),
    refetchInterval,
  });
}

export function useRecomputeFindings(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation<WasteFinding[], Error, void>({
    mutationFn: () =>
      apiFetch<WasteFinding[]>(`/sessions/${sessionId}/waste-findings/recompute`, {
        method: "POST",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["waste-findings", sessionId] });
    },
  });
}

export function useRunOptimization(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation<OptimizationPlan, Error, { token_budget: number; compress_with_llm?: boolean; confirm?: boolean }>({
    mutationFn: (variables) =>
      apiFetch<OptimizationPlan>(`/sessions/${sessionId}/optimize/analyze`, {
        method: "POST",
        body: JSON.stringify({
          token_budget: variables.token_budget,
          compress_with_llm: variables.compress_with_llm,
          confirm: variables.confirm,
        }),
      }),
    onSuccess: () => {
      // Invalidate both plan history and session detail
      queryClient.invalidateQueries({ queryKey: ["plan-history", sessionId] });
      queryClient.invalidateQueries({ queryKey: ["session-summary", sessionId] });
    },
  });
}

export function usePlanHistory(sessionId: string) {
  return useQuery<PlanSummary[], Error>({
    queryKey: ["plan-history", sessionId],
    queryFn: () => apiFetch<PlanSummary[]>(`/sessions/${sessionId}/optimize/plans`),
    staleTime: 10000,
    enabled: Boolean(sessionId),
  });
}

export function usePlanDetail(planId: string) {
  return useQuery<OptimizationPlan, Error>({
    queryKey: ["plan-detail", planId],
    queryFn: () => apiFetch<OptimizationPlan>(`/optimize/plans/${planId}`),
    staleTime: 60000,
    enabled: Boolean(planId),
  });
}

export function useExportPlan(planId: string) {
  return useMutation<void, Error, void>({
    mutationFn: async () => {
      const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
      const url = `${apiBase}/optimize/plans/${planId}/export?format=json`;
      
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });
      
      if (!response.ok) {
        throw new Error(`Export failed with status ${response.status}`);
      }
      
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.setAttribute("download", `optimization-plan-${planId}.json`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    },
  });
}

export function useSystemInfo() {
  return useQuery<SystemInfo, Error>({
    queryKey: ["system-info"],
    queryFn: () => apiFetch<SystemInfo>("/system/info"),
    staleTime: 300000, // System info is static during runtime, cache for 5 mins
  });
}



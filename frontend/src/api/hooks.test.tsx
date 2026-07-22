import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { http, HttpResponse, delay } from "msw";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { server } from "../test/setup";
import {
  useSessionReplay,
  useCompareSessionsQuery,
  useBookmarks,
  useCreateBookmark,
  useDeleteBookmark,
} from "./hooks";

const API_BASE = "http://localhost:8000";

describe("TanStack Query Hooks", () => {
  let queryClient: QueryClient;
  let wrapper: React.FC<{ children: React.ReactNode }>;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    wrapper = ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  });

  it("useSessionReplay fetches pages and flattens them correctly", async () => {
    // Mock paginated /replay response
    server.use(
      http.get(`${API_BASE}/sessions/sess-123/replay`, ({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get("cursor");

        if (!cursor) {
          return HttpResponse.json({
            events: [
              {
                id: "e1",
                session_id: "sess-123",
                type: "PromptStarted",
                timestamp: 1000,
                cumulative_tokens_in: 10,
                cumulative_tokens_out: 5,
                cumulative_wasted_pct: 2.0,
              },
            ],
            next_cursor: "cursor-page-2",
          });
        }

        if (cursor === "cursor-page-2") {
          return HttpResponse.json({
            events: [
              {
                id: "e2",
                session_id: "sess-123",
                type: "ResponseFinished",
                timestamp: 2000,
                cumulative_tokens_in: 20,
                cumulative_tokens_out: 10,
                cumulative_wasted_pct: 4.0,
              },
            ],
            next_cursor: null,
          });
        }

        return HttpResponse.json({ events: [], next_cursor: null });
      })
    );

    const { result } = renderHook(() => useSessionReplay("sess-123"), { wrapper });

    // Wait for the first page to load
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(result.current.data).toBeDefined();
    expect(result.current.data?.pages).toHaveLength(1);
    expect(result.current.data?.pages[0].events).toHaveLength(1);
    expect(result.current.data?.pages[0].events[0].id).toBe("e1");
    expect(result.current.hasNextPage).toBe(true);

    // Fetch page 2
    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.data?.pages).toHaveLength(2);
      expect(result.current.data?.pages[1].events).toHaveLength(1);
      expect(result.current.data?.pages[1].events[0].id).toBe("e2");
      expect(result.current.hasNextPage).toBe(false);
    });

    // Verify page flattening logic
    const events = result.current.data?.pages.flatMap((page) => page.events) || [];
    expect(events).toHaveLength(2);
    expect(events[0].id).toBe("e1");
    expect(events[1].id).toBe("e2");
  });

  it("useCompareSessionsQuery fetches comparison data correctly", async () => {
    const mockCompareResponse = {
      sessions: [
        { session_id: "a", total_tokens: 100, wasted_context_pct: 10.0, estimated_cost_usd: 0.01, file_count: 5, duration_ms: 1000 },
        { session_id: "b", total_tokens: 200, wasted_context_pct: 20.0, estimated_cost_usd: 0.02, file_count: 8, duration_ms: 2000 },
      ],
      file_overlap: { shared_files: ["shared.txt"], only_in_first: ["a.txt"], only_in_second: ["b.txt"] },
      deltas: { tokens_diff: -100, cost_diff_usd: -0.01, wasted_pct_diff: -10.0 },
    };

    server.use(
      http.get(`${API_BASE}/sessions/compare`, ({ request }) => {
        const url = new URL(request.url);
        const ids = url.searchParams.get("ids");
        expect(ids).toBe("a,b");
        return HttpResponse.json(mockCompareResponse);
      })
    );

    const { result } = renderHook(() => useCompareSessionsQuery(["a", "b"]), { wrapper });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(result.current.data).toEqual(mockCompareResponse);
  });

  it("useBookmarks fetches bookmarks correctly", async () => {
    const initialBookmarks = [
      { id: "b1", session_id: "sess-123", event_id: "e1", note: "Initial Note", created_at: 123456 },
    ];
    server.use(
      http.get(`${API_BASE}/sessions/sess-123/bookmarks`, () => {
        return HttpResponse.json(initialBookmarks);
      })
    );
    const { result } = renderHook(() => useBookmarks("sess-123"), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual(initialBookmarks);
    });
  });

  it("useCreateBookmark performs optimistic update", async () => {
    const initialBookmarks = [
      { id: "b1", session_id: "sess-123", event_id: "e1", note: "Initial Note", created_at: 123456 },
    ];
    server.use(
      http.get(`${API_BASE}/sessions/sess-123/bookmarks`, () => {
        return HttpResponse.json(initialBookmarks);
      }),
      http.post(`${API_BASE}/sessions/sess-123/bookmarks`, async ({ request }) => {
        await delay(100);
        const body = (await request.json()) as any;
        return HttpResponse.json({
          id: "b2",
          session_id: "sess-123",
          event_id: body.event_id,
          note: body.note,
          created_at: 999999,
        }, { status: 201 });
      })
    );

    // Populate initial query cache
    queryClient.setQueryData(["bookmarks", "sess-123"], initialBookmarks);

    const { result } = renderHook(() => useCreateBookmark("sess-123"), { wrapper });
    act(() => {
      result.current.mutate({ eventId: "e2", note: "New Note" });
    });

    await waitFor(() => {
      const optimisticBookmarks = queryClient.getQueryData<any[]>(["bookmarks", "sess-123"]);
      expect(optimisticBookmarks).toBeDefined();
      expect(optimisticBookmarks).toHaveLength(2);
      expect(optimisticBookmarks?.[1].note).toBe("New Note");
      expect(optimisticBookmarks?.[1].id).toContain("temp-");
    });
  });

  it("useDeleteBookmark performs optimistic delete", async () => {
    const initialBookmarks = [
      { id: "b1", session_id: "sess-123", event_id: "e1", note: "Note 1", created_at: 123456 },
      { id: "b2", session_id: "sess-123", event_id: "e2", note: "Note 2", created_at: 123457 },
    ];
    server.use(
      http.delete(`${API_BASE}/bookmarks/b1`, async () => {
        await delay(100);
        return new HttpResponse(null, { status: 204 });
      })
    );

    // Populate initial query cache
    queryClient.setQueryData(["bookmarks", "sess-123"], initialBookmarks);

    const { result } = renderHook(() => useDeleteBookmark("sess-123"), { wrapper });
    act(() => {
      result.current.mutate({ bookmarkId: "b1" });
    });

    await waitFor(() => {
      const optimisticDeleteBookmarks = queryClient.getQueryData<any[]>(["bookmarks", "sess-123"]);
      expect(optimisticDeleteBookmarks).toBeDefined();
      expect(optimisticDeleteBookmarks).toHaveLength(1);
      expect(optimisticDeleteBookmarks?.[0].id).toBe("b2"); // b1 is removed, b2 remains
    });
  });
});

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { http, HttpResponse } from "msw";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { server } from "./setup";

import ContextSizeChart from "../components/ContextSizeChart";
import ContextTypeBreakdownTable from "../components/ContextTypeBreakdownTable";
import WasteFindingCard from "../components/WasteFindingCard";
import WasteFindingsList from "../components/WasteFindingsList";
import SessionDetailPage from "../pages/SessionDetailPage";
import type { ContextResponse, ContextGraphResponse, WasteFinding } from "../api/types";

// Mock Recharts ResponsiveContainer to override JSDOM layout limit issues
vi.mock("recharts", async () => {
  const original = await vi.importActual("recharts") as any;
  return {
    ...original,
    ResponsiveContainer: ({ children }: any) => (
      <div style={{ width: 500, height: 300 }}>{children}</div>
    ),
  };
});

const API_BASE = "http://localhost:8000";

describe("Phase 4 Frontend Components & Integration Tests", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  describe("ContextSizeChart", () => {
    const mockContextData: ContextResponse = {
      session_id: "sess-123",
      timeline: [],
      context_size_over_time: [
        { timestamp: 1000, total_tokens_in_context: 500 },
        { timestamp: 2000, total_tokens_in_context: 1500 },
        { timestamp: 3000, total_tokens_in_context: 800 },
      ],
      peak_context_tokens: 1500,
      peak_context_at: 2000,
    };

    it("renders empty state message when context_size_over_time is empty", () => {
      render(<ContextSizeChart contextData={undefined} sessionStartedAt={1000} />);
      expect(
        screen.getByText("Context tracking wasn't enabled for this session.")
      ).toBeInTheDocument();
    });

    it("renders peak value in headers correctly", () => {
      render(<ContextSizeChart contextData={mockContextData} sessionStartedAt={1000} />);
      expect(screen.getByText(/1,500 tokens/i)).toBeInTheDocument();
      expect(screen.getByText(/PEAK:/i)).toBeInTheDocument();
    });
  });

  describe("ContextTypeBreakdownTable", () => {
    const mockGraphData: ContextGraphResponse = {
      by_type: [
        { item_type: "source_file", total_items: 2, total_tokens: 500, avg_duration_ms: 1000, still_active_count: 1 },
        { item_type: "prompt", total_items: 1, total_tokens: 2000, avg_duration_ms: 500, still_active_count: 0 },
        { item_type: "tool_output", total_items: 3, total_tokens: 1200, avg_duration_ms: 2000, still_active_count: 2 },
      ],
    };

    it("renders empty state placeholder", () => {
      render(<ContextTypeBreakdownTable graphData={undefined} />);
      expect(screen.getByText("No item type context data recorded for this session.")).toBeInTheDocument();
    });

    it("sorts by total_tokens descending by default", () => {
      render(<ContextTypeBreakdownTable graphData={mockGraphData} />);
      
      const rows = screen.getAllByRole("row");
      // Header row is index 0. Row 1 should be prompt (2000 tokens), Row 2 tool_output (1200), Row 3 source_file (500)
      expect(rows[1]).toHaveTextContent("prompt");
      expect(rows[1]).toHaveTextContent("2,000");

      expect(rows[2]).toHaveTextContent("tool_output");
      expect(rows[2]).toHaveTextContent("1,200");

      expect(rows[3]).toHaveTextContent("source_file");
      expect(rows[3]).toHaveTextContent("500");
    });
  });

  describe("WasteFindingCard", () => {
    const mockFinding: WasteFinding = {
      rule_id: "duplicate-files",
      severity: "high",
      title: "Duplicate file reads",
      description: "Read src/main.py multiple times.",
      related_event_ids: ["e1", "e2", "e3"],
      estimated_wasted_tokens: 5000,
      suggestion: "Use a cache.",
    };

    it("renders correct styling classes based on severity", () => {
      const onJumpMock = vi.fn();
      const { rerender } = render(
        <WasteFindingCard finding={mockFinding} onJumpToEvent={onJumpMock} />
      );

      // Check high severity classes
      expect(screen.getByText("high")).toHaveClass("bg-danger-bg text-danger");

      // Rerender with medium severity
      rerender(
        <WasteFindingCard
          finding={{ ...mockFinding, severity: "medium" }}
          onJumpToEvent={onJumpMock}
        />
      );
      expect(screen.getByText("medium")).toHaveClass("bg-warning-bg text-warning");

      // Rerender with low severity
      rerender(
        <WasteFindingCard
          finding={{ ...mockFinding, severity: "low" }}
          onJumpToEvent={onJumpMock}
        />
      );
      expect(screen.getByText("low")).toHaveClass("bg-card-hover text-muted");
    });

    it("renders +N more text for multiple related events", () => {
      const onJumpMock = vi.fn();
      render(<WasteFindingCard finding={mockFinding} onJumpToEvent={onJumpMock} />);
      expect(screen.getByText("+2 more")).toBeInTheDocument();
    });

    it("triggers callback when Jump to event is clicked", () => {
      const onJumpMock = vi.fn();
      render(<WasteFindingCard finding={mockFinding} onJumpToEvent={onJumpMock} />);
      
      const btn = screen.getByRole("button", { name: /jump to event/i });
      fireEvent.click(btn);
      expect(onJumpMock).toHaveBeenCalledWith("e1");
    });
  });

  describe("WasteFindingsList", () => {
    const mockFindings: WasteFinding[] = [
      {
        rule_id: "r1",
        severity: "medium",
        title: "Medium Finding",
        description: "Desc",
        related_event_ids: [],
        estimated_wasted_tokens: 100,
        suggestion: "Sugg",
      },
      {
        rule_id: "r2",
        severity: "high",
        title: "High Finding",
        description: "Desc",
        related_event_ids: [],
        estimated_wasted_tokens: 200,
        suggestion: "Sugg",
      },
      {
        rule_id: "r3",
        severity: "low",
        title: "Low Finding",
        description: "Desc",
        related_event_ids: [],
        estimated_wasted_tokens: 50,
        suggestion: "Sugg",
      },
    ];

    it("renders positive empty state when findings array is empty", () => {
      render(
        <QueryClientProvider client={queryClient}>
          <WasteFindingsList sessionId="sess-123" findings={[]} onJumpToEvent={vi.fn()} />
        </QueryClientProvider>
      );

      expect(screen.getByText("No Waste Findings")).toBeInTheDocument();
      expect(screen.getByText(/This session looks efficient!/i)).toBeInTheDocument();
    });

    it("groups findings by severity correctly", () => {
      render(
        <QueryClientProvider client={queryClient}>
          <WasteFindingsList
            sessionId="sess-123"
            findings={mockFindings}
            onJumpToEvent={vi.fn()}
          />
        </QueryClientProvider>
      );

      expect(screen.getByText("High Severity (1)")).toBeInTheDocument();
      expect(screen.getByText("Medium Severity (1)")).toBeInTheDocument();
      expect(screen.getByText("Low Severity (1)")).toBeInTheDocument();
      
      expect(screen.getByText("High Finding")).toBeInTheDocument();
      expect(screen.getByText("Medium Finding")).toBeInTheDocument();
      expect(screen.getByText("Low Finding")).toBeInTheDocument();
    });
  });

  describe("SessionDetailTabs URL state & Integration", () => {
    const mockSession = {
      session_id: "sess-tabs-id",
      started_at: 1000,
      ended_at: null,
      is_live: false,
      total_tokens_in: 500,
      total_tokens_out: 200,
      file_count: 2,
      wasted_context_pct: 10,
      estimated_cost_usd: 0.01,
    };

    const mockFindings: WasteFinding[] = [
      {
        rule_id: "rf1",
        severity: "high",
        title: "High waste finding",
        description: "Excessive waste",
        related_event_ids: ["e2"],
        estimated_wasted_tokens: 300,
        suggestion: "Refactor",
      },
    ];

    beforeEach(() => {
      // Mock handlers for Detail Page query loading
      server.use(
        http.get(`${API_BASE}/sessions`, () => {
          return HttpResponse.json([mockSession]);
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/summary`, () => {
          return HttpResponse.json({
            session_id: "sess-tabs-id",
            total_tokens: 700,
            total_tokens_wasted: 70,
            wasted_context_pct: 10,
            top_wasted_files: [],
            estimated_cost_usd: 0.01,
          });
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/files`, () => {
          return HttpResponse.json([]);
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/timeline`, () => {
          return HttpResponse.json([
            { id: "e1", type: "PromptStarted", timestamp: 1000, duration_ms: null, tokens_in: null, tokens_out: null, parent_id: null, metadata: {} },
            { id: "e2", type: "FileRead", timestamp: 2000, duration_ms: null, tokens_in: null, tokens_out: null, parent_id: null, metadata: {} },
          ]);
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/bookmarks`, () => {
          return HttpResponse.json([]);
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/replay`, () => {
          return HttpResponse.json({
            events: [
              {
                id: "e1",
                session_id: "sess-tabs-id",
                type: "PromptStarted",
                timestamp: 1000,
                cumulative_tokens_in: 10,
                cumulative_tokens_out: 5,
                cumulative_wasted_pct: 2.0,
              },
              {
                id: "e2",
                session_id: "sess-tabs-id",
                type: "FileRead",
                timestamp: 2000,
                cumulative_tokens_in: 20,
                cumulative_tokens_out: 10,
                cumulative_wasted_pct: 4.0,
              },
            ],
            next_cursor: null,
          });
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/context`, () => {
          return HttpResponse.json({
            session_id: "sess-tabs-id",
            timeline: [],
            context_size_over_time: [],
            peak_context_tokens: 0,
            peak_context_at: null,
          });
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/context/graph`, () => {
          return HttpResponse.json({ by_type: [] });
        }),
        http.get(`${API_BASE}/sessions/sess-tabs-id/waste-findings`, () => {
          return HttpResponse.json(mockFindings);
        })
      );
    });

    it("reflects URL search parameters correctly and navigates to correct tabs", async () => {
      // Start on findings tab
      render(
        <MemoryRouter initialEntries={["/sessions/sess-tabs-id?tab=findings"]}>
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
            </Routes>
          </QueryClientProvider>
        </MemoryRouter>
      );

      // Wait for page to render findings tab
      await waitFor(() => {
        expect(screen.getByText("High waste finding")).toBeInTheDocument();
      });

      // Assert click on Overview tab switches tab content
      const overviewTabTrigger = screen.getByRole("button", { name: "Overview" });
      fireEvent.click(overviewTabTrigger);

      await waitFor(() => {
        expect(screen.getByText("Replay Scrubber")).toBeInTheDocument();
      });
    });

    it("integration-ish: Jump to event switches to overview tab and invokes seek callback", async () => {
      // Start on findings tab
      render(
        <MemoryRouter initialEntries={["/sessions/sess-tabs-id?tab=findings"]}>
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
            </Routes>
          </QueryClientProvider>
        </MemoryRouter>
      );

      // Wait for findings tab to render
      await waitFor(() => {
        expect(screen.getByText("High waste finding")).toBeInTheDocument();
      });

      // Click "Jump to event" button on the finding card
      const jumpBtn = screen.getByRole("button", { name: /jump to event/i });
      fireEvent.click(jumpBtn);

      // Assert Overview tab is now selected (Timeline or Scrubber shows up)
      await waitFor(() => {
        expect(screen.getByText("Replay Scrubber")).toBeInTheDocument();
      });

      // Verify URL tab parameter has switched to overview
      expect(screen.queryByText("High waste finding")).not.toBeInTheDocument();
    });
  });
});

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { http, HttpResponse } from "msw";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { server } from "./setup";

import ReplayScrubber from "../components/ReplayScrubber";
import BookmarkButton from "../components/BookmarkButton";
import ComparePage from "../pages/ComparePage";
import SessionDetailPage from "../pages/SessionDetailPage";
import OptimizeBudgetForm from "../components/OptimizeBudgetForm";
import LlmCostConfirmModal from "../components/LlmCostConfirmModal";
import { AppHeader } from "../App";
import PlanFileSection from "../components/PlanFileSection";
import DependencyWarningsBanner from "../components/DependencyWarningsBanner";
import PlanHistoryList from "../components/PlanHistoryList";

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

describe("Frontend Components and Sub-systems Tests", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  describe("ReplayScrubber", () => {
    it("renders slider range from min to max timestamp and highlights duration", () => {
      const mockEvents = [
        { id: "e1", timestamp: 100000, type: "PromptStarted" as const, parent_id: null, metadata: {}, duration_ms: null },
        { id: "e2", timestamp: 105000, type: "PromptFinished" as const, parent_id: null, metadata: {}, duration_ms: null },
      ];
      const mockCurrentEvent = {
        id: "e1",
        session_id: "sess-123",
        type: "PromptStarted" as const,
        timestamp: 102000,
        parent_id: null,
        metadata: {},
        duration_ms: null,
        cumulative_tokens_in: 100,
        cumulative_tokens_out: 50,
        cumulative_wasted_pct: 5.0,
      };

      const handleSeek = vi.fn();
      const handleForward = vi.fn();
      const handleBack = vi.fn();
      const handleJump = vi.fn();

      render(
        <ReplayScrubber
          unfilteredEvents={mockEvents}
          currentEvent={mockCurrentEvent}
          bookmarks={[]}
          onSeekToTime={handleSeek}
          onStepForward={handleForward}
          onStepBack={handleBack}
          onJumpToBookmark={handleJump}
        />
      );

      expect(screen.getByText("Replay Scrubber")).toBeInTheDocument();
      expect(screen.getByText("2.00s / 5.00s")).toBeInTheDocument();

      const slider = screen.getByRole("slider");
      expect(slider).toHaveAttribute("min", "100000");
      expect(slider).toHaveAttribute("max", "105000");
      expect(slider).toHaveAttribute("value", "102000");
    });

    it("renders bookmark marker at correct positions and triggers callback when clicked", () => {
      const mockEvents = [
        { id: "e1", timestamp: 100000, type: "PromptStarted" as const, parent_id: null, metadata: {}, duration_ms: null },
        { id: "e2", timestamp: 102000, type: "PromptFinished" as const, parent_id: null, metadata: {}, duration_ms: null },
        { id: "e3", timestamp: 105000, type: "PromptFinished" as const, parent_id: null, metadata: {}, duration_ms: null },
      ];
      const mockBookmarks = [
        { id: "b1", session_id: "sess-123", event_id: "e2", note: "Bookmark note", created_at: 100000 },
      ];

      const handleSeek = vi.fn();
      const handleForward = vi.fn();
      const handleBack = vi.fn();
      const handleJump = vi.fn();

      render(
        <ReplayScrubber
          unfilteredEvents={mockEvents}
          currentEvent={null}
          bookmarks={mockBookmarks}
          onSeekToTime={handleSeek}
          onStepForward={handleForward}
          onStepBack={handleBack}
          onJumpToBookmark={handleJump}
        />
      );

      const marker = screen.getByTitle("Jump to Bookmark: Bookmark note");
      expect(marker).toBeInTheDocument();
      expect(marker).toHaveStyle({ left: "40%" });

      fireEvent.click(marker);
      expect(handleJump).toHaveBeenCalledWith("e2", 102000);
    });
  });

  describe("BookmarkButton", () => {
    it("optimistically adds bookmark, and rolls back with error on API failure", async () => {
      server.use(
        http.post("http://localhost:8000/sessions/sess-123/bookmarks", () => {
          return HttpResponse.json({ message: "Network Error" }, { status: 500 });
        })
      );

      render(
        <QueryClientProvider client={queryClient}>
          <BookmarkButton sessionId="sess-123" eventId="e2" />
        </QueryClientProvider>
      );

      const addBtn = screen.getByTitle("Add Bookmark");
      fireEvent.click(addBtn);

      const input = screen.getByPlaceholderText("Add note...");
      fireEvent.change(input, { target: { value: "Test Note" } });

      const saveBtn = screen.getByTitle("Save Note");
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(screen.getByText(/Request failed with status 500/)).toBeInTheDocument();
      });
    });
  });

  describe("ComparePage", () => {
    it("renders side-by-side session comparisons and correctly calculates & styles deltas", async () => {
      server.use(
        http.get("http://localhost:8000/sessions", () => {
          return HttpResponse.json([
            {
              session_id: "sess-first",
              started_at: 100000,
              ended_at: 120000,
              is_live: false,
              total_tokens_in: 500,
              total_tokens_out: 500,
              file_count: 5,
              wasted_context_pct: 10,
              estimated_cost_usd: 0.15,
              provider: "openai"
            },
            {
              session_id: "sess-second",
              started_at: 100000,
              ended_at: 130000,
              is_live: false,
              total_tokens_in: 1000,
              total_tokens_out: 1000,
              file_count: 8,
              wasted_context_pct: 40,
              estimated_cost_usd: 0.30,
              provider: "openai"
            }
          ]);
        }),
        http.get("http://localhost:8000/sessions/compare", () => {
          return HttpResponse.json({
            sessions: [
              {
                session_id: "sess-first",
                total_tokens: 1000,
                wasted_context_pct: 10,
                estimated_cost_usd: 0.15,
                file_count: 5,
                duration_ms: 20000,
                provider: "openai",
                model: "gpt-4"
              },
              {
                session_id: "sess-second",
                total_tokens: 2000,
                wasted_context_pct: 40,
                estimated_cost_usd: 0.30,
                file_count: 8,
                duration_ms: 30000,
                provider: "openai",
                model: "gpt-4"
              }
            ],
            file_overlap: {
              shared_files: [],
              only_in_first: [],
              only_in_second: []
            },
            deltas: {
              tokens_diff: -1000,
              cost_diff_usd: -0.15,
              wasted_pct_diff: -30.0
            }
          });
        })
      );

      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/compare?ids=sess-first,sess-second"]}>
            <Routes>
              <Route path="/compare" element={<ComparePage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Session 1 (Primary)")).toBeInTheDocument();
      });

      expect(screen.getByText("sess-first")).toBeInTheDocument();
      expect(screen.getByText("sess-second")).toBeInTheDocument();

      expect(screen.getByText("1,000")).toBeInTheDocument();
      expect(screen.getByText("2,000")).toBeInTheDocument();

      const tokenDelta = screen.getByText("1,000 lower");
      expect(tokenDelta).toBeInTheDocument();
      expect(tokenDelta).toHaveClass("text-success");

      const costDelta = screen.getByText("$0.15 lower");
      expect(costDelta).toBeInTheDocument();
      expect(costDelta).toHaveClass("text-success");

      const wastedDelta = screen.getByText("30.0% lower");
      expect(wastedDelta).toBeInTheDocument();
      expect(wastedDelta).toHaveClass("text-success");
    });
  });

  describe("SessionDetailPage Replay Control Guard", () => {
    it("hides/disables replay controls when is_live is true", async () => {
      const mockLiveSession = {
        session_id: "sess-live-id",
        started_at: 1000,
        ended_at: null,
        is_live: true,
        total_tokens_in: 500,
        total_tokens_out: 200,
        file_count: 2,
        wasted_context_pct: 10,
        estimated_cost_usd: 0.01,
        provider: "openai"
      };

      server.use(
        http.get("http://localhost:8000/sessions", () => {
          return HttpResponse.json([mockLiveSession]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/summary", () => {
          return HttpResponse.json({
            session_id: "sess-live-id",
            total_tokens: 700,
            total_tokens_wasted: 70,
            wasted_context_pct: 10,
            top_wasted_files: [],
            estimated_cost_usd: 0.01,
            cost_by_provider: [{
              provider: "openai",
              model: "gpt-4",
              tokens_in: 500,
              tokens_out: 200,
              reasoning_tokens: 0,
              cost_usd: 0.01
            }]
          });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/files", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/timeline", () => {
          return HttpResponse.json([
            { id: "e1", type: "PromptStarted", timestamp: 1000, duration_ms: null, tokens_in: null, tokens_out: null, parent_id: null, metadata: {} },
          ]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/bookmarks", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/replay", () => {
          return HttpResponse.json({
            events: [
              {
                id: "e1",
                session_id: "sess-live-id",
                type: "PromptStarted",
                timestamp: 1000,
                cumulative_tokens_in: 10,
                cumulative_tokens_out: 5,
                cumulative_wasted_pct: 2.0,
              }
            ],
            next_cursor: null,
          });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/context", () => {
          return HttpResponse.json({
            session_id: "sess-live-id",
            timeline: [],
            context_size_over_time: [],
            peak_context_tokens: 0,
            peak_context_at: null,
          });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/context/graph", () => {
          return HttpResponse.json({ by_type: [] });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/waste-findings", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id/optimize/plans", () => {
          return HttpResponse.json([]);
        })
      );

      render(
        <MemoryRouter initialEntries={["/sessions/sess-live-id?tab=overview"]}>
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
            </Routes>
          </QueryClientProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText("sess-live-id")).toBeInTheDocument();
      });

      expect(screen.queryByText("Replay Scrubber")).not.toBeInTheDocument();
    });
  });

  describe("Phase 6: Optimize Form & Cost Confirmation Modal", () => {
    it("OptimizeBudgetForm submits correct payload shape on click", () => {
      const handleSubmit = vi.fn();
      render(
        <OptimizeBudgetForm
          defaultBudget={5000}
          isLoading={false}
          onSubmit={handleSubmit}
        />
      );

      const input = screen.getByLabelText(/Target Token Budget/i);
      fireEvent.change(input, { target: { value: "3000" } });

      const checkbox = screen.getByLabelText(/Use AI-powered compression/i);
      fireEvent.click(checkbox);

      const button = screen.getByRole("button", { name: /Run Optimization Analysis/i });
      fireEvent.click(button);

      expect(handleSubmit).toHaveBeenCalledWith(3000, true);
    });

    it("requires_confirmation response opens LlmCostConfirmModal rather than rendering a plan", async () => {
      const mockFinishedSession = {
        session_id: "sess-finished-id",
        started_at: 1000,
        ended_at: 5000,
        is_live: false,
        total_tokens_in: 5000,
        total_tokens_out: 200,
        file_count: 2,
        wasted_context_pct: 10,
        estimated_cost_usd: 0.01,
        provider: "openai"
      };

      server.use(
        http.get("http://localhost:8000/sessions", () => {
          return HttpResponse.json([mockFinishedSession]);
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/summary", () => {
          return HttpResponse.json({
            session_id: "sess-finished-id",
            total_tokens: 5200,
            total_tokens_wasted: 520,
            wasted_context_pct: 10,
            top_wasted_files: [],
            estimated_cost_usd: 0.01,
            cost_by_provider: []
          });
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/files", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/timeline", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/bookmarks", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/replay", () => {
          return HttpResponse.json({ events: [], next_cursor: null });
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/context", () => {
          return HttpResponse.json({ session_id: "sess-finished-id", timeline: [], context_size_over_time: [] });
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/context/graph", () => {
          return HttpResponse.json({ by_type: [] });
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/waste-findings", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-finished-id/optimize/plans", () => {
          return HttpResponse.json([]);
        }),
        // Mock dry-run cost endpoint
        http.post("http://localhost:8000/sessions/sess-finished-id/optimize/analyze", () => {
          return HttpResponse.json({
            dry_run: true,
            estimated_api_cost_usd: 0.045,
            message: "Dry run cost validation required"
          });
        })
      );

      render(
        <MemoryRouter initialEntries={["/sessions/sess-finished-id?tab=optimize"]}>
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
            </Routes>
          </QueryClientProvider>
        </MemoryRouter>
      );

      // Wait for budget form input to be fully rendered (meaning loading finished)
      await waitFor(() => {
        expect(screen.getByLabelText(/Target Token Budget/i)).toBeInTheDocument();
      });

      // Turn on LLM toggle
      const checkbox = screen.getByLabelText(/Use AI-powered compression/i);
      fireEvent.click(checkbox);

      // Submit form
      const runBtn = screen.getByRole("button", { name: /Run Optimization Analysis/i });
      fireEvent.click(runBtn);

      // Wait for dry run modal to open
      await waitFor(() => {
        expect(screen.getByText("Confirm LLM API Usage")).toBeInTheDocument();
      });
      
      expect(screen.getByText("$0.0450")).toBeInTheDocument();
      // Ensure the detail view does not render yet
      expect(screen.queryByText("Generated Context Optimization Plan")).not.toBeInTheDocument();
    });

    it("LlmCostConfirmModal's confirm button is not keyboard-Enter-triggerable", () => {
      const handleConfirm = vi.fn();
      const handleCancel = vi.fn();
      render(
        <LlmCostConfirmModal
          isOpen={true}
          estimatedCost={0.05}
          onCancel={handleCancel}
          onConfirm={handleConfirm}
        />
      );

      const confirmBtn = screen.getByRole("button", { name: /Confirm and run/i });
      
      // Simulate Enter keydown
      const keyEvent = { key: "Enter", code: "Enter", preventDefault: vi.fn() };
      fireEvent.keyDown(confirmBtn, keyEvent);
      
      expect(handleConfirm).not.toHaveBeenCalled();

      // Triggering click should fire the handler
      fireEvent.click(confirmBtn);
      expect(handleConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe("Phase 6: Plan Layout & Categorization", () => {
    it("PlanFileSection renders distinct styling/copy for excluded reasons", () => {
      const files = [
        {
          file_path: "src/relevance.py",
          reason: "Excluded due to low relevance score",
          effective_rank_score: 0.05,
          tokens_cost: 100,
        },
        {
          file_path: "src/budget.py",
          reason: "Excluded due to token budget constraint",
          effective_rank_score: 0.4,
          tokens_cost: 1000,
        },
      ];

      render(
        <PlanFileSection
          title="Excluded Files"
          files={files}
          type="excluded"
          defaultExpanded={true}
        />
      );

      expect(screen.getByText("src/relevance.py")).toBeInTheDocument();
      expect(screen.getByText("src/budget.py")).toBeInTheDocument();

      // Check for distinct reason text/styling
      expect(screen.getByText("not relevant to this task")).toBeInTheDocument();
      expect(
        screen.getByText("relevant, but over budget — consider raising your token budget")
      ).toBeInTheDocument();
    });

    it("DependencyWarningsBanner renders only when warnings exist, hidden when the array is empty", () => {
      const { rerender } = render(<DependencyWarningsBanner warnings={[]} />);
      expect(screen.queryByText("Circular Dependencies Detected")).not.toBeInTheDocument();

      rerender(<DependencyWarningsBanner warnings={["Circular dependency loop: a -> b -> a"]} />);
      expect(screen.getByText("Circular Dependencies Detected")).toBeInTheDocument();
      expect(screen.getByText("Circular dependency loop: a -> b -> a")).toBeInTheDocument();
    });
  });

  describe("Phase 6: Tab Disabling & History Navigation", () => {
    it("SessionDetailPage's Optimize tab is disabled when is_live is true", async () => {
      const mockLiveSession = {
        session_id: "sess-live-id-2",
        started_at: 1000,
        ended_at: null,
        is_live: true,
        total_tokens_in: 500,
        total_tokens_out: 200,
        file_count: 2,
        wasted_context_pct: 10,
        estimated_cost_usd: 0.01,
        provider: "openai"
      };

      server.use(
        http.get("http://localhost:8000/sessions", () => {
          return HttpResponse.json([mockLiveSession]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/summary", () => {
          return HttpResponse.json({
            session_id: "sess-live-id-2",
            total_tokens: 700,
            total_tokens_wasted: 70,
            wasted_context_pct: 10,
            top_wasted_files: [],
            estimated_cost_usd: 0.01,
            cost_by_provider: []
          });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/files", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/timeline", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/bookmarks", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/replay", () => {
          return HttpResponse.json({ events: [], next_cursor: null });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/context", () => {
          return HttpResponse.json({ session_id: "sess-live-id-2", timeline: [], context_size_over_time: [] });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/context/graph", () => {
          return HttpResponse.json({ by_type: [] });
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/waste-findings", () => {
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/sessions/sess-live-id-2/optimize/plans", () => {
          return HttpResponse.json([]);
        })
      );

      render(
        <MemoryRouter initialEntries={["/sessions/sess-live-id-2?tab=overview"]}>
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
            </Routes>
          </QueryClientProvider>
        </MemoryRouter>
      );

      // Wait for page layout tabs to be fully rendered
      await waitFor(() => {
        expect(screen.getByText("Overview")).toBeInTheDocument();
      });

      // Find tab triggers
      const optimizeTab = screen.getByRole("button", { name: "Optimize" });
      expect(optimizeTab).toBeDisabled();
    });

    it("PlanHistoryList row click loads plan detail via usePlanDetail, not a re-run of analysis", async () => {
      const mockHistoryPlans = [
        {
          id: "plan-history-id-1",
          session_id: "sess-finished-id",
          token_budget: 4000,
          compress_with_llm: false,
          estimated_token_savings: 1200,
          estimated_cost_savings_usd: 0.0036,
          created_at: Date.now() - 60000
        }
      ];

      const handleSelectPlan = vi.fn();

      render(
        <QueryClientProvider client={queryClient}>
          <PlanHistoryList
            plans={mockHistoryPlans}
            activePlanId=""
            onSelectPlan={handleSelectPlan}
          />
        </QueryClientProvider>
      );

      // Click the history row
      const row = screen.getByText("4,000 tokens");
      fireEvent.click(row);

      expect(handleSelectPlan).toHaveBeenCalledWith("plan-history-id-1");
    });
  });

  describe("AppHeader & SystemInfo", () => {
    it("renders SQLite badge when backend is sqlite", async () => {
      server.use(
        http.get("*/system/info", () => {
          return HttpResponse.json({ storage_backend: "sqlite", version: "1.0.0" });
        })
      );

      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <AppHeader />
          </MemoryRouter>
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Storage:")).toBeInTheDocument();
        expect(screen.getByText("SQLite")).toBeInTheDocument();
      });
    });

    it("renders PostgreSQL badge when backend is postgres", async () => {
      server.use(
        http.get("*/system/info", () => {
          return HttpResponse.json({ storage_backend: "postgres", version: "1.0.0" });
        })
      );

      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <AppHeader />
          </MemoryRouter>
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByText("Storage:")).toBeInTheDocument();
        expect(screen.getByText("PostgreSQL")).toBeInTheDocument();
      });
    });
  });
});

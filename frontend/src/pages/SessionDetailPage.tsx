import { useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import ProviderBadge from "../components/ProviderBadge";
import CostByProviderTable from "../components/CostByProviderTable";
import {
  useSessions,
  useSessionSummary,
  useSessionFiles,
  useSessionTimeline,
  useBookmarks,
  useSessionReplay,
  useSessionContext,
  useContextGraph,
  useWasteFindings,
  useRunOptimization,
  usePlanHistory,
  usePlanDetail,
} from "../api/hooks";
import { useLiveSession } from "../hooks/useLiveSession";
import { useReplayPlayback } from "../hooks/useReplayPlayback";
import SummaryCards from "../components/SummaryCards";
import WasteScatterChart from "../components/WasteScatterChart";
import TimelineView from "../components/TimelineView";
import FileRelevanceTable from "../components/FileRelevanceTable";
import LiveIndicator from "../components/LiveIndicator";
import EventTypeFilterChips from "../components/EventTypeFilterChips";
import ReplayScrubber from "../components/ReplayScrubber";
import CumulativeStatsReadout from "../components/CumulativeStatsReadout";
import BookmarkList from "../components/BookmarkList";
import ExportButton from "../components/ExportButton";
import { ApiError } from "../api/client";
import { ChevronLeft, RotateCcw, AlertOctagon } from "lucide-react";
import type { EventType } from "../api/types";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/SessionDetailTabs";
import ContextSizeChart from "../components/ContextSizeChart";
import ContextTypeBreakdownTable from "../components/ContextTypeBreakdownTable";
import WasteFindingsList from "../components/WasteFindingsList";
import OptimizeBudgetForm from "../components/OptimizeBudgetForm";
import LlmCostConfirmModal from "../components/LlmCostConfirmModal";
import OptimizationPlanView from "../components/OptimizationPlanView";
import PlanHistoryList from "../components/PlanHistoryList";

export default function SessionDetailPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") || "overview";
  
  const [sortBy, setSortBy] = useState<"tokens_cost" | "relevance_score">("tokens_cost");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [selectedEventTypes, setSelectedEventTypes] = useState<EventType[]>([]);

  const cleanSessionId = sessionId || "";

  // 1. Fetch sessions list to determine if the current session is live
  const { data: allSessions } = useSessions(100, 0);
  const sessionMeta = allSessions?.find((s) => s.session_id === cleanSessionId);
  const isLive = sessionMeta?.is_live ?? false;

  // 2. Instantiate live WebSocket session hook
  const {
    events: liveEvents,
    fileRelevance: liveFiles,
    summary: liveSummary,
    connectionStatus,
    fallbackPollInterval,
  } = useLiveSession(cleanSessionId, isLive);

  // 3. REST queries (with polling fallback interval if WebSocket drops)
  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    error: summaryError,
    refetch: refetchSummary,
  } = useSessionSummary(cleanSessionId, fallbackPollInterval);

  const {
    data: filesData,
    isLoading: isFilesLoading,
    error: filesError,
    refetch: refetchFiles,
  } = useSessionFiles(cleanSessionId, sortBy, order, fallbackPollInterval);

  const {
    data: timelineData,
    isLoading: isTimelineLoading,
    error: timelineError,
    refetch: refetchTimeline,
  } = useSessionTimeline(cleanSessionId, fallbackPollInterval);

  // Bookmarks query
  const { data: bookmarksData, refetch: refetchBookmarks } = useBookmarks(cleanSessionId);

  // 4. Session Replay query
  const eventTypesFilter = selectedEventTypes.length > 0 ? selectedEventTypes.join(",") : undefined;
  const replayQuery = useSessionReplay(cleanSessionId, eventTypesFilter);

  const replayEvents = replayQuery.data?.pages.flatMap((page) => page.events) || [];
  const playback = useReplayPlayback(replayEvents);

  // 5. Context and Waste Findings queries
  const {
    data: contextData,
    isLoading: isContextLoading,
    refetch: refetchContext,
  } = useSessionContext(cleanSessionId, fallbackPollInterval);

  const {
    data: contextGraphData,
    isLoading: isContextGraphLoading,
    refetch: refetchContextGraph,
  } = useContextGraph(cleanSessionId, fallbackPollInterval);

  const {
    data: findingsData,
    isLoading: isFindingsLoading,
    refetch: refetchFindings,
  } = useWasteFindings(cleanSessionId, fallbackPollInterval);

  // Phase 6: Optimization states & hooks
  const { data: planHistory, refetch: refetchPlanHistory } = usePlanHistory(cleanSessionId);
  const [selectedPlanId, setSelectedPlanId] = useState<string | undefined>(undefined);
  const [localActivePlan, setLocalActivePlan] = useState<any>(undefined);
  const { data: planDetail, isLoading: isPlanDetailLoading } = usePlanDetail(selectedPlanId || "");

  const runOptimizeMutation = useRunOptimization(cleanSessionId);
  const [dryRunEstimate, setDryRunEstimate] = useState<{
    isOpen: boolean;
    cost: number;
    payload: { token_budget: number; compress_with_llm: boolean };
  }>({
    isOpen: false,
    cost: 0,
    payload: { token_budget: 0, compress_with_llm: false }
  });

  const handleRunOptimizationSubmit = (budget: number, useLlm: boolean) => {
    runOptimizeMutation.mutate(
      { token_budget: budget, compress_with_llm: useLlm, confirm: false },
      {
        onSuccess: (data) => {
          if (data.dry_run) {
            setDryRunEstimate({
              isOpen: true,
              cost: data.estimated_api_cost_usd || 0.0,
              payload: { token_budget: budget, compress_with_llm: useLlm }
            });
          } else {
            setLocalActivePlan(data);
            setSelectedPlanId(data.id);
          }
        }
      }
    );
  };

  const handleConfirmLlmCompression = () => {
    const { token_budget, compress_with_llm } = dryRunEstimate.payload;
    setDryRunEstimate((prev) => ({ ...prev, isOpen: false }));
    runOptimizeMutation.mutate(
      { token_budget, compress_with_llm, confirm: true },
      {
        onSuccess: (data) => {
          setLocalActivePlan(data);
          setSelectedPlanId(data.id);
        }
      }
    );
  };

  const handleTabChange = (newTab: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", newTab);
      return next;
    });
  };

  const handleRefresh = () => {
    refetchSummary();
    refetchFiles();
    refetchTimeline();
    refetchBookmarks();
    refetchContext();
    refetchContextGraph();
    refetchFindings();
    replayQuery.refetch();
    refetchPlanHistory();
  };

  const handleSort = (column: "tokens_cost" | "relevance_score") => {
    if (sortBy === column) {
      setOrder(order === "desc" ? "asc" : "desc");
    } else {
      setSortBy(column);
      setOrder("desc");
    }
  };

  const handleJumpToBookmark = (_eventId: string, timestamp: number) => {
    if (selectedEventTypes.length > 0) {
      setSelectedEventTypes([]);
    }
    playback.seekToTime(timestamp);
  };

  const handleJumpToEvent = (eventId: string) => {
    // 1. Switch URL tab to overview
    handleTabChange("overview");

    // 2. Clear filters if any
    if (selectedEventTypes.length > 0) {
      setSelectedEventTypes([]);
    }

    // 3. Find event index and seek or use timestamp
    const idx = replayEvents.findIndex((e) => e.id === eventId);
    if (idx !== -1) {
      playback.seekToIndex(idx);
    } else {
      const targetEvent = timelineData?.find((e) => e.id === eventId);
      if (targetEvent) {
        playback.seekToTime(targetEvent.timestamp);
      }
    }
  };

  const isLoading =
    isSummaryLoading ||
    isFilesLoading ||
    isTimelineLoading ||
    (replayQuery.isLoading && !isLive);

  const is404 =
    (summaryError instanceof ApiError && summaryError.status === 404) ||
    (filesError instanceof ApiError && filesError.status === 404) ||
    (timelineError instanceof ApiError && timelineError.status === 404);

  const anyError = summaryError || filesError || timelineError;

  // Choose the right data source: use live socket data if session is live and connected/connecting
  const isUsingLive = isLive && (connectionStatus === "open" || connectionStatus === "connecting");

  const summary = isUsingLive && liveSummary ? liveSummary : summaryData;
  const files = isUsingLive && liveFiles.length > 0 ? liveFiles : filesData;

  const visibleEvents = replayEvents.slice(0, playback.currentIndex + 1);

  // Sort files list client-side when viewing live-appended rows
  const sortedFilesForTable = files
    ? [...files].sort((a, b) => {
        const factor = order === "desc" ? -1 : 1;
        if (sortBy === "tokens_cost") {
          return (a.tokens_cost - b.tokens_cost) * factor;
        } else {
          return (a.relevance_score - b.relevance_score) * factor;
        }
      })
    : null;

  // Render 404 Session Not Found State
  if (is404) {
    return (
      <div className="flex flex-col items-center justify-center p-12 max-w-md mx-auto space-y-4 text-center h-[calc(100vh-2.5rem)] font-mono text-xs">
        <AlertOctagon className="w-12 h-12 text-danger animate-bounce" />
        <h2 className="text-sm font-bold text-foreground uppercase tracking-wider">
          Session Not Found
        </h2>
        <p className="text-muted">
          The requested session ID <strong>"{cleanSessionId}"</strong> could not be found in the database.
        </p>
        <Link
          to="/"
          className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded transition-colors"
        >
          Return to Sessions List
        </Link>
      </div>
    );
  }

  // Render General Errors
  if (anyError && !isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 max-w-md mx-auto space-y-4 text-center h-[calc(100vh-2.5rem)] font-mono text-xs text-danger">
        <AlertOctagon className="w-12 h-12 text-danger" />
        <h2 className="text-sm font-bold uppercase tracking-wider">
          Error Loading Session Details
        </h2>
        <p className="text-foreground/80">
          {anyError instanceof ApiError ? anyError.detail : anyError.message}
        </p>
        <button
          onClick={handleRefresh}
          className="px-4 py-2 bg-danger text-white rounded hover:bg-red-600 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Navigation and Actions */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center space-x-3 min-w-0">
          <Link
            to="/"
            className="p-1 rounded hover:bg-card-hover border border-border text-muted hover:text-foreground transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <span className="text-[10px] font-mono text-muted uppercase tracking-wider block">
              Session Profile
            </span>
            <div className="flex items-center space-x-2">
              <h1 className="text-lg font-bold font-mono text-foreground truncate max-w-xs md:max-w-md" title={cleanSessionId}>
                {cleanSessionId}
              </h1>
              {summary && summary.cost_by_provider && summary.cost_by_provider.length > 0 && (
                <ProviderBadge provider={summary.cost_by_provider[0].provider} />
              )}
              {isLive && <LiveIndicator status={connectionStatus} />}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {!isLive && (
            <>
              <ExportButton sessionId={cleanSessionId} />
              <button
                onClick={handleRefresh}
                className="h-8 px-3 rounded bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground flex items-center space-x-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Reconnect Timeout Warning Banner */}
      {isLive && fallbackPollInterval && (
        <div className="bg-warning-bg border border-warning/30 text-warning px-4 py-2 rounded text-xs font-mono flex items-center space-x-2">
          <span className="h-1.5 w-1.5 rounded-full bg-warning animate-pulse"></span>
          <span>Connection lost. Showing last known data (polling backend fallback every 5s...)</span>
        </div>
      )}

      {isLoading && !isUsingLive ? (
        // Loading Placeholders mimicking structure
        <div className="space-y-6 animate-pulse font-mono text-xs">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-card border border-border h-20 rounded-lg p-4" />
            ))}
          </div>
          <div className="bg-card border border-border h-80 rounded-lg" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-card border border-border h-96 rounded-lg" />
            <div className="bg-card border border-border h-96 rounded-lg" />
          </div>
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <div className="border-b border-border pb-3 mb-6">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="context">Context</TabsTrigger>
              <TabsTrigger value="findings">Findings</TabsTrigger>
              <div title={isLive ? "Optimization analysis is available once the session ends" : undefined}>
                <TabsTrigger value="optimize" disabled={isLive}>Optimize</TabsTrigger>
              </div>
            </TabsList>
          </div>

          <TabsContent value="overview" className="space-y-6">
            {/* Summary Cards */}
            {summary && files && (
              <SummaryCards
                totalTokens={isUsingLive ? summary.total_tokens : playback.cumulativeTokensIn + playback.cumulativeTokensOut}
                estimatedCostUsd={summary.estimated_cost_usd}
                wastedContextPct={isUsingLive ? summary.wasted_context_pct : playback.cumulativeWastedPct}
                totalTokensWasted={summary.total_tokens_wasted}
                fileCount={files.length}
              />
            )}

            {summary && summary.cost_by_provider && summary.cost_by_provider.length > 0 && (
              <div className="space-y-2">
                <CostByProviderTable costByProvider={summary.cost_by_provider} />
                <div className="flex justify-end pr-2">
                  <Link
                    to="/pricing"
                    className="text-[10px] text-muted hover:text-foreground transition-colors font-mono underline"
                  >
                    How are these costs calculated? View Pricing Reference
                  </Link>
                </div>
              </div>
            )}

            {files && <WasteScatterChart files={files} />}

            {/* Replay Controls & Stats for Finished Sessions */}
            {!isLive && timelineData && timelineData.length > 0 && (
              <div className="bg-card border border-border rounded-lg p-4 space-y-4">
                <EventTypeFilterChips
                  selectedTypes={selectedEventTypes}
                  onChange={setSelectedEventTypes}
                />
                <ReplayScrubber
                  unfilteredEvents={timelineData}
                  currentEvent={playback.currentEvent}
                  bookmarks={bookmarksData || []}
                  onSeekToTime={playback.seekToTime}
                  onStepForward={playback.stepForward}
                  onStepBack={playback.stepBack}
                  onJumpToBookmark={handleJumpToBookmark}
                />
                <CumulativeStatsReadout
                  tokensIn={playback.cumulativeTokensIn}
                  tokensOut={playback.cumulativeTokensOut}
                  wastedPct={playback.cumulativeWastedPct}
                />
              </div>
            )}

            {/* Timeline and Sidebar details */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              <div className="lg:col-span-2">
                <TimelineView
                  sessionId={cleanSessionId}
                  events={isUsingLive ? liveEvents : visibleEvents}
                  bookmarks={bookmarksData || []}
                />
              </div>
              
              <div className="space-y-6">
                {!isLive && bookmarksData && (
                  <BookmarkList
                    sessionId={cleanSessionId}
                    bookmarks={bookmarksData}
                    onJumpToEvent={(eventId) => {
                      const targetEvent = timelineData?.find((e) => e.id === eventId);
                      if (targetEvent) {
                        handleJumpToBookmark(eventId, targetEvent.timestamp);
                      }
                    }}
                  />
                )}
                {sortedFilesForTable && (
                  <FileRelevanceTable
                    files={sortedFilesForTable}
                    sortBy={sortBy}
                    order={order}
                    onSort={handleSort}
                  />
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="context" className="space-y-6">
            {isLive && (
              <div className="bg-accent-bg border border-accent-border/30 text-accent px-4 py-2 rounded text-xs font-mono flex items-center space-x-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse"></span>
                <span>This session is live. Context data may be partial and still accumulating.</span>
              </div>
            )}
            {isContextLoading || isContextGraphLoading ? (
              <div className="animate-pulse space-y-6 font-mono text-xs">
                <div className="bg-card border border-border h-80 rounded-lg" />
                <div className="bg-card border border-border h-60 rounded-lg" />
              </div>
            ) : (
              <>
                <ContextSizeChart
                  contextData={contextData}
                  sessionStartedAt={sessionMeta?.started_at ?? (timelineData?.[0]?.timestamp || 0)}
                />
                <ContextTypeBreakdownTable graphData={contextGraphData} />
              </>
            )}
          </TabsContent>

          <TabsContent value="findings" className="space-y-6">
            {isLive && (
              <div className="bg-accent-bg border border-accent-border/30 text-accent px-4 py-2 rounded text-xs font-mono flex items-center space-x-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse"></span>
                <span>This session is live. Findings may be partial and still accumulating.</span>
              </div>
            )}
            {isFindingsLoading ? (
              <div className="animate-pulse space-y-4 font-mono text-xs">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="bg-card border border-border h-28 rounded-lg" />
                ))}
              </div>
            ) : (
              <WasteFindingsList
                sessionId={cleanSessionId}
                findings={findingsData || []}
                onJumpToEvent={handleJumpToEvent}
              />
            )}
          </TabsContent>

          <TabsContent value="optimize" className="space-y-6">
            <OptimizeBudgetForm
              defaultBudget={summary?.total_tokens || 0}
              isLoading={runOptimizeMutation.isPending}
              onSubmit={handleRunOptimizationSubmit}
            />

            <LlmCostConfirmModal
              isOpen={dryRunEstimate.isOpen}
              estimatedCost={dryRunEstimate.cost}
              onCancel={() => setDryRunEstimate((prev) => ({ ...prev, isOpen: false }))}
              onConfirm={handleConfirmLlmCompression}
            />

            {isPlanDetailLoading && (
              <div className="animate-pulse space-y-4 font-mono text-xs">
                <div className="bg-card border border-border h-40 rounded-lg animate-pulse" />
                <div className="bg-card border border-border h-60 rounded-lg animate-pulse" />
              </div>
            )}

            {!isPlanDetailLoading && (planDetail || localActivePlan) && (
              <OptimizationPlanView plan={planDetail || localActivePlan} />
            )}

            {planHistory && (
              <PlanHistoryList
                plans={planHistory}
                activePlanId={selectedPlanId}
                onSelectPlan={(planId) => {
                  setLocalActivePlan(undefined);
                  setSelectedPlanId(planId);
                }}
              />
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}




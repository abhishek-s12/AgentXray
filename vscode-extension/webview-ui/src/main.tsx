import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom/client";
import { vscode } from "./vscodeApi";
import { AlertCircle, FileText, CheckCircle2, RotateCw } from "lucide-react";

import SummaryCards from "../../../frontend/src/components/SummaryCards";
import WasteScatterChart from "../../../frontend/src/components/WasteScatterChart";
import TimelineView from "../../../frontend/src/components/TimelineView";
import ReplayScrubber from "../../../frontend/src/components/ReplayScrubber";
import { OptimizationPlanViewPresenter } from "../../../frontend/src/components/OptimizationPlanView";
import { WasteFindingsListPresenter } from "../../../frontend/src/components/WasteFindingsList";
import FileRelevanceTable from "../../../frontend/src/components/FileRelevanceTable";
import { BookmarkButtonPresenter } from "../../../frontend/src/components/BookmarkButton";
import { BookmarkListPresenter } from "../../../frontend/src/components/BookmarkList";
import ProviderBadge from "../../../frontend/src/components/ProviderBadge";

import "./index.css";

function App() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [summary, setSummary] = useState<any>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [wasteFindings, setWasteFindings] = useState<any[]>([]);
  const [optimizationPlan, setOptimizationPlan] = useState<any>(null);

  // Sorting for File Relevance Table
  const [sortBy, setSortBy] = useState<"tokens_cost" | "relevance_score">("tokens_cost");
  const [order, setOrder] = useState<"asc" | "desc">("desc");

  // Loading / Action states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [isExportingPlan, setIsExportingPlan] = useState<boolean>(false);
  const [isRecomputingFindings, setIsRecomputingFindings] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Playback scrub time
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [playbackTime, setPlaybackTime] = useState<number>(0);

  // budget value for optimize plan
  const [optimizeBudget, setOptimizeBudget] = useState<number>(10000);
  const [compressWithLlm, setCompressWithLlm] = useState<boolean>(false);

  // Listen to messages from the extension host
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = event.data;
      if (!message) return;

      switch (message.type) {
        case "sessionChanged":
          setSessionId(message.sessionId);
          setSummary(null);
          setFiles([]);
          setEvents([]);
          setBookmarks([]);
          setWasteFindings([]);
          setOptimizationPlan(null);
          setErrorMsg(null);
          setIsLoading(true);
          break;

        case "sessionData":
          if (message.sessionId === sessionId || !sessionId) {
            setSessionId(message.sessionId);
            setSummary(message.summary);
            setFiles(message.files);
            setEvents(message.events);
            setBookmarks(message.bookmarks);
            setWasteFindings(message.wasteFindings);
            setIsLoading(false);
          }
          break;

        case "bookmarkAdded":
          setBookmarks((prev) => [...prev, message.bookmark]);
          break;

        case "bookmarkDeleted":
          setBookmarks((prev) => prev.filter((b) => b.id !== message.bookmarkId));
          break;

        case "optimizationResult":
          setOptimizationPlan(message.plan);
          setIsOptimizing(false);
          break;

        case "liveUpdate":
          if (message.sessionId === sessionId) {
            const data = message.event.data;
            if (message.event.type === "event") {
              setEvents((prev) => {
                // Ensure event is not already in the list
                if (prev.some((e) => e.id === data.id)) return prev;
                return [...prev, data].sort((a, b) => a.timestamp - b.timestamp);
              });
            } else if (message.event.type === "file_relevance") {
              setFiles((prev) => {
                if (prev.some((f) => f.id === data.id || f.file_path === data.file_path)) {
                  return prev.map((f) => f.file_path === data.file_path ? data : f);
                }
                return [...prev, data];
              });
            } else if (message.event.type === "session_ended") {
              if (summary) {
                setSummary({ ...summary, ended_at: data.ended_at, is_live: false });
              }
            }
          }
          break;

        case "liveBacklog":
          if (message.sessionId === sessionId) {
            setEvents(message.events);
            setFiles(message.fileRelevance);
          }
          break;

        case "apiError":
          setErrorMsg(`${message.action} failed: ${message.error}`);
          setIsLoading(false);
          setIsOptimizing(false);
          setIsExportingPlan(false);
          setIsRecomputingFindings(false);
          break;
      }
    };

    window.addEventListener("message", handleMessage);

    // Initial load request
    vscode.postMessage({ type: "fetchSessionData", sessionId: sessionId || "" });

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [sessionId]);

  // Request handlers to proxy to extension host
  const handleAddBookmark = (eventId: string, note: string): Promise<void> => {
    return new Promise((resolve) => {
      vscode.postMessage({ type: "addBookmark", sessionId, eventId, note });
      resolve();
    });
  };

  const handleDeleteBookmark = (bookmarkId: string): Promise<void> => {
    return new Promise((resolve) => {
      vscode.postMessage({ type: "deleteBookmark", bookmarkId });
      resolve();
    });
  };

  const handleRunOptimization = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    setIsOptimizing(true);
    setErrorMsg(null);
    vscode.postMessage({
      type: "runOptimization",
      sessionId,
      budget: optimizeBudget,
      compressWithLlm,
      confirm: true,
    });
  };

  const handleExportPlan = (): Promise<void> => {
    // VS Code handles local file saves natively or via panel message
    return new Promise((resolve) => {
      vscode.postMessage({
        type: "runOptimization",
        sessionId,
        budget: optimizeBudget,
        compressWithLlm,
        confirm: true, // will trigger API call
      });
      resolve();
    });
  };

  const handleRecomputeFindings = (): Promise<void> => {
    return new Promise((resolve) => {
      setIsRecomputingFindings(true);
      vscode.postMessage({ type: "fetchSessionData", sessionId });
      setTimeout(() => {
        setIsRecomputingFindings(false);
        resolve();
      }, 1000);
    });
  };

  const handleOpenFile = (filePath: string, line?: number) => {
    vscode.postMessage({ type: "openFile", filePath, line });
  };

  const handleSort = (column: "tokens_cost" | "relevance_score") => {
    if (sortBy === column) {
      setOrder(order === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setOrder("desc");
    }
  };

  // Sort files locally in the webview
  const sortedFiles = [...files].sort((a, b) => {
    const valA = a[sortBy];
    const valB = b[sortBy];
    if (valA === valB) return 0;
    const factor = order === "asc" ? 1 : -1;
    return valA > valB ? factor : -factor;
  });

  if (!sessionId) {
    return (
      <div className="flex h-screen items-center justify-center font-mono text-xs text-muted">
        Select a session from the explorer sidebar to view detailed telemetry.
      </div>
    );
  }

  if (isLoading && !summary) {
    return (
      <div className="flex h-screen items-center justify-center font-mono text-xs text-primary animate-pulse">
        Fetching session details...
      </div>
    );
  }

  const liveNode = summary && summary.is_live;
  const startedText = summary ? new Date(summary.started_at).toLocaleString() : "";
  const totalTokens = summary ? summary.total_tokens : 0;
  const wastedTokens = summary ? (summary.total_tokens * (summary.wasted_context_pct / 100)) : 0;

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col p-6">
      {/* Top Header Panel */}
      <header className="bg-card border border-border rounded-sm p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 shadow-sm select-none">
        <div>
          <div className="flex items-center space-x-3">
            {liveNode ? (
              <span className="flex items-center px-1.5 py-0.5 bg-success-bg text-success border border-success-border rounded-sm text-[10px] uppercase font-semibold font-mono tracking-wider animate-pulse">
                Live Trace
              </span>
            ) : (
              <span className="flex items-center px-1.5 py-0.5 bg-card-hover text-muted border border-border rounded-sm text-[10px] uppercase font-semibold font-mono tracking-wider">
                Finished
              </span>
            )}
            <h1 className="text-sm font-semibold tracking-tight text-foreground font-mono truncate max-w-sm" title={sessionId}>
              {sessionId}
            </h1>
            {summary && <ProviderBadge provider={summary.provider || "custom"} />}
          </div>
          <p className="text-[10px] text-muted font-mono mt-1">
            Started: {startedText}
          </p>
        </div>

        {errorMsg && (
          <div className="flex items-center space-x-2 text-danger bg-danger-bg border border-danger-border p-2 rounded-sm text-[10px] font-mono">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </header>

      {/* Tab Selectors */}
      <nav className="flex space-x-1 border-b border-border select-none mb-6">
        {[
          { id: "overview", label: "Overview" },
          { id: "timeline", label: "Timeline Trace" },
          { id: "files", label: "File Relevance" },
          { id: "optimize", label: "Optimization Plan" },
          { id: "findings", label: "Waste Findings" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`h-9 px-4 text-xs font-mono border-b-2 transition-colors duration-150 cursor-pointer ${
              activeTab === tab.id
                ? "border-primary text-primary font-medium"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Main Tab Content */}
      <main className="flex-1">
        {activeTab === "overview" && (
          <div className="space-y-6">
            <SummaryCards
              totalTokens={summary ? summary.total_tokens || (summary.total_tokens_in + summary.total_tokens_out) : 0}
              estimatedCostUsd={summary ? summary.estimated_cost_usd : 0}
              wastedContextPct={summary ? summary.wasted_context_pct : 0}
              totalTokensWasted={summary ? summary.total_tokens_wasted || wastedTokens : 0}
              fileCount={files.length}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <WasteScatterChart files={files} />
              </div>
              <div className="lg:col-span-1">
                <BookmarkListPresenter
                  bookmarks={bookmarks}
                  onJumpToEvent={(eventId) => {
                    setActiveTab("timeline");
                    // Highlight or scroll to event
                  }}
                  onDelete={handleDeleteBookmark}
                  isDeleting={false}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "timeline" && (
          <div className="space-y-6">
            <TimelineView
              sessionId={sessionId}
              events={events}
              bookmarks={bookmarks}
              renderBookmarkButton={(eventId, existingBookmark) => (
                <BookmarkButtonPresenter
                  existingBookmark={existingBookmark}
                  onSave={(note) => handleAddBookmark(eventId, note)}
                  onDelete={() => existingBookmark ? handleDeleteBookmark(existingBookmark.id) : Promise.resolve()}
                  isSaving={false}
                  isDeleting={false}
                />
              )}
            />
          </div>
        )}

        {activeTab === "files" && (
          <div className="space-y-6">
            <FileRelevanceTable
              files={sortedFiles}
              sortBy={sortBy}
              order={order}
              onSort={handleSort}
              onRowClick={handleOpenFile}
            />
            {/* Direct Open instructions */}
            <p className="text-[10px] text-muted font-mono leading-relaxed max-w-lg">
              💡 Files listed are tracked relative to the workspace path. Clicking a file name (if we implement file click) or opening in vscode resolves immediately.
            </p>
          </div>
        )}

        {activeTab === "optimize" && (
          <div className="space-y-6">
            <div className="bg-card border border-border rounded-sm p-5 shadow-sm">
              <h2 className="text-xs uppercase font-semibold text-muted tracking-wider mb-4 font-mono">
                Analyze & Propose Optimization
              </h2>
              <form onSubmit={handleRunOptimization} className="flex flex-wrap items-center gap-4 text-xs font-mono">
                <div className="flex flex-col space-y-1">
                  <label className="text-muted text-[10px] uppercase font-medium">Token Budget</label>
                  <input
                    type="number"
                    value={optimizeBudget}
                    onChange={(e) => setOptimizeBudget(parseInt(e.target.value) || 10000)}
                    className="h-8 w-32 bg-background border border-border px-3 rounded-sm text-foreground focus:outline-none focus:border-primary font-tnum"
                  />
                </div>
                
                <div className="flex items-center space-x-2 mt-4 select-none">
                  <input
                    type="checkbox"
                    id="compress-with-llm"
                    checked={compressWithLlm}
                    onChange={(e) => setCompressWithLlm(e.target.checked)}
                    className="w-4 h-4 rounded border-border bg-background focus:ring-primary focus:ring-2 accent-primary cursor-pointer"
                  />
                  <label htmlFor="compress-with-llm" className="text-muted font-medium cursor-pointer">
                    Compress with LLM (Anthropic API)
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isOptimizing}
                  className="h-8 px-4 bg-primary hover:bg-primary-hover border border-primary text-white rounded-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-4 active-press-scale"
                >
                  {isOptimizing ? "Generating Plan..." : "Generate Plan"}
                </button>
              </form>
            </div>

            {optimizationPlan && (
              <OptimizationPlanViewPresenter
                plan={optimizationPlan}
                onExport={handleExportPlan}
                isExporting={isExportingPlan}
              />
            )}
          </div>
        )}

        {activeTab === "findings" && (
          <div className="space-y-6">
            <WasteFindingsListPresenter
              findings={wasteFindings}
              onJumpToEvent={(eventId) => {
                setActiveTab("timeline");
              }}
              onRecompute={handleRecomputeFindings}
              isRecomputing={isRecomputingFindings}
            />
          </div>
        )}
      </main>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

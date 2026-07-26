import { useSearchParams, Link } from "react-router-dom";
import { useCompareSessionsQuery, useSessions } from "../api/hooks";
import SessionCompareCard from "../components/SessionCompareCard";
import CrossProviderCompareBanner from "../components/CrossProviderCompareBanner";
import { formatCurrency, formatTokens } from "../lib/utils";
import { ChevronLeft, ArrowUp, ArrowDown, HelpCircle, Activity } from "lucide-react";
import { useState } from "react";

export default function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const idsParam = searchParams.get("ids") || "";
  const initialIds = idsParam.split(",").filter(Boolean);

  const [session1Id, setSession1Id] = useState(initialIds[0] || "");
  const [session2Id, setSession2Id] = useState(initialIds[1] || "");

  // Fetch all sessions to populate picker dropdowns
  const { data: allSessions, isLoading: isListLoading } = useSessions(100, 0);

  // Compare sessions query
  const compareQueryIds = initialIds.length === 2 ? initialIds : [];
  const { data: compareData, isLoading: isCompareLoading, error } = useCompareSessionsQuery(compareQueryIds);

  const handleCompareClick = () => {
    if (session1Id && session2Id) {
      setSearchParams({ ids: `${session1Id},${session2Id}` });
    }
  };

  const hasCompareData = compareData && compareData.sessions && compareData.sessions.length === 2;

  // Helpers to get arrow/color classes for comparison deltas
  const renderDelta = (val: number, isPct: boolean = false, isCurrency: boolean = false) => {
    if (val === 0) {
      return (
        <span className="inline-flex items-center text-muted font-medium">
          No difference
        </span>
      );
    }

    const formattedVal = isPct
      ? `${Math.abs(val).toFixed(1)}%`
      : isCurrency
      ? formatCurrency(Math.abs(val))
      : formatTokens(Math.abs(val));

    const direction = val > 0 ? "higher" : "lower";
    const colorClass = val > 0 ? "text-danger bg-danger-bg border-danger-border" : "text-success bg-success-bg border-success-border";
    const Icon = val > 0 ? ArrowUp : ArrowDown;

    return (
      <span className={`inline-flex items-center h-5 px-1.5 rounded-sm border text-[10px] font-medium font-tnum ${colorClass}`}>
        <Icon className="w-3.5 h-3.5 mr-0.5 shrink-0" />
        {formattedVal} {direction}
      </span>
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 font-mono text-xs select-none">
      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center space-x-3 min-w-0">
          <Link
            to="/"
            className="p-1 rounded-sm hover:bg-card-hover border border-border text-muted hover:text-foreground transition-colors shrink-0 active-press-scale interactive-hover-transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div>
            <span className="text-[10px] text-muted uppercase tracking-wider block">
              Analytics Tools
            </span>
            <h1 className="text-lg font-medium text-foreground">
              COMPARE_SESSIONS
            </h1>
          </div>
        </div>
      </div>

      {/* Session Picker dropdowns */}
      <div className="bg-card border border-border rounded-sm p-5 space-y-4 shadow-sm">
        <div className="pb-3 border-b border-border">
          <span className="text-[10px] uppercase font-medium text-muted tracking-wider">
            Select Sessions to Compare
          </span>
        </div>
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 space-y-1">
            <label className="text-[9px] text-muted block uppercase font-medium">Session 1</label>
            <select
              value={session1Id}
              onChange={(e) => setSession1Id(e.target.value)}
              className="w-full bg-background border border-border rounded-sm px-3 h-9 focus:outline-none focus:border-border-high text-foreground font-mono transition-colors"
              disabled={isListLoading}
            >
              <option value="">Select session...</option>
              {allSessions?.map((s) => (
                <option key={s.session_id} value={s.session_id}>
                  {s.session_id.substring(0, 16)}... ({s.is_live ? "Live" : "Finished"} • {formatTokens(s.total_tokens_in + s.total_tokens_out)} tokens)
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1">
            <label className="text-[9px] text-muted block uppercase font-medium">Session 2</label>
            <select
              value={session2Id}
              onChange={(e) => setSession2Id(e.target.value)}
              className="w-full bg-background border border-border rounded-sm px-3 h-9 focus:outline-none focus:border-border-high text-foreground font-mono transition-colors"
              disabled={isListLoading}
            >
              <option value="">Select session...</option>
              {allSessions?.map((s) => (
                <option key={s.session_id} value={s.session_id}>
                  {s.session_id.substring(0, 16)}... ({s.is_live ? "Live" : "Finished"} • {formatTokens(s.total_tokens_in + s.total_tokens_out)} tokens)
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleCompareClick}
            disabled={!session1Id || !session2Id || session1Id === session2Id}
            className="w-full md:w-auto h-9 px-4 rounded-sm bg-primary hover:bg-primary-hover text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active-press-scale interactive-hover-transition"
          >
            Compare
          </button>
        </div>
        {session1Id && session2Id && session1Id === session2Id && (
          <p className="text-danger text-[10px] font-medium">Please select two different sessions.</p>
        )}
      </div>

      {isCompareLoading && (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-card border border-border h-48 rounded-sm" />
            <div className="bg-card border border-border h-48 rounded-sm" />
          </div>
          <div className="bg-card border border-border h-24 rounded-sm" />
          <div className="bg-card border border-border h-48 rounded-sm" />
        </div>
      )}

      {error && !isCompareLoading && (
        <div className="bg-danger-bg border border-danger-border text-danger rounded-sm p-5 flex flex-col items-center justify-center space-y-2 shadow-sm">
          <HelpCircle className="w-8 h-8 text-danger" />
          <span className="font-semibold uppercase tracking-wider">Comparison Failed</span>
          <p className="text-foreground/80">{error.message}</p>
        </div>
      )}

      {initialIds.length < 2 && !isCompareLoading && !error && (
        <div className="border border-dashed border-border rounded-sm p-12 bg-card/30 flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
          <Activity className="w-10 h-10 text-muted" />
          <div className="space-y-1">
            <h3 className="font-semibold text-foreground text-sm uppercase">Select exactly 2 sessions</h3>
            <p className="text-muted text-[10px]">
              Select two sessions from the dropdowns above or use checkboxes on the Session List page to compare.
            </p>
          </div>
        </div>
      )}

      {initialIds.length === 2 && hasCompareData && !isCompareLoading && !error && (
        <div className="space-y-6">
          {compareData.sessions[0].provider !== compareData.sessions[1].provider && (
            <CrossProviderCompareBanner
              provider1={compareData.sessions[0].provider}
              provider2={compareData.sessions[1].provider}
              model1={compareData.sessions[0].model}
              model2={compareData.sessions[1].model}
            />
          )}

          {/* Side by side cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SessionCompareCard session={compareData.sessions[0]} title="Session 1 (Primary)" />
            <SessionCompareCard session={compareData.sessions[1]} title="Session 2 (Secondary)" />
          </div>

          {/* Deltas panel */}
          <div className="bg-card border border-border rounded-sm p-5 shadow-sm">
            <div className="pb-3 border-b border-border mb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
              <span className="text-[10px] uppercase font-medium text-muted tracking-wider">
                Session Comparison Deltas (Primary vs Secondary)
              </span>
              {compareData.sessions[0].provider !== compareData.sessions[1].provider && (
                <span className="text-[9px] text-warning font-mono italic md:text-right select-none uppercase">
                  * Cost difference reflects both usage and per-token pricing differences between providers
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col justify-between p-4 rounded-sm border border-border bg-card/45">
                <span className="text-[10px] text-muted uppercase font-medium">Tokens Difference</span>
                <div className="mt-2.5">{renderDelta(compareData.deltas.tokens_diff, false, false)}</div>
              </div>

              <div className="flex flex-col justify-between p-4 rounded-sm border border-border bg-card/45">
                <span className="text-[10px] text-muted uppercase font-medium">Cost Difference</span>
                <div className="mt-2.5">{renderDelta(compareData.deltas.cost_diff_usd, false, true)}</div>
              </div>

              <div className="flex flex-col justify-between p-4 rounded-sm border border-border bg-card/45">
                <span className="text-[10px] text-muted uppercase font-medium">Wasted Context Diff</span>
                <div className="mt-2.5">{renderDelta(compareData.deltas.wasted_pct_diff, true, false)}</div>
              </div>
            </div>
          </div>

          {/* File Overlap */}
          <div className="bg-card border border-border rounded-sm p-5 shadow-sm">
            <div className="pb-3 border-b border-border mb-4">
              <span className="text-[10px] uppercase font-medium text-muted tracking-wider">
                File Overlap Breakdown
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Shared files */}
              <div className="flex flex-col space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-border/30">
                  <span className="font-medium text-primary">Shared Files</span>
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] bg-primary-muted border border-primary/10 text-primary font-mono font-medium font-tnum">
                    {compareData.file_overlap.shared_files.length}
                  </span>
                </div>
                <div className="max-h-[250px] overflow-y-auto divide-y divide-border/20 space-y-1">
                  {compareData.file_overlap.shared_files.length === 0 ? (
                    <span className="text-muted text-[10px] italic">No shared files.</span>
                  ) : (
                    compareData.file_overlap.shared_files.map((file) => (
                      <div key={file} className="text-foreground/90 font-mono text-[11px] truncate py-1 hover:text-primary transition-colors cursor-default" title={file}>
                        {file}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Only in first */}
              <div className="flex flex-col space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-border/30">
                  <span className="font-medium text-warning">Only in First Session</span>
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] bg-warning-bg border border-warning-border text-warning font-mono font-medium font-tnum">
                    {compareData.file_overlap.only_in_first.length}
                  </span>
                </div>
                <div className="max-h-[250px] overflow-y-auto divide-y divide-border/20 space-y-1">
                  {compareData.file_overlap.only_in_first.length === 0 ? (
                    <span className="text-muted text-[10px] italic">None unique.</span>
                  ) : (
                    compareData.file_overlap.only_in_first.map((file) => (
                      <div key={file} className="text-foreground/90 font-mono text-[11px] truncate py-1 hover:text-warning transition-colors cursor-default" title={file}>
                        {file}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Only in second */}
              <div className="flex flex-col space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-border/30">
                  <span className="font-medium text-success">Only in Second Session</span>
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] bg-success-bg border border-success-border text-success font-mono font-medium font-tnum">
                    {compareData.file_overlap.only_in_second.length}
                  </span>
                </div>
                <div className="max-h-[250px] overflow-y-auto divide-y divide-border/20 space-y-1">
                  {compareData.file_overlap.only_in_second.length === 0 ? (
                    <span className="text-muted text-[10px] italic">None unique.</span>
                  ) : (
                    compareData.file_overlap.only_in_second.map((file) => (
                      <div key={file} className="text-foreground/90 font-mono text-[11px] truncate py-1 hover:text-success transition-colors cursor-default" title={file}>
                        {file}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


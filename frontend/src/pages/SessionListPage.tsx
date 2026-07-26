import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSessions } from "../api/hooks";
import SessionTable from "../components/SessionTable";
import ProviderFilterDropdown from "../components/ProviderFilterDropdown";
import { ApiError } from "../api/client";
import { AlertCircle, RotateCcw, Activity, Terminal, Copy, Check } from "lucide-react";
import { formatCurrency, formatTokens } from "../lib/utils";

function OnboardingPanel() {
  const [activeTab, setActiveTab] = useState<"typescript" | "python">("typescript");
  const [copiedInstall, setCopiedInstall] = useState(false);
  const [copiedSetup, setCopiedSetup] = useState(false);

  const tsCode = `npm install @agentxray/sdk-ts`;
  const tsSetup = `import { traceSession } from "@agentxray/sdk-ts";

await traceSession("my-agent-session", async () => {
  // Run your agent tasks
});`;

  const pyCode = `pip install agentxray-sdk`;
  const pySetup = `from agentxray import trace_session

with trace_session("my-agent-session"):
    # Run your agent tasks`;

  const copyText = (text: string, type: "install" | "setup") => {
    navigator.clipboard.writeText(text);
    if (type === "install") {
      setCopiedInstall(true);
      setTimeout(() => setCopiedInstall(false), 2000);
    } else {
      setCopiedSetup(true);
      setTimeout(() => setCopiedSetup(false), 2000);
    }
  };

  return (
    <div className="max-w-xl mx-auto bg-glass shadow-glow border border-border/80 rounded-sm p-8 space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 bg-primary-muted text-primary rounded-full flex items-center justify-center mx-auto shadow-sm">
          <Terminal className="w-6 h-6" />
        </div>
        <h2 className="text-sm font-display font-semibold text-foreground tracking-tight">
          Initialize AgentXray SDK
        </h2>
        <p className="text-[11px] text-muted max-w-sm mx-auto leading-relaxed">
          Embed telemetry inside your agent loop to start detecting context waste, computing token relevancy, and saving costs.
        </p>
      </div>

      <div className="flex border-b border-border text-xs font-mono select-none">
        <button
          onClick={() => { setActiveTab("typescript"); setCopiedInstall(false); setCopiedSetup(false); }}
          className={`h-8 px-4 cursor-pointer border-b-2 -mb-[2px] transition-colors duration-150 ${
            activeTab === "typescript" ? "border-primary text-primary font-medium" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          TypeScript
        </button>
        <button
          onClick={() => { setActiveTab("python"); setCopiedInstall(false); setCopiedSetup(false); }}
          className={`h-8 px-4 cursor-pointer border-b-2 -mb-[2px] transition-colors duration-150 ${
            activeTab === "python" ? "border-primary text-primary font-medium" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          Python
        </button>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-medium font-mono">1. Install Package</span>
          <div className="flex items-center justify-between bg-card-hover border border-border px-3 py-2 rounded-sm text-xs font-mono font-tnum text-foreground/90">
            <code>{activeTab === "typescript" ? tsCode : pyCode}</code>
            <button
              onClick={() => copyText(activeTab === "typescript" ? tsCode : pyCode, "install")}
              className="text-muted hover:text-foreground cursor-pointer transition-colors p-1"
            >
              {copiedInstall ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[10px] uppercase tracking-wider text-muted font-medium font-mono">2. Wrap Workflow</span>
          <div className="relative bg-card-hover border border-border p-3.5 rounded-sm text-[11px] font-mono text-foreground/95 overflow-x-auto leading-relaxed">
            <pre>{activeTab === "typescript" ? tsSetup : pySetup}</pre>
            <button
              onClick={() => copyText(activeTab === "typescript" ? tsSetup : pySetup, "setup")}
              className="absolute top-3.5 right-3.5 text-muted hover:text-foreground cursor-pointer transition-colors p-1"
            >
              {copiedSetup ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SessionListPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const providerFilter = searchParams.get("provider") || "";

  const setProviderFilter = (val: string) => {
    setSearchParams((prev) => {
      if (val) {
        prev.set("provider", val);
      } else {
        prev.delete("provider");
      }
      return prev;
    });
    setSelectedSessionIds([]);
  };

  const { data: sessions, isLoading, error, refetch } = useSessions(50, 0, providerFilter || undefined);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);

  const handleToggleSelectSession = (id: string) => {
    setSelectedSessionIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 2
        ? [...prev, id]
        : prev
    );
  };

  // Sum up ROI metrics
  const totalTokensWasted = sessions
    ? sessions.reduce((acc, s) => acc + (s.total_tokens_in + s.total_tokens_out) * (s.wasted_context_pct / 100), 0)
    : 0;
  const totalWastedCost = sessions
    ? sessions.reduce((acc, s) => acc + (s.estimated_cost_usd * (s.wasted_context_pct / 100)), 0)
    : 0;
  const avgEfficiency = sessions && sessions.length > 0
    ? 100 - (sessions.reduce((acc, s) => acc + s.wasted_context_pct, 0) / sessions.length)
    : 100;
  const sessionCount = sessions ? sessions.length : 0;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Title block */}
      <div className="flex items-center justify-between border-b border-border pb-4 select-none">
        <div>
          <h1 className="text-md font-display font-semibold tracking-tight text-foreground">
            Session Analytics
          </h1>
          <p className="text-[11px] text-muted mt-1 leading-relaxed">
            Logs and wasted context analysis for local coding agent sessions.
          </p>
        </div>
        
        <div className="flex items-center space-x-2">
          {selectedSessionIds.length > 0 && (
            <span className="text-[10px] text-muted font-mono mr-2 select-none">
              {selectedSessionIds.length === 1 ? "select 1 more to compare" : "ready to compare"}
            </span>
          )}
          <button
            onClick={() => navigate(`/compare?ids=${selectedSessionIds.join(",")}`)}
            disabled={selectedSessionIds.length !== 2}
            className="h-8 px-3 rounded-sm bg-primary disabled:bg-card disabled:text-muted disabled:border-border hover:bg-primary-hover border border-transparent text-xs font-mono text-white flex items-center space-x-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Compare ({selectedSessionIds.length}/2)</span>
          </button>

          <ProviderFilterDropdown
            value={providerFilter}
            onChange={setProviderFilter}
          />
          
          <button
            onClick={() => refetch()}
            className="h-8 px-3 rounded-sm bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground flex items-center space-x-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Sticky Value ROI Banner */}
      {!isLoading && !error && sessions && sessions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
          <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-4 flex flex-col justify-between select-none">
            <span className="text-[10px] uppercase font-mono tracking-wider text-muted">
              Estimated Waste Cost
            </span>
            <div className="flex items-baseline space-x-1.5 mt-2">
              <span className="text-lg font-display font-bold text-danger leading-none">
                {formatCurrency(totalWastedCost)}
              </span>
              <span className="text-[10px] text-muted font-mono uppercase">
                USD
              </span>
            </div>
            <p className="text-[9px] text-muted font-mono leading-relaxed mt-1">
              Direct dollar savings potential by pruning redundant context.
            </p>
          </div>

          <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-4 flex flex-col justify-between select-none">
            <span className="text-[10px] uppercase font-mono tracking-wider text-muted">
              Context Efficiency Rate
            </span>
            <div className="flex items-baseline space-x-1.5 mt-2">
              <span className={`text-lg font-display font-bold leading-none ${
                avgEfficiency >= 80 ? "text-success" : avgEfficiency >= 50 ? "text-warning" : "text-danger"
              }`}>
                {avgEfficiency.toFixed(1)}%
              </span>
            </div>
            <p className="text-[9px] text-muted font-mono leading-relaxed mt-1">
              Average proportion of relevant tokens utilized across {sessionCount} runs.
            </p>
          </div>

          <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-4 flex flex-col justify-between select-none">
            <span className="text-[10px] uppercase font-mono tracking-wider text-muted">
              Total Waste Blocked
            </span>
            <div className="flex items-baseline space-x-1.5 mt-2">
              <span className="text-lg font-display font-bold text-primary leading-none">
                {formatTokens(Math.round(totalTokensWasted))}
              </span>
              <span className="text-[10px] text-muted font-mono uppercase">
                Tokens
              </span>
            </div>
            <p className="text-[9px] text-muted font-mono leading-relaxed mt-1">
              Total context tokens identified as completely redundant.
            </p>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="w-full border border-border rounded-sm bg-card animate-pulse font-mono text-xs shadow-sm">
          <div className="h-9 border-b border-border bg-card-hover/30" />
          <div className="divide-y divide-border">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-10 flex items-center px-4 justify-between">
                <div className="h-3 bg-border rounded w-1/4" />
                <div className="h-3 bg-border rounded w-1/6" />
                <div className="h-3 bg-border rounded w-1/12" />
                <div className="h-3 bg-border rounded w-1/12" />
                <div className="h-3 bg-border rounded w-1/12" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="bg-danger-bg border border-danger/30 rounded-sm p-4 flex flex-col items-center justify-center space-y-3 font-mono text-xs text-danger">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4" />
            <span className="font-bold">Error loading sessions</span>
          </div>
          <p className="text-foreground/80 text-center">
            {error instanceof ApiError ? error.detail : error.message}
          </p>
          <button
            onClick={() => refetch()}
            className="px-3 py-1.5 rounded bg-danger text-white hover:bg-red-600 transition-colors"
          >
            Retry Fetch
          </button>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && (!sessions || sessions.length === 0) && (
        <OnboardingPanel />
      )}

      {/* Content List */}
      {!isLoading && !error && sessions && sessions.length > 0 && (
        <SessionTable
          sessions={sessions}
          onSelectSession={(id) => navigate(`/sessions/${id}`)}
          selectedSessionIds={selectedSessionIds}
          onToggleSelectSession={handleToggleSelectSession}
        />
      )}
    </div>
  );
}



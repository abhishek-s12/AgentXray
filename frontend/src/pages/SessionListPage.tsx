import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSessions } from "../api/hooks";
import SessionTable from "../components/SessionTable";
import ProviderFilterDropdown from "../components/ProviderFilterDropdown";
import { ApiError } from "../api/client";
import { AlertCircle, RotateCcw, FolderOpen, Activity } from "lucide-react";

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

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Title block */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground font-mono">
            AGENT_SESSIONS
          </h1>
          <p className="text-xs text-muted mt-1">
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
            className="h-8 px-3 rounded bg-primary disabled:bg-card disabled:text-muted disabled:border-border hover:bg-primary-hover border border-transparent text-xs font-mono text-white flex items-center space-x-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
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
            className="h-8 px-3 rounded bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground flex items-center space-x-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="w-full border border-border rounded-lg bg-card animate-pulse font-mono text-xs">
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
        <div className="bg-danger-bg border border-danger/30 rounded-lg p-4 flex flex-col items-center justify-center space-y-3 font-mono text-xs text-danger">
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
        <div className="border border-dashed border-border rounded-lg p-12 bg-card/30 flex flex-col items-center justify-center space-y-4 text-center max-w-md mx-auto">
          <div className="w-10 h-10 rounded-full bg-accent flex items-center justify-center text-muted">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-mono text-sm font-semibold text-foreground">
              No sessions tracked yet
            </h3>
            <p className="text-xs text-muted">
              Run a session with the AgentXray SDK to see telemetry and wasted context metrics here.
            </p>
          </div>
        </div>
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



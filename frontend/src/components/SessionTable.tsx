import type { SessionSummary } from "../api/types";
import { formatCurrency, formatRelativeTime, formatTokens } from "../lib/utils";
import LiveIndicator from "./LiveIndicator";
import ProviderBadge from "./ProviderBadge";

interface SessionTableProps {
  sessions: SessionSummary[];
  onSelectSession: (sessionId: string) => void;
  selectedSessionIds?: string[];
  onToggleSelectSession?: (sessionId: string) => void;
}

export default function SessionTable({
  sessions,
  onSelectSession,
  selectedSessionIds = [],
  onToggleSelectSession = () => {},
}: SessionTableProps) {
  const getBadgeColors = (pct: number) => {
    if (pct >= 40) {
      return "bg-danger-bg text-danger border-danger-border";
    }
    if (pct >= 15) {
      return "bg-warning-bg text-warning border-warning-border";
    }
    return "bg-success-bg text-success border-success-border";
  };

  // Sort live sessions first, then by started_at DESC
  const sortedSessions = [...sessions].sort((a, b) => {
    if (a.is_live && !b.is_live) return -1;
    if (!a.is_live && b.is_live) return 1;
    return b.started_at - a.started_at;
  });

  return (
    <div className="w-full overflow-x-auto border border-border rounded-sm bg-card shadow-sm">
      <table className="w-full text-left border-collapse font-mono text-xs">
        <thead>
          <tr className="border-b border-border bg-card/50 text-muted/80 h-10 select-none text-[10px] uppercase tracking-wider">
            <th className="px-4 py-2.5 text-center w-12 font-medium">Select</th>
            <th className="px-4 py-2.5 font-medium">Session ID</th>
            <th className="px-4 py-2.5 font-medium">Provider</th>
            <th className="px-4 py-2.5 font-medium">Started At</th>
            <th className="px-4 py-2.5 font-medium">Duration</th>
            <th className="px-4 py-2.5 text-right font-medium">Total Tokens</th>
            <th className="px-4 py-2.5 text-right font-medium">Files</th>
            <th className="px-4 py-2.5 text-center font-medium">Wasted Context</th>
            <th className="px-4 py-2.5 text-right font-medium">Est. Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sortedSessions.map((session) => {
            const totalTokens = session.total_tokens_in + session.total_tokens_out;
            const durationContent = session.ended_at
              ? `${Math.round((session.ended_at - session.started_at) / 1000)}s`
              : session.is_live
                ? <LiveIndicator status="open" size="sm" />
                : "Active";

            const isChecked = selectedSessionIds.includes(session.session_id);
            const isMaxReached = selectedSessionIds.length >= 2;
            const isDisabled = isMaxReached && !isChecked;

            return (
              <tr
                key={session.session_id}
                onClick={() => onSelectSession(session.session_id)}
                className="hover:bg-card-hover/60 transition-colors cursor-pointer h-12 group interactive-hover-transition active-press-scale"
              >
                <td className="px-4 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelectSession(session.session_id)}
                    disabled={isDisabled}
                    className="cursor-pointer h-3.5 w-3.5 border-border rounded-sm bg-background focus:ring-primary text-primary accent-primary"
                    title={isDisabled ? "Select exactly 2 sessions to compare" : "Select session for comparison"}
                  />
                </td>
                <td className="px-4 py-2 font-medium text-foreground group-hover:text-primary transition-colors max-w-[200px] truncate">
                  {session.session_id}
                </td>
                <td className="px-4 py-2">
                  <ProviderBadge provider={session.provider} />
                </td>
                <td className="px-4 py-2 text-muted font-tnum">
                  {formatRelativeTime(session.started_at)}
                </td>
                <td className="px-4 py-2 text-muted font-tnum">
                  {durationContent}
                </td>
                <td className="px-4 py-2 text-right text-foreground/90 font-tnum">
                  {formatTokens(totalTokens)}
                </td>
                <td className="px-4 py-2 text-right text-foreground/90 font-tnum">
                  {session.file_count}
                </td>
                <td className="px-4 py-2 text-center">
                  {session.is_live && totalTokens === 0 ? (
                    <div className="inline-flex items-center space-x-1.5 justify-center">
                      <LiveIndicator status="open" size="sm" />
                      <span className="text-[10px] text-muted font-medium leading-none font-mono">(Just started)</span>
                    </div>
                  ) : (
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-sm border text-[10px] font-medium font-tnum ${getBadgeColors(session.wasted_context_pct)}`}>
                      {session.wasted_context_pct.toFixed(1)}%
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 text-right text-foreground/90 font-mono font-medium font-tnum">
                  {formatCurrency(session.estimated_cost_usd)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


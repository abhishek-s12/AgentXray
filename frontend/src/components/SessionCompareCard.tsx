import type { SessionComparisonStats } from "../api/types";
import { formatCurrency, formatTokens, formatDuration } from "../lib/utils";
import ProviderBadge from "./ProviderBadge";

interface SessionCompareCardProps {
  session: SessionComparisonStats;
  title: string;
}

export default function SessionCompareCard({ session, title }: SessionCompareCardProps) {
  const getWastedColor = (pct: number) => {
    if (pct >= 40) return "text-danger";
    if (pct >= 15) return "text-warning";
    return "text-success";
  };

  return (
    <div className="bg-card border border-border rounded-lg p-5 flex flex-col space-y-4 font-mono text-xs select-none">
      <div className="border-b border-border/50 pb-2 flex justify-between items-start">
        <div className="truncate pr-2">
          <span className="text-[10px] uppercase font-bold text-primary tracking-wider block">
            {title}
          </span>
          <h3 className="text-sm font-semibold text-foreground truncate mt-0.5" title={session.session_id}>
            {session.session_id}
          </h3>
        </div>
        <ProviderBadge provider={session.provider} model={session.model} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Total Tokens */}
        <div className="flex flex-col">
          <span className="text-[10px] text-muted uppercase font-medium">Total Tokens</span>
          <span className="text-base font-bold text-foreground mt-0.5">
            {formatTokens(session.total_tokens)}
          </span>
        </div>

        {/* Est Cost */}
        <div className="flex flex-col">
          <span className="text-[10px] text-muted uppercase font-medium">Estimated Cost</span>
          <span className="text-base font-bold text-foreground mt-0.5">
            {formatCurrency(session.estimated_cost_usd)}
          </span>
        </div>

        {/* Wasted Context */}
        <div className="flex flex-col">
          <span className="text-[10px] text-muted uppercase font-medium">Wasted Context</span>
          <span className={`text-base font-bold mt-0.5 ${getWastedColor(session.wasted_context_pct)}`}>
            {session.wasted_context_pct.toFixed(1)}%
          </span>
        </div>

        {/* Files Read */}
        <div className="flex flex-col">
          <span className="text-[10px] text-muted uppercase font-medium">Files Read</span>
          <span className="text-base font-bold text-foreground mt-0.5">
            {session.file_count}
          </span>
        </div>
      </div>

      {/* Duration */}
      <div className="border-t border-border/30 pt-3 flex justify-between items-center">
        <span className="text-[10px] text-muted uppercase font-medium">Session Duration</span>
        <span className="text-sm font-bold text-foreground">
          {formatDuration(session.duration_ms)}
        </span>
      </div>
    </div>
  );
}


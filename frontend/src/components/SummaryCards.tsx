import { formatCurrency, formatTokens } from "../lib/utils";

interface SummaryCardsProps {
  totalTokens: number;
  estimatedCostUsd: number;
  wastedContextPct: number;
  totalTokensWasted: number;
  fileCount: number;
}

export default function SummaryCards({
  totalTokens,
  estimatedCostUsd,
  wastedContextPct,
  totalTokensWasted,
  fileCount,
}: SummaryCardsProps) {

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      {/* Total Tokens */}
      <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between interactive-hover-transition hover:border-border-high">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Total Tokens
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-foreground font-mono font-tnum">
            {formatTokens(totalTokens)}
          </span>
          <span className="text-[10px] font-mono text-muted uppercase">In + Out</span>
        </div>
      </div>

      {/* Estimated Cost */}
      <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between interactive-hover-transition hover:border-border-high">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Estimated Cost
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-primary font-mono font-tnum">
            {formatCurrency(estimatedCostUsd)}
          </span>
          <span className="text-[10px] font-mono text-muted uppercase">USD</span>
        </div>
      </div>

      {/* Wasted Context % */}
      <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between interactive-hover-transition hover:border-border-high">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Wasted Context
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className={`text-2xl font-semibold tracking-tight font-mono font-tnum ${wastedContextPct >= 40 ? 'text-danger' : wastedContextPct >= 15 ? 'text-warning' : 'text-success'}`}>
            {wastedContextPct.toFixed(1)}%
          </span>
          <span className="text-[10px] font-mono text-muted font-tnum uppercase">
            {formatTokens(totalTokensWasted)} wasted
          </span>
        </div>
      </div>

      {/* File Count */}
      <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between interactive-hover-transition hover:border-border-high">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Files Read
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-foreground font-mono font-tnum">
            {fileCount}
          </span>
          <span className="text-[10px] font-mono text-muted uppercase">Total Files</span>
        </div>
      </div>
    </div>
  );
}


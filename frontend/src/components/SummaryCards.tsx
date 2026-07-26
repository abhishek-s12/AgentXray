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
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 select-none">
      {/* Total Tokens */}
      <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-5 flex flex-col justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Total Tokens
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-xl font-display font-bold tracking-tight text-foreground font-tnum">
            {formatTokens(totalTokens)}
          </span>
          <span className="text-[9px] font-mono text-muted uppercase">In + Out</span>
        </div>
        <p className="text-[9px] text-muted font-mono mt-2 pt-2 border-t border-border/40">
          Cumulative window load size.
        </p>
      </div>

      {/* Estimated Cost */}
      <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-5 flex flex-col justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Estimated Cost
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-xl font-display font-bold tracking-tight text-primary font-tnum">
            {formatCurrency(estimatedCostUsd)}
          </span>
          <span className="text-[9px] font-mono text-muted uppercase">USD</span>
        </div>
        <p className="text-[9px] text-muted font-mono mt-2 pt-2 border-t border-border/40">
          {estimatedCostUsd > 0.5 ? "🔴 High-cost run" : "🟢 Low-cost run"}
        </p>
      </div>

      {/* Wasted Context % */}
      <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-5 flex flex-col justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Wasted Context
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className={`text-xl font-display font-bold tracking-tight font-tnum ${wastedContextPct >= 40 ? 'text-danger' : wastedContextPct >= 15 ? 'text-warning' : 'text-success'}`}>
            {wastedContextPct.toFixed(1)}%
          </span>
          <span className="text-[9px] font-mono text-muted font-tnum uppercase">
            {formatTokens(totalTokensWasted)} wasted
          </span>
        </div>
        <p className="text-[9px] text-muted font-mono mt-2 pt-2 border-t border-border/40">
          {wastedContextPct >= 40 ? "⚠️ Pruning highly recommended" : "🎉 Excellent efficiency"}
        </p>
      </div>

      {/* File Count */}
      <div className="bg-glass shadow-glow shadow-glow-hover rounded-sm p-5 flex flex-col justify-between">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Files Read
        </span>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-xl font-display font-bold tracking-tight text-foreground font-tnum">
            {fileCount}
          </span>
          <span className="text-[9px] font-mono text-muted uppercase">Total Files</span>
        </div>
        <p className="text-[9px] text-muted font-mono mt-2 pt-2 border-t border-border/40">
          Context source file assets.
        </p>
      </div>
    </div>
  );
}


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
      <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Total Tokens
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-foreground font-mono">
            {formatTokens(totalTokens)}
          </span>
          <span className="text-xs text-muted">In + Out</span>
        </div>
      </div>

      {/* Estimated Cost */}
      <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Estimated Cost
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-foreground font-mono text-primary">
            {formatCurrency(estimatedCostUsd)}
          </span>
          <span className="text-xs text-muted">USD</span>
        </div>
      </div>

      {/* Wasted Context % */}
      <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Wasted Context
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <span className={`text-2xl font-semibold tracking-tight font-mono ${wastedContextPct >= 40 ? 'text-danger' : wastedContextPct >= 15 ? 'text-warning' : 'text-success'}`}>
            {wastedContextPct.toFixed(1)}%
          </span>
          <span className="text-xs text-muted font-mono">
            {formatTokens(totalTokensWasted)} wasted
          </span>
        </div>
      </div>

      {/* File Count */}
      <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Files Read
        </span>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-2xl font-semibold tracking-tight text-foreground font-mono">
            {fileCount}
          </span>
          <span className="text-xs text-muted">Total Files</span>
        </div>
      </div>
    </div>
  );
}


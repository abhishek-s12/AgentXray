import { formatTokens } from "../lib/utils";

interface CumulativeStatsReadoutProps {
  tokensIn: number;
  tokensOut: number;
  wastedPct: number;
}

export default function CumulativeStatsReadout({
  tokensIn,
  tokensOut,
  wastedPct,
}: CumulativeStatsReadoutProps) {
  const getWastedColor = (pct: number) => {
    if (pct >= 40) return "text-danger";
    if (pct >= 15) return "text-warning";
    return "text-success";
  };

  return (
    <div className="bg-card border border-border rounded-lg p-3 grid grid-cols-3 gap-4 text-xs font-mono select-none">
      {/* Cumulative Tokens In */}
      <div className="flex flex-col justify-center">
        <span className="text-[10px] uppercase font-semibold text-muted tracking-wider">
          Cumulative Tokens In
        </span>
        <span className="text-sm font-bold text-foreground mt-0.5">
          {formatTokens(tokensIn)}
        </span>
      </div>

      {/* Cumulative Tokens Out */}
      <div className="flex flex-col justify-center">
        <span className="text-[10px] uppercase font-semibold text-muted tracking-wider">
          Cumulative Tokens Out
        </span>
        <span className="text-sm font-bold text-foreground mt-0.5">
          {formatTokens(tokensOut)}
        </span>
      </div>

      {/* Cumulative Wasted Context % */}
      <div className="flex flex-col justify-center">
        <span className="text-[10px] uppercase font-semibold text-muted tracking-wider">
          Cumulative Wasted
        </span>
        <span className={`text-sm font-bold mt-0.5 ${getWastedColor(wastedPct)}`}>
          {wastedPct.toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

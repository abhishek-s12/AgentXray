import type { ContextGraphResponse } from "../api/types";
import { formatTokens, formatDuration } from "../lib/utils";

interface ContextTypeBreakdownTableProps {
  graphData?: ContextGraphResponse;
}

export default function ContextTypeBreakdownTable({ graphData }: ContextTypeBreakdownTableProps) {
  const rows = graphData?.by_type || [];

  if (rows.length === 0) {
    return (
      <div className="bg-card border border-border rounded-lg p-8 text-center font-mono text-xs text-muted flex flex-col items-center justify-center min-h-[200px]">
        <span className="text-sm font-bold uppercase tracking-wider text-foreground mb-2">
          No Breakdown Data
        </span>
        <p className="max-w-md text-muted/80">
          No item type context data recorded for this session.
        </p>
      </div>
    );
  }

  // Sort by total_tokens descending by default
  const sortedRows = [...rows].sort((a, b) => b.total_tokens - a.total_tokens);

  return (
    <div className="bg-card border border-border rounded-lg p-4 flex flex-col font-mono text-xs select-none">
      <div className="pb-2 border-b border-border/50 select-none mb-3">
        <span className="text-xs uppercase font-bold text-muted tracking-wider">
          Context Type Breakdown
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-card-hover/20 text-muted h-9">
              <th className="px-4 py-2 font-medium">Item Type</th>
              <th className="px-4 py-2 font-medium text-right">Total Items</th>
              <th className="px-4 py-2 font-medium text-right">Total Tokens</th>
              <th className="px-4 py-2 font-medium text-right">Avg Duration</th>
              <th className="px-4 py-2 font-medium text-right">Still Active</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sortedRows.map((row, idx) => (
              <tr key={idx} className="hover:bg-card-hover/30 transition-colors h-10">
                <td className="px-4 py-2 text-foreground font-semibold">
                  {row.item_type}
                </td>
                <td className="px-4 py-2 text-right text-foreground/95">
                  {row.total_items}
                </td>
                <td className="px-4 py-2 text-right text-foreground font-semibold">
                  {formatTokens(row.total_tokens)}
                </td>
                <td className="px-4 py-2 text-right text-muted">
                  {row.avg_duration_ms !== null ? formatDuration(row.avg_duration_ms) : "-"}
                </td>
                <td className="px-4 py-2 text-right">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] ${
                      row.still_active_count > 0
                        ? "bg-accent-bg text-accent font-semibold"
                        : "bg-card-hover text-muted"
                    }`}
                  >
                    {row.still_active_count}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useState } from "react";
import type { ProviderCostBreakdown } from "../api/types";
import ProviderBadge from "./ProviderBadge";
import { formatCurrency, formatTokens } from "../lib/utils";

interface CostByProviderTableProps {
  costByProvider: ProviderCostBreakdown[];
}

export default function CostByProviderTable({ costByProvider }: CostByProviderTableProps) {
  const [isExpanded, setIsExpanded] = useState(costByProvider.length > 1);

  if (!costByProvider || costByProvider.length === 0) {
    return null;
  }

  // Sort by cost_usd descending
  const sortedBreakdown = [...costByProvider].sort((a, b) => b.cost_usd - a.cost_usd);

  return (
    <div className="bg-card border border-border rounded-lg p-4 space-y-3 font-mono text-xs select-none">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Cost & Token Breakdown by Provider / Model
        </h3>
        {costByProvider.length === 1 && (
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="text-[10px] text-primary hover:underline font-mono cursor-pointer"
            data-testid="toggle-breakdown-btn"
          >
            {isExpanded ? "Hide Breakdown" : "Show Breakdown"}
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="overflow-x-auto" data-testid="breakdown-table-container">
          <table className="w-full text-xs font-mono text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-muted pb-2">
                <th className="pb-2 font-medium">Provider</th>
                <th className="pb-2 font-medium">Model</th>
                <th className="pb-2 text-right font-medium">Tokens In</th>
                <th className="pb-2 text-right font-medium">Tokens Out</th>
                <th className="pb-2 text-right font-medium">Reasoning Tokens</th>
                <th className="pb-2 text-right font-medium">Cost (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sortedBreakdown.map((c, idx) => (
                <tr key={idx} className="hover:bg-card-hover/40 transition-colors">
                  <td className="py-2">
                    <ProviderBadge provider={c.provider} />
                  </td>
                  <td className="py-2 text-muted">{c.model || "—"}</td>
                  <td className="py-2 text-right text-foreground/80">
                    {c.tokens_in !== null && c.tokens_in !== undefined ? formatTokens(c.tokens_in) : "—"}
                  </td>
                  <td className="py-2 text-right text-foreground/80">
                    {c.tokens_out !== null && c.tokens_out !== undefined ? formatTokens(c.tokens_out) : "—"}
                  </td>
                  <td className="py-2 text-right text-muted">
                    {c.reasoning_tokens ? formatTokens(c.reasoning_tokens) : "—"}
                  </td>
                  <td className="py-2 text-right text-primary font-semibold">
                    {formatCurrency(c.cost_usd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

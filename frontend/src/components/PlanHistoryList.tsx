import React from "react";
import { formatRelativeTime, formatTokens, formatCurrency } from "../lib/utils";
import { useExportPlan } from "../api/hooks";

interface PlanSummary {
  id: string;
  session_id: string;
  token_budget: number;
  compress_with_llm: boolean;
  estimated_token_savings: number;
  estimated_cost_savings_usd: number;
  created_at: number;
}

interface PlanHistoryListProps {
  plans: PlanSummary[];
  activePlanId?: string;
  onSelectPlan: (planId: string) => void;
}

export default function PlanHistoryList({
  plans,
  activePlanId,
  onSelectPlan,
}: PlanHistoryListProps) {
  
  const renderRow = (plan: PlanSummary) => {
    const isSelected = plan.id === activePlanId;
    const exportMutation = useExportPlan(plan.id);

    const handleExport = (e: React.MouseEvent) => {
      e.stopPropagation(); // Prevent selecting the row when exporting
      exportMutation.mutate();
    };

    return (
      <tr
        key={plan.id}
        onClick={() => onSelectPlan(plan.id)}
        className={`cursor-pointer border-b border-border/50 hover:bg-muted/40 transition-colors ${
          isSelected ? "bg-muted/60 border-l-2 border-l-primary" : ""
        }`}
      >
        <td className="p-3 text-xs font-mono font-medium text-foreground">
          {formatRelativeTime(plan.created_at)}
        </td>
        <td className="p-3 text-xs font-mono text-muted-foreground">
          {formatTokens(plan.token_budget)} tokens
        </td>
        <td className="p-3 text-xs font-mono text-success">
          {formatTokens(plan.estimated_token_savings)} ({formatCurrency(plan.estimated_cost_savings_usd)})
        </td>
        <td className="p-3 text-right">
          <button
            type="button"
            onClick={handleExport}
            disabled={exportMutation.isPending}
            className="text-xs font-semibold px-2.5 py-1.5 border border-border bg-card rounded hover:bg-muted transition-colors text-foreground"
          >
            {exportMutation.isPending ? "Exporting..." : "Export"}
          </button>
        </td>
      </tr>
    );
  };

  return (
    <div className="bg-card border border-border rounded-lg p-5">
      <h3 className="text-sm font-semibold text-foreground mb-3 font-mono uppercase tracking-wider">
        Optimization Plan History
      </h3>

      {plans.length === 0 ? (
        <div className="text-center py-6 text-xs text-muted-foreground border border-dashed border-border rounded">
          No optimization plans yet — set a budget above and run your first analysis.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-xs font-mono uppercase text-muted font-semibold">
                <th className="p-3 pb-2 font-medium">Generated At</th>
                <th className="p-3 pb-2 font-medium">Budget</th>
                <th className="p-3 pb-2 font-medium">Savings (Tokens/Cost)</th>
                <th className="p-3 pb-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>{plans.map(renderRow)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

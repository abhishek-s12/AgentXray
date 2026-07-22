import { formatCurrency, formatTokens } from "../lib/utils";

interface PlanSavingsSummaryProps {
  tokenSavings: number;
  costSavingsUsd: number;
}

export default function PlanSavingsSummary({
  tokenSavings,
  costSavingsUsd,
}: PlanSavingsSummaryProps) {
  return (
    <div className="bg-gradient-to-r from-success/10 to-success/5 border border-success/30 rounded-lg p-5">
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center space-y-4 md:space-y-0 md:space-x-8">
        <div>
          <h3 className="text-sm font-semibold text-success font-mono uppercase tracking-wider">
            Optimization Payoff
          </h3>
          <p className="text-xs text-muted mt-1 max-w-md">
            Estimated savings if you reuse this context optimization plan in your next run.
          </p>
        </div>
        
        <div className="grid grid-cols-2 gap-8 flex-1 md:flex-initial">
          {/* Token Savings */}
          <div className="flex flex-col">
            <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
              Token Savings
            </span>
            <span className="text-3xl font-bold font-mono text-foreground mt-1">
              {formatTokens(tokenSavings)}
            </span>
          </div>

          {/* Cost Savings */}
          <div className="flex flex-col">
            <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
              Cost Savings
            </span>
            <span className="text-3xl font-bold font-mono text-success mt-1">
              {formatCurrency(costSavingsUsd)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

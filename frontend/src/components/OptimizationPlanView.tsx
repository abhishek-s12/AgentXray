import PlanSavingsSummary from "./PlanSavingsSummary";
import DependencyWarningsBanner from "./DependencyWarningsBanner";
import PlanFileSection from "./PlanFileSection";
import { useExportPlan } from "../api/hooks";
import type { OptimizationPlan } from "../api/types";

interface OptimizationPlanViewProps {
  plan: OptimizationPlan;
}

export default function OptimizationPlanView({ plan }: OptimizationPlanViewProps) {
  const exportMutation = useExportPlan(plan.id);

  // Normalize warnings from both possible formats in types/backend
  const warnings = plan.dependency_graph?.warnings || (plan as any).dependency_warnings || [];

  return (
    <div className="bg-card border border-border rounded-lg p-5 space-y-6">
      {/* Header and Export actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-border pb-4 gap-4">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-5 h-5 mr-2 text-primary"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.813 15.904 9 21l8.982-8.983m-8.982 0L15 3h-4.5l-2.25 12.904Z"
              />
            </svg>
            Generated Context Optimization Plan
          </h2>
          <span className="text-xs text-muted-foreground mt-1 block">
            Plan ID: <span className="font-mono">{plan.id}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => exportMutation.mutate()}
          disabled={exportMutation.isPending}
          className="w-full sm:w-auto py-2 px-4 rounded text-sm font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors text-foreground text-center"
        >
          {exportMutation.isPending ? "Exporting..." : "Export Plan JSON"}
        </button>
      </div>

      {/* Manual Proposal Warning Callout */}
      <div className="border border-border/80 bg-muted/20 rounded p-4 flex items-start space-x-3 text-xs text-muted-foreground leading-relaxed">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
          className="w-5 h-5 text-primary shrink-0 mt-0.5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="m11.25 11.25.041-.02a.75.75 0 1 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.852l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"
          />
        </svg>
        <div className="space-y-1">
          <p className="font-semibold text-foreground">Manual Context Proposal Only</p>
          <p>
            This plan does not auto-apply or mutate your codebase. Export this optimization plan as a JSON file and reference it to manually construct your context window, include files, or configure model tokens for future agent runs.
          </p>
        </div>
      </div>

      {/* Savings summary */}
      <PlanSavingsSummary
        tokenSavings={plan.estimated_token_savings}
        costSavingsUsd={plan.estimated_cost_savings_usd}
      />

      {/* Circular dependency warnings banner */}
      <DependencyWarningsBanner warnings={warnings} />

      {/* Included file section */}
      <PlanFileSection
        title="Included Files"
        files={plan.included}
        type="included"
        defaultExpanded={true}
      />

      {/* Compressed file section */}
      <PlanFileSection
        title="Compressed Files"
        files={plan.compressed}
        type="compressed"
        defaultExpanded={true}
      />

      {/* Excluded file section */}
      <PlanFileSection
        title="Excluded Files"
        files={plan.excluded}
        type="excluded"
        defaultExpanded={false}
      />
    </div>
  );
}

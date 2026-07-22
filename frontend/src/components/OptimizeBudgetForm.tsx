import React, { useState, useEffect } from "react";

interface OptimizeBudgetFormProps {
  defaultBudget: number;
  isLoading: boolean;
  onSubmit: (budget: number, useLlm: boolean) => void;
}

export default function OptimizeBudgetForm({
  defaultBudget,
  isLoading,
  onSubmit,
}: OptimizeBudgetFormProps) {
  const [budget, setBudget] = useState<string>("");
  const [useLlm, setUseLlm] = useState<boolean>(false);
  const [loadingStep, setLoadingStep] = useState<number>(0);

  // Prefill the budget input when defaultBudget changes
  useEffect(() => {
    if (defaultBudget && !budget) {
      setBudget(defaultBudget.toString());
    }
  }, [defaultBudget]);

  // Cycle loading steps during pipeline wait
  useEffect(() => {
    let interval: any;
    if (isLoading) {
      setLoadingStep(0);
      interval = setInterval(() => {
        setLoadingStep((prev) => (prev + 1) % 4);
      }, 1200);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isLoading]);

  const loadingSteps = [
    "Extracting prompt intent...",
    "Analyzing file dependencies & imports...",
    "Applying ranking boosts & budget allocation...",
    "Running validation checks..."
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericBudget = parseInt(budget, 10);
    if (isNaN(numericBudget) || numericBudget <= 0) {
      alert("Please enter a valid token budget greater than zero.");
      return;
    }
    onSubmit(numericBudget, useLlm);
  };

  return (
    <div className="bg-card border border-border rounded-lg p-5">
      <h2 className="text-base font-semibold text-foreground mb-4">Run Optimization Analysis</h2>
      
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Token Budget Input */}
        <div>
          <label htmlFor="token_budget_input" className="block text-xs font-mono uppercase tracking-wider text-muted mb-2 font-medium">
            Target Token Budget
          </label>
          <div className="relative">
            <input
              id="token_budget_input"
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              disabled={isLoading}
              min="1"
              placeholder="e.g. 5000"
              className="w-full bg-background border border-border rounded p-2.5 text-foreground text-sm font-mono focus:outline-none focus:border-primary"
            />
          </div>
          <span className="text-xs text-muted block mt-1">
            Specify the maximum prompt context size. Prefilled with this session's total token count.
          </span>
        </div>

        {/* Use LLM Compression Checkbox */}
        <div className="pt-2">
          <label className="flex items-start space-x-3 cursor-pointer">
            <input
              type="checkbox"
              checked={useLlm}
              onChange={(e) => setUseLlm(e.target.checked)}
              disabled={isLoading}
              className="mt-1 h-4 w-4 bg-background border border-border text-primary rounded focus:ring-primary"
            />
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">
                Use AI-powered compression (costs API credits)
              </span>
              <span className="text-xs text-muted">
                Summarizes large files using Claude instead of simple deterministic comment/whitespace stripping.
              </span>
            </div>
          </label>

          {useLlm && (
            <div className="mt-2 bg-muted/30 border border-border/50 rounded p-2.5 text-xs text-amber-500 font-medium">
              Note: This option calls the Anthropic API. The system will display a cost estimate and ask for confirmation before executing.
            </div>
          )}
        </div>

        {/* Submit button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isLoading || !budget}
            className={`w-full py-2.5 px-4 rounded text-sm font-medium transition-colors ${
              isLoading || !budget
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : "bg-primary text-primary-foreground hover:bg-primary/95"
            }`}
          >
            {isLoading ? "Running Optimization Pipeline..." : "Run Optimization Analysis"}
          </button>
        </div>
      </form>

      {/* Loading Steps Block */}
      {isLoading && (
        <div className="mt-4 border-t border-border/50 pt-4 space-y-3">
          <div className="flex items-center space-x-3">
            <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary border-t-transparent" />
            <span className="text-sm font-medium text-primary font-mono">
              {loadingSteps[loadingStep]}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {loadingSteps.map((_, idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors duration-300 ${
                  idx <= loadingStep ? "bg-primary" : "bg-muted"
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

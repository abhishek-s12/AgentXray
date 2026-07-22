import React from "react";

interface LlmCostConfirmModalProps {
  isOpen: boolean;
  estimatedCost: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function LlmCostConfirmModal({
  isOpen,
  estimatedCost,
  onCancel,
  onConfirm,
}: LlmCostConfirmModalProps) {
  if (!isOpen) return null;

  // Explicitly intercept Enter keys to prevent accidental trigger via keyboard
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onKeyDown={handleKeyDown}
    >
      <div 
        className="bg-card border border-border rounded-lg max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        <h3 className="text-lg font-semibold text-foreground mb-3 flex items-center text-amber-500">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-5 h-5 mr-2"
          >
            <path
              fillRule="evenodd"
              d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"
              clipRule="evenodd"
            />
          </svg>
          Confirm LLM API Usage
        </h3>

        <p className="text-sm text-foreground mb-4">
          This operation will call the Anthropic API to generate summaries for compress-candidate files.
        </p>

        <div className="bg-muted/50 border border-border/80 rounded-lg p-4 mb-5 text-center">
          <span className="block text-xs uppercase tracking-wider text-muted font-mono mb-1">
            Estimated API Cost
          </span>
          <span className="text-3xl font-bold font-mono text-amber-500">
            ${estimatedCost.toFixed(4)}
          </span>
          <span className="block text-xs text-muted mt-2">
            This will cost approximately <span className="font-semibold text-foreground">${estimatedCost.toFixed(2)}</span> in API usage to generate compressed summaries.
          </span>
        </div>

        <p className="text-xs text-muted mb-5 leading-relaxed">
          *Costs are calculated based on model pricing rules defined in settings and token usage estimates. Make sure your environment has billing configured.
        </p>

        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2 px-4 bg-muted hover:bg-muted/80 text-foreground text-sm font-medium rounded transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2 px-4 bg-amber-500 hover:bg-amber-600 text-black text-sm font-semibold rounded transition-colors"
          >
            Confirm and run
          </button>
        </div>
      </div>
    </div>
  );
}

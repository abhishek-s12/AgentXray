import { useState } from "react";
import { formatTokens } from "../lib/utils";

interface PlanFileSectionProps {
  title: string;
  files: any[];
  type: "included" | "compressed" | "excluded";
  defaultExpanded: boolean;
}

export default function PlanFileSection({
  title,
  files,
  type,
  defaultExpanded,
}: PlanFileSectionProps) {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);

  const toggleExpanded = () => setExpanded((prev) => !prev);

  // Helper to normalize the exclusion reason styling and text
  const renderExclusionReason = (reason: string) => {
    const isBudget =
      reason.toLowerCase().includes("budget") ||
      reason === "excluded_for_budget";
    
    if (isBudget) {
      return (
        <span className="inline-flex items-center gap-1 border border-amber-500/30 bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded text-[10px] font-medium font-mono uppercase">
          relevant, but over budget — consider raising your token budget
        </span>
      );
    } else {
      return (
        <span className="text-xs text-muted-foreground italic">
          not relevant to this task
        </span>
      );
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={toggleExpanded}
        className="w-full flex items-center justify-between p-4 bg-muted/20 hover:bg-muted/40 transition-colors font-semibold text-sm text-foreground focus:outline-none"
      >
        <span className="flex items-center space-x-2">
          <span>{title}</span>
          <span className="bg-muted text-muted-foreground text-xs font-mono px-2 py-0.5 rounded-full">
            {files.length} {files.length === 1 ? "file" : "files"}
          </span>
        </span>
        <span className="text-muted text-xs font-mono">
          {expanded ? "Collapse ▲" : "Expand ▼"}
        </span>
      </button>

      {/* Collapsible content */}
      {expanded && (
        <div className="border-t border-border p-4 divide-y divide-border/40">
          {files.length === 0 ? (
            <p className="text-xs text-muted-foreground italic py-2">No files in this category.</p>
          ) : (
            files.map((file, idx) => {
              const file_path = file.file_path || file.file_name;
              
              return (
                <div
                  key={idx}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-3 text-sm"
                >
                  {/* File Path */}
                  <div className="font-mono text-xs break-all text-foreground select-all">
                    {file_path}
                  </div>

                  {/* Badges/Details based on section type */}
                  <div className="flex items-center flex-wrap gap-2 justify-start md:justify-end">
                    {type === "included" && (
                      <>
                        {file.boosted_by_dependency && (
                          <span className="bg-primary/10 border border-primary/20 text-primary px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold font-mono tracking-wider">
                            boosted by dependency
                          </span>
                        )}
                        <span className="bg-muted text-muted-foreground border border-border/80 px-2 py-0.5 rounded text-xs font-mono font-medium">
                          Rank: {((file.effective_rank_score ?? file.relevance_score ?? 0) * 100).toFixed(0)}%
                        </span>
                        <span className="text-xs text-muted font-mono">
                          {formatTokens(file.tokens_cost)} tokens
                        </span>
                      </>
                    )}

                    {type === "compressed" && (
                      <div className="flex flex-col items-start md:items-end gap-1 w-full md:w-auto">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs text-muted font-mono line-through">
                            {formatTokens(file.tokens_cost ?? file.original_tokens)}
                          </span>
                          <span className="text-xs text-muted-foreground font-mono">→</span>
                          <span className="text-xs text-success font-mono font-semibold">
                            {formatTokens(file.estimated_compressed_tokens)} tokens
                          </span>
                        </div>
                        {file.summary && (
                          <div className="mt-1 bg-muted/20 border border-border/40 rounded p-2 text-xs text-muted-foreground max-w-lg w-full font-sans italic">
                            Summary: {file.summary}
                          </div>
                        )}
                      </div>
                    )}

                    {type === "excluded" && (
                      <div className="flex flex-col md:flex-row md:items-center gap-2">
                        {renderExclusionReason(file.reason)}
                        <span className="bg-muted text-muted-foreground border border-border/80 px-2 py-0.5 rounded text-xs font-mono self-start md:self-auto">
                          Relevance: {(((file.relevance_score ?? file.effective_rank_score ?? 0)) * 100).toFixed(0)}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

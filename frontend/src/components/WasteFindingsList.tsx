import { useRecomputeFindings } from "../api/hooks";
import type { WasteFinding } from "../api/types";
import WasteFindingCard from "./WasteFindingCard";
import { RotateCw, CheckCircle2 } from "lucide-react";

interface WasteFindingsListProps {
  sessionId: string;
  findings: WasteFinding[];
  onJumpToEvent: (eventId: string) => void;
}

export default function WasteFindingsList({
  sessionId,
  findings,
  onJumpToEvent,
}: WasteFindingsListProps) {
  const recomputeMutation = useRecomputeFindings(sessionId);

  const highFindings = findings.filter((f) => f.severity === "high");
  const mediumFindings = findings.filter((f) => f.severity === "medium");
  const lowFindings = findings.filter((f) => f.severity === "low");

  const handleRecompute = () => {
    recomputeMutation.mutate();
  };

  const isRecomputing = recomputeMutation.isPending;

  return (
    <div className="space-y-6 font-mono text-xs select-none">
      <div className="flex justify-between items-center border-b border-border/50 pb-3">
        <span className="text-xs uppercase font-bold text-muted tracking-wider">
          Waste Findings Analysis
        </span>
        <button
          disabled={isRecomputing}
          onClick={handleRecompute}
          className="h-8 px-3 rounded bg-card hover:bg-card-hover border border-border text-xs text-foreground flex items-center space-x-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRecomputing ? "animate-spin" : ""}`} />
          <span>{isRecomputing ? "Recomputing..." : "Recompute Findings"}</span>
        </button>
      </div>

      {findings.length === 0 ? (
        <div className="bg-card border border-border rounded-lg p-10 text-center flex flex-col items-center justify-center space-y-3 min-h-[250px]">
          <CheckCircle2 className="w-10 h-10 text-success" />
          <h4 className="text-sm font-bold text-foreground uppercase tracking-wider">
            No Waste Findings
          </h4>
          <p className="text-muted text-[11px] max-w-sm">
            This session looks efficient! No waste patterns or optimization opportunities detected.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {highFindings.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] text-danger font-bold uppercase tracking-wider pl-1">
                High Severity ({highFindings.length})
              </div>
              <div className="space-y-3">
                {highFindings.map((finding, idx) => (
                  <WasteFindingCard
                    key={`high-${idx}`}
                    finding={finding}
                    onJumpToEvent={onJumpToEvent}
                  />
                ))}
              </div>
            </div>
          )}

          {mediumFindings.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] text-warning font-bold uppercase tracking-wider pl-1">
                Medium Severity ({mediumFindings.length})
              </div>
              <div className="space-y-3">
                {mediumFindings.map((finding, idx) => (
                  <WasteFindingCard
                    key={`medium-${idx}`}
                    finding={finding}
                    onJumpToEvent={onJumpToEvent}
                  />
                ))}
              </div>
            </div>
          )}

          {lowFindings.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] text-muted font-bold uppercase tracking-wider pl-1">
                Low Severity ({lowFindings.length})
              </div>
              <div className="space-y-3">
                {lowFindings.map((finding, idx) => (
                  <WasteFindingCard
                    key={`low-${idx}`}
                    finding={finding}
                    onJumpToEvent={onJumpToEvent}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useRecomputeFindings } from "../api/hooks";
import type { WasteFinding } from "../api/types";
import WasteFindingCard from "./WasteFindingCard";
import { RotateCw, CheckCircle2 } from "lucide-react";

interface WasteFindingsListPresenterProps {
  findings: WasteFinding[];
  onJumpToEvent: (eventId: string) => void;
  onRecompute: () => Promise<void>;
  isRecomputing: boolean;
}

export function WasteFindingsListPresenter({
  findings,
  onJumpToEvent,
  onRecompute,
  isRecomputing,
}: WasteFindingsListPresenterProps) {
  const highFindings = findings.filter((f) => f.severity === "high");
  const mediumFindings = findings.filter((f) => f.severity === "medium");
  const lowFindings = findings.filter((f) => f.severity === "low");

  return (
    <div className="space-y-6 font-mono text-xs select-none">
      <div className="flex justify-between items-center border-b border-border pb-3">
        <span className="text-[10px] uppercase font-medium text-muted tracking-wider">
          Waste Findings Analysis
        </span>
        <button
          disabled={isRecomputing}
          onClick={onRecompute}
          className="h-8 px-3 rounded-sm bg-card hover:bg-card-hover border border-border text-[11px] font-medium text-foreground flex items-center space-x-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active-press-scale interactive-hover-transition"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRecomputing ? "animate-spin" : ""}`} />
          <span>{isRecomputing ? "Recomputing..." : "Recompute Findings"}</span>
        </button>
      </div>

      {findings.length === 0 ? (
        <div className="bg-card border border-border rounded-sm p-10 text-center flex flex-col items-center justify-center space-y-4 min-h-[250px] shadow-sm">
          <CheckCircle2 className="w-8 h-8 text-success" />
          <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
            No Waste Findings
          </h4>
          <p className="text-muted/80 text-[11px] max-w-sm font-light leading-relaxed">
            This session looks efficient! No waste patterns or optimization opportunities detected.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {highFindings.length > 0 && (
            <div className="space-y-3">
              <div className="text-[10px] text-danger font-medium uppercase tracking-wider pl-1">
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
              <div className="text-[10px] text-warning font-medium uppercase tracking-wider pl-1">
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
              <div className="text-[10px] text-muted font-medium uppercase tracking-wider pl-1">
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

  const handleRecompute = (): Promise<void> => {
    return new Promise((resolve, reject) => {
      recomputeMutation.mutate(undefined, {
        onSuccess: () => resolve(),
        onError: (err) => reject(err),
      });
    });
  };

  return (
    <WasteFindingsListPresenter
      findings={findings}
      onJumpToEvent={onJumpToEvent}
      onRecompute={handleRecompute}
      isRecomputing={recomputeMutation.isPending}
    />
  );
}

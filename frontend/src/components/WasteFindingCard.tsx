import type { WasteFinding } from "../api/types";
import { formatTokens } from "../lib/utils";
import { ArrowRight, Sparkles } from "lucide-react";

interface WasteFindingCardProps {
  finding: WasteFinding;
  onJumpToEvent: (eventId: string) => void;
}

export default function WasteFindingCard({ finding, onJumpToEvent }: WasteFindingCardProps) {
  const { severity, title, description, estimated_wasted_tokens, suggestion, related_event_ids } = finding;

  let borderClass = "border-l-4 border-l-muted-darker/60 bg-card/45";
  let badgeClass = "bg-card bg-card-hover text-muted border-border";
  if (severity === "high") {
    borderClass = "border-l-4 border-l-danger bg-danger-bg";
    badgeClass = "bg-danger-bg text-danger border-danger-border";
  } else if (severity === "medium") {
    borderClass = "border-l-4 border-l-warning bg-warning-bg";
    badgeClass = "bg-warning-bg text-warning border-warning-border";
  }

  // Phase 4: Target the first related event ID for jumping.
  // FUTURE ENHANCEMENT NOTE: Supporting jumping to a list/slider of all N related events
  // is a reasonable future enhancement, but is deferred beyond Phase 4 scale.
  const firstEventId = related_event_ids && related_event_ids.length > 0 ? related_event_ids[0] : null;
  const hasMoreEvents = related_event_ids && related_event_ids.length > 1;
  const extraEventsCount = hasMoreEvents ? related_event_ids.length - 1 : 0;

  return (
    <div className={`border border-border border-l-0 rounded-sm p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 font-mono text-xs shadow-sm hover:border-border-high transition-colors duration-150 ${borderClass}`}>
      <div className="space-y-3 flex-1 min-w-0 text-left">
        <div className="flex items-center space-x-2.5 flex-wrap gap-y-1">
          <span className={`inline-flex items-center h-5 px-1.5 rounded-sm border text-[9px] uppercase tracking-wider font-medium ${badgeClass}`}>
            {severity}
          </span>
          <h4 className="text-sm font-semibold text-foreground truncate" title={title}>
            {title}
          </h4>
        </div>

        <p className="text-muted/95 leading-relaxed text-[11px]">
          {description}
        </p>

        {/* Actionable Suggestion Box */}
        <div className="bg-card-hover/20 border border-border/50 rounded-sm p-3 text-[11px] text-foreground/90 space-y-1.5">
          <div className="flex items-center space-x-1.5 text-primary font-medium text-[9px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Suggestion</span>
          </div>
          <p className="italic font-light text-foreground/80">
            {suggestion}
          </p>
        </div>
      </div>

      <div className="flex flex-col items-end shrink-0 w-full md:w-auto space-y-3 border-t md:border-t-0 border-border/40 pt-3 md:pt-0">
        {estimated_wasted_tokens > 0 && (
          <div className="text-right">
            <span className="text-[9px] text-muted-darker font-medium uppercase tracking-wider block">Estimated Waste</span>
            <span className="text-sm font-semibold text-danger font-mono font-tnum">
              ~{formatTokens(estimated_wasted_tokens)} tokens
            </span>
          </div>
        )}

        {firstEventId && (
          <div className="flex items-center space-x-2">
            {hasMoreEvents && (
              <span className="text-[9px] text-muted font-medium font-mono" title={`${related_event_ids.length} related events total`}>
                +{extraEventsCount} more
              </span>
            )}
            <button
              onClick={() => onJumpToEvent(firstEventId)}
              className="h-8 px-3 rounded-sm bg-primary hover:bg-primary-hover text-white text-[11px] font-medium flex items-center space-x-1.5 transition-colors cursor-pointer active-press-scale interactive-hover-transition"
            >
              <span>Jump to event</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

import type { WasteFinding } from "../api/types";
import { formatTokens } from "../lib/utils";
import { ArrowRight, Sparkles } from "lucide-react";

interface WasteFindingCardProps {
  finding: WasteFinding;
  onJumpToEvent: (eventId: string) => void;
}

export default function WasteFindingCard({ finding, onJumpToEvent }: WasteFindingCardProps) {
  const { severity, title, description, estimated_wasted_tokens, suggestion, related_event_ids } = finding;

  // Determine severity specific styling consistent with existing color language
  let borderClass = "border-l-4 border-l-muted/40";
  let badgeClass = "bg-card-hover text-muted border-border/55";
  if (severity === "high") {
    borderClass = "border-l-4 border-l-danger bg-danger-bg/5";
    badgeClass = "bg-danger-bg text-danger border-danger/30 font-bold";
  } else if (severity === "medium") {
    borderClass = "border-l-4 border-l-warning bg-warning-bg/5";
    badgeClass = "bg-warning-bg text-warning border-warning/30";
  }

  // Phase 4: Target the first related event ID for jumping.
  // FUTURE ENHANCEMENT NOTE: Supporting jumping to a list/slider of all N related events
  // is a reasonable future enhancement, but is deferred beyond Phase 4 scale.
  const firstEventId = related_event_ids && related_event_ids.length > 0 ? related_event_ids[0] : null;
  const hasMoreEvents = related_event_ids && related_event_ids.length > 1;
  const extraEventsCount = hasMoreEvents ? related_event_ids.length - 1 : 0;

  return (
    <div className={`bg-card border border-border border-y border-r rounded-r-lg p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 font-mono text-xs shadow-sm ${borderClass}`}>
      <div className="space-y-2 flex-1 min-w-0 text-left">
        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
          <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] uppercase tracking-wider ${badgeClass}`}>
            {severity}
          </span>
          <h4 className="text-sm font-bold text-foreground truncate" title={title}>
            {title}
          </h4>
        </div>

        <p className="text-muted leading-relaxed">
          {description}
        </p>

        {/* Actionable Suggestion Box */}
        <div className="bg-card-hover/40 border border-border/50 rounded-md p-3 text-[11px] text-foreground/90 space-y-1">
          <div className="flex items-center space-x-1.5 text-accent font-semibold text-[10px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Suggestion</span>
          </div>
          <p className="italic">
            {suggestion}
          </p>
        </div>
      </div>

      <div className="flex flex-col items-end shrink-0 w-full md:w-auto space-y-2 border-t md:border-t-0 border-border/40 pt-2 md:pt-0">
        {estimated_wasted_tokens > 0 && (
          <div className="text-right">
            <span className="text-[10px] text-muted uppercase block">Estimated Waste</span>
            <span className="text-sm font-bold text-danger">
              ~{formatTokens(estimated_wasted_tokens)} tokens
            </span>
          </div>
        )}

        {firstEventId && (
          <div className="flex items-center space-x-2">
            {hasMoreEvents && (
              <span className="text-[10px] text-muted font-bold" title={`${related_event_ids.length} related events total`}>
                +{extraEventsCount} more
              </span>
            )}
            <button
              onClick={() => onJumpToEvent(firstEventId)}
              className="h-8 px-3 rounded bg-primary hover:bg-primary-hover text-white text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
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

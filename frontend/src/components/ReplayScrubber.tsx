import { ChevronLeft, ChevronRight } from "lucide-react";
import type { EventOut, ReplayEvent, Bookmark as BookmarkType } from "../api/types";
import { formatDuration } from "../lib/utils";

interface ReplayScrubberProps {
  unfilteredEvents: EventOut[];
  currentEvent: ReplayEvent | null;
  bookmarks: BookmarkType[];
  onSeekToTime: (timestamp: number) => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onJumpToBookmark: (eventId: string, timestamp: number) => void;
}

export default function ReplayScrubber({
  unfilteredEvents,
  currentEvent,
  bookmarks,
  onSeekToTime,
  onStepForward,
  onStepBack,
  onJumpToBookmark,
}: ReplayScrubberProps) {
  if (unfilteredEvents.length === 0) return null;

  const firstEvent = unfilteredEvents[0];
  const lastEvent = unfilteredEvents[unfilteredEvents.length - 1];

  const minTime = firstEvent.timestamp;
  const maxTime = lastEvent.timestamp;
  const totalDuration = maxTime - minTime;

  // The active time is bound to the current event's timestamp
  const currentTime = currentEvent ? currentEvent.timestamp : minTime;

  // Handle manual input range change
  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSeekToTime(Number(e.target.value));
  };

  // Keyboard navigation when focus is inside scrubber area
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStepBack();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onStepForward();
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="bg-card border border-border rounded-sm p-5 flex flex-col space-y-4 font-mono text-xs select-none shadow-sm focus:outline-none focus:border-border-high interactive-hover-transition"
    >
      <div className="flex items-center justify-between text-[10px] text-muted uppercase font-medium tracking-wider">
        <span>Replay Scrubber</span>
        {currentEvent && (
          <span className="text-foreground font-tnum">
            {formatDuration(currentTime - minTime)} / {formatDuration(totalDuration)}
          </span>
        )}
      </div>

      <div className="flex items-center space-x-4">
        {/* Step Back Button */}
        <button
          onClick={onStepBack}
          className="h-8 w-8 flex items-center justify-center rounded-sm border border-border bg-card/40 hover:bg-card-hover text-foreground cursor-pointer transition-colors active-press-scale interactive-hover-transition"
          title="Step Backward (Left Arrow)"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Scrubber track container */}
        <div className="flex-1 relative py-2">
          {/* Slider input */}
          <input
            type="range"
            min={minTime}
            max={maxTime || minTime + 1}
            value={currentTime}
            onChange={handleSliderChange}
            className="w-full h-1 bg-border rounded-lg appearance-none cursor-pointer accent-primary focus:outline-none"
          />

          {/* Bookmark markers overlay */}
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 pointer-events-none h-4">
            {totalDuration > 0 &&
              bookmarks.map((bookmark) => {
                const targetEvent = unfilteredEvents.find((e) => e.id === bookmark.event_id);
                if (!targetEvent) return null;

                const pct = ((targetEvent.timestamp - minTime) / totalDuration) * 100;

                return (
                  <button
                    key={bookmark.id}
                    onClick={() => onJumpToBookmark(bookmark.event_id, targetEvent.timestamp)}
                    className="absolute pointer-events-auto w-4 h-4 -translate-x-1/2 top-1/2 -translate-y-1/2 hover:scale-125 transition-all duration-150 cursor-pointer flex items-center justify-center"
                    style={{ left: `${pct}%` }}
                    title={`Jump to Bookmark: ${bookmark.note}`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-warning border border-background shadow-sm block" />
                  </button>
                );
              })}
          </div>
        </div>

        {/* Step Forward Button */}
        <button
          onClick={onStepForward}
          className="h-8 w-8 flex items-center justify-center rounded-sm border border-border bg-card/40 hover:bg-card-hover text-foreground cursor-pointer transition-colors active-press-scale interactive-hover-transition"
          title="Step Forward (Right Arrow)"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

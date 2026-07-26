import type { EventOut, EventType, Bookmark } from "../api/types";
import { formatDuration, formatTokens } from "../lib/utils";
import BookmarkButton from "./BookmarkButton";
import {
  Play,
  Check,
  Wrench,
  CheckSquare,
  FileText,
  Terminal,
  ChevronRight,
} from "lucide-react";

interface TimelineViewProps {
  sessionId: string;
  events: EventOut[];
  bookmarks: Bookmark[];
  renderBookmarkButton?: (eventId: string, existingBookmark?: Bookmark) => React.ReactNode;
}

interface TimelineEventNode {
  event: EventOut;
  children: TimelineEventNode[];
}

export default function TimelineView({ sessionId, events, bookmarks, renderBookmarkButton }: TimelineViewProps) {
  // Build a tree of events by checking parent_id references
  const buildEventTree = (eventList: EventOut[]): TimelineEventNode[] => {
    const nodeMap = new Map<string, TimelineEventNode>();
    const roots: TimelineEventNode[] = [];

    // Initialize all nodes
    eventList.forEach((e) => {
      nodeMap.set(e.id, { event: e, children: [] });
    });

    // Link children to their respective parents
    eventList.forEach((e) => {
      const node = nodeMap.get(e.id)!;
      if (e.parent_id && nodeMap.has(e.parent_id)) {
        nodeMap.get(e.parent_id)!.children.push(node);
      } else {
        roots.push(node);
      }
    });

    return roots;
  };

  const tree = buildEventTree(events);

  // Return appropriate icon and color scheme for each event type
  const getEventStyle = (type: EventType) => {
    switch (type) {
      case "PromptStarted":
        return {
          icon: <Play className="w-3 h-3 text-primary" />,
          bgColor: "bg-primary-muted border-primary/20",
          textColor: "text-primary",
        };
      case "PromptFinished":
        return {
          icon: <Check className="w-3 h-3 text-muted" />,
          bgColor: "bg-card border-border",
          textColor: "text-muted",
        };
      case "ToolStarted":
        return {
          icon: <Wrench className="w-3 h-3 text-warning" />,
          bgColor: "bg-warning-bg border-warning-border",
          textColor: "text-warning",
        };
      case "ToolFinished":
        return {
          icon: <CheckSquare className="w-3 h-3 text-muted" />,
          bgColor: "bg-card border-border",
          textColor: "text-muted",
        };
      case "FileRead":
        return {
          icon: <FileText className="w-3 h-3 text-success" />,
          bgColor: "bg-success-bg border-success-border",
          textColor: "text-success",
        };
      case "ResponseFinished":
        return {
          icon: <Terminal className="w-3 h-3 text-primary" />,
          bgColor: "bg-primary-muted border-primary/20",
          textColor: "text-primary",
        };
      default:
        return {
          icon: <ChevronRight className="w-3 h-3 text-muted" />,
          bgColor: "bg-card border-border",
          textColor: "text-muted",
        };
    }
  };

  // Render an individual node and recursively draw its children
  const renderNode = (node: TimelineEventNode, depth: number = 0) => {
    const { event, children } = node;
    const style = getEventStyle(event.type);
    
    // Format timestamp to local locale time for readability (e.g. 14:23:45)
    const timeText = new Date(event.timestamp).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      fractionalSecondDigits: 3,
    } as any);

    const existingBookmark = bookmarks.find((b) => b.event_id === event.id);

    return (
      <div key={event.id} className="flex flex-col">
        {/* Event Row */}
        <div
          className="flex items-center hover:bg-card-hover/40 px-3 h-10 rounded-sm transition-colors group text-xs border-b border-border/10 font-mono"
          style={{ paddingLeft: `${Math.max(12, depth * 20)}px` }}
        >
          {/* Depth connector lines visual */}
          {depth > 0 && (
            <div className="flex shrink-0 mr-2 items-center text-muted-darker/50 select-none font-sans font-light">
              └{"─".repeat(depth - 1)}
            </div>
          )}

          {/* Event Badge Icon */}
          <div className={`p-1 rounded-sm border ${style.bgColor} flex items-center justify-center shrink-0 w-6 h-6`}>
            {style.icon}
          </div>

          {/* Event Info */}
          <div className="ml-3 flex-1 flex items-center justify-between min-w-0">
            <div className="flex items-center space-x-2 min-w-0">
              <span className={`font-semibold ${style.textColor}`}>{event.type}</span>
              <span className="text-[9px] text-muted-darker/80 font-tnum">{timeText}</span>
              
              {/* Event metadata summary */}
              {event.metadata && (
                <span className="text-muted text-[10px] truncate max-w-[120px] md:max-w-[320px] opacity-80 pl-1">
                  {typeof event.metadata.file_path === "string" && `path: ${event.metadata.file_path}`}
                  {typeof event.metadata.tool_name === "string" && `tool: ${event.metadata.tool_name}`}
                  {typeof event.metadata.prompt === "string" && `"${event.metadata.prompt}"`}
                </span>
              )}
            </div>

            {/* Metrics & Bookmark */}
            <div className="flex items-center space-x-3 text-muted/80 select-none text-[9px] font-tnum">
              {/* Bookmark Button (hover behavior) */}
              <div className={existingBookmark ? "opacity-100 shrink-0" : "opacity-0 group-hover:opacity-100 transition-opacity duration-150 shrink-0"}>
                {renderBookmarkButton ? (
                  renderBookmarkButton(event.id, existingBookmark)
                ) : (
                  <BookmarkButton sessionId={sessionId} eventId={event.id} existingBookmark={existingBookmark} />
                )}
              </div>

              {event.tokens_in !== null && event.tokens_in !== undefined && (
                <span>in: {formatTokens(event.tokens_in)}</span>
              )}
              {event.tokens_out !== null && event.tokens_out !== undefined && (
                <span>out: {formatTokens(event.tokens_out)}</span>
              )}
              {event.duration_ms !== null && event.duration_ms !== undefined && (
                <span className="text-muted-darker">{formatDuration(event.duration_ms)}</span>
              )}
            </div>
          </div>
        </div>

        {/* Children nodes */}
        {children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between shadow-sm">
      <div className="pb-3 border-b border-border select-none mb-4">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Session Trace Timeline
        </span>
      </div>
      <div className="flex flex-col max-h-[400px] overflow-y-auto divide-y divide-border/5">
        {tree.length === 0 ? (
          <div className="text-center py-6 text-xs text-muted font-mono">
            No events found for this session.
          </div>
        ) : (
          tree.map((node) => renderNode(node, 0))
        )}
      </div>
    </div>
  );
}




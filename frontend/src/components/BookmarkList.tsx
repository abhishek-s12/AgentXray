import { Trash2, Bookmark as BookmarkIcon } from "lucide-react";
import { useDeleteBookmark } from "../api/hooks";
import type { Bookmark } from "../api/types";

interface BookmarkListPresenterProps {
  bookmarks: Bookmark[];
  onJumpToEvent: (eventId: string) => void;
  onDelete: (id: string) => Promise<void>;
  isDeleting: boolean;
}

export function BookmarkListPresenter({
  bookmarks,
  onJumpToEvent,
  onDelete,
  isDeleting,
}: BookmarkListPresenterProps) {
  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // Avoid jumping to event on delete click
    onDelete(id);
  };

  return (
    <div className="bg-card border border-border rounded-lg p-4 flex flex-col font-mono text-xs select-none">
      <div className="pb-2 border-b border-border/50 flex items-center justify-between mb-3">
        <div className="flex items-center space-x-1.5">
          <BookmarkIcon className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs uppercase tracking-wider text-muted font-medium">
            Bookmarks ({bookmarks.length})
          </span>
        </div>
      </div>

      <div className="flex flex-col max-h-[300px] overflow-y-auto space-y-2">
        {bookmarks.length === 0 ? (
          <div className="text-center py-6 text-muted text-[10px]">
            No bookmarks saved for this session.
          </div>
        ) : (
          bookmarks.map((b) => {
            const timeText = new Date(b.created_at).toLocaleTimeString(undefined, {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });

            return (
              <div
                key={b.id}
                onClick={() => onJumpToEvent(b.event_id)}
                className="flex items-start justify-between p-2 rounded border border-border/50 bg-card-hover/20 hover:bg-card-hover/60 cursor-pointer transition-colors group"
              >
                <div className="flex-1 min-w-0 pr-2">
                  <p className="text-[10px] text-foreground font-semibold break-all leading-tight">
                     {b.note}
                  </p>
                  <span className="text-[8px] text-muted block mt-1">
                    Event: {b.event_id.substring(0, 8)}... • {timeText}
                  </span>
                </div>
                <button
                  onClick={(e) => handleDelete(e, b.id)}
                  disabled={isDeleting}
                  className="p-1 rounded text-muted hover:text-danger hover:bg-danger-bg cursor-pointer transition-colors shrink-0"
                  title="Delete Bookmark"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

interface BookmarkListProps {
  sessionId: string;
  bookmarks: Bookmark[];
  onJumpToEvent: (eventId: string) => void;
}

export default function BookmarkList({ sessionId, bookmarks, onJumpToEvent }: BookmarkListProps) {
  const deleteMutation = useDeleteBookmark(sessionId);

  const handleDelete = (id: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      deleteMutation.mutate(
        { bookmarkId: id },
        {
          onSuccess: () => resolve(),
          onError: (err) => reject(err),
        }
      );
    });
  };

  return (
    <BookmarkListPresenter
      bookmarks={bookmarks}
      onJumpToEvent={onJumpToEvent}
      onDelete={handleDelete}
      isDeleting={deleteMutation.isPending}
    />
  );
}

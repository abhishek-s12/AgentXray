import { useState } from "react";
import { Bookmark as BookmarkIcon, Check, X, Trash2 } from "lucide-react";
import { useCreateBookmark, useDeleteBookmark } from "../api/hooks";
import type { Bookmark } from "../api/types";

interface BookmarkButtonPresenterProps {
  existingBookmark?: Bookmark;
  onSave: (note: string) => Promise<void>;
  onDelete: () => Promise<void>;
  isSaving: boolean;
  isDeleting: boolean;
}

export function BookmarkButtonPresenter({
  existingBookmark,
  onSave,
  onDelete,
  isSaving,
  isDeleting,
}: BookmarkButtonPresenterProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNote = note.trim();
    if (!cleanNote) {
      setErrorMsg("Note cannot be empty");
      return;
    }
    setErrorMsg(null);
    try {
      await onSave(cleanNote);
      setIsEditing(false);
      setNote("");
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save bookmark.");
    }
  };

  const handleDelete = async () => {
    if (!existingBookmark) return;
    try {
      await onDelete();
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to delete bookmark.");
      setTimeout(() => setErrorMsg(null), 3000);
    }
  };

  if (isEditing) {
    return (
      <form
        onSubmit={handleSave}
        className="flex items-center space-x-1.5 bg-card border border-border rounded px-1.5 py-0.5 z-10 select-all font-mono text-[10px]"
        onClick={(e) => e.stopPropagation()} // Prevent selecting event row
      >
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add note..."
          autoFocus
          className="bg-background border border-border text-foreground px-1.5 py-0.5 rounded text-[10px] w-28 focus:outline-none focus:border-primary"
          maxLength={1000}
        />
        <button
          type="submit"
          disabled={isSaving}
          className="p-0.5 rounded hover:bg-success-bg text-success cursor-pointer disabled:opacity-50"
          title="Save Note"
        >
          <Check className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => {
            setIsEditing(false);
            setErrorMsg(null);
          }}
          className="p-0.5 rounded hover:bg-danger-bg text-danger cursor-pointer"
          title="Cancel"
        >
          <X className="w-3 h-3" />
        </button>
        {errorMsg && (
          <span className="absolute bottom-full mb-1 left-0 bg-danger text-white text-[8px] px-1.5 py-0.5 rounded shadow">
            {errorMsg}
          </span>
        )}
      </form>
    );
  }

  return (
    <div
      className="relative flex items-center"
      onClick={(e) => e.stopPropagation()} // Prevent selecting event row
    >
      {existingBookmark ? (
        <div className="flex items-center space-x-1">
          <span
            className="text-[9px] text-muted max-w-[80px] md:max-w-[120px] truncate"
            title={existingBookmark.note}
          >
            {existingBookmark.note}
          </span>
          <button
            onClick={handleDelete}
            disabled={isDeleting}
            className="p-1 rounded text-danger hover:bg-danger-bg hover:text-danger cursor-pointer transition-colors"
            title="Delete Bookmark"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      ) : (
        <button
          onClick={() => setIsEditing(true)}
          className="p-1 rounded text-muted hover:text-foreground hover:bg-card-hover cursor-pointer transition-colors"
          title="Add Bookmark"
        >
          <BookmarkIcon className="w-3.5 h-3.5" />
        </button>
      )}
      {errorMsg && (
        <span className="absolute top-full mt-1 right-0 bg-danger text-white text-[8px] px-1.5 py-0.5 rounded shadow z-20">
          {errorMsg}
        </span>
      )}
    </div>
  );
}

interface BookmarkButtonProps {
  sessionId: string;
  eventId: string;
  existingBookmark?: Bookmark;
}

export default function BookmarkButton({ sessionId, eventId, existingBookmark }: BookmarkButtonProps) {
  const createMutation = useCreateBookmark(sessionId);
  const deleteMutation = useDeleteBookmark(sessionId);

  const handleSave = (note: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      createMutation.mutate(
        { eventId, note },
        {
          onSuccess: () => resolve(),
          onError: (err) => reject(err),
        }
      );
    });
  };

  const handleDelete = (): Promise<void> => {
    if (!existingBookmark) return Promise.resolve();
    return new Promise((resolve, reject) => {
      deleteMutation.mutate(
        { bookmarkId: existingBookmark.id },
        {
          onSuccess: () => resolve(),
          onError: (err) => reject(err),
        }
      );
    });
  };

  return (
    <BookmarkButtonPresenter
      existingBookmark={existingBookmark}
      onSave={handleSave}
      onDelete={handleDelete}
      isSaving={createMutation.isPending}
      isDeleting={deleteMutation.isPending}
    />
  );
}

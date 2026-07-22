import { useExportSession } from "../api/hooks";
import { Download, Loader2 } from "lucide-react";
import { useState } from "react";

interface ExportButtonProps {
  sessionId: string;
}

export default function ExportButton({ sessionId }: ExportButtonProps) {
  const exportMutation = useExportSession(sessionId);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleExport = () => {
    setErrorMessage(null);
    exportMutation.mutate(undefined, {
      onError: (err) => {
        setErrorMessage(err.message || "Failed to download export.");
      },
    });
  };

  return (
    <div className="flex flex-col items-end space-y-1">
      <button
        onClick={handleExport}
        disabled={exportMutation.isPending}
        className="h-8 px-3 rounded bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {exportMutation.isPending ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        <span>{exportMutation.isPending ? "Exporting..." : "Export JSON"}</span>
      </button>
      {errorMessage && (
        <span className="text-[10px] text-danger font-mono">{errorMessage}</span>
      )}
    </div>
  );
}

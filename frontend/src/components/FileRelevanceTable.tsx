import type { FileRelevanceOut } from "../api/types";
import { formatTokens } from "../lib/utils";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";

interface FileRelevanceTableProps {
  files: FileRelevanceOut[];
  sortBy: string;
  order: string;
  onSort: (column: "tokens_cost" | "relevance_score") => void;
  onRowClick?: (filePath: string) => void;
}

export default function FileRelevanceTable({
  files,
  sortBy,
  order,
  onSort,
  onRowClick,
}: FileRelevanceTableProps) {
  // Color coding for the relevance score badge
  const getRelevanceBadgeClass = (score: number) => {
    if (score >= 0.6) {
      return "bg-success-bg text-success border-success/30";
    }
    if (score >= 0.2) {
      return "bg-warning-bg text-warning border-warning/30";
    }
    return "bg-danger-bg text-danger border-danger/30 font-bold";
  };

  // Render sorting arrows helper
  const renderSortIcon = (column: "tokens_cost" | "relevance_score") => {
    if (sortBy !== column) {
      return <ArrowUpDown className="w-3 h-3 text-muted ml-1" />;
    }
    return order === "asc" ? (
      <ArrowUp className="w-3 h-3 text-primary ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-primary ml-1" />
    );
  };

  return (
    <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
      <div className="pb-2 border-b border-border/50 select-none mb-3">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          File Relevance Analysis
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead>
            <tr className="border-b border-border bg-card-hover/20 text-muted h-9 select-none">
              <th className="px-4 py-2 font-medium">File Path</th>
              
              <th
                onClick={() => onSort("tokens_cost")}
                className="px-4 py-2 font-medium text-right cursor-pointer hover:text-foreground transition-colors group"
              >
                <div className="inline-flex items-center justify-end w-full">
                  <span>Tokens Cost</span>
                  {renderSortIcon("tokens_cost")}
                </div>
              </th>
              
              <th className="px-4 py-2 font-medium text-right">Symbol Overlap</th>
              <th className="px-4 py-2 font-medium text-right">Embed Sim</th>
              
              <th
                onClick={() => onSort("relevance_score")}
                className="px-4 py-2 font-medium text-center cursor-pointer hover:text-foreground transition-colors group"
              >
                <div className="inline-flex items-center justify-center w-full">
                  <span>Relevance Score</span>
                  {renderSortIcon("relevance_score")}
                </div>
              </th>
              
              <th className="px-4 py-2 text-center font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {files.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-6 text-muted">
                  No file reads recorded for this session.
                </td>
              </tr>
            ) : (
              files.map((file, idx) => (
                <tr
                  key={idx}
                  onClick={() => onRowClick && onRowClick(file.file_path)}
                  className={`hover:bg-card-hover/30 transition-colors h-10 ${onRowClick ? "cursor-pointer" : ""} ${
                    file.is_wasted ? "border-l-2 border-l-danger bg-danger-bg/5" : ""
                  }`}
                >
                  <td className="px-4 py-2 text-foreground font-semibold truncate max-w-[300px]" title={file.file_path}>
                    {file.file_path}
                  </td>
                  <td className="px-4 py-2 text-right text-foreground/90 font-semibold">
                    {formatTokens(file.tokens_cost)}
                  </td>
                  <td className="px-4 py-2 text-right text-muted">
                    {file.symbol_overlap_score.toFixed(3)}
                  </td>
                  <td className="px-4 py-2 text-right text-muted">
                    {file.embedding_similarity_score.toFixed(3)}
                  </td>
                  <td className="px-4 py-2 text-center">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] ${getRelevanceBadgeClass(
                        file.relevance_score
                      )}`}
                    >
                      {file.relevance_score.toFixed(3)}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-center">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        file.is_wasted
                          ? "bg-danger-bg text-danger"
                          : "bg-success-bg text-success"
                      }`}
                    >
                      {file.is_wasted ? "WASTED" : "RELEVANT"}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

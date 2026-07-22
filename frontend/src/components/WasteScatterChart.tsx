import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from "recharts";
import type { FileRelevanceOut } from "../api/types";
import { formatTokens } from "../lib/utils";

interface WasteScatterChartProps {
  files: FileRelevanceOut[];
}

export default function WasteScatterChart({ files }: WasteScatterChartProps) {
  // Configured threshold matching the backend setting
  const WASTED_THRESHOLD = 0.2;

  // Custom Tooltip component for hovering scatter points
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload as FileRelevanceOut;
      return (
        <div className="bg-card border border-border p-3 rounded-lg shadow-lg text-[10px] font-mono max-w-xs space-y-1 select-none">
          <p className="text-primary font-semibold truncate" title={data.file_path}>
            {data.file_path.split("/").pop()}
          </p>
          <p className="text-muted text-[9px] truncate">{data.file_path}</p>
          <div className="h-px bg-border my-1" />
          <p className="text-foreground/90">
            Cost: <span className="text-foreground font-semibold">{formatTokens(data.tokens_cost)}</span> tokens
          </p>
          <p className="text-foreground/90">
            Relevance: <span className="text-foreground font-semibold">{data.relevance_score.toFixed(3)}</span>
          </p>
          <p className={`font-bold mt-1 uppercase text-[9px] ${data.is_wasted ? "text-danger" : "text-success"}`}>
            {data.is_wasted ? "⚠️ Wasted Context" : "✓ Relevant"}
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-80 bg-card border border-border rounded-lg p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between pb-2 border-b border-border/50">
        <span className="text-xs font-mono uppercase tracking-wider text-muted font-medium">
          Context Waste Map (Cost vs Relevance)
        </span>
        <span className="text-[10px] font-mono text-muted">
          Bottom-Right Quadrant = High Cost + Low Relevance
        </span>
      </div>

      <div className="flex-1 w-full mt-4">
        {files.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-xs text-muted font-mono">
            No files available for this session.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
              
              <XAxis
                type="number"
                dataKey="tokens_cost"
                name="Token Cost"
                stroke="#8b949e"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                tickFormatter={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}`}
                label={{
                  value: "Tokens Cost (File Size)",
                  position: "insideBottom",
                  offset: -10,
                  fill: "#8b949e",
                  fontSize: 10,
                  fontFamily: "JetBrains Mono, monospace",
                }}
              />
              
              <YAxis
                type="number"
                dataKey="relevance_score"
                name="Relevance"
                domain={[0, 1]}
                stroke="#8b949e"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                label={{
                  value: "Relevance Score (0 - 1)",
                  angle: -90,
                  position: "insideLeft",
                  offset: 0,
                  fill: "#8b949e",
                  fontSize: 10,
                  fontFamily: "JetBrains Mono, monospace",
                }}
              />
              
              {/* Horizontal line showing the relevance threshold boundary */}
              <ReferenceLine
                y={WASTED_THRESHOLD}
                stroke="#f85149"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{
                  value: "Wasted Threshold (0.20)",
                  fill: "#f85149",
                  fontSize: 9,
                  position: "insideTopRight",
                  fontFamily: "JetBrains Mono, monospace",
                }}
              />

              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: "3 3", stroke: "#8b949e" }} />
              
              <Scatter name="Files" data={files} isAnimationActive={true}>
                {files.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={entry.is_wasted ? "#f85149" : "#3fb950"}
                    className="cursor-pointer hover:scale-125 transition-transform origin-center"
                    r={6}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}


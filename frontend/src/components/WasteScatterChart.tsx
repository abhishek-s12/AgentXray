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
  // Custom Tooltip component for hovering scatter points
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload as FileRelevanceOut;
      return (
        <div className="bg-elevated border border-border-high p-4 rounded-sm shadow-xl text-[10px] font-mono max-w-xs space-y-1.5 select-none animate-in fade-in duration-100">
          <p className="text-primary font-semibold truncate" title={data.file_path}>
            {data.file_path.split("/").pop()}
          </p>
          <p className="text-muted text-[9px] truncate">{data.file_path}</p>
          <div className="h-px bg-border my-1.5" />
          <p className="text-foreground/90 font-tnum">
            Cost: <span className="text-foreground font-medium">{formatTokens(data.tokens_cost)}</span> tokens
          </p>
          <p className="text-foreground/90 font-tnum">
            Relevance: <span className="text-foreground font-medium">{data.relevance_score.toFixed(3)}</span>
          </p>
          <p className={`font-medium mt-2 uppercase text-[9px] inline-flex items-center px-1.5 py-0.5 rounded-sm border ${data.is_wasted ? "bg-danger-bg text-danger border-danger-border" : "bg-success-bg text-success border-success-border"}`}>
            {data.is_wasted ? "⚠️ Wasted Context" : "✓ Relevant"}
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-80 bg-glass shadow-glow rounded-sm p-5 flex flex-col justify-between select-none">
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted font-medium">
          Context Waste Map (Cost vs Relevance)
        </span>
        <span className="text-[9px] font-mono text-muted uppercase">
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
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              
              <XAxis
                type="number"
                dataKey="tokens_cost"
                name="Token Cost"
                stroke="var(--color-muted-darker)"
                fontSize={9}
                fontFamily="var(--font-mono)"
                tickFormatter={(value) => `${value >= 1000 ? `${(value / 1000).toFixed(0)}k` : value}`}
                label={{
                  value: "Tokens Cost (File Size)",
                  position: "insideBottom",
                  offset: -10,
                  fill: "var(--color-muted)",
                  fontSize: 9,
                  fontFamily: "var(--font-mono)",
                }}
              />
              
              <YAxis
                type="number"
                dataKey="relevance_score"
                name="Relevance"
                domain={[0, 1]}
                stroke="var(--color-muted-darker)"
                fontSize={9}
                fontFamily="var(--font-mono)"
                label={{
                  value: "Relevance Score (0 - 1)",
                  angle: -90,
                  position: "insideLeft",
                  offset: 0,
                  fill: "var(--color-muted)",
                  fontSize: 9,
                  fontFamily: "var(--font-mono)",
                }}
              />
              
              {/* Horizontal line showing the relevance threshold boundary */}
              <ReferenceLine
                y={WASTED_THRESHOLD}
                stroke="var(--color-danger)"
                strokeDasharray="4 4"
                strokeWidth={1}
                label={{
                  value: "Wasted Threshold (0.20)",
                  fill: "var(--color-danger)",
                  fontSize: 8,
                  position: "insideTopRight",
                  fontFamily: "var(--font-mono)",
                }}
              />

              {/* Vertical line showing cost/size boundary */}
              <ReferenceLine
                x={5000}
                stroke="var(--color-border-high)"
                strokeDasharray="4 4"
                strokeWidth={1}
                label={{
                  value: "Large File Boundary (5k)",
                  fill: "var(--color-muted)",
                  fontSize: 8,
                  position: "insideTopLeft",
                  fontFamily: "var(--font-mono)",
                }}
              />

              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: "3 3", stroke: "var(--color-muted-darker)" }} />
              
              <Scatter name="Files" data={files} isAnimationActive={true}>
                {files.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={entry.is_wasted ? "var(--color-danger)" : "var(--color-success)"}
                    className="cursor-pointer hover:scale-125 transition-all duration-150 origin-center"
                    r={5}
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


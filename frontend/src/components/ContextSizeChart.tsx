import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
} from "recharts";
import type { ContextResponse } from "../api/types";
import { formatTokens, formatSessionRelativeTime } from "../lib/utils";

interface ContextSizeChartProps {
  contextData?: ContextResponse;
  sessionStartedAt: number;
}

export default function ContextSizeChart({ contextData, sessionStartedAt }: ContextSizeChartProps) {
  const points = contextData?.context_size_over_time || [];
  const peakTokens = contextData?.peak_context_tokens ?? 0;
  const peakAt = contextData?.peak_context_at;

  // Empty state handling
  if (points.length === 0) {
    return (
      <div className="bg-card border border-border rounded-lg p-8 text-center font-mono text-xs text-muted flex flex-col items-center justify-center min-h-[300px]">
        <span className="text-sm font-bold uppercase tracking-wider text-foreground mb-2">
          No Context Data Available
        </span>
        <p className="max-w-md text-muted/80">
          Context tracking wasn't enabled for this session.
        </p>
      </div>
    );
  }

  // Pre-process points to add a relative time string and a formatted token count
  const data = points.map((p) => ({
    ...p,
    relativeTime: formatSessionRelativeTime(p.timestamp - sessionStartedAt),
  }));

  // Find peak point coordinates in the data array
  const peakPoint = data.find((d) => d.timestamp === peakAt) || {
    timestamp: peakAt ?? 0,
    total_tokens_in_context: peakTokens,
    relativeTime: peakAt ? formatSessionRelativeTime(peakAt - sessionStartedAt) : "+0s",
  };

  return (
    <div className="bg-card border border-border rounded-lg p-5 space-y-4 font-mono text-xs select-none">
      <div className="pb-2 border-b border-border/50 flex justify-between items-center">
        <div>
          <span className="text-xs uppercase font-bold text-muted tracking-wider">
            Context Size Over Time
          </span>
        </div>
        <div className="text-[10px] text-muted flex space-x-4">
          <div>
            PEAK: <span className="font-bold text-foreground">{formatTokens(peakTokens)} tokens</span>
          </div>
          {peakAt && (
            <div>
              AT: <span className="font-bold text-foreground">{formatSessionRelativeTime(peakAt - sessionStartedAt)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 20, right: 30, left: 10, bottom: 5 }}
          >
            <defs>
              <linearGradient id="colorTokens" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.5} />
            <XAxis
              dataKey="relativeTime"
              stroke="var(--text)"
              fontSize={10}
              tickLine={false}
            />
            <YAxis
              stroke="var(--text)"
              fontSize={10}
              tickLine={false}
              tickFormatter={(v) => formatTokens(v)}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const p = payload[0].payload;
                  return (
                    <div className="bg-card border border-border rounded p-2.5 shadow-md space-y-1 text-[11px] text-left">
                      <div>
                        Time: <span className="font-bold text-foreground">{p.relativeTime}</span>
                      </div>
                      <div>
                        Tokens: <span className="font-bold text-accent">{formatTokens(p.total_tokens_in_context)}</span>
                      </div>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Area
              type="monotone"
              dataKey="total_tokens_in_context"
              stroke="var(--accent)"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#colorTokens)"
            />
            {peakAt !== null && peakAt !== undefined && (
              <ReferenceDot
                x={peakPoint.relativeTime}
                y={peakPoint.total_tokens_in_context}
                r={5}
                fill="var(--accent)"
                stroke="var(--bg)"
                strokeWidth={2}
                label={{
                  value: `Peak: ${formatTokens(peakTokens)}`,
                  position: "top",
                  fill: "var(--text-h)",
                  fontSize: 10,
                  fontFamily: "ui-monospace, Consolas, monospace",
                  fontWeight: "bold",
                }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

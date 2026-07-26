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
      <div className="bg-card border border-border rounded-sm p-8 text-center font-mono text-xs text-muted flex flex-col items-center justify-center min-h-[300px] shadow-sm">
        <span className="text-[10px] uppercase font-medium text-muted tracking-wider mb-2">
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
    <div className="bg-card border border-border rounded-sm p-5 flex flex-col justify-between font-mono text-xs select-none shadow-sm space-y-4">
      <div className="pb-3 border-b border-border flex justify-between items-center">
        <div>
          <span className="text-[10px] uppercase font-medium text-muted tracking-wider">
            Context Size Over Time
          </span>
        </div>
        <div className="text-[9px] font-mono text-muted uppercase flex space-x-4">
          <div>
            PEAK: <span className="font-semibold text-foreground">{formatTokens(peakTokens)} tokens</span>
          </div>
          {peakAt && (
            <div>
              AT: <span className="font-semibold text-foreground">{formatSessionRelativeTime(peakAt - sessionStartedAt)}</span>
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
                <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.2} />
                <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
            <XAxis
              dataKey="relativeTime"
              stroke="var(--color-muted-darker)"
              fontSize={9}
              fontFamily="var(--font-mono)"
              tickLine={false}
            />
            <YAxis
              stroke="var(--color-muted-darker)"
              fontSize={9}
              fontFamily="var(--font-mono)"
              tickLine={false}
              tickFormatter={(v) => formatTokens(v)}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const p = payload[0].payload;
                  return (
                    <div className="bg-elevated border border-border-high p-4 rounded-sm shadow-xl text-[10px] font-mono max-w-xs space-y-1.5 select-none animate-in fade-in duration-100">
                      <div>
                        Time: <span className="font-medium text-foreground">{p.relativeTime}</span>
                      </div>
                      <div>
                        Tokens: <span className="font-medium text-primary">{formatTokens(p.total_tokens_in_context)}</span>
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
              stroke="var(--color-primary)"
              strokeWidth={1.5}
              fillOpacity={1}
              fill="url(#colorTokens)"
            />
            {peakAt !== null && peakAt !== undefined && (
              <ReferenceDot
                x={peakPoint.relativeTime}
                y={peakPoint.total_tokens_in_context}
                r={4}
                fill="var(--color-primary)"
                stroke="var(--color-background)"
                strokeWidth={1.5}
                label={{
                  value: `Peak: ${formatTokens(peakTokens)}`,
                  position: "top",
                  fill: "var(--color-foreground)",
                  fontSize: 9,
                  fontFamily: "var(--font-mono)",
                  fontWeight: "medium",
                }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

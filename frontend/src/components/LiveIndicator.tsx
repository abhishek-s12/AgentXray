interface LiveIndicatorProps {
  status: "connecting" | "open" | "closed" | "error";
  size?: "sm" | "md";
}

export default function LiveIndicator({ status, size = "md" }: LiveIndicatorProps) {
  const isSm = size === "sm";

  if (status === "closed") return null;

  if (status === "connecting") {
    return (
      <div className={`inline-flex items-center space-x-1.5 px-2 rounded-sm border border-warning-border bg-warning-bg text-warning font-mono font-medium select-none ${isSm ? "h-4 text-[9px]" : "h-5 text-[10px]"}`}>
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-warning opacity-60"></span>
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-warning"></span>
        </span>
        <span>CONNECTING</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={`inline-flex items-center space-x-1.5 px-2 rounded-sm border border-danger-border bg-danger-bg text-danger font-mono font-medium select-none ${isSm ? "h-4 text-[9px]" : "h-5 text-[10px]"}`}>
        <span className="h-1.5 w-1.5 rounded-full bg-danger animate-pulse"></span>
        <span>RECONNECTING...</span>
      </div>
    );
  }

  // Active LIVE status
  return (
    <div className={`inline-flex items-center space-x-1.5 px-2 rounded-sm border border-success-border bg-success-bg text-success font-mono font-medium select-none ${isSm ? "h-4 text-[9px]" : "h-5 text-[10px]"}`}>
      <span className="relative flex h-1.5 w-1.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-60"></span>
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-success"></span>
      </span>
      <span>LIVE</span>
    </div>
  );
}

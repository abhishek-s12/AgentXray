interface LiveIndicatorProps {
  status: "connecting" | "open" | "closed" | "error";
  size?: "sm" | "md";
}

export default function LiveIndicator({ status, size = "md" }: LiveIndicatorProps) {
  const isSm = size === "sm";

  if (status === "closed") return null;

  if (status === "connecting") {
    return (
      <div className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded border border-warning/30 bg-warning-bg text-warning font-semibold select-none leading-none ${isSm ? "text-[9px]" : "text-xs"}`}>
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-warning opacity-75"></span>
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-warning"></span>
        </span>
        <span>CONNECTING</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded border border-danger/30 bg-danger-bg text-danger font-semibold select-none leading-none ${isSm ? "text-[9px]" : "text-xs"}`}>
        <span className="h-1.5 w-1.5 rounded-full bg-danger"></span>
        <span>RECONNECTING...</span>
      </div>
    );
  }

  // Active LIVE status
  return (
    <div className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded border border-success/30 bg-success-bg text-success font-semibold select-none leading-none ${isSm ? "text-[9px]" : "text-xs"}`}>
      <span className="relative flex h-1.5 w-1.5">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-success"></span>
      </span>
      <span>LIVE</span>
    </div>
  );
}

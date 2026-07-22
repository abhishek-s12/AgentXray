export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function formatRelativeTime(timestampMs: number): string {
  const diff = Date.now() - timestampMs;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes !== 1 ? "s" : ""} ago`;
  if (hours < 24) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
  return `${days} day${days !== 1 ? "s" : ""} ago`;
}

export function formatCurrency(amount: number): string {
  if (amount === 0) return "$0.00";
  if (amount < 0.01) {
    // For small micro-cents estimates
    return `$${amount.toFixed(6)}`;
  }
  return `$${amount.toFixed(2)}`;
}

export function formatTokens(count: number): string {
  return new Intl.NumberFormat("en-US").format(count);
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "-";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function formatSessionRelativeTime(ms: number): string {
  if (ms <= 0) return "+0s";
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes > 0) {
    return `+${minutes}m ${remainingSeconds}s`;
  }
  return `+${seconds}s`;
}


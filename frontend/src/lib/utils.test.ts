import { describe, it, expect } from "vitest";
import {
  formatRelativeTime,
  formatCurrency,
  formatTokens,
  formatDuration,
} from "./utils";

describe("formatRelativeTime", () => {
  it("formats relative time strings correctly", () => {
    const now = Date.now();
    
    // Just now (<60s)
    expect(formatRelativeTime(now - 5000)).toBe("just now");
    
    // Minutes
    expect(formatRelativeTime(now - 60000)).toBe("1 minute ago");
    expect(formatRelativeTime(now - 120000)).toBe("2 minutes ago");
    
    // Hours
    expect(formatRelativeTime(now - 3600000)).toBe("1 hour ago");
    expect(formatRelativeTime(now - 7200000)).toBe("2 hours ago");
    
    // Days
    expect(formatRelativeTime(now - 86400000)).toBe("1 day ago");
    expect(formatRelativeTime(now - 172800000)).toBe("2 days ago");
  });
});

describe("formatCurrency", () => {
  it("formats standard and micro-cents currency amounts", () => {
    // Standard cents
    expect(formatCurrency(1.5)).toBe("$1.50");
    expect(formatCurrency(12.345)).toBe("$12.35");
    
    // Micro USD (6 decimals)
    expect(formatCurrency(0.00375)).toBe("$0.003750");
    expect(formatCurrency(0.000015)).toBe("$0.000015");
    
    // Zero
    expect(formatCurrency(0)).toBe("$0.00");
  });
});

describe("formatTokens", () => {
  it("groups tokens with commas formatting", () => {
    expect(formatTokens(1500)).toBe("1,500");
    expect(formatTokens(2500000)).toBe("2,500,000");
    expect(formatTokens(0)).toBe("0");
  });
});

describe("formatDuration", () => {
  it("formats duration milliseconds or seconds correctly", () => {
    expect(formatDuration(350)).toBe("350ms");
    expect(formatDuration(1500)).toBe("1.50s");
    expect(formatDuration(null)).toBe("-");
    expect(formatDuration(undefined)).toBe("-");
  });
});

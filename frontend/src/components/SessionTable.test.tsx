import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import SessionTable from "./SessionTable";
import type { SessionSummary } from "../api/types";

const mockSessions: SessionSummary[] = [
  {
    session_id: "session-green",
    started_at: Date.now() - 10000,
    ended_at: Date.now(),
    is_live: false,
    total_tokens_in: 100,
    total_tokens_out: 50,
    file_count: 2,
    wasted_context_pct: 10.0, // < 15% Green
    estimated_cost_usd: 0.001,
    provider: "anthropic",
  },
  {
    session_id: "session-yellow",
    started_at: Date.now() - 20000,
    ended_at: Date.now(),
    is_live: false,
    total_tokens_in: 200,
    total_tokens_out: 100,
    file_count: 3,
    wasted_context_pct: 25.0, // 15-40% Yellow
    estimated_cost_usd: 0.002,
    provider: "anthropic",
  },
  {
    session_id: "session-red",
    started_at: Date.now() - 30000,
    ended_at: Date.now(),
    is_live: false,
    total_tokens_in: 300,
    total_tokens_out: 150,
    file_count: 4,
    wasted_context_pct: 50.0, // > 40% Red
    estimated_cost_usd: 0.003,
    provider: "anthropic",
  },
];

describe("SessionTable Component", () => {
  it("applies the correct text-color styling class according to wasted percentage ranges", () => {
    const onSelectMock = vi.fn();
    render(<SessionTable sessions={mockSessions} onSelectSession={onSelectMock} />);

    // Under 15% should have green styling
    const greenBadge = screen.getByText("10.0%");
    expect(greenBadge).toHaveClass("text-success");

    // 15% to 40% should have warning/yellow styling
    const yellowBadge = screen.getByText("25.0%");
    expect(yellowBadge).toHaveClass("text-warning");

    // Over 40% should have danger/red styling
    const redBadge = screen.getByText("50.0%");
    expect(redBadge).toHaveClass("text-danger");
  });
});

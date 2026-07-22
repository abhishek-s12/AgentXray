import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import CostByProviderTable from "./CostByProviderTable";
import type { ProviderCostBreakdown } from "../api/types";

describe("CostByProviderTable Component", () => {
  it("renders collapsed by default with a show toggle when there is exactly one provider entry", () => {
    const singleData: ProviderCostBreakdown[] = [
      {
        provider: "anthropic",
        model: "claude-3-5-sonnet",
        tokens_in: 1000,
        tokens_out: 500,
        reasoning_tokens: 0,
        cost_usd: 0.0105
      }
    ];

    render(<CostByProviderTable costByProvider={singleData} />);

    // Table container should NOT be visible by default (collapsed)
    expect(screen.queryByTestId("breakdown-table-container")).toBeNull();

    // Locate the toggle button and click it
    const toggleBtn = screen.getByTestId("toggle-breakdown-btn");
    expect(toggleBtn.textContent).toBe("Show Breakdown");
    fireEvent.click(toggleBtn);

    // Now the table container should be visible
    expect(screen.getByTestId("breakdown-table-container")).toBeDefined();
    expect(toggleBtn.textContent).toBe("Hide Breakdown");

    // Click again to collapse
    fireEvent.click(toggleBtn);
    expect(screen.queryByTestId("breakdown-table-container")).toBeNull();
  });

  it("renders expanded by default without a toggle button when there are multiple entries", () => {
    const multiData: ProviderCostBreakdown[] = [
      {
        provider: "anthropic",
        model: "claude-3-5-sonnet",
        tokens_in: 1000,
        tokens_out: 500,
        reasoning_tokens: 0,
        cost_usd: 0.0105
      },
      {
        provider: "openai",
        model: "gpt-4o",
        tokens_in: 2000,
        tokens_out: 1000,
        reasoning_tokens: 200,
        cost_usd: 0.02
      }
    ];

    render(<CostByProviderTable costByProvider={multiData} />);

    // Table container should be immediately visible (expanded)
    expect(screen.getByTestId("breakdown-table-container")).toBeDefined();

    // Toggle button should not be rendered
    expect(screen.queryByTestId("toggle-breakdown-btn")).toBeNull();
  });
});

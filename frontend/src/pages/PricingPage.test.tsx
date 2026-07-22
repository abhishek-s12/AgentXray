import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "../test/setup";
import PricingPage from "./PricingPage";

const mockPricingData = [
  {
    provider: "openai",
    model: "gpt-4o",
    input_price_per_million: 5.0,
    output_price_per_million: 15.0,
    reasoning_price_per_million: null,
    effective_from: 1710000000000
  },
  {
    provider: "anthropic",
    model: "claude-3-5-sonnet",
    input_price_per_million: 3.0,
    output_price_per_million: 15.0,
    reasoning_price_per_million: null,
    effective_from: 1710000000000
  },
  {
    provider: "openai",
    model: "gpt-4o-mini",
    input_price_per_million: 0.15,
    output_price_per_million: 0.6,
    reasoning_price_per_million: null,
    effective_from: 1710000000000
  }
];

describe("PricingPage Component", () => {
  beforeEach(() => {
    server.use(
      http.get("*/providers/pricing", () => {
        return HttpResponse.json(mockPricingData);
      })
    );
  });

  it("groups models by provider and sorts groups alphabetically", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <PricingPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Wait for the mock API call to resolve and display elements
    await waitFor(() => {
      expect(screen.getByTestId("pricing-group-anthropic")).toBeInTheDocument();
      expect(screen.getByTestId("pricing-group-openai")).toBeInTheDocument();
    });

    // Check headings
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings[0]).toHaveTextContent("anthropic Models");
    expect(headings[1]).toHaveTextContent("openai Models");

    // Check that OpenAI group contains both gpt-4o and gpt-4o-mini in sorted order
    const openaiGroup = screen.getByTestId("pricing-group-openai");
    expect(openaiGroup).toHaveTextContent("gpt-4o");
    expect(openaiGroup).toHaveTextContent("gpt-4o-mini");

    // Retrieve row cells to check alphabetical ordering: gpt-4o should appear before gpt-4o-mini
    const rows = screen.getAllByTestId("pricing-row");
    // Row 0 is for Claude, Row 1 is for gpt-4o, Row 2 is for gpt-4o-mini
    expect(rows[1]).toHaveTextContent("gpt-4o");
    expect(rows[2]).toHaveTextContent("gpt-4o-mini");
  });
});

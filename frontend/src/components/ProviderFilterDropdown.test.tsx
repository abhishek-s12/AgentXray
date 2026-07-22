import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import SessionListPage from "../pages/SessionListPage";
import * as hooks from "../api/hooks";

// Mock the useSessions hook to monitor its calls
vi.mock("../api/hooks", async () => {
  const actual = await vi.importActual("../api/hooks");
  return {
    ...actual,
    useSessions: vi.fn(() => ({
      data: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    })),
  };
});

describe("ProviderFilterDropdown Integration in SessionListPage", () => {
  it("renders the provider dropdown, updates value, and calls useSessions with provider name", () => {
    const queryClient = new QueryClient();
    
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/"]}>
          <SessionListPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Locate the select element via data-testid
    const select = screen.getByTestId("provider-filter-select") as HTMLSelectElement;
    expect(select.value).toBe("");

    // Simulate choosing "OpenAI"
    fireEvent.change(select, { target: { value: "openai" } });

    // Assert select state has updated
    expect(select.value).toBe("openai");

    // Verify useSessions is triggered with 'openai' as the filter parameter
    expect(hooks.useSessions).toHaveBeenCalledWith(50, 0, "openai");
  });
});


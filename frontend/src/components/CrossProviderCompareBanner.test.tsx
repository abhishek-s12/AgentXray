import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import CrossProviderCompareBanner from "./CrossProviderCompareBanner";

describe("CrossProviderCompareBanner Component", () => {
  it("renders correctly with providers and models", () => {
    render(
      <CrossProviderCompareBanner
        provider1="anthropic"
        provider2="openai"
        model1="claude-3-5-sonnet"
        model2="gpt-4o"
      />
    );

    // Verify banner text shows provider and model labels
    expect(screen.getByTestId("cross-provider-compare-banner")).toBeDefined();
    expect(screen.getByText(/anthropic \(claude-3-5-sonnet\)/i)).toBeDefined();
    expect(screen.getByText(/openai \(gpt-4o\)/i)).toBeDefined();
  });

  it("handles null/missing models gracefully without showing placeholder string 'null'", () => {
    render(
      <CrossProviderCompareBanner
        provider1="gemini"
        provider2="ollama"
        model1={null}
        model2={undefined}
      />
    );

    expect(screen.getByTestId("cross-provider-compare-banner")).toBeDefined();
    // It should display raw provider name only
    expect(screen.getByText(/gemini/i)).toBeDefined();
    expect(screen.getByText(/ollama/i)).toBeDefined();
    // It should not display "null" or "undefined" as a model string
    expect(screen.queryByText(/null/i)).toBeNull();
    expect(screen.queryByText(/undefined/i)).toBeNull();
  });
});

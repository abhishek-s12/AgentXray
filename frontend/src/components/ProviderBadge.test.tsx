import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import ProviderBadge from "./ProviderBadge";

describe("ProviderBadge Component", () => {
  it("renders correctly without model prop", () => {
    render(<ProviderBadge provider="anthropic" />);
    const badge = screen.getByText("Anthropic");
    expect(badge).toBeDefined();
    // Verify there is no separator
    expect(screen.queryByText("·")).toBeNull();
  });

  it("renders correctly with model prop", () => {
    render(<ProviderBadge provider="openai" model="gpt-4o" />);
    expect(screen.getByText("OpenAI")).toBeDefined();
    expect(screen.getByText("·")).toBeDefined();
    expect(screen.getByText("gpt-4o")).toBeDefined();
  });

  it("renders correctly with unknown provider using fallback styles and name", () => {
    render(<ProviderBadge provider="UnknownProvider" model="deep-thinker" />);
    // The literal provider name should be displayed
    expect(screen.getByText("UnknownProvider")).toBeDefined();
    expect(screen.getByText("·")).toBeDefined();
    expect(screen.getByText("deep-thinker")).toBeDefined();
  });
});

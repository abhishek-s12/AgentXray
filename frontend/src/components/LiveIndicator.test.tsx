import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import LiveIndicator from "./LiveIndicator";

describe("LiveIndicator Component", () => {
  it("should render nothing when status is closed", () => {
    const { container } = render(<LiveIndicator status="closed" />);
    expect(container.firstChild).toBeNull();
  });

  it('should render CONNECTING badge when status is connecting', () => {
    render(<LiveIndicator status="connecting" />);
    expect(screen.getByText("CONNECTING")).toBeInTheDocument();
  });

  it('should render LIVE badge when status is open', () => {
    render(<LiveIndicator status="open" />);
    expect(screen.getByText("LIVE")).toBeInTheDocument();
  });

  it('should render RECONNECTING badge when status is error', () => {
    render(<LiveIndicator status="error" />);
    expect(screen.getByText("RECONNECTING...")).toBeInTheDocument();
  });
});

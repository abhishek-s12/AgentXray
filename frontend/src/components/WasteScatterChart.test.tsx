import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import WasteScatterChart from "./WasteScatterChart";

// Mock Recharts ResponsiveContainer to override JSDOM layout limit issues
vi.mock("recharts", async () => {
  const original = await vi.importActual("recharts") as any;
  return {
    ...original,
    ResponsiveContainer: ({ children }: any) => (
      <div style={{ width: 500, height: 300 }}>{children}</div>
    ),
  };
});

describe("WasteScatterChart Component", () => {
  it("renders empty state placeholder when no files are provided", () => {
    render(<WasteScatterChart files={[]} />);
    expect(screen.getByText("No files available for this session.")).toBeInTheDocument();
  });

  it("renders correctly with points and updates with dynamic appends", () => {
    const initialFiles = [
      {
        file_path: "src/main.py",
        tokens_cost: 1000,
        symbol_overlap_score: 0.8,
        embedding_similarity_score: 0.8,
        relevance_score: 0.8,
        is_wasted: false,
      },
    ];

    const { rerender } = render(<WasteScatterChart files={initialFiles} />);
    expect(screen.queryByText("No files available for this session.")).toBeNull();

    // Rerender with an appended files list
    const updatedFiles = [
      ...initialFiles,
      {
        file_path: "src/utils.py",
        tokens_cost: 5000,
        symbol_overlap_score: 0.05,
        embedding_similarity_score: 0.05,
        relevance_score: 0.05,
        is_wasted: true,
      },
    ];

    rerender(<WasteScatterChart files={updatedFiles} />);
    expect(screen.queryByText("No files available for this session.")).toBeNull();
  });
});

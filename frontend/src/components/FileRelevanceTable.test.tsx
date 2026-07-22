import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import FileRelevanceTable from "./FileRelevanceTable";
import type { FileRelevanceOut } from "../api/types";

const mockFiles: FileRelevanceOut[] = [
  {
    file_path: "src/wasted.py",
    tokens_cost: 1000,
    symbol_overlap_score: 0.0,
    embedding_similarity_score: 0.1,
    relevance_score: 0.05,
    is_wasted: true, // Wasted
  },
  {
    file_path: "src/relevant.py",
    tokens_cost: 2000,
    symbol_overlap_score: 0.8,
    embedding_similarity_score: 0.7,
    relevance_score: 0.75,
    is_wasted: false, // Relevant
  },
];

describe("FileRelevanceTable Component", () => {
  it("applies border-l-danger left-border styling if a file is flagged as wasted", () => {
    const onSortMock = vi.fn();
    render(
      <FileRelevanceTable
        files={mockFiles}
        sortBy="tokens_cost"
        order="desc"
        onSort={onSortMock}
      />
    );

    // Get tr rows
    const wastedRow = screen.getByText("src/wasted.py").closest("tr");
    const relevantRow = screen.getByText("src/relevant.py").closest("tr");

    expect(wastedRow).toHaveClass("border-l-2");
    expect(wastedRow).toHaveClass("border-l-danger");

    expect(relevantRow).not.toHaveClass("border-l-2");
    expect(relevantRow).not.toHaveClass("border-l-danger");
  });
});

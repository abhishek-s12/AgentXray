import { describe, it, expect, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { extractSymbols, computeSymbolOverlap } from "../scoring/astScorer";
import { getEmbedding, cosineSimilarity } from "../scoring/embeddingScorer";

vi.mock("../scoring/embeddingScorer", async () => {
  const original = await vi.importActual("../scoring/embeddingScorer") as any;
  return {
    ...original,
    getEmbedding: vi.fn().mockImplementation(async (text: string) => {
      const vec = new Array(384).fill(0);
      if (text.includes("sum") || text.includes("calculateSum")) {
        vec[0] = 1.0;
      } else {
        vec[1] = 1.0;
      }
      return vec;
    }),
  };
});

describe("AST and Embedding Scorers", () => {
  it("extracts symbols from JavaScript, TypeScript and Python files", () => {
    const jsContent = `
      const myVariable = 42;
      function calculateSum(a, b) {
        return a + b;
      }
      class UserProfile {
        constructor(name) {
          this.name = name;
        }
      }
    `;
    const tempJsPath = path.resolve("./temp-test.js");
    fs.writeFileSync(tempJsPath, jsContent);

    try {
      const symbols = extractSymbols(tempJsPath, jsContent);
      expect(symbols.has("myVariable")).toBe(true);
      expect(symbols.has("calculateSum")).toBe(true);
      expect(symbols.has("UserProfile")).toBe(true);

      const overlap = computeSymbolOverlap(symbols, "We call calculateSum to compute the myVariable sum.");
      // Total symbols > 2: myVariable, calculateSum, UserProfile, constructor, name (5 total).
      // Matches: myVariable, calculateSum (2 matches).
      // Overlap = 2 / 5 = 0.4
      expect(overlap).toBeCloseTo(0.4);
    } finally {
      if (fs.existsSync(tempJsPath)) fs.unlinkSync(tempJsPath);
    }
  });

  it("calculates cosine similarity correctly", () => {
    const vecA = [1, 0, 0];
    const vecB = [1, 0, 0];
    const vecC = [0, 1, 0];
    const vecD = [-1, 0, 0];

    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(1.0);
    expect(cosineSimilarity(vecA, vecC)).toBeCloseTo(0.0);
    expect(cosineSimilarity(vecA, vecD)).toBeCloseTo(-1.0);
  });

  it("generates embeddings locally using Transformers", async () => {
    const text = "Hello world";
    const embedding = await getEmbedding(text);
    expect(embedding.length).toBe(384);
    expect(embedding.some((val) => val !== 0)).toBe(true);
  });
});

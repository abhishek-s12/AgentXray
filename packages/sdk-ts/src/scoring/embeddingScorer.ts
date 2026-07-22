import { pipeline } from "@xenova/transformers";

let extractorPromise: any = null;

async function getExtractor() {
  if (!extractorPromise) {
    // Feature extraction pipeline using the ONNX-converted all-MiniLM-L6-v2 model
    extractorPromise = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return extractorPromise;
}

export async function getEmbedding(text: string): Promise<number[]> {
  try {
    const extractor = await getExtractor();
    const output = await extractor(text, { pooling: "mean", normalize: true });
    return Array.from(output.data);
  } catch (error) {
    console.error("[AgentXray] Failed to generate embedding locally", error);
    // Return a dummy 384-dimensional vector as a fallback in case ONNX load fails
    return new Array(384).fill(0);
  }
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0.0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0.0;

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

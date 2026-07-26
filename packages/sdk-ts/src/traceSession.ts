import { randomUUID } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { settings } from "./config";
import { EventOut, FileRelevanceOut } from "./types";
import { RetryQueue } from "./ingestion/retry";
import { extractSymbols, computeSymbolOverlap } from "./scoring/astScorer";
import { getEmbedding, cosineSimilarity } from "./scoring/embeddingScorer";
import { wrapAnthropicClient } from "./providers/anthropic";
import { wrapOpenAIClient } from "./providers/openai";

export const retryQueue = new RetryQueue();

export interface AgentXraySession {
  recordFileRead(filePath: string): void;
  recordContextChange(
    itemType: "file" | "tool_output" | "memory" | "system_prompt" | "conversation_turn",
    itemRef: string,
    tokens: number,
    added: boolean,
    reason: string
  ): void;
  wrapAnthropic(client: any): any;
  wrapOpenAI(client: any): any;
}

export class AgentXraySessionImpl implements AgentXraySession {
  public sessionId: string;
  public sessionName: string;
  public startedAt: number;
  private readFiles = new Set<string>();
  private events: EventOut[] = [];

  constructor(sessionName: string) {
    this.sessionName = sessionName;
    this.sessionId = `sess-ts-${randomUUID()}`;
    this.startedAt = Date.now();
  }

  recordFileRead(filePath: string): void {
    const absolutePath = path.resolve(filePath);
    this.readFiles.add(absolutePath);

    this.addEvent({
      id: `evt-fr-${randomUUID()}`,
      session_id: this.sessionId,
      parent_id: null,
      type: "FileRead",
      timestamp: Date.now(),
      duration_ms: 0,
      metadata: { filePath: absolutePath },
    });
  }

  recordContextChange(
    itemType: "file" | "tool_output" | "memory" | "system_prompt" | "conversation_turn",
    itemRef: string,
    tokens: number,
    added: boolean,
    reason: string
  ): void {
    this.addEvent({
      id: `evt-ctx-${randomUUID()}`,
      session_id: this.sessionId,
      parent_id: null,
      type: added ? "PromptStarted" : "PromptFinished",
      timestamp: Date.now(),
      duration_ms: 0,
      tokens_in: added ? tokens : 0,
      tokens_out: added ? 0 : tokens,
      metadata: {
        itemType,
        itemRef,
        added,
        reason,
        tokens,
      },
    });
  }

  addEvent(event: EventOut): void {
    event.session_id = this.sessionId;
    if (!event.metadata) {
      event.metadata = {};
    }
    event.metadata.workspace_id = process.cwd().replace(/\\/g, "/");
    this.events.push(event);
  }

  getEvents(): EventOut[] {
    return this.events;
  }

  wrapAnthropic(client: any): any {
    return wrapAnthropicClient(client, this);
  }

  wrapOpenAI(client: any): any {
    return wrapOpenAIClient(client, this);
  }

  async close(errorOccurred = false): Promise<void> {
    const endedAt = Date.now();

    try {
      // Find final response text from Assistant events
      let finalResponseText = "";
      const sortedEvents = [...this.events].sort((a, b) => a.timestamp - b.timestamp);

      for (const evt of sortedEvents) {
        if (evt.type === "ResponseFinished" && evt.metadata?.response) {
          finalResponseText = String(evt.metadata.response);
        } else if (evt.type === "ResponseFinished" && evt.metadata?.text) {
          finalResponseText = String(evt.metadata.text);
        }
      }

      const fileRelevanceRows: FileRelevanceOut[] = [];

      if (finalResponseText && this.readFiles.size > 0) {
        const responseEmbedding = await getEmbedding(finalResponseText);

        for (const filePath of this.readFiles) {
          if (!fs.existsSync(filePath)) continue;

          try {
            const content = fs.readFileSync(filePath, "utf8");
            const symbols = extractSymbols(filePath, content);
            const symbolOverlap = computeSymbolOverlap(symbols, finalResponseText);

            const fileEmbedding = await getEmbedding(content);
            const embeddingSimilarity = cosineSimilarity(fileEmbedding, responseEmbedding);

            const relevanceScore = symbolOverlap * 0.7 + embeddingSimilarity * 0.3;
            const isWasted = relevanceScore < settings.wastedRelevanceThreshold;

            // Heuristic token estimation (1 token ≈ 4 characters)
            const tokensCost = Math.ceil(content.length / 4);

            const matchingEvent = this.events.find((e) => e.type === "ResponseFinished");
            const eventId = matchingEvent ? matchingEvent.id : `evt-fallback-${randomUUID()}`;

            // Make the path relative to process working directory to match Python SDK behavior
            const relativePath = path.relative(process.cwd(), filePath).replace(/\\/g, "/");

            fileRelevanceRows.push({
              id: `fr-ts-${randomUUID()}`,
              session_id: this.sessionId,
              event_id: eventId,
              file_path: relativePath,
              tokens_cost: tokensCost,
              symbol_overlap_score: symbolOverlap,
              embedding_similarity_score: embeddingSimilarity,
              relevance_score: relevanceScore,
              is_wasted: isWasted,
            });
          } catch (fileErr) {
            console.error(`[AgentXray] Failed to score file: ${filePath}`, fileErr);
          }
        }
      }

      // Enqueue telemetry payload
      await retryQueue.enqueueEvents(this.events);
      if (fileRelevanceRows.length > 0) {
        await retryQueue.enqueueFileRelevance(fileRelevanceRows);
      }
      await retryQueue.enqueueSessionEnd(this.sessionId, endedAt);
    } catch (closeErr) {
      console.error("[AgentXray] Error during session close scoring and enqueue", closeErr);
    }
  }
}

export async function traceSession<T>(
  name: string,
  fn: (session: AgentXraySession) => Promise<T>
): Promise<T> {
  const session = new AgentXraySessionImpl(name);

  try {
    const result = await fn(session);
    await session.close(false);
    return result;
  } catch (error) {
    await session.close(true);
    throw error;
  }
}

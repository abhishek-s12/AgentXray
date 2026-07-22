import { IngestionClient } from "./client";
import { EventOut, FileRelevanceOut } from "../types";

export interface QueueItem {
  type: "event" | "relevance" | "session-end";
  data: any;
  attempts: number;
}

export class RetryQueue {
  private queue: QueueItem[] = [];
  private processing = false;
  private client = new IngestionClient();
  private maxAttempts = 5;
  private baseDelayMs = 100; // Shorter base delay for testing, scaled exponentially

  constructor(maxAttempts = 5, baseDelayMs = 100) {
    this.maxAttempts = maxAttempts;
    this.baseDelayMs = baseDelayMs;
  }

  async enqueueEvents(events: EventOut[]): Promise<void> {
    if (events.length === 0) return;
    this.queue.push({
      type: "event",
      data: events,
      attempts: 0,
    });
    this.triggerProcess();
  }

  async enqueueFileRelevance(rows: FileRelevanceOut[]): Promise<void> {
    if (rows.length === 0) return;
    this.queue.push({
      type: "relevance",
      data: rows,
      attempts: 0,
    });
    this.triggerProcess();
  }

  async enqueueSessionEnd(sessionId: string, endedAt: number): Promise<void> {
    this.queue.push({
      type: "session-end",
      data: { sessionId, endedAt },
      attempts: 0,
    });
    this.triggerProcess();
  }

  private triggerProcess(): void {
    if (this.processing) return;
    this.processing = true;
    // Run queue processing asynchronously
    this.processQueue().catch((err) => {
      console.error("[AgentXray] Queue processing uncaught exception", err);
    });
  }

  private async processQueue(): Promise<void> {
    while (this.queue.length > 0) {
      const item = this.queue[0];

      try {
        if (item.type === "event") {
          await this.client.ingestEvents(item.data);
        } else if (item.type === "relevance") {
          await this.client.ingestFileRelevance(item.data);
        } else if (item.type === "session-end") {
          await this.client.endSession(item.data.sessionId, item.data.endedAt);
        }

        // Successfully processed, remove from queue
        this.queue.shift();
      } catch (error) {
        item.attempts++;
        if (item.attempts >= this.maxAttempts) {
          console.error(`[AgentXray] Ingestion item failed after ${item.attempts} attempts. Dropping.`, error);
          this.queue.shift();
        } else {
          // Exponential backoff: baseDelayMs * 2^(attempts - 1)
          const delay = this.baseDelayMs * Math.pow(2, item.attempts - 1);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
    this.processing = false;
  }

  async waitForDrain(): Promise<void> {
    const start = Date.now();
    while (this.queue.length > 0 || this.processing) {
      // Avoid infinite loop if backend is permanently down
      if (Date.now() - start > 10000) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  clear(): void {
    this.queue = [];
    this.processing = false;
  }

  getQueueLength(): number {
    return this.queue.length;
  }
}

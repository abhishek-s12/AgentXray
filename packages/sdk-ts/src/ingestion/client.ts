import { settings } from "../config";
import { EventOut, FileRelevanceOut } from "../types";

export class IngestionClient {
  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (settings.ingestToken) {
      headers["Authorization"] = `Bearer ${settings.ingestToken}`;
    }
    return headers;
  }

  async ingestEvents(events: EventOut[]): Promise<any> {
    const url = `${settings.apiBaseUrl.replace(/\/$/, "")}/ingest/events`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ events }),
    });

    if (!res.ok) {
      throw new Error(`Ingest events failed with status ${res.status}: ${await res.text()}`);
    }

    return res.json();
  }

  async ingestFileRelevance(rows: FileRelevanceOut[]): Promise<any> {
    const url = `${settings.apiBaseUrl.replace(/\/$/, "")}/ingest/file-relevance`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ rows }),
    });

    if (!res.ok) {
      throw new Error(`Ingest file relevance failed with status ${res.status}: ${await res.text()}`);
    }

    return res.json();
  }

  async endSession(sessionId: string, endedAt: number): Promise<any> {
    const url = `${settings.apiBaseUrl.replace(/\/$/, "")}/ingest/session-end`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify({ session_id: sessionId, ended_at: endedAt }),
    });

    if (!res.ok) {
      throw new Error(`End session failed with status ${res.status}: ${await res.text()}`);
    }

    return res.json();
  }
}

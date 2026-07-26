import * as vscode from "vscode";

export interface SessionSummary {
  session_id: string;
  started_at: number;
  ended_at: number | null;
  is_live: boolean;
  total_tokens_in: number;
  total_tokens_out: number;
  file_count: number;
  wasted_context_pct: number;
  estimated_cost_usd: number;
  provider: string;
}

export interface EventOut {
  id: string;
  session_id?: string | null;
  parent_id: string | null;
  type: string;
  timestamp: number;
  duration_ms: number | null;
  tokens_in?: number | null;
  tokens_out?: number | null;
  metadata: Record<string, any>;
  provider?: string | null;
  model?: string | null;
  reasoning_tokens?: number | null;
}

export interface FileRelevanceOut {
  file_path: string;
  tokens_cost: number;
  symbol_overlap_score: number;
  embedding_similarity_score: number;
  relevance_score: number;
  is_wasted: boolean;
}

export interface SessionDetail {
  session_id: string;
  total_tokens: number;
  total_tokens_wasted: number;
  wasted_context_pct: number;
  top_wasted_files: { file_path: string; tokens_cost: number; relevance_score: number }[];
  estimated_cost_usd: number;
  cost_by_provider: {
    provider: string;
    model: string | null;
    tokens_in: number;
    tokens_out: number;
    reasoning_tokens: number;
    cost_usd: number;
  }[];
}

export interface BookmarkOut {
  id: string;
  session_id: string;
  event_id: string;
  note: string;
  created_at: number;
}

export interface WasteFinding {
  id: string;
  session_id: string;
  rule_id: string;
  title: string;
  description: string;
  severity: "low" | "medium" | "high";
  metadata: Record<string, any>;
}

export class ApiClient {
  private static secrets: vscode.SecretStorage | null = null;
  private static tokenCache: string | null = null;

  public static init(context: vscode.ExtensionContext) {
    this.secrets = context.secrets;
    this.tokenCache = null;
  }

  private static getApiBaseUrl(): string {
    const config = vscode.workspace.getConfiguration("agentxray");
    return (config.get<string>("apiBaseUrl") || "http://localhost:8000").replace(/\/+$/, "");
  }

  public static async getIngestToken(): Promise<string> {
    if (this.tokenCache !== null) {
      return this.tokenCache;
    }
    if (this.secrets) {
      const token = await this.secrets.get("agentxray.ingestToken");
      if (token) {
        this.tokenCache = token;
        return token;
      }
    }
    return "local-dev-token"; // Fallback to local-dev-token if not set
  }

  public static async setIngestToken(token: string): Promise<void> {
    this.tokenCache = token;
    if (this.secrets) {
      await this.secrets.store("agentxray.ingestToken", token);
    }
  }

  private static async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const baseUrl = this.getApiBaseUrl();
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const url = `${baseUrl}${cleanPath}`;

    const token = await this.getIngestToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((options.headers as Record<string, string>) || {}),
    };

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      ...options,
      headers,
    });

    if (!res.ok) {
      let detail = `HTTP error ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.detail) {
          detail = errJson.detail;
        }
      } catch {}
      throw new Error(detail);
    }

    if (res.status === 204) {
      return {} as T;
    }

    return (await res.json()) as T;
  }

  public static async getSessions(): Promise<SessionSummary[]> {
    return this.request<SessionSummary[]>("/sessions");
  }

  public static async getSessionTimeline(sessionId: string): Promise<EventOut[]> {
    return this.request<EventOut[]>(`/sessions/${sessionId}/timeline`);
  }

  public static async getSessionSummary(sessionId: string): Promise<SessionDetail> {
    return this.request<SessionDetail>(`/sessions/${sessionId}/summary`);
  }

  public static async getSessionFiles(sessionId: string): Promise<FileRelevanceOut[]> {
    return this.request<FileRelevanceOut[]>(`/sessions/${sessionId}/files`);
  }

  public static async getBookmarks(sessionId: string): Promise<BookmarkOut[]> {
    return this.request<BookmarkOut[]>(`/sessions/${sessionId}/bookmarks`);
  }

  public static async addBookmark(sessionId: string, eventId: string, note: string): Promise<BookmarkOut> {
    return this.request<BookmarkOut>(`/sessions/${sessionId}/bookmarks`, {
      method: "POST",
      body: JSON.stringify({ event_id: eventId, note }),
    });
  }

  public static async deleteBookmark(bookmarkId: string): Promise<void> {
    await this.request<void>(`/bookmarks/${bookmarkId}`, {
      method: "DELETE",
    });
  }

  public static async getWasteFindings(sessionId: string): Promise<WasteFinding[]> {
    return this.request<WasteFinding[]>(`/sessions/${sessionId}/waste-findings`);
  }

  public static async runOptimization(sessionId: string, budget: number, compressWithLlm: boolean, confirm: boolean): Promise<any> {
    return this.request<any>(`/sessions/${sessionId}/optimize/analyze`, {
      method: "POST",
      body: JSON.stringify({ token_budget: budget, compress_with_llm: compressWithLlm, confirm }),
    });
  }
}

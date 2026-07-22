import type { WsMessage } from "./types";

export interface WebSocketClientOptions {
  sessionId: string;
  onMessage: (msg: WsMessage) => void;
  onStatusChange: (status: "connecting" | "open" | "closed" | "error") => void;
}

export class WebSocketClient {
  private ws: WebSocket | null = null;
  private options: WebSocketClientOptions;
  private attempt = 0;
  private maxAttempts = 5;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosedIntentionally = false;

  constructor(options: WebSocketClientOptions) {
    this.options = options;
  }

  connect() {
    this.isClosedIntentionally = false;
    this.options.onStatusChange("connecting");

    const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
    const wsBase = apiBase.replace(/^http/, "ws");
    const token = import.meta.env.VITE_INGEST_TOKEN || "local-dev-token";
    const url = `${wsBase}/ws/sessions/${this.options.sessionId}?token=${encodeURIComponent(token)}`;

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.attempt = 0;
        this.options.onStatusChange("open");
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsMessage;
          this.options.onMessage(msg);
        } catch (err) {
          console.error("Failed to parse WebSocket message:", err);
        }
      };

      this.ws.onclose = (event) => {
        this.ws = null;
        if (this.isClosedIntentionally) {
          this.options.onStatusChange("closed");
          return;
        }

        // Close code 4001 indicates auth validation failure on backend
        if (event.code === 4001) {
          console.error("WebSocket connection rejected: Unauthorized");
          this.options.onStatusChange("error");
          return;
        }

        this.handleReconnect();
      };

      this.ws.onerror = (err) => {
        console.error("WebSocket error:", err);
      };
    } catch (err) {
      console.error("Failed to initiate WebSocket connection:", err);
      this.handleReconnect();
    }
  }

  private handleReconnect() {
    this.options.onStatusChange("error");
    if (this.attempt >= this.maxAttempts) {
      console.warn(`WebSocket reconnect failed after ${this.maxAttempts} attempts.`);
      return;
    }

    this.attempt++;
    const delay = Math.min(15000, 1000 * Math.pow(2, this.attempt - 1));
    console.log(`Scheduling WebSocket reconnect attempt ${this.attempt} in ${delay}ms...`);

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  disconnect() {
    this.isClosedIntentionally = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

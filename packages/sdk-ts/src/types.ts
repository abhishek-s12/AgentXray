export type EventType =
  | "PromptStarted"
  | "PromptFinished"
  | "ToolStarted"
  | "ToolFinished"
  | "FileRead"
  | "ResponseFinished";

export interface EventOut {
  id: string;
  session_id: string;
  parent_id: string | null;
  type: EventType;
  timestamp: number;
  duration_ms: number;
  tokens_in?: number | null;
  tokens_out?: number | null;
  metadata?: Record<string, any> | null;
  provider?: string | null;
  model?: string | null;
  reasoning_tokens?: number | null;
}

export interface FileRelevanceOut {
  id: string;
  session_id: string;
  event_id: string;
  file_path: string;
  tokens_cost: number;
  symbol_overlap_score: number;
  embedding_similarity_score: number;
  relevance_score: number;
  is_wasted: boolean;
}

export interface ContextChange {
  itemType: "file" | "tool_output" | "memory" | "system_prompt" | "conversation_turn";
  itemRef: string;
  tokens: number;
  added: boolean;
  reason: string;
}

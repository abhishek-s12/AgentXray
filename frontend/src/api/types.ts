export type EventType =
  | "PromptStarted"
  | "PromptFinished"
  | "ToolStarted"
  | "ToolFinished"
  | "FileRead"
  | "ResponseFinished";

export interface EventOut {
  id: string;
  session_id?: string | null;
  parent_id: string | null;
  type: EventType;
  timestamp: number;
  duration_ms: number | null;
  tokens_in?: number | null;
  tokens_out?: number | null;
  metadata: Record<string, unknown>;
  provider?: string | null;
  model?: string | null;
  reasoning_tokens?: number | null;
}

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

export interface FileRelevanceOut {
  id?: string;
  session_id?: string;
  event_id?: string;
  file_path: string;
  tokens_cost: number;
  symbol_overlap_score: number;
  embedding_similarity_score: number;
  relevance_score: number;
  is_wasted: boolean;
}

export interface WastedFileSummary {
  file_path: string;
  tokens_cost: number;
  relevance_score: number;
}

export interface ProviderCostBreakdown {
  provider: string;
  model: string | null;
  tokens_in: number;
  tokens_out: number;
  reasoning_tokens: number;
  cost_usd: number;
}

export interface SessionDetail {
  session_id: string;
  total_tokens: number;
  total_tokens_wasted: number;
  wasted_context_pct: number;
  top_wasted_files: WastedFileSummary[];
  estimated_cost_usd: number;
  cost_by_provider: ProviderCostBreakdown[];
}

export interface ApiErrorResponse {
  error: string;
  detail: string;
}

export interface ReplayEvent extends EventOut {
  cumulative_tokens_in: number;
  cumulative_tokens_out: number;
  cumulative_wasted_pct: number;
}

export interface ReplayResponse {
  events: ReplayEvent[];
  next_cursor: string | null;
}

export interface SessionComparisonStats {
  session_id: string;
  total_tokens: number;
  wasted_context_pct: number;
  estimated_cost_usd: number;
  file_count: number;
  duration_ms: number;
  provider: string;
  model?: string | null;
}

export interface FileOverlap {
  shared_files: string[];
  only_in_first: string[];
  only_in_second: string[];
}

export interface ComparisonDeltas {
  tokens_diff: number;
  cost_diff_usd: number;
  wasted_pct_diff: number;
}

export interface CompareResponse {
  sessions: SessionComparisonStats[];
  file_overlap: FileOverlap;
  deltas: ComparisonDeltas;
}

export interface Bookmark {
  id: string;
  session_id: string;
  event_id: string;
  note: string;
  created_at: number;
}

export type WsMessage =
  | { type: "backlog"; data: { events: EventOut[]; file_relevance: FileRelevanceOut[] } }
  | { type: "event"; data: EventOut }
  | { type: "file_relevance"; data: FileRelevanceOut }
  | { type: "session_ended"; data: { ended_at: number } };

export interface ContextTimelineEntry {
  item_ref: string;
  item_type: string;
  entered_at: number;
  removed_at: number | null;
  duration_ms: number | null;
  tokens: number;
  add_reason: string;
  remove_reason: string | null;
}

export interface ContextSizeOverTimeEntry {
  timestamp: number;
  total_tokens_in_context: number;
}

export interface ContextResponse {
  session_id: string;
  timeline: ContextTimelineEntry[];
  context_size_over_time: ContextSizeOverTimeEntry[];
  peak_context_tokens: number;
  peak_context_at: number | null;
}

export interface ContextGraphEntry {
  item_type: string;
  total_items: number;
  total_tokens: number;
  avg_duration_ms: number | null;
  still_active_count: number;
}

export interface ContextGraphResponse {
  by_type: ContextGraphEntry[];
}

export interface WasteFinding {
  rule_id: string;
  severity: "low" | "medium" | "high";
  title: string;
  description: string;
  related_event_ids: string[];
  estimated_wasted_tokens: number;
  suggestion: string;
  session_id?: string;
}

export interface IncludedFile {
  file_path: string;
  effective_rank_score: number;
  boosted_by_dependency: boolean;
  tokens_cost: number;
}

export interface CompressedFile {
  file_path: string;
  original_tokens?: number; // handle both original_tokens and tokens_cost
  tokens_cost: number;
  estimated_compressed_tokens: number;
  summary?: string | null;
}

export interface ExcludedFile {
  file_path: string;
  reason: string;
  relevance_score?: number; // handle both relevance_score and effective_rank_score
  effective_rank_score: number;
  tokens_cost: number;
}

export interface OptimizationPlan {
  id: string;
  session_id: string;
  token_budget: number;
  compress_with_llm: boolean;
  created_at: number;
  estimated_token_savings: number;
  estimated_cost_savings_usd: number;
  included: IncludedFile[];
  compressed: CompressedFile[];
  excluded: ExcludedFile[];
  dependency_graph: {
    edges: { from: string; to: string }[];
    warnings: string[];
  };
  // Confirmation fields for dry-run
  dry_run?: boolean;
  estimated_api_cost_usd?: number;
  message?: string;
}

export interface PlanSummary {
  id: string;
  session_id: string;
  token_budget: number;
  compress_with_llm: boolean;
  estimated_token_savings: number;
  estimated_cost_savings_usd: number;
  created_at: number;
}

export interface SystemInfo {
  storage_backend: "sqlite" | "postgres";
  version: string;
}





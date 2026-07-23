use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HealthCheckResponse {
    pub status: String,
    pub db_connected: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SystemInfoResponse {
    pub storage_backend: String,
    pub version: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionSummary {
    pub session_id: String,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub is_live: bool,
    pub total_tokens_in: i64,
    pub total_tokens_out: i64,
    pub file_count: i64,
    pub wasted_context_pct: f64,
    pub estimated_cost_usd: f64,
    pub provider: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FileRelevanceOut {
    pub file_path: String,
    pub tokens_cost: i64,
    pub symbol_overlap_score: f64,
    pub embedding_similarity_score: f64,
    pub relevance_score: f64,
    pub is_wasted: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WastedFileSummary {
    pub file_path: String,
    pub tokens_cost: i64,
    pub relevance_score: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ProviderCostBreakdown {
    pub provider: String,
    pub model: Option<String>,
    pub tokens_in: i64,
    pub tokens_out: i64,
    pub reasoning_tokens: i64,
    pub cost_usd: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionDetail {
    pub session_id: String,
    pub total_tokens: i64,
    pub total_tokens_wasted: i64,
    pub wasted_context_pct: f64,
    pub top_wasted_files: Vec<WastedFileSummary>,
    pub estimated_cost_usd: f64,
    pub cost_by_provider: Vec<ProviderCostBreakdown>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReplayEventOut {
    pub id: String,
    pub session_id: String,
    pub parent_id: Option<String>,
    pub r#type: String,
    pub timestamp: i64,
    pub duration_ms: Option<i64>,
    pub tokens_in: Option<i64>,
    pub tokens_out: Option<i64>,
    pub metadata: serde_json::Value,
    pub cumulative_tokens_in: i64,
    pub cumulative_tokens_out: i64,
    pub cumulative_wasted_pct: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ReplayResponse {
    pub events: Vec<ReplayEventOut>,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WasteFinding {
    pub id: String,
    pub session_id: String,
    pub rule_id: String,
    pub severity: String,
    pub title: String,
    pub description: String,
    pub related_event_ids: Option<Vec<String>>,
    pub estimated_wasted_tokens: i64,
    pub suggestion: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OptimizeRequest {
    pub token_budget: i64,
    pub compress_with_llm: bool,
    pub confirm: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PlanSummaryOut {
    pub id: String,
    pub session_id: String,
    pub token_budget: i64,
    pub compress_with_llm: bool,
    pub estimated_token_savings: i64,
    pub estimated_cost_savings_usd: f64,
    pub created_at: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AllocatedFile {
    pub file_path: String,
    pub tokens_cost: i64,
    pub relevance_score: f64,
    pub summary: Option<String>,
    pub estimated_compressed_tokens: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OptimizationPlan {
    pub id: Option<String>,
    pub session_id: String,
    pub token_budget: i64,
    pub compress_with_llm: bool,
    pub intent: Option<serde_json::Value>,
    pub dependency_graph: Option<serde_json::Value>,
    pub ranked_files: Option<serde_json::Value>,
    pub included: Vec<AllocatedFile>,
    pub compressed: Vec<AllocatedFile>,
    pub excluded: Vec<AllocatedFile>,
    pub estimated_token_savings: i64,
    pub estimated_cost_savings_usd: f64,
    pub created_at: Option<i64>,
    pub dry_run: Option<bool>,
    pub estimated_api_cost_usd: Option<f64>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SessionComparisonStats {
    pub session_id: String,
    pub total_tokens: i64,
    pub wasted_context_pct: f64,
    pub estimated_cost_usd: f64,
    pub file_count: i64,
    pub duration_ms: i64,
    pub provider: String,
    pub model: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FileOverlap {
    pub shared_files: Vec<String>,
    pub only_in_first: Vec<String>,
    pub only_in_second: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ComparisonDeltas {
    pub tokens_diff: i64,
    pub cost_diff_usd: f64,
    pub wasted_pct_diff: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ComparisonResponse {
    pub sessions: Vec<SessionComparisonStats>,
    pub file_overlap: FileOverlap,
    pub deltas: ComparisonDeltas,
}

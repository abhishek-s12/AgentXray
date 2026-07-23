use crate::api_client::ApiClient;
use crate::api_client::types::{SessionDetail, FileRelevanceOut};
use crate::formatting::tables::{print_session_summary_block, print_files_table};
use anyhow::{Context, Result};
use serde::Serialize;

#[derive(Debug, Serialize)]
struct InspectJsonResponse {
    summary: SessionDetail,
    files: Vec<FileRelevanceOut>,
}

pub async fn run(client: &ApiClient, session_id: &str, format: Option<String>) -> Result<()> {
    // Call GET /sessions/{id}/summary + GET /sessions/{id}/files concurrently!
    // This is a performance optimization over sequential requests, made trivial by tokio::join!
    let summary_fut = client.get_session_summary(session_id);
    let files_fut = client.get_session_files(session_id);

    let (summary_res, files_res) = tokio::join!(summary_fut, files_fut);

    let summary = summary_res.with_context(|| format!("Failed to inspect session summary for {}", session_id))?;
    let mut files = files_res.with_context(|| format!("Failed to inspect session files for {}", session_id))?;

    // Sort files by tokens_cost descending
    files.sort_by(|a, b| b.tokens_cost.cmp(&a.tokens_cost));

    if let Some(ref fmt) = format {
        if fmt.to_lowercase() == "json" {
            let json_resp = InspectJsonResponse { summary, files };
            let serialized = serde_json::to_string_pretty(&json_resp)?;
            println!("{}", serialized);
            return Ok(());
        }
    }

    // Determine provider name from cost breakdown if present, else fallback
    let provider = summary.cost_by_provider.first()
        .map(|pb| pb.provider.as_str())
        .unwrap_or("unknown");

    print_session_summary_block(&summary, provider);
    print_files_table(&files);

    Ok(())
}

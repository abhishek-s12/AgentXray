use crate::api_client::ApiClient;
use crate::commands::{inspect, analyze};
use anyhow::Result;

pub async fn run(client: &ApiClient, session_id: &str) -> Result<()> {
    println!("=== PROFILE START ===");

    println!("\n--- Session Inspection Details ---");
    inspect::run(client, session_id, None).await?;

    println!("\n--- Waste Analysis Findings ---");
    analyze::run(client, session_id).await?;

    Ok(())
}

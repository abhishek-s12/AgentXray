use crate::api_client::ApiClient;
use anyhow::{Context, Result};
use std::fs::File;
use std::io::Write;

pub async fn run(client: &ApiClient, session_id: &str, format: &str, output_path: &str) -> Result<()> {
    println!("Exporting session {} in format '{}' to {}...", session_id, format, output_path);
    let response = client.export_session(session_id, format).await?;

    let bytes = response.bytes().await
        .context("Failed to read export stream bytes from server")?;

    let mut file = File::create(output_path)
        .with_context(|| format!("Failed to create export output file at {}", output_path))?;

    file.write_all(&bytes)
        .with_context(|| format!("Failed to write export bytes to file {}", output_path))?;

    println!("Export successful!");
    Ok(())
}

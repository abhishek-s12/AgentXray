use crate::config::Config;
use crate::api_client::ApiClient;
use anyhow::{anyhow, Result};

pub async fn run(api_url: Option<String>, token: Option<String>, non_interactive: bool) -> Result<()> {
    let mut final_url = api_url;
    let mut final_token = token;

    if !non_interactive && final_url.is_none() {
        let input_url: String = dialoguer::Input::new()
            .with_prompt("Enter AgentXray API Base URL")
            .default("http://localhost:8000".to_string())
            .interact_text()?;
        final_url = Some(input_url);
    }

    if !non_interactive && final_token.is_none() {
        let input_token: String = dialoguer::Input::new()
            .with_prompt("Enter Ingestion Token (optional, press Enter to skip)")
            .allow_empty(true)
            .interact_text()?;
        
        let trimmed = input_token.trim();
        final_token = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        };
    }

    let url = final_url.unwrap_or_else(|| "http://localhost:8000".to_string());
    let config = Config {
        api_base_url: url.clone(),
        ingest_token: final_token,
    };

    println!("Validating connection to {}...", url);
    let client = ApiClient::new(&config);
    match client.health_check().await {
        Ok(health) => {
            println!("Connection successful! DB status: {}", if health.db_connected { "Connected" } else { "Disconnected" });
            config.save()?;
            println!("Configuration written to: {}", Config::config_file_path().unwrap().display());
        }
        Err(e) => {
            return Err(anyhow!(
                "Failed to validate connection to AgentXray backend: {}\nConfiguration was NOT saved.",
                e
            ));
        }
    }

    Ok(())
}

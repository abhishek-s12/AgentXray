use crate::config::Config;
use crate::api_client::ApiClient;
use anyhow::Result;

pub async fn run() -> Result<()> {
    let mut step_1 = false;
    let mut step_2 = false;
    let mut step_3 = false;
    let mut backend_version = None;

    // Check 1: Config source (Env overrides or Config file)
    let env_api_url = std::env::var("AGENTXRAY_API_URL").ok();
    let env_token = std::env::var("AGENTXRAY_TOKEN").ok();

    if env_api_url.is_some() && env_token.is_some() {
        println!("{} Environment configuration detected (AGENTXRAY_API_URL and AGENTXRAY_TOKEN are set)", console::style("✓").green());
        step_1 = true;
    } else {
        let config_path = Config::config_file_path();
        if let Some(path) = config_path {
            if path.exists() {
                match Config::load() {
                    Ok(_) => {
                        println!("{} Config file exists and parses correctly: {}", console::style("✓").green(), path.display());
                        step_1 = true;
                    }
                    Err(e) => {
                        println!("{} Config file malformed: {}", console::style("✗").red(), e);
                    }
                }
            } else {
                println!("{} Config file not found at: {}", console::style("✗").red(), path.display());
            }
        } else {
            println!("{} Could not resolve config path", console::style("✗").red());
        }
    }

    if !step_1 {
        println!("\nPlease run `agentxray init` to initialize configuration.");
        std::process::exit(1);
    }

    let config = Config::load()?;
    let client = ApiClient::new(&config);

    // Check 2: GET /health
    match client.health_check().await {
        Ok(health) => {
            if health.db_connected {
                println!("{} Backend reachable & DB connected", console::style("✓").green());
                step_2 = true;
            } else {
                println!("{} Backend reachable but DB disconnected", console::style("✗").red());
            }
        }
        Err(e) => {
            println!("{} Backend unreachable: {}", console::style("✗").red(), e);
        }
    }

    // Check 3: GET /system/info
    match client.system_info().await {
        Ok(info) => {
            println!("{} System info retrieved: version={}, backend={}", console::style("✓").green(), info.version, info.storage_backend);
            backend_version = Some(info.version);
            step_3 = true;
        }
        Err(_) => {
            println!("{} System info endpoint failed or not implemented", console::style("✗").yellow());
        }
    }

    if step_2 && step_3 {
        println!("\nAll systems green! Version: {}", backend_version.unwrap_or_else(|| "1.0.0".to_string()));
    } else {
        std::process::exit(1);
    }

    Ok(())
}

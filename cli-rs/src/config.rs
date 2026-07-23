use std::fs;
use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use directories::ProjectDirs;
use anyhow::{anyhow, Result};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Config {
    pub api_base_url: String,
    pub ingest_token: Option<String>,
}

impl Config {
    /// Resolves the platform-specific directory where the config.toml file resides.
    pub fn config_dir() -> Option<PathBuf> {
        ProjectDirs::from("com", "agentxray", "agentxray")
            .map(|proj_dirs| proj_dirs.config_dir().to_path_buf())
    }

    /// Resolves the full path to config.toml.
    pub fn config_file_path() -> Option<PathBuf> {
        Self::config_dir().map(|dir| dir.join("config.toml"))
    }

    /// Loads the configuration. Environment variables override config file values.
    pub fn load() -> Result<Self> {
        let env_api_url = std::env::var("AGENTXRAY_API_URL").ok();
        let env_token = std::env::var("AGENTXRAY_TOKEN").ok();

        // If both environment variables are set, we don't even need the file.
        if let (Some(api_url), token) = (env_api_url.clone(), env_token.clone()) {
            return Ok(Config {
                api_base_url: api_url,
                ingest_token: token.filter(|t| !t.is_empty()),
            });
        }

        let file_path = Self::config_file_path()
            .ok_or_else(|| anyhow!("Failed to resolve platform configuration directory"))?;

        if !file_path.exists() {
            // If the file does not exist, but some environment variables were set, use those.
            if let Some(api_url) = env_api_url {
                return Ok(Config {
                    api_base_url: api_url,
                    ingest_token: env_token.filter(|t| !t.is_empty()),
                });
            }
            return Err(anyhow!(
                "Configuration file not found at: {}.\n\nPlease run `agentxray init` to initialize the CLI config.",
                file_path.display()
            ));
        }

        let file_content = fs::read_to_string(&file_path)
            .map_err(|e| anyhow!("Failed to read config file at {}: {}", file_path.display(), e))?;

        let mut config: Config = toml::from_str(&file_content)
            .map_err(|e| anyhow!(
                "Malformed config file at {}: {}\n\nPlease run `agentxray init` to regenerate it.",
                file_path.display(),
                e
            ))?;

        // Apply overrides
        if let Some(api_url) = env_api_url {
            config.api_base_url = api_url;
        }
        if let Some(token) = env_token {
            config.ingest_token = Some(token).filter(|t| !t.is_empty());
        }

        Ok(config)
    }

    /// Saves the configuration to config.toml.
    pub fn save(&self) -> Result<()> {
        let file_path = Self::config_file_path()
            .ok_or_else(|| anyhow!("Failed to resolve platform configuration directory"))?;

        let config_dir = file_path.parent()
            .ok_or_else(|| anyhow!("Failed to resolve config parent directory"))?;


        if !config_dir.exists() {
            fs::create_dir_all(config_dir)
                .map_err(|e| anyhow!("Failed to create config directory at {}: {}", config_dir.display(), e))?;
        }

        let serialized = toml::to_string_pretty(self)
            .map_err(|e| anyhow!("Failed to serialize configuration to TOML: {}", e))?;

        fs::write(&file_path, serialized)
            .map_err(|e| anyhow!("Failed to write configuration file to {}: {}", file_path.display(), e))?;

        Ok(())
    }
}

// Custom extension trait to mimic Option::ok_or_else which isn't named ok_ok_or_else.
// Actually, standard is Option::ok_or_else. Let's use that instead.
// I'll make sure to replace `ok_ok_or_else` with `ok_or_else`.

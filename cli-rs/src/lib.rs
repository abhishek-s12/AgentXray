pub mod config;
pub mod api_client;
pub mod websocket;
pub mod formatting;
pub mod commands;

use clap::{Parser, Subcommand};
use config::Config;
use api_client::ApiClient;
use anyhow::Result;

#[derive(Parser, Debug)]
#[command(name = "agentxray", about = "Local-first observability tool CLI")]
pub struct Cli {
    #[command(subcommand)]
    pub command: Commands,
}

#[derive(Subcommand, Debug)]
pub enum Commands {
    /// Initialize the CLI configuration
    Init {
        /// Override the AgentXray API Base URL
        #[arg(long)]
        api_url: Option<String>,

        /// Override the Ingestion Token
        #[arg(long)]
        token: Option<String>,

        /// Run without prompting (fails if required flags are missing)
        #[arg(long)]
        non_interactive: bool,
    },

    /// Inspect session summary and file metadata
    Inspect {
        /// Target session ID to inspect
        session_id: String,

        /// Format output (e.g. json)
        #[arg(long)]
        format: Option<String>,
    },

    /// Print session events sequentially or follow live events
    Timeline {
        /// Target session ID
        session_id: String,

        /// Follow live session timeline updates
        #[arg(long)]
        follow: bool,
    },

    /// Step through session events interactively in the terminal
    Replay {
        /// Target session ID
        session_id: String,
    },

    /// Analyze session context waste and print rule findings
    Analyze {
        /// Target session ID
        session_id: String,
    },

    /// Run optimization pipeline on session file context
    Optimize {
        /// Target session ID
        session_id: String,

        /// Token budget limit
        #[arg(long)]
        budget: i64,

        /// Enable LLM-based file compression
        #[arg(long)]
        compress_with_llm: bool,

        /// Export the optimization plan directly to a JSON file
        #[arg(long)]
        export: Option<String>,
    },

    /// Compare two sessions side-by-side
    Compare {
        /// First session ID
        session_id_a: String,

        /// Second session ID
        session_id_b: String,
    },

    /// Export session in a custom backend-supported format
    Export {
        /// Target session ID
        session_id: String,

        /// Export format (e.g. json, csv, or custom plugin format)
        #[arg(long)]
        format: String,

        /// Target file path to write output to
        #[arg(long, short)]
        output: String,
    },

    /// Run diagnostic checks on configuration and connection health
    Doctor,

    /// Profile session (combining inspect and analyze views)
    Profile {
        /// Target session ID
        session_id: String,
    },
}

pub async fn run_app() -> Result<()> {
    let cli = Cli::parse();

    match cli.command {
        Commands::Init { api_url, token, non_interactive } => {
            commands::init::run(api_url, token, non_interactive).await?;
        }
        Commands::Doctor => {
            commands::doctor::run().await?;
        }
        _ => {
            // Load configuration before executing other commands
            let config = Config::load()?;
            let client = ApiClient::new(&config);

            match cli.command {
                Commands::Inspect { session_id, format } => {
                    commands::inspect::run(&client, &session_id, format).await?;
                }
                Commands::Timeline { session_id, follow } => {
                    commands::timeline::run(&client, &session_id, follow, config.ingest_token.as_deref()).await?;
                }
                Commands::Replay { session_id } => {
                    commands::replay::run(&client, &session_id).await?;
                }
                Commands::Analyze { session_id } => {
                    commands::analyze::run(&client, &session_id).await?;
                }
                Commands::Optimize { session_id, budget, compress_with_llm, export } => {
                    commands::optimize::run(&client, &session_id, budget, compress_with_llm, export).await?;
                }
                Commands::Compare { session_id_a, session_id_b } => {
                    commands::compare::run(&client, &session_id_a, &session_id_b).await?;
                }
                Commands::Export { session_id, format, output } => {
                    commands::export::run(&client, &session_id, &format, &output).await?;
                }
                Commands::Profile { session_id } => {
                    commands::profile::run(&client, &session_id).await?;
                }
                _ => unreachable!(),
            }
        }
    }

    Ok(())
}

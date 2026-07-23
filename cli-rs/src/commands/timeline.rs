use crate::api_client::ApiClient;
use crate::api_client::types::ReplayEventOut;
use crate::websocket::follow_timeline;
use anyhow::Result;
use std::collections::HashSet;

pub fn print_event(evt: &ReplayEventOut) {
    let timestamp_str = console::style(format!("[{}]", evt.timestamp)).dim();
    let type_str = match evt.r#type.as_str() {
        "PromptStarted" => console::style("PROMPT START".to_string()).green().bold(),
        "PromptFinished" => console::style("PROMPT FINISH".to_string()).green(),
        "ToolStarted" => console::style("TOOL START".to_string()).yellow().bold(),
        "ToolFinished" => console::style("TOOL FINISH".to_string()).yellow(),
        "FileRead" => console::style("FILE READ".to_string()).blue(),
        "ResponseFinished" => console::style("RESPONSE FINISH".to_string()).magenta().bold(),
        _ => console::style(evt.r#type.to_uppercase()).cyan(),
    };


    let details = match evt.r#type.as_str() {
        "PromptStarted" => {
            let model = evt.metadata.get("model").and_then(|v| v.as_str()).unwrap_or("");
            format!("model={}", model)
        }
        "PromptFinished" => {
            let tokens_in = evt.tokens_in.unwrap_or(0);
            let tokens_out = evt.tokens_out.unwrap_or(0);
            format!("tokens_in={}, tokens_out={}", tokens_in, tokens_out)
        }
        "ToolStarted" => {
            let name = evt.metadata.get("name").and_then(|v| v.as_str()).unwrap_or("");
            format!("tool_name={}", name)
        }
        "FileRead" => {
            let path = evt.metadata.get("file_path").and_then(|v| v.as_str()).unwrap_or("");
            let tokens = evt.tokens_in.unwrap_or(0);
            format!("file={} tokens={}", path, tokens)
        }
        _ => "".to_string(),
    };

    println!("{} {} {}", timestamp_str, type_str, details);
}

pub async fn run(client: &ApiClient, session_id: &str, follow: bool, ingest_token: Option<&str>) -> Result<()> {
    if follow {
        // 1. Fetch backlog using replay endpoint and print it, keeping track of printed event IDs
        let mut cursor = None;
        let mut printed_ids = HashSet::new();

        println!("Fetching backlog...");
        loop {
            let replay = client.get_session_replay(session_id, cursor.as_deref(), 100).await?;
            for evt in &replay.events {
                if printed_ids.insert(evt.id.clone()) {
                    print_event(evt);
                }
            }
            if replay.next_cursor.is_none() {
                break;
            }
            cursor = replay.next_cursor;
        }

        // 2. Open WebSocket and follow updates
        println!("\nFollowing live timeline updates (Press Ctrl+C to exit)...");
        follow_timeline(&client.base_url, ingest_token, session_id).await?;
    } else {
        // Just print the whole log and exit
        let mut cursor = None;
        loop {
            let replay = client.get_session_replay(session_id, cursor.as_deref(), 100).await?;
            for evt in &replay.events {
                print_event(evt);
            }
            if replay.next_cursor.is_none() {
                break;
            }
            cursor = replay.next_cursor;
        }
    }

    Ok(())
}

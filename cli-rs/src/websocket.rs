use crate::api_client::types::{ReplayEventOut, FileRelevanceOut};
use crate::commands::timeline::print_event;
use futures_util::StreamExt;
use serde::Deserialize;
use std::collections::HashSet;
use anyhow::{anyhow, Result};
use tokio_tungstenite::connect_async;

#[derive(Debug, Deserialize)]
pub struct BacklogData {
    pub events: Vec<ReplayEventOut>,
    pub file_relevance: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
pub struct SessionEndedData {
    pub ended_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WsMessage {
    Backlog {
        data: BacklogData,
    },
    Event {
        data: ReplayEventOut,
    },
    FileRelevance {
        data: FileRelevanceOut,
    },
    SessionEnded {
        data: SessionEndedData,
    },
}

pub async fn follow_timeline(api_url: &str, token: Option<&str>, session_id: &str) -> Result<()> {
    // Convert http/https base URL to ws/wss
    let ws_base = if api_url.starts_with("https://") {
        api_url.replacen("https://", "wss://", 1)
    } else if api_url.starts_with("http://") {
        api_url.replacen("http://", "ws://", 1)
    } else {
        // Fallback or assume http
        format!("ws://{}", api_url)
    };

    let mut ws_url = format!("{}/ws/sessions/{}", ws_base, session_id);
    if let Some(t) = token {
        ws_url.push_str(&format!("?token={}", urlencoding::encode(t)));
    }

    let url_parsed = url::Url::parse(&ws_url)
        .map_err(|e| anyhow!("Failed to parse WebSocket URL '{}': {}", ws_url, e))?;

    let (ws_stream, _) = connect_async(url_parsed).await
        .map_err(|e| anyhow!("WebSocket connection to {} failed: {}", ws_url, e))?;

    let (_, mut read) = ws_stream.split();
    let mut printed_ids = HashSet::new();

    tokio::select! {
        _ = async {
            while let Some(msg) = read.next().await {
                match msg {
                    Ok(tokio_tungstenite::tungstenite::Message::Text(text)) => {
                        if let Ok(ws_msg) = serde_json::from_str::<WsMessage>(&text) {
                            match ws_msg {
                                WsMessage::Backlog { data } => {
                                    for evt in data.events {
                                        if printed_ids.insert(evt.id.clone()) {
                                            print_event(&evt);
                                        }
                                    }
                                }
                                WsMessage::Event { data } => {
                                    if printed_ids.insert(data.id.clone()) {
                                        print_event(&data);
                                    }
                                }
                                WsMessage::SessionEnded { data } => {
                                    let ended_str = data.ended_at
                                        .map(|ts| ts.to_string())
                                        .unwrap_or_else(|| "unknown time".to_string());
                                    println!(
                                        "\n{} Session ended at: {}",
                                        console::style("ℹ").blue().bold(),
                                        ended_str
                                    );
                                    break;
                                }
                                _ => {}
                            }
                        }
                    }
                    Ok(tokio_tungstenite::tungstenite::Message::Close(_)) => {
                        break;
                    }
                    Err(e) => {
                        eprintln!("WebSocket read error: {}", e);
                        break;
                    }
                    _ => {}
                }
            }
        } => {}
        _ = tokio::signal::ctrl_c() => {
            println!("\nTimeline follow stopped.");
        }
    }

    Ok(())
}

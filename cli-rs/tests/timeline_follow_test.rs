use tokio::net::TcpListener;
use tokio_tungstenite::accept_async;
use futures_util::SinkExt;
use assert_cmd::Command;
use predicates::prelude::*;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[tokio::test]
async fn test_timeline_follow_websocket() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();

    // Spawn local unified mock server
    tokio::spawn(async move {
        // Connection 1: REST API call (backlog GET)
        if let Ok((mut socket, _)) = listener.accept().await {
            let mut buf = [0; 1024];
            let _ = socket.read(&mut buf).await;
            let body = r#"{"events":[],"next_cursor":null}"#;
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = socket.write_all(response.as_bytes()).await;
            let _ = socket.flush().await;
        }

        // Connection 2: WebSocket connection
        if let Ok((stream, _)) = listener.accept().await {
            if let Ok(mut ws) = accept_async(stream).await {
                // Send backlog message
                let backlog = serde_json::json!({
                    "type": "backlog",
                    "data": {
                        "events": [
                            {
                                "id": "evt-1",
                                "session_id": "sess-ws",
                                "parent_id": null,
                                "type": "PromptStarted",
                                "timestamp": 1234567,
                                "duration_ms": null,
                                "tokens_in": 100,
                                "tokens_out": null,
                                "metadata": {"model": "gpt-4"},
                                "cumulative_tokens_in": 100,
                                "cumulative_tokens_out": 0,
                                "cumulative_wasted_pct": 0.0
                            }
                        ],
                        "file_relevance": []
                    }
                });
                let _ = ws.send(tokio_tungstenite::tungstenite::Message::Text(backlog.to_string())).await;

                // Stream a live event
                tokio::time::sleep(Duration::from_millis(50)).await;
                let event = serde_json::json!({
                    "type": "event",
                    "data": {
                        "id": "evt-2",
                        "session_id": "sess-ws",
                        "parent_id": null,
                        "type": "ResponseFinished",
                        "timestamp": 1234568,
                        "duration_ms": null,
                        "tokens_in": null,
                        "tokens_out": 50,
                        "metadata": {},
                        "cumulative_tokens_in": 100,
                        "cumulative_tokens_out": 50,
                        "cumulative_wasted_pct": 0.0
                    }
                });
                let _ = ws.send(tokio_tungstenite::tungstenite::Message::Text(event.to_string())).await;

                // Stream session ended notification
                tokio::time::sleep(Duration::from_millis(50)).await;
                let ended = serde_json::json!({
                    "type": "session_ended",
                    "data": {
                        "ended_at": 1234569
                    }
                });
                let _ = ws.send(tokio_tungstenite::tungstenite::Message::Text(ended.to_string())).await;
            }
        }
    });

    let mock_api_url = format!("http://{}", addr);

    // Spawn the synchronous/blocking assert_cmd command in spawn_blocking
    // to prevent blocking the single-threaded tokio executor of #[tokio::test]
    let handle = tokio::task::spawn_blocking(move || {
        let mut cmd = Command::cargo_bin("agentxray").unwrap();
        cmd.env("AGENTXRAY_API_URL", mock_api_url)
            .env("AGENTXRAY_TOKEN", "mock-token")
            .arg("timeline")
            .arg("sess-ws")
            .arg("--follow")
            .timeout(Duration::from_secs(5))
            .assert()
    });

    let assert = handle.await.unwrap();

    assert
        .success()
        .stdout(predicate::str::contains("PROMPT START"))
        .stdout(predicate::str::contains("model=gpt-4"))
        .stdout(predicate::str::contains("RESPONSE FINISH"))
        .stdout(predicate::str::contains("Session ended at: 1234569"));
}

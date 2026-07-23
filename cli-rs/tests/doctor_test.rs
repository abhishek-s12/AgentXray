use wiremock::{MockServer, Mock, ResponseTemplate};
use wiremock::matchers::{method, path};
use assert_cmd::Command;
use predicates::prelude::*;
use agentxray::api_client::types::{HealthCheckResponse, SystemInfoResponse};

#[tokio::test]
async fn test_doctor_command_success() {
    let mock_server = MockServer::start().await;

    let health = HealthCheckResponse {
        status: "ok".to_string(),
        db_connected: true,
    };

    let info = SystemInfoResponse {
        storage_backend: "sqlite".to_string(),
        version: "1.0.0".to_string(),
    };

    Mock::given(method("GET"))
        .and(path("/health"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&health))
        .mount(&mock_server)
        .await;

    Mock::given(method("GET"))
        .and(path("/system/info"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&info))
        .mount(&mock_server)
        .await;

    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("doctor")
        .assert();

    assert
        .success()
        .code(0)
        .stdout(predicate::str::contains("Backend reachable & DB connected"))
        .stdout(predicate::str::contains("System info retrieved: version=1.0.0"));
}

#[tokio::test]
async fn test_doctor_command_unreachable_exits_1() {
    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", "http://127.0.0.1:9999") // invalid port to force connection error
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("doctor")
        .assert();

    assert
        .failure()
        .code(1)
        .stdout(predicate::str::contains("Backend unreachable"));
}

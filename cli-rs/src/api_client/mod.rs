pub mod types;

use crate::config::Config;
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use types::*;

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("Could not reach AgentXray backend at {url}. Is it running? Try `agentxray doctor`.")]
    Unreachable { url: String, source: reqwest::Error },

    #[error("Missing or invalid authentication token.")]
    AuthFailed,

    #[error("Session {id} not found.")]
    NotFound { id: String },

    #[error("API Request failed: {0}")]
    RequestFailed(String),

    #[error("Other error: {0}")]
    Other(#[from] anyhow::Error),
}

pub struct ApiClient {
    client: reqwest::Client,
    pub base_url: String,
}

impl ApiClient {
    pub fn new(config: &Config) -> Self {
        let mut headers = HeaderMap::new();
        if let Some(ref token) = config.ingest_token {
            if let Ok(val) = HeaderValue::from_str(&format!("Bearer {}", token)) {
                headers.insert(AUTHORIZATION, val);
            }
        }

        let client = reqwest::Client::builder()
            .default_headers(headers)
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let base_url = config.api_base_url.trim_end_matches('/').to_string();
        ApiClient { client, base_url }
    }

    fn handle_response_error(&self, e: reqwest::Error, session_id: Option<&str>) -> ApiError {
        if e.is_connect() || e.is_timeout() {
            ApiError::Unreachable {
                url: self.base_url.clone(),
                source: e,
            }
        } else if let Some(status) = e.status() {
            if status == reqwest::StatusCode::NOT_FOUND {
                if let Some(sid) = session_id {
                    ApiError::NotFound { id: sid.to_string() }
                } else {
                    ApiError::RequestFailed("Not Found".to_string())
                }
            } else if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
                ApiError::AuthFailed
            } else {
                ApiError::RequestFailed(format!("HTTP {}", status))
            }
        } else {
            ApiError::RequestFailed(e.to_string())
        }
    }

    pub async fn health_check(&self) -> Result<HealthCheckResponse, ApiError> {
        let url = format!("{}/health", self.base_url);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, None))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), None));
        }

        res.json::<HealthCheckResponse>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn system_info(&self) -> Result<SystemInfoResponse, ApiError> {
        let url = format!("{}/system/info", self.base_url);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, None))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), None));
        }

        res.json::<SystemInfoResponse>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn get_session_summary(&self, session_id: &str) -> Result<SessionDetail, ApiError> {
        let url = format!("{}/sessions/{}/summary", self.base_url, session_id);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id)));
        }

        res.json::<SessionDetail>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn get_session_files(&self, session_id: &str) -> Result<Vec<FileRelevanceOut>, ApiError> {
        let url = format!("{}/sessions/{}/files", self.base_url, session_id);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id)));
        }

        res.json::<Vec<FileRelevanceOut>>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn get_session_replay(
        &self,
        session_id: &str,
        cursor: Option<&str>,
        limit: usize,
    ) -> Result<ReplayResponse, ApiError> {
        let mut url = format!("{}/sessions/{}/replay?limit={}", self.base_url, session_id, limit);
        if let Some(cur) = cursor {
            url.push_str(&format!("&cursor={}", urlencoding::encode(cur)));
        }

        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id)));
        }

        res.json::<ReplayResponse>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn get_waste_findings(&self, session_id: &str) -> Result<Vec<WasteFinding>, ApiError> {
        let url = format!("{}/sessions/{}/waste-findings", self.base_url, session_id);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id)));
        }

        res.json::<Vec<WasteFinding>>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn run_optimization(
        &self,
        session_id: &str,
        token_budget: i64,
        compress_with_llm: bool,
        confirm: bool,
    ) -> Result<OptimizationPlan, ApiError> {
        let url = format!("{}/sessions/{}/optimize/analyze", self.base_url, session_id);
        let request = OptimizeRequest {
            token_budget,
            compress_with_llm,
            confirm,
        };

        let res = self.client.post(&url).json(&request).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id)));
        }

        res.json::<OptimizationPlan>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn compare_sessions(
        &self,
        session_id_a: &str,
        session_id_b: &str,
    ) -> Result<ComparisonResponse, ApiError> {
        let url = format!("{}/sessions/compare?ids={},{}", self.base_url, session_id_a, session_id_b);
        let res = self.client.get(&url).send().await
            .map_err(|e| {
                // If it fails, check if the error is 404 and try to determine which ID is not found.
                // For simplicity, map to session_id_a.
                self.handle_response_error(e, Some(session_id_a))
            })?;

        if !res.status().is_success() {
            return Err(self.handle_response_error(res.error_for_status().unwrap_err(), Some(session_id_a)));
        }

        res.json::<ComparisonResponse>().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to parse JSON response: {}", e)))
    }

    pub async fn export_session(&self, session_id: &str, format_name: &str) -> Result<reqwest::Response, ApiError> {
        let url = format!("{}/sessions/{}/export?format={}", self.base_url, session_id, format_name);
        let res = self.client.get(&url).send().await
            .map_err(|e| self.handle_response_error(e, Some(session_id)))?;

        if !res.status().is_success() {
            let status = res.status();
            let err_body = res.text().await.unwrap_or_default();
            return Err(ApiError::RequestFailed(format!(
                "Export failed (HTTP {}): {}",
                status,
                err_body
            )));
        }

        Ok(res)
    }

    pub async fn export_optimization_plan(&self, plan_id: &str) -> Result<String, ApiError> {
        let url = format!("{}/optimize/plans/{}/export?format=json", self.base_url, plan_id);
        let res = self.client.post(&url).send().await
            .map_err(|e| self.handle_response_error(e, None))?;

        if !res.status().is_success() {
            let status = res.status();
            let err_body = res.text().await.unwrap_or_default();
            return Err(ApiError::RequestFailed(format!(
                "Export plan failed (HTTP {}): {}",
                status,
                err_body
            )));
        }

        res.text().await
            .map_err(|e| ApiError::RequestFailed(format!("Failed to retrieve plan text: {}", e)))
    }
}



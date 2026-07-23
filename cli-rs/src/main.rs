use agentxray::api_client::ApiError;

#[tokio::main]
async fn main() {
    if let Err(e) = agentxray::run_app().await {
        if let Some(api_err) = e.downcast_ref::<ApiError>() {
            match api_err {
                ApiError::Unreachable { url, .. } => {
                    eprintln!("Error: Could not reach AgentXray backend at {}. Is it running? Try `agentxray doctor`.", url);
                }
                ApiError::NotFound { id } => {
                    eprintln!("Error: Session {} not found.", id);
                }
                ApiError::AuthFailed => {
                    eprintln!("Error: Missing or invalid authentication token.");
                }
                ApiError::RequestFailed(msg) => {
                    eprintln!("Error: API Request failed: {}", msg);
                }
                ApiError::Other(err) => {
                    eprintln!("Error: {}", err);
                }
            }
        } else {
            eprintln!("Error: {}", e);
        }
        std::process::exit(1);
    }
}

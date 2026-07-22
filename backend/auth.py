from typing import Optional
from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.param_functions import Query
from config import settings

# HTTP Bearer authentication scheme
security = HTTPBearer(auto_error=False)

def require_ingest_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    """
    Dependency to validate the Bearer token in Ingestion API headers.
    """
    if not settings.agentxray_ingest_token:
        return
        
    if not credentials or credentials.credentials != settings.agentxray_ingest_token:
        raise HTTPException(
            status_code=401,
            detail="Missing or invalid authentication token."
        )


def require_ws_token(token: Optional[str] = Query(None)):
    """
    Dependency to validate token passed in WebSocket query parameters (?token=...).
    Acceptable for local-first tool but should be replaced with authorization headers or ticket-based
    auth for public deployments.
    """
    if not settings.agentxray_ingest_token:
        return
        
    if not token or token != settings.agentxray_ingest_token:
        raise HTTPException(
            status_code=401,
            detail="Missing or invalid authentication token."
        )

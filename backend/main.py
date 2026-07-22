import logging
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from config import settings
from routers import health, sessions, ingest, websocket, replay, compare, bookmarks, export, context, waste_findings, providers, optimize
from db import SessionNotFoundError, DatabaseError


# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("agentxray-backend")

app = FastAPI(
    title="AgentXray Backend",
    description="Local-first observability tool for AI coding agent sessions",
    version="1.0.0"
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Exception handlers
@app.exception_handler(SessionNotFoundError)
async def session_not_found_handler(request: Request, exc: SessionNotFoundError):
    logger.warning(f"Session not found: {exc.session_id} on {request.url.path}")
    return JSONResponse(
        status_code=404,
        content={"error": "SessionNotFound", "detail": str(exc)}
    )

@app.exception_handler(DatabaseError)
async def database_error_handler(request: Request, exc: DatabaseError):
    logger.error(f"Database error on {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": "DatabaseError", "detail": "Internal database error occurred."}
    )

@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    # Ensure structured JSON error format for authorization/validation HTTPExceptions
    error_name = "HttpError"
    if exc.status_code == 401:
        error_name = "Unauthorized"
    elif exc.status_code == 400:
        error_name = "ValidationError"
        
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": error_name, "detail": exc.detail}
    )

@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unexpected error on {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": "InternalServerError", "detail": "An unexpected error occurred."}
    )

# Mount routers
app.include_router(health.router)
app.include_router(sessions.router)
app.include_router(ingest.router)
app.include_router(websocket.router)
app.include_router(replay.router)
app.include_router(compare.router)
app.include_router(bookmarks.router)
app.include_router(export.router)
app.include_router(context.router)
app.include_router(waste_findings.router)
app.include_router(providers.router)
app.include_router(optimize.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

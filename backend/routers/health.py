from fastapi import APIRouter, Depends
from db import StorageBackend, get_repository
from config import settings

router = APIRouter()

@router.get("/health")
def health_check(repo: StorageBackend = Depends(get_repository)):
    """
    Returns the health status of the application and the database connection.
    """
    db_connected = repo.check_health()
    return {
        "status": "ok",
        "db_connected": db_connected
    }

@router.get("/system/info")
def get_system_info():
    """
    Returns diagnostic details about the running application backend.
    """
    return {
        "storage_backend": settings.storage_backend,
        "version": "1.0.0"
    }

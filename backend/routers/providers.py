from fastapi import APIRouter, Depends
from typing import List, Optional
from pydantic import BaseModel
from db import StorageBackend, get_repository

router = APIRouter(prefix="/providers", tags=["providers"])

class ProviderPricingOut(BaseModel):
    provider: str
    model: str
    input_price_per_million: float
    output_price_per_million: float
    reasoning_price_per_million: Optional[float] = None
    effective_from: int

@router.get("/pricing", response_model=List[ProviderPricingOut])
def get_providers_pricing(repo: StorageBackend = Depends(get_repository)):
    """
    Returns the current effective pricing table (most recent effective_from row per provider+model).
    """
    return repo.get_providers_pricing()

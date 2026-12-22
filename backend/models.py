"""Pydantic v2 schemas matching the PharmaScan.jsx JSON contract."""

from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field


class ProductModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    code: str
    altCodes: List[str] = Field(default_factory=list)
    format: str = "Manual"
    name: str
    brand: str = ""
    tags: List[str] = Field(default_factory=list)
    providerPrice: float = 0
    customPrice: Optional[float] = None
    stock: Union[int, float] = 0
    source: str = "manual"
    notes: str = ""
    updatedAt: str = ""


class BatchModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    productId: str
    lot: str = ""
    expiry: str = ""
    serial: str = ""
    qty: Union[int, float] = 0


class ProviderMappingModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    name: str
    mapping: Dict[str, str] = Field(default_factory=dict)


class SettingsModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="allow")

    currency: str = "DA"
    maxDelayMs: int = 60
    azertyFix: bool = False
    audioEnabled: bool = True
    nearExpiryDays: int = 90
    language: str = "en"


class ScanHistoryItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    productId: str
    name: str
    code: str
    format: str
    price: float
    timestamp: str


class DemoMetaPayload(BaseModel):
    isDemoData: bool


class AppStateResponse(BaseModel):
    products: List[ProductModel]
    batches: List[BatchModel]
    providerMappings: List[ProviderMappingModel]
    scanHistory: List[ScanHistoryItem]
    settings: Dict[str, Any]
    isDemoData: bool

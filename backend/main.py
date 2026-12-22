"""FastAPI local backend for PharmaScan POS."""

import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from .database import (
    fetch_batches,
    fetch_products,
    fetch_provider_mappings,
    fetch_settings,
    get_connection,
    get_db_path,
    init_db,
    load_all_state,
    replace_batches,
    replace_products,
    replace_provider_mappings,
    save_demo_flag,
    save_scan_history,
    save_settings,
)
from .models import (
    AppStateResponse,
    BatchModel,
    DemoMetaPayload,
    ProductModel,
    ProviderMappingModel,
    ScanHistoryItem,
    SettingsModel,
)

DIST_DIR = Path(__file__).resolve().parent.parent / "dist"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="PharmaScan Local API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "db": str(get_db_path())}


@app.get("/api/state", response_model=AppStateResponse)
def get_state() -> Dict[str, Any]:
    conn = get_connection()
    try:
        return load_all_state(conn)
    finally:
        conn.close()


@app.get("/api/products", response_model=List[ProductModel])
def get_products() -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        return fetch_products(conn)
    finally:
        conn.close()


@app.put("/api/products", response_model=List[ProductModel])
def put_products(items: List[ProductModel]) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        with conn:
            replace_products(conn, [item.model_dump() for item in items])
        return fetch_products(conn)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    finally:
        conn.close()


@app.get("/api/batches", response_model=List[BatchModel])
def get_batches() -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        return fetch_batches(conn)
    finally:
        conn.close()


@app.put("/api/batches", response_model=List[BatchModel])
def put_batches(items: List[BatchModel]) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        with conn:
            replace_batches(conn, [item.model_dump() for item in items])
        return fetch_batches(conn)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=409,
            detail=f"Batch references a missing product: {exc}",
        ) from exc
    finally:
        conn.close()


@app.get("/api/provider-mappings", response_model=List[ProviderMappingModel])
def get_provider_mappings() -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        return fetch_provider_mappings(conn)
    finally:
        conn.close()


@app.put("/api/provider-mappings", response_model=List[ProviderMappingModel])
def put_provider_mappings(items: List[ProviderMappingModel]) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        with conn:
            replace_provider_mappings(conn, [item.model_dump() for item in items])
        return fetch_provider_mappings(conn)
    finally:
        conn.close()


@app.get("/api/settings")
def get_settings() -> Dict[str, Any]:
    conn = get_connection()
    try:
        return fetch_settings(conn)
    finally:
        conn.close()


@app.put("/api/settings")
def put_settings(payload: SettingsModel) -> Dict[str, Any]:
    conn = get_connection()
    try:
        with conn:
            return save_settings(conn, payload.model_dump())
    finally:
        conn.close()


@app.put("/api/scan-history", response_model=List[ScanHistoryItem])
def put_scan_history(items: List[ScanHistoryItem]) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        with conn:
            return save_scan_history(conn, [item.model_dump() for item in items])
    finally:
        conn.close()


@app.put("/api/meta/demo")
def put_demo_flag(payload: DemoMetaPayload) -> Dict[str, bool]:
    conn = get_connection()
    try:
        with conn:
            return {"isDemoData": save_demo_flag(conn, payload.isDemoData)}
    finally:
        conn.close()


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    if not DIST_DIR.is_dir():
        return JSONResponse(
            status_code=503,
            content={
                "error": "Frontend build not found.",
                "hint": "Run `npm install && npm run build` in the project root.",
            },
        )

    dist_root = DIST_DIR.resolve()
    if full_path:
        candidate = (dist_root / full_path).resolve()
        if candidate.is_relative_to(dist_root) and candidate.is_file():
            return FileResponse(candidate)

    index_file = dist_root / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)

    return JSONResponse(
        status_code=503,
        content={
            "error": "dist/index.html is missing.",
            "hint": "Run `npm install && npm run build` in the project root.",
        },
    )

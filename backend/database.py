"""SQLite persistence layer with WAL mode and idempotent first-run seeding."""

import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, Iterable, List, Set

from .seed_data import DEFAULT_SETTINGS, SEED_BATCHES, SEED_PRODUCTS

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "pharmascan.db"

RESERVED_INITIALIZED = "_initialized"
RESERVED_IS_DEMO = "_is_demo_data"
RESERVED_SCAN_HISTORY = "_scan_history"
RESERVED_KEYS = {RESERVED_INITIALIZED, RESERVED_IS_DEMO, RESERVED_SCAN_HISTORY}


def get_db_path() -> Path:
    env_path = os.environ.get("PHARMASCAN_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


def _normalize_number(value: Any) -> Any:
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def _delete_missing_ids(
    conn: sqlite3.Connection, table: str, keep_ids: Set[str]
) -> None:
    if table not in {"products", "batches", "provider_mappings"}:
        raise ValueError(f"Unsupported table: {table}")
    if not keep_ids:
        conn.execute(f"DELETE FROM {table}")
        return
    rows = conn.execute(f"SELECT id FROM {table}").fetchall()
    to_delete = [row["id"] for row in rows if row["id"] not in keep_ids]
    chunk_size = 500
    for i in range(0, len(to_delete), chunk_size):
        chunk = to_delete[i : i + chunk_size]
        placeholders = ",".join("?" for _ in chunk)
        conn.execute(f"DELETE FROM {table} WHERE id IN ({placeholders})", chunk)


def _mark_initialized(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (RESERVED_INITIALIZED, json.dumps(True)),
    )


def init_db() -> None:
    conn = get_connection()
    try:
        with conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS products (
                    id TEXT PRIMARY KEY,
                    code TEXT NOT NULL,
                    alt_codes TEXT NOT NULL DEFAULT '[]',
                    format TEXT NOT NULL DEFAULT 'Manual',
                    name TEXT NOT NULL,
                    brand TEXT NOT NULL DEFAULT '',
                    tags TEXT NOT NULL DEFAULT '[]',
                    provider_price REAL NOT NULL DEFAULT 0,
                    custom_price REAL,
                    stock NUMERIC NOT NULL DEFAULT 0,
                    source TEXT NOT NULL DEFAULT 'manual',
                    notes TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_products_code ON products(code);

                CREATE TABLE IF NOT EXISTS batches (
                    id TEXT PRIMARY KEY,
                    product_id TEXT NOT NULL,
                    lot TEXT NOT NULL DEFAULT '',
                    expiry TEXT NOT NULL DEFAULT '',
                    serial TEXT NOT NULL DEFAULT '',
                    qty NUMERIC NOT NULL DEFAULT 0,
                    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_batches_product_id ON batches(product_id);

                CREATE TABLE IF NOT EXISTS provider_mappings (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    mapping TEXT NOT NULL DEFAULT '{}'
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )
            initialized = conn.execute(
                "SELECT 1 FROM settings WHERE key = ?", (RESERVED_INITIALIZED,)
            ).fetchone()
            if initialized is None:
                replace_products(conn, SEED_PRODUCTS)
                replace_batches(conn, SEED_BATCHES)
                save_settings(conn, DEFAULT_SETTINGS)
                save_scan_history(conn, [])
                save_demo_flag(conn, True)
                _mark_initialized(conn)
    finally:
        conn.close()


def fetch_products(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, code, alt_codes, format, name, brand, tags,
               provider_price, custom_price, stock, source, notes, updated_at
        FROM products
        ORDER BY rowid ASC
        """
    ).fetchall()
    return [
        {
            "id": r["id"],
            "code": r["code"],
            "altCodes": json.loads(r["alt_codes"] or "[]"),
            "format": r["format"],
            "name": r["name"],
            "brand": r["brand"],
            "tags": json.loads(r["tags"] or "[]"),
            "providerPrice": _normalize_number(r["provider_price"]),
            "customPrice": (
                None if r["custom_price"] is None else _normalize_number(r["custom_price"])
            ),
            "stock": _normalize_number(r["stock"]),
            "source": r["source"],
            "notes": r["notes"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def replace_products(conn: sqlite3.Connection, items: Iterable[Dict[str, Any]]) -> None:
    item_list = list(items)
    for item in item_list:
        conn.execute(
            """
            INSERT INTO products (
                id, code, alt_codes, format, name, brand, tags,
                provider_price, custom_price, stock, source, notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                code = excluded.code,
                alt_codes = excluded.alt_codes,
                format = excluded.format,
                name = excluded.name,
                brand = excluded.brand,
                tags = excluded.tags,
                provider_price = excluded.provider_price,
                custom_price = excluded.custom_price,
                stock = excluded.stock,
                source = excluded.source,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            """,
            (
                item["id"],
                item["code"],
                json.dumps(item.get("altCodes", [])),
                item.get("format", "Manual"),
                item["name"],
                item.get("brand", ""),
                json.dumps(item.get("tags", [])),
                item.get("providerPrice", 0),
                item.get("customPrice", None),
                item.get("stock", 0),
                item.get("source", "manual"),
                item.get("notes", ""),
                item.get("updatedAt", ""),
            ),
        )
    _delete_missing_ids(conn, "products", {item["id"] for item in item_list})
    _mark_initialized(conn)


def fetch_batches(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT id, product_id, lot, expiry, serial, qty
        FROM batches
        ORDER BY rowid ASC
        """
    ).fetchall()
    return [
        {
            "id": r["id"],
            "productId": r["product_id"],
            "lot": r["lot"],
            "expiry": r["expiry"],
            "serial": r["serial"],
            "qty": _normalize_number(r["qty"]),
        }
        for r in rows
    ]


def replace_batches(conn: sqlite3.Connection, items: Iterable[Dict[str, Any]]) -> None:
    item_list = list(items)
    for item in item_list:
        conn.execute(
            """
            INSERT INTO batches (id, product_id, lot, expiry, serial, qty)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                product_id = excluded.product_id,
                lot = excluded.lot,
                expiry = excluded.expiry,
                serial = excluded.serial,
                qty = excluded.qty
            """,
            (
                item["id"],
                item["productId"],
                item.get("lot", ""),
                item.get("expiry", ""),
                item.get("serial", ""),
                item.get("qty", 0),
            ),
        )
    _delete_missing_ids(conn, "batches", {item["id"] for item in item_list})
    _mark_initialized(conn)


def fetch_provider_mappings(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT id, name, mapping FROM provider_mappings ORDER BY rowid ASC"
    ).fetchall()
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "mapping": json.loads(r["mapping"] or "{}"),
        }
        for r in rows
    ]


def replace_provider_mappings(
    conn: sqlite3.Connection, items: Iterable[Dict[str, Any]]
) -> None:
    item_list = list(items)
    for item in item_list:
        conn.execute(
            """
            INSERT INTO provider_mappings (id, name, mapping)
            VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                mapping = excluded.mapping
            """,
            (
                item["id"],
                item["name"],
                json.dumps(item.get("mapping", {})),
            ),
        )
    _delete_missing_ids(conn, "provider_mappings", {item["id"] for item in item_list})
    _mark_initialized(conn)


def fetch_settings(conn: sqlite3.Connection) -> Dict[str, Any]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    merged = dict(DEFAULT_SETTINGS)
    for r in rows:
        if r["key"] in RESERVED_KEYS:
            continue
        merged[r["key"]] = json.loads(r["value"])
    return merged


def save_settings(conn: sqlite3.Connection, data: Dict[str, Any]) -> Dict[str, Any]:
    for key, value in data.items():
        if key in RESERVED_KEYS:
            continue
        conn.execute(
            """
            INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (key, json.dumps(value)),
        )
    _mark_initialized(conn)
    return fetch_settings(conn)


def fetch_scan_history(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    row = conn.execute(
        "SELECT value FROM settings WHERE key = ?", (RESERVED_SCAN_HISTORY,)
    ).fetchone()
    if row is None:
        return []
    parsed = json.loads(row["value"])
    return parsed if isinstance(parsed, list) else []


def save_scan_history(
    conn: sqlite3.Connection, items: Iterable[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    item_list = list(items)
    conn.execute(
        """
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (RESERVED_SCAN_HISTORY, json.dumps(item_list)),
    )
    _mark_initialized(conn)
    return item_list


def fetch_demo_flag(conn: sqlite3.Connection) -> bool:
    row = conn.execute(
        "SELECT value FROM settings WHERE key = ?", (RESERVED_IS_DEMO,)
    ).fetchone()
    return bool(json.loads(row["value"])) if row is not None else False


def save_demo_flag(conn: sqlite3.Connection, is_demo: bool) -> bool:
    conn.execute(
        """
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (RESERVED_IS_DEMO, json.dumps(bool(is_demo))),
    )
    _mark_initialized(conn)
    return bool(is_demo)


def load_all_state(conn: sqlite3.Connection) -> Dict[str, Any]:
    return {
        "products": fetch_products(conn),
        "batches": fetch_batches(conn),
        "providerMappings": fetch_provider_mappings(conn),
        "scanHistory": fetch_scan_history(conn),
        "settings": fetch_settings(conn),
        "isDemoData": fetch_demo_flag(conn),
    }

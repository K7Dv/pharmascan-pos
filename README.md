# PharmaScan POS

**PharmaScan POS** is an offline-first French desktop point-of-sale and inventory application for pharmacies, built with Electron, React, and Node.js built-in SQLite (`node:sqlite`). It runs completely locally with no cloud dependency, subscription, or external database server — and supports optional real-time 2-PC synchronization over your local network.

---

## Download & Install (Windows x64)

No Node.js or database setup is required for end users:

1. Go to the **[GitHub Releases](https://github.com/K7Dv/pharmascan-pos/releases)** page and download **`PharmaScan POS Setup 1.0.0.exe`**.
2. Run the installer and follow the setup wizard (creates Desktop and Start Menu shortcuts for **PharmaScan POS**).
3. Launch **PharmaScan POS** from the Desktop shortcut.

> **Data preservation:** Pharmacy data (`pharmascan.db` and `machine-config.json`) is stored in your Windows user data folder, separate from the installation directory (`deleteAppDataOnUninstall: false`). Uninstalling or reinstalling for an update keeps your catalog, batches, sales, and settings intact.
>
> For complete setup instructions in French — Owner PIN, USB 2D scanner / AZERTY fix, Excel/CSV supplier imports, automatic daily backups, and 2-PC LAN setup — see **[GUIDE_PHARMACIE.md](GUIDE_PHARMACIE.md)**.

---

## Key Features

- **USB 2D Barcode, QR & GS1 DataMatrix Scanning** — Captures GTIN, lot, expiry date, and serial number automatically (global HID listener) with built-in Windows AZERTY-to-QWERTY digit correction.
- **FEFO Batch Tracking & Expiry Safety** — Tracks multiple batches per product in First-Expired, First-Out order, blocks expired-stock checkout with audio/visual alarms, and suggests in-stock generics sharing the same DCI.
- **Counter Basket & Daily Cash Summary** — Multi-item basket with live change calculator, hard stock limits, and real-time daily sales log.
- **Supplier Excel & CSV/TSV Import** — Imports `.xlsx`, `.xls`, `.csv`, and `.tsv` wholesaler files with saved column-mapping profiles, dry-run preview, and restock mode without overwriting custom prices or pharmacist notes.
- **Anti-Theft Owner PIN Lock** — Main-process-enforced 4–6 digit PIN protecting stock, pricing, imports, reports, backups, and settings, with auto-lock timeout and per-PC session isolation.
- **Automatic Daily Backups & Financial Reports** — Daily SQLite backups via `sqlite.backup()` (30-day rotation in `Documents\PharmaScan_Backups`), pre-action safety snapshots, and 3 / 6 / 12-month sales vs. purchases reports with CSV export.
- **Zero-Dependency 2-PC LAN Sync** — Connect a second counter PC in Host/Client mode over local Wi-Fi or Ethernet using built-in `node:http` and Server-Sent Events (SSE) with pairing-key authentication.

---

## Tech Stack

- **Desktop Runtime:** Electron
- **Frontend:** React 19, Tailwind CSS v4, Lucide icons, SheetJS (`xlsx`)
- **Build & Tooling:** Vite (`electron-vite`), `electron-builder`, Vitest
- **Storage & Networking:** Node.js built-in `node:sqlite` (`DatabaseSync` + `backup`) and `node:http` (zero native C++ addons)

---

## Run From Source (Developers)

```bash
npm install
npm run dev
npm test
npm run build:win
```

`npm run build:win` compiles the main, preload, and renderer bundles and builds the Windows x64 NSIS installer inside `release/`.

---

## Documentation

- **[GUIDE_PHARMACIE.md](GUIDE_PHARMACIE.md)** — Full French installation, counter operation, backup, and 2-PC LAN setup guide with a ready-to-use deployment checklist.

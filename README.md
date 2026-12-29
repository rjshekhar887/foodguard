# FoodGuard

ESP32-based cooked-food **screening aid**, not food-safety certification. The FastAPI backend owns all screening assessments; the React frontend displays them. Gas values are raw ADC counts, not calibrated concentrations.

## Quick start (Windows PowerShell)

Requires Python 3.11+ and Node.js 22.12+ (tested on Python 3.12 and Node 24).

From the repository root, open two terminals:

**Terminal 1 — backend**

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

**Terminal 2 — frontend**

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5173. Backend health: http://localhost:8000/health; API docs: http://localhost:8000/docs.
On macOS/Linux, use `python3 -m venv .venv`, `.venv/bin/python` instead of the Windows Python path, and `cp .env.example .env`.

### Access from a phone / ESP32 on the same Wi-Fi

1. Find the computer's LAN IPv4 address (Windows: `ipconfig`). Replace `192.168.1.100` below with that actual address.
2. Before starting the backend, configure allowed browser origins:
   ```powershell
   $env:FOODGUARD_CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.100:5173"
   ```
   Bash: `export FOODGUARD_CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.100:5173"`.
3. In `frontend/.env`, set `VITE_API_BASE_URL=http://192.168.1.100:8000`. Restart Vite after changing the value. Rebuild if serving a production build.
4. Permit ports 5173 and 8000 on your private network firewall. Open `http://192.168.1.100:5173` on the phone. The ESP32 must use the backend's reachable LAN address and matching configured device ID, not its own localhost. No firmware changes are included here.

The API has no authentication and is intended for a trusted local prototype network only. Do not expose it to the public internet as-is.

## Workflow

- Register one of the four food categories and two storage conditions; enter the exact ESP32 ID to assign it automatically, or leave it blank. Assignment redirects future readings for the device to the new batch.
- The frontend polls the backend every 10 seconds after each completed request. Device online status comes from the server (default 120-second last-seen window). Sensor status is separately reported. Missing samples are not converted to zero, and last-sync failures mark cached data stale.
- Select a batch to see recorded readings, history, backend assessment and recent alerts. Assessment updates on sensor ingestion; **Refresh assessment** explicitly requests a new evaluation. The backend persists each evaluation, so polling uses the latest persisted assessment rather than creating a new one on every request.
- Attach a JPEG, PNG or WebP (up to 10 MB) and view uploaded images associated with that batch. Images are documentation only.
- **Explore demo** uses isolated in-memory examples; no live writes or demo fallback. Live mode is the default.

The backend uses local SQLite and `backend/uploads/` by default. Configure `FOODGUARD_DATABASE_URL` and `FOODGUARD_UPLOAD_DIR` before backend startup if needed. See [API contract](API_CONTRACT.md).

## Checks

From the root (Windows):
```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test
npm run build
npm run test:e2e
```

Browser tests require Google Chrome (`npx playwright install chrome`). For an alternate installed Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable path.

Optional live tests **write test records** to a running FastAPI server: use a disposable SQLite database and uploads directory, never a real deployment. Set `VITE_RUN_LIVE_TESTS=1` and `VITE_API_BASE_URL=http://127.0.0.1:8000` in the frontend terminal, then run `npm test` and `npm run test:e2e`. Both simulate sensor ingestion through the documented reading endpoint. Unset the flag for ordinary tests. See [integration notes](frontend/INTEGRATION_HANDOFF.md) for details and hardware checks.

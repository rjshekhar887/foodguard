# FoodGuard frontend

React + TypeScript + Vite dashboard for the FoodGuard college prototype. All project changes are contained in `frontend/`.

## Run locally

Use Node.js 22.12 or newer and npm. From the repository root:

```sh
cd frontend
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`). Set:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
```

```sh
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). For a phone on the same Wi-Fi, open the computer's LAN IP with that port and allow the dev server through your firewall if needed. When the backend is integrated, `localhost` on a phone refers to the phone: set `VITE_API_BASE_URL` to the backend computer's reachable address. Restart Vite after changing `.env`.

```sh
npm test
npm run build
npm run preview
```

Browser smoke tests use installed Google Chrome and exercise desktop and phone-sized layouts:

```sh
npm run test:e2e
```

The phone-sized check emulates a browser viewport; physical smartphone camera capture still needs a device check.

The production output is `frontend/dist/`. Environment values are public build-time configuration; never place secrets in `VITE_*` variables.

## What works now

- Responsive overview, batch registration, monitoring, details and searchable/filterable history.
- All four agreed food categories and two storage conditions.
- Charts for all five sensors, a recorded-values table, and explicit gaps for missing readings.
- Camera capture through the phone's file picker, image upload selection, preview and demo batch association. Supported preview files: JPEG, PNG and WebP up to 10 MB. Backend limits must be reconciled with the contract.
- Accessible labels, keyboard navigation, visible focus, status/error messages and loading/empty states.
- Explicit device disconnection, unknown device state, missing readings and unavailable assessments.

## Current integration status — blocked by missing contract

At implementation time, the remote repository contained only `LICENSE`; there was no README, frontend, backend or `API_CONTRACT.md`. The app starts in **live mode** and intentionally makes no HTTP requests. It displays “Backend integration pending,” never substitutes sample data for a backend failure, and disables live registration/upload.

**Explore demo** loads explicitly labeled, fixed fixtures. Demo registrations and images exist only in memory in this tab. Reloading or leaving demo mode resets them. Demo assessments are absent; no food-safety decision or threshold is implemented. Chart scales are based only on displayed values and are not safety thresholds. MQ sensor units remain unspecified pending the API contract; the UI does not claim readings are calibrated ppm.

This is a runnable frontend, **not completed hardware/backend integration**. Live polling, persistence, registration requests and image uploads remain blocked until the contract is supplied. See `INTEGRATION_HANDOFF.md`.

## Code map

- `src/App.tsx`: navigation, demo/live isolation and screen composition.
- `src/components/`: reusable registration, camera, chart, sensor, status and batch-table components.
- `src/model.ts`: **frontend view models**, not proposed backend JSON schemas.
- `src/api/backend.ts`: integration boundary and configurable API base URL. No guessed endpoints.
- `src/data/demo.ts`: clearly labeled demonstration fixtures, never used by live mode.
- `src/App.test.tsx`: live/demo separation, registration, missing data, photo attachment and blocked requests.

FoodGuard is a screening aid, not food-safety certification. Sensors and images cannot prove food is safe for consumption.

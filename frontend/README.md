# FoodGuard frontend

React + TypeScript + Vite. See the [root setup guide](../README.md) for exact backend/frontend startup commands, phone access and tests.

- `src/App.tsx`: live polling, navigation, demo isolation and screen composition.
- `src/api/backend.ts`: maps documented FastAPI responses into frontend view models and surfaces API errors. `VITE_API_BASE_URL` is build-time public configuration, not a secret.
- `src/model.ts`: view models, supported categories and sensor labels.
- `src/components/`: registration, camera, charts, sensor status and batch table.
- `src/data/demo.ts`: explicitly labeled, local demo fixtures.
- `src/api/live.integration.test.ts` and `e2e/live.spec.ts`: opt-in checks against a disposable FastAPI instance; simulated readings are NOT hardware measurements.

The frontend starts in live mode, never silently falls back to demo data, and does not calculate safety outcomes. FoodGuard is a screening aid, not food-safety certification.

Run `npm ci`, `npm run dev`, `npm test`, and `npm run build` from this directory. Production output: `dist/`.

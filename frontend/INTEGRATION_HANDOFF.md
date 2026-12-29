# Backend integration handoff

The frontend branch is independent of backend/ESP32 code. No shared configuration or backend API contract was changed or invented.

## Information needed from the backend developer

Please add the agreed `API_CONTRACT.md` with:

1. Exact methods and paths for listing/registering batches, batch details/history, device list/status, sensor history/latest readings, alerts and screening assessments.
2. Request/response examples, required vs nullable fields, food/storage enum values, ID types, lifecycle meaning, pagination and ordering.
3. Timestamp format/timezone, sensor units, calibration semantics and missing/disconnected/stale sample representation. Specify whether history is already ordered and how batch association works.
4. Assessment label, explanation and assessment-time fields; insufficient-data representation. The frontend will display these and never derive screening classifications.
5. Image upload method/path, multipart field name or documented alternate encoding, batch association, allowed types/size, success response and image retrieval URL/access rules.
6. Error format/status codes, authentication requirements, CORS origins, polling guidance and whether batch creation supports idempotency.

## Frontend work once the contract lands

Implement the three app-facing methods in `src/api/backend.ts`. These are internal UI operations, not endpoint proposals. Each can call the documented endpoints it needs. Map responses into `src/model.ts` rather than sending those view models directly as JSON. Use `API_BASE_URL`, propagate abort signals, check HTTP errors, validate response data, and preserve server validation messages.

`loadDashboard` currently rejects explicitly. `registerBatch` and `uploadImage` also reject. Once implemented, remove the contract-pending live controls/messages in `App.tsx`, `Registration.tsx` and `CameraUpload.tsx`; enable those actions based on readiness and loading state rather than demo mode. Add the agreed polling behavior with cleanup and no overlapping requests. Fetch batch histories/details on demand if required by the contract. Render retrieval failures and stale/disconnected data clearly; never replace a failed live request with demo data.

Verify with the backend developer: batch creation (including timezone), device association, disconnected sensor, null samples, backend assessment/explanation, archived history, image upload, backend unavailable, malformed responses, validation errors and CORS from the presentation phone. Then run an ESP32-to-dashboard end-to-end check together.

## Prototype assumptions

Demo image files are limited to JPEG/PNG/WebP and 10 MB only for browser preview. These are not backend limits. Demo connection status and archived lifecycle are UI fixtures. No elapsed-time safety calculation, frontend food-safety thresholds, image classification, or automatic donation recommendation exists.

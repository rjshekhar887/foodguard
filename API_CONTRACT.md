# FoodGuard Backend API Contract

Base URL (local development): `http://localhost:8000`
Interactive OpenAPI docs: `http://localhost:8000/docs`

> **Important Disclaimer:** FoodGuard is a screening aid, **not** a food-safety certification system. All screening assessments are returned by the backend; the frontend should display them transparently without independently calculating safety or inventing thresholds.

---

## Allowed Enum Values

- `food_type`: `"Cooked rice"` | `"Dal/sambar"` | `"Dry vegetable curry"` | `"Curd rice"`
- `storage_condition`: `"Room temperature"` | `"Refrigerated"`
- `assessment_status`:
  - `"INSUFFICIENT_DATA"`
  - `"MONITORING_ONLY"`
  - `"WARNING_REVIEW_REQUIRED"`
  - `"SAFETY_GATE_VIOLATION"`
  - `"SAFE_SCREENING_RESULT"`
- `safety_gate_status`: `"PASS"` | `"WARNING"` | `"VIOLATION"` | `"INDETERMINATE"`
- `ml_status`: `"NOT_TRAINED"` (supplementary ML is currently disabled)

---

## 1. Health Check

### `GET /health`
Response `200 OK`:
```json
{
  "status": "ok",
  "service": "foodguard-backend",
  "database": "ok",
  "timestamp": "2026-12-29T14:00:00Z"
}
```

---

## 2. Batch Management & Device Assignment

### `POST /api/batches`
Register a new cooked-food batch. If `device_id` is provided, that device is automatically assigned to this batch.

Request body:
```json
{
  "food_type": "Cooked rice",
  "cooking_timestamp": "2026-12-29T12:00:00Z",
  "storage_condition": "Room temperature",
  "device_id": "FOODGUARD_001"
}
```
Response `201 Created`:
```json
{
  "batch_id": "FG-20261229-A1B2C3",
  "food_type": "Cooked rice",
  "cooking_timestamp": "2026-12-29T12:00:00Z",
  "storage_condition": "Room temperature",
  "device_id": "FOODGUARD_001",
  "created_at": "2026-12-29T14:00:00Z",
  "status": "ACTIVE"
}
```

### `GET /api/batches`
List all batches (newest first) for Batch History.

Response `200 OK`: Array of:
```json
[
  {
    "batch_id": "FG-20261229-A1B2C3",
    "food_type": "Cooked rice",
    "cooking_timestamp": "2026-12-29T12:00:00Z",
    "storage_condition": "Room temperature",
    "device_id": "FOODGUARD_001",
    "created_at": "2026-12-29T14:00:00Z",
    "status": "ACTIVE",
    "reading_count": 5,
    "latest_assessment_status": "MONITORING_ONLY",
    "latest_evaluated_at": "2026-12-29T14:05:00Z",
    "image_count": 1
  }
]
```

### `GET /api/batches/{batch_id}`
Get full batch details (batch metadata, chronological `readings`, `latest_assessment`, and `images`).
Returns `404` if `batch_id` does not exist.

### `GET /api/devices`
List known ESP32 devices, their `active_batch_id`, `last_seen_at`, `last_sensor_status`, and `is_online` boolean.

### `POST /api/devices/{device_id}/assign`
Assign an ESP32 `device_id` to an existing `batch_id`:
```json
{
  "batch_id": "FG-20261229-A1B2C3"
}
```

---

## 3. Sensor Readings (ESP32 Ingestion & History)

### `POST /api/readings`
Used by the ESP32 over Wi-Fi (or test scripts). If `batch_id` is omitted, the backend resolves it from `device_id`'s active batch assignment. Returns `409 Conflict` if no active batch is assigned to `device_id`.

Request body (nested `gas_readings` or flat `mq135_raw`/`mq2_raw` both supported):
```json
{
  "device_id": "FOODGUARD_001",
  "timestamp": "2026-12-29T12:30:00Z",
  "food_temperature": 32.5,
  "ambient_temperature": 29.2,
  "humidity": 65.0,
  "gas_readings": {
    "MQ_135": { "raw": 1450, "status": "OK" },
    "MQ_2": { "raw": 920, "status": "OK" }
  },
  "dht22_status": "OK",
  "ds18b20_status": "OK",
  "sensor_status": "CONNECTED"
}
```
Response `201 Created`:
```json
{
  "message": "Sensor reading recorded.",
  "reading": {
    "reading_id": 1,
    "batch_id": "FG-20261229-A1B2C3",
    "device_id": "FOODGUARD_001",
    "timestamp": "2026-12-29T12:30:00Z",
    "food_temperature": 32.5,
    "ambient_temperature": 29.2,
    "humidity": 65.0,
    "mq135_raw": 1450.0,
    "mq2_raw": 920.0,
    "dht22_status": "OK",
    "ds18b20_status": "OK",
    "mq135_status": "OK",
    "mq2_status": "OK",
    "sensor_status": "CONNECTED"
  },
  "assessment_status": "MONITORING_ONLY"
}
```

### `GET /api/readings/{batch_id}`
Optional query param: `?limit=100` (returns latest N readings in chronological order).

---

## 4. Screening Assessment

### `GET /api/assessment/{batch_id}`
Evaluates and returns the latest transparent screening assessment:
```json
{
  "assessment_id": 2,
  "batch_id": "FG-20261229-A1B2C3",
  "assessment_status": "WARNING_REVIEW_REQUIRED",
  "assessment_reasons": [
    "Cooked food at room temperature for 2.5 hours is currently in the 5.0-60.0 C danger zone (latest: 32.5 C).",
    "Manual review required: refrigerate promptly or screen carefully before donation."
  ],
  "sensor_quality": {
    "overall_quality": "GOOD",
    "reading_count": 3,
    "valid_food_temp_count": 3,
    "valid_ambient_temp_count": 3,
    "valid_humidity_count": 3,
    "valid_mq135_count": 3,
    "valid_mq2_count": 3,
    "issues": []
  },
  "safety_gate_status": "WARNING",
  "ml_status": "NOT_TRAINED",
  "evaluated_at": "2026-12-29T14:30:00Z",
  "features": {
    "hours_since_cooking": 2.5,
    "latest_food_temperature": 32.5,
    "avg_food_temperature": 33.1
  }
}
```

---

## 5. Smartphone Camera Image Upload

### `POST /api/images/{batch_id}`
Multipart form-data upload with field name `file` (`.jpg`, `.jpeg`, `.png`, `.webp`, max 10 MB).

Response `201 Created`:
```json
{
  "image_id": 1,
  "batch_id": "FG-20261229-A1B2C3",
  "filename": "FG-20261229-A1B2C3_a1b2c3d4e5.jpg",
  "url": "/uploads/FG-20261229-A1B2C3_a1b2c3d4e5.jpg",
  "content_type": "image/jpeg",
  "upload_timestamp": "2026-12-29T14:35:00Z",
  "disclaimer": "Visual appearance cannot establish microbiological safety; image is stored for screening documentation only."
}
```
Images can be rendered in the frontend via `<img src={`${VITE_API_BASE_URL}${image.url}`} />`.

### `GET /api/images/{batch_id}`
Returns list of uploaded images for the batch.

---

## 6. Dashboard Summary

### `GET /api/dashboard/summary`
Response `200 OK`:
```json
{
  "total_batches": 4,
  "active_batches": 3,
  "devices": [
    {
      "device_id": "FOODGUARD_001",
      "active_batch_id": "FG-20261229-A1B2C3",
      "assigned_at": "2026-12-29T14:00:00Z",
      "last_seen_at": "2026-12-29T14:30:00Z",
      "last_sensor_status": "CONNECTED",
      "is_online": true
    }
  ],
  "latest_reading": { ... },
  "recent_assessments": [ ... ],
  "recent_alerts": [
    {
      "batch_id": "FG-20261229-A1B2C3",
      "food_type": "Cooked rice",
      "assessment_status": "WARNING_REVIEW_REQUIRED",
      "message": "Cooked food at room temperature for 2.5 hours is currently in the 5.0-60.0 C danger zone (latest: 32.5 C).",
      "evaluated_at": "2026-12-29T14:30:00Z"
    }
  ]
}
```

## Integration clarifications

- `GET /api/batches/{batch_id}` returns an object containing `batch` (BatchResponse), `readings` (SensorReadingResponse array, chronological), `latest_assessment` (AssessmentResponse or null), and `images` (BatchImageResponse array, newest first).
- SQLite may serialize UTC timestamps without an offset. Interpret offset-free response timestamps as UTC; registration clients should send an explicit timezone.
- Device `is_online` means the backend last received a device request within its configured online window (120 seconds by default); it is not proof that individual sensors work. Preserve `last_sensor_status` and each reading's sensor status.
- MQ-135 and MQ-2 values are raw ADC, not calibrated ppm.
- `GET /api/assessment/{batch_id}` evaluates and persists a record; use the persisted assessment from batch detail for routine polling. Ingestion also evaluates and persists an assessment.
- Errors use FastAPI's `detail` property (string or validation-error array). There is no API authentication or registration idempotency mechanism in this prototype.

# Backend integration notes

The original independent branches were merged with merge commits, preserving both developers' histories. The integration follows [API_CONTRACT.md](../API_CONTRACT.md) and the FastAPI routes and response schemas.

| UI operation | Backend |
|---|---|
| List batch history | GET /api/batches |
| Device status and recent alerts | GET /api/dashboard/summary |
| Batch metadata, readings, latest assessment and stored images | GET /api/batches/{batch_id} (actual response envelope: batch, readings, latest_assessment, images) |
| Register + optional device assignment | POST /api/batches |
| Explicit re-evaluation | GET /api/assessment/{batch_id} |
| Attach image | POST /api/images/{batch_id}, multipart field file |
| Display images | GET returned /uploads/ path |

The detail endpoint already supplies readings and image history; no duplicate requests to the individual list endpoints are required. SQLite responses can omit a timezone offset; backend storage is UTC, so those timestamps are interpreted as UTC. The frontend retains null samples, raw ADC values, server status and sensor-quality issues.

The prototype polls all batch detail records in parallel every 10 seconds after completing a snapshot. For a large deployment, add backend pagination and selected-batch-only detail loading. The backend has no authentication or archive mutation endpoint; the frontend does not invent either. The backend's explicit assessment endpoint writes a record even though it uses GET; it is only called on user request. Error responses are displayed, no write is auto-retried, and a failed poll never loads fixtures.

## Physical hardware verification remaining

- Confirm configured ESP32 ID and LAN reachability; register with that ID and check actual readings arrive under the correct batch.
- Verify DS18B20, DHT22, MQ-135 and MQ-2 independently, including sensor error statuses, voltage limits and calibration; raw ADC values are not ppm.
- Verify disconnect/reconnect and stale last-seen status against actual hardware.
- Test phone Wi-Fi access, CORS using the computer's real LAN origin, and actual camera capture. Desktop/mobile browser viewport tests do not emulate physical sensors or camera.
- Validate screening assumptions experimentally; never use prototype status as proof that food is microbiologically safe.

No ESP32 firmware files were changed.

// @vitest-environment node
// Opt-in: use a disposable running FastAPI instance, never a real deployment.
import { expect, it } from "vitest";
import { API_BASE_URL, backend } from "./backend";

it.skipIf(import.meta.env.VITE_RUN_LIVE_TESTS !== "1")(
  "registers, ingests simulated ESP32 data, polls, assesses, uploads and retrieves against FastAPI",
  async () => {
    const id = "INTEGRATION_TEST_" + Date.now();
    const now = Date.now();
    const batch = await backend.registerBatch({
      food: "Dal/sambar",
      storage: "Room temperature",
      cookedAt: new Date(now - 150 * 60_000).toISOString(),
      deviceId: id,
    });
    let snapshot = await backend.loadDashboard();
    expect(snapshot.devices.find((d) => d.id === id)).toMatchObject({
      activeBatchId: batch.id,
      connection: "disconnected",
    });
    expect(
      snapshot.batches.find((b) => b.id === batch.id)?.assessment?.label,
    ).toBe("INSUFFICIENT_DATA");
    for (const minutes of [15, 0]) {
      const ingestion = await fetch(API_BASE_URL + "/api/readings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: id,
          timestamp: new Date(now - minutes * 60_000).toISOString(),
          food_temperature: 32.5,
          ambient_temperature: 29.2,
          humidity: minutes ? null : 65,
          mq135_raw: 1450,
          mq2_raw: 920,
          dht22_status: "OK",
          ds18b20_status: "OK",
          sensor_status: "CONNECTED",
        }),
      });
      expect(ingestion.status).toBe(201);
      expect((await ingestion.json()).reading.batch_id).toBe(batch.id);
    }
    const assessment = await backend.assessBatch(batch.id);
    expect(assessment.label).toBe("WARNING_REVIEW_REQUIRED");
    const imageBytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVioAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    const imageUrl = await backend.uploadImage(
      batch.id,
      new File([imageBytes], "test.png", { type: "image/png" }),
    );
    expect((await fetch(imageUrl)).status).toBe(200);
    snapshot = await backend.loadDashboard();
    const selected = snapshot.batches.find((b) => b.id === batch.id)!;
    expect(selected.history).toHaveLength(2);
    expect(selected.history[0].humidity).toBeNull();
    expect(selected.history[1]).toMatchObject({
      food: 32.5,
      mq135: 1450,
      mq2: 920,
    });
    expect(selected.assessment?.label).toBe(assessment.label);
    expect(selected.imageUrls).toContain(imageUrl);
    expect(snapshot.devices.find((d) => d.id === id)).toMatchObject({
      connection: "connected",
      sensorStatus: "CONNECTED",
    });
    expect(snapshot.alerts.some((a) => a.title.includes(batch.id))).toBe(true);
    const cors = await fetch(API_BASE_URL + "/api/batches", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    expect(cors.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:5173",
    );
  },
  30_000,
);

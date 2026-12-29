import { afterEach, describe, expect, it, vi } from "vitest";
import { backend } from "./backend";

const batch = {
  batch_id: "FG-1",
  food_type: "Dal/sambar",
  cooking_timestamp: "2026-12-29T04:00:00",
  storage_condition: "Refrigerated",
  device_id: "ESP32",
  status: "ACTIVE",
};
const assessment = {
  batch_id: "FG-1",
  assessment_status: "MONITORING_ONLY",
  assessment_reasons: ["Backend reason"],
  evaluated_at: "2026-12-29T04:05:00Z",
  sensor_quality: { overall_quality: "PARTIAL", issues: ["Missing humidity"] },
  safety_gate_status: "INDETERMINATE",
  ml_status: "NOT_TRAINED",
};
const img = { batch_id: "FG-1", url: "/uploads/FG-1_a.jpg" };
const reading = {
  batch_id: "FG-1",
  timestamp: "2026-12-29T04:05:00",
  food_temperature: null,
  ambient_temperature: 24,
  humidity: null,
  mq135_raw: 0,
  mq2_raw: 123,
  ds18b20_status: "ERROR",
  sensor_status: "CONNECTED",
};
const summary = {
  devices: [
    {
      device_id: "ESP32",
      active_batch_id: "FG-1",
      is_online: false,
      last_seen_at: null,
      last_sensor_status: "ERROR",
    },
  ],
  recent_alerts: [
    {
      batch_id: "FG-1",
      food_type: "Dal/sambar",
      assessment_status: "WARNING_REVIEW_REQUIRED",
      message: "Review",
      evaluated_at: "2026-12-29T04:05:00Z",
    },
  ],
};
const response = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status });
afterEach(() => vi.unstubAllGlobals());
describe("FastAPI boundary", () => {
  it("maps actual detail envelope, UTC timestamps, null/zero values, device and alerts", async () => {
    const mock = vi.fn(async (url: string) =>
      response(
        url.endsWith("/api/batches")
          ? [batch]
          : url.endsWith("/summary")
            ? summary
            : {
                batch,
                readings: [reading],
                latest_assessment: assessment,
                images: [img],
              },
      ),
    );
    vi.stubGlobal("fetch", mock);
    const data = await backend.loadDashboard();
    expect(data.batches[0]).toMatchObject({
      id: "FG-1",
      cookedAt: "2026-12-29T04:00:00.000Z",
      history: [{ food: null, mq135: 0, statuses: { food: "ERROR" } }],
      assessment: {
        label: "MONITORING_ONLY",
        explanation: "Backend reason",
        quality: "PARTIAL",
      },
      imageUrl: expect.stringContaining(img.url),
    });
    expect(data.devices[0]).toMatchObject({
      connection: "disconnected",
      activeBatchId: "FG-1",
    });
    expect(data.alerts[0].detail).toBe("Review");
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it("sends documented register and multipart payloads, and requests assessment", async () => {
    const mock = vi.fn(async (url: string, _options: RequestInit) =>
      response(
        url.includes("/images/")
          ? img
          : url.includes("/assessment/")
            ? assessment
            : batch,
      ),
    );
    vi.stubGlobal("fetch", mock);
    await backend.registerBatch({
      food: "Dal/sambar",
      storage: "Refrigerated",
      cookedAt: "2026-12-29T04:00:00Z",
      deviceId: "ESP32",
    });
    expect(JSON.parse(String(mock.mock.calls[0][1].body))).toEqual({
      food_type: "Dal/sambar",
      storage_condition: "Refrigerated",
      cooking_timestamp: "2026-12-29T04:00:00Z",
      device_id: "ESP32",
    });
    await backend.uploadImage(
      "FG-1",
      new File(["image"], "food.jpg", { type: "image/jpeg" }),
    );
    expect((mock.mock.calls[1][1].body as FormData).get("file")).toBeInstanceOf(
      File,
    );
    expect(mock.mock.calls[1][1].headers).toBeUndefined();
    expect((await backend.assessBatch("FG-1")).label).toBe("MONITORING_ONLY");
  });
  it("preserves FastAPI errors and rejects malformed responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response(
          { detail: [{ loc: ["body", "food_type"], msg: "Invalid category" }] },
          422,
        ),
      ),
    );
    await expect(backend.loadDashboard()).rejects.toThrow(
      "HTTP 422: body.food_type: Invalid category",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response({ unexpected: true })),
    );
    await expect(backend.loadDashboard()).rejects.toThrow(
      "Invalid backend response",
    );
  });
});

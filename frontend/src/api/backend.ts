import {
  foodCategories,
  storageConditions,
  type Assessment,
  type Batch,
  type BatchDraft,
  type DashboardData,
  type Device,
  type Reading,
} from "../model";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");
export const POLL_INTERVAL_MS = 10_000;

type Json = Record<string, unknown>;
function invalid(field: string): never {
  throw new Error(`Invalid backend response: ${field}`);
}
function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid("object expected");
  return value as Json;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) return invalid("array expected");
  return value;
}
function str(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) return invalid(field);
  return value;
}
function nullableStr(value: unknown, field: string): string | null {
  return value == null ? null : str(value, field);
}
function numberOrNull(value: unknown, field: string): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value))
    return invalid(field);
  return value;
}
// SQLite can return offset-free datetimes. The backend stores these in UTC.
function time(value: unknown): string {
  const source = str(value, "timestamp");
  const date = new Date(
    /(?:Z|[+-]\d\d:\d\d)$/i.test(source) ? source : source + "Z",
  );
  if (!Number.isFinite(date.getTime())) return invalid("timestamp");
  return date.toISOString();
}
function strings(value: unknown, field: string): string[] {
  return list(value).map((item) => str(item, field));
}
function errorDetail(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value
      .map((entry) => {
        const e = object(entry);
        return `${Array.isArray(e.loc) ? e.loc.join(".") + ": " : ""}${String(e.msg ?? "Invalid input")}`;
      })
      .join("; ");
  return "";
}
async function request(
  path: string,
  signal?: AbortSignal,
  options: RequestInit = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      ...options,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      `Backend request failed (${path}). Check the server, network and CORS.`,
    );
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? errorDetail((payload as Json).detail)
        : "";
    throw new Error(`HTTP ${response.status}${detail ? ": " + detail : ""}`);
  }
  if (payload === null) return invalid(path);
  return payload;
}
function mapBatch(value: unknown): Batch {
  const b = object(value);
  const food = str(b.food_type, "food_type") as Batch["food"];
  const storage = str(
    b.storage_condition,
    "storage_condition",
  ) as Batch["storage"];
  if (!foodCategories.includes(food) || !storageConditions.includes(storage))
    return invalid("food/storage");
  const status = str(b.status, "status");
  if (status !== "ACTIVE" && status !== "ARCHIVED")
    return invalid("batch status");
  return {
    id: str(b.batch_id, "batch_id"),
    food,
    storage,
    cookedAt: time(b.cooking_timestamp),
    deviceId: nullableStr(b.device_id, "device_id") ?? "",
    lifecycle: status === "ACTIVE" ? "active" : "archived",
    history: [],
    assessment: null,
  };
}
function mapDevice(value: unknown): Device {
  const d = object(value);
  const id = str(d.device_id, "device_id");
  if (typeof d.is_online !== "boolean") return invalid("is_online");
  return {
    id,
    name: id,
    connection: d.is_online ? "connected" : "disconnected",
    lastSeen: d.last_seen_at == null ? null : time(d.last_seen_at),
    activeBatchId: nullableStr(d.active_batch_id, "active_batch_id"),
    sensorStatus: nullableStr(d.last_sensor_status, "last_sensor_status"),
  };
}
function mapReading(value: unknown, batchId: string): Reading {
  const r = object(value);
  if (r.batch_id !== batchId) return invalid("reading batch_id");
  return {
    at: time(r.timestamp),
    food: numberOrNull(r.food_temperature, "food_temperature"),
    ambient: numberOrNull(r.ambient_temperature, "ambient_temperature"),
    humidity: numberOrNull(r.humidity, "humidity"),
    mq135: numberOrNull(r.mq135_raw, "mq135_raw"),
    mq2: numberOrNull(r.mq2_raw, "mq2_raw"),
    statuses: {
      food: nullableStr(r.ds18b20_status, "ds18b20_status"),
      ambient: nullableStr(r.dht22_status, "dht22_status"),
      humidity: nullableStr(r.dht22_status, "dht22_status"),
      mq135: nullableStr(r.mq135_status, "mq135_status"),
      mq2: nullableStr(r.mq2_status, "mq2_status"),
    },
    sensorStatus: str(r.sensor_status, "sensor_status"),
  };
}
function mapAssessment(value: unknown, batchId: string): Assessment {
  const a = object(value);
  if (a.batch_id !== batchId) return invalid("assessment batch_id");
  const quality = object(a.sensor_quality);
  return {
    label: str(a.assessment_status, "assessment_status"),
    explanation: strings(a.assessment_reasons, "assessment_reasons").join("\n"),
    assessedAt: time(a.evaluated_at),
    quality: str(quality.overall_quality, "overall_quality"),
    issues: strings(quality.issues, "issues"),
    safetyGate: str(a.safety_gate_status, "safety_gate_status"),
    mlStatus: str(a.ml_status, "ml_status"),
  };
}
function mapImage(value: unknown, batchId: string): string {
  const image = object(value);
  if (image.batch_id !== batchId) return invalid("image batch_id");
  const path = str(image.url, "image URL");
  if (!/^\/uploads\/[\w.-]+$/.test(path)) return invalid("image URL");
  return API_BASE_URL + path;
}
const pathId = encodeURIComponent;

export const backend = {
  async loadDashboard(signal?: AbortSignal): Promise<DashboardData> {
    const [batchList, summary] = await Promise.all([
      request("/api/batches", signal),
      request("/api/dashboard/summary", signal),
    ]);
    const overview = object(summary);
    const batches = await Promise.all(
      list(batchList).map(async (item) => {
        const batch = mapBatch(item);
        // Detail returns the chronological readings, persisted assessment and images.
        // Do not call GET /assessment on every poll: it writes an assessment row.
        const detail = object(
          await request(`/api/batches/${pathId(batch.id)}`, signal),
        );
        const metadata = mapBatch(detail.batch);
        if (metadata.id !== batch.id) return invalid("batch detail ID");
        const images = list(detail.images).map((image) =>
          mapImage(image, batch.id),
        );
        return {
          ...metadata,
          history: list(detail.readings).map((r) => mapReading(r, batch.id)),
          assessment:
            detail.latest_assessment == null
              ? null
              : mapAssessment(detail.latest_assessment, batch.id),
          imageUrl: images[0],
          imageUrls: images,
        };
      }),
    );
    return {
      batches,
      devices: list(overview.devices).map(mapDevice),
      alerts: list(overview.recent_alerts).map((value, index) => {
        const a = object(value);
        const batchId = str(a.batch_id, "batch_id");
        const at = time(a.evaluated_at);
        return {
          id: `${batchId}-${at}-${index}`,
          title: `${str(a.assessment_status, "assessment_status")} · ${str(a.food_type, "food_type")} · ${batchId}`,
          detail: str(a.message, "message"),
          at,
        };
      }),
    };
  },
  async registerBatch(draft: BatchDraft, signal?: AbortSignal): Promise<Batch> {
    return mapBatch(
      await request("/api/batches", signal, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          food_type: draft.food,
          cooking_timestamp: draft.cookedAt,
          storage_condition: draft.storage,
          device_id: draft.deviceId.trim() || null,
        }),
      }),
    );
  },
  async uploadImage(
    batchId: string,
    file: File,
    signal?: AbortSignal,
  ): Promise<string> {
    const body = new FormData();
    body.append("file", file);
    return mapImage(
      await request(`/api/images/${pathId(batchId)}`, signal, {
        method: "POST",
        body,
      }),
      batchId,
    );
  },
  async assessBatch(
    batchId: string,
    signal?: AbortSignal,
  ): Promise<Assessment> {
    return mapAssessment(
      await request(`/api/assessment/${pathId(batchId)}`, signal),
      batchId,
    );
  },
};

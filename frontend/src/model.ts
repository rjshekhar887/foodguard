// UI view models only. These are NOT backend request or response schemas.
export const foodCategories = [
  "Cooked rice",
  "Dal/sambar",
  "Dry vegetable curry",
  "Curd rice",
] as const;
export const storageConditions = ["Room temperature", "Refrigerated"] as const;
export type FoodCategory = (typeof foodCategories)[number];
export type StorageCondition = (typeof storageConditions)[number];
export type SensorKey = "food" | "ambient" | "humidity" | "mq135" | "mq2";
export type Reading = { at: string } & Record<SensorKey, number | null>;
export type Device = {
  id: string;
  name: string;
  connection: "connected" | "disconnected" | "unknown";
  lastSeen: string | null;
};
export type Assessment = {
  label: string;
  explanation: string;
  assessedAt: string;
};
export type Batch = {
  id: string;
  food: FoodCategory;
  cookedAt: string;
  storage: StorageCondition;
  deviceId: string;
  lifecycle: "active" | "archived";
  history: Reading[];
  assessment: Assessment | null;
  imageUrl?: string;
};
export type BatchDraft = Pick<
  Batch,
  "food" | "cookedAt" | "storage" | "deviceId"
>;
export type Notice = { id: string; title: string; detail: string; at: string };
export type DashboardData = {
  batches: Batch[];
  devices: Device[];
  alerts: Notice[];
};
export const sensors: {
  key: SensorKey;
  label: string;
  unit: string;
  hint: string;
}[] = [
  { key: "food", label: "Food temperature", unit: "°C", hint: "DS18B20" },
  { key: "ambient", label: "Ambient temperature", unit: "°C", hint: "DHT22" },
  { key: "humidity", label: "Humidity", unit: "%", hint: "DHT22" },
  {
    key: "mq135",
    label: "MQ-135",
    unit: "",
    hint: "Unit pending API contract",
  },
  { key: "mq2", label: "MQ-2", unit: "", hint: "Unit pending API contract" },
];
export function formatTime(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not available"
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}
export function validateDraft(
  draft: BatchDraft,
  devices: Device[],
  now = Date.now(),
): string | null {
  if (!foodCategories.includes(draft.food))
    return "Choose a supported food category.";
  if (!storageConditions.includes(draft.storage))
    return "Choose a supported storage condition.";
  const cooked = new Date(draft.cookedAt).getTime();
  if (!Number.isFinite(cooked) || cooked > now)
    return "Enter a valid cooking date and time that is not in the future.";
  if (!devices.some((device) => device.id === draft.deviceId))
    return "Choose an available device.";
  return null;
}

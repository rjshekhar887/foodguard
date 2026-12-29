import type { DashboardData, Reading } from "../model";

// Explicit fixtures for UI demonstrations. Never used in live mode.
export function createDemoData(now = Date.now()): DashboardData {
  const at = (minutes: number) =>
    new Date(now - minutes * 60_000).toISOString();
  const history: Reading[] = Array.from({ length: 12 }, (_, i) => ({
    at: at((11 - i) * 5),
    food: 54 - i * 1.3,
    ambient: 27 + (i % 3) * 0.2,
    humidity: 62 + (i % 4),
    mq135: 210 + (i % 5) * 3,
    mq2: i === 5 ? null : 168 + (i % 3) * 2,
  }));
  return {
    devices: [
      {
        id: "demo-esp32-01",
        name: "Kitchen station 01",
        connection: "connected",
        lastSeen: at(0),
      },
      {
        id: "demo-esp32-02",
        name: "Kitchen station 02",
        connection: "disconnected",
        lastSeen: at(38),
      },
    ],
    batches: [
      {
        id: "DEMO-001",
        food: "Cooked rice",
        cookedAt: at(95),
        storage: "Room temperature",
        deviceId: "demo-esp32-01",
        lifecycle: "active",
        history,
        assessment: null,
      },
      {
        id: "DEMO-002",
        food: "Dal/sambar",
        cookedAt: at(130),
        storage: "Refrigerated",
        deviceId: "demo-esp32-02",
        lifecycle: "active",
        history: [],
        assessment: null,
      },
      {
        id: "DEMO-003",
        food: "Dry vegetable curry",
        cookedAt: at(1440),
        storage: "Refrigerated",
        deviceId: "demo-esp32-01",
        lifecycle: "archived",
        history: [],
        assessment: null,
      },
    ],
    alerts: [
      {
        id: "demo-alert-1",
        title: "Demo device disconnected",
        detail:
          "Kitchen station 02 has no current readings. This is a demonstration of a connection alert.",
        at: at(38),
      },
    ],
  };
}

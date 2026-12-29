import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import App from "./App";
import { backend } from "./api/backend";
import { createDemoData } from "./data/demo";
import { validateDraft, type BatchDraft } from "./model";
import CameraUpload from "./components/CameraUpload";
import HistoryChart from "./components/HistoryChart";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("live and demo separation", () => {
  it("starts in live mode, requests backend and never fabricates data", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<App />);
    expect(await screen.findByText(/Backend unavailable:/)).toBeInTheDocument();
    expect(screen.getByText("Device status unknown")).toBeInTheDocument();
    expect(screen.queryByText("DEMO-001")).not.toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it("resets all demo state when leaving demo and can find archived batches", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Explore demo" }));
    expect(
      screen.getByText("DEMO DATA — no real hardware readings"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Batch history" }));
    await user.selectOptions(screen.getByLabelText("Status"), "archived");
    expect(
      screen.getByRole("button", { name: "View DEMO-003" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "View DEMO-001" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Exit demo" }));
    expect(
      await screen.findByText("Device status unknown"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Kitchen station 01")).not.toBeInTheDocument();
  });
  it("creates a demo batch without readings or a fabricated assessment", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Explore demo" }));
    await user.click(screen.getByRole("button", { name: "Register batch" }));
    await user.selectOptions(
      screen.getByLabelText("Food category"),
      "Curd rice",
    );
    await user.type(
      screen.getByLabelText(/Cooking date and time/),
      "2026-01-01T10:00",
    );
    await user.selectOptions(
      screen.getByLabelText("Storage condition"),
      "Refrigerated",
    );
    await user.selectOptions(
      screen.getByLabelText("Monitoring device"),
      "demo-esp32-01",
    );
    await user.click(screen.getByRole("button", { name: "Create demo batch" }));
    expect(
      await screen.findByRole("heading", { name: "Batch details", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Curd rice" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Not assessed · insufficient data"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("No reading available")).toHaveLength(5);
  });
  it("surfaces backend write errors instead of substituting demo", async () => {
    await expect(
      backend.registerBatch({
        deviceId: "",
        food: "Cooked rice",
        storage: "Refrigerated",
        cookedAt: "2026-01-01T00:00:00Z",
      }),
    ).rejects.toThrow("Backend request failed");
    await expect(
      backend.uploadImage("batch", new File([], "image.png")),
    ).rejects.toThrow("Backend request failed");
  });
});

describe("registration input", () => {
  const devices = createDemoData().devices;
  const draft: BatchDraft = {
    food: "Cooked rice",
    storage: "Refrigerated",
    cookedAt: "2026-01-01T10:00:00Z",
    deviceId: devices[0].id,
  };
  it("rejects future cooking times and unknown devices", () => {
    expect(validateDraft(draft, devices, Date.parse("2025-01-01"))).toMatch(
      /not in the future/,
    );
    expect(validateDraft({ ...draft, deviceId: "unknown" }, devices)).toMatch(
      /available device/,
    );
    expect(validateDraft(draft, devices, Date.parse("2026-02-01"))).toBeNull();
  });
});

describe("images and history", () => {
  it("previews a photo and attaches it only on explicit action", async () => {
    const create = vi.fn(() => "blob:preview");
    const revoke = vi.fn();
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
    );
    const onAttach = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    const { unmount } = render(
      <CameraUpload
        batch={createDemoData().batches[0]}
        demo
        onAttach={onAttach}
      />,
    );
    const file = new File(["photo"], "food.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Upload food image"), file);
    expect(
      screen.getByAltText("Food image preview for DEMO-001"),
    ).toBeInTheDocument();
    expect(onAttach).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Attach to demo batch" }),
    );
    await waitFor(() => expect(onAttach).toHaveBeenCalledWith(file));
    expect(
      screen.getByText(/Demo image attached to DEMO-001/),
    ).toBeInTheDocument();
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:preview");
    vi.unstubAllGlobals();
  });
  it("keeps missing sensor samples visible in the accessible table", async () => {
    const user = userEvent.setup();
    render(<HistoryChart history={createDemoData().batches[0].history} demo />);
    await user.selectOptions(screen.getByLabelText("Sensor"), "mq2");
    expect(screen.getByRole("img")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("MQ-2 history, demo data"),
    );
    await user.click(screen.getByText("View recorded values"));
    expect(
      within(screen.getByRole("table")).getByText("Missing"),
    ).toBeInTheDocument();
  });
});

it("registers a live batch with the entered device ID and renders the server assessment", async () => {
  const user = userEvent.setup();
  const created = {
    id: "FG-LIVE",
    food: "Curd rice" as const,
    storage: "Refrigerated" as const,
    cookedAt: "2026-01-01T10:00:00Z",
    deviceId: "REAL_01",
    lifecycle: "active" as const,
    history: [],
    assessment: {
      label: "INSUFFICIENT_DATA",
      explanation: "Backend says no samples yet",
      assessedAt: "2026-01-01T10:05:00Z",
    },
  };
  const loader = vi
    .spyOn(backend, "loadDashboard")
    .mockResolvedValue({ batches: [], devices: [], alerts: [] });
  const register = vi
    .spyOn(backend, "registerBatch")
    .mockImplementation(async () => {
      loader.mockResolvedValue({
        batches: [created],
        devices: [
          {
            id: "REAL_01",
            name: "REAL_01",
            connection: "disconnected",
            lastSeen: null,
            activeBatchId: created.id,
          },
        ],
        alerts: [],
      });
      return created;
    });
  try {
    render(<App />);
    await screen.findByText(/Last synced/);
    await user.click(screen.getByRole("button", { name: "Register batch" }));
    await user.selectOptions(
      screen.getByLabelText("Food category"),
      "Curd rice",
    );
    await user.type(
      screen.getByLabelText(/Cooking date and time/),
      "2026-01-01T10:00",
    );
    await user.selectOptions(
      screen.getByLabelText("Storage condition"),
      "Refrigerated",
    );
    await user.type(
      screen.getByRole("combobox", { name: /Monitoring device/ }),
      "REAL_01",
    );
    await user.click(screen.getByRole("button", { name: "Save batch" }));
    expect(
      await screen.findByText("Backend says no samples yet"),
    ).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceId: "REAL_01",
        food: "Curd rice",
        storage: "Refrigerated",
      }),
    );
    expect(screen.getByText("INSUFFICIENT_DATA")).toBeInTheDocument();
  } finally {
    loader.mockRestore();
    register.mockRestore();
  }
});

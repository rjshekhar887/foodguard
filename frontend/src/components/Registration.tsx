import { useState, type FormEvent } from "react";
import {
  foodCategories,
  storageConditions,
  validateDraft,
  type BatchDraft,
  type Device,
} from "../model";

export default function Registration({
  devices,
  demo,
  onRegister,
  ready = true,
}: {
  devices: Device[];
  demo: boolean;
  ready?: boolean;
  onRegister: (draft: BatchDraft) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const localDate = String(data.get("cookedAt"));
    const draft: BatchDraft = {
      food: String(data.get("food")) as BatchDraft["food"],
      storage: String(data.get("storage")) as BatchDraft["storage"],
      cookedAt: localDate,
      deviceId: String(data.get("deviceId")),
    };
    const issue = validateDraft(draft, devices, Date.now(), !demo);
    if (issue) {
      setError(issue);
      return;
    }
    setError("");
    setPending(true);
    try {
      await onRegister({
        ...draft,
        cookedAt: new Date(localDate).toISOString(),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Registration failed. Try again.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel form-panel">
      <div className="panel-heading">
        <div>
          <h2>Register a food batch</h2>
          <p>Record its preparation and storage context.</p>
        </div>
      </div>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>
            Food category
            <select name="food" required>
              <option value="">Select a category</option>
              {foodCategories.map((food) => (
                <option key={food}>{food}</option>
              ))}
            </select>
          </label>
          <label>
            Cooking date and time
            <input type="datetime-local" name="cookedAt" required />
            <span className="caption">
              Your device’s local time; converted to UTC.
            </span>
          </label>
          <label>
            Storage condition
            <select name="storage" required>
              <option value="">Select storage</option>
              {storageConditions.map((storage) => (
                <option key={storage}>{storage}</option>
              ))}
            </select>
          </label>
          <label>
            Monitoring device
            {demo ? (
              <select name="deviceId" required disabled={!devices.length}>
                <option value="">
                  {devices.length ? "Select a device" : "No devices available"}
                </option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name} · {device.connection}
                    {demo ? " (demo)" : ""}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  name="deviceId"
                  list="known-devices"
                  maxLength={64}
                  placeholder="Optional ESP32 device ID"
                />
                <datalist id="known-devices">
                  {devices.map((device) => (
                    <option key={device.id} value={device.id}>
                      {device.connection}
                    </option>
                  ))}
                </datalist>
                <span className="caption">
                  Enter the exact configured ESP32 ID to assign it, or leave
                  blank to register without a device. Assigning an existing
                  device redirects its future readings.
                </span>
              </>
            )}
          </label>
        </div>
        <div className="info-box">
          {demo
            ? "DEMO DATA · This creates a temporary demo batch in this tab. It is not sent to the backend and will be lost on reload or when you leave demo mode."
            : "Live registration saves to the backend. Choose the correct device ID; screening is performed by the backend."}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button
          className="primary"
          disabled={pending || !ready || (demo && !devices.length)}
        >
          {pending ? "Registering…" : demo ? "Create demo batch" : "Save batch"}
        </button>
      </form>
    </section>
  );
}

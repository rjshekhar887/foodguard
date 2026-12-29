import type { ReactNode } from "react";
import type { Batch, Device } from "../model";
import { formatTime, sensors } from "../model";

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-mark" aria-hidden="true">
        ◎
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "amber";
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Connection({
  device,
  demo,
}: {
  device?: Device;
  demo: boolean;
}) {
  return (
    <Badge tone={device?.connection === "connected" ? "green" : "amber"}>
      {demo ? "Demo · " : ""}
      {device?.connection ?? "unknown"}
    </Badge>
  );
}
export function SensorCards({
  batch,
  demo,
  device,
}: {
  batch?: Batch;
  demo: boolean;
  device?: Device;
}) {
  const latest = batch?.history.at(-1);
  return (
    <>
      <div className="sensor-grid">
        {sensors.map((sensor) => {
          const value = latest?.[sensor.key];
          return (
            <article className="sensor-card" key={sensor.key}>
              <p>{sensor.label}</p>
              <strong>
                {value == null
                  ? "—"
                  : value.toLocaleString(undefined, {
                      maximumFractionDigits: 1,
                    })}
                <small>{value == null ? "" : sensor.unit}</small>
              </strong>
              <span>
                {value == null ? "No reading available" : sensor.hint}
                {latest?.statuses?.[sensor.key]
                  ? ` · ${latest.statuses[sensor.key]}`
                  : ""}
              </span>
            </article>
          );
        })}
      </div>
      <p className="caption">
        {latest
          ? `${demo ? "DEMO DATA · " : ""}Last sample: ${formatTime(latest.at)}${(!demo && device?.connection !== "connected") || device?.connection === "disconnected" ? " · Readings are historical; no confirmed current connection." : ""}`
          : "Insufficient data: no sensor samples are available."}
      </p>
      {latest?.sensorStatus && (
        <p className="caption">Reported sensor status: {latest.sensorStatus}</p>
      )}
    </>
  );
}
export function BatchTable({
  batches,
  devices,
  onSelect,
  demo,
}: {
  batches: Batch[];
  devices: Device[];
  onSelect: (id: string) => void;
  demo: boolean;
}) {
  if (!batches.length)
    return (
      <EmptyState title="No batches to display">
        Registered batches will appear here once data is available.
      </EmptyState>
    );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Batch / food</th>
            <th>Cooked at</th>
            <th>Storage</th>
            <th>Device</th>
            <th>Assessment</th>
            <th>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {batches.map((batch) => (
            <tr key={batch.id}>
              <td>
                <strong>{batch.food}</strong>
                <span className="cell-sub">
                  {batch.id} · {batch.lifecycle}
                </span>
              </td>
              <td>{formatTime(batch.cookedAt)}</td>
              <td>{batch.storage}</td>
              <td>
                <Connection
                  device={devices.find(
                    (d) =>
                      d.id === batch.deviceId &&
                      (demo || d.activeBatchId === batch.id),
                  )}
                  demo={demo}
                />
              </td>
              <td>{batch.assessment?.label ?? "Not assessed"}</td>
              <td>
                <button
                  className="text-button"
                  onClick={() => onSelect(batch.id)}
                  aria-label={`View ${batch.id}`}
                >
                  View ↗
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

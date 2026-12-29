import { useState } from "react";
import { formatTime, sensors, type Reading, type SensorKey } from "../model";
import { EmptyState } from "./UI";

export default function HistoryChart({
  history,
  demo,
}: {
  history: Reading[];
  demo: boolean;
}) {
  const [key, setKey] = useState<SensorKey>("food");
  const sensor = sensors.find((item) => item.key === key)!;
  const rows = [...history].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const values = rows
    .map((row) => row[key])
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const min = Math.min(...values),
    max = Math.max(...values);
  const start = Date.parse(rows[0]?.at),
    end = Date.parse(rows.at(-1)?.at ?? "");
  const point = (row: Reading) =>
    `${50 + ((Date.parse(row.at) - start) / (end - start || 1)) * 650},${170 - ((row[key]! - min) / (max - min || 1)) * 125}`;
  // Break the line at missing samples instead of suggesting continuous data.
  const segments: string[][] = [[]];
  rows.forEach((row) => {
    if (row[key] === null || !Number.isFinite(row[key])) segments.push([]);
    else segments.at(-1)!.push(point(row));
  });
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Sensor history</h2>
          <p>Recorded samples · {demo ? "DEMO DATA" : "backend readings"}</p>
        </div>
        <label className="compact-label">
          Sensor
          <select
            value={key}
            onChange={(e) => setKey(e.target.value as SensorKey)}
          >
            {sensors.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {values.length < 2 ? (
        <EmptyState title="Not enough samples to chart">
          At least two readings are needed. Missing values are never shown as
          zero.
        </EmptyState>
      ) : (
        <>
          <svg
            className="chart"
            viewBox="0 0 740 220"
            role="img"
            aria-label={`${sensor.label} history${demo ? ", demo data" : ""}. Use the table below for exact values.`}
          >
            {[45, 107.5, 170].map((y, i) => (
              <g key={y}>
                <line
                  x1="50"
                  y1={y}
                  x2="700"
                  y2={y}
                  stroke="#e4eae6"
                  strokeDasharray="4 5"
                />
                <text x="3" y={y + 4} fill="#66766e" fontSize="11">
                  {(max - (i * (max - min)) / 2).toFixed(1)}
                </text>
              </g>
            ))}
            {segments
              .filter((s) => s.length > 1)
              .map((segment, index) => (
                <polyline
                  key={index}
                  points={segment.join(" ")}
                  fill="none"
                  stroke="#23745b"
                  strokeWidth="3"
                />
              ))}
            {rows
              .filter((row) => row[key] !== null && Number.isFinite(row[key]))
              .map((row, i) => {
                const [cx, cy] = point(row).split(",");
                return (
                  <circle key={i} cx={cx} cy={cy} r="3.5" fill="#23745b">
                    <title>
                      {formatTime(row.at)}: {row[key]} {sensor.unit}
                    </title>
                  </circle>
                );
              })}
            <text x="50" y="205" fill="#66766e" fontSize="11">
              {formatTime(rows[0].at)}
            </text>
            <text x="700" y="205" textAnchor="end" fill="#66766e" fontSize="11">
              {formatTime(rows.at(-1)!.at)}
            </text>
          </svg>
          <p className="caption">
            {sensor.label}
            {sensor.unit
              ? ` (${sensor.unit})`
              : " · Raw ADC (not calibrated ppm)"}{" "}
            · Gaps indicate missing samples.
          </p>
        </>
      )}
      {rows.length > 0 && (
        <details>
          <summary>View recorded values</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Recorded at</th>
                  {sensors.map((s) => (
                    <th key={s.key}>
                      {s.label}
                      {s.unit ? ` (${s.unit})` : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>
                    <td>{formatTime(row.at)}</td>
                    {sensors.map((s) => (
                      <td key={s.key}>
                        {row[s.key] ?? "Missing"}
                        {row.statuses?.[s.key] ? (
                          <small className="cell-sub">
                            {row.statuses[s.key]}
                          </small>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { API_BASE_URL, POLL_INTERVAL_MS, backend } from "./api/backend";
import { createDemoData } from "./data/demo";
import { formatTime, type BatchDraft, type DashboardData } from "./model";
import {
  Badge,
  BatchTable,
  Connection,
  EmptyState,
  SensorCards,
} from "./components/UI";
import HistoryChart from "./components/HistoryChart";
import Registration from "./components/Registration";
import CameraUpload from "./components/CameraUpload";

type Page =
  | "Overview"
  | "Register batch"
  | "Live monitoring"
  | "Batch history"
  | "Batch details";
const emptyData: DashboardData = { batches: [], devices: [], alerts: [] };
const navigation: { page: Page; icon: string }[] = [
  { page: "Overview", icon: "◫" },
  { page: "Register batch", icon: "＋" },
  { page: "Live monitoring", icon: "⌁" },
  { page: "Batch history", icon: "◷" },
];
const subtitles: Record<Page, string> = {
  Overview: "A clearer picture of every food batch.",
  "Register batch": "Start with the context behind the food.",
  "Live monitoring": "Follow sensor readings and their recorded history.",
  "Batch history": "Find a batch and revisit its screening information.",
  "Batch details": "Preparation, readings and assessment in one place.",
};

export default function App() {
  const [demo, setDemo] = useState(false);
  const [data, setData] = useState<DashboardData>(emptyData);
  const [page, setPage] = useState<Page>("Overview");
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const ready = demo || (!!lastSync && !error && !writing);
  const urls = useRef(new Set<string>());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [page]);
  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );
  useEffect(() => {
    if (demo || writing) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      setLoading(true);
      try {
        const next = await backend.loadDashboard(controller.signal);
        if (!controller.signal.aborted) {
          setData(next);
          setLastSync(new Date().toISOString());
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setError(
            err instanceof Error ? err.message : "Unable to load backend data.",
          );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        }
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [demo, refresh, writing]);
  function toggleMode() {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    const next = !demo;
    setDemo(next);
    setData(next ? createDemoData() : emptyData);
    setSelected(next ? "DEMO-001" : "");
    setLoading(false);
    setLastSync(null);
    setError("");
    setMessage("");
    setQuery("");
    setFilter("all");
    setPage("Overview");
  }
  function viewBatch(id: string) {
    setSelected(id);
    setPage("Batch details");
    setMessage("");
  }
  async function register(draft: BatchDraft) {
    if (!demo) {
      setWriting(true);
      try {
        const created = await backend.registerBatch(draft);
        setData((current) => ({
          ...current,
          batches: [
            created,
            ...current.batches.filter((b) => b.id !== created.id),
          ],
        }));
        setSelected(created.id);
        setPage("Batch details");
        setMessage(`Batch ${created.id} registered on backend.`);
        setRefresh((n) => n + 1);
      } finally {
        setWriting(false);
      }
      return;
    }
    const id = `DEMO-${Array.from(
      crypto.getRandomValues(new Uint8Array(4)),
      (b) => b.toString(16).padStart(2, "0"),
    )
      .join("")
      .toUpperCase()}`;
    setData((current) => ({
      ...current,
      batches: [
        { ...draft, id, lifecycle: "active", history: [], assessment: null },
        ...current.batches,
      ],
    }));
    setSelected(id);
    setPage("Batch details");
    setMessage(
      "Demo batch created in this tab. Nothing was sent to the backend.",
    );
  }
  const batch =
    data.batches.find((item) => item.id === selected) ??
    data.batches.find((item) => item.lifecycle === "active") ??
    data.batches[0];
  const devices =
    error && !demo
      ? data.devices.map((d) => ({ ...d, connection: "unknown" as const }))
      : data.devices;
  const registeredDevice = devices.find((item) => item.id === batch?.deviceId);
  const device =
    registeredDevice && (demo || registeredDevice.activeBatchId === batch?.id)
      ? registeredDevice
      : undefined;
  const active = data.batches.filter((item) => item.lifecycle === "active");
  const filtered = data.batches.filter(
    (item) =>
      (filter === "all" || item.lifecycle === filter) &&
      `${item.id} ${item.food} ${item.storage}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  async function attach(file: File) {
    if (!batch) throw new Error("Select a batch first.");
    if (!demo) {
      setWriting(true);
      try {
        const imageUrl = await backend.uploadImage(batch.id, file);
        setData((current) => ({
          ...current,
          batches: current.batches.map((b) =>
            b.id === batch.id
              ? {
                  ...b,
                  imageUrl,
                  imageUrls: [imageUrl, ...(b.imageUrls ?? [])],
                }
              : b,
          ),
        }));
        setRefresh((n) => n + 1);
      } finally {
        setWriting(false);
      }
      return;
    }
    const imageUrl = URL.createObjectURL(file);
    urls.current.add(imageUrl);
    if (batch.imageUrl && urls.current.has(batch.imageUrl)) {
      URL.revokeObjectURL(batch.imageUrl);
      urls.current.delete(batch.imageUrl);
    }
    setData((current) => ({
      ...current,
      batches: current.batches.map((item) =>
        item.id === batch.id ? { ...item, imageUrl } : item,
      ),
    }));
  }
  async function assess() {
    if (!batch || demo || !ready) return;
    setWriting(true);
    setMessage("");
    try {
      const assessment = await backend.assessBatch(batch.id);
      setData((current) => ({
        ...current,
        batches: current.batches.map((b) =>
          b.id === batch.id ? { ...b, assessment } : b,
        ),
      }));
      setRefresh((n) => n + 1);
      setMessage("Backend assessment refreshed.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Assessment failed.");
    } finally {
      setWriting(false);
    }
  }
  const chooseBatch = (
    <label className="compact-label">
      Batch
      <select
        value={batch?.id ?? ""}
        onChange={(e) => setSelected(e.target.value)}
        disabled={!data.batches.length || writing}
      >
        {!data.batches.length && <option value="">No batches available</option>}
        {data.batches.map((item) => (
          <option value={item.id} key={item.id}>
            {item.id} · {item.food}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <a href="#main" className="brand" onClick={() => setPage("Overview")}>
          <span className="brand-icon" aria-hidden="true">
            F<span>↗</span>
          </span>
          <span>
            FoodGuard<small>COOKED-FOOD SCREENING</small>
          </span>
        </a>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map((item) => (
            <button
              key={item.page}
              className={page === item.page ? "nav-item selected" : "nav-item"}
              aria-current={page === item.page ? "page" : undefined}
              onClick={() => {
                setPage(item.page);
                setMessage("");
              }}
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.page}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="leaf" aria-hidden="true">
            ↗
          </span>
          <h3>
            More context.
            <br />
            Less uncertainty.
          </h3>
          <p>A screening aid for surplus cooked food.</p>
          <span className="caption">College project · Prototype</span>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            FoodGuard <span className="breadcrumb">/ {page}</span>
          </span>
          <div className="actions">
            <Badge tone={demo ? "amber" : "neutral"}>
              {demo ? "DEMO DATA" : "Live backend"}
            </Badge>
            <button
              className="mode-button"
              onClick={toggleMode}
              disabled={writing}
            >
              {demo ? "Exit demo" : "Explore demo"}
            </button>
          </div>
        </header>
        <main id="main">
          <div className={`mode-banner ${demo ? "demo" : ""}`} role="status">
            <strong>
              {demo
                ? "DEMO DATA — no real hardware readings"
                : "LIVE DATA — backend screening"}
            </strong>
            <span>
              {demo
                ? "Sample readings are fixed fixtures. New batches and images stay in this tab and reset when you exit or reload."
                : "Readings and screening status come from the configured backend; no demo fallback."}
            </span>
          </div>
          <div className="page-heading">
            <div>
              <p className="eyebrow">FOODGUARD WORKSPACE</p>
              <h1 ref={heading} tabIndex={-1}>
                {page === "Overview" ? "Dashboard overview" : page}
              </h1>
              <p>{subtitles[page]}</p>
            </div>
            {page === "Overview" && (
              <button
                className="primary"
                onClick={() => setPage("Register batch")}
              >
                ＋ Register batch
              </button>
            )}
          </div>
          {message && (
            <div className="info-box" role="status">
              {message}
            </div>
          )}
          {!demo && (
            <div className="integration-note">
              <span>
                {error
                  ? `Backend unavailable: ${error}. ${lastSync ? `Displayed data is stale (last successful sync: ${formatTime(lastSync)}).` : "No live data loaded."}`
                  : lastSync
                    ? `Last synced ${formatTime(lastSync)} · auto-refresh every 10 seconds`
                    : "Connecting to backend…"}
                <small>
                  Configured backend: <code>{API_BASE_URL}</code>
                </small>
              </span>
              <button
                className="secondary"
                disabled={loading || writing}
                onClick={() => setRefresh((n) => n + 1)}
              >
                {error ? "Retry" : "Refresh"}
              </button>
            </div>
          )}
          {page === "Overview" && (
            <>
              <div className="stats-grid">
                <article className="stat-card">
                  <span>Active batches</span>
                  <strong>
                    {demo || lastSync
                      ? active.length.toString().padStart(2, "0")
                      : "—"}
                  </strong>
                  <small>
                    {demo
                      ? "Demo batches in progress"
                      : "Registered active batches"}
                  </small>
                </article>
                <article className="stat-card">
                  <span>Devices connected</span>
                  <strong>
                    {demo || (lastSync && !error)
                      ? `${devices.filter((d) => d.connection === "connected").length} / ${data.devices.length}`
                      : "—"}
                  </strong>
                  <small>
                    {demo
                      ? "Simulated connection status"
                      : "Latest reported device status"}
                  </small>
                </article>
                <article className="stat-card">
                  <span>Available assessments</span>
                  <strong>
                    {demo || lastSync
                      ? data.batches.filter((b) => b.assessment).length
                      : "—"}
                  </strong>
                  <small>Assessments come from the backend</small>
                </article>
                <article className="stat-card">
                  <span>Recent alerts</span>
                  <strong>
                    {demo || lastSync
                      ? data.alerts.length.toString().padStart(2, "0")
                      : "—"}
                  </strong>
                  <small>
                    {demo
                      ? "Example connection alert"
                      : "Recent screening alerts"}
                  </small>
                </article>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Latest sensor readings</h2>
                    <p>
                      {batch
                        ? `${batch.food} · ${batch.id}`
                        : "Select a registered batch to monitor"}
                    </p>
                  </div>
                  {chooseBatch}
                </div>
                <SensorCards batch={batch} device={device} demo={demo} />
              </section>
              <div className="overview-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Device connections</h2>
                      <p>Know where each reading comes from.</p>
                    </div>
                  </div>
                  {data.devices.length ? (
                    <ul className="device-list">
                      {devices.map((d) => (
                        <li key={d.id}>
                          <span className="device-icon" aria-hidden="true">
                            ▣
                          </span>
                          <div>
                            <strong>{d.name}</strong>
                            <small>Last seen {formatTime(d.lastSeen)}</small>
                            {!demo && (
                              <small>
                                Assigned: {d.activeBatchId ?? "None"} · Sensors:{" "}
                                {d.sensorStatus ?? "Unknown"}
                              </small>
                            )}
                          </div>
                          <Connection device={d} demo={demo} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="Device status unknown">
                      No device information has been received.
                    </EmptyState>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Recent alerts</h2>
                      <p>Connection and screening updates.</p>
                    </div>
                  </div>
                  {data.alerts.length ? (
                    data.alerts.map((alert) => (
                      <article className="alert-card" key={alert.id}>
                        <Badge tone="amber">
                          {demo ? "DEMO DATA" : "Alert"}
                        </Badge>
                        <h3>{alert.title}</h3>
                        <p>{alert.detail}</p>
                        <small>{formatTime(alert.at)}</small>
                      </article>
                    ))
                  ) : (
                    <EmptyState
                      title={
                        lastSync ? "No recent alerts" : "Alerts unavailable"
                      }
                    >
                      {lastSync
                        ? "The backend returned no recent screening alerts."
                        : "No backend alert data has been received."}
                    </EmptyState>
                  )}
                </section>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Active batches</h2>
                    <p>Preparation context and screening status.</p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setPage("Batch history")}
                  >
                    View all batches ↗
                  </button>
                </div>
                <BatchTable
                  batches={active}
                  devices={devices}
                  onSelect={viewBatch}
                  demo={demo}
                />
              </section>
            </>
          )}
          {page === "Register batch" && (
            <Registration
              key={String(demo)}
              devices={devices}
              demo={demo}
              ready={ready}
              onRegister={register}
            />
          )}
          {page === "Live monitoring" && (
            <>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>{batch?.food ?? "Live monitoring"}</h2>
                    <p>
                      {demo
                        ? "Fixed demo samples; no live polling."
                        : "Readings refresh automatically from the backend."}
                    </p>
                  </div>
                  {chooseBatch}
                </div>
                <div className="monitor-status">
                  <Connection device={device} demo={demo} />
                  {device?.connection === "disconnected" && (
                    <span>No current readings from this device.</span>
                  )}
                </div>
                <SensorCards batch={batch} device={device} demo={demo} />
              </section>
              <HistoryChart history={batch?.history ?? []} demo={demo} />
            </>
          )}
          {page === "Batch history" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>All batches</h2>
                  <p>
                    {demo
                      ? `${filtered.length} demo batches`
                      : `${filtered.length} registered batches`}
                  </p>
                </div>
                <div className="filters">
                  <label className="compact-label">
                    Search batches
                    <input
                      type="search"
                      placeholder="Food, batch ID or storage"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <label className="compact-label">
                    Status
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="all">All batches</option>
                      <option value="active">Active</option>
                      <option value="archived">Archived</option>
                    </select>
                  </label>
                </div>
              </div>
              <BatchTable
                batches={filtered}
                devices={devices}
                onSelect={viewBatch}
                demo={demo}
              />
            </section>
          )}
          {page === "Batch details" &&
            (batch ? (
              <>
                <div className="detail-toolbar">
                  <button
                    className="text-button"
                    onClick={() => setPage("Batch history")}
                  >
                    ← Batch history
                  </button>
                  {chooseBatch}
                </div>
                <div className="details-grid">
                  <div>
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>{batch.food}</h2>
                          <p>{batch.id}</p>
                        </div>
                        <Badge>{batch.lifecycle}</Badge>
                      </div>
                      <dl className="batch-info">
                        <div>
                          <dt>Cooked at</dt>
                          <dd>{formatTime(batch.cookedAt)}</dd>
                        </div>
                        <div>
                          <dt>Storage condition</dt>
                          <dd>{batch.storage}</dd>
                        </div>
                        <div>
                          <dt>Monitoring device</dt>
                          <dd>
                            {registeredDevice?.name ??
                              (batch.deviceId || "Unassigned")}
                            {!demo && registeredDevice && !device
                              ? " (not currently assigned to this batch)"
                              : ""}
                          </dd>
                        </div>
                        <div>
                          <dt>Device connection</dt>
                          <dd>
                            <Connection device={device} demo={demo} />
                          </dd>
                        </div>
                      </dl>
                    </section>
                    <section className="panel assessment">
                      <div className="panel-heading">
                        <div>
                          <h2>Screening assessment</h2>
                          <p>Provided exclusively by the backend.</p>
                          {!demo && (
                            <button
                              className="secondary"
                              disabled={!ready}
                              onClick={() => void assess()}
                            >
                              Refresh assessment
                            </button>
                          )}
                        </div>
                      </div>
                      {batch.assessment ? (
                        <>
                          <Badge>{batch.assessment.label}</Badge>
                          <p className="assessment-explanation">
                            {batch.assessment.explanation}
                          </p>
                          {batch.assessment.quality && (
                            <p>
                              Sensor quality: {batch.assessment.quality} · Gate:{" "}
                              {batch.assessment.safetyGate} · ML:{" "}
                              {batch.assessment.mlStatus}
                            </p>
                          )}
                          {!!batch.assessment.issues?.length && (
                            <ul>
                              {batch.assessment.issues.map((issue) => (
                                <li key={issue}>{issue}</li>
                              ))}
                            </ul>
                          )}

                          <p className="caption">
                            Assessed {formatTime(batch.assessment.assessedAt)}
                          </p>
                        </>
                      ) : (
                        <EmptyState title="Not assessed · insufficient data">
                          No backend assessment has been received for this
                          batch. Sensor values and images alone cannot establish
                          food safety.
                        </EmptyState>
                      )}
                    </section>
                  </div>
                  <CameraUpload
                    key={`${demo}-${batch.id}`}
                    batch={batch}
                    demo={demo}
                    ready={ready}
                    onAttach={attach}
                  />
                </div>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Latest readings</h2>
                  </div>
                  <SensorCards batch={batch} device={device} demo={demo} />
                </section>
                <HistoryChart history={batch.history} demo={demo} />
              </>
            ) : (
              <section className="panel">
                <EmptyState title="No batch selected">
                  Choose a batch from history when records become available.
                </EmptyState>
              </section>
            ))}
          <footer>
            <span className="footer-brand">FoodGuard</span>
            <p>
              A screening aid, not food-safety certification. Sensors and images
              cannot prove food is safe for consumption.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}

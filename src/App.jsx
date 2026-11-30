import { useEffect, useMemo, useState } from "react";
import IncidentForm from "./components/IncidentForm";
import IncidentCard from "./components/IncidentCard";
import QRExchange from "./components/QRExchange";
import RescueCoordinator from "./components/RescueCoordinator";
import {
  ROLES,
  encodeQRPackets,
  mergeIncidentBatch,
} from "./utils/syncEngine";
import {
  createDemoIncidents,
  loadDeviceIdentity,
  loadIncidents,
  loadSyncLogs,
  saveDeviceIdentity,
  saveIncidents,
  saveSyncLogs,
} from "./utils/storage";
import "./App.css";

export default function App() {
  const [realOnline, setRealOnline] = useState(navigator.onLine);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const isOnline = realOnline && !simulateOffline;

  const [activeTab, setActiveTab] = useState("dashboard");
  const [identity, setIdentity] = useState(() => loadDeviceIdentity());
  const [incidents, setIncidents] = useState(() => loadIncidents());
  const [syncLogs, setSyncLogs] = useState(() => loadSyncLogs());
  const [duplicatesBlocked, setDuplicatesBlocked] = useState(0);

  const [notice, setNotice] = useState(null);
  const [qrPayload, setQrPayload] = useState(null);
  const [syncingServer, setSyncingServer] = useState(false);

  useEffect(() => {
    const update = () => setRealOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    saveIncidents(incidents);
  }, [incidents]);

  useEffect(() => {
    saveDeviceIdentity(identity);
  }, [identity]);

  useEffect(() => {
    saveSyncLogs(syncLogs);
  }, [syncLogs]);

  function addLog(action, detail) {
    setSyncLogs((prev) => [
      {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        action,
        detail,
      },
      ...prev.slice(0, 99),
    ]);
  }

  function handleCreateIncident(incident) {
    setIncidents((prev) => [incident, ...prev]);
    addLog("CREATED", `${incident.type} at ${incident.location} (${incident.severity})`);
    setNotice({
      type: "success",
      text: `Offline incident saved (${incident.id.slice(0, 8)}). Ready for QR relay.`,
    });
  }

  function handleUpdateIncident(updated) {
    setIncidents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    addLog(
      "UPDATED",
      `${updated.type} (${updated.id.slice(0, 8)}) → Rev ${updated.revision} [${updated.status}]`
    );
    setNotice({
      type: "success",
      text: `Updated to Revision ${updated.revision}. History preserved.`,
    });
  }

  function handleGenerateQR(list, label) {
    try {
      const encoded = encodeQRPackets(list);
      setQrPayload({ ...encoded, label });
      setActiveTab("exchange");
      addLog("QR_GEN", `Generated ${encoded.chunks.length} QR packet(s) for ${label} (${encoded.totalBytes} B)`);
    } catch (err) {
      setNotice({ type: "error", text: err.message || "Could not generate QR packet." });
    }
  }

  function handleImportIncidents(incomingArray, sourceLabel) {
    const { nextIncidents, stats } = mergeIncidentBatch(incidents, incomingArray, {
      incrementHop: true,
    });

    setIncidents(nextIncidents);

    if (stats.duplicate > 0) {
      setDuplicatesBlocked((c) => c + stats.duplicate);
    }

    const parts = [];
    if (stats.created) parts.push(`${stats.created} new`);
    if (stats.updated) parts.push(`${stats.updated} updated`);
    if (stats.duplicate) parts.push(`${stats.duplicate} duplicate(s) blocked`);
    if (stats.conflict) parts.push(`${stats.conflict} conflict(s)`);
    if (stats.invalid) parts.push(`${stats.invalid} invalid`);

    const summaryText = parts.join(", ") || "No changes";
    addLog("SYNC_IN", `${sourceLabel}: ${summaryText}`);

    if (stats.created > 0 || stats.updated > 0) {
      return {
        type: "success",
        title: "Sync Successful",
        detail: `${sourceLabel}: ${summaryText}.`,
      };
    }
    if (stats.duplicate > 0) {
      return {
        type: "warning",
        title: "Duplicate Caught & Ignored",
        detail: `${sourceLabel}: ${summaryText}. Existing local records preserved.`,
      };
    }
    return {
      type: "error",
      title: "Conflict or Invalid Data",
      detail: `${sourceLabel}: ${summaryText}.`,
    };
  }

  async function handleSyncToServer() {
    if (!isOnline || incidents.length === 0) return;
    setSyncingServer(true);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incidents }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = await res.json();
      addLog(
        "CENTRAL_SYNC",
        `Uploaded to central server: ${data.summary?.created || 0} created, ${data.summary?.updated || 0} updated, ${data.summary?.duplicates || 0} duplicates`
      );
      setNotice({
        type: "success",
        text: `Central Sync Complete (${data.summary?.totalOnServer || 0} total on server).`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Central server unreachable (offline or backend not running). Data remains safe locally.",
      });
    } finally {
      setSyncingServer(false);
    }
  }

  function handleLoadDemo() {
    const demos = createDemoIncidents(identity.deviceId);
    const result = handleImportIncidents(demos, "Demo Scenario");
    setNotice({ type: result.type === "error" ? "error" : "success", text: result.detail });
  }

  function handleClearAll() {
    setIncidents([]);
    setSyncLogs([]);
    setDuplicatesBlocked(0);
    setQrPayload(null);
    setNotice({ type: "info", text: "Local device storage cleared." });
  }

  const stats = useMemo(() => {
    const openCount = incidents.filter((i) => i.status !== "Resolved").length;
    const criticalCount = incidents.filter((i) => i.severity === "Critical" && i.status !== "Resolved").length;
    const totalPeople = incidents.reduce((sum, i) => sum + (Number(i.people) || 0), 0);
    return { openCount, criticalCount, totalPeople };
  }, [incidents]);

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <h1>
            SIGNAL <span>ZERO</span>
          </h1>
          <p>COMMUNICATION WITHOUT INTERNET</p>
        </div>

        <div className="header-controls">
          <div className="identity-pill">
            <span>Device: <code>{identity.deviceId}</code></span>
            <select
              aria-label="Operator Role"
              value={identity.role}
              onChange={(e) => setIdentity({ ...identity, role: e.target.value })}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <button
            className={`status-toggle ${isOnline ? "status-online" : "status-offline"}`}
            onClick={() => setSimulateOffline((v) => !v)}
            title="Click to simulate Offline Mode for live demonstrations"
          >
            <span className="dot" />
            {isOnline ? "ONLINE (CLICK TO SIMULATE OFFLINE)" : simulateOffline ? "SIMULATED OFFLINE" : "OFFLINE MODE"}
          </button>

          {isOnline && (
            <button
              className="btn-primary btn-sm"
              disabled={syncingServer || incidents.length === 0}
              onClick={handleSyncToServer}
            >
              {syncingServer ? "SYNCING..." : "UPLOAD TO CENTRAL"}
            </button>
          )}
        </div>
      </header>

      <nav className="nav-tabs">
        <button
          className={activeTab === "dashboard" ? "tab active" : "tab"}
          onClick={() => setActiveTab("dashboard")}
        >
          Dashboard & Report
        </button>
        <button
          className={activeTab === "exchange" ? "tab active" : "tab"}
          onClick={() => setActiveTab("exchange")}
        >
          QR Exchange {qrPayload ? "●" : ""}
        </button>
        <button
          className={activeTab === "coordinator" ? "tab active" : "tab"}
          onClick={() => setActiveTab("coordinator")}
        >
          Rescue Coordinator ({stats.openCount})
        </button>
        <button
          className={activeTab === "logs" ? "tab active" : "tab"}
          onClick={() => setActiveTab("logs")}
        >
          Sync Log ({syncLogs.length})
        </button>
      </nav>

      <main className="container">
        <section className="stats">
          <div className="stat-card">
            <span>ACTIVE INCIDENTS</span>
            <h2>{stats.openCount}</h2>
            <small>{stats.criticalCount} Critical</small>
          </div>
          <div className="stat-card">
            <span>PEOPLE AFFECTED</span>
            <h2>{stats.totalPeople}</h2>
            <small>Across {incidents.length} total reports</small>
          </div>
          <div className="stat-card">
            <span>DUPLICATES CAUGHT</span>
            <h2 className="amber">{duplicatesBlocked}</h2>
            <small>Prevented double-counting</small>
          </div>
          <div className="stat-card">
            <span>NETWORK STATUS</span>
            <h2 className={isOnline ? "green" : "orange"}>
              {isOnline ? "Connected" : "Offline"}
            </h2>
            <small>{isOnline ? "Central upload ready" : "QR relay active"}</small>
          </div>
        </section>

        {notice && (
          <div className={`notice notice-${notice.type || "info"}`}>
            <span>{notice.text}</span>
            <button className="dismiss" onClick={() => setNotice(null)}>×</button>
          </div>
        )}

        {activeTab === "dashboard" && (
          <section className="content-grid">
            <IncidentForm identity={identity} onCreate={handleCreateIncident} />

            <div className="panel">
              <div className="panel-header">
                <div>
                  <h3>Local Incident Records</h3>
                  <p className="muted">Stored offline on this device. Sync via QR anytime.</p>
                </div>
                <div className="panel-tools">
                  <button className="btn-secondary btn-sm" onClick={handleLoadDemo}>
                    LOAD DEMO DATA
                  </button>
                  {incidents.length > 0 && (
                    <button className="btn-ghost btn-sm" onClick={handleClearAll}>
                      CLEAR
                    </button>
                  )}
                </div>
              </div>

              {incidents.length === 0 ? (
                <div className="empty">
                  <h3>No incidents recorded yet</h3>
                  <p>Create an emergency report on the left, scan a QR code, or load demo data.</p>
                </div>
              ) : (
                <div className="incident-list">
                  {incidents.map((item) => (
                    <IncidentCard
                      key={item.id}
                      item={item}
                      identity={identity}
                      onGenerateQR={handleGenerateQR}
                      onUpdateIncident={handleUpdateIncident}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "exchange" && (
          <QRExchange
            incidents={incidents}
            qrPayload={qrPayload}
            onClearQR={() => setQrPayload(null)}
            onGenerateBatchQR={handleGenerateQR}
            onImportIncidents={handleImportIncidents}
          />
        )}

        {activeTab === "coordinator" && (
          <RescueCoordinator
            incidents={incidents}
            identity={identity}
            onGenerateQR={handleGenerateQR}
            onUpdateIncident={handleUpdateIncident}
          />
        )}

        {activeTab === "logs" && (
          <section className="panel">
            <h3>Device Sync & Audit Log</h3>
            <p className="muted">Chronological record of local creations, updates, QR hops, and duplicate blocks.</p>
            {syncLogs.length === 0 ? (
              <div className="empty">
                <h3>No sync events yet</h3>
                <p>Actions you take will appear here.</p>
              </div>
            ) : (
              <div className="log-list">
                {syncLogs.map((log) => (
                  <div className="log-item" key={log.id}>
                    <span className="log-badge">{log.action}</span>
                    <span className="log-detail">{log.detail}</span>
                    <small>{new Date(log.at).toLocaleTimeString()}</small>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="footer">
          SIGNAL ZERO · OFFLINE-FIRST EMERGENCY COORDINATION · "WHEN EVERYTHING ELSE GOES SILENT, SIGNAL ZERO KEEPS THE INFORMATION MOVING."
        </footer>
      </main>
    </div>
  );
}

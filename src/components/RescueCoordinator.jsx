import { useMemo, useState } from "react";
import { INCIDENT_TYPES, SEVERITY_LEVELS, STATUS_LEVELS } from "../utils/syncEngine";
import IncidentCard from "./IncidentCard";

const SEVERITY_RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };
const STATUS_RANK = { Open: 3, "In Progress": 2, Resolved: 1 };

/**
 * Deterministic sector coordinates for incidents without GPS so the offline
 * tactical radar always visualizes every active report.
 */
function getPlotPosition(item) {
  if (item.latitude != null && item.longitude != null) {
    const x = 15 + (((item.longitude + 180) * 17.3) % 70);
    const y = 15 + (((item.latitude + 90) * 23.7) % 70);
    return { x, y, hasGps: true };
  }
  let h = 0;
  for (let i = 0; i < item.id.length; i += 1) {
    h = (h * 31 + item.id.charCodeAt(i)) % 1000;
  }
  return {
    x: 15 + (h % 70),
    y: 15 + ((Math.floor(h / 7) * 13) % 70),
    hasGps: false,
  };
}

export default function RescueCoordinator({
  incidents,
  identity,
  onGenerateQR,
  onUpdateIncident,
}) {
  const [statusFilter, setStatusFilter] = useState("All");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  const filtered = useMemo(() => {
    return incidents
      .filter((item) => {
        if (statusFilter !== "All" && (item.status || "Open") !== statusFilter) return false;
        if (severityFilter !== "All" && item.severity !== severityFilter) return false;
        if (typeFilter !== "All" && item.type !== typeFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          const match =
            item.location.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.type.toLowerCase().includes(q) ||
            (item.assignedUnit || "").toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const stDiff = (STATUS_RANK[b.status || "Open"] || 0) - (STATUS_RANK[a.status || "Open"] || 0);
        if (stDiff !== 0) return stDiff;
        const sevDiff = (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0);
        if (sevDiff !== 0) return sevDiff;
        return b.people - a.people;
      });
  }, [incidents, statusFilter, severityFilter, typeFilter, search]);

  const selectedIncident = incidents.find((i) => i.id === selectedId);

  return (
    <div className="coord-layout">
      {/* TACTICAL OFFLINE RADAR */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3>Offline Tactical Sector Plot</h3>
            <p className="muted">Zero-tile SVG radar plot. Click any pin to inspect triage details.</p>
          </div>
          <span className="byte-badge">{filtered.length} Plotted</span>
        </div>

        <div className="radar-wrap">
          <svg viewBox="0 0 100 100" className="tactical-radar">
            <circle cx="50" cy="50" r="44" className="radar-ring" />
            <circle cx="50" cy="50" r="30" className="radar-ring" />
            <circle cx="50" cy="50" r="15" className="radar-ring" />
            <line x1="50" y1="4" x2="50" y2="96" className="radar-axis" />
            <line x1="4" y1="50" x2="96" y2="50" className="radar-axis" />

            {filtered.map((item) => {
              const pos = getPlotPosition(item);
              const isSelected = item.id === selectedId;
              return (
                <g
                  key={item.id}
                  className={`radar-pin sev-pin-${item.severity.toLowerCase()} ${
                    item.status === "Resolved" ? "pin-resolved" : ""
                  }`}
                  onClick={() => setSelectedId(item.id)}
                  style={{ cursor: "pointer" }}
                >
                  {isSelected && <circle cx={pos.x} cy={pos.y} r="5.2" className="pin-halo" />}
                  <circle cx={pos.x} cy={pos.y} r="2.6" />
                  <text x={pos.x + 3.5} y={pos.y + 1.2} className="pin-label">
                    {item.type.slice(0, 4)} ({item.people})
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {selectedIncident && (
          <div className="selected-pin-box">
            <strong>
              {selectedIncident.type} · {selectedIncident.severity} ({selectedIncident.status || "Open"})
            </strong>
            <p>{selectedIncident.location} — {selectedIncident.people} people affected</p>
            <small>{selectedIncident.description}</small>
          </div>
        )}
      </div>

      {/* PRIORITY TRIAGE QUEUE */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3>Rescue Triage Queue</h3>
            <p className="muted">Sorted automatically by Status, Severity, and People Affected.</p>
          </div>
        </div>

        <div className="filter-bar">
          <input
            placeholder="Search location, unit, details..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All Statuses</option>
            {STATUS_LEVELS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
            <option value="All">All Severities</option>
            {SEVERITY_LEVELS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="All">All Types</option>
            {INCIDENT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="empty">
            <h3>No matching incidents</h3>
            <p>Adjust filters or create/scan an emergency report.</p>
          </div>
        ) : (
          <div className="incident-list">
            {filtered.map((item) => (
              <IncidentCard
                key={item.id}
                item={item}
                identity={identity}
                onGenerateQR={onGenerateQR}
                onUpdateIncident={onUpdateIncident}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

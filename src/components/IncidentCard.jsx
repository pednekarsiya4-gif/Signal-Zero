import { useState } from "react";
import { SEVERITY_LEVELS, STATUS_LEVELS, computeIncidentChecksum } from "../utils/syncEngine";

export default function IncidentCard({ item, identity, onGenerateQR, onUpdateIncident }) {
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState({
    status: item.status || "Open",
    severity: item.severity,
    people: String(item.people),
    assignedUnit: item.assignedUnit || "",
    note: "",
  });

  function handleSaveUpdate(e) {
    e.preventDefault();
    const nextRev = (Number(item.revision) || 1) + 1;
    const now = new Date().toISOString();
    const nextPeople = Math.max(1, Math.min(1000000, Number(draft.people) || item.people));

    const newEntry = {
      rev: nextRev,
      at: now,
      by: identity.deviceId,
      role: identity.role,
      status: draft.status,
      severity: draft.severity,
      people: nextPeople,
      note: draft.note.trim() || `Updated status to ${draft.status}`,
    };

    const updated = {
      ...item,
      status: draft.status,
      severity: draft.severity,
      people: nextPeople,
      assignedUnit: draft.assignedUnit.trim(),
      updatedAt: now,
      revision: nextRev,
      history: [...(item.history || []), newEntry],
    };
    updated.checksum = computeIncidentChecksum(updated);

    onUpdateIncident(updated);
    setEditing(false);
    setDraft((prev) => ({ ...prev, note: "" }));
  }

  const sevClass = `badge sev-${item.severity.toLowerCase()}`;
  const statusClass = `badge status-${(item.status || "Open").toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <div className={`incident ${item.status === "Resolved" ? "incident-resolved" : ""}`}>
      <div className="incident-top">
        <div className="incident-title">
          <strong>{item.type}</strong>
          <span className={statusClass}>{item.status || "Open"}</span>
        </div>
        <span className={sevClass}>{item.severity}</span>
      </div>

      <p className="incident-loc">
        Location: <strong>{item.location}</strong>
        {item.latitude != null && item.longitude != null && (
          <span className="coords"> ({item.latitude.toFixed(3)}, {item.longitude.toFixed(3)})</span>
        )}
      </p>
      <p className="incident-meta">
        People Affected: <strong>{item.people}</strong>
        {item.assignedUnit ? ` · Unit: ${item.assignedUnit}` : ""}
      </p>
      <p className="incident-desc">{item.description}</p>

      <div className="incident-footer">
        <small>
          ID: <code>{item.id.slice(0, 8)}</code> · Rev <strong>{item.revision}</strong> · Hops:{" "}
          <strong>{item.hops || 0}</strong> · {item.responderRole || "Citizen"}
        </small>
      </div>

      <div className="incident-actions">
        <button className="btn-primary btn-sm" onClick={() => onGenerateQR([item], `Incident ${item.id.slice(0, 8)}`)}>
          GENERATE QR
        </button>
        <button
          className="btn-secondary btn-sm"
          onClick={() => {
            setDraft({
              status: item.status || "Open",
              severity: item.severity,
              people: String(item.people),
              assignedUnit: item.assignedUnit || "",
              note: "",
            });
            setEditing(!editing);
          }}
        >
          {editing ? "CANCEL" : "UPDATE STATUS"}
        </button>
        <button className="btn-ghost btn-sm" onClick={() => setShowHistory(!showHistory)}>
          {showHistory ? "HIDE HISTORY" : `HISTORY (${(item.history || []).length})`}
        </button>
      </div>

      {editing && (
        <form className="edit-box" onSubmit={handleSaveUpdate}>
          <div className="form-row">
            <div>
              <label>Status</label>
              <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
                {STATUS_LEVELS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Severity</label>
              <select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value })}>
                {SEVERITY_LEVELS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div>
              <label>People Affected</label>
              <input
                type="number"
                min="1"
                max="1000000"
                value={draft.people}
                onChange={(e) => setDraft({ ...draft, people: e.target.value })}
              />
            </div>
            <div>
              <label>Assigned Unit</label>
              <input
                placeholder="e.g. Rescue Boat 3"
                value={draft.assignedUnit}
                onChange={(e) => setDraft({ ...draft, assignedUnit: e.target.value })}
              />
            </div>
          </div>

          <label>Update Note (saved to revision history)</label>
          <input
            required
            maxLength={160}
            placeholder="e.g. Team arrived, 4 people evacuated"
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
          <button type="submit" className="btn-primary btn-sm">
            SAVE REVISION {(Number(item.revision) || 1) + 1}
          </button>
        </form>
      )}

      {showHistory && (
        <div className="history-box">
          <h4>Revision History (Audit Trail)</h4>
          {(item.history || []).map((h) => (
            <div className="history-item" key={h.rev}>
              <div className="history-top">
                <strong>Rev {h.rev}</strong> · {h.status} · {h.severity} · {h.people} ppl
                <span>{new Date(h.at).toLocaleTimeString()}</span>
              </div>
              <p>{h.note}</p>
              <small>By {h.by} ({h.role})</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

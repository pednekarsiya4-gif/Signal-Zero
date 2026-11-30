import { useState } from "react";
import {
  INCIDENT_TYPES,
  SEVERITY_LEVELS,
  computeIncidentChecksum,
  getByteLength,
  QR_HARD_LIMIT_BYTES,
} from "../utils/syncEngine";

export default function IncidentForm({ identity, onCreate }) {
  const [form, setForm] = useState({
    type: "Rescue",
    location: "",
    latitude: "",
    longitude: "",
    severity: "High",
    people: "1",
    description: "",
  });
  const [gpsStatus, setGpsStatus] = useState("");

  function detectGPS() {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation unavailable on this browser.");
      return;
    }
    setGpsStatus("Acquiring GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(5),
          longitude: pos.coords.longitude.toFixed(5),
        }));
        setGpsStatus("GPS coordinates locked.");
      },
      () => {
        setGpsStatus("GPS unavailable. Enter location manually.");
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  }

  function handleSubmit(e) {
    e.preventDefault();
    const now = new Date().toISOString();
    const lat = form.latitude !== "" ? Number(form.latitude) : null;
    const lng = form.longitude !== "" ? Number(form.longitude) : null;
    const people = Math.max(1, Math.min(1000000, Number(form.people) || 1));

    const incident = {
      id: crypto.randomUUID(),
      type: form.type,
      location: form.location.trim(),
      latitude: Number.isFinite(lat) ? lat : null,
      longitude: Number.isFinite(lng) ? lng : null,
      severity: form.severity,
      status: "Open",
      people,
      description: form.description.trim(),
      createdAt: now,
      updatedAt: now,
      revision: 1,
      hops: 0,
      originDevice: identity.deviceId,
      responderRole: identity.role,
      assignedUnit: "",
      history: [
        {
          rev: 1,
          at: now,
          by: identity.deviceId,
          role: identity.role,
          status: "Open",
          severity: form.severity,
          people,
          note: "Initial emergency report",
        },
      ],
    };
    incident.checksum = computeIncidentChecksum(incident);

    onCreate(incident);
    setForm({
      type: "Rescue",
      location: "",
      latitude: "",
      longitude: "",
      severity: "High",
      people: "1",
      description: "",
    });
    setGpsStatus("");
  }

  const estimatedBytes = getByteLength(
    JSON.stringify({
      format: "SIGNAL_ZERO_V2",
      incident: {
        id: "00000000-0000-0000-0000-000000000000",
        type: form.type,
        location: form.location,
        severity: form.severity,
        status: "Open",
        people: Number(form.people) || 1,
        description: form.description,
        revision: 1,
      },
    })
  );

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3>+ Create Emergency Report</h3>
          <p className="muted">Saved locally on this device. Ready for offline QR relay.</p>
        </div>
        <span className="byte-badge" title="QR codes hold ~2.3 KB at Medium error correction">
          ~{estimatedBytes} B / {QR_HARD_LIMIT_BYTES} B QR
        </span>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <div>
            <label>Incident Type</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {INCIDENT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Severity</label>
            <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
              {SEVERITY_LEVELS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <label>Location / Landmark</label>
        <div className="input-with-btn">
          <input
            required
            maxLength={140}
            placeholder="e.g. Sector 4 Bridge, North School..."
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
          />
          <button type="button" className="btn-secondary btn-sm" onClick={detectGPS}>
            GPS
          </button>
        </div>
        {gpsStatus && <small className="gps-note">{gpsStatus}</small>}

        <div className="form-row">
          <div>
            <label>Latitude (optional)</label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 19.0760"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
            />
          </div>
          <div>
            <label>Longitude (optional)</label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 72.8777"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
            />
          </div>
        </div>

        <label>People Affected</label>
        <input
          type="number"
          min="1"
          max="1000000"
          required
          value={form.people}
          onChange={(e) => setForm({ ...form, people: e.target.value })}
        />

        <label>Situation Description</label>
        <textarea
          required
          maxLength={400}
          rows={3}
          placeholder="Concise details: injuries, hazards, access routes..."
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <button type="submit" className="btn-primary">
          + SAVE OFFLINE INCIDENT
        </button>
      </form>
    </div>
  );
}

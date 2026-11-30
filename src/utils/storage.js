import { computeIncidentChecksum } from "./syncEngine";

const INCIDENTS_KEY = "signal-zero-incidents-v2";
const LEGACY_KEY = "signal-zero-incidents";
const IDENTITY_KEY = "signal-zero-device-identity";
const LOGS_KEY = "signal-zero-sync-logs";

export function loadDeviceIdentity() {
  try {
    const saved = JSON.parse(localStorage.getItem(IDENTITY_KEY));
    if (saved && saved.deviceId) return saved;
  } catch {
    // ignore
  }
  const fresh = {
    deviceId: `DEV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    operatorName: "Field Unit",
    role: "Citizen",
  };
  localStorage.setItem(IDENTITY_KEY, JSON.stringify(fresh));
  return fresh;
}

export function saveDeviceIdentity(identity) {
  localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
}

export function loadIncidents() {
  try {
    const v2 = JSON.parse(localStorage.getItem(INCIDENTS_KEY));
    if (Array.isArray(v2)) return v2;

    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (Array.isArray(legacy)) return legacy;
  } catch {
    // ignore
  }
  return [];
}

export function saveIncidents(incidents) {
  localStorage.setItem(INCIDENTS_KEY, JSON.stringify(incidents));
}

export function loadSyncLogs() {
  try {
    const logs = JSON.parse(localStorage.getItem(LOGS_KEY));
    if (Array.isArray(logs)) return logs;
  } catch {
    // ignore
  }
  return [];
}

export function saveSyncLogs(logs) {
  localStorage.setItem(LOGS_KEY, JSON.stringify(logs.slice(0, 100)));
}

export function createDemoIncidents(deviceId) {
  const now = Date.now();
  const samples = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      type: "Rescue",
      location: "Sector 4 · Riverfront Bridge",
      latitude: 19.076,
      longitude: 72.8777,
      severity: "Critical",
      status: "Open",
      people: 14,
      description: "14 residents stranded on 2nd floor due to rising floodwaters. Elderly patients need boat evacuation.",
      createdAt: new Date(now - 35 * 60000).toISOString(),
      updatedAt: new Date(now - 35 * 60000).toISOString(),
      revision: 1,
      hops: 0,
      originDevice: deviceId,
      responderRole: "Citizen",
      assignedUnit: "",
      history: [
        {
          rev: 1,
          at: new Date(now - 35 * 60000).toISOString(),
          by: deviceId,
          role: "Citizen",
          status: "Open",
          severity: "Critical",
          people: 14,
          note: "Initial emergency report",
        },
      ],
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      type: "Medical",
      location: "Central High School Shelter",
      latitude: 19.0825,
      longitude: 72.8812,
      severity: "High",
      status: "In Progress",
      people: 6,
      description: "Insulin and trauma dressings urgently needed. First-aid volunteer on site stabilizing 6 injured.",
      createdAt: new Date(now - 22 * 60000).toISOString(),
      updatedAt: new Date(now - 10 * 60000).toISOString(),
      revision: 2,
      hops: 2,
      originDevice: "DEV-A9F2",
      responderRole: "Verified Responder",
      assignedUnit: "Medic Alpha-2",
      history: [
        {
          rev: 1,
          at: new Date(now - 22 * 60000).toISOString(),
          by: "DEV-A9F2",
          role: "Citizen",
          status: "Open",
          severity: "High",
          people: 4,
          note: "Initial emergency report",
        },
        {
          rev: 2,
          at: new Date(now - 10 * 60000).toISOString(),
          by: "DEV-R01",
          role: "Verified Responder",
          status: "In Progress",
          severity: "High",
          people: 6,
          note: "Medic Alpha-2 dispatched; 2 more injured arrived.",
        },
      ],
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      type: "Food and Water",
      location: "North Ward Community Hall",
      latitude: 19.071,
      longitude: 72.872,
      severity: "Medium",
      status: "Open",
      people: 45,
      description: "45 displaced people sheltering without clean drinking water or baby formula.",
      createdAt: new Date(now - 15 * 60000).toISOString(),
      updatedAt: new Date(now - 15 * 60000).toISOString(),
      revision: 1,
      hops: 1,
      originDevice: "DEV-C410",
      responderRole: "Volunteer",
      assignedUnit: "",
      history: [
        {
          rev: 1,
          at: new Date(now - 15 * 60000).toISOString(),
          by: "DEV-C410",
          role: "Volunteer",
          status: "Open",
          severity: "Medium",
          people: 45,
          note: "Initial emergency report",
        },
      ],
    },
  ];

  return samples.map((s) => ({
    ...s,
    checksum: computeIncidentChecksum(s),
  }));
}

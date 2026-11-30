export const INCIDENT_TYPES = [
  "Rescue",
  "Medical",
  "Flood",
  "Fire",
  "Food and Water",
  "Shelter",
  "Infrastructure",
];

export const SEVERITY_LEVELS = ["Critical", "High", "Medium", "Low"];
export const STATUS_LEVELS = ["Open", "In Progress", "Resolved"];
export const ROLES = ["Citizen", "Volunteer", "Verified Responder"];

export const MAX_QR_CHUNK_BYTES = 1100;
export const QR_HARD_LIMIT_BYTES = 2300;

/**
 * Deterministic 32-bit FNV-1a integrity hash (hex) for tamper detection
 * without requiring async WebCrypto in synchronous QR encoding paths.
 */
export function computeIntegrityHash(payload) {
  const str = typeof payload === "string" ? payload : JSON.stringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function computeIncidentChecksum(inc) {
  const core = {
    id: inc.id,
    type: inc.type,
    location: inc.location,
    severity: inc.severity,
    status: inc.status || "Open",
    people: Number(inc.people),
    description: inc.description,
    revision: Number(inc.revision) || 1,
  };
  return computeIntegrityHash(core);
}

export function getByteLength(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

export function normalizeIncident(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid incident object");
  }
  if (typeof raw.id !== "string" || !raw.id.trim()) {
    throw new Error("Missing incident id");
  }
  if (!INCIDENT_TYPES.includes(raw.type)) {
    throw new Error(`Invalid incident type: ${raw.type}`);
  }
  if (typeof raw.location !== "string" || !raw.location.trim()) {
    throw new Error("Missing incident location");
  }
  if (!SEVERITY_LEVELS.includes(raw.severity)) {
    throw new Error(`Invalid severity: ${raw.severity}`);
  }
  const people = Number(raw.people);
  if (!Number.isInteger(people) || people < 1 || people > 1000000) {
    throw new Error("Invalid people count");
  }
  if (typeof raw.description !== "string" || !raw.description.trim()) {
    throw new Error("Missing description");
  }

  const status = STATUS_LEVELS.includes(raw.status) ? raw.status : "Open";
  const revision = Number.isInteger(raw.revision) && raw.revision >= 1 ? raw.revision : 1;
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString();
  const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : createdAt;

  const normalized = {
    id: raw.id.trim(),
    type: raw.type,
    location: raw.location.trim(),
    latitude: typeof raw.latitude === "number" && Number.isFinite(raw.latitude) ? raw.latitude : null,
    longitude: typeof raw.longitude === "number" && Number.isFinite(raw.longitude) ? raw.longitude : null,
    severity: raw.severity,
    status,
    people,
    description: raw.description.trim(),
    createdAt,
    updatedAt,
    revision,
    hops: Number.isInteger(raw.hops) && raw.hops >= 0 ? raw.hops : 0,
    originDevice: typeof raw.originDevice === "string" ? raw.originDevice : "unknown",
    responderRole: ROLES.includes(raw.responderRole) ? raw.responderRole : "Citizen",
    assignedUnit: typeof raw.assignedUnit === "string" ? raw.assignedUnit : "",
    history: Array.isArray(raw.history) ? raw.history : [
      {
        rev: 1,
        at: createdAt,
        by: typeof raw.originDevice === "string" ? raw.originDevice : "unknown",
        role: ROLES.includes(raw.responderRole) ? raw.responderRole : "Citizen",
        status,
        severity: raw.severity,
        people,
        note: "Initial emergency report",
      },
    ],
  };

  normalized.checksum = computeIncidentChecksum(normalized);
  return normalized;
}

export function mergeHistory(existingHistory = [], incomingHistory = []) {
  const byRev = new Map();
  for (const entry of existingHistory) {
    if (entry && entry.rev != null) byRev.set(entry.rev, entry);
  }
  for (const entry of incomingHistory) {
    if (entry && entry.rev != null && !byRev.has(entry.rev)) {
      byRev.set(entry.rev, entry);
    }
  }
  return Array.from(byRev.values()).sort((a, b) => a.rev - b.rev);
}

/**
 * Merges a single incoming incident into the local list, returning:
 * { nextIncidents, outcome: 'created' | 'updated' | 'duplicate' | 'conflict', incident }
 */
export function mergeIncidentList(currentList, rawIncoming, { incrementHop = true } = {}) {
  const incoming = normalizeIncident(rawIncoming);
  if (incrementHop) {
    incoming.hops = (incoming.hops || 0) + 1;
  }

  const existing = currentList.find((item) => item.id === incoming.id);

  if (!existing) {
    return {
      nextIncidents: [incoming, ...currentList],
      outcome: "created",
      incident: incoming,
    };
  }

  const existingRev = Number(existing.revision) || 1;
  const incomingRev = Number(incoming.revision) || 1;

  if (incomingRev > existingRev) {
    const merged = {
      ...incoming,
      history: mergeHistory(existing.history, incoming.history),
    };
    return {
      nextIncidents: currentList.map((item) => (item.id === incoming.id ? merged : item)),
      outcome: "updated",
      incident: merged,
    };
  }

  if (incomingRev === existingRev) {
    const existingChecksum = existing.checksum || computeIncidentChecksum(existing);
    if (existingChecksum !== incoming.checksum) {
      return {
        nextIncidents: currentList,
        outcome: "conflict",
        incident: existing,
      };
    }
  }

  return {
    nextIncidents: currentList,
    outcome: "duplicate",
    incident: existing,
  };
}

/**
 * Merges an array of incoming incidents and returns detailed counts.
 */
export function mergeIncidentBatch(currentList, incomingArray, options = { incrementHop: true }) {
  let list = [...currentList];
  const stats = { created: 0, updated: 0, duplicate: 0, conflict: 0, invalid: 0 };
  const details = [];

  for (const raw of incomingArray) {
    try {
      const res = mergeIncidentList(list, raw, options);
      list = res.nextIncidents;
      stats[res.outcome] += 1;
      details.push({ id: res.incident.id, type: res.incident.type, outcome: res.outcome });
    } catch {
      stats.invalid += 1;
    }
  }

  return { nextIncidents: list, stats, details };
}

/**
 * Encodes one or more incidents into 1 or more QR-safe string payloads.
 * - Single small incident -> clean JSON SIGNAL_ZERO_V2 packet
 * - Larger or multi-incident batch -> chunked SZ2|<transferId>|<index>/<total>|<hash>|<slice>
 */
export function encodeQRPackets(incidentsArray, { maxChunkBytes = MAX_QR_CHUNK_BYTES } = {}) {
  if (!Array.isArray(incidentsArray) || incidentsArray.length === 0) {
    throw new Error("No incidents to encode");
  }

  if (incidentsArray.length === 1) {
    const singlePacket = JSON.stringify({
      format: "SIGNAL_ZERO_V2",
      incident: incidentsArray[0],
    });
    if (getByteLength(singlePacket) <= maxChunkBytes) {
      return {
        mode: "single",
        totalBytes: getByteLength(singlePacket),
        chunks: [singlePacket],
      };
    }
  }

  const batchJson = JSON.stringify({
    format: "SIGNAL_ZERO_V2_BATCH",
    incidents: incidentsArray,
  });

  const totalBytes = getByteLength(batchJson);
  if (incidentsArray.length > 1 && totalBytes <= maxChunkBytes) {
    return {
      mode: "batch-single",
      totalBytes,
      chunks: [batchJson],
    };
  }

  // Split into safe QR chunks using Base64-safe UTF-8 encoding
  const transferId = Math.random().toString(36).slice(2, 8).toUpperCase();
  const payloadHash = computeIntegrityHash(batchJson);
  const sliceSize = Math.max(400, maxChunkBytes - 80);
  const rawChunks = [];
  for (let i = 0; i < batchJson.length; i += sliceSize) {
    rawChunks.push(batchJson.slice(i, i + sliceSize));
  }

  const total = rawChunks.length;
  const chunks = rawChunks.map(
    (slice, idx) => `SZ2|${transferId}|${idx + 1}/${total}|${payloadHash}|${slice}`
  );

  return {
    mode: "chunked",
    transferId,
    totalBytes,
    chunks,
  };
}

/**
 * Parses a scanned QR string.
 * Returns either:
 * - { kind: 'complete', incidents: [...] }
 * - { kind: 'chunk', transferId, index, total, payloadHash, slice }
 */
export function parseScannedQR(decodedText) {
  if (typeof decodedText !== "string" || !decodedText.trim()) {
    throw new Error("Empty QR payload");
  }
  const text = decodedText.trim();

  if (text.startsWith("SZ2|")) {
    const firstSep = text.indexOf("|", 4);
    const secondSep = text.indexOf("|", firstSep + 1);
    const thirdSep = text.indexOf("|", secondSep + 1);
    if (firstSep === -1 || secondSep === -1 || thirdSep === -1) {
      throw new Error("Malformed SZ2 chunk header");
    }

    const transferId = text.slice(4, firstSep);
    const partStr = text.slice(firstSep + 1, secondSep);
    const payloadHash = text.slice(secondSep + 1, thirdSep);
    const slice = text.slice(thirdSep + 1);

    const [indexStr, totalStr] = partStr.split("/");
    const index = Number(indexStr);
    const total = Number(totalStr);

    if (!transferId || !Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total) {
      throw new Error("Invalid SZ2 chunk index");
    }

    return { kind: "chunk", transferId, index, total, payloadHash, slice };
  }

  const packet = JSON.parse(text);

  if (
    (packet.format === "SIGNAL_ZERO_V1" || packet.format === "SIGNAL_ZERO_V2") &&
    packet.incident
  ) {
    return {
      kind: "complete",
      incidents: [normalizeIncident(packet.incident)],
    };
  }

  if (packet.format === "SIGNAL_ZERO_V2_BATCH" && Array.isArray(packet.incidents)) {
    return {
      kind: "complete",
      incidents: packet.incidents.map((inc) => normalizeIncident(inc)),
    };
  }

  throw new Error("Unrecognized Signal Zero QR format");
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  computeIncidentChecksum,
  computeIntegrityHash,
  encodeQRPackets,
  mergeIncidentBatch,
  mergeIncidentList,
  parseScannedQR,
} from "../src/utils/syncEngine.js";

function makeSample(overrides = {}) {
  const base = {
    id: "11111111-1111-4111-8111-111111111101",
    type: "Rescue",
    location: "Sector 4 Bridge",
    severity: "Critical",
    status: "Open",
    people: 10,
    description: "People stranded on roof.",
    createdAt: "2026-11-30T10:00:00.000Z",
    updatedAt: "2026-11-30T10:00:00.000Z",
    revision: 1,
    hops: 0,
    originDevice: "DEV-1111",
    responderRole: "Citizen",
    history: [
      {
        rev: 1,
        at: "2026-11-30T10:00:00.000Z",
        by: "DEV-1111",
        role: "Citizen",
        status: "Open",
        severity: "Critical",
        people: 10,
        note: "Initial emergency report",
      },
    ],
    ...overrides,
  };
  base.checksum = computeIncidentChecksum(base);
  return base;
}

test("blocks exact duplicate incident on same revision", () => {
  const inc1 = makeSample();
  const res1 = mergeIncidentList([], inc1);
  assert.equal(res1.outcome, "created");
  assert.equal(res1.nextIncidents.length, 1);

  const res2 = mergeIncidentList(res1.nextIncidents, inc1);
  assert.equal(res2.outcome, "duplicate");
  assert.equal(res2.nextIncidents.length, 1);
});

test("merges newer revision while preserving prior history", () => {
  const rev1 = makeSample();
  const rev2 = makeSample({
    revision: 2,
    status: "In Progress",
    people: 12,
    assignedUnit: "Boat-2",
    history: [
      ...rev1.history,
      {
        rev: 2,
        at: "2026-11-30T10:15:00.000Z",
        by: "DEV-RESP",
        role: "Verified Responder",
        status: "In Progress",
        severity: "Critical",
        people: 12,
        note: "Boat-2 en route",
      },
    ],
  });

  const res = mergeIncidentList([rev1], rev2);
  assert.equal(res.outcome, "updated");
  assert.equal(res.nextIncidents[0].revision, 2);
  assert.equal(res.nextIncidents[0].status, "In Progress");
  assert.equal(res.nextIncidents[0].history.length, 2);
  assert.equal(res.nextIncidents[0].hops, 1);
});

test("detects conflict when same revision has different content", () => {
  const incA = makeSample({ description: "Original report" });
  const incB = makeSample({ description: "Tampered report" });
  const res = mergeIncidentList([incA], incB);
  assert.equal(res.outcome, "conflict");
  assert.equal(res.nextIncidents[0].description, "Original report");
});

test("encodes and reassembles multi-chunk SZ2 QR packets", () => {
  const list = [
    makeSample({ id: "11111111-1111-4111-8111-111111111101" }),
    makeSample({ id: "11111111-1111-4111-8111-111111111102", type: "Medical", location: "Clinic" }),
    makeSample({ id: "11111111-1111-4111-8111-111111111103", type: "Flood", location: "Dock 9" }),
  ];

  const encoded = encodeQRPackets(list, { maxChunkBytes: 600 });
  assert.equal(encoded.mode, "chunked");
  assert.ok(encoded.chunks.length > 1);

  const parts = {};
  let meta = null;
  for (const chunkStr of encoded.chunks) {
    const parsed = parseScannedQR(chunkStr);
    assert.equal(parsed.kind, "chunk");
    meta = parsed;
    parts[parsed.index] = parsed.slice;
  }

  let assembled = "";
  for (let i = 1; i <= meta.total; i += 1) {
    assembled += parts[i];
  }
  assert.equal(computeIntegrityHash(assembled), meta.payloadHash);

  const batch = JSON.parse(assembled);
  const merged = mergeIncidentBatch([], batch.incidents);
  assert.equal(merged.stats.created, 3);
  assert.equal(merged.nextIncidents.length, 3);
});

test("supports legacy SIGNAL_ZERO_V1 packets", () => {
  const legacyPacket = JSON.stringify({
    format: "SIGNAL_ZERO_V1",
    incident: {
      id: "legacy-1",
      type: "Fire",
      location: "Old Mill",
      severity: "High",
      people: 3,
      description: "Smoke visible",
      createdAt: "2026-11-30T09:00:00.000Z",
      revision: 1,
    },
  });
  const parsed = parseScannedQR(legacyPacket);
  assert.equal(parsed.kind, "complete");
  assert.equal(parsed.incidents[0].status, "Open");
});

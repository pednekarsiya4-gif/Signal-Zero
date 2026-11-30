import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// In-memory store for central coordination server (when connectivity is restored)
const reportsMap = new Map();

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/", (req, res) => {
  res.json({
    message: "Signal Zero Central Coordination API is running!",
    status: "active",
    totalIncidents: reportsMap.size,
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    project: "Signal Zero",
    server: "online",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/reports", (req, res) => {
  const reports = Array.from(reportsMap.values()).sort(
    (a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)
  );
  res.json({
    total: reports.length,
    reports,
  });
});

// Single report submission (compatible with V1 & V2)
app.post("/api/reports", (req, res) => {
  const incoming = req.body || {};
  if (!incoming.id || !incoming.type || !incoming.location) {
    return res.status(400).json({ error: "Missing required incident fields (id, type, location)." });
  }

  const existing = reportsMap.get(incoming.id);
  if (!existing || (incoming.revision || 1) > (existing.revision || 1)) {
    reportsMap.set(incoming.id, {
      ...incoming,
      syncedToServerAt: new Date().toISOString(),
    });
    return res.status(201).json({
      message: existing ? "Incident updated on central server." : "Incident uploaded to central server.",
      action: existing ? "updated" : "created",
      report: reportsMap.get(incoming.id),
    });
  }

  return res.status(200).json({
    message: "Duplicate or older revision ignored by central server.",
    action: "duplicate",
    report: existing,
  });
});

// Batch sync endpoint when a device regains internet connectivity
app.post("/api/sync", (req, res) => {
  const { incidents } = req.body || {};
  if (!Array.isArray(incidents)) {
    return res.status(400).json({ error: "Expected an array of incidents." });
  }

  let created = 0;
  let updated = 0;
  let duplicates = 0;

  for (const inc of incidents) {
    if (!inc || typeof inc.id !== "string" || !inc.id) continue;
    const existing = reportsMap.get(inc.id);
    const incRev = Number(inc.revision) || 1;
    const extRev = existing ? Number(existing.revision) || 1 : 0;

    if (!existing) {
      reportsMap.set(inc.id, { ...inc, syncedToServerAt: new Date().toISOString() });
      created += 1;
    } else if (incRev > extRev) {
      reportsMap.set(inc.id, { ...inc, syncedToServerAt: new Date().toISOString() });
      updated += 1;
    } else {
      duplicates += 1;
    }
  }

  const allReports = Array.from(reportsMap.values());
  res.json({
    message: "Central sync complete",
    summary: { created, updated, duplicates, totalOnServer: allReports.length },
    reports: allReports,
  });
});

app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Signal Zero central coordination server running on port ${PORT}`);
});

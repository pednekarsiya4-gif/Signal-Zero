
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Html5QrcodeScanner } from "html5-qrcode";
import "./App.css";

function App() {
  const [online, setOnline] = useState(navigator.onLine);
  const [qrImage, setQrImage] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [message, setMessage] = useState("");

  const [incidents, setIncidents] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("signal-zero-incidents")
      ) || [];
    } catch {
      return [];
    }
  });

  const [form, setForm] = useState({
    type: "Rescue",
    location: "",
    severity: "High",
    people: "1",
    description: "",
  });

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);

    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(
      "signal-zero-incidents",
      JSON.stringify(incidents)
    );
  }, [incidents]);

  useEffect(() => {
    if (!scanOpen) return;

    const scanner = new Html5QrcodeScanner(
      "qr-reader",
      { fps: 10, qrbox: { width: 220, height: 220 } },
      false
    );

    scanner.render(
      (decodedText) => {
        try {
          const packet = JSON.parse(decodedText);

          if (
            packet.format !== "SIGNAL_ZERO_V1" ||
            !packet.incident ||
            typeof packet.incident.id !== "string" ||
            typeof packet.incident.location !== "string" ||
            !packet.incident.id ||
            !packet.incident.location ||
            !["Rescue", "Medical", "Flood", "Fire", "Food and Water"].includes(packet.incident.type) ||
            !["Low", "Medium", "High", "Critical"].includes(packet.incident.severity) ||
            !Number.isInteger(packet.incident.people) ||
            packet.incident.people < 1 ||
            packet.incident.people > 1000000 ||
            typeof packet.incident.description !== "string" ||
            typeof packet.incident.revision !== "number"
          ) {
            throw new Error("Invalid incident packet");
          }

          const incoming = packet.incident;

          setIncidents((previous) => {
            const existing = previous.find(
              (item) => item.id === incoming.id
            );

            if (!existing) {
              setMessage("New incident imported successfully.");
              return [incoming, ...previous];
            }

            if (
              existing.revision === incoming.revision &&
              JSON.stringify(existing) !== JSON.stringify(incoming)
            ) {
              setMessage("Conflict detected. Existing record preserved.");
              return previous;
            }

            if (incoming.revision > existing.revision) {
              setMessage("Newer incident revision imported.");
              return previous.map((item) =>
                item.id === incoming.id ? incoming : item
              );
            }

            setMessage("Duplicate or older incident ignored.");
            return previous;
          });

          setScanOpen(false);
        } catch {
          setMessage("Invalid QR packet. No data imported.");
        }
      },
      () => {}
    );

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [scanOpen]);

  function createIncident(e) {
    e.preventDefault();

    const incident = {
      id: crypto.randomUUID(),
      type: form.type,
      location: form.location,
      severity: form.severity,
      people: Number(form.people),
      description: form.description,
      createdAt: new Date().toISOString(),
      revision: 1,
    };

    setIncidents((previous) => [incident, ...previous]);

    setForm({
      type: "Rescue",
      location: "",
      severity: "High",
      people: "1",
      description: "",
    });

    setMessage("Incident created successfully.");
  }

  async function generateQR(incident) {
    try {
      const packet = {
        format: "SIGNAL_ZERO_V1",
        incident,
      };

      const image = await QRCode.toDataURL(
        JSON.stringify(packet),
        { width: 350, margin: 2, errorCorrectionLevel: "M" }
      );

      setQrImage(image);
      setMessage("QR packet generated successfully.");
    } catch {
      setMessage("Could not generate QR code.");
    }
  }

  function closeQR() {
    setQrImage("");
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>SIGNAL <span>ZERO</span></h1>
          <p>COMMUNICATION WITHOUT INTERNET</p>
        </div>
        <div className={online ? "status online" : "status offline"}>
          {online ? "ONLINE" : "OFFLINE MODE"}
        </div>
      </header>

      <main className="container">
        <section className="welcome">
          <p className="eyebrow">EMERGENCY RESPONSE NETWORK</p>
          <h2>Local Coordination Dashboard</h2>
          <p>Create, exchange and manage emergency reports without depending on internet connectivity.</p>
        </section>

        <section className="stats">
          <div className="stat-card">
            <span>ACTIVE INCIDENTS</span>
            <h2>{incidents.length}</h2>
          </div>
          <div className="stat-card">
            <span>PEOPLE AFFECTED</span>
            <h2>{incidents.reduce((sum, item) => sum + item.people, 0)}</h2>
          </div>
          <div className="stat-card">
            <span>NETWORK STATUS</span>
            <h2 className={online ? "green" : "orange"}>
              {online ? "Connected" : "Offline"}
            </h2>
          </div>
        </section>

        {message && (
          <div className="notice">
            {message}
            <button className="dismiss" onClick={() => setMessage("")}>×</button>
          </div>
        )}

        <section className="content-grid">
          <div className="panel">
            <h3>＋ Create Emergency Incident</h3>
            <p className="muted">Record an emergency on this device.</p>

            <form onSubmit={createIncident}>
              <label>Incident type</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option>Rescue</option>
                <option>Medical</option>
                <option>Flood</option>
                <option>Fire</option>
                <option>Food and Water</option>
              </select>

              <label>Location</label>
              <input required placeholder="Enter location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />

              <label>Severity</label>
              <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
                <option>Critical</option>
              </select>

              <label>Number of people affected</label>
              <input type="number" min="1" max="1000000" required value={form.people} onChange={(e) => setForm({ ...form, people: e.target.value })} />

              <label>Description</label>
              <textarea required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />

              <button type="submit">+ CREATE INCIDENT</button>
            </form>
          </div>

          <div className="panel">
            <h3>Incident Records</h3>
            <p className="muted">Reports stored on this device</p>

            {incidents.length === 0 ? (
              <div className="empty">
                <h3>No incidents yet</h3>
                <p>Create your first emergency report.</p>
              </div>
            ) : (
              <div className="incident-list">
                {incidents.map((item) => (
                  <div className="incident" key={item.id}>
                    <div className="incident-top">
                      <strong>{item.type}</strong>
                      <span className="severity">{item.severity}</span>
                    </div>
                    <p>📍 {item.location}</p>
                    <p>👥 {item.people} people affected</p>
                    <p>{item.description}</p>
                    <small>ID: {item.id.slice(0, 8)} · Revision: {item.revision}</small>
                    <button className="qr-button" onClick={() => generateQR(item)}>
                      GENERATE QR
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="exchange-panel">
          <h3>Device-to-Device Exchange</h3>
          <p>Exchange emergency incident packets between nearby devices.</p>

          <button onClick={() => { setMessage(""); setScanOpen(true); }}>
            SCAN QR CODE
          </button>

          {scanOpen && (
            <div className="scanner-box">
              <div id="qr-reader"></div>
              <button className="cancel-button" onClick={() => setScanOpen(false)}>CLOSE SCANNER</button>
            </div>
          )}

          {qrImage && (
            <div className="qr-modal">
              <h3>Incident QR Packet</h3>
              <img src={qrImage} alt="Incident QR code" />
              <p>Show this QR code to another device.</p>
              <button onClick={closeQR}>CLOSE</button>
            </div>
          )}
        </section>

        <footer>SIGNAL ZERO · OFFLINE-FIRST EMERGENCY COORDINATION</footer>
      </main>
    </div>
  );
}

export default App;

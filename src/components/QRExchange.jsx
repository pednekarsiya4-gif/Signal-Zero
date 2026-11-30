import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Html5Qrcode, Html5QrcodeScanner } from "html5-qrcode";
import {
  computeIntegrityHash,
  encodeQRPackets,
  parseScannedQR,
} from "../utils/syncEngine";

export default function QRExchange({
  incidents,
  qrPayload,
  onClearQR,
  onGenerateBatchQR,
  onImportIncidents,
}) {
  const [qrImages, setQrImages] = useState([]);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  const [scanOpen, setScanOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [scanFeedback, setScanFeedback] = useState(null);
  const [chunkBuffer, setChunkBuffer] = useState(null);

  const fileInputRef = useRef(null);

  // Render QR PNGs whenever qrPayload changes
  useEffect(() => {
    let cancelled = false;
    async function renderQRs() {
      if (!qrPayload || !qrPayload.chunks?.length) {
        setQrImages([]);
        setChunkIndex(0);
        setAutoPlay(false);
        return;
      }
      const imgs = [];
      for (const chunk of qrPayload.chunks) {
        const url = await QRCode.toDataURL(chunk, {
          width: 340,
          margin: 2,
          errorCorrectionLevel: "M",
        });
        imgs.push(url);
      }
      if (!cancelled) {
        setQrImages(imgs);
        setChunkIndex(0);
      }
    }
    renderQRs().catch(() => {
      if (!cancelled) setQrImages([]);
    });
    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  // Auto-play multi-chunk QR carousel
  useEffect(() => {
    if (!autoPlay || qrImages.length <= 1) return;
    const timer = setInterval(() => {
      setChunkIndex((prev) => (prev + 1) % qrImages.length);
    }, 1200);
    return () => clearInterval(timer);
  }, [autoPlay, qrImages.length]);

  function handleDecodedPayload(decodedText) {
    try {
      const parsed = parseScannedQR(decodedText);

      if (parsed.kind === "complete") {
        const result = onImportIncidents(parsed.incidents, "QR Scan");
        setScanFeedback(result);
        setChunkBuffer(null);
        setScanOpen(false);
        return;
      }

      if (parsed.kind === "chunk") {
        setChunkBuffer((prev) => {
          const base =
            prev && prev.transferId === parsed.transferId
              ? prev
              : {
                  transferId: parsed.transferId,
                  total: parsed.total,
                  payloadHash: parsed.payloadHash,
                  parts: {},
                };

          const nextParts = { ...base.parts, [parsed.index]: parsed.slice };
          const receivedCount = Object.keys(nextParts).length;

          if (receivedCount === base.total) {
            let assembled = "";
            for (let i = 1; i <= base.total; i += 1) {
              assembled += nextParts[i] || "";
            }
            if (computeIntegrityHash(assembled) !== base.payloadHash) {
              setScanFeedback({
                type: "error",
                title: "Integrity Check Failed",
                detail: "Chunked QR payload checksum mismatch. Please re-scan.",
              });
              return null;
            }
            const batch = JSON.parse(assembled);
            const result = onImportIncidents(batch.incidents || [], "Multi-QR Sync");
            setScanFeedback(result);
            setScanOpen(false);
            return null;
          }

          setScanFeedback({
            type: "info",
            title: `Chunk ${receivedCount} of ${base.total} Captured`,
            detail: `Transfer ${base.transferId}: Point camera at remaining QR codes.`,
          });

          return { ...base, parts: nextParts };
        });
      }
    } catch (err) {
      setScanFeedback({
        type: "error",
        title: "Invalid QR Packet",
        detail: err.message || "Could not parse Signal Zero data.",
      });
    }
  }

  // Camera scanner lifecycle
  useEffect(() => {
    if (!scanOpen) return;

    const scanner = new Html5QrcodeScanner(
      "qr-reader",
      { fps: 10, qrbox: { width: 240, height: 240 } },
      false
    );

    scanner.render(
      (decodedText) => handleDecodedPayload(decodedText),
      () => {}
    );

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [scanOpen]);

  async function handleImageFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const html5QrCode = new Html5Qrcode("qr-file-temp");
      const decodedText = await html5QrCode.scanFile(file, true);
      html5QrCode.clear();
      handleDecodedPayload(decodedText);
    } catch {
      setScanFeedback({
        type: "error",
        title: "No QR Code Detected",
        detail: "Could not read a Signal Zero QR code from that image.",
      });
    } finally {
      e.target.value = "";
    }
  }

  function handlePasteImport(e) {
    e.preventDefault();
    if (!pasteText.trim()) return;
    handleDecodedPayload(pasteText.trim());
    setPasteText("");
  }

  function copyPacket() {
    if (!qrPayload?.chunks?.[chunkIndex]) return;
    navigator.clipboard?.writeText(qrPayload.chunks[chunkIndex]);
    setScanFeedback({
      type: "info",
      title: "Packet Copied",
      detail: `Copied chunk ${chunkIndex + 1} of ${qrPayload.chunks.length} to clipboard.`,
    });
  }

  return (
    <section className="exchange-grid">
      {/* TRANSMITTER */}
      <div className="panel">
        <h3>QR Transmitter (Send Data)</h3>
        <p className="muted">
          Single incidents fit in 1 QR code. Larger batches automatically split into multi-QR chunks (~1.1 KB each) to respect the 3 KB QR hardware limit.
        </p>

        <div className="exchange-actions">
          <button
            className="btn-primary"
            disabled={incidents.length === 0}
            onClick={() => onGenerateBatchQR(incidents, `All Incidents (${incidents.length})`)}
          >
            SYNC ALL INCIDENTS ({incidents.length})
          </button>
        </div>

        {qrPayload && qrImages.length > 0 ? (
          <div className="qr-stage">
            <div className="qr-stage-head">
              <strong>{qrPayload.label}</strong>
              <span className="byte-badge">
                {qrPayload.totalBytes} B · {qrImages.length} {qrImages.length === 1 ? "QR" : "Chunks"}
              </span>
            </div>

            <div className="qr-image-wrap">
              <img src={qrImages[chunkIndex]} alt={`Signal Zero QR chunk ${chunkIndex + 1}`} />
            </div>

            {qrImages.length > 1 && (
              <div className="chunk-controls">
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => setChunkIndex((i) => (i - 1 + qrImages.length) % qrImages.length)}
                >
                  ← PREV
                </button>
                <span>
                  Chunk <strong>{chunkIndex + 1}</strong> / {qrImages.length}
                </span>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => setChunkIndex((i) => (i + 1) % qrImages.length)}
                >
                  NEXT →
                </button>
                <button
                  className={`btn-sm ${autoPlay ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setAutoPlay(!autoPlay)}
                >
                  {autoPlay ? "PAUSE STREAM" : "AUTO-PLAY"}
                </button>
              </div>
            )}

            <div className="qr-stage-actions">
              <button className="btn-secondary btn-sm" onClick={copyPacket}>
                COPY PACKET
              </button>
              <a
                className="btn-secondary btn-sm"
                href={qrImages[chunkIndex]}
                download={`signal-zero-qr-${chunkIndex + 1}.png`}
              >
                DOWNLOAD PNG
              </a>
              <button className="btn-ghost btn-sm" onClick={onClearQR}>
                CLOSE
              </button>
            </div>
          </div>
        ) : (
          <div className="empty">
            <h3>Ready to Transmit</h3>
            <p>Click "GENERATE QR" on any incident card or "SYNC ALL INCIDENTS" above.</p>
          </div>
        )}
      </div>

      {/* RECEIVER */}
      <div className="panel">
        <h3>QR Receiver (Import & Deduplicate)</h3>
        <p className="muted">
          Scan from a nearby phone screen with no internet or Bluetooth pairing. Duplicate IDs are blocked and newer revisions merge automatically.
        </p>

        <div className="exchange-actions">
          <button
            className="btn-primary"
            onClick={() => {
              setScanFeedback(null);
              setScanOpen((v) => !v);
            }}
          >
            {scanOpen ? "CLOSE CAMERA" : "SCAN WITH CAMERA"}
          </button>

          <button
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            SCAN QR IMAGE
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleImageFileUpload}
          />

          <button className="btn-ghost" onClick={() => setPasteOpen((v) => !v)}>
            PASTE PACKET
          </button>
        </div>

        <div id="qr-file-temp" style={{ display: "none" }} />

        {chunkBuffer && (
          <div className="chunk-progress">
            <div className="chunk-progress-text">
              Receiving Multi-QR Transfer <code>{chunkBuffer.transferId}</code>:{" "}
              <strong>{Object.keys(chunkBuffer.parts).length}</strong> / {chunkBuffer.total} chunks
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${(Object.keys(chunkBuffer.parts).length / chunkBuffer.total) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {scanFeedback && (
          <div className={`sync-banner sync-${scanFeedback.type}`}>
            <strong>{scanFeedback.title}</strong>
            <p>{scanFeedback.detail}</p>
          </div>
        )}

        {scanOpen && (
          <div className="scanner-box">
            <div id="qr-reader" />
          </div>
        )}

        {pasteOpen && (
          <form className="paste-box" onSubmit={handlePasteImport}>
            <label>Paste Raw Signal Zero Packet (JSON or SZ2|...)</label>
            <textarea
              rows={3}
              placeholder='{"format":"SIGNAL_ZERO_V2",...}'
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <button type="submit" className="btn-primary btn-sm">
              IMPORT & MERGE PACKET
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

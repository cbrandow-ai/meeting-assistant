"use client";

import { useEffect, useRef, useState } from "react";
import {
  detectEntities,
  generateCard,
  hasUsableKey,
} from "@/lib/anthropic";
import { createDeepgramTranscriber } from "@/lib/deepgram";

const DETECT_INTERVAL_MS = 10000;

export default function MeetingScreen({ onEnd, onCancel }) {
  const [phase, setPhase] = useState("prompt"); // "prompt" | "active"
  const [finalLines, setFinalLines] = useState([]); // committed transcript lines
  const [interim, setInterim] = useState(""); // in-progress (grey) text
  const [cards, setCards] = useState([]); // { name, type, body, loading }
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");

  // Refs that callbacks / intervals need without re-binding.
  const transcriberRef = useRef(null);
  const streamRef = useRef(null);
  const finalLinesRef = useRef([]);
  const interimRef = useRef("");
  const surfacedRef = useRef(new Set()); // lowercased entity names
  const lastDetectIndexRef = useRef(0); // # of lines already analyzed
  const scrollRef = useRef(null);

  // Keep refs in sync for use inside async callbacks/intervals.
  useEffect(() => {
    finalLinesRef.current = finalLines;
  }, [finalLines]);
  useEffect(() => {
    interimRef.current = interim;
  }, [interim]);

  // Auto-scroll transcript to the bottom as text arrives.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [finalLines, interim]);

  // ---- Entity detection loop: every 10s analyze new transcript ----
  useEffect(() => {
    if (!hasUsableKey()) return;

    const id = setInterval(async () => {
      const lines = finalLinesRef.current;
      if (lines.length <= lastDetectIndexRef.current) return;

      const chunk = lines.slice(lastDetectIndexRef.current).join(" ");
      lastDetectIndexRef.current = lines.length;

      try {
        const already = Array.from(surfacedRef.current);
        const entities = await detectEntities(chunk, already);
        for (const entity of entities) {
          const key = entity.name.toLowerCase();
          if (surfacedRef.current.has(key)) continue;
          surfacedRef.current.add(key);
          addCard(entity);
        }
      } catch (err) {
        setError(err.message || "Entity detection failed.");
      }
    }, DETECT_INTERVAL_MS);

    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tear down audio + socket on unmount.
  useEffect(() => {
    return () => teardown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addCard(entity) {
    setCards((prev) => [
      ...prev,
      { name: entity.name, type: entity.type, body: "", loading: true },
    ]);

    generateCard(entity.name, entity.type)
      .then((body) => {
        setCards((prev) =>
          prev.map((c) =>
            c.name === entity.name ? { ...c, body, loading: false } : c
          )
        );
      })
      .catch((err) => {
        setCards((prev) =>
          prev.map((c) =>
            c.name === entity.name
              ? { ...c, body: "Couldn't load context.", loading: false }
              : c
          )
        );
        setError(err.message || "Card generation failed.");
      });
  }

  // ---- Start system-audio capture via getDisplayMedia + Deepgram ----
  async function startCapture() {
    setError("");

    let displayStream;
    try {
      // Audio-only is the goal. Some browsers (Chrome) require a video track to
      // be requested for getDisplayMedia, so fall back to that and discard it.
      try {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: false,
          audio: true,
        });
      } catch (_) {
        displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
      }
    } catch (err) {
      setError(
        "Screen share was cancelled or denied. Click “Share Audio” to try again."
      );
      return;
    }

    const audioTracks = displayStream.getAudioTracks();
    if (audioTracks.length === 0) {
      displayStream.getTracks().forEach((t) => t.stop());
      setError(
        "No audio was shared. Re-open the share dialog and check “Share system audio” (or “Share tab audio”) before clicking Share."
      );
      return;
    }

    // Keep only audio — we never record or use video.
    displayStream.getVideoTracks().forEach((t) => t.stop());
    const audioStream = new MediaStream(audioTracks);
    streamRef.current = audioStream;

    // If the user stops sharing via the browser's own UI.
    audioTracks[0].addEventListener("ended", () => {
      setCapturing(false);
    });

    transcriberRef.current = createDeepgramTranscriber({
      stream: audioStream,
      onOpen: () => setCapturing(true),
      onInterim: (text) => setInterim(text),
      onFinal: (text) => {
        setFinalLines((prev) => [...prev, text]);
        setInterim("");
      },
      onError: (err) => setError(err.message || "Transcription error."),
      onClose: () => setCapturing(false),
    });

    setPhase("active");
  }

  function teardown() {
    if (transcriberRef.current) {
      transcriberRef.current.stop();
      transcriberRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCapturing(false);
  }

  function handleEnd() {
    teardown();
    const full = [...finalLinesRef.current, interimRef.current]
      .filter(Boolean)
      .join("\n");
    onEnd(full);
  }

  function handleCancel() {
    teardown();
    onCancel();
  }

  return (
    <main className="meeting">
      <header className="meeting-header">
        <div style={{ display: "flex", alignItems: "center" }}>
          <div className="meeting-brand">
            Clari<span>ty</span>
          </div>
          <span className="rec-indicator">
            <span className={`rec-dot ${capturing ? "" : "paused"}`} />
            {capturing ? "Capturing system audio" : "Idle"}
          </span>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={handleCancel}>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={handleEnd}>
            End Meeting
          </button>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}

      <div className="panels">
        <section className="panel panel-left">
          <div className="panel-title">Live Transcript</div>
          <div className="panel-scroll" ref={scrollRef}>
            {finalLines.length === 0 && !interim && (
              <p className="transcript-empty">
                {phase === "active"
                  ? "Listening… transcript will appear as your call audio comes in."
                  : "Share your call audio to begin transcribing."}
              </p>
            )}
            {finalLines.map((line, i) => (
              <p className="transcript-line" key={i}>
                {line}
              </p>
            ))}
            {interim && (
              <p className="transcript-line transcript-interim">{interim}</p>
            )}
          </div>
        </section>

        <section className="panel panel-right">
          <div className="panel-title">Context Cards</div>
          <div className="panel-scroll">
            {cards.length === 0 && (
              <p className="cards-empty">
                {hasUsableKey()
                  ? "Context cards appear here when a company or person is mentioned."
                  : "Add an Anthropic API key on the home screen to enable context cards."}
              </p>
            )}
            {cards.map((card, i) => (
              <article className="card" key={`${card.name}-${i}`}>
                <div className="card-name">
                  <span>{card.name}</span>
                  <span className="card-type">{card.type}</span>
                </div>
                <div className="card-body">
                  {card.loading ? (
                    <span className="card-loading">Loading context…</span>
                  ) : (
                    card.body
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>

      {phase === "prompt" && (
        <div className="modal-overlay">
          <div className="modal">
            <h2 className="modal-title">Capture your call audio</h2>
            <p className="modal-body">
              In the share dialog, pick the screen or tab playing your call, then{" "}
              <strong>check “Share system audio”</strong> (or “Share tab audio”)
              before you click <strong>Share</strong>.
            </p>
            <p className="modal-hint">
              Clarity only uses the audio — no video is captured or recorded.
            </p>
            {error && (
              <div className="error-banner" style={{ margin: "0 0 16px" }}>
                {error}
              </div>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={handleCancel}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={startCapture}>
                Share Audio
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import { hasUsableKey } from "@/lib/anthropic";

export default function HomeScreen({ onStart }) {
  const [supported, setSupported] = useState(true);
  const [keyInput, setKeyInput] = useState("");
  const [keyReady, setKeyReady] = useState(false);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === "function" &&
      typeof window.MediaRecorder !== "undefined";
    setSupported(ok);

    const stored = window.localStorage.getItem("clarity_api_key");
    if (stored) setKeyInput(stored);
    setKeyReady(hasUsableKey());
  }, []);

  function handleKeyChange(e) {
    const value = e.target.value;
    setKeyInput(value);
    if (value.trim()) {
      window.localStorage.setItem("clarity_api_key", value.trim());
    } else {
      window.localStorage.removeItem("clarity_api_key");
    }
    setKeyReady(hasUsableKey());
  }

  return (
    <main className="home">
      <div className="home-logo">
        Clari<span>ty</span>
      </div>
      <p className="home-tagline">
        Your live meeting copilot. Clarity listens, transcribes, and surfaces
        instant context on every company and person mentioned.
      </p>

      <button
        className="start-button"
        onClick={onStart}
        disabled={!supported}
      >
        Start Meeting
      </button>

      {!supported && (
        <p className="unsupported">
          Your browser doesn&apos;t support screen-audio capture
          (getDisplayMedia). Please use Chrome or Edge on desktop.
        </p>
      )}

      <div className="key-box">
        <label htmlFor="apikey">Anthropic API key</label>
        <input
          id="apikey"
          type="password"
          placeholder="sk-ant-..."
          value={keyInput}
          onChange={handleKeyChange}
          autoComplete="off"
        />
        <p className={`key-status ${keyReady ? "ok" : "warn"}`}>
          {keyReady
            ? "Key set — context cards & summaries are enabled."
            : "Add a key to enable AI context cards and summaries. Stored locally in your browser."}
        </p>
      </div>
    </main>
  );
}

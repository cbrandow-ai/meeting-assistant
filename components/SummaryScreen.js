"use client";

import { useEffect, useRef, useState } from "react";
import { generateSummary, hasUsableKey } from "@/lib/anthropic";

// Minimal markdown -> HTML for the headings/bullets we ask Claude to produce.
function renderMarkdown(md) {
  const lines = md.split("\n");
  const html = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  const inline = (s) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/_(.+?)_/g, "<em>$1</em>");

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      closeList();
      continue;
    }
    if (line.startsWith("## ")) {
      closeList();
      html.push(`<h2>${inline(line.slice(3))}</h2>`);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${inline(line.slice(2))}</li>`);
    } else {
      closeList();
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return html.join("");
}

export default function SummaryScreen({ transcript, onDone }) {
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestedRef = useRef(false);

  useEffect(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;

    const trimmed = (transcript || "").trim();
    if (!trimmed) {
      setError("No transcript was captured during this meeting.");
      setLoading(false);
      return;
    }
    if (!hasUsableKey()) {
      setError(
        "No Anthropic API key set, so an AI summary couldn't be generated. The raw transcript is shown below."
      );
      setSummary(`## Summary\n_AI summary unavailable._\n\n## Transcript\n${trimmed}`);
      setLoading(false);
      return;
    }

    generateSummary(trimmed)
      .then((text) => setSummary(text))
      .catch((err) => setError(err.message || "Failed to generate summary."))
      .finally(() => setLoading(false));
  }, [transcript]);

  return (
    <main className="summary">
      <div className="summary-card">
        <div className="summary-head">
          <h1 className="summary-title">Meeting Summary</h1>
          <div className="summary-actions">
            <button className="btn btn-primary" onClick={onDone}>
              New Meeting
            </button>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {loading ? (
          <p className="summary-loading">Generating your summary…</p>
        ) : (
          <div
            className="summary-content"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(summary) }}
          />
        )}
      </div>
    </main>
  );
}

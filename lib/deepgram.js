// Real-time transcription via Deepgram's streaming WebSocket API.
//
// The key is read from NEXT_PUBLIC_DEEPGRAM_API_KEY (set in .env.local).
// SECURITY NOTE: because it's a NEXT_PUBLIC_ var it's still inlined into the
// client bundle and visible in the browser — keeping it in .env.local just
// stops it from being committed to source. For production, mint a short-lived
// Deepgram token on a backend and pass it to the client instead.

const DEEPGRAM_API_KEY = process.env.NEXT_PUBLIC_DEEPGRAM_API_KEY || "";
const DG_URL =
  "wss://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&interim_results=true";

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

// Opens a Deepgram live connection and streams audio from `stream` through a
// MediaRecorder. Returns { stop }. Callbacks:
//   onOpen()              - connection established, capture started
//   onInterim(text)       - partial (non-final) transcript
//   onFinal(text)         - finalized transcript segment
//   onError(Error)        - connection/transcription error
//   onClose()             - connection closed
export function createDeepgramTranscriber({
  stream,
  onOpen,
  onInterim,
  onFinal,
  onError,
  onClose,
}) {
  if (!DEEPGRAM_API_KEY) {
    onError &&
      onError(
        new Error(
          "Missing Deepgram API key. Set NEXT_PUBLIC_DEEPGRAM_API_KEY in .env.local and restart the dev server."
        )
      );
    return { stop() {} };
  }

  // Browsers can't set an Authorization header on a WebSocket, so Deepgram's
  // token-subprotocol auth is the browser equivalent of
  // "Authorization: Token <key>".
  const ws = new WebSocket(DG_URL, ["token", DEEPGRAM_API_KEY]);

  let recorder = null;
  let keepAlive = null;
  let stopped = false;

  ws.onopen = () => {
    const mimeType = pickMimeType();
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch (err) {
      onError && onError(new Error("MediaRecorder couldn't start: " + err.message));
      return;
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(e.data);
      }
    };
    // Emit a chunk every 250ms for low-latency streaming.
    recorder.start(250);

    // Keep the socket alive during silence so Deepgram doesn't time out.
    keepAlive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "KeepAlive" }));
      }
    }, 8000);

    onOpen && onOpen();
  };

  ws.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch (_) {
      return;
    }
    // Ignore Metadata / non-Results frames.
    if (msg.type && msg.type !== "Results") return;

    const alt =
      msg.channel &&
      msg.channel.alternatives &&
      msg.channel.alternatives[0];
    const transcript = alt ? alt.transcript : "";
    if (!transcript) return;

    if (msg.is_final) {
      onFinal && onFinal(transcript);
    } else {
      onInterim && onInterim(transcript);
    }
  };

  ws.onerror = () => {
    if (!stopped) onError && onError(new Error("Deepgram WebSocket error."));
  };

  ws.onclose = () => {
    onClose && onClose();
  };

  function stop() {
    stopped = true;
    if (keepAlive) {
      clearInterval(keepAlive);
      keepAlive = null;
    }
    try {
      if (recorder && recorder.state !== "inactive") recorder.stop();
    } catch (_) {
      /* ignore */
    }
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "CloseStream" }));
      }
      ws.close();
    } catch (_) {
      /* ignore */
    }
  }

  return { stop };
}

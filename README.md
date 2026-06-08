# Clarity

A live meeting assistant. Clarity listens to your conversation, transcribes it
in real time with the browser's Web Speech API, and surfaces a brief AI context
card whenever a company or person is mentioned. When the meeting ends it
generates a clean summary with key topics and action items.

## Stack

- **Next.js 14** (App Router) + React
- **`getDisplayMedia`** to capture system / call audio
- **Deepgram** (`nova-2`, streaming WebSocket) for real-time transcription
- **Anthropic API** (`claude-haiku-4-5`) called directly from the browser

## Getting started

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

### API key

Context cards and summaries need an Anthropic API key. Two options:

1. Paste it into the field on the home screen (stored in `localStorage`), **or**
2. Set it in `.env.local`:

   ```
   NEXT_PUBLIC_ANTHROPIC_API_KEY=sk-ant-...
   ```

> ⚠️ The key is used directly in the browser via
> `anthropic-dangerous-direct-browser-access`. This is fine for a local demo,
> but for production you should proxy requests through a backend route so the
> key is never exposed to clients.

## How it works

- Speech is recognized continuously; final phrases are committed to the
  transcript and shown in the left panel.
- Every **10 seconds** the newly transcribed text is sent to Claude, which
  returns any companies/people mentioned that haven't already been surfaced.
- Each new entity triggers a **separate** Claude call to write its context card,
  which slides in from the right.
- **End Meeting** sends the full transcript to Claude for a structured summary.

## Capturing call audio

Clarity captures audio with the browser's **`getDisplayMedia`** API and streams
it to Deepgram for transcription:

1. Click **Start Meeting**, then **Share Audio** in the modal.
2. In the browser's share dialog, pick the **screen or tab** playing your call.
3. **Check “Share system audio”** (entire screen) or **“Share tab audio”** (a
   tab) before clicking **Share** — without it, no audio is captured.

Only the audio track is used; any video track is discarded immediately.

> **macOS note:** Chrome can capture **tab audio** reliably; full *system* audio
> from "Entire Screen" is limited on macOS. For a video call, share the call's
> browser tab and check "Share tab audio".

## Transcription (Deepgram)

Audio is streamed over a WebSocket to
`wss://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&interim_results=true`
via `MediaRecorder`. Interim results render in grey and finalize to black.

> ⚠️ The Deepgram API key in `lib/deepgram.js` runs in the browser and is
> therefore visible to clients. For production, mint a short-lived Deepgram
> token on a backend instead of shipping the raw key.

## Browser support

Use **Chrome** or **Edge** on desktop — `getDisplayMedia` audio capture and
`MediaRecorder` are best supported there. Firefox/Safari support is limited.

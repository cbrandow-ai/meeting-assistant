// Lightweight client-side wrapper around the Anthropic Messages API.
// NOTE: Calling Anthropic directly from the browser exposes your API key to
// anyone using the app. This is fine for a local demo, but for production you
// should proxy these requests through a backend route.

const API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-haiku-4-5";

export function getApiKey() {
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem("clarity_api_key");
    if (stored) return stored;
  }
  return process.env.NEXT_PUBLIC_ANTHROPIC_API_KEY || "";
}

export function hasUsableKey() {
  const key = getApiKey();
  return Boolean(key) && key !== "YOUR_ANTHROPIC_KEY";
}

async function callClaude({ system, messages, maxTokens = 1024 }) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error("Missing Anthropic API key.");

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      // Required to call the API directly from a browser.
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Anthropic API error ${res.status}: ${text}`);
  }

  const data = await res.json();
  const block = (data.content || []).find((b) => b.type === "text");
  return block ? block.text : "";
}

// Best-effort JSON extraction in case the model wraps output in prose/markdown.
function extractJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    const match = text.match(/\[[\s\S]*\]|\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}

// Identify companies/people mentioned in a transcript chunk that haven't been
// surfaced yet. Returns an array of { name, type } objects.
export async function detectEntities(transcriptChunk, alreadySurfaced) {
  const text = await callClaude({
    maxTokens: 512,
    system:
      "You extract named entities from meeting transcripts. " +
      "Identify only real-world COMPANIES/organizations and notable PEOPLE that are explicitly mentioned. " +
      "Ignore generic words, the speakers themselves, and pronouns. " +
      "Respond with ONLY a JSON array of objects like " +
      '[{"name":"Goldman Sachs","type":"company"},{"name":"Elon Musk","type":"person"}]. ' +
      "If nothing qualifies, respond with []. No prose, no markdown.",
    messages: [
      {
        role: "user",
        content:
          `Already surfaced (do NOT repeat these): ${
            alreadySurfaced.length ? alreadySurfaced.join(", ") : "(none)"
          }\n\n` +
          `Transcript chunk:\n"""${transcriptChunk}"""`,
      },
    ],
  });

  const parsed = extractJson(text);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((e) => e && e.name && e.type)
    .map((e) => ({ name: String(e.name).trim(), type: String(e.type).trim().toLowerCase() }));
}

// Generate a brief context card for a single entity.
export async function generateCard(name, type) {
  const text = await callClaude({
    maxTokens: 400,
    system:
      "You write concise, punchy context cards about companies and people for someone in a live meeting. " +
      "2-4 sentences max. Lead with what they are, then add one notable/recent-context detail. " +
      "Be factual and neutral. Do not invent specific breaking news; if unsure, speak generally. " +
      "Plain text only, no markdown headers.",
    messages: [
      {
        role: "user",
        content: `Write a brief context card about this ${type}: "${name}".`,
      },
    ],
  });
  return text.trim();
}

// Generate a clean end-of-meeting summary from the full transcript.
export async function generateSummary(fullTranscript) {
  const text = await callClaude({
    maxTokens: 1200,
    system:
      "You summarize meeting transcripts into a clean, scannable recap. " +
      "Use this exact structure with markdown:\n" +
      "## Summary\n(2-3 sentence overview)\n\n" +
      "## Key Topics\n(bulleted list)\n\n" +
      "## Action Items\n(bulleted list; if none were mentioned, write '_None identified._')\n\n" +
      "Be faithful to the transcript and do not invent details.",
    messages: [
      {
        role: "user",
        content: `Full meeting transcript:\n"""${fullTranscript}"""`,
      },
    ],
  });
  return text.trim();
}

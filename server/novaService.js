import { ASPECTS } from "../src/studio/model.js";
import { NOVA_TOOLS } from "../src/studio/tools.js";

export const NOVA_MODELS = {
  groq: "openai/gpt-oss-120b",
  google: "gemini-3.5-flash-lite"
};
const defaults = { temperature: 0.3, maxTokens: 512, timeoutMs: 15000 };
const instruction = "You are NOVA, a video editing assistant. Reply with a JSON object containing a short message and an optional call object with name and value. " +
  "Use only these calls: split, remove, aspect (16:9, 9:16, or 1:1), addText (text value). " +
  "Use null for call when no action is appropriate. Never claim an action was applied.";

function projectSummary(context = {}) {
  const clips = Array.isArray(context.project?.clips) ? context.project.clips : [];
  const selected = clips.find((clip) => clip.id === context.selectedId);
  return { aspect: context.project?.aspect, playhead: Number.isFinite(context.playhead) ? context.playhead : 0,
    selected: selected ? { id: selected.id, trackId: selected.trackId, start: selected.start, duration: selected.duration } : null,
    clipCount: clips.length };
}
export function normalizeNovaReply(text) {
  if (typeof text !== "string") throw new Error("Invalid NOVA response");
  const parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  const candidate = parsed?.call;
  let call = null;
  if (candidate && NOVA_TOOLS.some((tool) => tool.name === candidate.name)) {
    if (["split", "remove"].includes(candidate.name)) call = { name: candidate.name };
    if (candidate.name === "aspect" && ASPECTS.includes(candidate.value)) call = { name: "aspect", value: candidate.value };
    if (candidate.name === "addText" && typeof candidate.value === "string" && candidate.value.trim())
      call = { name: "addText", value: candidate.value.trim().slice(0, 500) };
  }
  return { message: typeof parsed?.message === "string" ? parsed.message.slice(0, 1000) : "", call };
}
async function generate(provider, key, model, prompt, settings, signal, request) {
  let response;
  if (provider === "groq") {
    response = await request("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model, temperature: settings.temperature, max_tokens: settings.maxTokens,
        response_format: { type: "json_object" }, messages: [{ role: "system", content: instruction }, { role: "user", content: prompt }] })
    });
  } else {
    response = await request("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST", signal, headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: settings.temperature, maxOutputTokens: settings.maxTokens, responseMimeType: "application/json" } })
    });
  }
  if (!response.ok) throw new Error("NOVA provider unavailable");
  const data = await response.json();
  const text = provider === "groq" ? data.choices?.[0]?.message?.content
    : data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("");
  return normalizeNovaReply(text);
}

// Returns proposals only. The editor remains responsible for applying actions.
export function createNovaService({ env = process.env, request = fetch, models = NOVA_MODELS,
  order = ["groq", "google"], settings = {} } = {}) {
  const config = { ...defaults, ...settings };
  return async function askNova({ message, context } = {}) {
    if (typeof message !== "string" || !message.trim() || message.length > 4000)
      return { status: "invalid-request", message: "", call: null };
    const keys = { groq: env.GROQ_API_KEY, google: env.GOOGLE_AI_API_KEY };
    const available = order.filter((name) => Object.hasOwn(keys, name) && keys[name] && models[name]);
    if (!available.length) return { status: "unavailable", message: "", call: null };
    const prompt = JSON.stringify({ message: message.trim(), context: projectSummary(context || {}) });
    for (const provider of available) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const reply = await generate(provider, keys[provider], models[provider], prompt, config, controller.signal, request);
        return { status: "ok", provider, ...reply };
      } catch {
        // Continue to the next configured provider.
      } finally { clearTimeout(timer); }
    }
    return { status: "unavailable", message: "", call: null };
  };
}

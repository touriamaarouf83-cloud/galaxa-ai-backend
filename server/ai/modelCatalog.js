// Model IDs and capabilities are server controlled. Unknown configured models
// receive only the common output budget and streaming options.
const catalog = {
  gemini: {
    fast: "gemini-3.5-flash-lite", balanced: "gemini-3.8-flash", reasoning: "gemini-4-carbon"
  },
  groq: { fast: "openai/gpt-oss-20b", balanced: "llama-3.3-70b-versatile", reasoning: "openai/gpt-oss-120b" },
  kilo: { fast: "openai/gpt-oss-20b", balanced: "anthropic/claude-sonnet-4.5", reasoning: "openai/gpt-oss-120b" },
  zai: { fast: "glm-5.3-flash", balanced: "glm-5.4", reasoning: "glm-5.4" }
};
const profiles = {
  vision: { tier: "balanced", temperature: 0.1, maxOutputTokens: 3000, responseFormat: "json" },
  youtube_titles: { tier: "fast", temperature: 0.85, maxOutputTokens: 1000 },
  youtube_hooks: { tier: "balanced", temperature: 0.85, maxOutputTokens: 1400 },
  youtube_script: { tier: "balanced", temperature: 0.75, maxOutputTokens: 6000 },
  storytelling: { tier: "balanced", temperature: 0.75, maxOutputTokens: 5000 },
  research: { tier: "reasoning", temperature: 0.3, maxOutputTokens: 5000, thinkingLevel: "high" },
  seo: { tier: "balanced", temperature: 0.3, maxOutputTokens: 2500 },
  analytics: { tier: "reasoning", temperature: 0.2, maxOutputTokens: 4000, thinkingLevel: "high" },
  json_extraction: { tier: "balanced", temperature: 0.1, maxOutputTokens: 3000, responseFormat: "json" },
  nova: { tier: "balanced", temperature: 0.5, maxOutputTokens: 2500 },
  deep_analysis: { tier: "reasoning", temperature: 0.25, maxOutputTokens: 12000, thinkingLevel: "high" }
};
export const AI_PROVIDERS = Object.keys(catalog);
export const MODEL_TASKS = Object.keys(profiles);
const tiers = ["fast", "balanced", "reasoning"];
const levels = ["low", "medium", "high"];

export function validateModelRequest(input) {
  if (input.task !== undefined && !Object.hasOwn(profiles, input.task)) return false;
  if (input.modelTier !== undefined && ![...tiers, "quality"].includes(input.modelTier)) return false;
  if (input.options === undefined) return true;
  const o = input.options;
  if (!o || typeof o !== "object" || Array.isArray(o)) return false;
  const allowed = ["temperature", "topP", "topK", "maxOutputTokens", "thinkingLevel", "responseFormat", "stream"];
  if (Object.keys(o).some(k => !allowed.includes(k))) return false;
  return (o.temperature === undefined || Number.isFinite(o.temperature) && o.temperature >= 0 && o.temperature <= 1)
    && (o.topP === undefined || Number.isFinite(o.topP) && o.topP >= 0.01 && o.topP <= 1)
    && (o.topK === undefined || Number.isInteger(o.topK) && o.topK >= 1 && o.topK <= 100)
    && (o.maxOutputTokens === undefined || Number.isInteger(o.maxOutputTokens) && o.maxOutputTokens >= 1 && o.maxOutputTokens <= 16384)
    && (o.thinkingLevel === undefined || levels.includes(o.thinkingLevel))
    && (o.responseFormat === undefined || ["text", "json"].includes(o.responseFormat))
    && (o.stream === undefined || typeof o.stream === "boolean");
}

export function resolveModelProfile(provider, input, env) {
  let overrides = {};
  if (env.AI_TASK_PROFILES) {
    const config = JSON.parse(env.AI_TASK_PROFILES);
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("INVALID_PROFILE_CONFIG");
    for (const [task, value] of Object.entries(config)) {
      if (!Object.hasOwn(profiles, task) || !value || typeof value !== "object" ||
          !validateModelRequest({ modelTier: value.tier, options: Object.fromEntries(Object.entries(value).filter(([k]) => k !== "tier")) }))
        throw new Error("INVALID_PROFILE_CONFIG");
    }
    overrides = config[input.task || "nova"] || {};
  }
  const profile = { ...(profiles[input.task] || profiles.nova), ...overrides };
  const tier = input.modelTier === "quality" ? "balanced" : input.modelTier || profile.tier;
  const prefix = provider.toUpperCase();
  const suffix = tier === "fast" ? "FAST" : "QUALITY";
  const taskModel = env[prefix + "_MODEL_" + String(input.task || "nova").toUpperCase()];
  const configured = (input.modelTier === undefined && taskModel) || env[prefix + "_MODEL_" + suffix] || env[prefix + "_MODEL"] || catalog[provider][tier];
  const allowed = new Set([...Object.values(catalog[provider]), env[prefix + "_MODEL"],
    env[prefix + "_MODEL_FAST"], env[prefix + "_MODEL_QUALITY"], taskModel].filter(Boolean));
  if (input.model && !allowed.has(input.model)) throw new Error("MODEL_NOT_APPROVED");
  const model = input.model || configured;
  const known = Object.values(catalog[provider]).includes(model);
  const options = { ...profile, ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
    ...(input.max_tokens !== undefined ? { maxOutputTokens: input.max_tokens } : {}), ...input.options };
  const result = { provider, model, tier, maxOutputTokens: options.maxOutputTokens,
    responseFormat: options.responseFormat || "text", stream: input.stream || options.stream === true };
  // Capabilities are explicit. Gemini 3+ uses its default sampling settings.
  if (known && provider === "gemini") {
    if (model === "gemini-3.8-flash" || model === "gemini-4-carbon") result.thinkingLevel = options.thinkingLevel;
    result.jsonSupported = true;
  } else if (known && provider === "zai" && model === "glm-5.4") {
    Object.assign(result, { temperature: 1, topP: 0.95, thinkingLevel: options.thinkingLevel === "low" ? "low" : "max", jsonSupported: true });
  } else if (known && provider === "zai" && model === "glm-5.3-flash") {
    Object.assign(result, { temperature: options.temperature, topP: options.topP ?? 0.95,
      thinkingLevel: options.thinkingLevel, jsonSupported: true });
  } else if (known && (provider === "groq" || provider === "kilo")) {
    const oss = model.includes("gpt-oss");
    if (!oss) {
      result.temperature = options.temperature;
      if (options.topP !== undefined) result.topP = options.topP;
    }
    if (oss) result.thinkingLevel = options.thinkingLevel;
    if (provider === "kilo" && options.topK !== undefined) result.topK = options.topK;
    result.jsonSupported = true;
  }
  if (result.responseFormat === "json" && !result.jsonSupported) throw new Error("MODEL_JSON_UNSUPPORTED");
  return result;
}

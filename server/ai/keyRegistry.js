const PROVIDER_KEYS = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", kilo: "KILO_API_KEY", zai: "ZAI_API_KEY" };

export function discoverKeys(env, provider) {
  const prefix = PROVIDER_KEYS[provider];
  if (!prefix) return [];
  const names = Object.keys(env).filter(name => name === prefix || (name.startsWith(prefix) &&
    /^[1-9][0-9]*$/.test(name.slice(prefix.length)) && Number.isSafeInteger(Number(name.slice(prefix.length)))))
    .sort((a, b) => Number(a.slice(prefix.length) || 0) - Number(b.slice(prefix.length) || 0));
  const entries = names.map((name) => {
    const index = Number(name.slice(prefix.length) || 0);
    const value = env[name];
    if (typeof value !== "string" || !value.trim()) return null;
    const configuredProject = provider === "gemini"
      ? env[index === 0 ? "GEMINI_PROJECT_ID" : `GEMINI_PROJECT_ID${index}`]
      : null;
    return { name, index, value: value.trim(), configuredProject: configuredProject?.trim() || null };
  }).filter(Boolean);
  const hasUnmappedGeminiKey = provider === "gemini" && entries.some((entry) => !entry.configuredProject);
  let mappings = {};
  if (typeof env.AI_KEY_GROUPS === "string" && env.AI_KEY_GROUPS.trim()) {
    try {
      const parsed = JSON.parse(env.AI_KEY_GROUPS);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) mappings = parsed;
    } catch { /* Invalid JSON is ignored here; callers remain fail-safe with provider fallback groups. */ }
  }
  return entries.map(({ configuredProject, ...entry }) => ({
    ...entry,
    quotaGroup: (() => {
      if (provider === "gemini")
        return hasUnmappedGeminiKey ? "project:unmapped" : `project:${configuredProject}`;
      const providerName = provider.toUpperCase();
      const mapped = mappings[entry.name] ?? mappings[`${provider}:${entry.index}`] ?? mappings[`${provider}:${entry.name}`];
      const numbered = env[`${providerName}_QUOTA_GROUP${entry.index === 0 ? "" : entry.index}`];
      const base = env[`${providerName}_QUOTA_GROUP`] || "shared";
      return `account:${String(mapped ?? numbered ?? base).trim() || "shared"}`;
    })()
  }));
}

export function configuredProviderCounts(env) {
  return Object.fromEntries(Object.keys(PROVIDER_KEYS).map((provider) =>
    [provider, discoverKeys(env, provider).length]));
}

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
  return entries.map(({ configuredProject, ...entry }) => ({
    ...entry,
    quotaGroup: provider === "gemini"
      ? hasUnmappedGeminiKey ? "project:unmapped" : `project:${configuredProject}`
      : `account:${String(env[`${prefix.replace("_API_KEY", "")}_QUOTA_GROUP`] || "shared").trim()}`
  }));
}

export function configuredProviderCounts(env) {
  return Object.fromEntries(Object.keys(PROVIDER_KEYS).map((provider) =>
    [provider, discoverKeys(env, provider).length]));
}

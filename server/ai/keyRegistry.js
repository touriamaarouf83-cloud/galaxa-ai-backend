const PROVIDER_KEYS = {
  gemini: ["GEMINI_API_KEY", 5],
  groq: ["GROQ_API_KEY", 5],
  kilo: ["KILO_API_KEY", 6]
};

export function discoverKeys(env, provider) {
  const [prefix, count] = PROVIDER_KEYS[provider] || [];
  if (!prefix) return [];
  const entries = Array.from({ length: count }, (_, index) => {
    const name = index === 0 ? prefix : `${prefix}${index}`;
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

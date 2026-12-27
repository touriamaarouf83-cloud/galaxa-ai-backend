export function discoverEnvironmentKeys(env, prefix, maxSuffix = 20) {
  return Array.from({ length: maxSuffix + 1 }, (_, index) => ({
    name: index === 0 ? prefix : `${prefix}${index}`,
    index
  })).filter(({ name }) => typeof env[name] === "string" && env[name].trim())
    .sort((left, right) => left.index - right.index);
}

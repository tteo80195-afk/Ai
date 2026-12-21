// Turns token usage into money, using prices.json.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_PRICES = fileURLToPath(new URL("../prices.json", import.meta.url));

export function loadPrices(file = DEFAULT_PRICES) {
  return JSON.parse(readFileSync(file, "utf8"));
}

// The cost of one model call in USD, or null when the model has no price.
// `usage` is the normalised shape every provider returns.
export function costOfCall(prices, { providerId, model, usage }) {
  if (typeof usage.costUsd === "number") return usage.costUsd;
  const price = prices.models[model];
  if (!price) return null;
  const perToken = (rate) => rate / 1e6;
  const tools = prices.tools?.[providerId] ?? {};
  return (
    usage.inputTokens * perToken(price.input) +
    usage.cachedInputTokens * perToken(price.cachedInput ?? price.input) +
    usage.cacheWriteTokens * perToken(price.cacheWrite ?? price.input) +
    usage.outputTokens * perToken(price.output) +
    usage.webSearches * (tools.webSearch ?? 0) +
    usage.codeRuns * (tools.codeRun ?? 0)
  );
}

export function emptyUsage() {
  return {
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    webSearches: 0,
    codeRuns: 0,
  };
}

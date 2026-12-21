// Claude, through the official Anthropic SDK.
import Anthropic from "@anthropic-ai/sdk";

const DEFAULT_MODEL = "claude-opus-5-5";

// Models that can hand a declined request to another Claude model inside the
// same call (the `fallbacks` request parameter).
const SERVER_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

// A web search turn can pause and ask to be continued; this caps how often.
const MAX_CONTINUATIONS = 5;

export class ProviderError extends Error {}

function describe(err) {
  if (err instanceof ProviderError) return err;
  if (err instanceof Anthropic.AuthenticationError) {
    return new ProviderError("neteisingas API raktas (ANTHROPIC_API_KEY)");
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return new ProviderError("raktas neturi teisės naudoti šio modelio");
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new ProviderError("modelis nerastas – patikrinkite ANTHROPIC_MODEL");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new ProviderError("viršytas užklausų limitas, pabandykite vėliau");
  }
  if (err instanceof Anthropic.APIUserAbortError) {
    return new ProviderError("nutraukta");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ProviderError("nepavyko prisijungti prie Anthropic API");
  }
  if (err instanceof Anthropic.APIError) {
    return new ProviderError(`API klaida ${err.status ?? ""}: ${err.message}`);
  }
  return new ProviderError(err?.message ?? String(err));
}

export function createClaude(env) {
  const apiKey = env.ANTHROPIC_API_KEY || undefined;
  const authToken = env.ANTHROPIC_AUTH_TOKEN || undefined;
  if (!apiKey && !authToken) return null;

  const client = new Anthropic({
    apiKey,
    authToken,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,
  });
  const model = env.ANTHROPIC_MODEL || DEFAULT_MODEL;

  return {
    id: "claude",
    model,
    async run({ system, messages, webSearch, effort, signal, onText }) {
      /** @type {Anthropic.Beta.BetaMessageParam[]} */
      const conversation = messages.map(({ role, content }) => ({ role, content }));
      try {
        for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
          const stream = client.beta.messages.stream(
            {
              model,
              max_tokens: 64000,
              system,
              messages: conversation,
              thinking: { type: "adaptive" },
              output_config: { effort },
              ...(SERVER_FALLBACK_MODELS.has(model)
                ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
                : {}),
              ...(webSearch
                ? { tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }] }
                : {}),
            },
            { signal },
          );
          stream.on("text", (delta) => onText(delta));
          const message = await stream.finalMessage();

          if (message.stop_reason === "pause_turn") {
            conversation.push({ role: "assistant", content: message.content });
            continue;
          }
          if (message.stop_reason === "refusal") {
            throw new ProviderError("modelis atsisakė atsakyti į šią užklausą");
          }
          return { truncated: message.stop_reason === "max_tokens" };
        }
        return { truncated: true };
      } catch (err) {
        throw describe(err);
      }
    },
  };
}

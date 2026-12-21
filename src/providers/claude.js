// Claude, through the official Anthropic SDK.
import Anthropic from "@anthropic-ai/sdk";
import { emptyUsage } from "../cost.js";
import { ProviderError } from "./errors.js";

// Models that can hand a declined request to another Claude model inside the
// same call (the `fallbacks` request parameter).
const SERVER_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

// A turn that uses server tools can pause and ask to be continued; this caps
// how often.
const MAX_CONTINUATIONS = 5;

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

function toBlocks(content) {
  if (typeof content === "string") return content;
  // Images and documents go before the text that refers to them.
  const order = { pdf: 0, image: 0, text: 1 };
  return [...content]
    .sort((a, b) => order[a.type] - order[b.type])
    .map((part) => {
      const cache = part.cache ? { cache_control: { type: "ephemeral" } } : {};
      if (part.type === "image") {
        return {
          type: "image",
          source: { type: "base64", media_type: part.mediaType, data: part.data },
          ...cache,
        };
      }
      if (part.type === "pdf") {
        return {
          type: "document",
          title: part.name,
          source: { type: "base64", media_type: "application/pdf", data: part.data },
          ...cache,
        };
      }
      return { type: "text", text: part.text, ...cache };
    });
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
  const models = {
    main: env.ANTHROPIC_MODEL || "claude-opus-5-5",
    fast: env.ANTHROPIC_FAST_MODEL || "claude-haiku-5-5",
  };

  return {
    id: "claude",
    model: models.main,
    fastModel: models.fast,
    supports: { images: true, pdf: true, codeExecution: true },

    async run({ system, messages, tools = {}, effort = "medium", tier = "main", signal, onText }) {
      const model = models[tier];
      /** @type {Anthropic.Beta.BetaMessageParam[]} */
      const conversation = messages.map(({ role, content }) => ({ role, content: toBlocks(content) }));
      const serverTools = [
        ...(tools.webSearch ? [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }] : []),
        ...(tools.codeExecution ? [{ type: "code_execution_20260521", name: "code_execution" }] : []),
      ];
      const usage = emptyUsage();
      const sources = [];
      let text = "";
      let servedBy = model;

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
              ...(serverTools.length ? { tools: serverTools } : {}),
            },
            { signal },
          );
          stream.on("text", (delta) => {
            text += delta;
            onText?.(delta);
          });
          const message = await stream.finalMessage();

          servedBy = message.model ?? model;
          usage.inputTokens += message.usage.input_tokens ?? 0;
          usage.outputTokens += message.usage.output_tokens ?? 0;
          usage.cachedInputTokens += message.usage.cache_read_input_tokens ?? 0;
          usage.cacheWriteTokens += message.usage.cache_creation_input_tokens ?? 0;
          usage.webSearches += message.usage.server_tool_use?.web_search_requests ?? 0;
          for (const block of message.content) {
            if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
              for (const result of block.content) {
                if (result.type === "web_search_result") {
                  sources.push({ url: result.url, title: result.title ?? "" });
                }
              }
            }
            if (block.type === "server_tool_use" && block.name !== "web_search") usage.codeRuns += 1;
          }

          if (message.stop_reason === "pause_turn") {
            conversation.push({ role: "assistant", content: message.content });
            continue;
          }
          if (message.stop_reason === "refusal") {
            throw new ProviderError("modelis atsisakė atsakyti į šią užklausą");
          }
          return { text, truncated: message.stop_reason === "max_tokens", model: servedBy, usage, sources };
        }
        return { text, truncated: true, model: servedBy, usage, sources };
      } catch (err) {
        throw describe(err);
      }
    },
  };
}

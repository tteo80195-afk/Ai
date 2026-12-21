// Claude, through the official Anthropic SDK.
import Anthropic from "@anthropic-ai/sdk";
import { emptyUsage } from "../cost.js";
import { ProviderError, classify, describeOther, wording } from "./errors.js";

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

function describe(err, model) {
  if (err instanceof ProviderError) return err;
  if (!(err instanceof Anthropic.APIError)) return describeOther(err);
  const message = err.error?.error?.message ?? err.message;
  const kind = classify({
    status: err.status,
    code: err.error?.error?.type,
    message,
    aborted: err instanceof Anthropic.APIUserAbortError,
    unreachable: err instanceof Anthropic.APIConnectionError,
  });
  return new ProviderError(wording(kind, { keyName: "ANTHROPIC_API_KEY", modelVar: `modelio pavadinimą „${model}“`, status: err.status, message }), kind);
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
    ...(env.API_MAX_RETRIES !== undefined && env.API_MAX_RETRIES !== "" ? { maxRetries: Number(env.API_MAX_RETRIES) } : {}),
  });
  // fast: small jobs. main: everyday answers. deep: the deep path, where
  // the strongest model is worth its price.
  const models = {
    fast: env.ANTHROPIC_FAST_MODEL || "claude-haiku-5-5",
    main: env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
    deep: env.ANTHROPIC_DEEP_MODEL || "claude-opus-5-5",
  };

  return {
    id: "claude",
    model: models.main,
    models,
    supports: { images: true, pdf: true, codeExecution: true },

    async run({ system, messages, tools = {}, effort = "medium", tier = "main", maxOutputTokens = 64000, signal, onText }) {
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
              max_tokens: maxOutputTokens,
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
            throw new ProviderError("modelis atsisakė atsakyti į šią užklausą", "refused");
          }
          return { text, truncated: message.stop_reason === "max_tokens", model: servedBy, usage, sources };
        }
        return { text, truncated: true, model: servedBy, usage, sources };
      } catch (err) {
        throw describe(err, model);
      }
    },
  };
}

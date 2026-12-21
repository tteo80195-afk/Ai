// ChatGPT and Grok. Both speak the Responses API, so they share one adapter
// built on the official OpenAI SDK; they differ in base URL, models, tools
// and in how a PDF can be passed.
import OpenAI from "openai";
import { emptyUsage } from "../cost.js";
import { ProviderError } from "./errors.js";

function describe(err, keyName, modelVar) {
  if (err instanceof ProviderError) return err;
  if (err instanceof OpenAI.AuthenticationError) {
    return new ProviderError(`neteisingas API raktas (${keyName})`);
  }
  if (err instanceof OpenAI.PermissionDeniedError) {
    return new ProviderError("raktas neturi teisės naudoti šio modelio");
  }
  if (err instanceof OpenAI.NotFoundError) {
    return new ProviderError(`modelis nerastas – patikrinkite ${modelVar}`);
  }
  if (err instanceof OpenAI.RateLimitError) {
    return new ProviderError("viršytas užklausų limitas arba baigėsi kreditai");
  }
  if (err instanceof OpenAI.APIUserAbortError) {
    return new ProviderError("nutraukta");
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return new ProviderError("nepavyko prisijungti prie API");
  }
  if (err instanceof OpenAI.APIError) {
    return new ProviderError(`API klaida ${err.status ?? ""}: ${err.message}`);
  }
  return new ProviderError(err?.message ?? String(err));
}

function toInput(messages, inlinePdf) {
  return messages.map(({ role, content }) => {
    if (typeof content === "string") return { role, content };
    return {
      role,
      content: content.map((part) => {
        if (part.type === "image") {
          return { type: "input_image", image_url: `data:${part.mediaType};base64,${part.data}` };
        }
        if (part.type === "pdf") {
          return inlinePdf
            ? {
                type: "input_file",
                filename: part.name,
                file_data: `data:application/pdf;base64,${part.data}`,
              }
            : { type: "input_text", text: part.text };
        }
        return { type: "input_text", text: part.text };
      }),
    };
  });
}

// Pulls token counts, tool counts and cited pages out of a finished response.
function readResponse(response, usage, sources) {
  const reported = response?.usage ?? {};
  const cached = reported.input_tokens_details?.cached_tokens ?? 0;
  usage.inputTokens += Math.max(0, (reported.input_tokens ?? 0) - cached);
  usage.cachedInputTokens += cached;
  usage.outputTokens += reported.output_tokens ?? 0;
  if (typeof reported.cost_in_usd_ticks === "number") {
    usage.costUsd = (usage.costUsd ?? 0) + reported.cost_in_usd_ticks / 1e10;
  }

  let searches = 0;
  let codeRuns = 0;
  for (const item of response?.output ?? []) {
    if (item.type === "web_search_call" || item.type === "x_search_call") {
      searches += 1;
      for (const source of item.action?.sources ?? []) {
        if (source.url) sources.push({ url: source.url, title: source.title ?? "" });
      }
    } else if (item.type === "code_interpreter_call") {
      codeRuns += 1;
    } else if (item.type === "message") {
      for (const part of item.content ?? []) {
        for (const annotation of part.annotations ?? []) {
          if (annotation.type === "url_citation" && annotation.url) {
            // Grok titles its citations "1", "2", …, which is not a title.
            const title = /^\d+$/.test(annotation.title ?? "") ? "" : (annotation.title ?? "");
            sources.push({ url: annotation.url, title });
          }
        }
      }
    }
  }
  for (const url of response?.citations ?? []) {
    if (typeof url === "string") sources.push({ url, title: "" });
  }
  const details = reported.server_side_tool_usage_details;
  usage.webSearches += details ? (details.web_search_calls ?? 0) + (details.x_search_calls ?? 0) : searches;
  usage.codeRuns += details ? (details.code_interpreter_calls ?? 0) : codeRuns;
}

function createResponsesProvider({
  id,
  apiKey,
  baseURL,
  models,
  searchTools,
  codeTool,
  inlinePdf,
  keyName,
  modelVar,
}) {
  const client = new OpenAI({ apiKey, baseURL });

  return {
    id,
    model: models.main,
    fastModel: models.fast,
    supports: { images: true, pdf: inlinePdf, codeExecution: true },

    async run({ system, messages, tools = {}, effort = "medium", tier = "main", signal, onText }) {
      const model = models[tier];
      const requestTools = [
        ...(tools.webSearch ? searchTools : []),
        ...(tools.codeExecution ? [codeTool] : []),
      ];
      const include = [
        ...(tools.webSearch ? ["web_search_call.action.sources"] : []),
        ...(tools.codeExecution ? ["code_interpreter_call.outputs"] : []),
      ];
      const usage = emptyUsage();
      const sources = [];
      let text = "";
      let refused = false;
      let truncated = false;

      try {
        const stream = await client.responses.create(
          {
            model,
            instructions: system,
            input: toInput(messages, inlinePdf),
            stream: true,
            store: false,
            reasoning: { effort },
            ...(requestTools.length ? { tools: requestTools, include } : {}),
          },
          { signal },
        );

        for await (const event of stream) {
          switch (event.type) {
            case "response.output_text.delta":
              text += event.delta;
              onText?.(event.delta);
              break;
            case "response.refusal.delta":
              refused = true;
              break;
            case "response.incomplete":
              truncated = true;
              readResponse(event.response, usage, sources);
              break;
            case "response.completed":
              readResponse(event.response, usage, sources);
              break;
            case "response.failed":
              throw new ProviderError(
                event.response?.error?.message ?? "modelis nepateikė atsakymo",
              );
            case "error":
              throw new ProviderError(event.message ?? "srauto klaida");
          }
        }
        if (refused && !text) {
          throw new ProviderError("modelis atsisakė atsakyti į šią užklausą");
        }
        return { text, truncated, model, usage, sources };
      } catch (err) {
        throw describe(err, keyName, modelVar);
      }
    },
  };
}

export function createChatGPT(env) {
  if (!env.OPENAI_API_KEY) return null;
  return createResponsesProvider({
    id: "chatgpt",
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL || undefined,
    models: {
      main: env.OPENAI_MODEL || "gpt-6.2-astra",
      fast: env.OPENAI_FAST_MODEL || "gpt-6-luna",
    },
    searchTools: [{ type: "web_search" }],
    codeTool: { type: "code_interpreter", container: { type: "auto" } },
    inlinePdf: true,
    keyName: "OPENAI_API_KEY",
    modelVar: "OPENAI_MODEL",
  });
}

export function createGrok(env) {
  if (!env.XAI_API_KEY) return null;
  return createResponsesProvider({
    id: "grok",
    apiKey: env.XAI_API_KEY,
    baseURL: env.XAI_BASE_URL || "https://api.grok.com/v1",
    models: {
      main: env.XAI_MODEL || "grok-4.7",
      fast: env.XAI_FAST_MODEL || "grok-4.3",
    },
    searchTools: [{ type: "web_search" }, { type: "x_search" }],
    codeTool: { type: "code_interpreter" },
    // Grok takes files only by upload or public URL, so a PDF reaches it as
    // the text extracted from it.
    inlinePdf: false,
    keyName: "XAI_API_KEY",
    modelVar: "XAI_MODEL",
  });
}

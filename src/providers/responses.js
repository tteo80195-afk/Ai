// ChatGPT and Grok. Both speak the Responses API, so they share one adapter
// built on the official OpenAI SDK; Grok only differs in base URL, model and
// search tools.
import OpenAI from "openai";
import { ProviderError } from "./claude.js";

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

function createResponsesProvider({ id, apiKey, baseURL, model, searchTools, keyName, modelVar }) {
  const client = new OpenAI({ apiKey, baseURL });

  return {
    id,
    model,
    async run({ system, messages, webSearch, signal, onText }) {
      try {
        const stream = await client.responses.create(
          {
            model,
            instructions: system,
            input: messages.map(({ role, content }) => ({ role, content })),
            stream: true,
            store: false,
            ...(webSearch ? { tools: searchTools } : {}),
          },
          { signal },
        );

        let wroteText = false;
        let refused = false;
        let truncated = false;
        for await (const event of stream) {
          switch (event.type) {
            case "response.output_text.delta":
              wroteText = true;
              onText(event.delta);
              break;
            case "response.refusal.delta":
              refused = true;
              break;
            case "response.incomplete":
              truncated = true;
              break;
            case "response.failed":
              throw new ProviderError(
                event.response?.error?.message ?? "modelis nepateikė atsakymo",
              );
            case "error":
              throw new ProviderError(event.message ?? "srauto klaida");
          }
        }
        if (refused && !wroteText) {
          throw new ProviderError("modelis atsisakė atsakyti į šią užklausą");
        }
        return { truncated };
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
    model: env.OPENAI_MODEL || "gpt-6.2-astra",
    searchTools: [{ type: "web_search" }],
    keyName: "OPENAI_API_KEY",
    modelVar: "OPENAI_MODEL",
  });
}

export function createGrok(env) {
  if (!env.XAI_API_KEY) return null;
  return createResponsesProvider({
    id: "grok",
    apiKey: env.XAI_API_KEY,
    baseURL: env.XAI_BASE_URL || "https://api.x.ai/v1",
    model: env.XAI_MODEL || "grok-4.7",
    searchTools: [{ type: "web_search" }, { type: "x_search" }],
    keyName: "XAI_API_KEY",
    modelVar: "XAI_MODEL",
  });
}

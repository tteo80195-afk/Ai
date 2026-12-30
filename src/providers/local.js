// A model running on this computer, reached through Ollama's local API.
// Nothing leaves the machine and nothing is charged. It is used only in the
// version without internet.
import { emptyUsage } from "../cost.js";
import { ProviderError } from "./errors.js";

const NOT_RUNNING = "vietinis modelis nepasiekiamas – ar paleista programa „Ollama“?";

// A local model reads text only: pictures are named as left out, and a PDF
// arrives as the text taken from it.
function flatten(content) {
  if (typeof content === "string") return content;
  return content
    .map((part) => (part.type === "image" ? "[Nuotrauka praleista: vietinis modelis jos nemato.]" : part.text))
    .filter(Boolean)
    .join("\n");
}

// Ollama can also pass a request on to its makers' own computers („cloud“
// models). Those are refused: nothing may leave this computer.
export const isCloudModel = (entry) => /(?:^|[:\-])cloud$/i.test(entry.name ?? "") || Boolean(entry.remote_host || entry.remote_model);

// A rough count, on the generous side, of the tokens a text takes: a model
// silently drops the start of what does not fit.
export const estimateTokens = (text) => Math.ceil(text.length / 2.5);
const ANSWER_ROOM_TOKENS = 2048;

// The oldest messages are left out until the rest fits the model's memory.
function fitting(system, messages, numCtx, answerTokens) {
  let room = numCtx - answerTokens - estimateTokens(system) - 64;
  const kept = [];
  for (let at = messages.length - 1; at >= 0; at -= 1) {
    room -= estimateTokens(messages[at].content) + 8;
    if (room < 0) break;
    kept.unshift(messages[at]);
  }
  if (!kept.length) throw new ProviderError("žinutė per ilga šiam modeliui – parašykite trumpiau", "model");
  return kept;
}

export const sameModel = (a, b) => a === b || `${a}:latest` === b || a === `${b}:latest`;

// `env.OLLAMA_NUM_CTX` sets how much the model remembers at once. With
// `required`, only the model named in `env.OLLAMA_MODEL` will do.
export function createLocal(env, { required = false } = {}) {
  const base = (env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  let cache = { at: 0, models: [], reachable: false };

  // What is installed, asked at most every few seconds.
  async function status() {
    if (Date.now() - cache.at > 4000) {
      try {
        const response = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(1500) });
        const body = await response.json();
        cache = { at: Date.now(), reachable: true, models: (body.models ?? []).filter((model) => typeof model.name === "string" && !isCloudModel(model)).map((model) => model.name) };
      } catch {
        cache = { at: Date.now(), reachable: false, models: [] };
      }
    }
    const wanted = env.OLLAMA_MODEL && !isCloudModel({ name: env.OLLAMA_MODEL }) ? env.OLLAMA_MODEL : null;
    const model = required ? (cache.models.find((name) => wanted && sameModel(name, wanted)) ?? null) : env.OLLAMA_MODEL ? wanted : (cache.models[0] ?? null);
    return { reachable: cache.reachable, models: cache.models, model };
  }

  const name = env.OLLAMA_MODEL || "vietinis modelis";

  return {
    id: "local",
    model: name,
    models: { fast: name, main: name, deep: name },
    supports: { images: false, pdf: false, codeExecution: false },
    status,

    async run({ system, messages, maxOutputTokens, temperature, signal, onText }) {
      const { model } = await status();
      if (!model) {
        const missing = required && cache.models.length ? `modelis „${env.OLLAMA_MODEL}“ neatsisiųstas į šį kompiuterį` : "„Ollama“ veikia, bet joje nėra nė vieno atsisiųsto modelio";
        throw new ProviderError(cache.reachable ? missing : NOT_RUNNING, "network");
      }
      const numCtx = Number(env.OLLAMA_NUM_CTX) || null;
      let sent = messages.map(({ role, content }) => ({ role, content: flatten(content) }));
      if (numCtx) sent = fitting(system, sent, numCtx, maxOutputTokens ?? ANSWER_ROOM_TOKENS);
      const options = {
        ...(numCtx ? { num_ctx: numCtx } : {}),
        ...(maxOutputTokens ? { num_predict: maxOutputTokens } : {}),
        ...(temperature === undefined ? {} : { temperature }),
      };

      let response;
      try {
        response = await fetch(`${base}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            stream: true,
            messages: [{ role: "system", content: system }, ...sent],
            ...(Object.keys(options).length ? { options } : {}),
            // The same size every time, and kept loaded: reloading takes long.
            ...(numCtx ? { keep_alive: "30m" } : {}),
          }),
          signal,
        });
      } catch (err) {
        throw new ProviderError(signal?.aborted ? "nutraukta" : NOT_RUNNING, signal?.aborted ? "aborted" : "network");
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        if (response.status === 404) throw new ProviderError(`modelis „${model}“ neatsisiųstas į šį kompiuterį`, "model");
        throw new ProviderError(`vietinio modelio klaida ${response.status}: ${detail.slice(0, 200)}`);
      }

      // The reply is a stream of JSON lines, the last of which says "done".
      const usage = { ...emptyUsage(), costUsd: 0 };
      let text = "";
      let pending = "";
      let finished = false;
      let truncated = false;
      const read = (line) => {
        if (!line.trim()) return;
        const chunk = JSON.parse(line);
        if (chunk.error) throw new ProviderError(`vietinio modelio klaida: ${String(chunk.error).slice(0, 200)}`);
        const piece = chunk.message?.content ?? "";
        if (piece) {
          text += piece;
          onText?.(piece);
        }
        if (chunk.done) {
          finished = true;
          truncated = chunk.done_reason === "length";
          usage.inputTokens = chunk.prompt_eval_count ?? 0;
          usage.outputTokens = chunk.eval_count ?? 0;
        }
      };
      try {
        const decoder = new TextDecoder();
        for await (const bytes of response.body) {
          pending += decoder.decode(bytes, { stream: true });
          const lines = pending.split("\n");
          pending = lines.pop();
          lines.forEach(read);
        }
        read(pending);
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError(signal?.aborted ? "nutraukta" : "ryšys su vietiniu modeliu nutrūko", signal?.aborted ? "aborted" : "network");
      }
      if (!finished) throw new ProviderError(signal?.aborted ? "nutraukta" : "ryšys su vietiniu modeliu nutrūko", signal?.aborted ? "aborted" : "network");
      return { text, truncated, model, usage, sources: [] };
    },
  };
}

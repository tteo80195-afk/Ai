// The settings of the final, computer-only version of Trijulė.
//
// One model does everything: chat, the calculator's translator and „Kurti“.
// Nothing is read from .env and no key is used; the only address contacted
// for a model is this computer's own Ollama.

export const DEFAULT_MODEL = "qwen2.5-coder:7b";
// Ollama's own default (4096) cuts long requests short without saying so.
// With 12288 the model takes about 5.8 GB (measured), which leaves room on an
// 8 GB graphics card.
export const NUM_CTX = 12288;
export const OLLAMA_ADDRESS = "http://127.0.0.1:11434";

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Only an Ollama on this computer is used, whatever the variable says.
export function localAddress(value) {
  if (!value) return OLLAMA_ADDRESS;
  try {
    const url = new URL(/^\w+:\/\//.test(value) ? value : `http://${value}`);
    return url.protocol === "http:" && LOOPBACK.has(url.hostname) ? url.origin : OLLAMA_ADDRESS;
  } catch {
    return OLLAMA_ADDRESS;
  }
}

// What the final version lets through from the environment: no keys, no
// passwords, nothing that would turn a cloud model on.
export function localEnv(env) {
  const kept = {
    OLLAMA_URL: localAddress(env.OLLAMA_URL),
    OLLAMA_MODEL: env.OLLAMA_MODEL || DEFAULT_MODEL,
    OLLAMA_NUM_CTX: String(Number(env.OLLAMA_NUM_CTX) || NUM_CTX),
    HOST: "127.0.0.1",
  };
  for (const name of ["PORT", "DATA_DIR", "KURINIAI_DIR", "PROJEKTAI_LIST"]) if (env[name]) kept[name] = env[name];
  return kept;
}

// Trijulė web server: serves the chat page and streams fused answers.
import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createProviders, runPipeline, summariseCost } from "./src/pipeline.js";
import { DEPTHS, MODES, PROVIDER_LABELS } from "./src/modes.js";
import { loadPrices } from "./src/cost.js";
import { createLedger } from "./src/ledger.js";

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_CONVERSATION_CHARS = 600000;

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

// How long a wrong password waits for its answer, to slow down guessing.
const WRONG_PASSWORD_DELAY_MS = 1000;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

// Why the server must not start with these settings, or null when it may.
// Anyone who can reach the server can spend the API keys, so an address that
// other machines can reach needs a password.
export function startupProblem(env) {
  const host = env.HOST || "127.0.0.1";
  if (!LOOPBACK_HOSTS.has(host) && !env.ACCESS_PASSWORD) {
    return `HOST=${host} daro serverį pasiekiamą kitiems, todėl būtinas slaptažodis: nustatykite ACCESS_PASSWORD.`;
  }
  return null;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Per ilga užklausa."), { status: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Netinkamas JSON."), { status: 400 });
  }
}

// Returns an error message, or null when the request is well formed.
function validateChat(body) {
  if (!body || typeof body !== "object") return "Netinkama užklausa.";
  if (!Object.hasOwn(MODES, body.mode)) return "Nežinomas režimas.";
  if (body.depth !== undefined && body.depth !== "auto" && !Object.hasOwn(DEPTHS, body.depth)) {
    return "Nežinomas gylis.";
  }
  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) return "Nėra žinučių.";
  let chars = 0;
  for (const message of messages) {
    if (!message || (message.role !== "user" && message.role !== "assistant")) {
      return "Netinkama žinutės rolė.";
    }
    if (typeof message.content !== "string" || message.content.trim() === "") {
      return "Tuščia žinutė.";
    }
    chars += message.content.length;
  }
  if (messages[0].role !== "user" || messages.at(-1).role !== "user") {
    return "Pokalbis turi prasidėti ir baigtis naudotojo žinute.";
  }
  if (chars > MAX_CONVERSATION_CHARS) {
    return "Pokalbis per ilgas. Pradėkite naują pokalbį.";
  }
  return null;
}

export function createServer({
  env = process.env,
  stepTimeoutMs,
  wrongPasswordDelayMs = WRONG_PASSWORD_DELAY_MS,
  random,
} = {}) {
  const providers = createProviders(env);
  const password = env.ACCESS_PASSWORD || "";
  const prices = loadPrices(env.PRICES_FILE || undefined);
  const limitUsd = Number(env.MONTHLY_BUDGET_USD);
  const ledger = createLedger({
    dataDir: env.DATA_DIR || path.join(ROOT_DIR, "data"),
    limitUsd: Number.isFinite(limitUsd) && limitUsd > 0 ? limitUsd : null,
  });

  function authorized(req) {
    if (!password) return true;
    const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const expected = Buffer.from(password);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  async function serveStatic(req, res, pathname) {
    const relative = pathname === "/" ? "index.html" : pathname.slice(1);
    const file = path.resolve(PUBLIC_DIR, relative);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, {
        "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Nerasta");
    }
  }

  async function config() {
    return {
      depths: [{ id: "auto", label: "Auto" }, ...Object.values(DEPTHS).map(({ id, label }) => ({ id, label }))],
      budget: await ledger.month(),
      modes: Object.values(MODES).map(({ id, label, hint, leadOrder }) => ({
        id,
        label,
        hint,
        lead: leadOrder.find((providerId) => providers[providerId]) ?? null,
      })),
      providers: Object.keys(PROVIDER_LABELS).map((id) => ({
        id,
        label: PROVIDER_LABELS[id],
        configured: Boolean(providers[id]),
        model: providers[id]?.model ?? null,
        priced: providers[id] ? Boolean(prices.models[providers[id].model]) : null,
      })),
    };
  }

  async function chat(req, res) {
    const body = await readJson(req);
    const problem = validateChat(body);
    if (problem) {
      sendJson(res, 400, { error: problem });
      return;
    }
    const month = await ledger.month();
    if (month.exhausted) {
      sendJson(res, 402, {
        error: `Pasiekta šio mėnesio išlaidų riba (${month.limitUsd.toFixed(2)} USD). Ją galima pakeisti kintamuoju MONTHLY_BUDGET_USD.`,
      });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);
    const emit = (event, data) => {
      if (!res.writableEnded && !controller.signal.aborted) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const calls = [];
    try {
      await runPipeline({
        providers,
        prices,
        modeId: body.mode,
        depth: body.depth ?? "auto",
        messages: body.messages.map(({ role, content }) => ({ role, content })),
        emit,
        signal: controller.signal,
        stepTimeoutMs,
        budgetLeftUsd: month.remainingUsd,
        random,
        calls,
      });
    } catch (err) {
      console.error(err);
      emit("error", { message: "Vidinė serverio klaida." });
    } finally {
      // Money already spent is recorded even if the reader has gone away.
      try {
        if (calls.length) {
          const cost = summariseCost(calls);
          emit("cost", { ...cost, month: await ledger.record(cost) });
        }
      } catch (err) {
        console.error(err);
      }
      clearInterval(heartbeat);
      res.end();
    }
  }

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname.startsWith("/api/")) {
        if (!authorized(req)) {
          if (req.headers.authorization) {
            await new Promise((resolve) => setTimeout(resolve, wrongPasswordDelayMs));
          }
          sendJson(res, 401, { error: "Reikalingas slaptažodis." });
        } else if (pathname === "/api/config" && req.method === "GET") {
          sendJson(res, 200, await config());
        } else if (pathname === "/api/chat" && req.method === "POST") {
          await chat(req, res);
        } else {
          sendJson(res, 404, { error: "Nerasta." });
        }
      } else if (req.method === "GET" || req.method === "HEAD") {
        await serveStatic(req, res, pathname);
      } else {
        res.writeHead(405).end();
      }
    } catch (err) {
      if (!err.status) console.error(err);
      if (res.headersSent) res.end();
      else sendJson(res, err.status ?? 500, { error: err.status ? err.message : "Serverio klaida." });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problem = startupProblem(process.env);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || "127.0.0.1";
  const server = createServer();
  server.listen(port, host, () => {
    const configured = Object.entries(createProviders())
      .filter(([, provider]) => provider)
      .map(([id]) => PROVIDER_LABELS[id]);
    console.log(`Trijulė veikia: http://${LOOPBACK_HOSTS.has(host) ? host : "localhost"}:${port}`);
    console.log(
      configured.length
        ? `Prijungti modeliai: ${configured.join(", ")}`
        : "Neprijungtas nė vienas modelis – įrašykite API raktus į .env failą.",
    );
  });
}

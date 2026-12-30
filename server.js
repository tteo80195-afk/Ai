// Trijulė web server: serves the chat page, streams answers, and keeps the
// user's uploads, memory and monthly spending in the data folder.
import { isMain } from "./src/main.js";
import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { accessSync, constants, mkdirSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { askUtility, createProviders, runPipeline, summariseCost } from "./src/pipeline.js";
import { DEPTHS, MODES, PROVIDER_LABELS } from "./src/modes.js";
import { loadPrices } from "./src/cost.js";
import { createLedger } from "./src/ledger.js";
import { LIMITS, UploadError, createFileStore } from "./src/files.js";
import { createMemory } from "./src/memory.js";
import { readEnvFileSync } from "./src/envfile.js";
import { KEY_SETTINGS, createSetup } from "./src/setup.js";
import { createDiagnostics } from "./src/diagnose.js";
import { buildGame, interpret, listGames } from "./src/games/index.js";
import { EXPLAIN_SYSTEM, calculate, calculatorPage, calculatorPolicy, isCalculation, isCalculatorAnswer, isSurelyCalculation, readExplanation, withoutSteps } from "./src/calc/index.js";
import { cleanQuestion, refusalText } from "./src/calc/answer.js";
import { TRANSLATE_TIMEOUT_MS, mayAskModel, translateQuestion, worthTranslating } from "./src/calc/translate.js";
import { localEnv } from "./src/local/settings.js";
import { MAX_REQUEST_CHARS, createStudio, isName, openInSystem } from "./src/local/kurti.js";
import { BRIDGE, BRIDGE_NAME, PREVIEW_TYPES, previewHtml, previewPolicy } from "./src/local/preview.js";
import { checkerFor } from "./src/local/checker.js";
import { createSchedule } from "./src/local/schedule.js";
import { readList } from "./src/local/projektai.js";

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_BYTES = Math.max(LIMITS.imageBytes, LIMITS.pdfBytes, LIMITS.textBytes);
const MAX_CONVERSATION_CHARS = 600000;
const MAX_CONCURRENT_ANSWERS = 4;
const UNCHECKED_NOTE = "\n\n---\n\n_Skaičiuotuvas šio klausimo neatpažino, todėl atsakė vietinis modelis. Jo skaičių niekas netikrino._";
const FOLLOW_UP_NOTE = "\n\n---\n\n_Į šį klausimą atsakė vietinis modelis; jo skaičių skaičiuotuvas netikrino._";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

// Sent with every response. The page loads nothing from other sites and
// cannot be framed; images may only come from this server or from memory,
// so an answer cannot make the browser fetch an attacker's URL.
const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

// A generated game is one page with its script inside it, which the app's
// own policy forbids. A preview is therefore served with a policy of its
// own: inline script and style only, no requests anywhere, and sandboxed, so
// that it runs as a stranger to this site and cannot touch its data or API.
const PREVIEW_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; sandbox allow-scripts; frame-ancestors 'self'",
  "X-Frame-Options": "SAMEORIGIN",
  "Cache-Control": "no-store",
};
const MAX_PREVIEWS = 30;

// How long a local model may take to explain a calculator's result.
const EXPLAIN_TIMEOUT_MS = 120000;
const EXPLAIN_MAX_TOKENS = 400;
// Rewriting a question is one short line, so a model that takes longer than
// this is not waited for.

// How long a wrong password waits for its answer, to slow down guessing.
const WRONG_PASSWORD_DELAY_MS = 1000;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

// True only for a request made on this computer, straight to this server:
// the connection comes from the loopback address, it is addressed to a
// loopback name, and no proxy has passed it on for someone else.
export function isLocalRequest(req) {
  const forwarded = ["x-forwarded-for", "forwarded", "x-real-ip", "via"].some((name) => req.headers[name]);
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  return LOOPBACK_ADDRESSES.has(req.socket.remoteAddress) && LOOPBACK_HOSTS.has(host) && !forwarded;
}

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

// Why the data folder cannot be used, or null when it can. Checked at start
// so that the problem is explained once, instead of failing every answer.
export function dataDirProblem(dataDir) {
  try {
    mkdirSync(dataDir, { recursive: true });
    accessSync(dataDir, constants.W_OK | constants.R_OK);
    return null;
  } catch (err) {
    return `Nepavyko paruošti duomenų aplanko „${dataDir}“ (${err.code ?? err.message}). Patikrinkite, ar programa turi teisę jame rašyti, arba nurodykite kitą aplanką kintamuoju DATA_DIR.`;
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

// Collects the request body, refusing one larger than `limit`. An oversized
// body is still read to its end, and discarded, so that the sender can
// finish and then read the refusal.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let refused = false;
    req.on("data", (chunk) => {
      if (refused) return;
      size += chunk.length;
      if (size > limit) {
        refused = true;
        chunks.length = 0;
        reject(new HttpError(413, "Per didelė užklausa."));
      } else {
        chunks.push(chunk);
      }
    });
    req.on("end", () => {
      if (!refused) resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString("utf8"));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "Netinkamas JSON.");
  }
}

// A JSON body that must be an object with named fields. Valid JSON of any
// other kind (null, a list, a number, a string) is the sender's mistake.
async function readFields(req) {
  const body = await readJson(req);
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Netinkama užklausa: laukiamas JSON objektas.");
  }
  return body;
}

// Returns an error message, or null when the request is well formed.
function validateChat(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Netinkama užklausa.";
  if (typeof body.mode !== "string" || !Object.hasOwn(MODES, body.mode)) return "Nežinomas režimas.";
  if (body.depth !== undefined && body.depth !== "auto" && (typeof body.depth !== "string" || !Object.hasOwn(DEPTHS, body.depth))) {
    return "Nežinomas gylis.";
  }
  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) return "Nėra žinučių.";
  for (const message of messages) {
    if (!message || (message.role !== "user" && message.role !== "assistant")) {
      return "Netinkama žinutės rolė.";
    }
    if (typeof message.content !== "string") return "Netinkama žinutė.";
    const attachments = message.attachments ?? [];
    if (!Array.isArray(attachments) || attachments.some((id) => typeof id !== "string")) {
      return "Netinkami priedai.";
    }
    if (attachments.length > LIMITS.perMessage) {
      return `Prie vienos žinutės galima prisegti ne daugiau kaip ${LIMITS.perMessage} failus.`;
    }
    if (attachments.length && message.role !== "user") return "Netinkami priedai.";
    if (message.content.trim() === "" && attachments.length === 0) return "Tuščia žinutė.";
  }
  if (messages[0].role !== "user" || messages.at(-1).role !== "user") {
    return "Pokalbis turi prasidėti ir baigtis naudotojo žinute.";
  }
  return null;
}

// Allows `limit` events per minute for each key.
function createRateLimiter() {
  const seen = new Map();
  return function allow(key, limit) {
    const now = Date.now();
    const recent = (seen.get(key) ?? []).filter((time) => now - time < 60000);
    if (recent.length >= limit) {
      seen.set(key, recent);
      return false;
    }
    recent.push(now);
    seen.set(key, recent);
    if (seen.size > 5000) {
      for (const [other, times] of seen) if (now - times.at(-1) > 60000) seen.delete(other);
    }
    return true;
  };
}

export function createServer({
  env = process.env,
  stepTimeoutMs,
  wrongPasswordDelayMs = WRONG_PASSWORD_DELAY_MS,
  random,
  rateLimits = { chat: 30, upload: 60, other: 600 },
  // The .env file the setup page writes keys to. Without one there is no
  // setup page.
  envFile = null,
  // Test hooks for the small measurement (its task list, where it saves).
  miniEvalOptions = {},
  // The version without internet: no cloud model is contacted, whatever
  // keys are set. A model on this computer answers, if there is one.
  offline = false,
  translateTimeoutMs = TRANSLATE_TIMEOUT_MS,
  // Test hook: how „atidaryti aplanką“ opens a folder.
  openFolder,
  // Test hooks for „Mano projektai“.
  checkerOptions,
  scheduleOptions,
  // The final, computer-only version: one window with its own parts, one
  // model on this computer, no .env and no keys. See src/local/.
  galutine = false,
} = {}) {
  if (galutine) {
    env = localEnv(env);
    offline = true;
    envFile = null;
  }
  let providers = createProviders(env, { offline, required: galutine });
  const password = env.ACCESS_PASSWORD || "";
  const prices = loadPrices(env.PRICES_FILE || undefined);
  const dataDir = env.DATA_DIR || path.join(ROOT_DIR, "data");
  const limitUsd = Number(env.MONTHLY_BUDGET_USD);
  const ledger = createLedger({ dataDir, limitUsd: Number.isFinite(limitUsd) && limitUsd > 0 ? limitUsd : null });
  const files = createFileStore({ dataDir });
  const memory = createMemory({ dataDir });
  const allow = createRateLimiter();
  let answering = 0;
  // The calls of every answer being written right now. Their cost is not in
  // the ledger yet, but it is already spent.
  const inFlight = new Set();
  const spentInFlight = (except) => {
    let usd = 0;
    for (const calls of inFlight) if (calls !== except) for (const call of calls) usd += call.usd ?? 0;
    return usd;
  };
  // SETUP_PAGE=off removes the setup page altogether, for a server that sits
  // behind a reverse proxy on the same machine: such a proxy makes every
  // visitor look local.
  const setup = envFile && env.SETUP_PAGE !== "off"
    ? createSetup({ env, envFile, prices, ledger, onChange: () => (providers = createProviders(env, { offline })) })
    : null;
  const diagnostics = createDiagnostics({ env, prices, ledger, timeoutMs: stepTimeoutMs });
  const calculator = calculatorPage();
  // In the final version every part is shown inside the one window.
  const framed = (policy) => (galutine ? policy.replace("frame-ancestors 'none'", "frame-ancestors 'self'") : policy);
  const calculatorHeaders = {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": framed(calculatorPolicy(calculator)),
    "Cache-Control": "no-cache",
    ...(galutine ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
  };

  function authorized(req) {
    if (!password) return true;
    const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const expected = Buffer.from(password);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  // Why an API request must be refused before it is even authenticated, or
  // null. These checks stop other websites from using the visitor's browser
  // to reach this server.
  function refusal(req) {
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return "Užklausa iš kitos svetainės atmesta.";
    const { origin, host = "" } = req.headers;
    if (origin) {
      let originHost = null;
      try {
        originHost = new URL(origin).host;
      } catch {
        // An unparseable Origin is treated as foreign.
      }
      if (originHost !== host) return "Užklausa iš kitos svetainės atmesta.";
    }
    // Without a password the server is meant for this machine only; a Host
    // header naming anything else means a DNS-rebinding page is talking.
    if (!password && !LOOPBACK_HOSTS.has(host.replace(/:\d+$/, ""))) return "Netinkamas serverio adresas.";
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "DELETE") {
      const type = (req.headers["content-type"] ?? "").split(";")[0].trim();
      if (type !== "application/json" && type !== "application/octet-stream") return "Netinkamas turinio tipas.";
    }
    return null;
  }

  async function serveStatic(req, res, pathname) {
    const relative = pathname === "/" ? (galutine ? "pradzia.html" : "index.html") : pathname.slice(1);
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

  async function config(req) {
    const local = offline ? await providers.local.status() : null;
    const usable = (id) => (id === "local" ? Boolean(local?.model) : Boolean(providers[id]));
    return {
      offline,
      ...(galutine ? { galutine, local: { reachable: local.reachable, model: local.model, wanted: env.OLLAMA_MODEL } } : {}),
      setup: Boolean(setup) && isLocalRequest(req) && !offline,
      depths: [{ id: "auto", label: "Auto" }, ...Object.values(DEPTHS).map(({ id, label }) => ({ id, label }))],
      budget: await ledger.month(),
      limits: { files: LIMITS.perMessage, uploadBytes: MAX_UPLOAD_BYTES },
      // Without internet there is nothing to search, so the search mode is left out.
      modes: Object.values(MODES)
        .filter((mode) => !(offline && mode.webSearch))
        .map(({ id, label, hint, leadOrder }) => ({
          id,
          label,
          hint,
          lead: offline ? (usable("local") ? "local" : null) : (leadOrder.find((providerId) => providers[providerId]) ?? null),
        })),
      providers: Object.keys(PROVIDER_LABELS).filter((id) => (id === "local") === offline).map((id) => ({
        id,
        label: PROVIDER_LABELS[id],
        configured: usable(id),
        model: id === "local" ? (local?.model ?? null) : (providers[id]?.model ?? null),
        deepModel: providers[id]?.models.deep ?? null,
        // A model on this computer costs nothing, so there is no price to miss.
        priced: id === "local" ? true : providers[id] ? Object.values(providers[id].models).every((model) => Boolean(prices.models[model])) : null,
      })),
    };
  }

  // Turns the browser's messages into what the models receive: attachments
  // become quoted, marked parts placed before the user's own words.
  async function resolveMessages(messages) {
    const resolved = [];
    let chars = 0;
    for (const { role, content, attachments = [] } of messages) {
      chars += content.length;
      if (attachments.length === 0) {
        resolved.push({ role, content });
        continue;
      }
      const parts = [];
      for (const id of attachments) {
        const fileParts = await files.toParts(id);
        if (!fileParts) throw new HttpError(400, "Prisegtas failas nerastas. Įkelkite jį iš naujo.");
        chars += (await files.load(id)).chars;
        parts.push(...fileParts);
      }
      parts.push({ type: "text", text: content.trim() || "(The user sent the attachments without a message.)" });
      resolved.push({ role, content: parts });
    }
    if (chars > MAX_CONVERSATION_CHARS) {
      throw new HttpError(400, "Pokalbis per ilgas. Pradėkite naują pokalbį.");
    }
    return resolved;
  }

  async function chat(req, res) {
    const body = await readFields(req);
    const problem = validateChat(body);
    if (problem) throw new HttpError(400, problem);
    const messages = await resolveMessages(body.messages);
    // Without internet a calculation goes to the calculator first. It costs
    // nothing, so no spending limit stands in its way.
    const asked = body.messages.at(-1);
    const calculation = offline && !asked.attachments?.length && isCalculation(asked.content);
    const month = await ledger.month();
    if (!calculation && (month.exhausted || (month.remainingUsd !== null && month.remainingUsd - spentInFlight() <= 0))) {
      throw new HttpError(
        402,
        `Pasiekta šio mėnesio išlaidų riba (${month.limitUsd.toFixed(2)} USD). Ją galima pakeisti kintamuoju MONTHLY_BUDGET_USD.`,
      );
    }
    if (answering >= MAX_CONCURRENT_ANSWERS) {
      throw new HttpError(429, "Šiuo metu rengiama per daug atsakymų. Palaukite, kol baigsis ankstesni.");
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
    answering += 1;
    inFlight.add(calls);
    try {
      // The calculator may hand back a message that only looked like a task.
      let unrecognised = false;
      // A sum worded so that it does not look like one may still be rewritten
      // for the calculator by the model on this computer.
      if (calculation || (offline && !asked.attachments?.length && worthTranslating(asked.content, { calculation: false }))) {
        if (await calculatorAnswer(asked.content, { calculation, emit, signal: controller.signal, calls })) return;
        unrecognised = calculation;
      }
      // Without internet: what the model says next about a calculation is its
      // own, and the reader is told so.
      const before = body.messages.at(-2);
      const followUp = offline && before?.role === "assistant" && isCalculatorAnswer(before.content);
      let digits = false;
      const relay = (event, data) => {
        if (event === "final_delta" && /\d/.test(data.text)) digits = true;
        emit(event, data);
      };
      const remembered = await memory.state();
      const { answered } = await runPipeline({
        providers,
        prices,
        modeId: body.mode,
        // A local model is slow, so it is not also asked how hard the question is.
        depth: offline && (body.depth ?? "auto") === "auto" ? "fast" : (body.depth ?? "auto"),
        allowSearch: !offline,
        messages: messages.map((m) => (m.role === "assistant" && typeof m.content === "string" ? { ...m, content: withoutSteps(m.content) } : m)),
        memory: remembered.enabled ? remembered.items.map((item) => item.text) : [],
        emit: relay,
        signal: controller.signal,
        stepTimeoutMs,
        // What is left for this answer shrinks as other answers spend.
        budgetLeftUsd: async () => {
          const { remainingUsd } = await ledger.month();
          return remainingUsd === null ? null : remainingUsd - spentInFlight(calls);
        },
        random,
        calls,
      });
      if (answered && unrecognised) emit("final_delta", { text: UNCHECKED_NOTE });
      else if (answered && followUp && digits) emit("final_delta", { text: FOLLOW_UP_NOTE });
      if (answered && !offline) {
        // Memory is written from what the user typed, and from nothing else.
        const added = await memory.learnFrom(body.messages.at(-1).content, ({ system, text }) =>
          askUtility({ providers, prices, calls, signal: controller.signal, step: "memory", system, text }),
        );
        if (added.length) emit("memory", { added });
      }
    } catch (err) {
      console.error(err);
      emit("error", { message: "Vidinė serverio klaida." });
    } finally {
      answering -= 1;
      // Money already spent is recorded even if the reader has gone away.
      try {
        if (calls.length) {
          const cost = summariseCost(calls);
          emit("cost", { ...cost, month: await ledger.record(cost) });
        }
      } catch (err) {
        console.error(`Nepavyko įrašyti išlaidų: ${err.message}`);
      }
      inFlight.delete(calls);
      clearInterval(heartbeat);
      res.end();
    }
  }

  // The calculator's result is sent exactly as it computed it. A model on
  // this computer may then add an explanation, which is shown only if it
  // states no number of its own. Returns false, having sent nothing, when the
  // message should go to the model as any other.
  async function calculatorAnswer(question, { calculation, emit, signal, calls }) {
    const local = providers.local;
    const { model } = await local.status();
    if (!calculation && !model) return false;
    const result = await calculate(question, { signal });
    if (signal.aborted) return true;
    let why = "";
    if (model && mayAskModel(question, result, calculation)) {
      const translated = await translate(question, { emit, signal, calls });
      if (signal.aborted) return true;
      if (translated.result) {
        emit("plan", { mode: "chat", lead: "calc", members: [] });
        emit("final_delta", { text: `**Modelis klausimą suprato taip:** \`${translated.line}\` – patikrink, ar tikrai to klausei. Skaičiavo tik skaičiuotuvas.\n\n${translated.result.text}` });
        emit("calc", { task: translated.line });
        emit("done", { lead: "calc", truncated: false });
        return true;
      }
      why = translated.why;
    }
    // Only the calculator's own reading may answer a message that did not look
    // like a calculation in the first place.
    if (!calculation) return false;
    if (!result.understood && model && !isSurelyCalculation(question)) return false;
    emit("plan", { mode: "chat", lead: "calc", members: [] });
    const done = () => {
      emit("done", { lead: "calc", truncated: false });
      return true;
    };
    if (!result.understood) {
      emit("final_delta", { text: refusalText(result.reason) });
      if (why) emit("final_delta", { text: `\n\n_${why}_` });
      return done();
    }
    emit("final_delta", { text: result.text });
    emit("calc", { task: cleanQuestion(question) });
    if (!model) return done();

    emit("explain", { state: "start" });
    const started = Date.now();
    let note;
    try {
      const reply = await local.run({
        system: EXPLAIN_SYSTEM,
        messages: [{ role: "user", content: `Klausimas: ${question}\n\nSkaičiuotuvo rezultatas:\n${result.summary}` }],
        maxOutputTokens: EXPLAIN_MAX_TOKENS,
        signal: AbortSignal.any([signal, AbortSignal.timeout(EXPLAIN_TIMEOUT_MS)]),
      });
      calls.push({ step: "explain", id: "local", model: reply.model, usage: reply.usage, usd: 0, ms: Date.now() - started });
      const explanation = readExplanation(reply.text, `${question}\n${result.summary}`);
      if (explanation.hidden === "numbers") {
        note = "_Vietinio modelio paaiškinimas neparodytas: jame buvo skaičių, kurių skaičiuotuvas nepateikė._";
      } else if (explanation.hidden === "steps") {
        note = "_Vietinio modelio paaiškinimas neparodytas: jame buvo savas skaičiavimas. Žingsnius rodo tik skaičiuotuvas._";
      } else if (!explanation.text) note = "_Vietinis modelis paaiškinimo nepateikė._";
      else note = `**Vietinio modelio paaiškinimas** (skaičiuotuvas jo netikrino):\n\n${explanation.text}`;
    } catch (err) {
      note = `_Paaiškinimo nėra: ${err.message}._`;
    }
    emit("explain", { state: "done" });
    emit("final_delta", { text: `\n\n---\n\n${note}` });
    return done();
  }

  // The model's one line for the calculator, and the calculator's answer to
  // it: { line, result }, or { why } when there is none to use.
  async function translate(question, { emit, signal, calls }) {
    emit("translate", { state: "start" });
    const started = Date.now();
    const made = await translateQuestion(providers.local, question, { signal, timeoutMs: translateTimeoutMs });
    if (made.reply) calls.push({ step: "translate", id: "local", model: made.reply.model, usage: made.reply.usage, usd: 0, ms: Date.now() - started });
    emit("translate", { state: "done" });
    if (made.status === "computed") return made;
    if (made.status === "unknown") return { why: "Vietinis modelis klausimo perrašyti nemokėjo." };
    if (made.status === "rejected") return { why: `Vietinio modelio perrašymas atmestas: ${made.why}.` };
    if (made.status === "not-understood") return { why: "Vietinio modelio perrašytos eilutės skaičiuotuvas nesuprato." };
    return { why: `Vietinis modelis klausimo neperrašė: ${made.why}.` };
  }

  async function upload(req, res) {
    let name = "failas";
    try {
      name = decodeURIComponent(String(req.headers["x-file-name"] ?? "")) || name;
    } catch {
      // A badly encoded name is not worth refusing the file for.
    }
    const buffer = await readBody(req, MAX_UPLOAD_BYTES);
    try {
      sendJson(res, 201, await files.save(buffer, name));
    } catch (err) {
      if (err instanceof UploadError) throw new HttpError(400, err.message);
      throw err;
    }
  }

  // Only images are ever sent back, for the thumbnails in the conversation.
  async function download(res, id) {
    const record = await files.load(id);
    if (!record || record.kind !== "image") throw new HttpError(404, "Nerasta.");
    res.writeHead(200, {
      "Content-Type": record.mediaType,
      "Content-Disposition": "inline",
      "Cache-Control": "private, max-age=86400",
    });
    res.end(await files.bytes(id));
  }

  // The game workshop. Building needs no model and no key.
  const previews = new Map();
  async function gamesRoute(req, res, action) {
    if (req.method === "GET" && !action) {
      sendJson(res, 200, { games: listGames() });
    } else if (req.method === "POST" && action === "interpret") {
      const { description } = await readFields(req);
      if (typeof description !== "string") throw new HttpError(400, "Trūksta aprašymo.");
      sendJson(res, 200, interpret(description));
    } else if (req.method === "POST" && action === "build") {
      const { type, options } = await readFields(req);
      const built = typeof type === "string" && (options === undefined || (options && typeof options === "object" && !Array.isArray(options))) ? buildGame(type, options) : null;
      if (!built) throw new HttpError(400, "Tokio žaidimo nėra.");
      const previewId = randomBytes(12).toString("hex");
      previews.set(previewId, built.html);
      if (previews.size > MAX_PREVIEWS) previews.delete(previews.keys().next().value);
      sendJson(res, 200, { type: built.type, title: built.title, filename: built.filename, html: built.html, previewId });
    } else {
      throw new HttpError(404, "Nerasta.");
    }
  }

  async function memoryRoute(req, res, id) {
    if (req.method === "GET" && !id) {
      sendJson(res, 200, await memory.state());
    } else if (req.method === "POST" && !id) {
      const { text } = await readFields(req);
      if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Tuščias įrašas.");
      await memory.add([text]);
      sendJson(res, 201, await memory.state());
    } else if (req.method === "PUT" && !id) {
      const { enabled } = await readFields(req);
      await memory.setEnabled(enabled === true);
      sendJson(res, 200, await memory.state());
    } else if (req.method === "DELETE") {
      await (id ? memory.remove(id) : memory.clear());
      sendJson(res, 200, await memory.state());
    } else {
      throw new HttpError(404, "Nerasta.");
    }
  }

  // The small measurement lives with the evaluation code, which a deployed
  // server may not have; it is loaded only when the setup page asks for it.
  let miniEval = null;
  async function getMiniEval() {
    if (!miniEval) {
      const { createMiniEval } = await import("./eval/mini.js").catch(() => {
        throw new HttpError(404, "Šiame serveryje nėra matavimo rinkinio.");
      });
      miniEval = createMiniEval({ getProviders: () => providers, prices, ledger, resultsDir: path.join(ROOT_DIR, "eval", "results"), ...miniEvalOptions });
    }
    return miniEval;
  }

  // The setup page's requests. Keys go in, but never come back out.
  async function setupRoute(req, res, action, id) {
    if (!setup) throw new HttpError(404, "Nerasta.");
    if (!isLocalRequest(req)) {
      throw new HttpError(403, "Nustatymai pasiekiami tik iš to kompiuterio, kuriame veikia Trijulė.");
    }
    if (req.method === "GET" && !action) {
      sendJson(res, 200, setup.status());
    } else if (req.method === "POST" && action === "key") {
      const { provider, key } = await readFields(req);
      sendJson(res, 200, await setup.saveKey(provider, key));
    } else if (req.method === "POST" && action === "check") {
      const { provider } = await readFields(req);
      sendJson(res, 200, await setup.checkKey(provider));
    } else if (req.method === "DELETE" && action === "key" && Object.hasOwn(KEY_SETTINGS, id ?? "")) {
      await setup.removeKey(id);
      sendJson(res, 200, setup.status());
    } else if (req.method === "POST" && action === "diagnose") {
      const { provider } = await readFields(req);
      const report = Object.hasOwn(KEY_SETTINGS, provider ?? "") ? await diagnostics.run(provider) : null;
      if (!report) throw new HttpError(400, "Pirma įveskite šio tiekėjo raktą.");
      sendJson(res, 200, report);
    } else if (action === "eval" && !id) {
      const mini = await getMiniEval();
      if (req.method === "GET") sendJson(res, 200, await mini.status());
      else if (req.method === "POST") {
        if ((await ledger.month()).exhausted) throw new HttpError(402, "Pasiekta šio mėnesio išlaidų riba.");
        if (!(await mini.status()).available) throw new HttpError(400, "Matavimui reikia bent vieno rakto.");
        sendJson(res, 200, await mini.start());
      } else if (req.method === "DELETE") sendJson(res, 200, await mini.stop());
      else throw new HttpError(404, "Nerasta.");
    } else if (req.method === "PUT" && action === "budget") {
      const { usd } = await readFields(req);
      await setup.setBudget(usd === null ? NaN : Number(usd));
      sendJson(res, 200, setup.status());
    } else {
      throw new HttpError(404, "Nerasta.");
    }
  }

  async function api(req, res, pathname) {
    const problem = refusal(req);
    if (problem) throw new HttpError(403, problem);
    if (!authorized(req)) {
      if (req.headers.authorization) {
        await new Promise((resolve) => setTimeout(resolve, wrongPasswordDelayMs));
      }
      throw new HttpError(401, "Reikalingas slaptažodis.");
    }

    const client = req.socket.remoteAddress ?? "";
    const [, , resource, id, extra] = pathname.split("/");
    const bucket = resource === "chat" ? "chat" : resource === "files" && req.method === "POST" ? "upload" : "other";
    if (!allow(`${client}:${bucket}`, rateLimits[bucket])) {
      throw new HttpError(429, "Per daug užklausų. Palaukite minutę.");
    }

    if (resource === "config" && req.method === "GET") sendJson(res, 200, await config(req));
    else if (resource === "setup") await setupRoute(req, res, id, extra);
    else if (resource === "chat" && req.method === "POST") await chat(req, res);
    else if (resource === "files" && req.method === "POST" && !id) await upload(req, res);
    else if (resource === "files" && req.method === "GET" && id) await download(res, id);
    else if (resource === "files" && req.method === "DELETE" && id) {
      await files.remove(id);
      sendJson(res, 200, {});
    } else if (resource === "memory") await memoryRoute(req, res, id);
    else if (resource === "games" && !extra) await gamesRoute(req, res, id);
    else if (resource === "kurti") await kurtiRoute(req, res, id, extra);
    else if (resource === "projektai" && !extra) await projectsRoute(req, res, id);
    else throw new HttpError(404, "Nerasta.");
  }

  // ---------- „Kurti“ (the final version only) ----------

  const studio = galutine
    ? createStudio({
        root: env.KURINIAI_DIR || path.join(ROOT_DIR, "kuriniai"),
        historyRoot: path.join(dataDir, "kurti"),
        provider: providers.local,
        numCtx: Number(env.OLLAMA_NUM_CTX),
        ...(openFolder ? { open: openFolder } : {}),
      })
    : null;
  // A new one at every start, so that no other page can name a preview.
  const previewToken = randomBytes(12).toString("hex");

  async function kurtiRoute(req, res, name, action) {
    if (!studio) throw new HttpError(404, "Nerasta.");
    if (name !== undefined && !isName(name)) throw new HttpError(404, "Tokio kūrinio nėra.");
    const found = (value) => {
      if (!value) throw new HttpError(404, "Tokio kūrinio nėra.");
      return value;
    };
    const shown = (creation) => ({ ...creation, preview: `/perziura/${previewToken}/${creation.name}/index.html` });
    if (req.method === "GET" && !name) sendJson(res, 200, { projects: await studio.list(), busy: studio.busy, maxChars: MAX_REQUEST_CHARS });
    else if (req.method === "GET" && !action) sendJson(res, 200, shown(found(await studio.read(name))));
    else if (req.method === "POST" && !name) await kurtiGenerate(req, res);
    else if (req.method === "POST" && action === "atsaukti") sendJson(res, 200, shown(found(await studio.undo(name))));
    else if (req.method === "POST" && action === "aplankas") {
      found(await studio.openFolder(name));
      sendJson(res, 200, {});
    } else throw new HttpError(404, "Nerasta.");
  }

  async function kurtiGenerate(req, res) {
    const { request, name = null } = await readFields(req);
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" });
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);
    const emit = (event, data) => {
      if (!res.writableEnded && !controller.signal.aborted) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      const made = await studio.generate({ name, request, signal: controller.signal, onProgress: (data) => emit("progress", data) });
      if (made.problem) emit("failed", { message: made.problem });
      else emit("done", { name: made.name });
    } catch (err) {
      console.error(err);
      emit("failed", { message: "vidinė klaida" });
    } finally {
      clearInterval(heartbeat);
      res.end();
    }
  }

  // A file of a creation, for the frame that shows it.
  async function servePreview(req, res, name, fileName) {
    // Only this computer's own names: a foreign one means a rebinding page.
    if (!LOOPBACK_HOSTS.has((req.headers.host ?? "").replace(/:\d+$/, ""))) throw new HttpError(403, "Netinkamas serverio adresas.");
    const file = fileName || "index.html";
    const type = PREVIEW_TYPES[path.extname(file)];
    const body = file === BRIDGE_NAME ? Buffer.from(BRIDGE) : type ? await studio.file(name, file) : null;
    if (!body) throw new HttpError(404, "Nerasta.");
    res.writeHead(200, {
      "Content-Type": type ?? PREVIEW_TYPES[".js"],
      "Content-Security-Policy": previewPolicy(`http://${req.headers.host}/perziura/${previewToken}/${name}/`),
      "X-Frame-Options": "SAMEORIGIN",
      "X-DNS-Prefetch-Control": "off",
      "Referrer-Policy": "no-referrer",
      // The frame has no origin, so its own scripts are „foreign“ to it.
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : type === PREVIEW_TYPES[".html"] ? previewHtml(body.toString("utf8")) : body);
  }

  // ---------- „Mano projektai“ (the final version only) ----------

  const listFile = env.PROJEKTAI_LIST || path.join(ROOT_DIR, "mano-projektai.txt");
  const checker = galutine ? checkerFor(ROOT_DIR, { ...process.env, ...env }, { provider: providers.local, ...checkerOptions }) : null;
  const schedule = galutine ? createSchedule({ rootDir: ROOT_DIR, dataDir: path.join(dataDir, "projektai"), ...scheduleOptions }) : null;
  const checking = { running: false, line: "", error: "", controller: null };

  async function projectsState() {
    const { projects, bad } = await readList(listFile);
    const last = await checker.last();
    return {
      projects,
      badLines: bad,
      running: checking.running,
      line: checking.line,
      error: checking.error,
      last: last && { at: last.at, projects: last.projects.map((p) => ({ repo: p.repo, verdict: p.verdict, offline: p.offline, fetchedAt: p.fetchedAt })) },
      schedule: { supported: schedule.supported, on: await schedule.isOn() },
    };
  }

  function startCheck() {
    Object.assign(checking, { running: true, line: "Pradedama…", error: "", controller: new AbortController() });
    checker
      .check({ signal: checking.controller.signal, onProgress: (line) => (checking.line = line) })
      .then((report) => {
        if (!report) checking.error = "Patikra jau vyksta (galbūt vakarinė). Palaukite, kol ji baigsis.";
      })
      .catch((err) => {
        console.error(err);
        checking.error = "Patikra nutrūko dėl tikrintojo klaidos.";
      })
      .finally(() => Object.assign(checking, { running: false, line: "" }));
  }

  async function projectsRoute(req, res, action) {
    if (!checker) throw new HttpError(404, "Nerasta.");
    if (req.method === "GET" && !action) return sendJson(res, 200, await projectsState());
    if (req.method !== "POST") throw new HttpError(404, "Nerasta.");
    const body = await readFields(req);
    if (action === "tikrinti") {
      if (!checking.running) startCheck();
    } else if (action === "stabdyti") checking.controller?.abort();
    else if (action === "sarasas") {
      await readList(listFile); // writes it if it is not there yet
      (openFolder ?? openInSystem)(listFile);
    } else if (action === "vakare") {
      try {
        await (body.on === true ? schedule.turnOn() : schedule.turnOff());
      } catch (err) {
        throw new HttpError(409, err.message);
      }
    } else throw new HttpError(404, "Nerasta.");
    sendJson(res, 200, await projectsState());
  }

  // The last report: a page of our own making, with no scripts.
  async function reportPage(res) {
    const html = await checker.html();
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
      "X-Frame-Options": "SAMEORIGIN",
      "Cache-Control": "no-store",
    });
    res.end(html ?? "<!doctype html><meta charset=utf-8><p>Dar netikrinta.</p>");
  }

  return http.createServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (galutine) {
      res.setHeader("Content-Security-Policy", framed(SECURITY_HEADERS["Content-Security-Policy"]));
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
    }
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      const preview = /^\/zaidimo-perziura\/([a-f0-9]{24})$/.exec(pathname);
      const creation = studio && /^\/perziura\/([a-f0-9]{24})\/([a-z0-9-]{1,40})\/([a-z0-9_.-]{0,80})$/.exec(pathname);
      if (/^\/skaiciuotuvas(\.html)?$/.test(pathname) && (req.method === "GET" || req.method === "HEAD")) {
        for (const [name, value] of Object.entries(calculatorHeaders)) res.setHeader(name, value);
        res.writeHead(200).end(req.method === "HEAD" ? undefined : calculator);
      } else if (preview && req.method === "GET") {
        const html = previews.get(preview[1]);
        if (!html) throw new HttpError(404, "Peržiūra nebegalioja. Sukurkite žaidimą iš naujo.");
        res.writeHead(200, PREVIEW_HEADERS);
        res.end(html);
      } else if (checker && pathname === "/ataskaita" && req.method === "GET") {
        if (!LOOPBACK_HOSTS.has((req.headers.host ?? "").replace(/:\d+$/, ""))) throw new HttpError(403, "Netinkamas serverio adresas.");
        await reportPage(res);
      } else if (creation && (req.method === "GET" || req.method === "HEAD")) {
        if (creation[1] !== previewToken) throw new HttpError(404, "Peržiūra nebegalioja. Atnaujinkite puslapį.");
        await servePreview(req, res, creation[2], creation[3]);
      } else if (pathname.startsWith("/api/")) await api(req, res, pathname);
      else if (req.method === "GET" || req.method === "HEAD") await serveStatic(req, res, pathname);
      else res.writeHead(405).end();
    } catch (err) {
      if (!(err instanceof HttpError)) console.error(err);
      if (res.headersSent) res.end();
      else sendJson(res, err.status ?? 500, { error: err instanceof HttpError ? err.message : "Serverio klaida." });
    }
  });
}

// Opens the address in the default browser.
function openBrowser(url) {
  const [command, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    // No browser to open: the address is printed anyway.
  }
}

if (isMain(import.meta.url)) {
  // Settings come from the local .env file; variables already set in the
  // environment take precedence.
  // The final version reads no .env file and takes no keys from anywhere.
  const galutine = process.argv.includes("--galutine");
  const envFile = galutine ? null : path.join(ROOT_DIR, ".env");
  for (const [name, value] of Object.entries(envFile ? readEnvFileSync(envFile) : {})) {
    if (process.env[name] === undefined && value !== "") process.env[name] = value;
  }
  const env = galutine ? localEnv(process.env) : process.env;

  const problem = startupProblem(env) ?? dataDirProblem(env.DATA_DIR || path.join(ROOT_DIR, "data"));
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const port = Number(env.PORT) || 3000;
  const host = env.HOST || "127.0.0.1";
  const url = `http://${LOOPBACK_HOSTS.has(host) ? host : "localhost"}:${port}`;
  const open = process.argv.includes("--open");
  const offline = galutine || process.argv.includes("--offline") || process.env.TRIJULE_OFFLINE === "1";
  const server = createServer({ env, envFile, offline, galutine });
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Prievadas ${port} užimtas. Greičiausiai Trijulė jau paleista kitame lange.`);
      if (open) openBrowser(url);
      process.exit(open ? 0 : 1);
    }
    throw err;
  });
  server.listen(port, host, () => {
    console.log(`Trijulė veikia: ${url}`);
    if (galutine) {
      console.log("Viskas vyksta šiame kompiuteryje: modelis – per „Ollama“, raktai nenaudojami.");
    } else if (offline) {
      console.log("Versija be interneto: debesies modeliai nenaudojami, niekas nesiunčiama iš šio kompiuterio.");
      console.log(`Skaičiuotuvas: ${url}/skaiciuotuvas.html`);
      console.log(`Žaidimų dirbtuvė: ${url}/zaidimai.html`);
    } else {
      const configured = Object.entries(createProviders())
        .filter(([, provider]) => provider)
        .map(([id]) => PROVIDER_LABELS[id]);
      console.log(
        configured.length
          ? `Prijungti modeliai: ${configured.join(", ")}`
          : `Neprijungtas nė vienas modelis – raktus įveskite puslapyje ${url}/nustatymai.html`,
      );
    }
    console.log("Kol šis langas atidarytas, Trijulė veikia. Norėdami sustabdyti, uždarykite langą.");
    if (open) openBrowser(url);
  });
}

// Turns one user message into one answer from up to three models.
//
//   fast      the mode's lead model answers alone
//   balanced  the other models draft, the lead writes the reply
//   deep      every model answers independently → each reviews all answers →
//             a verifier runs code and searches → the lead decides
//
// Any model or step may fail or be missing; the answer is produced from
// whatever succeeded, and what was skipped is reported.
import { createClaude } from "./providers/claude.js";
import { createChatGPT, createGrok } from "./providers/responses.js";
import { createLocal } from "./providers/local.js";
import { costOfCall, emptyUsage } from "./cost.js";
import { CHECKS_MARK, DEPTHS, MODES, STEPS, VERDICT_MARK, buildSystem, withStep } from "./modes.js";
import { parseJson, route } from "./router.js";

// Longest answer or review passed on to a later step, in characters.
const MAX_QUOTED_CHARS = 24000;
const EMPTY_REPLY = "grąžino tuščią atsakymą";
// Failures after which the provider charges nothing.
const NOT_BILLED = new Set(["auth", "funds", "permission", "model", "rate"]);
// Which model verifies, in order of preference.
const VERIFIER_ORDER = ["claude", "chatgpt", "grok", "local"];
// Which model does small jobs such as routing, cheapest first.
const UTILITY_ORDER = ["chatgpt", "claude", "grok", "local"];

// Without internet the three cloud models are left out whatever keys are
// set, and a model on this computer answers alone.
export function createProviders(env = process.env, { offline = false, required = false } = {}) {
  if (offline) return { chatgpt: null, claude: null, grok: null, local: createLocal(env, { required }) };
  return {
    chatgpt: createChatGPT(env),
    claude: createClaude(env),
    grok: createGrok(env),
  };
}

// Passes streamed text through until VERDICT_MARK, then keeps the rest back.
// Holds back just enough of the tail that a marker split across two chunks
// is never shown.
export function createVerdictSplitter(onText) {
  let pending = "";
  let verdictText = null;
  return {
    push(delta) {
      if (verdictText !== null) {
        verdictText += delta;
        return;
      }
      pending += delta;
      const at = pending.indexOf(VERDICT_MARK);
      if (at !== -1) {
        const visible = pending.slice(0, at).trimEnd();
        if (visible) onText(visible);
        verdictText = pending.slice(at + VERDICT_MARK.length);
        pending = "";
        return;
      }
      // Also held back: whitespace at the end, which is dropped if the
      // marker turns out to follow it.
      const safe = pending.slice(0, Math.max(0, pending.length - (VERDICT_MARK.length - 1))).trimEnd();
      if (safe) {
        onText(safe);
        pending = pending.slice(safe.length);
      }
    },
    finish() {
      if (verdictText === null && pending) onText(pending);
      pending = "";
      return verdictText === null ? null : parseJson(verdictText);
    },
  };
}

function shuffled(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const CONFIDENCE = new Set(["high", "medium", "low"]);
const RESULTS = new Set(["confirmed", "refuted", "inconclusive"]);
const METHODS = new Set(["computed", "tested", "searched", "reasoned"]);
const text = (value, limit = 600) => (typeof value === "string" ? value.slice(0, limit) : "");

// Model-written JSON is checked field by field before it reaches the page.
function cleanVerdict(raw, idOf) {
  if (!raw || typeof raw !== "object" || !CONFIDENCE.has(raw.confidence)) return null;
  return {
    confidence: raw.confidence,
    reason: text(raw.reason),
    disagreements: (Array.isArray(raw.disagreements) ? raw.disagreements : []).slice(0, 8).map((d) => ({
      topic: text(d?.topic),
      positions: (Array.isArray(d?.positions) ? d.positions : [])
        .slice(0, 4)
        .map((p) => ({ id: idOf(p?.answer), claim: text(p?.claim) }))
        .filter((p) => p.id && p.claim),
      resolution: text(d?.resolution),
    })),
  };
}

function cleanChecks(raw, idOf) {
  if (!Array.isArray(raw)) return null;
  return raw
    .slice(0, 12)
    .filter((c) => c && typeof c.claim === "string" && RESULTS.has(c.result))
    .map((c) => ({
      claim: text(c.claim),
      method: METHODS.has(c.method) ? c.method : "reasoned",
      result: c.result,
      detail: text(c.detail),
      answers: Object.entries(c.answers && typeof c.answers === "object" ? c.answers : {})
        .map(([label, value]) => ({ id: idOf(label), right: value === "right" }))
        .filter((a) => a.id),
    }));
}

// Makes the function that performs one model call: it runs the call under a
// time limit, records what it cost in `calls` and which pages it cited in
// `sources`, and never throws; a failure comes back as { error }.
function createCaller({ prices, calls, sources, signal, timeoutMs: defaultTimeoutMs, canSpend, maxOutputTokens }) {
  return async function call(step, provider, { system, messages: input, tools, effort, tier = "main", onText, timeoutMs = defaultTimeoutMs }) {
    // A hard spending limit: once it is reached no further call is started.
    if (canSpend && !canSpend()) return { error: "pasiekta išlaidų riba", text: "" };
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const started = Date.now();
    let partial = "";
    try {
      const result = await provider.run({
        system,
        messages: input,
        tools,
        effort,
        tier,
        maxOutputTokens,
        signal: controller.signal,
        onText: (delta) => {
          partial += delta;
          onText?.(delta);
        },
      });
      const usd = costOfCall(prices, { providerId: provider.id, model: result.model, usage: result.usage });
      calls.push({ step, id: provider.id, model: result.model, usage: result.usage, usd, ms: Date.now() - started });
      for (const source of result.sources) {
        if (!/^https?:\/\//i.test(source.url)) continue;
        const known = sources.get(source.url) ?? { url: source.url, title: "", by: [] };
        known.title ||= source.title;
        if (!known.by.includes(provider.id)) known.by.push(provider.id);
        sources.set(source.url, known);
      }
      return { text: result.text, truncated: result.truncated };
    } catch (err) {
      // A request the provider turned away at the door costs nothing. One
      // that was cut short may well have been billed for what it had done,
      // by an amount nobody reported; it is counted as a call of unknown cost.
      if (!NOT_BILLED.has(err.kind)) {
        calls.push({ step, id: provider.id, model: provider.models[tier], usage: emptyUsage(), usd: null, failed: true, ms: Date.now() - started });
      }
      return {
        error: timedOut ? "neatsakė per skirtą laiką" : err.message,
        // What a model wrote before running out of time is still usable.
        text: timedOut ? partial : "",
      };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  };
}

// A small job for the cheapest model: routing, memory. Resolves to the
// model's reply, or null if it failed.
export async function askUtility({ providers, prices, calls, signal, step, system, text, timeoutMs = 10000, canSpend }) {
  const provider = UTILITY_ORDER.map((id) => providers[id]).find(Boolean);
  if (!provider) return null;
  const call = createCaller({ prices, calls, sources: new Map(), signal, timeoutMs, canSpend });
  const reply = await call(step, provider, {
    system,
    messages: [{ role: "user", content: text }],
    effort: "low",
    tier: "fast",
  });
  return reply.error ? null : reply.text;
}

export async function runPipeline({
  providers,
  prices,
  modeId,
  depth: requestedDepth = "auto",
  messages,
  memory = [],
  emit,
  signal,
  stepTimeoutMs = 300000,
  routerTimeoutMs = 10000,
  budgetLeftUsd = null,
  random = Math.random,
  // Every model call made is appended here, so the caller can account for
  // the cost even if this function throws.
  calls = [],
  // Limits used by measurement runs: no web search, a cap on each reply's
  // length, and a function that says whether money may still be spent.
  allowSearch = true,
  maxOutputTokens,
  maxQuotedChars = MAX_QUOTED_CHARS,
  canSpend,
}) {
  const mode = MODES[modeId];
  const order = providers.local ? ["local"] : mode.leadOrder.filter((id) => providers[id]);
  if (order.length === 0) {
    emit("error", {
      message: "Nesukonfigūruotas nė vienas modelis. Įrašykite bent vieną API raktą į .env failą.",
    });
    return { calls: [], answered: false };
  }

  const sources = new Map();
  const spent = () => calls.reduce((sum, call) => sum + (call.usd ?? 0), 0);
  // `budgetLeftUsd` is what this answer may still spend: a number, null for
  // no limit, or a function giving the current figure, for when other
  // answers being written at the same time are drawing on the same budget.
  const overBudget = async () => {
    const left = typeof budgetLeftUsd === "function" ? await budgetLeftUsd() : budgetLeftUsd;
    return left !== null && spent() >= left;
  };

  const call = createCaller({ prices, calls, sources, signal, timeoutMs: stepTimeoutMs, canSpend, maxOutputTokens });

  // --- route ---------------------------------------------------------------

  const plan = await route({
    mode,
    messages,
    requested: requestedDepth,
    askModel: ({ system, text: question }) =>
      askUtility({ providers, prices, calls, signal, step: "route", system, text: question, timeoutMs: routerTimeoutMs, canSpend }),
  });
  if (!allowSearch) plan.search = false;
  if (signal.aborted) return { calls, answered: false };

  // With one model there is nobody to draft or review; deep still verifies.
  let depth = plan.depth;
  if (order.length === 1 && depth === "balanced") depth = "fast";
  const { effort } = DEPTHS[depth];
  // The deep path is where the strongest, most expensive models earn their
  // price; everything else runs on the everyday ones.
  const tier = depth === "deep" ? "deep" : "main";
  const system = buildSystem({ memory, search: plan.search });
  const baseTools = { webSearch: plan.search };
  const [leadId] = order;
  const members = depth === "deep" ? order : depth === "balanced" ? order.slice(1) : [];

  emit("route", { depth, kind: plan.kind, search: plan.search, by: plan.by, reason: plan.reason });
  emit("plan", { mode: mode.id, lead: leadId, members, depth });

  // --- drafts --------------------------------------------------------------

  const labels = new Map(shuffled(order, random).map((id, index) => [id, "ABC"[index]]));
  const idOf = (label) => [...labels].find(([, l]) => l === String(label).trim().toUpperCase())?.[0] ?? null;
  let drafts = [];

  if (members.length) {
    emit("stage", { stage: "drafts", state: "start" });
    drafts = (
      await Promise.all(
        members.map(async (id) => {
          emit("draft", { id, state: "start" });
          const step = depth === "deep" ? STEPS.draft(mode) : STEPS.advise(mode, id);
          const reply = await call("draft", providers[id], {
            system,
            messages: withStep(messages, step),
            tools: baseTools,
            effort,
            tier,
            onText: (delta) => emit("draft_delta", { id, text: delta }),
          });
          const usable = reply.text.trim().length > 0;
          emit("draft", { id, state: usable ? "done" : "error", error: usable ? undefined : (reply.error ?? EMPTY_REPLY) });
          return { id, text: usable ? reply.text.slice(0, maxQuotedChars) : "" };
        }),
      )
    ).filter((draft) => draft.text);
    emit("stage", { stage: "drafts", state: "done" });
  }
  if (signal.aborted) return { calls, answered: false };

  // The answers as one model sees them: its own marked, the rest by letter.
  const answersFor = (viewerId) =>
    drafts
      .map((draft) => ({ label: labels.get(draft.id), text: draft.text, own: draft.id === viewerId }))
      .sort((a, b) => a.label.localeCompare(b.label));

  // --- review --------------------------------------------------------------

  let reviews = [];
  if (depth === "deep") {
    if (drafts.length < 2) {
      emit("stage", { stage: "critique", state: "skipped", reason: "nėra bent dviejų atsakymų palyginimui" });
    } else if (await overBudget()) {
      emit("stage", { stage: "critique", state: "skipped", reason: "pasiekta mėnesio išlaidų riba" });
    } else {
      emit("stage", { stage: "critique", state: "start" });
      reviews = (
        await Promise.all(
          drafts.map(async ({ id }) => {
            emit("critique", { id, state: "start" });
            const reply = await call("critique", providers[id], {
              system,
              messages: withStep(messages, STEPS.critique(answersFor(id))),
              effort,
              tier,
            });
            const usable = !reply.error && reply.text.trim().length > 0;
            emit("critique", { id, state: usable ? "done" : "error", error: reply.error, text: usable ? reply.text : "" });
            return { id, label: labels.get(id), text: usable ? reply.text.slice(0, maxQuotedChars) : "" };
          }),
        )
      ).filter((review) => review.text);
      emit("stage", { stage: "critique", state: "done" });
    }
  }
  if (signal.aborted) return { calls, answered: false };

  // --- verify --------------------------------------------------------------

  let checks = null;
  if (depth === "deep") {
    const verifierId = VERIFIER_ORDER.find((id) => providers[id]);
    if (!plan.verify) {
      emit("stage", { stage: "verify", state: "skipped", reason: "šio tipo klausimui nėra ką tikrinti skaičiavimu ar kodu" });
    } else if (drafts.length === 0) {
      emit("stage", { stage: "verify", state: "skipped", reason: "nėra atsakymų, kuriuos būtų galima tikrinti" });
    } else if (!providers[verifierId].supports.codeExecution) {
      emit("stage", { stage: "verify", state: "skipped", reason: "vietinis modelis negali vykdyti kodo ar ieškoti, todėl patikrinti nėra kuo" });
    } else if (await overBudget()) {
      emit("stage", { stage: "verify", state: "skipped", reason: "pasiekta mėnesio išlaidų riba" });
    } else {
      emit("stage", { stage: "verify", state: "start", id: verifierId });
      const reply = await call("verify", providers[verifierId], {
        system,
        messages: withStep(messages, STEPS.verify({ answers: answersFor(null), reviews, search: plan.search })),
        tools: { webSearch: plan.search, codeExecution: true },
        effort,
        tier,
      });
      const at = reply.text.lastIndexOf(CHECKS_MARK);
      checks = at === -1 ? null : cleanChecks(parseJson(reply.text.slice(at + CHECKS_MARK.length)), idOf);
      if (checks) {
        emit("checks", { by: verifierId, checks });
        emit("stage", { stage: "verify", state: "done", id: verifierId });
      } else {
        emit("stage", {
          stage: "verify",
          state: "error",
          id: verifierId,
          reason: reply.error ?? "tikrintojas nepateikė rezultatų sutartu formatu",
        });
      }
    }
  }
  if (signal.aborted) return { calls, answered: false };

  // --- final ---------------------------------------------------------------
  // The lead answers. If it fails before writing anything, the next model in
  // the mode's order takes over.

  emit("stage", { stage: "final", state: "start" });
  const failures = [];
  for (const id of order) {
    if (id !== leadId) emit("lead", { id });
    const answers = depth === "deep" ? answersFor(id) : answersFor(id).filter((answer) => !answer.own);
    let step;
    if (answers.length === 0) step = STEPS.solo(mode);
    else if (depth === "deep") step = STEPS.decide(mode, { answers, reviews, checks, verified: checks !== null });
    else step = STEPS.fuse(mode, answers);

    let started = false;
    const splitter = createVerdictSplitter((visible) => {
      started = true;
      emit("final_delta", { text: visible });
    });
    const reply = await call("final", providers[id], {
      system,
      messages: withStep(messages, step),
      tools: baseTools,
      effort,
      tier,
      onText: (delta) => splitter.push(delta),
    });
    if (signal.aborted) return { calls, answered: false };

    // Whatever the splitter was still holding back is shown now, so that
    // `started` tells whether the user has seen any of this model's answer.
    const rawVerdict = splitter.finish();
    // A reply with nothing in it is a failure like any other: the next
    // model gets the chance to answer.
    if (!reply.error && !started) reply.error = EMPTY_REPLY;

    if (!reply.error) {
      const verdict = cleanVerdict(rawVerdict, idOf);
      if (verdict) emit("verdict", verdict);
      if (sources.size) emit("sources", { sources: [...sources.values()].slice(0, 30) });
      emit("stage", { stage: "final", state: "done" });
      emit("done", { lead: id, depth, truncated: Boolean(reply.truncated) });
      return { calls, answered: true };
    }

    failures.push({ id, error: reply.error });
    emit("lead_failed", { id, error: reply.error });
    if (started) {
      emit("error", { message: `Atsakymas nutrūko: ${reply.error}` });
      return { calls, answered: false };
    }
  }

  emit("error", {
    message: `Nė vienas modelis neatsakė (${failures.map((f) => `${f.id}: ${f.error}`).join("; ")}).`,
  });
  return { calls, answered: false };
}

// The cost of one answer, for the page and the ledger.
export function summariseCost(calls) {
  const byModel = new Map();
  let usd = 0;
  let unpricedCalls = 0;
  for (const call of calls) {
    const entry = byModel.get(call.model) ?? { id: call.id, model: call.model, usd: 0, priced: true, unpriced: 0, calls: 0, inputTokens: 0, outputTokens: 0 };
    entry.calls += 1;
    entry.inputTokens += call.usage.inputTokens + call.usage.cachedInputTokens + call.usage.cacheWriteTokens;
    entry.outputTokens += call.usage.outputTokens;
    if (call.usd === null) {
      entry.priced = false;
      entry.unpriced += 1;
      unpricedCalls += 1;
    } else {
      entry.usd += call.usd;
      usd += call.usd;
    }
    byModel.set(call.model, entry);
  }
  return { usd, unpricedCalls, calls: calls.length, models: [...byModel.values()] };
}

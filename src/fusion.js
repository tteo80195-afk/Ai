// Turns one user message into one answer from three models.
//
// The mode picks a lead model. The other configured models write drafts in
// parallel; the lead then reads the conversation plus those drafts and writes
// the reply the user sees. Any model may be missing or fail: the answer is
// produced from whichever ones respond.
import { createClaude } from "./providers/claude.js";
import { createChatGPT, createGrok } from "./providers/responses.js";
import { MODES, advisorSystem, leadSystem, withDrafts } from "./modes.js";

// Longest draft passed on to the lead, in characters.
const MAX_DRAFT_CHARS = 24000;

export function createProviders(env = process.env) {
  return {
    chatgpt: createChatGPT(env),
    claude: createClaude(env),
    grok: createGrok(env),
  };
}

async function runAdvisor({ provider, mode, messages, emit, signal, timeoutMs }) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let text = "";
  emit("advisor", { id: provider.id, state: "start" });
  try {
    await provider.run({
      system: advisorSystem(mode, provider.id),
      messages,
      webSearch: mode.webSearch,
      effort: mode.effort,
      signal: controller.signal,
      onText: (delta) => {
        text += delta;
        emit("advisor_delta", { id: provider.id, text: delta });
      },
    });
    emit("advisor", { id: provider.id, state: "done" });
  } catch (err) {
    // A draft cut short by the time limit is still worth passing on.
    const usable = timedOut && text.trim().length > 0;
    emit("advisor", {
      id: provider.id,
      state: usable ? "done" : "error",
      error: timedOut ? "neatsakė per skirtą laiką" : err.message,
    });
    if (!usable) text = "";
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
  return { id: provider.id, text: text.slice(0, MAX_DRAFT_CHARS) };
}

export async function runFusion({
  providers,
  modeId,
  messages,
  emit,
  signal,
  advisorTimeoutMs = 120000,
}) {
  const mode = MODES[modeId];
  const order = mode.leadOrder.filter((id) => providers[id]);
  if (order.length === 0) {
    emit("error", {
      message:
        "Nesukonfigūruotas nė vienas modelis. Įrašykite bent vieną API raktą į .env failą.",
    });
    return;
  }

  const [leadId, ...advisorIds] = order;
  emit("plan", { mode: mode.id, lead: leadId, advisors: advisorIds });

  const drafts = (
    await Promise.all(
      advisorIds.map((id) =>
        runAdvisor({
          provider: providers[id],
          mode,
          messages,
          emit,
          signal,
          timeoutMs: advisorTimeoutMs,
        }),
      ),
    )
  ).filter((draft) => draft.text.trim().length > 0);

  if (signal.aborted) return;

  // The lead answers. If it fails before writing anything, the next model in
  // the mode's order takes over, using the remaining drafts.
  const failures = [];
  for (const id of order) {
    const others = drafts.filter((draft) => draft.id !== id);
    let started = false;
    if (id !== leadId) emit("lead", { id });
    try {
      const result = await providers[id].run({
        system: leadSystem(mode, others.length > 0),
        messages: withDrafts(messages, others),
        webSearch: mode.webSearch,
        effort: mode.effort,
        signal,
        onText: (delta) => {
          started = true;
          emit("final_delta", { text: delta });
        },
      });
      emit("done", { lead: id, truncated: Boolean(result?.truncated) });
      return;
    } catch (err) {
      if (signal.aborted) return;
      failures.push({ id, error: err.message });
      emit("lead_failed", { id, error: err.message });
      if (started) {
        emit("error", { message: `Atsakymas nutrūko: ${err.message}` });
        return;
      }
    }
  }

  emit("error", {
    message: `Nė vienas modelis neatsakė (${failures
      .map((f) => `${f.id}: ${f.error}`)
      .join("; ")}).`,
  });
}

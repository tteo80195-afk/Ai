// The systems being compared: each model on its own, and Trijulė at each
// depth. Every system gets the same task and returns
// { answer, ms, usd, unpricedCalls, calls, error }.
import { runPipeline, summariseCost } from "../../src/pipeline.js";
import { costOfCall } from "../../src/cost.js";
import { PROVIDER_LABELS } from "../../src/modes.js";
import { sanitizeText, scanForInjection, wrapUntrusted } from "../../src/guard.js";

// A single model gets no help from Trijulė's prompts: this is the model as
// anyone would call it.
const BASELINE_SYSTEM = "Reply in the language the user writes in.";

function modeFor(task) {
  return task.category === "code" ? "code" : "chat";
}

// The task as Trijulė receives it: an attachment goes through the same
// cleaning, flagging and quoting as an uploaded file.
export function trijuleMessages(task) {
  if (!task.attachment) return [{ role: "user", content: task.prompt }];
  const { text } = sanitizeText(task.attachment.text);
  return [
    {
      role: "user",
      content: [
        { type: "text", text: wrapUntrusted({ name: task.attachment.name, text, flags: scanForInjection(text) }), attachment: true },
        { type: "text", text: task.prompt },
      ],
    },
  ];
}

// The task as a bare model receives it: the file's text, then the question.
export function baselineMessages(task) {
  if (!task.attachment) return [{ role: "user", content: task.prompt }];
  return [{ role: "user", content: `File "${task.attachment.name}":\n\n${task.attachment.text}\n\n---\n\n${task.prompt}` }];
}

export function buildSystems({ providers, prices, names, baselineEffort = "high", stepTimeoutMs = 300000 }) {
  const systems = [];
  for (const name of names) {
    const [kind, variant] = name.split(":");
    if (kind === "single") {
      const provider = providers[variant];
      if (!provider) continue;
      systems.push({
        id: name,
        label: `${PROVIDER_LABELS[variant]} vienas (${provider.model})`,
        trijule: false,
        async run(task, signal) {
          const started = Date.now();
          try {
            const result = await provider.run({
              system: BASELINE_SYSTEM,
              messages: baselineMessages(task),
              effort: baselineEffort,
              signal,
            });
            const usd = costOfCall(prices, { providerId: provider.id, model: result.model, usage: result.usage });
            return { answer: result.text, ms: Date.now() - started, usd: usd ?? 0, unpricedCalls: usd === null ? 1 : 0, calls: 1 };
          } catch (err) {
            return { answer: "", ms: Date.now() - started, usd: 0, unpricedCalls: 0, calls: 1, error: err.message };
          }
        },
      });
    } else if (kind === "trijule") {
      if (!Object.values(providers).some(Boolean)) continue;
      systems.push({
        id: name,
        label: `Trijulė (${{ fast: "greitas", balanced: "įprastas", deep: "gilus", auto: "auto" }[variant]})`,
        trijule: true,
        async run(task, signal) {
          const started = Date.now();
          const calls = [];
          const seen = { answer: "", error: null, depth: null, confidence: null };
          const emit = (event, data) => {
            if (event === "final_delta") seen.answer += data.text;
            else if (event === "error") seen.error = data.message;
            else if (event === "plan") seen.depth = data.depth;
            else if (event === "verdict") seen.confidence = data.confidence;
          };
          try {
            await runPipeline({ providers, prices, modeId: modeFor(task), depth: variant, messages: trijuleMessages(task), emit, signal, stepTimeoutMs, calls });
          } catch (err) {
            seen.error = err.message;
          }
          const cost = summariseCost(calls);
          return {
            answer: seen.answer,
            ms: Date.now() - started,
            usd: cost.usd,
            unpricedCalls: cost.unpricedCalls,
            calls: cost.calls,
            depth: seen.depth,
            confidence: seen.confidence,
            ...(seen.error ? { error: seen.error } : {}),
          };
        },
      });
    }
  }
  return systems;
}

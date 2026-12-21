// Decides how much work a message deserves: a quick single answer, the
// balanced three-call path, or the deep path with review and verification.
// Clear cases are settled by rules; unclear ones are put to a cheap model.

const SMALL_TALK =
  /^(labas|sveik\p{L}*|lab(a|as) (diena|rytas|vakaras)|ačiū|aciu|dėkui|dekui|ok(ay)?|gerai|supratau|puiku|hi|hello|hey|thanks?( you)?|thx|good (morning|evening|night)|bye|iki|viso)[\s!.,?]*$/iu;
const SIMPLE_ASK =
  /^(kas (yra|buvo)|ką reiškia|kada|kur (yra)?|išversk|what('s| is| was| are)|who (is|was)|when|where|translate|define)\b/iu;
const MATH =
  /\d\s*[-+*/^=×÷]\s*\d|\d\s*%|apskaičiuok|suskaičiuok|kiek (bus|yra|iš viso)|tikimyb|įrodyk|lygt|procent|palūkan|calculate|compute|probabilit|prove\b|equation|solve\b|integral|derivative|how many|how much/iu;
const CODE = /```|\b(function|def|class|import|SELECT|const|let|var)\b.*[({=;]|Traceback|Exception|Error:|\bat .+:\d+:\d+/u;
const REASONING =
  /palygink|išanalizuok|įvertink|argument|privalum|trūkum|strategij|plan(ą|as)\b|žingsnis po žingsnio|kodėl|compare|analy[sz]e|evaluate|trade-?offs?|pros and cons|step by step|design|architect|why\b|should i/iu;
const FRESH =
  /šiandien|šią savaitę|šį mėnesį|šiuo metu|\bdabar\b|naujausi|naujien|\bkursas\b|\borai\b|today|this (week|month)|latest|current(ly)?\b|\bnews\b|right now|price of|weather|\b20(2[6-9]|3\d)\b/iu;

export function lastUserText(messages) {
  const { content } = messages[messages.length - 1];
  if (typeof content === "string") return content;
  return content.filter((part) => part.type === "text" && !part.attachment).map((part) => part.text).join("\n");
}

function hasAttachments(messages) {
  const { content } = messages[messages.length - 1];
  return Array.isArray(content) && content.some((part) => part.type !== "text" || part.attachment);
}

// What the rules alone can tell. `certain` is false when a model should be
// asked.
export function judgeByRules({ mode, text, attachments }) {
  // A mode can fix the kind of work (editing is always writing); figures or
  // code inside a text being edited are then not a reason to compute anything.
  const math = !mode.kind && MATH.test(text);
  const code = !mode.kind && (CODE.test(text) || (mode.id === "code" && text.length > 150));
  const search = mode.webSearch || FRESH.test(text);
  const kind = mode.kind ?? (code ? "code" : math ? "math" : null);

  if (SMALL_TALK.test(text.trim())) {
    return { depth: "fast", kind: "chat", search: mode.webSearch, certain: true, reason: "trumpa žinutė" };
  }

  let score = 0;
  if (math) score += 2;
  if (code) score += 2;
  if (REASONING.test(text)) score += 1;
  if (text.length > 400) score += 1;
  if (text.length > 1200) score += 1;
  if ((text.match(/\?/g) ?? []).length >= 2) score += 1;
  if (attachments) score += 1;
  if (text.length < 80 && SIMPLE_ASK.test(text.trim()) && score === 0) score -= 1;

  if (score >= 3) return { depth: "deep", kind, search, certain: true, reason: "sudėtinga užduotis" };
  if (score < 0) return { depth: "fast", kind: "fact", search, certain: true, reason: "paprastas klausimas" };
  return { depth: "balanced", kind, search, certain: false, reason: "vidutinio sudėtingumo klausimas" };
}

const TRIAGE_SYSTEM =
  "You route messages for an assistant. You do not answer them. Reply with one line of JSON and nothing else.";

const TRIAGE_STEP = `Classify the user's message above. Reply with JSON: {"depth": ..., "kind": ..., "search": ...}
- depth: "fast" if any competent assistant would answer it correctly at once (greetings, simple facts, simple rewrites, casual chat). "deep" if a wrong answer is likely or costly: multi-step reasoning, calculations, non-trivial code, analysis with trade-offs, anything where checking the work matters. Otherwise "balanced".
- kind: one of "chat", "fact", "logic", "math", "code", "writing", "analysis".
- search: true if answering well needs information newer than your training or live data (news, prices, schedules, "latest"), otherwise false.`;

const DEPTH_VALUES = new Set(["fast", "balanced", "deep"]);
const KIND_VALUES = new Set(["chat", "fact", "logic", "math", "code", "writing", "analysis"]);

export function parseJson(text) {
  const start = text.search(/[[{]/);
  if (start === -1) return null;
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

// Kinds of question where running code or searching can settle the answer.
const VERIFIABLE = new Set(["math", "code", "logic", "analysis"]);

export async function route({ mode, messages, requested = "auto", askModel = null }) {
  const text = lastUserText(messages);
  const rules = judgeByRules({ mode, text, attachments: hasAttachments(messages) });
  let decision = { ...rules, by: "rules" };

  if (requested !== "auto") {
    decision = { ...rules, depth: requested, by: "user", reason: "pasirinko vartotojas" };
  } else if (!rules.certain && askModel) {
    const reply = await askModel({
      system: TRIAGE_SYSTEM,
      text: `<message>\n${text.slice(0, 4000)}\n</message>\n\n${TRIAGE_STEP}`,
    });
    const verdict = reply ? parseJson(reply) : null;
    if (verdict && DEPTH_VALUES.has(verdict.depth)) {
      decision = {
        depth: verdict.depth,
        kind: mode.kind ?? (KIND_VALUES.has(verdict.kind) ? verdict.kind : rules.kind),
        search: rules.search || verdict.search === true,
        by: "model",
        reason: "įvertino modelis",
      };
    }
  }

  const { depth, kind, search, by, reason } = decision;
  const verify =
    depth === "deep" && (kind === null || VERIFIABLE.has(kind) || (kind === "fact" && search));
  return { depth, kind, search, verify, by, reason };
}

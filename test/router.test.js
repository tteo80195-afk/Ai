import test from "node:test";
import assert from "node:assert/strict";
import { judgeByRules, parseJson, route } from "../src/router.js";
import { MODES } from "../src/modes.js";

const judge = (text, mode = "chat", attachments = false) => judgeByRules({ mode: MODES[mode], text, attachments });

test("rules: greetings and simple asks are fast", () => {
  for (const text of ["Labas", "ačiū!", "Hello", "thanks", "Kas yra fotosintezė?", "What is a noun?"]) {
    const result = judge(text);
    assert.equal(result.depth, "fast", text);
    assert.equal(result.certain, true, text);
  }
});

test("rules: calculations, code and long analysis are deep", () => {
  const cases = [
    "Apskaičiuok sudėtines palūkanas: 1000 * 1.05 ^ 10 ir palygink su paprastomis",
    "Why does this fail?\n```js\nconst a = b.map(x => x.id)\n```\nTypeError: b.map is not a function",
    "Prove that the sum of two odd numbers is even, step by step, and explain why the argument fails for products?",
  ];
  for (const text of cases) assert.equal(judge(text).depth, "deep", text);
  assert.equal(judge(cases[0]).kind, "math");
  assert.equal(judge(cases[1]).kind, "code");
});

test("rules: the middle is left for a model to decide", () => {
  const result = judge("Kokį šunį rinktis šeimai su mažais vaikais bute?");
  assert.equal(result.depth, "balanced");
  assert.equal(result.certain, false);
});

test("rules: questions about now turn search on", () => {
  assert.equal(judge("Kokios šiandien naujienos?").search, true);
  assert.equal(judge("What is the latest iPhone?").search, true);
  assert.equal(judge("Kas parašė „Metus“?").search, false);
  assert.equal(judge("Labas", "live").search, true);
});

test("route: the user's choice wins and no model is asked", async () => {
  let asked = 0;
  const plan = await route({
    mode: MODES.chat,
    messages: [{ role: "user", content: "Kokį šunį rinktis?" }],
    requested: "deep",
    askModel: async () => (asked += 1),
  });
  assert.equal(asked, 0);
  assert.deepEqual([plan.depth, plan.by, plan.verify], ["deep", "user", true]);
});

test("route: a model's answer is used only if it is well formed", async () => {
  const ask = (reply) =>
    route({ mode: MODES.chat, messages: [{ role: "user", content: "Kokį šunį rinktis?" }], askModel: async () => reply });
  const good = await ask('Sure: {"depth":"deep","kind":"analysis","search":true}');
  assert.deepEqual(good, { depth: "deep", kind: "analysis", search: true, verify: true, by: "model", reason: "įvertino modelis" });
  for (const reply of ['{"depth":"enormous"}', "balanced", null, '{"depth": "deep"']) {
    const plan = await ask(reply);
    assert.deepEqual([plan.depth, plan.by], ["balanced", "rules"]);
  }
  const writing = await ask('{"depth":"deep","kind":"writing","search":false}');
  assert.equal(writing.verify, false);
});

test("route: only the user's own words are classified, not attachments", async () => {
  let seen = "";
  await route({
    mode: MODES.chat,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "ILGAS FAILO TURINYS 2+2=5", attachment: true },
          { type: "image", mediaType: "image/png", data: "AAAA" },
          { type: "text", text: "Ką čia matai?" },
        ],
      },
    ],
    askModel: async ({ text }) => ((seen = text), null),
  });
  assert.match(seen, /<message>\nKą čia matai\?\n<\/message>/);
});

test("parseJson finds JSON inside surrounding text and code fences", () => {
  assert.deepEqual(parseJson('```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(parseJson("Rezultatas: [1, 2] štai"), [1, 2]);
  assert.equal(parseJson("nieko"), null);
});

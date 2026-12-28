// The local model as a translator: it rewrites a question the calculator did
// not understand, and only the calculator computes. No real model is used
// here, so what is tested is what Trijulė does with a reply, good or bad.
import test from "node:test";
import assert from "node:assert/strict";

import { answerQuestion } from "../src/calc/answer.js";
import { createEngine } from "../src/calc/sources.js";
import { TRANSLATE_SYSTEM, readTranslation, worthTranslating } from "../src/calc/translate.js";
import { startApp } from "./helpers/app.js";
import { ask, startModel } from "./helpers/local-model.js";

const SK = createEngine();
const seen = (text) => text.replace(/\*\*/g, "").replace(/[\u00a0\u2009\u202f]/g, " ");
const CHAT = "Pokalbio atsakymas.";
const TICKETS = "už 3 bilietus sumokėjau 21 eurą, kiek kainuoja vienas";
const PRICE = "kiek sumokėsiu už 80 eurų prekę, jei nuolaida 25%";
// Plainly a sum, so without a usable rewrite it is refused, not chatted about.
const DICE = "kokia tikimybė ridenant du kauliukus gauti sumą didesnę nei 9";

const translating = (request) => request.messages[0].content === TRANSLATE_SYSTEM;
// A model that answers the translator's prompt with `line` and anything else as chat.
async function setUp(t, line, options) {
  const model = await startModel(t, (request) => (translating(request) ? line : CHAT));
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true, ...options });
  return { model, url, translations: () => model.requests.filter(translating), chats: () => model.requests.filter((r) => !translating(r)) };
}

test("the user's examples are understood by nothing here without a model", () => {
  for (const question of [PRICE, TICKETS, "Jonas turėjo 50 obuolių ir 12 atidavė, kiek liko", "kiek minučių yra 3 valandose"]) {
    assert.equal(answerQuestion(SK, question).understood, false, question);
    assert.equal(worthTranslating(question), true, question);
  }
});

test("a good rewrite is computed by the calculator and shown to be checked", async (t) => {
  for (const [question, line, value] of [
    [PRICE, "80 - 25%", "60"],
    ["Jonas turėjo 50 obuolių ir 12 atidavė, kiek liko", "50 - 12", "38"],
    [TICKETS, "`21 / 3`.", "7"],
    ["kiek minučių yra 3 valandose", "3 * 60", "180"],
    [DICE, "2 kauliukai suma daugiau nei 9", "16,667 %"],
  ]) {
    const { url, model } = await setUp(t, line);
    const { text, events } = await ask(url, question);
    const clean = line.replace(/`|\.$/g, "");
    assert.ok(text.startsWith(`**Modelis klausimą suprato taip:** \`${clean}\` – patikrink`), `${question}: ${text}`);
    assert.equal(seen(text).split("\n")[2], value, question);
    assert.match(text, /Supratau taip/, question);
    // One call, to translate: the model neither explains nor adds anything.
    assert.equal(model.requests.length, 1, question);
    assert.equal(events.find((e) => e.name === "calc").data.task, clean, question);
    assert.deepEqual(events.filter((e) => e.name === "translate").map((e) => e.data.state), ["start", "done"]);
    assert.equal(events.find((e) => e.name === "done").data.lead, "calc", question);
  }
});

test("a rewrite with a changed number is not computed", async (t) => {
  const sum = await setUp(t, "2 kauliukai suma daugiau nei 8");
  const refused = await ask(sum.url, DICE);
  assert.match(refused.text, /neskaičiuoju ir nespėlioju/);
  assert.match(refused.text, /perrašymas atmestas: dingo arba pasikeitė klausimo skaičius/);
  assert.doesNotMatch(refused.text, /suprato taip|%\*\*/);
  assert.equal(sum.chats().length, 0);

  // A message that did not plainly look like a calculation stays an ordinary message.
  for (const [question, line] of [[TICKETS, "24 / 3"], [PRICE, "80 - 20%"]]) {
    const chat = await setUp(t, line);
    const answered = await ask(chat.url, question);
    assert.ok(answered.text.startsWith(CHAT), answered.text);
    assert.doesNotMatch(answered.text, /suprato taip|\b(?:8|64)\b/);
    assert.equal(chat.translations().length, 1);
    assert.equal(chat.chats().length, 1);
  }
});

test("NEŽINAU leaves things as they were", async (t) => {
  for (const reply of ["NEŽINAU", "nežinau.", "  Nezinau, per mažai duomenų", ""]) {
    const { url, chats } = await setUp(t, reply);
    const refused = await ask(url, DICE);
    assert.match(refused.text, /neskaičiuoju ir nespėlioju/, reply);
    assert.match(refused.text, /perrašyti nemokėjo/, reply);
    assert.equal(chats().length, 0);
    assert.ok((await ask(url, TICKETS)).text.startsWith(CHAT), reply);
  }
});

test("a model that does not answer is not waited for", async (t) => {
  const { url } = await setUp(t, null, { translateTimeoutMs: 300 });
  const started = Date.now();
  const refused = await ask(url, DICE);
  assert.match(refused.text, /neskaičiuoju ir nespėlioju/);
  assert.match(refused.text, /neatsakė laiku|nepasiek|nutrauk/);
  assert.ok((await ask(url, TICKETS)).text.startsWith(CHAT));
  assert.ok(Date.now() - started < 15000);
});

test("a model that calculates by itself is not believed", async (t) => {
  for (const reply of ["2 kauliukai suma daugiau nei 9 = 16,667 %", "16,667 %", "6/36", "Atsakymas yra 6 iš 36.", "2 kauliukai suma daugiau nei 9\nAtsakymas: 6/36"]) {
    const { url } = await setUp(t, reply);
    const { text } = await ask(url, DICE);
    assert.match(text, /neskaičiuoju ir nespėlioju/, reply);
    assert.match(text, /perrašymas atmestas/, reply);
    assert.doesNotMatch(text, /suprato taip/, reply);
  }
});

test("without a model the chat answers as before", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  const { text, events } = await ask(url, DICE);
  assert.match(text, /neskaičiuoju ir nespėlioju/);
  assert.doesNotMatch(text, /modeli/i);
  assert.equal(events.some((e) => e.name === "translate"), false);
});

test("the model is not asked about what the calculator understood or asked back", async (t) => {
  const { url, translations } = await setUp(t, "1 + 1");
  for (const message of [
    "prekė 80 eur su 25% nuolaida, kiek mokėsiu", // understood
    "3 prekės su 20% nuolaida, kiek mokėsiu", // the count or the price?
    "su 5 kortom ne vienas tūzas, kokia tikimybė", // none, or more than one?
    "kiek bus 2 val atėmus 30", // which units?
    "kiek bus 1.500 + 2", // a thousand and a half, or one and a half?
    "kiek bus šaknis iš 16 + 9", // the root of what?
    "kainavo 80 eur, atpigo 25%, kiek kainavo", // the price before
    "kiek bus 80 eur be PVM",
    "Jonas neatidavė 12 iš 50 obuolių, kiek liko", // a negation
    "kokia tikimybė gauti flush", // how many cards?
  ]) await ask(url, message);
  assert.deepEqual(translations().map((r) => r.messages[1].content), []);
});

test("ordinary messages are not sent to be translated", () => {
  for (const message of ["Kaip tau sekasi?", "Pasiūlyk 3 knygas apie tikimybių teoriją", "Kokia kortų kaladė geriausia 2 žaidėjams?", "Parašyk eilėraštį apie 3 kates", "Man 25 metai ir noriu keisti darbą", "Kiek kainuoja duona?", "Kas laimėjo 2018 m. čempionatą?", "Kiek vienas žmogus gali nuveikti?"]) {
    assert.equal(worthTranslating(message), false, message);
  }
});

// ---------- the checks themselves ----------

test("a line that keeps the question's numbers is accepted", () => {
  for (const [question, line] of [
    ["kiek liks iš 100 eurų išleidus trečdalį", "100 - 100 / 3"],
    ["kiek pinigų yra 12 eurų centais", "12 * 100"],
    ["kiek dienų yra 5 savaitėse", "5 * 7"],
    ["kiek procentų sudaro trisdešimt iš 120", "30 iš 120 kiek procentų"],
    ["kiek bus 25 procentų nuo 80", "25% nuo 80"],
    ["kiek bus 2,50 ir dar 1,5", "2,5 + 1,5"],
    ["kiek bus 3 tūkstančiai padalinus į 4 dalis", "3000 / 4"],
    ["kiek bus pridėjus prie 10 000 dar 5", "10000 + 5"],
    ["traukiu penkias kortas, kokia tikimybė, kad bus bent du tūzai", "su 5 kortom bent 2 tūzai"],
  ]) assert.deepEqual(readTranslation(question, line), { line }, `${question} → ${line}`);
});

test("a line that lost, changed or added something is rejected", () => {
  for (const [question, line] of [
    // numbers
    ["kiek liks iš 50 atidavus 12", "50 - 21"],
    ["kiek liks iš 50 atidavus 12", "50 - 10 - 2"],
    ["kiek liks iš 50 atidavus 12 ir 12", "50 - 12"],
    ["kiek liks iš 50 atidavus 12", "50 - 12 - 1"],
    ["kiek liks iš 50 atidavus 12", "50 - 12 + 100"],
    ["kiek bus 2,5 karto po 4", "25 * 4"],
    ["kiek bus 3 tūkstančiai ir 5", "3 + 5"],
    ["kiek laipsnių bus nuo -5 pakilus 3", "5 + 3"],
    ["kiek bus du plius trys", "2 + 4"],
    // percentages
    ["kiek bus 80 nuėmus 25%", "80 - 25"],
    ["kiek bus 80 nuėmus 25", "80 - 25%"],
    // the sum turned around
    ["kiek mokėsiu už 80 eur prekę su 25% nuolaida", "80 + 25%"],
    ["kiek mokėsiu už 80 eur prekę su 25% nuolaida", "25% nuo 80"],
    ["kiek kainuos 80 eur prekė pabrangusi 25%", "80 - 25%"],
    ["Jonas turėjo 50 ir 12 atidavė, kiek liko", "50 + 12"],
    ["už 3 bilietus sumokėta 21, kiek kainuoja vienas", "21 * 3"],
    // what is counted, and how it is compared
    ["metant 2 kauliukus kokia tikimybė, kad suma daugiau nei 9", "2 kauliukai suma bent 9"],
    ["metant 2 kauliukus kokia tikimybė, kad suma daugiau nei 9", "2 monetos daugiau nei 9 herbai"],
    ["traukiu 5 kortas, kokia tikimybė gauti bent 2 tūzus", "su 5 kortom tiksliai 2 tūzai"],
    ["traukiu 5 kortas, kokia tikimybė gauti bent 2 tūzus", "su 5 kortom bent 2 karaliai"],
    ["metant 3 monetas, kokia tikimybė gauti bent 2 herbus", "3 monetos bent 2 skaičiai"],
    // no sum at all
    ["kiek kainuoja 15 telefonas", "15"],
  ]) assert.ok(readTranslation(question, line).rejected, `${question} → ${line}: ${JSON.stringify(readTranslation(question, line))}`);
});

test("a line that is not a line for the calculator is rejected", () => {
  for (const line of ["<img src=x onerror=1> 80 - 25", "80 - 25 [paspausk](http://pvz.lt)", "80 - 25\n- ir dar", `80 - 25 ${"+ 0 ".repeat(80)}`]) {
    assert.ok(readTranslation("kiek bus 80 atėmus 25", line).rejected, line);
  }
});

// ---------- what a second reader found ----------

const PHONE = "Kiek kainuoja iPhone 15?";
const rejected = (question, line, why) => {
  const read = readTranslation(question, line);
  assert.ok(read.rejected, `${question} → ${line}: ${JSON.stringify(read)}`);
  if (why) assert.match(read.rejected, why, `${question} → ${line}`);
};
const accepted = (question, line, read = line) => assert.deepEqual(readTranslation(question, line), { line: read }, `${question} → ${line}`);

test("a list mark or a stray sign is not part of the sum", () => {
  for (const line of ["- 80 - 25%", "• 80 - 25%", "+ 80 - 25%", "80 - - 25%"]) rejected(PRICE, line);
  accepted("kiek bus nuo -5 atėmus dar -3", "-5 - (-3)");
});

test("a constant only changes a unit the question names, the right way and once", () => {
  const minutes = "kiek minučių yra 3 valandose";
  accepted(minutes, "3 * 60");
  for (const line of ["3 / 60", "3 * 100", "3 * 60 * 60", "3 * 24", "3 + 60", "3"]) rejected(minutes, line);
  accepted("kiek valandų yra 180 minučių", "180 / 60");
  rejected("kiek valandų yra 180 minučių", "180 * 60", /vienetai/);
  rejected("kiek kainuos 3 prekės po 5 eurus", "3 * 5 * 100 * 100", /naujas skaičius/);
  rejected(PHONE, "15 * 100", /naujas skaičius/);
  rejected("Kiek metų truko 2 pasaulinis karas?", "2 * 7");
  rejected("kiek bus 5 m plius 30 cm", "5 + 30", /vienetai/);
  accepted("kiek procentų sudaro 30 iš 120", "30 / 120 * 100");
  accepted("kiek centų sudaro 12 eurų", "12 * 100");
});

test("a half, a product or a bare hundredth is not lost or slipped in", () => {
  assert.equal(worthTranslating("kiek yra 3 ir pusė karto po 4"), false);
  assert.equal(worthTranslating("kiek bus pusantro karto po 12"), false);
  rejected("kiek bus pusė iš 300 ir dar 10", "300 + 10", /pusė/);
  accepted("kiek bus pusė iš 300 ir dar 10", "300 / 2 + 10");
  rejected("metu 2 kauliukus, kiek šansų, kad akių sandauga bus 12", "2 kauliukai suma 12", /kas skaičiuojama/);
  rejected("kiek bus 80 nuėmus 25%", "80 - 25 / 100", /procentai/);
  accepted("kiek bus 25% nuo 80 eurų", "80 * 25 / 100");
});

test("the words that say which way the sum goes are heeded", () => {
  rejected(TICKETS, "3 / 21");
  rejected("kiek liks iš 50 atidavus 12", "12 - 50");
  rejected("turėjo 50 obuolių ir dar 12 gavo, kiek dabar yra", "50 - 12");
  rejected("kiek sutaupysiu perkant už 80 eurų su 25% nuolaida", "80 - 25%");
  rejected("kiek bus 3 kartus daugiau nei 12", "12 + 3");
  rejected("kiek bus tris kartus mažiau nei 12", "12 - 3");
  assert.equal(worthTranslating("kiek mokėsiu už 3 prekes po 80, jei nuolaida 25% tik vienai"), false);
});

test("right rewrites are not thrown out", () => {
  accepted("pardavėjas pardavė 5 knygas po 8, kiek gavo pinigų", "5 * 8");
  accepted("suvalgiau 2 obuolius ir 3 kriaušes, kiek iš viso", "2 + 3");
  accepted("po to kai atidavė 12, liko 38, kiek turėjo", "38 + 12");
  accepted("kaina pakilo nuo 60 iki 80, kiek pabrango", "80 - 60");
  accepted("kiek bus 3 ant 5", "3 x 5", "3 * 5");
  accepted("kiek bus 3 kart 5", "3 · 5", "3 * 5");
  accepted("kiek bus 80 nuėmus 25%", "80 – 25%", "80 - 25%");
  accepted("kiek mokėsiu už 80 eurų prekę su 25% nuolaida", "<think>80 minus ketvirtis</think>\n80 - 25%", "80 - 25%");
  accepted("metant 2 kauliukus, kokia tikimybė, kad suma viršys 9", "2 kauliukai suma daugiau nei 9");
  accepted("metant 2 kubelius, kokia tikimybė, kad suma viršys 9", "2 kauliukai suma daugiau nei 9");
  accepted("traukiu 5 kortas, kokia tikimybė gauti 2 arba daugiau tūzų", "su 5 kortom bent 2 tūzai");
});

test("only messages a sum can be made of are sent, unasked", () => {
  const chat = (message) => worthTranslating(message, { calculation: false });
  for (const message of [PHONE, "Kiek kalorijų turi 2 kiaušiniai?", "Kiek gyventojų buvo Lietuvoje 2024 metais?", "o jei būtų 30%, kiek tada?", "kiek tau metų, 5?"]) assert.equal(chat(message), false, message);
  for (const message of [TICKETS, PRICE, "kiek minučių yra 3 valandose", "neseniai pirkau 3 bilietus už 21 eurą, kiek kainuoja vienas"]) assert.equal(chat(message), true, message);
  assert.equal(worthTranslating(`kiek bus 2 ir 3 ${"labai ".repeat(60)}`), false);
  assert.equal(worthTranslating("kiek bus 2 ir 3\n\nir dar"), false);
  assert.equal(worthTranslating("kiek bus 100 eurų ir 21 PVM"), false);
  assert.equal(worthTranslating("kiek palūkanų nuo 100 eurų per 2 metus"), false);
});

// Each of these lines has one thing wrong with it, so that taking any one check
// away lets it through.
test("every check refuses something the others would let pass", () => {
  rejected(PRICE, "80 -\n25%", /ne viena eilute/);
  rejected(PRICE, "80 - 25% =", /pats/);
  rejected(PRICE, `80 -${" ".repeat(220)}25%`, /ne skaičiuotuvo/);
  rejected(PRICE, "80 - 25", /procentai/);
  rejected("kiek liks iš 50 atidavus 12", "50 - 12 - 12%", /naujas procentas/);
  rejected("metant 3 monetas, kokia tikimybė gauti bent 2 skaičius", "3 monetos bent 2", /kas skaičiuojama/);
  accepted(TICKETS, "21 / 3 * 1");
});

test("a reply cut short is not computed, and the model is given little room", async (t) => {
  const cut = await startModel(t, "2 kauliukai suma daugiau nei 9", { done_reason: "length" });
  const url = await startApp(t, { OLLAMA_URL: cut.url }, { offline: true });
  const { text, events } = await ask(url, DICE);
  assert.match(text, /atsakymas nutrūko/);
  assert.doesNotMatch(text, /suprato taip/);
  assert.equal(cut.requests[0].options.num_predict, 400);
  const cost = events.find((e) => e.name === "cost").data;
  assert.equal(cost.byModel?.[0]?.calls ?? cost.models?.[0]?.calls, 1, JSON.stringify(cost));
  assert.equal(cost.usd ?? cost.totalUsd, 0);
});

test("a reader who leaves stops the model", async (t) => {
  let closed;
  const gone = new Promise((resolve) => (closed = resolve));
  const model = await startModel(t, (request, res) => (res.on("close", closed), null));
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const leave = new AbortController();
  const sent = fetch(`${url}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json", "X-Trijule": "1" }, body: JSON.stringify({ mode: "chat", messages: [{ role: "user", content: DICE }] }), signal: leave.signal }).then((r) => r.text()).catch(() => "");
  while (!model.requests.length) await new Promise((resolve) => setTimeout(resolve, 20));
  leave.abort();
  await Promise.race([gone, new Promise((_, reject) => setTimeout(() => reject(new Error("the model was left running")), 5000).unref())]);
  await sent;
});

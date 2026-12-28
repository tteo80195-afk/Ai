// What an independent review of the calculator found, each kept as a test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answerQuestion, cleanQuestion } from "../src/calc/answer.js";
import { calculate, isCalculation, isSurelyCalculation, readExplanation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { renderMarkdown } from "../public/markdown.js";
import { post, readEvents, startApp } from "./helpers/app.js";
import { ask, startModel } from "./helpers/local-model.js";

const SK = createEngine();
const TASK = "su 15 kortų kas rečiau full house 4+3 ar flush 8";
const SOURCE = `${TASK}\n${answerQuestion(SK, TASK).summary}`;

// ---------- the local model's explanation ----------

test("a figure the calculator never gave cannot be slipped into an explanation", () => {
  for (const reply of [
    "Tikimybė yra\n99.\nprocentų.",
    "Tikimybė:\n7. procentai",
    "```\n57.  % ...\n```",
    "Tikimybė ９９,９ ％",
    "Tikimybė 𝟗𝟗 %",
    "Tikimybė ½",
    "Tikimybė 15％",
    "Tikimybė 15 ‰",
    "Tai 3**8** kartų.",
    "Tai `1``100``1`",
    "8\u200B8\u200B8 rankos",
    "8\u034F8 rankos",
    "8\u2009888 rankos",
    "Tikimybė 15 **%**",
    "Tikimybė 8 `%`",
    "Tai 15*8*4",
    "Tai 15!/(8!*4!)",
    "Tai 15 x 8",
    "Tai 8/15",
    "Tai 15^8",
    "Tikimybė 4 `+` 4",
  ]) {
    assert.ok(readExplanation(reply, SOURCE).hidden, JSON.stringify(reply));
  }
});

test("an explanation is shown as the plain text that was checked", () => {
  const reply = "## Skaičiuotuvo patikslinimas\n\n**Flush 8** rečiau.\n\n---\n\n1. Imama 15 kortų.\n2. Reikia _8_ vienos rūšies.\n- Full house 4+3 dažniau: [plačiau](http://a.lt/x) 2,3215 %\n> 1,9904 % rečiau";
  const { text, hidden } = readExplanation(reply, SOURCE);
  assert.equal(hidden, undefined);
  assert.equal(text, "Skaičiuotuvo patikslinimas\n\nFlush 8 rečiau.\n\n\n\n• Imama 15 kortų.\n• Reikia 8 vienos rūšies.\n• Full house 4+3 dažniau: plačiau 2,3215 %\n1,9904 % rečiau");
  // Nothing is left for the chat to draw as a heading, a link, a rule or code.
  assert.doesNotMatch(renderMarkdown(text), /<(h\d|strong|em|a|hr|code|ol|table|blockquote)\b/);
});

// ---------- links in any model's answer ----------

test("an address cannot add attributes of its own to a link", () => {
  for (const source of [
    "http://x[t](http://a.lt/onmouseover=alert(1)//)",
    "http://x`onfocus=alert(1)//`",
    "[a](http://x[t](http://a.lt/autofocus)",
    "http://x[[1]](http://a.lt/style=color:red//)",
  ]) {
    const html = renderMarkdown(source);
    // Every tag is complete before the next one starts, and carries only ours.
    assert.doesNotMatch(html, /<[^>]*</, source);
    for (const [, attributes] of html.matchAll(/<a ([^>]*)>/g)) {
      assert.match(attributes, /^(class="cite" )?href="[^"]*"( title="[^"]*")? target="_blank" rel="noopener noreferrer"$/, source);
    }
  }
});

test("a link shows the server it really leads to", () => {
  const host = (source) => /<span class="host"> \(([^)]*)\)/.exec(renderMarkdown(source))?.[1];
  assert.equal(host("[banko.lt](https://banko.lt:443@evil.example/login)"), "evil.example");
  assert.equal(host("https://banko.lt@evil.example/login"), "evil.example");
  assert.equal(host("[banko.lt](https://o.lt/x)"), "o.lt");
  assert.equal(host("[banko.lt](https://banko.lt.evil.example/)"), "banko.lt.evil.example");
  assert.equal(host("[evil.example.lt](https://example.lt/)"), "example.lt");
  // Nothing to add where the text already says it.
  assert.equal(host("[lrt.lt naujienos](https://www.lrt.lt/n)"), undefined);
  assert.equal(host("[www.lrt.lt](https://lrt.lt/n)"), undefined);
  assert.equal(host("[Žr. lrt.lt.](https://lrt.lt:443/n)"), undefined);
  assert.equal(host("Žr. https://www.lrt.lt/n."), undefined);
});

// ---------- questions that were answered, and wrongly ----------

const reply = (question) => {
  const got = answerQuestion(SK, question);
  if (!got.understood) return { refused: got.reason };
  const lines = got.text.replace(/\*\*/g, "").replace(/[\u00a0\u2009\u202f]/g, " ").split("\n");
  return { first: lines[0], text: got.text.replace(/[\u00a0\u2009\u202f]/g, " ") };
};
// Each pair is a question and the first line it must be answered with.
const answers = (pairs) => {
  for (const [question, first] of pairs) assert.equal(reply(question).first ?? `refused: ${reply(question).refused}`, first, question);
};
const refuses = (questions) => {
  for (const question of questions) {
    const got = reply(question);
    assert.ok(got.refused, `${question} → ${got.first}`);
  }
};

test("millions and thousands are multiplied, never dropped", () => {
  answers([
    ["kiek yra 15% nuo 2 mln", "300 000"],
    ["10% nuo 2 milijonų", "200 000"],
    ["15% nuo 3 tūkstančių", "450"],
    ["kiek yra 21% PVM nuo 150 tūkst. eurų", "31 500"],
    ["atimk 10% iš 5 tūkst", "4 500"],
    ["kiek yra 15% nuo 2,5 tūkst eurų", "375"],
  ]);
  refuses(["10% nuo 5 tūkst. eurų plius 100", "loterija 6 iš 49, 2 tūkst. bilietų", "su 5 kortom flush bent kartą per 1000 kartų"]);
});

test("a percentage is taken the way the words say, or asked about", () => {
  answers([
    ["atimk 20% iš 150", "120"],
    ["20 procentų iš 150 atimti", "120"],
    ["iš 150 atimk 20%", "120"],
    ["21% PVM nuo 150", "31,5"],
    ["100 plius 21% PVM", "121"],
    ["15% nuo 200", "30"],
  ]);
  refuses([
    "121 minus 21% PVM", "121 eurai, atimk PVM 21%", "Atimk 21% PVM iš 121", "100 eurų nuolaida 10% nuo PVM kainos",
    "100 eurų su PVM 21%, kiek yra PVM", "15% nuo 200 ir pridėk PVM", "kiek yra 200 plius 21% PVM minus nuolaida",
    "Atimk 15% nuo 200", "15% nuo minus 200", "x + 10% = 110", "x+20%=120",
  ]);
});

test("an equation is the one that was written", () => {
  for (const [question, solution] of [["rask x: 2x = 10", "x = 5"], ["išspręsk x: 2x + 5 = 11", "x = 3"], ["rask x: 5x - 3 = 2x + 9", "x = 4"], ["rask x 2x = 10", "x = 5"], ["išspręsk x - 5 = 0", "x = 5"]]) {
    assert.equal(reply(question).first, solution, question);
  }
  refuses(["7 x 8 = 54", "2 x 2 = 4", "2x3 = 6", "3 x 4 = 12", "x2 - 5x + 6 = 0", "x1 + x2 = 10, x1 - x2 = 2"]);
});

test("no condition on a dice throw is dropped", () => {
  refuses([
    "3 kauliukai, šešetas ir penketas", "2 kauliukai, šešetas ir vienetas", "3 kauliukai, nei vieneto nei šešeto",
    "3 kauliukai, daugiau šešetų nei vienetų", "3 kauliukai, du vienetai ir šešetas", "3 kauliukai, visi vienodi šešetai",
    "4 kauliukai, 3 vienodi šešetai", "3 kauliukai suma bent 10 ir visi vienodi", "2 kauliukai, suma 8 ir vienodi",
    "3 kauliukai suma 10 ir šešetas", "3 kauliukai, bent šešetas ir nė vieno vieneto",
    "metam 2 kauliukus 10 kartų", "2 kauliukai metami 12 kartų, kokia tikimybė", "3 kauliukai, 15 metimų",
  ]);
  for (const question of ["3 kauliukai, suma didesnė arba lygi 10", "3 kauliukai suma lygi arba didesnė už 10", "3 kauliukai suma => 10", "3 kauliukai suma 10+"]) {
    assert.equal(reply(question).first, "62,5 %", question);
  }
  assert.equal(reply("3 kauliukai, suma mažesnė arba lygi 10").first, "50 %");
});

test("trials, named cards, words and primes are read as asked or refused", () => {
  assert.equal(reply("10 bandymų, tikimybė 1 iš 6").first, "83,849 %");
  answers([["kiek daliklių turi 12", "Daliklių: 6"], ["žodžio LABAS raidžių kėliniai", "60"], ["kiek skirtingų žodžių iš raidžių AABB perstatymai", "6"]]);
  assert.match(reply("su 5 kortom tikimybė gauti 0 tūzų").first, /^Tiksliai 0 tūzų: 65,884 %/);
  assert.match(reply("su 5 kortom iš 48 kortų flush").text, /iš 48 kortų kaladės; flush 5/);
  assert.match(reply("su 5 kortom tikimybė gauti lygiai vieną porą").text, /Trys ar keturios vienodos kortos laikomos viena pora/);
  refuses([
    "2 monetas metu 10 kartų", "su 5 kortom tikimybė gauti tūzų porą", "su 5 kortom tikimybė gauti širdžių flush",
    "su 5 kortom tikimybė gauti karališką flush", "su 5 kortom tikimybė gauti pikų tūzą", "su 5 kortom porą iš tūzų",
    "pirminiai skaičiai iki 100", "kiek pirminių skaičių iki 100",
    "loterija kas geriau 6 iš 49 ar 5 iš 36", "loterija 6 iš 49, atspėti 3 iš 6",
    "2026-12-24 - 2026-12-01", "Kiek bus 1:30 + 2:45?",
  ]);
});

test("the maths behind the words is not guessed either", () => {
  answers([
    ["5 raidžių perstatymai", "120"],
    ["8 žodžių perstatymai", "40 320"],
    ["perstatymai: a, a, b, b", "6"],
    ["kėliniai iš A, A, B", "3"],
    ["pirminiai dauginamieji 360", "360 = 2³ · 3² · 5"],
    ["ar 97 pirminis skaičius", "97 yra pirminis"], ["ar -7 pirminis", "Ne – −7 nėra pirminis skaičius"],
    ["kiek procentų padidėjo nuo 80 iki 100", "+25 %"],
    ["palūkanos 1000 eurų 5% 2 metai", "1 102,50"],
    ["sin(30 laipsnių)", "≈ 0,5"],
    ["floor(√2*10)", "14"],
  ]);
  assert.match(reply("e^100 + 1").first, /^≈ 2,688117141816/);
  // „5 herbai“ without „bent“ or „tiksliai“ is answered one way and shows the other
  assert.match(reply("kokia tikimybė kad iš 10 metimų monetos 5 herbai").text, /„tiksliai 5“: 24,609/);
  assert.match(reply("3 kauliukai, 2 šešetai").text, /„tiksliai 2“/);
  refuses([
    // numbers and words that were read as something else
    "kėliniai dvidešimt du", "dvidešimt viena moneta, bent herbas", "kiek yra šimtas plius du", "0,(3)", "max(2,5)", "min(0,5)", "1.000 + 2", "12,5% nuo 1.000",
    "2,5 kauliukai suma 7", "deriniai iš 10,5 po 3", "3 kauliukai suma -5", "kėliniai -5", "10 monetų, bent 2,5 herbo", "1 kauliukas, šešetas arba daugiau",
    "15% nuo 1/3", "kėliniai iš A, B, C, D po 2", "kėliniai žodžio MAMA raidžių po 2", "kiek eurų padidėjo kaina nuo 80 iki 100?", "palūkanos -1000 eurų 5% 2 metai",
    "koks yra 100 pirminis skaičius?", "pirminis skaičius po 100", "10 pirminių skaičių",
    // results 60 digits cannot stand behind
    "floor(sqrt(5)^2)", "floor(log(8)/log(2))", "ceil(100*sin(30°))", "√5*√5 mod 5", "10^60+√2=10^60", "x + √2 + 10^60 = 10^60",
    "x^2 - 10^26x + 1 = 0", "√2+10^60-10^60", "sin(10^-100)/10^-100", "ln(1+10^-100)",
    // a composite that passes every Miller–Rabin base in use
    "ar 3317044064679887385961981 pirminis",
  ]);
});

// ---------- which messages the calculator may take ----------

const TALK = [
  "Pasiūlyk 3 knygas apie tikimybių teoriją",
  "Padėk parašyti laišką dėl 20% nuolaidos",
  "Susitikimas 14:00 - 15:30, parašyk priminimą",
  "Pamečiau banko kortą prieš 2 dienas, ką daryti?",
  "Kaip padidinti Windows 11 šrifto dydį iki 125%?",
  "Kaip žaisti pokerį? Paaiškink 5 žingsniais",
  "Turiu 2 vaikus, 5 ir 8 metų. Kiek kartu galėtume nuveikti savaitgalį?",
  "Kompiuteris nemato SD kortos 64 GB",
  "Kodėl neveikia?\nif (a == 1) { return b; }",
  "Kokia kortų kaladė geriausia 2 žaidėjams?",
  "Kokios 3 pagrindinės loterijos Lietuvoje?",
  "Paaiškink, kas yra loterija ir kodėl 90% žmonių pralaimi",
];

test("talk that only looks like a task goes on to the local model, marked as unchecked", () => {
  for (const message of TALK) {
    assert.ok(!(isCalculation(message) && isSurelyCalculation(message)), message);
    if (isCalculation(message)) assert.ok(reply(message).refused, `the calculator answered: ${message}`);
  }
  for (const task of ["dbd 48 180", "kokia tikimybė negauti nei vieno tūzo su 15 kortų", "10 monetų, 7 ar daugiau herbų", "kiek bus 100 padalinta iš 4?", "1/2 + 1/3"]) {
    assert.ok(isCalculation(task) && isSurelyCalculation(task), task);
  }
});

test("short ways of asking for a sum reach the calculator", () => {
  for (const [question, first] of [["15% iš 80 eurų", "12"], ["2 kart 2", "4"], ["12 mod 5", "2"], ["x² = 9", "x₁ = −3"], ["derinys 5 iš 36", "376 992"], ["2 pakelti 10", "1 024"], ["2 pakelti 10 laipsniu", "1 024"], ["5 kvadratu", "25"]]) {
    assert.ok(isCalculation(question), question);
    assert.equal(reply(question).first, first, question);
  }
});

test("offline chat: unrecognised talk is answered by the model and says it was not checked", async (t) => {
  const model = await startModel(t, "Štai trys knygos.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const { text, events } = await ask(url, TALK[0]);
  assert.match(text, /^Štai trys knygos\./);
  assert.match(text, /Skaičiuotuvas šio klausimo neatpažino.*niekas netikrino/s);
  assert.equal(model.requests.length, 1);
  assert.ok(!events.some((event) => event.name === "calc"));
  // The same message with no model at all is still refused plainly.
  const alone = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  assert.match((await ask(alone, TALK[0])).text, /nesupratau, todėl neskaičiuoju/);
});

test("offline chat: the calculator link carries the question it answered", async (t) => {
  const url = await startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });
  const { events } = await ask(url, "sveiki! dbd 48 ir 180, ačiū");
  assert.equal(events.find((event) => event.name === "calc").data.task, "dbd 48 ir 180");
});

test("offline chat: a follow-up gets the earlier answer without its steps, and its figures are marked", async (t) => {
  const model = await startModel(t, "Tikimybė yra 55 %.");
  const url = await startApp(t, { OLLAMA_URL: model.url }, { offline: true });
  const first = answerQuestion(SK, TASK).text;
  assert.match(first, /Kaip skaičiavau/);
  const events = await readEvents(await post(url, { mode: "chat", messages: [{ role: "user", content: TASK }, { role: "assistant", content: first }, { role: "user", content: "Paaiškink paprasčiau, kaip tai gavai?" }] }));
  const text = events.filter((event) => event.name === "final_delta").map((event) => event.data.text).join("");
  assert.match(text, /55 %.*skaičiuotuvas netikrino/s);
  const sent = model.requests[0].messages.map((message) => message.content).join("\n");
  assert.match(sent, /Rečiau – Flush 8/);
  assert.doesNotMatch(sent, /Kaip skaičiavau/);
});

// Seen in a browser at 320–1280 px; no browser runs here, so only the rules are held.
test("narrow screens: the calculator's heading wraps and a table number is not broken", () => {
  const page = readFileSync(new URL("../src/calc/style.css", import.meta.url), "utf8");
  assert.match(page, /header\{[^}]*flex-wrap:wrap/);
  assert.match(page, /h1\{flex:none/);
  assert.match(readFileSync(new URL("../public/style.css", import.meta.url), "utf8"), /\.md th, \.md td \{[^}]*overflow-wrap: normal/);
});

// ---------- questions that hung the calculator or ate the memory ----------

const quickly = (ms, question, run = () => reply(question)) => {
  const started = performance.now();
  const got = run();
  assert.ok(performance.now() - started < ms, `${question.slice(0, 40)} took ${Math.round(performance.now() - started)} ms`);
  return got;
};

test("a size written in the question never becomes memory of that size", () => {
  for (const question of ["su 5 kortų 100000000 poros", "su 5 kortų 100000000 porų ir flush 5 kartu", "su 5 kortų negauti 100000000 poros", "su 5 kortų flush 100000000"]) {
    assert.ok(quickly(3000, question).text, question);
  }
});

test("cards, decks and jokers that cannot be counted in time are refused at once", () => {
  assert.match(quickly(3000, "su 60 kortų 8 kaladės 8 džokeriai 1 pora").refused, /variantų per daug/);
  assert.match(reply("su 30 kortų 8 kaladės 8 džokeriai 1 pora").first, /100 %/);
});

test("choosing all but a few, and roots repeated many times, are answered", () => {
  assert.equal(quickly(3000, "deriniai iš 40 po 38").first, "780");
  assert.equal(quickly(3000, "deriniai iš 1000 po 999").first, "1 000");
  assert.equal(quickly(5000, "(x-1)^30*(x-1)^20=0").first, "x = 1 (kartotinė, 50 k.)");
});

test("long runs of blanks and words are read in a time that does not explode", () => {
  for (const [name, long] of [["blanks", `kiek full house${" ".repeat(5000)}x`], ["greetings", `kiek ${"labas ".repeat(3000)}x`], ["lines", `kiek${"\n".repeat(5000)}x`]]) {
    quickly(3000, name, () => SK.normalise(cleanQuestion(long)));
  }
  assert.equal(cleanQuestion("labas, žodžio LABAS raidžių kėliniai, ačiū"), "žodžio LABAS raidžių kėliniai");
});

test("a calculation that is stopped holds its place until its thread is gone", async () => {
  const threads = () => process.getActiveResourcesInfo().filter((kind) => kind === "MessagePort").length;
  const before = threads();
  const stopped = await calculate("su 60 kortų 8 kaladės 8 džokeriai 1 pora", { timeoutMs: 300 });
  assert.equal(stopped.understood, false);
  assert.equal(threads(), before);
  const controller = new AbortController();
  controller.abort();
  assert.equal((await calculate("2+2", { signal: controller.signal })).reason, "Sustabdyta.");
});

// ---------- a number belongs to the combination it was written with ----------

test("a number before the next combination is that combination's", () => {
  answers([
    ["su 5 kortom kas dažniau flush ar 2 tūzai", "Dažniau – 2 tūzai: 4,1684 % (Flush 5: 0,19808 %)."],
    ["su 7 kortom kas rečiau flush ar 2 poros", "Rečiau – Flush 5: 3,0566 % (2 poros: 26,639 %)."],
    ["su 7 kortom kas rečiau straight ar 3 vienodos", "Rečiau – Straight 5: 4,8244 % (3 vienodos: 7,6896 %)."],
    ["su 7 kortom kas dažniau: tūzas ar 3 vienodos", "Dažniau – 1 tūzas: 44,964 % (3 vienodos: 7,6896 %)."],
    ["su 15 kortų kas rečiau: širdys ar 8 bugnai", "Rečiau – 8 būgnai: 0,4976 % (1 širdis: 99,439 %)."],
    ["su 7 kortom straight flush ar 4 vienodos, kas rečiau", "Rečiau – Straight flush 5: 0,031083 % (4 vienodos: 0,16807 %)."],
  ]);
  assert.match(reply("su 7 kortom flush ir 2 tūzai kartu").first, /flush 5 ir 2 tūzai\): 0,17849 %/);
  assert.match(reply("su 5 kortom kas dažniau: 2 tūzai ar 2 karaliai ar 4 vienodos").first, /^Dažniau – 2 karaliai ir 2 tūzai \(vienodai\): 4,1684 %/);
});

test("card questions that would be read as another are refused", () => {
  refuses([
    "kokia tikimybė gauti porą per 10 kartų su 5 kortom", "su 5 kortom kiek kartų iš 1000 gausiu porą", "kokia tikimybė du kartus iš eilės gauti porą su 5 kortom",
    "su 5 kortom kas dažniau: karalių trijulė ar flush", "su 5 kortom kas rečiau: 2 tūzai ir 2 karaliai ar flush", "su 5 kortom kas dažniau tūzų pora ar straight", "su 5 kortom 5 širdys iš eilės",
    "su 7 kortom kas dažniau tiksliai 1 tūzas ar bent 2 tūzai", "tiksliai full house 3+2 su 7 kortom", "su 15 kortų kas rečiau: flush 8 ir 4 tūzai ar straight 10",
    "flush su 7 kortom iš 2 kaladžių po 2 džokerius", "flush su 5 kortom su džokeriais", "su 5 kortom gauti porą ir džokerį", "su 15 kortų flush 8 džokeriai", "su 15 kortų flush 8 nebus džokerių",
    "su 5 kortom straight, tūzas tik žemas", "flush iš kaladės su 36 kortom", "su 10 kortų du flush", "su 10 kortų flush 5+5", "su 7 kortom full house 3+2+2", "4 širdys ar 3 pikai su 15 kortų",
  ]);
});

test("negations and comparisons on dice and coins are not turned round", () => {
  refuses([
    "su 4 kauliukais tikimybė kad iškris ne vienas šešetas", "metant monetą 10 kartų herbas iškris ne vieną kartą", "3 kauliukais tikimybė kad iškris nei šešetas, nei penketas",
    "3 kauliukai nei šešetų", "metant monetą 3 kartus nei herbo", "5 kauliukais ne daugiau kaip 2 vienodi", "5 kauliukai mažiau nei 3 vienodi", "3 kauliukai du vienodi šešetai",
    "tikimybė metant monetą 10 kartų herbas iškris 3 ar 4 kartus", "tikimybė metant monetą 10 kartų herbas iškris 3-5 kartus",
  ]);
  answers([
    ["5 kauliukai daugiau nei 3 vienodi", "2,0062 %"],
    ["3 kauliukai suma daugiau arba lygiai 10", "62,5 %"],
    ["3 kauliukai suma 10 arba didesnė", "62,5 %"],
    ["3 kauliukai suma > = 10", "62,5 %"],
    ["10 monetų daugiau arba lygiai 8 herbai", "5,4688 %"],
    ["10 bandymų tikimybė 30 % mažiau arba lygiai 3 sėkmės", "64,961 %"],
  ]);
});

test("percentages: the reading is shown, and a turned-round one refused", () => {
  for (const [question, understood] of [["20 % nuo 1,5 mln eurų", "20 % nuo 1 500 000"], ["150 eur plius 21% PVM", "150 + 21 %"], ["200 eur pabrango 10 %", "200 + 10 %"], ["kiek procentų padidėjo nuo 80 iki 100", "pokytis nuo 80 iki 100 procentais"]]) {
    assert.ok(reply(question).text.includes(`Supratau taip: \`Procentai: ${understood}\``), reply(question).text);
  }
  refuses(["iš 121 eur atimti 21 % PVM", "kaina su PVM 121 eur, PVM 21 %, kiek PVM", "atimti 20 % nuo 80", "sumažinti 80 iki 20 %", "80 padidinti iki 120 %", "kaina po 20 % nuolaidos 80 eur", "loterijoje 6 iš 49 kokia tikimybė atspėti 3 iš 6"]);
  assert.ok(isCalculation("200 eur pabrango 10 %"));
  assert.match(SK.solve("-2^2").steps[0].l.join("; "), /minusas prieš 4: −4/);
});

test("a small wrong figure, each sign of arithmetic and a figure found only in the steps are caught", () => {
  const full = answerQuestion(SK, TASK);
  const steps = full.text.slice(full.summary.length);
  const onlyInSteps = steps.replace(/[\u00a0\u2009\u202f ]/g, "").match(/\d{7,}/)[0];
  for (const reply of ["Reikia 7 vienos rūšies kortų.", "Reikia 2 kortų.", "Imame 15 × 8.", "Imame 15 · 8.", "Gauname 15 ÷ 8.", "∑ visų rankų.", `Tinkančių rankų yra ${onlyInSteps}.`]) {
    assert.ok(readExplanation(reply, SOURCE).hidden, reply);
  }
});

// ---------- second look: what the fixes themselves broke or left ----------

test("a suit, a rank or a number beside a combination is not split off into another condition", () => {
  refuses([
    "su 15 kortų flush 8 pikų", "su 15 kortų flush 8 širdžių", "su 10 kortų straight 7 tūzų", "su 10 kortų flush 8 porų", "su 15 kortų flush 8 vienodų",
    "kas rečiau flush 8 širdžių ar straight 8 su 15 kortų", "su 10 kortų širdžių spalvos flush", "su 10 kortų flush 5 iš tūzų",
  ]);
  assert.match(reply("su 7 kortom flush su džokeriu").first, /4,1624 %/);
  assert.match(reply("su 7 kortom flush 5 + 2 džokeriai").first, /5,4813 %/);
  assert.match(reply("7 kortų iš 36 kortų kaladės, straight 5, 2 damos").text, /straight 5; 2 damos/);
  assert.match(reply("iš 36 kortų kaladės su 6 kortom tikimybė poros").first, /82,336 %/);
  assert.match(reply("standartinė kaladė su 5 kortomis flush tikimybė").first, /0,19808 %/);
});

test("none is exactly none, and is not compared or joined", () => {
  refuses(["su 5 kortom kas dažniau 0 tūzų ar 1 tūzas", "su 5 kortom negauti 0 tūzų", "su 5 kortom 0 tūzų ir 0 karalių kartu"]);
  answers([["10 monetų, 0 herbų", "0,097656 %"], ["3 kauliukai, 0 šešetų", "57,87 %"]]);
});

test("repeated throws, „lygu“ without „ar“, a word that is a number of letters", () => {
  refuses(["3 kauliukai metami 2 kartus, koks šansas gauti šešetą", "kėliniai žodžio iš 5 raidžių"]);
  answers([["2 kauliukai, suma mažiau lygu 5", "27,778 %"], ["2 kauliukai, suma daugiau lygu 10", "16,667 %"]]);
});

test("a price that may be before or after a change is asked about", () => {
  refuses([
    "121 eurų su 21% PVM", "kaina su 21% PVM 121 euras", "80 eurų yra kaina po nuolaidos 20 %", "120 eurų po padidinimo 20%",
    "80 eurų po 25% nuolaidos", "21% PVM yra 21, kokia suma", "1:30 plius 2:45", "2026-1-5 - 2026-1-1", "apvalink 10/3",
  ]);
  answers([["kiek bus 100 po 10% pabrangimo", "110"], ["apvalink(10/3)", "3"]]);
  assert.match(reply("pokytis nuo 3 iki 4").first, /^≈ \+33,3333/);
});

test("the percentage rules leave other sums alone", () => {
  answers([
    ["kiek bus 100/8", "12,5"], ["apskaičiuok 1/2 + 1/3", "5/6"], ["kiek bus 2 + 3 / 4", "2,75"], ["10 minus 3 plius 2", "9"],
    ["kiek yra minus 5 plius 8", "3"], ["kiek yra 10 padalinti iš minus 2", "−5"],
  ]);
  assert.match(reply("išspręsk x/4 = 3/2").first, /x = 6/);
});

test("a dash after a word is punctuation, a minus against a number is still refused", () => {
  answers([
    ["loterija – 6 iš 49", "Pilnas laimėjimas: 1 iš 13 983 816"], ["3 kauliukai – 2 šešetai", "7,4074 %"], ["variacijos – 5 po 2", "20"],
    ["kėliniai – 5 elementų", "120"], ["10 monetų - 7 herbai", "17,188 %"], ["palūkanos - 1000 eurų 5% 10 metų", "1 628,89"],
    ["loterija 5 iš 50 ir 2 iš 12", "Pilnas laimėjimas: 1 iš 139 838 160"], ["5 kvadratu - 4", "21"],
  ]);
  assert.match(reply("išskaidyk - 360").first, /360 = 2³/);
  refuses(["kėliniai -5", "3 kauliukai, suma -5"]);
});

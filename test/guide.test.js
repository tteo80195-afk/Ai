// docs/PIRMAS-PALEIDIMAS.md is what a person follows to try Trijulė out, so
// what it says the program answers is asked of the program here. When the two
// part ways this fails, and the document does not go stale unnoticed.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MODES } from "../src/modes.js";
import { listGames } from "../src/games/index.js";
import { post, readEvents, startApp } from "./helpers/app.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (name) => readFileSync(`${ROOT}${name}`, "utf8").replace(/\r\n/g, "\n");
const GUIDE = read("docs/PIRMAS-PALEIDIMAS.md");

const REFUSAL = "Šios užduoties nesupratau, todėl neskaičiuoju ir nespėlioju.";
// A person compares what they see: no bold marks, and every space looks alike.
const seen = (text) => text.replace(/\*\*/g, "").replace(/[\u00a0\u2009\u202f]/g, " ").trim();
// The document with its line breaks undone, for looking up a sentence.
const flat = GUIDE.replace(/\s+/g, " ");

// The rows of the table between <!-- name ... --> and <!-- /name -->.
function table(name) {
  const block = new RegExp(`<!-- ${name}\\b[^>]*-->\\n([\\s\\S]*?)<!-- /${name} -->`).exec(GUIDE)?.[1];
  assert.ok(block, `the table "${name}" is missing from the guide`);
  return block
    .trim()
    .split("\n")
    .slice(2)
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

// The version without internet, on a computer with no local model.
const offline = (t) => startApp(t, { OLLAMA_URL: "http://127.0.0.1:9" }, { offline: true });

async function ask(url, content, mode = "chat") {
  const events = await readEvents(await post(url, { mode, messages: [{ role: "user", content }] }));
  return { events, text: events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join("") };
}

test("the guide's eight questions are answered as it says, with no model", async (t) => {
  const url = await offline(t);
  const rows = table("klausimai");
  assert.deepEqual(rows.map((row) => row[0]), ["1", "2", "3", "4", "5", "6", "7", "8"]);

  let asksBack = 0;
  for (const [number, typed, expected] of rows) {
    const question = /^`(.+)`$/.exec(typed)?.[1];
    assert.ok(question, `row ${number}: the question must be written as code`);
    const { text } = await ask(url, question);
    const lines = seen(text).split("\n");
    if (expected.startsWith("Neaišku")) {
      asksBack += 1;
      assert.equal(lines[0], REFUSAL, `${number}. ${question}`);
      assert.ok(lines.includes(seen(expected)), `${number}. ${question}:\n${text}`);
      assert.ok(flat.includes(`„${REFUSAL}“`), "the guide must quote what the refusal starts with");
    } else {
      assert.equal(lines[0], seen(expected), `${number}. ${question}`);
      assert.match(text, /Supratau taip/, `${number}. ${question}: the guide says the reading is shown`);
      if (/kort/.test(question)) assert.match(text, /Kaip skaičiavau/, `${number}. ${question}`);
    }
  }
  assert.equal(asksBack, 1, "one of the questions must be one the calculator asks back about");
});

test("outside the two tables the guide states no answers that nothing checks", () => {
  const rest = GUIDE.replace(/<!-- klausimai\b[\s\S]*?<!-- \/klausimai -->/, "");
  assert.notEqual(rest, GUIDE);
  assert.doesNotMatch(rest, /[%→]/);
});

test("the guide lists all the modes, and which of them there are without internet", async (t) => {
  const url = await offline(t);
  const config = await (await fetch(`${url}/api/config`)).json();
  const offered = config.modes.map((mode) => mode.label);
  const rows = table("rezimai");
  assert.deepEqual(
    rows.map(([label, hint, there]) => [label, hint, there]),
    Object.values(MODES).map((mode) => [mode.label, mode.hint, offered.includes(mode.label) ? "taip" : "ne"]),
  );
  assert.equal(rows.length, 5);
  assert.match(GUIDE, /## 5\. Penki režimai/);
  // "The calculator answers in any of them."
  for (const mode of config.modes) {
    const { text } = await ask(url, "dbd 48 ir 180", mode.id);
    assert.equal(seen(text).split("\n")[0], "12", mode.label);
  }
});

test("without a model another question gets the error the guide quotes", async (t) => {
  const url = await offline(t);
  const { events } = await ask(url, "Labas");
  const quoted = "vietinis modelis nepasiekiamas – ar paleista programa „Ollama“?";
  assert.ok(flat.includes(quoted));
  assert.ok(JSON.stringify(events).includes(quoted), JSON.stringify(events));
});

test("the games, files, buttons and links the guide names are there", () => {
  const games = listGames().map((game) => game.name);
  assert.equal(games.length, 5);
  assert.ok(flat.includes(`Penki žaidimai: ${games.join(", ")}.`), games.join(", "));

  for (const file of ["PALEISTI.bat", "PATIKRINTI-VISKA.bat", "SKAITYK-MANE.txt", "kita/paleisti.bat", "kita/paleisti-be-interneto.bat", "docs/GALUTINE.md"]) {
    assert.ok(existsSync(`${ROOT}${file}`), file);
  }
  // The download must name one branch, and the same one everywhere.
  assert.ok(GUIDE.includes("https://github.com/tteo80195-afk/Ai/archive/refs/heads/claude/galutine.zip"));
  assert.ok(GUIDE.includes("Ai-claude-galutine.zip"));

  const pages = {
    "Į pokalbį": ["public/zaidimai.html", "public/nustatymai.html"],
    "Skaičiuotuvas": ["public/pradzia.html", "public/app.js"],
    "Pokalbis": ["public/pradzia.html"],
    "Kurti": ["public/pradzia.html"],
    "Mano projektai": ["public/pradzia.html"],
    "Atsisiųsti žaidimą": ["public/zaidimai.html"],
    "Tikrinti": ["public/setup.js", "public/nustatymai.html"],
    "Išsami patikra": ["public/setup.js"],
    "Kopijuoti rezultatus": ["public/setup.js"],
    "Mažas matavimas": ["public/nustatymai.html"],
  };
  for (const [label, files] of Object.entries(pages)) {
    assert.ok(GUIDE.includes(`**${label}**`), `the guide no longer mentions ${label}`);
    for (const file of files) assert.ok(read(file).includes(label), `${file} has no "${label}"`);
  }
  // "Without a local model the workshop opens first."
  assert.ok(read("public/app.js").includes('window.location.replace("/zaidimai.html")'));
});

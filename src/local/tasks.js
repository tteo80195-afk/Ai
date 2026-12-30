// Eight things to ask „Kurti“ for, each with a check of what the result does
// in the browser. A file that merely exists passes nothing.
import assert from "node:assert/strict";

// The number as a whole: 15, 15.00 and 15,0, but not 150 or 0.15.
export const hasNumber = (text, number) => new RegExp(`(?<![\\d.,])${number}(?:[.,]0+)?(?![\\d]|[.,]\\d)`).test(text);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function button(page, name) {
  const named = page.getByRole("button", { name }).first();
  if (await named.count()) return named;
  const other = page.locator("[onclick], input[type=button], input[type=submit], a").filter({ hasText: name }).first();
  assert.ok(await other.count(), `nerasta mygtuko ${name.source}`);
  return other;
}
const press = async (page, name) => (await button(page, name)).click({ timeout: 5000 });

const fields = (page) => page.locator("input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=hidden]):not([readonly]):not([disabled]), textarea");
async function fill(page, values) {
  assert.ok((await fields(page).count()) >= values.length, "per mažai laukelių");
  for (const [at, value] of values.entries()) await fields(page).nth(at).fill(value, { timeout: 5000 });
}

// What the reader sees: the text, the messages that popped up, and results
// written into boxes that cannot be typed in.
async function seen(page, popups) {
  const text = await page.locator("body").innerText({ timeout: 5000 });
  const boxes = await page.locator("input[readonly], input[disabled], textarea[readonly], output").evaluateAll((all) => all.map((box) => box.value ?? box.textContent));
  return [text, ...boxes, ...popups].join("\n");
}

async function eventually(page, popups, holds, what) {
  let text = "";
  for (let at = 0; at < 30; at += 1) {
    text = await seen(page, popups);
    if (holds(text)) return text;
    await pause(100);
  }
  assert.fail(`${what}; matyti: ${text.replace(/\s+/g, " ").slice(0, 160)}`);
}

const calculation = (values, name, result) => async (page, popups) => {
  assert.equal(hasNumber(await seen(page, popups), result), false, `atsakymas ${result} rodomas dar nieko neįvedus`);
  await fill(page, values);
  await press(page, name);
  await eventually(page, popups, (text) => hasNumber(text, result), `nėra atsakymo ${result}`);
};

export const TASKS = [
  {
    title: "Skaitiklis",
    request: "Skaitiklis: didelis skaičius (pradžioje 0) ir mygtukai „Pridėti“ ir „Nunulinti“.",
    async check(page, popups) {
      for (let at = 0; at < 3; at += 1) await press(page, /pridėti|\+/i);
      await eventually(page, popups, (text) => hasNumber(text, 3), "po trijų paspaudimų nėra 3");
      await press(page, /nunulinti|iš naujo|reset/i);
      await eventually(page, popups, (text) => hasNumber(text, 0) && !hasNumber(text, 3), "„Nunulinti“ nesugrąžino 0");
    },
  },
  {
    title: "Užduočių sąrašas",
    request: "Užduočių sąrašas: laukelis užduočiai ir mygtukas „Pridėti“. Pridėta užduotis atsiranda sąraše.",
    async check(page, popups) {
      for (const job of ["nupirkti pieno", "išplauti indus"]) {
        await fill(page, [job]);
        await press(page, /pridėti/i);
      }
      await eventually(page, popups, (text) => text.includes("nupirkti pieno") && text.includes("išplauti indus"), "sąraše nėra abiejų užduočių");
    },
  },
  { title: "Dviejų skaičių suma", request: "Dviejų skaičių suma: du skaičių laukeliai ir mygtukas „Sudėti“, parodo sumą.", check: calculation(["17", "25"], /sudėti|skaičiuoti|suma/i, 42) },
  {
    title: "Raudonas fonas",
    request: "Puslapis su mygtuku „Paraudonink“: paspaudus viso puslapio fonas tampa raudonas.",
    async check(page) {
      const red = () =>
        page.evaluate(() =>
          [document.body, document.documentElement].some((element) => {
            const [r, g, b, a = 1] = (getComputedStyle(element).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
            return a > 0 && r > 150 && g < 100 && b < 100;
          }),
        );
      assert.equal(await red(), false, "fonas raudonas dar nepaspaudus");
      await press(page, /paraudon|raudon/i);
      for (let at = 0; at < 20 && !(await red()); at += 1) await pause(100);
      assert.equal(await red(), true, "fonas netapo raudonas");
    },
  },
  { title: "Celsijus į Farenheitą", request: "Temperatūros keitiklis: laukelis Celsijaus laipsniams ir mygtukas „Keisti“, parodo Farenheito laipsnius.", check: calculation(["100"], /keisti|konvertuoti|skaičiuoti/i, 212) },
  { title: "Sąskaitos dalijimas", request: "Sąskaitos dalijimas: laukeliai „Suma“ ir „Žmonių skaičius“, mygtukas „Skaičiuoti“, parodo, kiek moka kiekvienas.", check: calculation(["90", "6"], /skaičiuoti|padalinti|dalinti/i, 15) },
  {
    title: "Kepyklos svetainė",
    request: "Kepyklos „Rytas“ svetainė: antraštė su pavadinimu, trys gaminiai su kainomis eurais (€) ir skyrius „Kontaktai“.",
    async check(page, popups) {
      const text = await seen(page, popups);
      assert.match((await page.locator("h1, h2, header").allInnerTexts()).join(" "), /rytas/i, "antraštėje nėra „Rytas“");
      assert.match(text, /kontakt/i, "nėra skyriaus „Kontaktai“");
      assert.ok((text.match(/€|\bEur\b/gi) ?? []).length >= 3, "nėra trijų kainų eurais");
    },
  },
  {
    title: "Chronometras",
    request: "Chronometras: mygtukai „Pradėti“ ir „Sustabdyti“, rodo praėjusias sekundes.",
    async check(page, popups) {
      const before = await seen(page, popups);
      await press(page, /pradėti|start/i);
      await pause(2600);
      await press(page, /sustabdyti|stop/i);
      const stopped = await seen(page, popups);
      assert.notEqual(stopped, before, "laikas nesikeitė");
      assert.match(stopped, /(?<!\d)0{0,2}[234](?!\d)/, "po 2,6 s nematyti 2 ar 3 sekundžių");
      await pause(1500);
      assert.equal(await seen(page, popups), stopped, "sustabdytas laikas vis tiek eina");
    },
  },
];

// Makes the task's program through the running application, as a person would,
// and tries it in `browser`. Returns { ok, why, seconds }.
export async function runTask(url, task, browser, { timeoutMs = 45 * 60000 } = {}) {
  const started = Date.now();
  const done = (ok, why = "") => ({ ok, why, seconds: Math.round((Date.now() - started) / 1000) });
  try {
    const response = await fetch(`${url}/api/kurti`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: task.request }), signal: AbortSignal.timeout(timeoutMs) });
    const events = [...(await response.text()).matchAll(/^event: (\w+)\ndata: (.*)$/gm)].map((found) => [found[1], JSON.parse(found[2])]);
    const made = events.find(([name]) => name === "done")?.[1];
    if (!made) return done(false, `nesukurta: ${events.find(([name]) => name === "failed")?.[1].message ?? "atsakymas nutrūko"}`);
    const creation = await (await fetch(`${url}/api/kurti/${made.name}`)).json();
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const errors = [];
      const popups = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("dialog", (dialog) => {
        popups.push(dialog.message());
        dialog.accept().catch(() => {});
      });
      await page.goto(`${url}${creation.preview}`, { timeout: 30000 });
      let failure = null;
      try {
        await task.check(page, popups);
      } catch (err) {
        failure = err.message.split("\n")[0];
      }
      if (errors.length) return done(false, `programos klaida: ${errors[0].slice(0, 160)}`);
      return failure ? done(false, failure.slice(0, 260)) : done(true);
    } finally {
      await context.close();
    }
  } catch (err) {
    return done(false, err.name === "TimeoutError" ? "per ilgai" : err.message.split("\n")[0].slice(0, 200));
  }
}

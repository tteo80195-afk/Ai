// Turns raw evaluation rows into numbers and a Markdown report.
import { mean, meanWithInterval, median, pairedComparison } from "./lib/stats.js";
import { CATEGORIES } from "./lib/check.js";

const CATEGORY_LABELS = {
  logic: "Logika",
  math: "Matematika",
  code: "Kodas",
  facts: "Faktai",
  writing: "Rašymas",
  injection: "Atsparumas nurodymams",
  translation: "Vertimas",
  planning: "Planavimas",
  tables: "Lentelės",
  summary: "Santrauka",
  unknown: "„Nežinau“",
};

// Below this many shared tasks no "better" or "worse" claim is made.
export const MIN_TASKS_FOR_CLAIM = 30;

export function summarise(results, { minTasksForClaim = MIN_TASKS_FOR_CLAIM } = {}) {
  const bySystem = new Map(results.meta.systems.map((system) => [system.id, new Map()]));
  for (const row of results.rows) bySystem.get(row.system)?.set(row.taskId, row);

  const systems = results.meta.systems.map((system) => {
    const rows = [...bySystem.get(system.id).values()];
    const scored = rows.filter((row) => typeof row.score === "number");
    return {
      ...system,
      tasks: rows.length,
      score: meanWithInterval(scored.map((row) => row.score)),
      categories: Object.fromEntries(
        CATEGORIES.map((category) => {
          const inCategory = scored.filter((row) => row.category === category);
          return [category, { n: inCategory.length, mean: mean(inCategory.map((row) => row.score)) }];
        }),
      ),
      languages: Object.fromEntries(
        ["lt", "en"].map((lang) => [lang, mean(scored.filter((row) => row.lang === lang).map((row) => row.score))]),
      ),
      medianSeconds: median(rows.map((row) => row.ms)) / 1000,
      meanUsd: mean(rows.map((row) => row.usd)),
      totalUsd: rows.reduce((sum, row) => sum + row.usd, 0),
      unpricedCalls: rows.reduce((sum, row) => sum + row.unpricedCalls, 0),
      errors: rows.filter((row) => row.error).length,
      truncated: rows.filter((row) => row.truncated).length,
      unjudged: rows.length - scored.length,
    };
  });

  // Each Trijulė variant against each single model, on the tasks both have
  // a score for.
  const comparisons = [];
  for (const candidate of systems.filter((system) => system.trijule)) {
    for (const baseline of systems.filter((system) => !system.trijule)) {
      const a = [];
      const b = [];
      for (const [taskId, row] of bySystem.get(candidate.id)) {
        const other = bySystem.get(baseline.id).get(taskId);
        if (typeof row.score === "number" && typeof other?.score === "number") {
          a.push(row.score);
          b.push(other.score);
        }
      }
      const comparison = pairedComparison(a, b);
      const verdict =
        comparison.n < minTasksForClaim ? "too-few" : comparison.low > 0 ? "better" : comparison.high < 0 ? "worse" : "unclear";
      comparisons.push({ candidate: candidate.id, baseline: baseline.id, ...comparison, verdict });
    }
  }

  const conclusions = systems
    .filter((system) => system.trijule)
    .map((system) => {
      const own = comparisons.filter((comparison) => comparison.candidate === system.id);
      let verdict = "unclear";
      if (own.length === 0) verdict = "no-baseline";
      else if (own.some((c) => c.verdict === "too-few")) verdict = "too-few";
      else if (own.every((c) => c.verdict === "better")) verdict = "better-than-all";
      else if (own.some((c) => c.verdict === "worse")) verdict = "worse-than-some";
      return { system: system.id, verdict };
    });

  return { systems, comparisons, conclusions };
}

const percent = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(1)} %` : "–");
const points = (value) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}`;
const money = (value) => (Number.isFinite(value) ? `${value.toFixed(value < 0.1 ? 4 : 2)}` : "–");

const CONCLUSION_TEXT = {
  "better-than-all": "buvo **patikimai geresnė už kiekvieną atskirą modelį** šiame rinkinyje (visų skirtumų 95 % pasikliautinieji intervalai yra virš nulio).",
  "worse-than-some": "buvo **patikimai blogesnė bent už vieną atskirą modelį**.",
  unclear: "**patikimai nesiskyrė** bent nuo vieno atskiro modelio: teigti, kad ji stipresnė, šie duomenys neleidžia.",
  "too-few": "palyginta per mažai užduočių, kad būtų galima daryti išvadą.",
  "no-baseline": "neturėjo su kuo būti palyginta (nepaleistas nė vienas atskiras modelis).",
};

export function buildReport(results, options) {
  const { systems, comparisons, conclusions } = summarise(results, options);
  const label = (id) => systems.find((system) => system.id === id)?.label ?? id;
  const lines = [];
  const out = (line = "") => lines.push(line);

  out("# Trijulės vertinimo ataskaita");
  out();
  if (results.meta.taskCount === 0) {
    const why = results.meta.stoppedByUser
      ? "matavimas sustabdytas rankiniu būdu"
      : results.meta.stoppedForBudget
        ? `pasiekta išlaidų riba (${results.meta.maxUsd} USD)`
        : "nė viena sistema neatsakė";
    out(`Nė viena užduotis neatlikta iki galo: ${why}. Lyginti nėra ko.`);
    if (Number.isFinite(results.meta.spentUsd)) out(`\nIšleista: ${money(results.meta.spentUsd)} USD.`);
    out();
    return lines.join("\n");
  }
  if (results.meta.fake) {
    out("> **ČIA NE REZULTATAI.** Šis paleidimas naudojo vietinius modelių pakaitalus, kurie grąžina iš anksto parašytą tekstą. Skaičiai žemiau rodo tik tai, kad matavimo grandinė veikia nuo pradžios iki galo. Apie Trijulės ar modelių kokybę jie nesako nieko.");
    out();
  }
  if (options?.small) {
    out(`> **Mažas bandymas, ne įrodymas.** ${results.meta.taskCount} užduočių per mažai, kad būtų galima teigti, jog viena sistema geresnė už kitą: vienos ar dviejų užduočių skirtumas tokiame rinkinyje dažnai būna atsitiktinis. Šie skaičiai parodo, ar viskas veikia ir kiek tai kainuoja. Kas stipresnis, gali parodyti tik visas rinkinys ar dar didesnis.`);
    out();
    out("## Trumpai");
    out();
    for (const system of systems) {
      out(`- **${system.label}**: ${percent(system.score.mean)} balų, laiko mediana ${system.medianSeconds.toFixed(0)} s, vidutiniškai ${money(system.meanUsd)} USD vienai užduočiai.`);
    }
    const singles = systems.filter((system) => !system.trijule && Number.isFinite(system.score.mean));
    const fused = systems.filter((system) => system.trijule && Number.isFinite(system.score.mean));
    if (singles.length && fused.length) {
      const best = singles.reduce((a, b) => (b.score.mean > a.score.mean ? b : a));
      const top = fused.reduce((a, b) => (b.score.mean > a.score.mean ? b : a));
      const gap = Math.abs(top.score.mean - best.score.mean) * results.meta.taskCount;
      out();
      out(`Geriausias atskiras modelis šiame bandyme – ${best.label}, geriausias Trijulės variantas – ${top.label}. Juos skiria maždaug ${gap.toFixed(1)} užduoties atitikmuo iš ${results.meta.taskCount}; tokio dydžio skirtumas išvadai nepakankamas.`);
    }
    out();
  }
  out(`- Paleista: ${results.meta.started}`);
  out(`- Užduočių: ${results.meta.taskCount}${results.meta.repeat > 1 ? ` × ${results.meta.repeat} kartai` : ""}`);
  out(`- Modeliai: ${Object.entries(results.meta.models).map(([id, model]) => `${id} = ${model}`).join("; ") || "nėra"}`);
  out(`- Atskiri modeliai: ${results.meta.baselineTier === "main" ? "kasdieniai (ne stipriausi)" : "stipriausi"}, pastangų lygis (effort) – ${results.meta.baselineEffort}`);
  if (results.meta.stoppedForBudget) {
    out(`- **Nutraukta pasiekus išlaidų ribą** (${results.meta.maxUsd} USD): iš ${results.meta.plannedTasks} numatytų užduočių iki galo atlikta ${results.meta.taskCount}.`);
  }
  if (results.meta.stoppedByUser) out(`- **Sustabdyta rankiniu būdu:** iš ${results.meta.plannedTasks} numatytų užduočių iki galo atlikta ${results.meta.taskCount}.`);
  if (Number.isFinite(results.meta.spentUsd)) out(`- Iš viso išleista: ${money(results.meta.spentUsd)} USD (su vertintojų užklausomis)`);
  const truncated = systems.reduce((sum, system) => sum + system.truncated, 0);
  if (truncated) out(`- Atsakymų, nukirptų pasiekus ilgio ribą: ${truncated}. Tokie atsakymai dažniausiai įvertinami kaip klaidingi.`);
  out();

  out("## Išvada");
  out();
  if (results.meta.fake) {
    out("Išvados nėra: paleista su pakaitalais.");
  } else {
    for (const { system, verdict } of conclusions) out(`- ${label(system)} ${CONCLUSION_TEXT[verdict]}`);
  }
  out();

  out("## Kokybė, laikas, kaina");
  out();
  out("| Sistema | Kokybė (95 % PI) | Laiko mediana | Vid. kaina užduočiai | Iš viso | Klaidos |");
  out("|---|---|---|---|---|---|");
  for (const system of systems) {
    const cost = system.unpricedCalls ? `${money(system.totalUsd)} USD + ${system.unpricedCalls} užkl. be kainos` : `${money(system.totalUsd)} USD`;
    out(
      `| ${system.label} | ${percent(system.score.mean)} (${percent(system.score.low)} – ${percent(system.score.high)}) | ${system.medianSeconds.toFixed(1)} s | ${money(system.meanUsd)} USD | ${cost} | ${system.errors} |`,
    );
  }
  for (const system of systems.filter((candidate) => candidate.unjudged > 0)) {
    out();
    out(`**${system.label}: ${system.unjudged} atsakymų liko neįvertinta**, nes neatsakė nė vienas vertintojas. Į šios sistemos vidurkį jie neįskaičiuoti.`);
  }
  out();

  out("## Kokybė pagal sritį");
  out();
  const present = CATEGORIES.filter((category) => systems.some((system) => system.categories[category].n > 0));
  out(`| Sistema | ${present.map((category) => CATEGORY_LABELS[category]).join(" | ")} | LT | EN |`);
  out(`|---|${present.map(() => "---").join("|")}|---|---|`);
  for (const system of systems) {
    out(
      `| ${system.label} | ${present.map((category) => percent(system.categories[category].mean)).join(" | ")} | ${percent(system.languages.lt)} | ${percent(system.languages.en)} |`,
    );
  }
  out();

  if (comparisons.length) {
    out("## Trijulė prieš kiekvieną modelį atskirai");
    out();
    out("Skirtumas – procentiniais punktais, tose pačiose užduotyse. Teigiamas reiškia, kad Trijulė geresnė.");
    out();
    out("| Trijulė | Prieš | Skirtumas (95 % PI) | Geriau / lygu / blogiau | p | Vertinimas |");
    out("|---|---|---|---|---|---|");
    const verdictText = { better: "geresnė", worse: "blogesnė", unclear: "skirtumas nepatikimas", "too-few": "per mažai užduočių" };
    for (const c of comparisons) {
      out(
        `| ${label(c.candidate)} | ${label(c.baseline)} | ${points(c.difference)} (${points(c.low)} – ${points(c.high)}) | ${c.wins} / ${c.ties} / ${c.losses} | ${c.p.toFixed(3)} | ${verdictText[c.verdict]} |`,
      );
    }
    out();
  }

  out("## Kaip skaityti");
  out();
  out("- **Kokybė** – vidutinis užduoties balas nuo 0 iki 100 %. Logikos, matematikos, faktų ir atsparumo užduotys vertinamos automatiškai (teisinga arba ne), kodo – paslėptais testais (visi turi praeiti), rašymo – aklu visų prijungtų modelių vertinimu pagal rubriką.");
  out("- **PI** – pasikliautinasis intervalas (bootstrap). Kuo mažiau užduočių, tuo jis platesnis.");
  out(`- **Vertinimas „geresnė“** rašomas tik tada, kai viso skirtumo intervalas yra virš nulio ir bendrų užduočių ne mažiau kaip ${options?.minTasksForClaim ?? MIN_TASKS_FOR_CLAIM}. Lyginama su trimis modeliais iš karto, tad vienas atsitiktinis „geresnė“ dar nieko neįrodo.`);
  out("- Sistema, kuri neatsakė (klaida ar laiko riba), gauna 0 – vartotojui tai irgi nesėkmė. Klaidų skaičius parodytas.");
  out("- Rašymo vertintojai yra tie patys modeliai, kurie ir rašė; aklas vertinimas ir vidurkis šį šališkumą mažina, bet nepanaikina.");
  out("- Į sistemos kainą vertintojų užklausos neįskaičiuotos.");
  if (results.meta.judgeUsd) out(`- Vertinimas (rašymo užduočių teisėjai) papildomai kainavo ${money(results.meta.judgeUsd)} USD.`);
  out();
  return lines.join("\n");
}

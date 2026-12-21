import { renderMarkdown } from "/markdown.js";
import { api, el, usd } from "/shared.js";

const $ = (id) => document.getElementById(id);
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Result kinds that mean the provider recognised the key.
const GOOD = new Set(["ok"]);
const WARN = new Set(["funds", "permission", "model", "rate"]);

function showResult(note, result) {
  note.textContent = result.message;
  note.className = `key-note ${GOOD.has(result.status) ? "good" : WARN.has(result.status) ? "warn" : "bad"}`;
}

function keyCard(id, info, refresh) {
  const card = el("div", "key-card");
  card.dataset.p = id;

  const head = el("div", "key-head");
  const title = el("h3");
  title.append(el("span", "dot"), ` ${info.label} `, el("small", "", `(${info.company})`));
  const state = el("span", `key-state ${info.set ? "set" : ""}`, info.set ? "raktas įvestas" : "rakto nėra");
  head.append(title, state);

  const form = el("form", "inline-form");
  const input = el("input");
  // A masked text field, not a password field: the browser would offer to
  // save a password, and a key must not end up in its password store.
  input.type = "text";
  input.className = "masked";
  input.autocomplete = "off";
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("data-1p-ignore", "");
  input.setAttribute("data-lpignore", "true");
  input.spellcheck = false;
  input.placeholder = info.set ? "Įklijuokite naują raktą, jei norite pakeisti" : "Įklijuokite raktą čia";
  input.setAttribute("aria-label", `${info.company} API raktas`);
  const check = el("button", "primary", "Tikrinti");
  check.type = "submit";
  const remove = el("button", "ghost danger", "Pašalinti");
  remove.type = "button";
  remove.hidden = !info.set;
  const deep = el("button", "ghost", "Išsami patikra");
  deep.type = "button";
  deep.hidden = !info.set;
  deep.title = "Išbando kiekvieną funkciją atskirai: modelius, nuotraukas, PDF, paiešką, kodo vykdymą. Kainuoja kelis centus.";
  form.append(input, check, deep, remove);

  const details = el("div", "probe-list");

  const note = el("p", "key-note");
  note.setAttribute("role", "status");

  const links = el("p", "key-links");
  const keys = el("a", "", `Gauti raktą ${info.company} puslapyje`);
  keys.href = info.keysUrl;
  const billing = el("a", "", "Įsidėti lėšų");
  billing.href = info.billingUrl;
  for (const link of [keys, billing]) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  links.append(keys, " · ", billing);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const key = input.value.trim();
    if (!key && !info.set) {
      showResult(note, { status: "invalid", message: "Pirma įklijuokite raktą." });
      return;
    }
    check.disabled = true;
    note.className = "key-note";
    note.textContent = "Tikrinama…";
    try {
      const response = key
        ? await api("/api/setup/key", json("POST", { provider: id, key }))
        : await api("/api/setup/check", json("POST", { provider: id }));
      const result = await response.json();
      // The key leaves the page as soon as it has been sent.
      input.value = "";
      if (!response.ok) throw new Error(result.error ?? "Nepavyko patikrinti.");
      if (result.saved && key) {
        info.set = true;
        state.textContent = "raktas įvestas";
        state.classList.add("set");
        remove.hidden = false;
        deep.hidden = false;
        input.placeholder = "Įklijuokite naują raktą, jei norite pakeisti";
        refresh();
      }
      showResult(note, result);
    } catch (err) {
      showResult(note, { status: "other", message: err.message });
    } finally {
      check.disabled = false;
    }
  });

  remove.addEventListener("click", async () => {
    if (!window.confirm(`Pašalinti ${info.company} raktą iš šio kompiuterio?`)) return;
    await api(`/api/setup/key/${id}`, { method: "DELETE" });
    load();
  });

  deep.addEventListener("click", async () => {
    deep.disabled = true;
    details.replaceChildren(el("p", "form-note", "Tikrinama kiekviena funkcija. Tai gali užtrukti kelias minutes…"));
    try {
      const response = await api("/api/setup/diagnose", json("POST", { provider: id }));
      const report = await response.json();
      if (!response.ok) throw new Error(report.error ?? "Nepavyko patikrinti.");
      const list = el("ul");
      for (const result of report.results) {
        const item = el("li", result.state);
        item.append(el("span", "mark", { ok: "✓", warn: "!", fail: "✗" }[result.state]));
        const body = el("div");
        body.append(el("p", "claim", result.name), el("p", "how", `${result.detail} · ${result.seconds.toLocaleString("lt-LT", { maximumFractionDigits: 1 })} s`));
        item.append(body);
        list.append(item);
      }
      const copy = el("button", "ghost", "Kopijuoti rezultatus");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        const text = [`${report.label}:`, ...report.results.map((r) => `${{ ok: "veikia", warn: "abejotina", fail: "NEVEIKIA" }[r.state]} – ${r.name}: ${r.detail}`)].join("\n");
        await navigator.clipboard.writeText(text).catch(() => {});
        copy.textContent = "Nukopijuota";
      });
      details.replaceChildren(list, el("p", "form-note", `Patikra kainavo ${usd(report.usd)}. Jei kas nors neveikia, nukopijuokite rezultatus tam, kas prižiūri programą: juose raktų nėra.`), copy);
    } catch (err) {
      details.replaceChildren(el("p", "key-note bad", err.message));
    } finally {
      deep.disabled = false;
    }
  });

  card.append(head, form, note, details, links);
  return card;
}

// ---------- the small measurement ----------

let polling = null;

function renderEval(status) {
  const running = status.state === "running";
  $("eval-start").disabled = running || !status.available;
  $("eval-stop").hidden = !running;
  $("eval-cost").textContent = status.available
    ? `Išlaidų riba – ${usd(status.limitUsd)}: ją pasiekus naujos užklausos nebepradedamos. Tuo metu jau siunčiamos užklausos dar gali pridėti iki ${usd(status.overshootUsd)}, todėl didžiausia galima kaina – ${usd(status.maxUsd)}. Dažniausiai išeina gerokai mažiau. Truks apie 10–30 minučių; langą galima palikti atidarytą.`
    : "Matavimui reikia bent vieno veikiančio rakto.";
  if (running) {
    // Once a few tasks are done, their cost shows how far the limit will go.
    const perTask = status.finishedTasks > 0 ? status.spentUsd / status.finishedTasks : 0;
    const reach = perTask > 0 ? Math.min(status.tasks, Math.floor(status.limitUsd / perTask)) : null;
    const forecast = reach === null ? "" : reach >= status.tasks ? " · ribos turėtų užtekti visoms užduotims" : ` · ribos užteks maždaug ${reach} užduotims iš ${status.tasks}`;
    $("eval-progress").textContent = `Atlikta užduočių: ${status.finishedTasks} iš ${status.tasks} · išleista ${usd(status.spentUsd)}${forecast}`;
  } else if (status.state === "done") {
    $("eval-progress").textContent = `Baigta · išleista ${usd(status.spentUsd)}`;
  } else if (status.state === "failed") {
    $("eval-progress").textContent = `Nepavyko: ${status.error}`;
  } else {
    $("eval-progress").textContent = "";
  }
  if (status.report) $("eval-report").innerHTML = renderMarkdown(status.report);

  if (running && !polling) {
    polling = setInterval(async () => {
      const next = await (await api("/api/setup/eval")).json();
      if (next.state !== "running") {
        clearInterval(polling);
        polling = null;
      }
      renderEval(next);
    }, 2000);
  }
}

$("eval-start").addEventListener("click", async () => {
  const current = await (await api("/api/setup/eval")).json();
  if (!window.confirm(`Matavimas siųs tikras užklausas ir kainuos iki ${usd(current.maxUsd)}. Pradėti?`)) return;
  $("eval-report").replaceChildren();
  const response = await api("/api/setup/eval", json("POST", {}));
  const body = await response.json();
  if (!response.ok) {
    $("eval-progress").textContent = body.error ?? "Nepavyko pradėti.";
    return;
  }
  renderEval(body);
});

$("eval-stop").addEventListener("click", async () => {
  renderEval(await (await api("/api/setup/eval", { method: "DELETE" })).json());
});

// ---------- budget ----------

$("budget-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const raw = $("budget-input").value.trim();
  const response = await api("/api/setup/budget", json("PUT", { usd: raw === "" ? null : Number(raw) }));
  const status = await response.json();
  $("budget-note").textContent = status.budgetUsd === null ? "Ribos nėra." : `Išsaugota: ${usd(status.budgetUsd)} per mėnesį.`;
});

// ---------- start ----------

async function refreshEval() {
  renderEval(await (await api("/api/setup/eval")).json());
}

async function load() {
  const response = await api("/api/setup");
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    $("blocked").hidden = false;
    $("blocked").textContent = body.error ?? "Nustatymai nepasiekiami.";
    for (const section of document.querySelectorAll("section")) section.hidden = true;
    return;
  }
  const status = await response.json();
  $("keys").replaceChildren(...Object.entries(status.keys).map(([id, info]) => keyCard(id, info, refreshEval)));
  $("budget-input").value = status.budgetUsd ?? "";
  refreshEval();
}

load();

import { api, el } from "/shared.js";

const $ = (id) => document.getElementById(id);
const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

let games = [];
let current = null;
// Only what the user has set; everything else follows the game's defaults,
// which depend on the language chosen.
let values = {};
let built = null;
let timer = 0;

const lang = () => (values.lang === "en" ? "en" : "lt");

function field(option) {
  const id = `option-${option.key}`;
  const fallback = option.default[lang()];
  const shown = values[option.key] ?? fallback;
  const set = (value) => {
    values[option.key] = value;
    // Changing the language changes the defaults shown in the other fields.
    if (option.key === "lang") renderOptions();
    schedule();
  };
  let input;
  if (option.type === "select") {
    input = el("select");
    for (const [key, label] of option.choices) {
      const choice = el("option", "", label);
      choice.value = key;
      input.append(choice);
    }
    input.value = shown;
    input.addEventListener("change", () => set(input.value));
  } else if (option.type === "bool") {
    input = el("input");
    input.type = "checkbox";
    input.checked = shown;
    input.addEventListener("change", () => set(input.checked));
  } else if (option.type === "lines") {
    input = el("textarea");
    input.rows = Math.min(8, Math.max(3, shown.length));
    input.value = shown.join("\n");
    input.addEventListener("input", () => set(input.value.split("\n")));
  } else {
    input = el("input");
    input.type = option.type === "number" ? "number" : option.type === "color" ? "color" : "text";
    if (option.type === "number") {
      input.min = option.min;
      input.max = option.max;
    }
    if (option.maxLength) input.maxLength = option.maxLength;
    input.value = shown;
    input.addEventListener("input", () => set(option.type === "number" ? Number(input.value) : input.value));
  }
  input.id = id;
  const label = el("label", "", option.label);
  label.htmlFor = id;
  const row = el("div", `option ${option.type}`);
  row.append(label, input);
  return row;
}

function renderOptions() {
  $("options").replaceChildren(...current.options.map(field));
}

function choose(id, preset = {}) {
  current = games.find((game) => game.id === id);
  values = { ...preset };
  for (const button of $("kinds").children) button.classList.toggle("chosen", button.dataset.id === id);
  $("maker").hidden = false;
  $("maker-title").textContent = current.name;
  renderOptions();
  build();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(build, 350);
}

async function build() {
  const response = await api("/api/games/build", json({ type: current.id, options: values }));
  if (!response.ok) return;
  built = await response.json();
  $("result").hidden = false;
  $("preview").src = `/zaidimo-perziura/${built.previewId}`;
  $("open").href = `/zaidimo-perziura/${built.previewId}`;
  $("file-name").textContent = built.filename;
}

$("describe").addEventListener("submit", async (event) => {
  event.preventDefault();
  const response = await api("/api/games/interpret", json({ description: $("description").value }));
  const read = await response.json();
  if (!read.type) {
    $("understood").textContent = "Iš aprašymo nesupratau, kokio žaidimo norite. Pasirinkite vieną iš žemiau esančių.";
    return;
  }
  const also = read.alternatives.length
    ? ` Tiktų ir: ${read.alternatives.map((id) => games.find((game) => game.id === id).name).join(", ")}.`
    : "";
  $("understood").textContent = `Supratau taip – ${read.understood.join("; ")}.${also}`;
  choose(read.type, read.options);
  $("maker").scrollIntoView({ behavior: "smooth", block: "start" });
});

$("download").addEventListener("click", () => {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([built.html], { type: "text/html" }));
  link.download = built.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

$("copy-embed").addEventListener("click", async () => {
  const title = built.title.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const code = `<iframe src="zaidimai/${built.filename}" title="${title}" width="100%" height="720" style="border:0;max-width:760px" loading="lazy"></iframe>`;
  await navigator.clipboard.writeText(code).catch(() => {});
  $("copy-embed").textContent = "Nukopijuota";
  setTimeout(() => ($("copy-embed").textContent = "Kopijuoti įterpimo kodą"), 1500);
});

async function start() {
  ({ games } = await (await api("/api/games")).json());
  $("kinds").replaceChildren(
    ...games.map((game) => {
      const button = el("button", "kind");
      button.type = "button";
      button.dataset.id = game.id;
      button.append(el("strong", "", game.name), el("span", "", game.summary));
      button.addEventListener("click", () => choose(game.id));
      return button;
    }),
  );
}

start();

import { renderMarkdown } from "/markdown.js";
import { api, el, usd } from "/shared.js";

const STORE_KEY = "trijule.v1";

const EXAMPLES = {
  chat: [
    "Paaiškink paprastai, kaip veikia sudėtinės palūkanos",
    "Parašyk mandagų laišką nuomotojui dėl sugedusio šildymo",
    "Sugalvok penkis pavadinimus kepyklai Kaune",
  ],
  code: [
    "Parašyk Python funkciją, kuri suranda pasikartojančius failus aplanke",
    "Kodėl mano fetch užklausa grąžina CORS klaidą ir kaip tai sutvarkyti?",
    "Sukurk SQL užklausą: 10 daugiausiai išleidusių klientų per paskutinį mėnesį",
  ],
  live: [
    "Kokios svarbiausios šios savaitės technologijų naujienos?",
    "Kas naujo dirbtinio intelekto srityje šį mėnesį?",
    "Koks šiandien euro ir dolerio kursas?",
  ],
  learn: [
    "Paaiškink, kas yra išvestinė, tarsi niekada nebūčiau mokęsis aukštosios matematikos",
    "Išmokyk mane, kaip veikia fotosintezė",
    "Padėk suprasti, kuo skiriasi būtasis kartinis ir būtasis dažninis laikas",
  ],
  texts: [
    "Pataisyk klaidas ir skyrybą: „Rytoj važiuosiu į Kauna nes ten vyks konferencija kurios labai laukiau“",
    "Perrašyk mandagiau: „Atsiųskit sąskaitą iki penktadienio, kitaip nemokėsim.“",
    "Sutrumpink perpus, nepamesdamas faktų: „Informuojame, kad dėl planinių remonto darbų gegužės 14 d. nuo 9 iki 15 val. Ąžuolų gatvėje nebus tiekiamas vanduo, todėl prašome iš anksto pasirūpinti jo atsargomis.“",
  ],
};

// Offered without internet, where the calculator answers such questions.
const CALCULATION_EXAMPLE = "su 15 kortų kas rečiau full house 4+3 ar flush 8";

const $ = (id) => document.getElementById(id);
const els = {
  scroll: $("scroll"),
  modes: $("modes"),
  notice: $("notice"),
  welcome: $("welcome"),
  welcomeText: $("welcome-text"),
  providers: $("providers"),
  examples: $("examples"),
  thread: $("thread"),
  form: $("form"),
  input: $("input"),
  send: $("send"),
  newChat: $("new-chat"),
  menu: $("menu"),
  drawer: $("drawer"),
  chats: $("chats"),
  closeDrawer: $("close-drawer"),
  depth: $("depth"),
  budget: $("budget"),
  attach: $("attach"),
  fileInput: $("file-input"),
  pending: $("pending"),
  memoryOpen: $("memory-open"),
  settings: $("settings-open"),
  memory: $("memory"),
  memoryClose: $("memory-close"),
  memoryToggle: $("memory-toggle"),
  memoryList: $("memory-list"),
  memoryForm: $("memory-form"),
  memoryInput: $("memory-input"),
  memoryClear: $("memory-clear"),
};

let config = { modes: [], providers: [], depths: [], budget: null };
let labels = {};
let state = load();
let activeRequest = null;
// Files chosen for the message being written.
let pending = [];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && Array.isArray(saved.chats)) return saved;
  } catch {
    // Unreadable saved state: start fresh.
  }
  return { mode: "chat", depth: "auto", current: null, chats: [] };
}

function save() {
  // Conversations nobody wrote in are not worth keeping.
  state.chats = state.chats.filter((c) => c.turns.length > 0 || c.id === state.current);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable: the conversation just is not kept.
  }
}

// The conversation on screen; one is started if there is none.
function currentChat() {
  let chat = state.chats.find((c) => c.id === state.current);
  if (!chat) {
    chat = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      title: "",
      updated: Date.now(),
      turns: [],
    };
    state.chats.unshift(chat);
    state.current = chat.id;
  }
  return chat;
}

// Reads a text/event-stream body, calling onEvent(name, data) per event.
async function readEvents(response, onEvent) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let name = "message";
      let data = "";
      for (const line of raw.split("\n")) {
        if (line.startsWith("event: ")) name = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (data) onEvent(name, JSON.parse(data));
    }
  }
}

// ---------- rendering ----------

function nearBottom() {
  const { scrollTop, scrollHeight, clientHeight } = els.scroll;
  return scrollHeight - scrollTop - clientHeight < 120;
}

function scrollToBottom() {
  els.scroll.scrollTop = els.scroll.scrollHeight;
}

function renderModes() {
  els.modes.replaceChildren(
    ...config.modes.map((mode) => {
      const button = el("button", "", mode.label);
      button.type = "button";
      button.role = "tab";
      button.title = mode.hint;
      button.setAttribute("aria-selected", String(mode.id === state.mode));
      button.addEventListener("click", () => {
        state.mode = mode.id;
        save();
        renderModes();
        renderWelcome();
        els.input.focus();
      });
      return button;
    }),
  );
}

function settingsLink(text) {
  const link = el("a", "", text);
  link.href = "/nustatymai.html";
  return link;
}

function renderWelcome() {
  els.welcome.hidden = currentChat().turns.length > 0;
  const mode = config.modes.find((m) => m.id === state.mode);
  if (!mode) return;

  const ready = config.providers.filter((p) => p.configured);
  const advisors = ready.filter((p) => p.id !== mode.lead).map((p) => p.label);
  if (!mode.lead) {
    els.welcomeText.textContent = `${mode.label} režimas. ${mode.hint}.`;
  } else if (advisors.length === 0) {
    els.welcomeText.textContent = `${mode.label} režimas: ${mode.hint.toLowerCase()}. Atsako ${labels[mode.lead]}.`;
  } else {
    els.welcomeText.textContent = `${mode.label} režimas: ${mode.hint.toLowerCase()}. Atsakymą rašo ${
      labels[mode.lead]
    }, o ${advisors.join(" ir ")} prieš tai pateikia savo juodraščius.`;
  }

  els.providers.replaceChildren(
    ...config.providers.map((provider) => {
      const item = el("li", provider.configured ? "" : "off");
      item.dataset.p = provider.id;
      item.append(el("span", "dot"), el("span", "", provider.label));
      const models =
        provider.deepModel && provider.deepModel !== provider.model
          ? `${provider.model}, giliam – ${provider.deepModel}`
          : provider.model;
      item.append(el("small", "", provider.configured ? models : "neprijungtas"));
      return item;
    }),
  );

  const examples = EXAMPLES[state.mode] ?? [];
  els.examples.replaceChildren(
    ...(config.offline ? [CALCULATION_EXAMPLE, ...examples.slice(0, 2)] : examples).map((text) => {
      const button = el("button", "", text);
      button.type = "button";
      button.addEventListener("click", () => send(text));
      return button;
    }),
  );

  const missing = config.providers.filter((p) => !p.configured);
  els.notice.hidden = missing.length === 0 && !config.offline;
  if (config.galutine) {
    const local = config.providers[0];
    els.notice.textContent = local?.configured
      ? "Atsako šiame kompiuteryje veikiantis modelis. Niekas nesiunčiama į internetą. Skaičiavimus atlieka skaičiuotuvas."
      : "Skaičiavimus atlieka skaičiuotuvas. Kitiems klausimams reikia „Ollama“ su modeliu – kas trūksta, parašyta lango viršuje.";
  } else if (config.offline) {
    const local = config.providers[0];
    els.notice.textContent = local?.configured
      ? `Versija be interneto: atsako šiame kompiuteryje veikiantis modelis „${local.model}“. Niekas nesiunčiama į internetą; paieškos ir trijų modelių sujungimo čia nėra. `
      : "Versija be interneto. Skaičiavimus atlieka skaičiuotuvas. Kitiems klausimams reikia šiame kompiuteryje veikiančio modelio (programos „Ollama“ su atsisiųstu modeliu) – kaip jį įsidiegti, aprašyta faile docs/BE-INTERNETO.md. ";
    const sums = el("a", "", "Skaičiuotuvas");
    sums.href = "/skaiciuotuvas.html";
    const workshop = el("a", "", "žaidimų dirbtuvė");
    workshop.href = "/zaidimai.html";
    els.notice.append(sums, " ir ", workshop, " veikia ir be modelio.");
  } else if (missing.length === config.providers.length) {
    els.notice.textContent = "Neprijungtas nė vienas modelis. ";
    if (config.setup) els.notice.append(settingsLink("Įveskite API raktus nustatymuose"), ".");
    else els.notice.append("API raktus įveda tas, kas prižiūri serverį.");
  } else if (missing.length) {
    els.notice.textContent = `Neprijungta: ${missing
      .map((p) => p.label)
      .join(", ")}. Trijulė veikia su turimais modeliais. `;
    if (config.setup) els.notice.append(settingsLink("Pridėti trūkstamus raktus"), ".");
  }
}

const STAGE_TEXT = {
  route: "Vertinamas klausimo sudėtingumas…",
  drafts: "Modeliai rašo atsakymus…",
  critique: "Modeliai tikrina vieni kitų atsakymus…",
  verify: "Teiginiai tikrinami skaičiavimais ir kodu…",
  final: "Rašomas atsakymas…",
};
const STAGE_NAME = { drafts: "Atsakymai", critique: "Kritika", verify: "Patikra", final: "Atsakymas" };
const DEPTH_LABEL = { fast: "Greitas", balanced: "Įprastas", deep: "Gilus" };
const CONFIDENCE = { high: "aukštas", medium: "vidutinis", low: "žemas" };
const METHOD = { computed: "perskaičiuota", tested: "paleisti testai", searched: "ieškota internete", reasoned: "samprotauta" };
const RESULT = { confirmed: "✓", refuted: "✗", inconclusive: "?" };
const RESULT_LABEL = { confirmed: "patvirtinta", refuted: "paneigta", inconclusive: "nepavyko patikrinti" };

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function modelTag(id) {
  const tag = el("span", "who", labels[id] ?? id);
  tag.dataset.p = id;
  return tag;
}

// A collapsible block whose open state survives re-rendering.
function fold(turn, key, title, className) {
  const details = el("details", `fold ${className ?? ""}`);
  details.open = Boolean(turn.open?.[key]);
  details.addEventListener("toggle", () => {
    (turn.open ??= {})[key] = details.open;
  });
  details.append(el("summary", "", title));
  return details;
}

function modelTexts(turn, key, title, texts) {
  const entries = Object.entries(texts ?? {}).filter(([, text]) => text.trim());
  if (entries.length === 0) return null;
  const details = fold(turn, key, `${title} (${entries.length})`);
  for (const [id, text] of entries) {
    const block = el("div", "draft");
    block.dataset.p = id;
    block.append(el("h4", "", labels[id] ?? id));
    const body = el("div", "md");
    body.innerHTML = renderMarkdown(text);
    block.append(body);
    details.append(block);
  }
  return details;
}

function renderVerdict(verdict) {
  const box = el("div", `verdict ${verdict.confidence}`);
  const head = el("p", "verdict-head");
  head.append(el("strong", "", `Užtikrintumas: ${CONFIDENCE[verdict.confidence]}`));
  if (verdict.reason) head.append(el("span", "", ` – ${verdict.reason}`));
  box.append(head);
  for (const item of verdict.disagreements) {
    const block = el("div", "dispute");
    block.append(el("p", "dispute-topic", `Modeliai nesutarė: ${item.topic}`));
    const list = el("ul");
    for (const position of item.positions) {
      const line = el("li");
      line.append(modelTag(position.id), el("span", "", ` ${position.claim}`));
      list.append(line);
    }
    block.append(list);
    if (item.resolution) block.append(el("p", "dispute-resolution", item.resolution));
    box.append(block);
  }
  return box;
}

function renderChecks(turn) {
  const details = fold(turn, "checks", `Patikra: ${turn.checks.length} ${turn.checks.length === 1 ? "teiginys" : "teiginiai"} · tikrino ${labels[turn.checksBy] ?? ""}`, "checks");
  details.open = turn.open?.checks ?? true;
  const list = el("ul");
  for (const check of turn.checks) {
    const item = el("li", check.result);
    item.append(el("span", "mark", RESULT[check.result]));
    const body = el("div");
    body.append(el("p", "claim", check.claim));
    body.append(el("p", "how", `${RESULT_LABEL[check.result]} · ${METHOD[check.method]}${check.detail ? ` · ${check.detail}` : ""}`));
    item.append(body);
    list.append(item);
  }
  details.append(list);
  return details;
}

function renderSources(turn) {
  const details = fold(turn, "sources", `Šaltiniai (${turn.sources.length})`, "sources");
  const list = el("ol");
  for (const source of turn.sources) {
    const item = el("li");
    const link = el("a", "", source.title || hostOf(source.url));
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link, el("small", "", ` ${hostOf(source.url)} · ${source.by.map((id) => labels[id] ?? id).join(", ")}`));
    list.append(item);
  }
  details.append(list);
  return details;
}

function renderCost(turn) {
  const line = el("p", "cost");
  const parts = [];
  if (turn.depthUsed) parts.push(DEPTH_LABEL[turn.depthUsed]);
  if (turn.cost) {
    const { cost } = turn;
    parts.push(cost.unpricedCalls === cost.calls ? "kaina nežinoma" : usd(cost.usd));
    parts.push(`${cost.calls} ${cost.calls === 1 ? "užklausa" : "užklausos"}`);
    if (cost.unpricedCalls > 0 && cost.unpricedCalls < cost.calls) {
      parts.push(`${cost.unpricedCalls} be žinomos kainos`);
    }
    line.title = cost.models
      .map((m) => {
        const known = m.calls > m.unpriced ? usd(m.usd) : "kaina nežinoma";
        const unknown = m.unpriced && m.calls > m.unpriced ? ` + ${m.unpriced} užkl. be žinomos kainos` : "";
        return `${m.model}: ${known}${unknown} (${m.calls}×, ${m.inputTokens} + ${m.outputTokens} žetonų)`;
      })
      .join("\n");
  }
  if (turn.ms) parts.push(`${(turn.ms / 1000).toLocaleString("lt-LT", { maximumFractionDigits: 1 })} s`);
  line.textContent = parts.join(" · ");
  return parts.length ? line : null;
}

// ---------- attachments ----------

const thumbnails = new Map();

// Images are fetched with the password header, so they cannot be plain <img src>.
async function thumbnail(id) {
  if (!thumbnails.has(id)) {
    thumbnails.set(
      id,
      api(`/api/files/${id}`)
        .then((response) => (response.ok ? response.blob() : null))
        .then((blob) => (blob ? URL.createObjectURL(blob) : null))
        .catch(() => null),
    );
  }
  return thumbnails.get(id);
}

function attachmentChip(file, onRemove) {
  const chip = el("span", `file ${file.kind ?? ""}${file.flags?.length ? " flagged" : ""}${file.error ? " failed" : ""}`);
  if (file.kind === "image" && file.id) {
    const image = el("img");
    image.alt = "";
    thumbnail(file.id).then((url) => url && (image.src = url));
    chip.append(image);
  }
  chip.append(el("span", "file-name", file.name));
  if (file.uploading) chip.append(el("em", "", "keliama…"));
  if (file.error) chip.append(el("em", "", file.error));
  if (file.flags?.length) chip.title = "Faile rastas tekstas, panašus į nurodymus dirbtiniam intelektui.";
  if (onRemove) {
    const remove = el("button", "", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `Pašalinti ${file.name}`);
    remove.addEventListener("click", onRemove);
    chip.append(remove);
  }
  return chip;
}

function renderPending() {
  els.pending.replaceChildren(
    ...pending.map((file) =>
      attachmentChip(file, () => {
        pending = pending.filter((other) => other !== file);
        if (file.id) api(`/api/files/${file.id}`, { method: "DELETE" }).catch(() => {});
        renderPending();
      }),
    ),
  );
  updateSend();
}

async function uploadFiles(fileList) {
  const room = (config.limits?.files ?? 5) - pending.length;
  const chosen = [...fileList].slice(0, Math.max(0, room));
  if (chosen.length < fileList.length) {
    pending.push({ name: `Daugiausia ${config.limits?.files ?? 5} failai vienai žinutei`, error: " " });
  }
  await Promise.all(
    chosen.map(async (file) => {
      const entry = { name: file.name, uploading: true };
      pending.push(entry);
      renderPending();
      try {
        if (file.size > (config.limits?.uploadBytes ?? Infinity)) throw new Error("per didelis");
        const response = await api("/api/files", {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
          body: file,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "nepavyko įkelti");
        Object.assign(entry, body, { uploading: false });
      } catch (err) {
        Object.assign(entry, { uploading: false, error: err.message });
      }
      renderPending();
    }),
  );
}

// What the user is told when an attached file tried to give orders.
function renderFlags(turn) {
  const flagged = (turn.attachments ?? []).filter((file) => file.flags?.length);
  const cleaned = (turn.attachments ?? []).filter((file) => file.removedInvisible > 0);
  if (flagged.length === 0 && cleaned.length === 0) return null;
  const box = el("div", "alert");
  for (const file of flagged) {
    box.append(
      el("p", "", `Faile „${file.name}“ yra teksto, panašaus į nurodymus dirbtiniam intelektui. Modeliams jis perduotas kaip duomenys, kurių nevalia vykdyti.`),
    );
    const list = el("ul");
    for (const flag of file.flags) list.append(el("li", "", `${flag.kind}: „${flag.excerpt}“`));
    box.append(list);
  }
  for (const file of cleaned) {
    box.append(el("p", "", `Iš failo „${file.name}“ pašalinta nematomų simbolių: ${file.removedInvisible}.`));
  }
  return box;
}

function renderLearned(turn) {
  if (!turn.learned?.length) return null;
  const box = el("div", "learned");
  for (const note of turn.learned) {
    const line = el("p", "", `Įsiminta: „${note.text}“ `);
    const forget = el("button", "", "Pamiršti");
    forget.type = "button";
    forget.addEventListener("click", async () => {
      await api(`/api/memory/${note.id}`, { method: "DELETE" });
      turn.learned = turn.learned.filter((other) => other.id !== note.id);
      save();
      line.remove();
    });
    line.append(forget);
    box.append(line);
  }
  return box;
}

function renderTurn(turn, node) {
  const status = turn.status ?? {};
  const order = [...new Set([turn.lead, ...(turn.members ?? [])].filter(Boolean))];

  const chips = el("div", "chips");
  for (const id of order) {
    const state = status[id] ?? "idle";
    const chip = el("span", `chip ${state}${id === turn.lead ? " lead" : ""}`);
    chip.dataset.p = id;
    chip.append(el("span", "dot"), el("span", "", labels[id] ?? id));
    if (id === turn.lead) chip.append(el("em", "", "· atsako"));
    if (state === "error") {
      chip.append(el("em", "", "· nepavyko"));
      chip.title = turn.errors?.[id] ?? "";
    }
    chips.append(chip);
  }

  const answer = el("div", "answer md");
  if (turn.answer) {
    answer.innerHTML = renderMarkdown(turn.answer);
  } else if (turn.pending) {
    answer.append(el("p", "waiting", STAGE_TEXT[turn.stage ?? "route"]));
  }

  node.replaceChildren(chips, answer);
  if (turn.pending && turn.explaining) node.append(el("p", "waiting", "Vietinis modelis rašo paaiškinimą…"));
  if (turn.pending && turn.translating) node.append(el("p", "waiting", "Vietinis modelis perrašo klausimą skaičiuotuvui…"));
  const add = (child) => child && node.append(child);
  const flags = renderFlags(turn);
  if (flags) node.prepend(flags);

  if (turn.truncated) add(el("p", "error-line", "Atsakymas pasiekė ilgio ribą ir buvo nutrauktas."));
  if (turn.error) add(el("p", "error-line", turn.error));
  if (turn.verdict) add(renderVerdict(turn.verdict));
  if (turn.checks?.length) add(renderChecks(turn));
  for (const note of turn.notes ?? []) {
    add(el("p", "note", `${STAGE_NAME[note.stage]}: ${note.state === "skipped" ? "praleista" : "nepavyko"} – ${note.reason}`));
  }
  if (turn.sources?.length) add(renderSources(turn));
  add(modelTexts(turn, "drafts", "Modelių atsakymai", turn.drafts));
  add(modelTexts(turn, "critiques", "Kryžminė kritika", turn.critiques));

  if (!turn.pending) {
    add(renderLearned(turn));
    add(renderCost(turn));
    const actions = el("div", "actions");
    if (turn.answer) {
      const copy = el("button", "", "Kopijuoti");
      copy.type = "button";
      copy.dataset.action = "copy";
      actions.append(copy);
    }
    if (turn.calc) {
      const open = el("a", "", "Atidaryti skaičiuotuve");
      open.href = `/skaiciuotuvas.html#u=${encodeURIComponent(turn.calc)}`;
      actions.append(open);
    }
    const retry = el("button", "", "Bandyti dar kartą");
    retry.type = "button";
    retry.dataset.action = "retry";
    actions.append(retry);
    node.append(actions);
  }
}

function renderBudget() {
  const { budget } = config;
  if (!budget) return;
  const limit = budget.limitUsd === null ? "" : ` iš ${usd(budget.limitUsd)}`;
  els.budget.textContent = `Šį mėnesį išleista ${usd(budget.spentUsd)}${limit}`;
  els.budget.classList.toggle("warn", budget.limitUsd !== null && budget.remainingUsd < budget.limitUsd * 0.2);
  els.budget.title = budget.unpricedCalls
    ? `${budget.unpricedCalls} užklausų kaina nežinoma ir į sumą neįskaičiuota (modelio nėra prices.json).`
    : "";
}

function renderThread() {
  els.thread.replaceChildren();
  for (const turn of currentChat().turns) appendTurn(turn);
  renderWelcome();
  scrollToBottom();
}

function appendTurn(turn) {
  const bubble = el("li", "msg user");
  if (turn.attachments?.length) {
    const row = el("div", "files");
    for (const file of turn.attachments) row.append(attachmentChip(file));
    bubble.append(row);
  }
  if (turn.user) bubble.append(el("span", "", turn.user));
  els.thread.append(bubble);
  const node = el("li", "msg ai");
  node.turn = turn;
  els.thread.append(node);
  renderTurn(turn, node);
  return node;
}

function renderChats() {
  const chats = state.chats
    .filter((c) => c.turns.length > 0)
    .sort((a, b) => b.updated - a.updated);
  if (chats.length === 0) {
    els.chats.replaceChildren(el("li", "empty", "Pokalbių dar nėra."));
    return;
  }
  els.chats.replaceChildren(
    ...chats.map((chat) => {
      const item = el("li", chat.id === state.current ? "current" : "");
      const open = el("button", "open", chat.title);
      open.type = "button";
      open.addEventListener("click", () => {
        openChat(chat.id);
        els.drawer.close();
      });
      const remove = el("button", "remove", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", `Ištrinti pokalbį „${chat.title}“`);
      remove.addEventListener("click", () => {
        if (!window.confirm(`Ištrinti pokalbį „${chat.title}“?`)) return;
        if (chat.id === state.current) openChat(null);
        state.chats = state.chats.filter((c) => c.id !== chat.id);
        for (const turn of chat.turns) {
          for (const file of turn.attachments ?? []) api(`/api/files/${file.id}`, { method: "DELETE" }).catch(() => {});
        }
        save();
        renderChats();
      });
      item.append(open, remove);
      return item;
    }),
  );
}

// Shows another conversation; null starts a new one.
function openChat(id) {
  if (activeRequest) activeRequest.abort();
  state.current = id;
  save();
  renderThread();
}

// ---------- sending ----------

function history(chat) {
  const messages = [];
  for (const turn of chat.turns) {
    if (!turn.answer) continue;
    messages.push({ role: "user", content: turn.user, attachments: (turn.attachments ?? []).map((file) => file.id) });
    messages.push({ role: "assistant", content: turn.answer });
  }
  return messages;
}

function setBusy(busy) {
  document.body.classList.toggle("busy", busy);
  els.send.setAttribute("aria-label", busy ? "Sustabdyti" : "Siųsti");
  updateSend();
}

function updateSend() {
  const ready = pending.filter((file) => file.id);
  const waiting = pending.some((file) => file.uploading);
  els.send.disabled = !activeRequest && (waiting || (els.input.value.trim() === "" && ready.length === 0));
}

async function send(text, files = pending.filter((file) => file.id)) {
  const content = text.trim();
  if ((!content && files.length === 0) || activeRequest) return;
  const attachments = files.map(({ id, name, kind, flags, removedInvisible }) => ({ id, name, kind, flags, removedInvisible }));
  pending = [];
  renderPending();

  const chat = currentChat();
  const messages = [...history(chat), { role: "user", content, attachments: attachments.map((file) => file.id) }];
  const turn = {
    user: content,
    attachments,
    mode: state.mode,
    answer: "",
    pending: true,
    status: {},
    drafts: {},
    critiques: {},
    notes: [],
  };
  chat.turns.push(turn);
  const title = content || attachments[0].name;
  chat.title ||= title.length > 60 ? `${title.slice(0, 60)}…` : title;
  chat.updated = Date.now();
  els.input.value = "";
  resizeInput();
  els.welcome.hidden = true;
  const node = appendTurn(turn);
  scrollToBottom();

  let frame = 0;
  let headShown = false;
  // A calculator's answer is long and says the result first, so it is read
  // from its start rather than followed to its end.
  const follow = (stick) => {
    if (turn.lead !== "calc") {
      if (stick) scrollToBottom();
    } else if (turn.answer && !headShown) {
      headShown = true;
      els.scroll.scrollTop += node.getBoundingClientRect().top - els.scroll.getBoundingClientRect().top - 8;
    }
  };
  const repaint = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const stick = nearBottom();
      renderTurn(turn, node);
      follow(stick);
    });
  };

  const controller = new AbortController();
  const started = performance.now();
  activeRequest = controller;
  setBusy(true);

  const handlers = {
    route(data) {
      turn.route = data;
    },
    plan(data) {
      turn.lead = data.lead;
      turn.members = data.members;
      turn.depthUsed = data.depth;
    },
    stage(data) {
      if (data.state === "start") {
        turn.stage = data.stage;
        if (data.stage === "final") turn.status[turn.lead] = "working";
      } else if (data.state === "skipped" || data.state === "error") {
        turn.notes.push({ stage: data.stage, state: data.state, reason: data.reason });
      }
    },
    draft(data) {
      turn.status[data.id] = data.state === "start" ? "working" : data.state;
      if (data.state === "error") (turn.errors ??= {})[data.id] = data.error;
    },
    draft_delta(data) {
      turn.drafts[data.id] = (turn.drafts[data.id] ?? "") + data.text;
    },
    critique(data) {
      turn.status[data.id] = data.state === "start" ? "working" : "done";
      if (data.state === "done") turn.critiques[data.id] = data.text;
    },
    checks(data) {
      turn.checks = data.checks;
      turn.checksBy = data.by;
    },
    lead(data) {
      turn.members = [...new Set([turn.lead, ...turn.members])].filter((id) => id !== data.id);
      turn.lead = data.id;
      turn.status[data.id] = "working";
    },
    lead_failed(data) {
      turn.status[data.id] = "error";
      (turn.errors ??= {})[data.id] = data.error;
    },
    final_delta(data) {
      turn.answer += data.text;
    },
    calc(data) {
      turn.calc = data.task;
    },
    explain(data) {
      turn.explaining = data.state === "start";
    },
    translate(data) {
      turn.translating = data.state === "start";
    },
    verdict(data) {
      turn.verdict = data;
    },
    sources(data) {
      turn.sources = data.sources;
    },
    done(data) {
      turn.status[data.lead] = "done";
      turn.truncated = data.truncated;
    },
    memory(data) {
      turn.learned = data.added;
    },
    cost(data) {
      const { month, ...cost } = data;
      turn.cost = cost;
      config.budget = month;
      renderBudget();
    },
    error(data) {
      turn.error = data.message;
    },
  };

  try {
    const response = await api("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: turn.mode, depth: state.depth, messages }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error ?? `Serverio klaida (${response.status}).`);
    }
    await readEvents(response, (name, data) => {
      handlers[name]?.(data);
      repaint();
    });
  } catch (err) {
    if (err.name !== "AbortError") turn.error = err.message;
  } finally {
    turn.pending = false;
    turn.explaining = false;
    turn.translating = false;
    turn.ms = performance.now() - started;
    for (const id of Object.keys(turn.status)) {
      if (turn.status[id] === "working") turn.status[id] = turn.answer ? "done" : "idle";
    }
    // A model that took over as lead in the balanced path wrote a draft
    // first; its final answer supersedes it.
    if (turn.lead && turn.depthUsed !== "deep") delete turn.drafts[turn.lead];
    if (!turn.answer && !turn.error) turn.error = "Sustabdyta.";
    activeRequest = null;
    setBusy(false);
    if (frame) cancelAnimationFrame(frame);
    const stick = nearBottom();
    renderTurn(turn, node);
    follow(stick);
    save();
  }
}

// ---------- input ----------

function resizeInput() {
  els.input.style.height = "auto";
  els.input.style.height = `${els.input.scrollHeight + 2}px`;
  updateSend();
}

els.input.addEventListener("input", resizeInput);

els.input.addEventListener("keydown", (event) => {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !touch) {
    event.preventDefault();
    els.form.requestSubmit();
  }
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeRequest) activeRequest.abort();
  else send(els.input.value);
});

els.newChat.addEventListener("click", () => {
  if (currentChat().turns.length > 0 || activeRequest) openChat(null);
  els.input.focus();
});

els.attach.addEventListener("click", () => els.fileInput.click());

els.fileInput.addEventListener("change", () => {
  uploadFiles(els.fileInput.files);
  els.fileInput.value = "";
});

els.input.addEventListener("paste", (event) => {
  const files = [...(event.clipboardData?.files ?? [])];
  if (files.length) {
    event.preventDefault();
    uploadFiles(files);
  }
});

// ---------- memory ----------

async function renderMemory(state) {
  const memory = state ?? (await (await api("/api/memory")).json());
  els.memoryToggle.checked = memory.enabled;
  els.memoryClear.hidden = memory.items.length === 0;
  if (memory.items.length === 0) {
    els.memoryList.replaceChildren(el("li", "empty", "Kol kas nieko neįsiminta."));
    return;
  }
  els.memoryList.replaceChildren(
    ...memory.items.map((item) => {
      const row = el("li");
      const remove = el("button", "remove", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", `Ištrinti: ${item.text}`);
      remove.addEventListener("click", async () => {
        renderMemory(await (await api(`/api/memory/${item.id}`, { method: "DELETE" })).json());
      });
      row.append(el("span", "", item.text), remove);
      return row;
    }),
  );
}

els.memoryOpen.addEventListener("click", async () => {
  els.drawer.close();
  await renderMemory();
  els.memory.showModal();
});

els.memoryClose.addEventListener("click", () => els.memory.close());

els.memory.addEventListener("click", (event) => {
  if (event.target === els.memory) els.memory.close();
});

els.memoryToggle.addEventListener("change", async () => {
  const response = await api("/api/memory", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: els.memoryToggle.checked }),
  });
  renderMemory(await response.json());
});

els.memoryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = els.memoryInput.value.trim();
  if (!text) return;
  const response = await api("/api/memory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  els.memoryInput.value = "";
  renderMemory(await response.json());
});

els.memoryClear.addEventListener("click", async () => {
  if (!window.confirm("Ištrinti viską, ką Trijulė apie jus įsiminė?")) return;
  renderMemory(await (await api("/api/memory", { method: "DELETE" })).json());
});

els.depth.addEventListener("change", () => {
  state.depth = els.depth.value;
  save();
});

els.menu.addEventListener("click", () => {
  renderChats();
  els.drawer.showModal();
});

els.closeDrawer.addEventListener("click", () => els.drawer.close());

// A click on the dimmed area beside the panel closes it.
els.drawer.addEventListener("click", (event) => {
  if (event.target === els.drawer) els.drawer.close();
});

async function copyText(button, text) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Nukopijuota";
  } catch {
    button.textContent = "Nepavyko";
  }
  setTimeout(() => (button.textContent = label), 1500);
}

els.thread.addEventListener("click", (event) => {
  const codeButton = event.target.closest("[data-copy]");
  if (codeButton) {
    copyText(codeButton, codeButton.closest(".code")?.querySelector("code")?.textContent ?? "");
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const node = button.closest(".msg.ai");
  if (button.dataset.action === "copy") {
    copyText(button, node.turn.answer);
  } else if (button.dataset.action === "retry" && !activeRequest) {
    // Asks the last question again, in whichever mode is selected now.
    const chat = currentChat();
    if (chat.turns.at(-1) !== node.turn) return;
    chat.turns.pop();
    node.previousElementSibling.remove();
    node.remove();
    send(node.turn.user, node.turn.attachments ?? []);
  }
});

// ---------- start ----------

async function start() {
  try {
    const response = await api("/api/config");
    config = await response.json();
  } catch (err) {
    els.notice.hidden = false;
    els.notice.textContent = `Nepavyko pasiekti serverio: ${err.message}`;
    return;
  }
  // First run on the user's own computer: nothing works until a key is
  // entered, so go straight to the page where that is done.
  if (config.setup && !config.providers.some((p) => p.configured) && !sessionStorage.getItem("trijule.setup-seen")) {
    sessionStorage.setItem("trijule.setup-seen", "1");
    window.location.replace("/nustatymai.html");
    return;
  }
  // Without internet and without a local model there is nobody to chat
  // with, but the game workshop works: start there.
  // In the one-window version the window itself says what is missing.
  if (config.offline && !config.galutine && !config.providers.some((p) => p.configured) && !sessionStorage.getItem("trijule.offline-seen")) {
    sessionStorage.setItem("trijule.offline-seen", "1");
    window.location.replace("/zaidimai.html");
    return;
  }
  els.settings.hidden = !config.setup;
  labels = { ...Object.fromEntries(config.providers.map((p) => [p.id, p.label])), calc: "Skaičiuotuvas" };
  if (!config.modes.some((m) => m.id === state.mode)) state.mode = "chat";
  if (!config.depths.some((d) => d.id === state.depth)) state.depth = "auto";
  els.depth.replaceChildren(
    ...config.depths.map((depth) => {
      const option = el("option", "", depth.label);
      option.value = depth.id;
      return option;
    }),
  );
  els.depth.value = state.depth;
  renderBudget();
  renderModes();
  renderThread();
  updateSend();
}

start();

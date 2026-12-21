import { renderMarkdown } from "/markdown.js";

const STORE_KEY = "trijule.v1";
const PASSWORD_KEY = "trijule.password";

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
};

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
};

let config = { modes: [], providers: [] };
let labels = {};
let state = load();
let activeRequest = null;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && Array.isArray(saved.chats)) return saved;
  } catch {
    // Unreadable saved state: start fresh.
  }
  return { mode: "chat", current: null, chats: [] };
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

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- server ----------

async function api(path, options = {}) {
  for (;;) {
    const password = localStorage.getItem(PASSWORD_KEY);
    const response = await fetch(path, {
      ...options,
      headers: {
        ...options.headers,
        ...(password ? { Authorization: `Bearer ${password}` } : {}),
      },
    });
    if (response.status !== 401) return response;
    const entered = window.prompt("Įveskite Trijulės slaptažodį:");
    if (!entered) throw new Error("Reikalingas slaptažodis.");
    localStorage.setItem(PASSWORD_KEY, entered);
  }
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
      item.append(el("small", "", provider.configured ? provider.model : "neprijungtas"));
      return item;
    }),
  );

  els.examples.replaceChildren(
    ...(EXAMPLES[state.mode] ?? []).map((text) => {
      const button = el("button", "", text);
      button.type = "button";
      button.addEventListener("click", () => send(text));
      return button;
    }),
  );

  const missing = config.providers.filter((p) => !p.configured);
  els.notice.hidden = missing.length === 0;
  if (missing.length === config.providers.length) {
    els.notice.innerHTML =
      "Neprijungtas nė vienas modelis. Įrašykite API raktus į <code>.env</code> failą ir paleiskite serverį iš naujo.";
  } else if (missing.length) {
    els.notice.textContent = `Neprijungta: ${missing
      .map((p) => p.label)
      .join(", ")}. Trijulė veikia su turimais modeliais; pilnam sujungimui pridėkite trūkstamus raktus.`;
  }
}

function chipState(turn, id) {
  return turn.chips?.[id] ?? "idle";
}

function renderTurn(turn, node) {
  const order = [turn.lead, ...(turn.advisors ?? [])].filter(Boolean);

  const chips = el("div", "chips");
  for (const id of order) {
    const status = chipState(turn, id);
    const chip = el("span", `chip ${status}${id === turn.lead ? " lead" : ""}`);
    chip.dataset.p = id;
    chip.append(el("span", "dot"), el("span", "", labels[id] ?? id));
    if (id === turn.lead) chip.append(el("em", "", "· atsako"));
    if (status === "error") {
      chip.append(el("em", "", "· nepavyko"));
      chip.title = turn.errors?.[id] ?? "";
    }
    chips.append(chip);
  }

  const answer = el("div", "answer md");
  if (turn.answer) {
    answer.innerHTML = renderMarkdown(turn.answer);
  } else if (turn.pending) {
    const waitingOnAdvisors = (turn.advisors ?? []).some((id) => chipState(turn, id) === "working");
    answer.append(
      el("p", "waiting", waitingOnAdvisors ? "Modeliai rašo juodraščius…" : "Rašomas atsakymas…"),
    );
  }

  node.replaceChildren(chips, answer);

  if (turn.truncated) {
    node.append(el("p", "error-line", "Atsakymas pasiekė ilgio ribą ir buvo nutrauktas."));
  }
  if (turn.error) node.append(el("p", "error-line", turn.error));

  if (!turn.pending) {
    const actions = el("div", "actions");
    if (turn.answer) {
      const copy = el("button", "", "Kopijuoti");
      copy.type = "button";
      copy.dataset.action = "copy";
      actions.append(copy);
    }
    const retry = el("button", "", "Bandyti dar kartą");
    retry.type = "button";
    retry.dataset.action = "retry";
    actions.append(retry);
    node.append(actions);
  }

  const drafts = Object.entries(turn.drafts ?? {}).filter(([, text]) => text.trim());
  if (drafts.length) {
    const details = el("details", "drafts");
    details.open = Boolean(turn.draftsOpen);
    details.addEventListener("toggle", () => {
      turn.draftsOpen = details.open;
    });
    details.append(el("summary", "", `Kitų modelių juodraščiai (${drafts.length})`));
    for (const [id, text] of drafts) {
      const draft = el("div", "draft");
      draft.dataset.p = id;
      draft.append(el("h4", "", labels[id] ?? id));
      const body = el("div", "md");
      body.innerHTML = renderMarkdown(text);
      draft.append(body);
      details.append(draft);
    }
    node.append(details);
  }
}

function renderThread() {
  els.thread.replaceChildren();
  for (const turn of currentChat().turns) appendTurn(turn);
  renderWelcome();
  scrollToBottom();
}

function appendTurn(turn) {
  els.thread.append(el("li", "msg user", turn.user));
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
    messages.push({ role: "user", content: turn.user });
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
  els.send.disabled = !activeRequest && els.input.value.trim() === "";
}

async function send(text) {
  const content = text.trim();
  if (!content || activeRequest) return;

  const chat = currentChat();
  const messages = [...history(chat), { role: "user", content }];
  const turn = { user: content, mode: state.mode, answer: "", drafts: {}, chips: {}, pending: true };
  chat.turns.push(turn);
  chat.title ||= content.length > 60 ? `${content.slice(0, 60)}…` : content;
  chat.updated = Date.now();
  els.input.value = "";
  resizeInput();
  els.welcome.hidden = true;
  const node = appendTurn(turn);
  scrollToBottom();

  let frame = 0;
  const repaint = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const stick = nearBottom();
      renderTurn(turn, node);
      if (stick) scrollToBottom();
    });
  };

  const controller = new AbortController();
  activeRequest = controller;
  setBusy(true);

  try {
    const response = await api("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: turn.mode, messages }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error ?? `Serverio klaida (${response.status}).`);
    }

    await readEvents(response, (name, data) => {
      switch (name) {
        case "plan":
          turn.lead = data.lead;
          turn.advisors = data.advisors;
          if (data.advisors.length === 0) turn.chips[data.lead] = "working";
          break;
        case "advisor":
          turn.chips[data.id] = data.state === "start" ? "working" : data.state;
          if (data.state === "error") (turn.errors ??= {})[data.id] = data.error;
          if (turn.advisors.every((id) => ["done", "error"].includes(turn.chips[id]))) {
            turn.chips[turn.lead] = "working";
          }
          break;
        case "advisor_delta":
          turn.drafts[data.id] = (turn.drafts[data.id] ?? "") + data.text;
          break;
        case "lead":
          turn.advisors = [turn.lead, ...turn.advisors.filter((id) => id !== data.id)];
          turn.lead = data.id;
          turn.chips[data.id] = "working";
          break;
        case "lead_failed":
          turn.chips[data.id] = "error";
          (turn.errors ??= {})[data.id] = data.error;
          break;
        case "final_delta":
          turn.answer += data.text;
          break;
        case "done":
          turn.chips[data.lead] = "done";
          turn.truncated = data.truncated;
          break;
        case "error":
          turn.error = data.message;
          break;
      }
      repaint();
    });
  } catch (err) {
    if (err.name !== "AbortError") turn.error = err.message;
  } finally {
    turn.pending = false;
    for (const id of Object.keys(turn.chips)) {
      if (turn.chips[id] === "working") turn.chips[id] = turn.answer ? "done" : "idle";
    }
    // The lead's own advisor draft is superseded by its final answer.
    if (turn.lead) delete turn.drafts[turn.lead];
    if (!turn.answer && !turn.error) turn.error = "Sustabdyta.";
    activeRequest = null;
    setBusy(false);
    if (frame) cancelAnimationFrame(frame);
    const stick = nearBottom();
    renderTurn(turn, node);
    if (stick) scrollToBottom();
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
    send(node.turn.user);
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
  labels = Object.fromEntries(config.providers.map((p) => [p.id, p.label]));
  if (!config.modes.some((m) => m.id === state.mode)) state.mode = "chat";
  renderModes();
  renderThread();
  updateSend();
}

start();

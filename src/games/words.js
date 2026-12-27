// A team word game: one player explains the word on the screen without
// saying it, the team guesses, and a timer runs. The genre is an old party
// game; the rules, the name and the look here are this app's own.
import { wordList } from "./wordlists.js";

// Points a team earns for one round.
export function roundPoints(results, skipPenalty) {
  let points = 0;
  for (const result of results) points += result.guessed ? 1 : skipPenalty ? -1 : 0;
  return points;
}

// The index of the winning team, or -1 while there is none: someone must
// have reached the target and be alone in the lead.
export function findWinner(scores, target) {
  const best = Math.max(...scores);
  if (best < target) return -1;
  const leaders = scores.map((score, index) => (score === best ? index : -1)).filter((index) => index >= 0);
  return leaders.length === 1 ? leaders[0] : -1;
}

function mount(root, config, text) {
  const state = { scores: config.teams.map(() => 0), team: 0, turns: 0, deck: [], results: [], timer: 0 };

  function draw() {
    if (state.deck.length === 0) state.deck = shuffle(config.words);
    return state.deck.pop();
  }

  function scoreboard() {
    return h(
      "div",
      { class: "panel scores" },
      config.teams.map((name, index) =>
        h("div", { class: "row spread" + (index === state.team ? " now" : "") }, h("span", {}, name), h("span", { class: "stat" }, String(state.scores[index]))),
      ),
    );
  }

  function show(...children) {
    clearInterval(state.timer);
    put(root, h("h1", {}, config.title), ...children);
  }

  function start() {
    state.scores = config.teams.map(() => 0);
    state.team = 0;
    state.turns = 0;
    show(
      h("p", { class: "muted" }, fill(text.rules, { seconds: config.seconds, target: config.target })),
      config.skipPenalty ? h("p", { class: "muted" }, text.penalty) : null,
      scoreboard(),
      h("div", { class: "row center" }, h("button", { class: "main big", onclick: ready }, text.start)),
    );
  }

  function ready() {
    show(
      scoreboard(),
      h("div", { class: "panel center" }, h("p", { class: "muted" }, text.explains), h("h2", {}, config.teams[state.team]), h("p", { class: "muted" }, text.passDevice)),
      h("div", { class: "row center" }, h("button", { class: "main big", onclick: play }, text.go)),
    );
  }

  function play() {
    state.results = [];
    const ends = Date.now() + config.seconds * 1000;
    const word = h("div", { class: "word pop" });
    const clock = h("span", { class: "stat" });
    const bar = h("div", { class: "bar" }, h("i"));
    let current = draw();
    const next = (guessed) => {
      state.results.push({ word: current, guessed });
      current = draw();
      word.textContent = current;
      word.classList.remove("pop");
      void word.offsetWidth;
      word.classList.add("pop");
    };
    const tick = () => {
      const left = Math.max(0, ends - Date.now());
      clock.textContent = String(Math.ceil(left / 1000));
      bar.firstChild.style.width = (left / (config.seconds * 10)).toFixed(1) + "%";
      if (left === 0) review();
    };
    word.textContent = current;
    show(
      h("div", { class: "row spread" }, h("span", {}, config.teams[state.team]), clock),
      bar,
      h("div", { class: "panel center" }, word),
      h(
        "div",
        { class: "row center" },
        h("button", { class: "big", onclick: () => next(false) }, text.skip),
        h("button", { class: "main big", onclick: () => next(true) }, text.guessed),
      ),
    );
    tick();
    state.timer = setInterval(tick, 200);
  }

  // After the round the team can correct a word marked wrongly in the rush.
  function review() {
    const total = h("span", { class: "stat" });
    const refresh = () => (total.textContent = String(roundPoints(state.results, config.skipPenalty)));
    const list = h(
      "div",
      { class: "panel review" },
      state.results.length === 0 ? h("p", { class: "muted" }, text.nothing) : null,
      state.results.map((result) => {
        const toggle = h("button", {
          onclick: () => {
            result.guessed = !result.guessed;
            toggle.textContent = result.guessed ? "✓" : "✗";
            toggle.className = result.guessed ? "main" : "";
            refresh();
          },
          class: result.guessed ? "main" : "",
          "aria-label": text.change,
        }, result.guessed ? "✓" : "✗");
        return h("div", { class: "row spread" }, h("span", {}, result.word), toggle);
      }),
    );
    refresh();
    show(
      h("h2", {}, text.timeUp),
      list,
      h("div", { class: "row spread" }, h("span", {}, text.roundPoints), total),
      h("div", { class: "row center" }, h("button", { class: "main big", onclick: finishRound }, text.next)),
    );
  }

  function finishRound() {
    state.scores[state.team] += roundPoints(state.results, config.skipPenalty);
    state.turns += 1;
    state.team = state.turns % config.teams.length;
    // A winner is named only once every team has had the same number of turns.
    const winner = state.team === 0 ? findWinner(state.scores, config.target) : -1;
    if (winner === -1) return ready();
    state.team = winner;
    show(
      h("div", { class: "panel center" }, h("p", { class: "muted" }, text.wins), h("h2", {}, config.teams[winner])),
      scoreboard(),
      h("div", { class: "row center" }, h("button", { class: "main big", onclick: start }, text.again)),
    );
  }

  start();
}

const css = `
.scores .row{padding:6px 0}.scores .row+.row{border-top:1px solid var(--line)}.scores .now span:first-child{font-weight:700}
.word{font-size:clamp(34px,10vw,60px);font-weight:700;line-height:1.1;padding:26px 0;overflow-wrap:anywhere}
.bar{height:10px;border-radius:99px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent);width:100%}
.review .row{padding:4px 0}.review button{min-height:36px;padding:4px 14px}
`;

export default {
  id: "words",
  name: "Žodžių aiškinimas",
  summary: "Komandos pakaitomis aiškina žodžius jų nepasakydamos, kol baigiasi laikas.",
  defaultTitle: { lt: "Paaiškink žodį", en: "Explain the word" },
  css,
  logic: [roundPoints, findWinner],
  mount,
  options: [
    { key: "teams", label: "Komandos (po vieną eilutėje)", type: "lines", min: 2, max: 6, maxLength: 30, default: { lt: ["Pirma komanda", "Antra komanda"], en: ["Team one", "Team two"] } },
    { key: "seconds", label: "Raundo trukmė, sek.", type: "number", min: 20, max: 180, default: 60 },
    { key: "target", label: "Iki kiek taškų žaidžiama", type: "number", min: 5, max: 200, default: 30 },
    { key: "skipPenalty", label: "Už praleistą žodį atimamas taškas", type: "bool", default: true },
    { key: "words", label: "Savi žodžiai (po vieną eilutėje; palikus tuščią – įdėtieji)", type: "lines", min: 0, max: 2000, maxLength: 40, default: [] },
  ],
  // Too few own words would repeat within a round, so the built-in list is used.
  finish(config) {
    if (config.words.length < 20) config.words = wordList(config.lang);
  },
  strings: {
    lt: {
      noscript: "Šiam žaidimui reikia įjungto JavaScript.",
      rules: "Vienas komandos narys mato žodį ir aiškina jį kitais žodžiais, kiti spėja. Raundas trunka {seconds} sek. Žaidžiama iki {target} taškų.",
      penalty: "Už atspėtą žodį – taškas, už praleistą taškas atimamas.",
      start: "Pradėti žaidimą",
      explains: "Dabar aiškina",
      passDevice: "Perduokite įrenginį aiškinančiam žaidėjui. Kiti ekrano nemato.",
      go: "Pradėti raundą",
      skip: "Praleisti",
      guessed: "Atspėta",
      timeUp: "Laikas baigėsi",
      nothing: "Šiame raunde žodžių nebuvo.",
      change: "Pakeisti",
      roundPoints: "Raundo taškai",
      next: "Toliau",
      wins: "Laimėjo",
      again: "Žaisti dar kartą",
    },
    en: {
      noscript: "This game needs JavaScript.",
      rules: "One player sees the word and explains it in other words; the team guesses. A round lasts {seconds} seconds. First to {target} points wins.",
      penalty: "A guessed word scores a point; a skipped one costs a point.",
      start: "Start the game",
      explains: "Explaining now",
      passDevice: "Hand the device to the player who explains. The others must not see the screen.",
      go: "Start the round",
      skip: "Skip",
      guessed: "Guessed",
      timeUp: "Time is up",
      nothing: "No words this round.",
      change: "Change",
      roundPoints: "Points this round",
      next: "Next",
      wins: "The winner is",
      again: "Play again",
    },
  },
};

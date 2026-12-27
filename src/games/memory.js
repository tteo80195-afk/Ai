// Pairs: cards lie face down, two are turned at a time, a matching pair stays
// open and earns a point and another go.

// In the page these helpers are copied in by name; here they are imported so
// that the same functions can be tested in Node.
import { shuffle } from "./kit.js";

export function symbolSet(name) {
  const sets = {
    fruit: "🍎 🍐 🍊 🍋 🍉 🍇 🍓 🍒 🍑 🥝 🍍 🥥 🥕 🌽 🍄 🥜 🍆 🥑",
    animals: "🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🦉 🦄",
    signs: "▲ ● ■ ◆ ★ ♥ ♣ ♠ ✚ ☀ ☂ ☘ ✿ ♫ ☾ ⚑ ✈ ⚓",
  };
  return (sets[name] || sets.fruit).split(" ");
}

// The shuffled cards for a game of `pairs` pairs.
export function dealPairs(symbols, pairs) {
  const chosen = shuffle(symbols).slice(0, pairs);
  return shuffle([...chosen, ...chosen]).map((symbol, index) => ({ index, symbol }));
}

// Who leads: the indexes of the players with the most pairs.
export function leaders(scores) {
  const best = Math.max(...scores);
  return scores.map((score, index) => (score === best ? index : -1)).filter((index) => index >= 0);
}

function mount(root, config, text) {
  let cards, open, found, scores, player, moves, locked;

  function start() {
    cards = dealPairs(symbolSet(config.set), config.pairs);
    open = [];
    found = new Set();
    scores = Array.from({ length: config.players }, () => 0);
    player = 0;
    moves = 0;
    locked = false;
    render();
  }

  function turn(card) {
    if (locked || found.has(card.index) || open.includes(card)) return;
    open.push(card);
    if (open.length === 2) {
      moves += 1;
      if (open[0].symbol === open[1].symbol) {
        open.forEach((c) => found.add(c.index));
        scores[player] += 1;
        open = [];
      } else {
        locked = true;
        setTimeout(() => {
          open = [];
          player = (player + 1) % config.players;
          locked = false;
          render();
        }, 900);
      }
    }
    render();
  }

  function render() {
    const done = found.size === cards.length;
    const status = done
      ? config.players === 1
        ? fill(text.solved, { moves })
        : leaders(scores).length === 1
          ? fill(text.wins, { player: leaders(scores)[0] + 1 })
          : text.draw
      : config.players === 1
        ? fill(text.moves, { moves })
        : fill(text.turn, { player: player + 1 });
    put(root, 
      h("h1", {}, config.title),
      h(
        "div",
        { class: "row spread" },
        h("span", { "aria-live": "polite" }, status),
        config.players > 1 ? h("span", { class: "stat" }, scores.join(" : ")) : null,
      ),
      h(
        "div",
        { class: "board" },
        cards.map((card) => {
          const shown = found.has(card.index) || open.includes(card);
          return h(
            "button",
            { class: "tile" + (shown ? " shown" : "") + (found.has(card.index) ? " found" : ""), onclick: () => turn(card), "aria-label": shown ? card.symbol : text.hidden },
            shown ? card.symbol : "",
          );
        }),
      ),
      h("div", { class: "row center" }, h("button", { class: done ? "main big" : "", onclick: start }, done ? text.again : text.restart)),
    );
  }

  start();
}

const css = `
.board{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:8px}
.tile{aspect-ratio:1;min-height:0;padding:0;border-radius:12px;font-size:34px;background:var(--accent);border-color:var(--accent);color:var(--ink)}
.tile.shown{background:var(--surface);border-color:var(--line)}
.tile.found{opacity:.55}
`;

export default {
  id: "memory",
  name: "Atminties kortos",
  summary: "Atverskite po dvi korteles ir raskite visas poras. Vienam arba keliems žaidėjams.",
  defaultTitle: { lt: "Atminties kortos", en: "Memory cards" },
  css,
  logic: [symbolSet, dealPairs, leaders],
  mount,
  options: [
    { key: "pairs", label: "Porų skaičius", type: "number", min: 4, max: 18, default: 8 },
    { key: "players", label: "Žaidėjų skaičius", type: "number", min: 1, max: 4, default: 2 },
    { key: "set", label: "Paveikslėliai", type: "select", default: "fruit", choices: [["fruit", "Vaisiai ir daržovės"], ["animals", "Gyvūnai"], ["signs", "Ženklai"]] },
  ],
  strings: {
    lt: {
      noscript: "Šiam žaidimui reikia įjungto JavaScript.",
      turn: "Eina {player} žaidėjas",
      moves: "Ėjimų: {moves}",
      solved: "Visos poros rastos per {moves} ėjimų!",
      wins: "Laimėjo {player} žaidėjas!",
      draw: "Lygiosios!",
      hidden: "Užversta kortelė",
      again: "Žaisti dar kartą",
      restart: "Pradėti iš naujo",
    },
    en: {
      noscript: "This game needs JavaScript.",
      turn: "Player {player} to move",
      moves: "Moves: {moves}",
      solved: "All pairs found in {moves} moves!",
      wins: "Player {player} wins!",
      draw: "It is a draw!",
      hidden: "Face-down card",
      again: "Play again",
      restart: "Start over",
    },
  },
};

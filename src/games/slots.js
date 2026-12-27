// A three-reel fruit machine, for play chips only.

// In the page these helpers are copied in by name; here they are imported so
// that the same functions can be tested in Node.
import { randomInt } from "./kit.js";

// One reel: each symbol appears as often as it should come up.
export function reelStrip() {
  const counts = { "🍒": 6, "🍋": 5, "🍊": 5, "🍇": 4, "🔔": 3, "⭐": 2, "7️⃣": 1 };
  return Object.entries(counts).flatMap(([symbol, count]) => Array(count).fill(symbol));
}

// What three matching symbols pay, as a multiple of the bet.
export function payTable() {
  return { "🍒": 10, "🍋": 12, "🍊": 15, "🍇": 25, "🔔": 50, "⭐": 100, "7️⃣": 300 };
}

// What a spin pays back, the stake included in the multiple: three of a
// kind by the table; cherries on the first two reels three times the bet; a
// cherry on the first reel alone returns the bet.
export function slotPayout(symbols, bet) {
  const [first, second, third] = symbols;
  if (first === second && second === third) return bet * payTable()[first];
  if (first === "🍒" && second === "🍒") return bet * 3;
  if (first === "🍒") return bet;
  return 0;
}

export function spinReels() {
  const strip = reelStrip();
  return [0, 1, 2].map(() => strip[randomInt(strip.length)]);
}

function mount(root, config, text) {
  const saved = store("trijule-automatas-" + config.title);
  let chips = saved.get(config.chips);
  let bet = config.minBet;
  let shown = ["🍒", "🍋", "🍊"];
  let spinning = false;
  let message = text.ready;

  const money = (amount) => Number(amount).toLocaleString(config.lang);

  function spin() {
    spinning = true;
    chips -= bet;
    message = "";
    const result = spinReels();
    const strip = reelStrip();
    const started = Date.now();
    const roll = setInterval(() => {
      const elapsed = Date.now() - started;
      shown = result.map((symbol, reel) => (elapsed >= 600 + reel * 350 ? symbol : strip[randomInt(strip.length)]));
      if (elapsed >= 1300) {
        clearInterval(roll);
        const pays = slotPayout(result, bet);
        chips += pays;
        saved.set(chips);
        message = pays > 0 ? fill(text.won, { amount: money(pays) }) : text.lost;
        spinning = false;
      }
      render();
    }, 80);
  }

  function render() {
    put(root, 
      h("h1", {}, config.title),
      h("div", { class: "row spread" }, h("span", {}, text.chips + ": ", h("b", { class: "stat" }, money(chips))), h("span", {}, text.bet + ": ", h("b", { class: "stat" }, money(bet)))),
      h("div", { class: "panel reels", "aria-live": "polite" }, shown.map((symbol) => h("div", { class: "reel" }, symbol))),
      h("p", { class: "center" }, h("b", {}, message || "\u00a0")),
      h(
        "div",
        { class: "row center" },
        [1, 2, 5, 10].map((times) => {
          const amount = times * config.minBet;
          return h("button", { class: bet === amount ? "on" : "", disabled: spinning, onclick: () => ((bet = amount), render()) }, money(amount));
        }),
        h("button", { class: "main big", disabled: spinning || bet > chips, onclick: spin }, text.spin),
      ),
      !spinning && chips < config.minBet ? h("div", { class: "row center" }, h("button", { onclick: () => ((chips = config.chips), saved.set(chips), render()) }, text.refill)) : null,
      h(
        "div",
        { class: "panel pays" },
        h("h2", {}, text.pays),
        Object.entries(payTable())
          .reverse()
          .map(([symbol, times]) => h("div", { class: "row spread" }, h("span", {}, symbol + " " + symbol + " " + symbol), h("span", { class: "stat" }, "× " + times))),
        h("div", { class: "row spread" }, h("span", {}, "🍒 🍒 ·"), h("span", { class: "stat" }, "× 3")),
        h("div", { class: "row spread" }, h("span", {}, "🍒 · ·"), h("span", { class: "stat" }, "× 1")),
      ),
      h("p", { class: "note" }, text.playMoney),
    );
  }

  render();
}

const css = `
.reels{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:14px}
.reel{aspect-ratio:1;display:grid;place-items:center;font-size:clamp(44px,14vw,84px);background:#fff;border-radius:12px;border:1px solid var(--line)}
.pays .row{padding:3px 0;font-size:15px}.pays h2{font-size:16px;margin-bottom:6px}
`;

export default {
  id: "slots",
  name: "Vaisių automatas",
  summary: "Trijų būgnų automatas su vaisiais ir išmokų lentele. Žaidžiama žaidimo žetonais.",
  defaultTitle: { lt: "Vaisių automatas", en: "Fruit machine" },
  css,
  logic: [reelStrip, payTable, slotPayout, spinReels],
  mount,
  options: [
    { key: "chips", label: "Pradiniai žetonai", type: "number", min: 100, max: 100000, default: 500 },
    { key: "minBet", label: "Mažiausias statymas", type: "number", min: 1, max: 1000, default: 5 },
  ],
  defaultTheme: "dark",
  strings: {
    lt: {
      noscript: "Šiam žaidimui reikia įjungto JavaScript.",
      chips: "Žetonai",
      bet: "Statymas",
      ready: "Pasirinkite statymą ir sukite",
      spin: "Sukti",
      refill: "Gauti naujų žetonų",
      won: "Laimėjote! Gaunate {amount}.",
      lost: "Šįkart nieko.",
      pays: "Išmokos (statymo kartotiniai)",
      playMoney: "Žaidžiama tik žaidimo žetonais. Tikri pinigai nenaudojami ir nelaimimi.",
    },
    en: {
      noscript: "This game needs JavaScript.",
      chips: "Chips",
      bet: "Bet",
      ready: "Choose a bet and spin",
      spin: "Spin",
      refill: "Get new chips",
      won: "You win! You get {amount}.",
      lost: "Nothing this time.",
      pays: "Payouts (multiples of the bet)",
      playMoney: "Played with play chips only. No real money is used or won.",
    },
  },
};

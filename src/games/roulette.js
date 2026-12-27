// Roulette with one zero, for play chips only.

export function isRed(number) {
  return [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(number);
}

// Whether a bet wins on the number that came up. Zero wins only for a bet
// on zero itself.
export function betWins(bet, number) {
  if (bet.kind === "number") return bet.value === number;
  if (number === 0) return false;
  switch (bet.kind) {
    case "red":
      return isRed(number);
    case "black":
      return !isRed(number);
    case "odd":
      return number % 2 === 1;
    case "even":
      return number % 2 === 0;
    case "low":
      return number <= 18;
    case "high":
      return number >= 19;
    case "dozen":
      return Math.ceil(number / 12) === bet.value;
    case "column":
      return ((number - 1) % 3) + 1 === bet.value;
    default:
      return false;
  }
}

// Winnings per chip staked: 35 to 1 on a number, 2 to 1 on a dozen or a
// column, even money on the rest.
export function betOdds(kind) {
  return kind === "number" ? 35 : kind === "dozen" || kind === "column" ? 2 : 1;
}

// What all bets together pay back, stakes of winning bets included.
export function settleBets(bets, number) {
  let pays = 0;
  for (const bet of bets) if (betWins(bet, number)) pays += bet.amount * (betOdds(bet.kind) + 1);
  return pays;
}

function mount(root, config, text) {
  const saved = store("trijule-rulete-" + config.title);
  let chips = saved.get(config.chips);
  let bets = [];
  let chip = config.minBet;
  let last = null;
  let history = [];
  let spinning = false;
  let message = text.placeBets;

  const money = (amount) => Number(amount).toLocaleString(config.lang);
  const staked = () => bets.reduce((sum, bet) => sum + bet.amount, 0);
  const tone = (number) => (number === 0 ? "green" : isRed(number) ? "red" : "black");

  function place(kind, value) {
    if (spinning || chip > chips) return;
    const same = bets.find((bet) => bet.kind === kind && bet.value === value);
    if (same) same.amount += chip;
    else bets.push({ kind, value, amount: chip });
    chips -= chip;
    render();
  }

  function clear() {
    chips += staked();
    bets = [];
    render();
  }

  function spin() {
    spinning = true;
    const result = randomInt(37);
    const stop = Date.now() + 1500;
    const roll = setInterval(() => {
      last = Date.now() < stop ? randomInt(37) : result;
      if (Date.now() >= stop) {
        clearInterval(roll);
        const pays = settleBets(bets, result);
        chips += pays;
        saved.set(chips);
        message = pays > 0 ? fill(text.won, { amount: money(pays) }) : text.lost;
        history = [result, ...history].slice(0, 12);
        bets = [];
        spinning = false;
      }
      render();
    }, 90);
  }

  function cell(label, kind, value, extra) {
    const bet = bets.find((b) => b.kind === kind && b.value === value);
    return h("button", { class: "cell " + (extra || ""), disabled: spinning, onclick: () => place(kind, value) }, label, bet ? h("i", {}, money(bet.amount)) : null);
  }

  function render() {
    const numbers = [];
    for (let row = 3; row >= 1; row--) {
      for (let column = 0; column < 12; column++) {
        const number = column * 3 + row;
        numbers.push(cell(String(number), "number", number, tone(number)));
      }
      numbers.push(cell("2:1", "column", row, "side"));
    }
    put(root, 
      h("h1", {}, config.title),
      h("div", { class: "row spread" }, h("span", {}, text.chips + ": ", h("b", { class: "stat" }, money(chips))), h("span", {}, text.staked + ": ", h("b", { class: "stat" }, money(staked())))),
      h(
        "div",
        { class: "row center" },
        h("div", { class: "result " + (last === null ? "" : tone(last)), "aria-live": "polite" }, last === null ? "–" : String(last)),
        h("div", { class: "history" }, history.map((number) => h("span", { class: tone(number) }, String(number)))),
      ),
      h("p", { class: "center" }, h("b", {}, message)),
      h(
        "div",
        { class: "scroll" },
        h("div", { class: "grid" }, cell("0", "number", 0, "green zero"), numbers),
        h("div", { class: "outside three" }, [1, 2, 3].map((dozen) => cell(text.dozens[dozen - 1], "dozen", dozen, "side"))),
        h(
          "div",
          { class: "outside six" },
          cell("1–18", "low", undefined, "side"),
          cell(text.even, "even", undefined, "side"),
          cell(text.red, "red", undefined, "red"),
          cell(text.black, "black", undefined, "black"),
          cell(text.odd, "odd", undefined, "side"),
          cell("19–36", "high", undefined, "side"),
        ),
      ),
      h(
        "div",
        { class: "row center" },
        h("span", { class: "muted" }, text.chip + ":"),
        [1, 5, 10, 50].map((times) => {
          const amount = times * config.minBet;
          return h("button", { class: chip === amount ? "on" : "", onclick: () => ((chip = amount), render()) }, money(amount));
        }),
      ),
      h(
        "div",
        { class: "row center" },
        h("button", { disabled: spinning || bets.length === 0, onclick: clear }, text.clear),
        h("button", { class: "main big", disabled: spinning || bets.length === 0, onclick: spin }, text.spin),
      ),
      !spinning && bets.length === 0 && chips < config.minBet
        ? h("div", { class: "row center" }, h("button", { onclick: () => ((chips = config.chips), saved.set(chips), render()) }, text.refill))
        : null,
      h("p", { class: "note" }, text.playMoney),
    );
  }

  render();
}

const css = `
.scroll{overflow-x:auto}.grid,.outside{min-width:560px;display:grid;gap:3px}
.grid{grid-template-columns:repeat(14,1fr);grid-template-rows:repeat(3,44px)}
.outside{margin-top:3px;padding:0 calc((100% + 3px)/14) 0 calc((100% + 3px)/14)}.three{grid-template-columns:repeat(3,1fr)}.six{grid-template-columns:repeat(6,1fr)}
.cell{position:relative;min-height:44px;padding:0;border-radius:6px;font-weight:600;color:#fff;border-color:transparent}
.cell.zero{grid-row:1/4}.cell.red,.result.red,.history .red{background:#c62828}.cell.black,.result.black,.history .black{background:#1b1b1b}.cell.green,.result.green,.history .green{background:#1f8a4c}
.cell.side{background:var(--surface);color:var(--ink);border-color:var(--line);font-weight:500;font-size:15px}
.cell i{position:absolute;right:2px;top:2px;min-width:20px;padding:0 4px;border-radius:99px;background:#ffd54a;color:#1b1b1b;font:700 11px/18px system-ui}
.result{width:76px;height:76px;border-radius:50%;display:grid;place-items:center;font-size:32px;font-weight:700;color:#fff;background:var(--line)}
.history{display:flex;flex-wrap:wrap;gap:4px;max-width:260px}.history span{min-width:28px;padding:2px 6px;border-radius:6px;color:#fff;font-size:14px;text-align:center}
`;

export default {
  id: "roulette",
  name: "Ruletė",
  summary: "Ruletė su vienu nuliu: statymai ant skaičių, spalvų, tuzinų ir stulpelių. Žaidžiama žaidimo žetonais.",
  defaultTitle: { lt: "Ruletė", en: "Roulette" },
  css,
  logic: [isRed, betWins, betOdds, settleBets],
  mount,
  options: [
    { key: "chips", label: "Pradiniai žetonai", type: "number", min: 100, max: 100000, default: 1000 },
    { key: "minBet", label: "Mažiausias žetonas", type: "number", min: 1, max: 1000, default: 5 },
  ],
  defaultTheme: "felt",
  strings: {
    lt: {
      noscript: "Šiam žaidimui reikia įjungto JavaScript.",
      chips: "Žetonai",
      staked: "Pastatyta",
      placeBets: "Spustelėkite langelį, kad pastatytumėte žetoną",
      chip: "Žetonas",
      clear: "Atsiimti statymus",
      spin: "Sukti",
      refill: "Gauti naujų žetonų",
      won: "Laimėjote! Gaunate {amount}.",
      lost: "Šįkart nepasisekė.",
      red: "Raudona",
      black: "Juoda",
      even: "Lyginis",
      odd: "Nelyginis",
      dozens: ["1–12", "13–24", "25–36"],
      playMoney: "Žaidžiama tik žaidimo žetonais. Tikri pinigai nenaudojami ir nelaimimi.",
    },
    en: {
      noscript: "This game needs JavaScript.",
      chips: "Chips",
      staked: "Staked",
      placeBets: "Click a square to place a chip",
      chip: "Chip",
      clear: "Take bets back",
      spin: "Spin",
      refill: "Get new chips",
      won: "You win! You get {amount}.",
      lost: "No luck this time.",
      red: "Red",
      black: "Black",
      even: "Even",
      odd: "Odd",
      dozens: ["1–12", "13–24", "25–36"],
      playMoney: "Played with play chips only. No real money is used or won.",
    },
  },
};

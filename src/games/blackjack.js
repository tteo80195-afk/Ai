// Twenty-one against the dealer, for play chips only.

// In the page these helpers are copied in by name; here they are imported so
// that the same functions can be tested in Node.
import { shuffle } from "./kit.js";

export function newShoe(decks) {
  const cards = [];
  for (let deck = 0; deck < decks; deck++) {
    for (const suit of ["♠", "♥", "♦", "♣"]) {
      for (const rank of ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]) cards.push({ rank, suit });
    }
  }
  return shuffle(cards);
}

// The best total of a hand, and whether an ace in it still counts as 11.
export function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === "A") {
      aces += 1;
      total += 11;
    } else {
      total += ["J", "Q", "K"].includes(card.rank) ? 10 : Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 };
}

export function isBlackjack(cards) {
  return cards.length === 2 && handValue(cards).total === 21;
}

export function dealerShouldHit(cards, hitSoft17) {
  const value = handValue(cards);
  return value.total < 17 || (hitSoft17 && value.total === 17 && value.soft);
}

// What a finished hand pays back for a stake of `bet`, the stake included:
// nothing for a loss, the stake for a tie, twice it for a win and two and a
// half times it for a natural twenty-one.
export function settle(player, dealer, bet) {
  const mine = handValue(player).total;
  const theirs = handValue(dealer).total;
  if (mine > 21) return { outcome: "bust", pays: 0 };
  if (isBlackjack(player)) return isBlackjack(dealer) ? { outcome: "push", pays: bet } : { outcome: "blackjack", pays: bet * 2.5 };
  if (isBlackjack(dealer)) return { outcome: "lose", pays: 0 };
  if (theirs > 21 || mine > theirs) return { outcome: "win", pays: bet * 2 };
  return mine === theirs ? { outcome: "push", pays: bet } : { outcome: "lose", pays: 0 };
}

function mount(root, config, text) {
  const saved = store("trijule-21-" + config.title);
  let chips = saved.get(config.chips);
  let shoe = newShoe(config.decks);
  let bet = 0;
  let player = [];
  let dealer = [];
  let phase = "bet";
  let message = text.placeBet;

  const money = (amount) => Number(amount).toLocaleString(config.lang);
  const take = () => {
    if (shoe.length < 15) shoe = newShoe(config.decks);
    return shoe.pop();
  };
  const face = (card, hidden) =>
    h("div", { class: "card pop" + (hidden ? " back" : "") + (card.suit === "♥" || card.suit === "♦" ? " red" : "") }, h("span", {}, card.rank), h("span", {}, card.suit));

  function deal() {
    chips -= bet;
    player = [take(), take()];
    dealer = [take(), take()];
    phase = "play";
    message = text.yourMove;
    if (isBlackjack(player) || isBlackjack(dealer)) finish();
    else render();
  }

  function hit() {
    player.push(take());
    if (handValue(player).total >= 21) stand();
    else render();
  }

  function double() {
    chips -= bet;
    bet *= 2;
    player.push(take());
    stand();
  }

  function stand() {
    if (handValue(player).total <= 21) while (dealerShouldHit(dealer, config.hitSoft17)) dealer.push(take());
    finish();
  }

  function finish() {
    const result = settle(player, dealer, bet);
    chips += result.pays;
    saved.set(chips);
    message = fill(text[result.outcome], { amount: money(result.pays) });
    phase = "done";
    render();
  }

  function next() {
    bet = 0;
    player = [];
    dealer = [];
    phase = "bet";
    message = text.placeBet;
    render();
  }

  function render() {
    const hideHole = phase === "play";
    const steps = [1, 5, 10, 50].map((times) => times * config.minBet);
    put(root, 
      h("h1", {}, config.title),
      h("div", { class: "row spread" }, h("span", {}, text.chips + ": ", h("b", { class: "stat" }, money(chips))), h("span", {}, text.bet + ": ", h("b", { class: "stat" }, money(bet)))),
      h(
        "div",
        { class: "panel table" },
        h("p", { class: "muted" }, text.dealer + (dealer.length && !hideHole ? " · " + handValue(dealer).total : "")),
        h("div", { class: "cards" }, dealer.map((card, index) => face(card, hideHole && index === 1))),
        h("p", { class: "muted" }, text.you + (player.length ? " · " + handValue(player).total : "")),
        h("div", { class: "cards" }, player.map((card) => face(card, false))),
      ),
      h("p", { class: "center", "aria-live": "polite" }, h("b", {}, message)),
      phase === "bet"
        ? h(
            "div",
            { class: "row center" },
            steps.map((step) => h("button", { disabled: bet + step > chips, onclick: () => ((bet += step), render()) }, "+" + money(step))),
            h("button", { disabled: bet === 0, onclick: () => ((bet = 0), render()) }, text.clear),
            h("button", { class: "main big", disabled: bet < config.minBet, onclick: deal }, text.deal),
          )
        : phase === "play"
          ? h(
              "div",
              { class: "row center" },
              h("button", { class: "main big", onclick: hit }, text.hit),
              h("button", { class: "big", onclick: stand }, text.stand),
              h("button", { disabled: player.length !== 2 || chips < bet, onclick: double }, text.double),
            )
          : h("div", { class: "row center" }, h("button", { class: "main big", onclick: next }, text.next)),
      phase === "bet" && chips < config.minBet
        ? h("div", { class: "row center" }, h("button", { onclick: () => ((chips = config.chips), saved.set(chips), render()) }, text.refill))
        : null,
      h("p", { class: "note" }, text.playMoney),
    );
  }

  render();
}

const css = `.table{display:flex;flex-direction:column;gap:8px}`;

export default {
  id: "blackjack",
  name: "Dvidešimt vienas",
  summary: "Kortų žaidimas prieš dalytoją: surinkite arčiau 21 nei jis, bet neperžengę. Žaidžiama žaidimo žetonais.",
  defaultTitle: { lt: "Dvidešimt vienas", en: "Twenty-one" },
  css,
  logic: [newShoe, handValue, isBlackjack, dealerShouldHit, settle],
  mount,
  options: [
    { key: "chips", label: "Pradiniai žetonai", type: "number", min: 100, max: 100000, default: 1000 },
    { key: "minBet", label: "Mažiausias statymas", type: "number", min: 1, max: 1000, default: 10 },
    { key: "decks", label: "Kaladžių skaičius", type: "number", min: 1, max: 6, default: 4 },
    { key: "hitSoft17", label: "Dalytojas ima kortą turėdamas „minkštą“ 17", type: "bool", default: false },
  ],
  defaultTheme: "felt",
  strings: {
    lt: {
      noscript: "Šiam žaidimui reikia įjungto JavaScript.",
      chips: "Žetonai",
      bet: "Statymas",
      dealer: "Dalytojas",
      you: "Jūs",
      placeBet: "Pasirinkite statymą",
      yourMove: "Jūsų ėjimas",
      clear: "Valyti",
      deal: "Dalyti",
      hit: "Imti kortą",
      stand: "Užtenka",
      double: "Dvigubinti",
      next: "Kitas dalijimas",
      refill: "Gauti naujų žetonų",
      bust: "Per daug! Statymas pralaimėtas.",
      lose: "Laimėjo dalytojas.",
      push: "Lygiosios. Statymas grąžintas.",
      win: "Laimėjote! Gaunate {amount}.",
      blackjack: "Dvidešimt vienas iš dviejų kortų! Gaunate {amount}.",
      playMoney: "Žaidžiama tik žaidimo žetonais. Tikri pinigai nenaudojami ir nelaimimi.",
    },
    en: {
      noscript: "This game needs JavaScript.",
      chips: "Chips",
      bet: "Bet",
      dealer: "Dealer",
      you: "You",
      placeBet: "Choose your bet",
      yourMove: "Your move",
      clear: "Clear",
      deal: "Deal",
      hit: "Hit",
      stand: "Stand",
      double: "Double",
      next: "Next hand",
      refill: "Get new chips",
      bust: "Bust! The bet is lost.",
      lose: "The dealer wins.",
      push: "A tie. The bet is returned.",
      win: "You win! You get {amount}.",
      blackjack: "Twenty-one with two cards! You get {amount}.",
      playMoney: "Played with play chips only. No real money is used or won.",
    },
  },
};

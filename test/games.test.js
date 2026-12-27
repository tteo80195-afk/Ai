import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { GAMES, buildGame, interpret, listGames, normalizeOptions } from "../src/games/index.js";
import { randomInt, shuffle, scriptJson } from "../src/games/kit.js";
import { wordList } from "../src/games/wordlists.js";
import { findWinner, roundPoints } from "../src/games/words.js";
import { dealPairs, leaders, symbolSet } from "../src/games/memory.js";
import { dealerShouldHit, handValue, isBlackjack, newShoe, settle } from "../src/games/blackjack.js";
import { betOdds, betWins, isRed, settleBets } from "../src/games/roulette.js";
import { payTable, reelStrip, slotPayout } from "../src/games/slots.js";
import { post, startApp } from "./helpers/app.js";

const cards = (text) => text.split(" ").map((rank) => ({ rank, suit: "♠" }));

test("every game builds into one self-contained page", () => {
  assert.deepEqual(Object.keys(GAMES), ["words", "memory", "blackjack", "roulette", "slots"]);
  for (const lang of ["lt", "en"]) {
    for (const id of Object.keys(GAMES)) {
      const { html, filename, title } = buildGame(id, { lang });
      assert.match(filename, /^[a-z0-9-]+\.html$/);
      assert.ok(title.length > 0);
      // Nothing is fetched from anywhere: no addresses, no network calls.
      assert.doesNotMatch(html, /https?:\/\/|\/\/[a-z]|fetch\(|XMLHttpRequest|WebSocket|import\(|<link|<img|src=/i, `${id}/${lang}`);
      assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'/);
      assert.match(html, new RegExp(`<html lang="${lang}">`));
      // The script in the page is valid JavaScript.
      const script = /<script>([\s\S]*)<\/script>/.exec(html)[1];
      assert.doesNotThrow(() => new vm.Script(script), `${id}/${lang}`);
      // Both languages have the same texts.
      assert.deepEqual(Object.keys(GAMES[id].strings.lt).sort(), Object.keys(GAMES[id].strings.en).sort(), id);
    }
  }
  assert.equal(buildGame("chess", {}), null);
  assert.equal(buildGame("constructor", {}), null);
});

test("what the user types cannot become markup or script in the game", () => {
  const nasty = '</script><script>alert(1)</script><img src=x onerror=alert(2)>';
  const { html, config } = buildGame("words", {
    title: nasty,
    teams: [nasty, "B\u2028komanda", "  ", "C"],
    words: Array.from({ length: 25 }, (_, index) => `žodis${index}</script>`),
    accent: 'red;}</style><script>alert(3)</script>',
    theme: "<b>",
    lang: "<script>",
  });
  assert.equal(html.match(/<script>/g).length, 1);
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.doesNotMatch(html, /<img|onerror=alert\(2\)>|<\/style><script>/);
  assert.match(html, /<title>&lt;\/script&gt;&lt;script&gt;alert\(1\)/);
  // The settings fall back to safe defaults.
  assert.deepEqual([config.accent, config.theme, config.lang], ["#2c6fbb", "light", "lt"]);
  assert.equal(config.teams.length, 3);
  assert.equal(scriptJson("</script>&\u2028"), '"\\u003c/script\\u003e\\u0026\\u2028"');
});

test("settings are kept within their limits", () => {
  const game = GAMES.blackjack;
  assert.deepEqual(
    (({ chips, minBet, decks, hitSoft17 }) => ({ chips, minBet, decks, hitSoft17 }))(normalizeOptions(game, { chips: 1e12, minBet: -5, decks: "2.6", hitSoft17: "yes" })),
    { chips: 100000, minBet: 1, decks: 3, hitSoft17: false },
  );
  assert.equal(normalizeOptions(game, { chips: "daug" }).chips, 1000);
  assert.equal(normalizeOptions(game, {}).theme, "felt");
  assert.equal(normalizeOptions(game, { title: "x".repeat(200) }).title.length, 60);
  // Too few own words would repeat, so the built-in list is used instead.
  assert.equal(normalizeOptions(GAMES.words, { words: ["a", "b"] }).words.length, wordList("lt").length);
  assert.equal(normalizeOptions(GAMES.words, { words: Array.from({ length: 30 }, (_, i) => `w${i}`), lang: "en" }).words.length, 30);
  assert.deepEqual(normalizeOptions(GAMES.words, { teams: ["Viena"] }).teams, ["Pirma komanda", "Antra komanda"]);
  assert.equal(normalizeOptions(GAMES.words, { lang: "en" }).title, "Explain the word");
  assert.ok(wordList("lt").length >= 150 && wordList("en").length >= 150);
  assert.ok(listGames().every((game) => game.options[0].key === "title" && game.options.every((option) => "lt" in option.default)));
});

test("shuffling is fair and uses every card once", () => {
  const counts = Array(6).fill(0);
  for (let i = 0; i < 12000; i++) counts[randomInt(6)] += 1;
  assert.ok(counts.every((count) => count > 1800 && count < 2200), counts.join(","));
  const first = Array(4).fill(0);
  for (let i = 0; i < 8000; i++) first[shuffle([0, 1, 2, 3])[0]] += 1;
  assert.ok(first.every((count) => count > 1800 && count < 2200), first.join(","));
  assert.deepEqual(shuffle([3, 1, 2]).sort(), [1, 2, 3]);
});

test("word game: points and the winner", () => {
  const round = [{ guessed: true }, { guessed: true }, { guessed: false }];
  assert.equal(roundPoints(round, true), 1);
  assert.equal(roundPoints(round, false), 2);
  assert.equal(roundPoints([], true), 0);
  assert.equal(findWinner([12, 29], 30), -1);
  assert.equal(findWinner([12, 31], 30), 1);
  // Two teams level at the top play on.
  assert.equal(findWinner([31, 31, 4], 30), -1);
});

test("memory: every symbol is dealt exactly twice", () => {
  for (const set of ["fruit", "animals", "signs"]) {
    assert.equal(new Set(symbolSet(set)).size, 18, set);
    const dealt = dealPairs(symbolSet(set), 18);
    const tally = {};
    for (const card of dealt) tally[card.symbol] = (tally[card.symbol] ?? 0) + 1;
    assert.equal(dealt.length, 36);
    assert.ok(Object.values(tally).every((count) => count === 2));
  }
  assert.equal(dealPairs(symbolSet("fruit"), 4).length, 8);
  assert.deepEqual(leaders([2, 5, 5]), [1, 2]);
});

test("twenty-one: hand values, the dealer's rule and what each result pays", () => {
  assert.deepEqual(handValue(cards("A K")), { total: 21, soft: true });
  assert.deepEqual(handValue(cards("A A 9")), { total: 21, soft: true });
  assert.deepEqual(handValue(cards("A 6 K")), { total: 17, soft: false });
  assert.deepEqual(handValue(cards("10 9 5")), { total: 24, soft: false });
  assert.equal(isBlackjack(cards("A Q")), true);
  assert.equal(isBlackjack(cards("7 7 7")), false);
  assert.equal(dealerShouldHit(cards("10 6"), false), true);
  assert.equal(dealerShouldHit(cards("A 6"), false), false);
  assert.equal(dealerShouldHit(cards("A 6"), true), true);
  assert.equal(dealerShouldHit(cards("10 7"), true), false);

  assert.deepEqual(settle(cards("A K"), cards("10 9"), 10), { outcome: "blackjack", pays: 25 });
  assert.deepEqual(settle(cards("A K"), cards("A Q"), 10), { outcome: "push", pays: 10 });
  assert.deepEqual(settle(cards("10 9 5"), cards("10 6 9"), 10), { outcome: "bust", pays: 0 });
  assert.deepEqual(settle(cards("10 9"), cards("10 6 9"), 10), { outcome: "win", pays: 20 });
  assert.deepEqual(settle(cards("10 9"), cards("10 8"), 10), { outcome: "win", pays: 20 });
  assert.deepEqual(settle(cards("10 8"), cards("10 8"), 10), { outcome: "push", pays: 10 });
  assert.deepEqual(settle(cards("10 7"), cards("10 8"), 10), { outcome: "lose", pays: 0 });
  // Twenty-one from three cards loses to the dealer's natural.
  assert.deepEqual(settle(cards("7 7 7"), cards("A K"), 10), { outcome: "lose", pays: 0 });

  const shoe = newShoe(2);
  assert.equal(shoe.length, 104);
  assert.equal(shoe.filter((card) => card.rank === "A" && card.suit === "♥").length, 2);
});

test("roulette: which bets win and what they pay", () => {
  assert.equal([...Array(37).keys()].filter(isRed).length, 18);
  assert.equal(isRed(0), false);
  // Zero beats every bet except a bet on zero.
  for (const kind of ["red", "black", "odd", "even", "low", "high"]) assert.equal(betWins({ kind }, 0), false, kind);
  assert.equal(betWins({ kind: "dozen", value: 1 }, 0), false);
  assert.equal(betWins({ kind: "number", value: 0 }, 0), true);
  assert.equal(betWins({ kind: "dozen", value: 2 }, 13), true);
  assert.equal(betWins({ kind: "dozen", value: 2 }, 25), false);
  assert.equal(betWins({ kind: "column", value: 3 }, 36), true);
  assert.equal(betWins({ kind: "column", value: 1 }, 34), true);
  assert.equal(betWins({ kind: "high" }, 19), true);
  assert.equal(betWins({ kind: "even" }, 18), true);
  assert.deepEqual([betOdds("number"), betOdds("dozen"), betOdds("column"), betOdds("red")], [35, 2, 2, 1]);
  const bets = [{ kind: "number", value: 17, amount: 5 }, { kind: "red", amount: 10 }, { kind: "dozen", value: 2, amount: 5 }];
  assert.equal(settleBets(bets, 17), 5 * 36 + 5 * 3);
  assert.equal(settleBets(bets, 19), 10 * 2 + 5 * 3);
  assert.equal(settleBets(bets, 0), 0);
  // Over all 37 numbers every kind of bet returns 36/37 of the stake.
  for (const bet of [{ kind: "number", value: 7 }, { kind: "red" }, { kind: "dozen", value: 3 }, { kind: "column", value: 2 }, { kind: "low" }]) {
    let back = 0;
    for (let number = 0; number <= 36; number++) back += settleBets([{ ...bet, amount: 1 }], number);
    assert.equal(back, 36, bet.kind);
  }
});

test("fruit machine: payouts, and the machine keeps a known share", () => {
  assert.equal(slotPayout(["7️⃣", "7️⃣", "7️⃣"], 5), 1500);
  assert.equal(slotPayout(["🍒", "🍒", "🍒"], 5), 50);
  assert.equal(slotPayout(["🍒", "🍒", "🍋"], 5), 15);
  assert.equal(slotPayout(["🍒", "🍋", "🍒"], 5), 5);
  assert.equal(slotPayout(["🍋", "🍒", "🍒"], 5), 0);
  const strip = reelStrip();
  assert.deepEqual(Object.keys(payTable()).sort(), [...new Set(strip)].sort());
  // Every combination of stops, each equally likely.
  let back = 0;
  for (const a of strip) for (const b of strip) for (const c of strip) back += slotPayout([a, b, c], 1);
  const returned = back / strip.length ** 3;
  assert.ok(returned > 0.8 && returned < 0.9, String(returned));
});

test("a request in plain words is read into a game and its settings", () => {
  const party = interpret("Sukurk žodžių aiškinimo žaidimą „Vakarėlio žodžiai“ 3 komandoms, raundas 45 sek., iki 20 taškų, raudoną, be baudos");
  assert.equal(party.type, "words");
  assert.deepEqual(party.options, { title: "Vakarėlio žodžiai", accent: "#c0392b", teams: ["1 komanda", "2 komanda", "3 komanda"], seconds: 45, target: 20, skipPenalty: false });
  assert.ok(party.understood.includes("komandų: 3"));
  assert.deepEqual(interpret("a word game in English, 2 minutes per round").options, { lang: "en", seconds: 120 });

  // "Casino" and "cards" are broad: one game is built, the others are offered.
  assert.deepEqual([interpret("kazino žaidimas tamsiu fonu su 5000 žetonų").type, interpret("kazino").alternatives], ["roulette", ["blackjack", "slots"]]);
  assert.deepEqual(interpret("kazino žaidimas tamsiu fonu su 5000 žetonų").options, { theme: "dark", chips: 5000 });
  assert.deepEqual([interpret("kortų žaidimas").type, interpret("kortų žaidimas").alternatives], ["blackjack", ["memory"]]);
  assert.equal(interpret("ruletė su žaliu stalu").type, "roulette");
  assert.equal(interpret("vaisių automatas").type, "slots");
  assert.deepEqual(interpret("atminties žaidimas su gyvūnais, 12 porų, 3 žaidėjams").options, { pairs: 12, players: 3, set: "animals" });
  assert.deepEqual(interpret("noriu šachmatų"), { type: null, options: {}, understood: [], alternatives: ["words", "memory", "blackjack", "roulette", "slots"] });
  assert.equal(interpret(undefined).type, null);
  // Whatever is read still goes through the limits.
  assert.equal(buildGame("words", interpret("žodžių žaidimas 99999 sek").options).config.seconds, 180);
});

test("workshop over HTTP: list, read a request, build, and a sandboxed preview", async (t) => {
  // No keys at all: the workshop needs none.
  const url = await startApp(t, {});
  const send = (path, body) => fetch(`${url}/api/games/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const { games } = await (await fetch(`${url}/api/games`)).json();
  assert.deepEqual(games.map((game) => game.id), ["words", "memory", "blackjack", "roulette", "slots"]);
  assert.equal((await (await send("interpret", { description: "ruletė" })).json()).type, "roulette");

  const built = await (await send("build", { type: "slots", options: { title: "Mano automatas", chips: 250 } })).json();
  assert.deepEqual([built.title, built.filename], ["Mano automatas", "mano-automatas.html"]);
  assert.match(built.html, /"chips":250/);

  const preview = await fetch(`${url}/zaidimo-perziura/${built.previewId}`);
  assert.equal(await preview.text(), built.html);
  // The preview runs as a stranger to the app: sandboxed, and unable to request anything.
  assert.match(preview.headers.get("content-security-policy"), /default-src 'none'.*sandbox allow-scripts; frame-ancestors 'self'/);
  assert.equal(preview.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal((await fetch(`${url}/zaidimo-perziura/${"0".repeat(24)}`)).status, 404);
  assert.equal((await fetch(`${url}/zaidimo-perziura/../server.js`)).status, 404);

  for (const body of [{ type: "chess" }, { type: ["slots"] }, { type: "slots", options: "x" }, { type: "slots", options: [] }, {}]) {
    assert.equal((await send("build", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await send("interpret", { description: 5 })).status, 400);
  assert.equal((await post(url, null)).status, 400);
  // The workshop page itself is served under the app's strict policy.
  const page = await fetch(`${url}/zaidimai.html`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
});

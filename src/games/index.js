// The game workshop: turns a choice of game and a handful of settings, or a
// sentence describing what is wanted, into one finished HTML file. No model
// and no internet are involved; the games are built from the code in this
// folder.
import { COMMON_OPTIONS, page } from "./kit.js";
import words from "./words.js";
import memory from "./memory.js";
import blackjack from "./blackjack.js";
import roulette from "./roulette.js";
import slots from "./slots.js";

export const GAMES = { words, memory, blackjack, roulette, slots };

const clean = (text) => String(text).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();

function defaultOf(option, game, lang) {
  if (option.key === "title") return game.defaultTitle[lang];
  if (option.key === "theme") return game.defaultTheme ?? option.default;
  const value = option.default;
  return value && typeof value === "object" && !Array.isArray(value) ? value[lang] : value;
}

// Every setting checked and brought within its limits; anything missing or
// unusable falls back to the game's default.
export function normalizeOptions(game, raw = {}) {
  const lang = raw.lang === "en" ? "en" : "lt";
  const config = { type: game.id, lang };
  for (const option of [...game.options, ...COMMON_OPTIONS]) {
    const fallback = defaultOf(option, game, lang);
    const given = raw[option.key];
    let value = fallback;
    if (option.type === "text") {
      const text = typeof given === "string" ? clean(given).slice(0, option.maxLength) : "";
      value = text || fallback;
    } else if (option.type === "number") {
      const number = Math.round(Number(given));
      value = given !== undefined && given !== null && given !== "" && Number.isFinite(number) ? Math.min(option.max, Math.max(option.min, number)) : fallback;
    } else if (option.type === "bool") {
      value = typeof given === "boolean" ? given : fallback;
    } else if (option.type === "select") {
      value = option.choices.some(([key]) => key === given) ? given : fallback;
    } else if (option.type === "color") {
      value = typeof given === "string" && /^#[0-9a-f]{6}$/i.test(given) ? given.toLowerCase() : fallback;
    } else if (option.type === "lines") {
      const lines = (Array.isArray(given) ? given : typeof given === "string" ? given.split("\n") : [])
        .filter((line) => typeof line === "string")
        .map((line) => clean(line).slice(0, option.maxLength))
        .filter(Boolean);
      const unique = [...new Set(lines)].slice(0, option.max);
      value = unique.length >= Math.max(1, option.min) ? unique : fallback;
    }
    config[option.key] = value;
  }
  game.finish?.(config);
  return config;
}

function fileName(title) {
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return `${slug || "zaidimas"}.html`;
}

// Builds the game. Resolves to null for a type that does not exist.
export function buildGame(type, options) {
  const game = Object.hasOwn(GAMES, type) ? GAMES[type] : null;
  if (!game) return null;
  const config = normalizeOptions(game, options);
  const html = page({ game, config, strings: game.strings[config.lang] });
  return { type, title: config.title, filename: fileName(config.title), config, html };
}

// What the workshop page needs to draw its form.
export function listGames() {
  return Object.values(GAMES).map((game) => ({
    id: game.id,
    name: game.name,
    summary: game.summary,
    options: [...COMMON_OPTIONS.slice(0, 1), ...game.options, ...COMMON_OPTIONS.slice(1)].map((option) => ({
      ...option,
      default: { lt: defaultOf(option, game, "lt"), en: defaultOf(option, game, "en") },
    })),
  }));
}

// ---------- from a description ----------

const KINDS = [
  ["words", /žodž|aiškin|alias|spėlio|paaiškin|komand|word game|explain|guess the word|charades|taboo/iu],
  ["memory", /atmint|por(as|ų|os)\b|memory|pairs|matching/iu],
  ["blackjack", /\b21\b|dvidešimt vien|akis\b|blackjack|black jack|twenty.?one/iu],
  ["roulette", /rulet|roulette/iu],
  ["slots", /automat|vaisi|būgn|slot|fruit machine|one.armed/iu],
];
const BROAD = [
  [/kazino|casino|lošim|gambl/iu, ["roulette", "blackjack", "slots"]],
  [/kort|card/iu, ["blackjack", "memory"]],
];
const COLOURS = [
  [/raudon|\bred\b/iu, "#c0392b", "raudona"],
  [/mėlyn|\bblue\b/iu, "#2c6fbb", "mėlyna"],
  [/žali|\bgreen\b/iu, "#2e8b57", "žalia"],
  [/violetin|purpur|purple|violet/iu, "#7d4bc2", "violetinė"],
  [/oranžin|orange/iu, "#d9772b", "oranžinė"],
  [/rožin|pink/iu, "#d6457f", "rožinė"],
  [/auksin|geltona|gold|yellow/iu, "#c79a1e", "auksinė"],
];

const number = (text, pattern) => {
  const match = pattern.exec(text);
  return match ? Number(match[1]) : null;
};

// Reads a free-text request and works out which game and which settings it
// asks for. `understood` says, in the user's terms, what was recognised, so
// that nothing is assumed silently; `alternatives` are other games the
// request could also mean.
export function interpret(description) {
  const text = clean(description ?? "").slice(0, 2000);
  const understood = [];
  const options = {};

  let type = KINDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
  let alternatives = [];
  if (!type) {
    const broad = BROAD.find(([pattern]) => pattern.test(text));
    if (broad) [type, ...alternatives] = broad[1];
  }
  if (!type) return { type: null, options, understood, alternatives: Object.keys(GAMES) };
  understood.push(`žaidimas: ${GAMES[type].name}`);

  const title = /[„“"«]([^„“”"»]{2,60})[“”"»]/u.exec(text);
  if (title) {
    options.title = title[1];
    understood.push(`pavadinimas: ${title[1]}`);
  }
  if (/angl(ų|iš)|\benglish\b|\bin english\b/iu.test(text)) {
    options.lang = "en";
    understood.push("kalba: anglų");
  }
  const colour = COLOURS.find(([pattern]) => pattern.test(text));
  if (colour) {
    options.accent = colour[1];
    understood.push(`spalva: ${colour[2]}`);
  }
  if (/tams|juod|dark|black theme|naktin/iu.test(text)) {
    options.theme = "dark";
    understood.push("fonas: tamsus");
  }

  const take = (key, value, label) => {
    if (value !== null && Number.isFinite(value)) {
      options[key] = value;
      understood.push(`${label}: ${value}`);
    }
  };
  if (type === "words") {
    const teams = number(text, /(\d+)\s*(komand|teams?)/iu);
    if (teams !== null && teams >= 2 && teams <= 6) {
      options.teams = Array.from({ length: teams }, (_, index) => (options.lang === "en" ? `Team ${index + 1}` : `${index + 1} komanda`));
      understood.push(`komandų: ${teams}`);
    }
    const minutes = number(text, /(\d+)\s*(min)/iu);
    take("seconds", minutes !== null ? minutes * 60 : number(text, /(\d+)\s*(sek|s\b|sec)/iu), "raundo trukmė, sek.");
    take("target", number(text, /(?:iki|to|until)\s*(\d+)\s*(tašk|point)?/iu), "žaidžiama iki taškų");
    if (/be baud|neatim|no penalty|without penalty/iu.test(text)) {
      options.skipPenalty = false;
      understood.push("už praleistą žodį taškas neatimamas");
    }
  } else if (type === "memory") {
    take("pairs", number(text, /(\d+)\s*(por|pairs?)/iu), "porų");
    take("players", number(text, /(\d+)\s*(žaidėj|players?)/iu), "žaidėjų");
    if (/gyvūn|animal/iu.test(text)) options.set = "animals";
    else if (/ženkl|sign|shape|figūr/iu.test(text)) options.set = "signs";
    if (options.set) understood.push(`paveikslėliai: ${options.set === "animals" ? "gyvūnai" : "ženklai"}`);
  } else {
    take("chips", number(text, /(\d+)\s*(žeton|chips?)/iu), "pradiniai žetonai");
    take("minBet", number(text, /(?:statym\p{L}*|bet)\s*(?:nuo|from|po)?\s*(\d+)/iu), "mažiausias statymas");
  }
  return { type, options, understood, alternatives };
}

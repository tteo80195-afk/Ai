// What every generated game shares: a few helpers that run in the browser,
// the page around the game, and the escaping that keeps a title or a word
// list typed by the user from turning into markup or script.
//
// A game is one HTML file with its style and script inside it and no request
// to anywhere, so it works from a website, from disk, and without internet.
// The helper functions below are written as ordinary functions, tested in
// Node, and copied into the page as text.

// A whole number from 0 to n-1, each equally likely.
export function randomInt(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % n;
}

export function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Builds an element: h("button", { class: "big", onclick: fn }, "Text").
export function h(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "class") node.className = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

// Replaces what is shown in `root`, leaving out the parts that are absent.
export function put(root, ...children) {
  root.replaceChildren(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
}

// Remembers a value between visits where the browser allows it. In a
// sandboxed preview storage is off limits, and the game simply forgets.
export function store(key) {
  return {
    get(fallback) {
      try {
        const saved = localStorage.getItem(key);
        return saved === null ? fallback : JSON.parse(saved);
      } catch {
        return fallback;
      }
    },
    set(value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Not allowed here: nothing to do.
      }
    },
  };
}

// Fills "{name}" places in a sentence.
export function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (_, name) => (name in values ? values[name] : ""));
}

const KIT = [randomInt, shuffle, h, put, store, fill];

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

// JSON that is safe inside a <script> element.
export function scriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const THEMES = {
  light: { bg: "#f5f2ea", surface: "#ffffff", ink: "#1f1c16", muted: "#6b6558", line: "#ddd6c6" },
  dark: { bg: "#16161b", surface: "#22222a", ink: "#f0eee8", muted: "#a3a0aa", line: "#383842" },
  felt: { bg: "#0f5132", surface: "#14683f", ink: "#f4f1e6", muted: "#b9d3c2", line: "#2d8358" },
};

const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
#game{max-width:720px;margin:0 auto;padding:18px 16px 28px;min-height:100%;display:flex;flex-direction:column;gap:14px}
h1{margin:0;font-size:clamp(24px,6vw,34px);line-height:1.1;letter-spacing:-.01em}
h2{margin:0;font-size:20px}
p{margin:0}
.muted{color:var(--muted);font-size:15px}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.spread{justify-content:space-between}
.center{text-align:center;justify-content:center}
button{font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:10px 18px;min-height:44px}
button:hover:not(:disabled){border-color:var(--ink)}
button:disabled{opacity:.4;cursor:default}
button.main{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}
button.big{font-size:20px;padding:14px 26px;min-height:56px}
button.on{outline:3px solid var(--accent);outline-offset:1px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.stat{font-variant-numeric:tabular-nums;font-weight:600}
.note{font-size:13px;color:var(--muted);text-align:center;margin-top:auto;padding-top:10px}
.cards{display:flex;flex-wrap:wrap;gap:8px;min-height:104px;align-items:center}
.card{width:68px;height:98px;border-radius:9px;background:#fff;color:#1b1b1b;border:1px solid #c9c9c9;box-shadow:0 2px 5px rgb(0 0 0/.18);display:flex;flex-direction:column;justify-content:space-between;padding:6px 8px;font-weight:700;font-size:21px;line-height:1}
.card.red{color:#c62828}
.card span:last-child{align-self:flex-end;font-size:26px}
.card.back{background:repeating-linear-gradient(45deg,var(--accent),var(--accent) 6px,#ffffff33 6px,#ffffff33 12px);border-color:#fff}
.card.back span{visibility:hidden}
@media (prefers-reduced-motion:no-preference){.pop{animation:pop .25s ease-out}@keyframes pop{from{transform:scale(.85);opacity:.3}}}
`;

// The finished page. `game` supplies its own style, the pure functions it
// uses, the function that draws it, and its texts.
export function page({ game, config, strings }) {
  const theme = THEMES[config.theme] ?? THEMES.light;
  const variables = `:root{--accent:${config.accent};--bg:${theme.bg};--surface:${theme.surface};--ink:${theme.ink};--muted:${theme.muted};--line:${theme.line}}`;
  const functions = [...KIT, ...game.logic].map(String).join("\n\n");
  return `<!DOCTYPE html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>${escapeHtml(config.title)}</title>
<style>${variables}${BASE_CSS}${game.css}</style>
</head>
<body>
<main id="game"><noscript>${escapeHtml(strings.noscript)}</noscript></main>
<script>
"use strict";
${functions}

const CONFIG = ${scriptJson(config)};
const TEXT = ${scriptJson(strings)};
(${String(game.mount)})(document.getElementById("game"), CONFIG, TEXT);
</script>
</body>
</html>
`;
}

// Options every game has.
export const COMMON_OPTIONS = [
  { key: "title", label: "Pavadinimas", type: "text", maxLength: 60 },
  { key: "lang", label: "Žaidimo kalba", type: "select", default: "lt", choices: [["lt", "Lietuvių"], ["en", "Anglų"]] },
  { key: "accent", label: "Spalva", type: "color", default: "#2c6fbb" },
  { key: "theme", label: "Fonas", type: "select", default: "light", choices: [["light", "Šviesus"], ["dark", "Tamsus"], ["felt", "Žalias stalas"]] },
];

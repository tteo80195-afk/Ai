// „Kurti“: small web pages and programs written by the model on this computer.
//
// The model's text is never run here. It becomes files in one folder per
// creation, kuriniai/<name>/, and nowhere else; the browser shows them in a
// frame cut off from this program and from the network (see previewPolicy).
// A reply that is cut off or broken is not saved, and every saved version is
// kept, so that „atšaukti“ loses nothing.
import { lstat, mkdir, readFile, readdir, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { Script } from "node:vm";
import { replaceFile } from "../replace.js";
import { estimateTokens } from "../providers/local.js";

export const MAX_REQUEST_CHARS = 2000;
const MAX_FILES = 12;
const MAX_FILE_CHARS = 200000;
const MAX_OUTPUT_TOKENS = 6000;
const GENERATE_TIMEOUT_MS = 15 * 60 * 1000;

export const SYSTEM = `You write small web pages and programs that run in a browser.
Reply with whole files only. Write each file as a line with its name, then a code block:
### index.html
\`\`\`html
...
\`\`\`
Rules:
- index.html is the main file. Put all CSS and JavaScript inside it unless asked otherwise.
- There is no internet: no links to CDNs, fonts, images or scripts on other sites, no fetch.
- No build tools, no frameworks, no modules (no import or export), no iframes. Plain HTML, CSS and JavaScript.
- Every button and field must work. Keep it small and simple.
- All text the visitor sees is in the language of the request (usually Lithuanian), with correct letters. Use <meta charset="utf-8">.
- Where you must invent text (names, descriptions), keep it to a few simple words; the owner will write their own.
- When asked to change an existing program, reply with every file you change, complete from the first line to the last. Never write "..." or "the rest stays the same".`;

// ---------- names ----------

const PLAIN = { ą: "a", č: "c", ę: "e", ė: "e", į: "i", š: "s", ų: "u", ū: "u", ž: "z" };
// Names Windows keeps for itself, whatever their extension.
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE = /^[a-z0-9][a-z0-9_-]{0,50}(?:\.[a-z0-9_-]{1,20}){0,3}$/;
const WRITTEN = /\.(?:html|css|js|json|svg|txt)$/;

export const isName = (name) => typeof name === "string" && NAME.test(name) && !RESERVED.test(name);
export const isFileName = (file) => typeof file === "string" && FILE.test(file) && !RESERVED.test(file);

export function slug(text) {
  const words = text.toLowerCase().replace(/[ąčęėįšųūž]/g, (c) => PLAIN[c]).match(/[a-z0-9]+/g) ?? [];
  const filler = new Set(["sukurk", "padaryk", "parasyk", "noriu", "man", "kad", "ir", "su", "kuri", "kuris", "maza", "paprasta", "programa", "programele"]);
  const kept = words.filter((word) => !filler.has(word));
  let name = (kept.length ? kept : words).slice(0, 4).join("-").slice(0, 40).replace(/-+$/, "");
  if (!name) name = "kurinys";
  return isName(name) ? name : `k-${name}`.slice(0, 40).replace(/-+$/, "");
}

// ---------- reading the model's reply ----------

const DEFAULTS = { html: "index.html", css: "style.css", js: "script.js", javascript: "script.js" };
// The endings a block in each language may be saved under.
const FITS = { html: ["html"], css: ["css"], js: ["js"], javascript: ["js"], json: ["json"], svg: ["svg", "html"] };
// A name as written, with whatever path leads to it: a path is then refused.
const NAMED = /(?:^|[\s"'`*:(\[=#])((?:[\w.~:-]*[\/\\])*[\w.-]+\.(?:html|css|js|json|svg|txt))(?=$|[\s"'`*:)\],.])/gi;

// A line that is nothing but a file's name: „### style.css“, „**app.js**:“.
const LABEL = /^[\s#*`]*(?:(?:failas|file)\s*:?\s*)?[`*]*((?:[\w.~:-]*[\/\\])*[\w.-]+\.(?:html|css|js|json|svg|txt))[`*:\s]*$/i;

// The name a line gives a block written in `lang`. A heading means what it
// says; a sentence may mention other files („style.css liko toks pat, štai
// index.html“).
function nameIn(line, lang) {
  const label = LABEL.exec(line)?.[1];
  if (label) return label;
  const names = [...line.matchAll(NAMED)].map((found) => found[1]);
  const fits = FITS[lang];
  return (fits ? names.filter((name) => fits.includes(name.split(".").at(-1).toLowerCase())) : names).at(-1) ?? null;
}

// The files in a reply: { files: Map(name → content) } or { problem }.
export function parseReply(reply) {
  const text = reply.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const blocks = [];
  let open = null;
  let before = [];
  for (const line of lines) {
    const fence = /^\s{0,3}(`{3,}|~{3,})\s*(.*)$/.exec(line);
    if (open) {
      if (fence && fence[1][0] === open.mark[0] && fence[1].length >= open.mark.length && !fence[2].trim()) {
        blocks.push(open);
        open = null;
        before = [];
      } else open.body.push(line);
    } else if (fence) {
      const [first = ""] = fence[2].trim().split(/\s+/);
      const lang = first.toLowerCase().replace(/[^a-z].*$/, "");
      // Named on the fence itself, or on one of the two lines above it.
      const own = [...fence[2].matchAll(NAMED)].at(-1)?.[1] ?? null;
      const name = own ?? before.slice(-2).reverse().map((l) => nameIn(l, lang)).find(Boolean) ?? null;
      open = { mark: fence[1], lang, name, body: [] };
    } else if (line.trim()) before.push(line.trim());
  }
  if (open) return { problem: "atsakymas nutrūko: paskutinis failas neužbaigtas" };

  if (!blocks.length) {
    const whole = text.trim();
    if (/^<(?:!doctype html|html)[\s>]/i.test(whole) && /<\/html>$/i.test(whole)) return { files: new Map([["index.html", `${whole}\n`]]) };
    return { problem: "atsakyme nėra failų" };
  }
  const files = new Map();
  for (const block of blocks) {
    let name = block.name;
    const body = block.body.join("\n");
    if (name && FITS[block.lang] && !FITS[block.lang].includes(name.split(".").at(-1).toLowerCase())) return { problem: `bloko kalba „${block.lang}“ netinka failui „${name.slice(0, 60)}“` };
    if (!name) {
      name = DEFAULTS[block.lang] ?? (/^\s*<(?:!doctype|html)/i.test(body) ? "index.html" : null);
      // An unnamed scrap beside the files (an example, a command) is not a file.
      if (!name) continue;
      // Two unnamed blocks of one language: which one is the file is a guess.
      if (blocks.filter((other) => !other.name && DEFAULTS[other.lang] === name).length > 1) return { problem: `du blokai be failo vardo (${block.lang})` };
    }
    name = name.toLowerCase();
    if (name.includes("/") || !isFileName(name) || !WRITTEN.test(name)) return { problem: `netinkamas failo vardas „${name.slice(0, 60)}“` };
    if (files.has(name)) return { problem: `failas „${name}“ pateiktas du kartus` };
    files.set(name, `${body.replace(/\n+$/, "")}\n`);
  }
  return files.size ? { files } : { problem: "atsakyme nėra failų" };
}

// A fragment in place of a whole file, however the model says it.
const LEFT_OUT = /(?:\/\/|\/\*|<!--|\{\/\*)\s*(?:\.{3}|…)|^\s*(?:\.{3}|…)\s*$|(?:\/\/|\/\*|<!--)[^\n]{0,60}?(?:(?:rest|remaining|existing|previous|other) (?:of the )?(?:code|content|styles?|script|functions?|html|css)[^\n]{0,30}?(?:remains?|stays?|unchanged|here|same|as before)|(?:remains?|stays?|left) (?:the )?(?:same|unchanged|as (?:is|before))|lik[eęu]s[ia]{0,2} (?:kodas|dalis|turinys)|(?:kodas|dalis|funkcijos|stiliai)[^\n]{0,30}?(?:nepakeist|nesikei[cč]ia|tokie pat|toks pat|tokia pat)|kaip (?:buvo|anksčiau))/im;

// Whether every bracket of a style sheet is closed.
function unclosed(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, "");
  return bare.includes("/*") || bare.split("{").length !== bare.split("}").length;
}

// The style sheets and scripts a page asks for from its own folder.
function referenced(html) {
  const found = [];
  for (const [, tag, attributes] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(script|link)\b([^>]*)>/gi)) {
    if (tag.toLowerCase() === "link" && !/\brel\s*=\s*["']?stylesheet/i.test(attributes)) continue;
    const address = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes);
    const name = (address?.[1] ?? address?.[2] ?? address?.[3] ?? "").split(/[?#]/)[0].replace(/^\.\//, "");
    // Addresses elsewhere are for the preview to refuse and report.
    if (name && !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(name)) found.push(name.toLowerCase());
  }
  return found;
}

function scriptProblem(code, where) {
  try {
    new Script(code, { filename: where }); // parsed, never run
    return null;
  } catch (err) {
    const line = new RegExp(`${where.replace(/\./g, "\\.")}:(\\d+)`).exec(err.stack ?? "")?.[1];
    return `JavaScript klaida faile „${where}“${line ? `, ${line} eilutėje` : ""}: ${err.message}`;
  }
}

function jsonProblem(code, where) {
  try {
    JSON.parse(code);
    return null;
  } catch {
    return `failas „${where}“ nėra tvarkingas JSON`;
  }
}

// Ways to the network that the preview's policy cannot close, and frames that
// would bring them back. A small program on this computer needs none of them.
const NETWORKED = /<(?:iframe|frame|object|embed)\b|\bsrcdoc\b|\bRTCPeerConnection\b|shadowrootmode|\b(?:set|parse)HTMLUnsafe\b|createElement(?:NS)?\([^)]*["'`](?:iframe|frame|object|embed)["'`]/i;

// Why these files must not be saved, or null. `previous` are the files they
// would replace.
export function checkFiles(files, previous = new Map(), present = new Set()) {
  if (files.size > MAX_FILES) return "per daug failų";
  for (const [name, content] of files) {
    if (content.length > MAX_FILE_CHARS) return `failas „${name}“ per didelis`;
    if (!content.trim()) return `failas „${name}“ tuščias`;
    if (NETWORKED.test(content)) return `faile „${name}“ yra įdėtas rėmelis arba tiesioginis tinklo ryšys (iframe, WebRTC), o to kūriniuose neleidžiama`;
    if (LEFT_OUT.test(content)) return `vietoj viso failo „${name}“ pateikta tik dalis`;
    const old = previous.get(name);
    if (old && old.length > 1500 && content.length < old.length * 0.3) return `failas „${name}“ sutrumpėjo daugiau kaip tris kartus – panašu, kad pateikta tik dalis`;
    if (name.endsWith(".css") && unclosed(content)) return `faile „${name}“ neuždarytas skliaustas – atrodo nebaigtas`;
    if (name.endsWith(".html")) {
      const missing = referenced(content).find((wanted) => !files.has(wanted) && !present.has(wanted));
      if (missing) return `faile „${name}“ prašoma failo „${missing.slice(0, 60)}“, o jo nėra`;
      if ([...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].some((found) => unclosed(found[1]))) return `faile „${name}“ neuždarytas stiliaus skliaustas – atrodo nebaigtas`;
    }
    if (name.endsWith(".js")) {
      const problem = scriptProblem(content, name);
      if (problem) return problem;
    }
    if (name.endsWith(".json")) {
      const problem = jsonProblem(content, name);
      if (problem) return problem;
    }
    if (name.endsWith(".html")) {
      if (!/<\/html\s*>/i.test(content)) return `failas „${name}“ nebaigtas (nėra </html>)`;
      const scripts = [...content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
      if ((content.match(/<script\b/gi)?.length ?? 0) > scripts.length) return `faile „${name}“ neuždarytas <script>`;
      for (const [, attributes, code] of scripts) {
        const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1]?.toLowerCase() ?? "";
        if (type === "module") return `faile „${name}“ naudojami moduliai, o jie neveikia atidarius failą iš aplanko`;
        if (type.endsWith("json")) {
          const problem = jsonProblem(code, name);
          if (problem) return problem;
        } else if (!type || type.endsWith("javascript")) {
          const problem = scriptProblem(code, name);
          if (problem) return problem;
        }
      }
    }
  }
  return null;
}

// ---------- the folders ----------

// A file changed by hand may be saved in the old Windows code page.
export function readable(content) {
  if (typeof content === "string") return content;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    return new TextDecoder("windows-1257").decode(content);
  }
}
const same = (a, b) => b !== undefined && Buffer.from(a).equals(Buffer.from(b));

const exists = (file) => lstat(file).catch((err) => (err.code === "ENOENT" ? null : Promise.reject(err)));

export function createStudio({ root, historyRoot, provider, numCtx, timeoutMs = GENERATE_TIMEOUT_MS, open = openInSystem }) {
  let busy = false;

  // The folder of a creation, refused if it is a link leading elsewhere.
  async function folder(name, { create = false } = {}) {
    if (!isName(name)) throw new Error("Netinkamas kūrinio vardas.");
    await mkdir(root, { recursive: true });
    const dir = path.join(await realpath(root), name);
    if (create) await mkdir(dir, { recursive: true });
    const found = await exists(dir);
    if (!found) return null;
    if (!found.isDirectory() || found.isSymbolicLink() || (await realpath(dir)) !== dir) throw new Error(`Aplankas „${name}“ yra nuoroda į kitą vietą, todėl jo neliečiu.`);
    return dir;
  }

  // The creation's text files as they are on disk now, byte for byte. Windows
  // does not tell „Style.css“ from „style.css“, so neither does this.
  async function onDisk(dir) {
    const files = new Map();
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const name = entry.name.toLowerCase();
      if (!entry.isFile() || !isFileName(name) || !WRITTEN.test(name) || files.has(name)) continue;
      files.set(name, await readFile(path.join(dir, entry.name)));
    }
    return files;
  }

  const stateFile = (name) => path.join(historyRoot, name, "state.json");
  async function state(name) {
    try {
      const value = JSON.parse(await readFile(stateFile(name), "utf8"));
      if (Array.isArray(value?.versions)) return value;
    } catch (err) {
      if (err.code !== "ENOENT" && !(err instanceof SyntaxError)) throw err;
    }
    return { current: null, versions: [] };
  }
  async function writeState(name, value) {
    await mkdir(path.dirname(stateFile(name)), { recursive: true });
    const temporary = `${stateFile(name)}.tmp`;
    await writeFile(temporary, JSON.stringify(value, null, 1));
    await replaceFile(temporary, stateFile(name));
  }
  async function versionFiles(name, number) {
    const entry = (await state(name)).versions.find((v) => v.n === number);
    const files = new Map();
    for (const file of entry?.files ?? []) files.set(file, await readFile(path.join(historyRoot, name, String(number), file)));
    return files;
  }
  // Keeps a copy of `files` as a new version. It becomes the current one only
  // when `current` is set: after it has reached the folder.
  async function keep(name, files, request, now, { current = true } = {}) {
    const value = await state(name);
    // Never over an old copy, even if the record of it has been damaged.
    const numbers = (await readdir(path.join(historyRoot, name)).catch(() => [])).map(Number).filter(Number.isInteger);
    const n = Math.max(0, ...numbers, ...value.versions.map((v) => v.n)) + 1;
    const dir = path.join(historyRoot, name, String(n));
    await mkdir(dir, { recursive: true });
    for (const [file, content] of files) await writeFile(path.join(dir, file), content);
    value.versions.push({ n, parent: value.current, at: now, request, files: [...files.keys()] });
    if (current) value.current = n;
    await writeState(name, value);
    return n;
  }
  const makeCurrent = async (name, current) => writeState(name, { ...(await state(name)), current });

  const differs = (a, b) => a.size !== b.size || [...a].some(([file, content]) => !same(content, b.get(file)));

  // What the reader changed by hand in the folder is kept as a version too.
  async function keepHandEdits(name, dir) {
    const value = await state(name);
    const disk = await onDisk(dir);
    if (!disk.size) return disk;
    if (value.current === null || differs(await versionFiles(name, value.current), disk)) await keep(name, disk, "pakeista ranka aplanke", new Date().toISOString());
    return disk;
  }

  // Puts `files` into the folder and removes those of `dropped` that are not
  // among them; anything else there is left alone. All or nothing: if one file
  // cannot be written, the others are put back as they were.
  async function apply(dir, files, dropped = []) {
    const names = (await readdir(dir)).map((entry) => [entry.toLowerCase(), entry]);
    const onName = (file) => path.join(dir, names.find(([lower]) => lower === file)?.[1] ?? file);
    const gone = [...dropped].filter((file) => !files.has(file));
    const before = new Map();
    for (const file of [...files.keys(), ...gone]) {
      const found = await exists(onName(file));
      if (found && !found.isFile()) throw new Error(`„${file}“ aplanke nėra paprastas failas, todėl jo neliečiu.`);
      before.set(file, found ? await readFile(onName(file)) : null);
    }
    const temporary = (file) => path.join(dir, `.${file}.${process.pid}.tmp`);
    const changed = [];
    try {
      for (const [file, content] of files) await writeFile(temporary(file), content);
      for (const file of files.keys()) {
        await replaceFile(temporary(file), onName(file));
        changed.push(file);
      }
      for (const file of gone) {
        await unlink(onName(file)).catch((err) => err.code !== "ENOENT" && Promise.reject(err));
        changed.push(file);
      }
    } catch (err) {
      for (const file of changed) {
        const old = before.get(file);
        await (old === null ? unlink(onName(file)) : writeFile(onName(file), old)).catch(() => {});
      }
      throw new Error(`Nepavyko įrašyti failų (${err.code ?? err.message}). Ar jie neatidaryti kitoje programoje ir ar diske yra vietos?`);
    } finally {
      for (const file of files.keys()) await rm(temporary(file), { force: true });
    }
  }

  // Changes to the folders happen one after another.
  let queue = Promise.resolve();
  const inTurn = (work) => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };

  async function list() {
    await mkdir(root, { recursive: true });
    const found = [];
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !isName(entry.name)) continue;
      const value = await state(entry.name);
      const last = value.versions.find((v) => v.n === value.current);
      found.push({ name: entry.name, updated: last?.at ?? null });
    }
    return found.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  }

  async function read(name) {
    const dir = await folder(name);
    if (!dir) return null;
    const value = await state(name);
    const current = value.versions.find((v) => v.n === value.current);
    const files = await onDisk(dir);
    return {
      name,
      folder: path.join("kuriniai", name),
      files: [...files.keys()],
      canUndo: current?.parent != null,
      requests: value.versions.filter((v) => v.n <= (value.current ?? 0)).map((v) => v.request),
    };
  }

  const undo = (name) => inTurn(() => takeBack(name));

  async function takeBack(name) {
    const dir = await folder(name);
    if (!dir) return null;
    await keepHandEdits(name, dir);
    const value = await state(name);
    const current = value.versions.find((v) => v.n === value.current);
    if (current?.parent == null) return read(name);
    await apply(dir, await versionFiles(name, current.parent), current.files);
    await makeCurrent(name, current.parent);
    return read(name);
  }

  async function newName(wanted) {
    const base = slug(wanted);
    for (let at = 1; ; at += 1) {
      const name = at === 1 ? base : `${base.slice(0, 36).replace(/-+$/, "")}-${at}`;
      if (!(await exists(path.join(root, name))) && !(await exists(path.join(historyRoot, name)))) return name;
    }
  }

  // One request to the model and what it gave: { files } or { problem }.
  async function attempt(request, previous, feedback, { signal, onProgress }) {
    const old = new Map([...previous].map(([file, content]) => [file, readable(content)]));
    const current = [...old].map(([file, content]) => `### ${file}\n\`\`\`${file.split(".").at(-1)}\n${content}\`\`\``).join("\n\n");
    const user = `${previous.size ? `The program as it is now:\n\n${current}\n\nChange it as follows:\n` : "Write this:\n"}${request}${feedback ? `\n\n${feedback}` : ""}`;
    const input = estimateTokens(SYSTEM) + estimateTokens(user) + 100;
    const room = Math.min(MAX_OUTPUT_TOKENS, numCtx - input - 200);
    // Changing a program means writing it out again, so that must fit.
    if (room < Math.max(1200, estimateTokens(current) * 1.1 + 400)) {
      return { problem: previous.size ? "kūrinys per didelis, kad šis modelis jį perrašytų. Pradėkite naują, mažesnį, arba keiskite jį ranka aplanke" : "prašymas per ilgas", final: true };
    }
    let written = "";
    let reported = 0;
    const reply = await provider.run({
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
      maxOutputTokens: room,
      temperature: 0.2,
      signal,
      onText(piece) {
        written += piece;
        if (written.length - reported > 40) {
          reported = written.length;
          onProgress?.({ chars: written.length, tail: written.slice(-300) });
        }
      },
    });
    if (reply.truncated) return { problem: "atsakymas nutrūko: jis per ilgas" };
    const parsed = parseReply(reply.text);
    if (parsed.problem) return parsed;
    const files = new Map([...old, ...parsed.files]);
    if (!files.has("index.html")) return { problem: "nėra pagrindinio failo index.html" };
    // Files the model did not send stay as they are, and are not judged again.
    const problem = checkFiles(parsed.files, old, new Set(files.keys()));
    if (problem) return { problem };
    const changed = new Map([...parsed.files].filter(([file, content]) => content !== old.get(file)));
    if (!changed.size) return { problem: "modelis nieko nepakeitė" };
    return { changed };
  }

  // Makes a new creation, or changes the one called `name`. Returns { name }
  // or { problem } in words for the reader; nothing is saved then.
  async function generate({ name = null, request, signal, onProgress }) {
    if (typeof request !== "string" || !request.trim() || request.length > MAX_REQUEST_CHARS) return { problem: `parašykite, ko norite (iki ${MAX_REQUEST_CHARS} ženklų)` };
    if (name !== null && !isName(name)) return { problem: "netinkamas kūrinio vardas" };
    if (busy) return { problem: "modelis jau kuria kitą dalyką – palaukite, kol baigs" };
    busy = true;
    try {
      const stop = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)].filter(Boolean));
      let dir = name ? await folder(name) : null;
      if (name && !dir) return { problem: "tokio kūrinio nėra" };
      const previous = dir ? await onDisk(dir) : new Map();
      let made = await attempt(request.trim(), previous, "", { signal: stop, onProgress });
      if (made.problem && !made.final) {
        onProgress?.({ retry: made.problem });
        made = await attempt(request.trim(), previous, `Your last reply could not be used (${made.problem}). Write the complete files again, carefully, and keep them short.`, { signal: stop, onProgress });
      }
      if (made.problem) return { problem: made.problem };
      if (stop.aborted) return { problem: "sustabdyta" };
      const target = name ?? (await newName(request));
      await inTurn(async () => {
        const fresh = !dir;
        if (fresh) dir = await folder(target, { create: true });
        else await keepHandEdits(target, dir);
        const before = await onDisk(dir);
        const version = await keep(target, new Map([...before, ...made.changed]), request.trim(), new Date().toISOString(), { current: false });
        await apply(dir, made.changed);
        await makeCurrent(target, version);
      });
      return { name: target };
    } catch (err) {
      const why = signal?.aborted ? "sustabdyta" : err.name === "TimeoutError" || err.code === "aborted" ? "modelis per ilgai neatsakė" : err.message;
      return { problem: why };
    } finally {
      busy = false;
    }
  }

  async function openFolder(name) {
    const dir = await folder(name);
    if (!dir) return false;
    open(dir);
    return true;
  }

  // A file of a creation, for the preview; null when there is none.
  async function file(name, fileName) {
    if (!isName(name) || !isFileName(fileName)) return null;
    const dir = await folder(name);
    if (!dir) return null;
    const target = path.join(dir, fileName);
    const found = await exists(target);
    if (!found?.isFile() || found.size > 5 * 1024 * 1024) return null;
    return readFile(target);
  }

  return { list, read, generate, undo, openFolder, file, get busy() { return busy; } };
}

// Shows a folder in the computer's own file window. The path is ours, built
// from a checked name, and is passed as one argument, never through a shell.
export function openInSystem(dir) {
  const [command, args] = process.platform === "win32" ? ["explorer.exe", [dir]] : process.platform === "darwin" ? ["open", [dir]] : ["xdg-open", [dir]];
  const child = spawn(command, args, { stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
}

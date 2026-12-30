// „Kurti“: small web pages and programs written by the model on this computer.
//
// The model's text is never run here. It becomes files in one folder per
// creation, kuriniai/<name>/, and nowhere else; the browser shows them in a
// frame cut off from this program and from the network (see previewPolicy).
// A reply that is cut off or broken is not saved, and every saved version is
// kept, so that „atšaukti“ loses nothing.
import { lstat, mkdir, readFile, readdir, realpath, unlink, writeFile } from "node:fs/promises";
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
// A name as written, with whatever path leads to it: a path is then refused.
const NAMED = /(?:^|[\s"'`*:(\[=#])((?:[\w.~:-]*[\/\\])*[\w.-]+\.(?:html|css|js|json|svg|txt))(?=$|[\s"'`*:)\],.])/i;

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
      const [lang = "", ...rest] = fence[2].trim().split(/\s+/);
      const name = NAMED.exec(fence[2])?.[1] ?? before.slice(-2).reverse().map((l) => NAMED.exec(l)?.[1]).find(Boolean) ?? null;
      open = { mark: fence[1], lang: lang.toLowerCase().replace(/[^a-z].*$/, ""), name, rest, body: [] };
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
    if (!name) {
      name = DEFAULTS[block.lang] ?? (/^\s*<(?:!doctype|html)/i.test(body) ? "index.html" : null);
      // An unnamed scrap beside the files (an example, a command) is not a file.
      if (!name || blocks.filter((other) => !other.name && DEFAULTS[other.lang] === name).length > 1) continue;
    }
    name = name.toLowerCase();
    if (name.includes("/") || !isFileName(name) || !WRITTEN.test(name)) return { problem: `netinkamas failo vardas „${name.slice(0, 60)}“` };
    if (files.has(name)) return { problem: `failas „${name}“ pateiktas du kartus` };
    files.set(name, `${body.replace(/\n+$/, "")}\n`);
  }
  return files.size ? { files } : { problem: "atsakyme nėra failų" };
}

// A fragment in place of a whole file, however the model says it.
const LEFT_OUT = /(?:\/\/|\/\*|<!--|\{\/\*)\s*(?:\.{3}|…)|(?:\/\/|\/\*|<!--)[^\n]{0,60}?(?:(?:rest|remaining|existing|previous|other) (?:of the )?(?:code|content|styles?|script|functions?|html|css)[^\n]{0,30}?(?:remains?|stays?|unchanged|here|same|as before)|(?:remains?|stays?|left) (?:the )?(?:same|unchanged|as (?:is|before))|lik[eę]s kodas|kaip (?:buvo|anksčiau))/i;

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
const NETWORKED = /<(?:iframe|frame|object|embed)\b|\bsrcdoc\b|\bRTCPeerConnection\b|createElement(?:NS)?\([^)]*["'`](?:iframe|frame|object|embed)["'`]/i;

// Why these files must not be saved, or null. `previous` are the files they
// would replace.
export function checkFiles(files, previous = new Map()) {
  if (files.size > MAX_FILES) return "per daug failų";
  for (const [name, content] of files) {
    if (content.length > MAX_FILE_CHARS) return `failas „${name}“ per didelis`;
    if (!content.trim()) return `failas „${name}“ tuščias`;
    if (NETWORKED.test(content)) return `faile „${name}“ yra įdėtas rėmelis arba tiesioginis tinklo ryšys (iframe, WebRTC), o to kūriniuose neleidžiama`;
    if (LEFT_OUT.test(content)) return `vietoj viso failo „${name}“ pateikta tik dalis`;
    const old = previous.get(name);
    if (old && old.length > 1500 && content.length < old.length * 0.3) return `failas „${name}“ sutrumpėjo daugiau kaip tris kartus – panašu, kad pateikta tik dalis`;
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

  // The creation's text files as they are on disk now.
  async function onDisk(dir) {
    const files = new Map();
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!entry.isFile() || !isFileName(entry.name) || !WRITTEN.test(entry.name)) continue;
      files.set(entry.name, await readFile(path.join(dir, entry.name), "utf8"));
    }
    return files;
  }

  const stateFile = (name) => path.join(historyRoot, name, "state.json");
  async function state(name) {
    try {
      return JSON.parse(await readFile(stateFile(name), "utf8"));
    } catch (err) {
      if (err.code === "ENOENT") return { current: null, versions: [] };
      throw err;
    }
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
    for (const file of entry?.files ?? []) files.set(file, await readFile(path.join(historyRoot, name, String(number), file), "utf8"));
    return files;
  }
  // Keeps a copy of `files` as a new version and returns its number.
  async function keep(name, files, request, now) {
    const value = await state(name);
    const n = value.versions.reduce((highest, v) => Math.max(highest, v.n), 0) + 1;
    const dir = path.join(historyRoot, name, String(n));
    await mkdir(dir, { recursive: true });
    for (const [file, content] of files) await writeFile(path.join(dir, file), content);
    value.versions.push({ n, parent: value.current, at: now, request, files: [...files.keys()] });
    value.current = n;
    await writeState(name, value);
    return n;
  }

  const differs = (a, b) => a.size !== b.size || [...a].some(([file, content]) => b.get(file) !== content);

  // What the reader changed by hand in the folder is kept as a version too.
  async function keepHandEdits(name, dir) {
    const value = await state(name);
    const disk = await onDisk(dir);
    if (!disk.size) return disk;
    if (value.current === null || differs(await versionFiles(name, value.current), disk)) await keep(name, disk, "pakeista ranka aplanke", new Date().toISOString());
    return disk;
  }

  // Puts `files` into the folder. Files of the version being replaced that are
  // no longer wanted are removed (their copy stays in the history); anything
  // else in the folder is left alone.
  async function apply(dir, files, replaced) {
    for (const [file, content] of files) {
      const target = path.join(dir, file);
      const found = await exists(target);
      if (found && !found.isFile()) throw new Error(`„${file}“ aplanke nėra paprastas failas, todėl jo neliečiu.`);
      const temporary = path.join(dir, `.${file}.tmp`);
      await writeFile(temporary, content, { flag: "w" });
      await replaceFile(temporary, target);
    }
    for (const file of replaced) if (!files.has(file)) await unlink(path.join(dir, file)).catch((err) => err.code !== "ENOENT" && Promise.reject(err));
  }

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

  async function undo(name) {
    const dir = await folder(name);
    if (!dir) return null;
    await keepHandEdits(name, dir);
    const value = await state(name);
    const current = value.versions.find((v) => v.n === value.current);
    if (current?.parent == null) return read(name);
    await apply(dir, await versionFiles(name, current.parent), current.files);
    await writeState(name, { ...value, current: current.parent });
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
    const current = [...previous].map(([file, content]) => `### ${file}\n\`\`\`${file.split(".").at(-1)}\n${content}\`\`\``).join("\n\n");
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
    const files = new Map([...previous, ...parsed.files]);
    if (!files.has("index.html")) return { problem: "nėra pagrindinio failo index.html" };
    const problem = checkFiles(files, previous);
    if (problem) return { problem };
    if (previous.size && !differs(files, previous)) return { problem: "modelis nieko nepakeitė" };
    return { files };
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
      if (dir) await keepHandEdits(target, dir);
      else dir = await folder(target, { create: true });
      await keep(target, made.files, request.trim(), new Date().toISOString());
      await apply(dir, made.files, previous.keys());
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

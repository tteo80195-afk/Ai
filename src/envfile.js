// Reads and edits the local .env file: KEY=VALUE lines, with comments and
// everything else left exactly as it was.
import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { replaceFile } from "./replace.js";

const LINE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/;

function unquote(value) {
  const quoted = /^(["'])(.*)\1$/.exec(value);
  return quoted ? quoted[2] : value;
}

export function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith("#")) continue;
    const match = LINE.exec(line);
    if (match) values[match[1]] = unquote(match[2]);
  }
  return values;
}

// The file's values, or {} if there is no file.
export function readEnvFileSync(file) {
  try {
    return parseEnv(readFileSync(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

// Sets each key in `changes` to its value, or removes the key when the value
// is null. The file is replaced in one step and is readable only by its owner.
export async function updateEnvFile(file, changes) {
  let text = "";
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const pending = new Map(Object.entries(changes));
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const key = line.trimStart().startsWith("#") ? null : LINE.exec(line)?.[1];
    if (key && pending.has(key)) {
      const value = pending.get(key);
      pending.delete(key);
      if (value !== null) lines.push(`${key}=${value}`);
    } else {
      lines.push(line);
    }
  }
  while (lines.length && lines.at(-1) === "") lines.pop();
  for (const [key, value] of pending) if (value !== null) lines.push(`${key}=${value}`);
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, lines.join(newline) + newline, { mode: 0o600 });
  await replaceFile(temporary, file);
}

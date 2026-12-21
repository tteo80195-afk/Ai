// A JSON file that is read once, kept in memory and rewritten atomically.
// Enough for a single-user app; no database needed.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { replaceFile } from "./replace.js";

export function createJsonStore(file, initial) {
  let data = null;
  let writing = Promise.resolve();

  async function load() {
    if (data === null) {
      try {
        data = JSON.parse(await readFile(file, "utf8"));
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
        data = structuredClone(initial);
      }
    }
    return data;
  }

  // Applies `change` to the data and saves it. Changes are applied one at a
  // time, in the order they were requested.
  function update(change) {
    const result = writing.then(async () => {
      const current = await load();
      const value = await change(current);
      await mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(current, null, 2), { mode: 0o600 });
      await replaceFile(temporary, file);
      return value;
    });
    writing = result.catch(() => {});
    return result;
  }

  return { read: load, update };
}

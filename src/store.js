// A JSON file that is read once, kept in memory and rewritten atomically.
// Enough for a single-user app; no database needed.
//
// A change takes effect in memory at once, in the order changes were made,
// and the file is brought up to date afterwards. So a reader never sees
// figures that lag behind a write still on its way to disk, and if one write
// to disk fails (on Windows a virus scanner can hold the file for a moment)
// the next one carries everything.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { replaceFile } from "./replace.js";

export function createJsonStore(file, initial) {
  let data = null;
  let loading = null;
  let writing = Promise.resolve();
  let version = 0;
  let savedVersion = 0;

  function load() {
    loading ??= readFile(file, "utf8").then(
      (text) => (data = JSON.parse(text)),
      (err) => {
        if (err.code !== "ENOENT") {
          loading = null;
          throw err;
        }
        return (data = structuredClone(initial));
      },
    );
    return loading;
  }

  async function persist() {
    if (savedVersion === version) return;
    const writingVersion = version;
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
    await replaceFile(temporary, file);
    savedVersion = writingVersion;
  }

  // Applies `change` to the data and saves it. Resolves, once the file is
  // written, to what `change` returned.
  function update(change) {
    const applied = load().then(async (current) => {
      const value = await change(current);
      version += 1;
      return value;
    });
    const saved = applied.then(() => {
      writing = writing.catch(() => {}).then(persist);
      return writing;
    });
    return saved.then(() => applied);
  }

  return { read: load, update };
}

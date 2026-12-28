// The calculator's own files (taken from the Skaiciai project) as one script,
// used both by the server and by the calculator page.
import { readFileSync } from "node:fs";

export const ENGINE_FILES = ["engine-math.js", "engine-chance.js", "engine-text.js", "engine-everyday.js", "engine-numbers.js", "engine-phrasing.js", "engine-joint.js", "engine-strict.js"];

// Line endings are normalised, because the page's security policy names each
// script by the hash of its exact text.
export const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
export const engineSource = () => ENGINE_FILES.map(read).join("\n");
export const createEngine = () => new Function(`${engineSource()}\nreturn SK;`)();

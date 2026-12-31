// Checks the projects without the program's window: what the evening task runs.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkerFor } from "./checker.js";
import { VERDICT_WORDS } from "./projektai.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const report = await checkerFor(root).check({ onProgress: (line) => console.log(line) });
if (!report) console.log("Patikra jau vyksta.");
else {
  for (const project of report.projects) console.log(`${project.repo}: ${VERDICT_WORDS[project.verdict]}${project.offline ? " (be interneto, sena kopija)" : ""}${project.reason ? ` – ${project.reason}` : ""}`);
  console.log("Ataskaita: data/projektai/ataskaita.html");
}

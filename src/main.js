// Whether a module is the script Node was started with. Comparing paths
// directly fails when the folder is reached through a symlink or a Windows
// junction: Node gives the module its real path, but argv keeps the link.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function isMain(moduleUrl) {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === moduleUrl;
  } catch {
    return false;
  }
}

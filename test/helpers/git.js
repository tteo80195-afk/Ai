// The checker's tests need git, and one test needs this to be a git checkout.
// The owner's copy, unpacked from a ZIP, may have neither: there they are
// skipped. On GitHub both must be there.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

function installed() {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export const noGit = installed() || process.env.CI ? false : "šiame kompiuteryje nėra „Git“";
export const noRepository = noGit || (existsSync(fileURLToPath(new URL("../../.git", import.meta.url))) || process.env.CI ? false : "tai ne „Git“ kopija, o išarchyvuotas ZIP");

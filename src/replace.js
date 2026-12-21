// Replaces a file with a finished temporary copy. On Windows the rename can
// fail for a moment while an antivirus scanner or a sync client (OneDrive)
// has the target open, so it is tried a few times before giving up.
import { rename } from "node:fs/promises";

const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);

export async function replaceFile(temporary, target, { tries = 6, delayMs = 80 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(temporary, target);
      return;
    } catch (err) {
      if (!BUSY.has(err.code) || attempt >= tries) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

// A browser for the tests that need one. Without one they are skipped, but on
// GitHub a missing browser is a failure: there they must run.
import { findBrowser, launchBrowser } from "../../src/local/browser.js";

export const skip = findBrowser() || process.env.CI ? false : "šiame kompiuteryje nerasta naršyklė";

export async function browser(t) {
  const opened = await launchBrowser();
  t.after(() => opened.close());
  return opened;
}

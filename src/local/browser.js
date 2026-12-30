// The browser already on this computer, for screenshots and for trying out
// what the model wrote. Nothing is downloaded.
import { existsSync } from "node:fs";
import path from "node:path";

const INSIDE = ["Microsoft\\Edge\\Application\\msedge.exe", "Google\\Chrome\\Application\\chrome.exe"];

export function findBrowser(env = process.env, platform = process.platform) {
  const places =
    platform === "win32"
      ? [env["ProgramFiles(x86)"], env.ProgramFiles, env.ProgramW6432, env.LOCALAPPDATA].filter(Boolean).flatMap((root) => INSIDE.map((inside) => path.win32.join(root, inside)))
      : platform === "darwin"
        ? ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        : ["/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return [env.BROWSER_PATH, ...places].find((place) => place && existsSync(place)) ?? null;
}

// A browser with no window, started for one job.
export async function launchBrowser(env = process.env) {
  const executablePath = findBrowser(env);
  if (!executablePath) throw new Error("nerasta naršyklė („Microsoft Edge“)");
  const { chromium } = await import("playwright-core");
  return chromium.launch({ executablePath, headless: true, args: ["--no-first-run", "--disable-extensions"] });
}

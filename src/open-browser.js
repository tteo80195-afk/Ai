// Opens an address in the computer's default browser. The address is always
// one of this program's own constants.
import { spawn } from "node:child_process";

export function openInBrowser(url) {
  const [command, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    // No browser to open: the address is printed anyway.
  }
}

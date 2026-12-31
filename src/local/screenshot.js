// A picture of a project's first page, taken with the browser already here.
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { launchBrowser } from "./browser.js";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".wasm": "application/wasm" };

export async function screenshot(dir, { env = process.env, waitMs = 4000 } = {}) {
  const root = ["app", "public", "docs", "."].map((name) => path.resolve(dir, name)).find((folder) => existsSync(path.join(folder, "index.html")));
  if (!root) throw new Error("projekte nėra index.html puslapio");
  const server = http.createServer((req, res) => {
    let file;
    try {
      // „50%.png“ and the like are not valid addresses: answered, not thrown.
      file = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
    } catch {
      return res.writeHead(400).end();
    }
    if (file !== root && !file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      if (statSync(file).isDirectory()) file = path.join(file, "index.html");
      statSync(file);
    } catch {
      return res.writeHead(404).end();
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).on("error", () => res.end()).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await launchBrowser(env);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const own = `http://127.0.0.1:${server.address().port}`;
    await page.route("**/*", (route) => (route.request().url().startsWith(`${own}/`) ? route.continue() : route.abort()));
    await page.goto(`${own}/`, { timeout: 60000 });
    await page.waitForTimeout(waitMs);
    const picture = await page.screenshot({ type: "jpeg", quality: 70, timeout: 60000 });
    return `data:image/jpeg;base64,${picture.toString("base64")}`;
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
}

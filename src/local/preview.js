// How a creation is shown. The frame it runs in has no origin of its own, so
// it cannot reach this program; the policy below lets it load its own files
// and nothing else, from anywhere.

// `base` is the address of this creation's folder: nothing outside it loads.
export const previewPolicy = (base) =>
  [
    "sandbox allow-scripts allow-modals allow-forms",
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${base}`,
    `style-src 'unsafe-inline' ${base}`,
    `img-src data: blob: ${base}`,
    `media-src data: blob: ${base}`,
    `font-src data: ${base}`,
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "worker-src 'none'",
  ].join("; ");

export const PREVIEW_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

export const BRIDGE_NAME = "_trijule-tiltas.js";

// Runs in the preview before the creation's own scripts: tells the page around
// it about errors, stands in for the browser's storage (a frame without an
// origin has none), and takes away the ways out that the policy cannot name.
export const BRIDGE = `(() => {
  const tell = (kind, message) => parent.postMessage({ trijule: kind, message: String(message).slice(0, 500) }, "*");
  addEventListener("error", (event) => {
    if (event.message) tell("error", event.message + (event.lineno ? " (" + (event.filename || "").split("/").pop() + ", eilutė " + event.lineno + ")" : ""));
    else if (event.target && event.target !== window) tell("missing", (event.target.src || event.target.href || event.target.tagName || "").split("/").pop());
  }, true);
  addEventListener("unhandledrejection", (event) => tell("error", (event.reason && event.reason.message) || event.reason));
  addEventListener("securitypolicyviolation", (event) => tell("blocked", event.blockedURI));
  const report = console.error.bind(console);
  console.error = (...parts) => { tell("error", parts.map((part) => (part && part.message) || part).join(" ")); report(...parts); };
  for (const name of ["localStorage", "sessionStorage"]) {
    try { window[name].getItem("x"); } catch (refused) {
      const kept = new Map();
      Object.defineProperty(window, name, { configurable: true, value: {
        getItem: (key) => (kept.has(String(key)) ? kept.get(String(key)) : null),
        setItem: (key, value) => { kept.set(String(key), String(value)); },
        removeItem: (key) => { kept.delete(String(key)); },
        clear: () => kept.clear(),
        key: (at) => [...kept.keys()][at] ?? null,
        get length() { return kept.size; },
      } });
    }
  }
  // These parse markup in a way the observer below would not see into.
  for (const [owner, name] of [[window.Element, "setHTMLUnsafe"], [window.ShadowRoot, "setHTMLUnsafe"], [window.Document, "parseHTMLUnsafe"]]) {
    try { Object.defineProperty(name === "parseHTMLUnsafe" ? owner : owner.prototype, name, { value: undefined, writable: false, configurable: false }); } catch (kept) {}
  }
  // Writing into the page parses shadow trees too.
  for (const name of ["write", "writeln"]) {
    const plain = window.Document.prototype[name];
    window.Document.prototype[name] = function (...pieces) { return plain.call(this, pieces.join("").replace(/shadowrootmode/gi, "data-shadowrootmode")); };
  }
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"]) {
    try { Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch (kept) {}
  }
  // A link to another site is stopped before the browser starts towards it.
  addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest("a[href], area[href]");
    if (link && /^\\s*(?:[a-z][a-z0-9+.-]*:)?\\/\\//i.test(link.getAttribute("href"))) {
      event.preventDefault();
      tell("blocked", link.getAttribute("href"));
    }
  }, true);
  // A frame inside the frame would have those again, so none may stay. The
  // observer runs before a new frame has had time to load anything.
  const FRAMES = "iframe,frame,object,embed";
  const drop = (node) => {
    if (node.nodeType !== 1) return;
    if (node.matches(FRAMES)) node.remove();
    else for (const inner of node.querySelectorAll(FRAMES)) inner.remove();
  };
  const watch = new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach(drop)));
  watch.observe(document, { childList: true, subtree: true });
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (options) {
    const shadow = attach.call(this, options);
    watch.observe(shadow, { childList: true, subtree: true });
    return shadow;
  };
})();
`;

// The page as previewed: the bridge first, before anything the page says, and
// on the first line, so that line numbers in errors stay true. Its scripts are
// asked for in a way that lets their errors be read. A shadow tree written into
// the markup is left unopened: the bridge could not see into it.
export function previewHtml(html) {
  const bridged = html
    .replace(/^\uFEFF/, "")
    .replace(/(<script\b)(?=[^>]*\ssrc\s*=)/gi, "$1 crossorigin=\"anonymous\"")
    .replace(/shadowrootmode/gi, "data-shadowrootmode");
  // Only a doctype may stand before it; looked for at the very start, since
  // one inside a comment is not one.
  const doctype = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>/i.exec(bridged)?.[0] ?? "";
  return `${doctype}<script src="${BRIDGE_NAME}"></script>${bridged.slice(doctype.length)}`;
}

// A drawing opened as a page of its own runs nothing.
export const STILL_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";

// The calculator page's own scripts, run as the browser would run them, with a
// stand-in for the parts of the browser they use. A layout or a click still
// needs a real browser; what is shown for a task does not.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { calculatorPage } from "../src/calc/index.js";

const [ENGINE, UI] = [...calculatorPage().matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(([, body]) => body);

class Node {
  constructor(tag = "div") {
    Object.assign(this, { tag, children: [], own: "", html: [], classList: { add: (name) => (this.className = `${this.className ?? ""} ${name}`) }, style: {} });
  }
  set textContent(value) {
    this.own = String(value);
    this.children = [];
  }
  get textContent() {
    return this.children.length ? this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join("\n") : this.own;
  }
  set innerHTML(value) {
    Node.markup.push(value);
  }
  append(...more) {
    this.children.push(...more);
  }
  replaceChildren(...more) {
    this.own = "";
    this.children = more;
  }
  find(match) {
    if (match(this)) return this;
    for (const child of this.children) if (child instanceof Node && child.find(match)) return child.find(match);
    return null;
  }
  querySelector(selector) {
    return this.find((node) => ` ${node.className ?? ""} `.includes(` ${selector.slice(1)} `));
  }
  addEventListener() {}
  setAttribute() {}
  scrollIntoView() {}
  focus() {}
  click() {
    Node.clicked.push(this.textContent);
  }
}

// Loads the page with `hash` in its address and waits until it has answered.
async function open(hash) {
  Node.markup = [];
  Node.clicked = [];
  const ids = new Map();
  const byId = (id) => ids.get(id) ?? ids.set(id, new Node()).get(id);
  byId("engine").textContent = ENGINE;
  const blobs = [];
  const window = {
    document: { getElementById: byId, createElement: (tag) => new Node(tag), body: new Node("body") },
    location: { hash },
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { hardwareConcurrency: 2 },
    matchMedia: () => ({ matches: false }),
    performance,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    Blob: class {
      constructor(parts) {
        this.source = parts.join("");
      }
    },
    URL: { createObjectURL: (blob) => `blob:${blobs.push(blob.source) - 1}` },
    Worker: class {
      constructor(url) {
        const scope = { postMessage: (data) => setImmediate(() => this.onmessage?.({ data: structuredClone(data) })) };
        vm.createContext(scope);
        vm.runInContext(`var onmessage;\n${blobs[Number(url.slice(5))]}`, scope);
        this.scope = scope;
      }
      postMessage(data) {
        setImmediate(() => this.scope.onmessage({ data }));
      }
      terminate() {}
    },
  };
  vm.createContext(window);
  vm.runInContext(ENGINE, window);
  vm.runInContext(UI, window);
  const out = byId("out");
  for (let waited = 0; !out.children.length && waited < 1000; waited++) await new Promise((resolve) => setTimeout(resolve, 10));
  return { text: out.textContent.replace(/[\u00a0\u2009\u202f]/g, " "), history: byId("hist"), markup: Node.markup, clicked: Node.clicked };
}

const given = (task) => open(`#u=${encodeURIComponent(task)}`);

test("the page answers the task in its address, and one with „negauti“", async () => {
  assert.match((await given("su 15 kortų kas rečiau full house 4+3 ar flush 8")).text, /1,9904 %/);
  const none = await given("su 15 kortų negauti flush 8");
  assert.match(none.text, /98,0096 %/);
});

test("the page refuses or asks where the chat does", async () => {
  const negated = await given("su 15 kortų kokia tikimybė negauti nei vieno tūzo");
  assert.match(negated.text, /Neiginio/);
  assert.doesNotMatch(negated.text, /75,604/);
  assert.match((await given("dbd 48 180")).text, /„dbd 48 ir 180“/);
});

test("markup in a task stays text on the page", async () => {
  // answered, with a warning about the words it did not know, and remembered
  const page = await given('su 5 kortom flush 5 <a href="https://example.org">čia</a>');
  assert.match(page.history.textContent, /<a href="https:\/\/example\.org">/);
  assert.deepEqual(page.markup, []);
  assert.ok(!page.history.find((node) => node.tag === "a"));
});

test("a test run asked for in the address is not started by itself", async () => {
  const page = await given("su 5 kortom flush 5, patikrink 50 mln kartų");
  assert.match(page.text, /0,19808 %/);
  assert.deepEqual(page.clicked, []);
});

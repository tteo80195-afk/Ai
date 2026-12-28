// What an independent review of the calculator found, each kept as a test.
import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../src/calc/answer.js";
import { readExplanation } from "../src/calc/index.js";
import { createEngine } from "../src/calc/sources.js";
import { renderMarkdown } from "../public/markdown.js";

const SK = createEngine();
const TASK = "su 15 kortų kas rečiau full house 4+3 ar flush 8";
const SOURCE = `${TASK}\n${answerQuestion(SK, TASK).summary}`;

// ---------- the local model's explanation ----------

test("a figure the calculator never gave cannot be slipped into an explanation", () => {
  for (const reply of [
    "Tikimybė yra\n99.\nprocentų.",
    "Tikimybė:\n7. procentai",
    "```\n57.  % ...\n```",
    "Tikimybė ９９,９ ％",
    "Tikimybė 𝟗𝟗 %",
    "Tikimybė ½",
    "Tikimybė 15％",
    "Tikimybė 15 ‰",
    "Tai 3**8** kartų.",
    "Tai `1``100``1`",
    "8\u200B8\u200B8 rankos",
    "8\u034F8 rankos",
    "8\u2009888 rankos",
    "Tikimybė 15 **%**",
    "Tikimybė 8 `%`",
    "Tai 15*8*4",
    "Tai 15!/(8!*4!)",
    "Tai 15 x 8",
    "Tai 8/15",
    "Tai 15^8",
    "Tikimybė 4 `+` 4",
  ]) {
    assert.ok(readExplanation(reply, SOURCE).hidden, JSON.stringify(reply));
  }
});

test("an explanation is shown as the plain text that was checked", () => {
  const reply = "## Skaičiuotuvo patikslinimas\n\n**Flush 8** rečiau.\n\n---\n\n1. Imama 15 kortų.\n2. Reikia _8_ vienos rūšies.\n- Full house 4+3 dažniau: [plačiau](http://a.lt/x) 2,3215 %\n> 1,9904 % rečiau";
  const { text, hidden } = readExplanation(reply, SOURCE);
  assert.equal(hidden, undefined);
  assert.equal(text, "Skaičiuotuvo patikslinimas\n\nFlush 8 rečiau.\n\n\n\n• Imama 15 kortų.\n• Reikia 8 vienos rūšies.\n• Full house 4+3 dažniau: plačiau 2,3215 %\n1,9904 % rečiau");
  // Nothing is left for the chat to draw as a heading, a link, a rule or code.
  assert.doesNotMatch(renderMarkdown(text), /<(h\d|strong|em|a|hr|code|ol|table|blockquote)\b/);
});

// ---------- links in any model's answer ----------

test("an address cannot add attributes of its own to a link", () => {
  for (const source of [
    "http://x[t](http://a.lt/onmouseover=alert(1)//)",
    "http://x`onfocus=alert(1)//`",
    "[a](http://x[t](http://a.lt/autofocus)",
    "http://x[[1]](http://a.lt/style=color:red//)",
  ]) {
    const html = renderMarkdown(source);
    // Every tag is complete before the next one starts, and carries only ours.
    assert.doesNotMatch(html, /<[^>]*</, source);
    for (const [, attributes] of html.matchAll(/<a ([^>]*)>/g)) {
      assert.match(attributes, /^(class="cite" )?href="[^"]*"( title="[^"]*")? target="_blank" rel="noopener noreferrer"$/, source);
    }
  }
});

test("a link shows the server it really leads to", () => {
  const host = (source) => /<span class="host"> \(([^)]*)\)/.exec(renderMarkdown(source))?.[1];
  assert.equal(host("[banko.lt](https://banko.lt:443@evil.example/login)"), "evil.example");
  assert.equal(host("https://banko.lt@evil.example/login"), "evil.example");
  assert.equal(host("[banko.lt](https://o.lt/x)"), "o.lt");
  assert.equal(host("[banko.lt](https://banko.lt.evil.example/)"), "banko.lt.evil.example");
  assert.equal(host("[evil.example.lt](https://example.lt/)"), "example.lt");
  // Nothing to add where the text already says it.
  assert.equal(host("[lrt.lt naujienos](https://www.lrt.lt/n)"), undefined);
  assert.equal(host("[www.lrt.lt](https://lrt.lt/n)"), undefined);
  assert.equal(host("[Žr. lrt.lt.](https://lrt.lt:443/n)"), undefined);
  assert.equal(host("Žr. https://www.lrt.lt/n."), undefined);
});

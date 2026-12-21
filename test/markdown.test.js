import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../public/markdown.js";

test("model text can never become markup", () => {
  const html = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)> `<b>` **<i>x</i>**\n\n```html\n<iframe src="//evil"></iframe>\n```');
  assert.doesNotMatch(html, /<script|<img|<iframe|<i>|onerror=alert\(1\)>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<code>&lt;b&gt;<\/code>/);
});

test("no external images, and only web and mail links", () => {
  const html = renderMarkdown("![x](https://evil.example/p.png?data=secret) [a](javascript:alert(1)) [b](data:text/html,x) [c](mailto:a@b.lt) [d](https://ok.example/p)");
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /href="(javascript|data):/);
  assert.match(html, /href="mailto:a@b\.lt"/);
  assert.match(html, /href="https:\/\/ok\.example\/p" target="_blank" rel="noopener noreferrer"/);
});

test("a link shows where it really leads when its text does not", () => {
  const disguised = renderMarkdown("[Swedbank prisijungimas](https://evil.example/login)");
  assert.match(disguised, /<\/a><span class="host"> \(evil\.example\)<\/span>/);
  assert.doesNotMatch(renderMarkdown("[lrt.lt naujienos](https://www.lrt.lt/n)"), /class="host"/);
  assert.doesNotMatch(renderMarkdown("Žr. https://www.lrt.lt/n."), /class="host"/);
  // An attribute cannot be broken out of through the address.
  assert.doesNotMatch(renderMarkdown('[x](https://a.example/"onmouseover="alert(1))'), /"onmouseover="/);
});

test("numbered citations become compact links", () => {
  const html = renderMarkdown("Kursas kilo[[1]](https://ecb.europa.eu/a?b=1&c=2)[[2]](https://x.com/p).");
  assert.match(html, /<a class="cite" href="https:\/\/ecb\.europa\.eu\/a\?b=1&amp;c=2" title="ecb\.europa\.eu"[^>]*>\[1\]<\/a><a class="cite"[^>]*>\[2\]<\/a>\./);
});

test("structure: headings, lists, tables, quotes and an unfinished code block", () => {
  const html = renderMarkdown("# A\n\n- vienas\n- du\n\n1. x\n2. y\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> citata\n\n```js\nconst a = 1;");
  assert.match(html, /<h1>A<\/h1><ul><li>vienas<\/li><li>du<\/li><\/ul><ol><li>x<\/li><li>y<\/li><\/ol>/);
  assert.match(html, /<table><thead><tr><th>a<\/th><th>b<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody><\/table>/);
  assert.match(html, /<blockquote><p>citata<\/p><\/blockquote>/);
  // Still streaming: the open fence is already shown as code.
  assert.match(html, /<pre><code>const a = 1;<\/code><\/pre>/);
  assert.doesNotMatch(renderMarkdown("a\u0000b"), /\u0000/);
});

// What the pages of the final version share.
const $ = (id) => document.getElementById(id);

async function api(url, body) {
  const response = await fetch(url, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error ?? `klaida ${response.status}`);
  return value;
}

// A request answered piece by piece: calls `on(event, data)` for each piece.
async function stream(url, body, on, signal) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `klaida ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    pending += value;
    const blocks = pending.split("\n\n");
    pending = blocks.pop();
    for (const block of blocks) {
      const found = /^event: (\S+)\ndata: (.*)$/s.exec(block);
      if (found) on(found[1], JSON.parse(found[2]));
    }
  }
}

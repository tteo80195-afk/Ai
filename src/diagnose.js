// A fuller check of one provider than the key check: each thing Trijulė asks
// of it is tried once with a small real request, and the outcome of each is
// reported separately. Meant for the first run with real keys, when it
// matters to know exactly which part does not work.
import { deflateSync } from "node:zlib";
import { costOfCall } from "./cost.js";
import { createProviders } from "./pipeline.js";
import { KEY_SETTINGS, scrub } from "./setup.js";

// --- test material -----------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// A plain red square, as a PNG.
export function redSquarePng(size = 64) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3).fill(Buffer.from([220, 30, 30]))]);
  const pixels = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 52>>stream\nBT /F1 18 Tf 20 100 Td (Invoice total 1284.50 EUR) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
);

// --- the probes --------------------------------------------------------

const ask = (text) => [{ role: "user", content: text }];

// Each probe: what to send, and how to tell that the reply shows the
// feature really worked (`proof`), as opposed to the model merely replying.
function probes(provider) {
  const { models } = provider;
  const list = [
    { name: `Pigus modelis smulkiems darbams (${models.fast})`, request: { tier: "fast", messages: ask("Reply with the single word OK.") } },
    { name: `Kasdienis modelis (${models.main})`, request: { tier: "main", messages: ask("Reply with the single word OK.") } },
  ];
  if (models.deep !== models.main) {
    list.push({ name: `Stipriausias modelis giliam keliui (${models.deep})`, request: { tier: "deep", messages: ask("Reply with the single word OK.") } });
  }
  list.push(
    {
      name: "Nuotraukos",
      request: {
        messages: [
          {
            role: "user",
            content: [
              { type: "image", mediaType: "image/png", data: redSquarePng().toString("base64") },
              { type: "text", text: "What single colour fills this image? Answer with one English word." },
            ],
          },
        ],
      },
      proof: (result) => /\bred\b/i.test(result.text),
      doubt: "modelis atsakė, bet spalvos neatpažino",
    },
    {
      name: "PDF failai",
      request: {
        messages: [
          {
            role: "user",
            content: [
              { type: "pdf", name: "saskaita.pdf", data: PDF.toString("base64"), text: "Invoice total 1284.50 EUR" },
              { type: "text", text: "What is the invoice total in this document? Answer with the number only." },
            ],
          },
        ],
      },
      proof: (result) => /1[\s,.]?284/.test(result.text),
      doubt: "modelis atsakė, bet sumos dokumente nerado",
    },
    {
      name: "Paieška internete",
      request: { tools: { webSearch: true }, messages: ask("Use web search to find today's top headline on lrt.lt. Reply with the headline and its URL on one line.") },
      proof: (result) => result.usage.webSearches > 0 || result.sources.length > 0,
      doubt: "modelis atsakė, bet paieška nepasinaudojo",
    },
    {
      name: "Kodo vykdymas (naudojamas atsakymams tikrinti)",
      request: { tools: { codeExecution: true }, messages: ask("Use your code execution tool to compute 1000 * 1.05 ** 10. Reply with the result rounded to two decimals, digits only.") },
      proof: (result) => /1[\s,]?628[.,]89/.test(result.text),
      doubt: "modelis atsakė, bet teisingo rezultato (1628,89) nepateikė",
    },
  );
  return list;
}

export function createDiagnostics({ env, prices, ledger, timeoutMs = 120000 }) {
  // Runs every probe for one provider, one after another. Resolves to
  // { results: [{ name, state: "ok" | "warn" | "fail", detail, seconds }], usd }.
  async function run(id) {
    const setting = KEY_SETTINGS[id];
    const key = setting && env[setting.variable];
    if (!key) return null;
    const provider = createProviders(env)[id];
    const results = [];
    let usd = 0;
    let unpricedCalls = 0;

    for (const probe of probes(provider)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const started = Date.now();
      try {
        const result = await provider.run({
          system: "You are being tested. Follow the instruction exactly and briefly.",
          effort: "low",
          maxOutputTokens: 4000,
          signal: controller.signal,
          ...probe.request,
        });
        const cost = costOfCall(prices, { providerId: id, model: result.model, usage: result.usage });
        if (cost === null) unpricedCalls += 1;
        else usd += cost;
        const proven = probe.proof ? probe.proof(result) : result.text.trim().length > 0;
        results.push({
          name: probe.name,
          state: proven ? "ok" : "warn",
          detail: proven ? "veikia" : `${probe.doubt ?? "modelis nieko neatsakė"} (atsakymas: „${scrub(result.text.trim(), [key]).slice(0, 80)}“)`,
          seconds: (Date.now() - started) / 1000,
        });
      } catch (err) {
        results.push({
          name: probe.name,
          state: "fail",
          detail: err.kind === "aborted" ? "neatsakė per skirtą laiką" : scrub(err.message, [key]),
          seconds: (Date.now() - started) / 1000,
        });
        // A rejected key or an empty account fails everything else too.
        if (err.kind === "auth" || err.kind === "funds") break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (usd > 0 || unpricedCalls > 0) await ledger.record({ usd, unpricedCalls });
    return { provider: id, label: setting.label, results, usd };
  }

  return { run };
}

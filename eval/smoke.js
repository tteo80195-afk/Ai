// Checks each real connection with six small requests per model: a plain
// question, the cheap model, a conversation with a step, an image, web search
// and code execution. Costs a few cents. Run: npm run smoke [-- chatgpt,grok]
import { createProviders } from "../src/pipeline.js";
import { costOfCall, loadPrices } from "../src/cost.js";
const prices = loadPrices();
const providers = createProviders(process.env);
const only = process.argv[2]?.split(",");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAQklEQVR4nO3PQQ0AIAzAwPlPmP4wYYIH0hDg7n2qs7KfNrcDrGgFtIAW0AJaQAtoAS2gBbSAFtACWkALaAEtoAW0wAGHvk/Rg97vPwAAAABJRU5ErkJggg==";
const tests = [
  ["main, low effort", { messages: [{ role: "user", content: "Atsakyk vienu žodžiu: kokia Lietuvos sostinė?" }], effort: "low" }],
  ["fast tier", { messages: [{ role: "user", content: "Reply with the single word OK." }], effort: "low", tier: "fast" }],
  ["multi-turn + parts", { messages: [{ role: "user", content: "My number is 17." }, { role: "assistant", content: "Noted." }, { role: "user", content: [{ type: "text", text: "What is my number plus 5? Reply with the number only.", cache: true }, { type: "text", text: "\n\n=== Trijulė step ===\nWrite the reply the user sees." }] }], effort: "low" }],
  ["image", { messages: [{ role: "user", content: [{ type: "image", mediaType: "image/png", data: PNG }, { type: "text", text: "What single colour fills this image? One word." }] }], effort: "low" }],
  ["web search", { messages: [{ role: "user", content: "Using web search, what is the title of the top story on lrt.lt right now? One line, with the URL." }], effort: "low", tools: { webSearch: true } }],
  ["code execution", { messages: [{ role: "user", content: "Use your code tool to compute 1000*1.05**10 and reply with the number rounded to 2 decimals only." }], effort: "low", tools: { codeExecution: true } }],
];
for (const [id, provider] of Object.entries(providers)) {
  if (!provider || (only && !only.includes(id))) continue;
  for (const [name, request] of tests) {
    const started = Date.now();
    try {
      const r = await provider.run({ system: "Be brief.", ...request });
      const usd = costOfCall(prices, { providerId: id, model: r.model, usage: r.usage });
      console.log(`OK   ${id} | ${name} | ${r.model} | ${((Date.now() - started) / 1000).toFixed(1)}s | $${usd?.toFixed(5)} | ${JSON.stringify(r.usage)} | sources=${r.sources.length} | ${JSON.stringify(r.text.slice(0, 160))}`);
    } catch (err) {
      console.log(`FAIL ${id} | ${name} | ${((Date.now() - started) / 1000).toFixed(1)}s | ${err.message.slice(0, 300)}`);
    }
  }
}

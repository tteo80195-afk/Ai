// The chat without internet, as the tests see it: a stand-in for Ollama and one question.
import http from "node:http";
import { post, readEvents } from "./app.js";

// A stand-in for Ollama that replies with the given text, or with what the
// given function makes of the request. A reply of null never comes.
export async function startModel(t, reply, ending) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "vietinis:latest" }] }));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    requests.push(request);
    const content = typeof reply === "function" ? reply(request, res) : reply;
    if (content === null) return;
    res.write(JSON.stringify({ message: { content }, done: false }) + "\n");
    res.end(JSON.stringify({ message: { content: "" }, done: true, ...ending }) + "\n");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))));
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
}

export async function ask(url, content, mode = "chat") {
  const events = await readEvents(await post(url, { mode, messages: [{ role: "user", content }] }));
  return { events, text: events.filter((e) => e.name === "final_delta").map((e) => e.data.text).join("") };
}

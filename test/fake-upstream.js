// A local stand-in for the three model APIs, so tests exercise the real SDK
// code paths without network access or API keys.
//
//   /anthropic/v1/messages   Anthropic Messages API (streaming)
//   /openai/v1/responses     OpenAI Responses API (streaming)
//   /xai/v1/responses        xAI Responses API (streaming)
import http from "node:http";

function sse(res, events) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const event of events) {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  res.end();
}

function pieces(text) {
  return text.match(/.{1,12}/gs) ?? [];
}

function anthropicEvents(text, stopReason = "end_turn") {
  return [
    {
      type: "message_start",
      message: {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-test",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 0 },
      },
    },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    ...pieces(text).map((piece) => ({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: piece },
    })),
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 5 },
    },
    { type: "message_stop" },
  ];
}

function responsesEvents(text) {
  return [
    { type: "response.created", response: { id: "resp_test", status: "in_progress" } },
    ...pieces(text).map((piece) => ({
      type: "response.output_text.delta",
      item_id: "item_test",
      output_index: 0,
      content_index: 0,
      delta: piece,
    })),
    { type: "response.completed", response: { id: "resp_test", status: "completed" } },
  ];
}

// `behaviour[name]` may be { status } to fail the call, { delayMs } to stall
// it, { text } to set the reply, or { stopReason } (Anthropic only).
export async function startFakeUpstream(behaviour = {}) {
  const requests = { anthropic: [], openai: [], xai: [] };

  const server = http.createServer(async (req, res) => {
    const name = req.url.split("/")[1];
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (!requests[name]) {
      res.writeHead(404).end();
      return;
    }
    requests[name].push({ url: req.url, headers: req.headers, body });

    const rule = behaviour[name] ?? {};
    if (rule.delayMs) await new Promise((resolve) => setTimeout(resolve, rule.delayMs));
    if (rule.status) {
      res.writeHead(rule.status, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          name === "anthropic"
            ? { type: "error", error: { type: "invalid_request_error", message: "fake failure" } }
            : { error: { message: "fake failure", type: "invalid_request_error" } },
        ),
      );
      return;
    }

    const text = rule.text ?? `Atsakymas iš ${name}.`;
    sse(
      res,
      name === "anthropic" ? anthropicEvents(text, rule.stopReason) : responsesEvents(text),
    );
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    requests,
    env: {
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `${base}/anthropic`,
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: `${base}/openai/v1`,
      XAI_API_KEY: "test-key",
      XAI_BASE_URL: `${base}/xai/v1`,
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

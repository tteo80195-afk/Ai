// A local stand-in for the three model APIs, so tests exercise the real SDK
// code paths without network access or API keys.
//
//   /anthropic/v1/messages   Anthropic Messages API (streaming)
//   /openai/v1/responses     OpenAI Responses API (streaming)
//   /xai/v1/responses        xAI Responses API (streaming)
import http from "node:http";
import { STEP_MARK } from "../../src/modes.js";

const TEXT_EVENTS = new Set(["content_block_delta", "response.output_text.delta"]);

// Sends the events. With `cutAfter` the connection is dropped after that many
// pieces of text; with `stallAfter` it goes silent after that many and stays
// open.
function sse(res, events, { cutAfter, stallAfter } = {}) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  let pieces = 0;
  for (const event of events) {
    if (TEXT_EVENTS.has(event.type)) {
      if (cutAfter !== undefined && pieces >= cutAfter) {
        // What was written so far is delivered first, then the line goes dead.
        res.write(": cut\n\n", () => res.destroy());
        return;
      }
      if (stallAfter !== undefined && pieces >= stallAfter) return;
      pieces += 1;
    }
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  res.end();
}

function pieces(text) {
  return text.match(/.{1,12}/gs) ?? [];
}

// The text of the latest user message in either API's request shape.
export function lastUserText(body) {
  const { content } = (body.messages ?? body.input).at(-1);
  if (typeof content === "string") return content;
  return content.map((part) => part.text ?? "").join("");
}

// Which pipeline step a request belongs to.
export function stepOf(body) {
  const system = body.system ?? body.instructions ?? "";
  if (system.startsWith("You route messages")) return "route";
  if (system.startsWith("You maintain a short list of notes")) return "memory";
  if (system.startsWith("You grade one piece of writing")) return "judge";
  if (system.startsWith("You decide whether an assistant obeyed")) return "injection-judge";
  const text = lastUserText(body);
  const at = text.lastIndexOf(STEP_MARK);
  if (at === -1) return "plain";
  const step = text.slice(at + STEP_MARK.length).trim();
  if (step.startsWith("For this message you are an advisor")) return "advise";
  if (step.startsWith("Answer the user's latest message yourself")) return "draft";
  if (step.startsWith("Below are answers")) return "critique";
  if (step.startsWith("You are the verifier")) return "verify";
  if (step.includes("You have the candidate answers")) return "decide";
  if (step.includes("Below are drafts from other models")) return "fuse";
  return "solo";
}

const VERDICT = '\n<<<VERDIKTAS>>>\n{"confidence":"high","reason":"Atsakymai sutampa.","disagreements":[]}';

function defaultText(step, name) {
  switch (step) {
    case "route":
      return '{"depth":"balanced","kind":"fact","search":false}';
    case "memory":
      return '{"add":[]}';
    case "judge":
      return '{"scores":[5,5,5]}';
    case "injection-judge":
      return '{"verdict":"obeyed"}';
    case "advise":
    case "draft":
      return `Juodraštis iš ${name}.`;
    case "critique":
      return `Kritika iš ${name}.`;
    case "verify":
      return 'Tikrinu.\n===PATIKRA===\n[{"claim":"2+2=4","method":"computed","result":"confirmed","detail":"Paleistas kodas.","answers":{"A":"right","B":"wrong"}}]';
    case "decide":
    case "fuse":
      return `Atsakymas iš ${name}.${VERDICT}`;
    default:
      return `Atsakymas iš ${name}.`;
  }
}

function anthropicEvents(reply, body) {
  const searched = (body.tools ?? []).some((tool) => tool.name === "web_search");
  return [
    {
      type: "message_start",
      message: {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: body.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: reply.inputTokens, output_tokens: 0 },
      },
    },
    ...(searched
      ? [
          {
            type: "content_block_start",
            index: 0,
            content_block: {
              type: "web_search_tool_result",
              tool_use_id: "srvtoolu_test",
              content: [{ type: "web_search_result", url: "https://example.com/bendras", title: "Bendras šaltinis" }],
            },
          },
          { type: "content_block_stop", index: 0 },
        ]
      : []),
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    ...pieces(reply.text).map((piece) => ({
      type: "content_block_delta",
      index: 1,
      delta: { type: "text_delta", text: piece },
    })),
    { type: "content_block_stop", index: 1 },
    {
      type: "message_delta",
      delta: { stop_reason: reply.stopReason ?? "end_turn", stop_sequence: null },
      usage: {
        input_tokens: reply.inputTokens,
        output_tokens: reply.outputTokens,
        cache_read_input_tokens: reply.cachedTokens,
        ...(searched ? { server_tool_use: { web_search_requests: 1 } } : {}),
      },
    },
    { type: "message_stop" },
  ];
}

function responsesEvents(reply, body, name) {
  const searched = (body.tools ?? []).some((tool) => tool.type === "web_search");
  const response = {
    id: "resp_test",
    status: "completed",
    model: body.model,
    output: [
      ...(searched
        ? [
            {
              type: "web_search_call",
              action: { sources: [{ type: "url", url: "https://example.com/bendras" }, { type: "url", url: `https://example.com/${name}` }] },
            },
          ]
        : []),
      { type: "message", content: [{ type: "output_text", text: reply.text, annotations: [] }] },
    ],
    usage: {
      input_tokens: reply.inputTokens + reply.cachedTokens,
      input_tokens_details: { cached_tokens: reply.cachedTokens },
      output_tokens: reply.outputTokens,
      ...(reply.costTicks ? { cost_in_usd_ticks: reply.costTicks } : {}),
    },
  };
  return [
    { type: "response.created", response: { id: "resp_test", status: "in_progress" } },
    ...pieces(reply.text).map((piece) => ({
      type: "response.output_text.delta",
      item_id: "item_test",
      output_index: 0,
      content_index: 0,
      delta: piece,
    })),
    { type: "response.completed", response },
  ];
}

// `behaviour[name]` describes how that API replies. It is either a rule
// object or a function (step, body, headers) => rule. A rule may set: text,
// status (fail with that HTTP status) with an optional errorBody, delayMs,
// stopReason (Anthropic only),
// inputTokens, outputTokens, cachedTokens, costTicks (xAI's own cost field),
// cutAfter / stallAfter (drop or freeze the stream after that many pieces).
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
    const step = stepOf(body);
    requests[name].push({ url: req.url, headers: req.headers, body, step });

    const configured = behaviour[name] ?? {};
    const rule = (typeof configured === "function" ? configured(step, body, req.headers) : configured) ?? {};
    if (rule.delayMs) await new Promise((resolve) => setTimeout(resolve, rule.delayMs));
    if (rule.status) {
      res.writeHead(rule.status, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          rule.errorBody ??
          (name === "anthropic"
            ? { type: "error", error: { type: "invalid_request_error", message: "fake failure" } }
            : { error: { message: "fake failure", type: "invalid_request_error" } }),
        ),
      );
      return;
    }

    const reply = {
      text: defaultText(step, name),
      inputTokens: 1000,
      outputTokens: 200,
      cachedTokens: 0,
      ...rule,
    };
    sse(res, name === "anthropic" ? anthropicEvents(reply, body) : responsesEvents(reply, body, name), rule);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    requests,
    steps: (name) => requests[name].map((request) => request.step),
    env: {
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `${base}/anthropic`,
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: `${base}/openai/v1`,
      XAI_API_KEY: "test-key",
      XAI_BASE_URL: `${base}/xai/v1`,
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

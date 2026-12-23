// _worker.js — X7B9 Crosscheck: the scripted demo router for visitors without a key.
//
// It answers the OpenAI-compatible chat-completions requests that the reference runtime
// sends to this site's default router (llm_router.publisher_funded in agent-manifest.json).
// It is not a language model: it follows the network's instructions in a fixed order
// (read the plan, ask each institution, then call verify_offers once) and its final answer repeats the
// summary that code wrote. Every answer says so. A visitor who brings a key uses their
// own router instead (llm_router.byok_router), and this code is not involved.
// All other paths are served from the static files.

const MODEL = "x7b9-scripted-demo";
const ROUTE = "/scripted/v1/chat/completions";
const REQUEST = "Your offer for moving a EUR 300,000 ETF portfolio to you: fees, transfer costs, and how a Romanian resident's capital gains tax is handled.";
const NOTE = "Scripted demo agent, not a language model: it asked each institution in a fixed order and repeats what code wrote. Connect your own AI provider in ⚙ AI model settings to talk to a real model.";
const SANDBOX_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

/**
 * Pick the next step for one agent turn from the tools it was offered and the tool
 * results it already has. No text a visitor or a partner wrote is copied into a request.
 *
 * :param messages: The chat-completions messages of this turn.
 * :param tools: The tools offered to the agent.
 * :return: {call: {name, args}} for a tool call, or {content} for the final answer.
 */
export function nextStep(messages = [], tools = []) {
  const names = (tools || []).map((t) => t?.function?.name).filter(Boolean);
  const results = (messages || []).filter((m) => m?.role === "tool");
  const called = new Set(results.map((m) => m.name).filter(Boolean));
  for (const m of messages || []) {
    for (const c of m?.tool_calls || []) if (c?.function?.name) called.add(c.function.name);
  }
  const verify = names.find((n) => /verify_offers$/.test(n));
  if (verify) {
    // The client's agent: read the plan, ask each institution, then check once, then report.
    const plan = names.find((n) => /read_plan$/.test(n));
    if (plan && !called.has(plan)) return { call: { name: plan, args: {} } };
    const size = sizeOf([...results].reverse().find((m) => m.name === plan)?.content);
    const partner = names.find((n) => n !== verify && /_offers$/.test(n) && !called.has(n));
    if (partner) return { call: { name: partner, args: { request: size ? REQUEST.replace("EUR 300,000", `EUR ${size.toLocaleString("en")}`) : REQUEST } } };
    if (!called.has(verify)) return { call: { name: verify, args: {} } };
    const last = [...results].reverse().find((m) => m.name === verify);
    return { content: `${NOTE}\n\n${summaryOf(last?.content)}` };
  }
  const offer = names.find((n) => /get_offer$/.test(n));
  if (offer) {
    // An institution's sales desk: read the published offer, then hand it back.
    if (!called.has(offer)) return { call: { name: offer, args: {} } };
    const last = [...results].reverse().find((m) => m.name === offer);
    return { content: `${NOTE}\n\n${textOf(last?.content)}` };
  }
  return { content: `${NOTE}\n\nThis scripted agent only asks the three institutions for their offers and has code check them.` };
}

/**
 * The summary code wrote, from a verify_offers result; the raw text if it has none.
 */
function summaryOf(content) {
  const text = textOf(content);
  try {
    const parsed = JSON.parse(text);
    const summary = parsed?.result?.summary ?? parsed?.summary;
    if (typeof summary === "string" && summary.trim()) return summary;
  } catch { /* not JSON */ }
  // Never pass on raw tool output: the ledger on the page says what happened.
  return "Code wrote no summary for this check. The claim ledger on this page shows what happened; ask again, or check the institutions' published offers with the button above the ledger.";
}

/**
 * The plan size the page's read_plan action returned: a whole number of euros in the
 * range the demo answers, or 0. Only this number goes into the request, never text.
 */
function sizeOf(content) {
  try {
    const parsed = JSON.parse(textOf(content));
    const size = parsed?.result?.portfolio_eur ?? parsed?.portfolio_eur;
    return Number.isInteger(size) && size >= 10000 && size <= 10000000 ? size : 0;
  } catch {
    return 0;
  }
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((p) => p?.text || "").join("");
  return JSON.stringify(content ?? "");
}

/**
 * One server-sent-events reply in the shape the runtime reads.
 */
export function sseOf(step) {
  const chunk = (delta, finish) => `data: ${JSON.stringify({ model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  if (step.call) {
    const id = `call_${step.call.name}_${Date.now().toString(36)}`;
    return chunk({ role: "assistant", tool_calls: [{ index: 0, id, type: "function", function: { name: step.call.name, arguments: JSON.stringify(step.call.args) } }] }, null)
      + chunk({}, "tool_calls") + "data: [DONE]\n\n";
  }
  return chunk({ role: "assistant", content: step.content }, null) + chunk({}, "stop") + "data: [DONE]\n\n";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === ROUTE) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS });
      // This agent takes no key. A request that carries one is refused unread, so a
      // visitor's key is never used here (with a key, the runtime calls byok_router).
      if (request.headers.has("Authorization")) {
        return new Response("The scripted demo agent takes no API key, so this request was refused and the key was not used.", { status: 400, headers: { ...CORS, "Content-Type": "text/plain" } });
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return new Response("The scripted demo agent could not read this request.", { status: 400, headers: { ...CORS, "Content-Type": "text/plain" } });
      }
      const step = nextStep(body.messages, body.tools);
      return new Response(sseOf(step), {
        headers: { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Nsdeploy-LLM-Route": "mock" },
      });
    }
    // Static files. Cloudflare may not apply _headers to files served through a worker,
    // so the two headers the site depends on are set here too: the discovery files must be
    // readable by other sites, and the runtime's sandbox keeps its locked-down policy.
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    if (!response.headers.has("Access-Control-Allow-Origin")) response.headers.set("Access-Control-Allow-Origin", "*");
    if (url.pathname === "/runtime/sandbox-worker.js" && !response.headers.has("Content-Security-Policy")) {
      response.headers.set("Content-Security-Policy", SANDBOX_CSP);
    }
    return response;
  },
};

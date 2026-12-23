// Keyless demo router: lets a visitor without an API key try an agent site.
//
// An agent site's runtime sends OpenAI-compatible chat-completions requests to the site's
// default router. This file answers them from a script you write: which tools to call, in
// which order, with which fixed arguments, and which tool result to repeat as the answer.
// It is not a language model, and every answer opens with the script's note, which must say
// so.
//
// Three rules are built in, so a site cannot get them wrong by configuration:
//   1. Nothing a visitor or another site wrote is copied into a tool call. Arguments come
//      from the script only.
//   2. A request that carries an Authorization header is refused unread, so a key sent
//      that way is not used here.
//   3. A tool result is repeated only where the script says so; otherwise the answer is
//      the script's own sentence.
//
// No dependencies. Runs as a Cloudflare Pages worker (see worker()) and in Node 22 (see
// serve.mjs). Apache-2.0, like the rest of this repository.

/**
 * A scripted router built from a script (see README.md for the script's shape).
 */
export class KeylessRouter {
  // The reference runtime's sandbox worker must keep its locked-down policy. A static host
  // may not apply a _headers file to files served through a worker, so worker() sets it.
  static SANDBOX_PATH = "/runtime/sandbox-worker.js";
  static SANDBOX_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";

  static CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };

  /**
   * :param script: {model, route, note, plans, otherwise, headers}. model is the name the
   *     replies carry; route is the path of the chat-completions endpoint; note opens
   *     every answer and must say the agent is scripted; plans are tried in order;
   *     otherwise is the answer when no plan applies; headers are extra reply headers.
   * :raises Error: When the script is incomplete or a pattern is not a valid expression.
   */
  constructor(script) {
    for (const key of ["model", "route", "note", "otherwise"]) {
      if (typeof script?.[key] !== "string" || !script[key].trim()) {
        throw new Error(`The script needs a "${key}" text.`);
      }
    }
    if (!Array.isArray(script.plans) || !script.plans.length) {
      throw new Error('The script needs at least one plan in "plans".');
    }
    this.model = script.model;
    this.route = script.route;
    this.note = script.note;
    this.otherwise = script.otherwise;
    this.headers = { ...(script.headers || {}) };
    this.plans = script.plans.map((plan, index) => {
      if (typeof plan?.when !== "string" || !Array.isArray(plan.steps) || !plan.steps.length || !plan.answer) {
        throw new Error(`Plan ${index + 1} needs "when", "steps" and "answer".`);
      }
      return {
        when: new RegExp(plan.when),
        steps: plan.steps.map((step) => {
          const pattern = step.each ?? step.call;
          if (typeof pattern !== "string") {
            throw new Error(`A step of plan ${index + 1} needs "call" or "each".`);
          }
          return {
            every: step.each !== undefined,
            name: new RegExp(pattern),
            except: step.except ? new RegExp(step.except) : null,
            args: structuredClone(step.args || {}),
          };
        }),
        answer: {
          from: plan.answer.from ? new RegExp(plan.answer.from) : null,
          fields: plan.answer.fields || null,
          text: plan.answer.text || null,
          missing: plan.answer.missing || this.otherwise,
        },
      };
    });
  }

  /**
   * Pick the next step of one agent turn from the tools it was offered and the tools it
   * already called. What the messages say is not read, except the one tool result an
   * answer repeats.
   *
   * :param messages: The chat-completions messages of this turn.
   * :param tools: The tools offered to the agent.
   * :return: {call: {name, args}} for a tool call, or {content} for the final answer.
   */
  nextStep(messages = [], tools = []) {
    const names = (tools || []).map((tool) => tool?.function?.name).filter(Boolean);
    const results = (messages || []).filter((message) => message?.role === "tool");
    const called = new Set(results.map((message) => message.name).filter(Boolean));
    for (const message of messages || []) {
      for (const call of message?.tool_calls || []) {
        if (call?.function?.name) {
          called.add(call.function.name);
        }
      }
    }
    const plan = this.plans.find((item) => names.some((name) => item.when.test(name)));
    if (!plan) {
      return { content: `${this.note}\n\n${this.otherwise}` };
    }
    for (const step of plan.steps) {
      const matches = names.filter((name) => step.name.test(name) && !(step.except && step.except.test(name)));
      const next = (step.every ? matches : matches.slice(0, 1)).find((name) => !called.has(name));
      if (next) {
        return { call: { name: next, args: structuredClone(step.args) } };
      }
    }
    return { content: `${this.note}\n\n${this.answerOf(plan.answer, results)}` };
  }

  /**
   * The final answer of a plan: a fixed text, a tool result as it is, or one text field
   * of a JSON tool result. A result without that field is not passed on.
   */
  answerOf(answer, results) {
    if (!answer.from) {
      return answer.text || this.otherwise;
    }
    const last = [...results].reverse().find((message) => answer.from.test(message.name || ""));
    // The reference runtime names each tool result. A result that carries only an id is
    // not matched: the answer is then the script's own sentence, never a guess.
    if (!last) {
      return answer.missing;
    }
    const text = KeylessRouter.textOf(last.content);
    if (!answer.fields) {
      return text;
    }
    try {
      const parsed = JSON.parse(text);
      for (const field of answer.fields) {
        const value = field.split(".").reduce((node, key) => node?.[key], parsed);
        if (typeof value === "string" && value.trim()) {
          return value;
        }
      }
    } catch { /* not JSON */ }
    return answer.missing;
  }

  static textOf(content) {
    if (typeof content === "string") {
      return content;
    }
    if (Array.isArray(content)) {
      return content.map((part) => part?.text || "").join("");
    }
    return JSON.stringify(content ?? "");
  }

  /**
   * One reply as the server-sent-events stream the runtime reads.
   */
  sseOf(step) {
    const chunk = (delta, finish) => `data: ${JSON.stringify({ model: this.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    if (step.call) {
      const id = `call_${step.call.name}_${Date.now().toString(36)}`;
      return chunk({ role: "assistant", tool_calls: [{ index: 0, id, type: "function", function: { name: step.call.name, arguments: JSON.stringify(step.call.args) } }] }, null)
        + chunk({}, "tool_calls") + "data: [DONE]\n\n";
    }
    return chunk({ role: "assistant", content: step.content }, null) + chunk({}, "stop") + "data: [DONE]\n\n";
  }

  /**
   * Answer a request to the route.
   *
   * :param request: A fetch Request.
   * :return: A Response, or null when the request is for another path.
   */
  async respond(request) {
    if (new URL(request.url).pathname !== this.route) {
      return null;
    }
    const cors = KeylessRouter.CORS;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: cors });
    }
    if (request.headers.has("Authorization")) {
      return new Response("The scripted demo agent takes no API key, so this request was refused and the key was not used.", { status: 400, headers: { ...cors, "Content-Type": "text/plain" } });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("The scripted demo agent could not read this request.", { status: 400, headers: { ...cors, "Content-Type": "text/plain" } });
    }
    return new Response(this.sseOf(this.nextStep(body.messages, body.tools)), {
      headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-store", ...this.headers },
    });
  }

  /**
   * A Cloudflare Pages worker (the default export of a site's _worker.js): the route is
   * answered from the script, every other path is a static file, readable by other sites,
   * and the runtime's sandbox worker keeps its content security policy.
   */
  worker() {
    return {
      fetch: async (request, env) => {
        const reply = await this.respond(request);
        if (reply) {
          return reply;
        }
        const asset = await env.ASSETS.fetch(request);
        const response = new Response(asset.body, asset);
        if (!response.headers.has("Access-Control-Allow-Origin")) {
          response.headers.set("Access-Control-Allow-Origin", "*");
        }
        if (new URL(request.url).pathname === KeylessRouter.SANDBOX_PATH && !response.headers.has("Content-Security-Policy")) {
          response.headers.set("Content-Security-Policy", KeylessRouter.SANDBOX_CSP);
        }
        return response;
      },
    };
  }
}

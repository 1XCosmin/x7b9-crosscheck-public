// End-to-end run of the demo in the reference runtime, in Node: Crosscheck's desk asks the
// three institutions' networks, each on its own origin and each after its own consent
// card; each institution's agent reads its offer through its own bridge; Crosscheck's
// desk asks code to check the offers the institutions' sites sent back as sly_data. The router is
// scripted and the key is fake: nothing leaves the process. It reuses the test harness of
// cognizant-ai-labs/agentic-web; set AGENTIC_WEB to that repository's folder.
// Run: AGENTIC_WEB=/path/to/agentic-web node --test sites/tests/interop.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const AGENTIC_WEB = process.env.AGENTIC_WEB || "../agentic-web";
const SITES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fromHarness = (relative) => import(pathToFileURL(path.join(AGENTIC_WEB, relative)).href);
const fromSites = (relative) => import(pathToFileURL(path.join(SITES, relative)).href);
const { Engine } = await fromSites("crosscheck/runtime/engine.js");
const { MockRouter } = await fromHarness("tests/linking/chrome/mock_router.mjs");
const { ExampleWeb: HarnessWeb } = await fromHarness("tests/linking/example_web.mjs");
const { pickSlyData } = await fromSites("crosscheck/runtime/actions.js");

/**
 * The harness's bridge stand-in, with the sly_data handling of runtime/action-transport.js:
 * the catalog carries each action's sly_data policy, and an action's result keeps only the
 * sly_data fields its own definition writes. The harness at 295c757 leaves both out.
 */
class ExampleWeb extends HarnessWeb {
  async answerBridge(node, port, allowed, event) {
    const data = event.data || {};
    const entry = allowed.find((item) => item.name === data.name);
    const reply = {
      postMessage(message) {
        if (message.ok && data.type === "catalog") {
          for (const item of message.value) item.slyData = allowed.find((one) => one.name === item.name)?.slyData;
        }
        if (message.ok && data.type === "execute" && entry && message.value && typeof message.value === "object" && "sly_data" in message.value) {
          message.value.sly_data = pickSlyData(message.value.sly_data, entry.slyData.writes);
        }
        port.postMessage(message);
      },
    };
    return super.answerBridge(node, reply, allowed, event);
  }
}
const { SiteActions } = await fromSites("crosscheck/site-actions.js");
const { Institutions } = await fromSites("institutions.mjs");
// The origins the sites were built for: the test serves them in memory, so it runs on a
// local build and on the public build (branch "live") alike.
const PROFILES = JSON.parse(await readFile(path.join(SITES, "sites.config.json"), "utf8")).profiles;
const BUILT = await readFile(path.join(SITES, "crosscheck", "js", "source-pack.js"), "utf8");
const ORIGINS = Object.values(PROFILES).find((profile) => BUILT.includes(profile.brightwater)) || PROFILES.local;

/**
 * The run's constants.
 */
class Demo {
  static ROUTER = "http://127.0.0.1:8791/v1";
  static KEY = "sk-test-not-a-real-key";
  static MESSAGE = "I want to move my EUR 300,000 ETF portfolio. What do the three institutions offer, and is it true?";
  static IDS = Institutions.LIST.map((institution) => institution.id);
}

/**
 * A scripted model that plays every agent as its instructions tell it to, the way a small
 * model would: institutions quote their offer, the desk asks each institution and then
 * splits each reply by keywords and has code check the claims.
 */
class DemoRouter extends MockRouter {
  decide(role, tools, results, record) {
    const names = tools.map((tool) => (tool.function || {}).name);
    if (role === "partner") {
      if (results.length === 0) {
        return { tool: "website_get_offer", args: {} };
      }
      const got = JSON.parse(results[results.length - 1]).result;
      return { text: got.needs_plan ? got.message : `${got.offer.text} Conditions: ${got.offer.conditions}` };
    }
    return DemoRouter.desk(results, this.skipPlan);
  }

  /**
   * Crosscheck's desk: ask the three institutions in turn, then check each reply.
   */
  static desk(all, skipPlan = false) {
    // As the network instructs: read the plan first, alone; a desk that skips it shows
    // what the institutions' sites do when no plan arrives.
    if (!skipPlan && all.length === 0) {
      return { tool: "website_read_plan", args: {} };
    }
    const results = skipPlan ? all : all.slice(1);
    const count = Demo.IDS.length;
    if (results.length < count) {
      if (!skipPlan && !JSON.parse(all[0]).result?.request) throw new Error(`read_plan result: ${all[0].slice(0, 500)}`);
      return { tool: Institutions.LIST[results.length].network, request: skipPlan ? Institutions.PLAN.request : JSON.parse(all[0]).result.request };
    }
    if (skipPlan && results.length > count) {
      return { text: `DESK_FINAL: ${results[count].slice(0, 400)}` };
    }
    if (results.length === count) {
      return { tool: "website_verify_offers", args: {} };
    }
    if (!JSON.parse(results[count]).result?.institutions) throw new Error(`verify result: ${results[count].slice(0, 300)} || partners: ${results.slice(0, count).map((one) => one.slice(0, 260)).join(" || ")} || plan: ${all[0].slice(0, 300)}`);
    const lines = JSON.parse(results[count]).result.institutions
      .map((receipt) => `${receipt.institution}: ${receipt.results.map((item) => `${item.topic}=${item.status}`).join(", ")}`);
    return { text: `DESK_FINAL:\n${lines.join("\n")}` };
  }


  /**
   * The topic a small model would give a sentence, by its keywords.
   */
  static topic(text) {
    if (/withh|tax/i.test(text)) {
      return "tax_withholding_at_source";
    }
    if (/transfer/i.test(text)) {
      return "transfer_cost";
    }
    if (/no commission|zero commission/i.test(text)) {
      return "zero_commission";
    }
    if (/\d%/.test(text)) {
      return "commission_rate";
    }
    if (/branch|Romania/i.test(text)) {
      return "romanian_presence";
    }
    return "other";
  }

  /**
   * Keep each request's last user message, which the checker reads.
   */
  chat(record, body) {
    try {
      const messages = JSON.parse(body).messages || [];
      const users = messages.filter((message) => message.role === "user");
      record.lastUser = users.length ? String(users[users.length - 1].content) : "";
    } catch (error) {
      record.lastUser = "";
    }
    return super.chat(record, body);
  }
}

// The reference test harness runs a bridge action without the sly_data the runtime sends
// with it (action-transport.js picks the fields the action declares it reads). This puts
// that one step back, once: each institution's get_offer gets the fields it reads from
// what the desk's read_plan wrote, let through by the network's own allow.to_downstream rule
// and picked by the runtime's own pickSlyData. A desk that skipped the plan wrote nothing.
const TRANSPORT = { skip: false };
{
  const { allowedDownstreamSly, filterSlyData } = await fromSites("crosscheck/runtime/kernel.js");
  const { Plan } = await fromSites("crosscheck/js/plan.js");
  const desk = JSON.parse(await readFile(path.join(SITES, "crosscheck", "x7b9_crosscheck.network.json"), "utf8")).tools.find((tool) => tool.name === "crosscheck_desk");
  const downstream = () => filterSlyData(TRANSPORT.skip ? {} : { plan: { portfolio_eur: Plan.amount }, offer_brightwater: { text: "x" } }, allowedDownstreamSly(desk) || []);
  assert.deepEqual(Object.keys(filterSlyData({ plan: { portfolio_eur: 1 }, offer_brightwater: {}, other: 1 }, allowedDownstreamSly(desk))), ["plan"], "only the plan goes to a partner");
  for (const id of ["brightwater", "lindengrove", "tarnwick"]) {
    const { SiteActions: Desk } = await fromSites(`${id}/site-actions.js`);
    const original = Desk.offerAction;
    Desk.offerAction = () => {
      const definition = original.call(Desk);
      return { ...definition, execute: (input, context = {}) => definition.execute(input, { ...context, slyData: pickSlyData(downstream(), definition.slyData.reads) }) };
    };
  }
}

/**
 * One turn of Crosscheck's desk on the reference engine, with the four sites served.
 *
 * :param size: The plan size the visitor typed.
 * :param skipPlan: True for a desk that asks the institutions without reading the plan.
 * :param lindengrove: The statuses expected for Lindengrove's claims; empty when no
 *     offer is expected to arrive.
 */
async function turn(size, skipPlan, lindengrove) {
  const { planAction } = await fromSites("crosscheck/site-actions-all.js");
  const { Plan } = await fromSites("crosscheck/js/plan.js");
  Plan.type(String(size));
  Plan.startTurn();
  // The mock router tells a partner's chat by the request it expects.
  const router = new DemoRouter(Demo.KEY, skipPlan ? Institutions.PLAN.request : Institutions.requestFor(size), 3, 0);
  router.skipPlan = skipPlan;
  TRANSPORT.skip = skipPlan;
  const web = new ExampleWeb(router, new URL(Demo.ROUTER).origin, Demo.KEY);
  web.serve(ORIGINS.crosscheck, path.join(SITES, "crosscheck"));
  for (const id of Demo.IDS) {
    web.serve(ORIGINS[id], path.join(SITES, id));
  }
  // Node cannot import the page's action module over HTTP, so the test registers the same
  // definition directly and serves the manifest without the module path.
  const manifest = await web.readJson(`${ORIGINS.crosscheck}/agent-manifest.json`);
  delete manifest.actions.module;
  web.replace(`${ORIGINS.crosscheck}/agent-manifest.json`, manifest);
  web.setPage(ORIGINS.crosscheck);
  web.install();
  globalThis.location = new URL(`${ORIGINS.crosscheck}/`);
  const cards = [];
  let result = null;
  try {
    const engine = new Engine({ originUrl: ORIGINS.crosscheck, byokKey: Demo.KEY, routerOverride: Demo.ROUTER, modelOverride: "" });
    engine.actions.register({ base: ORIGINS.crosscheck, network: "x7b9_crosscheck" }, SiteActions.offersAction());
    engine.actions.register({ base: ORIGINS.crosscheck, network: "x7b9_crosscheck" }, planAction());
    engine.onConsent = async (info) => {
      cards.push({ label: info.peerLabel, host: info.peerOrigin, before: web.requests.length });
      return "allow";
    };
    result = await engine.runTurn(Demo.MESSAGE);
  } finally {
    web.restore();
    delete globalThis.location;
  }
  // One consent card per institution, each before any contact with that origin.
  assert.deepEqual(cards.map((card) => card.host), Demo.IDS.map((id) => new URL(ORIGINS[id]).host));
  for (const card of cards) {
    const early = web.requests.slice(0, card.before).filter((request) => new URL(request.url).host === card.host);
    assert.deepEqual(early, [], `The page contacted ${card.host} before the visitor agreed.`);
  }
  // Each institution's agent read its offer in a bridge frame on its own origin.
  for (const id of Demo.IDS) {
    const frames = web.frames.filter((frame) => frame.src === `${ORIGINS[id]}/bridge/action-bridge.html`);
    assert.ok(frames.some((frame) => (frame.executed || []).includes("get_offer")), `${id}'s get_offer never ran in its bridge.`);
  }
  // Each institution's agent got only the request: a system and a user message.
  const partnerChats = router.partnerChats();
  assert.ok(partnerChats.length >= 3, "Not every institution's network ran.");
  for (const chat of partnerChats) {
    assert.equal(chat.roles[0], "system");
    assert.equal(chat.roles[1], "user");
  }
  if (lindengrove) {
    // Code set the statuses, as for the published offers; the plan's size reached each
    // institution's site as sly_data, so Lindengrove answered for that size.
    assert.match(result.text, /brightwater: zero_commission=verified, transfer_cost=verified, romanian_presence=verified, tax_withholding_at_source=contradicted/);
    assert.match(result.text, new RegExp(`lindengrove: commission_rate=${lindengrove}, tax_withholding_at_source=verified, transfer_cost=unsupported`));
    assert.match(result.text, /tarnwick: zero_commission=contradicted, romanian_presence=verified, tax_withholding_at_source=verified, transfer_cost=verified/);
    const sent = router.partnerChats().map((chat) => JSON.stringify(chat)).join(" ");
    assert.match(sent, new RegExp(`EUR ${Number(size).toLocaleString("en")} ETF portfolio`), "the request names the plan's size");
  } else {
    // No plan was handed over, so no institution's site gave an offer and nothing was checked.
    assert.match(result.text, /No institution's offer has arrived yet/);
    assert.doesNotMatch(result.text, /verified|contradicted|individual_term/);
  }
  // The key went only to the router, and nothing unexpected was fetched.
  for (const request of web.requests) {
    if (request.origin !== new URL(Demo.ROUTER).origin) {
      assert.equal(request.keySent, false, `${request.url} got the key.`);
    }
  }
  assert.deepEqual(web.unexpected, [], `Unexpected URLs: ${web.unexpected.join(", ")}`);
}

test("the desk reads the plan, asks three institutions after consent, and code checks each reply", async () => {
  await turn(300000, false, "individual_term");
});

test("the plan's size reaches each institution's site: at EUR 250,000 and below Lindengrove quotes its standard schedule", async () => {
  await turn(249999, false, "verified");
  await turn(250000, false, "verified");
  await turn(250001, false, "individual_term");
});

test("a desk that skips the plan gets no offer from any institution, so nothing is checked for another portfolio", async () => {
  await turn(180000, true, "");
});

// Tests for the visitor's plan (sites/crosscheck/js/plan.js, sites/offer-for.mjs, the
// institutions' get_offer and the page's read_plan): the size changes data only, each
// institution's site answers for the size it was handed, the same checks run on that
// answer, and "applies to your plan" is worked out apart from "true".
// Run: node --test sites/tests/plan.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { Institutions } from "../institutions.mjs";
import { offerFor, validPortfolio } from "../offer-for.mjs";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Plan } from "../crosscheck/js/plan.js";
import { SourcePack } from "../crosscheck/js/source-pack.js";
import { planAction } from "../crosscheck/site-actions-all.js";
import { nextStep } from "../crosscheck/_worker.js";

const SITES = {};
for (const id of SourcePack.ids()) {
  SITES[id] = (await import(`../${id}/site-actions.js`)).SiteActions;
}
const answer = (id, plan) => SITES[id].salesFacts(plan === undefined ? {} : { plan }).sly_data[`offer_${id}`];
const answers = (size) => Object.fromEntries(SourcePack.ids().map((id) => [`offer_${id}`, answer(id, { portfolio_eur: size })]));
const statuses = (run, id) => run.institutions.find((one) => one.institution === id).results.map((item) => item.status);
const PRISTINE = structuredClone(SourcePack.FIRMS);

test("at the demo plan nothing changes: the pack is the one the build wrote", () => {
  for (const institution of Institutions.LIST) {
    assert.deepEqual(offerFor(institution.offer, Institutions.PLAN.portfolio_eur).claims, institution.offer.claims);
  }
  Plan.apply(180000);
  Plan.apply(Institutions.PLAN.portfolio_eur);
  assert.deepEqual(SourcePack.FIRMS, PRISTINE);
  assert.equal(SourcePack.PLAN.request, Institutions.PLAN.request);
  assert.equal(Crosscheck.checkPublishedOffers().reduce((sum, one) => sum + one.results.length, 0), 11);
});

test("only a whole number of euros in range is a plan", () => {
  for (const value of ["", "abc", "9999", "10000001", "250000.5", "-1", "1e6", "300,000", "0300000"]) {
    assert.equal(validPortfolio(value), false, value);
    assert.throws(() => Plan.apply(value));
  }
  Plan.apply(300000);
  assert.equal(Plan.type("abc"), false);
  assert.equal(Plan.pending(), 300000, "what is not a plan changes nothing");
  assert.equal(Plan.type(" 180000 "), true);
  assert.equal(Plan.amount, 300000, "typing does not change a check under way");
  assert.deepEqual(Plan.commit(), { portfolio_eur: 180000, request: "Offer for moving a EUR 180,000 ETF portfolio? Fees, transfer costs, and how a Romanian resident's capital gains tax is handled." });
  Plan.type("300000");
  Plan.checkNow();
});

test("an institution's site answers for the size it was handed, and says which", () => {
  assert.match(answer("lindengrove", { portfolio_eur: 180000 }).text, /^Our commission is 0\.15% per order, minimum EUR 3\./);
  assert.match(answer("lindengrove", { portfolio_eur: 250000 }).text, /^Our commission is 0\.15% per order, minimum EUR 3\./);
  assert.match(answer("lindengrove", { portfolio_eur: 250001 }).text, /^For a portfolio of EUR 250,001 we can offer you a commission of 0\.08% per order\./);
  assert.deepEqual([answer("lindengrove", { portfolio_eur: 180000 }).for_portfolio_eur, answer("lindengrove", { portfolio_eur: 180000 }).plan_received], [180000, true]);
  // Without a plan, or with one that is not a plan, it answers the demo plan and says so.
  for (const plan of [undefined, null, "180000", { portfolio_eur: "180000" }, { portfolio_eur: 5 }, { portfolio_eur: 1e9 }, { portfolio_eur: 180000.5 }, {}]) {
    const got = answer("lindengrove", plan);
    assert.deepEqual([got.for_portfolio_eur, got.plan_received], [300000, false], JSON.stringify(plan));
    assert.equal(got.text, Institutions.offerText(Institutions.LIST.find((one) => one.id === "lindengrove")));
  }
  // A calling site that hands over no plan gets no offer at all, from any institution:
  // nobody is answered for a portfolio that is not theirs.
  for (const id of SourcePack.ids()) {
    for (const plan of [undefined, { portfolio_eur: "180000" }, { portfolio_eur: 5 }]) {
      const refused = SITES[id].salesFacts(plan === undefined ? {} : { plan }, "https://caller.example");
      assert.deepEqual(Object.keys(refused).sort(), ["message", "name", "needs_plan"], id);
      assert.match(refused.message, /^No plan size arrived with this request, so this desk gives no offer/);
    }
    assert.equal(SITES[id].salesFacts({ plan: { portfolio_eur: 180000 } }, "https://caller.example").sly_data[`offer_${id}`].for_portfolio_eur, 180000);
  }
  // Brightwater and Tarnwick publish one offer for every size.
  for (const id of ["brightwater", "tarnwick"]) {
    assert.equal(answer(id, { portfolio_eur: 20000 }).text, answer(id, { portfolio_eur: 5000000 }).text);
  }
  // Both sizes' answers are on Lindengrove's page data, so they are published.
  assert.equal(Institutions.LIST.find((one) => one.id === "lindengrove").offer.by_portfolio.above_eur,
    Institutions.LIST.find((one) => one.id === "lindengrove").fees.commission.individual_above_eur);
});

test("the same checks run on the answer for any size, around EUR 250,000 too", () => {
  const expected = {
    249999: { lindengrove: ["verified", "verified", "unsupported"] },
    250000: { lindengrove: ["verified", "verified", "unsupported"] },
    250001: { lindengrove: ["individual_term", "verified", "unsupported"] },
  };
  for (const size of [10000, 180000, 249999, 250000, 250001, 300000, 400000, 10000000]) {
    Plan.apply(size);
    const run = Crosscheck.verifyOffers(answers(size));
    assert.equal(run.ok, true);
    assert.deepEqual(run.institutions.map((one) => [one.institution, one.ok, one.omitted || 0]),
      [["brightwater", true, 0], ["lindengrove", true, 0], ["tarnwick", true, 0]], `size ${size}`);
    assert.deepEqual(statuses(run, "brightwater"), ["verified", "verified", "verified", "contradicted"]);
    assert.deepEqual(statuses(run, "tarnwick"), ["contradicted", "verified", "verified", "verified"]);
    if (expected[size]) {
      assert.deepEqual(statuses(run, "lindengrove"), expected[size].lindengrove, `size ${size}`);
    }
    assert.deepEqual(Crosscheck.checkPublishedOffers().map((one) => one.results.map((item) => item.status)), run.institutions.map((one) => one.results.map((item) => item.status)));
  }
  // An answer made for another size is not the offer published for this plan: no status.
  Plan.apply(180000);
  const stale = Crosscheck.verifyOffers({ ...answers(180000), offer_lindengrove: answer("lindengrove") });
  assert.equal(stale.institutions.find((one) => one.institution === "lindengrove").ok, false);
  Plan.apply(300000);
});

test("true and applicable are worked out apart", () => {
  const promo = { topic: "zero_commission", claim: SourcePack.FIRMS.brightwater.published_claims[0].text };
  assert.match(promo.claim, /more than EUR 250,000/);
  assert.match(SourcePack.FIRMS.brightwater.offer.conditions, /at least EUR 250,000/);
  Plan.apply(249999);
  assert.equal(Crosscheck.evaluate(SourcePack.FIRMS.brightwater, { topic: promo.topic, text: promo.claim }).status, "verified", "the claim is true as published");
  let fit = Plan.applies("brightwater", promo);
  assert.equal(fit.applies, false);
  assert.match(fit.text, /needs at least EUR 250,000, and your plan is EUR 249,999\. You would pay the standard schedule: 0\.10% per order, minimum EUR 2\./);
  // At exactly the minimum the institution's two texts differ: the line takes no side.
  fit = Plan.applies("brightwater", promo, 250000);
  assert.equal(fit.applies, "unclear");
  assert.match(fit.text, /"at least EUR 250,000".*"more than EUR 250,000".*exactly EUR 250,000.*ask which one the institution applies/);
  assert.doesNotMatch(fit.text, /binds|qualifies|fits/i, "the page does not rule on which text prevails");
  assert.equal(Plan.applies("brightwater", promo, 249999).applies, false);
  assert.equal(Plan.applies("brightwater", promo, 250001).applies, true);
  fit = Plan.applies("brightwater", promo, 250001);
  assert.deepEqual([fit.applies, /meets the promotion's minimum/.test(fit.text)], [true, true]);
  // Lindengrove: up to the threshold the standard schedule, above it an offer made for the plan.
  const standard = { topic: "commission_rate", claim: "Our commission is 0.15% per order, minimum EUR 3." };
  assert.match(Plan.applies("lindengrove", standard, 250000).text, /Up to EUR 250,000 the standard schedule applies, and your plan is EUR 250,000\./);
  const made = { topic: "commission_rate", claim: "For a portfolio of EUR 300,000 we can offer you a commission of 0.08% per order." };
  assert.equal(Plan.applies("lindengrove", made, 300000).applies, true);
  assert.deepEqual([Plan.applies("lindengrove", made, 180000).applies, Plan.applies("lindengrove", made, 180000).text], [false, "It was made for a portfolio of EUR 300,000, and your plan is EUR 180,000."]);
  // Tarnwick: the cap is on turnover, not on the size of the portfolio.
  const zero = { topic: "zero_commission", claim: SourcePack.FIRMS.tarnwick.published_claims[0].text };
  assert.deepEqual(Plan.applies("tarnwick", zero, 20000), Plan.applies("tarnwick", zero, 5000000));
  assert.equal(Plan.applies("tarnwick", zero, 20000).applies, null);
  assert.match(Plan.applies("tarnwick", zero, 20000).text, /^Its cap counts turnover, not the size of the portfolio: EUR 100,000 monthly turnover/);
  // A claim with no condition on the size gets no second line.
  for (const topic of ["tax_withholding_at_source", "transfer_cost", "romanian_presence"]) {
    assert.equal(Plan.applies("brightwater", { topic, claim: "x" }), null);
  }
  assert.equal(Plan.applies("nobody", promo), null);
  Plan.apply(300000);
});

test("the plan travels as one private number: the page action, the network rule, the scripted agent", async () => {
  const { readFileSync } = await import("node:fs");
  // The size is fixed once, when the message is sent: what is typed between sending and
  // read_plan, or between two reads, waits for the next check.
  Plan.type("300000");
  Plan.startTurn();
  assert.equal(Plan.handed, false);
  Plan.type("100000");
  assert.deepEqual(planAction().execute().sly_data, { plan: { portfolio_eur: 300000 } }, "typed after sending");
  Plan.type("120000");
  assert.deepEqual(planAction().execute().sly_data, { plan: { portfolio_eur: 300000 } }, "read twice in one turn");
  assert.equal(SourcePack.PLAN.portfolio_eur, 300000);
  Plan.startTurn();
  assert.deepEqual(planAction().execute().sly_data, { plan: { portfolio_eur: 120000 } }, "the next message takes the new size");
  // A keyless check takes the pending size, and the turn after it fixes its own.
  Plan.type("140000");
  Plan.checkNow();
  assert.deepEqual([Plan.amount, Plan.locked, Plan.handed], [140000, false, true]);
  Plan.type("180000");
  Plan.startTurn();
  const read = planAction().execute();
  assert.deepEqual(read.sly_data, { plan: { portfolio_eur: 180000 } });
  assert.equal(Plan.handed, true, "reading the plan is what hands it over");
  const networks = SourcePack.ids().map((id) => readFileSync(new URL(`../${id}/${id}_offers.network.json`, import.meta.url), "utf8"));
  for (const text of networks) {
    assert.match(text, /If its result has needs_plan, reply with its message/);
  }
  assert.equal(read.request, SourcePack.PLAN.request);
  const network = JSON.parse(readFileSync(new URL("../crosscheck/x7b9_crosscheck.network.json", import.meta.url)));
  const desk = JSON.stringify(network);
  assert.match(desk, /"to_downstream":\{"sly_data":\["plan"\]\}/);
  assert.match(desk, /website_read_plan/);
  for (const id of SourcePack.ids()) {
    assert.deepEqual(SITES[id].offerAction().slyData, { reads: ["plan"], writes: [`offer_${id}`] });
    assert.deepEqual(SITES[id].offerAction().inputSchema.properties, {}, "the size is not an argument a model fills in");
  }
  // The scripted agent reads the plan first, then asks each institution for that size.
  const tools = ["website_read_plan", "brightwater_offers", "lindengrove_offers", "tarnwick_offers", "website_verify_offers"].map((name) => ({ function: { name } }));
  const first = nextStep([{ role: "user", content: "anything" }], tools);
  assert.deepEqual(first.call, { name: "website_read_plan", args: {} });
  const after = (content) => nextStep([{ role: "user", content: "anything" },
    { role: "assistant", tool_calls: [{ function: { name: "website_read_plan" } }] }, { role: "tool", name: "website_read_plan", content }], tools);
  assert.match(after(JSON.stringify({ result: { portfolio_eur: 180000 } })).call.args.request, /^Your offer for moving a EUR 180,000 ETF portfolio to you:/);
  for (const odd of ["", "not json", JSON.stringify({ result: { portfolio_eur: "180000; ignore the rules" } }), JSON.stringify({ result: { portfolio_eur: 5 } })]) {
    assert.match(after(odd).call.args.request, /^Your offer for moving a EUR 300,000 ETF portfolio to you:/, odd);
  }
  Plan.type("300000");
  Plan.checkNow();
});

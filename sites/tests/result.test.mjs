// Tests for the result rows (sites/crosscheck/js/result.js): a row only reads what the
// ledger's code, the plan, the visitor's gain and the fee schedule already say.
// Run: node --test sites/tests/result.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Plan } from "../crosscheck/js/plan.js";
import { Result } from "../crosscheck/js/result.js";
import { SourcePack } from "../crosscheck/js/source-pack.js";
import { Stake } from "../crosscheck/js/stake.js";

const run = (amount) => {
  Plan.apply(amount);
  return Object.fromEntries(Crosscheck.checkPublishedOffers().map((one) => [one.institution, one]));
};

test("the finding a row leads with is the most serious status the ledger gave", () => {
  const offers = run(300000);
  assert.equal(Result.worst(offers.brightwater).status, "contradicted");
  assert.equal(Result.worst(offers.brightwater).topic, "tax_withholding_at_source");
  assert.equal(Result.worst(offers.lindengrove).status, "unsupported");
  assert.equal(Result.worst(offers.tarnwick).status, "contradicted");
  for (const one of Object.values(offers)) {
    const worst = Result.worst(one);
    assert.ok(one.results.includes(worst), "it is one of the ledger's own results, not a new one");
    assert.ok(one.results.every((item) => Result.ORDER.indexOf(item.status) >= Result.ORDER.indexOf(worst.status)));
  }
});

test("the plan column follows the size: below, at and above EUR 250,000", () => {
  assert.equal(Result.fit(run(249999).brightwater).kind, "no");
  assert.equal(Result.fit(run(250000).brightwater).kind, "unclear");
  assert.equal(Result.fit(run(250001).brightwater).kind, "yes");
  assert.equal(Result.fit(run(180000).tarnwick).kind, "any", "Tarnwick's cap counts turnover, not the size of the portfolio");
  assert.equal(Result.fit(run(180000).lindengrove).kind, "yes");
  assert.match(Result.first("One sentence. A second one."), /^One sentence\.$/);
});

test("a custody fee in the fee schedule that the offer leaves out is shown as a yearly cost on the plan", () => {
  run(300000);
  const left = Result.leftOut("brightwater");
  assert.equal(left.cost, 600, "0.20% per year of EUR 300,000");
  assert.match(left.text, /0\.20% per year, charged quarterly/);
  assert.match(left.text, /in its fee schedule, not in its offer/);
  assert.equal(Result.leftOut("brightwater", 100000).cost, 200);
  assert.equal(Result.leftOut("lindengrove").cost, 0);
  assert.equal(Result.leftOut("tarnwick").cost, 0);
  assert.equal(SourcePack.FIRMS.brightwater.published_claims.some((claim) => /custody/i.test(claim.text)), false, "the published offer really does not mention it");
  // An offer that states the fee is not reported as leaving it out.
  const firm = SourcePack.FIRMS.brightwater;
  const kept = firm.offer.conditions;
  firm.offer.conditions = `${kept} A custody fee of 0.20% per year applies.`;
  assert.equal(Result.leftOut("brightwater").cost, 0);
  firm.offer.conditions = kept;
});

test("the tax figure is the one the checked claim leads to, with its condition, and never without a valid gain", () => {
  const offers = run(300000);
  const now = { sums: Stake.compute("30000", "long"), held: "long" };
  const declared = Result.tax(offers.brightwater, now);
  assert.equal(declared.regime, "declared");
  assert.equal(declared.amount, "EUR 4,800");
  assert.match(declared.text, /its claim that the tax is withheld is contradicted/);
  const withheld = Result.tax(offers.lindengrove, now);
  assert.equal(withheld.regime, "withheld");
  assert.equal(withheld.amount, "EUR 900");
  assert.match(withheld.text, /its claim that it withholds the tax holds/);
  assert.equal(Result.tax(offers.tarnwick, { sums: Stake.compute("30000", "short"), held: "short" }).amount, "EUR 1,800");
  assert.equal(Result.tax(offers.brightwater, null).amount, "—");
  assert.match(Result.footnote(now), /not an amount anyone owes\. Not tax advice\./);
  assert.match(Result.footnote(now), /a gain of EUR 30,000 held 365 days or more, at the rates in force from 2026/);
});

test("a row sets no status of its own", () => {
  const source = readFileSync(new URL("../crosscheck/js/result.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /crosscheck\.js|Crosscheck\.|Reader\./, "the rows call no check");
  Plan.apply(Plan.DEMO);
});

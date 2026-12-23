// Tests for the experiments on changed copies (sites/crosscheck/js/whatif.js): the code
// that sets the ledger's statuses checks a published claim again on a copy whose sources
// say something else, and nothing outside the copy changes.
// Run: node --test sites/tests/whatif.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Rules } from "../crosscheck/js/rules.js";
import { SourcePack } from "../crosscheck/js/source-pack.js";
import { WhatIf } from "../crosscheck/js/whatif.js";

const status = (id, value) => WhatIf.run(id, value).result.status;
const CHANGED = [["who-intermediary", "routed"], ["who-intermediary", "abroad"], ["promotion-months", "2"], ["promotion-months", "7"], ["promotion-months", "11"],
  ["turnover-cap", "none"], ["turnover-cap", "10000"], ["turnover-cap", "250000"], ["turnover-cap", "1000000"]];

test("each experiment starts from the entry as published, with the ledger's own result", () => {
  for (const experiment of WhatIf.EXPERIMENTS) {
    const run = WhatIf.run(experiment.id);
    const firm = SourcePack.FIRMS[experiment.institution];
    assert.deepEqual(run.result, Crosscheck.evaluate(firm, run.claim));
    assert.deepEqual(run.result, Crosscheck.checkOne(firm, run.claim), "the claim is a published one, so the ledger gives it this status");
    assert.deepEqual(run.changes, []);
    assert.deepEqual(run.facts, []);
  }
});

test("a bank that passes the orders abroad for execution still withholds; one the client has no contract with does not", () => {
  assert.equal(status("who-intermediary", "published"), "verified");
  const routed = WhatIf.run("who-intermediary", "routed");
  assert.equal(routed.claim.text, "As a Romanian bank we withhold your capital gains tax at source: 3% on holdings kept more than a year, 6% under a year.");
  assert.equal(routed.result.status, "verified");
  assert.deepEqual(routed.facts, [{ source: "Register data", label: "The institution's Romanian structure executes its clients' orders", before: "yes", after: "no" }]);
  assert.deepEqual(routed.changes.map((change) => change.source), ["Register extract (fictional demo register)", "Lindengrove Bank, Tax on your investment gains"]);
  assert.ok(routed.changes.some((change) => /passes them to a partner broker outside Romania, which executes them/.test(change.after) && /calculates, withholds and pays the tax/.test(change.after)));
  const abroad = WhatIf.run("who-intermediary", "abroad");
  assert.equal(abroad.result.status, "contradicted");
  assert.deepEqual(abroad.facts.map((fact) => [fact.label, fact.before, fact.after]), [
    ["The client's transactions are made through the institution's Romanian structure, as the client's own intermediary", "yes", "no"],
    ["The institution's Romanian structure executes its clients' orders", "yes", "no"],
  ]);
  assert.deepEqual(abroad.changes.map((change) => change.source), ["Register extract (fictional demo register)", "Lindengrove Bank, Tax on your investment gains"]);
  const experiment = WhatIf.EXPERIMENTS.find((item) => item.id === "who-intermediary");
  assert.match(experiment.lead, /send Lindengrove's orders abroad for execution and the claim still holds; move the client's contract and account abroad and it fails\. In the explanations below, "carries out the client's transactions" is the law's phrase as this demo reads it: the transactions are made through that intermediary, whoever executes the orders\.$/);
  assert.match(experiment.lead, /as this demo reads them/);
});

test("no experiment shows a claim that says 'nothing to declare' as verified", () => {
  for (const [id, value] of [...CHANGED, ...WhatIf.EXPERIMENTS.map((item) => [item.id, "published"])]) {
    const run = WhatIf.run(id, value);
    assert.ok(!(run.result.status === "verified" && /nothing to declare/i.test(run.claim.text)), `${id}/${value}`);
  }
});

test("the promotion's length sets the status and the sentence that explains it, for any number typed", () => {
  assert.equal(status("promotion-months", "published"), "verified");
  for (let months = 2; months < 12; months += 1) {
    const run = WhatIf.run("promotion-months", String(months));
    assert.equal(run.result.status, "contradicted");
    assert.equal(run.result.explanation, `The promotion lasts ${months} months, not 12.`);
    assert.deepEqual(run.facts, [{ source: "Fee data", label: "Length of the promotion", before: "12 months", after: `${months} months` }]);
    assert.equal(run.changes.length, 2);
    for (const change of run.changes) {
      assert.ok(change.after.includes(`${months} months`) && !change.after.includes("12 months"), change.after);
    }
  }
});

test("the turnover cap sets the status of the no-limit claim, for any cap typed", () => {
  assert.equal(status("turnover-cap", "published"), "contradicted");
  const none = WhatIf.run("turnover-cap", "none");
  assert.equal(none.result.status, "verified");
  assert.deepEqual(none.facts, [{ source: "Fee data", label: "Monthly turnover cap on zero commission", before: "EUR 100,000", after: "none" }]);
  assert.ok(none.changes.every((change) => !/EUR 100,000/.test(change.after)));
  for (const cap of [10000, 50000, 250000, 1000000]) {
    const run = WhatIf.run("turnover-cap", String(cap));
    const words = `EUR ${cap.toLocaleString("en")}`;
    assert.equal(run.result.status, "contradicted");
    assert.equal(run.result.explanation, `Zero commission is real, but it has a cap: ${words} monthly turnover; above that 0.20%, minimum EUR 10.`);
    assert.ok(run.changes.every((change) => change.after.includes(words) && !/EUR 100,000/.test(change.after)));
  }
});

test("a changed copy shows the fact the check reads and every line that states it", () => {
  for (const [id, value] of CHANGED) {
    const run = WhatIf.run(id, value);
    assert.equal(run.facts.length, id === "who-intermediary" && value === "abroad" ? 2 : 1, `${id}/${value} changes the facts the check reads`);
    assert.ok(run.changes.length >= 2, `${id}/${value} changes the lines that state it`);
  }
});

test("on a changed copy, evidence from a changed source says so and carries no capture date or link", () => {
  for (const [id, value] of CHANGED) {
    const run = WhatIf.run(id, value);
    const after = new Set(run.changes.map((change) => change.after));
    assert.ok(run.result.evidence.some((source) => source.changed), `${id}/${value} shows a changed source`);
    for (const source of run.result.evidence) {
      if (after.has(source.quote)) {
        assert.equal(source.changed, true);
        assert.match(source.source, /\(changed for this experiment\)$/);
        assert.doesNotMatch(source.source, /published/);
        assert.equal(source.captured, undefined);
        assert.equal(source.url, undefined);
      } else {
        assert.equal(source.changed, undefined);
      }
    }
  }
});

test("an experiment never changes the source pack, so the ledger's results stay the same", () => {
  const before = JSON.stringify(SourcePack.FIRMS);
  const ledger = JSON.stringify(Crosscheck.checkPublishedOffers());
  for (const [id, value] of CHANGED) {
    WhatIf.run(id, value);
  }
  assert.equal(JSON.stringify(SourcePack.FIRMS), before);
  assert.equal(JSON.stringify(Crosscheck.checkPublishedOffers()), ledger);
});

test("only the values an experiment states are taken", () => {
  assert.throws(() => WhatIf.run("no-such"), /No experiment/);
  for (const [id, value] of [["who-intermediary", "x"], ["who-intermediary", "published "], ["promotion-months", "12"], ["promotion-months", "18"], ["promotion-months", "1"], ["promotion-months", "7.5"],
    ["promotion-months", "7 months"], ["turnover-cap", "15000"], ["turnover-cap", "100000"], ["turnover-cap", "0"], ["turnover-cap", "2000000"], ["turnover-cap", "<b>"]]) {
    assert.throws(() => WhatIf.run(id, value), /does not take/, `${id}/${value}`);
  }
});

test("an experiment stops when the published text no longer says what it changes", () => {
  const firm = structuredClone(SourcePack.FIRMS.lindengrove);
  WhatIf.doc(firm, "tax-information").text = "Something else.";
  assert.throws(() => WhatIf.EXPERIMENTS.find((item) => item.id === "who-intermediary").apply(firm, "abroad"), /no longer says/);
  const again = structuredClone(SourcePack.FIRMS.lindengrove);
  WhatIf.doc(again, "tax-information").text = "Something else.";
  assert.throws(() => WhatIf.EXPERIMENTS.find((item) => item.id === "who-intermediary").apply(again, "routed"), /no longer says/);
  const promo = structuredClone(SourcePack.FIRMS.brightwater);
  WhatIf.doc(promo, "promotion-terms").text = "No length stated.";
  assert.throws(() => WhatIf.EXPERIMENTS.find((item) => item.id === "promotion-months").apply(promo, "6"), /does not state/);
});

test("the stake uses the rates of the rules, and each rule as evidence links the official act", () => {
  assert.match(Rules.get("withholding-rates").summary, new RegExp(`\\b${WhatIf.STAKE.withheld_pct}% for securities held 365 days or more`));
  assert.match(Rules.get("self-declared").summary, new RegExp(`pays ${WhatIf.STAKE.declared_pct}% through the annual tax return`));
  assert.deepEqual(WhatIf.stake(), { gain: "EUR 30,000", withheld: "EUR 900", declared: "EUR 4,800" });
  for (const rule of Rules.LIST) {
    const evidence = Rules.evidence(rule.id);
    if (rule.url) {
      // A rule outside the Fiscal Code links its own text and says where it was checked.
      assert.equal(evidence.url, rule.url);
      assert.match(evidence.url, /^https:\/\/asfromania\.ro\//);
      assert.equal(evidence.link, "open the text published by ASF");
      assert.match(evidence.source, /whether it was amended since was not checked/);
      continue;
    }
    assert.equal(evidence.url, "https://legislatie.just.ro/Public/DetaliiDocument/171282");
    assert.equal(evidence.link, "open the official consolidated text");
    assert.ok(Rules.SOURCE.endsWith(evidence.url.replace("https://", "")));
  }
});

test("the note under a changed status says only what the changed copy shows", () => {
  const experiment = WhatIf.EXPERIMENTS.find((item) => item.id === "who-intermediary");
  const changed = WhatIf.run("who-intermediary", "abroad");
  assert.equal(changed.result.status, "contradicted");
  assert.match(experiment.note(changed), /^Contradicted, rather than not supported/);
  assert.ok(changed.changes.some((change) => /does not calculate or withhold Romanian tax/.test(change.after)), "the copy's tax information denies the withholding");
  const routed = WhatIf.run("who-intermediary", "routed");
  assert.match(experiment.note(routed), /^Still verified: who executes the orders changed, who the client's intermediary is did not\./);
  assert.ok(routed.changes.some((change) => /calculates, withholds and pays the tax/.test(change.after)), "the copy's tax information still states the withholding");
  assert.equal(experiment.note(WhatIf.run("who-intermediary")), "", "no note on the entry as published");
  // The cap experiment's lead promises a constant status for any typed cap and a change only on removal.
  const cap = WhatIf.EXPERIMENTS.find((item) => item.id === "turnover-cap");
  assert.match(cap.lead, /the claim stays contradicted/);
  for (const value of ["10000", "50000", "250000", "1000000"]) {
    assert.equal(status("turnover-cap", value), "contradicted");
  }
  assert.notEqual(status("turnover-cap", "none"), "contradicted");
});

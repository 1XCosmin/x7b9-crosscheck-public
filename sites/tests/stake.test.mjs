// Tests for "Your own numbers" (sites/crosscheck/js/stake.js): the sums come from the
// rules, each institution's line follows the status the ledger gave its claim, and
// nothing typed is treated as a claim.
// Run: node --test sites/tests/stake.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Rules } from "../crosscheck/js/rules.js";
import { Stake } from "../crosscheck/js/stake.js";
import { WhatIf } from "../crosscheck/js/whatif.js";

const run = () => ({ ok: true, institutions: Crosscheck.checkPublishedOffers() });

test("the rates are the ones the rules state", () => {
  assert.equal(Stake.since(), "2026", "both rates apply from 2026, and the section says so");
  const rates = Stake.rates();
  assert.deepEqual(rates, { long: 3, short: 6, days: 365, declared: 16 });
  assert.match(Rules.get("withholding-rates").summary, new RegExp(`${rates.long}% for securities held ${rates.days} days or more, ${rates.short}% for less`));
  assert.match(Rules.get("withholding-rates").quote, /3%.*365 de zile inclusiv/);
  assert.match(Rules.get("self-declared").summary, new RegExp(`pays ${rates.declared}%`));
  assert.match(Rules.get("self-declared").quote, /cotei de 16%/);
  assert.equal(WhatIf.STAKE.withheld_pct, rates.long);
  assert.equal(WhatIf.STAKE.declared_pct, rates.declared);
});

test("the sums on the first screen's example are the ones this section computes", () => {
  const sums = Stake.compute(WhatIf.STAKE.gain_eur, "long");
  assert.deepEqual(sums, { gain: 30000, rate: 3, withheld: 900, declared: 4800, difference: 3900 });
  assert.equal(Stake.eur(sums.withheld), WhatIf.stake().withheld);
  assert.equal(Stake.eur(sums.declared), WhatIf.stake().declared);
  assert.deepEqual(Stake.compute("12345", "short"), { gain: 12345, rate: 6, withheld: 741, declared: 1975, difference: 1234 });
});

test("only a whole number of euros in range is computed on", () => {
  for (const value of ["", "abc", "12.5", "-5", "99", "10000001", "1e5", " 300", "300 EUR"]) {
    assert.equal(Stake.accepts(value), false, value);
    assert.throws(() => Stake.compute(value, "long"));
  }
  assert.equal(Stake.accepts("100"), true);
  assert.equal(Stake.accepts(10000000), true);
  assert.throws(() => Stake.compute(1000, "medium"));
});

test("each institution's line follows the status the ledger gave its claim", () => {
  const sums = Stake.compute(50000, "long");
  const lines = Stake.lines(run(), sums);
  assert.deepEqual(lines.map((line) => [line.institution, line.status, line.regime]),
    [["brightwater", "contradicted", "declared"], ["lindengrove", "verified", "withheld"], ["tarnwick", "verified", "withheld"]]);
  assert.match(lines[0].text, /pay EUR 8,000 \(16%\), not the EUR 1,500 .*: EUR 6,500 more\.$/);
  assert.match(lines[1].text, /tax withheld would be EUR 1,500 \(3%, the rate the law sets\)\. Losses .* \(art\. 97 alin\. \(8\^5\)\)\.$/);
  assert.equal(lines[0].name, "Brightwater Markets Ltd (fictional)");
  assert.match(lines[2].ledger, /This applies to clients who open their account through the Bucharest branch/, "a condition the ledger states travels with the line");
  assert.deepEqual(Stake.lines(null, sums), []);
});

test("a status that settles nothing shows both sums, and a missing claim says so", () => {
  const sums = Stake.compute(50000, "short");
  const made = run();
  made.institutions[0].results = made.institutions[0].results.map((item) => (item.topic === Stake.TOPIC ? { ...item, status: "not_checked" } : item));
  made.institutions[1].results = made.institutions[1].results.filter((item) => item.topic !== Stake.TOPIC);
  made.institutions[2].ok = false;
  const lines = Stake.lines(made, sums);
  assert.deepEqual(lines.map((line) => line.regime), ["open", "none"]);
  assert.match(lines[0].text, /EUR 3,000; if you declare it yourself, EUR 8,000/);
  for (const status of ["unsupported", "individual_term", "not_checked", "anything"]) {
    assert.equal(Stake.regime(status), "open");
  }
});

const source0 = readFileSync(new URL("../crosscheck/js/stake.js", import.meta.url), "utf8");

test("the questions rest on articles the rules hold, and the section judges nothing typed", () => {
  const articles = Rules.LIST.map((rule) => rule.article);
  for (const question of Stake.questions()) {
    assert.ok(question.basis === "" || articles.includes(question.basis), question.basis);
    assert.match(question.ask, /\?$/);
  }
  assert.equal(Stake.questions().filter((question) => question.basis === "").length, 1, "only the request for a written answer rests on no article");
  assert.doesNotMatch(source0, /If the answer to any/, "no answer alone proves that the tax is not withheld");
  // The slip asks what the rule asks: the intermediary the client's contract is with must itself qualify, whoever executes the orders.
  assert.match(Rules.get("withholding-who").summary, /As this demo reads the rule, that is the intermediary the client's transactions are made through: authorised for the service and in a direct contract with the client, whether it executes the orders itself or passes them on for execution\./, "the reading is marked as the demo's, since the article does not say it in those words");
  assert.match(Rules.get("intermediary-contract").quote, /autorizat să ofere serviciul și are relația contractuală directă cu investitorul contribuabil, pentru titlurile de valoare, altele decât titlurile de participare$/);
  assert.match(Rules.get("intermediary-contract").summary, /^For securities other than fund units, /, "the summary carries the article's own limit");
  assert.match(Rules.get("intermediary-contract").summary, /art\. 9 alin\. \(7\) says the rules set for transferable securities also apply to exchange-traded funds/);
  assert.match(Rules.get("intermediary-contract").summary, /its author found, in a web search on 23 December 2026, no official position on a bank that passes orders to a broker abroad for execution/);
  assert.match(source0, /It may pass your orders to another broker for execution\. A bank, branch or office/);
  assert.doesNotMatch(source0, /another company may hold your securities\. A bank/, "the reading says nothing about who holds the securities");
  assert.match(source0, /A bank, branch or office in Romania does not qualify when the investment service is provided by a company abroad, even one of the same brand\./);
  assert.match(Stake.questions()[0].ask, /^Which company provides my investment service and takes my orders/);
  assert.doesNotMatch(Stake.questions().map((question) => question.ask).join(" "), /carries out my transactions/, "no question makes the execution of orders the test");
  assert.doesNotMatch(source0, /institutions above/, "the printed slip refers to nothing that is not on it");
  const source = readFileSync(new URL("../crosscheck/js/stake.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /crosscheck\.js|Crosscheck\.|Reader\./, "the section calls no check");
});

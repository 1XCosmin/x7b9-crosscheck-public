// Tests for "For your own broker" (sites/crosscheck/js/own.js): the outcome on the
// visitor's answers comes from the engine's own check, nothing is settled while an answer is missing,
// a single tax figure needs the company and its documents to say the same thing, and nothing is
// presented as a check of a real broker.
// Run: node --test sites/tests/own.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Own } from "../crosscheck/js/own.js";
import { Stake } from "../crosscheck/js/stake.js";

const now = { sums: Stake.compute("30000", "long"), held: "long" };
const all = ["resident", "branch", "abroad"].flatMap((entity) => ["withholds", "denies", "silent"].map((documents) => ({ entity, documents })));
const values = (id) => ["", ...Own.QUESTIONS.find((question) => question.id === id).options.map((option) => option.value)];

test("on known answers the engine's check holds only for a company or branch in Romania that provides the service, whose documents do not deny withholding", () => {
  assert.equal(all.length, 3 * 3);
  for (const facts of all) {
    const expected = facts.entity !== "abroad" && facts.documents !== "denies";
    assert.equal(Own.decide(facts), expected, JSON.stringify(facts));
    const result = Crosscheck.evaluate(Own.firm(facts), Own.CLAIM);
    assert.equal(result.topic, "tax_withholding_at_source");
    assert.equal(Own.decide(facts), result.status === "verified", "the decision is the engine's status, not a rule of this file");
  }
  const source = readFileSync(new URL("../crosscheck/js/own.js", import.meta.url), "utf8");
  assert.match(source, /Crosscheck\.evaluate\(Own\.firm\(facts\), Own\.CLAIM\)/);
});

test("the first question asks for the company that provides the service, not for the brand, the executing broker or the custodian", () => {
  assert.deepEqual(Own.QUESTIONS.map((question) => question.id), ["entity", "documents"]);
  assert.match(Own.QUESTIONS[0].ask, /^Which company provides your investment service and takes your orders\?$/);
  assert.match(Own.QUESTIONS[0].hint, /not at the app or the brand/);
  assert.match(Own.QUESTIONS[0].hint, /It may pass your orders to another broker for execution, and another company may hold your securities: neither changes this answer\./);
  // Two patterns from practice, without names. A Romanian bank takes the orders and passes
  // them to a broker abroad, which executes them and holds the securities under a contract
  // of its own with the client; the bank says it withholds the tax.
  const transmits = { entity: "resident", documents: "withholds" };
  assert.equal(Own.outcome(transmits).state, "met");
  assert.equal(Own.reading(transmits, now).amount, "EUR 900");
  assert.equal(Own.firm(transmits).register.facts.romanian_structure_executes_orders, undefined, "the entry says nothing about execution");
  // A bank with a branch in Romania, whose investment service is provided by a company of
  // the same brand abroad; its documents leave the tax to the client.
  const sameBrand = { entity: "abroad", documents: "denies" };
  assert.equal(Own.outcome(sameBrand).state, "not_met");
  assert.equal(Own.reading(sameBrand, now).amount, "EUR 4,800");
  assert.match(Own.reading(sameBrand, now).why[0], /even when the same brand has a bank, a branch or an office in Romania\.$/);
  // In the engine, a branch that is not the client's intermediary gives the same outcome as no branch.
  const branch = Own.firm(sameBrand);
  branch.register.facts.romanian_presence = "branch";
  assert.notEqual(Crosscheck.evaluate(branch, Own.CLAIM).status, "verified");
});

test("a single figure is shown only when both questions are answered and the answers agree", () => {
  for (const entity of values("entity")) {
    for (const documents of values("documents")) {
      const answers = { entity, documents };
      const { state } = Own.outcome(answers);
      const reading = Own.reading(answers, now);
      const label = JSON.stringify(answers);
      if (!entity && !documents) {
        assert.equal(state, "empty", label);
        assert.equal(reading.amount, "", label);
        continue;
      }
      if (!entity || !documents) {
        assert.equal(state, "open", label);
        assert.equal(reading.amount, "EUR 900 or EUR 4,800", label);
        continue;
      }
      const fits = entity !== "abroad";
      const expected = fits
        ? { withholds: "met", silent: "unconfirmed", denies: "conflict" }[documents]
        : { withholds: "conflict", silent: "unconfirmed", denies: "not_met" }[documents];
      assert.equal(state, expected, label);
      assert.equal(reading.amount, { met: "EUR 900", not_met: "EUR 4,800" }[state] || "EUR 900 or EUR 4,800", label);
      assert.equal(reading.regime, { met: "withheld", not_met: "declared" }[state] || "open", label);
    }
  }
  const source = readFileSync(new URL("../crosscheck/js/own.js", import.meta.url), "utf8");
  assert.match(source, /a single tax figure is shown only when both questions are answered and the company and its documents say the same thing/);
  // Exactly three of the sixteen combinations give one figure: each needs the documents to say it.
  const single = values("entity").flatMap((entity) => values("documents").map((documents) => ({ entity, documents }))).filter((answers) => !/ or /.test(Own.reading(answers, now).amount) && Own.reading(answers, now).amount);
  assert.deepEqual(single, [{ entity: "resident", documents: "withholds" }, { entity: "branch", documents: "withholds" }, { entity: "abroad", documents: "denies" }]);
});

test("documents that say nothing, and answers that point different ways, are said, not resolved", () => {
  const silent = Own.reading({ entity: "branch", documents: "silent" }, now);
  assert.equal(silent.state, "unconfirmed");
  assert.match(silent.head, /^Not confirmed: on your answers your broker fits the rule, but nothing you ticked says it withholds the tax\.$/);
  assert.match(silent.note, /count on neither figure/);
  const quiet = Own.reading({ entity: "abroad", documents: "silent" }, now);
  assert.equal(quiet.state, "unconfirmed");
  assert.equal(quiet.amount, "EUR 900 or EUR 4,800");
  assert.match(quiet.head, /^Not confirmed: on your answers your broker does not fit the rule, and nothing you ticked says what its documents state about the tax\.$/);
  assert.match(quiet.note, /^Expect to declare the gain yourself, and ask it to confirm in writing that it does not withhold the tax\.$/);
  const stated = Own.reading({ entity: "abroad", documents: "withholds" }, now);
  assert.equal(stated.head, "Your answers do not fit together.");
  assert.match(stated.why.join(" "), /You ticked that its documents say it withholds the tax\. But: A company outside Romania/);
  assert.match(stated.why.join(" "), /Crosscheck cannot tell which/);
  assert.match(stated.note, /which company withholds the tax/);
  const denied = Own.reading({ entity: "resident", documents: "denies" }, now);
  assert.equal(denied.head, "Your answers do not fit together.");
  assert.match(denied.why.join(" "), /But you ticked that its documents say it does not withhold the tax\./);
  assert.match(denied.note, /Ask it why it does not withhold the tax/);
});

test("when too little is known about the intermediary, the outcome stays open and names what it turns on", () => {
  const cases = [
    [{ entity: "resident" }, /^It turns on what its documents say about the tax\.$/],
    [{ entity: "branch" }, /^It turns on what its documents say about the tax\.$/],
    [{ entity: "abroad" }, /^It turns on what its documents say about the tax\.$/],
    [{ documents: "withholds" }, /^It turns on which company provides your investment service\.$/],
    [{ documents: "denies" }, /^It turns on which company provides your investment service\.$/],
    [{ documents: "silent" }, /^It turns on which company provides your investment service\.$/],
  ];
  for (const [answers, turns] of cases) {
    const reading = Own.reading({ entity: "", documents: "", ...answers }, now);
    assert.equal(reading.state, "open", JSON.stringify(answers));
    assert.match(reading.why[0], turns);
    assert.equal(reading.amount, "EUR 900 or EUR 4,800");
    assert.equal(reading.regime, "open");
  }
  assert.equal(Own.reading({ entity: "abroad", documents: "denies" }, null).amount, "", "no figure without a valid gain");
  assert.equal(Own.reading({ entity: "branch", documents: "withholds" }, { sums: Stake.compute("30000", "short"), held: "short" }).amount, "EUR 1,800");
});

test("nothing is presented as a check of a real broker", () => {
  const source = readFileSync(new URL("../crosscheck/js/own.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Ledger\.badge|Ledger\.LABELS/, "no ledger status is shown for the visitor's broker");
  assert.doesNotMatch(source, /type = "text"|type="text"/, "the form takes no name and no free text");
  assert.match(source, /Crosscheck has checked nothing about your broker/);
  assert.match(source, /Not tax advice\./);
  for (const facts of all) {
    const firm = Own.firm(facts);
    assert.equal(firm.register.source, "Your answers, not a register");
    assert.ok(firm.documents.every((doc) => /^your answer/.test(doc.title)));
  }
  assert.match(Own.summary({ entity: "abroad", documents: "" }), /^Which company provides your investment service and takes your orders\? A company outside Romania, even if the same brand has a bank, branch or office in Romania\.$/);
  const met = Own.reading({ entity: "branch", documents: "withholds" }, now);
  assert.match(met.why.join(" "), /as this demo reads it/);
  assert.match(met.why.join(" "), /Losses .* are final/);
  assert.match(met.why.join(" "), /A company tax resident in Romania, or a Romanian branch with intermediary status, that is authorised for the investment service/, "the outcome states the condition as the rules list does");
  assert.match(met.note, /do not show that the company is authorised for the service or, for a branch, that it has intermediary status\. Ask your broker both; the second question below asks about the intermediary status\.$/);
  assert.match(Stake.questions()[1].ask, /with intermediary status\?$/, "the slip's second question asks what the note says it asks");
});

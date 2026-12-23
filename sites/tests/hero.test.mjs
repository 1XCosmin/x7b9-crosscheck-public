// Tests for the first screen (sites/crosscheck/js/hero.js): what it shows is what the
// ledger's code says, and its fixed words match the demo.
// Run: node --test sites/tests/hero.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Crosscheck } from "../crosscheck/js/crosscheck.js";
import { Hero } from "../crosscheck/js/hero.js";
import { SourcePack } from "../crosscheck/js/source-pack.js";

const PAGE = readFileSync(new URL("../crosscheck/index.html", import.meta.url), "utf8");

test("the opening claim is a published one, with the ledger's status and a real line of the client terms", () => {
  const example = Hero.example();
  assert.equal(example.status, "contradicted");
  assert.equal(example.claim, "Because we have a Romanian branch, your capital gains tax is withheld at source and you have nothing to declare.");
  assert.equal(example.source, "The Bucharest branch does not receive, transmit or execute client orders.");
  const terms = SourcePack.FIRMS.brightwater.documents.find((item) => item.id === "client-terms-4");
  assert.ok(terms.text.includes(example.source));
});

test("each institution's counts are those of the ledger, and they add up to the number on the button", () => {
  const ledger = Crosscheck.checkPublishedOffers();
  const { offers } = Hero.offers();
  assert.deepEqual(offers.map((offer) => offer.counts), ledger.map((one) => one.counts));
  const total = offers.reduce((sum, offer) => sum + Object.values(offer.counts).reduce((a, b) => a + b, 0), 0);
  assert.ok(PAGE.includes(`See all ${total} claims checked`), `${total} claims`);
});

test("an offer with a sentence added gets no status at all", () => {
  const { altered } = Hero.offers();
  assert.equal(altered.checked, false);
  assert.match(altered.reason, /no part of it was given a status/);
});

test("the page says the statuses it opens with are examples from the demo", () => {
  assert.match(PAGE, /The altered offer is an example from the demo, worked out by the same code when this page opened\./);
  assert.match(PAGE, /An institution's card shows a status only after a check: when your agent has asked, or when you run the same checks without the agents\./);
  assert.match(readFileSync(new URL("../crosscheck/js/hero.js", import.meta.url), "utf8"), /"Example from the demo"/);
});

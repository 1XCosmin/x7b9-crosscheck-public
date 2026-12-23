// "Your own numbers": what the two tax regimes mean for a gain the visitor types, which
// regime each institution's checked claim would put the visitor in, and the questions the
// same rules put to any intermediary. Code works everything out from the rules in rules.js
// and from the statuses the ledger shows. A number typed here is not a claim, so nothing
// typed gets a status.
import { Ledger } from "./ledger.js";
import { Rules } from "./rules.js";

/**
 * The visitor's own gain under the rules, and the slip of questions to take away.
 */
export class Stake {
  static TOPIC = "tax_withholding_at_source";
  static LIMITS = { min: 100, max: 10000000, start: 30000 };

  /**
   * The rates, read from the rules.
   *
   * :return: {long, short, days, declared}: the two rates withheld at source, the holding
   *     period from which the lower one applies, and the self-declared rate, in percent.
   */
  static rates() {
    const withheld = Rules.get("withholding-rates").values;
    return { long: withheld.long_pct, short: withheld.short_pct, days: withheld.long_from_days, declared: Rules.get("self-declared").values.rate_pct };
  }

  /**
   * The year from which both rates apply, read from the rules.
   *
   * :return: The later of the two rules' start years, as text.
   */
  static since() {
    return [Rules.get("withholding-rates").valid_from, Rules.get("self-declared").valid_from].sort().pop().slice(0, 4);
  }

  /**
   * Whether a typed gain is one the page computes on: a whole number of euros in range.
   *
   * :param value: The text typed.
   * :return: True when it is.
   */
  static accepts(value) {
    return /^\d+$/.test(String(value)) && Number(value) >= Stake.LIMITS.min && Number(value) <= Stake.LIMITS.max;
  }

  /**
   * The income tax on one gain under each regime, with no losses to offset.
   *
   * :param gain: The gain in euros.
   * :param held: "long" for 365 days or more, "short" for less.
   * :return: {gain, rate, withheld, declared, difference} in whole euros and percent.
   * :raises Error: When the gain or the holding period is not one the page computes on.
   */
  static compute(gain, held) {
    if (!Stake.accepts(gain) || !["long", "short"].includes(held)) {
      throw new Error("Not a gain or a holding period this page computes on.");
    }
    const rates = Stake.rates();
    const rate = held === "long" ? rates.long : rates.short;
    const withheld = Math.round(Number(gain) * rate / 100);
    const declared = Math.round(Number(gain) * rates.declared / 100);
    return { gain: Number(gain), rate, withheld, declared, difference: declared - withheld };
  }

  /**
   * The regime a checked claim about withholding puts the client in.
   *
   * :param status: The status the ledger gave the institution's claim.
   * :return: "withheld" when the claim is verified, "declared" when it is contradicted,
   *     "open" for any other status.
   */
  static regime(status) {
    return { verified: "withheld", contradicted: "declared" }[status] || "open";
  }

  /**
   * One line per institution of a run: what its checked claim means for the gain.
   *
   * :param run: The run the ledger shows, or null.
   * :param sums: A Stake.compute result.
   * :return: [{institution, name, status, regime, text, ledger}]; ledger is the ledger's own
   *     explanation of the status, with any condition it states; status is null and regime
   *     "none" when the institution's offer had no checked claim about withholding.
   */
  static lines(run, sums) {
    const eur = Stake.eur;
    const rates = Stake.rates();
    const lines = [];
    for (const one of (run && run.institutions) || []) {
      if (!one.ok) {
        continue;
      }
      const name = `${one.name}${one.fictional ? " (fictional)" : ""}`;
      const result = one.results.find((item) => item.topic === Stake.TOPIC);
      if (!result) {
        lines.push({ institution: one.institution, name, status: null, regime: "none", text: "Its offer made no claim about withholding the tax that Crosscheck checked." });
        continue;
      }
      const regime = Stake.regime(result.status);
      const text = {
        withheld: `Its claim that it withholds the tax holds. On your gain the tax withheld would be ${eur(sums.withheld)} (${sums.rate}%, the rate the law sets). Losses on transactions through it are final: not offset and not carried forward (${Rules.get("intermediary-losses").article}).`,
        declared: `Its claim that the tax is withheld does not hold. On your gain you would declare it yourself and pay ${eur(sums.declared)} (${rates.declared}%), not the ${eur(sums.withheld)} that withholding at source would mean: ${eur(sums.difference)} more.`,
        open: `Crosscheck did not settle its claim about withholding. If the tax is withheld, that is ${eur(sums.withheld)}; if you declare it yourself, ${eur(sums.declared)}.`,
      }[regime];
      lines.push({ institution: one.institution, name, status: result.status, regime, text, ledger: result.explanation });
    }
    return lines;
  }

  /**
   * The conditions the rules set, as questions for an intermediary nobody has checked.
   *
   * :return: [{ask, basis}], each with the article it rests on; basis is empty for a
   *     question that rests on no article.
   */
  static questions() {
    const rates = Stake.rates();
    const who = Rules.get("withholding-who").article;
    return [
      { ask: "Which entity carries out my transactions: your company or branch in Romania, or an entity outside Romania that my orders are passed to?", basis: who },
      { ask: "Is the entity that carries them out itself tax resident in Romania, or the Romanian permanent establishment of a non-resident, with intermediary status?", basis: who },
      { ask: `Does that entity calculate and withhold the tax on each of my gains, ${rates.long}% when held ${rates.days} days or more and ${rates.short}% when less?`, basis: Rules.get("withholding-rates").article },
      { ask: "If it does: do you confirm that my losses on transactions through it are final, not offset and not carried forward?", basis: Rules.get("intermediary-losses").article },
      { ask: "Will you give me these answers in writing?", basis: "" },
    ];
  }

  /**
   * An amount as text.
   */
  static eur(value) {
    return `EUR ${Math.round(value).toLocaleString("en")}`;
  }

  /**
   * The slip to take away: the visitor's numbers, the questions and their basis.
   *
   * :param sums: A Stake.compute result.
   * :param held: "long" or "short".
   * :return: The slip element.
   */
  static slip(sums, held) {
    const rates = Stake.rates();
    const slip = Ledger.element("div", "slip");
    slip.id = "slip";
    slip.append(Ledger.element("h3", "", "Questions for your own broker"));
    slip.append(Ledger.element("p", "", "These questions follow the conditions the tax rules set. For the demo's three fictional institutions, code checks who carries out the transactions against their documents and a register. For your own broker nobody has checked anything: ask."));
    slip.append(Ledger.element("p", "slip-sums", `On a gain of ${Stake.eur(sums.gain)} held ${held === "long" ? `${rates.days} days or more` : `less than ${rates.days} days`}: ${Stake.eur(sums.withheld)} if the tax is withheld at source (${sums.rate}%), ${Stake.eur(sums.declared)} if you declare it yourself (${rates.declared}%). Difference: ${Stake.eur(sums.difference)}.`));
    const list = document.createElement("ol");
    for (const question of Stake.questions()) {
      const item = Ledger.element("li", "", question.ask);
      if (question.basis) {
        item.append(" ", Ledger.element("span", "slip-basis", `(Fiscal Code ${question.basis})`));
      }
      list.append(item);
    }
    slip.append(list);
    slip.append(Ledger.element("p", "", `How to read the answers, as this demo reads the rule: tax is withheld at source only when the entity that carries out your transactions is itself resident in Romania, or is the Romanian permanent establishment of a non-resident, with intermediary status. A Romanian branch that does not carry out the transactions does not qualify. If the answers do not show that, expect to declare the net annual gain yourself and pay ${rates.declared}% through the annual tax return (Fiscal Code ${Rules.get("self-declared").article}). An answer nobody will put in writing settles nothing either way.`));
    const foot = Ledger.element("p", "slip-foot", `Income tax only, at the rates in force from ${Stake.since()}, on one gain with no losses to offset. Not tax advice. Rules read on the official text on ${Rules.CHECKED}: `);
    const link = Ledger.element("a", "", Rules.URL.replace("https://", ""));
    link.href = Rules.URL;
    link.target = "_blank";
    link.rel = "noopener";
    foot.append(link, ".");
    slip.append(foot);
    return slip;
  }

  /**
   * Draw the result for what the controls hold.
   */
  static draw() {
    const card = document.querySelector("#yours-card");
    const out = card.querySelector(".yours-out");
    const value = card.querySelector("#yours-gain").value.trim();
    const held = card.querySelector("input[name=yours-held]:checked").value;
    if (!Stake.accepts(value)) {
      out.replaceChildren(Ledger.element("p", "whatif-refused", `Type a whole number of euros, from ${Stake.LIMITS.min.toLocaleString("en")} to ${Stake.LIMITS.max.toLocaleString("en")}.`));
      return;
    }
    const sums = Stake.compute(value, held);
    const rates = Stake.rates();
    const parts = [];
    const both = Ledger.element("p", "yours-both");
    both.append(Ledger.element("strong", "", `Under the law, for a gain from ${Stake.since()} on: `), `${Stake.eur(sums.withheld)} if an intermediary that qualifies withholds the tax (${sums.rate}%), or ${Stake.eur(sums.declared)} if you declare the gain yourself (${rates.declared}%). The difference is ${Stake.eur(sums.difference)}.`);
    parts.push(both);
    const lines = Stake.lines(Ledger.lastRun, sums);
    if (lines.length) {
      parts.push(Ledger.element("p", "yours-title", "Which one applies depends on whether the institution's claim is true. From the ledger above, which checks the claim against the sources:"));
      for (const line of lines) {
        const row = Ledger.element("div", `yours-line yours-${line.regime}`);
        const head = Ledger.element("p", "yours-name");
        head.append(Ledger.element("strong", "", line.name), " ");
        if (line.status) {
          head.append(Ledger.badge(line.status, Ledger.LABELS[line.status]));
        }
        row.append(head, Ledger.element("p", "", line.text));
        if (line.ledger) {
          row.append(Ledger.element("p", "slip-basis", `From the ledger: ${line.ledger}`));
        }
        parts.push(row);
      }
    } else {
      const none = Ledger.element("p", "yours-title", "Which one applies depends on whether an institution's claim is true. No offers are checked yet: ");
      const link = Ledger.element("a", "", "send your agent to ask");
      link.href = "#assistant";
      none.append(link, ", and each institution's line appears here.");
      parts.push(none);
    }
    parts.push(Stake.slip(sums, held));
    const print = Ledger.element("button", "slip-print", "Print the questions");
    print.type = "button";
    print.addEventListener("click", Stake.print);
    parts.push(print);
    out.replaceChildren(...parts);
  }

  /**
   * Print the slip alone.
   */
  static print() {
    const slip = document.querySelector("#slip");
    if (!slip) {
      return;
    }
    document.querySelector("#print-slip")?.remove();
    const copy = slip.cloneNode(true);
    copy.id = "print-slip";
    document.body.append(copy);
    document.body.classList.add("print-slip");
    const done = () => {
      copy.remove();
      document.body.classList.remove("print-slip");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  /**
   * Build the controls and follow the ledger.
   */
  static start() {
    const card = document.querySelector("#yours-card");
    if (!card) {
      return;
    }
    const rates = Stake.rates();
    const box = Ledger.element("div", "whatif-card");
    const row = Ledger.element("div", "whatif-number");
    const input = document.createElement("input");
    input.type = "number";
    input.id = "yours-gain";
    input.min = String(Stake.LIMITS.min);
    input.max = String(Stake.LIMITS.max);
    input.step = "100";
    input.value = String(Stake.LIMITS.start);
    input.inputMode = "numeric";
    const label = Ledger.element("label", "", "Your gain on a sale, in EUR");
    label.htmlFor = input.id;
    row.append(label, input);
    const held = document.createElement("fieldset");
    held.append(Ledger.element("legend", "", "You held the securities"));
    for (const [value, text] of [["long", `${rates.days} days or more`], ["short", `less than ${rates.days} days`]]) {
      const option = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "yours-held";
      radio.value = value;
      radio.checked = value === "long";
      radio.addEventListener("change", Stake.draw);
      option.append(radio, " ", text);
      held.append(option);
    }
    input.addEventListener("input", Stake.draw);
    const out = Ledger.element("div", "yours-out");
    out.setAttribute("aria-live", "polite");
    box.append(row, held, out);
    card.replaceChildren(box);
    document.addEventListener("crosscheck:ledger", Stake.draw);
    Stake.draw();
  }
}

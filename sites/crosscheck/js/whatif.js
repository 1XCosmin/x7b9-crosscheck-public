// "Change a source, watch the verdict": three experiments that show the statuses are
// worked out, not written in advance. Each one takes a copy of one institution's entry in
// the source pack, changes a fact the checks read and every line that states it, and has
// the code that sets the ledger's statuses (Crosscheck.evaluate) check the same published
// claim again. The copy lives only in this
// section: the source pack, the ledger and what other sites get from verify_claims never
// change.
import { Crosscheck } from "./crosscheck.js";
import { Ledger } from "./ledger.js";
import { Rules } from "./rules.js";
import { SourcePack } from "./source-pack.js";

/**
 * The experiments and the section of the page that runs them.
 */
export class WhatIf {
  static PUBLISHED = "published";

  /**
   * What the first experiment is worth to a client, in income tax only: the same gain taxed
   * at the rate an intermediary withholds for securities held 365 days or more, or at the
   * rate of the annual return. The rates are those of Rules "withholding-rates" and
   * "self-declared"; the tests keep the two in step.
   */
  static STAKE = { gain_eur: 30000, withheld_pct: 3, declared_pct: 16 };

  /**
   * Each experiment: the institution, the topic of the published claim it checks again,
   * its control (two choices, or a number to type within a range), the values it accepts,
   * and how a value changes the copy.
   */
  static EXPERIMENTS = [
    {
      id: "who-intermediary",
      institution: "lindengrove",
      topic: "tax_withholding_at_source",
      title: "Whose client are you?",
      lead: "The tax is withheld by the intermediary the client's transactions are made through, when it is resident in Romania or has a permanent establishment there with intermediary status (Fiscal Code art. 96^1(1), read with Norms 1/6218/2023 art. 11, as this demo reads them). Brightwater's branch has no part in its clients' transactions, so its tax claim is contradicted in the ledger; Lindengrove is its clients' intermediary, so its claim is verified. On a copy, send Lindengrove's orders abroad for execution and the claim still holds; move the client's contract and account abroad and it fails. In the explanations below, \"carries out the client's transactions\" is the law's phrase as this demo reads it: the transactions are made through that intermediary, whoever executes the orders.",
      legend: "Lindengrove's sources say",
      control: {
        kind: "choice",
        options: [
          { value: "published", label: "As published: the bank is your intermediary and executes your transactions" },
          { value: "routed", label: "Changed: the bank stays your intermediary and passes your orders to a broker outside Romania, which executes them" },
          { value: "abroad", label: "Changed: your contract and account are with a company outside Romania; the bank only introduces clients" },
        ],
      },
      accepts: (value) => value === "routed" || value === "abroad",
      note: (run) => {
        if (run.result.status === "verified" && run.facts.length) {
          return "Still verified: who executes the orders changed, who the client's intermediary is did not. The bank's tax information on the copy still says it withholds the tax.";
        }
        return run.result.status === "contradicted" && run.result.evidence.some((source) => source.changed && /does not calculate or withhold Romanian tax/.test(source.quote))
          ? "Contradicted, rather than not supported: on the copy, the bank's own tax information now says it does not withhold the tax."
          : "";
      },
      apply(firm, value) {
        firm.register.facts.romanian_structure_executes_orders = false;
        if (value === "routed") {
          firm.register.entry = WhatIf.swap(firm.register.entry, "registered for investment services.", "registered for the reception and transmission of orders.");
          WhatIf.rewrite(firm, "tax-information", /is the intermediary that executes your transactions/,
            "Lindengrove Bank S.A. is your intermediary: it receives your orders under its contract with you and passes them to a partner broker outside Romania, which executes them. Lindengrove Bank S.A. calculates, withholds and pays the tax on each capital gain: 3% for securities held 365 days or more, 6% for less than 365 days. Losses on these transactions are not offset or carried forward.");
          return;
        }
        firm.register.entry = WhatIf.swap(firm.register.entry, "registered for investment services.", "which introduces clients to an investment firm outside Romania.");
        firm.register.facts.romanian_structure_is_client_intermediary = false;
        WhatIf.rewrite(firm, "tax-information", /is the intermediary that executes your transactions/,
          "Your investment account is opened and held with a partner investment firm outside Romania, under your contract with that firm, which receives and executes your orders. Lindengrove Bank S.A. introduces clients and is not a party to your transactions. Lindengrove Bank S.A. does not calculate or withhold Romanian tax on capital gains. Clients resident in Romania declare and pay the tax on their gains themselves.");
      },
    },
    {
      id: "promotion-months",
      institution: "brightwater",
      topic: "zero_commission",
      title: "How long does the promotion last?",
      lead: "The offer says 12 months. Type a shorter promotion: the status follows your number, and so does the sentence that explains it.",
      legend: "Brightwater's sources say the promotion lasts",
      control: { kind: "number", min: 2, max: 12, step: 1, published: 12, unit: "months (2 to 12)" },
      accepts: (value) => /^\d+$/.test(value) && Number(value) >= 2 && Number(value) < 12,
      apply(firm, value) {
        const months = Number(value);
        const was = `${firm.zero_commission.months} months`;
        firm.zero_commission.months = months;
        for (const id of ["promotion-terms", "offer-conditions"]) {
          const doc = WhatIf.doc(firm, id);
          if (!doc.text.includes(was)) {
            throw new Error(`"${id}" does not state "${was}".`);
          }
          doc.text = doc.text.split(was).join(`${months} months`);
        }
      },
    },
    {
      id: "turnover-cap",
      institution: "tarnwick",
      topic: "zero_commission",
      title: "Is there a limit behind “no limit”?",
      lead: "Tarnwick's zero commission is real and permanent, but its fee schedule caps it. Type another cap: the explanation follows your number, and the claim stays contradicted, because any cap contradicts “no limit”. Remove the cap and the status changes.",
      legend: "Tarnwick's sources say zero commission applies up to a monthly turnover of",
      control: { kind: "number", min: 10000, max: 1000000, step: 10000, published: 100000, unit: "EUR (10,000 to 1,000,000, in steps of 10,000)", none: "Remove the limit" },
      accepts: (value) => value === "none" || (/^\d+$/.test(value) && Number(value) >= 10000 && Number(value) <= 1000000 && Number(value) % 10000 === 0 && Number(value) !== 100000),
      apply(firm, value) {
        const zero = firm.zero_commission;
        const was = `EUR ${Number(zero.cap_eur).toLocaleString("en")}`;
        const doc = WhatIf.doc(firm, "fee-schedule");
        if (value === "none") {
          WhatIf.rewrite(firm, "fee-schedule", new RegExp(`up to ${was} monthly turnover`),
            "Stocks and ETFs: 0% commission, with no turnover limit. This is the standard schedule, not a promotion.");
          firm.fees.commission.text = "0% on stocks and ETFs, with no turnover limit";
          zero.cap = null;
          zero.cap_eur = null;
          return;
        }
        const cap = Number(value);
        const now = `EUR ${cap.toLocaleString("en")}`;
        for (const holder of [doc, firm.fees.commission]) {
          if (!holder.text.includes(was)) {
            throw new Error(`The fee schedule does not state "${was}".`);
          }
          holder.text = holder.text.split(was).join(now);
        }
        zero.cap = zero.cap.split(was).join(now);
        zero.cap_eur = cap;
      },
    },
  ];

  /**
   * The facts the checks read as data, each with the words the page shows for it. The
   * source pack keeps them beside the lines that state them; an experiment changes both.
   */
  static FACTS = [
    { source: "Register data", label: "The client's transactions are made through the institution's Romanian structure, as the client's own intermediary", read: (firm) => (firm.register.facts.romanian_structure_is_client_intermediary ? "yes" : "no") },
    { source: "Register data", label: "The institution's Romanian structure executes its clients' orders", read: (firm) => (firm.register.facts.romanian_structure_executes_orders ? "yes" : "no") },
    { source: "Fee data", label: "Length of the promotion", read: (firm) => (firm.zero_commission?.months ? `${firm.zero_commission.months} months` : "") },
    { source: "Fee data", label: "Monthly turnover cap on zero commission", read: (firm) => (firm.zero_commission ? (firm.zero_commission.cap_eur ? `EUR ${Number(firm.zero_commission.cap_eur).toLocaleString("en")}` : "none") : "") },
  ];

  /**
   * One document of an institution's entry.
   *
   * :param firm: The entry (a copy).
   * :param id: The document id.
   * :return: The document.
   * :raises Error: When the entry has no such document.
   */
  static doc(firm, id) {
    const doc = firm.documents.find((item) => item.id === id);
    if (!doc) {
      throw new Error(`No document "${id}".`);
    }
    return doc;
  }

  /**
   * Replace a document's text, after making sure it still says what the experiment is
   * about. If the published text changes one day, the experiment stops instead of showing
   * a change that no longer answers it.
   *
   * :raises Error: When the text does not match the pattern.
   */
  static rewrite(firm, id, expected, text) {
    const doc = WhatIf.doc(firm, id);
    if (!expected.test(doc.text)) {
      throw new Error(`"${id}" no longer says what this experiment changes.`);
    }
    doc.text = text;
  }

  /**
   * Replace one part of a text that must be there.
   *
   * :raises Error: When the part is missing.
   */
  static swap(text, part, replacement) {
    if (!text.includes(part)) {
      throw new Error(`The text no longer contains "${part}".`);
    }
    return text.replace(part, replacement);
  }

  /**
   * Run one experiment: check the published claim on the entry as published and on a
   * changed copy.
   *
   * :param id: The experiment id.
   * :param value: "published" for the entry as published, or a value the experiment
   *     accepts: an option, or a number in the range its control states.
   * :return: {experiment, claim, published, result, facts, changes}. published and result
   *     are Crosscheck.evaluate results; facts lists each fact the checks read as data
   *     that the choice changed, as {source, label, before, after}; changes lists each
   *     line of text the choice changed, as {source, before, after}; on the changed copy, the evidence taken from a changed
   *     source is marked changed and carries no capture date and no link.
   * :raises Error: When the experiment or the claim does not exist, the value is not one
   *     the experiment accepts, or the
   *     published text no longer matches what the experiment changes.
   */
  static run(id, value = WhatIf.PUBLISHED) {
    const experiment = WhatIf.EXPERIMENTS.find((item) => item.id === id);
    if (!experiment) {
      throw new Error(`No experiment "${id}".`);
    }
    value = String(value);
    if (value !== WhatIf.PUBLISHED && !experiment.accepts(value)) {
      throw new Error(`Experiment "${id}" does not take "${value}".`);
    }
    const original = SourcePack.FIRMS[experiment.institution];
    const claim = original.published_claims.find((item) => item.topic === experiment.topic);
    if (!claim) {
      throw new Error(`${experiment.institution} publishes no claim on "${experiment.topic}".`);
    }
    const published = Crosscheck.evaluate(original, claim);
    if (value === WhatIf.PUBLISHED) {
      return { experiment, claim, published, result: published, facts: [], changes: [] };
    }
    const copy = structuredClone(original);
    experiment.apply(copy, value);
    const facts = WhatIf.FACTS.map((fact) => ({ source: fact.source, label: fact.label, before: fact.read(original), after: fact.read(copy) }))
      .filter((fact) => fact.before !== fact.after);
    const changes = WhatIf.changes(original, copy);
    const result = Crosscheck.evaluate(copy, claim);
    const changed = new Set(changes.map((change) => change.after));
    result.evidence = result.evidence.map((source) => (changed.has(source.quote)
      ? { source: `${source.source.replace(/ \(copy\)$/, "").replace(", published fee schedule", ", fee schedule line")} (changed for this experiment)`, quote: source.quote, changed: true }
      : source));
    return { experiment, claim, published, result, facts, changes };
  }

  /**
   * The sources a changed copy states differently from the published entry, in the words
   * the ledger quotes them in: the register extract, the fee lines and the documents.
   *
   * :return: [{source, before, after}].
   */
  static changes(original, copy) {
    const pairs = [[Crosscheck.registerEvidence(original), Crosscheck.registerEvidence(copy)]];
    for (const key of ["commission", "transfer_in", "transfer_out"]) {
      pairs.push([Crosscheck.feeEvidence(original, key), Crosscheck.feeEvidence(copy, key)]);
    }
    for (const doc of original.documents) {
      pairs.push([
        { source: `${original.short}, ${doc.title}`, quote: doc.text },
        { source: `${copy.short}, ${doc.title}`, quote: WhatIf.doc(copy, doc.id).text },
      ]);
    }
    return pairs
      .filter(([before, after]) => before.quote !== after.quote)
      .map(([before, after]) => ({ source: before.source.replace(/ \(copy\)$/, "").replace(", published fee schedule", ", fee schedule line"), before: before.quote, after: after.quote }));
  }

  /**
   * The income tax on the example gain under each regime.
   *
   * :return: {gain, withheld, declared} as "EUR 30,000"-style texts.
   */
  static stake() {
    const eur = (value) => `EUR ${Math.round(value).toLocaleString("en")}`;
    const { gain_eur: gain, withheld_pct: low, declared_pct: high } = WhatIf.STAKE;
    return { gain: eur(gain), withheld: eur(gain * low / 100), declared: eur(gain * high / 100) };
  }

  /**
   * Draw one experiment's outcome for a value; a value the experiment does not take
   * shows the published result and says what it takes.
   */
  static draw(card, id, value) {
    const out = card.querySelector(".whatif-out");
    const experiment = WhatIf.EXPERIMENTS.find((item) => item.id === id);
    let run;
    let refused = "";
    try {
      if (value !== WhatIf.PUBLISHED && !experiment.accepts(String(value))) {
        refused = experiment.control.kind === "number" && Number(value) !== experiment.control.published
          ? `Type a whole number of ${experiment.control.unit}. Showing the published result.` : "";
        value = WhatIf.PUBLISHED;
      }
      run = WhatIf.run(id, value);
    } catch {
      out.replaceChildren(Ledger.element("p", "why", "This experiment is not available: the published sources no longer say what it changes."));
      return;
    }
    const parts = [];
    if (refused) {
      parts.push(Ledger.element("p", "whatif-refused", refused));
    }
    if (run.changes.length) {
      const line = Ledger.element("p", "whatif-line");
      line.append(Ledger.element("span", "tally-label", "As published:"), " ", Ledger.badge(run.published.status, Ledger.LABELS[run.published.status]),
        " ", Ledger.element("span", "whatif-arrow", "→"), " ", Ledger.element("span", "tally-label", "On your changed copy:"), " ",
        Ledger.badge(run.result.status, Ledger.LABELS[run.result.status]));
      parts.push(line);
      const note = experiment.note ? experiment.note(run) : "";
      if (note) {
        parts.push(Ledger.element("p", "whatif-note", note));
      }
      const list = Ledger.element("div", "whatif-changes");
      list.append(Ledger.element("p", "whatif-changes-title", "Changed on the copy (not what the institution publishes): the fact the check reads, and each line that states it"));
      for (const fact of run.facts) {
        const item = Ledger.element("div", "whatif-change whatif-fact");
        item.append(Ledger.element("p", "whatif-source", `${fact.source} (what the check reads)`), Ledger.element("p", "whatif-fact-line", `${fact.label}: ${fact.before} → ${fact.after}`));
        list.append(item);
      }
      for (const change of run.changes) {
        const item = Ledger.element("div", "whatif-change");
        item.append(Ledger.element("p", "whatif-source", change.source), Ledger.element("del", "", change.before), Ledger.element("ins", "", change.after));
        list.append(item);
      }
      parts.push(list);
    }
    const row = Ledger.row(run.result);
    row.classList.toggle("whatif-changed", run.changes.length > 0);
    parts.push(row);
    out.replaceChildren(...parts);
  }

  /**
   * The controls of one experiment: two choices, or a number to type.
   */
  static controls(card, experiment) {
    const control = experiment.control;
    const box = document.createElement("fieldset");
    box.append(Ledger.element("legend", "", experiment.legend));
    if (control.kind === "choice") {
      for (const [index, option] of control.options.entries()) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `whatif-${experiment.id}`;
        input.value = option.value;
        input.checked = index === 0;
        input.addEventListener("change", () => WhatIf.draw(card, experiment.id, option.value));
        label.append(input, " ", option.label);
        box.append(label);
      }
      return box;
    }
    const row = Ledger.element("div", "whatif-number");
    const input = document.createElement("input");
    input.type = "number";
    input.id = `whatif-${experiment.id}-value`;
    input.min = String(control.min);
    input.max = String(control.max);
    input.step = String(control.step);
    input.value = String(control.published);
    input.inputMode = "numeric";
    const label = Ledger.element("label", "", control.unit);
    label.htmlFor = input.id;
    input.addEventListener("input", () => WhatIf.draw(card, experiment.id, input.value.trim()));
    row.append(input, label);
    if (control.none) {
      const none = Ledger.element("button", "", control.none);
      none.type = "button";
      none.addEventListener("click", () => {
        input.value = "";
        WhatIf.draw(card, experiment.id, "none");
      });
      row.append(none);
    }
    const reset = Ledger.element("button", "", "As published");
    reset.type = "button";
    reset.addEventListener("click", () => {
      input.value = String(control.published);
      WhatIf.draw(card, experiment.id, WhatIf.PUBLISHED);
    });
    row.append(reset);
    box.append(row);
    return box;
  }

  /**
   * One experiment as a card: the claim, the controls, and the outcome.
   */
  static card(experiment) {
    const firm = SourcePack.FIRMS[experiment.institution];
    const claim = firm.published_claims.find((item) => item.topic === experiment.topic);
    const card = Ledger.element("article", "ledger-card whatif-card");
    card.id = `whatif-${experiment.id}`;
    const quote = Ledger.element("p", "whatif-claim");
    quote.append(`${firm.name} (fictional) publishes: `, Ledger.element("q", "claim-text", claim.text));
    const out = Ledger.element("div", "whatif-out");
    out.setAttribute("aria-live", "polite");
    card.append(Ledger.element("h3", "", experiment.title), Ledger.element("p", "why", experiment.lead), quote, WhatIf.controls(card, experiment), out);
    WhatIf.draw(card, experiment.id, WhatIf.PUBLISHED);
    return card;
  }

  /**
   * Fill the section: the first experiment, what is at stake, and the others folded.
   */
  static start() {
    const section = document.querySelector("#whatif");
    if (!section) {
      return;
    }
    const stake = WhatIf.stake();
    const money = Ledger.element("p", "whatif-stake");
    money.id = "whatif-stake";
    const link = Ledger.element("a", "", "official text");
    link.href = Rules.URL;
    link.target = "_blank";
    link.rel = "noopener";
    money.append(
      Ledger.element("strong", "", "What is at stake. "),
      `Through an intermediary that qualifies, income tax is withheld at source: ${WhatIf.STAKE.withheld_pct}% for securities held 365 days or more. Without one, the client declares the net annual gain and pays ${WhatIf.STAKE.declared_pct}%. On a ${stake.gain} gain held over a year, with no losses to offset, that is ${stake.withheld} or ${stake.declared} of income tax (Fiscal Code art. 97(8^1) and art. 123(1^2), in force from 2026; `,
      link,
      "). Income tax only; not tax advice.",
    );
    const [first, ...others] = WhatIf.EXPERIMENTS.map((experiment) => WhatIf.card(experiment));
    const more = document.createElement("details");
    more.className = "whatif-more";
    more.append(Ledger.element("summary", "", `${others.length} more, with numbers you type: the length of a promotion, and the limit behind “no limit”`), ...others);
    section.querySelector("#whatif-cards").replaceChildren(first, money, more);
  }
}

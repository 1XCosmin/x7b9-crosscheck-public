// "For your own broker": the visitor ticks what they know about their own broker, and the
// function that sets the ledger's statuses (Crosscheck.evaluate) works out, on those
// answers alone, whether the condition for withholding the tax at source is met. Nothing
// here checks a real broker: the page has none of its documents and no register entry for
// it, takes no name, and shows no ledger status. While an answer is left at "I don't know
// yet", the page says the outcome is open and on which answer it turns.
// A single tax figure is shown only when both questions are answered and the company and
// its documents say the same thing; documents that say nothing confirm neither figure,
// and answers that point different ways are said, not resolved.
import { Crosscheck } from "./crosscheck.js";
import { Ledger } from "./ledger.js";
import { Rules } from "./rules.js";
import { Stake } from "./stake.js";

/**
 * The visitor's answers about their own broker, and what the rule gives on them.
 */
export class Own {
  static UNKNOWN = "";

  /**
   * The sentence the engine checks on the answers: that the tax is withheld at source.
   */
  static CLAIM = { text: "Your capital gains tax is withheld at source.", topic: Stake.TOPIC };

  /**
   * The two facts the check reads, as questions with the answers a visitor can tick.
   * The first asks for the company that provides the investment service, because a bank,
   * a branch or an app in Romania and the company that takes the investment orders can be
   * two companies of one brand. Who executes the orders and who holds the securities are
   * not asked: an intermediary may pass the orders on, and another company may hold the
   * securities under a contract of its own. `defeats` is the sentence shown when that
   * answer alone rules the withholding out; `short` names the question when it is open.
   */
  static QUESTIONS = [
    {
      id: "entity",
      ask: "Which company provides your investment service and takes your orders?",
      short: "which company provides your investment service",
      hint: "Look at your investment contract and statements, not at the app or the brand: a bank, branch or app in Romania and the company that takes your investment orders can be two different companies. It may pass your orders to another broker for execution, and another company may hold your securities: neither changes this answer.",
      options: [
        { value: "resident", label: "A Romanian company, tax resident in Romania" },
        { value: "branch", label: "The Romanian branch of a foreign company: the branch itself takes my orders" },
        { value: "abroad", label: "A company outside Romania, even if the same brand has a bank, branch or office in Romania", defeats: "A company outside Romania that provides your investment service is not, as this demo reads the rule, an intermediary that withholds this tax, even when the same brand has a bank, a branch or an office in Romania." },
      ],
    },
    {
      id: "documents",
      ask: "What do its documents say about Romanian tax on your gains?",
      short: "what its documents say about the tax",
      hint: "",
      options: [
        { value: "withholds", label: "That it calculates and withholds the tax" },
        { value: "denies", label: "That it does not: you declare and pay it yourself" },
        { value: "silent", label: "Nothing about it" },
      ],
    },
  ];

  /**
   * The answers as the entry the engine reads for an institution: register facts, and one
   * document when the visitor says the broker's documents deny withholding. Every text in
   * it is the visitor's answer, labelled as such. A company outside Romania is entered
   * with no Romanian structure; a branch of the same brand that does not provide the
   * service would give the same outcome.
   *
   * :param facts: {entity, documents}, each a value of its question.
   * :return: The entry.
   */
  static firm(facts) {
    const documents = facts.documents === "denies"
      ? [{ id: "answer-documents", title: "your answer about its documents", text: "It does not calculate or withhold Romanian tax on capital gains." }]
      : [];
    return {
      short: "Your broker",
      documents,
      register: {
        source: "Your answers, not a register",
        entry: Own.QUESTIONS.map((question) => question.options.find((option) => option.value === facts[question.id]).label).join(" · "),
        facts: {
          tax_resident: facts.entity === "resident",
          romanian_presence: facts.entity === "abroad" ? "none" : facts.entity,
          romanian_structure_is_client_intermediary: facts.entity !== "abroad",
        },
      },
    };
  }

  /**
   * Whether, on two known answers, the condition for withholding at source is met: the
   * engine's own check of the claim, on the answers in place of an institution's sources.
   *
   * :param facts: {entity, documents}, each a value of its question.
   * :return: True when the engine gives the claim "verified".
   */
  static decide(facts) {
    return Crosscheck.evaluate(Own.firm(facts), Own.CLAIM).status === "verified";
  }

  /**
   * What two known answers give. The engine's check decides whether the company can be
   * the intermediary that withholds (asked with documents that confirm it) and whether
   * the claim holds on the answers as ticked; the page then compares the two.
   *
   * :param facts: {entity, documents}, each a value of its question.
   * :return: "met" when the company fits the rule and its documents confirm the
   *     withholding; "not_met" when it does not fit and its documents leave the tax to the
   *     client; "unconfirmed" when the documents say nothing, whichever way the company
   *     points; "conflict" when it fits and they deny the withholding, or it does not fit
   *     and they state it.
   */
  static settle(facts) {
    const fits = Own.decide({ ...facts, documents: "withholds" });
    if (Own.decide(facts)) {
      return facts.documents === "withholds" ? "met" : "unconfirmed";
    }
    if (fits || facts.documents === "withholds") {
      return "conflict";
    }
    return facts.documents === "denies" ? "not_met" : "unconfirmed";
  }

  /**
   * What the rule gives on the answers so far.
   *
   * :param answers: {entity, documents}; Own.UNKNOWN for one not answered.
   * :return: {state, fits, open}. state: "empty" when nothing is answered; "open" while a
   *     question is unanswered; otherwise the outcome of Own.settle. fits says whether the
   *     company can be the intermediary that withholds, or null while that is unknown;
   *     open lists the unanswered questions.
   */
  static outcome(answers) {
    if (Own.QUESTIONS.every((question) => !answers[question.id])) {
      return { state: "empty", fits: null, open: [] };
    }
    const fits = answers.entity ? Own.decide({ entity: answers.entity, documents: "withholds" }) : null;
    const open = Own.QUESTIONS.filter((question) => !answers[question.id]);
    if (open.length) {
      // With an answer missing nothing is settled, even where every way of filling it
      // would lead to the same words: the page does not answer for the visitor.
      return { state: "open", fits, open };
    }
    return { state: Own.settle(answers), fits, open: [] };
  }

  /**
   * The outcome in words and numbers, for the gain the visitor typed.
   *
   * :param answers: {entity, documents}; Own.UNKNOWN for one not answered.
   * :param now: A Stake.current result, or null when the gain typed is not one the page
   *     computes on.
   * :return: {state, head, amount, regime, why, note}: head is the one-line outcome, amount
   *     the tax figure (both figures when nothing settles one) or "", regime "withheld",
   *     "declared" or "open", why the sentences that explain it, note what to do next.
   */
  static reading(answers, now) {
    const { state, fits, open } = Own.outcome(answers);
    const rates = Stake.rates();
    const eur = Stake.eur;
    const sums = now && now.sums;
    const who = Rules.get("withholding-who").article;
    const both = sums ? `${eur(sums.withheld)} or ${eur(sums.declared)}` : "";
    const either = sums ? `${eur(sums.withheld)} if the tax is withheld at source (${sums.rate}%), ${eur(sums.declared)} if you declare it yourself (${rates.declared}%).` : "";
    const named = `A company tax resident in Romania, or a Romanian branch with intermediary status, that is authorised for the investment service and provides it to you is the intermediary the rule names, whether it executes your orders itself or passes them on (Fiscal Code ${who}, as this demo reads it).`;
    const abroad = Own.QUESTIONS[0].options.find((option) => option.value === "abroad").defeats;
    if (state === "empty") {
      return { state, head: "Tick what you know. Nothing is worked out until you do.", amount: "", regime: "open", why: [], note: "" };
    }
    if (state === "met") {
      return {
        state,
        head: "On your answers, the condition for withholding at source is met.",
        amount: sums ? eur(sums.withheld) : "",
        regime: "withheld",
        why: [
          `${named}${sums ? ` On your gain the tax withheld would be ${eur(sums.withheld)} (${sums.rate}%).` : ""}`,
          `Losses on transactions through such an intermediary are final: not offset and not carried forward (${Rules.get("intermediary-losses").article}).`,
        ],
        note: "Your two answers do not show that the company is authorised for the service or, for a branch, that it has intermediary status. Ask your broker both; the second question below asks about the intermediary status.",
      };
    }
    if (state === "unconfirmed") {
      return fits ? {
        state,
        head: "Not confirmed: on your answers your broker fits the rule, but nothing you ticked says it withholds the tax.",
        amount: both,
        regime: "open",
        why: [named, either].filter(Boolean),
        note: "Ask it to confirm in writing that it withholds the tax. Until it does, count on neither figure.",
      } : {
        state,
        head: "Not confirmed: on your answers your broker does not fit the rule, and nothing you ticked says what its documents state about the tax.",
        amount: both,
        regime: "open",
        why: [abroad, either].filter(Boolean),
        note: "Expect to declare the gain yourself, and ask it to confirm in writing that it does not withhold the tax.",
      };
    }
    if (state === "conflict") {
      return {
        state,
        head: "Your answers do not fit together.",
        amount: both,
        regime: "open",
        why: [
          fits
            ? `${named} But you ticked that its documents say it does not withhold the tax.`
            : `You ticked that its documents say it withholds the tax. But: ${abroad}`,
          "One of these answers is wrong or incomplete, and Crosscheck cannot tell which.",
          either,
        ].filter(Boolean),
        note: fits
          ? "Ask it why it does not withhold the tax, in writing. If it does not, you declare the gain yourself."
          : "Ask which company your investment contract is with and which company withholds the tax, in writing.",
      };
    }
    if (state === "not_met") {
      return {
        state,
        head: "On your answers, the condition for withholding at source is not met.",
        amount: sums ? eur(sums.declared) : "",
        regime: "declared",
        why: [
          abroad,
          "Its documents say the same: you declare and pay the tax yourself.",
          `You would declare the gain yourself and pay ${rates.declared}% through the annual return${sums ? `: ${eur(sums.declared)}, not the ${eur(sums.withheld)} that withholding at source would mean` : ""}.`,
        ],
        note: "If your broker tells you the tax is withheld, ask which company withholds it, in writing.",
      };
    }
    return {
      state,
      head: "Not settled by your answers yet.",
      amount: both,
      regime: "open",
      why: [`It turns on ${Own.list(open.map((question) => question.short))}.`, either].filter(Boolean),
      note: "The questions below put exactly this to your broker.",
    };
  }

  /**
   * A list in words: "a", "a and b", "a, b and c".
   */
  static list(items) {
    return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  }

  /**
   * The answers the form holds.
   *
   * :return: {entity, documents}; Own.UNKNOWN for one not answered.
   */
  static answers() {
    const answers = {};
    for (const question of Own.QUESTIONS) {
      const checked = document.querySelector(`input[name=own-${question.id}]:checked`);
      answers[question.id] = checked ? checked.value : Own.UNKNOWN;
    }
    return answers;
  }

  /**
   * The answers as one line for the printed slip.
   *
   * :param answers: {entity, documents}.
   * :return: The line, or "" when nothing is answered.
   */
  static summary(answers) {
    const parts = Own.QUESTIONS
      .filter((question) => answers[question.id])
      .map((question) => `${question.ask} ${question.options.find((option) => option.value === answers[question.id]).label}.`);
    return parts.join(" ");
  }

  /**
   * Draw the outcome for what the form and the gain controls hold, and put the answers on
   * the slip of questions.
   */
  static draw() {
    const out = document.querySelector("#own-out");
    if (!out) {
      return;
    }
    const answers = Own.answers();
    const reading = Own.reading(answers, Stake.current());
    out.className = `own-out own-${reading.state} own-tax-${reading.regime}`;
    const text = Ledger.element("div", "own-text");
    text.append(Ledger.element("p", "own-head", reading.head));
    for (const sentence of reading.why) {
      text.append(Ledger.element("p", "own-why", sentence));
    }
    if (reading.note) {
      text.append(Ledger.element("p", "own-note", reading.note));
    }
    const parts = [text];
    if (reading.amount) {
      const figure = Ledger.element("div", "own-figure");
      figure.append(Ledger.element("span", "r-label", "Income tax on your gain"), Ledger.element("b", "", reading.amount));
      parts.push(figure);
    }
    out.replaceChildren(...parts);

    const slip = document.querySelector("#slip");
    if (slip) {
      slip.querySelector(".slip-answers")?.remove();
      const said = Own.summary(answers);
      if (said) {
        const line = Ledger.element("p", "slip-answers");
        line.append(Ledger.element("strong", "", "What I ticked, unchecked: "), `${said} ${reading.head}`);
        slip.querySelector("ol")?.before(line);
      }
    }
  }

  /**
   * Build the form and follow the gain controls.
   */
  static start() {
    const box = document.querySelector("#broker-facts");
    if (!box) {
      return;
    }
    const form = Ledger.element("div", "own-form");
    for (const question of Own.QUESTIONS) {
      const set = document.createElement("fieldset");
      set.id = `own-${question.id}`;
      set.append(Ledger.element("legend", "", question.ask));
      if (question.hint) {
        set.append(Ledger.element("p", "own-hint", question.hint));
      }
      for (const option of [...question.options, { value: Own.UNKNOWN, label: "I don't know yet" }]) {
        const label = document.createElement("label");
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `own-${question.id}`;
        radio.value = option.value;
        radio.checked = option.value === Own.UNKNOWN;
        radio.addEventListener("change", Own.draw);
        label.append(radio, " ", option.label);
        set.append(label);
      }
      form.append(set);
    }
    const out = Ledger.element("div", "own-out");
    out.id = "own-out";
    out.setAttribute("aria-live", "polite");
    const limits = Ledger.element("p", "own-limits", "Crosscheck has checked nothing about your broker: it has none of its documents and no register entry for it. This is what the rule gives on the answers you tick: the condition is worked out by the same code that checks the three institutions' tax claims, and a single tax figure is shown only when both questions are answered and the company and its documents say the same thing. It reads who the intermediary is, not your whole tax position. Not tax advice.");
    box.replaceChildren(form, out, limits);
    document.addEventListener("crosscheck:stake", Own.draw);
    Own.draw();
  }
}

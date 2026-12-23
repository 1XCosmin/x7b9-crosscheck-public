// The claim ledger: one card per institution, one row per claim, each with its status,
// why, and the evidence behind it. Filled by verify_offers, or by the keyless button, which
// checks the claims each institution publishes on its own page. Emptied when a new message
// starts.
import { Crosscheck } from "./crosscheck.js";
import { Plan } from "./plan.js";
import { eur } from "./offer-for.js";
import { Rules } from "./rules.js";
import { SourcePack } from "./source-pack.js";

/**
 * Renders check results into the page.
 */
export class Ledger {
  static CHANGED = "No offer results are shown for this turn: you sent a new message while the assistant was still working, and its results would answer your earlier request. When the assistant has finished, ask for the offers again.";

  static lastRun = null;

  static LABELS = {
    verified: "Verified",
    individual_term: "Individual term",
    contradicted: "Contradicted",
    unsupported: "Not supported",
    not_checked: "Not checked",
  };

  /**
   * Show one institution's result, replacing an earlier one for the same institution.
   *
   * :param result: A Crosscheck.verifyClaims result with ok true.
   */
  static show(result) {
    const list = document.querySelector("#ledger-cards");
    document.querySelector("#ledger-empty")?.remove();
    const id = `ledger-${result.institution}`;
    document.getElementById(id)?.remove();
    const card = Ledger.element("article", "ledger-card");
    card.id = id;
    const heading = Ledger.element("h3", "", `${result.name}`);
    const tag = Ledger.element("span", "fictional", "fictional");
    heading.append(" ", tag);
    card.append(heading, Ledger.summary(result));
    const table = Ledger.element("div", "claims");
    for (const item of result.results) {
      const row = Ledger.row(item);
      const fit = Plan.applies(result.institution, item);
      if (fit) {
        // True and applicable are two questions: the badge answers the first, this line the second.
        const kind = fit.applies === null ? "any" : (fit.applies === "unclear" ? "unclear" : (fit.applies ? "yes" : "no"));
        const line = Ledger.element("p", `applies applies-${kind}`);
        line.append(Ledger.element("strong", "", { yes: "Fits the size of your plan. ", no: "Does not fit the size of your plan. ", any: "The same for a plan of any size. ", unclear: "Unclear for a plan of exactly this size. " }[kind]), fit.text);
        row.querySelector(".why").after(line);
      }
      table.append(row);
    }
    if (result.omitted) {
      card.append(Ledger.element("p", "why", `The offer its site sent leaves out ${result.omitted} of the ${result.published} claims in its published offer.`));
    }
    card.append(table, Ledger.element("p", "method", `${result.method} Sources captured ${result.captured}.`));
    list.append(card);
  }

  /**
   * Show one check of the offers the institutions' sites sent. It replaces the offers of an
   * earlier run: one card per institution, with a card for each offer that did not arrive or
   * could not be read; a run that checked nothing says so.
   *
   * :param result: A Crosscheck.verifyRequest result.
   */
  static showRun(result) {
    Ledger.reset();
    if (!Plan.handed) {
      // The assistant asked without reading the plan, so the institutions' sites gave no offer.
      const missing = Ledger.element("p", "applies applies-no");
      missing.id = "ledger-plan-missing";
      missing.append(Ledger.element("strong", "", "Your plan was not handed over. "),
        `The assistant asked the institutions without reading your plan first, so their sites gave no offer: they answer a calling site only for the size of the client's portfolio, here ${eur(Plan.amount)}, never for another one. Send your message again.`);
      document.querySelector("#ledger-cards").before(missing);
    }
    if (!result || !result.ok) {
      Ledger.showSummary("Nothing was checked in this run: no institution's offer had arrived when the check ran.");
      return;
    }
    if (result.summary) {
      Ledger.showSummary(result.summary, "The summary code wrote for the chat", true);
      Ledger.tally(result.institutions);
    }
    Ledger.announce(result);
    for (const one of result.institutions) {
      if (one.ok) {
        Ledger.show(one);
      } else {
        Ledger.notice(one.institution, one.name, one.reason);
      }
    }
    for (const id of result.missing || []) {
      const why = (result.disputed || []).includes(id)
        ? "A field named as its offer did not come from its own site alone in this check, so nothing was checked for it."
        : "Its offer did not arrive in this check (declined, no answer or an error), so nothing was checked.";
      Ledger.notice(id, SourcePack.FIRMS[id]?.name || id, why);
    }
    // The cards are in place: the result rows are built from them, then brought into view.
    document.dispatchEvent(new CustomEvent("crosscheck:ledger-drawn", { detail: result }));
    Ledger.reveal();
  }

  /**
   * Empty the ledger and say why nothing is shown: the visitor sent a new message while the
   * assistant was still working, and anything checked in that turn would answer the request
   * the visitor has just replaced.
   */
  static showChanged() {
    Ledger.reset();
    Ledger.showSummary(Ledger.CHANGED, "No results for this turn (written by code)");
  }

  /**
   * Empty the ledger: no cards, no summary, and the line saying no check has run yet.
   */
  static clear() {
    Ledger.reset();
    const list = document.querySelector("#ledger-cards");
    if (list && !document.querySelector("#ledger-empty")) {
      const empty = Ledger.element("p", "", "No checks yet.");
      empty.id = "ledger-empty";
      list.append(empty);
    }
  }

  /**
   * Empty the ledger before a new run of the offers check.
   */
  static reset() {
    document.querySelector("#ledger-cards")?.replaceChildren();
    document.querySelector("#ledger-plan-missing")?.remove();
    document.querySelector("#ledger-busy")?.remove();
    document.querySelector("#ledger-summary")?.remove();
    document.querySelector("#ledger-tally")?.remove();
    document.querySelector("#ledger-pointer")?.remove();
    document.querySelector("#ledger-plan")?.remove();
    document.querySelector("#ledger-empty")?.remove();
    Ledger.announce(null);
  }

  /**
   * Keep the run the ledger shows, and tell the rest of the page it changed.
   *
   * :param run: A Crosscheck.verifyRequest result the ledger shows, or null when it is empty.
   */
  static announce(run) {
    Ledger.lastRun = run;
    document.dispatchEvent(new CustomEvent("crosscheck:ledger", { detail: run }));
  }

  /**
   * The text code wrote for the run. A notice that nothing is shown stays open above the
   * rows; the summary of a run that has rows is folded under them, since the rows say it.
   *
   * :param text: The text, one paragraph per line.
   * :param heading: Its heading.
   * :param folded: True to fold it under the rows.
   */
  static showSummary(text, heading = "Result of this check (written by code)", folded = false) {
    const box = Ledger.element(folded ? "details" : "div", "run-summary");
    box.id = "ledger-summary";
    box.append(Ledger.element(folded ? "summary" : "h3", "", heading));
    for (const line of text.split("\n")) {
      box.append(Ledger.element("p", "", line));
    }
    const cards = document.querySelector("#ledger-cards");
    if (folded) {
      cards.after(box);
    } else {
      cards.before(box);
    }
  }

  /**
   * A card for an institution with nothing to check in this run.
   */
  static notice(id, name, text) {
    const card = Ledger.element("article", "ledger-card");
    card.id = `ledger-${id}`;
    const heading = Ledger.element("h3", "", name);
    heading.append(" ", Ledger.element("span", "fictional", "fictional"));
    card.append(heading, Ledger.element("p", "why", text));
    document.querySelector("#ledger-cards").append(card);
  }

  /**
   * One line above the rows with the plan the run was checked for and the count of each
   * status across the institutions checked, contradictions first. It only adds up the counts
   * code already set. Under the rows, a line leads to the experiments.
   */
  static tally(institutions) {
    const totals = {};
    for (const one of institutions) {
      for (const [status, count] of Object.entries(one.ok ? one.counts : {})) {
        totals[status] = (totals[status] || 0) + count;
      }
    }
    const order = ["contradicted", "unsupported", "individual_term", "not_checked", "verified"];
    const line = Ledger.element("p", "tally");
    line.id = "ledger-tally";
    line.append(Ledger.element("span", "tally-label", `Checked for your plan, an ETF portfolio of ${eur(Plan.amount)}:`), " ");
    for (const status of order) {
      if (totals[status]) {
        line.append(Ledger.badge(status, `${totals[status]} ${Ledger.LABELS[status].toLowerCase()}`), " ");
      }
    }
    const pointer = Ledger.element("p", "whatif-pointer", "Are these statuses worked out, or written in advance? ");
    pointer.id = "ledger-pointer";
    const link = Ledger.element("a", "", "Change a source and watch the verdict");
    link.href = "#whatif";
    pointer.append(link, ".");
    const cards = document.querySelector("#ledger-cards");
    cards.before(line);
    cards.after(pointer);
  }

  /**
   * One line with the count of each status.
   */
  static summary(result) {
    const line = Ledger.element("p", "summary");
    for (const [status, count] of Object.entries(result.counts)) {
      if (count) {
        line.append(Ledger.badge(status, `${count} ${Ledger.LABELS[status].toLowerCase()}`), " ");
      }
    }
    return line;
  }

  /**
   * One checked claim, with its evidence folded under it.
   */
  static row(item) {
    const row = Ledger.element("div", `claim status-${item.status}`);
    const top = Ledger.element("div", "claim-top");
    top.append(Ledger.badge(item.status, Ledger.LABELS[item.status]), Ledger.element("q", "claim-text", item.claim));
    row.append(top, Ledger.element("p", "why", item.explanation));
    if (item.note) {
      row.append(Ledger.element("p", "note", item.note));
    }
    if (item.evidence.length) {
      const details = document.createElement("details");
      details.append(Ledger.element("summary", "", `Evidence (${item.evidence.length})`));
      for (const source of item.evidence) {
        const block = Ledger.element("blockquote", "");
        block.append(Ledger.element("p", "quote", source.quote));
        const cite = Ledger.element("cite", "", `${source.source}${source.captured ? `, captured ${source.captured}` : ""}`);
        if (source.url && /^https?:\/\//.test(source.url)) {
          const link = Ledger.element("a", "", source.link || "open the page");
          link.href = source.url;
          link.target = "_blank";
          link.rel = "noopener";
          cite.append(" (", link, ")");
        }
        block.append(cite);
        if (source.summary) {
          block.append(Ledger.element("p", "rule-summary", source.summary));
        }
        details.append(block);
      }
      row.append(details);
    }
    return row;
  }

  /**
   * A status badge.
   */
  static badge(status, text) {
    return Ledger.element("span", `badge badge-${status}`, text);
  }

  /**
   * An element with a class and text.
   */
  static element(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  /**
   * Show the rules Crosscheck applies, with their legal source and check status.
   */
  static showRules() {
    const list = document.querySelector("#rules");
    for (const rule of Rules.LIST) {
      const item = document.createElement("li");
      item.append(Ledger.element("strong", "", `${rule.article}: `), rule.summary, " ");
      item.append(Ledger.element("span", "rule-meta", rule.url
        ? `Issued ${rule.valid_from}. Checked on ${rule.where}, ${rule.checked} (${rule.status}); ${rule.caveat}.`
        : `In force from ${rule.valid_from}. Checked on the official consolidated text ${Rules.CHECKED} (${rule.status}).`));
      list.append(item);
    }
    const act = document.querySelector("#rules-act");
    if (act) {
      act.href = Rules.URL;
    }
  }

  /**
   * The ledger sits below the chat, so a result that arrives during a turn would stay off
   * screen: bring the ledger into view when it is not visible.
   */
  static reveal() {
    const ledger = document.querySelector("#ledger");
    if (!ledger) {
      return;
    }
    const top = ledger.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) {
      ledger.scrollIntoView({ behavior: "smooth" });
    }
  }

  /**
   * Wire the keyless button and fill the static parts of the page.
   */
  static start() {
    Ledger.showRules();
    // "New chat" in the assistant starts over, so the ledger of the old conversation goes too.
    document.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("#ns-newchat")) {
        Ledger.clear();
      }
    }, true);
    document.querySelector("#plan").textContent = SourcePack.PLAN.request;
    document.addEventListener("crosscheck:plan", () => {
      document.querySelector("#plan").textContent = SourcePack.PLAN.request;
    });
    for (const button of document.querySelectorAll(".check-published")) {
      button.addEventListener("click", () => {
        // A turn under way was asked for its own plan: changing the plan now would show its
        // answers under another size. The button waits until the assistant has finished.
        document.querySelector("#ledger-busy")?.remove();
        if (document.querySelector(".ns-inputbar")?.dataset.turnActive === "true") {
          const busy = Ledger.element("p", "whatif-refused", "The assistant is still working on a check for the plan it was given. Use this button when it has finished.");
          busy.id = "ledger-busy";
          document.querySelector("#ledger-cards").before(busy);
          return;
        }
        Plan.checkNow();
        const results = Crosscheck.checkPublishedOffers();
        Ledger.showRun({ ok: true, summary: Crosscheck.summary(results), institutions: results, missing: [] });
        document.querySelector("#ledger").scrollIntoView({ behavior: "smooth" });
      });
    }
  }
}

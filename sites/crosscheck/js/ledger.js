// The claim ledger: one card per institution, one row per claim, each with its status,
// why, and the evidence behind it. Filled by verify_offers, or by the keyless button, which
// checks the claims each institution publishes on its own page. Emptied when a new message
// starts.
import { Crosscheck } from "./crosscheck.js";
import { Rules } from "./rules.js";
import { SourcePack } from "./source-pack.js";

/**
 * Renders check results into the page.
 */
export class Ledger {
  static CHANGED = "No offer results are shown for this turn: you sent a new message while the assistant was still working, and its results would answer your earlier request. When the assistant has finished, ask for the offers again.";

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
      table.append(Ledger.row(item));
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
    if (!result || !result.ok) {
      Ledger.showSummary("Nothing was checked in this run: no institution's offer had arrived when the check ran.");
      return;
    }
    if (result.summary) {
      Ledger.showSummary(result.summary);
      Ledger.tally(result.institutions);
    }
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
    document.querySelector("#ledger-summary")?.remove();
    document.querySelector("#ledger-tally")?.remove();
    document.querySelector("#ledger-pointer")?.remove();
    document.querySelector("#ledger-empty")?.remove();
  }

  /**
   * The summary code wrote for the run, shown on the page as the authoritative answer.
   */
  static showSummary(text, heading = "Result of this check (written by code)") {
    const box = Ledger.element("div", "run-summary");
    box.id = "ledger-summary";
    box.append(Ledger.element("h3", "", heading));
    for (const line of text.split("\n")) {
      box.append(Ledger.element("p", "", line));
    }
    document.querySelector("#ledger-cards").before(box);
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
   * One line above the summary with the count of each status across the institutions checked
   * in this run, contradictions first. It only adds up the counts code already set. Under it, a line
   * leads to the experiments, which would otherwise sit below every claim of the run.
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
    line.append(Ledger.element("span", "tally-label", "Across the offers checked:"), " ");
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
    document.querySelector("#ledger-summary")?.before(line, pointer);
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
      item.append(Ledger.element("span", "rule-meta", `In force from ${rule.valid_from}. Checked on the official consolidated text ${Rules.CHECKED} (${rule.status}).`));
      list.append(item);
    }
    const act = document.querySelector("#rules-act");
    if (act) {
      act.href = Rules.URL;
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
    for (const button of document.querySelectorAll(".check-published")) {
      button.addEventListener("click", () => {
        const results = Crosscheck.checkPublishedOffers();
        Ledger.showRun({ ok: true, summary: Crosscheck.summary(results), institutions: results, missing: [] });
        document.querySelector("#ledger").scrollIntoView({ behavior: "smooth" });
      });
    }
  }
}

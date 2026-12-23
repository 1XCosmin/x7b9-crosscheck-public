// The result rows: one row per institution, the same columns for each, with the ledger's
// claims and evidence folded under it. Everything in a row is read from what the ledger's
// code already set (statuses, counts), from the plan (plan.js), from the gain the visitor
// typed (stake.js) and from the institution's fee schedule in the source copy. A row sets
// no status of its own.
import { Ledger } from "./ledger.js";
import { Plan } from "./plan.js";
import { eur } from "./offer-for.js";
import { SourcePack } from "./source-pack.js";
import { Stake } from "./stake.js";

/**
 * Builds the result rows from a run the ledger shows.
 */
export class Result {
  static ORDER = ["contradicted", "unsupported", "individual_term", "not_checked", "verified"];
  static FIT = {
    no: "Does not fit the size of your plan",
    unclear: "Unclear at exactly this size",
    yes: "Fits the size of your plan",
    any: "The same for a plan of any size",
    none: "No term here depends on the size",
  };

  /**
   * The claim of a checked offer that a reader should see first: the one with the most
   * serious status, in the order the ledger counts them.
   *
   * :param one: One institution's result, with ok true.
   * :return: The result item, or null when the offer had no claim.
   */
  static worst(one) {
    for (const status of Result.ORDER) {
      const item = one.results.find((result) => result.status === status);
      if (item) {
        return item;
      }
    }
    return null;
  }

  /**
   * Whether the offer fits the size of the plan, from the claims whose terms depend on it.
   *
   * :param one: One institution's result, with ok true.
   * :param amount: The plan size in euros.
   * :return: {kind, text}; kind is "no", "unclear", "yes", "any" or "none", the first of
   *     these that any claim of the offer gives.
   */
  static fit(one, amount = Plan.amount) {
    const found = {};
    for (const item of one.results) {
      const fit = Plan.applies(one.institution, item, amount);
      if (fit) {
        const kind = fit.applies === null ? "any" : (fit.applies === "unclear" ? "unclear" : (fit.applies ? "yes" : "no"));
        found[kind] = found[kind] || fit.text;
      }
    }
    for (const kind of ["no", "unclear", "yes", "any"]) {
      if (found[kind]) {
        return { kind, text: found[kind] };
      }
    }
    return { kind: "none", text: "" };
  }

  /**
   * A yearly cost the institution's fee schedule lists and its offer does not mention.
   * Only the custody fee is read: it is the one fee in the copy charged on the size of the
   * portfolio.
   *
   * :param id: The institution id.
   * :param amount: The plan size in euros.
   * :return: {cost, head, text}; cost is the yearly amount in euros, or 0 when the schedule
   *     lists no custody fee or the offer mentions it.
   */
  static leftOut(id, amount = Plan.amount) {
    const firm = SourcePack.FIRMS[id];
    const listed = /^([\d.]+)% per year/.exec(firm?.fees?.custody || "");
    if (!listed) {
      return { cost: 0, head: "None", text: "Its fee schedule states no custody fee. No other yearly cost is compared here." };
    }
    const said = [...firm.published_claims.map((claim) => claim.text), firm.offer?.conditions || ""].some((text) => /custody/i.test(text));
    if (said) {
      return { cost: 0, head: "None left out", text: `Its offer mentions its custody fee: ${firm.fees.custody}.` };
    }
    const cost = Math.round(amount * Number(listed[1]) / 100);
    return { cost, head: `About ${Stake.eur(cost)} a year`, text: `Custody fee of ${firm.fees.custody}, on ${eur(amount)}: in its fee schedule, not in its offer.` };
  }

  /**
   * What the institution's checked claim about withholding means for the visitor's gain.
   *
   * :param one: One institution's result, with ok true.
   * :param now: A Stake.current() result, or null when no valid gain is typed.
   * :return: {regime, amount, text}; amount is the figure to show large, text the condition
   *     it rests on.
   */
  static tax(one, now) {
    if (!now) {
      return { regime: "none", amount: "—", text: "Type a gain above to see it." };
    }
    const { sums } = now;
    const rates = Stake.rates();
    const [line] = Stake.lines({ institutions: [one] }, sums);
    const regime = line ? line.regime : "none";
    return {
      withheld: { regime, amount: Stake.eur(sums.withheld), text: `withheld at source (${sums.rate}%): its claim that it withholds the tax holds` },
      declared: { regime, amount: Stake.eur(sums.declared), text: `declared and paid by you (${rates.declared}%): its claim that the tax is withheld is contradicted` },
      open: { regime, amount: `${Stake.eur(sums.withheld)} or ${Stake.eur(sums.declared)}`, text: "withheld, or declared by you: its claim about withholding was not settled" },
      none: { regime, amount: "—", text: "its offer made no claim about withholding that Crosscheck checked" },
    }[regime];
  }

  /**
   * The first sentence of a text.
   */
  static first(text) {
    const end = text.search(/[.?!](\s|$)/);
    return end < 0 ? text : text.slice(0, end + 1);
  }

  /**
   * A cell of a row: a small label (shown on narrow screens, where there is no header
   * row) and its content.
   */
  static cell(className, label, ...content) {
    const cell = Ledger.element("span", `r-cell ${className}`);
    cell.append(Ledger.element("span", "r-label", label), ...content);
    return cell;
  }

  /**
   * The row for one checked offer. The ledger's card for the institution moves under it.
   *
   * :param one: One institution's result, with ok true.
   * :param card: The ledger card of that institution.
   * :return: The row element.
   */
  static row(one, card) {
    const row = document.createElement("details");
    row.className = "result-row";
    row.id = `result-${one.institution}`;
    const top = document.createElement("summary");
    const name = Ledger.element("span", "r-cell r-name");
    name.append(Ledger.element("strong", "", one.name), " ", Ledger.element("span", "fictional", "fictional"));

    const item = Result.worst(one);
    const finding = Result.cell("r-finding", "Most serious finding");
    if (item) {
      finding.append(Ledger.badge(item.status, Ledger.LABELS[item.status]), " ", Ledger.element("q", "", item.claim));
    }
    const more = one.results.length - 1;
    if (more > 0) {
      const counts = Object.entries(one.counts).filter(([, count]) => count).map(([status, count]) => `${count} ${Ledger.LABELS[status].toLowerCase()}`).join(", ");
      finding.append(Ledger.element("span", "r-sub", `All ${one.results.length} claims: ${counts}.`));
    }

    const fit = Result.fit(one);
    const fits = Result.cell(`r-fit r-fit-${fit.kind}`, "Your plan", Ledger.element("strong", "", Result.FIT[fit.kind]));
    if (fit.text) {
      // The first sentence here; the claim's own line under the row has the rest.
      fits.append(Ledger.element("span", "r-sub", Result.first(fit.text)));
    }

    const left = Result.leftOut(one.institution);
    const out = Result.cell(`r-left${left.cost ? " r-left-cost" : ""}`, "Custody fee the offer leaves out", Ledger.element("strong", "", left.head), Ledger.element("span", "r-sub", left.text));

    const tax = Result.cell("r-tax", "Income tax on your gain");
    tax.dataset.institution = one.institution;
    top.append(name, finding, fits, out, tax, Ledger.element("span", "r-open", "Claims and evidence"));
    row.append(top);
    const body = Ledger.element("div", "result-body");
    body.append(card);
    row.append(body);
    Result.fillTax(tax, one, Stake.current());
    return row;
  }

  /**
   * Put the tax figure and its condition in a row's last cell.
   */
  static fillTax(cell, one, now) {
    const tax = Result.tax(one, now);
    cell.className = `r-cell r-tax r-tax-${tax.regime}`;
    cell.replaceChildren(Ledger.element("span", "r-label", "Income tax on your gain"), Ledger.element("b", "", tax.amount), Ledger.element("span", "r-sub", tax.text));
  }

  /**
   * Build the rows for a run the ledger has just drawn: its cards move under the rows.
   *
   * :param run: The result of the offers check, as given to Ledger.showRun.
   */
  static draw(run) {
    const list = document.querySelector("#ledger-cards");
    if (!list || !run || !run.ok || !run.institutions.some((one) => one.ok)) {
      return;
    }
    const head = Ledger.element("div", "result-head");
    for (const title of ["Institution", "Most serious finding", "Your plan", "Custody fee the offer leaves out", "Income tax on your gain"]) {
      head.append(Ledger.element("span", "", title));
    }
    const rows = [head];
    for (const one of run.institutions) {
      const card = document.getElementById(`ledger-${one.institution}`);
      if (one.ok && card) {
        rows.push(Result.row(one, card));
      }
    }
    list.prepend(...rows);
    list.classList.add("has-rows");
    document.querySelector("#ledger")?.classList.add("has-run");
    const now = Stake.current();
    const foot = Ledger.element("p", "result-foot");
    foot.id = "result-foot";
    foot.textContent = Result.footnote(now);
    document.querySelector("#result-foot")?.remove();
    list.after(foot);
  }

  /**
   * What the tax column rests on, in one line.
   */
  static footnote(now) {
    const rates = Stake.rates();
    const gain = now ? `a gain of ${Stake.eur(now.sums.gain)} held ${now.held === "long" ? `${rates.days} days or more` : `less than ${rates.days} days`}` : "the gain you type";
    return `The tax column is worked out from the numbers you typed and the demo's sources: income tax only, on ${gain}, at the rates in force from ${Stake.since()}, with no losses to offset. It is what each checked claim would mean, not an amount anyone owes. Not tax advice.`;
  }

  /**
   * Follow the ledger and the gain controls.
   */
  static start() {
    document.addEventListener("crosscheck:ledger-drawn", (event) => Result.draw(event.detail));
    document.addEventListener("crosscheck:ledger", (event) => {
      if (!event.detail) {
        document.querySelector("#result-foot")?.remove();
        document.querySelector("#ledger-cards")?.classList.remove("has-rows");
        document.querySelector("#ledger")?.classList.remove("has-run");
      }
    });
    document.addEventListener("crosscheck:stake", (event) => {
      const run = Ledger.lastRun;
      for (const cell of document.querySelectorAll(".r-tax[data-institution]")) {
        const one = run?.institutions?.find((item) => item.institution === cell.dataset.institution);
        if (one) {
          Result.fillTax(cell, one, event.detail);
        }
      }
      const foot = document.querySelector("#result-foot");
      if (foot) {
        foot.textContent = Result.footnote(event.detail);
      }
    });
  }
}

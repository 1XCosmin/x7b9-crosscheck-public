// The visitor's plan: the size of the portfolio. Setting it changes data only: which of
// each institution's published offers Crosscheck's copy holds for that size, and the
// request the client's agent sends. The checks themselves do not change. This file also
// says whether a checked claim applies to a plan of that size, which is a different
// question from whether the claim is true: the ledger shows both.
import { SourcePack } from "./source-pack.js";
import { PORTFOLIO, eur, offerFor, validPortfolio } from "./offer-for.js";

/**
 * The plan the page checks for.
 */
export class Plan {
  static LIMITS = PORTFOLIO;
  static REQUEST = SourcePack.PLAN.request;
  static DEMO = SourcePack.PLAN.portfolio_eur;
  static amount = SourcePack.PLAN.portfolio_eur;
  static typed = String(SourcePack.PLAN.portfolio_eur);
  // Whether the plan was handed to the institutions in the turn under way: read_plan sets
  // it, a new message clears it. The ledger says so when a check ran without it.
  static handed = true;
  // Whether a turn is under way with its plan fixed: the size is fixed once, when the
  // message is sent, and what is typed after that waits for the next check.
  static locked = false;

  /**
   * Whether a typed size is one the demo answers.
   */
  static accepts(value) {
    return validPortfolio(String(value).trim());
  }

  /**
   * The request the client's agent puts to each institution for a plan of this size.
   */
  static requestFor(amount) {
    return Plan.REQUEST.replace(eur(Plan.DEMO), eur(amount));
  }

  /**
   * Keep what the visitor typed. It takes effect at the next check, not in the middle
   * of one.
   *
   * :param value: The text typed.
   * :return: True when it is a size the demo answers.
   */
  static type(value) {
    Plan.typed = String(value).trim();
    return Plan.accepts(Plan.typed);
  }

  /**
   * The size the next check will use: what the visitor typed when it is a size the demo
   * answers, the current size otherwise.
   */
  static pending() {
    return Plan.accepts(Plan.typed) ? Number(Plan.typed) : Plan.amount;
  }

  /**
   * Make Crosscheck's copy hold what each institution publishes for a plan of this size.
   *
   * :param amount: The plan size, a whole number of euros in range.
   * :raises Error: When the size is not one the demo answers.
   */
  static apply(amount) {
    if (!validPortfolio(amount)) {
      throw new Error("Not a plan size this demo answers.");
    }
    SourcePack.PLAN.portfolio_eur = Number(amount);
    SourcePack.PLAN.request = Plan.requestFor(amount);
    for (const firm of Object.values(SourcePack.FIRMS)) {
      const offer = offerFor(firm.offer, amount);
      firm.published_claims = offer.claims;
      firm.documents.find((item) => item.id === "offer-conditions").text = offer.conditions;
    }
    Plan.amount = Number(amount);
    if (typeof document !== "undefined" && typeof document.dispatchEvent === "function" && typeof CustomEvent === "function") {
      document.dispatchEvent(new CustomEvent("crosscheck:plan", { detail: Plan.amount }));
    }
  }

  /**
   * Start a check: the pending size becomes the plan.
   *
   * :return: {portfolio_eur, request}.
   */
  static commit() {
    Plan.apply(Plan.pending());
    return { portfolio_eur: Plan.amount, request: SourcePack.PLAN.request };
  }

  /**
   * A new message: its plan is the pending size, fixed here for the whole turn, and it
   * has not been handed to the institutions yet.
   */
  static startTurn() {
    Plan.commit();
    Plan.locked = true;
    Plan.handed = false;
  }

  /**
   * The plan the assistant hands to the institutions: the one fixed when the message was
   * sent. Reading it again in the same turn gives the same plan, whatever was typed since.
   * Outside a turn (nothing fixed yet) the pending size becomes the plan first.
   *
   * :return: {portfolio_eur, request}.
   */
  static read() {
    if (!Plan.locked) {
      Plan.commit();
      Plan.locked = true;
    }
    Plan.handed = true;
    return { portfolio_eur: Plan.amount, request: SourcePack.PLAN.request };
  }

  /**
   * A check with no turn (the keyless buttons): the pending size becomes the plan.
   */
  static checkNow() {
    Plan.commit();
    Plan.locked = false;
    Plan.handed = true;
  }

  /**
   * Whether a checked claim fits the size of the plan. A claim can be true and still not be
   * about a portfolio of this size. Only the size is looked at: an offer's other conditions
   * (new clients, a deadline) are not part of the plan.
   *
   * :param id: The institution's id.
   * :param item: One result of a check: {topic, claim}.
   * :param amount: The plan size.
   * :return: {applies, text}, or null when the claim sets no condition on the size;
   *     applies is true, false, "unclear" when the institution's own texts differ about a
   *     plan of this size, or null when the claim holds the same way for any size.
   */
  static applies(id, item, amount = Plan.amount) {
    const firm = SourcePack.FIRMS[id];
    if (!firm) {
      return null;
    }
    const zero = firm.zero_commission || {};
    if (item.topic === "zero_commission" && zero.minimum_eur) {
      const least = `at least ${eur(zero.minimum_eur)}`;
      if (!firm.offer.conditions.includes(least)) {
        return null;
      }
      if (amount < zero.minimum_eur) {
        return { applies: false, text: `The promotion needs ${least}, and your plan is ${eur(amount)}. You would pay the standard schedule: ${firm.fees.commission.text}.` };
      }
      if (amount === zero.minimum_eur && String(item.claim).includes(`more than ${eur(zero.minimum_eur)}`)) {
        return { applies: "unclear", text: `The promotion terms say "${least}" and the offer's own sentence says "more than ${eur(zero.minimum_eur)}". Your plan is exactly ${eur(amount)}, so the two texts differ about it: ask which one the institution applies.` };
      }
      return { applies: true, text: `Your plan of ${eur(amount)} meets the promotion's minimum (${least}). The terms' other conditions still have to be met.` };
    }
    if (item.topic === "zero_commission" && zero.cap_eur && !zero.minimum_eur) {
      return { applies: null, text: `Its cap counts turnover, not the size of the portfolio: ${zero.cap}.` };
    }
    const above = firm.fees.commission.individual_above_eur;
    if (item.topic === "commission_rate" && above) {
      const named = /portfolio of EUR ([\d,]+)/.exec(String(item.claim));
      if (named) {
        const made = Number(named[1].replaceAll(",", ""));
        return made === amount
          ? { applies: true, text: `It is addressed to a plan of ${eur(amount)}, and individual terms start above ${eur(above)}. Whether the rate is backed is what the status says.` }
          : { applies: false, text: `It was made for a portfolio of ${eur(made)}, and your plan is ${eur(amount)}.` };
      }
      return amount > above
        ? { applies: true, text: `The standard schedule applies to any client. Above ${eur(above)}, as your plan is, the commission can also be agreed individually.` }
        : { applies: true, text: `Up to ${eur(above)} the standard schedule applies, and your plan is ${eur(amount)}.` };
    }
    return null;
  }
}

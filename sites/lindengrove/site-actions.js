// Registers the institution's one operation with the agent runtime: reading its sales
// offer. agent-manifest.json loads this module through "actions.module".
import { DATA } from "./js/institution-data.js";
import { offerFor, validPortfolio } from "./js/offer-for.js";

/**
 * The institution's page actions.
 */
class SiteActions {
  static NEEDS_PLAN = "No plan size arrived with this request, so this desk gives no offer: it answers a calling site only for the size of the client's portfolio, handed over as private data. Read the visitor's plan first, then ask again.";

  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.offerAction());
  }

  /**
   * Describe the read of the institution's fees and current offer.
   *
   * :return: The action definition, without availability.
   */
  static offerAction() {
    return {
      name: "get_offer",
      description: "Read this institution's details, fee schedule and current offer for clients who move a portfolio. Call it before answering about fees, the offer, transfers or tax. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      // The offer also goes back to the calling site as private sly_data, apart from the
      // text the models read, so the caller's code can check it without a model copying it.
      // A calling site may hand over the size of the client's plan as private sly_data
      // ("plan"); the answer is the offer this institution publishes for that size.
      slyData: { reads: ["plan"], writes: [SiteActions.offerKey()] },
      execute: (input, context = {}) => SiteActions.salesFacts(context.slyData || {}, context.callerOrigin),
    };
  }

  /**
   * What the sales desk shares: who the institution is, its fees and its offer.
   *
   * :param slyData: The private fields the action received; "plan" is {portfolio_eur}.
   * :param callerOrigin: The origin of another site that called through the bridge; empty
   *     on this institution's own page.
   * :return: A fresh copy of the sales facts, with the offer published for the plan's size.
   *     On this institution's own page, with no plan, that is the demo plan's size. A
   *     calling site gets an offer only for a size it handed over: without one, the result
   *     says so and carries no offer, so nobody is answered for a portfolio that is not theirs.
   */
  static salesFacts(slyData = {}, callerOrigin = "") {
    const handed = slyData.plan && typeof slyData.plan === "object" ? slyData.plan.portfolio_eur : undefined;
    const received = typeof handed === "number" && validPortfolio(handed);
    if (!received && callerOrigin) {
      return { name: DATA.name, needs_plan: true, message: SiteActions.NEEDS_PLAN };
    }
    const offer = offerFor(DATA.offer, received ? handed : DATA.default_portfolio_eur);
    const text = offer.claims.map((claim) => claim.text).join(" ");
    const facts = structuredClone({ name: DATA.name, kind: DATA.kind, fees: DATA.fees, offer: { title: offer.title, text, conditions: offer.conditions, for_portfolio_eur: offer.portfolio_eur } });
    facts.sly_data = { [SiteActions.offerKey()]: { institution: DATA.id, title: offer.title, text, for_portfolio_eur: offer.portfolio_eur, plan_received: received } };
    return facts;
  }

  /**
   * The sly_data field that carries this institution's offer to a calling site.
   *
   * :return: The field name, for example offer_brightwater.
   */
  static offerKey() {
    return `offer_${DATA.id}`;
  }
}

export const registerActions = SiteActions.registerActions;
export { SiteActions };

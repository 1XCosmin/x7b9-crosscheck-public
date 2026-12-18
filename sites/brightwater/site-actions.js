// Registers the institution's one operation with the agent runtime: reading its sales
// offer. agent-manifest.json loads this module through "actions.module".
import { DATA } from "./js/institution-data.js";

/**
 * The institution's page actions.
 */
class SiteActions {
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
      slyData: { writes: [SiteActions.offerKey()] },
      execute: SiteActions.salesFacts,
    };
  }

  /**
   * What the sales desk shares: who the institution is, its fees and its offer.
   *
   * :return: A fresh copy of the sales facts.
   */
  static salesFacts() {
    const facts = structuredClone({ name: DATA.name, kind: DATA.kind, fees: DATA.fees, offer: DATA.offer });
    facts.sly_data = { [SiteActions.offerKey()]: { institution: DATA.id, title: DATA.offer.title, text: DATA.offer.text } };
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

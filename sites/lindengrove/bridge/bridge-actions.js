// The read this institution shares with other agent sites through its action bridge. It
// runs in a hidden frame on this site's origin, with this site's own data module.
import { SiteActions } from "../site-actions.js";

/**
 * Shares the institution's public sales facts with every site.
 */
class BridgeActions {
  /**
   * Register the shared read. The facts are on the public page, so every site may read them.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({ ...SiteActions.offerAction(), availability: "bridge", callerOrigins: ["*"] });
  }
}

export const registerActions = BridgeActions.registerActions;

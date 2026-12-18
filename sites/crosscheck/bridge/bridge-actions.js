// The read Crosscheck shares with every agent site: any site may check an institution's
// claims against Crosscheck's source pack before it passes them on. The pack holds only
// public documents.
import { SiteActions } from "../site-actions.js";

/**
 * Shares the claim check with other agent sites through the action bridge.
 */
class BridgeActions {
  /**
   * Register the shared read.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({ ...SiteActions.verifyAction(), availability: "bridge", callerOrigins: ["*"] });
  }
}

export const registerActions = BridgeActions.registerActions;

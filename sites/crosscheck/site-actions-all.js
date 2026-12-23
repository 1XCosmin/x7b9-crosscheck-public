// The page's actions, as agent-manifest.json loads them ("actions.module"): the offers
// check from site-actions.js, unchanged, and reading the plan the visitor set on the page.
import { registerActions as registerChecks } from "./site-actions.js";
import { Plan } from "./js/plan.js";

/**
 * Describe the read of the visitor's plan.
 *
 * :return: The action definition, without availability.
 */
export function planAction() {
  return {
    name: "read_plan",
    description: "Read the size of the portfolio the visitor set on this page and the request to send to the institutions. It takes no arguments. Call it once, before asking the institutions: the size goes to their sites as private data, apart from the text you read and write, and their sites answer for that number.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    // The size travels to the institutions' sites as sly_data, apart from the text the
    // models read; the network's allow.to_downstream rule lets only this field through.
    slyData: { writes: ["plan"] },
    execute: () => {
      const plan = Plan.read();
      return { ...plan, sly_data: { plan: { portfolio_eur: plan.portfolio_eur } } };
    },
  };
}

/**
 * Register every site action with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  registerChecks(actions);
  actions.register(planAction());
}

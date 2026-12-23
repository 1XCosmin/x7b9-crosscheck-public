// The control where the visitor sets the size of the plan. What is typed takes effect at
// the next check: read_plan, or the keyless button, makes it the plan.
import { Plan } from "./plan.js";
import { eur } from "./offer-for.js";

/**
 * The plan control on the page.
 */
export class PlanControl {
  /**
   * Say what the next check will use.
   */
  static say() {
    const hint = document.querySelector("#plan-say");
    const input = document.querySelector("#plan-amount");
    if (!hint || !input) {
      return;
    }
    const ok = Plan.accepts(input.value);
    // Nothing to say while the field shows the plan in force.
    hint.textContent = ok
      ? (Plan.pending() === Plan.amount ? "" : `The next check is for a portfolio of ${eur(Plan.pending())}.`)
      : `Type a whole number of euros, from ${Plan.LIMITS.min.toLocaleString("en")} to ${Plan.LIMITS.max.toLocaleString("en")}. Until then the next check uses ${eur(Plan.pending())}.`;
    hint.classList.toggle("whatif-refused", !ok);
  }

  /**
   * Wire the control.
   */
  static start() {
    const input = document.querySelector("#plan-amount");
    if (!input) {
      return;
    }
    input.min = String(Plan.LIMITS.min);
    input.max = String(Plan.LIMITS.max);
    input.value = String(Plan.amount);
    input.addEventListener("input", () => {
      Plan.type(input.value);
      PlanControl.say();
    });
    PlanControl.say();
  }
}

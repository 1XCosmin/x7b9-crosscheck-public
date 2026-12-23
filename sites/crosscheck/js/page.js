// Starts the page's own parts: the first screen, the plan, the rules list, the keyless check, the visitor's own numbers and own broker, the experiments
// on changed copies, and the turn tracking that clears the ledger at each new message.
import { Hero } from "./hero.js";
import { Ledger } from "./ledger.js";
import { Own } from "./own.js";
import { Turn } from "./turn.js";
import { Plan } from "./plan.js";
import { PlanControl } from "./plan-control.js";
import { Result } from "./result.js";
import { Stake } from "./stake.js";
import { WhatIf } from "./whatif.js";

Hero.start();
Ledger.start();
WhatIf.start();
Result.start();
Stake.start();
Own.start();
PlanControl.start();
// Each new message starts with an empty ledger, so results of an earlier request never
// look like this one's, even if the assistant ends the turn without checking anything.
Turn.onStart((midTurn) => (midTurn ? Ledger.showChanged() : Ledger.clear()));
// A new message is checked for the plan the page shows, whatever the assistant does: the
// pending size becomes the plan here, and the plan counts as handed over only once the
// assistant has called read_plan in this turn.
Turn.onStart((midTurn) => {
  if (!midTurn) {
    Plan.startTurn();
  }
});
Turn.start();

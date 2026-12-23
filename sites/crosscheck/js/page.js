// Starts the page's own parts: the first screen, the plan, the rules list, the keyless check, the experiments
// on changed copies, and the turn tracking that clears the ledger at each new message.
import { Hero } from "./hero.js";
import { Ledger } from "./ledger.js";
import { Turn } from "./turn.js";
import { WhatIf } from "./whatif.js";

Hero.start();
Ledger.start();
WhatIf.start();
// Each new message starts with an empty ledger, so results of an earlier request never
// look like this one's, even if the assistant ends the turn without checking anything.
Turn.onStart((midTurn) => (midTurn ? Ledger.showChanged() : Ledger.clear()));
Turn.start();

// Starts the page's own parts: the plan, the rules list, the keyless check, and the turn
// tracking that clears the ledger at each new message.
import { Ledger } from "./ledger.js";
import { Turn } from "./turn.js";

Ledger.start();
// Each new message starts with an empty ledger, so results of an earlier request never
// look like this one's, even if the assistant ends the turn without checking anything.
Turn.onStart((midTurn) => (midTurn ? Ledger.showChanged() : Ledger.clear()));
Turn.start();

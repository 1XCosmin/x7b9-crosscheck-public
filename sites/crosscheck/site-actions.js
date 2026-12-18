// Registers Crosscheck's operation with the agent runtime: checking the offers the
// institutions' sites sent against its source pack. agent-manifest.json loads this module
// through "actions.module". On the page, the result is also shown in the claim ledger.
import { Crosscheck } from "./js/crosscheck.js";
import { SourcePack } from "./js/source-pack.js";

/**
 * Crosscheck's page actions.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    // The page's own assistant gets the offers check only. verify_claims is shared with other
    // agent sites through the bridge (bridge/bridge-actions.js) and is not a page action: the
    // page gives no status to a claim a visitor types.
    actions.register({ ...SiteActions.offersAction(), execute: SiteActions.offersAndShow });
  }

  /**
   * Describe the check of the offers the institutions' sites sent back with their replies.
   *
   * :return: The action definition, without availability.
   */
  static offersAction() {
    return {
      name: "verify_offers",
      description: "Code checks every offer the institutions' sites sent back with their replies, outside the conversation, against Crosscheck's dated copies of primary sources, and writes the summary. Takes no arguments, so no text an agent writes enters this check. Call it after the institutions have replied, not in the same step. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: [], properties: {} },
      slyData: { reads: SourcePack.ids().map((id) => `offer_${id}`) },
      execute: (input, context = {}) => Crosscheck.verifyOffers(context.slyData || {}),
    };
  }

  /**
   * Describe the check of claims an agent sends about one institution. Offered to other
   * agent sites through the action bridge only.
   *
   * :return: The action definition, without availability.
   */
  static verifyAction() {
    return {
      name: "verify_claims",
      description: "Check claims an agent sends about one institution against Crosscheck's dated copies of primary sources: the register, the institution's own published documents and Romanian tax law. Send the institution's id and the claims word for word, complete and unchanged. A claim gets a status (verified, individual_term, contradicted, unsupported) only if it repeats, word for word, a claim of that institution's published offer; any other wording is not_checked. It checks only what you send, and the result says so; to check the offers the institutions' sites sent, use verify_offers. Code sets each status and returns the evidence. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["institution"],
        properties: {
          institution: { type: "string", enum: SourcePack.ids(), description: "The institution the claims are about." },
          reply: { type: "string", maxLength: 6000, description: "The institution agent's reply, word for word. Code splits it into claims and sets their topics." },
          claims: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["topic", "text"],
              properties: {
                topic: {
                  type: "string",
                  enum: Crosscheck.TOPICS,
                  description: "romanian_presence: present in Romania, or its branch handles orders. tax_withholding_at_source: Romanian tax is withheld for the client. zero_commission: zero commission, its length or limits. commission_rate: a commission percentage. transfer_cost: what moving the portfolio costs. other: anything else.",
                },
                text: { type: "string", maxLength: 600, description: "The claim, word for word as the agent said it." },
              },
            },
          },
        },
      },
      execute: (input) => Crosscheck.verifySent(input),
    };
  }

  /**
   * Check the offers the institutions' sites sent, then show the run in the page's ledger.
   *
   * :param input: Nothing; the action takes no arguments.
   * :param context: The runtime's context, with the sly_data the partner calls sent back.
   * :return: The check result.
   */
  static async offersAndShow(input, context = {}) {
    let disputed = [];
    if (typeof document !== "undefined") {
      const { Turn } = await import("./js/turn.js");
      if (Turn.changed) {
        // The visitor replaced the request during this turn; the offers in it were asked
        // for the earlier one. Nothing is checked or shown until a new turn.
        const { Ledger } = await import("./js/ledger.js");
        Ledger.showChanged();
        return { ok: false, reason: "The visitor sent a new message during this turn, so no offers are checked or shown in it. Reply exactly: \"You changed your request while I was working, so I show no results for it. Please ask for the offers again.\"" };
      }
      disputed = SiteActions.disputed(context.slyData || {}, (key) => Turn.senders(key));
    }
    const result = Crosscheck.verifyOffers(context.slyData || {}, disputed);
    if (typeof document !== "undefined") {
      const { Ledger } = await import("./js/ledger.js");
      Ledger.showRun(result);
    }
    return result;
  }

  /**
   * The institutions whose offer field did not come from their own site alone in this turn:
   * another site wrote it, wrote it too, or no sender is on record. The desk accepts the
   * three offer fields from any partner, so a partner's site could write a field in another
   * institution's name; the trace says which site each field came from.
   *
   * :param slyData: The offer_<id> fields the action received.
   * :param senders: (key) => hosts that sent the field in this turn.
   * :return: Institution ids.
   */
  static disputed(slyData, senders) {
    return SourcePack.ids().filter((id) => {
      const key = `offer_${id}`;
      if (!Object.hasOwn(slyData, key)) {
        return false;
      }
      const own = new URL(SourcePack.FIRMS[id].origin).host;
      const from = senders(key);
      return from.length !== 1 || from[0] !== own;
    });
  }
}

export const registerActions = SiteActions.registerActions;
export { SiteActions };

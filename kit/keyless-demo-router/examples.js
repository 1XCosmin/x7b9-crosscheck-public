// Two scripts for router.js.

/**
 * A site with one tool: the agent calls it once and repeats one text field of what it
 * returned. The reference runtime wraps an action's result as JSON ({status, result}),
 * so "fields" names the text to repeat; without it the visitor would be shown the JSON.
 * Tool names are matched by their ending, because the runtime prefixes a site's own
 * actions (for example "website_").
 */
export const ONE_TOOL = {
  model: "my-site-scripted-demo",
  route: "/scripted/v1/chat/completions",
  note: "Scripted demo agent, not a language model. Connect your own AI provider in the settings to talk to a real model.",
  otherwise: "This scripted agent only reads today's opening hours.",
  headers: { "X-Nsdeploy-LLM-Route": "mock" },
  plans: [
    {
      when: "get_opening_hours$",
      steps: [{ call: "get_opening_hours$" }],
      answer: { from: "get_opening_hours$", fields: ["result.text", "result"], missing: "The opening hours could not be read just now." },
    },
  ],
};

/**
 * The script of X7B9 Crosscheck's own keyless agent (sites/crosscheck/_worker.js follows
 * the same steps; sites/tests/kit.test.mjs checks the two give the same replies).
 * A desk asks every partner site with one fixed request, has code check the replies, and
 * repeats the summary code wrote; a partner's desk reads its published offer.
 */
export const CROSSCHECK = {
  model: "x7b9-scripted-demo",
  route: "/scripted/v1/chat/completions",
  note: "Scripted demo agent, not a language model: it asked each institution in a fixed order and repeats what code wrote. Connect your own AI provider in ⚙ AI model settings to talk to a real model.",
  otherwise: "This scripted agent only asks the three institutions for their offers and has code check them.",
  headers: { "X-Nsdeploy-LLM-Route": "mock" },
  plans: [
    {
      when: "verify_offers$",
      steps: [
        { each: "_offers$", except: "verify_offers$", args: { request: "Your offer for moving a EUR 300,000 ETF portfolio to you: fees, transfer costs, and how a Romanian resident's capital gains tax is handled." } },
        { call: "verify_offers$" },
      ],
      answer: {
        from: "verify_offers$",
        fields: ["result.summary", "summary"],
        missing: "Code wrote no summary for this check. The claim ledger on this page shows what happened; ask again, or check the institutions' published offers with the button above the ledger.",
      },
    },
    { when: "get_offer$", steps: [{ call: "get_offer$" }], answer: { from: "get_offer$" } },
  ],
};

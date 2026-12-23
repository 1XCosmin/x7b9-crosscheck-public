# X7B9 Crosscheck (prototype)

When financial institutions communicate through AI agents, who verifies their claims on
behalf of the customer? X7B9 Crosscheck is an open agentic website built around that
question. In this demo, each of three fictional institutions answers through its own AI
agent, on its own website. The client's agent is instructed to ask each of them for an
offer, and each request goes out only after the visitor agrees on a consent card,
or has chosen to always allow that site. Each institution's site hands its offer back to Crosscheck as private
data (`sly_data`) with its agent's answer. Crosscheck's code gives a status only to the
claims of each institution's published offer, word for word as in its dated copy. An offer
made only of such claims, all of them or some, is split into those claims, and each is
checked against the institution's (fictional) published documents, a fictional demo
register and Romanian tax law; the page says how many published claims the offer left out.
An offer that contains any other wording gets no status at all, and a claim in any other
wording sent through the action bridge is marked not checked: neither confirmed nor
contradicted. Code sets each status (verified, individual term, contradicted, not
supported, not checked) and writes the summary. The page gives no status to a
claim a visitor types, and its assistant is instructed not to judge one. The plan is an ETF portfolio whose size the visitor sets, EUR 300,000 unless
changed, and the sources are a copy dated 17 December 2026.

The size of the plan reaches each institution's agent as private data (`sly_data`), apart
from the text the models read, and code its site publishes picks the offer it publishes for
that size, whatever the request text says. Beside each status, which says whether the
sources back a claim, the ledger says whether a claim that depends on the size of the
portfolio fits a plan of that size.

After a check the page leads with the result: one row per institution with its most
serious finding, whether its offer fits the plan, a custody fee its fee schedule lists and
its offer leaves out, and the income tax on a gain the visitor types ("Your own numbers"),
at the rates in force from 2026, by the status of that institution's claim about
withholding. Every claim and its evidence opens under the row.

Whether the tax is withheld at source turns on whose intermediary the client is, not on
who executes the orders. The demo reads Fiscal Code art. 96^1(1) with art. 11 of the
ASF and Ministry of Finance Norms 1/6218/2023, and with their art. 9(7) for
exchange-traded funds: the intermediary is the one the client's transactions are made
through, authorised for the service and in a direct contract with the client, whether it
executes the orders itself or passes them on for execution. The article does not define
the phrase it uses, and a web search on 23 December 2026 found no official position on a
bank that passes orders to a broker abroad, so this is the demo's reading, and the page
says so.

A section named "For your own broker" asks two things a visitor can tick: which company
provides the investment service, and what its documents say about the tax. The same check
then says whether the condition for withholding is met on those answers. It checks nothing
about a real broker, takes no name and shows no ledger status, and it gives a single tax
figure only when both questions are answered and the company and its documents say the
same thing. The same section prints questions to put to the broker in writing.

Without a key, a scripted demo agent answers instead of a language model: it asks the
three institutions with a request that is fixed apart from the size of the plan, then
repeats the summary code wrote, and the page labels it as a mock. A visitor's key goes to the AI provider the visitor chooses, never to
the scripted agent.

All four agents run in the visitor's browser, on the reference runtime. Each institution's
site publishes its agent and serves the action bridge that returns its offer. In a keyless
turn traced on a local build, the institutions' servers received only requests for their
files.

Built with AI assistance and tested in separate AI review runs.

Work in progress for the Open Agentic Web Challenge.

![X7B9 Crosscheck public architecture: the visitor, three fictional institutions on their own sites, the Crosscheck site and its sources](docs/architecture.svg)

## What is here

- `sites/crosscheck/`: the Crosscheck site. Network `x7b9_crosscheck` with one agent:
  `crosscheck_desk` is instructed to read the visitor's plan (`read_plan`), ask the institutions, then call `verify_offers` once: it takes no
  arguments and checks only the offers the institutions' sites sent back as sly_data, so
  no text a model writes enters that check. An offer is taken whole: it is made only of
  claims of the published offer, or no part of it gets a status. Each new
  message starts with an empty claim ledger, which shows each result with its evidence, and
  a keyless button runs the same checks on the claims each institution publishes.
  `verify_claims` is offered to other agent sites through the action bridge only, where
  the result says it checked what the calling agent sent.
- `sites/crosscheck/js/crosscheck.js` and `reader.js`: how code sets a status. A claim gets
  one only if it repeats, word for word, a claim of that institution's published offer
  (`checkOne`). Code then works the status out from the sources and the legal rates, not from a stored
  answer (`evaluate`): `reader.js` reads the claim with a closed grammar per kind of claim, which
  must cover every word of it except the institutions' names, a leading attribution such as
  'Offer:' and a fixed list of common words (`STOP` in `reader.js`), and `crosscheck.js` compares every
  condition the claim states with the demo register, the institution's documents and the
  tax rates and holding periods written in `crosscheck.js`; the claim is verified only if every condition holds. Change a source a claim
  depends on and its status can change; the tests do this for specific claims.
- `sites/crosscheck/js/hero.js`: the first screen. The claim it opens with, its status, the
  counts per institution and the altered offer are worked out by the same code when the page
  opens, and marked as examples from the demo; its main button sends the demo question.
- `sites/crosscheck/js/whatif.js`: the page's "Change a source, watch the verdict"
  section. A visitor changes a fact the checks read and the lines that state it, on a copy
  kept in that section only, and `evaluate` checks the same published claim again. In the
  first experiment a bank that passes its clients' orders to a broker abroad keeps its
  verified claim, and one the client has no contract with loses it. It also
  shows what a withholding claim is worth in income tax on one example gain.
- `sites/crosscheck/js/plan.js`, `js/plan-control.js`, `site-actions-all.js` and
  `sites/offer-for.mjs`: the visitor's plan. The size is fixed when a message is sent.
  `read_plan`, a page action with no arguments, writes it as sly_data; the network lets
  only that field go to the institutions' sites; each site's `get_offer` answers with the
  offer it publishes for that size and gives a calling site no offer when no plan arrives.
  Setting the size changes data only: which published offer Crosscheck's copy holds for
  it. `plan.js` also works out, from fields kept beside the text, whether a claim fits the
  size of the plan; that line is not a status.
- `sites/crosscheck/js/stake.js`: "Your own numbers" and the slip of questions for the
  visitor's own broker. The rates are data in `rules.js`. Nothing typed there is treated
  as a claim.
- `sites/crosscheck/js/result.js`: the result rows. A row reads what the ledger's code,
  the plan, the visitor's gain and the fee schedule already say, and sets no status.
- `sites/crosscheck/js/own.js`: "For your own broker". The visitor's two answers are given
  to `evaluate` in place of an institution's sources; a missing answer leaves the outcome
  open, documents that say nothing confirm neither figure, and answers that point
  different ways are said, not resolved.
- `kit/keyless-demo-router/`: the scripted agent as a one-file kit other agent sites can
  reuse, with a script per site, a local server and its own README.
- `sites/crosscheck/_worker.js`: the scripted demo agent, served by the Crosscheck site as
  a Cloudflare Pages worker and declared in the manifest as its mock default router. It
  does not use what a visitor writes, refuses any request that carries a key, and its
  answers say they are scripted. Every other path is a static file.
- `sites/brightwater/`, `sites/lindengrove/`, `sites/tarnwick/`: three fictional
  institutions, each with its own sales agent instructed to answer from its published offer.
- `sites/institutions.mjs`: the fictional institutions' data, from which
  `tools/build_sites.mjs` writes their sites and Crosscheck's dated source pack.
- `sites/crosscheck/js/rules.js`: the tax rules shown as evidence, each with its start
  date and check status, quoted from the consolidated Romanian Fiscal Code, and three
  paragraphs of the ASF and Ministry of Finance Norms 1/6218/2023, summarised from the text
  ASF publishes, with the words of art. 11(1) quoted. The rates and
  holding periods they set are compared in `crosscheck.js`; `stake.js` reads the rates
  for its sums from this file.

All institutions and the register are fictional. Nothing here is investment, legal or tax advice.

## Build, run and test locally

Needs Node.js 22 or newer, as the reference runtime does, and a clone of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web).

```shell
node tools/build_sites.mjs --agentic-web <agentic-web>
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs sites/crosscheck --port 8090 --open-as 127.0.0.1
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs sites/brightwater --port 8091 --open-as localhost
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs sites/lindengrove --port 8092 --open-as localhost
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs sites/tarnwick --port 8093 --open-as localhost
node --test sites/tests/checks.test.mjs
node --test sites/tests/scripted.test.mjs
node --test sites/tests/hero.test.mjs
node --test sites/tests/whatif.test.mjs
node --test sites/tests/plan.test.mjs
node --test sites/tests/stake.test.mjs
node --test sites/tests/result.test.mjs
node --test sites/tests/own.test.mjs
node --test sites/tests/kit.test.mjs
AGENTIC_WEB=<agentic-web> node --test sites/tests/interop.test.mjs
```

The reference serve script serves static files only, so with it the scripted agent does
not answer on this computer. To have it answer, serve the Crosscheck site with the kit's
server instead: `node kit/keyless-demo-router/serve.mjs sites/crosscheck 8090 127.0.0.1`.

The `runtime/` folders are unmodified copies of the reference browser runtime
(Apache-2.0, see `runtime/LICENSE.txt`), which bundles third-party code under MIT; keep
those notices.

## Author

Cosmin Ruse ([GitHub: 1XCosmin](https://github.com/1XCosmin), [LinkedIn](https://www.linkedin.com/in/cosminruse/)).

## License

Apache-2.0. See `LICENSE` and `NOTICE`.

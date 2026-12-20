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
claim a visitor types, and its assistant is instructed not to judge one. The demo plan is a EUR 300,000 ETF portfolio, and the sources are a
copy dated 17 December 2026.

Without a key, a scripted demo agent answers instead of a language model: it asks the
three institutions with a fixed request, then repeats the summary code wrote, and the page
labels it as a mock. A visitor's key goes to the AI provider the visitor chooses, never to
the scripted agent.

Built with AI assistance and tested in separate AI review runs.

Work in progress for the Open Agentic Web Challenge.

![X7B9 Crosscheck public architecture: the visitor, three fictional institutions on their own sites, the Crosscheck site and its sources](docs/architecture.svg)

## What is here

- `sites/crosscheck/`: the Crosscheck site. Network `x7b9_crosscheck` with one agent:
  `crosscheck_desk` is instructed to ask the institutions, then call `verify_offers` once: it takes no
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
- `sites/crosscheck/_worker.js`: the scripted demo agent, served by the Crosscheck site as
  a Cloudflare Pages worker and declared in the manifest as its mock default router. It
  does not use what a visitor writes, refuses any request that carries a key, and its
  answers say they are scripted. Every other path is a static file.
- `sites/brightwater/`, `sites/lindengrove/`, `sites/tarnwick/`: three fictional
  institutions, each with its own sales agent instructed to answer from its published offer.
- `sites/institutions.mjs`: the fictional institutions' data, from which
  `tools/build_sites.mjs` writes their sites and Crosscheck's dated source pack.
- `sites/crosscheck/js/rules.js`: the tax articles shown as evidence, each with its start
  date and check status, quoted from the consolidated Romanian Fiscal Code. The rates and
  holding periods they set are compared in `crosscheck.js`, not read from this file.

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
AGENTIC_WEB=<agentic-web> node --test sites/tests/interop.test.mjs
```

The reference serve script serves static files only, so on this computer the scripted
agent does not answer: use a key, or the keyless button.

The `runtime/` folders are unmodified copies of the reference browser runtime
(Apache-2.0, see `runtime/LICENSE.txt`), which bundles third-party code under MIT; keep
those notices.

## Author

Cosmin Ruse ([GitHub: 1XCosmin](https://github.com/1XCosmin), [LinkedIn](https://www.linkedin.com/in/cosminruse/)).

## License

Apache-2.0. See `LICENSE` and `NOTICE`.

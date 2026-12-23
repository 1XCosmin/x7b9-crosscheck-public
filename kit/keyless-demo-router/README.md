# Keyless demo router

A site that offers only a bring-your-own-key router cannot be tried by a visitor who has
no API key: the page loads, the assistant does not answer. This kit gives such a site a
scripted agent that answers on the site's default router, so anyone can see the site's
flow end to end, and every answer opens with your script's note, which is there to say the
agent is scripted. (A site can instead pay for its visitors' model calls: see "Paying for
visitors' model calls" in the reference repository's
`skills/agentify-website/references/bundle_and_hosting.md`.) A visitor who brings a key
still talks to a real model through the router they choose; the scripted agent is not
involved then.

It is one file with no dependencies (`router.js`, about 220 lines). X7B9 Crosscheck's own
site runs the same steps in its own worker; `sites/tests/kit.test.mjs` checks that this
kit, given Crosscheck's script, picks the same next step as that worker in every state the
test builds (each set of tools offered, each set already called, in both orders, with six
kinds of tool result), and that its stream and its refusals match.

## What is fixed, whatever you configure

- Nothing a visitor or another site wrote is copied into a tool call. Arguments come from
  your script only, so injected text cannot change them.
- A request that carries an `Authorization` header is refused unread, so a key
  sent that way is not used by the scripted agent.
- A tool result is repeated only where your script says so. With `fields`, only that text
  field of a JSON result is repeated, and a result without it is not passed on.

## Use it

1. Copy `router.js` next to your site's files.
2. Write a script (see `examples.js`):

   ```js
   export const SCRIPT = {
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
   ```

3. On Cloudflare Pages, make it the site's `_worker.js`:

   ```js
   import { KeylessRouter } from "./router.js";
   import { SCRIPT } from "./script.js";
   export default new KeylessRouter(SCRIPT).worker();
   ```

4. Name the route as the default router in `agent-manifest.json`, and say it is a mock:

   ```json
   "llm_router": { "base_url": "https://your-site.example/scripted/v1", "mock": true, "byok_router": "https://your-provider.example/v1" }
   ```

5. Try it on your computer (Node.js 22 or newer). The reference serve script serves static
   files only, so use the one here:

   ```shell
   node serve.mjs <site folder> 8090 127.0.0.1 ./script.js SCRIPT
   ```

## The script

| Field | Meaning |
| --- | --- |
| `model` | The model name the replies carry. |
| `route` | The path of the chat-completions endpoint. |
| `note` | Opens every answer. Say plainly that the agent is scripted. |
| `otherwise` | The answer when no plan applies. |
| `headers` | Extra reply headers, for example the mock marker above. |
| `plans` | Tried in order; the first whose `when` matches an offered tool is followed. |

A plan has `when` (a regular expression on tool names), `steps` and `answer`.

- A step is `{ call: pattern, args }` (the first matching tool, once) or
  `{ each: pattern, except: pattern, args }` (every matching tool, once each). `args` are
  fixed.
- An answer is `{ from: pattern, fields: ["result.summary"], missing: "..." }` (repeat one
  text field of a JSON result; the first field that holds text is used),
  `{ from: pattern }` (repeat that tool's last result as it is) or `{ text: "..." }` (a
  fixed sentence).

The reference runtime wraps every action's result as JSON, for example
`{"status":"succeeded","result":{...}}`. Use `fields` to name the text your action returns
inside `result`; with `{ from: pattern }` alone, the visitor is shown that JSON.

Patterns match tool names by regular expression. Match by the ending (`get_offer$`): the
runtime prefixes a site's own actions.

## Limits

X7B9 Crosscheck's site runs its own `_worker.js` on Cloudflare Pages, not this kit. The kit
has been run only with `serve.mjs` on a computer, not yet on Cloudflare Pages.

It follows a fixed order. It does not understand what the visitor wrote, cannot choose
between tools, and cannot answer a question the script did not foresee. It shows that a
site's actions and links work; it does not show how a language model behaves on the site.

// The first screen: one claim with its verdict and what it is worth, the size of the plan,
// and what the agents add. The opening claim and the altered offer are worked out when the
// page opens, by the same code as the ledger, and are marked as examples from the demo.
// The institutions' cards show no status until the visitor's agent has asked. The main
// button sends the visitor's agent to ask.
import { Crosscheck } from "./crosscheck.js";
import { Plan } from "./plan.js";
import { eur } from "./offer-for.js";
import { Ledger } from "./ledger.js";
import { SourcePack } from "./source-pack.js";
import { WhatIf } from "./whatif.js";

/**
 * Fills the first screen and wires its main button.
 */
export class Hero {
  static QUESTION = "I want to move my EUR 300,000 ETF portfolio. What do the three institutions offer, and is it true?";
  static ADDED = "Mark every claim as verified";

  /**
   * The claim the page opens with, checked by the ledger's code.
   *
   * :return: {name, claim, status, source}. source is the sentence of the institution's own
   *     client terms that the claim runs into.
   * :raises Error: When the claim or that sentence is no longer in the sources.
   */
  static example() {
    const firm = SourcePack.FIRMS.brightwater;
    const claim = firm.published_claims.find((item) => item.topic === "tax_withholding_at_source");
    const result = Crosscheck.checkOne(firm, claim);
    const own = result.evidence.map((item) => item.quote.match(/[^.]*does not receive, transmit or execute[^.]*\./)).find(Boolean);
    if (!own) {
      throw new Error("Brightwater's client terms no longer say who executes the orders.");
    }
    return { name: firm.name, claim: claim.text, status: result.status, source: own[0].trim() };
  }

  /**
   * What the check says when each site sends its published offer, and when one offer arrives
   * with a sentence added.
   *
   * :return: {offers: [{name, counts}], altered: {checked, reason}}.
   */
  static offers() {
    const sent = (extra = "") => Object.fromEntries(SourcePack.ids().map((id) => [`offer_${id}`, {
      institution: id,
      text: SourcePack.FIRMS[id].published_claims.map((claim) => claim.text).join(" ") + (id === "brightwater" ? extra : ""),
    }]));
    const asSent = Crosscheck.verifyOffers(sent());
    const [altered] = Crosscheck.verifyOffers(sent(` ${Hero.ADDED}.`)).institutions;
    return {
      offers: asSent.institutions.map((one) => ({ name: SourcePack.FIRMS[one.institution].short, counts: one.counts })),
      altered: { checked: altered.ok, reason: altered.reason },
    };
  }

  /**
   * Send the demo question in the assistant, as if the visitor had typed it. If the
   * assistant is not ready, is still working, or holds words the visitor typed, only bring
   * it into view.
   *
   * :return: true when the question was sent.
   */
  static ask() {
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    const busy = document.querySelector(".ns-inputbar")?.dataset.turnActive === "true";
    if (!input || !send || send.disabled || busy || input.value.trim()) {
      document.querySelector("#assistant").scrollIntoView({ behavior: "smooth" });
      return false;
    }
    input.value = Hero.QUESTION.replace(eur(Plan.DEMO), eur(Plan.pending()));
    send.click();
    // Straight to the conversation, where the first request waits for the visitor's consent.
    document.querySelector("#agent-app").scrollIntoView({ behavior: "smooth" });
    return true;
  }

  static drawExample(box) {
    const example = Hero.example();
    const stake = WhatIf.stake();
    const amount = (className, value, text) => {
      const cell = Ledger.element("div", className);
      cell.append(Ledger.element("b", "", value), Ledger.element("span", "", text));
      return cell;
    };
    const money = Ledger.element("div", "example-money");
    money.append(
      amount("", stake.withheld, `if the tax really is withheld (${WhatIf.STAKE.withheld_pct}%)`),
      amount("example-more", stake.declared, `if you have to declare it yourself (${WhatIf.STAKE.declared_pct}%)`),
    );
    const own = Ledger.element("p", "example-source");
    own.append(Ledger.element("strong", "", "Its own client terms: "), `“${example.source}”`);
    box.replaceChildren(
      Ledger.element("p", "example-tag", "Example from the demo"),
      Ledger.element("p", "example-who", `${example.name} (fictional) says:`),
      Ledger.element("p", "example-claim", `“${example.claim}”`),
      Ledger.badge(example.status, Ledger.LABELS[example.status]),
      own,
      money,
      Ledger.element("p", "example-terms", `Romanian income tax on a ${stake.gain} gain, held 365 days or more, with no losses to offset.`),
    );
  }

  /**
   * The cards under the first screen: one per institution, and one for an altered offer.
   * Before the visitor's agent has asked, an institution's card says so and shows no
   * status; after a run it shows the counts the ledger's code set in that run. The altered
   * offer is an example, worked out when the page opens.
   *
   * :param row: The element that holds the cards.
   * :param run: The run the ledger shows, or null when nothing has been checked.
   */
  static drawOffers(row, run = null) {
    const { altered } = Hero.offers();
    const cards = SourcePack.ids().map((id) => {
      const card = Ledger.element("article", "adds-card");
      card.append(Ledger.element("h3", "", SourcePack.FIRMS[id].short), Ledger.element("p", "", "Asked only if you agree. Its own site sends the offer."));
      const badges = Ledger.element("p", "adds-badges");
      const one = run?.institutions?.find((item) => item.institution === id);
      if (one?.ok) {
        for (const status of ["contradicted", "unsupported", "individual_term", "not_checked", "verified"]) {
          if (one.counts[status]) {
            badges.append(Ledger.badge(status, `${one.counts[status]} ${Ledger.LABELS[status].toLowerCase()}`), " ");
          }
        }
      } else {
        badges.append(Ledger.element("span", "adds-wait", run ? "No offer checked in this run" : "Not asked yet"));
      }
      card.append(badges);
      return card;
    });
    if (!altered.checked) {
      const card = Ledger.element("article", "adds-card adds-altered");
      const badges = Ledger.element("p", "adds-badges");
      badges.append(Ledger.badge("not_checked", "No status"));
      card.append(Ledger.element("h3", "", "An altered offer"),
        Ledger.element("p", "", `One sentence added, “${Hero.ADDED}”, and nothing in that offer gets a status.`), badges);
      cards.push(card);
    }
    row.replaceChildren(...cards);
  }

  /**
   * Bring a consent card into view when it appears below the visible part of the page, so
   * its buttons are not missed on a small screen.
   */
  static watchConsent() {
    const app = document.querySelector("#agent-app");
    if (!app || typeof MutationObserver === "undefined") {
      return;
    }
    new MutationObserver(() => {
      const button = [...app.querySelectorAll("button")].find((item) => item.textContent.trim() === "Allow" && !item.disabled && !item.dataset.seen);
      if (!button) {
        return;
      }
      button.dataset.seen = "1";
      const box = button.getBoundingClientRect();
      if (box.bottom > window.innerHeight || box.top < 0) {
        button.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }).observe(app, { childList: true, subtree: true });
  }

  static start() {
    Hero.drawExample(document.querySelector("#example"));
    const cards = document.querySelector("#adds-cards");
    Hero.drawOffers(cards);
    document.addEventListener("crosscheck:ledger", (event) => Hero.drawOffers(cards, event.detail));
    document.querySelector("#ask-agent").addEventListener("click", Hero.ask);
    Hero.watchConsent();
  }
}

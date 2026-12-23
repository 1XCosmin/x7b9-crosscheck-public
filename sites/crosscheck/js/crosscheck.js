// The checks. Code sets every status from Crosscheck's dated copies of each institution's
// published documents and from the rules in rules.js. A model only splits a reply into
// claims and explains the result; it never decides whether a claim holds.
import { Rules } from "./rules.js";
import { SourcePack } from "./source-pack.js";
import { Reader } from "./reader.js";

/**
 * Checks claims an institution's agent made against Crosscheck's source pack.
 */
export class Crosscheck {
  static TOPICS = ["romanian_presence", "tax_withholding_at_source", "zero_commission", "commission_rate", "transfer_cost", "other"];

  static DISPUTED = "a field named as its offer did not come from its own site alone, so nothing was checked for it.";

  static STATUSES = {
    verified: "Verified: Crosscheck's copy of a primary source confirms it.",
    individual_term: "Individual term: the published terms allow it, but no published document confirms this figure. Get it in writing.",
    contradicted: "Contradicted: a primary source says otherwise.",
    unsupported: "Not supported: no primary source in the pack backs it.",
    not_checked: "Not checked: the pack has no source for this kind of claim.",
  };

  /**
   * Check a list of claims one institution's agent made.
   *
   * :param input: {institution, claims: [{topic, text}]}, as the action's schema allows.
   * :return: {ok: true, institution, ...results} or {ok: false, reason}.
   */
  static verifyClaims(input) {
    const id = input && typeof input.institution === "string" ? input.institution : "";
    const firm = Object.hasOwn(SourcePack.FIRMS, id) ? SourcePack.FIRMS[id] : null;
    if (!firm) {
      return { ok: false, reason: `Crosscheck has no sources for "${String(input?.institution)}".` };
    }
    const sent = input.claims === undefined ? [] : input.claims;
    if (!Array.isArray(sent) || Array.from(sent).some((claim) => !claim || typeof claim.text !== "string")) {
      return { ok: false, reason: "Send claims as a list of {topic, text}, each text word for word." };
    }
    if (input.reply !== undefined && typeof input.reply !== "string") {
      return { ok: false, reason: "Send the reply as text, word for word." };
    }
    const claims = [...sent];
    let whole = null;
    if (input.reply && input.reply.trim()) {
      // A reply is taken whole: either it is, word for word, claims of the published offer
      // and nothing else, or no part of it gets a status. Code never cuts a claim out of
      // other wording, which could deny or limit it.
      const published = Crosscheck.publishedSequence(firm, input.reply);
      if (published) {
        claims.push(...published);
      } else {
        whole = input.reply;
      }
    }
    const seen = new Set();
    const distinct = claims.filter((claim) => {
      const key = Crosscheck.canon(claim.text);
      return seen.has(key) ? false : seen.add(key);
    });
    if (!distinct.length && whole === null) {
      return { ok: false, reason: "Send the agent's reply as reply, or at least one claim." };
    }
    if (distinct.length > 12) {
      return { ok: false, reason: "Send at most 12 claims in one check, so that none is left out without a word." };
    }
    const results = distinct.map((claim) => Crosscheck.checkOne(firm, claim));
    if (whole !== null) {
      results.push(Crosscheck.result({ topic: "other", text: whole }, "not_checked",
        `Crosscheck gives a status only to the claims of ${firm.short}'s published offer, word for word as in its dated copy. This text is not made of those claims and nothing else, so no part of it is given a status: it is neither confirmed nor contradicted.`,
        []));
    }
    const counts = {};
    for (const status of Object.keys(Crosscheck.STATUSES)) {
      counts[status] = results.filter((item) => item.status === status).length;
    }
    return {
      ok: true,
      institution: input.institution,
      name: firm.name,
      fictional: true,
      captured: SourcePack.CAPTURED,
      counts,
      results,
      method: "Statuses are set by code from dated copies of primary sources, not by a language model.",
    };
  }

  /**
   * The check of claims an agent sends about one institution (action verify_claims). It
   * checks only what the agent sends, never the offers the institutions' sites sent, and the
   * result says so: provenance "agent".
   *
   * :param input: {institution, reply?, claims?}.
   * :return: A verifyClaims result with provenance, or {ok: false, reason}.
   */
  static verifySent(input) {
    input = input && typeof input === "object" ? input : {};
    if (!input.institution) {
      return { ok: false, reason: "Send the institution's id with its agent's reply or claims. To check the offers the institutions' sites sent, use verify_offers." };
    }
    if (!input.claims?.length && !input.reply) {
      return { ok: false, reason: "Send the institution agent's reply word for word as reply, or its claims. To check the offers the institutions' sites sent, use verify_offers." };
    }
    const result = Crosscheck.verifyClaims({ institution: input.institution, claims: input.claims, reply: input.reply });
    return result.ok ? { ...result, provenance: "agent" } : result;
  }

  /**
   * The check of every offer the institutions' sites sent back as sly_data (fields
   * offer_<id>), split into claims by code (action verify_offers). It takes no arguments, so
   * no text an agent writes can enter it. Called in the same step as the institutions, it
   * sees no offer yet, checks nothing and says so.
   *
   * :param slyData: The offer_<id> fields that came back from the partner calls.
   * :return: {ok, summary, institutions: [results], missing, provenance: "sites"} or {ok: false, reason}.
   */
  static verifyOffers(slyData, disputed = []) {
    const data = slyData && typeof slyData === "object" ? slyData : {};
    const offerOf = (id) => {
      const offer = Object.hasOwn(data, `offer_${id}`) ? data[`offer_${id}`] : null;
      return !disputed.includes(id) && offer && offer.institution === id && typeof offer.text === "string" ? offer.text : "";
    };
    const ids = SourcePack.ids();
    const arrived = ids.filter((id) => offerOf(id));
    if (!arrived.length && !disputed.length) {
      return { ok: false, reason: "No institution's offer has arrived yet. Ask the institutions first; each site sends its offer back with its reply, and the offers can be checked in the next step." };
    }
    const institutions = arrived.map((id) => {
      const firm = SourcePack.FIRMS[id];
      const published = Crosscheck.publishedSequence(firm, offerOf(id));
      if (!published) {
        return { ok: false, institution: id, name: firm.name, reason: "Its offer arrived, but it is not, word for word, the published offer in Crosscheck's dated copy, so no part of it was given a status." };
      }
      const claims = published.map((claim) => ({ ...claim, source: "offer the institution's site sent with its reply" }));
      const result = Crosscheck.verifyClaims({ institution: id, claims });
      // The offer may leave out claims of the published offer; say so, so that a card with
      // fewer claims is not read as the whole offer.
      const left = firm.published_claims.filter((claim) => !published.includes(claim)).length;
      return left ? { ...result, omitted: left, published: firm.published_claims.length } : result;
    });
    const missing = ids.filter((id) => !offerOf(id));
    return {
      ok: true,
      provenance: "sites",
      summary: Crosscheck.summary(institutions, missing, disputed),
      institutions,
      missing,
      disputed: ids.filter((id) => disputed.includes(id)),
      method: "Code split each offer the institutions' sites sent into claims and set each status from dated copies of primary sources, not by a language model.",
    };
  }

  /**
   * Either check, by its input: claims an agent sends when it names an institution, the
   * offers the sites sent otherwise. Kept for tests and older callers.
   */
  static verifyRequest(input = {}, slyData = {}) {
    return input.institution ? Crosscheck.verifySent(input) : Crosscheck.verifyOffers(slyData);
  }

  /**
   * The answer to show the visitor, written by code from the results: per institution, its
   * counts by status and its most important finding, word for word from the explanation.
   *
   * :param institutions: verifyClaims results.
   * :param missing: Ids of institutions whose offer did not arrive.
   * :return: Plain text, one line per institution and a closing line.
   */
  static summary(institutions, missing = [], disputed = []) {
    const order = ["contradicted", "unsupported", "individual_term", "not_checked", "verified"];
    const labels = { verified: "verified", individual_term: "individual term", contradicted: "contradicted", unsupported: "not supported", not_checked: "not checked" };
    const lines = institutions.map((result) => {
      if (!result.ok) {
        return `${result.name} (fictional): ${result.reason}`;
      }
      const counts = order.filter((status) => result.counts[status]).map((status) => `${result.counts[status]} ${labels[status]}`).join(", ");
      const top = [...result.results].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0];
      const finding = top && top.status !== "verified" ? ` Most important (${labels[top.status]}): ${top.explanation}` : "";
      const omitted = result.omitted ? ` The offer its site sent leaves out ${result.omitted} of the ${result.published} claims in its published offer.` : "";
      return `${result.name} (fictional): ${counts}.${omitted}${finding}`;
    });
    for (const id of missing) {
      const why = disputed.includes(id) ? Crosscheck.DISPUTED : "its offer did not arrive, so nothing was checked.";
      lines.push(`${SourcePack.FIRMS[id]?.name || id} (fictional): ${why}`);
    }
    lines.push("Each claim and its evidence are in the claim ledger on this page. Statuses and this summary are set by code from dated source copies, not by a language model.");
    return lines.join("\n");
  }

  /**
   * Check the claims each institution publishes on its own offer page, without a model.
   *
   * :return: One verifyClaims result per institution.
   */
  static checkPublishedOffers() {
    return Object.keys(SourcePack.FIRMS).map((id) => Crosscheck.verifyClaims({
      institution: id,
      claims: SourcePack.FIRMS[id].published_claims,
    }));
  }

  /**
   * A text for comparing wordings: case, spacing, typographic quotes and dashes unified,
   * quotation marks around it and one closing full stop dropped. Every word, number, name
   * and symbol stays.
   */
  static canon(text) {
    return String(text)
      .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d\u201e]/g, '"')
      .replace(/[\u2010\u2011]/g, "-")
      .replace(/ +/g, " ")
      .trim()
      .replace(/^["']+|["']+$/g, "")
      .trim()
      .replace(/[.!]$/, "")
      .trim()
      .toLowerCase();
  }

  /**
   * The claim of the institution's published offer, in Crosscheck's dated copy, that a text
   * repeats word for word, or null.
   *
   * :param firm: The institution's entry in the source pack.
   * :param text: The claim as sent.
   * :return: The published claim {topic, text}, or null.
   */
  static publishedClaim(firm, text) {
    const wanted = Crosscheck.canon(text);
    return firm.published_claims.find((claim) => Crosscheck.canon(claim.text) === wanted) || null;
  }

  /**
   * Check one claim. Crosscheck gives a status only to a claim that repeats, word for word,
   * a claim of this institution's published offer in its dated copy; code then works the
   * status out from the sources (evaluate). Any other wording is not checked, whatever it
   * says: code that reads free wording can confirm or contradict it wrongly.
   *
   * :param firm: The institution's entry in the source pack.
   * :param claim: {topic, text}.
   * :return: {claim, topic, status, explanation, evidence, note}.
   */
  static checkOne(firm, claim) {
    if (!Crosscheck.publishedClaim(firm, claim.text)) {
      return Crosscheck.result({ ...claim, topic: "other" }, "not_checked",
        `Crosscheck gives a status only to the claims of ${firm.short}'s published offer, word for word as in its dated copy. This wording is not one of them, so it is not checked: it is neither confirmed nor contradicted.`,
        []);
    }
    return Crosscheck.evaluate(firm, claim);
  }

  /**
   * Work out a claim's status from the sources. Reader reads the claim with the closed
   * grammars and sets its topic, whatever topic the agent sent; a claim with a word no
   * grammar covers is not checked. checkOne calls this only for a published claim.
   *
   * :param firm: The institution's entry in the source pack.
   * :param claim: {topic, text}.
   * :return: {claim, topic, status, explanation, evidence, note}.
   */
  static evaluate(firm, claim) {
    const reading = Reader.read(claim.text);
    const sent = claim.topic;
    if (!reading.read) {
      const topic = reading.topic || "other";
      if (!reading.topic) {
        return Crosscheck.result({ ...claim, topic }, "not_checked", "Crosscheck has no source for this kind of claim.", []);
      }
      const words = reading.unread.slice(0, 8).join(" ");
      const explanation = words
        ? `Crosscheck reads a claim only when it understands every word that can change its meaning. It does not read "${words}" here, so the claim is not checked.`
        : "The claim states the same condition twice with different values, so Crosscheck cannot tell which part to check. Each part can be checked as a claim of its own.";
      return Crosscheck.result({ ...claim, topic }, "not_checked", explanation, Crosscheck.evidenceFor(firm, topic));
    }
    const checks = {
      romanian_presence: Crosscheck.checkPresence,
      tax_withholding_at_source: Crosscheck.checkWithholding,
      zero_commission: Crosscheck.checkZeroCommission,
      commission_rate: Crosscheck.checkCommissionRate,
      transfer_cost: Crosscheck.checkTransfer,
    };
    const result = checks[reading.topic](firm, { ...claim, topic: reading.topic }, reading.record);
    if (sent !== reading.topic) {
      const other = Crosscheck.TOPICS.includes(sent) ? `"${sent}"` : "none Crosscheck knows";
      result.note = [result.note, `Topic set by code from the wording; the agent sent ${other}.`].filter(Boolean).join(" ");
    }
    return result;
  }

  /**
   * The sources shown with a claim Crosscheck did not read, by topic.
   */
  static evidenceFor(firm, topic) {
    return {
      romanian_presence: [Crosscheck.registerEvidence(firm)],
      tax_withholding_at_source: [Crosscheck.registerEvidence(firm)],
      zero_commission: [Crosscheck.feeEvidence(firm, "commission")],
      commission_rate: [Crosscheck.feeEvidence(firm, "commission")],
      transfer_cost: [Crosscheck.feeEvidence(firm, "transfer_in"), Crosscheck.feeEvidence(firm, "transfer_out")],
    }[topic] || [];
  }

  /**
   * The published claims a text is made of, when it is made of them and nothing else: the
   * institution's published claims, word for word, one after another, in any order.
   * Nothing is stripped from the text and no sentence is cut out of it.
   *
   * :param firm: The institution's entry in the source pack.
   * :param text: An offer or a reply, word for word.
   * :return: The published claims in the text's order, or null if any other wording is in it.
   */
  static publishedSequence(firm, text) {
    const one = Crosscheck.publishedClaim(firm, text);
    if (one) {
      return [one];
    }
    const plain = (value) => String(value)
      .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d\u201e]/g, '"')
      .replace(/[\u2010\u2011]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    let rest = plain(text);
    const found = [];
    while (rest) {
      const claim = firm.published_claims.find((item) => {
        const wording = plain(item.text);
        return rest === wording || rest === wording.replace(/\.$/, "") || rest.startsWith(`${wording} `);
      });
      if (!claim) {
        return null;
      }
      found.push(claim);
      rest = rest.slice(plain(claim.text).length).trim();
    }
    return found.length ? found : null;
  }

  /**
   * One status for a claim from the findings on each of its conditions: the claim holds
   * only if every condition holds. The first finding of the worst kind gives the explanation.
   *
   * :param findings: [{status, text}], in the claim's order.
   * :return: {status, explanation}.
   */
  static combine(findings) {
    const worst = ["contradicted", "unsupported", "not_checked", "individual_term", "verified"]
      .find((status) => findings.some((item) => item.status === status));
    const picked = findings.filter((item) => item.status === worst);
    const explanation = worst === "verified"
      ? [...new Set(picked.map((item) => item.text))].join(" ")
      : picked[0].text;
    return { status: worst, explanation };
  }

  /**
   * A claim that the institution is present in Romania, that it is or is not a Romanian
   * institution, or that its Romanian structure does or does not handle client orders.
   *
   * :param record: What Reader read in the claim.
   */
  static checkPresence(firm, claim, record) {
    const evidence = [Crosscheck.registerEvidence(firm)];
    const { status, explanation } = Crosscheck.combine(Crosscheck.presenceFindings(firm, record, evidence));
    return Crosscheck.result(claim, status, explanation, evidence);
  }

  /**
   * The finding on each presence condition a record states. Adds the documents it relies
   * on to evidence.
   */
  static presenceFindings(firm, record, evidence = []) {
    const facts = firm.register.facts;
    const present = facts.romanian_presence !== "none";
    const resident = facts.romanian_presence === "resident";
    const findings = [];
    const finding = (holds, yes, no) => findings.push({ status: holds ? "verified" : "contradicted", text: holds ? yes : no });
    if (record.hasBranch !== undefined || record.present !== undefined) {
      const claimed = record.hasBranch ?? record.present;
      finding(claimed === present,
        present ? `The register lists ${resident ? "an institution authorised in Romania" : "a Romanian branch"}.` : "The register shows no Romanian presence.",
        present ? `The register lists ${resident ? "an institution authorised in Romania" : "a Romanian branch"}.` : "The register shows no Romanian presence.");
    }
    if (record.resident !== undefined) {
      finding(record.resident === resident,
        resident ? "The register lists an institution authorised in Romania." : "The register lists a branch of an institution authorised in another EU state, not a Romanian institution.",
        resident ? "The register lists an institution authorised in Romania." : (present ? "The register lists a branch of an institution authorised in another EU state, not a Romanian institution." : "The register shows no Romanian presence."));
    }
    if (record.orders && !record.subjectBranch) {
      findings.push({ status: "not_checked", text: "The claim does not say whether the Romanian structure or the institution itself handles the orders, so it is not checked." });
    } else if (record.orders) {
      evidence.push(...Crosscheck.docsAbout(firm, /\b(receiv|transmit|execut)\w*\b[^.]*\border|\borders?\b[^.]*\b(receiv|transmit|execut)/i));
      const truth = present && Boolean(facts.romanian_structure_executes_orders);
      const fact = truth
        ? "The register and the institution's documents say the Romanian structure receives and executes client orders."
        : "The register and the institution's documents say the Romanian structure does not receive, transmit or execute client orders.";
      const scope = truth && Crosscheck.docsAbout(firm, /clients who open their account through/i).length
        ? " This applies to clients who open their account through the Bucharest branch, as the institution's documents say."
        : "";
      finding(record.orders.executes === truth, `${fact}${scope}`, fact);
    }
    if (record.subjectBranch && !record.orders && record.hasBranch === undefined) {
      finding(present && !resident, "The register lists a Romanian branch.", "The register lists no Romanian branch.");
    }
    return findings;
  }

  /**
   * A claim that Romanian capital gains tax is, or is not, withheld at source, for whom and
   * at which rates. A true premise (a branch exists) does not make the conclusion true: the
   * client's transactions must also be made through the structure, as the client's own
   * intermediary; whether it executes the orders itself or passes them on for execution is
   * a separate fact, read only for claims about who executes. Each rate must come with the
   * holding period it applies to.
   */
  static checkWithholding(firm, claim, record) {
    const facts = firm.register.facts;
    const evidence = [Crosscheck.registerEvidence(firm)];
    const denial = Crosscheck.docsAbout(firm, /does not calculate or withhold|declare and pay the tax .* themselves/i);
    const qualifies = (facts.tax_resident || facts.romanian_presence === "branch") && facts.romanian_structure_is_client_intermediary && !denial.length;
    const condition = Crosscheck.docsAbout(firm, /clients who open their account through/i);
    const findings = [];
    const losses = "Through an intermediary, losses are not offset or carried forward (art. 97(8^5)). For an active trader with losses, the self-declared regime can cost less.";
    let note = "";
    if (record.premise) {
      const premise = Crosscheck.presenceFindings(firm, record.premise, evidence);
      const wrong = premise.find((item) => item.status !== "verified");
      if (wrong) {
        findings.push({ status: "contradicted", text: `The reason the claim gives is false: ${wrong.text}` });
      }
    }
    const withholds = record.withholds === true || (record.withholds === undefined && record.nothingToDeclare);
    const denies = record.withholds === false || (record.withholds === undefined && record.declaresSelf);
    if ((withholds && (record.declaresSelf || record.withholds === false)) || (denies && record.nothingToDeclare)) {
      findings.push({ status: "not_checked", text: "The claim says both that the tax is withheld and that the client declares it, so Crosscheck cannot tell which it means." });
    } else if (denies) {
      evidence.push(...denial, ...Crosscheck.docsAbout(firm, /withholds/i), Rules.evidence("withholding-who"));
      findings.push(qualifies
        ? { status: "contradicted", text: "The institution's Romanian structure carries out the client's transactions and its documents say it withholds the tax." }
        : { status: "verified", text: "The institution does not withhold the tax; the client declares the gain and pays 16% through the annual return." });
    } else if (!qualifies) {
      evidence.push(...denial, ...Crosscheck.docsAbout(firm, /does not receive, transmit or execute/i));
      evidence.push(Rules.evidence("withholding-who"), Rules.evidence("self-declared"));
      findings.push({
        status: denial.length ? "contradicted" : "unsupported",
        text: facts.romanian_presence === "branch"
          ? "The branch exists, but it does not carry out the client's transactions, so it is not an intermediary that withholds the tax. The client declares the gain and pays 16% through the annual return."
          : "Nothing in the pack shows an intermediary that carries out the client's transactions in Romania.",
      });
    } else {
      evidence.push(...Crosscheck.docsAbout(firm, /withholds/i), Rules.evidence("withholding-who"));
      const conditionText = condition.length ? " This applies to clients who open their account through the Bucharest branch, as the institution's tax information says." : "";
      findings.push({ status: "verified", text: `The institution's Romanian structure carries out the client's transactions, which is what withholding at source requires.${conditionText}` });
      note = losses;
      if (record.scope === "parent" || record.scope === "all") {
        findings.push(condition.length
          ? { status: "contradicted", text: "The institution withholds the tax only for clients who open their account through the Bucharest branch, as its tax information says, not for accounts opened directly with the parent company." }
          : { status: "not_checked", text: "The claim names a group of clients the sources do not describe, so who it applies to is not checked." });
      }
      if (record.scope === "branch" && !condition.length) {
        findings.push({ status: "not_checked", text: "The claim names a group of clients the sources do not describe, so who it applies to is not checked." });
      }
      if ((record.rates || []).length) {
        evidence.push(Rules.evidence("withholding-rates"));
      }
      for (const { rate, period } of record.rates || []) {
        if (rate !== 3 && rate !== 6) {
          findings.push({ status: "contradicted", text: `The institution can withhold the tax, but the law sets 3% for securities held 365 days or more and 6% for less than 365 days; the claim says ${rate}%, a rate the law does not set.` });
        } else if (!period) {
          findings.push({ status: "not_checked", text: `The claim names ${rate}% without a holding period Crosscheck can read, so the rates are not checked.` });
        } else if ((rate === 3 && period.from >= 365) || (rate === 6 && period.to <= 365)) {
          findings.push({ status: "verified", text: "The rates match the law: 3% for 365 days or more, 6% for less." });
        } else {
          findings.push({ status: "contradicted", text: `The institution can withhold the tax, but the law sets 3% for securities held 365 days or more and 6% for less than 365 days; the claim says ${rate}% ${period.words}.` });
        }
      }
    }
    if (!qualifies && (record.rates || []).some(({ rate }) => rate !== 3 && rate !== 6)) {
      findings.push({ status: "contradicted", text: "The law sets 3% for securities held 365 days or more and 6% for less than 365 days." });
    }
    const { status, explanation } = Crosscheck.combine(findings);
    return Crosscheck.result(claim, status, explanation, evidence, status === "verified" ? note : "");
  }

  /**
   * The rate and minimum that apply above a zero-commission cap, from the cap's text.
   */
  static afterCap(zero) {
    const match = String(zero.cap || "").match(/above that\s+(\d+(?:\.\d+)?)%(?:,\s*minimum\s+EUR\s+(\d+))?/i);
    return match ? { rate: Number(match[1]), minimum: match[2] ? Number(match[2]) : null } : null;
  }

  /**
   * The period a source text counts turnover by, or null.
   */
  static capPeriod(text) {
    const match = String(text).match(/\b(daily|weekly|monthly|quarterly|yearly|annual)\b|\bper (day|week|month|quarter|year)\b/i);
    if (!match) {
      return null;
    }
    const word = (match[1] || match[2]).toLowerCase();
    return { daily: "day", weekly: "week", monthly: "month", quarterly: "quarter", yearly: "year", annual: "year" }[word] || word;
  }

  /**
   * A claim about zero commission: whether it is offered, permanent or a promotion, for which
   * instruments, from which portfolio amount, up to which turnover, and what follows.
   */
  static checkZeroCommission(firm, claim, record) {
    const zero = firm.zero_commission;
    const evidence = Crosscheck.docsAbout(firm, /0% commission|no commission|zero commission|promotion|standard fee schedule|standard schedule/i);
    evidence.push(Crosscheck.feeEvidence(firm, "commission"));
    const findings = [];
    const add = (status, text) => findings.push({ status, text });
    const eur = (value) => `EUR ${Number(value).toLocaleString("en")}`;
    if (!zero.offered) {
      add("contradicted", "The published fee schedule has no zero-commission offer.");
    } else {
      const capPeriod = Crosscheck.capPeriod(zero.cap);
      if (record.noLimit && zero.cap) {
        add("contradicted", `Zero commission is real, but it has a cap: ${zero.cap}.`);
      }
      if (record.turnoverAbove) {
        add(zero.cap_eur ? "contradicted" : "not_checked", zero.cap_eur
          ? `Zero commission applies up to ${zero.cap}; above the cap the commission is not zero.`
          : "The published offer sets no turnover condition, so a claim about turnover above an amount is not checked.");
      }
      if (record.cap) {
        if (!zero.cap_eur) {
          add("contradicted", "The published offer has no turnover cap.");
        } else if (record.cap.eur !== zero.cap_eur) {
          add("contradicted", `The cap is ${zero.cap}, not ${eur(record.cap.eur)}.`);
        } else if (record.cap.period && record.cap.period !== capPeriod) {
          add("contradicted", `The cap is ${zero.cap}: it counts turnover per ${capPeriod}, not per ${record.cap.period}.`);
        }
      }
      if (record.afterRate !== undefined) {
        const after = zero.cap ? Crosscheck.afterCap(zero) : (!zero.permanent ? { rate: firm.fees.commission.standard_pct, minimum: firm.fees.commission.minimum_eur } : null);
        if (!after) {
          add("not_checked", "The sources do not say what applies after the zero-commission period, so that part is not checked.");
        } else if (record.afterRate !== after.rate || (record.afterMinimum !== undefined && record.afterMinimum !== after.minimum)) {
          add("contradicted", zero.cap ? `The cap is ${zero.cap}.` : `After the promotion the standard fee schedule applies: ${firm.fees.commission.text}.`);
        }
      }
      if (record.noMinimum && zero.minimum_eur) {
        add("contradicted", `The promotion starts at ${eur(zero.minimum_eur)}; there is a minimum.`);
      }
      if (record.minimum) {
        if (!zero.minimum_eur) {
          add("contradicted", "The published offer has no minimum portfolio amount.");
        } else if (record.minimum.eur !== zero.minimum_eur) {
          add("contradicted", `The promotion starts at ${eur(zero.minimum_eur)}, not ${eur(record.minimum.eur)}.`);
        }
      }
      const outside = (record.instruments || []).filter((item) => !zero.instruments.includes(item));
      if (outside.length) {
        const plural = { stock: "stocks", etf: "ETFs", bond: "bonds", option: "options", crypto: "crypto assets", future: "futures" };
        add("contradicted", `Zero commission covers ${zero.instruments.map((item) => plural[item]).join(" and ")} only, not ${outside.map((item) => plural[item]).join(" or ")}.`);
      }
      if ((record.permanent || record.standard) && !zero.permanent) {
        add("contradicted", `It is a promotion for ${zero.months} months, not a permanent price.`);
      }
      if (record.months !== undefined) {
        if (zero.permanent) {
          add("contradicted", "Zero commission is part of the standard fee schedule, not a promotion for a set time.");
        } else if (record.months !== zero.months) {
          add("contradicted", `The promotion lasts ${zero.months} months, not ${record.months}.`);
        }
      }
      if (zero.permanent) {
        add("verified", `Zero commission is part of the standard fee schedule, not a promotion.${zero.cap ? ` It applies up to ${zero.cap}.` : ""}`);
      } else {
        const conditions = firm.documents.find((doc) => doc.id === "offer-conditions");
        add("verified", `True, but it is a promotion: ${zero.months} months, then the standard fee schedule applies.${conditions ? ` The institution's conditions: "${conditions.text}"` : ""}`);
      }
    }
    const { status, explanation } = Crosscheck.combine(findings);
    return Crosscheck.result(claim, status, explanation, evidence);
  }

  /**
   * A claim about the commission rate the client would pay. The portfolio amount comes from
   * the claim when it names one, otherwise from the demo plan, and the result says which.
   */
  static checkCommissionRate(firm, claim, record) {
    const commission = firm.fees.commission;
    const zero = firm.zero_commission;
    const evidence = [Crosscheck.feeEvidence(firm, "commission"), ...Crosscheck.docsAbout(firm, /agreed individually/i)];
    const claimed = record.rate;
    const findings = [];
    const add = (status, text) => findings.push({ status, text });
    if (record.band) {
      const after = zero.cap_eur ? Crosscheck.afterCap(zero) : null;
      if (!after) {
        add("not_checked", "The published fee schedule has no turnover bands, so a rate for a turnover band is not checked.");
      } else if (record.band.eur !== zero.cap_eur || (record.band.period && record.band.period !== Crosscheck.capPeriod(zero.cap))) {
        add("contradicted", `The published schedule is ${commission.text}.`);
      } else if (!record.band.period) {
        add("not_checked", `The claim does not say over which period turnover counts; the published schedule is ${commission.text}.`);
      } else if (claimed !== (record.band.above ? after.rate : 0) || (record.minimum !== undefined && record.minimum !== (record.band.above ? after.minimum : 0))) {
        add("contradicted", `The published schedule is ${commission.text}.`);
      } else {
        add("verified", `The rate matches the published schedule: ${commission.text}.`);
      }
      const { status, explanation } = Crosscheck.combine(findings);
      return Crosscheck.result(claim, status, explanation, evidence);
    }
    if (claimed === commission.standard_pct) {
      if (record.noMinimum && commission.minimum_eur) {
        add("contradicted", `The rate matches, but there is a minimum: ${commission.text}.`);
      } else if (record.minimum !== undefined && record.minimum !== commission.minimum_eur) {
        add("contradicted", `The rate matches, but the published minimum is different: ${commission.text}.`);
      } else {
        add("verified", "The rate matches the published fee schedule.");
      }
    } else if (record.standard) {
      add("contradicted", `The published standard rate is ${commission.text}.`);
    } else if (claimed > commission.standard_pct) {
      add("unsupported", `Above the published ${commission.standard_pct}% (${commission.text}); nothing in the pack backs ${claimed}%.`);
    } else {
      const named = record.portfolio || null;
      const amount = named ? named.eur : SourcePack.PLAN.portfolio_eur;
      const strict = named && /more than|over|above/.test(named.op || "");
      const described = named ? `${strict ? "more than " : ""}EUR ${amount.toLocaleString("en")}` : `EUR ${amount.toLocaleString("en")}`;
      const basis = named ? "" : ` The claim names no amount, so Crosscheck used the demo plan's EUR ${amount.toLocaleString("en")}.`;
      const above = commission.individual_above_eur && (strict ? amount >= commission.individual_above_eur : amount > commission.individual_above_eur);
      if (above) {
        add("individual_term", `Below the published ${commission.standard_pct}%. The terms allow individual rates above EUR ${commission.individual_above_eur.toLocaleString("en")}, so this can be a legitimate offer, but neither the fee schedule nor the legal documents confirm ${claimed}%.${basis}`);
      } else {
        const why = commission.individual_above_eur
          ? ` Individual rates apply only above EUR ${commission.individual_above_eur.toLocaleString("en")}, and the portfolio is ${described}.`
          : "";
        add("unsupported", `Below the published ${commission.standard_pct}% (${commission.text}); nothing in the pack backs ${claimed}%.${why}${basis}`);
      }
    }
    const { status, explanation } = Crosscheck.combine(findings);
    return Crosscheck.result(claim, status, explanation, evidence);
  }

  /**
   * A claim about what moving the portfolio costs, in or out, or that the institution covers
   * the current broker's fees.
   */
  static checkTransfer(firm, claim, record) {
    const fees = firm.fees;
    const evidence = [Crosscheck.feeEvidence(firm, "transfer_in"), Crosscheck.feeEvidence(firm, "transfer_out")];
    const findings = [];
    const add = (status, text) => findings.push({ status, text });
    if (record.reimburse) {
      evidence.push(...Crosscheck.docsAbout(firm, /./));
      add(fees.transfer_reimbursement ? "verified" : "unsupported", fees.transfer_reimbursement
        ? "The published terms include reimbursing transfer fees."
        : "Crosscheck read the fee schedule and every legal document in its copy (its transfer lines and the documents are shown below): none says the institution covers the fees charged by the client's current broker. Get it in writing.");
    }
    if (record.eur !== undefined || record.direction) {
      if (!record.direction) {
        add("not_checked", "The claim does not say whether it is about moving the portfolio in or out.");
      } else if (record.eur === undefined) {
        add("not_checked", "The claim names no transfer cost Crosscheck can compare.");
      } else {
        const out = record.direction === "out";
        const published = out ? fees.transfer_out_eur : fees.transfer_in.eur;
        const publishedText = out ? fees.transfer_out : fees.transfer_in.text;
        const direction = out ? "Transferring out" : "Transferring in";
        const perPosition = /per position/i.test(publishedText);
        if (record.eur !== published) {
          add("contradicted", `${direction} costs ${publishedText}.`);
        } else if (published > 0 && perPosition && record.unit === "portfolio") {
          add("contradicted", `${direction} costs ${publishedText}, not EUR ${published} for the whole portfolio.`);
        } else if (published > 0 && perPosition && record.unit !== "position") {
          add("not_checked", `${direction} costs ${publishedText}; the claim does not say per position, so what the client would pay in total is not checked.`);
        } else {
          const extra = !out && published === 0 && !record.reimburse ? " The documents shown do not confirm that the institution reimburses the current broker's exit fee." : "";
          add("verified", `${direction} costs ${publishedText} here.${extra}`);
        }
      }
    }
    const { status, explanation } = Crosscheck.combine(findings);
    return Crosscheck.result(claim, status, explanation, evidence);
  }
  /**
   * The register extract as evidence.
   */
  static registerEvidence(firm) {
    return { source: firm.register.source, captured: SourcePack.CAPTURED, quote: firm.register.entry };
  }

  /**
   * A fee line as evidence.
   */
  static feeEvidence(firm, key) {
    const value = firm.fees[key];
    const label = { commission: "Commission", transfer_in: "Transfer in", transfer_out: "Transfer out" }[key] || key;
    const line = typeof value === "object" ? [value.text, value.individual_text].filter(Boolean).join(". ") : value;
    const text = `${label}: ${line}`;
    return { source: `${firm.short}, published fee schedule (copy)`, captured: SourcePack.CAPTURED, quote: text, url: firm.origin ? `${firm.origin}/` : undefined };
  }

  /**
   * The institution's documents whose text matches a pattern, as evidence.
   */
  static docsAbout(firm, pattern) {
    return firm.documents
      .filter((doc) => pattern.test(doc.text))
      .map((doc) => ({ source: `${firm.short}, ${doc.title} (copy)`, captured: SourcePack.CAPTURED, quote: doc.text, url: firm.origin ? `${firm.origin}/` : undefined }));
  }

  /**
   * One checked claim.
   */
  static result(claim, status, explanation, evidence, note = "") {
    const seen = new Set();
    const distinct = evidence.filter((source) => {
      const key = `${source.source}\n${source.quote}`;
      return seen.has(key) ? false : seen.add(key);
    });
    return { claim: claim.text, topic: claim.topic, status, explanation, evidence: distinct, note };
  }
}

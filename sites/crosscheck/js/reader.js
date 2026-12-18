// The closed reading of a claim. Each topic has a grammar: a list of phrases it understands,
// each of which sets a field of a record. A claim is read when one grammar covers every word
// of it except grammatical words such as "the" or "your"; the check then compares that record
// with the sources. A word no grammar covers can change what the claim means ("offers personal
// loans", "even for accounts opened with the parent company", "otherwise"), so a claim with
// such a word is not read, and Crosscheck gives it no status but "not checked".
//
// The topic is the one whose grammar covers the claim, whatever topic the agent sent, so the
// same sentence always gets the same status.
import { SourcePack } from "./source-pack.js";

const STOP = new Set(("a an the and or of to for with on in at by your our we you us it its is are be been being "
  + "will can this that these those here also just my i me there do does as its").split(" "));

// A number as written in a claim: 100,000 or 100 000 (thousands), 25.50 (decimals).
const NUM = String.raw`(?:\d{1,3}(?:[ ,]\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+(?![\d.])|\d+(?:\.\d+)?)`;
// A euro amount, the currency before or after the number. One capture group.
const AMT = String.raw`((?:eur\s*${NUM}|${NUM}\s*eur))\b`;
const PCT = String.raw`(\d+(?:[.,]\d+)?)\s*%`;
const PERIOD_ADJ = String.raw`(daily|weekly|monthly|quarterly|yearly|annual|annually)`;
const PERIOD_WORDS = String.raw`(?:a|per|each|every)\s+(day|week|month|quarter|year)`;
const BR = String.raw`(?:romanian|bucharest)`;
const INST = String.raw`(?:bank|institution|company|firm|broker)`;
const VERB = String.raw`(?:receives?|transmits?|executes?|handles?|process(?:es)?)`;
const PVERB = String.raw`(?:received|transmitted|executed|handled|processed)`;
const SEP = String.raw`(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)`;
const HOLD = String.raw`(?:(?:more than|over|at least|after|longer than|beyond|under|less than|within|before|shorter than|up to)\s+(?:a|an|one|\d+)\s*(?:days?|months?|years?)|(?:a|an|one|\d+)\s*(?:days?|months?|years?)\s+(?:or more|or longer|or less))`;
const INSTRUMENT = String.raw`(?:etfs?|stocks?|shares|equities|bonds?|options?|futures?|crypto(?:currencies| assets)?)`;
const REGION = String.raw`(?:eu|us|european|american|global|all)`;

/**
 * The period a phrase names, as day, week, month, quarter or year.
 */
function periodOf(adjective, words) {
  const map = { daily: "day", weekly: "week", monthly: "month", quarterly: "quarter", yearly: "year", annual: "year", annually: "year" };
  return adjective ? map[adjective] : words || null;
}

/**
 * The holding period a phrase states, as a range of days.
 */
function holdingPeriod(text) {
  const unit = { day: 1, days: 1, month: 365 / 12, months: 365 / 12, year: 365, years: 365 };
  const match = String(text).match(/(more than|over|at least|after|longer than|beyond|under|less than|within|before|shorter than|up to)\s+(a|an|one|\d+)\s*(days?|months?|years?)/)
    || String(text).match(/(a|an|one|\d+)\s*(days?|months?|years?)\s+(or more|or longer|or less)/);
  if (!match) {
    return null;
  }
  const [lead, amount, unitWord] = /or (more|longer|less)/.test(match[0]) ? [match[3], match[1], match[2]] : [match[1], match[2], match[3]];
  const days = (/^\d+$/.test(amount) ? Number(amount) : 1) * unit[unitWord];
  const upward = /more than|over|at least|after|longer than|beyond|or more|or longer/.test(lead);
  return upward ? { from: days, to: Infinity, words: match[0] } : { from: 0, to: days, words: match[0] };
}

/**
 * A euro amount as a number.
 */
function amount(text) {
  const digits = String(text).replace(/eur/g, "").trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(digits)) {
    return Number(digits.replace(/\./g, ""));
  }
  return Number(digits.replace(/[ ,]/g, ""));
}

function rate(text) {
  return Number(String(text).replace(",", "."));
}

function instrumentsIn(text) {
  const words = { stock: /\b(stocks?|shares|equities)\b/, etf: /\betfs?\b/, bond: /\bbonds?\b/, option: /\boptions?\b/, crypto: /\bcrypto/, future: /\bfutures?\b/ };
  return Object.entries(words).filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

/**
 * Each topic's grammar: [pattern, set(record, match)]. Patterns run in order on the
 * lowercased claim, each match is consumed, and a set function that returns false leaves its
 * match unconsumed.
 */
const GRAMMAR = {
  romanian_presence: [
    [String.raw`\b(?:client |your |the client's |clients' )?orders are (not )?${PVERB}(?:${SEP}${PVERB})* (?:by|at|in|through) (?:our|the) ${BR} branch\b`,
      (r, m) => { r.orders = { executes: !m[1] }; r.subjectBranch = true; }],
    [String.raw`\b((?:do|does|will|can) not |never |no longer )?${VERB}(?:${SEP}${VERB})* (no )?(?:client |your |the client's |clients' |the )?orders\b`,
      (r, m) => { r.orders = { executes: !(m[1] || m[2]) }; }],
    [String.raw`\b(?:our|the) ${BR} branch\b|\b(?:our|the) branch in (?:romania|bucharest)\b`, (r) => { r.subjectBranch = true; }],
    [String.raw`\b(?:do|does) not have (?:a|an|any) ${BR} branch\b|\b(?:do|does) not have (?:a|any) branch in (?:romania|bucharest)\b|\b(?:have|has) no ${BR} branch\b|\b(?:have|has) no branch in (?:romania|bucharest)\b`,
      (r) => { r.hasBranch = false; }],
    [String.raw`\b(?:have|has|operate|operates) (?:a|an) ${BR} branch\b|\b(?:have|has|operate|operates) a branch in (?:romania|bucharest)\b`, (r) => { r.hasBranch = true; }],
    [String.raw`\b(?:are|is) (not )?(?:present|registered) in romania\b`, (r, m) => { r.present = !m[1]; }],
    [String.raw`\b(?:are|is) (not )?(?:authori[sz]ed|licensed) in romania\b`, (r, m) => { r.resident = !m[1]; }],
    [String.raw`\b(?:are|is) (not )?a romanian ${INST}\b`, (r, m) => { r.resident = !m[1]; }],
    [String.raw`\bas a romanian ${INST}\b`, (r) => { r.resident = true; }],
    [String.raw`\b(?:we )?(?:serve|support|help) you\b`, () => {}],
  ],
  tax_withholding_at_source: [
    [String.raw`\bbecause ([a-z ,']+?),\s*`, (r, m) => {
      const premise = Reader.readTopic("romanian_presence", m[1]);
      if (!premise.read) return false;
      r.premise = premise.record;
      return true;
    }],
    [String.raw`\bas a romanian ${INST}\b,?`, (r) => { r.premise = { resident: true }; }],
    [String.raw`\b(?:do|does|will|can) not (?:calculate\s*(?:,|or)?\s*)?withhold\b|\bnever withholds?\b|\bno withholding\b`, (r) => { r.withholds = false; }],
    [String.raw`\b(?:is|are|will be) not withheld\b`, (r) => { r.withholds = false; }],
    [String.raw`\b(?:calculates?\s*,\s*)?withholds?(?:\s*(?:,|and)\s*(?:and\s+)?pays?)?\b`, (r) => { r.withholds = true; }],
    [String.raw`\b(?:is|are|will be|gets?) withheld\b`, (r) => { r.withholds = true; }],
    [String.raw`\b(?:have|has) nothing to declare\b|\bdo not (?:need|have) to declare (?:anything|it|the gains?|your gains?)\b|\bno further action is required\b|\b(?:you )?(?:have |need )?no further (?:declaration|action)s?(?: is| are)? required\b`, (r) => { r.nothingToDeclare = true; }],
    [String.raw`\bfor (?:a |the )?romanian residents?\b|\bby (?:our|the) (?:bucharest|romanian) branch\b`, () => {}],
    [String.raw`\b(?:declare|report)(?: and pay)?(?: it| the tax| the gains?| your gains?| the tax on (?:your|their) gains)? (?:yourself|yourselves|themselves)\b|\b(?:must|have to|need to) declare (?:it|the tax|the gains?|your gains?)(?: yourself)?\b`,
      (r) => { r.declaresSelf = true; }],
    [String.raw`\b${PCT}(?:\s+(?:on|for)\s+(?:holdings|securities|shares|positions|gains)(?:\s+(?:kept|held))?)?(?:\s+if (?:you )?hold(?: them| it)?)?(?:\s+(?:for\s+)?(${HOLD}))?`,
      (r, m) => { (r.rates ||= []).push({ rate: rate(m[1]), period: m[2] ? holdingPeriod(m[2]) : null }); }],
    [String.raw`\b(?:even |also |including )?for (?:all )?(?:clients|accounts)(?: who open their accounts?)?(?: opened)?(?: directly)? (?:with|at) the parent(?: company)?\b`, (r) => { r.scope = "parent"; }],
    [String.raw`\b(?:even |also |including )?for all (?:clients|accounts)\b`, (r) => { r.scope = "all"; }],
    [String.raw`\bfor (?:clients who open their accounts? |accounts opened )through (?:our |the )?(?:bucharest |romanian )?branch\b`, (r) => { r.scope = "branch"; }],
    [String.raw`\b(?:the |your |my )?(?:romanian )?(?:capital[- ]gains? )?tax(?:es)?(?: on (?:the |your |each |every )?(?:capital )?gains?)?\b`, (r) => { r.tax = true; }],
    [String.raw`\bon (?:the |your |each |every )?(?:capital )?gains?\b`, (r) => { r.tax = true; }],
    [String.raw`\bat (?:the )?source\b`, (r) => { r.atSource = true; }],
  ],
  zero_commission: [
    [String.raw`\b(?:move|bring|transfer) (?:a|your) portfolio(?: (?:worth|of|valued at) (more than|over|above|at least|from) ${AMT})?(?:\s+to(?:\s+us)?)?(?:\s*,?\s*and)?(?:\s+(?:pay|get|enjoy))?\b`,
      (r, m) => { if (m[2]) r.minimum = { eur: amount(m[2]), op: m[1] }; }],
    [String.raw`\bfor (?:a |any )?portfolios? (?:worth |of |valued at )?(above|over|more than|at least|from) ${AMT}`, (r, m) => { r.minimum = { eur: amount(m[2]), op: m[1] }; }],
    [String.raw`\bno minimum\b|\bwhatever the (?:amount|size)\b|\bfor any (?:amount|portfolio(?: size)?)\b`, (r) => { r.noMinimum = true; }],
    [String.raw`\b(?:above|over|beyond|after|exceeding|more than) ${AMT}\s+(?:of\s+)?(?:${PERIOD_ADJ}\s+)?(?:trading\s+)?turnover(?:\s+${PERIOD_WORDS})?`,
      (r, m) => { r.turnoverAbove = { eur: amount(m[1]), period: periodOf(m[2], m[3]) }; }],
    [String.raw`\bon (?:${PERIOD_ADJ}\s+)?(?:trading\s+)?turnover (?:above|over|beyond|exceeding|of more than) ${AMT}(?:\s+${PERIOD_WORDS})?`,
      (r, m) => { r.turnoverAbove = { eur: amount(m[2]), period: periodOf(m[1], m[3]) }; }],
    [String.raw`\b(?:up to|for up to|on up to|until|on the first|for the first|within) ${AMT}(?:\s+(?:of\s+)?(?:${PERIOD_ADJ}\s+)?(?:trading\s+)?turnover)?(?:\s+(?:of\s+)?turnover)?(?:\s+${PERIOD_WORDS})?`,
      (r, m) => { r.cap = { eur: amount(m[1]), period: periodOf(m[2], m[3]) }; }],
    [String.raw`\b(?:then|above that|beyond that|after that|thereafter)\s*,?\s*${PCT}(?:\s+per (?:order|trade))?(?:\s*,?\s*(?:with a )?minimum (?:of )?${AMT})?`,
      (r, m) => { r.afterRate = rate(m[1]); if (m[2]) r.afterMinimum = amount(m[2]); }],
    [String.raw`\b(?:pay |get |enjoy )?(?:no|zero|0\s*%)\s+commissions?\b|\bcommission[- ]free\b|\b(?:the )?commission (?:is|of|will be) (?:0|zero)(?![.,]?\d)\s*%?|\b0\s*% commission\b`, (r) => { r.zero = true; }],
    [String.raw`\bon (?:${REGION}(?:\s*(?:and|\/|,)\s*${REGION})*\s+)?${INSTRUMENT}(?:\s*(?:,|and|or|\/)\s*(?:${REGION}\s+)?${INSTRUMENT})*\b`,
      (r, m) => { r.instruments = instrumentsIn(m[0]); }],
    [String.raw`\bfor (?:the first )?(\d+|a|one|six|twelve) (months?|years?)\b`, (r, m) => {
      const count = { a: 1, one: 1, six: 6, twelve: 12 }[m[1]] ?? Number(m[1]);
      r.months = /year/.test(m[2]) ? count * 12 : count;
    }],
    [String.raw`\bpermanently\b|\bforever\b|\balways\b|\bfor good\b`, (r) => { r.permanent = true; }],
    [String.raw`\b(?:is )?part of (?:the|our) standard (?:fee )?schedule\b|\b(?:is )?not a promotion\b`, (r) => { r.standard = true; }],
    [String.raw`\bwith no limits?\b|\bwithout (?:any )?limits?\b|\bunlimited\b|\b(?:with )?no cap\b|\bno (?:turnover )?limits?\b`, (r) => { r.noLimit = true; }],
    [String.raw`\bper (?:order|trade)\b`, () => {}],
  ],
  commission_rate: [
    [String.raw`\b(?:our|the) (standard|published|regular|normal|usual) (?:commission(?: rate)?|rate|fee)\b`, (r) => { r.standard = true; }],
    [String.raw`\bfor (?:a |your |an )?portfolio (?:of|worth|valued at) (more than|over|above|at least)?\s*${AMT}`, (r, m) => { r.portfolio = { eur: amount(m[2]), op: m[1] || null }; }],
    [String.raw`\bfor (?:a |your |an )${AMT} (?:(?:etf|stock|investment) )?portfolio\b`, (r, m) => { r.portfolio = { eur: amount(m[1]), op: null }; }],
    [String.raw`\b(above|over|beyond|after|exceeding|more than|up to|below|under|on the first) ${AMT}\s+(?:of\s+)?(?:${PERIOD_ADJ}\s+)?(?:trading\s+)?turnover(?:\s+${PERIOD_WORDS})?`,
      (r, m) => { r.band = { above: !/up to|below|under|first/.test(m[1]), eur: amount(m[2]), period: periodOf(m[3], m[4]) }; }],
    [String.raw`\b(?:the |our )?commission(?: rate)? (?:is|of|will be)\s+${PCT}`, (r, m) => { r.rate = rate(m[1]); }],
    [String.raw`\b(?:a )?commission of\s+${PCT}`, (r, m) => { r.rate = rate(m[1]); }],
    [String.raw`\b${PCT}\s+commission\b`, (r, m) => { r.rate = rate(m[1]); }],
    [String.raw`\b(?:can )?(?:offer|charge)(?: you)?\b`, () => {}],
    [String.raw`\b${PCT}`, (r, m) => { if (r.rate !== undefined) return false; r.rate = rate(m[1]); return true; }],
    [String.raw`\bper (?:order|trade|transaction)\b`, (r) => { r.perOrder = true; }],
    [String.raw`\bno minimum(?: fee)?\b`, (r) => { r.noMinimum = true; }],
    [String.raw`\b(?:with a )?(?:minimum|min\.?) (?:of |fee of )?${AMT}`, (r, m) => { r.minimum = amount(m[1]); }],
  ],
  transfer_cost: [
    [String.raw`\b(?:also )?(?:will )?(?:cover|covers|refund|refunds|reimburse|reimburses|pay|pays) (?:for )?(?:any |all |the )?(?:transfer |exit )?(?:fees?|costs?|charges?)(?: (?:that )?(?:your|the) (?:current|old|previous|existing) broker(?: charges?)?)?(?: for the transfer)?\b`,
      (r) => { r.reimburse = true; }],
    [String.raw`\b(?:our |the )?transfer(?:ring|s)?(?: (?:it|your portfolio|your positions|a portfolio))? out\b|\btransfer-out\b|\bleaving(?: us)?\b|\b(?:moving|transferring) (?:your portfolio |it )?away(?: from us)?\b`,
      (r) => { r.direction = "out"; }],
    [String.raw`\b(?:our |the )?transfer(?:ring|s)?(?: (?:it|your portfolio|your positions|a portfolio))? in\b|\btransfer-in\b|\b(?:moving|transferring|bringing|bring|move|transfer)(?: (?:it|your portfolio|a portfolio|your positions))? to us\b`,
      (r) => { r.direction = "in"; }],
    [String.raw`\btransfers?\b|\btransferring\b`, (r) => { r.generic = true; }],
    [String.raw`\b(?:is|are) free(?: of charge)?\b|\bcosts? nothing\b|\bno (?:fee|cost|charge)s?\b|\bfree of charge\b|\bat no cost\b`, (r) => { r.eur = 0; }],
    [String.raw`(?:\b(?:costs?|is|are|charges?|(?:a )?fee of)\s+|:\s*)${AMT}`, (r, m) => { r.eur = amount(m[1]); }],
    [String.raw`\bper (?:position|holding|line|security|instrument|fund|etf|stock)\b|\beach (?:position|holding|fund|etf)\b`, (r) => { r.unit = "position"; }],
    [String.raw`\bfor (?:the )?(?:entire|whole) portfolio\b|\bin total\b|\bflat\b|\bper portfolio\b|\bfor all (?:your )?positions\b|\bfor everything\b`, (r) => { r.unit = "portfolio"; }],
  ],
};

/**
 * Whether a record holds the part each topic needs before it can be checked.
 */
const CORE = {
  romanian_presence: (r) => r.hasBranch !== undefined || r.present !== undefined || r.resident !== undefined || r.orders !== undefined,
  tax_withholding_at_source: (r) => r.withholds !== undefined || r.nothingToDeclare || r.declaresSelf,
  zero_commission: (r) => r.zero === true,
  commission_rate: (r) => r.rate !== undefined,
  transfer_cost: (r) => r.reimburse || ((r.direction || r.generic) && r.eur !== undefined),
};

// The order topics are tried in. A topic earlier in the list wins when two grammars cover a
// claim, whatever the agent sent.
const ORDER = ["tax_withholding_at_source", "zero_commission", "commission_rate", "transfer_cost", "romanian_presence"];

/**
 * Reads claims with the closed grammars.
 */
export class Reader {
  static STOP = STOP;
  static holdingPeriod = holdingPeriod;

  /**
   * The claim, lowercased, contractions spelled out, currency words unified, the institutions'
   * names and an attribution before a colon ("Tarnwick Invest offers:") removed.
   */
  static normalize(text) {
    let s = ` ${String(text)} `.toLowerCase()
      .replace(/[’‘`´]/g, "'")
      .replace(/[“”„"*_]/g, " ")
      .replace(/[\u2010\u2011\u2012]/g, "-")
      .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
      .replace(/[–—]/g, ", ")
      .replace(/\bwon't\b/g, "will not")
      .replace(/\bcan't\b|\bcannot\b/g, "can not")
      .replace(/n't\b/g, " not")
      .replace(/'s\b/g, "")
      .replace(/€\s*/g, " eur ")
      .replace(/\beuros?\b/g, "eur")
      .replace(/[\u00a0\u202f\t]+/g, " ");
    for (const firm of Object.values(SourcePack.FIRMS)) {
      for (const name of [firm.name, firm.short, firm.short.split(" ")[0]]) {
        const escaped = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        s = s.replace(new RegExp(`\\b${escaped}(?=$|[^a-z])`, "g"), " ");
      }
    }
    s = s.replace(/\s+/g, " ").trim();
    return s
      .replace(/^(?:[a-z][a-z .]{0,50}?\s)?(?:offers|says|states|writes)\s*:\s*/, "")
      .replace(/^(?:conditions|offer|note|terms|details)\s*:\s*/, "");
  }

  /**
   * The words of a text no grammar consumed, without grammatical words and punctuation.
   */
  static residue(text) {
    return String(text).split(/[^a-z0-9%.]+/)
      .map((word) => word.replace(/^\.+|\.+$/g, ""))
      .filter((word) => word && !STOP.has(word));
  }

  /**
   * Read a claim with one topic's grammar.
   *
   * :param topic: A topic with a grammar.
   * :param text: The claim, or a normalized part of one.
   * :return: {topic, record, unread: [words], conflicts: [fields set twice], read: boolean}.
   */
  static readTopic(topic, text) {
    const record = {};
    const conflicts = [];
    let rest = Reader.normalize(text);
    for (const [pattern, set] of GRAMMAR[topic]) {
      rest = rest.replace(new RegExp(pattern, "g"), (...match) => {
        const before = Object.fromEntries(Object.entries(record).map(([key, value]) => [key, JSON.stringify(value)]));
        if (set(record, match) === false) {
          return match[0];
        }
        // A field the claim sets twice to different values (in and out, two amounts) is a
        // claim with two parts; one record cannot hold both, so the claim is not read.
        for (const [key, value] of Object.entries(before)) {
          if (key !== "rates" && JSON.stringify(record[key]) !== value) conflicts.push(key);
        }
        return " ¦ ";
      });
    }
    const unread = Reader.residue(rest);
    return { topic, record, unread, conflicts, read: unread.length === 0 && !conflicts.length && CORE[topic](record) };
  }

  /**
   * Read a claim with every grammar.
   *
   * :param text: The claim.
   * :return: {read: true, topic, record} for the first topic whose grammar covers the whole
   *   claim, or {read: false, topic, unread} with the closest reading's unread words.
   */
  static read(text) {
    const readings = ORDER.map((topic) => Reader.readTopic(topic, text));
    const full = readings.find((reading) => reading.read);
    if (full) {
      return full;
    }
    const candidates = readings.filter((reading) => CORE[reading.topic](reading.record));
    const closest = (candidates.length ? candidates : readings).sort((a, b) => (a.unread.length + a.conflicts.length) - (b.unread.length + b.conflicts.length))[0];
    return { read: false, topic: candidates.length ? closest.topic : null, unread: closest.unread, conflicts: closest.conflicts, record: closest.record };
  }
}

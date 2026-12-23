// Romanian tax rules Crosscheck applies, kept as data: each rule says what it holds, from
// when, which act and article it comes from, how it was checked and where. Quotes are from
// the consolidated Fiscal Code (Law 227/2015) on the official Legislative Portal, except a
// rule that names its own address (the ASF and Ministry of Finance Norms). This is a
// demo aid, not tax advice.

/**
 * The rules, each with its legal source and check status.
 */
export class Rules {
  static SOURCE = "Codul fiscal (Legea 227/2015), consolidated text, legislatie.just.ro/Public/DetaliiDocument/171282";
  static URL = "https://legislatie.just.ro/Public/DetaliiDocument/171282";
  static CHECKED = "2026-12-17";

  /**
   * Status values: "V" checked on the primary text, "R" from a secondary source,
   * "N" not checked.
   */
  static LIST = [
    {
      id: "withholding-who",
      summary: "Tax on capital gains is withheld at source only by an intermediary that is resident in Romania, or a non-resident with a permanent establishment in Romania that has intermediary status, and that carries out the client's transactions. As this demo reads the rule, that is the intermediary the client's transactions are made through: authorised for the service and in a direct contract with the client, whether it executes the orders itself or passes them on for execution. A branch the client's transactions do not pass through does not qualify.",
      quote: "rezidenți fiscali români sau nerezidenți care au în România un sediu permanent ce are calitatea de intermediar, după caz, care efectuează transferurile/operațiunile prevăzute la art. 94 și 95",
      act: "Codul fiscal",
      article: "art. 96^1 alin. (1)",
      valid_from: "2023-01-01",
      status: "V",
    },
    {
      id: "intermediary-contract",
      summary: "For securities other than fund units, the duty to calculate the gain or loss lies with the fund manager or with the intermediary that is authorised to offer the service and has the direct contractual relationship with the investor (alin. (1)). Intermediaries calculate, withhold and pay the tax on gains from transactions in securities under Fiscal Code art. 97 (alin. (5)), and art. 9 alin. (7) says the rules set for transferable securities also apply to exchange-traded funds, which is what the demo relies on for an ETF portfolio. The demo reads \"carries out the client's transactions\" in art. 96^1 with these paragraphs: the article does not define the phrase, and its author found, in a web search on 23 December 2026, no official position on a bank that passes orders to a broker abroad for execution.",
      quote: "intermediarului care este autorizat să ofere serviciul și are relația contractuală directă cu investitorul contribuabil, pentru titlurile de valoare, altele decât titlurile de participare",
      act: "Norms on determining, withholding and paying the tax on capital gains (Instruction of ASF and the Ministry of Finance)",
      article: "art. 11 alin. (1) and (5) and art. 9 alin. (7) of Norms 1/6218/2023",
      valid_from: "2023",
      status: "V",
      checked: "2026-12-23",
      where: "the text published by ASF",
      caveat: "whether it was amended since was not checked",
      url: "https://asfromania.ro/uploads/articole/attachments/63ef77796a71d998419522.pdf",
      link: "open the text published by ASF",
    },
    {
      id: "withholding-rates",
      summary: "Through such an intermediary, each gain is taxed at source: 3% for securities held 365 days or more, 6% for less.",
      quote: "3% asupra fiecărui câștig din transferul titlurilor de valoare care au fost dobândite și înstrăinate într-o perioadă mai mare de 365 de zile inclusiv",
      act: "Codul fiscal, as amended by Law 239/2025, art. XII pt. 12",
      article: "art. 97 alin. (8^1)",
      valid_from: "2026-01-01",
      status: "V",
      values: { long_pct: 3, short_pct: 6, long_from_days: 365 },
    },
    {
      id: "intermediary-losses",
      summary: "Losses on transactions through such an intermediary are not offset or carried forward.",
      quote: "nu se reportează și nu se compensează, acestea reprezentând pierderi definitive ale contribuabilului",
      act: "Codul fiscal",
      article: "art. 97 alin. (8^5)",
      valid_from: "2023-01-01",
      status: "V",
    },
    {
      id: "self-declared",
      summary: "Without such an intermediary, the client declares the net annual gain and pays 16% through the annual tax return (Declarația unică).",
      quote: "prin aplicarea cotei de 16% asupra câștigului net anual impozabil",
      act: "Codul fiscal, as amended by Law 239/2025, art. XII pt. 16",
      article: "art. 123 alin. (1^2)",
      valid_from: "2026-01-01",
      status: "V",
      values: { rate_pct: 16 },
    },
    {
      id: "loss-carry-forward",
      summary: "In the self-declared regime, a net annual loss is recovered up to 70% of net gains in the next 5 years.",
      quote: "în limita a 70% din câștigurile nete anuale obținute în următorii 5 ani fiscali consecutivi",
      act: "Codul fiscal",
      article: "art. 119 alin. (2)",
      valid_from: "2024-01-01",
      status: "V",
    },
  ];

  /**
   * One rule by its id.
   *
   * :param id: The rule id.
   * :return: The rule.
   * :raises Error: When no rule has that id.
   */
  static get(id) {
    const rule = Rules.LIST.find((item) => item.id === id);
    if (!rule) {
      throw new Error(`No rule "${id}".`);
    }
    return rule;
  }

  /**
   * A rule as a piece of evidence.
   *
   * :param id: The rule id.
   * :return: {source, captured, quote, summary, url, link}; url is the consolidated act
   *     on the official Legislative Portal, which has no address for a single article, or
   *     the rule's own address when it is not an article of the Fiscal Code.
   */
  static evidence(id) {
    const rule = Rules.get(id);
    return {
      source: rule.url
        ? `${rule.act}, ${rule.article} (issued ${rule.valid_from}; checked on ${rule.where}, ${rule.checked}; ${rule.caveat})`
        : `${rule.act}, ${rule.article} (in force from ${rule.valid_from}; checked on the official text ${Rules.CHECKED})`,
      captured: rule.checked || Rules.CHECKED,
      quote: rule.quote,
      summary: rule.summary,
      url: rule.url || Rules.URL,
      link: rule.link || "open the official consolidated text",
    };
  }
}

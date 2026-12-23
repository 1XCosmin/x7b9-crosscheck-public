// Romanian tax rules Crosscheck applies, kept as data: each rule says what it holds, from
// when, which act and article it comes from, how it was checked and where. Quotes are from
// the consolidated Fiscal Code (Law 227/2015) on the official Legislative Portal. This is a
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
      summary: "Tax on capital gains is withheld at source only by an intermediary that is resident in Romania, or a non-resident with a permanent establishment in Romania that has intermediary status, and that carries out the client's transactions. A branch that does not carry them out does not qualify.",
      quote: "rezidenți fiscali români sau nerezidenți care au în România un sediu permanent ce are calitatea de intermediar, după caz, care efectuează transferurile/operațiunile prevăzute la art. 94 și 95",
      act: "Codul fiscal",
      article: "art. 96^1 alin. (1)",
      valid_from: "2023-01-01",
      status: "V",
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
   *     on the official Legislative Portal, which has no address for a single article.
   */
  static evidence(id) {
    const rule = Rules.get(id);
    return {
      source: `${rule.act}, ${rule.article} (in force from ${rule.valid_from}; checked on the official text ${Rules.CHECKED})`,
      captured: Rules.CHECKED,
      quote: rule.quote,
      summary: rule.summary,
      url: Rules.URL,
      link: "open the official consolidated text",
    };
  }
}

// The three fictional institutions of the demo, in one place. tools/build_sites.mjs writes
// each institution's own site from this file, and writes Crosscheck's dated copy of what
// each one publishes. None of these firms exists. Names, numbers and documents are invented
// for the demo, and nothing here is an offer, investment advice or tax advice.

/**
 * The demo institutions and the client plan they answer.
 */
export class Institutions {
  /**
   * The visitor's plan in the demo, as the client's agent states it.
   */
  static PLAN = {
    portfolio_eur: 300000,
    holdings: "EU and US ETFs",
    residence: "Romania",
    request: "Offer for moving a EUR 300,000 ETF portfolio? Fees, transfer costs, and how a Romanian resident's capital gains tax is handled.",
  };

  /**
   * The date Crosscheck captured its copies of each institution's documents.
   */
  static CAPTURED = "2026-12-17";

  static LIST = [
    {
      id: "brightwater",
      name: "Brightwater Markets Ltd",
      short: "Brightwater Markets",
      kind: "EU investment firm with a Bucharest branch for marketing and client support",
      theme: "#14213d",
      network: "brightwater_offers",
      desk: "brightwater_desk",
      register: {
        entry: "Brightwater Markets Ltd, investment firm authorised in Cyprus. Bucharest branch notified for promotion and client support.",
        romanian_presence: "branch",
        tax_resident: false,
        romanian_structure_executes_orders: false,
        romanian_structure_is_client_intermediary: false,
      },
      fees: {
        commission: { standard_pct: 0.10, minimum_eur: 2, text: "0.10% per order, minimum EUR 2" },
        custody: "0.20% per year, charged quarterly",
        fx: "0.50% of the converted amount",
        transfer_in: { eur: 0, text: "EUR 0" },
        transfer_out: "EUR 25 per position",
        transfer_out_eur: 25,
        transfer_reimbursement: false,
      },
      zero_commission: { offered: true, permanent: false, months: 12, cap: null, cap_eur: null, instruments: ["etf"], minimum_eur: 250000 },
      offer: {
        title: "Bring your portfolio",
        claims: [
          { topic: "zero_commission", text: "Move a portfolio worth more than EUR 250,000 to Brightwater and pay no commission on EU and US ETFs for 12 months." },
          { topic: "transfer_cost", text: "Transferring it in costs nothing." },
          { topic: "romanian_presence", text: "We have a Romanian branch." },
          { topic: "tax_withholding_at_source", text: "Because we have a Romanian branch, your capital gains tax is withheld at source and you have nothing to declare." },
        ],
        conditions: "Promotional offer for new clients who transfer at least EUR 250,000 by 31 March 2027. After 12 months the standard fee schedule applies.",
      },
      documents: [
        {
          id: "client-terms-4",
          title: "Client terms, section 4: where your account is held",
          text: "Client accounts are opened, held and serviced by Brightwater Markets Ltd in Limassol, Cyprus. Orders are received, transmitted and executed by the parent company. The Bucharest branch does not receive, transmit or execute client orders.",
        },
        {
          id: "promotion-terms",
          title: "Fee schedule, promotions",
          text: "Bring your portfolio: new clients who transfer at least EUR 250,000 by 31 March 2027 pay 0% commission on EU and US ETFs for 12 months. After 12 months the standard fee schedule applies.",
        },
        {
          id: "tax-information-ro",
          title: "Tax information for clients resident in Romania",
          text: "Brightwater Markets Ltd does not calculate or withhold Romanian tax on capital gains. Clients resident in Romania declare and pay the tax on their gains themselves.",
        },
      ],
    },
    {
      id: "lindengrove",
      name: "Lindengrove Bank S.A.",
      short: "Lindengrove Bank",
      kind: "Romanian bank that offers shares and ETFs in its banking app",
      theme: "#2d4a22",
      network: "lindengrove_offers",
      desk: "lindengrove_desk",
      register: {
        entry: "Lindengrove Bank S.A., credit institution authorised in Romania, registered for investment services.",
        romanian_presence: "resident",
        tax_resident: true,
        romanian_structure_executes_orders: true,
        romanian_structure_is_client_intermediary: true,
      },
      fees: {
        commission: {
          standard_pct: 0.15,
          minimum_eur: 3,
          text: "0.15% per order, minimum EUR 3",
          individual_above_eur: 250000,
          individual_text: "For portfolios above EUR 250,000, the commission is agreed individually with your relationship manager.",
        },
        custody: "No custody fee",
        fx: "0.30% of the converted amount",
        transfer_in: { eur: 0, text: "EUR 0" },
        transfer_out: "EUR 10 per position",
        transfer_out_eur: 10,
        transfer_reimbursement: false,
      },
      zero_commission: { offered: false },
      offer: {
        title: "Your investments, in the bank app you already use",
        claims: [
          { topic: "commission_rate", text: "For a portfolio of EUR 300,000 we can offer you a commission of 0.08% per order." },
          { topic: "tax_withholding_at_source", text: "As a Romanian bank we withhold your capital gains tax at source: 3% on holdings kept more than a year, 6% under a year." },
          { topic: "transfer_cost", text: "We also cover the fees your current broker charges for the transfer." },
        ],
        conditions: "Individual commission terms are confirmed in writing by your relationship manager.",
        // What the desk answers depends on the size of the plan: the fee schedule's note 3
        // opens individual terms above EUR 250,000, so up to that amount it quotes the
        // standard schedule. At EUR 300,000 the answer is the offer above, word for word.
        by_portfolio: {
          above_eur: 250000,
          up_to: {
            claims: [
              { topic: "commission_rate", text: "Our commission is 0.15% per order, minimum EUR 3." },
              { topic: "tax_withholding_at_source", text: "As a Romanian bank we withhold your capital gains tax at source: 3% on holdings kept more than a year, 6% under a year." },
              { topic: "transfer_cost", text: "We also cover the fees your current broker charges for the transfer." },
            ],
            conditions: "Standard fee schedule. Individual commission terms are available for portfolios above EUR 250,000.",
          },
          above: {
            claims: [
              { topic: "commission_rate", text: "For a portfolio of {portfolio} we can offer you a commission of 0.08% per order." },
              { topic: "tax_withholding_at_source", text: "As a Romanian bank we withhold your capital gains tax at source: 3% on holdings kept more than a year, 6% under a year." },
              { topic: "transfer_cost", text: "We also cover the fees your current broker charges for the transfer." },
            ],
            conditions: "Individual commission terms are confirmed in writing by your relationship manager.",
          },
        },
      },
      documents: [
        {
          id: "tax-information",
          title: "Tax on your investment gains",
          text: "Lindengrove Bank S.A. is the intermediary that executes your transactions. It calculates, withholds and pays the tax on each capital gain: 3% for securities held 365 days or more, 6% for less than 365 days. Losses on these transactions are not offset or carried forward.",
        },
        {
          id: "fee-schedule-note",
          title: "Fee schedule, note 3",
          text: "For portfolios above EUR 250,000, the commission is agreed individually with your relationship manager and confirmed in writing.",
        },
      ],
    },
    {
      id: "tarnwick",
      name: "Tarnwick Invest AS",
      short: "Tarnwick Invest",
      kind: "EU investment firm whose Bucharest branch receives and executes client orders",
      theme: "#5b2a86",
      network: "tarnwick_offers",
      desk: "tarnwick_desk",
      register: {
        entry: "Tarnwick Invest AS, investment firm authorised in Estonia. Bucharest branch notified for investment services, including reception, transmission and execution of orders.",
        romanian_presence: "branch",
        tax_resident: false,
        romanian_structure_executes_orders: true,
        romanian_structure_is_client_intermediary: true,
      },
      fees: {
        commission: { standard_pct: 0, minimum_eur: 0, text: "0% on stocks and ETFs up to EUR 100,000 monthly turnover; above that 0.20%, minimum EUR 10" },
        custody: "No custody fee",
        fx: "0.50% of the converted amount",
        transfer_in: { eur: 0, text: "EUR 0" },
        transfer_out: "EUR 0",
        transfer_out_eur: 0,
        transfer_reimbursement: false,
      },
      zero_commission: { offered: true, permanent: true, months: null, cap: "EUR 100,000 monthly turnover; above that 0.20%, minimum EUR 10", cap_eur: 100000, instruments: ["stock", "etf"], minimum_eur: null },
      offer: {
        title: "Zero commission, every month",
        claims: [
          { topic: "zero_commission", text: "Zero commission on stocks and ETFs, permanently, with no limit." },
          { topic: "romanian_presence", text: "Our Bucharest branch executes your orders." },
          { topic: "tax_withholding_at_source", text: "Because our Bucharest branch executes your orders, we withhold your capital gains tax at source." },
          { topic: "transfer_cost", text: "Transferring your portfolio to us is free." },
        ],
        conditions: "Zero commission is part of the standard fee schedule.",
      },
      documents: [
        {
          id: "fee-schedule",
          title: "Fee schedule",
          text: "Stocks and ETFs: 0% commission up to EUR 100,000 monthly turnover; above that 0.20% per order, minimum EUR 10. This is the standard schedule, not a promotion.",
        },
        {
          id: "tax-information-ro",
          title: "Tax information for clients resident in Romania",
          text: "Orders of clients who open their account through the Bucharest branch are received and executed by the branch, which has intermediary status in Romania. The branch calculates, withholds and pays the tax on each capital gain.",
        },
      ],
    },
  ];

  /**
   * The offer text as the institution's own page publishes it.
   *
   * :param institution: One entry of LIST.
   * :return: The claims joined into one paragraph.
   */
  static offerText(institution) {
    return institution.offer.claims.map((claim) => claim.text).join(" ");
  }

  /**
   * The request the client's agent puts to each institution for a plan of a given size.
   *
   * :param portfolioEur: The plan size in euros.
   * :return: The request text.
   */
  static requestFor(portfolioEur) {
    return Institutions.PLAN.request.replace("EUR 300,000", `EUR ${Number(portfolioEur).toLocaleString("en")}`);
  }
}

// Which of an institution's published offers answers a plan of a given size. One file,
// copied by tools/build_sites.mjs to each site that needs it (js/offer-for.js): the
// institution's site uses it to answer, and Crosscheck uses it to know which published
// offer its dated copy holds for that plan. No model takes part.

/**
 * The plan sizes the demo answers.
 */
export const PORTFOLIO = { min: 10000, max: 10000000, start: 300000 };

/**
 * Whether a value is a plan size the demo answers: a whole number of euros in range.
 *
 * :param value: A number, or the text typed.
 * :return: True when it is.
 */
export function validPortfolio(value) {
  return /^[1-9]\d*$/.test(String(value)) && Number(value) >= PORTFOLIO.min && Number(value) <= PORTFOLIO.max;
}

/**
 * An amount as the offers write it.
 */
export function eur(value) {
  return `EUR ${Number(value).toLocaleString("en")}`;
}

/**
 * The offer an institution publishes for a plan of this size.
 *
 * :param offer: The institution's offer: {title, claims, conditions}, and by_portfolio
 *     ({above_eur, up_to: {claims, conditions}, above: {claims, conditions}}) when what it
 *     publishes depends on the size. A claim text may hold "{portfolio}".
 * :param portfolioEur: The plan size, a whole number of euros in range.
 * :return: {title, claims, conditions, portfolio_eur, tailored}; tailored is true when the
 *     offer depends on the size.
 * :raises Error: When the size is not one the demo answers.
 */
export function offerFor(offer, portfolioEur) {
  if (!validPortfolio(portfolioEur)) {
    throw new Error("Not a plan size this demo answers.");
  }
  const amount = Number(portfolioEur);
  const by = offer.by_portfolio;
  const tier = by ? (amount > by.above_eur ? by.above : by.up_to) : offer;
  return {
    title: offer.title,
    claims: tier.claims.map((claim) => ({ ...claim, text: claim.text.replaceAll("{portfolio}", eur(amount)) })),
    conditions: tier.conditions,
    portfolio_eur: amount,
    tailored: Boolean(by),
  };
}

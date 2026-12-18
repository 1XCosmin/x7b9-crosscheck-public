// Fills the institution's page from its data module, the same data its agent reads.
import { DATA } from "./institution-data.js";

/**
 * Renders a fictional institution's published facts into its page.
 */
class InstitutionPage {
  /**
   * Fill each section of the page.
   */
  static render() {
    document.querySelector("#kind").textContent = DATA.kind;
    document.querySelector("#register").textContent = DATA.register.entry;
    const offer = document.querySelector("#offer");
    offer.append(InstitutionPage.paragraph(DATA.offer.text), InstitutionPage.paragraph(`Conditions: ${DATA.offer.conditions}`));
    const fees = document.querySelector("#fees");
    for (const [label, value] of Object.entries(DATA.fees)) {
      const term = document.createElement("dt");
      term.textContent = label.replaceAll("_", " ");
      const detail = document.createElement("dd");
      detail.textContent = value;
      fees.append(term, detail);
    }
    const documents = document.querySelector("#documents");
    for (const item of DATA.documents) {
      const article = document.createElement("article");
      article.id = item.id;
      const heading = document.createElement("h3");
      heading.textContent = item.title;
      article.append(heading, InstitutionPage.paragraph(item.text));
      documents.append(article);
    }
  }

  /**
   * Make one paragraph of plain text.
   *
   * :param text: The paragraph's text.
   * :return: The paragraph element.
   */
  static paragraph(text) {
    const element = document.createElement("p");
    element.textContent = text;
    return element;
  }
}

InstitutionPage.render();

/** The dashboard card, loaded on every page so dashboards can use it. */
import { languageFor, loadLanguage, translate } from "./localize.ts";
import "./card/asustor-nas-card.ts";

interface CustomCard {
  type: string;
  readonly name: string;
  readonly description: string;
  preview?: boolean;
  documentationURL?: string;
}

/** The user's language, as Home Assistant marks it on the page. */
function pageLanguage(): string {
  return languageFor(document.documentElement.lang);
}

const cards: CustomCard[] = ((window as { customCards?: CustomCard[] }).customCards ??= []);
if (!cards.some((card) => card.type === "asustor-nas-card")) {
  // Home Assistant's card picker reads these when it opens, so they follow
  // the user's language once it has loaded.
  cards.push({
    type: "asustor-nas-card",
    get name() {
      return translate(pageLanguage(), "card.name");
    },
    get description() {
      return translate(pageLanguage(), "card.description");
    },
    preview: true,
    documentationURL: "https://github.com/kedube/ha-asustor-nas#dashboard-card",
  });
  void loadLanguage(pageLanguage());
}

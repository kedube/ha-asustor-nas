/**
 * The panel's and card's own words. Entity names and states come from the
 * integration's translations through Home Assistant; these are the rest.
 *
 * English, in translations/en.json, is built in. Every other language is a
 * file beside it, named with Home Assistant's code for the language ("de",
 * "pt-BR"), and is loaded the first time someone uses that language. To add
 * a language, translate en.json into such a file and list it in LOADERS.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";
import { formatNumber } from "./format.ts";
import type { FrontendLocaleData, HomeAssistant } from "./ha.ts";
import { formatMessage, type Values } from "./message.ts";
import en from "./translations/en.json" with { type: "json" };

export type StringKey = keyof typeof en;
type Strings = Partial<Record<StringKey, string>>;

// Each language builds into a file of its own, so a browser only fetches the
// one it shows.
const LOADERS: Record<string, () => Promise<{ default: Strings }>> = {
  cs: () => import("./translations/cs.json", { with: { type: "json" } }),
  da: () => import("./translations/da.json", { with: { type: "json" } }),
  de: () => import("./translations/de.json", { with: { type: "json" } }),
  es: () => import("./translations/es.json", { with: { type: "json" } }),
  fi: () => import("./translations/fi.json", { with: { type: "json" } }),
  fr: () => import("./translations/fr.json", { with: { type: "json" } }),
  hu: () => import("./translations/hu.json", { with: { type: "json" } }),
  it: () => import("./translations/it.json", { with: { type: "json" } }),
  nb: () => import("./translations/nb.json", { with: { type: "json" } }),
  nl: () => import("./translations/nl.json", { with: { type: "json" } }),
  pl: () => import("./translations/pl.json", { with: { type: "json" } }),
  pt: () => import("./translations/pt.json", { with: { type: "json" } }),
  "pt-BR": () => import("./translations/pt-BR.json", { with: { type: "json" } }),
  ro: () => import("./translations/ro.json", { with: { type: "json" } }),
  ru: () => import("./translations/ru.json", { with: { type: "json" } }),
  sv: () => import("./translations/sv.json", { with: { type: "json" } }),
  uk: () => import("./translations/uk.json", { with: { type: "json" } }),
  "zh-Hans": () => import("./translations/zh-Hans.json", { with: { type: "json" } }),
  "zh-Hant": () => import("./translations/zh-Hant.json", { with: { type: "json" } }),
};

/** Languages the panel and card speak, by Home Assistant's codes. */
export const LANGUAGES: readonly string[] = ["en", ...Object.keys(LOADERS)];

const loaded = new Map<string, Strings>([["en", en]]);
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

/**
 * The language the panel shows for a Home Assistant language: the language
 * itself, else its base language ("de-CH" shows "de"), else English.
 */
export function languageFor(code: string | undefined): string {
  if (!code) return "en";
  const [base, ...rest] = code.split("-");
  const candidates = [code];
  if (base === "zh") {
    candidates.push(rest.some((part) => /^(hant|tw|hk|mo)$/i.test(part)) ? "zh-Hant" : "zh-Hans");
  }
  if (base === "no" || base === "nn") candidates.push("nb");
  candidates.push(base);
  return candidates.find((candidate) => LANGUAGES.includes(candidate)) ?? "en";
}

function languageOf(hass: HomeAssistant | undefined): string {
  return languageFor(hass?.locale?.language ?? hass?.language);
}

/**
 * Loads a language's words. Resolves once they are here, or once loading
 * failed, in which case English stands in.
 */
export function loadLanguage(code: string): Promise<void> {
  if (loaded.has(code)) return Promise.resolve();
  let pending = loading.get(code);
  if (!pending) {
    const load = Object.hasOwn(LOADERS, code) ? LOADERS[code] : undefined;
    pending = (load ? load() : Promise.resolve({ default: {} }))
      .then(
        (module) => {
          loaded.set(code, module.default);
        },
        (err: unknown) => {
          console.warn(`Asustor NAS: could not load the "${code}" translation`, err);
          loaded.set(code, {});
        },
      )
      .finally(() => {
        loading.delete(code);
        for (const listener of listeners) listener();
      });
    loading.set(code, pending);
  }
  return pending;
}

const pluralRules = new Map<string, Intl.PluralRules>();

function pluralForm(code: string, count: number): string {
  let rules = pluralRules.get(code);
  if (!rules) {
    // Home Assistant's "pt" is the Portuguese of Portugal; Intl's is Brazil's.
    rules = new Intl.PluralRules(code === "pt" ? "pt-PT" : code);
    pluralRules.set(code, rules);
  }
  return rules.select(count);
}

/**
 * A string in a language, by Home Assistant's code, with its values filled
 * in. Numbers given as values are shown in the user's number format.
 */
export function translate(
  code: string,
  key: StringKey,
  values: Values = {},
  locale?: FrontendLocaleData,
): string {
  const text = loaded.get(code)?.[key] ?? en[key] ?? key;
  return formatMessage(text, values, {
    plural: (count) => pluralForm(code, count),
    number: (value) => (locale ? formatNumber(value, locale) : String(value)),
  });
}

/** A string in the user's language, English until that language has loaded. */
export function localize(hass: HomeAssistant | undefined, key: StringKey, values: Values = {}): string {
  return translate(languageOf(hass), key, values, hass?.locale);
}

/** A list in the user's language: "system, drives and volumes". */
export function formatList(hass: HomeAssistant | undefined, items: string[]): string {
  return new Intl.ListFormat(languageOf(hass), { style: "long", type: "conjunction" }).format(items);
}

/**
 * Keeps an element in its user's language. Its render asks `ready()` first
 * and shows nothing until the words are here, so it never flashes English;
 * the element renders again when they arrive.
 */
export class LanguageController implements ReactiveController {
  private readonly host: ReactiveControllerHost & { hass?: HomeAssistant };
  private readonly refresh = (): void => this.host.requestUpdate();

  constructor(host: ReactiveControllerHost & { hass?: HomeAssistant }) {
    this.host = host;
    host.addController(this);
  }

  hostConnected(): void {
    listeners.add(this.refresh);
  }

  hostDisconnected(): void {
    listeners.delete(this.refresh);
  }

  /** Whether the words for the user's language are here; if not, they are on their way. */
  ready(): boolean {
    const code = languageOf(this.host.hass);
    if (loaded.has(code)) return true;
    void loadLanguage(code);
    return false;
  }
}

/** Whether the panel has a string for this key, for keys built at run time. */
export function hasString(key: string): key is StringKey {
  return Object.hasOwn(en, key);
}

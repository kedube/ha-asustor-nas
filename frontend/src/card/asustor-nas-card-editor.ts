import { LitElement, html, nothing } from "lit";
import { fireEvent, type HomeAssistant } from "../ha.ts";
import { LanguageController, localize, type StringKey } from "../localize.ts";
import type { CardConfig } from "./asustor-nas-card.ts";

const SCHEMA = [
  {
    name: "device_id",
    selector: { device: { filter: { integration: "asustor", manufacturer: "ASUSTOR" } } },
  },
  { name: "name", selector: { text: {} } },
  {
    name: "",
    type: "grid",
    schema: [
      { name: "show_drives", selector: { boolean: {} } },
      { name: "show_resources", selector: { boolean: {} } },
      { name: "show_volumes", selector: { boolean: {} } },
      { name: "show_network", selector: { boolean: {} } },
    ],
  },
];

const LABELS: Record<string, StringKey> = {
  device_id: "card.device",
  name: "card.title",
  show_drives: "card.show_drives",
  show_resources: "card.show_resources",
  show_volumes: "card.show_volumes",
  show_network: "card.show_network",
};

interface Window {
  loadCardHelpers?: () => Promise<{
    createCardElement(config: object): HTMLElement & { constructor: { getConfigElement?: () => Promise<unknown> } };
  }>;
}

/** The card's settings in the dashboard editor, with Home Assistant's form. */
export class AsustorNasCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
    _ready: { state: true },
  };

  declare hass: HomeAssistant;
  declare _config: CardConfig;
  declare _ready: boolean;

  private readonly language = new LanguageController(this);

  constructor() {
    super();
    this._ready = Boolean(customElements.get("ha-form"));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this._ready) void this.loadForm();
  }

  /** Home Assistant loads its form on demand; borrow a built-in card's editor. */
  private async loadForm(): Promise<void> {
    try {
      const helpers = await (window as Window).loadCardHelpers?.();
      const card = await helpers?.createCardElement({ type: "entities", entities: [] });
      await card?.constructor.getConfigElement?.();
    } catch {
      // Fall through: the form shows if it is defined later.
    }
    await customElements.whenDefined("ha-form");
    this._ready = true;
  }

  setConfig(config: CardConfig): void {
    this._config = config;
  }

  protected override render() {
    if (!this.hass || !this._config || !this._ready || !this.language.ready()) return nothing;
    const data = {
      show_drives: true,
      show_resources: true,
      show_volumes: true,
      show_network: true,
      ...this._config,
    };
    return html`<ha-form
      .hass=${this.hass}
      .data=${data}
      .schema=${SCHEMA}
      .computeLabel=${(field: { name: string }) =>
        LABELS[field.name] ? localize(this.hass, LABELS[field.name]) : ""}
      @value-changed=${(event: CustomEvent<{ value: CardConfig }>) => {
        const config = { ...event.detail.value };
        for (const key of Object.keys(config) as (keyof CardConfig)[]) {
          // Leave defaults out of the saved card, to keep its YAML short.
          if (config[key] === true || config[key] === "" || config[key] === undefined) {
            delete config[key];
          }
        }
        fireEvent(this, "config-changed", { config: { ...config, type: this._config.type } });
      }}
    ></ha-form>`;
  }
}

if (!customElements.get("asustor-nas-card-editor")) {
  customElements.define("asustor-nas-card-editor", AsustorNasCardEditor);
}

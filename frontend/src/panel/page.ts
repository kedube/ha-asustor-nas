import { LitElement, css, type CSSResultGroup, type PropertyValues } from "lit";
import { navigate, showMoreInfo, showToast, statesChanged, type HomeAssistant } from "../ha.ts";
import type { HistoryStore } from "../history.ts";
import { localize, type StringKey } from "../localize.ts";
import { allEntityIds, type Nas } from "../nas.ts";
import { ringStyles, shared, tokens } from "../styles.ts";
import { confirmAction, type ConfirmOptions } from "../components/confirm.ts";

/** What every page of the panel is given, and the helpers they share. */
export class PanelPage extends LitElement {
  static override properties = {
    hass: { attribute: false },
    nas: { attribute: false },
    history: { attribute: false },
    version: { type: Number },
    narrow: { type: Boolean, reflect: true },
    base: {},
    sub: {},
  };

  declare hass: HomeAssistant;
  declare nas: Nas;
  declare history: HistoryStore;
  /** Changes when the recorder's readings arrive. */
  declare version: number;
  declare narrow: boolean;
  /** Address of this NAS in the panel: "/asustor/<entry id>". */
  declare base: string;
  /** The rest of the address: a drive, or a part of the system page. */
  declare sub: string | undefined;

  private watched: string[] = [];

  constructor() {
    super();
    this.narrow = false;
    this.base = "";
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("nas")) this.watched = allEntityIds(this.nas);
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      const previous = changed.get("hass") as HomeAssistant | undefined;
      return statesChanged(previous, this.hass, this.watched);
    }
    return true;
  }

  protected t(key: StringKey, values?: Record<string, string | number>): string {
    return localize(this.hass, key, values);
  }

  /** Address of a page of this NAS. */
  protected href(page: string): string {
    return `${this.base}/${page}`;
  }

  protected go(page: string): void {
    navigate(this.href(page));
  }

  protected moreInfo(entityId: string | undefined): void {
    if (entityId) showMoreInfo(this, entityId);
  }

  /** Call an entity's action, and say so if it fails. */
  protected async call(
    domain: string,
    service: string,
    entityId: string,
    data: Record<string, unknown> = {},
  ): Promise<boolean> {
    try {
      await this.hass.callService(domain, service, data, { entity_id: entityId });
      return true;
    } catch (err) {
      const message = (err as { message?: string })?.message ?? String(err);
      showToast(this, this.t("action.failed", { error: message }));
      return false;
    }
  }

  protected confirm(options: Omit<ConfirmOptions, "cancel">): Promise<boolean> {
    return confirmAction(this, { cancel: this.t("action.cancel"), ...options });
  }

  static override styles: CSSResultGroup = [
    tokens,
    shared,
    ringStyles,
    css`
      :host {
        display: block;
      }
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--nas-gap);
      }
      .two {
        display: grid;
        gap: var(--nas-gap);
        grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
        align-items: start;
      }
      :host([narrow]) .two {
        grid-template-columns: 1fr;
      }
    `,
  ];
}

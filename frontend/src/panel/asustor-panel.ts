import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  mdiApps,
  mdiBackupRestore,
  mdiHarddisk,
  mdiLan,
  mdiMenu,
  mdiNas,
  mdiOpenInNew,
  mdiServer,
  mdiViewDashboardOutline,
} from "@mdi/js";
import {
  navigate,
  statesChanged,
  toggleMenu,
  type HomeAssistant,
  type PanelInfo,
  type Route,
  type Unsubscribe,
} from "../ha.ts";
import { HistoryStore } from "../history.ts";
import { LanguageController, localize, type StringKey } from "../localize.ts";
import { allEntityIds, diskLevel, nasLevel, sortDisks, type Level, type Nas } from "../nas.ts";
import { shared, tokens } from "../styles.ts";
import { icon } from "../components/parts.ts";
import { levelText, nasName } from "../views.ts";
import "./page-overview.ts";
import "./page-storage.ts";
import "./page-drive.ts";
import "./page-network.ts";
import "./page-system.ts";
import "./page-apps.ts";
import "./page-backup.ts";

interface NavItem {
  page: string;
  label: string;
  /** For the tabs on a phone, where there is less room. */
  short?: string;
  icon?: string;
  level?: Level;
  count?: number;
  children?: NavItem[];
}

const PAGES = ["overview", "storage", "network", "system", "apps", "backup"] as const;
const SYSTEM_PAGES = ["about", "hardware", "power"] as const;

/** The sidebar panel: an ADM-style window for each NAS. */
export class AsustorPanel extends LitElement {
  static override properties = {
    hass: { attribute: false },
    narrow: { type: Boolean, reflect: true },
    route: { attribute: false },
    panel: { attribute: false },
    _list: { state: true },
  };

  declare hass: HomeAssistant;
  declare narrow: boolean;
  declare route: Route | undefined;
  declare panel: PanelInfo | undefined;
  declare _list: Nas[] | undefined;

  private unsubscribe?: Promise<Unsubscribe>;
  // Bumped when the recorder's readings arrive, so the pages redraw.
  private historyVersion = 0;
  private readonly history = new HistoryStore(() => {
    this.historyVersion += 1;
    this.requestUpdate();
  });
  private watched: string[] = [];
  private readonly language = new LanguageController(this);

  constructor() {
    super();
    this.narrow = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hass) this.subscribe();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = undefined;
    unsubscribe?.then((stop) => stop()).catch(() => undefined);
  }

  private subscribe(): void {
    if (this.unsubscribe || !this.hass) return;
    this.unsubscribe = this.hass.connection.subscribeMessage<{ nas: Nas[] }>(
      (message) => {
        // A NAS's options can leave it out of the panel; the card still shows it.
        this._list = message.nas.filter((nas) => nas.panel !== false);
      },
      { type: "asustor/subscribe" },
    );
    this.unsubscribe.catch(() => {
      this.unsubscribe = undefined;
      this._list = [];
    });
  }

  private get urlPath(): string {
    return this.panel?.url_path ?? "asustor";
  }

  /** [entry id, page, sub-page] from the address. */
  private get location(): [string | undefined, string, string | undefined] {
    const parts = (this.route?.path ?? "").split("/").filter(Boolean);
    return [parts[0], parts[1] ?? "overview", parts[2] ? decodeURIComponent(parts[2]) : undefined];
  }

  private get nas(): Nas | undefined {
    const [entryId] = this.location;
    return this._list?.find((nas) => nas.entry_id === entryId);
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      const previous = changed.get("hass") as HomeAssistant | undefined;
      return statesChanged(previous, this.hass, this.watched);
    }
    return true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("hass")) {
      this.subscribe();
      this.history.update(this.hass);
    }
    if (changed.has("_list") || changed.has("route")) {
      const nas = this.nas;
      this.watched = nas ? allEntityIds(nas) : [];
      const [entryId] = this.location;
      const first = this._list?.[0];
      if (first && (!entryId || !nas)) {
        // No NAS in the address, or one that is gone: show the first.
        navigate(`/${this.urlPath}/${first.entry_id}/overview`, true);
      }
    }
  }

  private nav(nas: Nas): NavItem[] {
    const t = (key: StringKey) => localize(this.hass, key);
    const updates = nas.apps.filter((app) => app.update_available).length;
    return [
      { page: "overview", label: t("nav.overview"), icon: mdiViewDashboardOutline },
      {
        page: "storage",
        label: t("nav.storage"),
        icon: mdiHarddisk,
        children: [
          { page: "storage", label: t("nav.volumes") },
          ...sortDisks(nas.disks).map((disk) => ({
            page: `storage/${encodeURIComponent(disk.key)}`,
            label: disk.bay,
            level: diskLevel(disk),
          })),
        ],
      },
      { page: "network", label: t("nav.network"), icon: mdiLan },
      {
        page: "system",
        label: t("nav.system"),
        icon: mdiServer,
        children: SYSTEM_PAGES.map((page) => ({
          page: `system/${page}`,
          label: t(`nav.${page}`),
        })),
      },
      { page: "apps", label: t("nav.apps"), icon: mdiApps, count: updates || undefined },
      { page: "backup", label: t("nav.backup"), short: t("nav.backup_short"), icon: mdiBackupRestore },
    ];
  }

  private onClick(event: MouseEvent): void {
    // Follow links inside the panel without reloading Home Assistant.
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event
      .composedPath()
      .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
    if (!anchor || anchor.target || !anchor.href) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(`/${this.urlPath}/`)) return;
    event.preventDefault();
    navigate(url.pathname);
  }

  protected override render() {
    if (!this.language.ready()) return nothing;
    const list = this._list;
    const nas = this.nas;
    const title = localize(this.hass, "panel.title");
    return html`
      <header class="toolbar">
        ${this.narrow
          ? html`<button
              class="icon-btn"
              aria-label=${localize(this.hass, "panel.menu")}
              @click=${() => toggleMenu(this)}
            >
              ${icon(mdiMenu)}
            </button>`
          : nothing}
        <div class="title">${title}</div>
        ${list && list.length > 1 ? this.picker(list, nas) : nothing}
        <div class="spacer"></div>
        ${nas ? this.status(nas) : nothing}
        ${nas && this.hass.user?.is_admin !== false
          ? html`<a
              class="toolbar-btn"
              href=${nas.configuration_url}
              target="_blank"
              rel="noreferrer"
              title=${localize(this.hass, "panel.open_adm")}
            >
              ${icon(mdiOpenInNew)}
              ${this.narrow ? nothing : html`<span>${localize(this.hass, "panel.open_adm")}</span>`}
            </a>`
          : nothing}
      </header>
      ${this.body(list, nas)}
    `;
  }

  private picker(list: Nas[], current: Nas | undefined): TemplateResult {
    const [, page] = this.location;
    return html`<select
      class="picker"
      aria-label=${localize(this.hass, "panel.nas")}
      @change=${(event: Event) => {
        const entryId = (event.target as HTMLSelectElement).value;
        navigate(`/${this.urlPath}/${entryId}/${page}`);
      }}
    >
      ${list.map(
        (nas) => html`<option value=${nas.entry_id} ?selected=${nas === current}>
          ${nasName(this.hass, nas)}
        </option>`,
      )}
    </select>`;
  }

  private status(nas: Nas): TemplateResult {
    const level = nasLevel(nas);
    const text = nas.online ? levelText(this.hass, level) : localize(this.hass, "level.offline");
    return html`<span class="status" data-level=${nas.online ? level : "error"} title=${text}>
      <span class="dot"></span><span class=${this.narrow ? "hidden-text" : ""}>${text}</span>
    </span>`;
  }

  private body(list: Nas[] | undefined, nas: Nas | undefined): TemplateResult {
    if (!list) {
      return html`<div class="message">${localize(this.hass, "panel.loading")}</div>`;
    }
    if (!list.length) {
      return html`<div class="message">
        ${icon(mdiNas)}
        <p>${localize(this.hass, "panel.none")}</p>
        <p class="muted">${localize(this.hass, "panel.none_hint")}</p>
      </div>`;
    }
    if (!nas) return html``;
    const [, page, sub] = this.location;
    const base = `/${this.urlPath}/${nas.entry_id}`;
    const items = this.nav(nas);
    return html`
      <div class="body" @click=${this.onClick}>
        ${this.narrow ? this.tabs(items, base, page, sub) : this.sidebar(items, nas, base, page, sub)}
        <main class="content">
          <div class="content-inner">${this.page(nas, base, page, sub)}</div>
        </main>
      </div>
    `;
  }

  private current(page: string, sub: string | undefined): string {
    if (page === "system") return `system/${sub ?? "about"}`;
    return sub ? `${page}/${encodeURIComponent(sub)}` : page;
  }

  private sidebar(
    items: NavItem[],
    nas: Nas,
    base: string,
    page: string,
    sub: string | undefined,
  ): TemplateResult {
    const current = this.current(page, sub);
    return html`<nav class="nav" aria-label=${nasName(this.hass, nas)}>
      <div class="nav-head">
        <div class="nav-name ellipsis">${nasName(this.hass, nas)}</div>
        <div class="nav-model muted ellipsis">
          ${[nas.system.model, nas.system.adm_version && `ADM ${nas.system.adm_version}`]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <ul>
        ${items.map((item) => {
          const active = item.page === page;
          return html`<li>
            <a
              class="nav-item ${active ? "active" : ""}"
              href="${base}/${item.page === "system" ? "system/about" : item.page}"
              aria-current=${active && !item.children ? "page" : "false"}
            >
              ${icon(item.icon ?? "")}
              <span class="label">${item.label}</span>
              ${item.count ? html`<span class="count">${item.count}</span>` : nothing}
            </a>
            ${active && item.children
              ? html`<ul class="children">
                  ${item.children.map(
                    (child) => html`<li>
                      <a
                        class="nav-child ${child.page === current ? "active" : ""}"
                        href="${base}/${child.page}"
                        aria-current=${child.page === current ? "page" : "false"}
                      >
                        ${child.level
                          ? html`<span class="led" data-level=${child.level}></span>`
                          : nothing}
                        <span class="label ellipsis">${child.label}</span>
                      </a>
                    </li>`,
                  )}
                </ul>`
              : nothing}
          </li>`;
        })}
      </ul>
    </nav>`;
  }

  private tabs(items: NavItem[], base: string, page: string, sub: string | undefined): TemplateResult {
    const active = items.find((item) => item.page === page);
    const current = this.current(page, sub);
    return html`<nav class="tabs-wrap">
      <div class="tabs" role="tablist">
        ${items.map(
          (item) => html`<a
            class="tab ${item.page === page ? "active" : ""}"
            role="tab"
            aria-selected=${item.page === page ? "true" : "false"}
            href="${base}/${item.page === "system" ? "system/about" : item.page}"
            title=${item.label}
          >
            <span class="tab-icon">
              ${icon(item.icon ?? "")}
              ${item.count ? html`<span class="count">${item.count}</span>` : nothing}
            </span>
            <span class="tab-label">${item.short ?? item.label}</span>
          </a>`,
        )}
      </div>
      ${active?.children
        ? html`<div class="subtabs">
            ${active.children.map(
              (child) => html`<a
                class="subtab ${child.page === current ? "active" : ""}"
                href="${base}/${child.page}"
              >
                ${child.level ? html`<span class="led" data-level=${child.level}></span>` : nothing}
                ${child.label}
              </a>`,
            )}
          </div>`
        : nothing}
    </nav>`;
  }

  private page(nas: Nas, base: string, page: string, sub: string | undefined): TemplateResult {
    let name = PAGES.includes(page as (typeof PAGES)[number]) ? page : "overview";
    let rest = sub;
    if (page === "storage" && sub) name = "drive";
    if (page === "system") {
      rest = SYSTEM_PAGES.includes(sub as (typeof SYSTEM_PAGES)[number]) ? sub : "about";
    }
    const tag = unsafeStatic(`asustor-page-${name}`);
    return staticHtml`<${tag}
      .hass=${this.hass}
      .nas=${nas}
      .history=${this.history}
      .version=${this.historyVersion}
      .narrow=${this.narrow}
      .base=${base}
      .sub=${rest}
    ></${tag}>`;
  }

  static override styles = [
    tokens,
    shared,
    css`
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--primary-background-color);
        overflow: hidden;
      }
      .toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        height: var(--header-height, 56px);
        padding: 0 12px 0 16px;
        box-sizing: border-box;
        flex: none;
        background: var(--app-header-background-color, var(--primary-color));
        color: var(--app-header-text-color, #fff);
        border-bottom: var(--app-header-border-bottom, none);
      }
      :host([narrow]) .toolbar {
        padding-inline-start: 4px;
      }
      .title {
        font-size: 20px;
        font-weight: 400;
        white-space: nowrap;
      }
      .spacer {
        flex: 1;
      }
      .picker {
        margin-inline-start: 12px;
        height: 32px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 14px;
        max-width: 40vw;
      }
      .picker option {
        color: var(--primary-text-color);
        background: var(--card-background-color, #fff);
      }
      .status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
        padding: 0 8px;
        white-space: nowrap;
      }
      .hidden-text {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .status .dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--level-color);
        box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 25%, transparent);
      }
      .toolbar-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 12px;
        border-radius: 18px;
        color: inherit;
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        --icon-size: 18px;
      }
      .toolbar-btn:hover {
        background: color-mix(in srgb, currentColor 12%, transparent);
      }
      .body {
        flex: 1;
        display: flex;
        min-height: 0;
      }
      :host([narrow]) .body {
        flex-direction: column;
      }
      .nav {
        width: 248px;
        flex: none;
        overflow-y: auto;
        padding: 12px 8px 24px;
        box-sizing: border-box;
        border-inline-end: 1px solid var(--divider-color);
        background: var(--sidebar-background-color, var(--card-background-color));
      }
      .nav-head {
        padding: 8px 12px 16px;
      }
      .nav-name {
        font-size: 16px;
        font-weight: 500;
      }
      .nav-model {
        font-size: 13px;
        margin-top: 2px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .nav-item {
        display: flex;
        align-items: center;
        gap: 16px;
        height: 44px;
        padding: 0 12px;
        border-radius: 22px;
        color: var(--sidebar-text-color, var(--primary-text-color));
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        --icon-size: 22px;
      }
      .nav-item asustor-icon {
        color: var(--sidebar-icon-color, var(--secondary-text-color));
      }
      .nav-item:hover {
        background: var(--nas-subtle);
      }
      .nav-item.active {
        color: var(--sidebar-selected-text-color, var(--primary-color));
        background: color-mix(in srgb, var(--sidebar-selected-icon-color, var(--primary-color)) 12%, transparent);
      }
      .nav-item.active asustor-icon {
        color: var(--sidebar-selected-icon-color, var(--primary-color));
      }
      .nav-item .label {
        flex: 1;
      }
      .count {
        min-width: 20px;
        height: 20px;
        padding: 0 6px;
        box-sizing: border-box;
        border-radius: 10px;
        font-size: 12px;
        line-height: 20px;
        text-align: center;
        background: var(--accent-color, var(--primary-color));
        color: var(--text-accent-color, var(--text-primary-color, #fff));
      }
      .children {
        margin: 4px 0 8px;
      }
      .nav-child {
        display: flex;
        align-items: center;
        gap: 10px;
        height: 36px;
        padding: 0 12px 0 50px;
        border-radius: 18px;
        color: var(--secondary-text-color);
        text-decoration: none;
        font-size: 14px;
        position: relative;
      }
      .nav-child:hover {
        background: var(--nas-subtle);
        color: var(--primary-text-color);
      }
      .nav-child.active {
        color: var(--primary-color);
        font-weight: 500;
        background: color-mix(in srgb, var(--primary-color) 8%, transparent);
      }
      .led {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .content {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
      }
      .content-inner {
        max-width: 1440px;
        margin: 0 auto;
        padding: 24px;
        box-sizing: border-box;
      }
      :host([narrow]) .content-inner {
        padding: 12px 12px 24px;
      }
      .tabs-wrap {
        flex: none;
        background: var(--card-background-color);
        border-bottom: 1px solid var(--divider-color);
      }
      /* Every page has a tab, and spare room is shared out equally. When the
         names do not all fit, the grid grows every tab equally until its
         name fits, so a short name stays whole and only the longest are
         cut short. */
      .tabs {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, auto);
      }
      .tab {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-width: 0;
        padding: 8px 2px 6px;
        color: var(--secondary-text-color);
        text-decoration: none;
        font-size: 12px;
        border-bottom: 2px solid transparent;
        --icon-size: 20px;
      }
      .tab-icon {
        position: relative;
        display: inline-flex;
      }
      .tab-icon .count {
        position: absolute;
        top: -6px;
        inset-inline-start: 14px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 8px;
        font-size: 10px;
        line-height: 16px;
      }
      .tab-label {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tab.active {
        color: var(--primary-color);
        border-bottom-color: var(--primary-color);
      }
      .subtabs {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 8px 12px;
        border-top: 1px solid var(--divider-color);
        scrollbar-width: none;
      }
      .subtab {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 16px;
        border: 1px solid var(--divider-color);
        color: var(--primary-text-color);
        text-decoration: none;
        font-size: 13px;
        white-space: nowrap;
      }
      .subtab.active {
        border-color: var(--primary-color);
        color: var(--primary-color);
        background: color-mix(in srgb, var(--primary-color) 10%, transparent);
      }
      .message {
        margin: auto;
        padding: 48px 24px;
        text-align: center;
        color: var(--primary-text-color);
        --icon-size: 48px;
      }
      .message asustor-icon {
        color: var(--secondary-text-color);
      }
    `,
  ];
}

if (!customElements.get("asustor-panel")) {
  customElements.define("asustor-panel", AsustorPanel);
}

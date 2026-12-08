import { css, html, nothing, type TemplateResult } from "lit";
import { mdiInformationOutline, mdiMagnify } from "@mdi/js";
import { formatPercent } from "../format.ts";
import { entityState, hasValue, sortByName, type App } from "../nas.ts";
import { badge, icon } from "../components/parts.ts";
import { PanelPage } from "./page.ts";

const INSTALLING = new Set(["queue", "downloading", "installing"]);

/** Installed App Central apps: start, stop and update them. */
export class AppsPage extends PanelPage {
  static override properties = { ...PanelPage.properties, _filter: { state: true } };

  declare _filter: string;

  constructor() {
    super();
    this._filter = "";
  }

  protected override render() {
    const apps = this.nas.apps;
    const updates = apps.filter((app) => app.update_available).length;
    const filter = this._filter.trim().toLowerCase();
    // App switches start off in Home Assistant; say once how to turn them on.
    const withoutControl = apps.some((app) => app.entities.app && !this.hass.states[app.entities.app]);
    const shown = sortByName(apps)
      .filter((app) => !filter || app.name.toLowerCase().includes(filter) || app.package.includes(filter))
      .sort((a, b) => Number(b.update_available) - Number(a.update_available));
    return html`<div class="page">
      <div class="top">
        <div>
          <div class="count">${this.t("apps.installed", { count: apps.length })}</div>
          ${updates ? html`<div class="muted">${this.t("apps.updates", { count: updates })}</div>` : nothing}
        </div>
        <label class="search">
          ${icon(mdiMagnify)}
          <input
            type="search"
            placeholder=${this.t("apps.filter")}
            aria-label=${this.t("apps.filter")}
            .value=${this._filter}
            @input=${(event: InputEvent) => {
              this._filter = (event.target as HTMLInputElement).value;
            }}
          />
        </label>
      </div>
      ${withoutControl
        ? html`<p class="hint">${icon(mdiInformationOutline)}<span>${this.t("apps.control_hint")}</span></p>`
        : nothing}
      <section class="card list">
        ${shown.length
          ? shown.map((app) => this.app(app))
          : html`<div class="empty">${this.t(apps.length ? "apps.no_match" : "apps.none")}</div>`}
      </section>
    </div>`;
  }

  private app(app: App): TemplateResult {
    const e = app.entities;
    const switchState = entityState(this.hass, e.app);
    const updateState = entityState(this.hass, e.app_update);
    const running = hasValue(switchState) ? switchState.state === "on" : app.enabled;
    const installing = INSTALLING.has(app.status ?? "") || updateState?.attributes.in_progress === true;
    const progress = app.progress ?? updateState?.attributes.update_percentage;
    return html`<div class="app">
      <span class="avatar" style="--hue: ${hue(app.name)}" aria-hidden="true">${initials(app.name)}</span>
      <div class="main">
        <div class="name">${app.name}</div>
        <div class="muted small ${app.update_available && app.latest_version ? "versions" : ""}">
          ${app.update_available && app.latest_version
            ? html`<span>${app.installed_version} →</span> <b>${app.latest_version}</b>`
            : app.installed_version
              ? this.t("apps.version", { version: app.installed_version })
              : app.package}
        </div>
      </div>
      <span class="action">
        ${installing
          ? badge(
              "busy",
              this.t("apps.installing", {
                progress: progress == null ? "" : formatPercent(progress, this.hass.locale),
              }),
            )
          : app.update_available && e.app_update && this.hass.states[e.app_update]
            ? html`<button class="btn filled small-btn" @click=${() => this.moreInfo(e.app_update)}>
                ${this.t("apps.update")}
              </button>`
            : nothing}
      </span>
      <span class="state ${running ? "on" : ""}">
        ${running == null ? "" : this.t(running ? "apps.enabled" : "apps.disabled")}
      </span>
      ${this.toggle(app, running)}
    </div>`;
  }

  private toggle(app: App, running: boolean | null): TemplateResult | typeof nothing {
    const id = app.entities.app;
    if (!id) return html`<span></span>`;
    const state = this.hass.states[id];
    if (!state) {
      // The switch entity is off: a grayed-out switch that opens its settings.
      const text = this.t("apps.control_off", { app: app.name });
      return html`<button class="switch ghost ${running ? "on" : ""}" title=${text} aria-label=${text} @click=${() => this.moreInfo(id)}>
        <span class="knob"></span>
      </button>`;
    }
    const on = running === true;
    return html`<button
      class="switch ${on ? "on" : ""}"
      role="switch"
      aria-checked=${on ? "true" : "false"}
      aria-label=${this.t("apps.toggle", { app: app.name })}
      ?disabled=${state.state === "unavailable"}
      @click=${() => this.call("switch", on ? "turn_off" : "turn_on", id)}
    >
      <span class="knob"></span>
    </button>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      .top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;
      }
      .count {
        font-size: 18px;
      }
      .search {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border-radius: 20px;
        border: var(--nas-border);
        background: var(--nas-surface);
        color: var(--secondary-text-color);
        min-width: min(280px, 100%);
        box-sizing: border-box;
        --icon-size: 20px;
      }
      .search input {
        border: none;
        outline: none;
        background: none;
        color: var(--primary-text-color);
        font: inherit;
        font-size: 14px;
        flex: 1;
        min-width: 0;
      }
      .hint {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin: 0;
        color: var(--secondary-text-color);
        font-size: 13px;
        line-height: 18px;
        --icon-size: 18px;
      }
      .hint asustor-icon {
        flex: none;
        color: var(--nas-info);
      }
      .list {
        padding: 4px 16px;
      }
      /* Avatar, name, update, state and switch, in columns. The state takes
         the room its word needs, which some languages need more of. */
      .app {
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr) auto minmax(64px, max-content) 40px;
        align-items: center;
        gap: 14px;
        padding: 12px 0;
      }
      :host([narrow]) .app {
        grid-template-columns: 36px minmax(0, 1fr) auto 40px;
        gap: 12px;
      }
      .app + .app {
        border-top: 1px solid var(--nas-border-color);
      }
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: color-mix(in srgb, hsl(var(--hue) 45% 50%) 16%, transparent);
        color: color-mix(in srgb, hsl(var(--hue) 50% 45%) 75%, var(--primary-text-color));
        font-size: 15px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
      :host([narrow]) .avatar {
        width: 36px;
        height: 36px;
        font-size: 14px;
      }
      .main {
        min-width: 0;
      }
      .name {
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .small {
        font-size: 13px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* An update's two versions: the new one moves under the old one when
         the row has no room for both, rather than being cut short. */
      .versions {
        white-space: normal;
      }
      .versions > * {
        white-space: nowrap;
      }
      .small-btn {
        height: 32px;
        padding: 0 14px;
        font-size: 13px;
      }
      .state {
        font-size: 13px;
        color: var(--secondary-text-color);
        text-align: end;
        white-space: nowrap;
      }
      .state.on {
        color: var(--nas-ok);
      }
      :host([narrow]) .state {
        display: none;
      }
      /* Home Assistant's switch: a thin track under a round knob. */
      .switch {
        position: relative;
        width: 36px;
        height: 20px;
        border: none;
        padding: 0;
        background: none;
        cursor: pointer;
        justify-self: end;
      }
      .switch::before {
        content: "";
        position: absolute;
        inset: 3px 2px;
        border-radius: 7px;
        background: var(--switch-unchecked-track-color, #000);
        opacity: 0.38;
        transition: background 0.2s ease, opacity 0.2s ease;
      }
      .switch .knob {
        position: absolute;
        top: 0;
        left: 0;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: var(--switch-unchecked-button-color, #fafafa);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
        transition: transform 0.2s ease, background 0.2s ease;
      }
      .switch.on::before {
        background: var(--switch-checked-track-color, var(--primary-color));
        opacity: 0.54;
      }
      .switch.on .knob {
        transform: translateX(16px);
        background: var(--switch-checked-button-color, var(--primary-color));
      }
      .switch[disabled] {
        opacity: 0.5;
        cursor: default;
      }
      /* No switch entity: the switch's outline only. */
      .switch.ghost::before {
        background: none;
        border: 1px dashed var(--secondary-text-color);
        opacity: 0.6;
      }
      .switch.ghost .knob {
        background: var(--nas-surface);
        border: 1px dashed var(--secondary-text-color);
        box-shadow: none;
        box-sizing: border-box;
        opacity: 0.8;
      }
    `,
  ];
}

/** "Docker Engine" -> "DE", "Netdata" -> "N". */
function initials(name: string): string {
  const words = name.split(/[\s_-]+/).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/** A color for an app's avatar that stays the same for its name. */
function hue(name: string): number {
  let value = 0;
  for (const char of name) value = (value * 31 + char.charCodeAt(0)) % 360;
  return value;
}

if (!customElements.get("asustor-page-apps")) {
  customElements.define("asustor-page-apps", AppsPage);
}

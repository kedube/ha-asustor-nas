import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { mdiAlert, mdiChevronRight, mdiNas } from "@mdi/js";
import {
  navigate,
  showMoreInfo,
  statesChanged,
  type HomeAssistant,
  type Unsubscribe,
} from "../ha.ts";
import { HOUR, HistoryStore } from "../history.ts";
import { formatDuration, formatGigabytes, formatNumber, formatPercent, formatTime } from "../format.ts";
import { LanguageController, localize, type StringKey } from "../localize.ts";
import {
  allEntityIds,
  nasForDevice,
  nasIssues,
  nasLevel,
  numericState,
  uptimeSeconds,
  type Nas,
} from "../nas.ts";
import { shared, tokens } from "../styles.ts";
import { bar, icon, levelBadge, usageLevel } from "../components/parts.ts";
import "../components/chassis.ts";
import "../components/chart.ts";
import { bayViews, chassisDisplay, chassisLabels, issueText, ledView, mainTemperature, metricValue, nasName } from "../views.ts";
import "./asustor-nas-card-editor.ts";

export interface CardConfig {
  type: string;
  device_id?: string;
  name?: string;
  show_drives?: boolean;
  show_resources?: boolean;
  show_volumes?: boolean;
  show_network?: boolean;
}

/** Path of the sidebar panel, as the integration registers it. */
const PANEL_PATH = "/asustor";

/** A reading in the card's load row, with its last hour drawn under it. */
interface CardMetric {
  label: string;
  entityId: string | undefined;
  raw: number | null;
  unit: string;
  color: string;
  min?: number;
  max?: number;
  minSpan?: number;
}

/** A dashboard card: the NAS at a glance, with its drive bays. */
export class AsustorNasCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
    _list: { state: true },
    _version: { state: true },
  };

  declare hass: HomeAssistant;
  declare _config: CardConfig;
  declare _list: Nas[] | undefined;
  declare _version: number;

  private unsubscribe?: Promise<Unsubscribe>;
  private watched: string[] = [];
  private readonly history = new HistoryStore(() => {
    this._version += 1;
  });
  private readonly language = new LanguageController(this);

  constructor() {
    super();
    this._version = 0;
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("asustor-nas-card-editor");
  }

  static getStubConfig(hass: HomeAssistant): Omit<CardConfig, "type"> {
    const device = Object.values(hass.devices).find(
      (item) => !item.via_device_id && item.identifiers.some(([domain]) => domain === "asustor"),
    );
    return device ? { device_id: device.id } : {};
  }

  setConfig(config: CardConfig): void {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    this._config = config;
  }

  getCardSize(): number {
    return 7;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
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
    if (this.unsubscribe || !this.hass || !this.isConnected) return;
    this.unsubscribe = this.hass.connection.subscribeMessage<{ nas: Nas[] }>(
      (message) => {
        this._list = message.nas;
      },
      { type: "asustor/subscribe" },
    );
    this.unsubscribe.catch(() => {
      this._list = [];
    });
  }

  private get nas(): Nas | undefined {
    return this._list ? nasForDevice(this._list, this.hass, this._config?.device_id) : undefined;
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      return statesChanged(changed.get("hass") as HomeAssistant | undefined, this.hass, this.watched);
    }
    return true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("hass")) {
      this.subscribe();
      this.history.update(this.hass);
    }
    if (changed.has("_list") || changed.has("_config")) {
      const nas = this.nas;
      this.watched = nas ? allEntityIds(nas) : [];
    }
  }

  private t(key: StringKey, values?: Record<string, string | number>): string {
    return localize(this.hass, key, values);
  }

  private show(option: keyof CardConfig): boolean {
    return this._config?.[option] !== false;
  }

  /** Whether selecting the card opens the panel: for admins, if it lists the NAS. */
  private panelOpens(nas: Nas): boolean {
    return this.hass.user?.is_admin === true && nas.panel !== false;
  }

  /** The panel's page where it opens, else the entity's own dialog. */
  private open(page: string, entityId?: string): void {
    const nas = this.nas;
    if (nas && this.panelOpens(nas)) {
      navigate(`${PANEL_PATH}/${nas.entry_id}/${page}`);
    } else if (entityId) {
      showMoreInfo(this, entityId);
    }
  }

  protected override render() {
    if (!this._config || !this.hass || !this.language.ready()) return nothing;
    const nas = this.nas;
    if (!nas) {
      return html`<ha-card>
        <div class="message">${this.t(this._list ? "card.no_nas" : "card.loading")}</div>
      </ha-card>`;
    }
    this.history.request(
      this.hass,
      [nas.entities.cpu_usage, nas.entities.memory_usage, mainTemperature(nas).entityId],
      HOUR,
    );
    const level = nasLevel(nas);
    const uptime = uptimeSeconds(nas.system.boot_time);
    const panel = this.panelOpens(nas);
    return html`<ha-card>
      <div class="content">
        <div
          class="header ${panel ? "clickable" : ""}"
          role=${panel ? "link" : nothing}
          tabindex=${panel ? "0" : nothing}
          title=${panel ? this.t("card.open_panel") : nothing}
          @click=${() => this.open("overview")}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === "Enter") this.open("overview");
          }}
        >
          <span class="icon-tile">${icon(mdiNas)}</span>
          <div class="titles">
            <div class="name">${this._config.name || nasName(this.hass, nas)}</div>
            <div class="muted sub">
              ${[
                nas.system.model,
                nas.system.adm_version && `ADM ${nas.system.adm_version}`,
                // The duration stays together if the uptime has to wrap.
                uptime === undefined
                  ? undefined
                  : this.t("nas.uptime", { time: formatDuration(uptime, this.hass.locale).replaceAll(" ", " ") }),
              ]
                .filter(Boolean)
                .map((part, index, parts) => html`${index ? " " : nothing}<span>${part}${index < parts.length - 1 ? " ·" : nothing}</span>`)}
            </div>
          </div>
          ${levelBadge(this.hass, nas.online ? level : "error")}
        </div>
        ${this.show("show_drives")
          ? html`<asustor-chassis
              compact
              .bays=${bayViews(this.hass, nas)}
              .leds=${ledView(nas)}
              .labels=${chassisLabels(this.hass)}
              .model=${nas.system.model ?? ""}
              .display=${chassisDisplay(nas)}
              @bay-click=${(event: CustomEvent<{ key: string }>) => {
                const disk = nas.disks.find((item) => item.key === event.detail.key);
                this.open(`storage/${encodeURIComponent(event.detail.key)}`, disk?.entities.disk_status);
              }}
            ></asustor-chassis>`
          : nothing}
        ${this.show("show_resources") ? this.resources(nas) : nothing}
        ${this.show("show_volumes") ? this.volumes(nas) : nothing}
        ${this.show("show_network") ? this.network(nas) : nothing}
        ${this.issues(nas)}
      </div>
    </ha-card>`;
  }

  private resources(nas: Nas): TemplateResult {
    const e = nas.entities;
    const temperature = mainTemperature(nas);
    const item = (metric: CardMetric) => {
      const value = metricValue(this.hass, metric.entityId, metric.raw, metric.unit);
      return html`<button class="metric" @click=${() => metric.entityId && showMoreInfo(this, metric.entityId)}>
        <span class="muted label">${metric.label}</span>
        <span><span class="value num">${value.value}</span><span class="unit">${value.unit}</span></span>
        ${metric.entityId
          ? html`<asustor-chart
              .series=${[{ points: this.history.points(metric.entityId, HOUR), color: metric.color }]}
              .span=${HOUR}
              .min=${metric.min}
              .max=${metric.max}
              .minSpan=${metric.minSpan}
              .height=${28}
              .label=${metric.label}
              .formatValue=${(v: number) =>
                `${formatNumber(v, this.hass.locale, { maximumFractionDigits: 1 })} ${value.unit}`.trim()}
              .formatTime=${(time: number) => formatTime(time, this.hass)}
            ></asustor-chart>`
          : nothing}
      </button>`;
    };
    const percent = { unit: "%", color: "var(--nas-rx)", min: 0, max: 100 };
    return html`<div class="metrics">
      ${item({ ...percent, label: this.t("metric.cpu"), entityId: e.cpu_usage, raw: nas.resources.cpu_usage })}
      ${item({
        ...percent,
        label: this.t("metric.memory"),
        entityId: e.memory_usage,
        raw: nas.resources.memory_used_percent,
      })}
      ${temperature.entityId || temperature.raw != null
        ? item({
            label: this.t("metric.temperature"),
            entityId: temperature.entityId,
            raw: temperature.raw,
            unit: "°C",
            color: temperature.color,
            minSpan: 10,
          })
        : nothing}
    </div>`;
  }

  private volumes(nas: Nas): TemplateResult | typeof nothing {
    if (!nas.volumes.length) return nothing;
    return html`<div class="volumes">
      ${nas.volumes.map((volume) => {
        const percent = numericState(this.hass, volume.entities.volume_used_percent) ?? volume.used_percent;
        const free = formatGigabytes(volume.free_gb, this.hass.locale);
        return html`<button
          class="volume"
          @click=${() => this.open("storage", volume.entities.volume_used_percent)}
        >
          <div class="volume-line">
            <span class="volume-name">${volume.name}</span>
            <span class="muted num">
              ${[
                percent == null ? undefined : formatPercent(percent, this.hass.locale),
                free ? `${free} ${this.t("storage.free").toLowerCase()}` : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          ${bar(percent, volume.name, usageLevel(percent))}
        </button>`;
      })}
    </div>`;
  }

  private network(nas: Nas): TemplateResult | typeof nothing {
    const port = nas.interfaces.find((item) => item.link_up) ?? nas.interfaces[0];
    if (!port) return nothing;
    const rx = metricValue(this.hass, port.entities.network_download, port.rx_rate, "B/s");
    const tx = metricValue(this.hass, port.entities.network_upload, port.tx_rate, "B/s");
    return html`<button class="network" @click=${() => this.open("network", port.entities.network_download)}>
      <span class="muted">${port.name}</span>
      <span class="rate"><span class="rx">↓</span> <span class="num">${rx.value}</span> <span class="unit">${rx.unit}</span></span>
      <span class="rate"><span class="tx">↑</span> <span class="num">${tx.value}</span> <span class="unit">${tx.unit}</span></span>
    </button>`;
  }

  private issues(nas: Nas): TemplateResult | typeof nothing {
    const issues = nasIssues(nas).filter((issue) => issue.level !== "info");
    if (!issues.length) return nothing;
    const first = issues[0];
    // Without the panel, the issue opens the entity it is about, if any.
    const opens = this.panelOpens(nas) || Boolean(first.entity);
    return html`<button
      class="issue"
      data-level=${first.level}
      @click=${() => this.open(first.page, first.entity)}
    >
      ${icon(mdiAlert)}
      <span class="grow">${issueText(this.hass, first)}</span>
      ${issues.length > 1
        ? html`<span class="muted more">${this.t("card.more_issues", { count: issues.length - 1 })}</span>`
        : nothing}
      ${opens ? icon(mdiChevronRight) : nothing}
    </button>`;
  }

  static override styles = [
    tokens,
    shared,
    css`
      ha-card {
        height: 100%;
        overflow: hidden;
      }
      .content {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
      }
      .message {
        padding: 16px;
        color: var(--secondary-text-color);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        border-radius: 10px;
      }
      .header.clickable {
        cursor: pointer;
      }
      .titles {
        flex: 1;
        min-width: 0;
      }
      .name {
        font-size: 16px;
        font-weight: 500;
        line-height: 22px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* Model, ADM version and uptime. A part that does not fit moves to the
         next line whole, so a long language does not cut the uptime short;
         only a part too long for a line of its own wraps. */
      .sub {
        font-size: 12px;
      }
      .sub span {
        display: inline-block;
        max-width: 100%;
        overflow-wrap: anywhere;
      }
      button.metric,
      button.volume,
      button.network,
      button.issue {
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        padding: 0;
        text-align: start;
        cursor: pointer;
      }
      .metrics {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
        gap: 12px;
      }
      .metric {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .metric .label {
        font-size: 12px;
      }
      .value {
        font-size: 20px;
        line-height: 26px;
      }
      .unit {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin-inline-start: 2px;
      }
      .volumes {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .volume {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .volume-line {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 13px;
      }
      .volume-name {
        font-weight: 500;
      }
      .network {
        display: flex;
        align-items: baseline;
        gap: 16px;
        font-size: 13px;
        flex-wrap: wrap;
      }
      .rate .num {
        font-size: 15px;
      }
      .rx {
        color: var(--nas-rx);
        font-weight: 500;
      }
      .tx {
        color: var(--nas-tx);
        font-weight: 500;
      }
      .issue {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 12px;
        border-radius: 10px;
        font-size: 13px;
        background: color-mix(in srgb, var(--level-color) 12%, transparent);
        --icon-size: 18px;
      }
      .issue > asustor-icon:first-child {
        color: var(--level-color);
      }
      .grow {
        flex: 1;
      }
      .more {
        white-space: nowrap;
      }
    `,
  ];
}

if (!customElements.get("asustor-nas-card")) {
  customElements.define("asustor-nas-card", AsustorNasCard);
}

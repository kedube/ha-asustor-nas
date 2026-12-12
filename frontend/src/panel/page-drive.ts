import { css, html, nothing, type TemplateResult } from "lit";
import {
  mdiAlert,
  mdiAlertCircle,
  mdiCheckCircle,
  mdiChevronLeft,
  mdiChevronRight,
  mdiExpansionCardVariant,
  mdiHarddisk,
  mdiHeartPulse,
  mdiInformationOutline,
  mdiSpeedometer,
  mdiThermometer,
  mdiTune,
} from "@mdi/js";
import { navigate } from "../ha.ts";
import { DAY, summary } from "../history.ts";
import { formatGigabytes, formatNumber, formatPercent, formatTime } from "../format.ts";
import type { StringKey } from "../localize.ts";
import { badDiskState, diskLevel, entityState, hasValue, isM2, nvmeWarnings, type Disk } from "../nas.ts";
import { fact, icon, levelBadge, ring } from "../components/parts.ts";
import "../components/chart.ts";
import "../components/chassis.ts";
import { bayViews, chassisDisplay, chassisLabels, entityText, ledView, temperatureText } from "../views.ts";
import { PanelPage } from "./page.ts";

/** Everything about one drive: health, temperature, wear and identity. */
export class DrivePage extends PanelPage {
  private get disk(): Disk | undefined {
    return this.nas.disks.find((disk) => disk.key === this.sub);
  }

  protected override render() {
    const disk = this.disk;
    const back = html`<a class="back" href=${this.href("storage")}>
      ${icon(mdiChevronLeft)}${this.t("drive.back")}
    </a>`;
    if (!disk) {
      return html`<div class="page">${back}<div class="card empty">${this.t("drive.not_found")}</div></div>`;
    }
    this.history.request(this.hass, [disk.entities.disk_temperature], DAY);
    const level = diskLevel(disk);
    const device = disk.device_id ? this.hass.devices[disk.device_id] : undefined;
    // "Samsung · Samsung SSD 990 PRO": the maker once is enough.
    const maker =
      device?.manufacturer && !disk.model?.toLowerCase().startsWith(device.manufacturer.toLowerCase())
        ? device.manufacturer
        : undefined;
    return html`<div class="page">
      ${back}
      <section class="card head">
        <div class="head-main">
          <span class="icon-tile big-tile">${icon(isM2(disk) ? mdiExpansionCardVariant : mdiHarddisk)}</span>
          <div class="titles">
            <div class="title-row">
              <h2>${disk.bay}</h2>
              ${levelBadge(this.hass, level)}
            </div>
            <div class="muted">
              ${[maker, disk.model, formatGigabytes(disk.size_gb, this.hass.locale)].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>
        <asustor-chassis
          compact
          .bays=${bayViews(this.hass, this.nas)}
          .leds=${ledView(this.nas)}
          .labels=${chassisLabels(this.hass)}
          .model=${this.nas.system.model ?? ""}
          .display=${chassisDisplay(this.nas)}
          .selected=${disk.key}
          @bay-click=${(event: CustomEvent<{ key: string }>) =>
            this.go(`storage/${encodeURIComponent(event.detail.key)}`)}
        ></asustor-chassis>
      </section>
      <div class="columns">
        <div class="stack">${this.health(disk)} ${this.temperature(disk)}</div>
        <div class="stack">${this.endurance(disk)} ${this.info(disk)} ${this.entities(disk)}</div>
      </div>
    </div>`;
  }

  private yesNo(value: boolean | null | undefined): string | undefined {
    if (value == null) return undefined;
    return this.t(value ? "drive.yes" : "drive.no");
  }

  /** One sentence on how the drive is, and what to do about it. */
  private verdict(disk: Disk): TemplateResult {
    const level = diskLevel(disk);
    let text: string;
    if (badDiskState(disk.status)) {
      text = this.t("drive.summary.bad", { state: entityText(this.hass, disk.entities.disk_status, disk.status) });
    } else if (disk.problem && disk.smart_ok === false) {
      text = this.t("drive.summary.smart", {
        state: entityText(this.hass, disk.entities.disk_smart_status, disk.smart_status),
      });
    } else if (disk.problem) {
      text = this.t("drive.summary.problem");
    } else if (level === "ok") {
      text = this.t("drive.summary.ok");
    } else {
      return html``;
    }
    const path = level === "error" ? mdiAlertCircle : level === "warning" ? mdiAlert : mdiCheckCircle;
    return html`<p class="verdict" data-level=${level}>${icon(path)}<span>${text}</span></p>`;
  }

  private health(disk: Disk): TemplateResult {
    const e = disk.entities;
    const warnings = nvmeWarnings(disk.critical_warning);
    const error = disk.error && disk.error.trim().toLowerCase() !== "none" ? disk.error : null;
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiHeartPulse)}</span>
        <h3>${this.t("drive.health")}</h3>
      </div>
      ${this.verdict(disk)}
      <dl class="facts">
        ${fact(this.t("drive.status"), this.stateLink(e.disk_status, disk.status))}
        ${fact(this.t("drive.smart"), this.stateLink(e.disk_smart_status, disk.smart_status))}
        ${fact(this.t("drive.bad_blocks"), this.yesNo(disk.bad_blocks))}
        ${fact(this.t("drive.error"), error ?? (disk.error == null ? undefined : this.t("drive.none")))}
        ${disk.critical_warning == null
          ? nothing
          : fact(
              this.t("drive.nvme"),
              warnings.length
                ? html`${warnings.map(
                    (flag) => html`<div class="warn">${this.t(`drive.nvme.${flag}` as StringKey)}</div>`,
                  )}`
                : this.t("drive.none"),
            )}
      </dl>
    </section>`;
  }

  private stateLink(entityId: string | undefined, fallback: string | null | undefined): TemplateResult | string {
    const text = entityText(this.hass, entityId, fallback);
    if (!entityId || !this.hass.states[entityId]) return text;
    return html`<button class="state-link" @click=${() => this.moreInfo(entityId)}>${text}</button>`;
  }

  private temperature(disk: Disk): TemplateResult {
    const id = disk.entities.disk_temperature;
    const state = entityState(this.hass, id);
    const unit: string = state?.attributes.unit_of_measurement ?? "°C";
    const points = this.history.points(id, DAY);
    const stats = summary(points);
    const format = (value: number) =>
      `${formatNumber(value, this.hass.locale, { maximumFractionDigits: 1 })} ${unit}`;
    const current = temperatureText(this.hass, id, disk.temperature);
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiThermometer)}</span>
        <h3>${this.t("drive.temperature")}</h3>
        <span class="big num">${current ?? "—"}</span>
      </div>
      ${id
        ? html`<asustor-chart
            variant="detail"
            .series=${[{ points, color: "var(--nas-series-1)", label: this.t("drive.temperature") }]}
            .span=${DAY}
            .minSpan=${10}
            .label=${this.t("drive.temperature")}
            .formatValue=${format}
            .formatTime=${(time: number) => formatTime(time, this.hass)}
          ></asustor-chart>`
        : nothing}
      ${stats
        ? html`<div class="muted small">
            ${this.t("drive.temperature_range", { min: format(stats.min), max: format(stats.max) })}
          </div>`
        : nothing}
    </section>`;
  }

  private endurance(disk: Disk): TemplateResult | typeof nothing {
    const e = disk.entities;
    const life = entityState(this.hass, e.disk_life_left);
    const lifeValue = hasValue(life) ? Number(life.state) : disk.life_left;
    if (lifeValue == null && disk.written_gb == null) return nothing;
    const level = lifeValue == null ? "unknown" : lifeValue <= 10 ? "warning" : "ok";
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiSpeedometer)}</span>
        <h3>${this.t("drive.endurance")}</h3>
      </div>
      <div class="endurance">
        ${lifeValue == null
          ? nothing
          : ring(
              lifeValue,
              this.t("drive.life_left"),
              formatPercent(lifeValue, this.hass.locale),
              level,
            )}
        <dl class="facts">
          ${fact(
            this.t("drive.life_left"),
            lifeValue == null
              ? undefined
              : this.stateLink(e.disk_life_left, formatPercent(lifeValue, this.hass.locale)),
          )}
          ${fact(
            this.t("drive.written"),
            disk.written_gb == null && !e.disk_written
              ? undefined
              : this.stateLink(e.disk_written, formatGigabytes(disk.written_gb, this.hass.locale)),
          )}
        </dl>
      </div>
    </section>`;
  }

  private info(disk: Disk): TemplateResult {
    const device = disk.device_id ? this.hass.devices[disk.device_id] : undefined;
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiInformationOutline)}</span>
        <h3>${this.t("drive.info")}</h3>
      </div>
      <dl class="facts">
        ${fact(this.t("drive.model"), disk.model)}
        ${fact(this.t("drive.manufacturer"), device?.manufacturer)}
        ${fact(this.t("drive.serial"), disk.serial ? html`<span class="mono">${disk.serial}</span>` : undefined)}
        ${fact(this.t("drive.firmware"), disk.firmware)}
        ${fact(this.t("drive.type"), disk.kind ?? (isM2(disk) ? "M.2" : undefined))}
        ${fact(this.t("drive.capacity"), formatGigabytes(disk.size_gb, this.hass.locale))}
        ${fact(this.t("drive.bay"), disk.bay)}
      </dl>
      ${disk.device_id && this.hass.user?.is_admin
        ? html`<a class="btn device" href="/config/devices/device/${disk.device_id}" @click=${this.toDevice}>
            ${this.t("panel.open_device")}
          </a>`
        : nothing}
    </section>`;
  }

  private toDevice = (event: MouseEvent): void => {
    // Home Assistant's own device page, outside this panel.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate((event.currentTarget as HTMLAnchorElement).pathname);
  };

  private entities(disk: Disk): TemplateResult {
    const ids = Object.values(disk.entities).filter((id) => this.hass.states[id]);
    const device = disk.device_id ? this.hass.devices[disk.device_id] : undefined;
    const deviceName = device?.name_by_user || device?.name;
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiTune)}</span>
        <h3>${this.t("drive.entities")}</h3>
      </div>
      ${ids.map((id) => {
        const state = this.hass.states[id];
        // As on Home Assistant's device page: names without the drive's.
        let name: string = state.attributes.friendly_name ?? id;
        if (deviceName && name.startsWith(`${deviceName} `)) name = name.slice(deviceName.length + 1);
        return html`<button class="row" @click=${() => this.moreInfo(id)}>
          <span class="grow ellipsis">${name.charAt(0).toUpperCase()}${name.slice(1)}</span>
          <span class="muted num">${entityText(this.hass, id)}</span>
          ${icon(mdiChevronRight)}
        </button>`;
      })}
    </section>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      .back {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        align-self: flex-start;
        color: var(--primary-color);
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        margin: -4px 0 -4px -6px;
        --icon-size: 20px;
      }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px 24px;
        flex-wrap: wrap;
      }
      .head-main {
        display: flex;
        align-items: center;
        gap: 16px;
        min-width: 0;
      }
      .head asustor-chassis {
        max-width: 100%;
      }
      .big-tile {
        width: 56px;
        height: 56px;
        border-radius: 14px;
        --icon-size: 30px;
      }
      .title-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .title-row h2 {
        margin: 0;
        font-size: 22px;
        font-weight: 400;
      }
      /* Two columns of cards, one on narrow screens. */
      .columns {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
        gap: var(--nas-gap);
        align-items: start;
      }
      .big {
        font-size: 22px;
        font-weight: 400;
      }
      .small {
        font-size: 13px;
        margin-top: 8px;
      }
      .verdict {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        margin: 0 0 16px;
        padding: 10px 12px;
        border-radius: 10px;
        background: color-mix(in srgb, var(--level-color) 10%, transparent);
        font-size: 14px;
        line-height: 20px;
        --icon-size: 20px;
      }
      .verdict asustor-icon {
        color: var(--level-color);
        flex: none;
      }
      .warn {
        color: var(--nas-warning);
      }
      .endurance {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px 32px;
        --ring-size: 104px;
      }
      .device {
        margin-top: 16px;
      }
      .row {
        font-size: 14px;
        --icon-size: 20px;
      }
      .row > asustor-icon {
        color: var(--secondary-text-color);
      }
      .grow {
        flex: 1;
        min-width: 0;
      }
    `,
  ];
}

if (!customElements.get("asustor-page-drive")) {
  customElements.define("asustor-page-drive", DrivePage);
}

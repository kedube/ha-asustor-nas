import { css, html, nothing, type TemplateResult } from "lit";
import {
  mdiAlert,
  mdiAlertCircle,
  mdiCheckCircle,
  mdiChevronRight,
  mdiCpu64Bit,
  mdiDatabase,
  mdiHarddisk,
  mdiInformation,
  mdiLan,
  mdiMemory,
  mdiShieldCheckOutline,
  mdiThermometer,
} from "@mdi/js";
import { HOUR } from "../history.ts";
import { formatDuration, formatGigabytes, formatMebibytes, formatPercent } from "../format.ts";
import {
  diskLevel,
  nasIssues,
  nasLevel,
  sortDisks,
  uptimeSeconds,
  volumeLevel,
  type Issue,
  type Nas,
} from "../nas.ts";
import { badge, bar, fact, icon, levelBadge, usageLevel } from "../components/parts.ts";
import "../components/chassis.ts";
import {
  bayViews,
  chassisDisplay,
  chassisLabels,
  diskCapacity,
  diskStateText,
  diskTemperature,
  entityText,
  issueText,
  ledView,
  levelText,
  mainTemperature,
  nasName,
} from "../views.ts";
import { PanelPage } from "./page.ts";
import { metricValue, series, stateText, tile, tileStyles, type TileOptions } from "./metric.ts";

export class OverviewPage extends PanelPage {
  protected override render() {
    const nas = this.nas;
    const port = this.mainPort();
    this.history.request(
      this.hass,
      [
        nas.entities.cpu_usage,
        nas.entities.memory_usage,
        mainTemperature(nas).entityId,
        port?.entities.network_download,
        port?.entities.network_upload,
      ],
      HOUR,
    );
    return html`<div class="page">
      ${nas.online ? nothing : html`<div class="banner" data-level="error">
        ${icon(mdiAlertCircle)}<span>${this.t("nas.offline")}</span>
      </div>`}
      ${this.hero(nas)}
      <div class="tiles">${this.tiles(nas)}</div>
      <div class="grid" style="--grid-min: 320px">
        ${this.volumes(nas)} ${this.drives(nas)} ${this.health(nas)}
      </div>
    </div>`;
  }

  private mainPort() {
    const ports = this.nas.interfaces;
    return ports.find((port) => port.link_up) ?? ports[0];
  }

  private hero(nas: Nas): TemplateResult {
    const level = nasLevel(nas);
    const uptime = uptimeSeconds(nas.system.boot_time);
    const issues = nasIssues(nas).filter((issue) => issue.level !== "info").length;
    return html`<section class="card hero">
      <asustor-chassis
        ?compact=${this.narrow}
        .bays=${bayViews(this.hass, nas)}
        .leds=${ledView(nas)}
        .labels=${chassisLabels(this.hass)}
        .display=${chassisDisplay(nas)}
        .model=${nas.system.model ?? ""}
        @bay-click=${(event: CustomEvent<{ key: string }>) =>
          this.go(`storage/${encodeURIComponent(event.detail.key)}`)}
      ></asustor-chassis>
      <div class="identity">
        <div class="name-row">
          <h2>${nasName(this.hass, nas)}</h2>
          ${nas.online ? levelBadge(this.hass, level) : levelBadge(this.hass, "error")}
        </div>
        <div class="muted">
          ${[nas.system.model, nas.system.adm_version && `ADM ${nas.system.adm_version}`]
            .filter(Boolean)
            .join(" · ")}
        </div>
        <p class="summary" data-level=${issues ? level : "ok"}>
          ${icon(issues ? mdiAlert : mdiShieldCheckOutline)}
          <span>
            ${issues
              ? this.t("nas.status.issues", { count: issues })
              : this.t("nas.status.ok")}
          </span>
        </p>
        <dl class="facts">
          ${fact(
            this.t("about.uptime"),
            uptime === undefined ? undefined : formatDuration(uptime, this.hass.locale),
          )}
          ${fact(this.t("about.cpu"), nas.system.cpu_model)}
          ${fact(
            this.t("about.memory"),
            nas.system.memory_total_mb || nas.resources.memory_total_mb
              ? formatMebibytes(
                  nas.system.memory_total_mb || nas.resources.memory_total_mb || 0,
                  this.hass.locale,
                )
              : undefined,
          )}
          ${fact(this.t("about.serial"), html`<span class="mono">${nas.system.serial}</span>`)}
        </dl>
      </div>
    </section>`;
  }

  private tiles(nas: Nas): TemplateResult[] {
    const hass = this.hass;
    const e = nas.entities;
    const cores = nas.cores.length;
    const memoryTotal = nas.resources.memory_total_mb;
    const memoryFree = nas.resources.memory_free_mb;
    const temperature = mainTemperature(nas);
    const otherTemp =
      temperature.kind === "system_temperature" ? stateText(hass, e.cpu_temperature) : undefined;
    const port = this.mainPort();
    const tiles: TileOptions[] = [
      {
        label: this.t("metric.cpu"),
        icon: mdiCpu64Bit,
        values: [metricValue(hass, e.cpu_usage, nas.resources.cpu_usage, "%")],
        series: [series(this.history, e.cpu_usage, "var(--nas-rx)")],
        min: 0,
        max: 100,
        footer: cores ? this.t("metric.cores", { count: cores }) : nas.system.cpu_model ?? undefined,
      },
      {
        label: this.t("metric.memory"),
        icon: mdiMemory,
        values: [metricValue(hass, e.memory_usage, nas.resources.memory_used_percent, "%")],
        series: [series(this.history, e.memory_usage, "var(--nas-rx)")],
        min: 0,
        max: 100,
        footer:
          memoryTotal && memoryFree != null
            ? this.t("metric.memory_of", {
                used: formatMebibytes(memoryTotal - memoryFree, hass.locale),
                total: formatMebibytes(memoryTotal, hass.locale),
              })
            : undefined,
      },
    ];
    if (port) {
      const rx = metricValue(hass, port.entities.network_download, port.rx_rate, "B/s");
      const tx = metricValue(hass, port.entities.network_upload, port.tx_rate, "B/s");
      tiles.push({
        label: this.t("metric.network"),
        icon: mdiLan,
        values: [
          { ...rx, label: "↓", color: "var(--nas-rx)" },
          { ...tx, label: "↑", color: "var(--nas-tx)" },
        ],
        series: [
          series(this.history, port.entities.network_download, "var(--nas-rx)", this.t("metric.download")),
          series(this.history, port.entities.network_upload, "var(--nas-tx)", this.t("metric.upload")),
        ],
        min: 0,
        unit: rx.unit,
        footer: port.name,
        wide: true,
      });
    }
    if (temperature.entityId || temperature.raw != null) {
      tiles.push({
        label: this.t("metric.temperature"),
        icon: mdiThermometer,
        values: [metricValue(hass, temperature.entityId, temperature.raw, "°C")],
        series: [series(this.history, temperature.entityId, temperature.color)],
        minSpan: 10,
        footer: otherTemp ? this.t("metric.cpu_temp", { value: otherTemp }) : undefined,
      });
    }
    // Two tiles to a row on a phone: an odd one out takes the whole row.
    const single = tiles.filter((options) => !options.wide);
    if (single.length % 2) single[single.length - 1].wide = true;
    return tiles.map((options) => tile(hass, options));
  }

  private volumes(nas: Nas): TemplateResult {
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiDatabase)}</span>
        <h3>${this.t("storage.volumes")}</h3>
        <a class="link" href=${this.href("storage")}>${this.t("action.details")}</a>
      </div>
      ${nas.volumes.length
        ? nas.volumes.map((volume) => {
            const percent = volume.used_percent;
            return html`<a class="volume" href=${this.href("storage")}>
              <div class="volume-head">
                <span class="volume-name">${volume.name}</span>
                ${volume.raid_level ? html`<span class="chip">${volume.raid_level}</span>` : nothing}
                <span class="grow"></span>
                ${badge(
                  volumeLevel(volume),
                  entityText(this.hass, volume.entities.volume_status, volume.status ?? levelText(this.hass, volumeLevel(volume))),
                )}
              </div>
              ${bar(percent, volume.name, usageLevel(percent))}
              <div class="volume-foot muted num">
                <span>
                  ${this.t("storage.used_of", {
                    used: formatGigabytes(volume.used_gb, this.hass.locale) ?? "—",
                    total: formatGigabytes(volume.total_gb, this.hass.locale) ?? "—",
                  })}
                </span>
                <span>${percent == null ? "" : formatPercent(percent, this.hass.locale)}</span>
              </div>
            </a>`;
          })
        : html`<div class="empty">${this.t("storage.no_volumes")}</div>`}
    </section>`;
  }

  private drives(nas: Nas): TemplateResult {
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiHarddisk)}</span>
        <h3>${this.t("overview.drives")}</h3>
        <a class="link" href=${this.href("storage")}>${this.t("action.details")}</a>
      </div>
      ${nas.disks.length
        ? sortDisks(nas.disks).map((disk) => {
            const level = diskLevel(disk);
            return html`<a
              class="row drive-row"
              href=${this.href(`storage/${encodeURIComponent(disk.key)}`)}
              title=${[disk.bay, disk.model].filter(Boolean).join(" · ")}
            >
              <span class="led" data-level=${level}></span>
              <span class="drive-bay ellipsis">${disk.bay}</span>
              <span class="drive-size muted num">${diskCapacity(this.hass, disk) ?? ""}</span>
              <span class="drive-temp num">${diskTemperature(this.hass, disk) ?? ""}</span>
              <span class="drive-state" data-level=${level}>${diskStateText(this.hass, disk)}</span>
              ${icon(mdiChevronRight)}
            </a>`;
          })
        : html`<div class="empty">${this.t("chassis.empty")}</div>`}
    </section>`;
  }

  private health(nas: Nas): TemplateResult {
    const issues = nasIssues(nas);
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiShieldCheckOutline)}</span>
        <h3>${this.t("overview.health")}</h3>
      </div>
      ${issues.length
        ? issues.map((issue) => this.issue(issue))
        : html`<div class="all-good">
            ${icon(mdiCheckCircle)}<span>${this.t("issue.none")}</span>
          </div>`}
    </section>`;
  }

  private issue(issue: Issue): TemplateResult {
    const path = issue.level === "info" ? mdiInformation : issue.level === "error" ? mdiAlertCircle : mdiAlert;
    return html`<a class="row issue" href=${this.href(issue.page)} data-level=${issue.level}>
      ${icon(path)}
      <span class="grow">${issueText(this.hass, issue)}</span>
      ${icon(mdiChevronRight)}
    </a>`;
  }

  static override styles = [
    PanelPage.styles,
    tileStyles,
    css`
      /* The NAS as wide as its drives need; its details beside it, or
         below when there is no room. */
      .hero {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 24px 40px;
        padding: 20px 24px;
      }
      .hero asustor-chassis {
        flex: 0 1 auto;
        min-width: 0;
        max-width: 100%;
      }
      :host([narrow]) .hero {
        padding: 12px;
      }
      .identity {
        flex: 1 1 280px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .name-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .name-row h2 {
        margin: 0;
        font-size: 24px;
        font-weight: 400;
        line-height: 32px;
      }
      .summary {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 12px 0;
        font-size: 14px;
        --icon-size: 20px;
      }
      .summary asustor-icon {
        color: var(--level-color);
      }
      .identity .facts {
        font-size: 13px;
        gap: 6px 20px;
      }
      .volume {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 0;
        color: inherit;
        text-decoration: none;
      }
      .volume + .volume {
        border-top: 1px solid var(--nas-border-color);
      }
      .volume-head {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .volume-name {
        font-weight: 500;
      }
      .volume-foot {
        display: flex;
        justify-content: space-between;
        font-size: 13px;
      }
      .grow {
        flex: 1;
      }
      .led {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .row {
        font-size: 14px;
        --icon-size: 20px;
      }
      .row > asustor-icon:last-child {
        color: var(--secondary-text-color);
      }
      .drive-bay {
        font-weight: 500;
        min-width: 0;
      }
      .drive-row {
        gap: 10px;
      }
      .drive-size {
        flex: 1;
        white-space: nowrap;
      }
      .drive-temp {
        white-space: nowrap;
      }
      /* A long state, such as a S.M.A.R.T. warning in some languages, wraps
         rather than cutting the drive's name short: it gives way far sooner
         than the name does. */
      .drive-state {
        color: var(--level-color);
        font-size: 13px;
        text-align: end;
        flex-shrink: 1000;
      }
      .issue > asustor-icon:first-child {
        color: var(--level-color);
      }
      .all-good {
        display: flex;
        gap: 10px;
        align-items: center;
        color: var(--secondary-text-color);
        font-size: 14px;
        padding: 8px 0;
        --icon-size: 20px;
      }
      .all-good asustor-icon {
        color: var(--nas-ok);
      }
    `,
  ];
}

if (!customElements.get("asustor-page-overview")) {
  customElements.define("asustor-page-overview", OverviewPage);
}

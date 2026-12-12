import { css, html, nothing, type TemplateResult } from "lit";
import { mdiChevronRight, mdiDatabase } from "@mdi/js";
import { formatGigabytes, formatPercent } from "../format.ts";
import { badDiskState, diskLevel, sortDisks, volumeLevel, type Disk, type Level, type Volume } from "../nas.ts";
import { badge, bar, icon, usageLevel } from "../components/parts.ts";
import "../components/chassis.ts";
import {
  bayViews,
  chassisDisplay,
  chassisLabels,
  diskCapacity,
  diskStateText,
  diskTemperature,
  entityText,
  ledView,
  levelText,
} from "../views.ts";
import { PanelPage } from "./page.ts";

/** Volumes, and the drives in their bays: ADM's Storage Manager. */
export class StoragePage extends PanelPage {
  protected override render() {
    const nas = this.nas;
    return html`<div class="page">
      <div class="section-title">${this.t("storage.volumes")}</div>
      ${nas.volumes.length
        ? html`<div class="grid" style="--grid-min: 340px">
            ${nas.volumes.map((volume) => this.volume(volume))}
          </div>`
        : html`<div class="card empty">${this.t("storage.no_volumes")}</div>`}
      <div class="section-title">${this.t("storage.drives")}</div>
      <section class="card drives">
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
        ${nas.disks.length ? this.table(sortDisks(nas.disks)) : nothing}
      </section>
    </div>`;
  }

  private volume(volume: Volume): TemplateResult {
    const percent = volume.used_percent;
    const level = volumeLevel(volume);
    const locale = this.hass.locale;
    const e = volume.entities;
    const syncing = volume.sync_progress != null && level === "busy";
    const status = entityText(this.hass, e.volume_status, volume.status ?? levelText(this.hass, level));
    return html`<section class="card volume">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiDatabase)}</span>
        <h3>${volume.name}</h3>
        <button class="badge-btn" @click=${() => this.moreInfo(e.volume_status)}>
          ${badge(level, status)}
        </button>
      </div>
      <div class="chips">
        ${volume.raid_level ? html`<span class="chip">${volume.raid_level}</span>` : nothing}
        ${volume.file_system ? html`<span class="chip">${volume.file_system}</span>` : nothing}
      </div>
      <div class="usage">
        <span class="big num">${percent == null ? "—" : formatPercent(percent, locale)}</span>
        <span class="muted">${this.t("storage.used")}</span>
      </div>
      ${bar(percent, volume.name, usageLevel(percent))}
      ${syncing
        ? html`<div class="sync muted">
            ${this.t("storage.sync", { state: status, value: formatPercent(volume.sync_progress ?? 0, locale) })}
            ${bar(volume.sync_progress, status, "busy")}
          </div>`
        : nothing}
      <dl class="sizes num">
        <div>
          <dt>${this.t("storage.used")}</dt>
          <dd>${formatGigabytes(volume.used_gb, locale) ?? "—"}</dd>
        </div>
        <div>
          <dt>${this.t("storage.free")}</dt>
          <dd>${formatGigabytes(volume.free_gb, locale) ?? "—"}</dd>
        </div>
        <div>
          <dt>${this.t("storage.total")}</dt>
          <dd>${formatGigabytes(volume.total_gb, locale) ?? "—"}</dd>
        </div>
      </dl>
    </section>`;
  }

  private table(disks: Disk[]): TemplateResult {
    if (this.narrow) {
      return html`<div class="list">
        ${disks.map((disk) => {
          const level = diskLevel(disk);
          return html`<a class="row" href=${this.href(`storage/${encodeURIComponent(disk.key)}`)}>
            <span class="led" data-level=${level}></span>
            <span class="list-main">
              <span class="strong">${disk.bay}</span>
              <span class="muted ellipsis">${[disk.model, diskCapacity(this.hass, disk)].filter(Boolean).join(" · ")}</span>
            </span>
            ${level === "ok"
              ? html`<span class="num">${diskTemperature(this.hass, disk) ?? ""}</span>`
              : html`<span class="state small" data-level=${level}>${diskStateText(this.hass, disk)}</span>`}
            ${icon(mdiChevronRight)}
          </a>`;
        })}
      </div>`;
    }
    return html`<table>
      <thead>
        <tr>
          <th>${this.t("storage.col.bay")}</th>
          <th>${this.t("storage.col.model")}</th>
          <th>${this.t("storage.col.type")}</th>
          <th class="end">${this.t("storage.col.capacity")}</th>
          <th class="end">${this.t("storage.col.temperature")}</th>
          <th>${this.t("storage.col.status")}</th>
          <th>${this.t("storage.col.smart")}</th>
          <th class="end">${this.t("storage.col.life")}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        ${disks.map((disk) => {
          const level = diskLevel(disk);
          const e = disk.entities;
          const href = this.href(`storage/${encodeURIComponent(disk.key)}`);
          return html`<tr
            @click=${(event: MouseEvent) => {
              // The bay's link handles clicks on itself.
              if (!(event.target as Element).closest("a")) {
                this.go(`storage/${encodeURIComponent(disk.key)}`);
              }
            }}
          >
            <td>
              <a class="bay-link" href=${href}>
                <span class="led" data-level=${level}></span>${disk.bay}
              </a>
            </td>
            <td class="ellipsis model">${disk.model ?? "—"}</td>
            <td class="muted">${disk.kind ?? "—"}</td>
            <td class="end num">${diskCapacity(this.hass, disk) ?? "—"}</td>
            <td class="end num">${diskTemperature(this.hass, disk) ?? "—"}</td>
            <td>
              <span class="state" data-level=${statusLevel(disk, level)}>
                ${entityText(this.hass, e.disk_status, disk.status ?? levelText(this.hass, level))}
              </span>
            </td>
            <td>
              <span class="state" data-level=${disk.smart_ok === false ? (level === "error" ? "error" : "warning") : ""}>
                ${entityText(this.hass, e.disk_smart_status, disk.smart_status)}
              </span>
            </td>
            <td class="end num">${entityText(this.hass, e.disk_life_left, disk.life_left == null ? null : `${disk.life_left} %`)}</td>
            <td class="end chevron">${icon(mdiChevronRight)}</td>
          </tr>`;
        })}
      </tbody>
    </table>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      .volume {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .volume .card-header {
        margin-bottom: 0;
      }
      .badge-btn {
        border: none;
        background: none;
        padding: 0;
        cursor: pointer;
      }
      .chips {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .usage {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin-top: 4px;
      }
      .big {
        font-size: 32px;
        line-height: 38px;
      }
      .volume .bar {
        --bar-height: 10px;
      }
      .sync {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 13px;
      }
      .sizes {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin: 4px 0 0;
      }
      .sizes dt {
        font-size: 12px;
        color: var(--secondary-text-color);
      }
      .sizes dd {
        margin: 2px 0 0;
        font-size: 15px;
      }
      .drives {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 14px;
      }
      th {
        text-align: start;
        font-weight: 500;
        font-size: 12px;
        color: var(--secondary-text-color);
        padding: 8px;
        border-bottom: 1px solid var(--nas-border-color);
        white-space: nowrap;
      }
      td {
        padding: 10px 8px;
        border-bottom: 1px solid var(--nas-border-color);
        white-space: nowrap;
      }
      tbody tr {
        cursor: pointer;
      }
      tbody tr:hover {
        background: var(--nas-subtle);
      }
      tbody tr:last-child td {
        border-bottom: none;
      }
      .end {
        text-align: end;
      }
      .model {
        max-width: 280px;
      }
      .bay-link {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: inherit;
        text-decoration: none;
        font-weight: 500;
      }
      .led {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .state {
        color: var(--level-color, inherit);
      }
      .small {
        font-size: 13px;
        white-space: nowrap;
      }
      .chevron {
        width: 24px;
        color: var(--secondary-text-color);
        --icon-size: 20px;
      }
      .list-main {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;
      }
      .strong {
        font-weight: 500;
      }
      .row {
        --icon-size: 20px;
      }
    `,
  ];
}

/** The color of a drive's own state: red when failed, blue when busy. */
function statusLevel(disk: Disk, level: Level): Level | "" {
  if (badDiskState(disk.status)) return "error";
  return level === "busy" || level === "ok" ? level : disk.status ? "ok" : "";
}

if (!customElements.get("asustor-page-storage")) {
  customElements.define("asustor-page-storage", StoragePage);
}

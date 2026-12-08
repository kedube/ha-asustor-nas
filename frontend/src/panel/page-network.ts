import { css, html, nothing, type TemplateResult } from "lit";
import { mdiLanConnect, mdiLanDisconnect } from "@mdi/js";
import { HOUR } from "../history.ts";
import { formatBytes, formatLinkSpeed, formatNumber, formatTime } from "../format.ts";
import { entityState, hasValue, type Port } from "../nas.ts";
import { badge, fact, icon } from "../components/parts.ts";
import "../components/chart.ts";
import { entityText } from "../views.ts";
import { PanelPage } from "./page.ts";
import { metricValue, series } from "./metric.ts";

/** Each network port: link, addresses, throughput and totals. */
export class NetworkPage extends PanelPage {
  protected override render() {
    const ports = this.nas.interfaces;
    this.history.request(
      this.hass,
      ports.flatMap((port) => [port.entities.network_download, port.entities.network_upload]),
      HOUR,
    );
    return html`<div class="page">
      ${ports.length
        ? html`<div class="grid ports" style="--grid-min: 420px">${ports.map((port) => this.port(port))}</div>`
        : html`<div class="card empty">${this.t("network.no_ports")}</div>`}
    </div>`;
  }

  private port(port: Port): TemplateResult {
    const e = port.entities;
    const hass = this.hass;
    const linkState = entityState(hass, e.network_link);
    const up = hasValue(linkState) ? linkState.state === "on" : port.link_up;
    const rx = metricValue(hass, e.network_download, port.rx_rate, "B/s");
    const tx = metricValue(hass, e.network_upload, port.tx_rate, "B/s");
    const unit: string = entityState(hass, e.network_download)?.attributes.unit_of_measurement ?? "B/s";
    const speed = port.speed_mbps ? formatLinkSpeed(port.speed_mbps, hass.locale) : undefined;
    const totals = e.network_received || e.network_sent || port.rx_bytes != null;
    return html`<section class="card port">
      <div class="card-header">
        <span class="icon-tile" data-level=${up ? "ok" : "unknown"}>
          ${icon(up === false ? mdiLanDisconnect : mdiLanConnect)}
        </span>
        <h3>${port.name}</h3>
        ${up == null
          ? nothing
          : badge(
              up ? "ok" : "unknown",
              up
                ? [this.t("network.connected"), speed].filter(Boolean).join(" · ")
                : this.t("network.disconnected"),
            )}
      </div>
      ${up === false
        ? html`<div class="no-link">${icon(mdiLanDisconnect)}<span>${this.t("network.no_link")}</span></div>`
        : this.traffic(port, rx, tx, unit)}
      <dl class="facts">
        ${fact(this.t("network.speed"), speed ?? (e.network_link_speed ? entityText(hass, e.network_link_speed) : undefined))}
        ${fact(this.t("network.ipv4"), port.ipv4 ? html`<span class="mono">${port.ipv4}</span>` : undefined)}
        ${fact(this.t("network.ipv6"), port.ipv6 ? html`<span class="mono">${port.ipv6}</span>` : undefined)}
        ${fact(this.t("network.mac"), port.mac ? html`<span class="mono">${port.mac.toUpperCase()}</span>` : undefined)}
        ${totals
          ? html`${fact(
              this.t("network.received"),
              entityText(hass, e.network_received, port.rx_bytes == null ? null : formatBytes(port.rx_bytes, hass.locale)),
            )}
            ${fact(
              this.t("network.sent"),
              entityText(hass, e.network_sent, port.tx_bytes == null ? null : formatBytes(port.tx_bytes, hass.locale)),
            )}`
          : nothing}
      </dl>
      ${totals ? nothing : html`<div class="muted small">${this.t("network.totals_hint")}</div>`}
    </section>`;
  }

  private traffic(
    port: Port,
    rx: { value: string; unit: string },
    tx: { value: string; unit: string },
    unit: string,
  ): TemplateResult {
    const e = port.entities;
    const hass = this.hass;
    return html`<div class="rates">
      <div class="rate">
        <span class="arrow rx">↓</span>
        <span class="big num">${rx.value}</span><span class="unit">${rx.unit}</span>
        <span class="muted label">${this.t("metric.download")}</span>
      </div>
      <div class="rate">
        <span class="arrow tx">↑</span>
        <span class="big num">${tx.value}</span><span class="unit">${tx.unit}</span>
        <span class="muted label">${this.t("metric.upload")}</span>
      </div>
    </div>
    <div class="muted small">${this.t("network.throughput")}</div>
    <asustor-chart
      variant="detail"
      .series=${[
        series(this.history, e.network_download, "var(--nas-rx)", this.t("metric.download")),
        series(this.history, e.network_upload, "var(--nas-tx)", this.t("metric.upload")),
      ]}
      .span=${HOUR}
      .min=${0}
      .label=${this.t("network.throughput")}
      .formatValue=${(value: number) =>
        `${formatNumber(value, hass.locale, { maximumFractionDigits: 1 })} ${unit}`}
      .formatTime=${(time: number) => formatTime(time, hass)}
    ></asustor-chart>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      /* A port without a link is a short card; it need not match its neighbour. */
      .ports {
        align-items: start;
      }
      .port {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .port .card-header {
        margin-bottom: 0;
      }
      .icon-tile[data-level="unknown"] {
        color: var(--secondary-text-color);
        background: var(--nas-subtle);
      }
      .no-link {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 14px 16px;
        border-radius: 10px;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        font-size: 14px;
        --icon-size: 20px;
      }
      .rates {
        display: flex;
        gap: 32px;
        flex-wrap: wrap;
      }
      .rate {
        display: grid;
        grid-template-columns: auto auto 1fr;
        align-items: baseline;
        column-gap: 4px;
      }
      .rate .label {
        grid-column: 2 / 4;
        font-size: 12px;
      }
      .arrow {
        font-size: 18px;
        font-weight: 500;
      }
      .arrow.rx {
        color: var(--nas-rx);
      }
      .arrow.tx {
        color: var(--nas-tx);
      }
      .big {
        font-size: 26px;
        line-height: 32px;
      }
      .unit {
        color: var(--secondary-text-color);
        font-size: 14px;
      }
      .small {
        font-size: 12px;
      }
      .facts {
        margin-top: 4px;
        font-size: 13px;
      }
    `,
  ];
}

if (!customElements.get("asustor-page-network")) {
  customElements.define("asustor-page-network", NetworkPage);
}

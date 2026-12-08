/** The metric tiles (CPU, memory, network, temperature) of the overview. */

import { css, html, nothing, type TemplateResult } from "lit";
import type { HomeAssistant } from "../ha.ts";
import { HOUR, type HistoryStore } from "../history.ts";
import { formatNumber, formatState, formatTime } from "../format.ts";
import { entityState, hasValue } from "../nas.ts";
import { metricValue, type MetricValue } from "../views.ts";

export { metricValue };
import type { ChartSeries } from "../components/chart.ts";
import { icon } from "../components/parts.ts";
import "../components/chart.ts";

export interface TileOptions {
  label: string;
  icon: string;
  values: (MetricValue & { label?: string; color?: string })[];
  series: ChartSeries[];
  footer?: string | TemplateResult;
  min?: number;
  max?: number;
  /** The smallest range of values the chart shows. */
  minSpan?: number;
  unit?: string;
  /** Takes a whole row on a phone, where tiles go two to a row. */
  wide?: boolean;
}

export function tile(hass: HomeAssistant, options: TileOptions): TemplateResult {
  const unit = options.unit ?? options.values[0]?.unit ?? "";
  return html`<section class="card tile ${options.wide ? "wide" : ""}">
    <div class="tile-head">
      <span class="tile-icon">${icon(options.icon)}</span>
      <span class="tile-label">${options.label}</span>
    </div>
    <div class="tile-values ${options.values.length > 1 ? "pair" : ""}">
      ${options.values.map(
        (item) => html`<div class="tile-value">
          ${item.label
            ? html`<span class="tile-sub" style=${item.color ? `color: ${item.color}` : ""}
                >${item.label}</span
              >`
            : nothing}
          <span class="big num">${item.value}</span><span class="unit">${item.unit}</span>
        </div>`,
      )}
    </div>
    <asustor-chart
      .series=${options.series}
      .span=${HOUR}
      .min=${options.min}
      .max=${options.max}
      .minSpan=${options.minSpan}
      .label=${options.label}
      .formatValue=${(value: number) =>
        `${formatNumber(value, hass.locale, { maximumFractionDigits: 1 })} ${unit}`.trim()}
      .formatTime=${(time: number) => formatTime(time, hass)}
    ></asustor-chart>
    ${options.footer ? html`<div class="tile-foot muted ellipsis">${options.footer}</div>` : nothing}
  </section>`;
}

/** One line in a chart, from an entity's recent readings. */
export function series(
  history: HistoryStore,
  entityId: string | undefined,
  color: string,
  label?: string,
): ChartSeries {
  return { points: history.points(entityId, HOUR), color, label };
}

export function stateText(hass: HomeAssistant, entityId: string | undefined): string | undefined {
  const state = entityState(hass, entityId);
  return hasValue(state) ? formatState(hass, state) : undefined;
}

export const tileStyles = css`
  .tiles {
    display: grid;
    gap: var(--nas-gap);
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  }
  /* Two to a row on phones; a wide one takes a whole row. */
  :host([narrow]) .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  :host([narrow]) .tile.wide {
    grid-column: span 2;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px 12px;
  }
  /* Charts line up along the bottom of a row of tiles. */
  .tile asustor-chart {
    margin-top: auto;
  }
  .tile-head {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--secondary-text-color);
    font-size: 13px;
    font-weight: 500;
    --icon-size: 18px;
  }
  .tile-icon {
    display: inline-flex;
    color: var(--primary-color);
  }
  .tile-values {
    display: flex;
    gap: 4px 16px;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .pair .big {
    font-size: 22px;
  }
  .tile-value {
    display: flex;
    align-items: baseline;
    gap: 3px;
  }
  .tile-sub {
    font-size: 12px;
    font-weight: 500;
    margin-inline-end: 4px;
  }
  .big {
    font-size: 28px;
    line-height: 34px;
    font-weight: 400;
    letter-spacing: -0.01em;
  }
  .unit {
    font-size: 14px;
    color: var(--secondary-text-color);
  }
  .tile-foot {
    font-size: 12px;
  }
`;

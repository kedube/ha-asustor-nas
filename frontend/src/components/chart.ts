import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import type { Point } from "../history.ts";
import { areaPath, chartScale, downsample, gapThreshold, nearest, type Scale } from "./chart-scale.ts";

export interface ChartSeries {
  points: Point[];
  /** A CSS color, such as "var(--nas-rx)". */
  color: string;
  label?: string;
}

interface Hover {
  x: number;
  time: number;
  values: { label?: string; color: string; value: number; y: number }[];
}

let nextId = 0;

/**
 * A line chart of recent readings. "spark" is a small trend line with no
 * axes; "detail" adds value and time labels and a readout on hover.
 */
export class AsustorChart extends LitElement {
  static override properties = {
    series: { attribute: false },
    span: { type: Number },
    variant: { reflect: true },
    min: { type: Number },
    max: { type: Number },
    minSpan: { type: Number },
    area: { type: Boolean },
    height: { type: Number },
    label: {},
    formatValue: { attribute: false },
    formatTime: { attribute: false },
    _width: { state: true },
    _hover: { state: true },
  };

  declare series: ChartSeries[];
  declare span: number;
  declare variant: "spark" | "detail";
  declare min: number | undefined;
  declare max: number | undefined;
  /** The smallest range of values to show, so small wobbles stay small. */
  declare minSpan: number | undefined;
  /** Shade the area under the first line. */
  declare area: boolean;
  /** Height of the plot in pixels; 44 for "spark", 160 for "detail". */
  declare height: number | undefined;
  declare label: string;
  declare formatValue: (value: number) => string;
  declare formatTime: (time: number) => string;
  declare _width: number;
  declare _hover: Hover | undefined;

  private readonly gradientId = `asustor-chart-${nextId++}`;
  private readonly observer = new ResizeObserver(([entry]) => {
    this._width = Math.round(entry.contentRect.width);
  });

  constructor() {
    super();
    this.series = [];
    this.span = 3600_000;
    this.variant = "spark";
    this.area = true;
    this.label = "";
    this._width = 0;
    this.formatValue = (value) => String(Math.round(value * 10) / 10);
    this.formatTime = (time) => new Date(time).toLocaleTimeString();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.observePlot();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.observer.disconnect();
  }

  protected override firstUpdated(): void {
    this.observePlot();
  }

  /** The plot's own width, beside the value labels, sizes the drawing. */
  private observePlot(): void {
    const plot = this.renderRoot.querySelector(".plot");
    if (plot) this.observer.observe(plot);
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    return this._width > 0 || !this.hasUpdated || !changed.has("_width");
  }

  private get plotHeight(): number {
    return this.height ?? (this.variant === "detail" ? 160 : 44);
  }

  private scale(now: number): Scale {
    const values: number[] = [];
    for (const series of this.series) {
      for (const point of series.points) {
        if (point.t >= now - this.span) values.push(point.v);
      }
    }
    return chartScale(values, {
      min: this.min,
      max: this.max,
      minSpan: this.minSpan,
      ticks: this.variant === "detail",
    });
  }

  protected override render() {
    const width = this._width;
    const height = this.plotHeight;
    const now = Date.now();
    const start = now - this.span;
    const { low, high, ticks } = this.scale(now);
    const x = (time: number) => ((time - start) / this.span) * width;
    const y = (value: number) => height - 2 - ((value - low) / (high - low)) * (height - 4);

    const lines = this.series.map((series, index) => {
      const shaded = this.area && index === 0;
      const points = downsample(series.points, start, now, width);
      if (!points.length) return { series, line: "", area: "" };
      // A reading holds until the next one, so carry the last to now.
      const last = points[points.length - 1];
      const extended = now - last.t < 15 * 60_000 ? [...points, { t: now, v: last.v }] : points;
      const gap = gapThreshold(extended);
      let line = "";
      let segmentStart = 0;
      let area = "";
      extended.forEach((point, i) => {
        const px = x(Math.max(point.t, start)).toFixed(1);
        const py = y(point.v).toFixed(1);
        const broken = i > 0 && point.t - extended[i - 1].t > gap;
        if (i === 0 || broken) {
          if (broken && shaded) {
            area += areaPath(extended.slice(segmentStart, i), x, y, start, height);
          }
          segmentStart = i;
          line += `M${px},${py}`;
        } else {
          line += `L${px},${py}`;
        }
      });
      if (shaded) area += areaPath(extended.slice(segmentStart), x, y, start, height);
      return { series, line, area };
    });

    const detail = this.variant === "detail";
    const hover = this._hover;
    const latest = this.series
      .map((series) => series.points.at(-1))
      .filter((point): point is Point => point !== undefined)
      .map((point) => this.formatValue(point.v))
      .join(", ");

    return html`
      <div class="frame">
        ${detail
          ? html`<div class="y-labels num" aria-hidden="true" style="height: ${height}px">
              ${ticks.map(
                (tick) => html`<span style="margin-top: ${(y(tick) - 7).toFixed(1)}px">${this.formatValue(tick)}</span>`,
              )}
            </div>`
          : nothing}
        <div class="column">
          <div class="plot" style="height: ${height}px">
            ${width
              ? html`<svg
                  width=${width}
                  height=${height}
                  viewBox="0 0 ${width} ${height}"
                  role="img"
                  aria-label=${latest ? `${this.label}: ${latest}` : this.label}
                  @pointermove=${detail ? this.onMove : nothing}
                  @pointerleave=${detail ? this.onLeave : nothing}
                >
                  <defs>
                    ${svg`<linearGradient id=${this.gradientId} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" style="stop-color: ${lines[0]?.series.color ?? "currentColor"}; stop-opacity: 0.28"></stop>
                      <stop offset="100%" style="stop-color: ${lines[0]?.series.color ?? "currentColor"}; stop-opacity: 0"></stop>
                    </linearGradient>`}
                  </defs>
                  ${detail
                    ? ticks.map(
                        (tick) =>
                          svg`<line class="grid" x1="0" x2=${width} y1=${y(tick).toFixed(1)} y2=${y(tick).toFixed(1)}></line>`,
                      )
                    : svg`<line class="base" x1="0" x2=${width} y1=${height - 1} y2=${height - 1}></line>`}
                  ${lines.map(({ area }) =>
                    area ? svg`<path class="area" d=${area} fill="url(#${this.gradientId})"></path>` : nothing,
                  )}
                  ${lines.map(({ series, line }) =>
                    line ? svg`<path class="line" d=${line} style="stroke: ${series.color}"></path>` : nothing,
                  )}
                  ${hover
                    ? svg`<line class="cursor" x1=${hover.x} x2=${hover.x} y1="0" y2=${height}></line>
                        ${hover.values.map(
                          (item) => svg`<circle cx=${hover.x} cy=${item.y} r="3.5" style="fill: ${item.color}"></circle>`,
                        )}`
                    : nothing}
                </svg>`
              : nothing}
            ${hover
              ? html`<div class="tooltip" style="left: ${Math.min(Math.max(hover.x, 70), width - 70)}px">
                  <div class="muted">${this.formatTime(hover.time)}</div>
                  ${hover.values.map(
                    (item) => html`<div class="tip-row">
                      <span class="swatch" style="background: ${item.color}"></span>
                      ${item.label ? html`<span>${item.label}</span>` : nothing}
                      <b class="num">${this.formatValue(item.value)}</b>
                    </div>`,
                  )}
                </div>`
              : nothing}
          </div>
          ${detail
            ? html`<div class="x-labels num" aria-hidden="true">
                <span>${this.formatTime(start)}</span>
                <span>${this.formatTime(start + this.span / 2)}</span>
                <span>${this.formatTime(now)}</span>
              </div>`
            : nothing}
        </div>
      </div>
    `;
  }

  private onMove = (event: PointerEvent): void => {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    const px = event.clientX - box.left;
    const now = Date.now();
    const start = now - this.span;
    const time = start + (px / this._width) * this.span;
    const { low, high } = this.scale(now);
    const height = this.plotHeight;
    const values = this.series.flatMap((series) => {
      const point = nearest(series.points, time);
      if (!point || Math.abs(point.t - time) > this.span / 8) return [];
      const y = height - 2 - ((point.v - low) / (high - low)) * (height - 4);
      return [{ label: series.label, color: series.color, value: point.v, y }];
    });
    this._hover = values.length ? { x: px, time, values } : undefined;
  };

  private onLeave = (): void => {
    this._hover = undefined;
  };

  static override styles = css`
    :host {
      display: block;
      position: relative;
      color: var(--secondary-text-color);
      font-size: 11px;
    }
    .frame {
      display: flex;
      gap: 8px;
    }
    .column {
      flex: 1;
      min-width: 0;
    }
    .plot {
      position: relative;
    }
    svg {
      display: block;
      overflow: visible;
      touch-action: pan-y;
    }
    .line {
      fill: none;
      stroke-width: 1.75;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .grid,
    .base {
      stroke: var(--divider-color, rgba(0, 0, 0, 0.12));
      stroke-width: 1;
    }
    .base {
      stroke-dasharray: 2 3;
    }
    .cursor {
      stroke: var(--secondary-text-color);
      stroke-width: 1;
      stroke-dasharray: 3 3;
    }
    /* Every label in one grid cell: as wide as the widest, each at its line. */
    .y-labels {
      display: grid;
      align-items: start;
      text-align: end;
      line-height: 14px;
      white-space: nowrap;
    }
    .y-labels span {
      grid-area: 1 / 1;
    }
    .x-labels {
      display: flex;
      justify-content: space-between;
      margin-top: 6px;
      white-space: nowrap;
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .tooltip {
      position: absolute;
      top: -8px;
      transform: translate(-50%, -100%);
      background: var(--nas-surface, var(--card-background-color, #fff));
      color: var(--primary-text-color);
      border: 1px solid var(--divider-color, #e0e0e0);
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 12px;
      line-height: 18px;
      white-space: nowrap;
      pointer-events: none;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      z-index: 1;
    }
    .muted {
      color: var(--secondary-text-color);
    }
    .tip-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .tip-row b {
      margin-inline-start: auto;
      padding-inline-start: 12px;
      font-weight: 500;
    }
    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }
  `;
}

if (!customElements.get("asustor-chart")) {
  customElements.define("asustor-chart", AsustorChart);
}

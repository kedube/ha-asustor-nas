/**
 * The arithmetic behind the line charts: the range of values to show, round
 * axis labels, and thinning long histories. No DOM, so it can be tested.
 */

import type { Point } from "../history.ts";

export interface Scale {
  low: number;
  high: number;
  /** Values to label and draw grid lines at (labelled charts only). */
  ticks: number[];
}

export interface ScaleOptions {
  /** Lowest value the chart always shows, such as 0 for a percentage. */
  min?: number;
  /** Highest value the chart always shows, such as 100. */
  max?: number;
  /**
   * The smallest range of values the chart shows, so a steady reading is
   * a calm line rather than noise blown up to fill the chart.
   */
  minSpan?: number;
  /** Round values to label, with the range stretched to meet them. */
  ticks?: boolean;
}

/** The range of values a chart shows for these readings. */
export function chartScale(values: Iterable<number>, options: ScaleOptions = {}): Scale {
  const { min, max } = options;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (!Number.isFinite(low)) {
    low = min ?? 0;
    high = max ?? low + 1;
  }
  if (min !== undefined) low = Math.min(min, low);
  if (max !== undefined) high = Math.max(max, high);
  const least = options.minSpan ?? (Math.abs(high) * 0.2 || 1);
  if (high - low < least) {
    // Widen around the readings, within the limits given.
    const middle = (high + low) / 2;
    low = middle - least / 2;
    high = middle + least / 2;
    if (min !== undefined && low < min) [low, high] = [min, min + least];
    if (max !== undefined && high > max) [low, high] = [max - least, max];
  }
  if (!options.ticks) {
    // Some room above and below, so the line doesn't hug the edges.
    const pad = (high - low) * 0.12;
    return { low: min ?? low - pad, high: max ?? high + pad, ticks: [] };
  }
  const pad = (high - low) * 0.05;
  const step = niceStep((max ?? high + pad) - (min ?? low - pad), 4);
  const bottom = min ?? Math.floor((low - pad) / step) * step;
  const top = max ?? Math.ceil((high + pad) / step) * step;
  const ticks: number[] = [];
  for (let value = Math.ceil(bottom / step) * step; value <= top + step / 1e6; value += step) {
    ticks.push(Number(value.toPrecision(12)));
  }
  return { low: bottom, high: top, ticks };
}

/** A round step (1, 2 or 5 times a power of ten) that splits `span` into about `count`. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0)) return 1;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const residual = raw / magnitude;
  const nice = residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1;
  return nice * magnitude;
}

/** An SVG path that fills the area under a line, down to `height`. */
export function areaPath(
  points: Point[],
  x: (time: number) => number,
  y: (value: number) => number,
  start: number,
  height: number,
): string {
  if (points.length < 2) return "";
  const first = x(Math.max(points[0].t, start)).toFixed(1);
  const last = x(points[points.length - 1].t).toFixed(1);
  const line = points
    .map((point) => `${x(Math.max(point.t, start)).toFixed(1)},${y(point.v).toFixed(1)}`)
    .join("L");
  return `M${first},${height}L${line}L${last},${height}Z`;
}

/** Readings far enough apart to be a gap (the entity was unavailable). */
export function gapThreshold(points: Point[]): number {
  if (points.length < 3) return Number.POSITIVE_INFINITY;
  const steps = points
    .slice(1)
    .map((point, i) => point.t - points[i].t)
    .sort((a, b) => a - b);
  const median = steps[Math.floor(steps.length / 2)];
  return Math.max(10 * median, 5 * 60_000);
}

/**
 * One mean reading per two pixels, so long histories draw quickly. The
 * last reading before `start` stays, so the line reaches the left edge.
 */
export function downsample(points: Point[], start: number, end: number, width: number): Point[] {
  const visible = points.filter((point, i) => point.t >= start || points[i + 1]?.t >= start);
  const buckets = Math.max(1, Math.floor(width / 2));
  if (visible.length <= buckets) return visible;
  const size = (end - start) / buckets;
  const result: Point[] = [];
  let bucket = -1;
  let total = 0;
  let count = 0;
  let time = 0;
  for (const point of visible) {
    const index = Math.floor((point.t - start) / size);
    if (index !== bucket && count) {
      result.push({ t: time / count, v: total / count });
      total = 0;
      count = 0;
      time = 0;
    }
    bucket = index;
    total += point.v;
    time += point.t;
    count += 1;
  }
  if (count) result.push({ t: time / count, v: total / count });
  return result;
}

/** The reading closest in time, for the hover readout. Points are in time order. */
export function nearest(points: Point[], time: number): Point | undefined {
  if (!points.length) return undefined;
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (points[mid].t < time) low = mid + 1;
    else high = mid;
  }
  const before = points[Math.max(0, low - 1)];
  const after = points[low];
  return Math.abs(before.t - time) < Math.abs(after.t - time) ? before : after;
}

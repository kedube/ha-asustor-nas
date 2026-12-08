/**
 * Recent readings of entities, for the charts: what Home Assistant's
 * recorder kept, then every new state as it arrives.
 */

import type { HomeAssistant } from "./ha.ts";

export interface Point {
  /** Milliseconds since the epoch. */
  t: number;
  v: number;
}

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

interface CompressedState {
  s: string;
  lu?: number;
  lc?: number;
}

/** Readings of numeric entities over a window that keeps moving. */
export class HistoryStore {
  private readonly series = new Map<string, Point[]>();
  private readonly spans = new Map<string, number>();
  private readonly loading = new Set<string>();
  private readonly lastUpdated = new Map<string, string>();
  private readonly changed: () => void;

  /** `changed` is called when readings arrive from the recorder. */
  constructor(changed: () => void) {
    this.changed = changed;
  }

  /** Make sure these entities have readings covering the last `span` ms. */
  request(hass: HomeAssistant, entityIds: (string | undefined)[], span: number): void {
    const wanted = entityIds.filter(
      (id): id is string =>
        id !== undefined &&
        hass.states[id] !== undefined &&
        !this.loading.has(id) &&
        (this.spans.get(id) ?? 0) < span,
    );
    if (!wanted.length) return;
    for (const id of wanted) this.loading.add(id);
    const now = Date.now();
    hass
      .callWS<Record<string, CompressedState[]>>({
        type: "history/history_during_period",
        start_time: new Date(now - span).toISOString(),
        entity_ids: wanted,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      })
      .then((result) => {
        for (const id of wanted) {
          const points: Point[] = [];
          for (const item of result[id] ?? []) {
            const value = Number(item.s);
            const time = (item.lu ?? item.lc ?? 0) * 1000;
            if (item.s !== "" && Number.isFinite(value) && time) {
              points.push({ t: time, v: value });
            }
          }
          // Keep readings that arrived while the recorder was asked.
          const live = (this.series.get(id) ?? []).filter(
            (point) => point.t > (points.at(-1)?.t ?? 0),
          );
          this.series.set(id, [...points, ...live]);
          this.spans.set(id, span);
        }
        this.changed();
      })
      .catch(() => {
        // Without the recorder the charts start empty and fill as they go.
        for (const id of wanted) this.spans.set(id, span);
      })
      .finally(() => {
        for (const id of wanted) this.loading.delete(id);
      });
  }

  /** Add the current states of the entities being followed. */
  update(hass: HomeAssistant): void {
    for (const [id, span] of this.spans) {
      const state = hass.states[id];
      if (!state || this.lastUpdated.get(id) === state.last_updated) continue;
      this.lastUpdated.set(id, state.last_updated);
      const value = Number(state.state);
      if (state.state === "" || !Number.isFinite(value)) continue;
      const time = Date.parse(state.last_updated);
      const points = this.series.get(id) ?? [];
      if (points.length && points[points.length - 1].t >= time) continue;
      points.push({ t: time, v: value });
      const oldest = Date.now() - span;
      while (points.length > 2 && points[1].t < oldest) points.shift();
      this.series.set(id, points);
    }
  }

  /** Readings of an entity in the last `span` ms (with the one before). */
  points(entityId: string | undefined, span: number): Point[] {
    if (!entityId) return [];
    const points = this.series.get(entityId) ?? [];
    const oldest = Date.now() - span;
    const first = points.findIndex((point) => point.t >= oldest);
    if (first === -1) return points.slice(-1);
    return points.slice(Math.max(0, first - 1));
  }
}

/** Lowest, highest and mean of some readings. */
export function summary(points: Point[]): { min: number; max: number; mean: number } | undefined {
  if (!points.length) return undefined;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let total = 0;
  for (const { v } of points) {
    min = Math.min(min, v);
    max = Math.max(max, v);
    total += v;
  }
  return { min, max, mean: total / points.length };
}

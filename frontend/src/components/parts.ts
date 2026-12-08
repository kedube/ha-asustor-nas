/** Small pieces of markup the pages and the card share. */

import { html, nothing, svg, type TemplateResult } from "lit";
import { styleMap } from "lit/directives/style-map.js";
import type { HomeAssistant } from "../ha.ts";
import type { Level } from "../nas.ts";
import { localize } from "../localize.ts";
import "./icon.ts";

/** Usage at or above which a volume or memory bar turns amber, then red. */
export const USAGE_WARNING = 80;
export const USAGE_CRITICAL = 90;

export function usageLevel(percent: number | null | undefined): Level {
  if (percent == null) return "unknown";
  if (percent >= USAGE_CRITICAL) return "error";
  if (percent >= USAGE_WARNING) return "warning";
  return "ok";
}

export function icon(path: string): TemplateResult {
  return html`<asustor-icon .path=${path}></asustor-icon>`;
}

export function badge(level: Level | "info", text: string): TemplateResult {
  return html`<span class="badge" data-level=${level}>${text}</span>`;
}

export function levelBadge(hass: HomeAssistant, level: Level): TemplateResult {
  return badge(level, localize(hass, `level.${level}`));
}

/** A horizontal bar for a share (0 to 100). */
export function bar(
  percent: number | null | undefined,
  label: string,
  level: Level = usageLevel(percent),
): TemplateResult {
  const value = Math.min(100, Math.max(0, percent ?? 0));
  return html`<div
    class="bar"
    data-level=${level}
    role="progressbar"
    aria-label=${label}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow=${percent == null ? nothing : Math.round(value)}
  >
    <span style=${styleMap({ width: `${value}%` })}></span>
  </div>`;
}

/** A ring gauge for a share (0 to 100), with the value in the middle. */
export function ring(
  percent: number | null | undefined,
  label: string,
  center: string,
  level: Level = "ok",
): TemplateResult {
  const value = Math.min(100, Math.max(0, percent ?? 0));
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return html`<div class="ring" data-level=${level} role="img" aria-label=${`${label}: ${center}`}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      ${svg`<circle class="track" cx="50" cy="50" r=${radius}></circle>
        <circle class="value" cx="50" cy="50" r=${radius}
          stroke-dasharray=${`${(value / 100) * length} ${length}`}></circle>`}
    </svg>
    <span class="ring-center num">${center}</span>
  </div>`;
}

/** A label and a value, for a <dl class="facts">. */
export function fact(
  label: string,
  value: TemplateResult | string | null | undefined,
): TemplateResult | typeof nothing {
  if (value == null || value === "") return nothing;
  return html`<dt>${label}</dt><dd>${value}</dd>`;
}

/**
 * Shared styles. Colors, corners and borders come from the user's Home
 * Assistant theme, so the panel and card match the rest of it in light and
 * dark mode; color is kept for status.
 */

import { css } from "lit";

export const tokens = css`
  :host {
    --nas-ok: var(--success-color, #43a047);
    --nas-busy: var(--info-color, #039be5);
    --nas-warning: var(--warning-color, #ffa600);
    --nas-error: var(--error-color, #db4437);
    --nas-unknown: var(--disabled-text-color, #9e9e9e);
    --nas-info: var(--info-color, #039be5);
    --nas-rx: var(--primary-color, #03a9f4);
    --nas-tx: var(--accent-color, #ff9800);
    /* Lines of charts that compare readings, apart from the status colors. */
    --nas-series-1: var(--primary-color, #03a9f4);
    --nas-series-2: #9c6ade;
    --nas-series-3: #26a69a;
    --nas-surface: var(--ha-card-background, var(--card-background-color, #fff));
    --nas-radius: var(--ha-card-border-radius, 12px);
    --nas-border-color: var(--ha-card-border-color, var(--divider-color, #e0e0e0));
    --nas-border: var(--ha-card-border-width, 1px) solid var(--nas-border-color);
    --nas-subtle: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
    --nas-track: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
    --nas-gap: 16px;
    font-family: var(--ha-font-family-body, Roboto, Noto, sans-serif);
    -webkit-font-smoothing: var(--ha-font-smoothing, antialiased);
    color: var(--primary-text-color);
  }
`;

export const shared = css`
  .card {
    background: var(--nas-surface);
    border: var(--nas-border);
    border-radius: var(--nas-radius);
    box-shadow: var(--ha-card-box-shadow, none);
    padding: 16px;
    box-sizing: border-box;
    min-width: 0;
  }
  .card-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    min-height: 28px;
  }
  .card-header h2,
  .card-header h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 500;
    line-height: 24px;
    flex: 1;
    min-width: 0;
  }
  .card-header .icon-tile {
    flex: none;
  }
  .icon-tile {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 12%, transparent);
    --icon-size: 20px;
  }
  .grid {
    display: grid;
    gap: var(--nas-gap);
    grid-template-columns: repeat(auto-fill, minmax(var(--grid-min, 300px), 1fr));
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--nas-gap);
  }
  .section-title {
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--secondary-text-color);
    margin: 8px 0 -4px;
  }
  .muted {
    color: var(--secondary-text-color);
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  .mono {
    font-family: var(--ha-font-family-code, ui-monospace, "SFMono-Regular", Menlo, monospace);
    font-size: 0.92em;
  }
  .ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Status chip: a dot and a word, so status never rests on color alone. */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px 2px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
    color: var(--badge-color, var(--secondary-text-color));
    background: color-mix(in srgb, var(--badge-color, var(--secondary-text-color)) 14%, transparent);
  }
  .badge::before {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
    flex: none;
  }
  .badge.plain::before {
    display: none;
  }
  .badge.plain {
    padding: 2px 10px;
  }
  [data-level="ok"] {
    --badge-color: var(--nas-ok);
    --level-color: var(--nas-ok);
  }
  [data-level="busy"] {
    --badge-color: var(--nas-busy);
    --level-color: var(--nas-busy);
  }
  [data-level="warning"] {
    --badge-color: var(--nas-warning);
    --level-color: var(--nas-warning);
  }
  [data-level="error"] {
    --badge-color: var(--nas-error);
    --level-color: var(--nas-error);
  }
  [data-level="unknown"] {
    --badge-color: var(--nas-unknown);
    --level-color: var(--nas-unknown);
  }
  [data-level="info"] {
    --badge-color: var(--nas-info);
    --level-color: var(--nas-info);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 22px;
    font-weight: 500;
    color: var(--secondary-text-color);
    background: var(--nas-subtle);
    border: 1px solid var(--nas-border-color);
    white-space: nowrap;
  }

  /* Facts: label on the left, value on the right. */
  .facts {
    display: grid;
    grid-template-columns: minmax(120px, max-content) 1fr;
    gap: 10px 24px;
    margin: 0;
    font-size: 14px;
  }
  .facts dt {
    color: var(--secondary-text-color);
  }
  .facts dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* Usage bar */
  .bar {
    position: relative;
    height: var(--bar-height, 8px);
    border-radius: 999px;
    background: var(--nas-track);
    overflow: hidden;
  }
  .bar > span {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: var(--bar-color, var(--primary-color));
    transition: width 0.6s ease;
  }
  .bar[data-level="warning"] > span {
    background: var(--nas-warning);
  }
  .bar[data-level="error"] > span {
    background: var(--nas-error);
  }

  /* Buttons */
  button {
    font: inherit;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 36px;
    padding: 0 16px;
    border-radius: 18px;
    border: 1px solid var(--nas-border-color);
    background: transparent;
    color: var(--primary-color);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    --icon-size: 18px;
    text-decoration: none;
    box-sizing: border-box;
  }
  .btn:hover {
    background: color-mix(in srgb, var(--primary-color) 8%, transparent);
  }
  .btn.filled {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--text-primary-color, #fff);
  }
  .btn.filled:hover {
    background: color-mix(in srgb, var(--primary-color) 88%, black);
  }
  .btn.danger {
    color: var(--nas-error);
  }
  .btn.danger:hover {
    background: color-mix(in srgb, var(--nas-error) 8%, transparent);
  }
  .btn.danger.filled {
    background: var(--nas-error);
    border-color: var(--nas-error);
    color: #fff;
  }
  .btn[disabled] {
    opacity: 0.5;
    cursor: default;
    pointer-events: none;
  }
  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
    --icon-size: 24px;
  }
  .icon-btn:hover {
    background: var(--nas-subtle);
  }
  .link {
    color: var(--primary-color);
    text-decoration: none;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
  }
  .link:hover {
    text-decoration: underline;
  }
  /* A value that opens its entity: plain text until pointed at. */
  .state-link {
    color: inherit;
    text-align: start;
    text-decoration: underline dotted transparent;
    text-underline-offset: 3px;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
  }
  .state-link:hover {
    text-decoration-color: currentColor;
  }
  :focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  /* A row that can be clicked to open more. */
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 8px;
    margin: 0 -8px;
    border-radius: 8px;
    color: inherit;
    text-decoration: none;
    background: none;
    border: none;
    width: calc(100% + 16px);
    box-sizing: border-box;
    text-align: start;
    cursor: pointer;
  }
  .row:hover {
    background: var(--nas-subtle);
  }
  .row + .row {
    border-top: 1px solid var(--nas-border-color);
    border-radius: 0;
  }

  .empty {
    color: var(--secondary-text-color);
    padding: 12px 0;
    font-size: 14px;
  }
  .banner {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 12px 16px;
    border-radius: var(--nas-radius);
    font-size: 14px;
    line-height: 20px;
    background: color-mix(in srgb, var(--level-color, var(--nas-info)) 12%, var(--nas-surface));
    border: 1px solid color-mix(in srgb, var(--level-color, var(--nas-info)) 35%, transparent);
    --icon-size: 20px;
  }
  .banner asustor-icon {
    color: var(--level-color, var(--nas-info));
    flex: none;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      transition: none !important;
      animation: none !important;
    }
  }
`;

export const ringStyles = css`
  .ring {
    position: relative;
    width: var(--ring-size, 96px);
    height: var(--ring-size, 96px);
    flex: none;
  }
  .ring svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .ring circle {
    fill: none;
    stroke-width: 9;
  }
  .ring .track {
    stroke: var(--nas-track);
  }
  .ring .value {
    stroke: var(--level-color, var(--primary-color));
    stroke-linecap: round;
    transition: stroke-dasharray 0.6s ease;
  }
  .ring-center {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: calc(var(--ring-size, 96px) * 0.2);
    font-weight: 500;
  }
`;

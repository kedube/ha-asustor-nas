import { LitElement, css, html, nothing } from "lit";
import type { Level } from "../nas.ts";

/** One drive, as the front of the NAS shows it. */
export interface BayView {
  key: string;
  /** Short name on the tray: "1", "M.2-1". */
  label: string;
  /** What the drive is and how it is, for the tooltip and screen readers. */
  description: string;
  level: Level;
  form: "drive" | "m2";
  /** The expansion unit the drive is in, or null for the NAS itself. */
  enclosure: string | null;
}

export interface LedView {
  power: boolean;
  status: Level | "off";
  network: boolean;
}

/**
 * The front of a NAS: status lights, then one tray per drive with its
 * light. Drawn from the drives the NAS reports, not from any one model:
 * 3.5"/2.5" drives get trays, M.2 drives slimmer sticks, and each expansion
 * unit a box of its own beside the NAS.
 */
export class AsustorChassis extends LitElement {
  static override properties = {
    bays: { attribute: false },
    leds: { attribute: false },
    model: {},
    labels: { attribute: false },
    selected: {},
    compact: { type: Boolean, reflect: true },
    interactive: { type: Boolean },
  };

  declare bays: BayView[];
  declare leds: LedView;
  declare model: string;
  declare labels: { power: string; status: string; network: string; empty: string; bays: string };
  declare selected: string | undefined;
  declare compact: boolean;
  declare interactive: boolean;

  constructor() {
    super();
    this.bays = [];
    this.leds = { power: false, status: "off", network: false };
    this.model = "";
    this.labels = { power: "Power", status: "Status", network: "LAN", empty: "", bays: "" };
    this.compact = false;
    this.interactive = true;
  }

  /** The NAS's own drives, then each expansion unit's. */
  private groups(): { name: string | null; bays: BayView[] }[] {
    const groups: { name: string | null; bays: BayView[] }[] = [{ name: null, bays: [] }];
    for (const bay of this.bays) {
      let group = groups.find((item) => item.name === bay.enclosure);
      if (!group) {
        group = { name: bay.enclosure, bays: [] };
        groups.push(group);
      }
      group.bays.push(bay);
    }
    return groups;
  }

  protected override render() {
    const leds = this.leds;
    const [own, ...units] = this.groups();
    return html`<div class="rack" role="group" aria-label=${this.labels.bays}>
      <div class="face">
        <div class="side">
          ${this.led("power", leds.power ? "ok" : "off", this.labels.power)}
          ${this.led("status", leds.status, this.labels.status)}
          ${this.led("network", leds.network ? "ok" : "off", this.labels.network)}
          ${this.model && !this.compact ? html`<div class="model">${this.model}</div>` : nothing}
        </div>
        ${own.bays.length
          ? this.slots(own.bays)
          : units.length
            ? nothing
            : html`<div class="none">${this.labels.empty}</div>`}
      </div>
      ${units.map(
        (unit) => html`<div class="face unit">
          <div class="side"><span class="unit-name">${unit.name}</span></div>
          ${this.slots(unit.bays)}
        </div>`,
      )}
    </div>`;
  }

  /** Drive trays, then M.2 sticks a little apart. */
  private slots(bays: BayView[]) {
    const drives = bays.filter((bay) => bay.form === "drive");
    const sticks = bays.filter((bay) => bay.form === "m2");
    return html`<div class="slots">
      ${drives.length ? html`<div class="group">${drives.map((bay) => this.bay(bay))}</div>` : nothing}
      ${sticks.length ? html`<div class="group">${sticks.map((bay) => this.bay(bay))}</div>` : nothing}
    </div>`;
  }

  private led(name: string, level: Level | "off", label: string) {
    return html`<div class="led-row" title=${label}>
      <span class="led ${name}" data-level=${level}></span>
      ${this.compact ? nothing : html`<span class="led-label">${label}</span>`}
    </div>`;
  }

  private bay(bay: BayView) {
    // Small sticks have room for their number only: "M.2-1" shows as "1".
    const label = this.compact && bay.form === "m2" ? bay.label.replace(/^M\.2\W*/i, "") : bay.label;
    const content = html`
      <span class="bay-led" data-level=${bay.level}></span>
      <span class="vent"></span>
      <span class="bay-label">${label}</span>
    `;
    const classes = `bay ${bay.form}${bay.key === this.selected ? " selected" : ""}`;
    if (!this.interactive) {
      return html`<div class=${classes} title=${bay.description} role="img" aria-label=${bay.description}>
        ${content}
      </div>`;
    }
    return html`<button
      class=${classes}
      title=${bay.description}
      aria-label=${bay.description}
      aria-current=${bay.key === this.selected ? "true" : "false"}
      @click=${() =>
        this.dispatchEvent(
          new CustomEvent("bay-click", { detail: { key: bay.key }, bubbles: true, composed: true }),
        )}
    >
      ${content}
    </button>`;
  }

  static override styles = css`
    :host {
      display: block;
      --led-ok: #3ddc84;
      --led-busy: #4fc3f7;
      --led-warning: #ffb300;
      --led-error: #ff5252;
      --led-unknown: #6b7280;
      --led-off: #3a3f47;
      --bay-width: 44px;
      --m2-width: 34px;
      --bay-height: 132px;
      --m2-height: 104px;
      --gap: 8px;
    }
    :host([compact]) {
      --bay-width: 24px;
      --m2-width: 18px;
      --bay-height: 64px;
      --m2-height: 52px;
      --gap: 5px;
    }
    /* The NAS and its expansion units, side by side; they scroll sideways
       rather than squeeze when there is no room. */
    .rack {
      display: flex;
      flex-wrap: wrap;
      /* "safe": when the rack is wider than the room, start at its left
         edge, so all of it can be scrolled to. */
      justify-content: center;
      justify-content: safe center;
      align-items: flex-end;
      gap: 12px;
      overflow-x: auto;
      /* Room for the shadows, which the scrolling would cut off. */
      padding: 6px 14px 16px;
      margin: -6px -14px -16px;
    }
    .face {
      position: relative;
      flex: none;
      display: flex;
      align-items: stretch;
      gap: 18px;
      padding: 16px 18px 16px 16px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.06);
      background: linear-gradient(180deg, #363b43 0%, #262a30 100%);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.07),
        inset 0 -1px 0 rgba(0, 0, 0, 0.4),
        0 1px 2px rgba(0, 0, 0, 0.2),
        0 4px 12px rgba(0, 0, 0, 0.14);
      color: #aeb4bd;
    }
    :host([compact]) .face {
      gap: 10px;
      padding: 9px 10px 9px 9px;
      border-radius: 10px;
    }
    .side {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 10px;
      padding-inline-end: 16px;
      border-inline-end: 1px solid rgba(255, 255, 255, 0.06);
    }
    :host([compact]) .side {
      gap: 7px;
      padding-inline-end: 8px;
    }
    .unit .side {
      padding-inline-end: 10px;
    }
    .led-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .led,
    .bay-led {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex: none;
      background: var(--led-off);
      box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.5);
    }
    :host([compact]) .led {
      width: 6px;
      height: 6px;
    }
    [data-level="ok"] {
      --led: var(--led-ok);
    }
    [data-level="busy"] {
      --led: var(--led-busy);
    }
    [data-level="warning"] {
      --led: var(--led-warning);
    }
    [data-level="error"] {
      --led: var(--led-error);
    }
    [data-level="unknown"] {
      --led: var(--led-unknown);
    }
    .led[data-level]:not([data-level="off"]),
    .bay-led[data-level] {
      background: var(--led);
      box-shadow: 0 0 6px 1px color-mix(in srgb, var(--led) 65%, transparent);
    }
    .led[data-level="unknown"],
    .bay-led[data-level="unknown"] {
      box-shadow: none;
    }
    [data-level="busy"],
    [data-level="error"] {
      animation: blink 1.4s ease-in-out infinite;
    }
    @keyframes blink {
      50% {
        opacity: 0.35;
      }
    }
    .led-label {
      font-size: 9px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #8d949e;
      white-space: nowrap;
    }
    .unit-name {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      font-size: 10px;
      letter-spacing: 0.12em;
      color: #8d949e;
      white-space: nowrap;
    }
    :host([compact]) .unit-name {
      font-size: 8px;
      letter-spacing: 0.06em;
    }
    .slots,
    .group {
      display: flex;
      align-items: flex-end;
    }
    .slots {
      gap: calc(var(--gap) * 2);
    }
    .group {
      gap: var(--gap);
    }
    .bay {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      width: var(--bay-width);
      height: var(--bay-height);
      padding: 9px 0 7px;
      box-sizing: border-box;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: linear-gradient(180deg, #2d3238 0%, #1e2227 100%);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.05),
        0 1px 0 rgba(0, 0, 0, 0.35);
      color: inherit;
      font: inherit;
      transition:
        transform 0.15s ease,
        border-color 0.15s ease;
    }
    :host([compact]) .bay {
      padding: 6px 0 4px;
      border-radius: 4px;
    }
    .bay.m2 {
      width: var(--m2-width);
      height: var(--m2-height);
      border-radius: 4px;
      background: linear-gradient(180deg, #283a33 0%, #1c2823 100%);
    }
    .bay.m2::after {
      /* The edge connector of an M.2 stick. */
      content: "";
      position: absolute;
      left: 22%;
      right: 22%;
      bottom: -1px;
      height: 3px;
      border-radius: 1px 1px 0 0;
      background: repeating-linear-gradient(90deg, #b59a5b 0 2px, transparent 2px 3px);
      opacity: 0.75;
    }
    button.bay {
      cursor: pointer;
    }
    button.bay:hover {
      transform: translateY(-2px);
      border-color: rgba(255, 255, 255, 0.22);
    }
    .bay:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }
    .bay.selected {
      border-color: var(--primary-color, #03a9f4);
      box-shadow: 0 0 0 1px var(--primary-color, #03a9f4);
    }
    .vent {
      flex: 1;
      width: 58%;
      margin: 8px 0;
      border-radius: 2px;
      background: repeating-linear-gradient(
        180deg,
        rgba(255, 255, 255, 0.07) 0 1px,
        transparent 1px 5px
      );
    }
    :host([compact]) .vent {
      margin: 5px 0;
      background: repeating-linear-gradient(
        180deg,
        rgba(255, 255, 255, 0.07) 0 1px,
        transparent 1px 4px
      );
    }
    .m2 .vent {
      width: 66%;
      background:
        linear-gradient(rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0.35)) center 30% / 70% 18% no-repeat,
        linear-gradient(rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.25)) center 70% / 70% 14% no-repeat;
      border: 1px solid rgba(255, 255, 255, 0.05);
    }
    .bay-label {
      font-size: 10px;
      line-height: 12px;
      font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
      color: #aeb4bd;
      white-space: nowrap;
      max-width: calc(100% - 4px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .m2 .bay-label {
      font-size: 9px;
    }
    :host([compact]) .bay-label {
      font-size: 8px;
      line-height: 10px;
    }
    .model {
      margin-top: 6px;
      font-size: 10px;
      letter-spacing: 0.14em;
      color: #7c838d;
      white-space: nowrap;
    }
    .none {
      align-self: center;
      font-size: 13px;
      color: #8d949e;
    }
    @media (prefers-reduced-motion: reduce) {
      [data-level] {
        animation: none !important;
      }
      .bay {
        transition: none;
      }
    }
  `;
}

if (!customElements.get("asustor-chassis")) {
  customElements.define("asustor-chassis", AsustorChassis);
}

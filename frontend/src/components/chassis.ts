import { LitElement, css, html, nothing, svg, type TemplateResult } from "lit";
import { mdiLan, mdiPower, mdiPulse } from "@mdi/js";
import type { Level } from "../nas.ts";
import { faces, slotNumber, type BayView, type Face, type Slot } from "./chassis-layout.ts";

export type { BayView } from "./chassis-layout.ts";

export interface LedView {
  power: boolean;
  status: Level | "off";
  network: boolean;
}

export interface ChassisLabels {
  power: string;
  status: string;
  network: string;
  /** In place of the bays, when the NAS reports no drives. */
  empty: string;
  /** For a bay with no drive: "Disk 3 · Empty". */
  vacant: string;
  bays: string;
}

type LightLevel = Level | "on" | "off";

// The drawings are in millimetre-like units: a 3.5" tray 32 wide and 120
// tall, an M.2 2280 stick 22 by 80 standing in its socket. Their colours
// are defined once, in DEFS.

/** A Lockerstor tray: latch on top, lever handle, vents, and a lock. */
const TRAY = svg`
  <rect x="0.5" y="0.5" width="31" height="119" rx="2" fill="url(#ac-tray)" stroke="#000" stroke-opacity="0.75" />
  <path d="M2.6 1.3 H29.4" stroke="#fff" stroke-opacity="0.13" stroke-width="0.6" />
  <rect x="2" y="2" width="28" height="15" rx="1.2" fill="url(#ac-block)" />
  <path d="M2.4 17.3 H29.6" stroke="#000" stroke-opacity="0.85" stroke-width="0.8" />
  <rect x="17" y="40" width="12.5" height="64" fill="url(#ac-vent)" />
  <path
    d="M3.5 19.5 H28.5 V38 C28.5 53 16 55 16 68 V104 H3.5 Z"
    fill="url(#ac-lever)"
    stroke="#000"
    stroke-opacity="0.7"
    stroke-width="0.6"
  />
  <path d="M4.2 20.2 V103.4" stroke="#fff" stroke-opacity="0.09" stroke-width="0.6" />
  <path d="M4.2 20.1 H27.8" stroke="#fff" stroke-opacity="0.1" stroke-width="0.5" />
  <rect x="2" y="106" width="28" height="12" rx="1.2" fill="url(#ac-block)" />
  <rect x="4.5" y="108.5" width="8" height="7" rx="0.8" fill="#0f1012" stroke="#fff" stroke-opacity="0.05" stroke-width="0.4" />
  <circle cx="22" cy="112" r="3.8" fill="url(#ac-lock)" stroke="#000" stroke-opacity="0.7" stroke-width="0.5" />
  <path d="M22 109.7 V114.3" stroke="#08090a" stroke-width="1.1" stroke-linecap="round" />
`;

const TRAY_UPRIGHT = html`<svg viewBox="0 0 32 120" aria-hidden="true">${TRAY}</svg>`;
/** A rackmount's tray, on its side with its latch to the right. */
const TRAY_ON_SIDE = html`<svg viewBox="0 0 120 32" aria-hidden="true">
  <g transform="translate(120 0) rotate(90)">${TRAY}</g>
</svg>`;

/** The socket and the standoff an M.2 stick is screwed down to. */
const SOCKET = svg`
  <rect x="0" y="82" width="24" height="7.5" rx="1" fill="url(#ac-socket)" stroke="#fff" stroke-opacity="0.07" stroke-width="0.4" />
  <path d="M2 85.5 H22" stroke="#000" stroke-opacity="0.8" stroke-width="0.8" />
`;
const SCREW = svg`
  <circle cx="12" cy="2.5" r="2.2" fill="url(#ac-screw)" stroke="#000" stroke-opacity="0.7" stroke-width="0.4" />
  <path d="M11.1 2.5 H12.9 M12 1.6 V3.4" stroke="#16181b" stroke-opacity="0.8" stroke-width="0.45" />
`;

/** An M.2 2280 SSD: its label over the NAND, then DRAM and controller, gold contacts in the socket. */
const STICK = html`<svg viewBox="0 0 24 90" aria-hidden="true">
  ${SOCKET}
  <path
    d="M1.8 2.5 H10 A2 2 0 0 0 14 2.5 H22.2 Q23 2.5 23 3.3 V82.5 H1 V3.3 Q1 2.5 1.8 2.5 Z"
    fill="url(#ac-pcb)"
    stroke="#000"
    stroke-opacity="0.7"
    stroke-width="0.5"
  />
  <path d="M1.6 3 H9.6 M14.4 3 H22.4" stroke="#fff" stroke-opacity="0.08" stroke-width="0.4" />
  <rect x="2.4" y="13" width="19.2" height="39" rx="0.6" fill="url(#ac-label)" />
  <path d="M2.8 13.4 H21.2" stroke="#fff" stroke-opacity="0.12" stroke-width="0.4" />
  <path d="M5 18 H16 M5 21 H12.5 M5 24 H14" stroke="#fff" stroke-opacity="0.2" stroke-width="0.8" />
  <path d="M5 30.5 H19" stroke="#fff" stroke-opacity="0.07" stroke-width="0.4" />
  <rect x="5" y="41" width="9" height="6.5" fill="url(#ac-barcode)" />
  <rect x="15.5" y="41" width="4" height="4" rx="0.3" fill="#fff" fill-opacity="0.16" />
  <rect x="6.5" y="55" width="11" height="5.5" rx="0.5" fill="url(#ac-chip)" />
  <rect x="5" y="63.5" width="14" height="13" rx="0.7" fill="url(#ac-chip)" />
  <path d="M3 56 h1.6 M3 58.5 h1.6 M19.4 56 h1.6 M19.4 58.5 h1.6" stroke="#a08a5c" stroke-width="0.9" />
  <rect x="2" y="79" width="14.4" height="3.5" fill="url(#ac-gold)" />
  <rect x="17.6" y="79" width="4.4" height="3.5" fill="url(#ac-gold)" />
  ${SCREW}
</svg>`;

/** An empty M.2 slot: the socket, the standoff, and the stick's outline. */
const NO_STICK = html`<svg viewBox="0 0 24 90" aria-hidden="true">
  <rect
    x="1.25"
    y="2.75"
    width="21.5"
    height="79.5"
    rx="0.8"
    fill="none"
    stroke="#fff"
    stroke-opacity="0.08"
    stroke-width="0.5"
    stroke-dasharray="1.5 1.5"
  />
  ${SOCKET}
  <circle cx="12" cy="2.5" r="1.9" fill="url(#ac-screw)" stroke="#000" stroke-opacity="0.6" stroke-width="0.4" />
  <circle cx="12" cy="2.5" r="0.8" fill="#0b0c0e" />
</svg>`;

/** Gradients and patterns the drawings share, once per chassis. */
const DEFS = html`<svg class="defs" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ac-tray" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2d32" />
      <stop offset="1" stop-color="#16181b" />
    </linearGradient>
    <linearGradient id="ac-block" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#34383e" />
      <stop offset="0.5" stop-color="#25282d" />
      <stop offset="1" stop-color="#1c1e22" />
    </linearGradient>
    <linearGradient id="ac-lever" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#33373d" />
      <stop offset="0.45" stop-color="#24272b" />
      <stop offset="1" stop-color="#1a1c1f" />
    </linearGradient>
    <pattern id="ac-vent" width="2.6" height="5" patternUnits="userSpaceOnUse">
      <rect width="2.6" height="5" fill="#15171a" />
      <rect x="0.7" y="0" width="1.2" height="4.2" rx="0.4" fill="#040505" />
    </pattern>
    <radialGradient id="ac-lock" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#5a5f66" />
      <stop offset="0.55" stop-color="#2c2f34" />
      <stop offset="1" stop-color="#16181b" />
    </radialGradient>
    <linearGradient id="ac-pcb" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1a1e22" />
      <stop offset="0.5" stop-color="#20252a" />
      <stop offset="1" stop-color="#171a1e" />
    </linearGradient>
    <linearGradient id="ac-chip" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3e45" />
      <stop offset="0.12" stop-color="#2a2d33" />
      <stop offset="1" stop-color="#1e2125" />
    </linearGradient>
    <linearGradient id="ac-label" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#30343a" />
      <stop offset="1" stop-color="#25282d" />
    </linearGradient>
    <pattern id="ac-barcode" width="2.6" height="6.5" patternUnits="userSpaceOnUse">
      <rect x="0" width="0.5" height="6.5" fill="#fff" fill-opacity="0.22" />
      <rect x="0.9" width="0.9" height="6.5" fill="#fff" fill-opacity="0.22" />
      <rect x="2.1" width="0.3" height="6.5" fill="#fff" fill-opacity="0.22" />
    </pattern>
    <pattern id="ac-gold" width="1.1" height="4" patternUnits="userSpaceOnUse">
      <rect width="1.1" height="4" fill="#5a4a24" />
      <rect width="0.75" height="4" fill="#d9b765" />
    </pattern>
    <linearGradient id="ac-socket" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#26292e" />
      <stop offset="1" stop-color="#0d0e10" />
    </linearGradient>
    <radialGradient id="ac-screw" cx="0.4" cy="0.35" r="0.8">
      <stop offset="0" stop-color="#9a9fa6" />
      <stop offset="0.6" stop-color="#5c6168" />
      <stop offset="1" stop-color="#34373c" />
    </radialGradient>
  </defs>
</svg>`;

const glyph = (path: string) =>
  html`<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">${svg`<path d=${path}></path>`}</svg>`;

/**
 * The NAS as it looks, drawn from its model and the drives it reports:
 * a tower with its trays (and, apart, the M.2 drives inside it), the flat
 * all-M.2 Flashstor from above, or a rackmount; and each expansion unit
 * beside it. Bays the model has but no drive is in are drawn empty.
 */
export class AsustorChassis extends LitElement {
  static override properties = {
    bays: { attribute: false },
    leds: { attribute: false },
    model: {},
    display: { attribute: false },
    labels: { attribute: false },
    selected: {},
    compact: { type: Boolean, reflect: true },
    interactive: { type: Boolean },
  };

  declare bays: BayView[];
  declare leds: LedView;
  declare model: string;
  /** What the display of a NAS that has one shows: its name and address. */
  declare display: string[];
  declare labels: ChassisLabels;
  declare selected: string | undefined;
  declare compact: boolean;
  declare interactive: boolean;

  constructor() {
    super();
    this.bays = [];
    this.leds = { power: false, status: "off", network: false };
    this.model = "";
    this.display = [];
    this.labels = { power: "Power", status: "Status", network: "LAN", empty: "", vacant: "Empty", bays: "" };
    this.compact = false;
    this.interactive = true;
  }

  protected override render() {
    const [main, ...units] = faces(this.bays, this.model);
    // With no drives at all, say so rather than draw every bay empty.
    const own = this.bays.length ? main : { ...main, slots: [], internal: [] };
    return html`${DEFS}
      <div class="rack" role="group" aria-label=${this.labels.bays}>
        ${this.face(own, true)} ${own.internal.length ? this.board(own.internal) : nothing}
        ${units.map((unit) => this.face(unit, false))}
      </div>`;
  }

  private face(face: Face, main: boolean): TemplateResult {
    switch (face.design) {
      case "flash":
        return this.flash(face);
      case "rack":
        return this.rackmount(face, main);
      default:
        return this.tower(face, main);
    }
  }

  /** The NAS's lights; an expansion unit has its power light alone. */
  private lights(main: boolean, kind: "bar" | "dash") {
    const leds = this.leds;
    const power = this.light(kind, mdiPower, leds.power ? "on" : "off", this.labels.power);
    if (!main) return power;
    return html`${power}${this.light(kind, mdiPulse, leds.status, this.labels.status)}`;
  }

  private networkLight(kind: "bar" | "dash") {
    return this.light(kind, mdiLan, this.leds.network ? "on" : "off", this.labels.network);
  }

  private light(kind: "bar" | "dash", icon: string, level: LightLevel, label: string) {
    return html`<div class="light ${kind}" title=${label}>
      <span class="lamp" data-level=${level}></span>
      ${this.compact ? nothing : glyph(icon)}
    </div>`;
  }

  /** Drivestor, Nimbustor, Lockerstor and the expansion units. */
  private tower(face: Face, main: boolean) {
    return html`<div class="device tower">
      <div class="body">
        <div class="column">
          ${this.lights(main, "bar")}
          <span class="fill"></span>
          ${main ? html`${this.networkLight("bar")}<span class="usb"></span>` : nothing}
        </div>
        <div class="front">
          ${face.lcd
            ? this.lcd()
            : html`<div class="panel gloss">
                ${face.name ? html`<span class="unit-name">${face.name}</span>` : nothing}
              </div>`}
          <div class="well">${face.slots.length ? face.slots.map((slot) => this.drive(slot, "tray")) : this.none()}</div>
          ${this.compact ? nothing : html`<div class="badge">${main ? this.model : ""}</div>`}
        </div>
      </div>
      <div class="feet"></div>
    </div>`;
  }

  /** The display of a Lockerstor, and its four keys. */
  private lcd() {
    const lines = this.compact ? [] : this.display.filter(Boolean).slice(0, 2);
    return html`<div class="panel lcd">
      <div class="screen">${lines.map((line) => html`<span>${line}</span>`)}</div>
      <div class="keys"><i></i><i></i><i></i><i></i></div>
    </div>`;
  }

  /** Flashstor, from above: its M.2 drives shown through the lid. */
  private flash(face: Face) {
    return html`<div class="device flash">
      <div class="slab">
        <div class="ribs"></div>
        <div class="lid">
          <div class="window">${face.slots.length ? face.slots.map((slot) => this.drive(slot, "stick")) : this.none()}</div>
          <div class="lights">${this.lights(true, "dash")}${this.networkLight("dash")}</div>
        </div>
        <div class="plate">${this.compact ? nothing : html`<span class="badge">${this.model}</span>`}</div>
      </div>
    </div>`;
  }

  /** A rackmount, its trays on their side, four across. */
  private rackmount(face: Face, main: boolean) {
    return html`<div class="device rackmount">
      <div class="ear">
        <span class="handle"></span>
        <div class="ear-lights">${this.lights(main, "dash")}${main ? this.networkLight("dash") : nothing}</div>
      </div>
      <div class="well grid">
        ${face.slots.length ? face.slots.map((slot) => this.drive(slot, "tray-side")) : this.none()}
      </div>
      <div class="ear">
        <span class="handle"></span>
        ${this.compact ? nothing : html`<span class="badge">${face.name ?? this.model}</span>`}
      </div>
    </div>`;
  }

  /** M.2 drives inside a tower or rackmount, which its front does not show. */
  private board(bays: BayView[]) {
    return html`<div class="device board">
      <span class="board-name">M.2</span>
      <div class="window">
        ${bays.map((bay) => this.drive({ label: bay.label, name: bay.label, bay }, "stick"))}
      </div>
    </div>`;
  }

  private none() {
    return html`<div class="none">${this.labels.empty}</div>`;
  }

  private drive(slot: Slot, kind: "tray" | "tray-side" | "stick") {
    const bay = slot.bay;
    const art = kind === "stick" ? (bay ? STICK : NO_STICK) : kind === "tray" ? TRAY_UPRIGHT : TRAY_ON_SIDE;
    // An M.2 stick has room for its number only: "M.2-3" shows as "3".
    const number = kind === "stick" ? String(slotNumber(slot.label) ?? slot.label) : slot.label;
    const content = html`${art}<span class="led" data-level=${bay?.level ?? "off"}></span
      ><span class="number">${number}</span>`;
    if (!bay) {
      const description = `${slot.name} · ${this.labels.vacant}`;
      return html`<div class="bay ${kind} empty" title=${description} role="img" aria-label=${description}>
        ${content}
      </div>`;
    }
    const classes = `bay ${kind}${bay.key === this.selected ? " selected" : ""}`;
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
      --led-on: #3d9bff;
      --led-off: #2a2e34;
      --tray-w: 32px;
      --tray-h: 120px;
      --tray-gap: 3px;
      --stick-w: 24px;
      --stick-h: 90px;
      --stick-gap: 8px;
      --column: 30px;
      --panel: 38px;
      --pad: 8px;
      --radius: 6px;
      --print: rgba(255, 255, 255, 0.42);
      /* Matte black plastic, faintly grainy. */
      --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.05 0'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E");
      --matte: var(--grain), linear-gradient(180deg, #2a2d33 0%, #1e2024 10%, #191b1e 100%);
    }
    :host([compact]) {
      --tray-w: 16px;
      --tray-h: 60px;
      --tray-gap: 2px;
      --stick-w: 14px;
      --stick-h: 52.5px;
      --stick-gap: 4px;
      --column: 15px;
      --panel: 14px;
      --pad: 5px;
      --radius: 4px;
    }
    .defs {
      position: absolute;
      width: 0;
      height: 0;
      overflow: hidden;
    }
    /* The NAS, the M.2 drives inside it, and its expansion units, side by
       side; they scroll sideways rather than squeeze when there is no room. */
    .rack {
      display: flex;
      flex-wrap: wrap;
      /* "safe": when the rack is wider than the room, start at its left
         edge, so all of it can be scrolled to. */
      justify-content: center;
      justify-content: safe center;
      align-items: flex-end;
      gap: 14px;
      overflow-x: auto;
      isolation: isolate;
      /* Room for the shadows, which the scrolling would cut off. */
      padding: 6px 14px 16px;
      margin: -6px -14px -16px;
    }
    :host([compact]) .rack {
      gap: 8px;
    }
    .device {
      position: relative;
      flex: none;
    }
    /* Its shadow on what it stands on. */
    .device::after {
      content: "";
      position: absolute;
      z-index: -1;
      left: 4%;
      right: 4%;
      bottom: -7px;
      height: 14px;
      border-radius: 50%;
      background: radial-gradient(closest-side, rgba(0, 0, 0, 0.32), transparent);
    }
    .flash::after,
    .rackmount::after,
    .board::after {
      bottom: -5px;
    }
    .body,
    .slab,
    .rackmount,
    .board {
      border-radius: var(--radius);
      background: var(--matte);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.11),
        inset 0 -1px 0 rgba(0, 0, 0, 0.6),
        inset 1px 0 0 rgba(255, 255, 255, 0.035),
        inset -1px 0 0 rgba(255, 255, 255, 0.035),
        0 0 0 1px rgba(0, 0, 0, 0.6),
        0 10px 22px -8px rgba(0, 0, 0, 0.5);
    }
    /* Tower. */
    .body {
      display: flex;
    }
    .column {
      width: var(--column);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 9px;
      padding: 16px 0 10px;
      border-inline-end: 1px solid rgba(0, 0, 0, 0.6);
      box-shadow: 1px 0 0 rgba(255, 255, 255, 0.03);
    }
    :host([compact]) .column {
      gap: 5px;
      padding: 8px 0 6px;
    }
    .fill {
      flex: 1;
    }
    .light {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }
    .glyph {
      width: 9px;
      height: 9px;
      fill: rgba(255, 255, 255, 0.3);
    }
    .lamp {
      display: block;
      background: var(--led-off);
      box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.6);
    }
    .bar .lamp {
      width: 16px;
      height: 3px;
      border-radius: 2px;
    }
    :host([compact]) .bar .lamp {
      width: 9px;
      height: 2px;
    }
    .dash .lamp {
      width: 2px;
      height: 8px;
      border-radius: 1px;
      transform: skewX(-28deg);
    }
    :host([compact]) .dash .lamp {
      height: 5px;
      width: 1.5px;
    }
    .usb {
      position: relative;
      width: 14px;
      height: 7px;
      border-radius: 1px;
      background: #08090a;
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.09),
        0 1px 0 rgba(255, 255, 255, 0.04);
    }
    .usb::after {
      content: "";
      position: absolute;
      left: 2.5px;
      right: 2.5px;
      top: 2px;
      height: 2px;
      border-radius: 0.5px;
      background: #2a74d6;
    }
    :host([compact]) .usb {
      width: 8px;
      height: 4px;
    }
    :host([compact]) .usb::after {
      left: 1.5px;
      right: 1.5px;
      top: 1px;
      height: 1.5px;
    }
    .front {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: var(--pad);
    }
    :host([compact]) .front {
      gap: 4px;
    }
    .panel {
      position: relative;
      height: var(--panel);
      border-radius: 3px;
      overflow: hidden;
    }
    :host([compact]) .panel {
      border-radius: 2px;
    }
    /* Gloss black, catching the light. */
    .gloss {
      background: linear-gradient(170deg, #2b2e34 0%, #121316 42%, #08090b 100%);
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.06),
        inset 0 1px 0 rgba(255, 255, 255, 0.14);
    }
    .gloss::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(110deg, transparent 38%, rgba(255, 255, 255, 0.07) 39%, transparent 70%);
    }
    .unit-name {
      position: absolute;
      inset-inline-end: 7px;
      bottom: 5px;
      font-size: 8px;
      line-height: 1;
      letter-spacing: 0.16em;
      color: var(--print);
      white-space: nowrap;
    }
    :host([compact]) .unit-name {
      inset-inline-end: 3px;
      bottom: 3px;
      font-size: 6px;
      letter-spacing: 0.08em;
    }
    .lcd {
      display: flex;
      gap: 6px;
      overflow: visible;
    }
    :host([compact]) .lcd {
      gap: 3px;
    }
    .screen {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 0 7px;
      border-radius: 2px;
      background:
        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.25) 0 1px, transparent 1px 2px),
        linear-gradient(180deg, #0f1620 0%, #070a0e 100%);
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.08),
        inset 0 2px 6px rgba(0, 0, 0, 0.85);
      font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
      font-size: 9px;
      line-height: 12px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #c7e6ff;
      text-shadow: 0 0 4px rgba(110, 185, 255, 0.6);
    }
    .screen span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .keys {
      display: grid;
      grid-template-columns: repeat(2, 10px);
      grid-template-rows: repeat(2, 1fr);
      gap: 2px;
    }
    :host([compact]) .keys {
      grid-template-columns: repeat(2, 4px);
      gap: 1px;
    }
    .keys i {
      border-radius: 2px;
      background: linear-gradient(180deg, #30333a, #15171a);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.1),
        0 0 0 0.5px #000;
    }
    :host([compact]) .keys i {
      border-radius: 1px;
    }
    /* The recess the trays slide into. */
    .well {
      display: flex;
      gap: var(--tray-gap);
      padding: 3px;
      border-radius: 3px;
      background: #08090a;
      box-shadow:
        inset 0 1px 3px rgba(0, 0, 0, 0.95),
        0 1px 0 rgba(255, 255, 255, 0.05);
    }
    :host([compact]) .well {
      padding: 2px;
      border-radius: 2px;
    }
    .badge {
      align-self: flex-end;
      height: 9px;
      margin-top: -1px;
      font-size: 7.5px;
      line-height: 9px;
      letter-spacing: 0.22em;
      color: var(--print);
      white-space: nowrap;
    }
    .feet {
      display: flex;
      justify-content: space-between;
      padding: 0 10%;
    }
    .feet::before,
    .feet::after {
      content: "";
      width: 20%;
      height: 4px;
      border-radius: 0 0 3px 3px;
      background: linear-gradient(180deg, #050506, #141518);
    }
    :host([compact]) .feet::before,
    :host([compact]) .feet::after {
      height: 3px;
    }
    /* Flashstor, from above: matte lid, ribbed edge, brushed plate. */
    .slab {
      display: flex;
      overflow: hidden;
      border-radius: calc(var(--radius) + 2px);
    }
    .ribs {
      width: 12px;
      background:
        linear-gradient(90deg, transparent 70%, rgba(0, 0, 0, 0.6)),
        repeating-linear-gradient(90deg, #24272c 0 1.5px, #0b0c0e 1.5px 3px);
    }
    :host([compact]) .ribs {
      width: 6px;
      background:
        linear-gradient(90deg, transparent 70%, rgba(0, 0, 0, 0.6)),
        repeating-linear-gradient(90deg, #24272c 0 1px, #0b0c0e 1px 2px);
    }
    .lid {
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 14px 16px 10px;
    }
    :host([compact]) .lid {
      gap: 5px;
      padding: 7px 8px 5px;
    }
    .window {
      display: flex;
      align-items: flex-end;
      gap: var(--stick-gap);
      padding: 8px 10px 6px;
      border-radius: 4px;
      background:
        radial-gradient(120% 80% at 50% 0%, rgba(255, 255, 255, 0.035), transparent 60%),
        #0a0b0d;
      box-shadow:
        inset 0 2px 6px rgba(0, 0, 0, 0.9),
        inset 0 0 0 1px rgba(0, 0, 0, 0.85),
        0 1px 0 rgba(255, 255, 255, 0.06);
    }
    :host([compact]) .window {
      padding: 4px 5px 3px;
      border-radius: 2px;
    }
    .lights {
      display: flex;
      gap: 11px;
      padding-inline-start: 2px;
    }
    :host([compact]) .lights {
      gap: 5px;
    }
    .lights .light {
      flex-direction: column-reverse;
      gap: 3px;
    }
    .plate {
      position: relative;
      width: 132px;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 10px 12px;
      border-inline-start: 1px solid #000;
      background:
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.045) 0 1px, transparent 1px 2px),
        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 5px),
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.03) 0 1px, transparent 1px 7px),
        linear-gradient(170deg, #34373d 0%, #22252a 45%, #1a1c20 100%);
      box-shadow: inset 1px 0 0 rgba(255, 255, 255, 0.06);
    }
    :host([compact]) .plate {
      width: 52px;
      padding: 5px 6px;
    }
    .plate .badge {
      margin: 0;
    }
    /* Rackmount. */
    .rackmount {
      display: flex;
      align-items: stretch;
      border-radius: 3px;
    }
    .ear {
      width: 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 8px 0;
    }
    :host([compact]) .ear {
      width: 14px;
      gap: 4px;
      padding: 4px 0;
    }
    .ear .handle {
      width: 6px;
      flex: 1;
      max-height: 56px;
      border-radius: 4px;
      box-shadow:
        inset 0 0 0 2px #2c3035,
        inset 0 0 0 3px #0c0d0f;
    }
    :host([compact]) .ear .handle {
      width: 3px;
      box-shadow:
        inset 0 0 0 1px #2c3035,
        inset 0 0 0 1.5px #0c0d0f;
    }
    .ear-lights {
      display: flex;
      gap: 4px;
    }
    :host([compact]) .ear-lights {
      gap: 2px;
    }
    .ear-lights .light {
      flex-direction: column-reverse;
    }
    .ear-lights .glyph {
      display: none;
    }
    .ear .badge {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      height: auto;
      margin: 0;
      align-self: center;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(4, auto);
      align-self: center;
      margin: var(--pad) 0;
    }
    /* M.2 drives inside the NAS, on a board of their own. */
    .board {
      padding: 15px 6px 6px;
    }
    :host([compact]) .board {
      padding: 9px 3px 3px;
    }
    .board-name {
      position: absolute;
      top: 4px;
      inset-inline-start: 8px;
      font-size: 7.5px;
      line-height: 8px;
      letter-spacing: 0.18em;
      color: var(--print);
    }
    :host([compact]) .board-name {
      top: 2px;
      inset-inline-start: 4px;
      font-size: 6px;
      line-height: 6px;
      letter-spacing: 0.1em;
    }
    .board .window {
      background: #0b0d0c;
    }
    /* Lights. */
    [data-level="on"] {
      --led: var(--led-on);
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
    .lamp[data-level]:not([data-level="off"]),
    .led[data-level]:not([data-level="off"]) {
      background: radial-gradient(closest-side, color-mix(in srgb, var(--led) 45%, white), var(--led));
      box-shadow:
        0 0 3px color-mix(in srgb, var(--led) 90%, transparent),
        0 0 8px 1px color-mix(in srgb, var(--led) 45%, transparent);
    }
    [data-level="unknown"] {
      box-shadow: none !important;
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
    /* Bays. */
    .bay {
      position: relative;
      flex: none;
      display: block;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 2px;
      background: none;
      color: inherit;
      font: inherit;
      transition:
        transform 0.15s ease,
        filter 0.15s ease;
    }
    .bay > svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .tray {
      width: var(--tray-w);
      height: var(--tray-h);
    }
    .tray-side {
      width: var(--tray-h);
      height: var(--tray-w);
    }
    .stick {
      width: var(--stick-w);
      height: var(--stick-h);
    }
    button.bay {
      cursor: pointer;
    }
    button.bay:hover {
      transform: translateY(-2px);
      filter: brightness(1.3);
    }
    .bay:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }
    .bay.selected {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 1px;
      filter: brightness(1.25);
    }
    .bay.empty {
      filter: brightness(0.62);
    }
    .led {
      position: absolute;
      background: var(--led-off);
    }
    /* The light in a tray's latch, top left; in a rackmount's, top right. */
    .tray .led {
      left: 15.5%;
      top: 6.2%;
      width: 19%;
      height: 2.6%;
      border-radius: 1px;
    }
    :host([compact]) .tray .led {
      left: 3px;
      top: 3px;
      width: 4px;
      height: 2px;
    }
    .tray-side .led {
      right: 6.2%;
      top: 15.5%;
      width: 2.6%;
      height: 19%;
      border-radius: 1px;
    }
    :host([compact]) .tray-side .led {
      right: 3px;
      top: 3px;
      width: 2px;
      height: 4px;
    }
    /* On a stick, beside its screw. */
    .stick .led {
      left: 13%;
      top: 7.5%;
      width: 4px;
      height: 4px;
      border-radius: 50%;
    }
    :host([compact]) .stick .led {
      left: 1.5px;
      top: 3px;
      width: 3px;
      height: 3px;
    }
    .number {
      position: absolute;
      font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
      font-size: 8px;
      line-height: 1;
      color: rgba(255, 255, 255, 0.55);
      white-space: nowrap;
      pointer-events: none;
    }
    :host([compact]) .number {
      font-size: 6.5px;
    }
    .tray .number {
      right: 11%;
      top: 5%;
      max-width: 42%;
      overflow: hidden;
    }
    :host([compact]) .tray .number {
      right: 2px;
      top: 2px;
    }
    .tray-side .number {
      right: 6%;
      bottom: 14%;
    }
    .stick .number {
      right: 10%;
      top: 6.2%;
    }
    :host([compact]) .stick .number {
      right: 1px;
      top: 2.5px;
      font-size: 5.5px;
    }
    .none {
      align-self: center;
      padding: 8px 12px;
      font-size: 13px;
      color: #8d949e;
      white-space: nowrap;
    }
    :host([compact]) .none {
      padding: 4px 8px;
      font-size: 11px;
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

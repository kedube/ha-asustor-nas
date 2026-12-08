/**
 * The demo page: the panel and the card on made-up NAS (sample.ts), with a
 * stand-in for the `hass` object Home Assistant gives them.
 *
 *   npm run demo, then open http://127.0.0.1:5173
 *
 * /dashboard shows the cards and /asustor the panel. Options, as in
 * /asustor?theme=dark&issues:
 *
 *   theme=dark|light  Home Assistant's dark or light theme (else the system's)
 *   issues            a risky drive, a degraded volume and more
 *   user              a user who is not an administrator
 *   narrow            the phone layout, whatever the window's width
 *   still             no new readings every few seconds
 *   lang=de           a language, by Home Assistant's code for it (else English)
 */

import { html, nothing, render, type TemplateResult } from "lit";
import {
  mdiChartBox,
  mdiCog,
  mdiFormatListBulletedType,
  mdiLightningBolt,
  mdiNas,
  mdiViewDashboard,
} from "@mdi/js";
import type { HassEntity, HomeAssistant, PanelInfo, ValuePart } from "../src/ha.ts";
import type { Nas } from "../src/nas.ts";
import { sample, type DemoEntity } from "./sample.ts";
import "../src/entry-panel.ts";
import "../src/entry-card.ts";

const params = new URLSearchParams(location.search);
const theme = params.get("theme");
const dark =
  theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.classList.toggle("dark", dark);
const language = params.get("lang") ?? "en";
document.documentElement.lang = language;

/** The integration's strings in the demo's language, as Home Assistant would load them. */
async function integrationStrings(code: string): Promise<{ entity: Strings }> {
  try {
    return (await import(`../../custom_components/asustor/translations/${code}.json`)).default;
  } catch {
    const english = await import("../../custom_components/asustor/translations/en.json");
    return english.default as unknown as { entity: Strings };
  }
}

const demo = sample(params.has("issues"));
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Readings that change, as functions of time, so the recorder's history
// and the live states agree.

/** A number in [0, 1) for a seed and a step. */
function noise(seed: number, step: number): number {
  let value = Math.imul(seed ^ step, 0x9e3779b1);
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296;
}

/** Noise that drifts smoothly over `period` milliseconds. */
function drift(seed: number, time: number, period: number): number {
  const position = time / period;
  const step = Math.floor(position);
  const fraction = position - step;
  const ease = fraction * fraction * (3 - 2 * fraction);
  return noise(seed, step) * (1 - ease) + noise(seed, step + 1) * ease;
}

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  }
  return value >>> 0;
}

type Wave = (time: number) => number;

/** How an entity's reading moves around the value in the sample. */
function wave(entity: DemoEntity): Wave | undefined {
  const base = Number(entity.state);
  if (!Number.isFinite(base)) return undefined;
  const seed = hash(entity.entity_id);
  const jitter = (time: number, size: number) => (noise(seed + 7, Math.floor(time / 30_000)) - 0.5) * size;
  switch (entity.translation_key) {
    case "cpu_usage":
    case "cpu_core_usage":
      return (time) => {
        const busy = drift(seed + 1, time, 25 * MINUTE);
        const burst = busy > 0.72 ? ((busy - 0.72) / 0.28) * base * 3 : 0;
        const value = base * (0.55 + 0.9 * drift(seed, time, 4 * MINUTE)) + burst + jitter(time, base * 0.4);
        return Math.round(Math.min(100, Math.max(0.5, value)) * 10) / 10;
      };
    case "memory_usage":
      return (time) => Math.round((base + (drift(seed, time, 2 * HOUR) - 0.5) * 4 + jitter(time, 0.3)) * 10) / 10;
    case "cpu_temperature":
    case "system_temperature":
    case "lan_chip_temperature":
    case "disk_temperature":
      // Slow: a daily swing, and a drift over the better part of an hour.
      return (time) => {
        const daily = Math.sin(((time % DAY) / DAY) * 2 * Math.PI - 2.2) * 2;
        return Math.round(base + daily + (drift(seed, time, 45 * MINUTE) - 0.5) * 2.5);
      };
    case "network_download":
    case "network_upload":
      if (base === 0) return undefined;
      return (time) => {
        const session = drift(seed + 3, time, 14 * MINUTE);
        const burst = session > 0.6 ? ((session - 0.6) / 0.4) * base * 2.4 : 0;
        const value = base * (0.15 + 0.5 * drift(seed, time, 3 * MINUTE)) + burst + jitter(time, base * 0.2);
        return Math.round(Math.max(0, value) * 100) / 100;
      };
    case "fan_speed":
      return (time) => Math.round(base + (drift(seed, time, 10 * MINUTE) - 0.5) * 70);
    default:
      return undefined;
  }
}

const waves = new Map<string, Wave>();
for (const entity of demo.entities) {
  const reading = wave(entity);
  if (reading) waves.set(entity.entity_id, reading);
}

// The stand-in for Home Assistant.

const start = new Date().toISOString();
const states: Record<string, HassEntity> = {};
for (const entity of demo.entities) {
  if (entity.disabled) continue;
  const reading = waves.get(entity.entity_id);
  states[entity.entity_id] = {
    entity_id: entity.entity_id,
    state: reading ? String(reading(Date.now())) : entity.state,
    attributes: entity.attributes,
    last_changed: start,
    last_updated: start,
  };
}

const registry = (entities: DemoEntity[]): HomeAssistant["entities"] =>
  Object.fromEntries(
    entities
      .filter((entity) => !entity.disabled)
      .map((entity) => [
        entity.entity_id,
        {
          entity_id: entity.entity_id,
          device_id: entity.device_id,
          translation_key: entity.translation_key,
          platform: "asustor",
          display_precision: entity.display_precision,
        },
      ]),
  );

type Strings = Record<string, Record<string, { name?: string; state?: Record<string, string> }>>;
const entityStrings = (await integrationStrings(language)).entity;

const BINARY_STATES: Record<string, [string, string]> = {
  problem: ["Problem", "OK"],
  connectivity: ["Connected", "Disconnected"],
  power: ["Power detected", "No power"],
};

const dateTime = new Intl.DateTimeFormat(language, {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** A state as Home Assistant shows it, in parts, as `formatEntityStateToParts` does. */
function stateToParts(entity: HassEntity, state = entity.state): ValuePart[] {
  const value = (text: string): ValuePart[] => [{ type: "value", value: text }];
  if (state === "unavailable") return value("Unavailable");
  if (state === "unknown") return value("Unknown");
  const domain = entity.entity_id.split(".")[0];
  const attributes = entity.attributes;
  const key = hass.entities[entity.entity_id]?.translation_key;
  const translated = key ? entityStrings[domain]?.[key]?.state?.[state] : undefined;
  if (translated) return value(translated);
  switch (domain) {
    case "sensor": {
      if (attributes.device_class === "timestamp") return value(dateTime.format(new Date(state)));
      const number = Number(state);
      if (state.trim() === "" || !Number.isFinite(number)) return value(state);
      const precision = hass.entities[entity.entity_id]?.display_precision;
      const text = new Intl.NumberFormat(
        language,
        precision === undefined
          ? { maximumFractionDigits: Number.isInteger(number) ? 0 : 3 }
          : { minimumFractionDigits: precision, maximumFractionDigits: precision },
      ).format(number);
      const unit: string | undefined = attributes.unit_of_measurement;
      if (!unit) return value(text);
      return [
        { type: "value", value: text },
        { type: "literal", value: unit === "%" || unit === "°" ? "" : " " },
        { type: "unit", value: unit },
      ];
    }
    case "binary_sensor": {
      const [on, off] = BINARY_STATES[attributes.device_class] ?? ["On", "Off"];
      return value(state === "on" ? on : off);
    }
    case "update":
      if (attributes.in_progress) return value("Installing");
      return value(state === "on" ? "Update available" : "Up-to-date");
    case "button":
      return value(dateTime.format(new Date(state)));
    default:
      return value(state === "on" ? "On" : state === "off" ? "Off" : state);
  }
}

type Listener = (message: { nas: Nas[] }) => void;
const listeners = new Set<Listener>();

function publish(): void {
  for (const listener of listeners) listener({ nas: structuredClone(demo.nas) });
}

let hass: HomeAssistant = {
  states,
  entities: registry(demo.entities),
  devices: Object.fromEntries(demo.devices.map((device) => [device.id, device])),
  language,
  locale: { language, number_format: "language", time_format: "language", time_zone: "server" },
  themes: { darkMode: dark },
  user: { id: "demo", name: "Demo", is_admin: !params.has("user") },
  config: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  connection: {
    subscribeMessage<T>(callback: (message: T) => void, message: Record<string, unknown>) {
      if (message.type !== "asustor/subscribe") {
        return Promise.reject(new Error(`Unknown command ${String(message.type)}`));
      }
      const listener = callback as unknown as Listener;
      listeners.add(listener);
      // As the integration does, the first message comes at once.
      setTimeout(() => listener({ nas: structuredClone(demo.nas) }), 120);
      return Promise.resolve(() => {
        listeners.delete(listener);
      });
    },
  },
  callService: (domain, service, _data, target) => callService(domain, service, target?.entity_id),
  callWS: <T>(message: Record<string, unknown>) => callWS(message) as Promise<T>,
  formatEntityState: (entity, state) =>
    stateToParts(entity, state)
      .map((part) => part.value)
      .join(""),
  formatEntityStateToParts: stateToParts,
};

/** Change states, as Home Assistant does: a new `hass` with new state objects. */
function setStates(changes: Record<string, { state?: string; attributes?: Record<string, unknown> }>): void {
  const now = new Date().toISOString();
  const next = { ...hass.states };
  for (const [entityId, change] of Object.entries(changes)) {
    const old = next[entityId];
    if (!old) continue;
    const state = change.state ?? old.state;
    next[entityId] = {
      ...old,
      state,
      attributes: { ...old.attributes, ...change.attributes },
      last_changed: state === old.state ? old.last_changed : now,
      last_updated: now,
    };
  }
  hass = { ...hass, states: next };
  update();
}

function callWS(message: Record<string, unknown>): Promise<unknown> {
  if (message.type !== "history/history_during_period") {
    return Promise.reject(new Error(`Unknown command ${String(message.type)}`));
  }
  const now = Date.now();
  const begin = Date.parse(String(message.start_time));
  const step = now - begin > 2 * HOUR ? 2 * MINUTE : 30 * SECOND;
  const result: Record<string, { s: string; lu: number }[]> = {};
  for (const entityId of message.entity_ids as string[]) {
    const state = hass.states[entityId];
    if (!state) continue;
    const reading = waves.get(entityId);
    const points: { s: string; lu: number }[] = [];
    if (reading) {
      for (let time = Math.ceil(begin / step) * step; time < now - step / 2; time += step) {
        points.push({ s: String(reading(time)), lu: time / 1000 });
      }
    }
    points.push({ s: state.state, lu: Date.parse(state.last_updated) / 1000 });
    result[entityId] = points;
  }
  // The recorder takes a moment.
  return new Promise((resolve) => setTimeout(() => resolve(result), 250));
}

/** Find the app of a switch or update entity, to change the snapshot too. */
function appOf(entityId: string) {
  for (const nas of demo.nas) {
    for (const app of nas.apps) {
      if (Object.values(app.entities).includes(entityId)) return app;
    }
  }
  return undefined;
}

async function callService(domain: string, service: string, target: string | string[] | undefined): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 400));
  const entityId = Array.isArray(target) ? target[0] : target;
  if (!entityId || !hass.states[entityId]) throw new Error(`Entity ${entityId} not found`);
  if (domain === "switch" && (service === "turn_on" || service === "turn_off")) {
    const on = service === "turn_on";
    const app = appOf(entityId);
    if (app) {
      app.enabled = on;
      app.status = on ? "enabled" : "disabled";
    }
    setStates({ [entityId]: { state: on ? "on" : "off" } });
    publish();
    return;
  }
  if (domain === "button" && service === "press") {
    setStates({ [entityId]: { state: new Date().toISOString() } });
    return;
  }
  if (domain === "update" && service === "install") {
    setStates({ [entityId]: { attributes: { in_progress: true } } });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const latest = hass.states[entityId].attributes.latest_version;
    const app = appOf(entityId);
    if (app) {
      app.installed_version = latest;
      app.update_available = false;
    }
    setStates({ [entityId]: { state: "off", attributes: { in_progress: false, installed_version: latest } } });
    publish();
    return;
  }
  throw new Error(`The demo does not do ${domain}.${service}`);
}

/** Turn on an entity that is off, as from its settings in Home Assistant. */
function enable(entityId: string): void {
  const entity = demo.entities.find((item) => item.entity_id === entityId);
  if (!entity) return;
  entity.disabled = false;
  const now = new Date().toISOString();
  const reading = waves.get(entityId);
  hass = {
    ...hass,
    entities: registry(demo.entities),
    states: {
      ...hass.states,
      [entityId]: {
        entity_id: entityId,
        state: reading ? String(reading(Date.now())) : entity.state,
        attributes: entity.attributes,
        last_changed: now,
        last_updated: now,
      },
    },
  };
  update();
}

// New readings every few seconds, as polls would bring.
if (!params.has("still")) {
  setInterval(() => {
    const now = Date.now();
    const changes: Record<string, { state: string }> = {};
    for (const [entityId, reading] of waves) {
      if (hass.states[entityId]) changes[entityId] = { state: String(reading(now)) };
    }
    setStates(changes);
  }, 5 * SECOND);
}

// The page around the panel and cards: Home Assistant's sidebar, a
// dashboard, the entity dialog and the toasts.

/** Home Assistant's card frame, which the card draws in. */
class HaCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host {
        display: block;
        position: relative;
        box-sizing: border-box;
        background: var(--ha-card-background, var(--card-background-color));
        border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color));
        border-radius: var(--ha-card-border-radius, 12px);
        color: var(--primary-text-color);
      }
    </style><slot></slot>`;
  }
}
if (!customElements.get("ha-card")) customElements.define("ha-card", HaCard);

const PANEL: PanelInfo = { url_path: "asustor", title: "Asustor NAS", config: {} };
const narrowQuery = matchMedia("(max-width: 870px)");
narrowQuery.addEventListener("change", () => update());
const narrow = () => params.has("narrow") || narrowQuery.matches;

const cards = new Map<string, HTMLElement & { hass?: HomeAssistant; setConfig(config: object): void }>();
const CARDS: [string, Record<string, unknown>][] = [
  ["studio", { device_id: "device_studio_nas" }],
  ["flash", { device_id: "device_flash_nas" }],
  ["bays", { device_id: "device_studio_nas", name: "Drive bays", show_resources: false, show_volumes: false, show_network: false }],
];
for (const [key, config] of CARDS) {
  const card = document.createElement("asustor-nas-card") as HTMLElement & {
    hass?: HomeAssistant;
    setConfig(config: object): void;
  };
  card.setConfig({ type: "custom:asustor-nas-card", ...config });
  cards.set(key, card);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(message: string): void {
  const element = document.querySelector<HTMLElement>("#toast")!;
  element.textContent = message;
  element.classList.add("shown");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("shown"), 4000);
}

function moreInfo(entityId: string): void {
  const dialog = document.querySelector<HTMLDialogElement>("#more-info")!;
  const draw = () => {
    const state = hass.states[entityId];
    const entity = demo.entities.find((item) => item.entity_id === entityId);
    const domain = entityId.split(".")[0];
    const name = String(entity?.attributes.friendly_name ?? entityId);
    render(
      html`<form method="dialog">
        <h2>${name}</h2>
        <p class="id">${entityId}</p>
        ${state
          ? html`<p class="state">${hass.formatEntityState!(state)}</p>
              ${state.attributes.installed_version
                ? html`<p>Installed ${state.attributes.installed_version}, latest ${state.attributes.latest_version}</p>`
                : nothing}`
          : html`<p>This entity is turned off. Turn it on to use it.</p>`}
        <div class="actions">
          ${!state ? html`<button type="button" @click=${() => (enable(entityId), draw())}>Turn on</button>` : nothing}
          ${state && domain === "switch"
            ? html`<button
                type="button"
                @click=${() => callService("switch", state.state === "on" ? "turn_off" : "turn_on", entityId).then(draw)}
              >
                Turn ${state.state === "on" ? "off" : "on"}
              </button>`
            : nothing}
          ${state && domain === "update" && state.state === "on" && !state.attributes.in_progress
            ? html`<button type="button" @click=${() => (callService("update", "install", entityId).then(draw), setTimeout(draw))}>
                Install
              </button>`
            : nothing}
          ${state && domain === "button"
            ? html`<button type="button" @click=${() => callService("button", "press", entityId).then(draw)}>Press</button>`
            : nothing}
          <button value="close">Close</button>
        </div>
      </form>`,
      dialog,
    );
  };
  draw();
  if (!dialog.open) dialog.showModal();
}

window.addEventListener("hass-more-info", (event) => {
  const entityId = (event as CustomEvent<{ entityId?: string }>).detail?.entityId;
  if (entityId) moreInfo(entityId);
});
window.addEventListener("hass-notification", (event) => {
  toast((event as CustomEvent<{ message: string }>).detail.message);
});
window.addEventListener("hass-toggle-menu", () => toast("Home Assistant would open its menu here."));

let lastPath = location.pathname;
window.addEventListener("location-changed", () => {
  const path = location.pathname;
  if (!path.startsWith("/asustor") && !path.startsWith("/dashboard")) {
    // A page of Home Assistant's own, such as a device's.
    history.replaceState(null, "", lastPath);
    toast(`In Home Assistant, this opens ${path}`);
    return;
  }
  lastPath = path;
  update();
});
window.addEventListener("popstate", () => update());

function go(path: string): (event: MouseEvent) => void {
  return (event) => {
    event.preventDefault();
    history.pushState(null, "", path + location.search);
    window.dispatchEvent(new CustomEvent("location-changed"));
  };
}

const SIDEBAR: [string, string, string][] = [
  ["Overview", mdiViewDashboard, "/dashboard"],
  ["Energy", mdiLightningBolt, ""],
  ["Logbook", mdiFormatListBulletedType, ""],
  ["History", mdiChartBox, ""],
  ["Asustor NAS", mdiNas, "/asustor"],
];

const svg = (path: string) =>
  html`<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d=${path}></path></svg>`;

function sidebar(current: string): TemplateResult {
  const item = ([label, path, href]: [string, string, string]) =>
    html`<a
      class="ha-item ${href && current.startsWith(href) ? "selected" : ""}"
      href=${href || "#"}
      title=${label}
      @click=${href ? go(href) : (event: Event) => (event.preventDefault(), toast(`${label} is not part of the demo.`))}
      >${svg(path)}</a
    >`;
  return html`<aside class="ha-sidebar">
    <div class="ha-logo">HA</div>
    ${SIDEBAR.map(item)}
    <div class="ha-spacer"></div>
    ${item(["Settings", mdiCog, ""])}
  </aside>`;
}

function dashboard(): TemplateResult {
  for (const card of cards.values()) card.hass = hass;
  return html`<div class="dashboard">
    <header class="ha-toolbar">Home</header>
    <div class="sections">
      ${[...cards.values()].map((card) => html`<div class="section">${card}</div>`)}
    </div>
  </div>`;
}

function update(): void {
  const path = location.pathname;
  const isPanel = path.startsWith("/asustor");
  const route = { prefix: "/asustor", path: path.slice("/asustor".length) };
  render(
    html`${narrow() ? nothing : sidebar(path)}
      <main class="ha-main">
        ${isPanel
          ? html`<asustor-panel .hass=${hass} .narrow=${narrow()} .route=${route} .panel=${PANEL}></asustor-panel>`
          : dashboard()}
      </main>`,
    document.querySelector("#app")!,
  );
}

if (!location.pathname.startsWith("/asustor") && !location.pathname.startsWith("/dashboard")) {
  history.replaceState(null, "", `/dashboard${location.search}`);
}
lastPath = location.pathname;
update();

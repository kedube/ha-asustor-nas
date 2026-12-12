/** What the panel and card both show of a NAS, worked out once. */

import type { HomeAssistant } from "./ha.ts";
import type { BayView, ChassisLabels, LedView } from "./components/chassis.ts";
import { localize, type StringKey } from "./localize.ts";
import { formatGigabytes, formatNumber, formatState, stateParts } from "./format.ts";
import {
  badDiskState,
  bayLabel,
  diskLevel,
  enclosures,
  entityState,
  hasValue,
  isM2,
  nasLevel,
  type Disk,
  type Issue,
  type Level,
  type Nas,
} from "./nas.ts";

export function levelText(hass: HomeAssistant, level: Level): string {
  return localize(hass, `level.${level}` as StringKey);
}

/** An entity's state as Home Assistant shows it, else the reading, else "—". */
export function entityText(
  hass: HomeAssistant,
  entityId: string | undefined,
  fallback?: string | null,
): string {
  const state = entityState(hass, entityId);
  if (hasValue(state)) return formatState(hass, state);
  return fallback ?? "—";
}

export function temperatureText(
  hass: HomeAssistant,
  entityId: string | undefined,
  celsius: number | null | undefined,
): string | undefined {
  const state = entityState(hass, entityId);
  if (hasValue(state)) return formatState(hass, state);
  if (celsius == null) return undefined;
  return `${formatNumber(celsius, hass.locale, { maximumFractionDigits: 0 })} °C`;
}

/** Each temperature sensor keeps its colour on every chart. */
export const TEMPERATURE_COLORS = {
  cpu_temperature: "var(--nas-series-1)",
  system_temperature: "var(--nas-series-2)",
  lan_chip_temperature: "var(--nas-series-3)",
} as const;

export interface MainTemperature {
  kind: "system_temperature" | "cpu_temperature";
  entityId: string | undefined;
  raw: number | null;
  color: string;
}

/**
 * The one temperature to show for a NAS: the system's, else the
 * processor's. An entity wins over a bare reading, since it has a history.
 */
export function mainTemperature(nas: Nas): MainTemperature {
  const sensor = (kind: MainTemperature["kind"]): MainTemperature => ({
    kind,
    entityId: nas.entities[kind],
    raw: nas.resources[kind],
    color: TEMPERATURE_COLORS[kind],
  });
  const system = sensor("system_temperature");
  const cpu = sensor("cpu_temperature");
  if (system.entityId) return system;
  if (cpu.entityId) return cpu;
  return system.raw != null ? system : cpu;
}

export function diskTemperature(hass: HomeAssistant, disk: Disk): string | undefined {
  return temperatureText(hass, disk.entities.disk_temperature, disk.temperature);
}

export function diskCapacity(hass: HomeAssistant, disk: Disk): string | undefined {
  return formatGigabytes(disk.size_gb, hass.locale);
}

/** A drive's state for a list: what the NAS says, or what is wrong. */
export function diskStateText(hass: HomeAssistant, disk: Disk): string {
  const level = diskLevel(disk);
  const status = entityText(hass, disk.entities.disk_status, disk.status ?? levelText(hass, level));
  if (disk.problem !== true || badDiskState(disk.status)) return status;
  if (disk.smart_ok === false && disk.smart_status) {
    return localize(hass, "drive.smart_state", {
      state: entityText(hass, disk.entities.disk_smart_status, disk.smart_status),
    });
  }
  return levelText(hass, level);
}

/** An issue's message, with its entity's state as Home Assistant words it. */
export function issueText(hass: HomeAssistant, issue: Issue): string {
  const values = { ...issue.values };
  const state = entityState(hass, issue.entity);
  if (hasValue(state)) values.state = formatState(hass, state);
  return localize(hass, issue.message as StringKey, values);
}

export function bayViews(hass: HomeAssistant, nas: Nas): BayView[] {
  return enclosures(nas.disks).flatMap((unit) =>
    unit.disks.map((disk) => {
      const level = diskLevel(disk);
      return {
        key: disk.key,
        label: bayLabel(disk.bay),
        description: [
          disk.bay,
          disk.model,
          diskCapacity(hass, disk),
          diskTemperature(hass, disk),
          levelText(hass, level),
        ]
          .filter(Boolean)
          .join(" · "),
        level,
        form: isM2(disk) ? "m2" : "drive",
        enclosure: unit.name,
      };
    }),
  );
}

export function ledView(nas: Nas): LedView {
  return {
    power: nas.online,
    status: nas.online ? nasLevel(nas) : "off",
    network: nas.online && nas.interfaces.some((port) => port.link_up),
  };
}

export function chassisLabels(hass: HomeAssistant): ChassisLabels {
  return {
    power: localize(hass, "led.power"),
    status: localize(hass, "led.status"),
    network: localize(hass, "led.network"),
    empty: localize(hass, "chassis.empty"),
    vacant: localize(hass, "chassis.vacant"),
    bays: localize(hass, "chassis.label"),
  };
}

/**
 * What the display of a NAS that has one shows, as ADM sets it by default:
 * its host name and its address.
 */
export function chassisDisplay(nas: Nas): string[] {
  const port = nas.interfaces.find((item) => item.link_up && item.ipv4) ?? nas.interfaces.find((item) => item.ipv4);
  return [nas.system.hostname ?? nas.title, port?.ipv4 ?? ""].filter(Boolean);
}

/** The NAS's name, as the user named its device. */
export function nasName(hass: HomeAssistant, nas: Nas): string {
  const device = nas.device_id ? hass.devices[nas.device_id] : undefined;
  return device?.name_by_user || device?.name || nas.title;
}

/** Sum of a reading across ports, from entities where they exist. */
export function totalRate(
  hass: HomeAssistant,
  nas: Nas,
  direction: "rx" | "tx",
): { value: number; unit: string } | undefined {
  const key = direction === "rx" ? "network_download" : "network_upload";
  let total = 0;
  let unit: string | undefined;
  let found = false;
  for (const port of nas.interfaces) {
    const state = entityState(hass, port.entities[key]);
    if (hasValue(state) && Number.isFinite(Number(state.state))) {
      const stateUnit = state.attributes.unit_of_measurement ?? "";
      if (unit !== undefined && stateUnit !== unit) return undefined;
      unit = stateUnit;
      total += Number(state.state);
      found = true;
    }
  }
  return found ? { value: total, unit: unit ?? "" } : undefined;
}

export interface MetricValue {
  value: string;
  unit: string;
}

/** An entity's value split for display, else a reading, else a dash. */
export function metricValue(
  hass: HomeAssistant,
  entityId: string | undefined,
  raw: number | null | undefined,
  rawUnit: string,
): MetricValue {
  const state = entityState(hass, entityId);
  if (hasValue(state)) return stateParts(hass, state);
  if (raw == null) return { value: "—", unit: "" };
  return { value: formatNumber(raw, hass.locale, { maximumFractionDigits: 1 }), unit: rawUnit };
}

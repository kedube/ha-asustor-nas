/**
 * Formatting of numbers, sizes, times and entity states, following the
 * language and number format the user chose in Home Assistant.
 */

import type { FrontendLocaleData, HomeAssistant, HassEntity } from "./ha.ts";
import { hasValue } from "./nas.ts";

/** The locale to format numbers in, from Home Assistant's number format. */
export function numberLocale(locale: FrontendLocaleData): string | string[] | undefined {
  switch (locale.number_format) {
    case "comma_decimal":
      return ["en-US", "en"];
    case "decimal_comma":
      return ["de", "es", "it"];
    case "space_comma":
      return ["fr", "sv", "cs"];
    case "system":
      return undefined;
    default:
      return locale.language;
  }
}

export function formatNumber(
  value: number,
  locale: FrontendLocaleData,
  options: Intl.NumberFormatOptions = {},
): string {
  if (locale.number_format === "none") return String(value);
  return new Intl.NumberFormat(numberLocale(locale), options).format(value);
}

/** Fraction digits that keep a few significant digits: 1.23, 12.3, 123. */
function digits(value: number): Intl.NumberFormatOptions {
  const size = Math.abs(value);
  const fraction = size >= 100 || size === 0 ? 0 : size >= 10 ? 1 : 2;
  return { maximumFractionDigits: fraction, minimumFractionDigits: 0 };
}

const BYTE_UNITS = ["B", "kB", "MB", "GB", "TB", "PB"];

/** A size in bytes, in decimal units as drives are sold: "3.84 TB". */
export function formatBytes(bytes: number, locale: FrontendLocaleData): string {
  let value = bytes;
  let unit = 0;
  while (Math.abs(value) >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${formatNumber(value, locale, digits(value))} ${BYTE_UNITS[unit]}`;
}

const BINARY_UNITS = ["MiB", "GiB", "TiB"];

/** Memory, in binary units as the NAS and Home Assistant count it: "16 GiB". */
export function formatMebibytes(mebibytes: number, locale: FrontendLocaleData): string {
  let value = mebibytes;
  let unit = 0;
  while (Math.abs(value) >= 1024 && unit < BINARY_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatNumber(value, locale, digits(value))} ${BINARY_UNITS[unit]}`;
}

export function formatGigabytes(
  gigabytes: number | null | undefined,
  locale: FrontendLocaleData,
): string | undefined {
  return gigabytes == null ? undefined : formatBytes(gigabytes * 1e9, locale);
}

/** A data rate in bytes per second: "1.2 MB/s". */
export function formatRate(bytesPerSecond: number, locale: FrontendLocaleData): string {
  return `${formatBytes(bytesPerSecond, locale)}/s`;
}

/** A link speed in megabits per second: "2.5 Gbit/s". */
export function formatLinkSpeed(mbps: number, locale: FrontendLocaleData): string {
  if (mbps >= 1000) {
    return `${formatNumber(mbps / 1000, locale, { maximumFractionDigits: 1 })} Gbit/s`;
  }
  return `${formatNumber(mbps, locale)} Mbit/s`;
}

export function formatPercent(value: number, locale: FrontendLocaleData): string {
  return formatNumber(value / 100, locale, {
    style: "percent",
    maximumFractionDigits: value < 10 && value > 0 ? 1 : 0,
  });
}

/** How long something lasted, to the two largest units: "12 d 4 h". */
export function formatDuration(seconds: number, locale: FrontendLocaleData): string {
  const parts: [number, Intl.NumberFormatOptions["unit"]][] = [
    [Math.floor(seconds / 86400), "day"],
    [Math.floor((seconds % 86400) / 3600), "hour"],
    [Math.floor((seconds % 3600) / 60), "minute"],
  ];
  const first = parts.findIndex(([amount]) => amount > 0);
  if (first === -1) {
    return formatUnit(Math.max(0, Math.round(seconds)), "second", locale);
  }
  return parts
    .slice(first, first + 2)
    .filter(([amount]) => amount > 0)
    .map(([amount, unit]) => formatUnit(amount, unit, locale))
    .join(" ");
}

function formatUnit(
  amount: number,
  unit: Intl.NumberFormatOptions["unit"],
  locale: FrontendLocaleData,
): string {
  return new Intl.NumberFormat(locale.language, {
    style: "unit",
    unit,
    unitDisplay: "narrow",
  }).format(amount);
}

const RELATIVE_STEPS: [number, Intl.RelativeTimeFormatUnit][] = [
  [60, "second"],
  [60, "minute"],
  [24, "hour"],
  [7, "day"],
  [4.35, "week"],
  [12, "month"],
  [Number.POSITIVE_INFINITY, "year"],
];

/** "5 minutes ago", "in 2 hours". */
export function formatRelative(
  time: string | number | Date,
  locale: FrontendLocaleData,
  now = Date.now(),
): string {
  let value = (new Date(time).getTime() - now) / 1000;
  const format = new Intl.RelativeTimeFormat(locale.language, { numeric: "auto" });
  for (const [size, unit] of RELATIVE_STEPS) {
    // Round first, so 59.6 minutes reads "in 1 hour", not "in 60 minutes".
    if (Math.abs(Math.round(value)) < size) return format.format(Math.round(value), unit);
    value /= size;
  }
  return format.format(Math.round(value), "year");
}

export function formatDateTime(time: string | number | Date, hass: HomeAssistant): string {
  return new Intl.DateTimeFormat(hass.locale.language, {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: hour12(hass.locale),
    timeZone: timeZone(hass),
  }).format(new Date(time));
}

export function formatTime(time: number, hass: HomeAssistant): string {
  return new Intl.DateTimeFormat(hass.locale.language, {
    hour: "numeric",
    minute: "2-digit",
    hour12: hour12(hass.locale),
    timeZone: timeZone(hass),
  }).format(new Date(time));
}

function hour12(locale: FrontendLocaleData): boolean | undefined {
  if (locale.time_format === "12") return true;
  if (locale.time_format === "24") return false;
  return undefined;
}

/** Home Assistant's time zone, unless the user chose the browser's. */
function timeZone(hass: HomeAssistant): string | undefined {
  return hass.locale.time_zone === "local" ? undefined : hass.config.time_zone;
}

/** An entity's state as Home Assistant shows it: value, unit and all. */
export function formatState(hass: HomeAssistant, state: HassEntity): string {
  if (hass.formatEntityState) return hass.formatEntityState(state);
  const unit = state.attributes.unit_of_measurement;
  return unit ? `${state.state} ${unit}` : state.state;
}

/** An entity's state split into its value and its unit. */
export function stateParts(
  hass: HomeAssistant,
  state: HassEntity,
): { value: string; unit: string } {
  if (hass.formatEntityStateToParts) {
    const parts = hass.formatEntityStateToParts(state);
    const value = parts
      .filter((part) => part.type !== "unit")
      .map((part) => part.value)
      .join("")
      .trim();
    const unit = parts.find((part) => part.type === "unit")?.value ?? "";
    return { value, unit };
  }
  const unit: string = state.attributes.unit_of_measurement ?? "";
  const number = Number(state.state);
  if (!hasValue(state) || !Number.isFinite(number)) {
    return { value: formatState(hass, state), unit: "" };
  }
  const precision = hass.entities[state.entity_id]?.display_precision;
  const options: Intl.NumberFormatOptions =
    precision === undefined
      ? digits(number)
      : { minimumFractionDigits: precision, maximumFractionDigits: precision };
  return { value: formatNumber(number, hass.locale, options), unit };
}

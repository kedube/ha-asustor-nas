/**
 * What the integration sends about each NAS (the "asustor/subscribe"
 * WebSocket command), and what the panel and card work out from it.
 *
 * Readings are those of the last poll. Each item also names the entities
 * that show its readings; where an entity exists its state is shown instead,
 * so units and number formats follow the user's settings.
 */

import type { HomeAssistant, HassEntity } from "./ha.ts";

export type EntityIds = Record<string, string>;

export interface SystemInfo {
  serial: string;
  model: string | null;
  hostname: string | null;
  adm_version: string | null;
  bios_version: string | null;
  cpu_model: string | null;
  memory_total_mb: number | null;
  boot_time: string | null;
  update_available: boolean | null;
  latest_adm_version: string | null;
  mac: string | null;
  can_suspend: boolean | null;
  can_wake_on_lan: boolean | null;
}

export interface Resources {
  cpu_usage: number | null;
  cpu_temperature: number | null;
  system_temperature: number | null;
  lan_chip_temperature: number | null;
  memory_total_mb: number | null;
  memory_free_mb: number | null;
  memory_used_percent: number | null;
}

export interface Firmware {
  installed_version: string | null;
  latest_version: string | null;
  release_url: string | null;
  updating: boolean;
  update_progress: number | null;
}

export interface Ups {
  manufacturer: string | null;
  model: string | null;
  battery_charge: number | null;
  runtime_seconds: number | null;
  status: string | null;
  load_percent: number | null;
  on_battery: boolean | null;
}

interface Item {
  key: string;
  entities: EntityIds;
}

export interface Disk extends Item {
  bay: string;
  model: string | null;
  serial: string | null;
  firmware: string | null;
  kind: string | null;
  status: string | null;
  smart_status: string | null;
  temperature: number | null;
  size_gb: number | null;
  life_left: number | null;
  written_gb: number | null;
  error: string | null;
  bad_blocks: boolean | null;
  critical_warning: number | null;
  number: number | null;
  problem: boolean | null;
  smart_ok: boolean | null;
  device_id: string | null;
}

export interface Volume extends Item {
  name: string;
  raid_level: string | null;
  status: string | null;
  file_system: string | null;
  total_gb: number | null;
  free_gb: number | null;
  used_gb: number | null;
  used_percent: number | null;
  sync_progress: number | null;
  degraded: boolean | null;
}

export interface Port extends Item {
  name: string;
  mac: string | null;
  ipv4: string | null;
  ipv6: string | null;
  link_up: boolean | null;
  speed_mbps: number | null;
  rx_bytes: number | null;
  tx_bytes: number | null;
  rx_rate: number | null;
  tx_rate: number | null;
}

export interface Fan extends Item {
  rpm: number;
}

export interface Core extends Item {
  usage: number;
}

export interface App extends Item {
  name: string;
  package: string;
  installed_version: string | null;
  latest_version: string | null;
  enabled: boolean | null;
  status: string | null;
  progress: number | null;
  update_available: boolean;
}

export interface BackupJob extends Item {
  kind: string;
  name: string;
  status: string | null;
  last_run: string | null;
  next_run: string | null;
  progress: number | null;
}

export interface SyncConnection extends Item {
  name: string;
  service: string | null;
  status: string | null;
  next_sync: string | null;
  last_status: string | null;
  task_error: boolean | null;
  failed_files: number | null;
  unsynced_files: number | null;
  problem: boolean | null;
}

export interface Nas {
  entry_id: string;
  title: string;
  device_id: string | null;
  configuration_url: string;
  online: boolean;
  /** Whether the sidebar panel lists the NAS, as its options say. */
  panel: boolean;
  sources: Record<string, string>;
  snmp_standing_in: string[];
  system: SystemInfo;
  resources: Resources;
  firmware: Firmware | null;
  ups: Ups | null;
  entities: EntityIds;
  disks: Disk[];
  volumes: Volume[];
  interfaces: Port[];
  fans: Fan[];
  cores: Core[];
  apps: App[];
  backups: BackupJob[];
  sync_connections: SyncConnection[];
}

/** How a NAS, drive or volume is doing, worst last. */
export type Level = "ok" | "busy" | "unknown" | "warning" | "error";

const LEVEL_ORDER: Level[] = ["ok", "busy", "unknown", "warning", "error"];

export function worst(levels: Iterable<Level>): Level {
  let result: Level = "ok";
  for (const level of levels) {
    if (LEVEL_ORDER.indexOf(level) > LEVEL_ORDER.indexOf(result)) {
      result = level;
    }
  }
  return result;
}

// Drive and volume states (as the integration words them) that mean work
// in progress rather than trouble. A drive "in sync" is a healthy member of
// its RAID; a volume being resynced says so with its own state.
const BUSY_DISK_STATES = new Set(["rebuilding", "fsiniting", "waiting"]);
const BUSY_VOLUME_STATES = new Set([
  "checking",
  "resyncing",
  "rebuilding",
  "recovering",
  "reshaping",
  "appending",
  "migrating",
  "fsexpanding",
  "fsiniting",
  "creating",
]);
const BAD_DISK_STATES = new Set([
  "abnormal",
  "faulty",
  "faulty_spare",
  "faulty_spare_rebuilding",
  "removed",
]);
const BAD_VOLUME_STATES = new Set([
  "degraded",
  "failed",
  "inactive",
  "corrupted",
  "removed",
]);

/** "Faulty Spare" -> "faulty_spare", as the integration words states. */
export function normalizeState(value: string | null | undefined): string | null {
  if (value == null) return null;
  const text = value.trim().toLowerCase().split(/\s+/).join("_");
  return text || null;
}

export function diskLevel(disk: Disk): Level {
  const status = normalizeState(disk.status);
  if (badDiskState(status)) return "error";
  if (disk.problem === true) {
    // S.M.A.R.T. calling a drive risky, with nothing worse, is a warning.
    const error = disk.error?.trim().toLowerCase();
    const onlyRisky =
      normalizeState(disk.smart_status) === "risky" &&
      !disk.bad_blocks &&
      !disk.critical_warning &&
      (!error || error === "none");
    return onlyRisky ? "warning" : "error";
  }
  if (status && BUSY_DISK_STATES.has(status)) return "busy";
  return disk.problem === false || status ? "ok" : "unknown";
}

/** Whether the NAS reports a drive as failed or gone. */
export function badDiskState(status: string | null | undefined): boolean {
  const state = normalizeState(status);
  return state !== null && BAD_DISK_STATES.has(state);
}

/** What is wrong with a drive, in the words of an issue. */
export function diskProblem(disk: Disk): Pick<Issue, "message" | "values" | "entity"> {
  if (badDiskState(disk.status)) {
    return {
      message: "issue.disk",
      values: { bay: disk.bay, state: disk.status ?? "" },
      entity: disk.entities.disk_status,
    };
  }
  if (disk.smart_ok === false && disk.smart_status) {
    return {
      message: "issue.disk_smart",
      values: { bay: disk.bay, state: disk.smart_status },
      entity: disk.entities.disk_smart_status,
    };
  }
  return { message: "issue.disk_problem", values: { bay: disk.bay } };
}

export function volumeLevel(volume: Volume): Level {
  const status = normalizeState(volume.status);
  if (volume.degraded === true || (status && BAD_VOLUME_STATES.has(status))) {
    return "error";
  }
  if (status && BUSY_VOLUME_STATES.has(status)) return "busy";
  return status ? "ok" : "unknown";
}

export function syncLevel(sync: SyncConnection): Level {
  if (sync.problem === true) return "error";
  if (sync.status === "syncing") return "busy";
  return sync.problem === false ? "ok" : "unknown";
}

export function backupLevel(job: BackupJob): Level {
  switch (job.status) {
    case "failed":
    case "aborted":
      return "error";
    case "warning":
      return "warning";
    case "running":
      return "busy";
    case "finished":
      return "ok";
    default:
      return "unknown";
  }
}

/** Something about the NAS worth the user's attention. */
export interface Issue {
  level: "error" | "warning" | "info";
  /** Key of the message in the panel's strings, and its values. */
  message: string;
  values?: Record<string, string | number>;
  /**
   * The entity whose state words the "state" value, as Home Assistant
   * shows it; the reading in `values` stands in without it.
   */
  entity?: string;
  /** The panel page that shows more: "storage/<drive>", "apps" ... */
  page: string;
}

export function nasIssues(nas: Nas): Issue[] {
  const issues: Issue[] = [];
  if (!nas.online) {
    issues.push({ level: "error", message: "issue.offline", page: "system/power" });
  }
  for (const volume of nas.volumes) {
    if (volumeLevel(volume) === "error") {
      issues.push({
        level: "error",
        ...(volume.status
          ? {
              message: "issue.volume",
              values: { volume: volume.name, state: volume.status },
              entity: volume.entities.volume_status,
            }
          : { message: "issue.volume_problem", values: { volume: volume.name } }),
        page: "storage",
      });
    }
  }
  for (const disk of nas.disks) {
    const level = diskLevel(disk);
    if (level === "error" || level === "warning") {
      issues.push({ level, ...diskProblem(disk), page: `storage/${encodeURIComponent(disk.key)}` });
    }
  }
  if (nas.ups?.on_battery) {
    issues.push({ level: "warning", message: "issue.ups", page: "system/power" });
  }
  for (const sync of nas.sync_connections) {
    if (sync.problem) {
      issues.push({
        level: "warning",
        message: "issue.sync",
        values: { connection: sync.name },
        page: "backup",
      });
    }
  }
  for (const job of nas.backups) {
    const level = backupLevel(job);
    if (level === "error" || level === "warning") {
      issues.push({
        level: "warning",
        message: "issue.backup",
        values: { job: job.name },
        page: "backup",
      });
    }
  }
  if (nas.online && nas.snmp_standing_in.length) {
    issues.push({ level: "warning", message: "issue.snmp", page: "system/about" });
  }
  if (firmwareUpdate(nas)) {
    issues.push({
      level: "info",
      message: "issue.firmware",
      values: { version: firmwareUpdate(nas) ?? "" },
      page: "system/about",
    });
  }
  const apps = nas.apps.filter((app) => app.update_available).length;
  if (apps) {
    issues.push({
      level: "info",
      message: "issue.apps",
      values: { count: apps },
      page: "apps",
    });
  }
  return issues;
}

/** The overall state of the NAS, as its status light would show it. */
export function nasLevel(nas: Nas): Level {
  if (!nas.online) return "error";
  const levels: Level[] = [
    ...nas.disks.map(diskLevel),
    ...nas.volumes.map(volumeLevel),
  ];
  for (const issue of nasIssues(nas)) {
    if (issue.level !== "info") levels.push(issue.level);
  }
  return worst(levels);
}

/** The newest ADM version, when it is newer than the one installed. */
export function firmwareUpdate(nas: Nas): string | null {
  const latest = nas.firmware?.latest_version ?? nas.system.latest_adm_version;
  const installed = nas.system.adm_version;
  if (latest && installed && latest !== installed) return latest;
  if (nas.system.update_available && latest) return latest;
  return null;
}

/** A group of drives in one enclosure: the NAS, or an expansion unit. */
export interface Enclosure {
  /** Null for the NAS itself, else the unit's name, e.g. "AS6004U-1". */
  name: string | null;
  disks: Disk[];
}

const UNIT_SUFFIX = /\s*\(([^)]+)\)\s*$/;

/** Drives by the enclosure they are in, the NAS's own first. */
export function enclosures(disks: Disk[]): Enclosure[] {
  const groups = new Map<string | null, Disk[]>();
  for (const disk of sortDisks(disks)) {
    const unit = UNIT_SUFFIX.exec(disk.bay)?.[1] ?? null;
    const group = groups.get(unit) ?? [];
    group.push(disk);
    groups.set(unit, group);
  }
  const result = [...groups].map(([name, items]) => ({ name, disks: items }));
  return result.sort((a, b) => (a.name === null ? -1 : b.name === null ? 1 : 0));
}

/** "Disk 3" -> "3", "M.2-1" -> "M.2-1", "Disk 2 (AS6004U-1)" -> "2". */
export function bayLabel(bay: string): string {
  const name = bay.replace(UNIT_SUFFIX, "");
  const match = /^Disk\s+(\S+)$/i.exec(name);
  return match ? match[1] : name;
}

/** Whether a drive is an M.2 stick rather than a 3.5" or 2.5" drive. */
export function isM2(disk: Disk): boolean {
  return /m\.2/i.test(disk.bay) || /nvme/i.test(disk.kind ?? "");
}

const collator = new Intl.Collator(undefined, { numeric: true });

/**
 * Drives in bay order: the NAS's own before an expansion unit's, bays
 * before M.2 slots, and "Disk 2" before "Disk 10".
 */
export function sortDisks(disks: Disk[]): Disk[] {
  const unit = (disk: Disk) => UNIT_SUFFIX.exec(disk.bay)?.[1] ?? "";
  return [...disks].sort(
    (a, b) =>
      collator.compare(unit(a), unit(b)) ||
      Number(isM2(a)) - Number(isM2(b)) ||
      collator.compare(a.bay, b.bay),
  );
}

export function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => collator.compare(a.name, b.name));
}

/** The flags an NVMe drive raises in its critical warning byte. */
export function nvmeWarnings(value: number | null): string[] {
  if (!value) return [];
  const flags = [
    "spare",
    "temperature",
    "reliability",
    "read_only",
    "backup",
    "persistent_memory",
  ];
  return flags.filter((_flag, bit) => (value & (1 << bit)) !== 0);
}

/** The state of an entity, when the entity is enabled and has one. */
export function entityState(
  hass: HomeAssistant,
  entityId: string | undefined,
): HassEntity | undefined {
  return entityId ? hass.states[entityId] : undefined;
}

/** Whether an entity's state can be shown (not unavailable or unknown). */
export function hasValue(state: HassEntity | undefined): state is HassEntity {
  return (
    state !== undefined && state.state !== "unavailable" && state.state !== "unknown"
  );
}

/** The number an entity shows, if it shows one. */
export function numericState(
  hass: HomeAssistant,
  entityId: string | undefined,
): number | undefined {
  const state = entityState(hass, entityId);
  if (!hasValue(state)) return undefined;
  const value = Number(state.state);
  return Number.isFinite(value) ? value : undefined;
}

/** Every entity a NAS lists, for watching their states. */
export function allEntityIds(nas: Nas): string[] {
  const ids = Object.values(nas.entities);
  const groups: Item[][] = [
    nas.disks,
    nas.volumes,
    nas.interfaces,
    nas.fans,
    nas.cores,
    nas.apps,
    nas.backups,
    nas.sync_connections,
  ];
  for (const group of groups) {
    for (const item of group) ids.push(...Object.values(item.entities));
  }
  return ids;
}

/** The NAS that a device (the NAS's own, or one of its drives) belongs to. */
export function nasForDevice(
  list: Nas[],
  hass: HomeAssistant,
  deviceId: string | undefined,
): Nas | undefined {
  if (!deviceId) return list[0];
  const device = hass.devices[deviceId];
  const parent = device?.via_device_id ?? deviceId;
  return (
    list.find((nas) => nas.device_id === deviceId || nas.device_id === parent) ??
    undefined
  );
}

/** Seconds the NAS has been up, from its boot time. */
export function uptimeSeconds(
  bootTime: string | null | undefined,
  now = Date.now(),
): number | undefined {
  if (!bootTime) return undefined;
  const boot = Date.parse(bootTime);
  if (Number.isNaN(boot)) return undefined;
  return Math.max(0, Math.round((now - boot) / 1000));
}

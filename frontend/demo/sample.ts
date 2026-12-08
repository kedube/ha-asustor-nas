/**
 * Made-up NAS for the demo page: what the integration's "asustor/subscribe"
 * messages would say about them, and the entities and devices Home Assistant
 * would have. Addresses are documentation addresses (RFC 5737, 3849 and 7042)
 * and the serial numbers are invented.
 */

import type { DeviceRegistryEntry } from "../src/ha.ts";
import type { App, BackupJob, Disk, EntityIds, Nas, Port, Volume } from "../src/nas.ts";

export interface DemoEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  translation_key: string;
  device_id: string;
  display_precision?: number;
  /** Turned off in Home Assistant (as some are by default). */
  disabled?: boolean;
}

export interface Demo {
  nas: Nas[];
  entities: DemoEntity[];
  devices: DeviceRegistryEntry[];
}

const PERCENT = { unit_of_measurement: "%", state_class: "measurement" };
const CELSIUS = { unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" };
const RATE = { unit_of_measurement: "Mbit/s", device_class: "data_rate", state_class: "measurement" };
const SIZE = (unit: string) => ({ unit_of_measurement: unit, device_class: "data_size" });
const ENUM = { device_class: "enum" };
const PROBLEM = { device_class: "problem" };
const TIMESTAMP = { device_class: "timestamp" };

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

/** "Disk 1 (AS6004U-1)" -> "disk_1_as6004u_1", as the integration keys drives. */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

interface DriveSpec {
  bay: string;
  model: string;
  kind: "HDD" | "SSD" | "NVMe SSD";
  size_gb: number;
  temperature: number;
  life_left?: number;
  written_tb?: number;
  status?: string;
  smart?: string;
}

interface VolumeSpec {
  name: string;
  raid: string;
  fs: string;
  total_gb: number;
  used_gb: number;
  status?: string;
  sync?: number;
}

interface PortSpec {
  name: string;
  mac: string;
  speed: number;
  up: boolean;
  rx: number;
  tx: number;
}

interface AppSpec {
  name: string;
  package: string;
  version: string;
  latest?: string;
  enabled: boolean;
  /** False when the app's switch is off in Home Assistant. */
  control?: boolean;
}

interface NasSpec {
  entry: string;
  name: string;
  serial: string;
  model: string;
  hostname: string;
  host: string;
  cpu: string;
  cores: number[];
  memory_mb: number;
  memory_used: number;
  adm: string;
  latest_adm?: string;
  bios: string;
  uptime_days: number;
  cpu_usage: number;
  temperatures: { cpu: number; system?: number; lan_chip?: number };
  fans: number[];
  drives: DriveSpec[];
  volumes: VolumeSpec[];
  ports: PortSpec[];
  apps: AppSpec[];
  backups: { kind: string; name: string; status: string; last_hours: number; next_hours?: number }[];
  sync: { name: string; service: string; status: string; unsynced: number; problem: boolean }[];
  ups: boolean;
  snmp_standing_in: string[];
}

const MAKERS: [RegExp, string][] = [
  [/^WDC|^WD_BLACK/i, "Western Digital"],
  [/^Samsung/i, "Samsung"],
  [/^ST\d/i, "Seagate"],
];

/** One NAS's snapshot, with its entities and devices added to `demo`. */
function build(spec: NasSpec, demo: Demo): Nas {
  const object = slug(spec.name);
  const nasDevice = `device_${object}`;
  const label = spec.name;

  const add = (
    domain: string,
    id: string,
    key: string,
    state: string,
    name: string,
    device: string,
    attributes: Record<string, unknown> = {},
    precision?: number,
  ): string => {
    const entity_id = `${domain}.${id}`;
    demo.entities.push({
      entity_id,
      state,
      attributes: { friendly_name: name, ...attributes },
      translation_key: key,
      device_id: device,
      display_precision: precision,
    });
    return entity_id;
  };

  /** An entity the integration has off by default. */
  const off = (entityId: string): string => {
    const entity = demo.entities.find((item) => item.entity_id === entityId);
    if (entity) entity.disabled = true;
    return entityId;
  };

  demo.devices.push({
    id: nasDevice,
    name: spec.name,
    name_by_user: null,
    manufacturer: "ASUSTOR",
    model: spec.model,
    sw_version: spec.adm,
    serial_number: spec.serial,
    via_device_id: null,
    identifiers: [["asustor", spec.serial]],
    config_entries: [spec.entry],
  });

  const boot = ago(spec.uptime_days * 86400 + 5.2 * 3600);
  const memoryPercent = Math.round(spec.memory_used * 1000) / 10;
  const update = Boolean(spec.latest_adm && spec.latest_adm !== spec.adm);

  const nasEntities: EntityIds = {
    cpu_usage: add("sensor", `${object}_cpu_usage`, "cpu_usage", String(spec.cpu_usage), `${label} CPU usage`, nasDevice, PERCENT, 0),
    memory_usage: add("sensor", `${object}_memory_usage`, "memory_usage", String(memoryPercent), `${label} Memory usage`, nasDevice, PERCENT, 0),
    cpu_temperature: add("sensor", `${object}_cpu_temperature`, "cpu_temperature", String(spec.temperatures.cpu), `${label} CPU temperature`, nasDevice, CELSIUS, 0),
    last_boot: add("sensor", `${object}_last_boot`, "last_boot", boot, `${label} Last boot`, nasDevice, TIMESTAMP),
    reboot: add("button", `${object}_restart`, "reboot", "unknown", `${label} Restart`, nasDevice, { device_class: "restart" }),
    shutdown: add("button", `${object}_shut_down`, "shutdown", "unknown", `${label} Shut down`, nasDevice),
    // Sleep is off by default in the integration.
    sleep: off(add("button", `${object}_sleep`, "sleep", "unknown", `${label} Sleep`, nasDevice)),
    wake: add("button", `${object}_wake`, "wake", "unknown", `${label} Wake`, nasDevice),
    firmware: add("update", `${object}_adm`, "firmware", update ? "on" : "off", `${label} ADM`, nasDevice, {
      installed_version: spec.adm,
      latest_version: spec.latest_adm ?? spec.adm,
      in_progress: false,
      title: "ADM",
    }),
  };
  if (spec.temperatures.system != null) {
    nasEntities.system_temperature = add("sensor", `${object}_system_temperature`, "system_temperature", String(spec.temperatures.system), `${label} System temperature`, nasDevice, CELSIUS, 0);
  }
  if (spec.temperatures.lan_chip != null) {
    nasEntities.lan_chip_temperature = add("sensor", `${object}_network_chip_temperature`, "lan_chip_temperature", String(spec.temperatures.lan_chip), `${label} Network chip temperature`, nasDevice, CELSIUS, 0);
  }
  if (spec.ups) {
    nasEntities.ups_battery = add("sensor", `${object}_ups_battery`, "ups_battery", "100", `${label} UPS battery`, nasDevice, { unit_of_measurement: "%", device_class: "battery" }, 0);
    nasEntities.ups_runtime = add("sensor", `${object}_ups_runtime`, "ups_runtime", "47", `${label} UPS runtime`, nasDevice, { unit_of_measurement: "min", device_class: "duration" }, 0);
    nasEntities.ups_on_battery = add("binary_sensor", `${object}_ups_on_battery`, "ups_on_battery", "off", `${label} UPS on battery`, nasDevice, { device_class: "power" });
  }

  const disks: Disk[] = spec.drives.map((drive, index) => {
    const key = slug(drive.bay);
    const device = `device_${object}_${key}`;
    const name = `${label} ${drive.bay}`;
    const id = slug(name);
    const status = drive.status ?? "normal";
    const smart = drive.smart ?? "healthy";
    const problem = smart !== "healthy" || status !== "normal";
    const serial = `DEMO${spec.serial.slice(-8, -4)}${String(index + 1).padStart(4, "0")}`;
    const firmware = drive.kind === "HDD" ? "81.00A81" : "4B2QJXD7";
    demo.devices.push({
      id: device,
      name,
      name_by_user: null,
      manufacturer: MAKERS.find(([pattern]) => pattern.test(drive.model))?.[1] ?? null,
      model: drive.model,
      sw_version: firmware,
      serial_number: serial,
      via_device_id: nasDevice,
      identifiers: [["asustor", `${spec.serial}_disk_${key}`]],
      config_entries: [spec.entry],
    });
    const entities: EntityIds = {
      disk_temperature: add("sensor", `${id}_temperature`, "disk_temperature", String(drive.temperature), `${name} Temperature`, device, CELSIUS, 0),
      disk_status: add("sensor", `${id}_status`, "disk_status", status, `${name} Status`, device, ENUM),
      disk_smart_status: add("sensor", `${id}_s_m_a_r_t_status`, "disk_smart_status", smart, `${name} S.M.A.R.T. status`, device, ENUM),
      disk_size: off(add("sensor", `${id}_capacity`, "disk_size", String(drive.size_gb), `${name} Capacity`, device, SIZE("GB"), 0)),
      disk_problem: add("binary_sensor", `${id}_drive_problem`, "disk_problem", problem ? "on" : "off", `${name} Drive problem`, device, PROBLEM),
    };
    if (drive.life_left != null) {
      entities.disk_life_left = add("sensor", `${id}_life_remaining`, "disk_life_left", String(drive.life_left), `${name} Life remaining`, device, PERCENT, 0);
    }
    if (drive.written_tb != null) {
      entities.disk_written = add("sensor", `${id}_data_written`, "disk_written", String(drive.written_tb), `${name} Data written`, device, SIZE("TB"), 1);
    }
    return {
      key,
      bay: drive.bay,
      model: drive.model,
      serial,
      firmware,
      kind: drive.kind,
      status,
      smart_status: smart,
      temperature: drive.temperature,
      size_gb: drive.size_gb,
      life_left: drive.life_left ?? null,
      written_gb: drive.written_tb == null ? null : drive.written_tb * 1000,
      error: null,
      bad_blocks: false,
      critical_warning: drive.kind === "NVMe SSD" ? 0 : null,
      number: index + 1,
      problem,
      smart_ok: smart === "healthy",
      device_id: device,
      entities,
    };
  });

  const volumes: Volume[] = spec.volumes.map((volume, index) => {
    const id = `${object}_${slug(volume.name)}`;
    const status = volume.status ?? "healthy";
    const percent = Math.round((volume.used_gb / volume.total_gb) * 1000) / 10;
    const degraded = status === "degraded";
    const gb = (gigabytes: number) => String(Math.round(gigabytes));
    const entities: EntityIds = {
      volume_used_percent: add("sensor", `${id}_usage`, "volume_used_percent", String(percent), `${label} ${volume.name} usage`, nasDevice, PERCENT, 1),
      volume_used: add("sensor", `${id}_used_space`, "volume_used", gb(volume.used_gb), `${label} ${volume.name} used space`, nasDevice, SIZE("GB"), 0),
      volume_free: off(add("sensor", `${id}_free_space`, "volume_free", gb(volume.total_gb - volume.used_gb), `${label} ${volume.name} free space`, nasDevice, SIZE("GB"), 0)),
      volume_total: off(add("sensor", `${id}_capacity`, "volume_total", gb(volume.total_gb), `${label} ${volume.name} capacity`, nasDevice, SIZE("GB"), 0)),
      volume_status: add("sensor", `${id}_status`, "volume_status", status, `${label} ${volume.name} status`, nasDevice, ENUM),
      volume_raid_level: add("sensor", `${id}_raid_level`, "volume_raid_level", volume.raid, `${label} ${volume.name} RAID level`, nasDevice),
      volume_degraded: add("binary_sensor", `${id}_problem`, "volume_degraded", degraded ? "on" : "off", `${label} ${volume.name} problem`, nasDevice, PROBLEM),
    };
    if (volume.sync != null) {
      entities.volume_sync_progress = off(add("sensor", `${id}_sync_progress`, "volume_sync_progress", String(volume.sync), `${label} ${volume.name} sync progress`, nasDevice, PERCENT, 1));
    }
    return {
      key: String(index + 1),
      name: volume.name,
      raid_level: volume.raid,
      status,
      file_system: volume.fs,
      total_gb: volume.total_gb,
      free_gb: volume.total_gb - volume.used_gb,
      used_gb: volume.used_gb,
      used_percent: percent,
      sync_progress: volume.sync ?? null,
      degraded,
      entities,
    };
  });

  const interfaces: Port[] = spec.ports.map((port, index) => {
    const id = `${object}_${slug(port.name)}`;
    const received = port.up ? 8541.43 / (index + 1) : 0;
    const sent = port.up ? 6703.85 / (index + 1) : 0;
    return {
      key: port.mac.replace(/:/g, ""),
      name: port.name,
      mac: port.mac,
      ipv4: port.up ? spec.host : null,
      ipv6: port.up ? "2001:db8::50" : null,
      link_up: port.up,
      speed_mbps: port.up ? port.speed : null,
      rx_bytes: received * 1e9,
      tx_bytes: sent * 1e9,
      rx_rate: port.rx * 1e6,
      tx_rate: port.tx * 1e6,
      entities: {
        // In MB/s in the spec; Home Assistant shows Mbit/s.
        network_download: add("sensor", `${id}_download`, "network_download", String(Math.round(port.rx * 80) / 10), `${label} ${port.name} download`, nasDevice, RATE, 1),
        network_upload: add("sensor", `${id}_upload`, "network_upload", String(Math.round(port.tx * 80) / 10), `${label} ${port.name} upload`, nasDevice, RATE, 1),
        network_received: add("sensor", `${id}_data_received`, "network_received", received.toFixed(2), `${label} ${port.name} data received`, nasDevice, SIZE("GB"), 2),
        network_sent: add("sensor", `${id}_data_sent`, "network_sent", sent.toFixed(2), `${label} ${port.name} data sent`, nasDevice, SIZE("GB"), 2),
        network_link_speed: off(add("sensor", `${id}_link_speed`, "network_link_speed", port.up ? String(port.speed) : "unknown", `${label} ${port.name} link speed`, nasDevice, { unit_of_measurement: "Mbit/s", device_class: "data_rate" }, 0)),
        network_link: add("binary_sensor", `${id}_link`, "network_link", port.up ? "on" : "off", `${label} ${port.name} link`, nasDevice, { device_class: "connectivity" }),
      },
    };
  });

  const apps: App[] = spec.apps.map((app) => {
    const id = `${object}_${slug(app.name)}`;
    const latest = app.latest ?? app.version;
    const update = latest !== app.version;
    const control = add("switch", id, "app", app.enabled ? "on" : "off", `${label} ${app.name}`, nasDevice);
    return {
      key: app.package,
      name: app.name,
      package: app.package,
      installed_version: app.version,
      latest_version: latest,
      enabled: app.enabled,
      status: app.enabled ? "enabled" : "disabled",
      progress: null,
      update_available: update,
      entities: {
        app: app.control === false ? off(control) : control,
        app_update: add("update", `${id}_update`, "app_update", update ? "on" : "off", `${label} ${app.name} update`, nasDevice, {
          installed_version: app.version,
          latest_version: latest,
          title: app.name,
          in_progress: false,
        }),
      },
    };
  });

  const backups: BackupJob[] = spec.backups.map((job) => {
    const id = `${object}_backup_${slug(job.name)}`;
    const last = ago(job.last_hours * 3600);
    const next = job.next_hours == null ? null : ago(-job.next_hours * 3600);
    return {
      key: slug(job.name),
      kind: job.kind,
      name: job.name,
      status: job.status,
      last_run: last,
      next_run: next,
      progress: null,
      entities: {
        backup_status: add("sensor", id, "backup_status", job.status, `${label} Backup ${job.name}`, nasDevice, ENUM),
        backup_last_run: add("sensor", `${id}_last_run`, "backup_last_run", last, `${label} Backup ${job.name} last run`, nasDevice, TIMESTAMP),
        backup_next_run: off(add("sensor", `${id}_next_run`, "backup_next_run", next ?? "unknown", `${label} Backup ${job.name} next run`, nasDevice, TIMESTAMP)),
      },
    };
  });

  return {
    entry_id: spec.entry,
    title: spec.name,
    device_id: nasDevice,
    configuration_url: `https://${spec.host}:8001`,
    online: true,
    panel: true,
    sources: {
      system: "adm",
      resources: "adm",
      disks: spec.snmp_standing_in.includes("disks") ? "snmp" : "adm",
      volumes: spec.snmp_standing_in.includes("volumes") ? "snmp" : "adm",
      interfaces: "adm",
      ...(spec.ups ? { ups: "snmp" } : {}),
      apps: "adm",
      backups: "adm",
      sync_connections: "adm",
    },
    snmp_standing_in: spec.snmp_standing_in,
    system: {
      serial: spec.serial,
      model: spec.model,
      hostname: spec.hostname,
      adm_version: spec.adm,
      bios_version: spec.bios,
      cpu_model: spec.cpu,
      memory_total_mb: spec.memory_mb,
      boot_time: boot,
      update_available: update,
      latest_adm_version: spec.latest_adm ?? spec.adm,
      mac: spec.ports[0]?.mac ?? null,
      can_suspend: true,
      can_wake_on_lan: true,
    },
    resources: {
      cpu_usage: spec.cpu_usage,
      cpu_temperature: spec.temperatures.cpu,
      system_temperature: spec.temperatures.system ?? null,
      lan_chip_temperature: spec.temperatures.lan_chip ?? null,
      memory_total_mb: spec.memory_mb,
      memory_free_mb: Math.round(spec.memory_mb * (1 - spec.memory_used)),
      memory_used_percent: memoryPercent,
    },
    firmware: {
      installed_version: spec.adm,
      latest_version: spec.latest_adm ?? spec.adm,
      release_url: null,
      updating: false,
      update_progress: null,
    },
    ups: spec.ups
      ? {
          manufacturer: "APC",
          model: "Back-UPS Pro 1500",
          battery_charge: 100,
          runtime_seconds: 2820,
          status: "Online",
          load_percent: 18,
          on_battery: false,
        }
      : null,
    entities: nasEntities,
    disks,
    volumes,
    interfaces,
    fans: spec.fans.map((rpm, index) => ({
      key: String(index + 1),
      rpm,
      entities: {
        fan_speed: add("sensor", `${object}_fan_${index + 1}_speed`, "fan_speed", String(rpm), `${label} Fan ${index + 1} speed`, nasDevice, { unit_of_measurement: "rpm", state_class: "measurement" }, 0),
      },
    })),
    cores: spec.cores.map((usage, index) => ({
      key: String(index + 1),
      usage,
      entities: {
        // Per-core usage is off by default in the integration.
        cpu_core_usage: off(
          add("sensor", `${object}_cpu_core_${index + 1}_usage`, "cpu_core_usage", String(usage), `${label} CPU core ${index + 1} usage`, nasDevice, PERCENT, 1),
        ),
      },
    })),
    apps,
    backups,
    sync_connections: spec.sync.map((connection, index) => {
      const id = `${object}_datasync_${slug(connection.name)}`;
      return {
        key: String(index + 1),
        name: connection.name,
        service: connection.service,
        status: connection.status,
        next_sync: ago(-(index + 1) * 3600),
        last_status: connection.problem ? connection.status : "done",
        task_error: connection.problem,
        failed_files: connection.problem ? 3 : 0,
        unsynced_files: connection.unsynced,
        problem: connection.problem,
        entities: {
          datasync_status: add("sensor", id, "datasync_status", connection.status, `${label} DataSync ${connection.name}`, nasDevice, ENUM),
          datasync_unsynced_files: add("sensor", `${id}_unsynced_files`, "datasync_unsynced_files", String(connection.unsynced), `${label} DataSync ${connection.name} unsynced files`, nasDevice, { state_class: "measurement" }, 0),
          datasync_problem: add("binary_sensor", `${id}_problem`, "datasync_problem", connection.problem ? "on" : "off", `${label} DataSync ${connection.name} problem`, nasDevice, PROBLEM),
        },
      };
    }),
  };
}

const hdd = (bay: string, temperature: number, extra: Partial<DriveSpec> = {}): DriveSpec => ({
  bay,
  model: "WDC WD80EFPX-68C4ZN0",
  kind: "HDD",
  size_gb: 8001.6,
  temperature,
  ...extra,
});

const nvme = (
  bay: string,
  temperature: number,
  life: number,
  written: number,
  model = "Samsung SSD 990 PRO 2TB",
  size = 2000.4,
): DriveSpec => ({ bay, model, kind: "NVMe SSD", size_gb: size, temperature, life_left: life, written_tb: written });

/**
 * Two NAS: four bays with two M.2 drives and an expansion unit, and an
 * all-flash one. With `issues`, things go wrong on the first.
 */
export function sample(issues: boolean): Demo {
  const demo: Demo = { nas: [], entities: [], devices: [] };
  demo.nas.push(
    build(
      {
        entry: "01JDEMO0STUDIO0000000000000",
        name: "Studio NAS",
        serial: "AS0000000000DEMO",
        model: "AS6704T",
        hostname: "studio-nas",
        host: "192.0.2.50",
        cpu: "Intel Celeron N5105 @ 2.00GHz",
        cores: [18.2, 9.7, 14.1, 11.6],
        memory_mb: 16384,
        memory_used: 0.418,
        adm: "5.1.0.RN81",
        latest_adm: issues ? "5.1.1.RN51" : undefined,
        bios: "1.12",
        uptime_days: 12,
        cpu_usage: 13.4,
        temperatures: { cpu: 52, system: 41 },
        fans: [862],
        drives: [
          hdd("Disk 1", 36),
          hdd("Disk 2", 37),
          hdd("Disk 3", 39, issues ? { smart: "risky" } : {}),
          hdd("Disk 4", 35),
          nvme("M.2-1", 44, 97, 48.3),
          nvme("M.2-2", 46, 96, 49.1),
          hdd("Disk 1 (AS6004U-1)", 33, { model: "ST4000VN006-3CW104", size_gb: 4000.8 }),
          hdd("Disk 2 (AS6004U-1)", 34, { model: "ST4000VN006-3CW104", size_gb: 4000.8 }),
        ],
        volumes: [
          {
            name: "Volume 1",
            raid: "RAID 5",
            fs: "Btrfs",
            total_gb: 23_994,
            used_gb: 16_315,
            status: issues ? "degraded" : "healthy",
          },
          { name: "Volume 2", raid: "RAID 1", fs: "Btrfs", total_gb: 1_998, used_gb: 819 },
          { name: "Volume 3", raid: "RAID 1", fs: "ext4", total_gb: 3_998, used_gb: 3_712 },
        ],
        ports: [
          { name: "LAN 1", mac: "00:00:5e:00:53:01", speed: 2500, up: true, rx: 42.7, tx: 3.18 },
          { name: "LAN 2", mac: "00:00:5e:00:53:02", speed: 2500, up: false, rx: 0, tx: 0 },
        ],
        apps: [
          { name: "Docker Engine", package: "docker-ce", version: "27.3.1.r1", latest: "27.4.0.r1", enabled: true },
          { name: "Plex Media Server", package: "plexmediaserver", version: "1.41.2.9200", enabled: true },
          { name: "DataSync Center", package: "datasync-center", version: "1.2.0.r226", enabled: true },
          { name: "Photo Gallery 3", package: "photogallery3", version: "1.4.6.r1", enabled: false },
          { name: "Surveillance Center", package: "surveillance", version: "3.6.1.r30", enabled: true, control: false },
          {
            name: "Antivirus Protection",
            package: "antivirus",
            version: "3.0.1.r3",
            latest: "3.0.2.r1",
            enabled: false,
            control: false,
          },
          { name: "Netdata", package: "netdata", version: "1.47.5", enabled: true },
        ],
        backups: [
          { kind: "external", name: "Photos to USB", status: issues ? "warning" : "finished", last_hours: 9, next_hours: 15 },
          { kind: "rsync", name: "Offsite archive", status: "finished", last_hours: 30, next_hours: 18 },
        ],
        sync: [
          {
            name: "Offsite photos",
            service: "googledrive",
            status: issues ? "auth_failed" : "scheduled",
            unsynced: issues ? 42 : 0,
            problem: issues,
          },
        ],
        ups: true,
        snmp_standing_in: issues ? ["disks"] : [],
      },
      demo,
    ),
  );
  demo.nas.push(
    build(
      {
        entry: "01JDEMO0FLASH00000000000000",
        name: "Flash NAS",
        serial: "AS0000000001DEMO",
        model: "FS6712X",
        hostname: "flash-nas",
        host: "192.0.2.60",
        cpu: "Intel Celeron N5105 @ 2.00GHz",
        cores: [6.1, 4.8, 7.7, 5.2],
        memory_mb: 8192,
        memory_used: 0.29,
        adm: "5.1.0.RN81",
        bios: "1.05",
        uptime_days: 48,
        cpu_usage: 5.9,
        temperatures: { cpu: 47, lan_chip: 58 },
        fans: [1430],
        drives: [1, 2, 3, 4, 5, 6].map((slot) =>
          nvme(`M.2-${slot}`, 38 + slot, 99 - (slot % 3), 6.2 + slot, "WD_BLACK SN850X 4000GB", 4000.8),
        ),
        volumes: [
          {
            name: "Volume 1",
            raid: "RAID 6",
            fs: "Btrfs",
            total_gb: 15_996,
            used_gb: 5_301,
            status: issues ? "resyncing" : "healthy",
            sync: issues ? 37.5 : undefined,
          },
        ],
        ports: [{ name: "LAN 1", mac: "00:00:5e:00:53:11", speed: 10000, up: true, rx: 118.4, tx: 61.2 }],
        apps: [{ name: "Docker Engine", package: "docker-ce", version: "27.4.0.r1", enabled: true }],
        backups: [],
        sync: [],
        ups: false,
        snmp_standing_in: [],
      },
      demo,
    ),
  );
  return demo;
}

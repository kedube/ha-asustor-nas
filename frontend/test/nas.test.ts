import assert from "node:assert/strict";
import { test } from "node:test";
import {
  badDiskState,
  bayLabel,
  diskLevel,
  diskProblem,
  enclosures,
  firmwareUpdate,
  nasIssues,
  nasLevel,
  normalizeState,
  nvmeWarnings,
  sortDisks,
  uptimeSeconds,
  volumeLevel,
  type Disk,
  type Nas,
  type Volume,
} from "../src/nas.ts";

function disk(bay: string, extra: Partial<Disk> = {}): Disk {
  return {
    key: bay.toLowerCase().replace(/\W+/g, "_"),
    entities: {},
    bay,
    model: null,
    serial: null,
    firmware: null,
    kind: null,
    status: "normal",
    smart_status: "healthy",
    temperature: 35,
    size_gb: 8000,
    life_left: null,
    written_gb: null,
    error: null,
    bad_blocks: false,
    critical_warning: null,
    number: null,
    problem: false,
    smart_ok: true,
    device_id: null,
    ...extra,
  };
}

function volume(name: string, extra: Partial<Volume> = {}): Volume {
  return {
    key: name.toLowerCase().replace(/\W+/g, "_"),
    entities: {},
    name,
    raid_level: "RAID 5",
    status: "healthy",
    file_system: "Btrfs",
    total_gb: 24000,
    free_gb: 7680,
    used_gb: 16320,
    used_percent: 68,
    sync_progress: null,
    degraded: false,
    ...extra,
  };
}

function nas(extra: Partial<Nas> = {}): Nas {
  return {
    entry_id: "entry",
    title: "Demo NAS",
    device_id: "device",
    configuration_url: "http://192.0.2.50:8000",
    online: true,
    panel: true,
    sources: {},
    snmp_standing_in: [],
    system: {
      serial: "AS0000000000DEMO",
      model: "AS6704T",
      hostname: "demo",
      adm_version: "5.1.0.RN81",
      bios_version: null,
      cpu_model: null,
      memory_total_mb: 16384,
      boot_time: null,
      update_available: false,
      latest_adm_version: null,
      mac: null,
      can_suspend: true,
      can_wake_on_lan: true,
    },
    resources: {
      cpu_usage: 10,
      cpu_temperature: 50,
      system_temperature: 40,
      lan_chip_temperature: null,
      memory_total_mb: 16384,
      memory_free_mb: 8192,
      memory_used_percent: 50,
    },
    firmware: null,
    ups: null,
    entities: {},
    disks: [disk("Disk 1"), disk("Disk 2")],
    volumes: [volume("Volume 1")],
    interfaces: [],
    fans: [],
    cores: [],
    apps: [],
    backups: [],
    sync_connections: [],
    ...extra,
  };
}

test("drives sort by enclosure, then bays before M.2, then number", () => {
  const bays = ["Disk 10", "M.2-1", "Disk 2 (AS6004U-1)", "Disk 2", "Disk 1 (AS6004U-1)", "Disk 1"];
  assert.deepEqual(
    sortDisks(bays.map((bay) => disk(bay))).map((item) => item.bay),
    ["Disk 1", "Disk 2", "Disk 10", "M.2-1", "Disk 1 (AS6004U-1)", "Disk 2 (AS6004U-1)"],
  );
  assert.deepEqual(
    enclosures(bays.map((bay) => disk(bay))).map((group) => [group.name, group.disks.length]),
    [
      [null, 4],
      ["AS6004U-1", 2],
    ],
  );
});

test("bay labels lose the word Disk and the unit", () => {
  assert.equal(bayLabel("Disk 3"), "3");
  assert.equal(bayLabel("M.2-1"), "M.2-1");
  assert.equal(bayLabel("Disk 2 (AS6004U-1)"), "2");
});

test("drive states as the integration words them", () => {
  assert.equal(normalizeState(" Faulty Spare "), "faulty_spare");
  assert.equal(normalizeState(""), null);
  assert.equal(badDiskState("Faulty Spare"), true);
  assert.equal(badDiskState("removed"), true);
  assert.equal(badDiskState("normal"), false);
  assert.equal(badDiskState(null), false);
});

test("drive levels", () => {
  assert.equal(diskLevel(disk("Disk 1")), "ok");
  assert.equal(diskLevel(disk("Disk 1", { status: "faulty", problem: true })), "error");
  assert.equal(diskLevel(disk("Disk 1", { status: "rebuilding" })), "busy");
  // ADM reports every healthy drive of a RAID as in sync.
  assert.equal(diskLevel(disk("M.2-1", { status: "sync", problem: false })), "ok");
  assert.equal(diskLevel(disk("Disk 1", { status: null, problem: null })), "unknown");
  // S.M.A.R.T. calling a drive risky, and nothing worse, is a warning.
  const risky = { problem: true, smart_status: "risky", smart_ok: false };
  assert.equal(diskLevel(disk("Disk 1", risky)), "warning");
  assert.equal(diskLevel(disk("Disk 1", { ...risky, bad_blocks: true })), "error");
  assert.equal(diskLevel(disk("Disk 1", { ...risky, critical_warning: 1 })), "error");
});

test("what is wrong with a drive", () => {
  const faulty = disk("Disk 1", { status: "faulty", problem: true, entities: { disk_status: "sensor.d1" } });
  assert.deepEqual(diskProblem(faulty), {
    message: "issue.disk",
    values: { bay: "Disk 1", state: "faulty" },
    entity: "sensor.d1",
  });
  const risky = disk("Disk 2", { problem: true, smart_status: "risky", smart_ok: false });
  assert.equal(diskProblem(risky).message, "issue.disk_smart");
  assert.equal(diskProblem(disk("Disk 3", { problem: true })).message, "issue.disk_problem");
});

test("volume levels", () => {
  assert.equal(volumeLevel(volume("V")), "ok");
  assert.equal(volumeLevel(volume("V", { status: "degraded" })), "error");
  assert.equal(volumeLevel(volume("V", { degraded: true })), "error");
  assert.equal(volumeLevel(volume("V", { status: "resyncing", sync_progress: 37.5 })), "busy");
  assert.equal(volumeLevel(volume("V", { status: null })), "unknown");
});

test("issues, worst first, and the level they add up to", () => {
  const troubled = nas({
    volumes: [volume("Volume 1", { status: "degraded", entities: { volume_status: "sensor.v1" } })],
    disks: [disk("Disk 1"), disk("Disk 3", { problem: true, smart_status: "risky", smart_ok: false })],
    backups: [
      { key: "b", entities: {}, kind: "rsync", name: "Offsite", status: "warning", last_run: null, next_run: null, progress: null },
    ],
    system: { ...nas().system, update_available: true, latest_adm_version: "5.1.1.RN51" },
  });
  const issues = nasIssues(troubled);
  assert.deepEqual(
    issues.map((issue) => [issue.level, issue.message]),
    [
      ["error", "issue.volume"],
      ["warning", "issue.disk_smart"],
      ["warning", "issue.backup"],
      ["info", "issue.firmware"],
    ],
  );
  assert.equal(issues[0].entity, "sensor.v1");
  assert.equal(issues[1].page, "storage/disk_3");
  assert.equal(nasLevel(troubled), "error");

  // Updates alone leave the NAS healthy.
  const updates = nas({ system: { ...nas().system, latest_adm_version: "5.1.1.RN51" } });
  assert.equal(nasLevel(updates), "ok");
  assert.equal(nasLevel(nas({ online: false })), "error");
});

test("an ADM update is a newer version than the one installed", () => {
  assert.equal(firmwareUpdate(nas()), null);
  assert.equal(firmwareUpdate(nas({ system: { ...nas().system, latest_adm_version: "5.1.0.RN81" } })), null);
  assert.equal(
    firmwareUpdate(nas({ system: { ...nas().system, latest_adm_version: "5.1.1.RN51" } })),
    "5.1.1.RN51",
  );
});

test("NVMe critical warning flags", () => {
  assert.deepEqual(nvmeWarnings(0), []);
  assert.deepEqual(nvmeWarnings(null), []);
  assert.deepEqual(nvmeWarnings(0b101), ["spare", "reliability"]);
});

test("uptime from the boot time", () => {
  const now = Date.UTC(2026, 11, 8, 12);
  assert.equal(uptimeSeconds("2026-12-08T11:00:00Z", now), 3600);
  assert.equal(uptimeSeconds("not a time", now), undefined);
  assert.equal(uptimeSeconds(null, now), undefined);
  // A clock behind the NAS's never gives a negative uptime.
  assert.equal(uptimeSeconds("2026-12-08T13:00:00Z", now), 0);
});

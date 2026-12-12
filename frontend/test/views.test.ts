import assert from "node:assert/strict";
import { test } from "node:test";
import { chassisDisplay, mainTemperature, TEMPERATURE_COLORS } from "../src/views.ts";
import type { Nas } from "../src/nas.ts";

function nas(entities: Record<string, string>, system: number | null, cpu: number | null): Nas {
  return {
    entities,
    resources: {
      cpu_usage: null,
      cpu_temperature: cpu,
      system_temperature: system,
      lan_chip_temperature: null,
      memory_total_mb: null,
      memory_free_mb: null,
      memory_used_percent: null,
    },
  } as unknown as Nas;
}

test("the system temperature comes first, in its hardware monitor colour", () => {
  const both = mainTemperature(
    nas({ system_temperature: "sensor.system", cpu_temperature: "sensor.cpu" }, 40, 50),
  );
  assert.deepEqual(both, {
    kind: "system_temperature",
    entityId: "sensor.system",
    raw: 40,
    color: TEMPERATURE_COLORS.system_temperature,
  });
});

test("an entity with a history wins over a bare reading", () => {
  const cpuEntity = mainTemperature(nas({ cpu_temperature: "sensor.cpu" }, 40, 50));
  assert.equal(cpuEntity.kind, "cpu_temperature");
  assert.equal(cpuEntity.color, TEMPERATURE_COLORS.cpu_temperature);
});

test("without entities, the readings decide", () => {
  assert.equal(mainTemperature(nas({}, 40, 50)).kind, "system_temperature");
  assert.equal(mainTemperature(nas({}, null, 50)).kind, "cpu_temperature");
  assert.equal(mainTemperature(nas({}, null, null)).raw, null);
});

test("the display shows the host name and the address of a connected port", () => {
  const display = (hostname: string | null, ports: [boolean, string | null][]) =>
    chassisDisplay({
      title: "Studio NAS",
      system: { hostname },
      interfaces: ports.map(([link_up, ipv4]) => ({ link_up, ipv4 })),
    } as unknown as Nas);
  assert.deepEqual(display("studio-nas", [[false, "192.0.2.9"], [true, "192.0.2.50"]]), ["studio-nas", "192.0.2.50"]);
  assert.deepEqual(display("studio-nas", [[false, "192.0.2.9"]]), ["studio-nas", "192.0.2.9"]);
  assert.deepEqual(display(null, []), ["Studio NAS"]);
});

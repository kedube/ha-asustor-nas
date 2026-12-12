import assert from "node:assert/strict";
import { test } from "node:test";
import { bayCount, designOf, faces, slotNumber, type BayView } from "../src/components/chassis-layout.ts";

function bay(name: string, form: "drive" | "m2" = "drive"): BayView {
  const unit = /\(([^)]+)\)$/.exec(name)?.[1] ?? null;
  const short = name.replace(/\s*\([^)]+\)$/, "");
  return {
    key: name,
    label: /^Disk\s+(\S+)$/.exec(short)?.[1] ?? short,
    description: name,
    level: "ok",
    form,
    enclosure: unit,
  };
}

/** A face's slots as "label" for a drive and "-label" for an empty one. */
const layout = (slots: { label: string; bay: BayView | null }[]) =>
  slots.map((slot) => (slot.bay ? slot.label : `-${slot.label}`));

test("a model's number ends in how many bays it has", () => {
  assert.equal(bayCount("AS6704T"), 4);
  assert.equal(bayCount("AS6702T"), 2);
  assert.equal(bayCount("FS6806X"), 6);
  assert.equal(bayCount("FS6712X"), 12);
  assert.equal(bayCount("AS7116RDX"), 16);
  assert.equal(bayCount("AS6004U"), 4);
  assert.equal(bayCount("AS6004U-1"), 4);
  assert.equal(bayCount("AS-304T"), 4);
  assert.equal(bayCount(" as5404t "), 4);
  // Not a model number, or not a believable count.
  assert.equal(bayCount(""), null);
  assert.equal(bayCount("AS-T10G3"), null);
  assert.equal(bayCount("OneStor SP-3212"), null);
  assert.equal(bayCount("AS6700T"), null);
  assert.equal(bayCount("AS6799T"), null);
  assert.equal(bayCount("AS67040T"), null);
});

test("Flashstors are flat, rackmounts on their side, the rest towers", () => {
  assert.equal(designOf("FS6806X"), "flash");
  assert.equal(designOf("FS6712X"), "flash");
  assert.equal(designOf("AS7116RDX"), "rack");
  assert.equal(designOf("AS6212RD"), "rack");
  assert.equal(designOf("AX7012R"), "rack");
  assert.equal(designOf("AS6704T"), "tower");
  assert.equal(designOf("AS6004U"), "tower");
  assert.equal(designOf(""), "tower");
});

test("a slot's number is the one its name ends in", () => {
  assert.equal(slotNumber("3"), 3);
  assert.equal(slotNumber("M.2-12"), 12);
  assert.equal(slotNumber("AS-T10G3-1"), 1);
  assert.equal(slotNumber("M.2"), null);
});

test("a tower shows its trays, the M.2 drives inside apart, then its expansion units", () => {
  const [nas, unit, ...rest] = faces(
    [
      bay("Disk 1"),
      bay("Disk 2"),
      bay("Disk 3"),
      bay("Disk 4"),
      bay("M.2-1", "m2"),
      bay("M.2-2", "m2"),
      bay("Disk 1 (AS6004U-1)"),
      bay("Disk 2 (AS6004U-1)"),
    ],
    "AS6704T",
  );
  assert.deepEqual(rest, []);
  assert.equal(nas.name, null);
  assert.equal(nas.design, "tower");
  assert.equal(nas.lcd, true);
  assert.deepEqual(layout(nas.slots), ["1", "2", "3", "4"]);
  assert.deepEqual(
    nas.internal.map((item) => item.key),
    ["M.2-1", "M.2-2"],
  );
  // The unit has four bays, two of them empty.
  assert.equal(unit.name, "AS6004U-1");
  assert.equal(unit.model, "AS6004U");
  assert.equal(unit.design, "tower");
  assert.equal(unit.lcd, false);
  assert.deepEqual(layout(unit.slots), ["1", "2", "-3", "-4"]);
  assert.equal(unit.slots[2].name, "Disk 3 (AS6004U-1)");
});

test("bays the model has but no drive is in are drawn empty, in their place", () => {
  const [nas] = faces([bay("Disk 1"), bay("Disk 3")], "AS5404T");
  assert.deepEqual(layout(nas.slots), ["1", "-2", "3", "-4"]);
  assert.equal(nas.slots[1].name, "Disk 2");
  // A drive past what the model has still gets its bay.
  assert.deepEqual(layout(faces([bay("Disk 6")], "AS6704T")[0].slots), ["-1", "-2", "-3", "-4", "-5", "6"]);
});

test("with an unknown model, the drives alone decide", () => {
  assert.deepEqual(layout(faces([bay("Disk 1"), bay("Disk 3")], "")[0].slots), ["1", "-2", "3"]);
  // A drive whose name has no number goes last.
  assert.deepEqual(layout(faces([bay("Disk A"), bay("Disk 2")], "")[0].slots), ["-1", "2", "A"]);
});

test("a Flashstor's M.2 drives are its slots, not drives inside it", () => {
  const drives = [1, 2, 3, 4, 5].map((number) => bay(`M.2-${number}`, "m2"));
  const [nas] = faces(drives, "FS6806X");
  assert.equal(nas.design, "flash");
  assert.equal(nas.lcd, false);
  assert.deepEqual(layout(nas.slots), ["M.2-1", "M.2-2", "M.2-3", "M.2-4", "M.2-5", "-M.2-6"]);
  assert.equal(nas.slots[5].name, "M.2-6");
  assert.deepEqual(nas.internal, []);
  // An unknown model with M.2 drives alone is taken for one.
  assert.equal(faces(drives, "")[0].design, "flash");
  assert.equal(faces(drives, "AS6704T")[0].design, "tower");
});

test("Lockerstors of four bays or more have a display", () => {
  const lcd = (model: string) => faces([bay("Disk 1")], model)[0].lcd;
  assert.equal(lcd("AS6704T"), true);
  assert.equal(lcd("AS6804T"), true);
  assert.equal(lcd("AS6510T"), true);
  assert.equal(lcd("AS7110T"), true);
  assert.equal(lcd("AS6702T"), false);
  assert.equal(lcd("AS5404T"), false);
  assert.equal(lcd("AS3304T"), false);
  assert.equal(lcd("AS7116RDX"), false);
});

test("a rackmount keeps its M.2 drives apart too", () => {
  const [nas] = faces([bay("Disk 1"), bay("M.2-1", "m2")], "AS6212RD");
  assert.equal(nas.design, "rack");
  assert.equal(nas.slots.length, 12);
  assert.deepEqual(
    nas.internal.map((item) => item.key),
    ["M.2-1"],
  );
});

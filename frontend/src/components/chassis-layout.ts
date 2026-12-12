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

/**
 * How a model looks from the front. ASUSTOR builds three kinds: towers
 * with drive trays (Drivestor, Nimbustor, Lockerstor, and the expansion
 * units), the flat all-M.2 Flashstor, and rackmounts with their trays on
 * their side.
 */
export type Design = "tower" | "flash" | "rack";

/** A bay or M.2 slot, with the drive in it or empty. */
export interface Slot {
  /** Short name: "3" for a tray, "M.2-3" for an M.2 slot. */
  label: string;
  /** Its name as ADM gives it, for an empty one's tooltip: "Disk 3 (AS6004U-1)". */
  name: string;
  bay: BayView | null;
}

/** The NAS, or one of its expansion units. */
export interface Face {
  /** The expansion unit's name, or null for the NAS itself. */
  name: string | null;
  model: string;
  design: Design;
  /** Whether it has a display above its trays, as the bigger Lockerstors do. */
  lcd: boolean;
  /** Its bays or M.2 slots in order, empty ones among them. */
  slots: Slot[];
  /** M.2 drives inside a NAS whose front shows trays. */
  internal: BayView[];
}

/** The most bays drawn for a model, against a misread model name. */
const MAX_BAYS = 24;

/**
 * How many bays or M.2 slots a model has. ASUSTOR's model numbers end in
 * it: AS6704T has 4 bays, FS6712X 12 M.2 slots, AS7116RDX 16 bays, the
 * AS6004U expansion unit 4, the old AS-304T 4.
 */
export function bayCount(model: string): number | null {
  const match = /^[a-z]{2}-?\d{1,2}(\d{2})(?![\d])/i.exec(model.trim());
  if (!match) return null;
  const count = Number(match[1]);
  return count >= 1 && count <= MAX_BAYS ? count : null;
}

export function designOf(model: string): Design {
  const name = model.trim();
  if (/^FS\d/i.test(name)) return "flash";
  if (/^A[SX]-?\d{3,4}R/i.test(name)) return "rack";
  return "tower";
}

/** Whether a tower has a display: Lockerstors (AS65 and up) of 4 bays or more. */
function hasLcd(model: string): boolean {
  return /^AS(?:6[5-9]|7\d)\d{2}T/i.test(model.trim()) && (bayCount(model) ?? 0) >= 4;
}

/** "3" -> 3, "M.2-12" -> 12, "AS-T10G3-1" -> 1; "M.2" has none. */
export function slotNumber(label: string): number | null {
  const match = /(?:^|[^.\d])(\d+)$/.exec(label);
  return match ? Number(match[1]) : null;
}

/**
 * The bays in order, numbered from 1 to as many as the model has (or the
 * highest a drive is in), with drives in theirs and the rest empty. Drives
 * whose name has no number go last.
 */
function slots(bays: BayView[], count: number | null, name: (number: number) => string, m2: boolean): Slot[] {
  const numbered = new Map<number, BayView>();
  const others: BayView[] = [];
  for (const bay of bays) {
    const number = slotNumber(bay.label);
    if (number !== null && number >= 1 && number <= MAX_BAYS && !numbered.has(number)) {
      numbered.set(number, bay);
    } else {
      others.push(bay);
    }
  }
  const total = Math.max(count ?? 0, ...numbered.keys(), 0);
  const result: Slot[] = [];
  for (let number = 1; number <= total; number++) {
    result.push({ label: m2 ? `M.2-${number}` : String(number), name: name(number), bay: numbered.get(number) ?? null });
  }
  for (const bay of others) result.push({ label: bay.label, name: bay.label, bay });
  return result;
}

/**
 * The NAS and its expansion units, as they would stand side by side: which
 * design each is, and its bays. M.2 drives inside a tower or rackmount are
 * apart from its trays, since its front does not show them.
 */
export function faces(bays: BayView[], model: string): Face[] {
  const groups = new Map<string | null, BayView[]>([[null, []]]);
  for (const bay of bays) {
    const group = groups.get(bay.enclosure) ?? [];
    group.push(bay);
    groups.set(bay.enclosure, group);
  }
  const result: Face[] = [];
  for (const [name, members] of groups) {
    if (name === null) {
      const trays = members.filter((bay) => bay.form === "drive");
      let design = designOf(model);
      // An unknown model with M.2 drives alone is all-flash.
      if (design === "tower" && !trays.length && members.length && bayCount(model) === null) design = "flash";
      const count = bayCount(model);
      if (design === "flash") {
        result.push({
          name,
          model,
          design,
          lcd: false,
          slots: slots(members, count, (number) => `M.2-${number}`, true),
          internal: [],
        });
      } else {
        result.push({
          name,
          model,
          design,
          lcd: design === "tower" && hasLcd(model),
          slots: slots(trays, count, (number) => `Disk ${number}`, false),
          internal: members.filter((bay) => bay.form === "m2"),
        });
      }
    } else {
      // "AS6004U-1": the first AS6004U.
      const unitModel = name.replace(/-\d+$/, "");
      result.push({
        name,
        model: unitModel,
        design: designOf(unitModel) === "rack" ? "rack" : "tower",
        lcd: false,
        slots: slots(members, bayCount(unitModel), (number) => `Disk ${number} (${name})`, false),
        internal: [],
      });
    }
  }
  return result;
}

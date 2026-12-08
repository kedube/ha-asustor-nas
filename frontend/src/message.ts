/**
 * Fills in translated strings. They use the part of ICU message syntax that
 * Home Assistant's own translations use: `{name}` for a value, and
 * `{count, plural, one {# drive} other {# drives}}` for words that change
 * with a number, where `#` is the number and `=0 {…}` matches one exactly.
 */

type Part =
  | { kind: "text"; text: string }
  | { kind: "value"; name: string }
  | { kind: "plural"; name: string; forms: Map<string, Part[]> }
  | { kind: "number" };

export type Values = Record<string, string | number>;

export interface MessageOptions {
  /** The plural form a language uses for a number: "one", "few", "other"… */
  plural: (count: number) => string;
  /** How a number given as a value is shown. */
  number: (value: number) => string;
}

export class MessageError extends Error {}

const parsed = new Map<string, Part[] | null>();

/** The message with its values filled in; a message it cannot read shows as written. */
export function formatMessage(text: string, values: Values, options: MessageOptions): string {
  let parts = parsed.get(text);
  if (parts === undefined) {
    try {
      parts = parse(text);
    } catch {
      parts = null;
    }
    parsed.set(text, parts);
  }
  return parts ? render(parts, values, options) : text;
}

/** The names of the values a message uses; throws MessageError if it is malformed. */
export function messageValues(text: string): string[] {
  const names = new Set<string>();
  const collect = (parts: Part[]): void => {
    for (const part of parts) {
      if (part.kind === "value") names.add(part.name);
      if (part.kind === "plural") {
        names.add(part.name);
        for (const form of part.forms.values()) collect(form);
      }
    }
  };
  collect(parse(text));
  return [...names].sort();
}

function render(parts: Part[], values: Values, options: MessageOptions, count?: string): string {
  let out = "";
  for (const part of parts) {
    if (part.kind === "text") {
      out += part.text;
    } else if (part.kind === "number") {
      out += count ?? "#";
    } else if (!(part.name in values)) {
      // A value the caller did not give stays visible rather than vanishing.
      out += `{${part.name}}`;
    } else if (part.kind === "value") {
      out += show(values[part.name], options);
    } else {
      const value = values[part.name];
      const number = typeof value === "number" ? value : Number(value);
      const form =
        part.forms.get(`=${number}`) ?? part.forms.get(options.plural(number)) ?? part.forms.get("other") ?? [];
      out += render(form, values, options, show(value, options));
    }
  }
  return out;
}

function show(value: string | number, options: MessageOptions): string {
  return typeof value === "number" ? options.number(value) : value;
}

interface Cursor {
  text: string;
  at: number;
}

function parse(text: string): Part[] {
  const cursor = { text, at: 0 };
  const parts = parseParts(cursor, false);
  if (cursor.at < text.length) fail(cursor, 'a "}" without its "{"');
  return parts;
}

function parseParts(cursor: Cursor, inPlural: boolean): Part[] {
  const parts: Part[] = [];
  let text = "";
  const flush = (): void => {
    if (text) parts.push({ kind: "text", text });
    text = "";
  };
  while (cursor.at < cursor.text.length) {
    const char = cursor.text[cursor.at];
    if (char === "}") break;
    if (char === "{") {
      flush();
      cursor.at += 1;
      parts.push(parseValue(cursor));
    } else if (char === "#" && inPlural) {
      flush();
      parts.push({ kind: "number" });
      cursor.at += 1;
    } else {
      text += char;
      cursor.at += 1;
    }
  }
  flush();
  return parts;
}

const HEAD = /\s*(\w+)\s*(?:,\s*(\w+)\s*,)?\s*/y;
const FORM = /\s*(=\d+|\w+)?\s*/y;

/** What follows a "{": "name}" or "name, plural, one {…} other {…}}". */
function parseValue(cursor: Cursor): Part {
  const head = match(HEAD, cursor);
  if (!head) fail(cursor, "a value without a name");
  const [, name, type] = head;
  if (!type) {
    expect(cursor, "}");
    return { kind: "value", name };
  }
  if (type !== "plural") fail(cursor, `"${type}", where only "plural" is supported`);
  const forms = new Map<string, Part[]>();
  for (;;) {
    const selector = match(FORM, cursor)?.[1];
    if (cursor.text[cursor.at] === "}") break;
    if (!selector) fail(cursor, "a plural form without its name");
    expect(cursor, "{");
    forms.set(selector, parseParts(cursor, true));
    expect(cursor, "}");
  }
  cursor.at += 1;
  if (!forms.has("other")) fail(cursor, `{${name}, plural} without an "other" form`);
  return { kind: "plural", name, forms };
}

function match(pattern: RegExp, cursor: Cursor): RegExpExecArray | null {
  pattern.lastIndex = cursor.at;
  const found = pattern.exec(cursor.text);
  if (found) cursor.at = pattern.lastIndex;
  return found;
}

function expect(cursor: Cursor, char: string): void {
  if (cursor.text[cursor.at] !== char) fail(cursor, `something other than "${char}"`);
  cursor.at += 1;
}

function fail(cursor: Cursor, problem: string): never {
  throw new MessageError(`Found ${problem} at ${cursor.at} in: ${cursor.text}`);
}

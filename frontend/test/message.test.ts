import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMessage, MessageError, messageValues } from "../src/message.ts";

const english = {
  plural: (count: number) => new Intl.PluralRules("en").select(count),
  number: (value: number) => new Intl.NumberFormat("en").format(value),
};
const polish = { ...english, plural: (count: number) => new Intl.PluralRules("pl").select(count) };

test("values are filled in, and numbers formatted", () => {
  assert.equal(formatMessage("{bay}: {state}", { bay: "Disk 1", state: "Faulty" }, english), "Disk 1: Faulty");
  assert.equal(formatMessage("+{count} more", { count: 1234 }, english), "+1,234 more");
  // A value nobody gave stays visible.
  assert.equal(formatMessage("Up {time}", {}, english), "Up {time}");
});

test("plural forms follow the language's rules", () => {
  const apps = "{count, plural, one {# app installed} other {# apps installed}}";
  assert.equal(formatMessage(apps, { count: 1 }, english), "1 app installed");
  assert.equal(formatMessage(apps, { count: 2400 }, english), "2,400 apps installed");
  const files = "{count, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}";
  assert.equal(formatMessage(files, { count: 1 }, polish), "1 plik");
  assert.equal(formatMessage(files, { count: 3 }, polish), "3 pliki");
  assert.equal(formatMessage(files, { count: 5 }, polish), "5 plików");
  assert.equal(formatMessage(files, { count: 22 }, polish), "22 pliki");
  // A form the message leaves out falls back to "other".
  assert.equal(formatMessage(apps, { count: 3 }, polish), "3 apps installed");
});

test("exact matches win, and a plural can sit inside a sentence", () => {
  const text = "{count, plural, =0 {No updates} one {# update for {app}} other {# updates}}.";
  assert.equal(formatMessage(text, { count: 0 }, english), "No updates.");
  assert.equal(formatMessage(text, { count: 1, app: "Plex" }, english), "1 update for Plex.");
  assert.equal(formatMessage(text, { count: "7" }, english), "7 updates.");
  // "#" is only the number inside a plural.
  assert.equal(formatMessage("Slot #{n}", { n: 2 }, english), "Slot #2");
});

test("a malformed message shows as written", () => {
  assert.equal(formatMessage("Broken {count", { count: 1 }, english), "Broken {count");
  assert.equal(formatMessage("{count, plural, one {#}}", { count: 1 }, english), "{count, plural, one {#}}");
});

test("the values a message uses", () => {
  assert.deepEqual(messageValues("{volume}: {state}"), ["state", "volume"]);
  assert.deepEqual(messageValues("{count, plural, one {# on {port}} other {#}}"), ["count", "port"]);
  assert.deepEqual(messageValues("No values"), []);
  for (const bad of ["{", "}", "{a", "{a b}", "{n, select, a {x} other {y}}", "{n, plural, one {x}}"]) {
    assert.throws(() => messageValues(bad), MessageError, bad);
  }
});

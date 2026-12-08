import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { hasString, LANGUAGES, languageFor, loadLanguage, translate } from "../src/localize.ts";
import { messageValues } from "../src/message.ts";

const folder = new URL("../src/translations/", import.meta.url);
const read = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`${code}.json`, folder), "utf8"));
const english = read("en");

test("every translation file is listed, and every listed language has one", () => {
  const files = readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length));
  assert.deepEqual([...files].sort(), [...LANGUAGES].sort());
});

for (const code of LANGUAGES.filter((code) => code !== "en")) {
  test(`${code} has every string, with the same values as English`, () => {
    const strings = read(code);
    assert.deepEqual(Object.keys(strings), Object.keys(english), "keys, in English's order");
    for (const [key, text] of Object.entries(strings)) {
      assert.ok(typeof text === "string" && text.trim(), `${key} is empty`);
      assert.deepEqual(messageValues(text), messageValues(english[key]), `${key}: ${text}`);
      // ICU reads an apostrophe before a brace as quoting the brace.
      assert.doesNotMatch(text, /'[{}]/, `${key}: ${text}`);
    }
  });
}

test("a language shows itself, else its base language, else English", () => {
  assert.equal(languageFor("de"), "de");
  assert.equal(languageFor("de-CH"), "de");
  assert.equal(languageFor("pt-BR"), "pt-BR");
  assert.equal(languageFor("pt-PT"), "pt");
  assert.equal(languageFor("es-419"), "es");
  assert.equal(languageFor("zh-Hant"), "zh-Hant");
  assert.equal(languageFor("zh-TW"), "zh-Hant");
  assert.equal(languageFor("zh-Hant-HK"), "zh-Hant");
  assert.equal(languageFor("zh-CN"), "zh-Hans");
  assert.equal(languageFor("nn"), "nb");
  assert.equal(languageFor("en-GB"), "en");
  assert.equal(languageFor("tlh"), "en");
  assert.equal(languageFor("constructor"), "en");
  assert.equal(languageFor(undefined), "en");
});

test("English is built in, with its plurals", () => {
  assert.equal(translate("en", "nas.status.issues", { count: 1 }), "1 needs attention");
  assert.equal(translate("en", "nas.status.issues", { count: 3 }), "3 need attention");
  assert.equal(translate("en", "issue.disk", { bay: "Disk 2", state: "Faulty" }), "Disk 2: Faulty");
  assert.ok(hasString("backup.kind.rsync"));
  assert.ok(!hasString("backup.kind.cloud"));
  assert.ok(!hasString("constructor"));
});

test("another language loads on demand; until then English stands in", async () => {
  assert.equal(translate("de", "card.name"), english["card.name"]);
  await loadLanguage("de");
  assert.equal(translate("de", "drive.serial"), read("de")["drive.serial"]);
  // A language without a file leaves English in place.
  await loadLanguage("tlh");
  assert.equal(translate("tlh", "drive.serial"), english["drive.serial"]);
});

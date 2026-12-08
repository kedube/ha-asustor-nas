import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatBytes,
  formatDuration,
  formatGigabytes,
  formatLinkSpeed,
  formatMebibytes,
  formatNumber,
  formatPercent,
  formatRelative,
} from "../src/format.ts";

const en = { language: "en", number_format: "language" };
const de = { language: "de", number_format: "language" };

test("sizes are in decimal units, as drives are sold", () => {
  assert.equal(formatBytes(0, en), "0 B");
  assert.equal(formatBytes(999, en), "999 B");
  assert.equal(formatBytes(286e9, en), "286 GB");
  assert.equal(formatBytes(3.84e12, en), "3.84 TB");
  assert.equal(formatBytes(16.3e12, en), "16.3 TB");
  assert.equal(formatGigabytes(8002, en), "8 TB");
  assert.equal(formatGigabytes(null, en), undefined);
});

test("memory is in binary units", () => {
  assert.equal(formatMebibytes(512, en), "512 MiB");
  assert.equal(formatMebibytes(16384, en), "16 GiB");
  assert.equal(formatMebibytes(6851, en), "6.69 GiB");
  assert.equal(formatMebibytes(2 * 1024 * 1024, en), "2 TiB");
});

test("link speeds switch to Gbit/s from 1000 Mbit/s", () => {
  assert.equal(formatLinkSpeed(100, en), "100 Mbit/s");
  assert.equal(formatLinkSpeed(2500, en), "2.5 Gbit/s");
  assert.equal(formatLinkSpeed(10000, en), "10 Gbit/s");
});

test("percentages follow the language", () => {
  assert.equal(formatPercent(42, en), "42%");
  assert.equal(formatPercent(9.5, en), "9.5%");
  assert.equal(formatPercent(42, de), "42 %");
});

test("numbers follow the number format chosen in Home Assistant", () => {
  assert.equal(formatNumber(1234.5, en), "1,234.5");
  assert.equal(formatNumber(1234.5, { language: "en", number_format: "decimal_comma" }), "1.234,5");
  assert.equal(formatNumber(1234.5, { language: "en", number_format: "none" }), "1234.5");
});

test("durations show the two largest units", () => {
  assert.equal(formatDuration(12 * 86400 + 5 * 3600 + 7 * 60, en), "12d 5h");
  assert.equal(formatDuration(2 * 3600 + 3 * 60 + 9, en), "2h 3m");
  assert.equal(formatDuration(86400 + 30, en), "1d");
  assert.equal(formatDuration(45, en), "45s");
});

test("relative times round before choosing the unit", () => {
  const now = Date.UTC(2026, 11, 8, 12);
  assert.equal(formatRelative(now + 30_000, en, now), "in 30 seconds");
  // 59.6 minutes reads as an hour, not "in 60 minutes".
  assert.equal(formatRelative(now + 3576_000, en, now), "in 1 hour");
  assert.equal(formatRelative(now + 18 * 3600_000, en, now), "in 18 hours");
  assert.equal(formatRelative(now - 86400_000, en, now), "yesterday");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { chartScale, downsample, gapThreshold, nearest, niceStep } from "../src/components/chart-scale.ts";

test("steps are 1, 2 or 5 times a power of ten", () => {
  assert.equal(niceStep(8, 4), 2);
  assert.equal(niceStep(10, 4), 5);
  assert.equal(niceStep(600, 4), 200);
  assert.equal(niceStep(0.9, 4), 0.5);
  assert.equal(niceStep(0, 4), 1);
  assert.equal(niceStep(Number.NaN, 4), 1);
});

test("a labelled chart ends on round values", () => {
  const scale = chartScale([41, 43, 47], { minSpan: 10, ticks: true });
  assert.deepEqual(scale, { low: 35, high: 50, ticks: [35, 40, 45, 50] });
});

test("limits given are kept", () => {
  assert.deepEqual(chartScale([5, 6, 7], { min: 0, max: 100 }), { low: 0, high: 100, ticks: [] });
  const scale = chartScale([1, 2], { min: 0, minSpan: 10 });
  assert.equal(scale.low, 0);
  assert.ok(scale.high >= 10);
});

test("a steady reading is not blown up to fill the chart", () => {
  const scale = chartScale([50, 50, 50]);
  assert.ok(scale.high - scale.low >= 10);
  assert.ok(scale.low < 50 && scale.high > 50);
});

test("no readings still give a usable range", () => {
  const scale = chartScale([], { min: 0 });
  assert.equal(scale.low, 0);
  assert.ok(Number.isFinite(scale.high) && scale.high > 0);
});

test("a gap is ten readings missing, and at least five minutes", () => {
  const every = (step: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ t: i * step, v: i }));
  assert.equal(gapThreshold(every(30_000, 2)), Number.POSITIVE_INFINITY);
  assert.equal(gapThreshold(every(30_000, 20)), 300_000);
  assert.equal(gapThreshold(every(120_000, 20)), 1_200_000);
});

test("downsampling keeps the mean and the reading before the start", () => {
  const points = Array.from({ length: 1000 }, (_, i) => ({ t: i * 1000, v: i % 2 ? 10 : 20 }));
  const result = downsample(points, 10_000, 999_000, 100);
  assert.ok(result.length <= 52);
  assert.equal(result[0].t, 9000);
  const mean = result.slice(1).reduce((sum, point) => sum + point.v, 0) / (result.length - 1);
  assert.ok(Math.abs(mean - 15) < 0.5);
  // Short histories are left alone.
  assert.equal(downsample(points.slice(0, 10), 0, 9000, 100).length, 10);
});

test("the nearest reading in time", () => {
  const points = [
    { t: 0, v: 1 },
    { t: 10, v: 2 },
    { t: 20, v: 3 },
  ];
  assert.equal(nearest(points, 12)?.t, 10);
  assert.equal(nearest(points, 16)?.t, 20);
  assert.equal(nearest(points, -5)?.t, 0);
  assert.equal(nearest(points, 100)?.t, 20);
  assert.equal(nearest([], 5), undefined);
});

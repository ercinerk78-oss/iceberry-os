import assert from "node:assert/strict";
import test from "node:test";
import { compareCurrentLeadPeriod, compareMonthlyLeadCounts, leadReportDateParts } from "./monthly-lead-comparison";

test("every month is compared with the common completed-month average, not the previous month", () => {
  const result = compareMonthlyLeadCounts([100, 200, 150, 180]);
  assert.equal(result.averageCount, 150);
  assert.equal(result.completedMonthCount, 3);
  assert.ok(Math.abs(result.changes[0]! + 100 / 3) < 1e-10);
  assert.ok(Math.abs(result.changes[1]! - 100 / 3) < 1e-10);
  assert.equal(result.changes[2], 0);
  assert.equal(result.changes[3], 20);
});

test("the ongoing month does not lower or raise the average", () => {
  assert.equal(compareMonthlyLeadCounts([100, 200, 0]).averageCount, 150);
  assert.equal(compareMonthlyLeadCounts([100, 200, 900]).averageCount, 150);
});

test("completed months without applications still count toward the average", () => {
  const result = compareMonthlyLeadCounts([0, 100, 75]);
  assert.equal(result.averageCount, 50);
  assert.deepEqual(result.changes, [-100, 100, 50]);
});

test("missing history and a zero average never produce invented percentages", () => {
  assert.deepEqual(compareMonthlyLeadCounts([]), { averageCount: null, completedMonthCount: 0, changes: [] });
  assert.deepEqual(compareMonthlyLeadCounts([40]), { averageCount: null, completedMonthCount: 0, changes: [null] });
  assert.deepEqual(compareMonthlyLeadCounts([0, 0, 40]).changes, [null, null, null]);
  assert.equal(compareMonthlyLeadCounts([0, 0, 40]).averageCount, 0);
});

test("negative, fractional and non-finite counts are rejected", () => {
  for (const value of [-1, 0.5, NaN, Infinity]) {
    assert.throws(() => compareMonthlyLeadCounts([100, value]));
  }
});

const date = (value: string) => new Date(`${value}T12:00:00+03:00`);

test("December's first eight days use previous months' first eight days, not their full totals", () => {
  const result = compareCurrentLeadPeriod([
    date("2026-10-01"), date("2026-10-08"), date("2026-10-09"),
    date("2026-11-01"), date("2026-11-08"), date("2026-11-08"), date("2026-11-08"), date("2026-11-30"),
    date("2026-12-01"), date("2026-12-07"), date("2026-12-08"), date("2026-12-08"), date("2026-12-08"), date("2026-12-08"),
    date("2026-12-09"),
  ], ["2026-10", "2026-11"], date("2026-12-08"));
  assert.equal(result.elapsedDays, 8);
  assert.equal(result.averageCount, 3);
  assert.equal(result.currentCount, 6);
  assert.equal(result.change, 100);
});

test("same-period averages include zero months and handle absent or zero history", () => {
  const values = [date("2026-11-02"), date("2026-11-03"), date("2026-12-01")];
  assert.equal(compareCurrentLeadPeriod(values, ["2026-10", "2026-11"], date("2026-12-08")).averageCount, 1);
  assert.equal(compareCurrentLeadPeriod(values, [], date("2026-12-08")).change, null);
  assert.equal(compareCurrentLeadPeriod(values, ["2026-10"], date("2026-12-08")).change, null);
});

test("Turkish day boundaries and year boundaries select the correct comparison period", () => {
  const now = new Date("2027-01-01T00:00:00+03:00");
  assert.deepEqual(leadReportDateParts(now), { year: 2027, monthIndex: 0, day: 1, key: "2027-01" });
  const result = compareCurrentLeadPeriod([
    date("2026-12-01"), new Date("2026-12-31T21:00:00Z"), new Date("2027-01-01T01:00:00+03:00"),
  ], ["2026-12"], now);
  assert.equal(result.currentCount, 1);
  assert.equal(result.change, 0);
});

test("short months use their existing days, and invalid baseline months are rejected", () => {
  const result = compareCurrentLeadPeriod([date("2026-02-28"), date("2026-03-31")], ["2026-02"], date("2026-03-31"));
  assert.equal(result.change, 0);
  for (const months of [["2026-12"], ["2027-01"], ["2026-13"], ["2026-11", "2026-11"]]) {
    assert.throws(() => compareCurrentLeadPeriod([], months, date("2026-12-08")));
  }
});

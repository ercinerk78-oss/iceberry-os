import assert from "node:assert/strict";
import test from "node:test";
import { turkeyDateTime } from "./turkey-date-time";
import { dateTime } from "./warehouse";
import { procurementDateTime } from "./procurement";

test("operation times use Turkey time regardless of server time zone", () => {
  for (const format of [turkeyDateTime, dateTime, procurementDateTime]) {
    assert.equal(format("2026-12-24T09:04:00Z"), "24 Ara 2026 12:04");
    assert.equal(format("2026-12-24T12:04:00+03:00"), "24 Ara 2026 12:04");
    assert.equal(format(new Date("2026-12-31T22:30:00Z")), "1 Oca 2027 01:30");
    assert.equal(format("2026-07-01T09:04:00Z"), "1 Tem 2026 12:04");
  }
});

test("missing and invalid times do not crash transaction history", () => {
  for (const format of [turkeyDateTime, dateTime, procurementDateTime]) {
    assert.equal(format(null), "-");
    assert.equal(format(undefined), "-");
    assert.equal(format("invalid"), "-");
  }
});

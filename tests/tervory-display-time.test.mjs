import assert from "node:assert/strict";
import test from "node:test";
import { formatTervoryEventTime } from "../lib/tervory/display-time.ts";

test("Tervory event times include seconds and the explicit AmmoSync business timezone", () => {
  assert.equal(
    formatTervoryEventTime(1_788_635_757),
    "05 Sep 2026, 12:15:57 MST (UTC-07:00)",
  );
});

test("Phoenix business time remains MST across summer and winter", () => {
  assert.equal(
    formatTervoryEventTime(Date.parse("2026-01-15T12:00:00Z") / 1_000),
    "15 Jan 2026, 05:00:00 MST (UTC-07:00)",
  );
  assert.equal(
    formatTervoryEventTime(Date.parse("2026-07-15T12:00:00Z") / 1_000),
    "15 Jul 2026, 05:00:00 MST (UTC-07:00)",
  );
});

test("configured zones that observe daylight saving time show the event-specific offset", () => {
  assert.equal(
    formatTervoryEventTime(Date.parse("2026-01-15T12:00:00Z") / 1_000, "America/New_York"),
    "15 Jan 2026, 07:00:00 EST (UTC-05:00)",
  );
  assert.equal(
    formatTervoryEventTime(Date.parse("2026-07-15T12:00:00Z") / 1_000, "America/New_York"),
    "15 Jul 2026, 08:00:00 EDT (UTC-04:00)",
  );
});

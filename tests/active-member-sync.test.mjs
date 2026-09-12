import assert from "node:assert/strict";
import test from "node:test";

import {
  ACTIVE_MEMBER_SYNC_INTERVAL_SECONDS,
  activeMemberNeedsSync,
} from "../lib/active-member-sync.ts";

const current = {
  email: "owner@example.com",
  displayName: "AmmoSync Owner",
};

test("unchanged active-member identity stays read-only inside the sync window", () => {
  assert.equal(ACTIVE_MEMBER_SYNC_INTERVAL_SECONDS, 900);
  assert.equal(activeMemberNeedsSync({
    ...current,
    lastSeenAtEpoch: 101,
  }, current, 1000), false);
});

test("active-member identity refreshes at the sync boundary", () => {
  assert.equal(activeMemberNeedsSync({
    ...current,
    lastSeenAtEpoch: 100,
  }, current, 1000), true);
});

test("identity changes and missing timestamps refresh immediately", () => {
  assert.equal(activeMemberNeedsSync({
    ...current,
    email: "old@example.com",
    lastSeenAtEpoch: 999,
  }, current, 1000), true);
  assert.equal(activeMemberNeedsSync({
    ...current,
    displayName: "Old Name",
    lastSeenAtEpoch: 999,
  }, current, 1000), true);
  assert.equal(activeMemberNeedsSync({
    ...current,
    lastSeenAtEpoch: null,
  }, current, 1000), true);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeTervoryRegistrySearch,
  TERVORY_MAX_SEARCH_VALUE_BYTES,
} from "../lib/tervory/contracts.ts";

test("bounds normalized registry searches for D1 LIKE patterns", () => {
  const value = normalizeTervoryRegistrySearch("  très   long 🚀 registry search value that keeps going  ");
  assert.equal(value, value.toUpperCase());
  assert.doesNotMatch(value, /\s{2,}/u);
  assert.ok(new TextEncoder().encode(value).byteLength <= TERVORY_MAX_SEARCH_VALUE_BYTES);
  assert.ok(new TextEncoder().encode(`%${value}%`).byteLength <= 50);
});

import assert from "node:assert/strict";
import test from "node:test";
import { databasePoolSize } from "../src/lib/database-pool";

test("database concurrency has a small default and a bounded operator override", () => {
  assert.equal(databasePoolSize(undefined), 2);
  assert.equal(databasePoolSize(""), 2);
  for (const size of [1, 2, 5]) assert.equal(databasePoolSize(String(size)), size);
  for (const value of ["0", "6", "-1", "1.5", "invalid", "Infinity"]) assert.throws(() => databasePoolSize(value));
});

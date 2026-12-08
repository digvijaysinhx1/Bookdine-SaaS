import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("reservation fingerprint cleanup removes only the obsolete column and index", async () => {
  const sql = await readFile(new URL("../migrations/031_remove_reservation_fingerprint.sql", import.meta.url), "utf8");
  assert.match(sql, /DROP INDEX IF EXISTS public\.reservations_unique_active_payload/i);
  assert.match(sql, /DROP COLUMN IF EXISTS request_fingerprint/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM|UPDATE\s+public\.reservations/i);
});

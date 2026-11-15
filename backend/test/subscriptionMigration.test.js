import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/019_subscription_entitlements.sql", import.meta.url), "utf8");

test("subscription migration extends the existing plan and subscription tables", () => {
  assert.match(migration, /ALTER TABLE public\.plans[\s\S]*ADD COLUMN IF NOT EXISTS slug/);
  assert.match(migration, /ALTER TABLE public\.subscriptions[\s\S]*ADD COLUMN IF NOT EXISTS billing_interval/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS public\.(plans|subscriptions)\s*\(/i);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS public\.payments\s*\(/i);
});

test("migration seeds the configured INR pricing and non-unlimited Enterprise capacities", () => {
  assert.match(migration, /\('starter','monthly',79900::bigint,false\)/);
  assert.match(migration, /\('starter','yearly',799000::bigint,false\)/);
  assert.match(migration, /\('growth','monthly',199900::bigint,false\)/);
  assert.match(migration, /\('growth','yearly',1999000::bigint,false\)/);
  assert.match(migration, /\('enterprise','custom',NULL::bigint,true\)/);
  assert.match(migration, /\('enterprise','max_tables','0'\)/);
  assert.match(migration, /UPDATE public\.plans SET name = 'Starter', slug = 'starter'/);
  assert.match(migration, /UPDATE public\.plans SET name = 'Growth', slug = 'growth'/);
});

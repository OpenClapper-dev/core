// Finding an instance's database and bucket (scripts/instance-resources.mjs); the Cloudflare calls are not run here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasBucket, resolveDatabase } from "./instance-resources.mjs";

const dbs = [{ uuid: "id-1", name: "oc-db" }, { uuid: "id-2", name: "oc-staging-db" }];

test("the database is found by name, or by a pinned id that carries that name", () => {
  assert.equal(resolveDatabase(dbs, { name: "oc-staging-db" }), "id-2");
  assert.equal(resolveDatabase(dbs, { id: "id-1", name: "oc-db" }), "id-1");
});

test("a missing database is an error that names the bootstrap, never a reason to create one", () => {
  assert.throws(() => resolveDatabase(dbs, { name: "oc-stagng-db" }), /no D1 database oc-stagng-db.*Bootstrap instance/);
  assert.throws(() => resolveDatabase([], { name: "oc-db" }), /Bootstrap instance/);
});

test("a pinned id must exist and be the named database", () => {
  assert.throws(() => resolveDatabase(dbs, { id: "id-9", name: "oc-db" }), /id-9 is no database of this account/);
  assert.throws(() => resolveDatabase(dbs, { id: "id-2", name: "oc-db" }), /is the database oc-staging-db, but D1_DATABASE_NAME is oc-db/);
});

test("a bucket is there only under its whole name", () => {
  const listing = "name:           oc-media\ncreation_date:  2026-10-18T10:00:00.000Z\n\nname:           oc-staging-media\ncreation_date:  2026-10-22T10:00:00.000Z\n";
  assert.equal(hasBucket(listing, "oc-media"), true);
  assert.equal(hasBucket(listing, "oc-staging-media"), true);
  assert.equal(hasBucket(listing, "oc-staging"), false);
  assert.equal(hasBucket("", "oc-media"), false);
});

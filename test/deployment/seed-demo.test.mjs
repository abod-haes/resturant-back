import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import pg from "pg";

const require = createRequire(import.meta.url);
const { verifyPassword } = require("../../dist/common/crypto/password.js");
const seedScript = new URL("../../scripts/seed-jubran.mjs", import.meta.url);
const migrationScript = new URL("../../scripts/migrate.mjs", import.meta.url);

test("Jubran replacement seed dry-run rolls back and committed data is complete in disposable PostgreSQL", async () => {
  assert.equal(process.env.NODE_ENV, "test");
  assert.ok(process.env.DATABASE_URL);
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.ok(url.pathname.endsWith("_test"));
  const database = "jubran_" + randomBytes(8).toString("hex") + "_test";
  const admin = new pg.Client({ connectionString: url.toString() });
  let created = false;
  let pool;
  try {
    await admin.connect();
    await admin.query('CREATE DATABASE "' + database + '"');
    created = true;
    url.pathname = "/" + database;
    const password = randomBytes(20).toString("base64url");
    const env = {
      ...process.env, DATABASE_URL: url.toString(), APP_ENV: "staging",
      SEED_FULL_CONFIRM: "I_UNDERSTAND_THIS_WRITES_TO_STAGING",
      SEED_REPLACE_CONFIRM: "DELETE_ALL_RESTAURANT_DATA",
      SEED_PASSWORD_JUBRAN_OWNER: password,
      SEED_JUBRAN_LOGO_URL: "",
    };
    const run = (script, args = [], overrides = {}) => execFileSync(process.execPath,
      [script.pathname, ...args], { env: { ...env, ...overrides }, stdio: "pipe", encoding: "utf8" });
    run(migrationScript);
    pool = new pg.Pool({ connectionString: url.toString() });
    assert.throws(() => run(seedScript, [], { APP_ENV: "production" }), /SEED_FULL_CONFIRM/);
    assert.throws(() => run(seedScript, [], { SEED_REPLACE_CONFIRM: "" }), /replacement confirmation/);
    assert.match(run(seedScript, ["--dry-run"]), /DRY RUN successful/);
    assert.equal((await pool.query("SELECT count(*)::int AS total FROM restaurants")).rows[0].total, 0);

    // The current seed is deliberately destructive; only the newly created disposable DB is used.
    // Do not print stdout, which contains generated test-only passwords.
    assert.match(run(seedScript), /Replacement seed committed/);
    const restaurants = await pool.query("SELECT slug,branch_mode FROM restaurants");
    assert.deepEqual(restaurants.rows, [{ slug: "jubran", branch_mode: "single" }]);
    const owner = await pool.query("SELECT password_hash FROM users WHERE username='jubran.owner'");
    assert.equal(owner.rowCount, 1);
    assert.equal(await verifyPassword(password, owner.rows[0].password_hash), true);
    for (const [table, count] of [
      ["branches", 1], ["categories", 12], ["products", 80], ["floors", 2],
      ["areas", 4], ["restaurant_tables", 50], ["qr_credentials", 50], ["users", 14],
    ]) {
      assert.equal((await pool.query("SELECT count(*)::int AS total FROM " + table)).rows[0].total, count, table);
    }
    assert.equal((await pool.query("SELECT count(*)::int AS total FROM users WHERE role='EMPLOYEE' AND (assignment_scope <> 'branch' OR floor_id IS NOT NULL OR area_id IS NOT NULL)")).rows[0].total, 0);
    assert.equal((await pool.query("SELECT count(*)::int AS total FROM qr_credentials WHERE revoked_at IS NULL")).rows[0].total, 50);
  } finally {
    if (pool) await pool.end();
    try {
      if (created) await admin.query('DROP DATABASE "' + database + '"');
    } finally {
      await admin.end();
    }
  }
});

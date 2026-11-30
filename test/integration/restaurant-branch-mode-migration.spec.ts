import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";

describe("restaurant branch mode migration (PostgreSQL)", () => {
  let pool: Pool;

  beforeAll(() => {
    const url = process.env.DATABASE_URL;
    if (process.env.NODE_ENV !== "test" || !url || !new URL(url).pathname.endsWith("_test")) {
      throw new Error("An isolated _test database is required");
    }
    pool = new Pool({ connectionString: url });
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  async function inTransaction(run: (client: PoolClient) => Promise<void>) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await run(client);
    } finally {
      try {
        await client.query("ROLLBACK");
      } finally {
        client.release();
      }
    }
  }

  it("backfills old restaurants by total registered branches without removing or changing branches", async () => {
    await inTransaction(async (client) => {
      await client.query("CREATE TEMP TABLE restaurants (id uuid PRIMARY KEY) ON COMMIT DROP");
      await client.query(`CREATE TEMP TABLE branches (
        id uuid PRIMARY KEY,
        restaurant_id uuid NOT NULL REFERENCES restaurants(id),
        is_active boolean NOT NULL
      ) ON COMMIT DROP`);
      await client.query("SET LOCAL search_path TO pg_temp, pg_catalog");

      const empty = randomUUID();
      const single = randomUUID();
      const inactive = randomUUID();
      const multi = randomUUID();
      const disabledMulti = randomUUID();
      const ids = [empty, single, inactive, multi, disabledMulti];
      for (const id of ids) {
        await client.query("INSERT INTO restaurants(id) VALUES($1)", [id]);
      }
      for (const [restaurantId, active] of [
        [single, true], [inactive, false], [multi, true], [multi, false],
        [disabledMulti, false], [disabledMulti, false],
      ] as const) {
        await client.query("INSERT INTO branches(id,restaurant_id,is_active) VALUES($1,$2,$3)", [
          randomUUID(), restaurantId, active,
        ]);
      }
      const before = await client.query("SELECT * FROM branches ORDER BY id");
      const migration = readFileSync(resolve(process.cwd(),
        "database/migrations/20261130164000_restaurant_branch_mode.sql"), "utf8");
      await client.query(migration);

      const after = await client.query<{ id: string; branch_mode: string }>(
        "SELECT id,branch_mode FROM restaurants");
      expect(Object.fromEntries(after.rows.map(row => [row.id, row.branch_mode]))).toEqual({
        [empty]: "single", [single]: "single", [inactive]: "single",
        [multi]: "multi", [disabledMulti]: "multi",
      });
      expect((await client.query("SELECT * FROM branches ORDER BY id")).rows).toEqual(before.rows);
    });
  });

  it("enforces allowed values and preserves the default for legacy inserts in the migrated schema", async () => {
    await inTransaction(async (client) => {
      const id = randomUUID();
      const created = await client.query<{ branch_mode: string }>(
        "INSERT INTO restaurants(id,name,slug) VALUES($1,$2,$3) RETURNING branch_mode",
        [id, "Branch mode test", "branch-mode-" + id],
      );
      expect(created.rows[0].branch_mode).toBe("multi");
      await client.query("UPDATE restaurants SET branch_mode='single' WHERE id=$1", [id]);
      for (const [value, code] of [["other", "23514"], [null, "23502"]] as const) {
        await client.query("SAVEPOINT branch_mode_constraint");
        try {
          await expect(client.query("UPDATE restaurants SET branch_mode=$1 WHERE id=$2", [value,id]))
            .rejects.toMatchObject({ code });
        } finally {
          await client.query("ROLLBACK TO SAVEPOINT branch_mode_constraint");
          await client.query("RELEASE SAVEPOINT branch_mode_constraint");
        }
      }
      expect((await client.query<{ branch_mode: string }>(
        "SELECT branch_mode FROM restaurants WHERE id=$1", [id],
      )).rows[0].branch_mode).toBe("single");
    });
  });
});

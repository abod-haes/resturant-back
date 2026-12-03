import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";

describe("employee location routing migration (PostgreSQL)", () => {
  let pool: Pool;
  beforeAll(() => {
    const url = process.env.DATABASE_URL;
    if (process.env.NODE_ENV !== "test" || !url || !new URL(url).pathname.endsWith("_test")) {
      throw new Error("An isolated _test database is required");
    }
    pool = new Pool({ connectionString: url });
  });
  afterAll(async () => { if (pool) await pool.end(); });

  async function rejectsConstraint(client: PoolClient, query: string, values: string[], code: string) {
    await client.query("SAVEPOINT invalid_assignment");
    try {
      await expect(client.query(query, values)).rejects.toMatchObject({ code });
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT invalid_assignment");
      await client.query("RELEASE SAVEPOINT invalid_assignment");
    }
  }

  it("preserves branch defaults and enforces floor, area and branch relationships", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const restaurant = randomUUID(), branch = randomUUID(), otherBranch = randomUUID();
      const floor = randomUUID(), otherFloor = randomUUID(), foreignFloor = randomUUID();
      const area = randomUUID(), employee = randomUUID();
      await client.query("INSERT INTO restaurants(id,name,slug,branch_mode) VALUES($1,'Test',$2,'multi')",
        [restaurant, "assignment-" + restaurant]);
      for (const id of [branch, otherBranch]) {
        await client.query("INSERT INTO branches(id,restaurant_id,name,slug) VALUES($1,$2,'Test',$3)",
          [id, restaurant, "assignment-" + id]);
      }
      for (const [id, branchId] of [[floor, branch], [otherFloor, branch], [foreignFloor, otherBranch]]) {
        await client.query("INSERT INTO floors(id,restaurant_id,branch_id,name) VALUES($1,$2,$3,$4)",
          [id, restaurant, branchId, id]);
      }
      await client.query("INSERT INTO areas(id,restaurant_id,branch_id,floor_id,name) VALUES($1,$2,$3,$4,'Test')",
        [area, restaurant, branch, floor]);
      const created = await client.query(
        "INSERT INTO users(id,username,display_name,password_hash,role,restaurant_id,branch_id,department) VALUES($1,$2,'Test',$3,'EMPLOYEE',$4,$5,'waiter') RETURNING assignment_scope,floor_id,area_id",
        [employee, "emp-" + employee, "x".repeat(40), restaurant, branch]);
      expect(created.rows[0]).toEqual({ assignment_scope: "branch", floor_id: null, area_id: null });
      await rejectsConstraint(client, "UPDATE users SET assignment_scope='floor' WHERE id=$1", [employee], "23514");
      await rejectsConstraint(client, "UPDATE users SET assignment_scope='floor',floor_id=$2 WHERE id=$1",
        [employee, foreignFloor], "23503");
      await rejectsConstraint(client, "UPDATE users SET assignment_scope='area',floor_id=$2,area_id=$3 WHERE id=$1",
        [employee, otherFloor, area], "23503");
      await client.query("UPDATE users SET assignment_scope='area',floor_id=$2,area_id=$3 WHERE id=$1",
        [employee, floor, area]);
      await rejectsConstraint(client, "DELETE FROM areas WHERE id=$1", [area], "23503");
      await client.query("UPDATE areas SET archived_at=now(),is_active=false WHERE id=$1", [area]);
      const retained = await client.query("SELECT assignment_scope,floor_id,area_id FROM users WHERE id=$1", [employee]);
      expect(retained.rows[0]).toEqual({ assignment_scope: "area", floor_id: floor, area_id: area });
      await client.query("UPDATE users SET assignment_scope='branch',floor_id=NULL,area_id=NULL WHERE id=$1", [employee]);
    } finally {
      try { await client.query("ROLLBACK"); } finally { client.release(); }
    }
  });
});

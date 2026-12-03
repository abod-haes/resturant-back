import type { Kysely, Transaction } from "kysely";
import type { CallRoutingMode, CallType, DatabaseTables } from "../../database/database.types";

type Db = Kysely<DatabaseTables> | Transaction<DatabaseTables>;
interface CallTarget {
  restaurantId: string;
  branchId: string;
  tableId: string;
  type: CallType;
  routingMode: CallRoutingMode;
}
/** The current database assignment, not the JWT, determines eligibility. */
export async function eligibleCallRecipients(db: Db, target: CallTarget, now: Date, recipientId?: string) {
  let query = db.selectFrom("employee_shifts")
    .innerJoin("users", "users.id", "employee_shifts.user_id")
    .innerJoin("branches", "branches.id", "employee_shifts.branch_id")
    .innerJoin("restaurant_tables", join => join.on("restaurant_tables.id", "=", target.tableId)
      .onRef("restaurant_tables.branch_id", "=", "branches.id")
      .onRef("restaurant_tables.restaurant_id", "=", "branches.restaurant_id"))
    .innerJoin("areas", "areas.id", "restaurant_tables.area_id")
    .innerJoin("floors", "floors.id", "areas.floor_id")
    .select("users.id as user_id").distinct()
    .where("employee_shifts.branch_id", "=", target.branchId)
    .where("employee_shifts.restaurant_id", "=", target.restaurantId)
    .where("employee_shifts.ended_at", "is", null)
    .where("employee_shifts.auto_end_at", ">", now)
    .where("users.is_active", "=", true).where("users.archived_at", "is", null)
    .where("users.role", "=", "EMPLOYEE").where("users.must_change_password", "=", false)
    .whereRef("users.restaurant_id", "=", "employee_shifts.restaurant_id")
    .whereRef("users.branch_id", "=", "employee_shifts.branch_id")
    .whereRef("users.department", "=", "employee_shifts.department")
    .where("branches.is_active", "=", true)
    .where("branches.restaurant_id", "=", target.restaurantId)
    .where("restaurant_tables.is_active", "=", true).where("restaurant_tables.archived_at", "is", null)
    .where("areas.is_active", "=", true).where("areas.archived_at", "is", null)
    .where("floors.is_active", "=", true).where("floors.archived_at", "is", null)
    .where(eb => eb.or([
      eb("users.assignment_scope", "=", "branch"),
      eb.and([eb("users.assignment_scope", "=", "floor"), eb("users.floor_id", "=", eb.ref("floors.id"))]),
      eb.and([eb("users.assignment_scope", "=", "area"), eb("users.floor_id", "=", eb.ref("floors.id")),
        eb("users.area_id", "=", eb.ref("areas.id"))]),
    ]))
    .$if(target.routingMode === "department_on_shift", qb => qb.where("employee_shifts.department", "=", target.type));
  if (recipientId !== undefined) query = query.where("users.id", "=", recipientId);
  return query.execute();
}

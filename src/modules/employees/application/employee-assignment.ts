import { BadRequestException } from "@nestjs/common";
import type { Kysely, Transaction } from "kysely";
import type { DatabaseTables, EmployeeAssignmentScope } from "../../../database/database.types";

type Db = Kysely<DatabaseTables> | Transaction<DatabaseTables>;
export interface AssignmentInput {
  assignmentScope?: EmployeeAssignmentScope;
  floorId?: string | null;
  areaId?: string | null;
}
export interface Assignment {
  assignment_scope: EmployeeAssignmentScope;
  floor_id: string | null;
  area_id: string | null;
}
export function assignmentProvided(input: AssignmentInput): boolean {
  return input.assignmentScope !== undefined || input.floorId !== undefined || input.areaId !== undefined;
}
function invalid(): never {
  throw new BadRequestException({ code: "INVALID_EMPLOYEE_ASSIGNMENT", message: "Choose an active location within the employee branch" });
}
/** Caller holds the restaurant lock also used by facility mutations. */
export async function resolveEmployeeAssignment(db: Db, restaurantId: string, branchId: string, input: AssignmentInput): Promise<Assignment> {
  const scope = input.assignmentScope;
  if (!assignmentProvided(input)) return { assignment_scope: "branch", floor_id: null, area_id: null };
  if (scope === "branch" && input.floorId == null && input.areaId == null) {
    return { assignment_scope: scope, floor_id: null, area_id: null };
  }
  if (scope === "floor" && input.floorId && input.areaId == null) {
    const floor = await db.selectFrom("floors").select("id")
      .where("id", "=", input.floorId).where("restaurant_id", "=", restaurantId)
      .where("branch_id", "=", branchId).where("is_active", "=", true).where("archived_at", "is", null)
      .executeTakeFirst();
    if (floor) return { assignment_scope: scope, floor_id: floor.id, area_id: null };
  }
  if (scope === "area" && input.areaId) {
    const area = await db.selectFrom("areas")
      .innerJoin("floors", "floors.id", "areas.floor_id")
      .select(["areas.id", "areas.floor_id"])
      .where("areas.id", "=", input.areaId).where("areas.restaurant_id", "=", restaurantId)
      .where("areas.branch_id", "=", branchId).where("areas.is_active", "=", true)
      .where("areas.archived_at", "is", null).where("floors.is_active", "=", true)
      .where("floors.archived_at", "is", null).executeTakeFirst();
    if (area && (input.floorId == null || input.floorId === area.floor_id)) {
      return { assignment_scope: scope, floor_id: area.floor_id, area_id: area.id };
    }
  }
  return invalid();
}
export async function assignmentNames(db: Db, assignment: Assignment) {
  const floor = assignment.floor_id ? await db.selectFrom("floors").select("name")
    .where("id", "=", assignment.floor_id).executeTakeFirst() : null;
  const area = assignment.area_id ? await db.selectFrom("areas").select("name")
    .where("id", "=", assignment.area_id).executeTakeFirst() : null;
  return { floor_name: floor?.name ?? null, area_name: area?.name ?? null };
}

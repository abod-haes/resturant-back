#!/usr/bin/env node
/** Fail CI on malformed/doubled YAML keys, broken local refs and missing versioned operations. */
import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";

const spec = parseDocument(readFileSync("openapi/restaurant.v1.yaml","utf8"), {
  uniqueKeys: true, strict: true,
});
if (spec.errors.length) {
  throw new Error("OpenAPI YAML invalid:\n" + spec.errors.map(e => e.message).join("\n"));
}
const doc = spec.toJS();
if (!doc || typeof doc !== "object" || doc.openapi !== "3.1.0" ||
  doc.info?.version !== "0.12.4-draft" || !doc.paths || !doc.components?.schemas) {
  throw new Error("OpenAPI root, version or schemas missing");
}
const ops = new Set();
for (const [path, definitions] of Object.entries(doc.paths)) {
  if (!path.startsWith("/")) throw new Error("Path must be absolute");
  for (const [method, operation] of Object.entries(definitions)) {
    if (!["get","post","patch","put","delete"].includes(method)) continue;
    if (!operation?.operationId || ops.has(operation.operationId)) {
      throw new Error("Missing or duplicate operationId: " + path + " " + method);
    }
    ops.add(operation.operationId);
    if (!operation.responses || !Object.keys(operation.responses).some(k => /^2\d\d$/.test(k))) {
      throw new Error("Operation lacks a successful response: " + operation.operationId);
    }
  }
}
function walk(node) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach(walk); return; }
  if (typeof node.$ref === "string") {
    const prefix = "#/components/schemas/";
    if (!node.$ref.startsWith(prefix) ||
      !(node.$ref.slice(prefix.length) in doc.components.schemas)) {
      throw new Error("Unresolved or external ref: " + node.$ref);
    }
  }
  Object.values(node).forEach(walk);
}
walk(doc);
for (const [path, method] of [
  ["/auth/restaurant-identity","get"],
  ["/admin/platform-admins","post"], ["/admin/platform-admins","get"],
  ["/admin/platform-admins/{id}","get"], ["/admin/platform-admins/{id}","patch"],
  ["/admin/platform-admins/{id}/reset-password","post"],
  ["/employee/web-push/config","get"], ["/employee/web-push/subscriptions","post"], ["/employee/web-push/subscriptions/{id}","delete"],
  ["/employee/devices","post"], ["/employee/devices","get"], ["/employee/devices/{id}","delete"],
  ["/employee/devices/{id}/preferences","get"], ["/employee/devices/{id}/preferences","patch"],
  ["/owner/events","get"], ["/employee/events","get"],
  ["/public/calls","post"], ["/employee/shifts/start","post"],
  ["/owner/branches/{branchId}/media/images","post"],
  ["/owner/branches/{branchId}/media/documents","post"],
  ["/owner/branches/{branchId}/media","get"],
  ["/owner/branches/{branchId}/media/{id}","delete"],
  ["/owner/branches/{branchId}/media/{id}/download","get"],
  ["/owner/branches/{branchId}/products/{productId}/gallery","put"],
]) {
  if (!doc.paths[path]?.[method]) throw new Error("Missing contract: " + method + " " + path);
}
for (const path of ["/auth/restaurant-identity","/owner/events","/employee/events","/employee/devices"]) {
  const method = path.endsWith("devices") ? "post" : "get";
  if (!doc.paths[path][method].security?.some(x => Object.hasOwn(x, "bearerAuth"))) {
    throw new Error("Bearer security missing from " + path);
  }
}
for (const [path,method] of [["/employee/web-push/config","get"],["/employee/web-push/subscriptions","post"],["/employee/web-push/subscriptions/{id}","delete"]]) {
  if (!doc.paths[path][method].security?.some(x => Object.hasOwn(x,"bearerAuth"))) {
    throw new Error("Bearer security missing from " + path);
  }
}
const fixture = JSON.parse(readFileSync("mocks/contracts/push-realtime-v1.9.json","utf8"));
if (fixture.schemaVersion !== "1.9.0" || fixture.registered?.data?.expoPushToken !== undefined) {
  throw new Error("Push contract fixture version/redaction invalid");
}
const platformAdmins = JSON.parse(readFileSync("mocks/contracts/platform-admins-v1.12.json","utf8"));
if (platformAdmins.schemaVersion !== "1.12.0" ||
  platformAdmins.created?.data?.role !== "PLATFORM_ADMIN" ||
  platformAdmins.created?.data?.mustChangePassword !== true ||
  platformAdmins.created?.data?.initialPassword !== undefined ||
  !Array.isArray(platformAdmins.list?.data)) {
  throw new Error("v1.12 platform administrator fixture invalid or secrets leaked");
}
const media = JSON.parse(readFileSync("mocks/contracts/media-v1.11.json","utf8"));
if (media.schemaVersion !== "1.11.0" || media.document?.data?.url !== null ||
  media.image?.data?.kind !== "image" || !Array.isArray(media.gallery?.data)) {
  throw new Error("v1.11 media fixture missing or private PDF leaked");
}

const mockSeed = JSON.parse(readFileSync("mocks/fixtures.json", "utf8"));
if (mockSeed.schemaVersion !== "1.2.0" || !Array.isArray(mockSeed.calls) ||
  !Array.isArray(mockSeed.ownerAlerts)) {
  throw new Error("Canonical v1.2 mock seed is missing");
}
const callIds = new Set(mockSeed.calls.map(call => call.id));
const branchIds = new Set(mockSeed.branches.map(branch => branch.id));
for (const alert of mockSeed.ownerAlerts) {
  if (!callIds.has(alert.callId) || !branchIds.has(alert.branchId)) {
    throw new Error("Demo owner alert must link an existing call and branch");
  }
}

// BR-01: fail if the mode/default or representative error contracts drift.
const onboarding = JSON.parse(readFileSync("mocks/contracts/restaurant-onboarding-v1.4.json", "utf8"));
const identity = JSON.parse(readFileSync("mocks/contracts/restaurant-identity-v1.json", "utf8"));
const branchMenu = JSON.parse(readFileSync("mocks/contracts/branch-menu-v1.6.json", "utf8"));
const modeValues = ["single", "multi"];
function assertContract(condition, message) {
  if (!condition) throw new Error("BR-01 contract: " + message);
}
const schemas = doc.components.schemas;
const createMode = doc.paths["/admin/restaurants"].post.requestBody.content["application/json"].schema.properties.branchMode;
const patchMode = doc.paths["/admin/restaurants/{id}"].patch.requestBody.content["application/json"].schema.properties.branchMode;
for (const mode of [createMode, patchMode, schemas.RestaurantSummary.properties.branchMode, schemas.AuthenticatedRestaurantIdentity.properties.branchMode]) {
  assertContract(JSON.stringify(mode.enum) === JSON.stringify(modeValues), "mode enum drift");
}
assertContract(createMode.default === "multi" && patchMode.default === undefined, "legacy mode defaults");
assertContract(schemas.RestaurantSummary.required.includes("branchMode"), "summary mode required");
assertContract(schemas.AuthenticatedRestaurantIdentity.required.includes("branchMode") &&
  schemas.AuthenticatedRestaurantIdentity.required.includes("defaultBranchId") &&
  schemas.AuthenticatedRestaurantIdentity.properties.defaultBranchId.type.includes("null"), "identity mode and nullable default required");
assertContract(!schemas.RestaurantBrandingIdentity.required.includes("branchMode"), "branding PATCH remains compatible");
assertContract(onboarding.request.branchMode === "single" && onboarding.createdResponse.data.branchMode === "single" &&
  onboarding.detailResponse.data.initialBranch.id === onboarding.createdResponse.data.branchId &&
  onboarding.updatedResponse.data.branchMode === "multi" &&
  onboarding.updatedResponse.data.initialBranch.id === onboarding.createdResponse.data.branchId, "onboarding fixtures");
for (const key of ["owner", "ownerSingle", "employeePendingDomain", "ownerWithoutActiveBranch"]) {
  const data = identity[key].data;
  assertContract(modeValues.includes(data.branchMode) && Object.hasOwn(data, "defaultBranchId"), "identity fixture " + key);
}
assertContract(identity.ownerWithoutActiveBranch.data.defaultBranchId === null, "null default fixture");
for (const restaurant of mockSeed.restaurants) {
  const branches = mockSeed.branches.filter(branch => branch.restaurantId === restaurant.id);
  assertContract(restaurant.branchMode === (branches.length > 1 ? "multi" : "single") &&
    branches.some(branch => branch.id === restaurant.defaultBranchId), "mock branch scope " + restaurant.id);
}
for (const [code, status] of [["SINGLE_BRANCH_LIMIT_REACHED",409],["LAST_ACTIVE_BRANCH",409],["PLAN_LIMIT_REACHED",403],["FORBIDDEN",403],["NOT_FOUND",404]]) {
  const example = branchMenu.branchModeErrors[code];
  assertContract(example.status === status && example.response.error.code === code &&
    typeof example.response.requestId === "string", "error fixture " + code);
}
assertContract(onboarding.modeConflictResponse.error.code === "BRANCH_MODE_CONFLICT", "mode conflict fixture");
if (JSON.stringify(schemas.NotificationPreference.enum) !== JSON.stringify(["sound","vibration","sound_and_vibration","disabled"]) ||
  JSON.stringify(schemas.Employee.properties.assignmentScope.enum) !== JSON.stringify(["branch","floor","area"]) ||
  fixture.registered.data.notificationPreference !== "sound" ||
  fixture.devicePreference.data.notificationPreference !== "vibration") {
  throw new Error("CALL-02 preference or assignment contract drift");
}
for (const method of ["get","patch"]) {
  if (!doc.paths["/employee/devices/{id}/preferences"][method].security?.some(x => Object.hasOwn(x,"bearerAuth"))) {
    throw new Error("CALL-02 device preference bearer security missing");
  }
}
console.log("OpenAPI and versioned fixtures OK (" + ops.size + " operations)");

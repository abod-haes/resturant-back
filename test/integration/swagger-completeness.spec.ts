import { readFileSync } from "node:fs";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { parseDocument } from "yaml";
import request from "supertest";
import { AppModule } from "../../src/app.module";
import { configureHttpApp } from "../../src/bootstrap";

/**
 * Every route in the maintained 96-operation reference must appear in
 * Nest-generated Swagger. Conversely, newly added live routes must be
 * documented in the versioned reference before they can ship.
 */
describe("Complete executable Swagger coverage (PostgreSQL)", () => {
  let app: INestApplication;
  beforeAll(async () => {
    if (process.env.NODE_ENV !== "test") throw new Error("Swagger test requires NODE_ENV=test");
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configureHttpApp(app);
    await app.init();
  });
  afterAll(async () => {
    if (app) await app.close();
  });

  it("serves interactive Swagger and the whole generated OpenAPI JSON", async () => {
    const ui = await request(app.getHttpServer()).get("/api/docs");
    expect(ui.status).toBe(200);
    expect(ui.text).toContain("swagger-ui");
    const response = await request(app.getHttpServer()).get("/api/docs-json");
    expect(response.status).toBe(200);
    expect(response.body.openapi).toMatch(/^3\./);
    expect(response.body.info.title).toBe("Restaurant Platform API");
    expect(response.body.components.schemas.ApiErrorEnvelope).toBeDefined();
    expect(response.body.components.securitySchemes.bearer).toBeDefined();
  });

  it("publishes branch mode and default-branch DTOs without changing the branding response", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json");
    expect(response.status).toBe(200);
    const schemas = response.body.components.schemas;
    for (const name of ["CreateRestaurantDto", "UpdateRestaurantDto", "OnboardingDataDto", "RestaurantSummaryDto", "RestaurantDetailsDto", "AuthenticatedRestaurantIdentityDto"]) {
      expect(schemas[name].properties.branchMode.enum).toEqual(["single", "multi"]);
    }
    expect(schemas.CreateRestaurantDto.properties.branchMode.default).toBe("multi");
    expect(schemas.CreateRestaurantDto.required).not.toContain("branchMode");
    expect(schemas.UpdateRestaurantDto.required ?? []).not.toContain("branchMode");
    for (const name of ["OnboardingDataDto", "RestaurantSummaryDto", "RestaurantDetailsDto", "AuthenticatedRestaurantIdentityDto"]) {
      expect(schemas[name].required).toContain("branchMode");
    }
    expect(schemas.AuthenticatedRestaurantIdentityDto.required).toContain("defaultBranchId");
    expect(schemas.AuthenticatedRestaurantIdentityDto.properties.defaultBranchId).toMatchObject({
      type: "string", format: "uuid", nullable: true,
    });
    expect(schemas.OwnerIdentityDto.properties.branchMode).toBeUndefined();
    expect(schemas.OwnerIdentityDto.properties.defaultBranchId).toBeUndefined();
    const paths = response.body.paths;
    expect(paths["/api/v1/admin/restaurants/{id}"].patch.responses["409"].description).toContain("BRANCH_MODE_CONFLICT");
    expect(paths["/api/v1/owner/branches"].post.responses["409"].description).toContain("SINGLE_BRANCH_LIMIT_REACHED");
    expect(paths["/api/v1/owner/branches/{branchId}"].patch.responses["409"].description).toContain("LAST_ACTIVE_BRANCH");
  });

  it("exports explicit nullable primitive types and preserves requiredness (issue #35)", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json");
    expect(response.status).toBe(200);
    expect(response.body.info.version).toBe("0.12.4");
    const schemas = response.body.components.schemas;
    const fields = [
      { dto: "UserDto", field: "restaurantId", type: "string", required: true, format: "uuid" },
      { dto: "UserDto", field: "branchId", type: "string", required: true, format: "uuid" },
      { dto: "BranchDto", field: "currency", type: "string", required: true },
      { dto: "CallHistoryDto", field: "tableLabel", type: "string", required: false },
      { dto: "CallHistoryDto", field: "branchName", type: "string", required: false },
      { dto: "CallHistoryDto", field: "floorName", type: "string", required: false },
      { dto: "CallHistoryDto", field: "areaName", type: "string", required: false },
      { dto: "EmployeeDto", field: "floorId", type: "string", required: true, format: "uuid" },
      { dto: "EmployeeDto", field: "areaId", type: "string", required: true, format: "uuid" },
      { dto: "BranchCallSettingsDto", field: "enabled", type: "boolean", required: false },
      { dto: "BranchCallSettingsDto", field: "waiterEnabled", type: "boolean", required: false },
      { dto: "BranchCallSettingsDto", field: "hookahEnabled", type: "boolean", required: false },
    ];
    for (const { dto, field, type, required, format } of fields) {
      const schema = schemas[dto];
      expect(schema.properties[field]).toMatchObject({ type, nullable: true });
      if (format) expect(schema.properties[field].format).toBe(format);
      expect((schema.required ?? []).includes(field)).toBe(required);
    }
  });

  it("documents location and device preference contracts", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json");
    expect(response.status).toBe(200);
    const schemas = response.body.components.schemas;
    expect(schemas.EmployeeDto.properties.assignmentScope.enum).toEqual(["branch","floor","area"]);
    expect(schemas.PushDeviceDto.properties.notificationPreference.enum).toEqual(["sound","vibration","sound_and_vibration","disabled"]);
    const path = response.body.paths["/api/v1/employee/devices/{id}/preferences"];
    expect(path.get).toBeDefined();
    expect(path.patch).toBeDefined();
  });

  it("keeps canonical YAML and Nest runtime operation inventories in exact parity", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json");
    expect(response.status).toBe(200);
    const runtime = response.body as {
      paths: Record<string, Record<string, { tags?: string[]; responses?: Record<string, unknown> }>>;
    };
    const yaml = parseDocument(readFileSync("openapi/restaurant.v1.yaml", "utf8"), {
      uniqueKeys: true, strict: true,
    });
    expect(yaml.errors).toHaveLength(0);
    const reference = yaml.toJS() as { paths: Record<string, Record<string, unknown>> };
    const methods = ["get", "post", "put", "patch", "delete"];
    const referenceOperations = new Set<string>(), runtimeOperations = new Set<string>();

    for (const [path, operations] of Object.entries(reference.paths)) {
      for (const method of methods) {
        if (operations[method]) referenceOperations.add(method.toUpperCase() + " " + path);
      }
    }
    for (const [fullPath, operations] of Object.entries(runtime.paths)) {
      expect(fullPath.startsWith("/api/v1/")).toBe(true);
      const path = fullPath.slice("/api/v1".length);
      for (const method of methods) {
        const operation = operations[method];
        if (!operation) continue;
        runtimeOperations.add(method.toUpperCase() + " " + path);
        expect(operation.tags?.length).toBeGreaterThan(0);
        expect(operation.responses?.default).toMatchObject({
          content: { "application/json": {
            schema: { $ref: "#/components/schemas/ApiErrorEnvelope" },
          } },
        });
        expect(Object.keys(operation.responses ?? {}).some(status => /^2\d\d$/.test(status))).toBe(true);
      }
    }
    expect([...runtimeOperations].sort()).toEqual([...referenceOperations].sort());
    expect(runtimeOperations.size).toBeGreaterThanOrEqual(89);
  });
});

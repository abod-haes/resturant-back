# BR-01 — Restaurant branch mode

Status: **BR-B01–B08 verified; BR-B09 final acceptance submitted. Do not deploy without approval.**
Baseline: e35d34084b77ee92bf6337e88bd0694dc47644d1 (`main`).
Working branch: `feature/restaurant-branch-mode`.

## Database decisions (BR-B01)

- Use the existing restaurants table and Kysely database types. No new tables, no branch deletion or ID regeneration.
- `branch_mode` is a non-null varchar(6) with a check constraint restricting values to `single` and `multi`.
- Migration classifies existing restaurants with zero or one registered branch as single; more than one as multi, including disabled branches. An existing zero-branch or inactive-only restaurant is not silently repaired or assigned a fake branch ID.
- SQL default after backfill is multi, deliberately retaining legacy insert behavior for clients that previously omitted branch mode. The admin API compatibility/default must be implemented and documented in BR-B02.
- Jubran seed explicitly declares single. Existing seed reset behavior is not changed or executed by this task.
- Existing restaurant timestamp triggers may update updated_at for backfilled multi restaurants; no trigger is disabled. Branch rows are not updated.
- BR-B01 only adds schema and typed storage. It does not enforce branch count or last-active rules; those are gated on BR-B03/B04. Never release this intermediate revision.

## Verification and release

New integration tests exercise migration SQL against transaction-local temporary tables and verify the migrated schema's default, accepted values, invalid value and null constraint.
Actual production data was not queried. Before eventual release, inspect aggregate registered/active branch counts, investigate zero/inactive-only restaurants, back up the database and coordinate migration with the backend rollout while old writers are quiesced.
Use the existing migration runner, first on an isolated test database:
```sh
npm run db:migrate
npm run db:migrate
npm run db:migrate:check
npx --no-install jest --config jest.config.cjs --runInBand --runTestsByPath test/integration/restaurant-branch-mode-migration.spec.ts
```
Run the remaining repository gates and the full BR-01 acceptance suite before release.
No production migration, reseed, deployment or merge authorized.
Migration history is forward-only; do not edit an applied migration.

## Known verification blockers at intake

- Local Git access could not resolve github.com; source inspection used GitHub's connector.
- Local PostgreSQL and installed repository dependencies were not available. No integration, build, lint or typecheck pass is claimed.
- Existing deployment seed test references scripts/seed-complete.mjs, absent from the baseline tree. This pre-existing mismatch must be assessed before claiming the complete CI pipeline passes. Do not execute the destructive seed against production.
- BR-B02 through BR-B09 remain pending until BR-B01 is verified.

## BR-B01 verification attempt 1 (2026-11-30)

GitHub Actions run 46466003208, commit d4c25c4c7eed120060fdb71ed1252a78371355b0:
- Install, PostgreSQL 17 startup, migration, migration reapply and checksum gate: PASS.
- New migration integration suite: PASS (2 tests); existing database schema, onboarding, branches/menu, tables/QR, platform admins and health suites: PASS.
- The npm script's positional test/integration path also selected all other integration suites despite the extra pattern. Full suite: 67 passed, 5 failed; 7 suites passed, 4 failed.
- Failures: visits-calls (analytics 404), plans-subscriptions (analytics 404 twice), auth (cookie refresh 401), Swagger completeness (invalid canonical YAML).
- Architecture, typecheck, lint, build: skipped by fail-fast runner.
- The original baseline CI already failed check:contract due to invalid YAML (run 46282506146). Remaining failures require baseline reproduction; they are not yet classified as confirmed pre-existing.
- Follow-up workflow uses exact Jest file selection and a separate regression job against pinned main baseline to distinguish existing failures. No existing test or quality workflow is disabled.

## Baseline comparison and corrections (2026-11-30)

Run 46466668563: the focused migration job passed all steps (migration twice, checksum, two integration tests, architecture, typecheck, lint and build). The independent pinned main job reproduced the exact five failures: 65 passed/5 failed, compared with feature branch 67 passed/5 failed. No new integration failure was detected in that comparison.

- Analytics was intentionally removed in commit 10a7887728c1c08575c77a75a231ec2a88965494. Do not restore the removed endpoints or audit browsing. Update obsolete analytics route tests to verify the remaining operational entitlement policy and tenant-scoped call history; explicitly verify analytics route absence.
- Browser cookie tests must use the same Origin on login and refresh; retain denial for missing/untrusted origins. No production authentication code changed.
- Repair malformed Web Push YAML pattern and remove duplicated older blocks, preserving the stricter expiration bounds.
- Update obsolete deployment seed tests for the current Jubran script. The replacement seed is only executed against a newly created, disposable localhost test database, never against an existing operational database.
- Run the full original verification sequence on the feature branch; do not change the original quality.yml. No test is skipped or marked as passing by override. Final verification remains pending.

## Verification attempt 3 and Swagger parity correction

Run 46467211256, commit 5e7d22c506be0e7dcd97c37ee36a6d4d4c742afb:
- Migration, checksum, focused migration tests (2/2), architecture, typecheck, lint, build and contract parser (105 operations): PASS.
- Unit tests: 68/68 PASS. Integration: 71/72 PASS; auth, subscription and call-history corrections verified.
- The sole remaining failure is exact Swagger inventory parity: the existing DELETE logo routes for platform admins and owners were missing from the maintained YAML. Added documentation for both routes, including tenant scope, successful deletion, MEDIA_IN_USE and pending storage deletion. No runtime endpoint changes.
- Full verification must rerun. E2E, runtime export and deployment tests were skipped by the preceding failed integration gate.

## BR-B01 acceptance

Run 46468221218 at 310edf52d929dd3840866234dcbb91ba860c4a59: all 19 workflow steps through deployment tests passed (68 unit, 72 integration, 3 E2E, 2 deployment tests; focused migration rerun 2/2). OpenAPI inventory 107 operations. BR-B01 closed.

## BR-B02 admin API

Create and update accept optional branchMode single/multi; explicitly null or other values rejected. Create without mode uses multi for legacy compatibility; PATCH omission preserves current mode. Responses for create/list/detail/update always include branchMode. The original branchCount remains the active count. Existing platform admin roles retained; owner cannot update admin resources. No branch IDs regenerated. Mode persisted in atomic onboarding and audit metadata.

An early downgrade guard under the existing restaurant row lock prevents switching to single unless exactly one registered and active branch exists. This is a safety prerequisite for accepting mode changes, not completion of BR-B03/B04: branch creation enforcement and last-active guard are pending, as are concurrency acceptance tests. Do not deploy intermediate code. Full CI pending.

## BR-B02 acceptance

Run 46469055291 at cc1ca9a6795e78a8b54b64100dcd877be832106d: all quality gates passed, 68 unit tests, 73 integration tests, 3 E2E and 2 deployment tests; focused migration 2/2. BR-B02 closed.

## BR-B03 branch service

- Existing owner create transaction now reads branch_mode under the same restaurant FOR UPDATE lock used by admin mode changes. Single mode rejects a second registered branch, including inactive branches, with 409 SINGLE_BRANCH_LIMIT_REACHED; a legacy zero-branch tenant can create its first branch if otherwise entitled. Multi continues to enforce the existing subscription cap with 403 PLAN_LIMIT_REACHED. Existing tenant and subscription authorization runs before mode/limit checks.
- Existing patch transaction prevents an active-to-inactive transition when no other active tenant branch exists, in either mode, returning 409 LAST_ACTIVE_BRANCH. Already-inactive no-op and reactivation remain supported. Explicit null isActive is invalid input. Read/edit routes, IDs, currency guard, audit and other payloads retained.
- Integration coverage added for single mode with spare plan capacity, inactive-only legacy rows, concurrent create denial, stable branch identity, atomic rejected patch, and concurrent multi branch disable (one success and one 409), with existing plan-limit checks retained.
- BR-B04 concurrent mode transition acceptance and BR-B05 identity remain pending. Full CI required.

## BR-B03 acceptance

Run 46469950983 at 2be77e633cd2eb8029122258976255ec600e4674: all quality gates passed; unit 68/68, integration 75/75, E2E 3/3, deployment 2/2, focused migration 2/2. BR-B03 closed.

## BR-B04 mode transitions

The mode writer introduced in BR-B02 already uses the restaurant row lock shared with branch creation and state changes (BR-B03). No duplicate service or endpoint is needed. Upgrade changes only restaurants.branch_mode and audit metadata; downgrade requires exactly one registered and active branch. Existing inactive branches count towards the total. Neither transition recreates or deletes any branch. New acceptance tests verify preserved IDs/slugs/menu records, both active and inactive second-branch conflicts, zero and inactive-only legacy conflicts, audit trail, and concurrent downgrade vs creation (only one legal winner). Full CI pending.

## BR-B04 acceptance

Run 46470541977 at 06fdbc8d9584c652b2b3cc063ec05dc352dbf9d6: all quality gates passed; unit 68/68, integration 78/78, E2E 3/3, deployment 2/2, focused migration 2/2. BR-B04 closed.

## BR-B05 authenticated identity

GET /api/v1/auth/restaurant-identity adds required branchMode and nullable defaultBranchId. Owner default is the earliest active registered branch (created_at, id); employee default is only the assigned active branch. Single statement reads both values from the authenticated tenant. No active owner branch returns null; existing inactive employee authentication denial is unchanged. No new endpoint or changes to branding PATCH, login, public QR/menu or authorization. OpenAPI separates the unchanged branding response from the extended authenticated identity. Added contract fixtures and real PostgreSQL coverage for ordering, inactive fallback, null and roles. Full CI pending.

## BR-B05 acceptance

Run 46471317683 at 3d5f7016b95d678e396f1223df3ec8c0d79ce15c: all quality gates passed; unit 68/68, integration 79/79, E2E 3/3, deployment 2/2, focused migration 2/2. BR-B05 closed.

## BR-B06 backward compatibility

No client source or existing route is changed. The existing journey now additionally verifies live tenant mode changes against unchanged owner branch-scoped routes, product/menu, floors/areas/tables, call settings, original QR URL and visit token, employee shift and call history, existing Expo device, browser session and Web Push registry, and realtime recipient/branch filtering. Web Push test configuration is isolated with ephemeral keys and mocked transport; actual external provider and installed client/browser/device behavior remain unverified. Existing E2E expiry and tenant-isolation scenarios are retained. Full CI pending.

### BR-B06 verification correction

Run 46471956454 at ee70995acd6035bfee658d66f8c35e2a3ad3ce44: migration, architecture, typecheck, lint, build, contract, unit 68/68 and integration 79/79 passed. E2E 3/4: the new test assumed the first realtime event was a call, but the preceding shift.updated event was correctly delivered. The test now waits for call.created with a bounded timeout and asserts its original call ID and branch. No production SSE behavior changed. Full rerun required.

## BR-B06 acceptance

Run 46472584229 at 0c81b74c815f1c3a7dbf5f79e3ac46b99f439679: all quality gates passed; unit 68/68, integration 79/79, E2E 4/4, deployment 2/2, focused migration 2/2. BR-B06 closed at backend/API level. Physical clients and actual external push delivery remain outside the evidence.

## BR-B07 error and authorization contract

Keep the shared HTTP error envelope and status mapping unchanged. Only platform admins may create restaurants or change branch mode, including direct calls to the shared admin service; the existing owner branding-only path remains supported. BranchesService independently requires an authenticated owner scope. HTTP regression coverage asserts exact SINGLE_BRANCH_LIMIT_REACHED, BRANCH_MODE_CONFLICT, LAST_ACTIVE_BRANCH (409), PLAN_LIMIT_REACHED and FORBIDDEN (403), NOT_FOUND (404), rejected unknown mode fields (400), requestId/header correlation and no branch/mode/audit mutation on denied requests. Employee mobile and browser mode/branch mutations are denied. Full CI pending.

## BR-B07 acceptance

Run 46480415858 at 0231fc9bdb80c78d3eaf92c9dd73835a8832529a: all quality gates passed; unit 68/68, integration 80/80, E2E 4/4, deployment 2/2, focused migration 2/2. BR-B07 closed.

## BR-B08 contracts and frontend handoff

Updated PRD, ERD, RBAC, API contract, changelog and admin/owner handoffs. Extended mock fixtures and contract check for enum/default/nullable identity/errors, preserving mock schema versions and API v1 (draft version unchanged until release approval). The frontend must select branch only in Settings for multi and hide branch selection/management for single; do not infer mode from branchCount. Client cache isolation and null recovery documented. No client repositories edited. Full CI pending.

## BR-B08 acceptance

Run 46481366210 at 8b522f2824a409f62d8038935749cbff4afd3d70: all gates passed; 107 operations and extended fixture checks, unit 68/68, integration 80/80, E2E 4/4, deployment 2/2, focused migration 2/2. BR-B08 closed.

## BR-B09 final acceptance

The repository diff is confined to backend modules, schema, seed, contract/fixtures, tests, documentation and feature-branch CI. No existing quality.yml gate changed. Runtime writers reviewed: onboarding creates exactly one initial branch; BranchesService is the only operational branch-create/state writer; menu copy may update currency under its existing tenant lock; the replacement seed is a separate explicitly destructive operation, not a release step. Added concurrent recovery test for legacy empty single and executable Swagger DTO/409 checks. CI exports a downloadable runtime OpenAPI artifact. The acceptance matrix is in TEST_CASES.md. All final quality gates must be green on the final commit; use the linked GitHub Actions run for evidence, not this pre-run report.

### Release boundaries (not executed)

- No merge, production migration, destructive seed, deployment, production data inspection or client changes have been authorized.
- Before release: approve the feature, review current main and CI, take a verified DB backup, quiesce old writers, review legacy zero/inactive-only aggregates, apply migration using the existing runner in an approved release, run db:migrate:check, start the matching backend version, and smoke-test admin/owner/QR/employee clients. Avoid rolling back the schema automatically or editing migration history.
- Read-only preflight query (for the operator, not executed): 
```sql
SELECT r.id, count(b.id) AS registered_branches,
       count(b.id) FILTER (WHERE b.is_active) AS active_branches
FROM restaurants r LEFT JOIN branches b ON b.restaurant_id=r.id
GROUP BY r.id
HAVING count(b.id)=0 OR count(b.id) FILTER (WHERE b.is_active)=0;
```
- Legacy empty/inactive-only tenants need explicit recovery rather than fabricating a default ID. Backfill updates restaurant timestamps where existing triggers apply. No branch data removed.
- Existing dependency install uses npm install (repository has no committed lockfile); no new dependencies. Real client smoke and delivery, production backup/restore and load remain NOT RUN. UI implementation/accessibility are separate frontend scope.


## BR-FINAL-CLOSE — nullable contract correction

Issue #35: explicitly document the eight nullable primitive fields in UserDto, BranchDto, CallHistoryDto and BranchCallSettingsDto; keep existing required/optional semantics. Runtime OpenAPI 0.12.3 and draft inventory 0.12.3-draft. The integration Swagger regression asserts each primitive, nullability, requiredness and UUID format. No service, validation, migration, QR or production configuration changes. Final closure requires fresh CI evidence, the actual generated artifact, frontend contract synchronization and verified main CI. No production actions taken.

### BR-FINAL-CLOSE first verification and security follow-up

Run 46621924326 at 707d3d6828c51660b5a4a2aafbddab73896cc094: architecture, contract, typecheck, lint, migrations/reapply/check, unit 68/68, integration 83/83 (including #35 regression), E2E 4/4, build, deployment script tests and 107-operation runtime export passed. Full npm audit failed: 19 moderate and one high finding, involving glob/minimatch (development toolchain) and sharp/libvips/libheif/librsvg. Artifact 15472454606 is not the final approved release artifact. Candidate remediation pins sharp 0.35.6 and targeted glob 14.0.6/minimatch 11.0.9 overrides rather than a forced framework upgrade. Existing image/QR tests must rerun; no upload logic or database changes. Require fresh full and production-only audits and every existing gate before merging. No production changes.

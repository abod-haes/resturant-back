# BR-01 — Restaurant branch mode

Status: **BR-B01 draft; verification pending. Do not deploy.**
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

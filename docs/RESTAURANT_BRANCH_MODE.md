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
npm run test:integration -- --testPathPatterns=restaurant-branch-mode-migration
```
Run the remaining repository gates and the full BR-01 acceptance suite before release.
No production migration, reseed, deployment or merge authorized.
Migration history is forward-only; do not edit an applied migration.

## Known verification blockers at intake

- Local Git access could not resolve github.com; source inspection used GitHub's connector.
- Local PostgreSQL and installed repository dependencies were not available. No integration, build, lint or typecheck pass is claimed.
- Existing deployment seed test references scripts/seed-complete.mjs, absent from the baseline tree. This pre-existing mismatch must be assessed before claiming the complete CI pipeline passes. Do not execute the destructive seed against production.
- BR-B02 through BR-B09 remain pending until BR-B01 is verified.

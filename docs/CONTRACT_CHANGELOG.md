## v0.12.4 — CALL-02 employee location and notification preferences (candidate)
Add location assignment fields to owner employee create/update/list; extend employee call history with floorName and areaName; add GET/PATCH /employee/devices/{id}/preferences for Expo and session-scoped browser devices. Registration preference is optional and re-registration preserves existing values. No Customer API change. Additive migration defaults to branch and sound; no production migration. See [CALL_02_HANDOFF.md](CALL_02_HANDOFF.md). Runtime export and verification required.

## v0.12.3 — Nullable Swagger metadata (issue #35)
Correct runtime OpenAPI primitive types for required nullable user UUIDs and branch currency, optional nullable call-history labels and optional nullable boolean branch call overrides. Preserve requiredness and existing validation and runtime behavior; null overrides inherit restaurant defaults, omitted overrides remain unchanged. No database migration or environment change for this fix. The canonical reference remains a draft inventory; consume the actual generated runtime artifact from CI. Verification and frontend repinning remain required.

## BR-01 — Restaurant branch mode (unreleased, API v1)
Add optional branchMode to admin restaurant create/update and required branchMode to create/list/detail responses; extend authenticated restaurant identity with branchMode and nullable defaultBranchId. Existing clients can omit mode on create (multi) or update (preserve). Single mode limits registered branches, and last-active/downgrade guards return stable 409 codes. Preserve existing branchId endpoints and branding PATCH response. No new routes; canonical OpenAPI draft version was 0.12.2-draft at initial handoff. See RESTAURANT_BRANCH_MODE.md.

## v0.12.2 — Public menu progressive loading
Add optional `categoryId` to the public product query and `productCount` / `coverImageUrl` to public category responses. Counts include published sold-out items, exclude hidden/archived items and remain branch-scoped; cover is the first ordered image of a published product. Existing consumers and cursor semantics remain compatible. No migration. Runtime Swagger export and integration checks remain required.

## v0.12.1 — Dashboard pagination page count (proposed)
Add optional `meta.totalPages` to admin restaurant, plan, subscription and platform-admin lists, and owner branch, category, product, table, employee, call history and alert lists. Counts use the authorized, filtered query before applying the opaque cursor, at the requested limit; empty results use one page. Existing cursors and `hasMore` remain unchanged. Employee/public feeds are unchanged. This extension provides the actual last page number; it does not introduce random-access page navigation. Runtime Swagger export, contract fixture regeneration, tests and dashboard integration must be verified before release.

## v1.2.0 demo seed harmonization — 2026-11-20 (no HTTP contract change)
Synced in-memory reference fixture data across backend, dashboard monorepo, customer and employee mobile: now includes the additional no-staff hookah call and owner alert with linked callId. The fixture remains mock-only: text identifiers and simplified UI fields are NOT backend DTOs; executable Swagger and v1.4-v1.12 contract fixtures are the source for live transport. No DB seeding behavior or production API is modified.

## 2026-11-20 — complete Swagger inventory & shared error response (documentation only)
Every executable Nest endpoint must match the 96-operation versioned OpenAPI path inventory via integration CI. Generated `/api/docs-json` now documents a shared error envelope on all operations; `/api/docs` remains interactive Swagger UI. No business DTO/route changes. See `docs/EXECUTABLE_SWAGGER.md`.

# Contract changelog

## v1.12.0 — 2026-11-20 (Primary-only platform administrator lifecycle)
Introduced global platform administrator create/list/search/details/update and password reset. All management routes require PRIMARY_ADMIN. Disabled accounts and password resets immediately revoke sessions; newly created/reset accounts must change their password. Audited transactions, case-insensitive username uniqueness, password redaction, and v1.12 OpenAPI/fixtures/tests included. No database migration required. See docs/PLATFORM_ADMINS_DASHBOARD_HANDOFF.md. Dashboard and deployed staging integration not claimed.


## v1.11.0 — 2026-11-20 (Managed media and files)
New tenant-scoped S3-compatible image & private PDF uploads, Sharp WebP processing, metadata library paging, short-lived private document download, guarded deletion and cleanup. Product gallery GET/PUT with ordered image IDs (first primary, max 8), composite tenant FK constraints and menu-copy reference preservation; legacy HTTPS image URLs remain compatible. Storage configuration optional at startup and mandatory for uploads. No live S3/CDN/dashboard deployment verified; PDF antivirus scan not provided. See docs/MEDIA_DASHBOARD_HANDOFF.md and ADR-011.


## v1.10.0 — 2026-11-20 (Call analytics and audit view)
Implemented gated owner call analytics `GET /owner/call-analytics` with strict 1–90-day UTC [from,to) date bounds, 30-day default, tenant-verifiable optional branch, zero-filled daily aggregates and summary distinct-table count. `routedCalls` is the already persisted queue routing state, not notification delivery. Added `GET /admin/audit-logs` for PRIMARY_ADMIN only with bounded stable keyset pagination and optional filters, excluding sensitive audit metadata from all responses. Added forward-only SQL indexes, OpenAPI, fixtures and integration/unit tests. No metrics for sales/checkout (not in V1). No dashboard/live staging adaptation or restore drill asserted. See `docs/ANALYTICS_AUDIT_HANDOFF.md` and ADR-010.


## v1.9.0 — 2026-11-19 (Expo push backend + durable SSE)
New encrypted employee device registry (GET/POST/DELETE /employee/devices), five active devices maximum, server-side account binding and redacted response DTOs. Opt-in standalone push worker with per-device durable state, bounded retry/lease, Expo HTTP tickets and separate receipt reconciliation, invalid token deactivation. Restaurant-scoped transactional realtime event sequence, authenticated owner and employee SSE with cursor replay, per-tick session revalidation and multi-replica PostgreSQL polling. Events: call.created, owner.alert.created, shift.updated. **Expo tickets/receipts are not confirmation that a human received an alert**. OS sound channel registration and physical phone tests require the Expo app; no external owner channel, Redis, mobile frontend or dashboard staging integration. See ADR-009 and PUSH_REALTIME_HANDOFF.md.


## v1.8.0 — 2026-11-19 (Visits, employees, shifts, calls)
4-hour idle QR-linked anonymous visit tokens hashed at rest; first-call confirmation, transactional per-table/type 10-second cooldown, session+UUID idempotency, and QR rotation/disable revocation. Owner employee accounts with scoped branch/department and maxEmployees quota, password reset and archiving; employee shifts with configurable 60..1440 minute automatic cutoff. Global call settings and nullable branch overrides; shift/department routing to durable per-recipient pending outbox. No-staff calls persist owner dashboard alerts. Owner/employee paginated call histories. Public QR callsAvailable reflects settings and entitlement. **Push, realtime, external delivery, employee device registration and analytics are not implemented**. See docs/VISITS_CALLS_HANDOFF.md and ADR-008.


## v1.7.0 — 2026-11-19 (Tables & QR)
Tenant/branch-constrained floor, area and table management with soft archives, paginated owner CRUD, atomic bulk table creation (max 50/request), and transactionally enforced maxTables including disabled tables but excluding archived. Stable cryptographically random per-table QR credentials stored only as SHA-256 hashes + AES-256-GCM envelopes. QR issue on table creation; owner GET/rotate/disable; explicit QR re-enable via PATCH table. Public GET /public/t/:token returns read-only table/menu context and no session/call capability. Owner A4 printable QR PDF (up to 100 tables), with Arabic print-label fallback limitation documented. New deployment env QR_TOKEN_ENCRYPTION_KEY and CUSTOMER_APP_ORIGIN required for QR issuance/print. No client app integration, visit sessions, calls or production deployment claimed. See docs/TABLES_QR_DASHBOARD_HANDOFF.md.


## v1.6.0 — 2026-11-19 (Branch & Menu vertical slice)
Owner branches CRUD with transactional plan quota, tenant isolation and configured per-branch currency. Nested category/product CRUD, search/cursor pagination, old price/sold-out/visibility/tags, soft archive and relational same-branch constraints. Images are URL metadata restricted to configured HTTPS CDN origins; upload/transformation deferred. Menu copy is additive only into empty destination branch with independent IDs; floor/table templates deferred. Public paginated catalog excludes hidden or archived content and never exposes QR/call credentials. Subscription feature and effective expiry apply on every operation. See docs/BRANCH_MENU_DASHBOARD_HANDOFF.md. No dashboard staging adapter handshake claimed.


## v1.5.0 — 2026-11-19 (Manual Plans & Subscriptions)
Admin plan create/list/get/update; explicit feature flags and limit data, snapshot on activation/renewal. Pending restaurant subscription create, manual activate/renew (no payment), effective scheduled/active/grace/expired evaluation from UTC calendar dates, audited immutable term history. Configurable renewal contacts and owner read endpoint usable while expired. Contract handoff: docs/SUBSCRIPTION_DASHBOARD_HANDOFF.md. Branch/table/employee resource limit enforcement will be wired transactionally in their later feature slices; not claimed integrated now. Swagger generated from implemented controllers; OpenAPI YAML remains partly draft.


## v1.4.0 — 2026-11-19 (Restaurant onboarding vertical slice)
Implemented POST/GET paginated admin restaurants, GET/PATCH admin restaurant details. Admin creates restaurant, owner and initial branch in an atomic transaction; errors and audit follow v1 standard. Created owner has mustChangePassword=true and no subscription is automatically activated. Stable opaque cursor, default 20 max 100, and literal substring search. Fixture example: `mocks/contracts/restaurant-onboarding-v1.4.json`. Dashboard handoff: `docs/RESTAURANT_DASHBOARD_HANDOFF.md`. Other CRUD endpoints remain drafts; no staging integration claimed.

## v1.3.0 — 2026-11-19 (Auth vertical slice)
Implemented login/refresh/logout/me/change-password; runtime DTO validation, per-user throttling, short-lived JWT, rotating refresh (cookie web / body mobile), forced initial password change and deny-by-default role/branch scopes. `client` is optional default `web` and user includes `mustChangePassword`. Password change revokes all sessions and requires new login. Existing public QR and other draft endpoints remain **unimplemented**. Generated Swagger in Nest is the executable truth for the implemented slice; YAML contains drafts for unimplemented endpoints.
Consumer handoff: `docs/AUTH_DASHBOARD_HANDOFF.md`. Do not claim integrated until staging smoke tests pass.

## v1.2.0 — 2026-11-18
Added implementation-level request/response conventions, cursor pagination default 20/max 100, DTO inventory, explicit 429 retryAfterSeconds, role matrix and modular architecture. Draft until generated OpenAPI and contract tests validate implementation. Clients must use consistent DTOs.
## v1.1.0
Normalized fixtures and stateful mock engine across consumers, without runtime synchronization.
## v1.0.0-draft
Initial endpoint inventory.

## Manual subdomain tenancy (development branch)
Additive admin onboarding fields `subdomain` (optional for legacy clients) and `domainStatus` (`pending`/`ready`). Legacy slug unchanged. Admin PATCH may assign a missing subdomain once and mark readiness manually. No provisioning API. Deployment and client integration pending.

Public lookup: GET /public/menu/restaurants/by-subdomain/:subdomain returns ready active restaurant and active branches, subject to menu entitlement. QR generation uses RESTAURANT_BASE_DOMAIN only for ready assigned domains; legacy URLs remain valid. QR context exposes nullable restaurant.subdomain. Branding persistence, origin enforcement and dashboard integration remain outstanding.

Browser tenant-origin checks now apply during login, refresh and protected bearer requests, retaining legacy/mobile auth. Configure exact tenant HTTPS origins in CORS_ORIGINS manually; no wildcard expansion added. This does not establish physical presence or replace authenticated tenant scopes.

Restaurant branding: additive nullable logoUrl (HTTPS URL), primaryColor and secondaryColor (#RRGGBB). Admin PATCH supports partial branding updates; null clears a value. Public menu and tenant lookup return branding. Existing restaurants have null branding and retain default UI. Upload and owner UI are not part of this commit.

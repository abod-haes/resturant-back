# Integration and acceptance test matrix
1. Authentication: expired access, refresh rotation, revoked tokens, role isolation, password reset.
2. Tenancy: owner cannot read/write other restaurant; employee cannot access other branch.
3. Menu: branch independent copy, hidden/sold-out, Arabic search, image failure, large pagination.
4. QR: stable on table rename; rotation revokes old sessions; disabled QR/table/branch rejects calls.
5. Calls: 10s cooldown per table/type across clients; idempotency on retries; 4h idle session; first call confirmation.
6. Notifications: all-branch vs department routing, shift start/end/auto-end, push failure and realtime reconnect.
7. No-staff: call saved, owner alert shown and external notification attempted, accurate customer message.
8. Subscriptions: grace then operational block; contact-only renewal; admin renew restores.
9. Mobile: Android/iOS permission denial, background, offline, stale push token.
10. Ops: backup restore drill, audit integrity, monitoring alert, pilot load tests.

## BR-01 backend acceptance
| ID | Evidence suite | Expected invariant |
|---|---|---|
| BR-B01 | restaurant-branch-mode-migration | Legacy 0/1 vs 2+ registered, inactive counts, preserved IDs, valid enum, legacy default; migration runner reapply/check |
| BR-B02 | restaurant-onboarding | Atomic create, optional mode compatibility, admin list/detail/patch, invalid values and role rejection |
| BR-B03 | branches-menu | Single and plan quota, inactive counts, concurrent creation and last-active guard |
| BR-B04 | branches-menu | Up/down transition, existing IDs/menu data, downgrade conflicts, concurrent create vs downgrade |
| BR-B05 | auth | Role-scoped deterministic default, nullable default, legacy identifiers, no subscription bypass |
| BR-B06 | restaurant-journey E2E | Existing QR/session/menu/staff/Expo/Web Push/Realtime contracts through both mode transitions |
| BR-B07 | branches-menu + restaurant-journey | Stable errors and requestId, tenant/role isolation, no forbidden write/audit |
| BR-B08 | check-contract + Swagger completeness | Canonical fixture, mode enum/default and operation inventory parity |
| BR-B09 | full quality workflow + new regression cases | Concurrent recovery of zero-branch single tenant, executable DTO shape, exported contract artifact |

Physical device push, frontend UI behavior, actual production data, backup/restore and rollout smoke remain unverified by isolated backend CI. Mock gateway acceptance is not provider delivery.

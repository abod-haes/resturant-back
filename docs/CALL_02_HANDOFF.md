# CALL-02 — employee location and notification preference handoff
Status: candidate, not verified. API version 0.12.4; static inventory 0.12.4-draft. Base /api/v1.
Use the generated runtime Swagger artifact only after isolated CI passes. No production migration or deployment authorized.

## Owner dashboard
POST /owner/employees; PATCH /owner/employees/{id}; GET /owner/employees (existing pagination).
Add optional assignmentScope ("branch" | "floor" | "area"), floorId (UUID or null), areaId (UUID or null). All responses add assignmentScope, floorId, floorName, areaId, areaName. Create omission defaults to branch. Patch omission preserves the assignment; location changes require explicit scope.
- Branch: {"assignmentScope":"branch"}; clears both IDs.
- Floor: {"assignmentScope":"floor","floorId":"<uuid>"}; areaId must be null or omitted.
- Area: {"assignmentScope":"area","areaId":"<uuid>"}; server derives floorId; if provided, it must match.
- Invalid, inactive, archived, mismatched or foreign locations: 400 INVALID_EMPLOYEE_ASSIGNMENT; no foreign resource details.
- Location edits do not revoke sessions. Audit includes previous/new location. Soft archive retains assignment (no automatic widening); move of an area referenced by an assignment returns 409 AREA_EMPLOYEE_ASSIGNED until references are resolved. Physical deletion is restricted by FK.

## Employee Mobile and Web/PWA
GET /employee/calls?limit=10&cursor=...&type=waiter (filters optional). New fields floorName and areaName; tableLabel, branchName, type and createdAt unchanged. Existing default 20, max 100, keyset newest first and meta remain. History based on recorded recipients in call_outbox, not current assignment; displayed location names are joined from the existing table hierarchy, so renames/moves are reflected, not historic name snapshots. Owner history not truncated.
GET /employee/devices/{id}/preferences -> {data:{id,notificationPreference}}
PATCH /employee/devices/{id}/preferences body {"notificationPreference":"vibration"} -> same envelope.
Employee-owned active Expo device or active browser subscription in current authenticated session. 404 for other employee/session/device; 400 invalid mode. Existing POST /employee/devices and POST /employee/web-push/subscriptions accept optional notificationPreference and return it. Re-registration without it preserves stored preference. GET /employee/devices returns Expo devices with preference. Browser can use its registration id with GET/PATCH preference.
Modes: sound (legacy default), vibration, sound_and_vibration, disabled. Disabled suppresses Push only; SSE, history and shift state remain.

### Android channel mapping (mobile must create before selecting new modes)
| Preference | waiter | hookah | Sound |
|---|---|---|---|
| sound | waiter_calls | hookah_calls | default |
| vibration | waiter_calls_vibration | hookah_calls_vibration | null |
| sound_and_vibration | waiter_calls_sound_and_vibration | hookah_calls_sound_and_vibration | default |
| disabled | none | none | none |
Use existing channels for the default to preserve older mobile clients. Android existing channel settings are controlled by OS/user and cannot be silently overridden; implement channel creation/settings on mobile. iOS and PWA cannot guarantee vibration or sound; respect system permission and settings. Web service worker receives notificationPreference in payload and must interpret supported behavior; do not promise vibration when browser cannot provide it.

## Server routing and retention
Current eligible staff query combines restaurant, branch, active user, shift, department mode, and current active table/area/floor. Outbox and realtime recipients are selected atomically with the call. Historical recipient rows are not rewritten. Push expansion and dispatch recheck current eligibility; previously started provider requests cannot be recalled. Existing idempotency, 10s cooldown, no_staff owner alerts and provider lease/unique-delivery rules remain. No new notification table or public API fields.
## Verification and release
Migration is additive with existing branch and sound defaults. Run isolated PostgreSQL migrations, migration check, architecture, contract, typecheck, lint, unit/integration/e2e, build and runtime export. Candidate must not be deployed or merged until green and owner approval. Client implementation and actual phone/browser notification behavior are outside this backend change.

# Authenticated restaurant identity (P0)

GET /api/v1/auth/restaurant-identity, Authorization: Bearer access token.

Owner and employee only; restaurant ID is derived from the verified principal. No input ID or public-domain readiness requirement. Browser-origin tenant enforcement still applies to owner dashboard sessions. Identity reads do not grant operational subscription entitlements. Platform admin receives 403. Missing/invalid sessions receive 401. Active restaurant required. Initial-password flow may read branding but grants no operational privileges.

Response: { data: { id, name, subdomain: string | null, branchMode: 'single' | 'multi', defaultBranchId: string | null, branding: { logoUrl, primaryColor, secondaryColor, fontFamily } } }. All branding fields nullable. Public menu keeps existing subdomain/QR contract. No migration or reseed needed. Consumers should key cached identity by authenticated restaurant ID, reject mismatched IDs and clear on logout. See mocks/contracts/restaurant-identity-v1.json.

## Branch selection (BR-B05)

The owner receives the first active branch ordered by created_at and id. The employee receives only their assigned active branch; existing authentication denies inactive employee assignments. No active owner branch returns null (including legacy zero-branch/inactive-only states). The mode and branch are read in one SQL statement under the authenticated tenant. Do not use a default ID to authorize requests or override employee scope. Cache per authenticated restaurant/session and refresh after mode or branch changes. Owner branding PATCH keeps its existing response shape; re-fetch this identity when needed. No extra endpoint or login payload change.

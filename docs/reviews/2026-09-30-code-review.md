# Backend, member app, and admin portal review

Date: 2026-09-30

## Verdict

**Request changes.** Compilation succeeds, but the current tree contains three critical backend security issues and required fixes in emergency delivery, sessions, permissions, and organization forms. This review includes existing defects and the current uncommitted changes. The new API timeout introduces an additional duplicate-SOS failure path.

No application source was changed during this review. No commits, pushes, or external messages were made.

## Verification performed

| Check | Result |
| --- | --- |
| Backend TypeScript: `tsc --noEmit -p tsconfig.json` | Passed |
| Backend Nest build: `nest build` | Passed; Prisma client was not regenerated |
| Backend existing E2E suite: `npm run test:e2e -- --runInBand` | Failed: one health test expected 200 and received 404 |
| Admin portal: `npm test` | Passed: 3 files, 14 tests |
| Admin portal: `npm run build` | Passed |
| Admin portal: `npm run lint` | ESLint completed; Oxlint could not load its native binding because Windows Application Control blocked it |
| Member app: `tsc --noEmit` | Passed |
| Member app: `eslint app src` | Passed with 7 warnings and 0 errors |
| Member app Android export: `expo export --platform android --output-dir .expo/review-android` with `EXPO_OFFLINE=1` | Passed: 3,299 modules, 45 exported assets, 5.2 MB Hermes bundle |

The Android export is a bundle check, not a native build or a physical-device test. No new tests were added. No member-app test suite was found, and the backend E2E suite covers only health.

## Critical findings

### 1. Tenant settings are not bound to the queries they protect

Location: [Prisma service](D:/Safety/backend/src/prisma/prisma.service.ts:19), also `bypassRls` at line 34 and the tenant interceptor.

`set_config(..., false)` sets session state on whichever pooled connection executes that statement. Subsequent queries and cleanup are not pinned to that connection. With an RLS-enforcing database role and concurrent requests, queries can run with another tenant's state or a leftover bypass flag; legitimate operations can also be denied. Some staff operations depend entirely on RLS for tenant authorization. This was identified from the code and policies, not reproduced with a concurrent production-role test.

**Remedy:** Set transaction-local tenant state and execute dependent queries through the same interactive transaction client. Provide that client to services; scope bypass operations the same way.

### 2. Evidence confirmation accepts another incident's storage key

Location: [Evidence confirmation](D:/Safety/backend/src/evidence/evidence.service.ts:36); download signing at line 82.

Access is checked for the target incident, but `dto.storagePath` is accepted without proving that it was issued for that incident and requester. Someone who knows another object's path can attach it to an incident they control and obtain a service-role signed download URL. A previously authorized user retaining a path can also bypass later access revocation this way.

**Remedy:** Persist upload reservations bound to the incident, user, and generated object key. Confirm only a valid reservation, verify the uploaded object, and consume the reservation. An arbitrary client-supplied key must not grant download authority.

### 3. Anonymous reports expose the reporter's account ID

Location: [Incident detail includes](D:/Safety/backend/src/incidents/incidents.service.ts:22), submission actor at line 87, raw timeline at line 236, message author at line 345, and [masking helper](D:/Safety/backend/src/incidents/incidents.util.ts:6).

The helper removes top-level member identity but leaves nested timeline actors and evidence uploaders. Timeline and message endpoints also return reporter account IDs. An organization administrator can correlate those IDs with member directory user IDs and identify an anonymous reporter.

**Remedy:** Apply one explicit anonymous-case response policy to detail, timeline, messages, and evidence. Remove reporter identifiers from outward responses while retaining internal audit records.

## Required findings: member app

### 4. Pending SOS alerts can be sent under another account

Location: [Queue key](D:/Safety/member-app/src/services/pendingSos.ts:4), queued submission at line 61, and [sign-in flush](D:/Safety/member-app/src/store/AuthContext.tsx:85).

The device-wide queue has no owner. If member A queues an alert, signs out, and member B signs in, A's location and emergency are submitted under B's identity and organization.

**Remedy:** Partition queue storage by authenticated user and record ownership on every item. Flush only that owner's items and stop when the active session changes. Preserve undelivered alerts for their actual owner.

### 5. A flush can delete a newly queued emergency

Location: [Queue replacement](D:/Safety/member-app/src/services/pendingSos.ts:67).

A flush reads a snapshot, waits for network requests, then replaces storage with its remaining snapshot items. An emergency appended during that wait is overwritten. The `flushing` flag prevents simultaneous flushes but does not protect enqueue operations.

**Remedy:** Give entries stable IDs and serialize queue mutations. Remove only successfully delivered IDs from the latest queue, preserving new entries.

### 6. Reconnection does not automatically deliver queued SOS alerts

Location: [Auth flush trigger](D:/Safety/member-app/src/store/AuthContext.tsx:83) and [home flush trigger](D:/Safety/member-app/app/(tabs)/home.tsx:31).

Delivery retries occur on sign-in and home focus/refresh. There is no connectivity or foreground retry worker. A member who regains connectivity while remaining on the emergency screen can leave an alert undelivered despite the automatic-delivery message.

**Remedy:** Use an authenticated queue worker triggered by connectivity restoration and foreground entry, with bounded retries and visible delivery state.

### 7. Opening offline deletes valid credentials and blocks offline SOS

Location: [Startup catch](D:/Safety/member-app/src/store/AuthContext.tsx:113).

Any `/auth/me` failure, including a network outage or the new timeout, deletes access and refresh tokens. The member is sent to login and cannot reach the offline SOS workflow until online authentication succeeds again.

**Remedy:** Distinguish transport/server failures from confirmed invalid credentials. Preserve credentials on transient errors and offer retry or an explicit offline session mode. Cached state must not bypass server authorization for online requests.

### 8. The new timeout can duplicate emergency reports

Location: [Timeout classified as offline](D:/Safety/member-app/src/services/sosService.ts:68), [API timeout](D:/Safety/member-app/src/services/api.ts:8), and [server creation](D:/Safety/backend/src/incidents/incidents.service.ts:67).

The backend creates an incident before awaiting notification writes. If the response exceeds 15 seconds, Axios times out without a response; the client treats this as an undelivered alert and queues another POST. A later flush creates a second incident. Neither request has an idempotency identifier. This is a failure path introduced by the current timeout change, although ambiguous network delivery already required idempotency.

**Remedy:** Generate a client request ID before the first submission, retain it in the queue, and enforce uniqueness and replay behavior on the backend. A timeout must not be treated as proof that a write did not happen.

### 9. Failed push cleanup can expose the previous account's updates

Location: [Cached push token](D:/Safety/member-app/src/services/push.ts:58), unregister at line 73.

If logout's token removal request fails, its cached token remains. The next user receives the same device token and registration returns early. The backend can still send the previous account's notifications to that shared device. Session expiry also skips this cleanup.

**Remedy:** Bind local registration state to user identity and register on a new authenticated session. Clear local state even when removal fails, and handle server cleanup or ownership transfer. The existing backend token upsert supports transferring ownership.

### 10. Web evidence uploads and exports use unsupported native filesystem APIs

Location: [Evidence upload](D:/Safety/member-app/src/services/evidenceService.ts:39) and [profile export](D:/Safety/member-app/app/(tabs)/profile.tsx:246).

The installed Expo filesystem web implementation is a stub. The native `File` constructor calls `validatePath`, which the web stub does not implement. Browser attachments therefore fail before upload; the export path also uses native file creation and writing.

**Remedy:** Use browser Blob/File uploads and object-URL downloads on web. Retain the native filesystem implementation on Android and iOS.

## Required findings: backend authorization and integrity

### 11. Admins can deactivate or reactivate other admins

Location: [Staff status changes](D:/Safety/backend/src/staff/staff.service.ts:145), controller activation/deactivation routes at lines 41 and 47.

Unlike staff edits and password resets, `updateStatus` receives no requester and skips `assertCanManageTarget`. An admin can disable a peer admin or reactivate an account disabled by the owner, despite the Owner-only management rule.

**Remedy:** Pass the requester and apply the existing canonical target-management check before both status changes, with explicit tenant validation.

### 12. Department references can point to another organization

Location: [Member assignment](D:/Safety/backend/src/members/members.service.ts:124) and [incident department selection](D:/Safety/backend/src/incidents/incidents.service.ts:63).

The API accepts a supplied department UUID without checking that the department belongs to the member's organization. A foreign key establishes existence, not matching ownership; current row policies also do not enforce that relationship. This permits inconsistent routing and counts across tenants.

**Remedy:** Resolve every department reference against the member's organization before saving. Consider a database constraint enforcing the organization relationship.

### 13. Refresh tokens preserve obsolete organization membership

Location: [Refresh context](D:/Safety/backend/src/auth/auth.service.ts:189) and JWT strategy organization validation.

Refresh uses organization context from the old token rather than current membership. A standalone member who joins an organization retains null organization context across refreshes. JWT validation then skips the suspension check that depends on token organization context.

**Remedy:** Load current member/staff membership during refresh and validation, enforce current organization status, and issue updated credentials after joining.

## Required findings: admin portal

### 14. Blank optional email blocks onboarding and settings saves

Location: [Organization onboarding payload](D:/Safety/admin-portal/src/pages/super-admin/Organizations.tsx:110) and [settings payload](D:/Safety/admin-portal/src/pages/settings/Settings.tsx:204).

Both paths send `email: ""` when organization email is absent. The backend optional field still applies `@IsEmail()` to an empty string, rejecting otherwise valid onboarding and unrelated settings changes. Public registration was fixed earlier, but these paths were not.

**Remedy:** Omit an absent email using `email.trim() || undefined`. If clearing an existing email is required, define and validate that operation explicitly rather than overloading an empty string.

### 15. The support reports page has no organization scope

Location: [Report query](D:/Safety/admin-portal/src/pages/reports/ReportsList.tsx:62), backend support handling at `incidents.service.ts:169`.

Support accounts normally have no organization context. The UI sends no organization ID, while the backend deliberately returns an empty list for unscoped support requests. The support reports page can appear empty despite existing cases.

**Remedy:** Add an organization selection or scoped route parameter, pass it through the API type, and include it in the query cache key.

### 16. A stale refresh can erase a newly signed-in session

Location: [Refresh ownership check](D:/Safety/admin-portal/src/services/api.ts:47) and unconditional cleanup at line 72.

When account A's refresh is pending and the user signs into B, A's refresh detects a changed stored token and returns null. Its interceptor then clears the current credentials, logging B out.

**Remedy:** Associate refresh work with its session generation or token. Discard stale results and clear/retry only when the originating session still owns the request.

## Verification and performance follow-ups

### Required: repair the backend test bootstrap and cover the above cases

Location: [E2E setup](D:/Safety/backend/test/app.e2e-spec.ts:15), assertion at line 20.

The test app never applies the `api` global prefix used in `main.ts`; `/api/health` therefore returns 404 in the test harness. Share application configuration with the test setup. Add authorization, tenant concurrency, anonymous response, idempotent SOS, queue ownership/race, and session race regression tests as part of the corresponding fixes. Existing passing admin tests do not cover these failure paths.

### Optional: avoid exporting unused font weights

Location: [Font barrel import](D:/Safety/member-app/app/_layout.tsx:3).

The Android export includes all 18 Inter variants while the layout uses only three. The installed package barrel requires every variant; unused variants represent approximately 5 MB of extra assets. Import the needed weights directly and verify the next export contains only the fonts the app uses.

### FYI: lint results

Member lint reports duplicate Expo Router imports, one unused suppression, the Axios default-member warning, and three hook dependency warnings. These were not elevated above the functional and security findings. Admin Oxlint was blocked by host Application Control; dependencies and host policy were not modified to bypass that restriction.

## Review coverage and limitations

The review covered authentication, roles and tenant handling, Prisma schema/RLS migrations, member/staff management, organizations/types/departments, incident access and anonymous responses, evidence storage, notifications, dashboard/search/audit flows, client sessions, report actions, SOS queueing, profile/date changes, guardian retirement, catalog fallback, palette, and bell placement. Existing tests were read before running the checks. Independent backend and client reviewers were used under the requested review skill, including a second model for backend security.

No additional high-confidence static defect was found specifically in the day-first date conversion, guardian route retirement, palette, or bell placement. These have not been visually verified on a physical Android device.

Production database privileges, concurrent RLS behavior, real Supabase object access, live push delivery, native device permissions/accessibility, and dependency advisory scanning were not verified. No security exploit was executed against live data. The findings above are grounded in source paths; successful builds do not resolve them.

Suggested repair order: tenant and storage authorization; anonymous response policy; SOS ownership/concurrency/idempotency and retry worker; session/push ownership; remaining permissions and form contracts. Keep each repair focused with its regression tests.

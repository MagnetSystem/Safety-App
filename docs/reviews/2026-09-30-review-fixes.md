# Review fixes

Date: 2026-09-30

This records implementation of the findings in `2026-09-30-code-review.md`. That document remains the original review snapshot; its line numbers and verdict describe the code before these fixes.

## Implemented

| Finding | Change |
| --- | --- |
| 1. Tenant isolation | Prisma operations now use pinned interactive transactions with transaction-local tenant settings. Bypass uses the same scoped mechanism. |
| 2. Evidence authorization | Persisted reservations bind upload keys to requester and incident; confirmation verifies the object and consumes the reservation. Download signing rejects paths outside the incident namespace. |
| 3. Anonymous identity | Incident detail, timeline, messages, evidence, and outward audit responses mask reporter identifiers. Internal records remain available for investigation. |
| 4. SOS ownership | New queue records include user ownership; only the signed-in owner's records can be submitted. |
| 5. Queue concurrency | Local queue mutations are serialized and acknowledgements remove only the matching request from the latest queue. |
| 6. Foreground retries | A foreground worker retries on activation and periodically with bounded backoff. |
| 7. Offline startup | Temporary connection failures retain credentials and cached session/profile completion. |
| 8. Duplicate SOS | Durable requests carry UUIDs; the backend serializes matching IDs and returns an existing submission on replay. |
| 9. Push account changes | Registration is repeated for the current session; requests are bound to the captured session and local registration state clears on logout failure. |
| 10. Web file operations | Browser uploads and exports use Blob-based paths; native file operations remain in native branches. |
| 11. Staff permissions | Activation and deactivation enforce requester hierarchy and organization boundaries. |
| 12. Department references | Member assignment and incident creation validate department organization. |
| 13. Membership refresh | Authentication and refresh resolve current database membership and organization status. |
| 14. Optional email | Admin forms omit blank optional email values. |
| 15. Support scope | Support users select an organization for reports; requests and cache keys carry that scope. |
| 16. Admin session races | Refresh jobs and retries use session generations so obsolete requests cannot overwrite or clear a replacement session. |
| Existing E2E setup | The HTTP bootstrap configuration is shared by the application and existing E2E setup. |
| Optional font cleanup | Only the three used Inter font variants are imported. Android exported assets decreased from 45 to 30. |

Notifications are persisted within the transaction and external push sends run after commit. Password reset consumption is atomic, and audit metadata excludes password, secret, and token fields.

## Database

`20260930010000_review_security_integrity` was applied to the local PostgreSQL database. It adds the incident request identifier and evidence reservations, including RLS policies. Other databases must apply the committed migration files before running this code; run `npm.cmd exec prisma migrate deploy` from `backend` with the intended database configuration.

Historical rows were retained. Ownerless SOS entries under the old `pendingSos` storage key are retained separately and are not automatically submitted because their owner cannot be established.

## Checks completed

- Admin portal production build: passed.
- Backend TypeScript and Nest compilation: passed.
- Member app TypeScript and ESLint: passed.
- Member app Android export: passed, 3,284 modules and 30 assets.
- Local backend health endpoint: HTTP 200.
- Independent source review of Prisma transaction routing, tenant context, and after-commit handling found no additional blocker.

No new tests were added or test suites run during implementation. The shared E2E bootstrap fix has not been confirmed by rerunning that suite. Physical-device push delivery, browser file transfers, cloud storage verification, and concurrent RLS behavior still require runtime verification.

The standard backend build script encountered a Windows engine DLL lock during `prisma generate` while the server was running. The updated client was generated separately using the same engine version, the local migration was applied, and `nest build` passed. Stop the backend process before a normal full regeneration/build.

Push-token removal during a network outage remains best effort; registration on the next online session transfers the token to that account. Failed queued SOS submissions remain saved for retry.

No commits or GitHub pushes were made.

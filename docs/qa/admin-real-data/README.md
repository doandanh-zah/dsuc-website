# Admin department API states

Admin department cards and role/user pickers use only the API list. Loading, error and reload expose no local rows. Empty success stays empty; errors offer retry. A refresh closes a drawer tied to old department data, and aborted requests cannot restore it later. Malformed required fields fail visibly instead of becoming inferred zero counts or empty leads.

Approval waits for the verified list. If the requested key exists, it becomes the default even when data arrived after the drawer opened. Explicit selections and clears survive retry/reload. If a successful list no longer contains the requested key, the form explains that before permitting approval without it. User department editing is unavailable during loading/error and keeps its draft across retry. Role/position rules are unchanged.

The 22 department UI/contract cases and existing admin role/user cases pass in the 665-test combined suite. The regression reproduced an approval with department:null while the API was pending before the correction. The combined source also passes frozen install, lint, typecheck, 12 HTTP browser cases, and the complete a11y suite (62 passed, 2 existing mobile keyboard skips). Both public App ID production builds (mock1 and API0) also passed. The clean API0 build deliberately enabled the dev/test login flags; the emitted transport/auth markers remain absent. Academy inspection covered567 JavaScript files and39 NFT traces with no targeted demo/grader markers, fixture traces or public demo directory. The broader transport/auth inspection covered694 emitted JS/HTML/RSC files with no targeted fixture/test identity markers. On that same compiled build, all11 legacy media URLs and POST /api/mock-academy returned404 on loopback. These are bounded artifact/runtime checks, not hosted release acceptance; validation.json records per-command exit status and source/tree provenance.

Browser captures run with API mocking disabled against a development-only loopback test session and isolated admin GET responses. The account and department shown are test API records. They are not production seed data or real database acceptance. Six states pass at1440/390 with no page errors, overflow or business writes. Approval is disabled while loading and its verified default is checked after the response; the captures can include native focus/transition styling. No personal browser state is used.

| State | Desktop | Mobile |
| --- | --- | --- |
| Loading | [Image](loading-1440.png) | [Image](loading-390.png) |
| Empty success | [Image](empty-1440.png) | [Image](empty-390.png) |
| Error and retry action | [Image](error-1440.png) | [Image](error-390.png) |
| Retry returns an API row | [Image](retry-1440.png) | [Image](retry-390.png) |
| Approval before departments load | [Image](role-loading-1440.png) | [Image](role-loading-390.png) |
| Verified requested department | [Image](role-default-1440.png) | [Image](role-default-390.png) |

Run pnpm --filter web exec vitest run test/admin-departments-state.test.tsx test/admin-users.test.ts test/admin-roles.test.ts for the focused regression checks. Browser result details are retained in browser-results.json. The release coordinator owns hosted acceptance and deployment.

The initial combined checks ran at bd99d93. Remaining release gates ran at230459f on main6b775a8; that rebase added only backend documentation. Both use apps/web tree7f6fc717295f7d8619c1813e542671887bd9e99b. Later documentation commits preserve this tree. See validation.json for exact per-command heads/times/exit codes and release-bundle-results.json, auth-bundle-results.json and release-http-results.json for the final gate results. Source, logs and full file hashes are retained separately by the release coordinator.

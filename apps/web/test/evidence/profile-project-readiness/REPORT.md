# Profile and project readiness — 2026-11-20

Base: `8506f65b3a76b88362f79cd88a80dd24a6f0012f`, including the Academy submission fixes and staging build configuration.

- Public Profile links require an eligible member/mentor, canonical available handle and assigned membership number. Null/undefined numbers remain `#—`; no numeric fallback is used to determine publication.
- Project 409/422 errors map only to existing editable fields, expose accessible descriptions, focus the invalid control and clear after correction. Unknown fields and permission failures remain form-level errors.
- Project URL validation matches the backend: HTTP(S) images, HTTPS repository/demo links, no URL credentials, no extra hostname restriction.

Validation:

- Frozen install with lifecycle scripts disabled: passed.
- Workspace lint and typecheck: passed.
- Web unit suite: 491 passed.
- Accessibility and existing flows: 62 passed; 2 existing mobile keyboard skips.
- HTTP fixture smoke suite: 12 passed.
- Production build with the assigned public App ID and mock mode enabled: passed.
- Dedicated loopback HTTP flow at 1440/390: unassigned Profile remains private; Project 409 focuses title; 422 focuses repository URL; corrected input saves. No page errors or horizontal page overflow.

| State | 1440 | 390 |
| --- | --- | --- |
| Unassigned membership number | [Desktop](profile-unassigned-1440.png) | [Mobile](profile-unassigned-390.png) |
| HTTP 409 field focus | [Desktop](project-409-focus-1440.png) | [Mobile](project-409-focus-390.png) |
| HTTP 422 field focus | [Desktop](project-422-focus-1440.png) | [Mobile](project-422-focus-390.png) |

The evidence runner is `test/profile-project-http-evidence.mjs`, used with the development-only loopback session guard, mock mode off and API origin `http://127.0.0.1:3420`; the frontend listens on port 3421. The runner hosts only an in-memory fixture API. It does not invoke the deployed backend or write a database.

Real Privy, authenticated staging API and database persistence: **NOT RUN**. Production mock mode remains enabled. No preview was validated; coordination reported a hosting daily-quota block (24 hours). No merge or deployment is included.

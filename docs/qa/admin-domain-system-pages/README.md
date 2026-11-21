# Admin host routing and System 404

Admin now has clean browser paths on `admin.dsuc.website`, using the existing protected `/admin/*` pages internally. The public production host redirects old `/admin/*` URLs to the fixed Admin origin. Unknown preview/local hosts keep legacy paths. Entry, profile, exit and recovery links follow the same environment rule; no session data is transferred through URLs.

## Reference and implementation

Read-only Figma file `22qHF6vq8Wjn9BSruAQZKe`, System page `1:8`: desktop 404 [77:78](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=77-78), mobile 404 [77:121](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=77-121). Existing 403 frames were inventoried but its UI was not changed. The stale System mapping in DESIGN is corrected.

The 404 uses the supplied static sea/halo assets, existing typography, buttons, logo, icons and account menu. Header/content geometry follows the reference at 1440×900 and 390×844. Recovery includes the logo, Home and Academy links. The logo's default destination is unchanged outside SystemHeader. Display name and error URL reflect the current mock session/location rather than the design's sample values.

`proxy.ts` classifies literal Host values against exact known hosts and ignores forwarded-host and query-origin values. Cross-origin redirects always use fixed production origins. Assets/API requests pass through; the course editor uses its existing static internal page while reading the browser ID. Internal `/admin/*` aliases are canonicalized without rewrite loops. AuthGuard opens login in place on the admin host; The existing UI guards remain in place, and backend API RBAC remains authoritative. `/admin/audit` remains the existing placeholder and is backlog.

## Validation

- Final base: `f9fc82ba8249f8cd36e19e03f3cb40b77cf7afff`. The final rebase after `bc13121` changed only BE files; the runtime web files are identical to the tested `465fee7` checkpoint.
- Frozen offline install completed, 1101 packages, lifecycle scripts skipped; no dependency or lockfile change.
- Full web lint, route type generation and TypeScript passed.
- Unit tests: 606 passed across 50 files, including exact-host boundaries, encoded aliases, malicious host/forwarded values, canonical query preservation, legacy local/preview behavior, authentication gating, unchanged non-admin denial, and default/custom recovery destinations.
- Production build passed with a configured public App ID, mock API enabled and development login disabled. It generated 35 static pages and included the Proxy entry point. This validates compilation/prerendering, not a live login.
- Final browser runner passed at 1440×900 and mobile-emulated 390×844 on the final runtime. It verified 404 HTTP status, exact typography/content position, responsive assets loaded, zero axe violations, recovery keyboard order, clean navigation, course hover/click/reload, badge query/hash/reload, canonical/legacy redirects, System logo recovery, mobile menu logo/profile recovery, and member denial. Only expected missing-page 404 resource messages appeared in the console; no hydration mismatch or page error.
- The final screenshots wait for the mock account to load. The capture ran with runtime checkpoint `465fee7` plus the runner readiness wait, represented by `8ab6013` after the BE-only rebase. Runtime files match `465fee7` exactly.
- Full accessibility/learner and HTTP fixture suites were not rerun by this worker; the coordinator owns combined integration checks after the other feature branches. The scoped 404 axe/keyboard and routing browser checks above passed.
- Own server on port3451 stopped; serialized-check mutex released for the next API task.

Measured reference geometry:

| Viewport | Content top | 404 size | Heading size | Body size / width | Sea | Halo |
| --- | ---: | ---: | ---: | --- | --- | --- |
| 1440 | 170 | 160 | 40 | 18 / 600 | 1440×420 | 1100×700 |
| 390 | 150 | 64 | 30 | 18 / 340 | 390×360 | 520×460 |

## Evidence

[Browser results](browser-results.json) include measured geometry and asset dimensions.

| 404 desktop | 404 mobile |
| --- | --- |
| ![404 at 1440px](not-found-1440.png) | ![404 at 390px](not-found-390.png) |

| Admin desktop | Admin mobile |
| --- | --- |
| ![Admin users at 1440px](admin-users-1440.png) | ![Admin users at 390px](admin-users-390.png) |

## Limits and operations handoff

These are local mock/development checks, with a mock president/member and no real account, remote persistence or production-domain OAuth. Authentication and backend RBAC are preserved, but these tests do not prove Google OAuth on the new Admin domain. Before production promotion, the coordinator must attach the Admin domain to the same app and verify TLS, provider origin/callback approval and the real authenticated flow. Production environment configuration remains with the coordinator. No DNS, paid plan, live environment or deployment was changed by this branch.

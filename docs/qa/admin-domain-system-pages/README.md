# Admin host routing and System 404

Admin now has clean browser paths on `admin.dsuc.website`, using the existing protected `/admin/*` pages internally. The public production host redirects old `/admin/*` URLs to the fixed Admin origin. Unknown preview/local hosts keep legacy paths. Entry, profile, exit and recovery links follow the same environment rule; no session data is transferred through URLs.

## Reference and implementation

Read-only Figma file `22qHF6vq8Wjn9BSruAQZKe`, System page `1:8`: desktop 404 [77:78](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=77-78), mobile 404 [77:121](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=77-121). Existing 403 frames were inventoried but its UI was not changed. The stale System mapping in DESIGN is corrected.

The 404 uses the supplied static sea/halo assets, existing typography, buttons, logo, icons and account menu. Header/content geometry follows the reference at 1440×900 and 390×844. Recovery includes the logo, Home and Academy links. The logo's default destination is unchanged outside SystemHeader. Display name and error URL reflect the current mock session/location rather than the design's sample values.

`proxy.ts` classifies literal Host values against exact known hosts and ignores forwarded-host and query-origin values. Cross-origin redirects always use fixed production origins. Assets/API requests pass through; the course editor uses its existing static internal page while reading the browser ID. Internal `/admin/*` aliases are canonicalized without rewrite loops. AuthGuard opens login in place on the admin host; The existing UI guards remain in place, and backend API RBAC remains authoritative. `/admin/audit` remains the existing placeholder and is backlog.

## Validation

The required combined Academy + UI gate passed on 2026-11-22. Base: `1ec96dbae3315ad43e331fd2745be252ff480bc3` (Academy #140 merged). Tested source: `b08782f1e2d3d5b75214b7c0dc1efc6d4040a950`; web tree: `8319e0baf2a069868377e942942478f62b1d044b`. The subsequent commit only records QA evidence, so the tested web tree is unchanged.

- Frozen offline install completed, 1101 packages, lifecycle scripts skipped; dependencies/lockfile unchanged.
- Full web lint, route type generation and TypeScript passed on the combined source.
- Unit tests: **642 passed across 56 files**.
- Full `test:a11y`: **62 passed, 2 existing skips, 0 failures**, desktop and mobile. Guest uses the API0 loopback certificate HTTP fixture; member uses development-only mock login. `CI=1` prevents silently reusing old servers.
- Final production build passed with a configured public App ID, mock API enabled and development login disabled. Proxy compilation/prerendering passed; this is not a live authentication check.
- [Combined gate results](combined-gate-results.json) pin source, web tree, base, modes and counts.
- Existing 404/routing screenshots and [browser results](browser-results.json) remain valid: the reviewed layout and System runtime did not change. Their scoped checks covered exact geometry, assets, zero axe violations, keyboard recovery, clean navigation, direct/hover-click/reload, query/hash, redirects, System/menu logo/profile recovery, member denial and no hydration/page error. Only expected missing-page resource 404 console messages appeared.
- Additional link checks passed without repeating screenshots: [Home preview](home-preview-link-results.json) opens public home in a new tab at 1440/390; [row actions](row-menu-link-results.json) take a user's profile to the public origin and keep course/badge editing on clean Admin paths. Existing mobile badge cards hide the action menu; its href was checked and the visible card used for navigation. No business actions were mutated.
- The content preview href and user profile href use the same exact-host helper; RowMenu now uses AdminLink, preserving absolute public destinations and normalizing internal Admin links. Role/profile eligibility is unchanged.
- The separate 12-case HTTP fixture suite is left to the coordinator's later API combined run; no pass for that suite is claimed here.
- Own servers stopped; serialized-check mutex released for the API task. Only the stopped dev compilation output was removed to recover disk space; production build and evidence were retained.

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

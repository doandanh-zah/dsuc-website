# Profile action order and Home featured heading

Profile placed its wallet before the edit/public actions. Both reference frames (49:914 desktop, 49:1158 mobile) put social links, actions, then wallet. The component now follows that order; public-link eligibility is unchanged.

On Home at 390px, the shared heading/description padding forced “Member nổi bật” onto two lines. Reference 45:1739 / 45:1741 gives the heading the spotlight width and pads the description separately. Apply that structure using the existing typography and spacing, retaining desktop padding and safe wrapping on narrower screens.

## Provenance and checks

- Captured on 2026-11-20 by the integration reviewer at `5666670e44ea052b949c063e58736220733556eb`, containing the original UI commit `ae1b1d8d4bcf83de20ff2cf75f427846af358c15`.
- The UI commit was rebased unchanged onto main `269965a507d9b65121624a77c939da0cc14d708c` as `aeab366`. Range comparison is identical, and all three changed source/test files match the captured integration revision exactly.
- Browser evidence uses local mock mode with a configured application ID. It does not establish real authentication, wallet balances, remote API behavior or persistence.
- Focused tests: `profile-public-visibility.test.tsx` and `home-components.test.tsx`, 24 passed. DOM order coverage includes assigned and unassigned membership numbers, preserving the public CTA condition.
- Lint on the three changed files, route type generation and TypeScript noEmit passed. These checks were repeated after rebasing.
- The integration reviewer reported 48 route/layout cases passed. This is combined integration evidence, not a standalone full-suite run for this branch.
- Full checks remain owned by the integration reviewer; this branch did not start a server, production build or accessibility run.

Geometry from [action-order-results.json](action-order-results.json):

| Viewport | Edit action bottom | Wallet button top | Home heading height / line height | Document width |
| --- | ---: | ---: | ---: | ---: |
| 1440 | 471.36 | 500.36 | 83.19 / 83.20 (one line) | 1440 |
| 390 | 849.05 | 878.05 | 34.19 / 34.20 (one line) | 390 |
| 320 | 849.05 | 878.05 | 68.38 / 34.20 (two lines) | 320 |

The 320px heading wraps without horizontal document overflow. Profile screenshots show an unassigned member number (`#—`), so the public action is intentionally absent. The wallet balance is a loading placeholder; these images verify placement only. Other page content in the full-page Home captures is contextual and outside this change.

## Desktop and mobile screenshots

| Profile 1440 | Profile 390 |
| --- | --- |
| ![Profile at 1440px](profile-order-1440.png) | ![Profile at 390px](profile-order-390.png) |

| Home 1440 | Home 390 |
| --- | --- |
| ![Home at 1440px](home-heading-1440.png) | ![Home at 390px](home-heading-390.png) |

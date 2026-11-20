# Academy media integrity

The lesson “Tạo token SPL đầu tiên” previously opened a player-customization demonstration as course media. No approved replacement video was found in the repository. The mock lesson now explicitly says the video is missing and offers the existing supporting resources. Generic video lessons also show the missing-content state. Generic slide lessons no longer borrow the token-account deck for unrelated subjects.

The existing six token-account/ATA slide images and PDF remain available for their specific lesson. The PDF has six pages and 232,203 bytes; its Git blob is `3207f6f48fa884d491342e2de40703b4fd383ada`, unchanged from the production revision reported by QA (`d0d5856947222722269b2a34e38c4c9ad3d4297e`) and the initial main base (`453bc8bab83a36d2c3d29a8a20646f11a84d54f8`). It was not a missing-file error.

## Representation

The current API requires `VideoContent.video_url` to be a URI string. Missing mock videos use the standard `about:blank` URI, recognized only by the video-content parser and player. This marker creates no iframe, video element, poster, play button or outbound media link. General URL sanitization still rejects it and other unsafe schemes. No API schema or learner type change is introduced. A future nullable media contract can replace this mock convention separately.

An empty slide `pages` array and null `pdf_url` already fit the API contract. The parser accepts this empty state and the slide component omits page navigation, thumbnails and fullscreen controls. If a PDF is independently supplied, its download remains available.

The canonical source is `apps/web/lib/mock-server/academy-content.ts`. Only media fields were edited there; running `node scripts/sync-public-lessons.mjs` from `apps/web` updates the public content snapshot. Questions, answers, grading, course catalog and admin publication behavior are unchanged.

## Local checks

`apps/web/test/academy-media-integrity.test.tsx` covers the affected lesson through the mock response/schema/parser/render path, generic videos and slides, all six existing slide assets and PDF pages, URI sanitization, lazy playback/source changes and a PDF-only slide state.

`apps/web/test/academy-media.browser.mjs` uses a clean isolated browser against `http://127.0.0.1:3511` with the mock API and development session. From the repo root, run the development server with `DSUC_TEST_NO_CACHE=1 NEXT_PUBLIC_API_MOCK=1 NEXT_PUBLIC_DEV_LOGIN=1 NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3511`, then run `node test/academy-media.browser.mjs` from `apps/web`. The supplied public app ID may be set as for the required build. The runner records desktop 1440 and mobile 390 screenshots and checks:

- Missing video state, absent playback controls and preserved supporting PDF with HTTP status/content/hash checks.
- A generic video without the unrelated sample player.
- The original six-page slide lesson with image loading, buttons and keyboard navigation.
- The Product “Chọn chỉ số” slide lesson without the unrelated token-account deck or PDF.
- JavaScript errors, external media requests and page overflow.

Only isolated local learner progress is seeded to open the relevant chapters. The runner does not edit the shared mock course catalog, answer questions, submit tests or change accounts. Browser evidence describes local mock behavior, not authenticated staging acceptance or the user's browser.

## Validation checkpoint

All runtime checks use code commit `2a274dd456c8f76d35e241512bea18bf4c0ceb2f` on base `453bc8bab83a36d2c3d29a8a20646f11a84d54f8`:

- Frozen install, workspace lint and typecheck: passed; lockfile unchanged.
- Web unit suite: 500 passed, including nine new media regressions.
- Accessibility and existing flows: completed successfully. The retained `a11y-last-run.json` reports `passed` and no failed tests. The suite lists 64 cases with two existing mobile keyboard skips. The final console output was unavailable after the interrupted session; the completed result was retained without rerunning it.
- Existing HTTP smoke suite: 12 passed; retained `http-smoke-last-run.json` also reports success.
- Production build with the supplied public app ID and `NEXT_PUBLIC_API_MOCK=1`: passed, including all 35 static pages.
- Separate media browser checks: passed at 1440 and 390. The PDF returned HTTP 200, `application/pdf`, 232,203 bytes and SHA-256 `6b5ae84ab0f8694838c9059b6d7be6c23089ba1176e554e7df039bff455634fc`. There were no JavaScript errors, external media requests or horizontal page overflow.

The six screenshots were visually inspected against the existing video/slide frames. No new layout, token, media asset or Figma edit was introduced. All local servers were stopped; only this worktree's generated `.next` caches were removed and the shared check mutex was released.

## Acceptance boundary

The course still needs approved lesson video content. Showing a clear missing-content state resolves misleading media presentation; it does not complete the learning material. No arbitrary replacement video was selected. Production behavior remains subject to integration, release and the separate Cốc Cốc acceptance owned by the coordinator. No merge, deployment, hosted mutation, secret or personal browser state is part of this change.

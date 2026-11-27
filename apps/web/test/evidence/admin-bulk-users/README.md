# Admin bulk users · 27/11/2026

Browser acceptance used the existing development-only loopback test session and `test/admin-bulk-http-fixture.mjs`. All users are fictional. This does not verify remote Privy login, production writes or database persistence.

Native desktop checks passed first. After browser controls were interrupted, the approved fallback used an isolated headless Chromium context against loopback services only. Every non-loopback page request was blocked; neither viewport attempted one. The user's browser and production data were untouched by this fallback.

| Capture | Viewport and image pixels | State |
|---|---|---|
| `admin-bulk-handles-1440.png` | 1440×900 | Separate handle fields, duplicate errors and disabled apply |
| `admin-bulk-handles-390.png` | 390×844 | Mobile duplicate validation with the fixed footer visible |
| `admin-bulk-partial-1440.png` | 1440×900 | Two confirmed successes, one definite rejection, two skips and retry |
| `admin-bulk-partial-390.png` | 390×844 | Mobile partial result, scrollable body and visible retry/footer |
| `admin-bulk-unconfirmed-1440.png` | 1440×900 | Unknown write outcome after a 503 response; reload required |
| `admin-bulk-unconfirmed-390.png` | 390×844 | Mobile unknown outcome, no blind retry |

Both viewports passed select-page, individual deselection and mixed header state; search clearing selections; an initial neutral department choice; distinct handles with duplicate prevention; confirmed handle updates and reload persistence; a required lock reason, explicit confirmation and self-lock skip; unlocking; role changes with self/no-op skips; explicit acknowledgement before Admin privilege removal; delayed sequential requests; and Escape/close protection during writes.

Partial-success checks observed target order `member-a`, `member-b`, `member-c`, then retry `member-b` only after a definite 422 rejection. Successful people were not sent again. Requests contained only the chosen fields and audit note. A separate 503 case became Chưa xác nhận, exposed no retry button and sent no additional write after closing/reloading. Neither viewport had horizontal overflow or application runtime errors.

The automated unit/UI tests additionally cover stale list responses, overlapping writes, account changes, Media lead limits, handle swap collisions, malformed mutation fields and unknown transport outcomes. These checks do not assert batch atomicity or replace Backend production acceptance.

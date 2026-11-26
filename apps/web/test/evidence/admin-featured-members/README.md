# Admin featured members · 27/11/2026

Browser acceptance used the candidate source on a local APFS workspace and an HTTP fixture with fictitious accounts (`example.test` emails). The existing development-only loopback login provider handled sign-in through the normal login flow. No production user selections were changed.

- `featured-selected-1440.jpg`: selected badge beside the name, desktop 1440×900.
- `featured-selected-390.jpg`: selected badge beside the name, mobile 390×844.
- `featured-pending-1440.jpg`: row saving feedback; the action is disabled and the badge does not change before confirmation.
- `featured-error-1440.jpg`: translated eligibility error and explicit retry after a rejected write.

The browser flow covered adding an eligible Mentor, timeout on a delayed request, a rejected `422 featured_ineligible` retry, successful retry and persistence after reload. The homepage showed selected eligible members and excluded a selected locked account. Mobile removal persisted after reload and updated the homepage; removing an already selected locked account also succeeded. Captured PATCH requests contained only `featured: true` or `featured: false`.

These checks verify frontend behavior against the fixture contract. Live Backend writes and real-user homepage curation remain outside this evidence.

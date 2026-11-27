# Member home public content · 27/11/2026

Browser acceptance used the candidate source on a local APFS workspace, the existing development-only TestSessionProvider through normal sign-in, a fictitious learner profile and a read-only snapshot of the four public statistics and seven public partners. No production data was changed.

| Capture | Tested viewport | Actual image pixels |
|---|---|---|
| `home-stats-1440.jpg` | 1440×1000 | 1425×990 |
| `home-partners-1440.jpg` | 1440×1000 | 1425×990 |
| `home-stats-390.jpg` | 390×844 | 375×812 |
| `home-partners-390.jpg` | 390×844 | 375×812 |

The browser captures exclude part of the configured viewport, including scrollbar space; image dimensions above are measured from the files. Each capture contains the section under review.

Both restored sections rendered after sign-in, with one section ID each and no page overflow. All seven partner images loaded. VI/EN labels were verified. The desktop hero Impact and footer Partners anchors scrolled to their section; the mobile Partners menu link closed the dialog and scrolled to its section. Native fragment anchors retain client routing for ordinary page links.

Component integration tests cover pending loading, visibility filtering, empty content, independent API failures, VI/EN, guest/login/logout transitions without repeated public requests or duplicate section IDs, and native fragment anchors versus route links. These fixture checks do not replace post-release production browser acceptance.

# Admin handle editor · 27/11/2026

Browser checks used the existing development-only loopback login provider and an HTTP fixture with fictitious Admin accounts. Production user handles were not changed.

| Capture | Viewport and image pixels | State |
|---|---|---|
| `admin-handle-desktop.jpg` | 1440×900 | Saved handle prefilled in the desktop drawer |
| `admin-handle-mobile.jpg` | 390×844 | Invalid short handle, inline error and disabled save |
| `admin-handle-taken-1440.jpg` | 1440×900 | Duplicate handle returned as a field error |
| `admin-handle-pending-1440.jpg` | 1440×900 | In-flight write disables input, save, cancel and close |

The browser flow covered a missing handle, duplicate error and correction, delayed save without duplicate requests or early success, confirmed row/profile-link/featured-eligibility refresh, mobile validation, a network failure with retained input and explicit retry, reload persistence and editing the current Admin's own handle. Escape did not close an in-flight drawer. Existing role/position/featured state was retained; assigning a handle did not select the user as featured. Observed PATCH requests contained only `handle`.

This evidence verifies frontend behavior against the fixture contract. Backend first-sign-in handle assignment is implemented in PR #225 and is not duplicated by the frontend; these checks do not simulate real Privy account creation or change a production profile.

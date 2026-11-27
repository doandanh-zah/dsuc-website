# Required profile completion · 27/11/2026

Browser checks used a fresh headless Chromium context, the existing development-only loopback login provider and an HTTP fixture with a fictitious account. No production account, profile or browser session was changed. Non-loopback network requests were blocked.

| Capture | Viewport | Image pixels | State |
|---|---|---|---|
| `initial-desktop.jpg` | 1440×900 | 1440×900 | Missing name, handle and photo; empty values with placeholders and disabled continue |
| `uploading-desktop.jpg` | 1440×900 | 1440×923 | Image upload pending; save, inputs and sign-out disabled |
| `upload-failed-desktop.jpg` | 1440×900 | 1440×900 | Failed replacement keeps the previous image visible and disables continue until a successful replacement |
| `handle-taken-desktop.jpg` | 1440×900 | 1440×900 | 409 handle error, invalid field focused; correction clears the error |
| `network-retry-desktop.jpg` | 1440×900 | 1440×923 | 503 save failure retains the name, handle and uploaded photo for explicit retry |
| `verify-retry-desktop.jpg` | 1440×900 | 1440×923 | Successful write followed by a failed profile read; application stays blocked and Check again retries the read |
| `callback-preserved-desktop.jpg` | 1440×900 | 1440×900 | Incomplete Social callback session keeps its path, query and fragment; callback application has not mounted |
| `initial-mobile.jpg` | 390×844 | 390×854 | Required profile form on mobile |
| `invalid-mobile.jpg` | 390×844 | 390×854 | Short handle reported after blur; continue disabled |
| `saving-mobile.jpg` | 390×844 | 390×931 | In-flight save disables fields, image control, continue and sign-out |
| `admin-profile-combined-complete.png` | 1440×900 | 1440×900 | Complete fictitious Admin can select a user and open the bulk handle drawer; unchanged Apply remains disabled |
| `admin-profile-combined-incomplete.png` | 1440×900 | 1440×900 | The same fictitious Admin with a missing photo is shown completion instead of the Admin page |

Captures use the complete document height; all captured form states were checked for horizontal overflow. Longer error/status states remain vertically scrollable.

The desktop flow verified required fields, upload pending/failure/replacement, duplicate-handle focus and correction, a retained draft after a 503, confirmed write followed by failed read, read-only retry without another PATCH, resumption of HOME and reload persistence. The mobile flow verified blur validation, upload, pending save and resumption of HOME. Observed profile PATCH bodies contained only `display_name`, `handle` and `avatar_url`.

Separate desktop entry checks covered Admin `/users`, Social `/channels/facebook/callback` with fictitious callback parameters and a fragment, agent consent with a fictitious request id, and an authenticated public `/academy` URL with query/fragment. Until completion, Admin/Social/consent made only bootstrap and profile requests; their protected descendants did not start requests. Paths, queries and fragments were preserved. Public guests still follow the existing protected-page sign-in redirect; the public URL preservation check used an already authenticated incomplete session. No page runtime errors were recorded in the accepted runs.

After integration with the released bulk Admin controls, a separate desktop smoke check confirmed that a complete fictitious Admin can use bulk selection and open the handle drawer. An unchanged handle cannot be applied. Reloading the same account with a missing photo blocked both the Admin DOM and its data requests while retaining the full query and fragment. This integration check sent no profile PATCH or Admin mutation, recorded no application runtime error and made no external request.

The local browser origin was `http://localhost:3473`, Next development ran on port 3474, and the fixture API ran on `http://127.0.0.1:3472`. Only the local reverse proxy's upload route used fake image storage and returned an existing repository photo. This verifies multipart upload UI and result handling, not the production upload provider. The production upload handler's authentication and validation remain covered by the existing unit tests. No authentication bypass was added to the application.

The production build used the canonical API with test login disabled. These browser checks do not establish real Privy sign-in, X/GitHub profile synchronization, wallet identity lookup, production image persistence or production profile writes. Server-side provider profile synchronization is tracked separately in Issue #227.

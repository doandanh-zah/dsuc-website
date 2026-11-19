# Course certificate policy

Course detail keeps `certificate.enabled` from the API. Explicit `false` suppresses certificate links and the `/me/certificates` lookup even if the response also contains an earned date. The existing certificate card explains that the course does not issue certificates; a completed course offers review instead. The parser preserves the earned date without awarding or revoking anything.

The flag is optional in the contract. Omission preserves the previous behavior and is not inferred from the translated requirement text. A completion link without an earned date points to the existing requirement card; it does not issue a certificate.

## Browser evidence

The images use local HTTP fixtures, the existing development test session, and an overridden course response. They are not evidence of a working backend, a real account, or a real certificate. Only this local browser run disabled the internal mock; the production build used `NEXT_PUBLIC_API_MOCK=1` and the supplied public app ID. No environment configuration was committed.

At both 1440 and 390 pixels, the browser checked:

- `enabled=false`, progress 100: no certificate link or certificate-list request, review link present.
- `enabled=true`, progress 100, no earned date: requirement anchor, no certificate-list request.
- Optional flag absent: previous requirement-anchor behavior.
- Earned date with `enabled=true`: both links use the code returned by `/me/certificates`.

All eight cases had no horizontal overflow, no JavaScript errors, and no serious or critical accessibility violations in the main content. Beyond session bootstrap, only read requests were made. Results are in `browser-results.json`; `disabled-*`, `enabled-*`, and `earned-*` contain the screenshots. Existing layout, components, tokens and assets were retained.

## Integration limits

The shared course mock still omits `enabled`, including for courses without certificates. That producer must eventually send the flag; this change deliberately does not modify the shared catalog or infer policy from its prose. Lesson/test parsers also still accept non-null answer explanations as allowed by their structural schemas; new mock grading responses use null. Those integration concerns are outside this change.

Real backend acceptance still requires authorization for course access, server grading and progress, one certificate per user/course under retries and concurrent requests, and public verification without private user data. No issuance or earned-state update was added on the client.

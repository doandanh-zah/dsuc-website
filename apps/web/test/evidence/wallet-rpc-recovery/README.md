# Wallet read recovery evidence

Runtime source: `f22dfd4f78981fcf9fa607270a086ba3b376cbc4`, base `453bc8bab83a36d2c3d29a8a20646f11a84d54f8`.

All amounts and history in these screenshots are local fixture responses using the existing wallet components. No account login or transaction was performed. The temporary local fixture route was removed after testing.

- 1440 and 390: HTTP403 feedback, independent balance/history retries, optional price timeout with raw token amounts, history recovery, receive QR/copy, Escape/focus return and bounded RPC timeout passed. No page errors or horizontal document overflow; blocked-state axe found no serious/critical violations.
- Frozen install, lint, typecheck, 521 unit tests (30 new wallet cases) and production build with the assigned public App ID plus mock1 passed.
- A11y coverage: 32 desktop cases retained from the initial run plus mobile guest8/member22 passes and2 pre-existing mobile keyboard skips. The initial two-server invocation stopped after43 passes without a summary under low disk; its log remains separate. Mobile groups used the original tests/assertions and original server settings with one server at a time; discovery verified an exact, disjoint32-case mobile union. No single complete invocation is claimed.
- The public mainnet endpoint returned403 Access forbidden in a fresh read-only system-address probe from this machine. CORS preflight and prices had returned200 in separate HTTP observations. This is not a trace of the original personal browser session. Production wallet acceptance remains blocked on upstream recovery/operator RPC configuration.

Full machine-readable results: [results.json](results.json) and [browser-results.json](browser-results.json).

| Fixture state | 1440 | 390 |
| --- | --- | --- |
| RPC access denied, withdraw disabled | [Desktop](wallet-blocked-1440.png) | [Mobile](wallet-blocked-390.png) |
| Known token amounts, price unavailable | [Desktop](wallet-price-unavailable-1440.png) | [Mobile](wallet-price-unavailable-390.png) |

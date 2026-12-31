# Deploy the DSUC frontend to Cloudflare Workers

Use Node 22 and the pinned pnpm. From the repository root:

```sh
pnpm install --frozen-lockfile
NEXT_PUBLIC_PRIVY_APP_ID=YOUR_PUBLIC_PRIVY_APP_ID NEXT_PUBLIC_API_URL=https://api.dsuc.website NEXT_PUBLIC_API_MOCK=0 pnpm --filter web build:cloudflare
pnpm --filter web preview:cloudflare
pnpm --filter web exec wrangler deploy --dry-run
```

Replace the placeholder with the existing public Privy App ID. Next.js inlines the public values at build time. Configure runtime-only values in the Cloudflare dashboard. Use the existing server-side R2 credentials for uploads and `SOLANA_RPC_URL` for wallet reads, as documented in `.env.example`.

After authenticating Wrangler to the DSUC Cloudflare account, deploy the built Worker with `pnpm --filter web deploy:cloudflare`. Test its preview address first. For authenticated preview testing, allow the exact preview origin in both Privy and the preview API CORS configuration. Use the canonical domains for the final host-specific smoke.

Before delegating DNS for `dsuc.website` to Cloudflare, copy all records from the current zone and review mail, verification, media, CAA and DNSSEC. When the zone is active and the API Worker is ready, attach `dsuc.website`, `www.dsuc.website`, `admin.dsuc.website` and `social.dsuc.website` to `dsuc-web` and verify each host. Check the landing, guest access, Academy with Privy, admin and social host rewrites, image optimization, uploads and wallet reads.

OpenNext uses the standard Next.js production build with Cache Components disabled. Validate Worker CPU usage, cold starts and images on the selected Cloudflare plan before production cutover.

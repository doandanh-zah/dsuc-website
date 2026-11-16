# dsuc.website

Portfolio của DUT Superteam University Club và Academy (tài liệu học của CLB).

Quy tắc làm việc, phân quyền thư mục và lệnh chạy: đọc [`AGENTS.md`](AGENTS.md) trước khi đóng góp.

## Cấu trúc

```
apps/web/     Frontend: Next.js (App Router) + TypeScript + Tailwind, deploy Vercel
apps/api/     Backend: Node + TypeScript + Postgres, deploy Render (sắp có)
contracts/    openapi.yaml, hợp đồng API (sắp có, Backend sở hữu)
docs/         DECISIONS.md, STATUS-*.md, DESIGN.md, ENDPOINTS.md
legacy/       landing cũ hire.dsuc.fun, chỉ để tham khảo
scripts/      kiểm tra commit, git hook
```

## Bắt đầu nhanh

```bash
corepack enable
pnpm install
pnpm dev:web
```

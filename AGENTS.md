# AGENTS.md — quy tắc làm việc chung cho dsuc-website

Mọi người và mọi agent đóng góp vào repo này phải đọc file này trước. Sửa file này bằng PR.

## Dự án

dsuc.website: portfolio của DUT Superteam University Club + nơi để tài liệu học (Academy). Không phải mạng xã hội. Đăng nhập bằng Privy (Google / X / GitHub / ví ngoài), mỗi tài khoản có ví Solana nhúng.

- Frontend: `apps/web` — Next.js + TypeScript + Tailwind, deploy Vercel (`dsuc.website`).
- Backend: `apps/api` — Node + TypeScript + Postgres (Supabase), deploy Vercel project `dsuc-website-api-pilot` (`api.dsuc.website`); Render chỉ còn là đường lui.
- `contracts/openapi.yaml` + `docs/ENDPOINTS.md`: hợp đồng API (Backend sở hữu).
- `docs/DESIGN.md`: Figma, token, quy tắc UI (Frontend sở hữu).
- `docs/DECISIONS.md`: quyết định đã chốt. `docs/STATUS-*.md`: tiến độ.
- `legacy/`: landing cũ (hire.dsuc.fun), chỉ để tham khảo, không phát triển thêm.

## Vai trò và quyền

- Role: `community` (mặc định) · `member` · `mentor`. Member/mentor do Ban điều hành duyệt tay.
- Admin = `status = active` VÀ `role = member` VÀ (`position ∈ {president, vice_president, corelead, media_lead}` HOẶC là Trưởng ban trong `dsuc.departments.lead_user_id`). Backend kiểm tra ở mọi endpoint `/admin/*` và trả `isAdmin` ở `POST /auth/session`; ẩn nút ở frontend chỉ là UX. Riêng duyệt/thu hồi bài code (`/admin/exercise-approvals`) giữ nguyên chỉ `president` / `vice_president`.
- Khách chưa đăng nhập chỉ thấy landing + nút Ứng tuyển (Google Form). Academy, Members, Profile, Admin cần đăng nhập.
- Event = link Luma, Hackathon = link superteam.fun/earn: link ngoài, không build.
- Không làm: feed/bình luận/chat, leaderboard, quỹ CLB, form ứng tuyển tự build.
- Ví nhúng: user tự ký giao dịch rút (withdraw) SOL/USDC từ ví nhúng của mình ngay trên trình duyệt; DSUC không giữ khoá, server không gửi giao dịch thay user.
- `social.dsuc.website`: công cụ nội bộ cho team Media và Ban chủ nhiệm (agent lên lịch và đăng bài mạng xã hội). Hiện chỉ có thiết kế, build sau.

## Ai được sửa gì

| Thư mục / file | Chủ |
|---|---|
| `apps/web/`, `legacy/`, `docs/DESIGN.md`, `docs/STATUS-fe.md` | Frontend |
| `apps/api/`, `contracts/`, `docs/ENDPOINTS.md`, `docs/STATUS-be.md` | Backend |
| `AGENTS.md`, `docs/DECISIONS.md`, cấu hình gốc (workspace, CI) | Cả hai, qua PR |

Không sửa thư mục của bên kia. Cần đổi → mở PR/ghi chú để bên kia xử lý. Đổi API: cập nhật `contracts/openapi.yaml` và `docs/ENDPOINTS.md` trong cùng PR. Đổi style: cập nhật `docs/DESIGN.md` trong cùng PR.

## Quy trình

- Mỗi task một branch `fe/<task>` hoặc `be/<task>`, làm trong worktree riêng. Hai task không sửa cùng một nhóm file.
- PR nhỏ vào `main`, có mô tả cái gì/vì sao/cách kiểm tra (UI: ảnh desktop + mobile). Không push thẳng `main`, không force-push `main`.
- Frontend: Figma trước, code UI sau. UI phải bám Figma và `docs/DESIGN.md`.
- Chạy test/build trước khi mở PR; ghi rõ trong PR cái gì chưa kiểm chứng.

## Commit và PR — KHÔNG để lại dấu vết công cụ AI

Cấm trong commit message, tác giả commit, PR title, tên branch, comment code, tài liệu:
- trailer `Co-Authored-By:` (bất kỳ),
- dòng "Generated with …", emoji robot,
- tên Claude, Codex, Anthropic, OpenAI hay "AI-generated".

Công cụ thường tự thêm các dòng này: xoá trước khi commit. Tác giả commit là danh tính git của chủ dự án; không đổi `user.name` / `user.email`. Không commit file cấu hình riêng của công cụ (`CLAUDE.md`, `.claude/`, `.codex/`…); đã có trong `.gitignore`. Commit message tiếng Anh, thể mệnh lệnh, ngắn (`Add Privy login modal`).

Footer mà môi trường tự chèn vào cuối PR body được chấp nhận, vì không ảnh hưởng tới danh sách contributor.

Chặn bằng máy: hook `commit-msg` cục bộ (`scripts/hooks/commit-msg`, cài bằng `scripts/install-hooks.sh`) và GitHub Action `commit-hygiene` trên PR (kiểm tra commit message, tác giả/committer, PR title, tên branch) đều từ chối chuỗi (không phân biệt hoa thường): `claude`, `codex`, `anthropic`, `openai`, `co-authored-by`, `generated with`, `🤖`.

## Secrets

Không commit secret (Privy App Secret, `DATABASE_URL`, token Vercel/Render). Chỉ commit `.env.example`; giá trị thật ở dashboard Vercel/Render. Không tạo tài khoản hay điền secret thay chủ dự án.

## Chạy và kiểm tra

Yêu cầu: Node 22 (`.nvmrc`), pnpm theo `packageManager` trong `package.json` (`corepack enable` để dùng đúng bản).

```bash
corepack enable
pnpm install                 # cài toàn bộ workspace; script `prepare` tự cài hook
bash scripts/install-hooks.sh   # cài lại hook commit-msg nếu cần (idempotent)

cp apps/web/.env.example apps/web/.env.local
pnpm dev:web                 # http://localhost:3000
pnpm lint
pnpm typecheck
pnpm build:web

bash scripts/test-commit-hygiene.sh   # tự kiểm tra script chặn commit
```

CI trên PR: `commit-hygiene` (mọi PR) và `web` (PR đụng `apps/web/**` hoặc file workspace: install `--frozen-lockfile`, lint, typecheck, build).

Backend (`apps/api`: chạy dev, test, migrate): team Backend bổ sung khi tạo `apps/api`.

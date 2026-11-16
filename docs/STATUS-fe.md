# STATUS — Frontend

Bảng tiến độ phía Frontend (`apps/web/`, khung monorepo, `legacy/`, deploy Vercel). Chỉ orchestrator Frontend cập nhật file này.

Cập nhật: 2026-11-16

## Task

| # | Task | Branch | Phụ thuộc | Trạng thái | PR / ghi chú |
|---|------|--------|-----------|------------|--------------|
| D0 | Figma chốt style (foundation, component, màn desktop + mobile) → chủ dự án duyệt → `docs/DESIGN.md` | `fe/design-doc` | — | Đang làm | File Figma đặt trong team của chủ dự án; chờ duyệt style |
| F0 | `legacy/`, khung `apps/web` (Next.js + TS + Tailwind), workspace, `.env.example`, `AGENTS.md`, hook + Action chặn commit, preview Vercel | `fe/scaffold` | — | Đang làm | Preview Vercel làm sau, khi chủ dự án cho biết team Vercel |
| F1 | Privy provider, đăng nhập, ví Solana nhúng, guard, client API + mock | `fe/auth` | F0, `contracts/` v0 | Chưa bắt đầu | Chờ F0 merge và contract v0 từ Backend |
| F2 | Layout + nav + landing khách (hero `sea`, giới thiệu, Ứng tuyển) | `fe/landing` | F0, D0 duyệt | Chưa bắt đầu | Chặn bởi D0 |
| F3 | HOME đã đăng nhập | `fe/home` | F1, F2 | Chưa bắt đầu | |
| F4 | Profile + Members | `fe/profile-members` | F1, D0 duyệt | Chưa bắt đầu | |
| F5 | Academy | `fe/academy` | F1, D0 duyệt | Chưa bắt đầu | |
| F6 | Admin | `fe/admin` | F1, API admin, D0 duyệt | Chưa bắt đầu | |
| F7 | Song ngữ VI/EN, SEO/OG, hiệu năng, a11y | `fe/polish` | F2–F6 | Chưa bắt đầu | |
| F8 | Deploy production Vercel, domain `dsuc.website` | — | tất cả | Chưa bắt đầu | Làm cùng chủ dự án |

## Cần chủ dự án cung cấp

- [ ] Tạo Privy app riêng cho dsuc.website, bật Google / X / GitHub / ví ngoài và ví Solana nhúng tạo khi đăng nhập; gửi App ID (App Secret đưa cho Backend qua Render, không gửi vào repo)
- [x] Ứng tuyển: `NEXT_PUBLIC_APPLY_FORM_URL=https://hire.dsuc.fun`
- [x] Vercel: tài khoản đang kết nối, team `lilzahs-projects`
- [x] Figma: đặt trong team của chủ dự án
- [x] Tác giả commit: `doandanh-zah` với email noreply của GitHub
- [ ] Duyệt style Figma (D0)

## Phối hợp với Backend

- F1 cần `contracts/openapi.yaml` v0 (Backend). Backend chờ F0 merge rồi mới tạo `apps/api/`.

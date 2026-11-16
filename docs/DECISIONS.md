# DECISIONS

Quyết định đã chốt. Thêm mục mới ở cuối bảng, không sửa mục cũ; muốn đổi thì thêm mục mới ghi rõ thay cho mục nào.

| Ngày | Quyết định | Lý do | Ai chốt |
|---|---|---|---|
| 2026-11-16 | Monorepo dùng **pnpm workspace** (`pnpm-workspace.yaml` gồm `apps/*`), ghim pnpm qua `packageManager` (`pnpm@12.17.0`), dùng qua corepack. | Một lockfile cho cả web và api, cài nhanh, Vercel và GitHub Actions hỗ trợ sẵn. Chọn bản 12.x đã phát hành hơn 2 tuần thay vì bản mới nhất vài ngày tuổi. Chưa cần Turborepo/Nx khi mới có một app. | Frontend |
| 2026-11-16 | **Node 22 LTS** (`.nvmrc` = `22`, `engines.node` = `>=22 <23`). | Bản LTS đang được hỗ trợ; Next.js 16 cần Node ≥ 20.9. Vercel cần đặt Node.js Version = 22.x. | Frontend |
| 2026-11-16 | **Next.js 16.4.6** (App Router, TypeScript strict, ESLint 9 flat config qua `eslint-config-next`), React 19.3. Khung tạo bằng `create-next-app@16.4.6`, giữ cấu hình mặc định của template (`cacheComponents`, `partialPrefetching`). | Bản stable mới nhất lúc dựng khung. ESLint giữ 9 như template sinh ra (`eslint-config-next` chạy với ESLint ≥ 9). | Frontend |
| 2026-11-16 | Tắt `agentRules` trong `apps/web/next.config.ts`, không giữ `apps/web/AGENTS.md` do Next sinh. | Quy tắc chung nằm ở `AGENTS.md` gốc; tránh `next dev` tự viết thêm file vào cây làm việc. | Frontend |
| 2026-11-16 | **Tailwind CSS 4.3** (cấu hình CSS-first trong `app/globals.css`, nạp qua `@tailwindcss/turbopack`). | Bản template Next 16 dùng; không cần `tailwind.config.*`. Token thật sẽ lấy từ Figma và ghi ở `docs/DESIGN.md`. | Frontend |
| 2026-11-16 | Font qua `next/font/google`: Be Vietnam Pro (400, 500; `vietnamese` + `latin`) cho chữ thường, Chakra Petch (600, 700) cho tiêu đề. Biến CSS `--font-be-vietnam-pro`, `--font-chakra-petch`; class Tailwind `font-sans`, `font-display`. | Đặt sẵn cho task UI sau; tự host, không gọi Google Fonts lúc chạy. | Frontend |
| 2026-11-16 | Vercel project trỏ **Root Directory = `apps/web`**, dùng tài khoản Vercel đang kết nối (team `lilzahs-projects`). | Frontend nằm trong monorepo; Vercel tự nhận pnpm workspace và cài từ gốc. Project chưa tạo: orchestrator tạo sau khi PR dựng khung merge. | Frontend |
| 2026-11-16 | Ứng tuyển dẫn tới https://hire.dsuc.fun (trang tuyển thành viên có sẵn các Google Form); `NEXT_PUBLIC_APPLY_FORM_URL=https://hire.dsuc.fun` trong `apps/web/.env.example`. | Dùng lại landing tuyển thành viên đang chạy, không tự build form. | Chủ dự án |
| 2026-11-16 | Chỉ chặn dấu vết công cụ trong commit (message, tác giả, committer), PR title và tên branch; PR body không kiểm tra. | Chủ dự án chỉ cần danh sách contributor sạch; footer do môi trường chèn vào PR body không tắt được. | Chủ dự án |

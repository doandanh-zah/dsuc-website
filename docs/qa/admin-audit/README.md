# Admin · Audit log (`/admin/audit`) — ảnh QA

Chụp từ `next dev` với `NEXT_PUBLIC_API_MOCK=1 NEXT_PUBLIC_DEV_LOGIN=1`, admin mock (member/president), Chromium, deviceScaleFactor 2.

| Ảnh | Nội dung |
|---|---|
| `figma-74-2001-desktop.png`, `figma-74-2200-mobile.png` | Frame Figma tham chiếu (chỉ đọc) |
| `desktop-1440.png` / `desktop-1440-expanded.png` | 1440×900, mặc định "7 ngày qua"; một dòng mở diff trước/sau |
| `desktop-1440-system-actor.png` | `?range=all&actor=system`: dòng actor null hiện "Hệ thống" |
| `mobile-390.png` / `mobile-390-expanded.png` | 390, toàn trang; một thẻ mở diff |

Dữ liệu là dòng mẫu của mock (`seedAudit` trong `apps/web/lib/api/mock-admin.ts`), thời gian tương đối với lúc chụp.

# DESIGN

Chuẩn thiết kế cho mọi task giao diện của `apps/web`. Frontend sở hữu file này. Đổi style thì cập nhật file này trong cùng PR.

## 1. Nguồn và nguyên tắc

- Figma: [`22qHF6vq8Wjn9BSruAQZKe`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe), đặt trong team của chủ dự án.
- Page trong file:

| Page | Nội dung |
|---|---|
| `0:1` Cover | Bìa |
| `1:2` Foundations | So sánh font display (chọn Unbounded) |
| `1:3` Components | Component dùng chung |
| `1:4` Screens · Public | Landing khách (desktop + mobile), Số liệu, Đối tác, Xác minh chứng chỉ |
| `1:5` Screens · Member | HOME đã đăng nhập, Profile, Members (chưa thiết kế) |
| `1:6` Screens · Academy | Academy: danh sách, chi tiết khoá, học bài (video, đọc, slide), bài test, Playground |
| `1:7` Screens · Admin | Admin · Nội dung trang chủ |
| `1:8` Screens · System | 403: `77:2` desktop / `77:49` mobile; 404: `77:78` desktop / `77:121` mobile |
| `70:2` Screens · Social | DSUC Social (`social.dsuc.website`): Tổng quan, Kế hoạch, Lịch đăng (Tháng/Tuần/Danh sách), Bài đăng, Nộp nội dung & Thư viện, Duyệt, Agents, Kết nối kênh, 403 (21 frame) |
| `16:2` Archive | Bản cũ, không dùng làm chuẩn |

- **Figma trước, code sau.** Màn chưa có trong Figma thì chưa code UI (trừ trang giữ chỗ).
- UI lệch Figma: sửa code cho khớp. Muốn giữ cách làm trong code thì sửa Figma **và** file này trong cùng PR, chỉ khi chủ dự án đồng ý.
- Token chỉ đặt ở `apps/web/app/globals.css` (`:root` + `@theme inline`), font ở `apps/web/app/fonts.ts`. **Tên CSS variable trong code là chuẩn**; tên Figma ghi kèm để tra cứu.
- Không dùng màu/cỡ chữ viết cứng khi đã có token. Giá trị riêng lẻ (`max-w-[640px]`, `h-[46px]`) chấp nhận được khi lấy đúng từ Figma.

## 2. Token

Cột "Figma" là tên biến/style trong file Figma (biến màu/space/radius đã gắn code syntax nên Figma hiện luôn tên code). Cột "Tailwind" là class dùng trong JSX; "—" nghĩa là chỉ dùng `var(--…)` trong CSS hoặc giá trị tuỳ ý (`bg-[var(--warning-bg)]`).

Đối chiếu giá trị với Figma bằng một lần đọc biến của frame landing desktop `20:2`. Token không xuất hiện trong frame đó ghi "chưa đối chiếu".

### 2.1 Màu

| Figma | CSS variable | Giá trị | Tailwind | Dùng cho |
|---|---|---|---|---|
| `--bg` | `--bg` | `#07090c` | `bg-bg` | Nền trang |
| `--surface` | `--surface` | `#0e1116` | `bg-surface` | Thẻ, ô |
| `--bg-raised` | `--bg-raised` | `#0e1116` | `bg-raised` | Drawer, dialog, input (chưa đối chiếu) |
| `--surface-hover` | `--surface-hover` | `#14171d` | `bg-surface-hover` | Hover hàng/nút ghost (chưa đối chiếu) |
| `--surface-selected` | `--surface-selected` | `#1b1f26` | `bg-surface-selected` | Mục đang chọn (chưa đối chiếu) |
| `--bg-overlay` | `--bg-overlay` | `rgba(2,4,11,.86)` | `bg-overlay` | Nền menu |
| `--text` | `--text` | `#ffffff` | `text-fg` | Chữ chính |
| `--soft` | `--soft` | `#c3cae6` | `text-soft` | Chữ phụ |
| `--dim` | `--dim` | `#8790b8` | `text-dim` | Chữ mờ, nhãn |
| `--ghost` | `--ghost` | `rgba(255,255,255,.22)` | `text-ghost` | Chữ "ma" (chương chưa sáng, từ sứ mệnh chưa đọc). Chỉ trang trí, không dùng cho chữ cần đọc |
| `--text-disabled` | `--text-disabled` | `#4a5278` | `text-disabled` | Nút/control bị vô hiệu, icon ổ khoá của mục đang khoá (2,5:1, chỉ cho phần tử disabled). Placeholder, số dòng code, nhãn "Chưa đạt" dùng `--dim` (chưa đối chiếu) |
| `--line` | `--line` | `rgba(255,255,255,.16)` | `border-line` | Viền |
| `--line-subtle` | `--line-subtle` | `rgba(255,255,255,.08)` | `border-line-subtle` | Viền nhạt, kẻ phân cách |
| `--line-strong` | `--line-strong` | `rgba(255,255,255,.32)` | `border-line-strong` | Viền thẻ khi rê chuột (thẻ yêu cầu Duyệt role) (chưa đối chiếu) |
| `--yellow` | `--yellow` | `#f9fe4d` | `bg-accent`, `text-accent` | Màu nhấn DSUC, nút chính, focus ring |
| `--yellow-hover` | `--yellow-hover` | `#fcff8a` | `bg-accent-hover` | Hover nút chính (chưa đối chiếu) |
| `--accent-text` | `--accent-text` | `#f9fe4d` | — | Chữ màu nhấn (chưa đối chiếu) |
| `--on-accent` | `--on-accent` | `#000000` | `text-on-accent` | Chữ trên nền vàng |
| `--button-secondary` | `--button-secondary` | `#222222` | `bg-graphite` | Nền nút phụ |
| `--blue` | `--blue` | `#011de4` | `bg-blue` | Xanh thương hiệu (chưa đối chiếu) |
| `--blue-hover` | `--blue-hover` | `#3d55ff` | `bg-blue-hover` | Hover xanh, màu chọn chữ (`::selection`) |
| `--violet` | `--violet` | `#4b3fd1` | `bg-violet` | Tím trong glow/gradient (chưa đối chiếu) |
| `--blue-muted` | `--blue-muted` | `rgba(1,29,228,.22)` | — | Nền nhãn role (chưa đối chiếu) |
| `--role-member` | `--role-member` | `#c2cbff` | — | Chữ nhãn role member (chưa đối chiếu) |
| `--position` | `--position` | `#f9fe4d` | — | Chữ nhãn chức vụ (chưa đối chiếu) |
| `--position-border` | `--position-border` | `rgba(249,254,77,.45)` | — | Viền nhãn chức vụ (chưa đối chiếu) |
| `--link` | `--link` | `#8a9bff` | `text-link` | Link trong nội dung (chưa đối chiếu) |
| `--success` | `--success` | `#3ee08f` | `text-success` | Thành công (chưa đối chiếu) |
| `--warning` | `--warning` | `#ffb547` | — | Cảnh báo |
| `--warning-bg` | `--warning-bg` | `rgba(255,181,71,.12)` | — | Nền khối cảnh báo |
| `--danger` | `--danger` | `#ff9b9b` | `text-danger`, `border-danger/50` | Lỗi, nút xoá (chưa đối chiếu) |
| `--success-bg` | `--success-bg` | `rgba(62,224,143,.12)` | — | Nền nhãn "Chứng chỉ hợp lệ" (chữ + viền `--success-text`) |
| `--danger-bg` | `--danger-bg` | `rgba(255,107,107,.12)` | — | Nền nhãn "Không tìm thấy / đã thu hồi", vòng icon lỗi |
| `--dot-grid` | `--dot-grid` | `rgba(255,255,255,.14)` | — (`.dot-grid`) | Lưới chấm hero (chưa đối chiếu) |
| `--role-member-bg` | `--role-member-bg` | `rgba(66,79,201,.5)` | — | Nền nhãn role member |
| `--role-mentor` / `--role-mentor-bg` | `--role-mentor` / `--role-mentor-bg` | `#cdb4ff` / `rgba(167,123,255,.32)` | — | Chữ / nền nhãn role mentor |
| `--role-community` / `--role-community-bg` | `--role-community` / `--role-community-bg` | `#c3cae6` / `rgba(255,255,255,.1)` | — | Chữ / nền nhãn role community |
| `--skeleton` | `--skeleton` | `rgba(255,255,255,.08)` | `bg-skeleton` | Khối skeleton khi tải, ô ảnh của thẻ member |
| `--success-text` | `--success-text` | `#86f0b9` | — | Chữ "100%", "Đã có chứng chỉ" |
| (code) | `--code-bg`, `--code-keyword`, `--code-string`, `--code-function`, `--code-attr`, `--code-type`, `--code-number`, `--code-comment` | `#0a0d12`, `#8a9bff`, `#86f0b9`, `#86f0b9`, `#f9fe4d`, `#c2cbff`, `#ffb547`, `#8790b8` | — | Panel code Academy (theme Prism) |
| (code) | `--code-line-highlight` / `--code-line-focus` | `rgba(249,254,77,.08)` / `.16` | — | Dòng được nhắc trong bài / dòng vừa nhảy tới |

#### Màu thẻ thành viên (MemberCard)

Phương án B, chủ dự án chốt ngày 2026-11-17. Nền thẻ là gradient dọc từ màu đầu (trên) tới màu cuối (dưới). Thẻ chỉ đọc token, không viết cứng màu; đổi màu thì sửa ở `globals.css` và bảng này.

| Loại thẻ | Ai | Token đầu → cuối | Giá trị |
|---|---|---|---|
| member | `role = member`, không có position admin | `--card-member` → `--card-member-end` | `#2f3fd6` → `#0c1366` (xanh) |
| mentor | `role = mentor` | `--card-mentor` → `--card-mentor-end` | `#9b2fc9` → `#2e0c44` (tím hồng) |
| lead | `role = member` và position `president` / `vice_president` / `corelead` (Ban chủ nhiệm) | `--card-lead` → `--card-lead-end` | `#b8892a` → `#3a2808` (vàng đồng) |
| community | `role = community` (chỉ thẻ của chính mình trên `/profile`) | `--card-community` → `--card-community-end` | `#222222` → `#0e1116` (graphite) |

Viền thẻ vẫn là `--line`; glow quanh thẻ (Profile, hồ sơ công khai) là `Glow/Blue/S`, không dẫn xuất từ màu thẻ.

Tông icon huy hiệu (`BadgeMedallion`, Admin · Huy hiệu): blue / purple / gold dùng lại gradient `--card-member`, `--card-mentor`, `--card-lead`; teal là `--badge-teal` → `--badge-teal-end` (`#1f9e7f` → `#0b3a30`); graphite là `#3a3d44` → `--card-community-end`.

### 2.2 Spacing

Bước 4px. Code dùng thang mặc định của Tailwind (`p-4` = 16px…) và giá trị lấy thẳng từ Figma; biến `--space-*` có sẵn cho CSS.

| Figma / CSS variable | Giá trị | Tailwind tương đương |
|---|---|---|
| `--space-0` | 0 | `*-0` |
| `--space-2` | 8px | `*-2` |
| `--space-3` | 12px | `*-3` |
| `--space-4` | 16px | `*-4` |
| `--space-5` | 20px | `*-5` (chưa đối chiếu) |
| `--space-6` | 24px | `*-6` |
| `--space-8` | 32px | `*-8` |
| `--space-10` | 40px | `*-10` |
| `--space-12` | 48px | `*-12` |
| `--space-16` | 64px | `*-16` |
| `--space-20` | 80px | `*-20` (chưa đối chiếu) |

Lề trang: 16px ở 390, rộng dần theo frame desktop.

### 2.3 Radius

| Figma / CSS variable | Giá trị | Tailwind | Dùng cho |
|---|---|---|---|
| `--radius-sm` | 6px | `rounded-sm` | Nút |
| `--radius-md` | 8px | `rounded-md` | Input |
| `--radius-lg` | 12px | `rounded-lg` | Thẻ, bảng, dialog xác nhận |
| `--radius-xl` | 16px | `rounded-xl` | Khối lớn (chưa đối chiếu) |
| `--radius-2xl` | 24px | `rounded-2xl` | Khối rất lớn (chưa đối chiếu) |

`@theme inline` ghi đè `--radius-*` của Tailwind bằng giá trị trên, nên `rounded-sm` là 6px chứ không phải 4px mặc định. Ô ảnh của tường ảnh dùng 10px viết trong `.wall-tile`.

### 2.4 Breakpoint

Frame Figma: **390** (mobile), **768**, **1024**, **1440** (desktop). Code mobile-first, dùng breakpoint mặc định của Tailwind:

| Frame | Tailwind | Ghi chú |
|---|---|---|
| 390 | (không tiền tố) | Viết style mobile trước |
| 768 | `md:` | Đổi bố cục chính (menu dạng sheet 420px, lưới nhiều cột) |
| 1024 | `lg:` | Admin hiện sidebar; dưới mức này sidebar thu thành nút Menu |
| 1440 | — | Frame desktop; cỡ chữ co giãn đạt giá trị Figma desktop ở đây (`--fluid` = 1px) |

Code có dùng `xl:` (1280) và `2xl:` (1536) mặc định của Tailwind ở vài chỗ; không có breakpoint 1440 riêng. Không thêm breakpoint mới nếu Figma không có frame tương ứng.

### 2.5 Typography

Font (`apps/web/app/fonts.ts`, `next/font/local`, file woff2 tự host ở `apps/web/assets/fonts/`: một file mỗi weight gồm Latin + tiếng Việt, kèm giấy phép OFL; `display: swap`; chỉ preload Unbounded):

| Font | Weight | Biến CSS (next/font) | Tailwind | Dùng cho |
|---|---|---|---|---|
| Unbounded | 700, 900 | `--font-unbounded` | `font-display` | Tiêu đề, chữ lớn, chương, wordmark khổng lồ ở footer |
| Be Vietnam Pro | 400, 500, 600 | `--font-be-vietnam-pro` | `font-sans` (mặc định của `body`) | Chữ thường |
| JetBrains Mono | 400, 500 | `--font-jetbrains-mono` | `font-mono` | Nhãn, nav, nút, chú thích |
| Chakra Petch | 600, 700 | `--font-chakra-petch` | `font-brand` | Chữ "DSUC" của logo, slogan footer, Heading/H3 |

Text style là utility `@utility type-*` trong `globals.css`. Cỡ chữ khác nhau giữa frame 390 và 1440 co giãn tuyến tính: `calc(<cỡ 390> + <chênh lệch> * var(--fluid))`, với `--fluid: clamp(0px, (100vw - 390px) / 1050, 1px)` (0 ở 390, 1px ở 1440 trở lên).

| Figma | Utility | Font / weight | Cỡ 390 → 1440 | Line-height | Khác |
|---|---|---|---|---|---|
| Display/XL | `type-chapter` | Unbounded 900 | 64 → 160 | 1 | In hoa |
| Display/L | `type-display-l` | Unbounded 700 | 30 → 80 | 1.04 (mobile 1.14) | In hoa |
| Mission | `type-mission` | Unbounded 700 | 24 → 52 | 1.2 (mobile 1.3) | |
| Heading/H1 | `type-h1` | Unbounded 700 | 28 → 48 | 1.12 | In hoa |
| Heading/H2 | `type-h2` | Unbounded 700 | 22 → 32 | 1.18 | In hoa (chưa đối chiếu) |
| Heading/H3 | `type-h3` | Chakra Petch 600 | 24 | 1.25 | |
| (số liệu) | `type-stat` | Unbounded 700 | 40 → 64 | 1 | In hoa (chưa đối chiếu) |
| (slogan) | `type-slogan` | Chakra Petch 600 | 18 → 24 | 1.25 | (chưa đối chiếu) |
| Body/L | `type-body-l` | Be Vietnam Pro 400 | 16 → 18 | 1.6 | |
| Body/M | `type-body-m` | Be Vietnam Pro 400 | 16 | 1.55 | |
| Body/S | `type-body-s` | Be Vietnam Pro 400 | 14 | 1.5 | |
| (Label/S) | `type-label-s` | Be Vietnam Pro 500 | 13 | 1.3 | (chưa đối chiếu) |
| Display/M | `type-display-m` | Unbounded 700 | 32 → 56 | 1.08 | In hoa. Tiêu đề trang (Academy, Hồ sơ, Danh bạ) |
| Display/S | `type-display-s` | Unbounded 700 | 30 → 40 | 1.16 | In hoa. Tiêu đề thẻ Event / Hackathon |
| Heading/H4 | `type-h4` | Chakra Petch 600 | 18 | 1.3 | Tên trên thẻ, tiêu đề nhóm form |
| Label/Mono | `type-label` | JetBrains Mono 500 | 13 | 1.2 | `0.08em`, in hoa. Nút size M |
| Micro | `type-micro` | JetBrains Mono 500 | 12 | 1.4 | `0.08em`, in hoa. Nút size S, nhãn nhỏ |
| (Code) | `type-code` | JetBrains Mono 400 | 14 | 1.6 | (chưa đối chiếu) |
| Wordmark | (trong `Logo`) | Chakra Petch 700 | 19 | 1 | `0.04em` |
| Wordmark/Giant | `.wordmark` | Unbounded 900 | 95.6 → 380 | 0.9 | `-0.02em`, in hoa, gradient |

Letter-spacing Figma tính theo % (8 = 8%) → code dùng `em` (`0.08em`).

### 2.6 Glow, blur, gradient

Glow là `box-shadow` (Tailwind `shadow-*`) trừ `--glow-text` là `filter: drop-shadow` (text-shadow sẽ vẽ đè lên chữ tô gradient).

| Figma | CSS variable | Giá trị code | Tailwind / class | Dùng cho |
|---|---|---|---|---|
| Glow/Yellow | `--glow-yellow` | `0 0 24px rgba(249,254,77,.35)` | `shadow-glow-yellow` | Nút chính |
| Glow/Yellow Hover | `--glow-yellow-hover` | `0 0 32px rgba(249,254,77,.5)` | `shadow-glow-yellow-hover` | Hover nút chính (chưa đối chiếu) |
| Glow/Blue/S | `--glow-blue-s` | `0 0 16px rgba(61,85,255,.45)` | `shadow-glow-blue-s` | Hover nút phụ |
| Glow/Blue/M | `--glow-blue-m` | `0 8px 48px rgba(1,29,228,.45), 0 16px 96px rgba(75,63,209,.25)` | `shadow-glow-blue-m` | Khối nổi bật |
| Glow/Text | `--glow-text` | `drop-shadow(0 0 12px rgba(61,85,255,.6))` | `.text-bright` | Chữ display tô gradient |
| Blur/Sheet | `--blur-sheet` | `9px` | `.site-menu` | `backdrop-filter` của menu |
| (modal) | `--shadow-modal` (trong `@theme`) | `0 40px 120px rgba(0,0,0,.6)` | `shadow-modal` | Drawer, dialog |
| Gradient/Halo | `--gradient-halo` | radial xanh → tím → trong suốt | `.halo` | Quầng sáng sau khối |
| Gradient/Halo Soft | `--gradient-halo-soft` | radial xanh nhạt | `.halo.halo-soft` | Quầng sáng nhẹ |
| Gradient/Horizon | `--gradient-horizon` | radial xanh | — | Chân trời cảnh sea |
| Gradient/Horizon Line | `--gradient-horizon-line` | linear ngang, sáng ở giữa | — | Vạch chân trời |
| Gradient/Vignette | `--gradient-vignette` | radial tối dần ra mép | — | Viền tối ảnh/cảnh |
| Gradient/Text Bright | `--gradient-text-bright` | `#fff` → `#c2cbff` dọc | `.text-bright` | Chữ display sáng |
| Gradient/Wordmark | `--gradient-wordmark` | trắng → xanh → trong suốt dọc | `.wordmark` | Wordmark footer |
| (impact) | `--gradient-impact` | đáy xanh/tím trên `--bg` | — | Nền section Số liệu (chưa đối chiếu) |
| (project cover) | `--gradient-project-cover` | chéo 135°: `--blue` → `--violet` → vàng nhạt | `ProjectCover` | Ảnh giữ chỗ khi dự án chưa có ảnh: gradient + chữ cái đầu tên dự án (hoặc icon code) |

Lớp trang trí khác trong `globals.css`: `.dot-grid` (lưới chấm 40px ở hero), `.chapter-title` (chữ chương ghost + bản sáng hiện dần), `.reveal-word` (sứ mệnh), `.wall*` (tường ảnh xoay), `.faq-panel`, `.site-menu`, `.sheet`, `.sheet-left`, `.confirm`, `.confirm-bottom`.

### 2.7 Chỗ lệch giữa Figma và code

Ghi lại, **chưa sửa code**. Xử lý trong task riêng sau khi chủ dự án chọn bên đúng.

| Token | Figma | Code | Ghi chú |
|---|---|---|---|
| Blur/Sheet | background blur radius 18 | `--blur-sheet: 9px` | Code theo quy ước "blur Figma = 2 × blur CSS" ghi trong `globals.css` |
| Glow/Text | radius 24 | `drop-shadow(… 12px …)` | Cùng quy ước chia đôi |
| Glow/Yellow, Glow/Blue/S, Glow/Blue/M | radius 24 / 16 / 48 + 96 | 24px / 16px / 48px + 96px | **Không** chia đôi, trái với quy ước trên. Hai nhóm đang dùng hai cách quy đổi khác nhau; cần chốt một cách |
| Gradient/Halo Violet | có style trong Figma, frame `20:2` có dùng | không có `--gradient-halo-violet` | Code chưa có token tương ứng |
| Spacing | biến `--space-*` | Tailwind dùng thang mặc định, không map `--space-*` | Cùng giá trị (bước 4px), chỉ khác cách gọi |

## 3. Component

Trạng thái lỗi bootstrap phiên dùng lại ô thông báo `AuthGuard` và `Button` secondary hiện có: không hiển thị các thao tác của trang bảo vệ khi hồ sơ chưa tải được; lỗi tạm thời có nút Thử lại, lỗi 403 giữ thông báo quyền truy cập. Không thêm màn hình, token hoặc bố cục điều hướng mới.

Khách trên `social.dsuc.website` / `social.localhost` mở hộp đăng nhập tại chỗ một lần khi dịch vụ sẵn sàng, cùng cách với Admin. Giữ nguyên đường dẫn, query và hash (kể cả callback kết nối kênh); huỷ hộp đăng nhập vẫn có nút Đăng nhập để thử lại. Không đổi bố cục, token hoặc phân quyền Social.

| Component | File | Variant / prop | Trạng thái |
|---|---|---|---|
| `Button`, `ButtonLink`, `buttonClass()` | `components/ui/button.tsx` | `variant`: `primary` (vàng + glow, tối đa một nút/màn), `secondary` (graphite + viền), `ghost`, `danger`; `size`: `m` (`type-label`), `s` (`type-micro`); `icon` | hover, `focus-visible`, `disabled` / `aria-disabled` |
| `Field` | `components/ui/field.tsx` | label, ghi chú, lỗi | focus (viền + ring vàng), `aria-invalid`, ghi chú qua `aria-describedby` |
| `Toggle` | `components/ui/toggle.tsx` | `checked`, nhãn, `ariaLabel` (tên cho trình đọc màn hình khi nhãn hiện chỉ là "true"/"false") | `role=switch` + `aria-checked`, `disabled` |
| `Sheet` | `components/ui/sheet.tsx` | `variant`: `right` (drawer 480px), `left` (menu admin mobile 264px), `confirm` (420px, giữa màn hình; `bottomOnMobile` → bottom sheet `.confirm-bottom` dưới 768, Figma `161:7288`), `responsive` (drawer phải ≥ 768, bottom sheet `.sheet-bottom` < 768; sheet ví cao vừa nội dung nhờ `.wallet-sheet`); `fit` (bottom sheet cao theo nội dung) | `<dialog>` gốc `showModal()`: giữ focus, Esc đóng, bấm nền đóng, trả focus |
| Icon | `components/ui/icons.tsx` | `ExternalLink`, `Menu`, `Close`, `ChevronDown/Right`, `Globe`, `XLogo`, `Shield`, `Users`, `FileText`, `BookOpen`, `Sparkle`, `ArrowLeft`, `Plus`, `Check`, `AlertCircle`, `Pencil`, `Trash`, `Grip`, `Wallet`, `CheckCircle`, `Info`, `Refresh`, `Slides`, `Download`, `Maximize`, `Flag`, `List`, `Unlock`; `size` (mặc định 18) | `aria-hidden` |
| `Logo` | `components/site/logo.tsx` | mark 26px + chữ "DSUC" | link về `/` |
| `StickyHeader` | `components/site/sticky-header.tsx` | hiện sau khi cuộn qua một mốc | |
| `SiteMenu` | `components/site/site-menu.tsx` | full màn hình (mobile) / sheet 420px (≥ 768) | `<dialog>`, khoá cuộn trang |
| `SiteFooter` | `components/site/site-footer.tsx` | slogan, link, wordmark, minh hoạ Đà Nẵng | |
| `ApplyButton` | `components/site/apply-button.tsx` | nút Ứng tuyển → `hire.dsuc.fun` | link ngoài |
| `LoginControl`, `LoginIntent` | `components/site/login-*.tsx` | đăng nhập / tài khoản | chưa đăng nhập, đang tải, đã đăng nhập |
| `LocaleToggle` | `components/site/locale-toggle.tsx` | chuyển đổi song ngữ `VI \| EN` gọn (không dùng màu nhấn vàng để giữ tối đa 1 CTA chính/màn); đặt trên `HeroNav`, `StickyHeader`, `AppHeader`, `HomeHero`, `SiteMenu`, `SystemHeader`, `SiteFooter` | `role="group"`, `aria-pressed`, đồng bộ `localStorage` (`dsuc.locale`) và `document.documentElement.lang` |
| `NotFoundScreen`, `ForbiddenScreen` | `components/system/not-found-screen.tsx`, `forbidden-screen.tsx` | System 404 (`77:78`/`77:121`) và System 403 (`77:2`/`77:49`), dùng chung `SystemHeader` + ảnh biển/halo tĩnh | 403 phản ánh động role đang đăng nhập (`me.role`), hỗ trợ custom `title`/`description`/`codeLine`, song ngữ VI/EN |
| Landing | `components/landing/*` | `Hero`, `HeroNav`/`FooterNav`, `SeaSection`/`SeaStage`/`SeaCanvas` (+ `sea-scene.ts`), `Mission`, `Chapters`, `Activities`/`PhotoWall`, `StatsSection`, `PartnersSection`, `Faq`/`FaqList`, `DaNangClock`, `HomeContentProvider` | mục có điều kiện, reduced motion, fallback WebGL2 |
| Admin | `components/admin/*` | `AdminShell`, `AdminSidebar`, `AdminPageHeader`, `AdminComingSoon`, `AdminCountsProvider` (số chờ duyệt trên sidebar) | sidebar ≥ 1024; dưới 1024 top bar + hàng "Chọn mục" |
| Admin · Khoá học | `components/admin/courses/*` | `CoursesAdmin`, `TrackPanel`, `CourseEditor`, `ChapterEditor`, `StatusBadge` / `TrackBadge` / `KindTag` / `VisibilityTag`, `useDragDrop` (kéo giữa nhiều danh sách, `data-drop`) | đang tải, rỗng, lỗi, lỗi lưu; "Chưa lưu nháp" + cảnh báo khi rời trang; xuất bản liệt kê lý do chưa đạt; 409 `stale_draft` |
| Admin · Soạn bài | `components/admin/lessons/*` | `LessonEditor` (route `/admin/courses/:course/lessons/:lesson` → rewrite `/admin/lesson-edit`), `ReadingEditor` (Markdown + thanh công cụ, Soạn / Chia đôi / Xem trước, chèn ảnh qua `/api/upload` bắt buộc alt, "Khối code" = `files[]`, mục lục tự sinh ## / ###), `VideoEditor` (một ô link YouTube / Vimeo / .mp4 .webm .ogg, player chỉ tải khi bấm Phát, tóm tắt chữ thường, tài liệu kèm kéo ⋮⋮), `SlideEditor` + `SlidePagePanel` + `SlideChecklist` (ảnh từng trang, link PDF, lưới kéo ⋮⋮ / phím mũi tên, alt bắt buộc), `SaveStatus` (Figma `Admin/SaveStatus` 140:455), `useReorder` | đang tải, 404 / bài đã gỡ, loại bài chưa có màn (quiz, test); tự lưu 1,5 s sau lần sửa cuối, Ctrl+S, Lưu nháp; Đang lưu / Đã lưu nháp · giờ / Lưu lỗi + Thử lại / N thay đổi chưa xuất bản (`pending_changes`); banner 409 `stale_draft` chỉ cho cấu trúc khoá + "Tải lại bản nháp"; 422 `invalid_course` `field = lessons.{id}` dẫn tới đúng bài; hộp xác nhận rời trang liệt kê thay đổi; "Xem như học viên" dựng từ bản nháp bằng component học viên. Mobile: tab Soạn / Xem trước / Cài đặt, thanh dưới Lưu nháp + Xuất bản |
| Admin · Câu hỏi và bài test | `components/admin/lessons/questions-panel.tsx`, `test-policy.tsx` | `QuestionsPanel` (Figma 147:5414 / 147:5759: danh sách câu của bài kéo ⋮⋮ / phím mũi tên → `sort_order`, soạn câu Một đáp án / Điền / Bài code, phương án 2–6 kéo đổi thứ tự + đánh dấu một đáp án đúng, nhiều đáp án được chấp nhận cho câu Điền, giải thích, nhãn "Cần vận hành duyệt" cho câu code + chọn bài Playground của bài, "Sao chép từ bài khác" mở sheet tìm + lọc loại), `TestPolicyCard` + `TestSummary` (Figma 148:5679 / 148:5969: điểm đạt 0–100, thời gian, số lượt, chờ giữa lượt, test cuối khoá, số câu mỗi lượt (trống = tất cả, 1–200, không quá số câu), xáo thứ tự câu; xáo phương án là công tắc của từng câu Một đáp án; banner "Đã có N lượt làm" khi `attempt_count` > 0) | mỗi câu lưu riêng ("Lưu câu"), chặn đổi câu khi đang có sửa chưa lưu; xoá có hộp xác nhận (gỡ liên kết exercise trước); 409 `record_in_use` / `content_retained`, 422 `invalid_field` gắn đúng ô; cài đặt test tự lưu cùng màn; quiz có ô lời dẫn; "Xem như học viên" thử câu hỏi, chấm ngay trên trình duyệt bằng đáp án admin |
| Admin · Cấu hình Playground | `components/admin/lessons/exercise-editor.tsx` | `ExerciseEditor`: banner + nhãn "Cần vận hành duyệt", tên bài + gắn câu Bài code (một lần, không đổi được), đề bài; Program Id devnet + "Kiểm tra" (RPC devnet qua `createDevnetChain`, account phải executable; mock mô phỏng) + tên chương trình + IDL JSON (`parseIdl`); file mẫu kéo ⋮⋮ (vai trò Sửa được / Khoá · chỉ đọc / Khoá · test / Đề bài, chọn entry), trình sửa file mẫu dùng `CodeEditor` của Playground; test công khai kéo ⋮⋮; test ẩn nền cảnh báo (`official_tests`, không bao giờ vào `public_config`); gợi ý kéo ⋮⋮; khối "Kiểm tra trước khi xuất bản" theo luật bundle của backend; "Xem như học viên" mở `Playground` học viên (prop `preview`, ẩn Nộp bài) | lưu nháp bằng nút / Ctrl+S (tên, Program Id, JSON phải hợp lệ mới lưu); xuất bản 422 → thông báo cần vận hành duyệt + link về bài; xoá có hộp xác nhận (409 `record_in_use`); cảnh báo rời trang khi chưa lưu; mobile: ghi chú "sửa code mẫu tốt nhất trên máy tính", thanh dưới Lưu nháp + Xuất bản |
| Admin · Người dùng & ban | `components/admin/users/*` | `UsersAdmin`, `RowMenu` (menu "…" cố định theo viewport, không bị khung cuộn của bảng cắt), `RoleDrawer`, `DepartmentDrawer`, `LockConfirm`, `DepartmentsPanel` | tìm (debounce 300 ms), lọc, phân trang; đang tải, rỗng, lỗi; hạ role / cấp hoặc gỡ quyền admin có bước xác nhận; không tự gỡ quyền hay tự khoá |
| Admin · Dữ liệu | `components/admin/data/*` | `DataAdmin`, `RowDrawer` (form sinh từ schema), `Cell`, `EnumTag` | chọn bảng (danh sách ≥ 1024, select dưới); tìm, lọc, chọn nhiều, phân trang cursor; đang tải, rỗng, lỗi schema, lỗi bảng; nút Thêm dòng dính đáy trên mobile |
| `LeadBadge`, `LockedBadge` | `components/ui/badge.tsx` | "Trưởng ban" (Badge/Position biến thể lead, viền xám, không khiên); "Đã khoá" (đỏ) | luôn có chữ |
| Admin · Huy hiệu | `components/admin/badges/*` | `BadgesAdmin` (lọc + tìm + thẻ, menu "…" dùng `RowMenu`), `BadgeEditPage` / `BadgeCreatePage` (`BadgeEditor`: icon, tên, mô tả, Cách nhận Tự động/Thủ công, điều kiện AND, công tắc, xem trước), `AwardDrawer` (tab Trao / Thu hồi, combobox tìm người nhận + chip, chọn huy hiệu, ghi chú/lý do bắt buộc, cảnh báo khi thu hồi), `AwardHistory` (bảng ≥ 768 / thẻ < 768, lọc trong URL, Tải thêm, Xuất CSV), `BadgeMedallion` (icon tròn theo tông: blue/purple/gold dùng `--card-*`, teal `--badge-teal(-end)`, graphite), `BadgeModeTag` | đang tải, rỗng, rỗng do lọc, lỗi, lỗi lưu; xoá có hộp xác nhận, khoá khi đã có người nhận (chỉ ẩn); mobile: thanh Xoá/Lưu cố định đáy |
| Admin · Duyệt role | `components/admin/roles/*` | `RoleRequestsAdmin`, `RequestCard`, `ApproveDrawer` | tab Chờ duyệt / Đã duyệt / Đã từ chối; đang tải, rỗng, lỗi, tải thêm; từ chối có hộp xác nhận + lý do; cấp position admin phải bấm xác nhận lần hai |
| Admin · Nội dung | `components/admin/content/*` | `HomeContentAdmin`, `ContentPanel`, `StatDrawer`, `PartnerDrawer`, `DrawerFrame` | loading (skeleton `aria-busy`), rỗng, lỗi, lỗi lưu; kéo thả + bàn phím đổi thứ tự |
| Guard | `components/auth/auth-guard.tsx`, `admin-guard.tsx` | | chờ phiên, chuyển hướng / 403 |
| `MemberCard` | `components/members/member-card.tsx` | loại thẻ theo role/position (bảng màu ở 2.1); `fluid` (rộng theo lưới); `tabbable` | cả thẻ là link; không hiện "khoá"; các thẻ trong một hàng cùng chiều cao |
| `MemberRow` | `components/members/member-row.tsx` | hàng gọn của danh bạ trên mobile | link tới hồ sơ |
| `CourseCard` | `components/academy/course-card.tsx` | chưa học / đang học / hoàn thành | thanh tiến độ, nút theo trạng thái |
| `ProgressBar` | `components/ui/progress-bar.tsx` | `showMeta` | `role="progressbar"`, 100% chuyển xanh |
| `RoleBadge`, `PositionBadge` | `components/ui/badge.tsx` | community / member / mentor; position có khiên | luôn có chữ |
| `Avatar` | `components/ui/avatar.tsx` | 32 / 48 / 96 | ảnh hoặc 2 chữ cái đầu bỏ dấu |
| `UserChip` | `components/site/user-chip.tsx` | `active` (viền vàng), `showRole` | menu Hồ sơ / Admin (chỉ admin) / Đăng xuất; Esc và bấm ra ngoài để đóng |
| `AppHeader` | `components/site/app-header.tsx` | nav mono · logo · chip; dưới 1024 nav vào menu | trang đã đăng nhập |
| `FilterChip`, `Tag` | `components/ui/chip.tsx` | chip lọc (`aria-pressed`), tag không bấm được | |
| `TextareaField`, `SelectField` | `components/ui/textarea-field.tsx`, `select-field.tsx` | cùng nhãn/viền/lỗi với `Field` | |
| `Toast` | `components/ui/toast.tsx` | | `role="status"`, tự ẩn |
| `ProjectCard`, `ProjectCover` | `components/members/project-card.tsx`, `project-cover.tsx` | ảnh hoặc ảnh giữ chỗ (`--gradient-project-cover`) | link mã nguồn/demo mở tab mới |
| `TrackCard` | `components/academy/track-card.tsx` | số khoá, tên lộ trình, mô tả, tiến độ, số thứ tự "ma" ở góc | nút bật/tắt lọc theo lộ trình (`aria-pressed`, chọn = viền `--blue-hover` + `Glow/Blue/S`) |
| `ChapterList` | `components/academy/chapter-list.tsx` | một thẻ mỗi chương; nhãn chương: đã đạt bài test (xanh), đang học (vàng), lý do khoá (mờ) | hàng bài: đã học (check xanh), bài tiếp theo (play vàng + nền `--surface-hover`, `aria-current="step"`), chưa học (icon theo loại), khoá (ổ khoá, không bấm được) |
| Học bài | `components/academy/lesson/*` | `LessonView` (khung trang, thanh điều hướng, đánh dấu đã học), `CourseOutline`, `VideoLesson`, `SlideLesson`, `ReadingLesson` + `ReadingToc`, `CodePanel`, `LessonQuestions` | loading, 404, 403 "Bài này chưa mở", lỗi + Thử lại; phím ← → và F ở slide (bỏ qua khi đang gõ); panel code: tab file, Copy, số dòng, tô dòng; câu hỏi: đúng (xanh) / sai (đỏ) + giải thích, Làm lại |
| Bài test | `components/academy/test/*` | `TestView` (bắt đầu → đang làm → kết quả), `TestIntro`, `TestRunner` (toàn màn hình, lưới câu: xanh = đã làm, vàng = đang xem, cam = đánh dấu), `TestResultView` | đồng hồ (đỏ khi còn dưới 5 phút), tự lưu, xác nhận nộp, hết giờ tự nộp, hết lượt, chờ lượt tiếp |
| `ProjectsEditor`, `ProjectDrawer` | `components/profile/projects-editor.tsx`, `project-drawer.tsx` | drawer phải ≥ 768, bottom sheet < 768 (`Sheet variant="responsive"`, `.sheet-bottom`) | kéo thả + bàn phím đổi thứ tự; chân drawer dính đáy, form cuộn bên trong; xoá có hỏi lại |
| Ví | `components/wallet/*` (`WalletProvider`, `WalletDrawer`, `WalletOverview`, `WithdrawFlow`, `WalletMenuEntry`), dòng gọn `components/profile/wallet-line.tsx` | tổng quan, ví rỗng + Nạp, Rút 4 bước, đang gửi, thành công, thất bại | loading skeleton `aria-busy`, lỗi + Thử lại, lịch sử rỗng; nút chính vàng duy nhất mỗi màn |
| Xác minh chứng chỉ | `components/verify/verify-view.tsx` (`VerifyView`) | hợp lệ (thẻ chứng chỉ viền vàng + `Glow/Yellow`, Sao chép liên kết, Xem khoá học), không hợp lệ (sai mã / không tìm thấy / bị thu hồi: ô nhập lại mã, kiểm định dạng trước khi gọi), đang tải, lỗi + Thử lại | header rút gọn chỉ logo giữa hai vạch; halo `Gradient/Halo` (hợp lệ) / `Halo Soft` (không hợp lệ) |
| Playground | `components/academy/playground/*`: `PlaygroundView` (tải bài, loading/404/403/lỗi), `CodeEditor` (CodeMirror 6, màu `--code-*`, một state mỗi file), `playground-parts.tsx` (`FileTree`, `EditorTabs`, `ReadonlyBanner`, `Terminal`, `TestList`, `TestPanel`, `TxPanel`, `TestProgress`, `Hints`, `WalletCard`, `SubmitBlock`, `DevnetChip`, `ConfirmDialog`), state ở `use-playground.ts` | Desktop ≥ 1024: thanh trên (Chạy, Test, chip DEVNET, ví playground + Airdrop), cột file 200/220px · editor nhiều tab + panel dưới (Terminal / Test / Giao dịch) · panel bài tập 300/340px. Dưới 1024: banner "dùng tốt nhất trên máy tính", tab Đề bài / Code / Kết quả, thanh dưới "Chạy test" | Test: xanh = đạt, đỏ = chưa đạt + lỗi, chấm = chưa chạy, spinner = đang chạy; nút Test là nút vàng, chuyển sang "Nộp bài" khi đủ test; "Nộp bài" tắt khi chưa đủ test hoặc code đổi sau lần test cuối; file sửa có chấm vàng; `lib.rs` có ổ khoá + banner "Chương trình đã deploy sẵn trên devnet · Program Id"; Khôi phục file mẫu và Tạo ví mới có hỏi lại |
| DSUC Social | `components/social/*`: `SocialGuard` + `SocialForbiddenScreen` (`80:5504`), `SocialShell` + `SocialSidebar` (`70:94`), `SocialStatusBadge` (`70:59`), `SocialChannelChip` (`70:90`), `SocialPageHeader`, `SocialOverviewSkeleton` (`80:4905`), `SocialErrorState` (`80:5265`), `SocialApiUnavailableState`, các màn `overview-screen`, `plans-list-screen`, `plan-detail-screen`, `calendar-screen`, `posts-list-screen`, `post-detail-screen`, `submit-screen`, `approvals-screen`, `agents-screen`, `channels-screen` | Dựng hoàn toàn trên token sẵn có (không sửa `globals.css` / component cũ); màu điểm kênh lấy đúng Primitives Figma (`Facebook` `#3d55ff`, `X` `#e9ecfa`, `Instagram` `#cdb4ff`, `TikTok` `#14f1d9`, `LinkedIn` `#424fc9`, `Threads` `#ffb547`); sidebar 264px từ ≥ 1024, dưới 1024 top bar + drawer trái + CTA dính đáy trên mobile | Đủ loading / rỗng / lỗi / chưa sẵn sàng API thật (404); phân quyền theo `98:2254` (`president`/`vice_president`/`media_lead` duyệt, Media member & `corelead` xem + nộp + soạn, còn lại 403); kéo thả + phím bàn phím đổi giờ lịch tuần (`74:3205`); phím tắt `A`/`R`/`J`/`K` ở Duyệt |

Component mới dùng chung đặt ở `components/ui/`; component của một khu đặt theo khu (`site/`, `landing/`, `admin/`…). Tạo component trong Figma (`1:3`) trước khi code.

## 4. Quy tắc UI

- **Dark only.** Nền `--bg`, không có theme sáng.
- **Glow chỉ để trang trí.** Không đặt halo/glow ngay sau chữ nhỏ (Body, Label, Micro); chỉ sau chữ display hoặc khối lớn. Lớp trang trí có `pointer-events: none` và `aria-hidden`.
- **Tương phản WCAG AA**: chữ thường ≥ 4.5:1, chữ lớn ≥ 3:1. Chữ mờ cần đọc (placeholder, số dòng code, nhãn phụ) dùng `--dim` (6,0–6,4:1 trên `--bg`, `--surface`, `--code-bg`). `--text-disabled` chỉ cho control bị vô hiệu (miễn theo WCAG 1.4.3). `--ghost` chỉ cho trang trí/viền và trạng thái "chưa sáng" của hiệu ứng cuộn (chữ chương, chữ sứ mệnh), không cho chữ cần đọc.
- **Mobile-first**: viết style cho 390 trước, thêm `md:` / `lg:` sau. Không cuộn ngang trang; bảng admin cuộn ngang trong khung riêng.
- **Focus ring**: `:focus-visible` toàn cục `outline: 2px solid var(--yellow)`, offset 2px. Input dùng viền vàng + ring kép. Không xoá outline mà không thay bằng ring khác.
- **Skip link** "Bỏ qua tới nội dung" (`components/site/skip-link.tsx`, class `.skip-link`): điểm dừng Tab đầu tiên của mọi trang, ẩn ngoài màn hình tới khi được focus bằng bàn phím (nền `--yellow`, chữ `--on-accent`, góc trên trái); Enter chuyển focus vào `<main>` đầu tiên. Mỗi trang có đúng một `<main>`.
- **Landmark**: hai `nav` cùng loại trên một trang phải có `aria-label` khác nhau (nav footer là "Điều hướng cuối trang"). Danh sách tab chỉ chứa phần tử `role="tab"`; tab file đang mở trong Playground là danh sách nút (`aria-current`) vì mỗi tab có nút đóng riêng.
- **`prefers-reduced-motion: reduce`**: tắt smooth scroll và scroll-reveal (sứ mệnh hiện trắng hết, chương sáng sẵn), tắt chuyển động accordion, dừng tường ảnh và skeleton nhấp nháy (`animate-pulse`); cảnh sea dùng ảnh tĩnh và không tải chunk `three`. Không reduced motion: chunk `three` chỉ tải sau khi trang `load` xong và trình duyệt rảnh.
- **Không có WebGL2**: cảnh sea giữ ảnh tĩnh (luôn nằm dưới canvas). Canvas dừng render khi ra khỏi màn hình hoặc tab ẩn, giải phóng WebGL khi unmount.
- **Loading / rỗng / lỗi**: mọi màn đọc dữ liệu có đủ ba trạng thái. Loading dùng skeleton `aria-busy`; rỗng có tiêu đề + hướng dẫn; lỗi có thông báo và cách thử lại.
- **Link ngoài** (Ứng tuyển, Luma, superteam.fun/earn, mạng xã hội, link đối tác) mở tab mới với `target="_blank" rel="noopener noreferrer"`: dùng `EXTERNAL_LINK_PROPS` trong `lib/links.ts`, URL qua `safeExternalUrl()`.
- **Mục có điều kiện**: Số liệu và Đối tác chỉ hiện khi có ít nhất một dòng đang bật. Không có dữ liệu hoặc API lỗi thì ẩn cả section **và** link tương ứng ở nav và footer ("Tác động", "Đối tác"). Không hiện số liệu bịa.
- **Dialog**: dùng `<dialog>` gốc qua `Sheet` hoặc như `SiteMenu`; không thêm thư viện modal.
- **Chữ tiếng Việt**: font display có dấu; chữ in hoa có dấu cần chừa chỗ trên (xem `.chapter-title`).
- **Nút chính** (vàng): tối đa một nút trên một màn.

## 5. Route ↔ node Figma ↔ trạng thái

| Route / màn | Node Figma | Trạng thái |
|---|---|---|
| `/` (khách) — desktop / mobile | `20:2` / `23:108` | Đã code |
| Section Số liệu / Đối tác trên `/` | `24:436` / `24:439` | Đã code (ẩn khi không có dữ liệu) |
| `/admin/content` | `27:746`, `27:69`, `27:928`, `27:365`, `27:630`; ô tải logo `122:4649` trong drawer `27:578` | Đã code (API mock) |
| `/` HOME đã đăng nhập — desktop / mobile | `45:2` / `45:1395` | Đã code (API mock). Khối Member nổi bật (`45:930` / `45:1740`) chỉ có tiêu đề trước hàng thẻ; bỏ mô tả phụ theo yêu cầu chủ dự án ngày 27/11/2026 Dùng chung Số liệu (`191:10105` / `191:10203`) sau cảnh sea và Đối tác (`191:10178` / `191:10276`) sau Event/Hackathon; link Tác động/Đối tác ở nav chỉ hiện khi phần tương ứng có dữ liệu. |
| `/profile` — desktop / mobile | `49:914` / `49:1158` | Đã code (API mock; dòng Ví gọn mở drawer ví) |
| `/profile/edit` — desktop / mobile; drawer Dự án / sheet mobile; Dự án rỗng | `51:1119` / `51:1280`; `80:2912` / `80:2986`; `80:3055` / `80:3071` | Đã code (API mock) |
| `/members` — desktop / mobile; rỗng; đang tải | `53:1274` / `53:1583`; `53:1726`; `53:1804` | Đã code (API mock) |
| `/members/<handle>` — desktop / mobile | `55:1717` / `55:1915` | Đã code (API mock; trang tĩnh `member-view` qua rewrite) |
| Ví (drawer/sheet, mở từ Profile và menu người dùng) | `79:3868`, `79:3976`, `79:4086`, `79:4606` → `80:2427`, `80:2467`, `80:2678`, `80:2874`, dòng gọn `78:3273` | Đã code (mock + mainnet) |
| `/academy` — desktop / mobile | `57:2` / `57:309` | Đã code (API mock) |
| `/academy/<slug>` — desktop / mobile | `57:469` / `57:666` | Đã code (API mock; trang tĩnh `course-view` qua rewrite) |
| `/academy/<slug>/<bài>` video — desktop / mobile | `65:557` / `65:728` | Đã code (API mock) |
| `/academy/<slug>/<bài>` đọc dài (split view) — desktop / mobile | `83:1328` / `83:1521` | Đã code (API mock; câu hỏi full width dưới vùng split, theo bố cục đã chốt) |
| `/academy/<slug>/<bài>` slide — desktop / mobile | `83:1076` / `83:1227` | Đã code (API mock) |
| `/academy/<slug>/test/<id>` bắt đầu — desktop / mobile | `84:3538` / `84:3611` | Đã code (API mock) |
| Bài test đang làm — desktop / mobile / sheet danh sách câu | `84:3672` / `84:3798` / `84:3866` | Đã code (API mock) |
| Bài test xác nhận nộp — desktop / mobile | `84:4008` / `84:4162` | Đã code (API mock) |
| Bài test kết quả đạt / chưa đạt — desktop / mobile | `84:4258` / `84:4446`, `84:4350` / `84:4524` | Đã code (API mock) |
| `/playground?exercise=<id>` — desktop / mobile | `94:1618` / `94:1846` | Đã code (API mock + devnet giả lập). Figma còn Build/Deploy: code theo quyết định mới (client TS + test, chương trình deploy sẵn, ví playground riêng), Figma cần cập nhật |
| `/verify/<mã>` hợp lệ — desktop / mobile; không hợp lệ (sai mã, bị thu hồi) — desktop / mobile | `95:124` / `95:864`; `95:1100` / `95:1828` | Đã code (API mock). Chứng chỉ bị thu hồi dùng frame không hợp lệ, nhãn "Chứng chỉ đã bị thu hồi" + ngày thu hồi |
| `/admin/roles` — desktop danh sách / drawer Duyệt yêu cầu / mobile | `74:1032` / `73:665` / `73:896` | Đã code (API mock). Tab Đã duyệt / Đã từ chối và hộp xác nhận Từ chối chưa có frame: dùng lại thẻ yêu cầu (không nút, thêm dòng "Đã duyệt bởi …") và `.confirm` |
| `/admin/users` — desktop (menu thao tác) / mobile | `73:1016` / `73:1323` | Đã code (API mock). Thêm chip lọc "Đã khoá" (ô tìm 220px để 6 chip vừa một hàng ở 1440). Chưa có frame: drawer Đổi role / position, Chuyển ban, Sửa / Thêm ban, hộp xác nhận khoá (dùng lại drawer + `.confirm`). Dưới 1280 panel "Ban" xuống dưới bảng (lưới 2 cột từ 640) |
| `/admin/users` — chọn thành viên nổi bật desktop / mobile | `181:7292` / `181:7460` | Chip "Nổi bật" (`183:7475`, 71×23, JetBrains Mono Medium 12, `fg`/`bg-raised`/`line`) cạnh tên. Menu "Thêm vào nổi bật" / "Gỡ khỏi nổi bật" (`184:7494`); chưa đủ điều kiện thì tắt Thêm và hiện lý do bên dưới (`184:7510`). "Đang lưu…" (`184:7526`) và `aria-busy` trên hàng; chỉ đổi chip sau phản hồi thành công. Lỗi tại chỗ + Thử lại. Menu tự đặt phía trên nếu thiếu chỗ dưới và cuộn trong màn nhỏ. Homepage vẫn đọc danh sách tuyển chọn `/members/featured` |
| `/admin/users` — sửa handle desktop / mobile; menu; trạng thái | `192:7558` / `192:7753`; `192:7855`; `193:7738` | Đã nối Backend #225: menu Sửa handle mở drawer với giá trị hiện tại, handle trống bắt buộc nhập. Chỉ gửi handle canonical không null; lỗi định dạng/trùng ở field, đang lưu khoá input/nút/đóng drawer, lỗi mạng giữ giá trị và Thử lại. Chỉ cập nhật hàng/link hồ sơ/điều kiện nổi bật sau response xác nhận. Không tự chọn nổi bật |
| `/admin/users` — chọn nhiều desktop / mobile; drawer; trạng thái | `196:7768` / `196:7936`; `197:8007` / `197:8183`; `201:8296` | Checkbox từng người và Chọn trang này (tối đa 20), header chọn một phần `199:8306`; đổi tìm kiếm/bộ lọc/trang bỏ lựa chọn. Toolbar chỉ thao tác những người đang hiển thị. Drawer đóng băng danh sách đã chọn, thân cuộn độc lập với chân nút trên mobile. Đủ đổi role/position, chuyển ban, từng handle riêng, thêm/gỡ nổi bật, khoá/mở khoá; không xoá tài khoản. Chọn ban ban đầu trung tính, phải chọn rõ ban đích hoặc Gỡ khỏi ban. Xem trước người áp dụng/bỏ qua và cảnh báo; đổi quyền Admin cần xác nhận riêng bằng checkbox. Media lead chỉ một người đủ điều kiện. Đang lưu chặn đóng/gửi lặp, gọi tuần tự; kết quả một phần giữ người thành công và chỉ thử lại lỗi/chưa thực hiện có kết quả xác định. Timeout/mất kết nối/phản hồi sai hoặc đổi phiên là Chưa xác nhận, yêu cầu tải lại, không gửi lại mù. Mỗi người được lưu riêng theo API hiện có, không hứa cập nhật cả nhóm nguyên khối |
| `/admin/data` — desktop / drawer Sửa dòng / mobile | `74:1169` / `74:1493` / `74:1900` | Đã code (API mock theo `contracts/openapi.yaml`). Chưa có frame: khung lọc (chọn cột + giá trị, mở dưới thanh công cụ), nút "Xoá N dòng" khi chọn nhiều, hộp xác nhận xoá, drawer Thêm dòng (dùng lại drawer Sửa dòng) |
| `/admin/badges` — desktop / mobile | `116:3688` / `116:3928` | Đã code (API mock). Mobile không có menu "…": ẩn/xoá trong trang sửa. Menu "…" desktop thêm Trao huy hiệu / Thu hồi (mở drawer với huy hiệu đó) |
| Drawer Trao / Thu hồi — desktop / sheet mobile | `117:4183`, `117:4382` / `117:4584` | Đã code (API mock). Thu hồi: ô tìm chỉ lọc người đang có huy hiệu đã chọn; chọn huy hiệu khác thì bỏ người đã chọn. Trao: người đã có hiện nhãn "Đã có" và không chọn được |
| `/admin/badges/history?type=&badge=&range=` — desktop / mobile | `117:4683` / `117:4880` | Đã code (API mock), chỉ đọc. Lọc khoảng thời gian thêm "12 tháng qua", "Mọi lúc"; "Tải thêm" theo cursor. Xuất CSV ở trình duyệt: tải hết các trang (tối đa 5 000 dòng), BOM UTF-8, CRLF, escape RFC 4180, ô bắt đầu bằng = + - @ (hoặc tab/CR) thêm tiền tố `'` |
| `/admin/badges/edit?id=` — Sửa · Tự động, desktop / mobile | `116:4023` / `116:4350` | Đã code (API mock). Nhãn upload đổi "SVG hoặc PNG" → "PNG/WebP vuông ≥ 256px" (`/api/upload` chỉ nhận JPG/PNG/WebP theo magic byte; SVG có thể chứa script). Thêm hàng chọn icon có sẵn (khi chưa tải ảnh) và chọn khoá cho điều kiện "đạt test cuối khoá ≥ x%". Xem trước chỉ hiện từ 1280 |
| `/admin/badges/new` — Tạo · Thủ công | `116:4210` | Đã code (API mock); mặc định Thủ công, đổi được sang Tự động |
| `/admin/data` — desktop / drawer Sửa dòng / mobile | `74:1169` / `74:1493` / `74:1900` | Đã thiết kế, chưa code (giữ chỗ "Sắp có") |
| `/admin/audit?actor=&table=&kind=&range=` — desktop / mobile | `74:2001` / `74:2200` | Đã code (mock + API thật `GET /admin/audit-log`), chỉ đọc. Lọc Người làm / Bảng / Thời gian / chip loại chạy phía client trên các trang đã tải (openapi chỉ có `cursor`, `limit`); "Tải thêm" theo cursor. Bấm dòng mở diff trước/sau ngay dưới dòng như frame (cả mobile): text thuần, mỗi giá trị cắt 240 ký tự, quá 12 dòng có "Hiện tất cả". Actor null hiện "Hệ thống" (icon thay avatar); người không có trong danh sách `/admin/users` hiện "Người dùng <id rút gọn>". Bản ghi lấy từ snapshot (`slug`, `display_name`, `name`, `title`…) hoặc `#record_id`. Chưa có frame, dùng lại mẫu của Lịch sử huy hiệu: loading (skeleton), rỗng, lỗi + Thử lại, cảnh báo xuất CSV. Lệch frame: hàng cao 72px (frame 128px do khung đệm), cột loại cố định 120px; mobile thêm ba ô chọn dưới hàng chip (frame chỉ có chip), không có nút Xuất CSV trên mobile như frame. Xuất CSV: tải hết các trang (tối đa 5 000 dòng), lọc như màn, có cột Trước/Sau JSON |
| `/admin/courses` — danh sách khoá + track desktop / mobile | `98:3862` / `98:4120` | Đã code (API mock). Thêm dòng "N thay đổi chưa xuất bản" dưới tên khoá, menu "…" (Sửa / Ẩn khoá / Xoá) dùng `RowMenu`. "Quản lý track" cuộn tới khối Track (kéo ô track, phím mũi tên; bút chì mở drawer Sửa / Xoá track; "Thêm track"). Chưa có frame: drawer Tạo khoá học, drawer track, hộp xác nhận (dùng lại drawer + `.confirm`) |
| `/admin/courses/:id` — sửa khoá desktop / mobile | `98:4196` / `98:4575` | Đã code (API mock), route qua rewrite → `/admin/course-edit`. Kéo ⋮⋮ (hoặc phím mũi tên trên nút kéo) đổi thứ tự chương, bài trong và giữa các chương; vạch vàng chỉ chỗ thả. Đổi tên chương/bài tại chỗ (menu "…"). Mobile: tab Nội dung / Thông tin / Cài đặt, thanh dưới Lưu nháp + Xuất bản; công tắc hiện bài chỉ có trên desktop, mobile dùng menu "…". "Xem như học viên" / "Xem trước" làm ở PR Playground (F11 PR 4) |
| Admin · Sửa bài Đọc — desktop / mobile | `142:4654` / `142:5019` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Tiêu đề, thời lượng; trình soạn Markdown: thanh công cụ (H2, H3, đậm, nghiêng, link, danh sách, Khối code, Chèn ảnh), chế độ Soạn / Chia đôi / Xem trước (mobile: tab Soạn / Xem trước / Cài đặt); chèn ảnh PNG/JPG/WebP ≤ 2 MB, không nhận SVG (thanh tải + lỗi tại chỗ), bắt buộc alt; danh sách "Khối code" (tên file, ngôn ngữ, tô dòng, kéo ⋮⋮) cho panel code; mục lục tự sinh từ `##`/`###`. Không có công tắc split view (bố cục theo breakpoint) |
| Admin · Sửa bài Video — desktop / mobile | `145:4873` / `145:5119` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Nguồn: YouTube/Vimeo (nhúng `youtube-nocookie`) hoặc **link** file `.mp4/.webm/.ogg` (không tải lên); link khác báo lỗi; xem trước player chỉ tải khi bấm Phát; ảnh bìa (lấy từ YouTube hoặc tải PNG/JPG/WebP ≤ 2 MB); tóm tắt Markdown; tài liệu kèm (PDF/GitHub/Link, kéo ⋮⋮); thời lượng nhập tay |
| Admin · Sửa bài Slide — desktop / mobile | `146:5074` / `146:5462` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Tải ảnh từng trang (PNG/JPG/WebP ≤ 2 MB, không SVG) + ô **Link PDF** (URL, không tải file); lưới trang kéo ⋮⋮ (phím ↑↓ trên nút kéo; nút Lên/Xuống ở panel trang), vạch vàng chỉ chỗ thả; alt bắt buộc từng trang, thiếu alt có cảnh báo; khối kiểm tra trước khi xuất bản. Không nhúng Google Slides/Canva |
| Admin · Câu hỏi trong bài — desktop / mobile | `155:6350` / `155:6713` | Đã duyệt (chủ dự án 22/11), đã code (#165); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Câu thuộc riêng từng bài (kéo ⋮⋮ đổi thứ tự, Tạo câu mới); panel **Sao chép từ bài khác** (tìm, lọc loại, Sao chép → tạo bản sao, sửa không đổi câu gốc). Loại: **Một đáp án · Điền · Bài code**; ghi chú "Chọn nhiều đáp án: làm sau (issue #162)". Một đáp án: 2–6 phương án, đúng 1 đáp án, giải thích; Điền: 1–20 khoá trả lời, so khớp bỏ khoảng trắng thừa và hoa/thường; Bài code: chọn bài Playground, nhãn "Cần vận hành duyệt". "Xáo thứ tự phương án" là công tắc của câu (`shuffle_options`). Đáp án chỉ hiện ở Admin. Mobile: tab Của bài / Soạn câu / Sao chép |
| Admin · Sửa bài test cuối chương — desktop / mobile | `156:6364` / `156:6657` | Đã duyệt (chủ dự án 22/11), đã code (#165); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Câu của bài test (sao chép từ bài khác hoặc tạo mới, kéo ⋮⋮); điểm đạt 0–100 %, thời gian, số lượt, chờ giữa lượt, test cuối khoá; số câu mỗi lượt, xáo câu và cảnh báo "Đã có N lượt làm" đã bật (#170); xáo phương án nằm ở từng câu; không có công tắc tự nộp (server luôn tự nộp khi hết giờ); lỗi nhập (mobile) |
| Admin · Cấu hình Playground — desktop / mobile | `149:5901` / `149:6274` | Đã duyệt (chủ dự án 22/11), đã code (`fe/admin-lesson-playground`); route `/admin/courses/:course/lessons/:lesson/exercises/:exercise|new` → rewrite `/admin/exercise-edit`. Lệch frame: test ẩn là danh sách riêng (tên + dữ liệu JSON cho máy chấm), số test ẩn phải bằng số test công khai (luật backend). Banner + nhãn **Cần vận hành duyệt** (chưa duyệt → Xuất bản báo 422 `invalid_course` trỏ tới bài); Program Id devnet (kiểm tra + IDL), file mẫu nhiều tab (sửa được / khoá chỉ đọc / đề bài, chọn entry), trình sửa file mẫu, test công khai và test ẩn (chỉ Admin, server chạy khi nộp), gợi ý kéo ⋮⋮; tab **Code mẫu / Lời giải** trên trình sửa file sửa được (`solution_files`, chỉ admin) + thẻ "Lời giải mẫu" với nút **Chạy test với lời giải mẫu** (Playground xem trước, tự chạy test trên devnet); nút "Xem như học viên" ở header |
| Admin · Soạn bài · Trạng thái lưu và rời trang — desktop / mobile | `150:6201` / `150:6387` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô của #162 đã bật theo backend #170 (`fe/admin-authoring-options`), trừ chọn nhiều đáp án. Component `Admin/SaveStatus` (`140:455`, page Components): Đang lưu / Đã lưu nháp · giờ / Lỗi + Thử lại / N thay đổi chưa xuất bản (cạnh tiêu đề mọi màn soạn bài, `aria-live="polite"`); banner 409 `stale_draft` **chỉ khi lưu cấu trúc khoá**; toast lỗi/thành công; hộp xác nhận rời trang (mobile: sheet) liệt kê thay đổi chưa lưu |
| `admin.dsuc.website/oauth/authorize` — Cho phép agent, desktop / mobile | `160:6347` / `160:6517` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Trang riêng (không sidebar), thẻ giữa màn: tên client + nơi chuyển về, tài khoản đang dùng (Đổi tài khoản), quyền xin duy nhất "Soạn, sửa và xuất bản khoá học Academy" và danh sách KHÔNG được (người dùng/role/ban, huy hiệu/nội dung/dữ liệu, ví); ghi chú Audit log + thu hồi; nút Từ chối · Cho phép (vàng). Mobile: Cho phép trên, Từ chối dưới, full width |
| Cho phép agent · trạng thái — desktop / mobile | `160:6423` / `160:6591` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Chưa đăng nhập (nút Privy Google / X / GitHub), không phải admin (giải thích, đã báo từ chối về client; Đổi tài khoản / Về trang chủ), yêu cầu hết hạn hoặc không hợp lệ (Về Admin), đang chuyển về ứng dụng (nút mở lại) |
| `/agents` (admin host) — Kết nối agent, desktop | `161:6474` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Mục mới "Kết nối agent" trong sidebar (sau Audit log; frame dùng bản sidebar tách riêng, component `Admin/Sidebar` cập nhật khi duyệt). Ô URL MCP + Sao chép; bảng client: Client (tên + nguồn), Người cấp, Ngày cấp, Lần dùng cuối, chip quyền "Khoá học", nút Thu hồi |
| Kết nối agent · rỗng, đang tải, lỗi — desktop | `161:6716` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Rỗng: `EmptyState` + 3 bước (sao chép URL MCP, thêm vào agent, đăng nhập và Cho phép); đang tải: `Skeleton` Row; lỗi: `ErrorState` + Thử lại |
| Kết nối agent · xác nhận thu hồi — desktop | `161:6925` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Hộp xác nhận (client, người cấp, ngày cấp; mất quyền ngay, thay đổi cũ giữ nguyên) · Huỷ / Thu hồi (đỏ) |
| Kết nối agent — mobile; rỗng + sheet thu hồi | `161:7173` / `161:7288` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Thẻ mỗi client (người cấp, ngày cấp, dùng cuối, Thu hồi full width); rỗng + sheet xác nhận thu hồi |
| `/audit` — dòng do agent làm, desktop / mobile | `161:7411` / `161:7623` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11), chờ hợp đồng Backend #166 rồi code. Bản sao của Audit log (`74:2001` / `74:2200` giữ nguyên): chip "Agent · tên client" dưới tên người cấp (desktop) hoặc cạnh tên (mobile); thêm chip lọc "Do agent" |
| Admin · Sửa bài Đọc — desktop / mobile | `142:4654` / `142:5019` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Tiêu đề, thời lượng; trình soạn Markdown: thanh công cụ (H2, H3, đậm, nghiêng, link, danh sách, Khối code, Chèn ảnh), chế độ Soạn / Chia đôi / Xem trước (mobile: tab Soạn / Xem trước / Cài đặt); chèn ảnh PNG/JPG/WebP ≤ 2 MB, không nhận SVG (thanh tải + lỗi tại chỗ), bắt buộc alt; danh sách "Khối code" (tên file, ngôn ngữ, tô dòng, kéo ⋮⋮) cho panel code; mục lục tự sinh từ `##`/`###`. Không có công tắc split view (bố cục theo breakpoint) |
| Admin · Sửa bài Video — desktop / mobile | `145:4873` / `145:5119` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Nguồn: YouTube/Vimeo (nhúng `youtube-nocookie`) hoặc **link** file `.mp4/.webm/.ogg` (không tải lên); link khác báo lỗi; xem trước player chỉ tải khi bấm Phát; ảnh bìa (lấy từ YouTube hoặc tải PNG/JPG/WebP ≤ 2 MB); tóm tắt Markdown; tài liệu kèm (PDF/GitHub/Link, kéo ⋮⋮); thời lượng nhập tay |
| Admin · Sửa bài Slide — desktop / mobile | `146:5074` / `146:5462` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Tải ảnh từng trang (PNG/JPG/WebP ≤ 2 MB, không SVG) + ô **Link PDF** (URL, không tải file); lưới trang kéo ⋮⋮ (phím ↑↓ trên nút kéo; nút Lên/Xuống ở panel trang), vạch vàng chỉ chỗ thả; alt bắt buộc từng trang, thiếu alt có cảnh báo; khối kiểm tra trước khi xuất bản. Không nhúng Google Slides/Canva |
| Admin · Câu hỏi trong bài — desktop / mobile | `155:6350` / `155:6713` | Đã duyệt (chủ dự án 22/11), đã code (#165); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Câu thuộc riêng từng bài (kéo ⋮⋮ đổi thứ tự, Tạo câu mới); panel **Sao chép từ bài khác** (tìm, lọc loại, Sao chép → tạo bản sao, sửa không đổi câu gốc). Loại: **Một đáp án · Điền · Bài code**; ghi chú "Chọn nhiều đáp án: làm sau (issue #162)". Một đáp án: 2–6 phương án, đúng 1 đáp án, giải thích; Điền: 1–20 khoá trả lời, so khớp bỏ khoảng trắng thừa và hoa/thường; Bài code: chọn bài Playground, nhãn "Cần vận hành duyệt". "Xáo phương án" có nhãn "Chờ Backend #162". Đáp án chỉ hiện ở Admin. Mobile: tab Của bài / Soạn câu / Sao chép |
| Admin · Sửa bài test cuối chương — desktop / mobile | `156:6364` / `156:6657` | Đã duyệt (chủ dự án 22/11), đã code (#165); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Câu của bài test (sao chép từ bài khác hoặc tạo mới, kéo ⋮⋮); điểm đạt 0–100 %, thời gian, số lượt, chờ giữa lượt, test cuối khoá; số câu mỗi lượt, xáo câu, xáo phương án và cảnh báo số lượt đã làm có nhãn "Chờ Backend #162"; không có công tắc tự nộp (server luôn tự nộp khi hết giờ); lỗi nhập (mobile) |
| Admin · Cấu hình Playground — desktop / mobile | `149:5901` / `149:6274` | Đã duyệt (chủ dự án 22/11), đã code (`fe/admin-lesson-playground`); route `/admin/courses/:course/lessons/:lesson/exercises/:exercise|new` → rewrite `/admin/exercise-edit`. Lệch frame: "Lời giải" / "Chạy test với lời giải mẫu" ẩn tới khi openapi có `solution_files` (#162); test ẩn là danh sách riêng (tên + dữ liệu JSON cho máy chấm), số test ẩn phải bằng số test công khai (luật backend). Banner + nhãn **Cần vận hành duyệt** (chưa duyệt → Xuất bản báo 422 `invalid_course` trỏ tới bài); Program Id devnet (kiểm tra + IDL), file mẫu nhiều tab (sửa được / khoá chỉ đọc / đề bài, chọn entry), trình sửa file mẫu, test công khai và test ẩn (chỉ Admin, server chạy khi nộp), gợi ý kéo ⋮⋮; "Lời giải" mẫu + "Chạy test với lời giải mẫu" có nhãn "Chờ Backend #162"; nút "Xem như học viên" ở header |
| Admin · Soạn bài · Trạng thái lưu và rời trang — desktop / mobile | `150:6201` / `150:6387` | Đã duyệt (chủ dự án 22/11), đã code (#164); các ô "Chờ Backend #162" ẩn/tắt tới khi openapi có trường. Component `Admin/SaveStatus` (`140:455`, page Components): Đang lưu / Đã lưu nháp · giờ / Lỗi + Thử lại / N thay đổi chưa xuất bản (cạnh tiêu đề mọi màn soạn bài, `aria-live="polite"`); banner 409 `stale_draft` **chỉ khi lưu cấu trúc khoá**; toast lỗi/thành công; hộp xác nhận rời trang (mobile: sheet) liệt kê thay đổi chưa lưu |
| `admin.dsuc.website/oauth/consent` — Cho phép agent, desktop / mobile | `160:6347` / `160:6517` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Trang riêng (không sidebar), thẻ giữa màn: tên client + nơi chuyển về, tài khoản đang dùng (Đổi tài khoản), quyền xin duy nhất "Soạn, sửa và xuất bản khoá học Academy" và danh sách KHÔNG được (người dùng/role/ban, huy hiệu/nội dung/dữ liệu, ví); ghi chú Audit log + thu hồi; nút Từ chối · Cho phép (vàng). Mobile: Cho phép trên, Từ chối dưới, full width. Code thêm (yêu cầu bảo mật #169, chưa có trong Figma): dòng phụ "MCP client · tên chưa xác minh", khối "trình duyệt quay về" + host; origin ngoài allow-list → viền/nền `--danger`, cảnh báo và ô xác nhận, Cho phép tắt tới khi tick |
| Cho phép agent · trạng thái — desktop / mobile | `160:6423` / `160:6591` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Chưa đăng nhập (nút Privy Google / X / GitHub), không phải admin (giải thích, đã báo từ chối về client; Đổi tài khoản / Về trang chủ), yêu cầu hết hạn hoặc không hợp lệ (Về Admin), đang chuyển về ứng dụng (nút mở lại) |
| `/agents` (admin host) — Kết nối agent, desktop | `161:6474` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Mục mới "Kết nối agent" trong sidebar (sau Audit log; frame dùng bản sidebar tách riêng, component `Admin/Sidebar` cập nhật khi duyệt). Ô URL MCP + Sao chép; bảng client: Client (tên + nguồn), Người cấp, Ngày cấp, Lần dùng cuối, chip quyền "Khoá học", nút Thu hồi |
| Kết nối agent · rỗng, đang tải, lỗi — desktop | `161:6716` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Rỗng: `EmptyState` + 3 bước (sao chép URL MCP, thêm vào agent, đăng nhập và Cho phép); đang tải: `Skeleton` Row; lỗi: `ErrorState` + Thử lại |
| Kết nối agent · xác nhận thu hồi — desktop | `161:6925` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Hộp xác nhận (client, người cấp, ngày cấp; mất quyền ngay, thay đổi cũ giữ nguyên) · Huỷ / Thu hồi (đỏ) |
| Kết nối agent — mobile; rỗng + sheet thu hồi | `161:7173` / `161:7288` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Thẻ mỗi client (người cấp, ngày cấp, dùng cuối, Thu hồi full width); rỗng + sheet xác nhận thu hồi |
| `/audit` — dòng do agent làm, desktop / mobile | `161:7411` / `161:7623` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 22/11). Đã code (mock, khớp hợp đồng Backend #169). Bản sao của Audit log (`74:2001` / `74:2200` giữ nguyên): chip "Agent · tên client" dưới tên người cấp (desktop) hoặc cạnh tên (mobile); thêm chip lọc "Do agent" |
| `/exercise-approvals` (admin host) — Duyệt bài code, desktop / mobile | `163:6769` / `164:7232` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 23/11), đã code (`fe/admin-exercise-approvals`). Mục sidebar mới "Duyệt bài code" sau Khoá học, có số chờ như Duyệt role (frame dùng bản sidebar tách riêng; component `Admin/Sidebar` cập nhật khi duyệt). Tab Chờ duyệt (`pending` + `incomplete` = "Chưa đủ") / Đã duyệt; mỗi dòng: bài Playground, khoá · bài, Program Id devnet rút gọn + sao chép + link explorer devnet, trạng thái. **Lệch frame:** cột "Người tạo" (chip agent) và "Cập nhật" chưa hiện vì API chưa trả (STATUS-fe "Cần Backend"); thay bằng cột "Câu Bài code". Tab Đã duyệt thêm mục "Đã thu hồi · lịch sử". Route `/admin/exercise-approvals`, chi tiết `?exercise=<id>` (desktop drawer 600px `Sheet variant="review"`, mobile trang riêng) |
| Duyệt bài code · chi tiết — desktop (drawer 600px) / mobile (trang riêng) | `163:6937` / `164:7313` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 23/11), đã code (`fe/admin-exercise-approvals`). Đề bài, file mẫu chỉ đọc (tab), test công khai, **bộ test chính thức (ẩn) đọc đầy đủ** (viền cảnh báo), digest SHA-256 + sao chép; Duyệt (vàng) chỉ khi `can_approve`; bài đã duyệt: người duyệt, thời điểm + Thu hồi (đỏ). Mobile: Duyệt ở thanh dưới dính đáy |
| Duyệt bài code · xác nhận duyệt / thu hồi — desktop | `163:7207` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 23/11), đã code (`fe/admin-exercise-approvals`). Duyệt: nêu program + digest, ô "Tôi đã đọc program và bộ test chính thức" phải tick mới bật Duyệt, nhắc sửa program/test là phải duyệt lại. Thu hồi: khoá đã xuất bản ngừng phục vụ bài, lịch sử vẫn giữ |
| Duyệt bài code · trạng thái — desktop | `164:6948` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 23/11), đã code (`fe/admin-exercise-approvals`). Rỗng, đang tải (`Skeleton` Row), lỗi + Thử lại, 409 `stale_exercise` (banner "Bài đã thay đổi trong lúc bạn đọc" + Tải lại), không có quyền duyệt (`can_approve = false`: Duyệt tắt + giải thích chỉ Chủ nhiệm / Phó chủ nhiệm), chưa đủ (dẫn tới Cấu hình Playground), toast duyệt / thu hồi thành công, dòng tab Đã duyệt |
| Cấu hình Playground · banner dẫn tới Duyệt bài code — desktop | `164:7393` | Đã duyệt (chủ dự án uỷ quyền orchestrator FE duyệt, 23/11), đã code (`fe/admin-exercise-approvals`). Bản sao của `149:5901` (frame gốc giữ nguyên): banner "Cần duyệt · đang chờ" ghi rõ Chủ nhiệm / Phó chủ nhiệm duyệt, thêm nút "Mở Duyệt bài code" |
| Khung admin mobile (< 1024): "Admin top bar" + hàng "Chọn mục" | `73:897`, `73:909` | Đã code: logo + tag Admin + nút menu (icon); hàng "Chọn mục" ghi tên màn (kèm số chờ duyệt) và mở cùng menu. Dưới 1024 ẩn breadcrumb, tiêu đề (chỉ còn cho trình đọc màn hình) và mô tả của `AdminPageHeader` |
| `social.dsuc.website` · Components & Phân quyền | `70:3`, `98:2254` | Đã code (`fe/social-app`, mock `localStorage` + fallback an toàn khi API thật chưa có). Host routing qua `proxy.ts` + `lib/social-url.ts` (`social.dsuc.website` / `social.localhost` → `/social/*`, giữ `/social/*` trên preview/localhost) |
| `social.dsuc.website/` (`/social`) — Tổng quan + Loading | `70:175`, `80:4905` | Đã code (`SocialOverviewScreen`, `SocialOverviewSkeleton`), responsive desktop + mobile |
| `social.dsuc.website/plans` (`/social/plans`) — Kế hoạch danh sách | `72:855` | Đã code (`SocialPlansListScreen`), tab trạng thái, lọc kênh, sắp xếp, drawer Tạo kế hoạch |
| `social.dsuc.website/plans/:id` (`/social/plan-view`) — Chi tiết kế hoạch | `72:1168` | Đã code (`SocialPlanDetailScreen`), rewrite tĩnh `/social/plan-view`, quy trình duyệt, banner Cần sửa, danh sách bài, lịch sử duyệt |
| `social.dsuc.website/calendar` (`/social/calendar`) — Tháng / Tuần (kéo thả) / Rỗng / Mobile danh sách | `74:2821`, `74:3205`, `80:5120`, `82:2155` | Đã code (`SocialCalendarScreen`), kéo thả + bàn phím đổi giờ lịch tuần có xác nhận & kiểm khung giờ agent, danh sách mobile + CTA dính đáy |
| `social.dsuc.website/posts` & `/posts/:id` (`/social/post-view`) — Soạn / Chi tiết bài đăng desktop & mobile | `77:960`, `82:2283` | Đã code (`SocialPostsListScreen`, `SocialPostDetailScreen`), rewrite tĩnh `/social/post-view`, caption chung/riêng theo kênh, chọn thư viện media, xem trước trực tiếp, mobile đọc + chuyển sửa |
| `social.dsuc.website/submit` (`/social/submit`) — Nộp nội dung & Thư viện desktop & mobile | `77:1257`, `82:2062` | Đã code (`SocialSubmitScreen`), kéo thả tệp, hàng đợi tải, bài nộp của tôi (Nộp lại), thư viện media lọc + tìm |
| `social.dsuc.website/approvals` (`/social/approvals`) — Duyệt desktop & mobile | `79:1710`, `82:2378` | Đã code (`SocialApprovalsScreen`), duyệt nhiều mục, bảng kiểm tra agent, phím tắt `A`/`R`/`J`/`K`, mobile phân trang `< n / N >` |
| `social.dsuc.website/agents` (`/social/agents`) — Agents + Hộp xác nhận tạm dừng khẩn cấp | `79:1119`, `80:5382` | Đã code (`SocialAgentsScreen`), chọn 3 agent, mô hình LLM API, giọng văn/quy tắc, khung giờ & ngày hoạt động, công tắc an toàn, tạm dừng khẩn cấp + bật lại, nhật ký |
| `social.dsuc.website/channels` (`/social/channels`) — Kết nối kênh + Lỗi tải | `79:1444`, `80:5265` | Đã code (`SocialChannelsScreen`), banner kênh mất kết nối, kết nối/gia hạn/ngắt kết nối có xác nhận (bài đã lên lịch chuyển về Nháp), trạng thái lỗi 503 + Thử lại |
| `social.dsuc.website` · 403 Không có quyền | `80:5504` | Đã code (`SocialGuard` + `SocialForbiddenScreen`), hiện cho tài khoản ngoài team Media & Ban chủ nhiệm |
| 403 / 404 (`/forbidden`, `AdminGuard`, `not-found`) | 403: `77:2` / `77:49`; 404: `77:78` / `77:121` | Đã code (song ngữ VI/EN, dùng chung asset tĩnh `/system/*` và `SystemHeader`) |
| Academy · Học bài · Video + Phụ đề (YouTube Letterbox Docked & Transcript) — desktop / mobile | `169:1703` / `169:1777` | Phase 0 (Issue #201), chờ duyệt Figma trước khi code. YouTube dùng **dải phụ đề đen dính liền 0px sát mép dưới video** (kiểu letterbox xem phim: Vietsub trắng đậm + Engsub vàng `--yellow` căn giữa; đẩy thanh điều khiển `VI+EN`/`VI`/`EN`/`Tắt`, `A-/M/A+` xuống dưới dải sub, giữ nguyên control/fullscreen gốc của YouTube), thanh hành động khi chạm `end_seconds`, và panel Transcript tương tác |
| Academy · Học bài · Đọc + Video nhúng & Phụ đề (HTML5 Overlay/Docked) — desktop / mobile | `169:1848` / `169:1918` | Phase 0 (Issue #201), chờ duyệt Figma trước khi code. Tái sử dụng cùng component Player + Subtitle cho `ReadingContent.media[]` (`#media:<id>`); HTML5 `<video>` hiển thị **Overlay Vietsub + Engsub phủ trực tiếp lên đáy khung video** (không lặp khung Docked thừa), hỗ trợ chuyển đổi `Overlay` ↔ `Docked` |
| `/admin/videos` (`/videos` trên admin host) — Danh sách Video & Phụ đề — desktop | `166:9264` | Phase 0 (Issue #201), chờ duyệt Figma trước khi code. Mục sidebar mới "Video & Phụ đề" sau "Duyệt bài code"; tìm kiếm, lọc nguồn (`YouTube` / `HTML5`), trạng thái từng track ngôn ngữ (`Live` / `Nháp`), số bài học đang tham chiếu (`usage_count`), khoá xoá khi đang dùng (`409 record_in_use`) |
| `/admin/videos/:id` (`/videos/:id` trên admin host) — Subtitle Editor — desktop / mobile | `166:9350` / `166:9490` | Phase 0 (Issue #201), chờ duyệt Figma trước khi code. Video Preview đồng bộ cue, chọn ngôn ngữ (`VI`/`EN`/`+ Thêm`), Import SRT/VTT/transcript thô (tuỳ chọn chia nhỏ cue + `align_with_lang`), dịch thời gian `shift_ms`, highlight cảnh báo từ `validate`, trạng thái `Có thay đổi chưa xuất bản` vs bản live, `Xuất bản` tăng version, và lịch sử phiên bản & `Rollback` (append-only) |
| Admin · Sửa bài Video & Đọc · Gắn `video_asset` & `media[]` — desktop | `166:9443` | Phase 0 (Issue #201), chờ duyệt Figma trước khi code. Tích hợp chọn `video_asset` + khoảng `[start_seconds, end_seconds]` trong `VideoEditor` và quản lý `ReadingContent.media[]` (≤ 6 item, slug `#media:<id>`) trong `ReadingEditor` |

Màn soạn bài (Admin · Khoá học): bộ frame trên là bản bàn giao. Các frame cũ chưa ghi vào bảng (`98:4801`, `98:5005`, `106:2193`, `106:2439`, `106:2612`, `106:2919`, `114:2656`, `114:2919`, `114:3145`, `114:3428`, `114:3565`, `115:3174`, `115:3435`, `115:3584`, `115:3803`, `115:3933`, `115:4108`) là bản nháp trước, chưa duyệt; không dùng làm chuẩn, chủ dự án quyết định xoá hoặc chuyển vào Archive. Hàng nút header thống nhất: trạng thái lưu · Xem như học viên · Lưu nháp · Xuất bản (nút vàng duy nhất); mobile dùng thanh dưới dính đáy.

Màn soạn bài ↔ endpoint (theo [`BE-ACADEMY-AUTHORING.md`](BE-ACADEMY-AUTHORING.md); chỗ frame lệch API ghi ở `docs/STATUS-fe.md`, mục "Cần Backend · Nội dung bài trong Admin"):

| Màn | Endpoint |
|---|---|
| Sửa bài Đọc / Video / Slide | `PATCH /admin/tables/lessons/{id}` {`content`}; tiêu đề, thời lượng, hiện/ẩn qua `PATCH /admin/courses/{id}` (`base_updated_at`); đọc `GET /admin/tables/lessons?filter[course_id]=`; ảnh `POST /api/upload` |
| Câu hỏi trong bài | `GET /admin/tables/questions?filter[lesson_id]=`, `POST` / `PATCH` / `DELETE /admin/tables/questions/{id}`; "Sao chép" = đọc câu gốc rồi `POST` câu mới với `lesson_id` của bài đích; `kind` `choice` (một đáp án) / `text` / `code` |
| Bài test cuối chương | `PATCH /admin/tables/tests/{lessonId}`; câu hỏi như trên với `lesson_id` = bài test |
| Cấu hình Playground | `POST` / `PATCH` / `DELETE /admin/tables/exercises/{id}` (`program_id`, `public_config`, `official_tests`); publish cần vận hành duyệt |
| Trạng thái lưu, xuất bản | `GET /admin/courses/{id}` (`updated_at`, `pending_changes`), `POST /admin/courses/{id}/publish` (422 `invalid_course` + `field = lessons.{id}`), 409 `stale_draft` |

Khi thêm màn mới: thêm frame vào page tương ứng, chủ dự án duyệt, rồi cập nhật bảng này với node ID.

## 6. Nội dung tạm

| Chỗ | Tình trạng |
|---|---|
| Minh hoạ Đà Nẵng ở footer (`public/images/danang-placeholder.jpg`) | Ảnh giữ chỗ, cần thay bằng tranh thật |
| Câu hero, đoạn sứ mệnh, nội dung FAQ | Bản nháp, chờ chủ dự án duyệt câu chữ |
| Link GitHub, Telegram của CLB | Chưa có; hiện chỉ có Fanpage và X (`SOCIAL_LINKS` trong `lib/links.ts`) |


## System 403 / 404, Song ngữ VI/EN và host Admin

- Mapping: `app/not-found.tsx` → `NotFoundScreen`, `app/forbidden/page.tsx` và `AdminGuard` (`!isAdmin(me)`) → `ForbiddenScreen`, dùng chung `SystemHeader` trong `components/system/`; header guest/member, recovery bằng logo/Home/Profile hoặc Academy, desktop/mobile, ảnh tĩnh và không animation.
- Page System `1:8`: 403 desktop `77:2` (1440×900), mobile `77:49` (390×844); 404 desktop `77:78` (1440×900), mobile `77:121` (390×844). `ForbiddenScreen` (`components/system/forbidden-screen.tsx`) bám đúng `77:2` / `77:49`: biển tĩnh/halo cùng asset, số `403` gradient (`type-chapter`), tiêu đề `type-display-s`, mô tả phản ánh động role đang đăng nhập (`me.role`), hai CTA Về trang chủ (`/`) và Xem hồ sơ của tôi (`/profile`) qua `publicSiteHref`, dòng micro `Mã lỗi 403 · Không có quyền truy cập`.
- Song ngữ VI/EN (`lib/i18n/*`, `LocaleProvider` trong `app/providers.tsx`, `LocaleToggle` trong `components/site/locale-toggle.tsx`): mặc định `"vi"` ở SSR và lần render đầu để tránh hydration mismatch, lưu lựa chọn trong `localStorage` (`dsuc.locale`) và cập nhật `document.documentElement.lang`. Bộ chuyển `VI | EN` dùng token `--line`, `--surface`, `--surface-selected`, `--fg`, `--dim`, `type-micro` và focus ring `--yellow` (không dùng nền vàng CTA chính). `StatsSection` chuyển giữa `label_vi` và `label_en || label_vi`; dữ liệu động khác từ API giữ nguyên như máy chủ trả về.
- Asset: `/system/sea-desktop.jpg`, `/system/sea-mobile.jpg`, `/system/halo-desktop.svg`, `/system/halo-mobile.svg`; logo, icon, button và font dùng component/token hiện có.
- Cùng Next app: `admin.dsuc.website/` mở Nội dung trang chủ; `/users`, `/courses`, `/courses/:id`, `/badges`… rewrite nội bộ vào `/admin/*`. `dsuc.website/admin/*` và alias `/admin/*` trên admin host chuyển canonical, giữ query; đích cross-origin cố định, phân loại bằng Host literal đã kiểm tra exact-host; không dùng Host/forwarded header hay query làm origin. API `/admin/*` và RBAC không đổi.
- Host preview/local vẫn hỗ trợ đường dẫn cũ `/admin/*`, menu giữ link tương đối để không thoát sang production; chỉ public host chính thức dẫn sang origin Admin cố định, chỉ admin host chính thức dẫn ngược về public. `admin.localhost` dùng đường dẫn sạch để kiểm thử và link thoát về `localhost` cùng port. Khách trên admin host đăng nhập ngay tại URL hiện tại để giữ host/path qua OAuth. Không chuyển token, email hay thông tin phiên sang query. Domain, callback allowlist, CORS/CSP và môi trường production do điều phối cấu hình sau review; test mock không chứng minh đăng nhập thật giữa hai origin.

## Hoàn thiện hồ sơ bắt buộc · 27/11/2026

- Dùng màn độc lập thay nội dung ứng dụng sau đăng nhập khi hồ sơ chưa đủ họ tên, handle và ảnh đại diện. Email không bắt buộc; áp dụng cả tài khoản mới và tài khoản hiện có còn thiếu. Desktop `200:2840`, mobile `200:2880`; stateboard `202:2822` với thiếu dữ liệu `202:2824`, handle trùng `202:2891`, tải ảnh `202:2959`, tải ảnh lỗi `202:3026`, lưu `202:2857`, mạng lỗi `202:2924`, xác nhận hồ sơ đã lưu `202:2992`, xác nhận lỗi `202:3059`.
- Tái sử dụng Field, AvatarUpload, Button và token Profile sửa. Nội dung rộng tối đa 800px, lề mobile 16px; ảnh 96px, form card padding 20px mobile / 28px desktop. Tên màn 28px mobile / 40px desktop. Logo tĩnh và Đăng xuất ở đầu; không có thao tác bỏ qua hay điều hướng ứng dụng. Tên bạn và handle_cua_ban là placeholder, không phải dữ liệu điền sẵn.
- Ba trường bắt buộc, lỗi cạnh trường sau blur/lần gửi; không tự suy đoán tên, email hay handle từ dữ liệu chưa được máy chủ xác minh. Có Đăng xuất; lúc tải ảnh/lưu/xác nhận thì chặn thao tác xung đột. Lỗi tải ảnh thay thế giữ ảnh cũ để xem nhưng chưa cho tiếp tục tới khi tải lại thành công. Lỗi mạng/xác nhận giữ bản nháp và có Thử lại/Kiểm tra lại. Mọi copy mới có VI/EN.
- Boundary nằm trong MeProvider và trước nội dung ứng dụng ở mọi nhánh provider, giữ nguyên URL/query/hash trên host public/Admin/Social và consent. Chỉ mở lại nội dung sau hồ sơ đủ dữ liệu; một lần gửi phải khớp phản hồi ghi và hồ sơ đọc lại của cùng tài khoản. Không ghi callback vào storage, không thêm đường bỏ qua cho production.

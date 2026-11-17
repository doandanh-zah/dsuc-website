# DESIGN — dsuc.website

Nguồn sự thật về giao diện cho `apps/web`. Mọi token, component và màn hình ở đây khớp với file Figma bên dưới. Khi Figma đổi thì sửa file này trong cùng đợt.

- File Figma: [DSUC Website](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe)
- Trạng thái: chủ dự án đã duyệt style (Landing khách, hai section có điều kiện, Admin · Nội dung trang chủ). Các màn khác chưa thiết kế, xem [bảng route](#route--node-figma).
- Hướng thiết kế: bố cục và ngôn ngữ của my.superteam.fun (Superteam Malaysia), thay bằng nội dung, logo, ảnh và màu nhấn của DSUC. Cảnh "biển điểm sáng" (`src/sea.js`) lấy từ hire.dsuc.fun. Nền tối, chữ trắng, có glow xanh DSUC → tím ở các khoảng đen lớn.

## Page trong file Figma

| Page | Node | Nội dung |
|---|---|---|
| Cover | `0:1` | (trống) |
| Foundations | `1:2` | Bảng so sánh font display (`16:64`) |
| Components | `1:3` | Icon, component, section có điều kiện, ảnh (`Assets (images)` `4:2`) |
| Screens · Public | `1:4` | Landing khách desktop + mobile, thẻ ghi chú hành vi (viền vàng) |
| Screens · Member | `1:5` | chưa thiết kế |
| Screens · Academy | `1:6` | chưa thiết kế |
| Screens · Admin | `1:7` | Admin · Nội dung trang chủ, `Admin/Sidebar` |
| Screens · System | `1:8` | chưa thiết kế (403, 404) |
| Archive | `16:2` | Bản bỏ: "Landing · v1 (bỏ)" (`11:2`). Không dùng để code. |

## Quy tắc đặt tên CSS variable

Tên CSS variable lấy từ tên biến hoặc style trong Figma: viết thường, `/` và khoảng trắng đổi thành `-`, thêm tiền tố `--`.

| Figma | CSS |
|---|---|
| `color/bg/base` | `--color-bg-base` |
| `space/4` | `--space-4` |
| `radius/md` | `--radius-md` |
| `Glow/Blue/M` | `--glow-blue-m` |
| `Gradient/Halo Violet` | `--gradient-halo-violet` |
| `Display/XL` | `--display-xl` |

Không đổi quy tắc này: phần dựng token trong code đang dùng đúng quy tắc.

Lưu ý: trường *Code syntax (Web)* của một số biến trong Figma vẫn là tên cũ (ví dụ `var(--bg)`). Tên ở bảng dưới đây là tên chuẩn. Code syntax trong Figma sẽ được sửa cho khớp ở đợt cập nhật Figma tới.

Biến primitive (collection `Primitives`) chỉ dùng để alias. Trong code chỉ dùng biến semantic (`--color-*`).

## Token

### Màu (collection `Color`, mode `Dark`)

Chỉ có một theme tối. Không có light mode.

**Nền và bề mặt**

| Biến | Giá trị | Dùng cho |
|---|---|---|
| `--color-bg-base` | `#07090C` | Nền trang |
| `--color-bg-raised` | `#0E1116` | Sidebar admin, drawer, modal |
| `--color-bg-overlay` | `rgba(2, 4, 11, .86)` | Header dính (kèm blur 18px), lớp phủ sau modal/drawer |
| `--color-surface-default` | `#0E1116` | Thẻ, ô input, accordion đang mở |
| `--color-surface-hover` | `#14171D` | Thẻ khi hover |
| `--color-surface-selected` | `#1B1F26` | Mục nav đang chọn, tab đang bật trong công tắc |
| `--color-surface-skeleton` | `rgba(255, 255, 255, .08)` | Khối skeleton |
| `--color-button-secondary` | `#222222` | Nền nút viền (Secondary), ô logo đối tác |
| `--color-card-base` | `#1B1F26` | MemberCard kind=community |
| `--color-card-member` | `#424FC9` | MemberCard kind=member |
| `--color-card-mentor` | `#4B3FD1` | MemberCard kind=mentor |
| `--color-card-lead` | `#1F7A35` | MemberCard kind=lead (position admin) |

**Viền**

| Biến | Giá trị |
|---|---|
| `--color-border-subtle` | `rgba(255, 255, 255, .08)` |
| `--color-border-default` | `rgba(255, 255, 255, .16)` |
| `--color-border-strong` | `rgba(255, 255, 255, .32)` |

**Chữ**

| Biến | Giá trị | Ghi chú |
|---|---|---|
| `--color-text-primary` | `#FFFFFF` | |
| `--color-text-secondary` | `#C3CAE6` | |
| `--color-text-muted` | `#8790B8` | Tối thiểu cho chữ thường trên `bg-base` (≈ 6:1) |
| `--color-text-disabled` | `#4A5278` | Chỉ cho trạng thái disabled |
| `--color-text-ghost` | `rgba(255, 255, 255, .22)` | Chữ display chưa "sáng" (scroll-reveal). Chỉ dùng cho chữ trang trí cỡ lớn, không dùng cho nội dung cần đọc. |
| `--color-text-on-accent` | `#000000` | Chữ trên nút vàng |
| `--color-text-on-brand` | `#FFFFFF` | |
| `--color-text-link` | `#8A9BFF` | |
| `--color-text-accent` | `#F9FE4D` | Nhãn mono nhỏ (số chương, ngày) |

**Nhấn và trạng thái**

| Biến | Giá trị |
|---|---|
| `--color-accent-default` | `#F9FE4D` |
| `--color-accent-hover` | `#FCFF8A` |
| `--color-accent-muted` | `rgba(249, 254, 77, .12)` |
| `--color-brand-default` | `#011DE4` |
| `--color-brand-hover` | `#3D55FF` |
| `--color-brand-muted` | `rgba(1, 29, 228, .22)` |
| `--color-focus-ring` | `#F9FE4D` |
| `--color-danger-fg` | `#FF9B9B` |
| `--color-danger-solid` | `#FF6B6B` |
| `--color-danger-bg` | `rgba(255, 107, 107, .12)` |
| `--color-success-fg` | `#86F0B9` |
| `--color-success-solid` | `#3EE08F` |
| `--color-success-bg` | `rgba(62, 224, 143, .12)` |
| `--color-warning-fg` | `#FFB547` |
| `--color-warning-bg` | `rgba(255, 181, 71, .12)` |

Vàng `#F9FE4D` chỉ dùng cho CTA chính (Ứng tuyển, Lưu, Thêm), focus ring và nhãn nhỏ. Mỗi màn có tối đa một nút Primary.

**Role và position**

| Biến | Giá trị |
|---|---|
| `--color-role-community-fg` | `#C3CAE6` |
| `--color-role-community-bg` | `rgba(255, 255, 255, .10)` |
| `--color-role-member-fg` | `#C2CBFF` |
| `--color-role-member-bg` | `rgba(66, 79, 201, .50)` |
| `--color-role-mentor-fg` | `#CDB4FF` |
| `--color-role-mentor-bg` | `rgba(167, 123, 255, .32)` |
| `--color-position-fg` | `#F9FE4D` |
| `--color-position-border` | `rgba(249, 254, 77, .45)` |

**Màu cho effect** (dùng trong box-shadow)

| Biến | Giá trị |
|---|---|
| `--color-glow-accent` | `rgba(249, 254, 77, .35)` |
| `--color-glow-brand` | `rgba(1, 29, 228, .45)` |
| `--color-shadow-base` | `rgba(0, 0, 0, .5)` |

**Primitive** (chỉ alias, không dùng trực tiếp): `night/950 #02040B`, `night/900 #060A18`, `night/850 #0A1030`, `night/800 #121A44`, `night/700 #1C2659`, `graphite/950 #07090C`, `graphite/900 #0E1116`, `graphite/850 #14171D`, `graphite/800 #1B1F26`, `graphite/700 #222222`, `blue/600 #0016B8`, `blue/500 #011DE4`, `blue/400 #3D55FF`, `blue/300 #8A9BFF`, `blue/200 #C2CBFF`, `indigo/500 #424FC9`, `violet/600 #4B3FD1`, `violet/400 #A77BFF`, `violet/300 #CDB4FF`, `yellow/500 #E6EB2E`, `yellow/400 #F9FE4D`, `yellow/300 #FCFF8A`, `ink/50 #F4F6FF`, `ink/100 #E9ECFA`, `ink/200 #C3CAE6`, `ink/400 #8790B8`, `ink/600 #4A5278`, `ink/800 #232A4A`, `red/400 #FF6B6B`, `red/300 #FF9B9B`, `green/600 #1F7A35`, `green/400 #3EE08F`, `green/300 #86F0B9`, `amber/400 #FFB547`, `teal/400 #14F1D9`, `white #FFFFFF`, `black #000000`.

### Spacing (collection `Spacing`)

| Biến | px |
|---|---|
| `--space-0` | 0 |
| `--space-1` | 4 |
| `--space-2` | 8 |
| `--space-3` | 12 |
| `--space-4` | 16 |
| `--space-5` | 20 |
| `--space-6` | 24 |
| `--space-8` | 32 |
| `--space-10` | 40 |
| `--space-12` | 48 |
| `--space-16` | 64 |
| `--space-20` | 80 |
| `--space-24` | 96 |
| `--gutter-mobile` | 16 |
| `--gutter-tablet` | 24 |
| `--gutter-desktop` | 32 |
| `--container-max` | 1200 |
| `--container-prose` | 720 |
| `--tap-min` | 44 (vùng chạm tối thiểu) |

Gutter trong code: `clamp(16px, 2.4vw, 32px)`. Khoảng dọc giữa các section: 120–160px trên desktop, 64–80px trên mobile.

### Radius (collection `Radius`)

| Biến | px | Dùng cho |
|---|---|---|
| `--radius-none` | 0 | |
| `--radius-sm` | 6 | Nút, chip, badge position |
| `--radius-md` | 8 | Input, ô logo, nút icon |
| `--radius-lg` | 12 | Ảnh, accordion, bảng |
| `--radius-xl` | 16 | Thẻ, modal, MemberCard |
| `--radius-full` | 999 | Avatar, badge role, toggle |

Thẻ footer dùng 24px trên desktop, 16px trên mobile.

### Breakpoint (collection `Breakpoints`)

Viết mobile-first: style gốc cho 390, sau đó dùng `min-width`.

| Biến | px | Frame Figma |
|---|---|---|
| `--bp-mobile` | 390 | Frame mobile |
| `--bp-tablet` | 768 | (không có frame riêng, nội suy giữa mobile và desktop) |
| `--bp-desktop` | 1440 | Frame desktop |

### Typography

Font (collection `Typography`), tải qua Google Fonts với subset `vietnamese`:

| Biến | Font | Weight dùng |
|---|---|---|
| `--font-display` | Unbounded | 700, 900 |
| `--font-sans` | Be Vietnam Pro | 400, 500 |
| `--font-mono` | JetBrains Mono | 400, 500 |

Lý do chọn Unbounded (bảng so sánh ở node `16:64`): đủ toàn bộ dấu tiếng Việt, dấu không đè nhau ở cỡ lớn, dáng hình học rộng và đậm gần với Orbitron của Superteam Malaysia. Orbitron và Oxanium thiếu hoặc lỗi glyph (Đ, Ồ, Ỗ, Ễ). Exo 2 và Chakra Petch đủ dấu nhưng hẹp, mất cảm giác poster.

Lưu ý: trong Figma, biến `font/display` vẫn đang là `Chakra Petch`. Ba text style `Heading/H3`, `Heading/H4` và `Wordmark` (chữ "DSUC" trong logo nhỏ) cũng vẫn dùng Chakra Petch. Code nên dùng Unbounded cho `--font-display`. Ba style kia sẽ được chuyển sang Unbounded hoặc Be Vietnam Pro ở đợt cập nhật Figma tới; tới lúc đó code tạm dùng Chakra Petch 600/700 cho chúng.

Text style. Mỗi style có biến `--<tên>` dạng shorthand `font` (ví dụ `font: var(--display-xl)`). Cột "Hoa" = `text-transform: uppercase`.

**Desktop**

| Style | Font / weight | Cỡ / line-height | Letter-spacing | Hoa | Dùng cho |
|---|---|---|---|---|---|
| `Display/XL` | Unbounded 900 | 160 / 100% | 0 | ✓ | Chữ chương (HỌC, BUILD…) |
| `Display/L` | Unbounded 700 | 80 / 104% | 0 | ✓ | Tiêu đề section (HOẠT ĐỘNG, CÒN CÂU HỎI…) |
| `Display/M` | Unbounded 700 | 56 / 108% | 0 | ✓ | |
| `Display/S` | Unbounded 700 | 40 / 116% | 0 | ✓ | |
| `Heading/H1` | Unbounded 700 | 48 / 112% | 0 | ✓ | Tiêu đề hero |
| `Heading/H2` | Unbounded 700 | 32 / 118% | 0 | ✓ | Tiêu đề trang admin |
| `Heading/H3` | Chakra Petch 600 | 24 / 125% | 0 | | Tiêu đề drawer, thẻ footer |
| `Heading/H4` | Chakra Petch 600 | 18 / 130% | 0 | | Tên trong thẻ |
| `Mission` | Unbounded 700 | 52 / 120% | 0 | | Câu sứ mệnh |
| `Stat` | Unbounded 700 | 64 / 100% | 0 | ✓ | Số liệu |
| `Wordmark/Giant` | Unbounded 900 | 380 / 90% | −2% | ✓ | "DSUC" khổng lồ ở footer |
| `Wordmark` | Chakra Petch 700 | 19 / 100% | 4% | | "DSUC" trong logo |
| `Poster/L` | Be Vietnam Pro 400 | 112 / 100% | −4.5% | | Dự phòng, hiện không dùng |
| `Poster/M` | Be Vietnam Pro 400 | 56 / 104% | −3.5% | | Dự phòng, hiện không dùng |
| `Body/L` | Be Vietnam Pro 400 | 18 / 160% | 0 | | |
| `Body/M` | Be Vietnam Pro 400 | 16 / 155% | 0 | | Chữ thân mặc định |
| `Body/S` | Be Vietnam Pro 400 | 14 / 150% | 0 | | |
| `Label/M` | Be Vietnam Pro 500 | 15 / 130% | 0 | | |
| `Label/S` | Be Vietnam Pro 500 | 13 / 130% | 0 | | Nhãn input, mô tả hero (in hoa) |
| `Label/Mono` | JetBrains Mono 500 | 13 / 120% | 8% | ✓ | Nhãn nút cỡ M |
| `Micro` | JetBrains Mono 500 | 12 / 140% | 8% | ✓ | Nav, nhãn nút S, nhãn nhỏ, tab |
| `Code` | JetBrains Mono 400 | 14 / 160% | 0 | | Email, địa chỉ ví, URL, code |

**Mobile** (thay thế style desktop tương ứng dưới 768px):

| Style | Font / weight | Cỡ / line-height | Hoa | Thay cho |
|---|---|---|---|---|
| `Mobile/H1` | Unbounded 700 | 28 / 116% | ✓ | `Heading/H1` |
| `Mobile/Display` | Unbounded 700 | 30 / 114% | ✓ | `Display/L`, `Display/M` |
| `Mobile/Chapter` | Unbounded 900 | 64 / 100% | ✓ | `Display/XL` |
| `Mobile/Mission` | Unbounded 700 | 24 / 128% | | `Mission` |
| `Mobile/Stat` | Unbounded 700 | 40 / 100% | ✓ | `Stat` |
| `Mobile/Wordmark` | Unbounded 900 | 96 / 90%, −2% | ✓ | `Wordmark/Giant` |

Chữ thân giữ nguyên cỡ trên mobile. Không dùng chữ dưới 12px. Trong code nên nội suy chữ display bằng `clamp()` giữa cỡ mobile và cỡ desktop.

### Effect (effect styles)

| Style | CSS variable | Giá trị CSS | Dùng cho |
|---|---|---|---|
| `Glow/Blue/S` | `--glow-blue-s` | `0 0 16px rgba(61,85,255,.45)` | Nút viền khi hover, câu FAQ đang mở, ảnh trên mobile |
| `Glow/Blue/M` | `--glow-blue-m` | `0 8px 48px rgba(1,29,228,.45), 0 16px 96px rgba(75,63,209,.25)` | Bloom quanh ảnh chương, thẻ footer |
| `Glow/Blue/L` | `--glow-blue-l` | `0 0 120px rgba(1,29,228,.35), 0 0 200px rgba(75,63,209,.25)` | Khối nổi bật lớn |
| `Glow/Yellow` | `--glow-yellow` | `0 0 24px rgba(249,254,77,.35)` | Nút Primary |
| `Glow/Yellow/Hover` | `--glow-yellow-hover` | `0 0 32px rgba(249,254,77,.5)` | Nút Primary khi hover |
| `Glow/Text` | `--glow-text` | `text-shadow: 0 0 24px rgba(61,85,255,.6)` | Chữ chương khi đã sáng, tiêu đề trên tường ảnh |
| `Focus/Ring` | `--focus-ring` | `0 0 0 2px #02040B, 0 0 0 4px #F9FE4D` | Mọi phần tử có thể focus |
| `Shadow/Card` | `--shadow-card` | `0 30px 60px -20px rgba(0,0,0,.5)` | |
| `Shadow/Modal` | `--shadow-modal` | `0 40px 120px rgba(0,0,0,.6)` | Modal, drawer, toast |
| `Blur/Sheet` | `--blur-sheet` | `backdrop-filter: blur(18px)` | Header dính, lớp phủ modal |
| `Glow/Accent`, `Glow/Brand` | | | Bản cũ, không dùng. Dùng `Glow/Yellow` và `Glow/Blue/*`. |

### Gradient (paint styles)

| Style | CSS variable | Giá trị CSS |
|---|---|---|
| `Gradient/Halo` | `--gradient-halo` | `radial-gradient(closest-side, rgba(1,29,228,.55), rgba(75,63,209,.22) 45%, transparent)` |
| `Gradient/Halo Violet` | `--gradient-halo-violet` | `radial-gradient(closest-side, rgba(75,63,209,.45), rgba(75,63,209,.15) 50%, transparent)` |
| `Gradient/Halo Soft` | `--gradient-halo-soft` | `radial-gradient(closest-side, rgba(1,29,228,.28), transparent)` |
| `Gradient/Horizon` | `--gradient-horizon` | `radial-gradient(closest-side, rgba(61,85,255,.6), rgba(1,29,228,.3) 35%, transparent)`, đặt trên một elip dẹt có tâm ở mép dưới hero |
| `Gradient/Horizon Line` | `--gradient-horizon-line` | `linear-gradient(90deg, transparent, rgba(194,203,255,.9), transparent)`, cao 1–2px |
| `Gradient/Vignette` | `--gradient-vignette` | `radial-gradient(closest-side, transparent, rgba(7,9,12,.35) 60%, #07090C)` |
| `Gradient/Text Bright` | `--gradient-text-bright` | `linear-gradient(180deg, #FFFFFF, #C2CBFF)`, dùng với `background-clip: text` |
| `Gradient/Wordmark` | `--gradient-wordmark` | `linear-gradient(180deg, #FFFFFF, rgba(194,203,255,.95) 12%, rgba(61,85,255,.25) 60%, transparent)` |
| `Color/Dot grid` | `--color-dot-grid` | `rgba(255,255,255,.10)`. Lưới chấm 1.6px, cách 40px (28px trên mobile), mờ dần ra mép bằng mask radial. |

Gradient nền ở cuối section (ví dụ Section · Số liệu): `linear-gradient(180deg, transparent 55%, rgba(1,29,228,.35) 82%, rgba(75,63,209,.6))`.

### Gợi ý map sang Tailwind v4

Khai báo biến ở `:root` theo đúng tên trên, rồi expose qua `@theme inline` để có utility:

```css
@import "tailwindcss";

:root {
  --color-bg-base: #07090C;
  --color-text-primary: #FFFFFF;
  --space-4: 16px;
  --radius-md: 8px;
  --glow-blue-m: 0 8px 48px rgba(1,29,228,.45), 0 16px 96px rgba(75,63,209,.25);
  /* … toàn bộ bảng trên … */
}

@theme inline {
  /* màu → bg-*, text-*, border-* */
  --color-bg: var(--color-bg-base);
  --color-raised: var(--color-bg-raised);
  --color-surface: var(--color-surface-default);
  --color-fg: var(--color-text-primary);
  --color-fg-secondary: var(--color-text-secondary);
  --color-fg-muted: var(--color-text-muted);
  --color-line: var(--color-border-default);
  --color-accent: var(--color-accent-default);
  --color-brand: var(--color-brand-default);

  /* font → font-display, font-sans, font-mono */
  --font-display: "Unbounded", system-ui, sans-serif;
  --font-sans: "Be Vietnam Pro", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;

  /* radius → rounded-sm … rounded-xl */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;

  /* shadow → shadow-glow-blue-m … */
  --shadow-glow-blue-s: var(--glow-blue-s);
  --shadow-glow-blue-m: var(--glow-blue-m);
  --shadow-glow-yellow: var(--glow-yellow);

  /* breakpoint → md:, xl: (mobile-first) */
  --breakpoint-md: 768px;
  --breakpoint-xl: 1440px;

  /* easing của hire.dsuc.fun */
  --ease-out-soft: cubic-bezier(.22, 1, .36, 1);
}
```

Tên trong `@theme` chỉ là alias cho utility. Tên chuẩn vẫn là biến ở `:root` theo quy tắc ở trên.

## Component

Tất cả nằm ở page Components (`1:3`). Cột Variant liệt kê các thuộc tính variant trong Figma.

| Component | Node | Variant | Thuộc tính khác | Ghi chú |
|---|---|---|---|---|
| `Icon/*` (42 icon) | `4:3` | — | — | 24px, nét 1.6. Đổi màu theo `currentColor`. Gồm cả `Icon/grip` (kéo thả). |
| `Logo` | `8:150` | — | — | Mark 26px + chữ "DSUC" |
| `Button` | `5:163` | Size (M, S) × Variant (Primary, Secondary, Ghost, Danger) × State (Default, Hover, Focus, Disabled) | Label, Show icon | Bo 6px, nhãn mono in hoa. M cao 44px. Primary có `Glow/Yellow`; Secondary khi hover có `Glow/Blue/S`. |
| `Field` | `5:249` | Type (Text, Textarea, Select) × State (Default, Hover, Focus, Error, Disabled) | Label, Value, Helper, Show helper | Nhãn luôn hiện. Lỗi = viền đỏ + câu chữ. |
| `Badge/Role` | `5:259` | Role (community, member, mentor) | — | |
| `Badge/Position` | `5:276` | Position (president, vice_president, corelead, lead, other) | — | Ba position đầu có khiên vàng = admin |
| `Progress` | `5:301` | Value (0, 30, 60, 100) | Show meta | 100% chuyển xanh lá |
| `Avatar` | `5:308` | Size (S 32, M 48, L 96) | Initials | |
| `Chip` | `5:317` | State (Default, Hover, Selected) | Label | Bộ lọc |
| `Toast` | `5:350` | Type (Success, Error, Info) | Title, Message | |
| `NavLink` | `7:121` | State (Default, Hover, Active, Focus) | Label, External | Active có gạch chân vàng |
| `Tag` | `7:122` | — | Label | Nhãn kỹ năng |
| `Checkbox` | `7:138` | State (Unchecked, Checked, Focus, Disabled) | Label, Show label | |
| `Toggle` | `7:151` | State (Off, On, Disabled) | Label | |
| `Tab` | `7:161` | State (Default, Hover, Active) | Label | |
| `ProviderButton` | `7:252` | Provider (Google, X, GitHub, Wallet) × State (Default, Hover, Loading) | — | Nút đăng nhập Privy |
| `LessonItem` | `7:282` | Status (Done, Current, Todo, Locked) | Title, Meta | |
| `Skeleton` | `7:305` | Type (Card, Row, Text) | — | |
| `EmptyState` | `7:306` | — | Title, Body, Show action | |
| `ErrorState` | `7:318` | — | Title, Body | |
| `MemberCard` | `10:587` | Kind (member, mentor, lead, community) × State (Default, Hover) | Name, Team, Number | Kiểu "trading card": số `#NNN`, ảnh vuông, badge, socials |
| `CourseCard` | `8:433` | Status (NotStarted, InProgress, Completed) × State (Default, Hover) | — | |
| `Table/Row` | `8:527` | Type (Header, Default, Hover, Selected) | — | Đang có cột cố định cho bảng user |
| `Modal/Login` | `8:612` | Viewport (Desktop, Mobile) | — | Desktop = hộp giữa màn, Mobile = bottom sheet |
| `Map/Vietnam` | `19:380` | — | — | Bản đồ đường viền có Hoàng Sa, Trường Sa, chấm Đà Nẵng (dữ liệu từ `src/sea.js`) |
| `Section · Số liệu (chỉ hiện khi có dữ liệu)` | `24:436` | Viewport (Desktop, Mobile) | — | Xem [hành vi có điều kiện](#hành-vi-có-điều-kiện) |
| `Section · Đối tác (chỉ hiện khi có dữ liệu)` | `24:439` | Viewport (Desktop, Mobile) | — | |
| `Admin/Sidebar` | trên page Admin | — | — | Chỉ render cho admin. Badge = số đơn chờ duyệt role. |

Các component dựng trước khi chốt style (`Toast`, `ProviderButton`, `LessonItem`, `CourseCard`, `Table/Row`, `Modal/Login`, `Skeleton`, `EmptyState`, `ErrorState`) đã đổi màu theo token mới, nhưng chưa được rà lại bố cục theo style đã duyệt. Chúng sẽ được rà khi thiết kế các màn dùng tới.

Chưa có component: Nav (khách / đã đăng nhập / admin), Nav/MobileMenu, Footer, bảng + form CRUD tổng quát. Trên Landing, Nav, header dính và footer đang được vẽ trực tiếp.

## Quy tắc UI

- **Dark only.** Nền `--color-bg-base`. Thẻ dùng surface graphite và viền trắng mờ. Chữ trắng.
- **Glow chỉ để trang trí.** Quầng sáng, đốm sáng và vignette đặt bằng `::before` hoặc `::after`, hoặc phần tử có `aria-hidden="true"` và `pointer-events: none`. Không đặt glow mạnh ngay sau chữ nhỏ. Chữ nhỏ trên ảnh phải có lớp phủ tối phía dưới.
- **Tương phản AA.**
  - Chữ thường ≥ 4.5:1, chữ lớn ≥ 3:1.
  - `--color-text-muted` là màu tối thiểu cho chữ cần đọc.
  - `--color-text-ghost` và `--color-text-disabled` không dùng cho nội dung cần đọc. Riêng câu sứ mệnh: nội dung đầy đủ phải đọc được qua screen reader, và khi reduced motion thì hiện trắng luôn.
- **Mobile-first.** Phần lớn người dùng vào bằng điện thoại. Viết style gốc cho 390px, mở rộng bằng `min-width: 768px` và `min-width: 1440px`. Vùng chạm ≥ 44px. Bộ lọc và tab cuộn ngang trên mobile.
- **Focus.** Dùng `:focus-visible` với `--focus-ring` (vàng 2px, cách 2px). Không bỏ outline mà không có thay thế. Modal và drawer phải bẫy focus và trả focus về nút đã mở chúng. Esc đóng.
- **Motion.** Easing `cubic-bezier(.22, 1, .36, 1)`. Khi `prefers-reduced-motion: reduce`:
  - Tắt scroll-reveal; chữ hiện trắng ngay.
  - Tắt cảnh sea và dùng ảnh tĩnh.
  - Tường ảnh đứng yên.
  - Skeleton không nhấp nháy.
- **Cảnh sea (WebGL).**
  - Lazy-load khi gần tới viewport.
  - Cần WebGL2. Không có WebGL2, hoặc khi reduced motion, thì dùng ảnh tĩnh (như landing cũ: `html.static`).
  - Không chặn hiển thị chữ.
- **Trạng thái dữ liệu.** Mỗi vùng tải dữ liệu có đủ bốn trạng thái:
  - Loading: `Skeleton` đúng bố cục thật, kèm `aria-busy="true"`.
  - Rỗng: `EmptyState` nói rõ vì sao rỗng và có một hành động tiếp theo.
  - Lỗi: `ErrorState` với nút Thử lại, `role="alert"`.
  - Thành công.
  Toast: thành công dùng `role="status"` và tự ẩn sau 5 giây; lỗi dùng `role="alert"` và không tự ẩn.
- **Link ngoài.** Ứng tuyển (https://hire.dsuc.fun), Event (https://luma.com/superteamdut), Hackathon (https://superteam.fun/earn), Fanpage, X và link đối tác:
  - Mở tab mới với `target="_blank" rel="noopener"`.
  - Có icon ↗ (`Icon/external-link`), không dùng ký tự ↗ trong chữ.
- **Ngôn ngữ.** Nội dung tiếng Việt có dấu là mặc định. Kiểm tra chữ có dấu ở mọi cỡ, nhất là chữ in hoa (Ổ, Ễ, Ặ…).
- **Không có:** feed, bình luận, chat, leaderboard, điểm, quỹ CLB, form ứng tuyển tự build, ô đăng ký email.

## Hành vi có điều kiện

- **Section · Số liệu** chỉ render khi bảng số liệu có ít nhất 1 dòng đang bật "Hiện".
  - Tối đa 6 ô, sắp theo cột thứ tự.
  - Nhãn VI hoặc EN theo ngôn ngữ trang.
  - Vị trí: sau mục Bốn chương.
- **Section · Đối tác** chỉ render khi bảng đối tác có ít nhất 1 dòng đang bật "Hiện".
  - Mỗi ô là logo bọc trong link mở tab mới.
  - Vị trí: sau mục Hoạt động.
- **Link "Tác động" và "Đối tác"** trong nav dọc ở hero, header dính, menu mobile và footer chỉ hiện khi section tương ứng đang hiện. "Tác động" tương ứng với Section · Số liệu.
  - Trên frame Figma hiện tại, các link này vẫn đang vẽ cố định; sẽ được đánh dấu là mục có điều kiện ở đợt cập nhật Figma tới.
- **Mục "Quản trị"** (nav và menu) và toàn bộ `/admin/*` chỉ hiện khi người dùng là member có position `president`, `vice_president` hoặc `corelead`. Người khác vào `/admin/*` thì thấy trang 403.
- **Member spotlight** chỉ có ở HOME (đã đăng nhập), không có trên Landing khách.

## Route ↔ node Figma

| Route | Trạng thái | Desktop 1440 | Mobile 390 |
|---|---|---|---|
| `/` (khách) | Đã duyệt | [`20:2`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=20-2) | [`23:108`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=23-108) |
| `/` section Số liệu (có điều kiện) | Đã duyệt | [`24:436`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=24-436), variant Desktop | `24:436`, variant Mobile |
| `/` section Đối tác (có điều kiện) | Đã duyệt | [`24:439`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=24-439), variant Desktop | `24:439`, variant Mobile |
| `/admin/content` tab Số liệu | Đã duyệt | [`27:746`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=27-746); drawer sửa [`27:69`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=27-69); rỗng [`27:630`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=27-630) | — (chỉ desktop ở vòng này) |
| `/admin/content` tab Đối tác | Đã duyệt | [`27:928`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=27-928); drawer thêm [`27:365`](https://www.figma.com/design/22qHF6vq8Wjn9BSruAQZKe?node-id=27-365) | — |
| Modal đăng nhập | Component, chưa rà theo style | `8:612` Viewport=Desktop | `8:612` Viewport=Mobile |
| `/` (đã đăng nhập, HOME) | Chưa thiết kế | | |
| `/profile`, `/profile/edit` | Chưa thiết kế | | |
| `/members`, `/members/[handle]` | Chưa thiết kế | | |
| `/academy`, `/academy/[course]`, `/academy/[course]/[lesson]`, quiz / nộp bài, chứng chỉ | Chưa thiết kế | | |
| `/admin/roles`, `/admin/users`, `/admin/data/[table]`, `/admin/courses`, `/admin/audit` | Chưa thiết kế | | |
| 403, 404 | Chưa thiết kế | | |

Tên route ở các dòng "Chưa thiết kế" chỉ là đề xuất; khi code có thể đổi.

## Nội dung và ảnh tạm

Những thứ sau trong Figma là giữ chỗ, cần thay trước khi ra production:

- **Minh hoạ Đà Nẵng trong thẻ footer.** Đây là ảnh tạm tạo tự động, có nhãn "ẢNH TẠM · CẦN THAY" trên frame. Cần thay bằng ảnh hoặc minh hoạ thật.
- **Số liệu.** Trên section và landing đang để "—". Trong bảng Admin, các số `120+`, `40+`, `15`, `8` là dữ liệu mẫu, không phải số thật.
- **Đối tác.** Ô "Logo đối tác" là giữ chỗ. Tên đối tác trong bảng Admin là dữ liệu mẫu.
- **Câu chữ.** Tiêu đề hero, câu sứ mệnh, chú thích bốn chương và nội dung FAQ là bản nháp, chủ dự án có thể sửa.
- **Ảnh CLB.** Ảnh `assets/act-01…09` lấy từ landing cũ.
- **Tường ảnh cong ở mục Hoạt động.** Trong Figma chỉ mô phỏng bằng kích thước và độ mờ. Trong code làm bằng CSS 3D (`perspective`, xoay theo trục Y) và tự trôi chậm.
- **Lưới chấm thay cho grain.** Có thể thêm grain bằng noise SVG khi code.

# DSUC · DUT Superteam University Club

Landing page tuyển thành viên của DUT Superteam University Club (Đại học Bách khoa, Đại học Đà Nẵng).

Bản chính thức: https://hire.dsuc.fun

Trang tĩnh trong thư mục `legacy/`: một file `index.html` và thư mục `assets/`. Không cần build. Bản này chỉ để tham khảo, không phát triển thêm.

- Xem thử trên máy: `cd legacy && python3 -m http.server 8080` rồi mở http://localhost:8080
- Link form ứng tuyển: sửa `FORMS` ở đầu thẻ `<script>` trong `index.html`
- Bản tiếng Anh: sửa `STR.en` ngay dưới `FORMS`. Mỗi key khớp với một `data-i18n` trong HTML; tiếng Việt thì sửa thẳng trong HTML, trừ các dòng do JavaScript tự viết (dòng trạng thái ở góc, tên các chương, tiêu đề đơn) nằm trong `STR.vi`. Link mở thẳng bản tiếng Anh: https://hire.dsuc.fun/?lang=en
- Hình ảnh và video được tạo bằng AI.

## The sea

The whole page is one WebGL scene drawn in Three.js (`src/sea.js`): a sea of light points the camera flies over, nine chapters, and the free points gather into a shape at each one (01, 02, 03, the map of Viet Nam with Hoàng Sa and Trường Sa, 04, 05, the last ring).
Scroll, swipe, arrow keys or the ticks at the bottom move between chapters. `#c0` to `#c8` in the URL open a chapter directly.
`assets/sea.js` is that file bundled with three, minified. After editing the source, rebuild:

    cd legacy
    npm i --no-save three@0.186.1 esbuild
    npx esbuild src/sea.js --bundle --minify --format=esm --outfile=assets/sea.js

Browsers without WebGL2, and anyone with reduced motion on, get the same words as a plain scrolling page (`html.static`).

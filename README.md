# DSUC · DUT Superteam University Club

Landing page tuyển thành viên của DUT Superteam University Club (Đại học Bách khoa, Đại học Đà Nẵng).

Bản chính thức: https://hire.dsuc.fun

Trang tĩnh: một file `index.html` và thư mục `assets/`. Không cần build.

- Xem thử trên máy: `python3 -m http.server 8080` rồi mở http://localhost:8080
- Link form ứng tuyển: sửa `FORMS` ở đầu thẻ `<script>` trong `index.html`
- Hình ảnh và video được tạo bằng AI.

## The galaxy hero

The hero is drawn live in Three.js (`src/galaxy.js`, about 95k light points; 42k on phones).
`assets/galaxy.js` is that file bundled with three, minified. After editing the source, rebuild:

    npm i --no-save three@0.186.1 esbuild
    npx esbuild src/galaxy.js --bundle --minify --format=esm --outfile=assets/galaxy.js

Browsers without WebGL2 get the text-only story instead (`html.no-gl`).

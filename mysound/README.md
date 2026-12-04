# MY SOUND

Trình phát nhạc cá nhân: nhạc nằm trên Supabase, lời bài hát đồng bộ, chạy trên web và (sắp tới) thành app desktop Windows.

## Cấu trúc

```
web/                 ← toàn bộ app web (đây là thứ được đưa lên host)
  index.html
  css/styles.css
  js/platform.js     nhận diện web / desktop
  js/vendor/         thư viện Supabase 2.45.4 nhúng sẵn (không còn tải từ CDN)
  js/app.js          lõi: đăng nhập, thư viện, player, nhập nhạc thông minh
  js/lyrics.js       lời bài hát đồng bộ (LRC / Enhanced LRC / lời thường)
  js/tools.js        hẹn giờ tắt, lặp A-B, âm lượng logarit
  js/keys.js         Media Session + phím tắt
  js/boot.js         hiệu ứng nền + khởi động phiên đăng nhập
  js/pwa.js          đăng ký service worker, nút “Cài app”, báo ngoại tuyến (nạp sau cùng)
  sw.js              service worker (lưu giao diện, KHÔNG lưu nhạc)
  manifest.webmanifest, icons/   cấu hình PWA và biểu tượng
tools/make_icons.py  tạo lại biểu tượng từ web/favicon.svg
lyrics.sql           bảng `lyrics` cho Supabase (chạy 1 lần)
tests/               bộ kiểm thử tự động (xem bên dưới)
```

**Thứ tự nạp script trong `index.html` rất quan trọng** (các file dùng chung biến toàn cục của `app.js`):
`platform → supabase → app → lyrics → tools → keys → boot → pwa`.

## Cấu hình
Ba dòng đầu của `web/js/app.js`: `SB_URL`, `SB_KEY` (khoá **anon/publishable**, không bao giờ dùng `service_role`), `OWNER` (email chủ thư viện).

## Đưa lên host (giai đoạn hiện tại)
Giống trước đây, nhưng giờ là **cả thư mục**: tải **nội dung** của thư mục `web/` (index.html, css/, js/, các ảnh) lên gốc repo GitHub Pages / Netlify / Cloudflare Pages. Không cần chạy thêm SQL nếu bảng `lyrics` đã tạo.

## Kiểm thử
Cần Python 3, `pip install playwright`, `playwright install chromium`, và `ffmpeg`.
```
sh tests/make_fixtures.sh     # tạo 2 file MP3 thử nghiệm
python tests/run_all.py       # chạy tất cả (137 kiểm tra)
```
Các test dùng Supabase giả lập và MP3 thật trong Chromium. Chúng KHÔNG thay thế việc thử bằng tài khoản Supabase thật sau mỗi lần phát hành.

## PWA (cài như ứng dụng)
- Mở trang bằng Chrome/Edge: nút cài hiện ở thanh địa chỉ, hoặc trong bảng ⏱ → mục “Ứng dụng”. iPhone: Chia sẻ → “Thêm vào MH chính”.
- Service worker dùng chiến lược **mạng trước**: online thì luôn nhận bản mới nhất, nên triển khai bản mới **không cần làm gì thêm**. Chỉ khi mất mạng hoặc mạng chậm quá 4 giây mới dùng bản đã lưu.
- **Ngoại tuyến chỉ mở được giao diện.** Nhạc nằm trên Supabase nên không phát được khi mất mạng (nghe ngoại tuyến là giai đoạn 3).
- Service worker **không bao giờ** lưu nhạc, và bỏ qua mọi request tới Supabase / LRCLIB.
- Thêm hoặc đổi tên file giao diện: cập nhật danh sách `SHELL` trong `sw.js` và đổi `VERSION`.
- Đổi logo: sửa `web/favicon.svg` rồi chạy `python tools/make_icons.py`.
- Không đăng ký service worker khi chạy trong app desktop (Tauri).

## Cập nhật thư viện Supabase
`npm pack @supabase/supabase-js@<phiên bản>` rồi chép `package/dist/umd/supabase.js` và `591.supabase.js` vào `web/js/vendor/`. Chạy lại bộ test.
SHA-256 của bản hiện tại (2.45.4): `8596965fe918e656600a1b568d3a168f5c0d3d22a600886bb6f44a6555db01e7`.

## Lộ trình
- [x] Giai đoạn 0: tách file, nhúng thư viện, đưa bộ test vào repo
- [x] Giai đoạn 1: PWA (cài từ Chrome/Edge)
- [ ] Giai đoạn 2: vỏ desktop Tauri 2 cho Windows (build bằng GitHub Actions)
- [ ] Giai đoạn 3: tính năng riêng desktop (khay hệ thống, phím media toàn cục, ngoại tuyến)
- [ ] Giai đoạn 4: tự đóng gói và tự cập nhật

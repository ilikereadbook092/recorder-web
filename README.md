# 🎥 Recorder Web — Ghi âm & Quay màn hình

Ứng dụng **web** ghi lại bài học Zoom (hoặc bất kỳ nội dung nào trên màn hình) và ghi âm, chạy trực tiếp trên trình duyệt điện thoại/máy tính. **Không cần cài app, không thư viện ngoài** → nhẹ nhất có thể.

## ✨ Tính năng

| Tính năng | Mô tả |
|---|---|
| 🖥️ **Quay màn hình** | Ghi lại toàn bộ màn hình (kể cả khi đang dùng app Zoom trên Android), kèm tùy chọn tiếng micro |
| 📷 **Camera nhỏ (hình tự quay)** | Bật tùy chọn → chèn khung tròn camera trước (lật gương) vào góc video, **có luôn trong file tải về** |
| 🎙️ **Chỉ ghi âm** | Thu tiếng micro, gọn nhẹ, hợp để nghe lại bài giảng |
| ⏸️ **Tạm dừng / Tiếp tục** | Tạm nghỉ giữa chừng mà không mất đoạn đã ghi |
| 🪶 **3 mức chất lượng** | Chọn giữa dung lượng siêu nhẹ ↔ nét cao, có ước lượng MB/phút ngay trên giao diện |
| ⬇️ **Tải về ngay** | Xem trước + tải file với tên tự động dạng `quay-man-hinh_20261220_143005.mp4` |

## 📦 Định dạng đầu ra (tối ưu dung lượng)

App tự động chọn định dạng **quen thuộc, nhẹ nhất** mà trình duyệt hỗ trợ:

1. **MP4 (H.264 + AAC)** — ưu tiên số 1: mở được trên mọi thiết bị, dung lượng tốt.
2. **WebM (VP9/VP8 + Opus)** — dự phòng nếu trình duyệt chưa hỗ trợ ghi MP4.

> 💡 *Về MP3:* MediaRecorder của trình duyệt **không mã hóa trực tiếp MP3**. Với âm thanh, app dùng **AAC** (trong MP4) — chất lượng tương đương, nhẹ hơn và cũng cực kỳ phổ biến. Nếu thực sự cần MP3, có thể xuất thêm bằng công cụ chuyển đổi (xem cuối trang).

## ⚠️ Giới hạn cần biết

- **Cần HTTPS hoặc `localhost`**: trình duyệt chỉ cho phép micro/màn hình trên các môi trường bảo mật này.
- **Android (Chrome) & máy tính**: quay màn hình hoạt động tốt.
- **iPhone/iPad (Safari)**: **chưa hỗ trợ quay màn hình qua web** → chỉ dùng được chế độ *Chỉ ghi âm*. (iOS có sẵn tính năng *Ghi lại màn hình* trong Trung tâm điều khiển nếu cần.)
- Khi được hỏi chia sẻ **"Toàn bộ màn hình"** hay **"Một tab"**, hãy chọn đúng nội dung cần ghi.

## 🚀 Chạy thử trên máy tính (localhost)

Vì cần môi trường bảo mật, hãy chạy một server nhỏ (không cần cài gì thêm nếu đã có Python/Node):

```bash
# Cách 1 — Python (có sẵn hầu hết máy)
cd zoom-recorder-web
python3 -m http.server 8000
# Mở trình duyệt: http://localhost:8000

# Cách 2 — Node.js
cd zoom-recorder-web
npx serve .
```

> `localhost` được trình duyệt coi là "an toàn" nên dùng được ngay.

## 📱 Dùng trên điện thoại (cần HTTPS)

Điện thoại không thể dùng `localhost` của máy tính, nên bạn cần đưa app lên **HTTPS**. Các cách miễn phí, nhanh gọn:

### Cách A — GitHub Pages (khuyên dùng, ổn định lâu dài)
1. Tạo repo mới (ví dụ `recorder-web`) trên GitHub, đẩy toàn bộ thư mục này lên.
2. Vào **Settings → Pages** → chọn nhánh `main` (root) → **Save**.
3. Chờ 1–2 phút, app sẽ có địa chỉ `https://<tên-bạn>.github.io/recorder-web/`.
4. Mở địa chỉ đó trên điện thoại → cho phép micro/màn hình → dùng được.

### Cách B — Kéo-thả lên Netlify / Vercel / Cloudflare Pages
- **Netlify Drop** (`app.netlify.com/drop`): kéo cả thư mục `zoom-recorder-web` vào → có ngay link HTTPS.
- **Cloudflare Pages** / **Vercel**: kết nối repo → deploy tự động.

### Cách C — Tận dụng máy tính trong cùng Wi‑Fi (thử nhanh, không cần mạng)
```bash
# Tìm IP máy tính (VD: 192.168.1.10), rồi trên điện thoại mở:
http://192.168.1.10:8000
```
> ⚠️ Cách này là **HTTP** nên trình duyệt có thể **chặn micro/màn hình**. Chỉ dùng để xem giao diện; muốn ghi thật vẫn nên dùng HTTPS (Cách A/B).

## 🗂️ Cấu trúc dự án

```
zoom-recorder-web/
├── index.html        # Giao diện + cấu trúc trang
├── css/
│   └── style.css     # Style mobile-first, nền tối, không framework
├── js/
│   └── app.js        # Logic ghi (MediaRecorder), chọn định dạng, tải file
└── README.md         # Hướng dẫn này
```

## 🔧 Cách hoạt động (tóm tắt kỹ thuật)

- **`navigator.mediaDevices.getDisplayMedia()`** → lấy luồng màn hình.
- **`navigator.mediaDevices.getUserMedia()`** → lấy luồng micro.
- Ghép video màn hình + audio micro thành một `MediaStream`.
- **`MediaRecorder`** nén theo bitrate đã chọn (`videoBitsPerSecond` / `audioBitsPerSecond`) và xuất blob.
- Blob được tạo thành link tải xuống với đuôi `.mp4` hoặc `.webm` phù hợp.

## ➕ Gợi ý nâng cấp (nếu cần sau này)

- **Xuất MP3**: dùng `lamejs` (WASM/JS) để chuyển audio → MP3.
- **Hẹn giờ / ghi theo lịch**: dùng Page Visibility + Notification.
- **PWA**: thêm manifest + service worker để "cài" như app thật, mở ngoại tuyến giao diện.

---
*Made with ❤️ — ưu tiên đơn giản, nhẹ nhàng và chạy được ngay.*

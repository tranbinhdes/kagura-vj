<div align="center">

# 🎛️ KAGURA VJ — Phần mềm Trình diễn Visual DJ/VJ Thời Gian Thực 60 FPS

**Miễn phí trọn đời · Mã nguồn mở giấy phép MIT · 100% Offline & Không thu thập dữ liệu**

[![Release](https://img.shields.io/github/v/release/tranbinhdes/kagura-vj?style=for-the-badge&color=e85d3f&label=Phiên%20bản%20mới%20nhất)](https://github.com/tranbinhdes/kagura-vj/releases/latest)
[![License: MIT](https://img.shields.io/badge/Giấy%20phép-MIT%20(Free%20Trọn%20Đời)-22c55e?style=for-the-badge)](./LICENSE)
[![Platform](https://img.shields.io/badge/Nền%20tảng-Windows%20%7C%20macOS%20%7C%20Linux-3b82f6?style=for-the-badge)](https://github.com/tranbinhdes/kagura-vj/releases)
[![Engine](https://img.shields.io/badge/Engine-Rust%20%2B%20Tauri%20v2%20%2B%20WebGL2-8b5cf6?style=for-the-badge)](#kiến-trúc--công-nghệ)

**[⬇️ Tải về ngay (Tất cả phiên bản)](https://github.com/tranbinhdes/kagura-vj/releases) · [✨ Tính năng nổi bật](#-tính-năng-nổi-bật) · [🖼️ Hình ảnh thực tế](#-hình-ảnh-thực-tế) · [🛠️ Tự biên dịch từ mã nguồn](#-tự-biên-dịch-từ-mã-nguồn)**

</div>

---

## 🌟 Giới thiệu

**KAGURA VJ** là phần mềm tạo và điều khiển hình ảnh sân khấu (Live Visuals / VJing) viết bằng **Rust + Tauri v2 + WebGL2 (GLSL ES 3.00) + React + TypeScript**, được thiết kế dành riêng cho **DJ, VJ, Club, Bar, Sự kiện âm nhạc và Livestream**.

Phần mềm **miễn phí trọn đời (100% Free Forever)** theo giấy phép **[MIT License](./LICENSE)** — không watermark, không khóa tính năng, không quảng cáo, hoạt động mượt mà **60 FPS** ngay cả trên laptop dùng card đồ họa tích hợp **Intel UHD / Iris iGPU**.

---

## ⬇️ Tải về & Phát hành (Tất cả phiên bản)

> 👉 Xem toàn bộ danh sách phát hành & lịch sử cập nhật tại: **[GitHub Releases — Tất cả phiên bản](https://github.com/tranbinhdes/kagura-vj/releases)**

| Phiên bản / Hệ điều hành | Mô tả | Link tải trực tiếp (`v2.5.3`) |
|---|---|---|
| **Windows — Bản Gọn Nhẹ (Neural AI Offline)** | Trình cài đặt 1-click (~7 MB), tích hợp sẵn Embedded Neural AI chạy **100% offline**, không cần mạng hay Ollama | [Tải KAGURA-VJ-v2.5.3-Windows-Setup-Neural-AI.exe](https://github.com/tranbinhdes/kagura-vj/releases/download/v2.5.3/KAGURA-VJ-v2.5.3-Windows-Setup-Neural-AI.exe) |
| **Windows — Bản Đầy Đủ (Full Local AI)** | Trình cài đặt 1-click (~7 MB), hỗ trợ cả Embedded Neural AI + tự cài **Ollama Local LLM** (`qwen2.5:3b` / `llama3.2`) | [Tải KAGURA-VJ-v2.5.3-Windows-Setup-Full-Local-AI.exe](https://github.com/tranbinhdes/kagura-vj/releases/download/v2.5.3/KAGURA-VJ-v2.5.3-Windows-Setup-Full-Local-AI.exe) |
| **macOS & Linux — Bộ cài 2 phiên bản** | Script cài đặt tự động cho macOS (Apple Silicon & Intel) và Linux (Ubuntu/Debian/Fedora/Arch) | [Tải KAGURA-VJ-v2.5.3-macOS-Linux-Installers.zip](https://github.com/tranbinhdes/kagura-vj/releases/download/v2.5.3/KAGURA-VJ-v2.5.3-macOS-Linux-Installers.zip) |
| **Tất cả phiên bản (Archive)** | Toàn bộ lịch sử phát hành từ các bản trước đến mới nhất | [Xem tất cả Releases](https://github.com/tranbinhdes/kagura-vj/releases) |

> 💡 **Tự động quét bản mới**: Từ `v2.5.2`, mỗi lần mở KAGURA VJ, phần mềm sẽ tự động kiểm tra phiên bản mới từ GitHub Releases (im lặng khi offline để không ảnh hưởng buổi diễn) và hiện thông báo tải về 1-click ngay khi có bản cập nhật mới.

---

## 🆕 Có gì mới (Changelog)

### `v2.5.3` *(Mới nhất · 2026)*
- **🖥️ Sửa triệt để lỗi đơ cửa sổ Stage khi F11 Toàn màn hình**: Gỡ bỏ cờ `desynchronized: true` gây kẹt DWM DirectComposition trên WebView2/iGPU, đồng thời chuyển lệnh `close_stage` và `set_stage_fullscreen` sang `async` chống deadlock nút Thu nhỏ/Đóng và phím Esc/F11.
- **✨ Sửa triệt để lỗi cháy trắng Bloom trên shader nền sáng (`Sunrise Prism God-Rays`, `Secret Sky`)**: Chuẩn hóa 4-tap Kawase Bloom (`* 0.25`), lọc vùng highlight vượt `0.72` kết hợp giảm tải tự động trên nền sáng và **Soft HDR Highlight Roll-off**.
- **📐 Sửa cắt đáy cột trái Control Deck**: Cho phép cuộn mượt & tự động thu gọn padding ở chiều cao cửa sổ <= 850px (1080p@125% DPI).
- **🎬 Sửa lỗi đè chữ & nhân bản `carousel_orbit_3d`**: Chuyển chữ tuần tự 1 lớp (`destination-in`) và thiết kế lại `carousel_orbit_3d` thành 1 chữ sắc nét + vòng quỹ đạo 3D.
- **🔒 Hoàn thiện bảo mật GitHub**: Thêm [SECURITY.md](./SECURITY.md), bật Private Vulnerability Reporting, Dependabot Alerts và CodeQL.

### `v2.5.2`
- **🎵 Đồng bộ 100% theo Phổ sóng After Effects 64 băng (`spectrum64` + `peakHold64`)**: Cô lập tuyệt đối nhịp đập theo **Drum & Bass (20–185 Hz)** cho Nền WebGL2, Chữ/Logo 2D và CSS Visual Engine — **0% nhiễu vocal/piano/guitar/snare**.
- **🎬 Chuyển cảnh Visual & Chữ khớp nhịp nhạc theo BPM thực**:
  - Khóa thời lượng chuyển nền theo BPM thực (`2 beats` cho Crossfade, `1 beat` cho Manga Wipe, micro-snap `1/5 beat` khi Drop) kèm **Luma-Weighted Smootherstep + Energy Bridge (+6%)**.
  - Chuyển hiệu ứng Chữ/Logo theo cơ chế tuần tự 1 lớp (`Out → Swap → In`) với mặt nạ alpha `destination-in` — mượt theo nhịp và **0% đè chữ**.
- **🔤 11 Hiệu ứng Chữ & Logo hiện đại 2026**: Thay thế hiệu ứng chữ dọc & hiệu ứng cũ bằng 11 hiệu ứng tinh gọn (`Liquid Glass`, `Kinetic Split`, `Velvet Halo`, `Titanium Edge`, `Spotlight Sweep`, `Pulse Underline`, `Orbit Halo`, `Mirror Deck`, `Prism Frame`, `Sub Shockwave`, `Studio Clean`) và thiết kế lại `carousel_orbit_3d` thành vòng quỹ đạo 3D 1 chữ sắc nét.
- **⚡ Tối ưu 60 FPS trên iGPU & 1080p F11**: 4-tap Kawase Bloom chuẩn hóa chống cháy sáng nền pastel/god-rays (kèm Soft HDR Roll-off), 1-tap idle fast-path, gamma `sqrt` phần cứng, tắt Depth/Stencil ẩn, tự nhường GPU từ Preview cho Stage và cân chỉnh cột trái chống cắt đáy trên màn hình DPI 125%.
- **🛡️ Chống tự động crash toàn diện**: Win32 Single-Instance Mutex (chặn lỗi khóa WebView2 `0x800700AA`), Rust Panic Log Hook, React ErrorBoundary 1-click khôi phục và `try/catch` toàn bộ vòng render.
- **🔄 Tự động quét bản mới & Bộ cài/gỡ 1-click tối giản**: Tự kiểm tra bản mới mỗi lần mở app, bộ cài 1-click tự tạo thư mục con `\KAGURA-VJ` và bộ gỡ an toàn theo manifest.

---

## 🖼️ Hình ảnh thực tế

### 1. Bảng điều khiển Control Deck (5 Tab gọn gàng · Song ngữ Việt / Anh)
![KAGURA VJ Control Deck](docs/images/control-deck.png)

### 2. Bộ sưu tập Visual sân khấu WebGL2 & STMPD Mainstage
![STMPD Mainstage Visuals](docs/images/stmpd-visuals-showcase.png)

### 3. Sân khấu Cyberpunk & Euphoric 60 FPS (F11 Fullscreen)
| Cyberpunk Stage | Euphoric Stage |
|---|---|
| ![Cyberpunk Stage](docs/images/stage-cyberpunk.png) | ![Euphoric Stage](docs/images/stage-euphoric.png) |

### 4. Hiệu ứng Chữ & Logo sắc nét trên nền sáng/tối (106 hiệu ứng tinh tuyển)
![Text and Logo Effects](docs/images/text-logo-effects.png)

---

## ✨ Tính năng nổi bật

- **🎵 Phân tích âm thanh chuẩn Phổ sóng After Effects 64 băng (`spectrum64` + `peakHold64`)**:
  - Thu âm trực tiếp từ âm thanh hệ thống (**Windows WASAPI Loopback**), Microphone/Mixer, hoặc chế độ Demo.
  - Cô lập tuyệt đối dải **Drum (Kick) & Bass (20–185 Hz)** để nền, chữ và logo chỉ đập nhịp đúng theo tiếng trống và bass — **0% nhiễu vocal, piano, guitar hay snare**.
  - Tuỳ chỉnh mượt độ mạnh/nhẹ (`Tắt / Nhẹ / Vừa / Mạnh / AI`) và độ hồi mượt (`bgRelease`) riêng cho cả Nền và Chữ/Logo.
- **🌌 238 Visual Nền WebGL2 (GLSL ES 3.00)**:
  - Chia theo 6 sắc thái âm nhạc (`Zen`, `Cyberpunk`, `Action`, `Euphoric`, `Dark`, `Retro`) kèm bộ sưu tập **72 shader STMPD RCRDS Mainstage**.
  - Chuyển cảnh ngẫu nhiên không lặp (**Fisher-Yates Shuffle Bag**) và 9 hiệu ứng **Post-FX** (`Bloom`, `Clean`, `Glitch`, `Kaleidoscope`, `Anime Cel`, `Drop Warp`, `Drop Laser`, `Drop Prism`, `Drop Strobe`) có chế độ **An toàn Strobe (≤ 3 Hz)**.
- **🔤 106 Hiệu ứng Chữ & Logo hiện đại 2026**:
  - Hỗ trợ hiển thị **Tên DJ + Dòng phụ** hoặc tải lên **Logo PNG/SVG** với tốc độ vẽ `< 0.2 ms/frame` (0 `shadowBlur`, không giật lag).
  - Bao gồm bộ hiệu ứng hiện đại 2026 (`Liquid Glass`, `Kinetic Split`, `Velvet Halo`, `Titanium Edge`, `Spotlight Sweep`, `Pulse Underline`, `Orbit Halo`, `Mirror Deck`, `Prism Frame`, `Sub Shockwave`, `Studio Clean`) cùng bộ STMPD Mainstage.
- **🤖 AI VJ Co-Pilot Thông Minh (Có nút bật/tắt AI độc lập cho từng mục)**:
  - **Embedded Neural AI** tích hợp sẵn trong binary (0 ms khởi động, 100% offline) hoặc kết nối **Local Ollama LLM**.
  - Tự động nhận diện cấu trúc bài nhạc (`Intro → Verse → Buildup → Drop → Chorus → Breakdown`) và điều phối visual, màu sắc, hiệu ứng chuyển cảnh, độ đập chữ theo nhạc.
- **🖥️ Xuất Màn Hình Sân Khấu Độc Lập (F11 Fullscreen · 60 FPS trên iGPU)**:
  - Tách riêng cửa sổ **Stage Output** kéo thả sang màn hình phụ/máy chiếu/LED và bấm `F11` bung toàn màn hình mượt mà.
  - Tối ưu sâu cho card tích hợp Intel UHD/Iris (4-tap Kawase Bloom, 1-tap idle path, tắt depth/stencil thừa, tự nhường GPU từ Preview sang Stage).
- **🔄 Tự động kiểm tra cập nhật & Bộ cài/gỡ 1-click an toàn**:
  - Tự động quét phiên bản mới mỗi lần mở app và cho phép bấm kiểm tra thủ công trong mục **Giới thiệu**.
  - Bộ cài Windows 1-click tự động tạo thư mục con `\KAGURA-VJ`, kèm bộ gỡ cài đặt theo manifest an toàn tuyệt đối (không bao giờ xóa nhầm tệp cá nhân).

---

## 🛠️ Tự biên dịch từ mã nguồn

Yêu cầu: **Node.js 20+**, **Rust (stable)** và **WebView2 Runtime** (có sẵn trên Windows 10/11).

```bash
# 1. Clone dự án
git clone https://github.com/tranbinhdes/kagura-vj.git
cd kagura-vj

# 2. Cài đặt dependencies & build frontend
npm install
npm run build

# 3. Biên dịch ứng dụng Tauri v2 (Rust release)
cd src-tauri
cargo build --release
```

Đóng gói 2 bộ cài đặt Windows `.exe` tự động:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-release-installers.ps1
```

---

## 📄 Giấy phép & Bản quyền

Dự án được phát hành **miễn phí trọn đời** theo giấy phép **[MIT License](./LICENSE)** — bạn hoàn toàn tự do sử dụng cho cá nhân, trình diễn thương mại, sửa đổi và chia sẻ lại mã nguồn.

**Tác giả**: Trần Bình (`© 2026 Trần Bình`) — [github.com/tranbinhdes/kagura-vj](https://github.com/tranbinhdes/kagura-vj)

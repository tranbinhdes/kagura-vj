# KAGURA VJ v3.1.1 — 100% Pure Rust GPU Visual Performance Engine

**Created by Trần Bình** · *Zero WebView2 · Zero Browser Overhead · 60 FPS Native `wgpu` (DX12 / Metal / Vulkan)*

![KAGURA VJ v3.1.1 Control Deck](docs/images/kagura-v3-control-scenes.png)

> **KAGURA VJ v3.1.1** là phần mềm trình diễn thị giác sân khấu (DJ / VJ Live Visual Engine) viết **100% bằng Rust thuần (`eframe` + `wgpu` + `cpal` + `rustfft` + `symphonia`)**, loại bỏ hoàn toàn WebView2 / Electron / Node.js để đạt tốc độ phản hồi tức thì, chạy mượt 60 FPS kể cả trên iGPU 4 GB VRAM và tương thích đa nền tảng **Windows · macOS · Linux**.

---

## Điểm nổi bật của v3.1.1 (Pure Native Rust)

- **Lõi Đồ Hoạ GPU `wgpu` Dual-FBO `Rgba16Float` HDR**:
  - **268 Shader GPU Độc Bản** (`238` cảnh gốc + `30` World-Tour DJ Master Shaders — đã loại bỏ 100% bản sao trùng lặp GLSL và khử triệt để lỗi đường kẻ nhiễu FMA trên DX12 bằng băm số nguyên 32-bit PCG).
  - **13 Cảnh Nhân Vật Anime Key-Art** (dựng hình khối đặc ruột giải phẫu `sdUnevenCapsule` + `smin`, ánh sáng rim-light sắc nét).
  - **103 Kiểu Chuyển Cảnh GPU**, **109 Chế Độ Hậu Kỳ Post-FX**, **54 Kiểu Bùng Nổ Drop Impact**.
- **Lớp Phủ Chữ & Logo Thuần Khiết 100%**:
  - **106 Hiệu Ứng Typography & Logo** thuần túy (không khung tối, không hộp nền mờ che cảnh), hỗ trợ SVG/PNG + Logo Torii mẫu, viền `#040610` chống chìm chữ và lưu thương hiệu thủ công (`Lưu Chữ & Logo`).
  - **20 Nút Hype Sân Khấu** (`4×5` bàn phím nóng `Q–T · Y–P · A–G · H–;`).
- **Âm Học After Effects 64 Dải & Bắt Nhịp Chính Xác**:
  - **4 Nguồn Âm Thanh**: System Loopback (**WASAPI** trên Windows · **CoreAudio / BlackHole** trên macOS · **PipeWire / PulseAudio / ALSA** trên Linux), Micro / Line-in, Bộ phát Demo 128 BPM nội bộ và **Trình phát Mixset MP3/WAV/FLAC/OGG/AAC** tích hợp sẵn.
  - Phổ 64 dải Logarit (`20 Hz – 16 kHz`) + `Peak-Hold`, lọc sạch dải `Sub + Kick + Bass` (`20–215 Hz`, `0.0000` rò rỉ vocal/snare) và tự đồng bộ `128 BPM` ngay cả trên tiếng trống 808 đảo phách.
- **Đạo Diễn AI & Chống Lặp / Chống Giật Hình**:
  - **3 Backend AI**: Mạng nơ-ron nhúng **Embedded Neural MLP** (`0 MB` VRAM, `< 0.1 ms`, chạy 100% Offline), **Acoustic 10Hz Director**, và **Local Ollama LLM** (`127.0.0.1:11434`).
  - **`NonRepeatDeck` + `VisualHoldGuard`**: Đảm bảo chuyển cảnh & hiệu ứng chữ không lặp lại liên tiếp; có thanh trượt **Giữ cảnh tối thiểu (`1.0s – 15.0s`, mặc định `4.0s`)** và bộ khoá chống nhảy liên hoàn dưới 1 giây (`0.68s`).
- **Giao Diện Apple Pro-App Studio Graphite 5 Tab Zero-Scroll**:
  - Bố cục cố định 2 cột gọn gàng (`Cảnh nền & Màu` · `Chữ & Logo` · `Sân khấu & Hype` · `AI & Nhịp độ` · `Âm thanh & Hệ thống`), song ngữ `VI / EN`, hỗ trợ cửa sổ sân khấu thứ hai (`F11` toàn màn hình).

---

## Ảnh Thực Tế v3.1.1

| Sân khấu Pure Typography (`F11`) | Cảnh Nhân Vật Anime Zen | Cảnh Nhân Vật Anime Dark |
| :---: | :---: | :---: |
| ![Pure Typography Stage](docs/images/kagura-v3-stage-pure-type.png) | ![Anime Zen Silhouette](docs/images/kagura-v3-anime-zen.png) | ![Anime Dark Silhouette](docs/images/kagura-v3-anime-dark.png) |

---

## Tải & Cài Đặt (v3.1.1)

Tải trực tiếp tại trang **[GitHub Releases v3.1.1](https://github.com/tranbinhdes/kagura-vj/releases/tag/v3.1.1)**:

| Hệ điều hành | Gói cài đặt | Mô tả |
| :--- | :--- | :--- |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.1.1-Portable.exe` | Bản Portable chạy ngay (`18.15 MB`, không cần cài đặt, 100% Offline) |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.1.1-Windows-Setup.exe` | Trình cài đặt chuẩn (`6.96 MB`) + Embedded Neural AI Offline |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.1.1-Windows-Setup-Full-Local-AI.exe` | Trình cài đặt đầy đủ kèm Local Ollama AI (`qwen2.5:3b`) |
| **macOS (Apple Silicon / Intel)** | `KAGURA-VJ-v3.1.1-macOS-arm64.tar.gz` / `KAGURA-VJ-v3.1.1-macOS-Linux-Installers.zip` | Native Metal + CoreAudio `.app` Bundle (hỗ trợ BlackHole 2ch Loopback) |
| **Linux (x86_64 / ARM64)** | `KAGURA-VJ-v3.1.1-Linux-x86_64.tar.gz` / `KAGURA-VJ-v3.1.1-macOS-Linux-Installers.zip` | Native Vulkan + ALSA/PipeWire (không cần WebKitGTK) |

### Cài đặt nhanh trên macOS & Linux từ mã nguồn

```bash
# macOS (Apple Silicon & Intel — Metal + CoreAudio)
chmod +x scripts/install-macos.sh
./scripts/install-macos.sh --neural-only      # hoặc --with-local-ai

# Linux (Ubuntu/Debian/Fedora/Arch — Vulkan + ALSA/PipeWire)
chmod +x scripts/install-linux.sh
./scripts/install-linux.sh --neural-only      # hoặc --with-local-ai
```

---

## Biên Dịch Từ Mã Nguồn (Chỉ cần Rust — Zero Node.js)

```bash
cd native-rust
cargo clippy --all-targets -- -D warnings
cargo test
cargo build --release
```

Tệp thực thi xuất ra tại `native-rust/target/release/kagura-vj-native` (hoặc `.exe` trên Windows).

---

## Giấy Phép & Tác Giả

Phát triển bởi **Trần Bình** (© 2026 Trần Bình). Xem chi tiết tại [LICENSE](LICENSE).

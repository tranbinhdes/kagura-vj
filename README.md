# KAGURA VJ v3.4.8 — 100% Pure Rust GPU Visual Performance Engine

**Created by Trần Bình** · *Zero WebView2 · Zero Browser Overhead · Uncapped Max FPS Native `wgpu` (DX12 / Metal / Vulkan)*

![KAGURA VJ v3.4.8 Control Deck](docs/images/kagura-v3-control-scenes.png)

> **KAGURA VJ v3.4.8** là phần mềm trình diễn thị giác sân khấu (DJ / VJ Live Visual Engine) viết **100% bằng Rust thuần (`eframe` + `wgpu` + `cpal` + `rustfft` + `symphonia`)**, loại bỏ hoàn toàn WebView2 / Electron / Node.js để đạt FPS cực cao (Uncapped Max FPS trên GPU rời, 60 FPS mượt mà trên iGPU) trên **Windows · macOS Universal (Apple Silicon + Intel) · Linux (Wayland/X11)**.

---

## Điểm nổi bật mới trong v3.4.8

- **Xuất Video Trực Tiếp Offline 60 FPS (GPU NV12 + Tăng tốc phần cứng + Tự động chống lỗi Pipe)**:
  - **Tối ưu xuất video dài 1–4 tiếng siêu bền bỉ**: giải mã phân tích nhạc dạng **Streaming O(1) RAM** (giảm RAM xuất Mixset 1 tiếng từ ~2.5 GB xuống **~45 MB**), tích lũy thời gian **`f64`** chống trôi pha trên 216,000+ khung hình, và tự động kiểm tra dung lượng đĩa trống trước khi xuất.
  - **Sửa triệt để lỗi `ffmpeg pipe write error (os error 109)`**: tự động kiểm chứng bộ mã hóa phần cứng ở đúng độ phân giải/FPS mục tiêu trước khi render, xả luồng `stderr` liên tục trên luồng nền (chống đầy buffer 4 KB trên Windows khi xuất video dài), tự động chuyển mượt sang **CPU `libx264`** nếu driver GPU (`Intel QSV` / `NVENC` / `AMF` / `MediaFoundation`) từ chối hoặc ngắt giữa chừng, và hiển thị rõ lỗi gốc của `ffmpeg`.
  - Nhập trực tiếp thời lượng (**Phút / Giây**, VD: `10p`, `30p`) để render thẳng trên luồng GPU nền (**0 rớt khung, 60.000 FPS tuyệt đối**, bật **Siêu tốc Loop BPM** giúp xuất video 10 phút chỉ trong ~20 giây).
  - Tự động nhận diện bộ mã hóa phần cứng tốt nhất (**Intel QuickSync QSV · NVIDIA NVENC · AMD AMF · Windows MediaFoundation · Apple VideoToolbox**), đóng gói **BT.709 NV12 ngay trên GPU** (giảm 62.5% băng thông DMA/Pipe, 0% CPU swscale), đồng bộ **HDR 16-bit / sRGB**, đường bao mượt **Trapcode Sound Keys**, tốc độ **AE Timewarp** và tự động hiện/ẩn Chữ & Logo theo đúng nút `Chữ/Logo [Space]` của phần mềm.
- **Lấy Nhạc Từ Video & Nền Tảng Khác (Đập đúng nhịp đến hết bài nhạc)**:
  - Hỗ trợ chọn tệp nhạc (`MP3/WAV/FLAC/OGG/M4A/AAC`), tách âm thanh trực tiếp từ tệp **Video** (`MP4/MOV/MKV/WebM/AVI/FLV`), hoặc dán **Link** từ **YouTube, SoundCloud, TikTok, Facebook, Bandcamp, Mixcloud...** (tự động tải `yt-dlp` ở lần đầu sử dụng).
  - Tự động phân tích trước phổ 64 băng After Effects & nhịp trống Kick/Drop, khóa thời lượng xuất trọn vẹn **đến hết bài nhạc** và ghép thẳng nhạc gốc (**AAC 256k / Opus 192k**).
- **Tích hợp sẵn FFmpeg 100% Offline cho mọi người dùng**:
  - Bộ cài Windows đóng gói sẵn `ffmpeg.exe` chạy ngay sau khi cài (không cần cấu hình thủ công). Bản Portable tích hợp nút **Tự cài FFmpeg (1 chạm)**.
- **Uncapped Max FPS & Khử khựng toàn diện**:
  - Mở khóa FPS tối đa cho màn hình tần số quét cao & GPU rời, tối ưu **Vulkan/DX12 PSO Prewarmer** không gây khựng driver khi chạy live bình thường, kèm bộ lọc **Lọc FX** cho 660 hiệu ứng và phím tắt `F11` đầy đủ 100%.
- **Lõi Đồ Hoạ GPU `wgpu` Dual-FBO `Rgba16Float` HDR**:
  - **268 Shader GPU Độc Bản**, **103 Kiểu Chuyển Cảnh GPU**, **109 Chế Độ Post-FX**, **54 Kiểu Drop Impact**, **106 Hiệu Ứng Chữ & Logo thuần khiết** (hỗ trợ SVG/PNG + Logo Torii mẫu) và **20 Nút Hype Sân Khấu**.
- **Âm Học After Effects 64 Dải & 3 Backend AI**:
  - 4 nguồn âm thanh (**WASAPI / CoreAudio / PipeWire Loopback**, Micro/Line-in, Demo 128 BPM, Mixset MP3/WAV/FLAC/Video) cùng 3 Backend AI (**Embedded Neural MLP 0 MB VRAM Offline**, **Acoustic 10Hz Director**, **Local Ollama LLM**).

---

## Ảnh Thực Tế v3.4.8

| Bảng Cập Nhật v3.4.8 (Studio Modal) | Tab Chữ & Logo (339 FPS Uncapped) |
| :---: | :---: |
| ![KAGURA VJ v3.4.8 What's New](docs/images/kagura-v34-whats-new.png) | ![KAGURA VJ v3.4.8 Overlay Tab](docs/images/kagura-v34-overlay-tab.png) |

| Sân khấu Pure Typography (`F11`) | Cảnh Nhân Vật Anime Zen | Cảnh Nhân Vật Anime Dark |
| :---: | :---: | :---: |
| ![Pure Typography Stage](docs/images/kagura-v3-stage-pure-type.png) | ![Anime Zen Silhouette](docs/images/kagura-v3-anime-zen.png) | ![Anime Dark Silhouette](docs/images/kagura-v3-anime-dark.png) |

---

## Tải & Cài Đặt (v3.4.8)

Tải trực tiếp tại trang **[GitHub Releases v3.4.8](https://github.com/tranbinhdes/kagura-vj/releases/tag/v3.4.8)**:

| Hệ điều hành | Gói cài đặt | Mô tả |
| :--- | :--- | :--- |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.4.8-Windows-Setup.exe` | **Khuyên dùng** — Trình cài đặt chuẩn (`~45.8 MB`), tích hợp sẵn **FFmpeg 100% Offline** + Embedded Neural AI |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.4.8-Windows-Setup-Full-Local-AI.exe` | Trình cài đặt đầy đủ kèm **FFmpeg Offline** + Local Ollama AI (`qwen2.5:3b`) |
| **Windows 10/11 (x64)** | `KAGURA-VJ-Native-v3.4.8-Portable.exe` | Bản Portable chạy ngay (`~18.8 MB`, có nút **Tự cài FFmpeg 1 chạm** bên trong) |
| **macOS (Universal M1–M4 + Intel)** | `KAGURA-VJ-v3.4.8-macOS-Universal.tar.gz` | Native Metal + CoreAudio `.app` Bundle (có icon `.icns`, ad-hoc codesign, hỗ trợ `Cmd+Ctrl+F` & BlackHole 2ch) |
| **Linux (x86_64 · Wayland / X11)** | `KAGURA-VJ-v3.4.8-Linux-x86_64.tar.gz` | Native Vulkan + ALSA/PipeWire/PulseAudio `.monitor` (không cần WebKitGTK, có `.desktop` + icon) |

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

---
description: Quy tắc kiến trúc, hiệu năng 60 FPS iGPU, lõi phổ âm After Effects (không dùng sóng NCS), Embedded Neural AI và giao diện Apple Pro-App 5 Tab cho KAGURA VJ (Rust + Tauri v2 + WebGL2).
---

# KAGURA VJ — Workspace Engineering & UI Guardrails

## 1. Ngân Sách Hiệu Năng Đồ Họa 60 FPS Zero-Hitch (Bắt buộc trên iGPU)
- **Cấm tuyệt đối trên Canvas 2D mỗi khung hình**: Không bao giờ gọi `ctx.shadowBlur > 0` hoặc `ctx.filter = 'blur(...)'` trực tiếp trong vòng lặp render (`overlayRenderer.ts`, `webgl2Compositor.ts`). Bắt buộc dùng bộ đệm tem sáng (`Offscreen Glow Stamp`) hoặc vẽ chồng nét cộng tính (`globalCompositeOperation = 'lighter'`).
- **Biên dịch Shader không khựng**: Mọi chương trình WebGL2 phải đi qua bộ biên dịch bất đồng bộ 2 pha (`compile` -> `link`) với `KHR_parallel_shader_compile`, giữ nguyên FBO tách lớp `RGBA16F` cho iGPU và giới hạn Preview ở `30 FPS` khi cửa sổ Stage đang mở.
- **Ngân sách GLSL Fragment Shader**: Vòng lặp raymarching / FBM tối đa `<= 24` bước (hàm `fbm()` tối đa 3–4 octave), khử răng cưa hình học 2D SDF bằng `fwidth(d)` + `smoothstep`, và luôn tôn trọng trần an toàn `uSafeStrobe` (`<= 3 Hz` khi bật).
- **Quy luật Silhouette Nhân Vật 2D SDF Đặc Ruột (Cấm đầu rỗng `(o)` & khớp que diêm)**: Khi vẽ người/nhân vật anime trong GLSL 2D SDF, cấm tuyệt đối dùng hào quang đối xứng `exp(-abs(d) * K)` đè lên hình tròn đầu nhỏ hoặc ghép `min()` thô gây rỗng ruột và lộ vạch nối. Bắt buộc dựng tỉ lệ giải phẫu bằng `sdUnevenCapsule` + nối mượt `smin()`, tô đặc phần âm bằng `aaFill(d)` tối thẫm, và chỉ đánh viền sáng rim-light ở biên ngoài (`d > 0`) hướng về phía nguồn sáng: `exp(-max(d, 0.0) * K) * smoothstep(-0.001, 0.003, d) * lightFacing`.
- **Đồng Bộ Phối Cảnh Chuyển Động Phương Tiện**: Trên mọi cảnh nền có làn đường/hành lang tụ về đường chân trời, phương tiện chủ thể (như ô tô `cyberpunk_03`, `retro_08`) và vệt đèn phản chiếu dưới mặt đường bắt buộc hướng thẳng theo trục điểm tụ (`chase-cam`), tuyệt đối không đặt hình chiếu ngang cắt vuông góc làn đường dọc.
- **Kiến Trúc CSS Visual Engine 60 FPS & Không Dùng Video Nền**: Phần mềm không sử dụng lớp phát tệp Video nền; mọi lớp CSS Visual Engine nâng cấp thị giác sân khấu phải đặt trong stylesheet/module sân khấu riêng (tách khỏi `src/control/styles.css`), điều khiển biến âm thanh trực tiếp qua `HTMLElement.style.setProperty` trong `requestAnimationFrame` (`0` React re-render) và chỉ dùng các thuộc tính GPU Compositor (`transform`, `opacity`, `@property`, `conic-gradient`, `mix-blend-mode`).

## 2. Quy Tắc Giao Diện Apple Pro-App (Studio Graphite 5 Tabs)
- **Không cuộn dọc dàn trải**: Mọi tính năng trên bàn điều khiển đặt gọn trong cấu trúc 2 cột cố định + **5 Tab Segmented Control** (`Cảnh nền & Màu`, `Chữ & Logo`, `Sân khấu & Hype`, `AI & Nhịp độ`, `Âm thanh & Hệ thống`).
- **Công Thái Học Bàn Điều Khiển 1-Chạm & Kiểm Toán Zero-Scroll Thực**: Các nút biểu diễn trực tiếp (`Tắt hình [B]`, `BPM · Tap`, `Chữ/Logo [Space]`) phải phản hồi tức thì ngay cú nhấp đơn đầu tiên (cấm đặt bẫy nhấn-giữ ngầm); ẩn các ô chọn thiết bị không thuộc chế độ âm thanh hiện hành; bài test bố cục `1440×900` phải kiểm tra trực tiếp `.right-workspace.scrollHeight <= .right-workspace.clientHeight` và `.left-dock.scrollHeight <= .left-dock.clientHeight`.
- **Nhãn nút 1 dòng sắc nét**: Cấm nhồi chữ song ngữ 2 tầng (`EN + <small>VI</small>`) vào bên trong nút bấm. Sử dụng từ điển `uiLabels.ts` (1 dòng gọn theo ngôn ngữ `VI` hoặc `EN` đang chọn, chú giải chi tiết đặt trong `title` tooltip).
- **Double-Click Slider Reset**: Không tạo nút phụ `100%` / `Reset` cạnh thanh kéo; mọi thanh kéo dùng `ProSlider` hỗ trợ nhấp đúp chuột (`onDoubleClick`) để về giá trị mặc định.
- **Nhãn phiên bản**: Hiển thị `Kagura VJ v2.5.1 · Portable AI` tinh tế ở góc dưới bên phải Bàn điều khiển, tuyệt đối không đặt watermark lên cửa sổ `Stage Output`.
- **Lớp Phủ Chữ & Logo Thuần Khiết 100%**: Cấm đính kèm phổ sóng nhạc / cột EQ vào lớp phủ Chữ & Logo (sóng nhạc After Effects chỉ nằm ở Background Shader Tab 1 và `LevelMeter`). Cấm tự ý chèn thêm chữ tiếng Anh/Kanji/ký tự ma trận (`LASER FAN DROP`, `SYNC`, `印`, `0/1`) vào các hiệu ứng Chữ/Logo hoặc khi kích hoạt Drop — sân khấu chỉ hiển thị đúng Chữ & Logo do người dùng nhập (ngoại trừ các nút Hype thủ công ở Tab 3).
- **Lưu Thủ Công Thương Hiệu (`savedOverlayBrand`) & Không Dùng Mẫu Cá Nhân Mặc Định**: Không đặt tên riêng cá nhân (như `"DJ FISHZZ"`) làm mặc định; tách riêng thao tác gõ thử trực tiếp khỏi bản lưu đĩa `savedOverlayBrand` — chỉ ghi thay đổi Chữ & Logo xuống `kagura-settings.json` khi người dùng bấm `"Lưu Chữ & Logo"` hoặc `"Lưu thành Mẫu mới"`.
- **Kiểm định chống Slop**: Mọi thay đổi UI phải vượt qua `sloplint.mjs --scope app --genre atmospheric` với kết quả `0 FAIL, 0 REFLEX, 0 WARN`.

## 3. Ràng Buộc Âm Học After Effects, Embedded AI & Đạo Diễn Bất Biến
- **Lõi Phổ Âm 64 Dải After Effects & Không Dùng Sóng Tròn NCS**: Chia 64 dải tần Logarit (`20 Hz – 16 kHz`) bù nghiêng nhiễu hồng `+3 dB/octave`; độ nảy nền và chữ/logo (`Beat Bounce`) chỉ lọc riêng dải `Sub + Kick + Bass` (`20–215 Hz`, `0.0000` rò rỉ Vocal/Snare) qua đường bao `Trapcode Sound Keys` (`Attack 2.8ms · Hold 18ms · BPM Falloff`); tăng tốc theo nhạc dùng tích phân tiến *AE Timewarp* chống khựng video. Mọi sóng nhạc trên cảnh nền chỉ dùng bố cục `Side A&B Digital + Peak-Hold`, `Analog Lines & Dots`, `Liquid Ribbon`, `3D Sound Keys Horizon` — **tuyệt đối không dùng vòng sóng tròn kiểu NCS** và không đính sóng nhạc vào Chữ/Logo.
- **Tách Độc Lập `Theo Mood AI` và `Tự đổi FX (4/8 bar)` trên Chữ & Logo**: Khi bật `Theo Mood AI` (`aiOverlayPresetSync`), hệ thống chỉ chuyển đổi phong cách hiệu ứng (`effect`, `audioReactive`, `affectedByPostFX`) khớp với Mood mới mà giữ nguyên 100% nội dung Chữ, Phụ đề, Logo, Chế độ hiển thị và Cỡ chữ của người dùng.
- **Embedded Portable Local AI**: Mặc định sử dụng mạng nơ-ron nội bộ `Embedded Neural MLP` nhúng thẳng trong `.exe` (`0 MB` VRAM, `< 0.1 ms`) và tự động kiểm tra `./ai/` cạnh file `.exe` trước khi tìm Ollama hệ thống.
- **Khóa cứng 100% thanh kéo thủ công & Tương thích ngược**: Bảo toàn toàn bộ mã ID Shader / Overlay / Hype đã phát hành trong `kagura-settings.json`; AI không bao giờ tự ý ghi đè thanh kéo thủ công của người dùng.

## 4. Môi Trường Build & Lưu Trữ 100% Trên Ổ `D:` (Tiết kiệm ổ `C:`)
- Mọi lệnh `cargo`, `npm`, `uv` phải trỏ bộ nhớ đệm và thư mục đích sang `D:\AI-Rust-Hub\...`:
  - `RUSTUP_HOME=D:\AI-Rust-Hub\rust\rustup`
  - `CARGO_HOME=D:\AI-Rust-Hub\rust\cargo`
  - `CARGO_TARGET_DIR=D:\AI-Rust-Hub\rust\target-kagura`
  - `TEMP=D:\AI-Rust-Hub\rust\tmp`, `TMP=D:\AI-Rust-Hub\rust\tmp`
- Sau khi `npm run build` và `cargo build --release --features custom-protocol`, luôn cập nhật `D:\Antigravity Project\kagura-vj-rust\kagura-vj.exe`.
- Tuyệt đối không xóa kho `.git/` hiện có và không chỉnh sửa `D:\Antigravity Project\kagura-vj` hay các tệp media của người dùng.

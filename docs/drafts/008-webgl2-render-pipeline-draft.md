# Bản nháp 008 — WebGL2 Multi-Layer Render Pipeline & Dual-Window Sync (KAGURA VJ)

> Trạng thái: **NHÁP cho HITL, chưa chốt**. Thuật ngữ theo GLOSSARY.md. Phụ thuộc: 001 (Electron, Live DSP Engine ở Control Deck, `MessagePort` ~60 Hz), 003 (Procedural Anime Shader, cột GPU Low/Med/High), 004 (Overlay Preset, Crowd Hype Trigger, Master Blackout).
> Các con số ms/MB là **ngân sách thiết kế**, phải đo lại bằng spike trên máy mục tiêu (mục 6).

## 1. Compositor 6 tầng (Stage Output)

Mỗi frame render theo thứ tự, ping-pong giữa 2 FBO (`RGBA8`, hoặc `R11F_G11F_B10F` nếu Post-FX cần HDR bloom):

| Tầng | Nội dung | Kỹ thuật | Ghi chú |
|---|---|---|---|
| L1 Background Shader | 1 **Procedural Anime Shader** (+1 khi crossfade theo Mood) | Fullscreen triangle, fragment shader; uniform từ audio feature vector | Crossfade 2 shader = 2 pass vào 2 FBO rồi mix → chỉ cho phép khi budget còn |
| L2 Anime Cut-in | Video/GIF từ **Anime Cut-in Deck** | `<video>` → `texImage2D` (hoặc `texSubImage2D` tái dùng texture); GIF giải mã sẵn thành atlas/ImageBitmap | Chỉ upload khi có frame mới (`requestVideoFrameCallback`), không upload mỗi frame hiển thị |
| L3 Post-FX | Bloom, RGB split, chromatic aberration, vignette, film grain, kaleidoscope… trên **L1+L2** | Pass chuỗi, bloom dùng mip-chain nửa độ phân giải | Có thể tắt từng hiệu ứng; thứ tự cố định |
| L4 Text/Logo Overlay | **Overlay Preset** hiện hoạt (tối đa 1 + 1 đang chuyển tiếp) | Render chữ/logo ra texture (Canvas2D/SDF atlas, preload font) rồi vẽ quad + shader hiệu ứng | Cờ `affectedByPostFX` (mục 1.1) |
| L5 Crowd Hype Trigger | Countdown Drop, flash, sakura burst, Strobe, Katana Slash… | Vẽ lên trên cùng; trigger cần đọc framebuffer (Katana Slash) lấy snapshot của L1–L4 | Strobe giới hạn ≤3 Hz mặc định (004 §5) |
| L6 Master Blackout | Phủ đen tuyệt đối | Uniform `uBlackout` nhân đầu ra, **và** skip toàn bộ L1–L5 khi đã đen hoàn toàn (tiết kiệm GPU) | Có đường dự phòng ở main process (mục 2.4) |

```mermaid
flowchart LR
  A[L1 Background Shader] --> B[L2 Cut-in video/GIF]
  B --> C[L3 Post-FX]
  C --> D[L4 Text/Logo Overlay]
  D --> E[L5 Crowd Hype Trigger]
  E --> F[L6 Master Blackout]
  F --> G[(Canvas Stage Output)]
  O[Overlay affectedByPostFX=true] -. vẽ trước L3 .-> C
```

### 1.1. `affectedByPostFX` của Overlay
- `affectedByPostFX = true`: Overlay được vẽ **vào buffer trước L3** (cùng glitch/bloom với nền) → hòa nhập, kiểu "chữ nằm trong cảnh".
- `affectedByPostFX = false` (mặc định cho logo DJ): vẽ **sau L3** → chữ/logo sắc nét, đọc rõ.
- Thêm vào Overlay Preset schema: `"affectedByPostFX": false`. Có thể override theo hiệu ứng (vd. *Datamosh Typeface*, *RGB Split Glitch* mặc định `true`).
- Chi phí: `true` buộc composite L4 vào pass đầu của L3 → không thể cache kết quả Post-FX; chấp nhận được.

### 1.2. Quy ước kỹ thuật chung
- Một `WebGL2RenderingContext` / một canvas cho Stage Output; `premultipliedAlpha`, `antialias:false` (AA qua shader), `powerPreference:'high-performance'` (trên laptop 2 GPU), `preserveDrawingBuffer:false`.
- Uniform block (UBO) chung: `uTime, uBeatPhase, uBPM, uBass/Mid/High, uRMS, uBuildup, uDrop, uMood, uResolution, uBlackout` + mảng `uSpectrum[32]` (hoặc texture 1×N cho FFT). Tất cả layer đọc cùng UBO → cập nhật 1 lần/frame.
- Render loop: `requestAnimationFrame` (theo tần số quét màn hình, kể cả 120/144 Hz), tính `dt` thực; hiệu ứng dùng `uTime` liên tục, không phụ thuộc số frame.
- Xử lý `webglcontextlost/restored`: giữ danh sách resource để dựng lại, màn hình đen (an toàn) trong lúc khôi phục, báo Control Deck.

## 2. Đồng bộ Dual-Window qua Electron MessagePort

### 2.1. Kiến trúc
```
Control Deck (renderer #1)                       Stage Output (renderer #2)
  Live DSP Engine (AudioWorklet/AnalyserNode) ──► MessagePort (kênh features, ~60 Hz)
  UI, Review Queue, preview (low-res) ◄──────── ┐
  Trigger/Overlay/Blackout command ───────────► MessagePort (kênh state, reliable)
                      Main process: tạo MessageChannelMain, giữ đường dự phòng Blackout
```
- Mỗi window có **WebGL context riêng**, không chia sẻ GL; main process tạo `MessageChannelMain` rồi `postMessage` port cho từng renderer.
- **Hai kênh logic tách biệt** (hai port): (a) *features* — lossy, chỉ lấy giá trị mới nhất; (b) *state* — tin cậy, theo thứ tự.

### 2.2. Kênh features (~60 Hz)
- Payload: `Float32Array` ~48 phần tử (bass/mid/high, RMS, beat phase, BPM, buildup/drop flags, Mood id, 32 bin phổ rút gọn) + `seq` + `tCaptured` (`performance.now()` ở Control Deck). ≈ 200 byte × 60 = ~12 KB/s — không đáng kể.
- Gửi bằng transfer ArrayBuffer (hoặc pool 2–3 buffer luân phiên). Tùy chọn nâng cấp: ring buffer `SharedArrayBuffer` (cần COOP/COEP) — chỉ làm nếu đo thấy jitter.
- **Stage Output luôn render ở tần số quét màn hình**, độc lập tốc độ nhận feature: nội suy tuyến tính/ngoại suy nhẹ giữa 2 gói gần nhất; bỏ gói cũ (`seq` nhỏ hơn); nếu >250 ms không có gói mới → decay mượt về 0 (không đứng hình) và báo "mất tín hiệu audio".
- Beat phase: gửi `BPM + phase + tCaptured`, Stage tự chạy đồng hồ beat cục bộ (không giật khi trễ gói). Hiệu chỉnh offset đồng hồ mỗi vài giây.

### 2.3. Kênh state (delta)
- Lệnh/sự kiện dạng delta, có `id` tăng dần: `setShader`, `crossfade`, `triggerCutIn{clipId}`, `setOverlayPreset`, `fireTrigger{n, quantize}`, `setQuality{...}`, `blackout{on, fadeMs}`.
- Control Deck giữ **state đầy đủ**; Stage gửi `ack` + `hello` khi (re)load → Control Deck trả **snapshot đầy đủ** (xử lý Stage reload/đổi màn hình).
- Quantize Trigger theo beat: Control Deck tính mốc `fireAtBeat` rồi gửi; Stage thực thi theo đồng hồ beat cục bộ (tránh ảnh hưởng độ trễ IPC).
- Asset (clip, logo, font): Stage **tự đọc từ đĩa** bằng đường dẫn (`file://` qua protocol tùy chỉnh), không truyền binary qua port.

### 2.4. Control Deck preview & Blackout
- Preview là **render riêng độ phân giải thấp** (mặc định 480×270, 30 fps, tắt Post-FX nặng) trong WebGL context của Control Deck, dùng cùng feature vector → không phải truyền video từ Stage (tránh readback `readPixels`/capture stream).
- Preview **không bao giờ** được ưu tiên hơn Stage: khi Stage tụt FPS, Control Deck tự hạ preview (15 fps, rồi đóng băng frame cuối).
- Preview là xấp xỉ (cùng seed, có thể lệch vài frame); ghi rõ để DJ không nhầm là hình chính xác.
- **Master Blackout** 3 lớp: (1) lệnh qua state port (`uBlackout`); (2) main process IPC trực tiếp tới Stage nếu Control Deck treo; (3) hook phím `Ctrl+Shift+B` toàn cục + main `stageWindow.hide()`/phủ đen nếu renderer Stage không phản hồi `ack` trong 150 ms.
- Stage: `frame:false`, fullscreen, ẩn con trỏ, `backgroundThrottling:false`, `powerSaveBlocker`.

## 3. Chế độ iGPU & Adaptive Quality Scaling

### 3.1. Phát hiện GPU tier (lúc khởi động + cache)
1. `WEBGL_debug_renderer_info` → `UNMASKED_RENDERER_WEBGL`/`VENDOR`; khớp danh sách (Intel UHD/Iris/Arc iGPU, AMD Radeon Graphics/Vega iGPU, NVIDIA GeForce/RTX, AMD RX).
2. Thông số bổ sung: `MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE`, extension `EXT_color_buffer_float`, `EXT_disjoint_timer_query_webgl2` (nếu có).
3. **Benchmark 3 giây** ở lần chạy đầu: chạy 1 shader Med + Post-FX chuẩn ở 1080p, đo frame time trung vị → xếp tier:

| Tier | Tiêu chí gợi ý | Mặc định |
|---|---|---|
| T0 Low (iGPU yếu) | median > 12 ms hoặc iGPU đời cũ | 540p, cap 30 fps, chỉ shader Low, Post-FX tối thiểu |
| T1 iGPU | iGPU hiện đại, median 6–12 ms | 720p, 60 fps (hạ về 30 khi cần), shader Low/Med |
| T2 dGPU | median < 6 ms | 1080p+, 60 fps, mọi shader |

- Người dùng luôn override thủ công trong Control Deck (Quality: Auto / High / Balanced / Eco). Renderer string không đáng tin tuyệt đối (bị che trên một số cấu hình) → benchmark là nguồn quyết định, chuỗi renderer chỉ là gợi ý ban đầu.

### 3.2. Render scale động (Adaptive Quality)
- Canvas render ở `renderScale` rồi upscale CSS lên độ phân giải màn hình. Các bậc: **1080p (1.0) → 720p (~0.67) → 540p (0.5)**; đồng bộ `viewport` + FBO.
- Điều khiển bằng frame time đo từ `rAF` (dùng timer query khi có):
  - **Hạ bậc**: EMA frame time > 1.15 × ngân sách (16.7 ms @60, 33.3 ms @30) liên tục 1,0 s (hoặc >10% frame drop trong 2 s).
  - **Nâng bậc**: EMA < 0.7 × ngân sách trong 10 s, kèm *cooldown* ≥ 15 s sau mỗi lần đổi (chống dao động); không nâng ngay sau khi chạy Crowd Hype Trigger nặng.
  - Chuyển bậc không làm vỡ hình: đổi vào lúc beat hoặc mờ nhanh 100 ms.
- Thang giảm theo thứ tự ưu tiên khi quá tải: (1) tắt Post-FX đắt (bloom mip → nửa), (2) hạ render scale, (3) cap **60 → 30 fps** (vẫn render theo phase thời gian, bỏ frame cách nhau đều, `dt` chính xác), (4) tạm vô hiệu hoá crossfade 2 shader và cut-in có Post-FX, (5) hạ độ phân giải video cut-in.
- Cap 30 fps trên màn 60 Hz: bỏ 1 trong 2 `rAF`; trên màn >60 Hz: cap theo `refresh/n`.
- Hiển thị huy hiệu nhỏ ở Control Deck (không hiện trên Stage): tier, scale hiện tại, fps, frame time.

### 3.3. Lọc shader theo chi phí
- Dùng nhãn GPU của 003 (Low ≤0.5 ms, Med 0.5–1.5 ms, High 1.5–3 ms @1080p mid-range).
- **High** (vd. CN-05 *Neon Alley Raymarch*) **bị ẩn/khóa trên iGPU** trong danh sách chọn của Control Deck (mờ + tooltip "cần GPU rời"); Auto-selection theo Mood/DSP không bao giờ chọn. Có thể cho "Force enable" kèm cảnh báo.
- Trên iGPU: ưu tiên shader Low; Med chỉ chạy nếu benchmark cho phép (ngân sách tổng ≤ ~70% frame). Với shader có tham số chất lượng (số bước raymarch, octave FBM, số hạt), cung cấp uniform `uQuality (0–1)` do Adaptive Quality điều khiển trước khi phải hạ render scale.
- Ngân sách mục tiêu @60 fps (16.7 ms), chừa 30% dự phòng: nền ≤2 ms (dGPU)/≤5 ms (iGPU), Post-FX ≤2 ms, Overlay ≤1 ms, Trigger ≤1 ms, upload video ≤1 ms.

### 3.4. Ổn định 2 giờ: texture pool & video element recycling
- **Texture pool**: cấp phát trước một nhóm texture/FBO theo kích thước chuẩn (cut-in, overlay, snapshot Katana Slash, bloom mip); mượn–trả, không `createTexture` trong vòng render. Dùng `texStorage2D` (immutable) + `texSubImage2D` để cập nhật.
- **Video element pool**: tối đa 2–3 `<video>` (1 đang phát, 1 preload kế tiếp, 1 dự phòng). Tái dùng bằng cách đổi `src`; khi dừng: `pause(); removeAttribute('src'); load();` để giải phóng decoder; `URL.revokeObjectURL` nếu dùng blob. Luôn `muted`, `playsInline`.
- GIF: giải mã thành chuỗi `ImageBitmap`/atlas có giới hạn tổng byte; LRU, `close()` bitmap khi loại.
- **Giới hạn tài nguyên**: trần VRAM ước tính (vd. 512 MB iGPU / 1.5 GB dGPU), LRU cho texture logo/font; preload Overlay Preset kế tiếp.
- Chống rò rỉ: đếm resource (texture, buffer, FBO, program, video) mỗi 30 s; cảnh báo nếu số liệu tăng đơn điệu; compile shader program lúc nạp (tránh jank), không giữ program của shader đã gỡ.
- Phục hồi: `webglcontextlost` → dựng lại từ pool descriptor; watchdog nếu `rAF` đứng >1 s → reload renderer Stage (đen trong lúc đó) rồi Control Deck gửi snapshot state.
- Vệ sinh theo giờ: tránh `GC` spike (tái dùng `Float32Array`, không tạo object trong loop); định kỳ ghi log bộ nhớ renderer (`performance.memory`/`process.getProcessMemoryInfo`).

## 4. Chiến lược xử lý lỗi & tụt FPS (tóm tắt)
| Sự cố | Hành vi |
|---|---|
| Mất gói feature >250 ms | Decay về 0, cảnh báo, Stage vẫn chạy |
| Control Deck treo | Stage tiếp tục chạy độc lập; Blackout vẫn hoạt động qua main |
| Stage tụt FPS | Adaptive Quality (mục 3.2), preview Control Deck hạ trước |
| Clip cut-in lỗi/không giải mã | Bỏ qua cut-in, ghi log, không dừng nền |
| Context lost | Đen an toàn, dựng lại, snapshot state |

## 5. Tiêu chí nghiệm thu (đề xuất)
| # | Kiểm tra | Đạt |
|---|---|---|
| R1 | dGPU 1080p, nền Med + Post-FX + 1 Overlay + 2 Trigger | 60 fps, p99 frame time < 20 ms |
| R2 | iGPU (Intel Iris Xe/UHD), tự thích ứng | ≥30 fps ổn định, không hạ bậc dao động >1 lần/phút |
| R3 | Độ trễ feature Control Deck → Stage | p95 < 30 ms (không tính nhịp beat quantize) |
| R4 | Blackout từ nhấn phím tới đen | < 100 ms (kể cả khi Control Deck treo) |
| R5 | Chạy liền 2 giờ, đổi cut-in mỗi ~8 s, đổi shader mỗi ~60 s | RAM renderer tăng < 10%, VRAM phẳng, 0 context lost |
| R6 | Stage reload giữa show | Khôi phục state < 2 s |

## 6. Spike cần chạy trước khi chốt
1. Hai window + `MessagePort` ở 60 Hz: đo jitter/độ trễ, so sánh với SAB ring buffer.
2. Video → texture: `texImage2D` vs `texSubImage2D` + `requestVideoFrameCallback` trên iGPU.
3. Benchmark GPU tier và ngưỡng median trên ≥3 máy (iGPU cũ, iGPU mới, dGPU).
4. Soak test 2 giờ có profile bộ nhớ.

## 7. Câu hỏi mở
Xem phần grilling trong phản hồi.

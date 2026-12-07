# Ticket 001 — Desktop Runtime & Windows Audio Capture (Electron vs. Tauri)

> Phạm vi: **KAGURA VJ** trên Windows 11. Thuật ngữ theo `GLOSSARY.md`: **Control Deck**, **Stage Output**, **Live DSP Engine**, **Anime Cut-in Deck**, **Master Blackout**.
> Nguồn: tổng hợp từ `search_web` (tài liệu Electron/Chromium, cpal, Tauri, bài so sánh cộng đồng). Các con số định lượng (MB, RAM, ms) là **mức ước lượng từ nguồn thứ cấp**, cần đo lại bằng spike trên máy mục tiêu (xem mục 7).

## 1. Kết luận nhanh

**Khuyến nghị: chọn Electron** (Chromium đóng gói kèm, Node.js cho backend), với **kiến trúc audio chạy trong Control Deck** rồi đẩy *đặc trưng DSP nhỏ* sang **Stage Output**.

Lý do chính:
1. Electron thu **System Audio Loopback (WASAPI)** có sẵn, không cần cáp ảo, qua `setDisplayMediaRequestHandler` + `audio: 'loopback'`. Tauri/WebView2 không có đường tương đương dễ dùng, phải tự viết lớp Rust (`cpal`).
2. WebGL2 trên Chromium đóng gói cố định → hành vi GPU/driver **đồng nhất giữa các máy**. Với DJ chạy show trên máy lạ/máy chiếu/LED, tính dự đoán được quan trọng hơn dung lượng cài đặt.
3. Hệ sinh thái Node (quét thư mục, `child_process` gọi yt-dlp/FFmpeg, `electron-builder extraResources`) khớp trực tiếp với **Anime Cut-in Deck** và **Review Queue**; toàn bộ stack là JS/TS, khớp với WebGL2 shader.
4. Đánh đổi chấp nhận được: installer ~80–150 MB, RAM idle ~150–400 MB. Với phần mềm biểu diễn chạy trên laptop DJ, không phải rào cản.

Tauri chỉ nên cân nhắc lại nếu dung lượng/RAM trở thành ưu tiên số 1 **và** nhóm sẵn sàng viết/bảo trì lớp audio Rust.

## 2. Thu audio (Live DSP Engine)

### 2.1. System Audio Loopback (tiếng máy tính)

| Tiêu chí | Electron | Tauri v2 (WebView2) |
|---|---|---|
| Đường chính | Main process: `session.setDisplayMediaRequestHandler((req, cb) => cb({ video: source, audio: 'loopback' }))`; Renderer: `getDisplayMedia({video:true, audio:true})`. Chromium dùng WASAPI loopback bên dưới. | Web API `getDisplayMedia` đi qua hộp thoại chọn nguồn của Chromium/WebView2, **không** lấy được âm thanh toàn hệ thống một cách im lặng, ổn định. |
| Giải pháp thay thế | Native addon / process phụ nếu cần. | Viết lớp Rust bằng `cpal`: mở **input stream trên output device** (WASAPI loopback), đẩy dữ liệu lên WebView bằng event/WebSocket. |
| Độ khó | Thấp (vài chục dòng, có ví dụ chuẩn). | Trung bình–cao (Rust, quản lý stream, cầu nối dữ liệu tần số cao → JS). |
| Không cần cáp ảo | Có | Có (qua cpal) |

Lưu ý khi dùng loopback (cả hai runtime):
- Loopback WASAPI là **post-mixer**: nếu hạ master volume Windows về 0 thì tín hiệu DSP cũng im. Cảnh báo trong Control Deck; khuyến nghị cố định volume hệ thống/đặt ở thiết bị đúng.
- Chromium bắt buộc `video` đi kèm `audio` trong `getDisplayMedia`; dừng/bỏ video track ngay (`track.stop()`) để khỏi tốn tài nguyên.
- `callback` của handler chỉ được gọi **một lần** → cần cờ chống gọi đôi.
- Tránh phát lại luồng loopback ra loa (vòng hồi tiếp).
- Loopback bám theo **thiết bị phát mặc định**; đổi thiết bị phát giữa show có thể làm đứt luồng → cần cơ chế tự kết nối lại.

### 2.2. Audio interface ngoài của DJ (WASAPI / ASIO)

| Tiêu chí | Electron | Tauri v2 |
|---|---|---|
| WASAPI input (mixer/controller/audio interface) | `getUserMedia({audio:{deviceId, echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:2}})` → Web Audio `AnalyserNode`/`AudioWorklet`. Chromium dùng WASAPI. | Như Electron nếu dùng WebView2, hoặc `cpal` (WASAPI) ở Rust. |
| ASIO | **Chromium không hỗ trợ ASIO.** Cần native addon / tiến trình phụ (vd. binding PortAudio/RtAudio có ASIO), hoặc dùng driver ASIO → WASAPI/ASIO4ALL/Voicemeeter. | `cpal` có feature `asio` nhưng cần Steinberg ASIO SDK + LLVM/Clang khi build; thêm độ phức tạp build và giấy phép SDK. |
| Độ trễ | Phụ thuộc buffer WASAPI shared mode (thường vài chục ms; cần đo). Tắt xử lý echo/noise/AGC để giảm trễ và giữ nguyên động học nhạc. | Cpal có thể kiểm soát buffer chặt hơn, nhưng loopback WASAPI shared cũng bị giới hạn bởi engine Windows. |

Nhận định thực tế: Live DSP Engine (BPM, dải tần, buildup, drop, Mood) **không cần độ trễ cấp thu âm chuyên nghiệp**; độ trễ cảm nhận đủ tốt khi tổng pipeline phân tích → vẽ nằm khoảng **một vài frame (< ~50 ms)**. WASAPI shared qua Chromium thường đủ cho mục tiêu này. **ASIO nên là tuỳ chọn giai đoạn sau**, không phải yêu cầu MVP. Phần lớn interface DJ (Pioneer DDJ, Denon, Rane, Traktor…) đều hiện ra như thiết bị WASAPI chuẩn.

## 3. Hai cửa sổ (Control Deck + Stage Output) @ 60 fps

| Tiêu chí | Electron | Tauri v2 |
|---|---|---|
| Tạo cửa sổ toàn màn hình trên màn hình thứ 2 | `screen.getAllDisplays()` → `new BrowserWindow({x,y,width,height,fullscreen:true,frame:false})` trên bounds của display đích. API rõ ràng, tài liệu nhiều. | Hỗ trợ multi-window và monitor API, nhưng hành vi fullscreen/đa màn hình phụ thuộc WebView2 + `tao/wry`; ít ví dụ cho kịch bản VJ. |
| Chia sẻ trạng thái | Mỗi window là **renderer process riêng, WebGL context riêng** (không chia sẻ GL context giữa hai window). Dùng `MessageChannelMain`/`MessagePort`; có thể dùng `SharedArrayBuffer` (cần COOP/COEP) nhưng không bắt buộc. | Event Tauri qua Rust core (serialize JSON/IPC), tốt cho lệnh, kém hơn cho dữ liệu tần số cao. |
| Tính đồng nhất GPU | Chromium cố định → dễ dự đoán, bật cờ GPU nhất quán. | Phụ thuộc phiên bản WebView2 của máy người dùng (có thể bị IT chặn nâng cấp). |
| Chi phí tài nguyên | Mỗi window thêm tiến trình Chromium; chấp nhận được với 2 window. | Ít hơn nhưng vẫn tạo render context riêng cho mỗi webview. |

**Thiết kế đề xuất (Electron):**
- **Live DSP Engine chạy một nơi duy nhất** (Control Deck, hoặc một hidden window/`AudioWorklet`), xuất **vector đặc trưng nhỏ** (vài chục float: bass/mid/high, RMS, beat phase, BPM, cờ buildup/drop, Mood) ở ~60 Hz.
- Đẩy vector đó sang **Stage Output** qua `MessagePort` (hoặc ring buffer `SharedArrayBuffer` nếu muốn zero-copy). Không truyền PCM thô.
- **Stage Output** tự chạy WebGL2 (Procedural Anime Shader + Cut-in) trên `requestAnimationFrame`; Control Deck dùng preview nhẹ (độ phân giải thấp/FPS thấp hơn) để không tranh GPU.
- Stage Output: `frame:false`, fullscreen, ẩn con trỏ, `backgroundThrottling:false`, `app.disableHardwareAcceleration()` **không** gọi; kiểm tra `powerSaveBlocker` để máy không ngủ.
- **Master Blackout**: gửi lệnh qua IPC/MessagePort và đồng thời có đường dự phòng ở main process (đóng/ẩn window hoặc phủ đen) phòng khi renderer treo.
- Đồng bộ video clip (Cut-in): nên dùng cùng nguồn file + `currentTime` do Control Deck điều phối; chấp nhận lệch vài frame hoặc để Stage tự giữ đồng hồ.

Rủi ro 60 fps: nghẽn thường do GPU/shader và upload texture video, **không** do IPC. Chọn runtime không thay đổi bản chất này; Electron chỉ giúp hành vi nhất quán hơn.

## 4. Đóng gói, hệ sinh thái media, yt-dlp / FFmpeg

| Tiêu chí | Electron | Tauri v2 |
|---|---|---|
| Installer (nén) | ~80–150 MB (cộng thêm FFmpeg/yt-dlp ~100 MB+ nếu bundle) | ~3–10 MB (WebView2 có sẵn trên Win 11) + binary đi kèm |
| RAM idle (ước lượng) | ~150–400 MB | ~40–80 MB |
| Backend | Node.js (npm: `chokidar`, `fast-glob`, `music-metadata`, `fluent-ffmpeg`, `youtube-dl-exec`…) | Rust (crate: `walkdir`, `notify`, `lofty`, `symphonia`; sidecar cho binary ngoài) |
| Gọi yt-dlp/FFmpeg | `child_process.spawn`; đặt binary ở `extraResources`, phân biệt dev/prod bằng `app.isPackaged` + `process.resourcesPath`; truyền `--ffmpeg-location`. | `tauri-plugin-shell` **sidecar** (`externalBin`), có allowlist quyền chặt chẽ; an toàn hơn nhưng cấu hình nhiều bước. |
| Quét thư mục media cục bộ | Node, đa luồng bằng `worker_threads`/utility process | Rust, nhanh, ít RAM |
| Tự cập nhật | `electron-updater` trưởng thành | Updater plugin có, cần ký/khoá |
| Chống vỡ khi WebView2 khác phiên bản | Không (Chromium đóng gói) | Có rủi ro |

Ghi chú: yt-dlp thay đổi thường xuyên → cần cơ chế **cập nhật yt-dlp độc lập** (`yt-dlp -U` hoặc tải bản mới vào thư mục dữ liệu người dùng) thay vì ràng buộc với bản phát hành app. Việc tải bằng yt-dlp phải đi qua **Review Queue** (trừ khi bật **Auto-Live**) và tuân thủ điều khoản bản quyền/nền tảng; đây là vấn đề cho ticket khác.

## 5. Bảng so sánh tổng hợp

| Hạng mục | Electron | Tauri v2 | Thắng |
|---|---|---|---|
| System loopback (WASAPI) | Có sẵn qua `audio:'loopback'` | Phải tự viết Rust/cpal | **Electron** |
| Audio interface WASAPI | `getUserMedia` | `getUserMedia` hoặc cpal | Hoà |
| ASIO | Cần native addon | cpal `asio` (build phức tạp) | Tauri nhỉnh nhẹ, cả hai đều không MVP |
| Nhất quán WebGL2 giữa máy | Chromium cố định | Phụ thuộc WebView2 máy | **Electron** |
| Hai cửa sổ / đa màn hình | API trưởng thành, nhiều ví dụ | Có, ít ví dụ VJ | **Electron** |
| Chia sẻ trạng thái giữa window | MessagePort/SAB | Event qua Rust | **Electron** |
| Dung lượng cài đặt | 80–150 MB | 3–10 MB | **Tauri** |
| RAM | Cao hơn | Thấp hơn | **Tauri** |
| Node ecosystem + yt-dlp/FFmpeg | Rất thuận tiện | Sidecar, an toàn nhưng nhiều cấu hình | **Electron** (tốc độ phát triển) |
| Chi phí kỹ năng/team | Chỉ JS/TS | JS + Rust | **Electron** |
| Bảo mật mặc định | Cần cấu hình (contextIsolation, tắt nodeIntegration) | Tốt hơn theo mặc định (capability) | Tauri |

## 6. Khuyến nghị & ràng buộc triển khai

**Chọn Electron.** Ràng buộc đi kèm:
1. `contextIsolation:true`, `nodeIntegration:false`, mọi thao tác Node qua `preload` + `ipcMain.handle`.
2. Audio capture & DSP đặt ở một window; Stage Output chỉ nhận đặc trưng (không PCM).
3. Tắt `echoCancellation/noiseSuppression/autoGainControl` cho input interface ngoài.
4. Tự động kết nối lại khi thiết bị audio đổi/rút (sự kiện `devicechange`).
5. ASIO: ngoài MVP; để cổng mở bằng một lớp `AudioSource` trừu tượng (loopback | device | file) để sau này cắm native addon.
6. FFmpeg/yt-dlp là `extraResources`, chạy trong main/utility process, có hàng đợi và giới hạn song song.
7. Giữ logic DSP/shader thuần TS/WGSL-GLSL, tách khỏi Electron API → nếu sau này cần giảm dung lượng, có thể chuyển sang Tauri mà không viết lại lõi.

**Điều kiện đảo ngược quyết định (chuyển sang Tauri):** spike cho thấy Electron không đạt 60 fps ổn định khi hai window chạy cùng lúc, hoặc dung lượng/RAM bị yêu cầu cứng; **và** nhóm chấp nhận tự viết audio capture bằng Rust.

## 7. Spike xác minh đề xuất (trước khi chốt kiến trúc)

| # | Spike | Tiêu chí đạt |
|---|---|---|
| S1 | Electron: loopback `audio:'loopback'` → AnalyserNode, đo độ trễ (phát tiếng click, đo thời điểm nhận) | Trễ cảm nhận < ~50 ms, không rớt khi đổi output device |
| S2 | `getUserMedia` từ 1 audio interface DJ thật (WASAPI) | Ổn định ≥ 1 giờ, không tự xử lý tín hiệu |
| S3 | Hai window: Control Deck + Stage fullscreen màn 2, shader nặng + clip video 1080p | ≥ 58 fps trung bình trên Stage, không giật khi mở Control Deck preview |
| S4 | MessagePort truyền vector DSP 60 Hz | Jitter thấp, không backlog |
| S5 | Đóng gói `electron-builder` + FFmpeg + yt-dlp, chạy từ bản cài | Gọi được binary từ `process.resourcesPath` |
| S6 | (Tuỳ chọn) Tauri + cpal loopback làm đối chứng | So sánh trễ/độ phức tạp |

## 8. Hạn chế của nghiên cứu

- Số liệu kích thước/RAM lấy từ nguồn so sánh thứ cấp, chưa đo trên KAGURA VJ.
- Chưa kiểm chứng thực nghiệm độ trễ loopback và hành vi `audio:'loopback'` trên đúng bản Electron sẽ dùng; cần ghim phiên bản Electron và chạy S1–S4.
- Không có độ trễ ASIO được kiểm chứng; chỉ nêu khả năng kỹ thuật.
- Một số nguồn tìm kiếm là liên kết chuyển hướng; ưu tiên đối chiếu lại với tài liệu chính thức Electron (`desktopCapturer`, `session.setDisplayMediaRequestHandler`), Tauri (sidecar/multiwindow) và `cpal` khi bắt đầu triển khai.

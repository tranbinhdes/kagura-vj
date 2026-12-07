# KAGURA VJ

Phần mềm tạo visual thời gian thực cho DJ diễn show, lấy cảm hứng từ Nhật Bản và anime, phản ứng theo nhạc và mood.

## Language

**KAGURA VJ**:
Tên phần mềm; hệ thống visual thời gian thực gồm **Control Deck** và **Stage Output**.
_Avoid_: KITSUNE VJ, app

**Control Deck**:
Cửa sổ điều khiển của DJ/VJ: chọn nguồn audio, chỉnh hiệu ứng, xem preview, kích hoạt **Crowd Hype Trigger**.
_Avoid_: Dashboard, admin panel

**Stage Output**:
Cửa sổ toàn màn hình sạch, không có nút bấm, hiển thị visual lên máy chiếu hoặc màn hình LED.
_Avoid_: Projector window, preview

**Mood**:
Nhóm cảm xúc của bài nhạc (Zen/Chill, Cyberpunk/Neo-Tokyo, Action/Hype, Euphoric/Anime OP, Dark/Phonk, Retro/City Pop 80s) quyết định tập **Procedural Anime Shader** được dùng.
_Avoid_: Genre, vibe, theme

**Procedural Anime Shader**:
Hiệu ứng nền được vẽ bằng code thời gian thực theo phong cách Nhật Bản/anime, thuộc về một **Mood**.
_Avoid_: Background effect, scene

**Anime Cut-in Deck**:
Bộ clip/GIF anime (từ thư mục máy, do AI tìm trên máy hoặc tải từ internet) được chèn như cắt cảnh theo nhịp nhạc.
_Avoid_: Clip library, video pool

**Review Queue**:
Hàng chờ duyệt nhanh nơi clip AI tìm/tải về phải được DJ chấp thuận trước khi vào **Anime Cut-in Deck**.
_Avoid_: Moderation list, inbox

**Auto-Live**:
Công tắc cho phép clip AI tìm/tải được phát thẳng lên **Stage Output** mà bỏ qua **Review Queue**.
_Avoid_: Auto-approve, autopilot

**Overlay Preset**:
Cấu hình đã lưu của lớp text/logo DJ (nội dung, hiệu ứng, chế độ phản ứng âm thanh) để chuyển bằng một chạm.
_Avoid_: Template, logo style

**Crowd Hype Trigger**:
Nút/phím tắt tạo khoảnh khắc tương tác với khán giả trên **Stage Output** (đếm ngược Drop, giơ tay, nhảy, flash, sakura burst).
_Avoid_: Audience button, shoutout

**Live DSP Engine**:
Bộ phân tích âm thanh thời gian thực (BPM, dải tần, buildup, drop, **Mood**) cho nguồn audio ngoài hoặc tiếng máy tính.
_Avoid_: Audio analyzer, listener

**Mixset AI Cue-Sheet**:
Kịch bản visual theo mốc thời gian do AI sinh ra từ một file mixset được tải lên, gắn **Mood** và hiệu ứng cho từng đoạn.
_Avoid_: Timeline, playlist, setlist

**Master Blackout**:
Nút khẩn cấp tắt toàn bộ hình ảnh trên **Stage Output** ngay lập tức.
_Avoid_: Kill switch, panic button

**Stream-safe Mode**:
Chế độ chỉ dùng clip local do DJ sở hữu, tắt Sakugabooru, GIPHY và yt-dlp khi livestream hoặc ghi hình; áp dụng cho **Anime Cut-in Deck** và **Auto-Live**.
_Avoid_: Safe mode, DMCA mode

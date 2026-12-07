# Bản nháp 004 — Text/Logo Overlay & Crowd Hype Trigger (KAGURA VJ)

> Trạng thái: **NHÁP cho HITL, chưa chốt**. Thuật ngữ theo GLOSSARY.md (Overlay Preset, Crowd Hype Trigger, Master Blackout, Control Deck, Stage Output).

## 1. Text & DJ Logo Overlay — 24 hiệu ứng

Nguồn nội dung: logo PNG/SVG của DJ + text tùy chỉnh EN/JP (font JP: Noto Sans JP / Zen Antique / Yuji Syuku; cần fallback glyph).
Mỗi hiệu ứng có `reactivity` (audio-reactive): `none | kick | bass | mid | high | beat | energy`.

### Nhóm A — Neon / Glitch (6)
| # | Tên | Mô tả | Reactive mặc định |
|---|-----|-------|---|
| 01 | Neon Tube Flicker | Viền neon nhấp nháy như biển hiệu Shinjuku | energy |
| 02 | RGB Split Glitch | Tách kênh RGB, giật theo kick | kick |
| 03 | Scanline CRT | Quét dòng, méo CRT, VHS jitter | high |
| 04 | Chromatic Pulse Glow | Phát sáng nhiều lớp nở theo bass | bass |
| 05 | Datamosh Typeface | Chữ vỡ pixel/block khi buildup | energy |
| 06 | Hologram Flicker | Hologram xanh, nhiễu ngang | mid |

### Nhóm B — Kinetic / Beat-Bounce (6)
| # | Tên | Mô tả | Reactive |
|---|-----|-------|---|
| 07 | Beat Bounce | Logo scale nảy theo mỗi beat | beat |
| 08 | Kick Zoom Punch | Zoom mạnh + rung nhẹ trên kick | kick |
| 09 | Letter Wave | Từng chữ lượn sóng lệch pha | mid |
| 10 | Spin & Snap | Xoay 90°/180° snap theo bar | beat |
| 11 | Equalizer Letters | Chiều cao mỗi chữ theo dải tần | spectrum |
| 12 | Elastic Slide-In/Out | Trượt vào/ra có đàn hồi, theo phrase | beat |

### Nhóm C — Anime / Manga Impact (6)
| # | Tên | Mô tả | Reactive |
|---|-----|-------|---|
| 13 | Manga Impact Frame | Khung đen-trắng, speed-lines, chữ dày | kick |
| 14 | Katakana SFX Pop | Onomatopoeia (ドン!, ズドン!, ゴゴゴ) bật cạnh logo | beat |
| 15 | Halftone Burst | Chấm halftone nổ quanh chữ | bass |
| 16 | Shonen Title Card | Tiêu đề kiểu OP anime, viền dày + bóng | none/phrase |
| 17 | Speech Bubble Caption | Bong bóng thoại anime hiện câu text | manual |
| 18 | Sparkle Star Shine | Lấp lánh ★ kiểu mahou shoujo | high |

### Nhóm D — Zen / Calligraphy (6)
| # | Tên | Mô tả | Reactive |
|---|-----|-------|---|
| 19 | Sumi-e Ink Reveal | Chữ hiện như mực loang | phrase |
| 20 | Brush Stroke Write-On | Nét cọ thư pháp viết dần | phrase |
| 21 | Hanko Seal Stamp | Dấu triện đỏ đóng xuống theo kick mạnh | kick |
| 22 | Ensō Circle Frame | Vòng tròn Ensō vẽ quanh logo, thở theo nhạc | energy |
| 23 | Petal Drift Text | Chữ có cánh sakura trôi quanh | mid |
| 24 | Washi Paper Fade | Chữ trên giấy washi, mờ-rõ chậm | none |

### 1.1 Overlay Preset schema (đề xuất JSON)
```json
{
  "schemaVersion": 1,
  "id": "preset-uuid",
  "name": "Neon Opening",
  "logo": { "path": "assets/logo.svg", "type": "svg|png", "scale": 1.0, "anchor": "center|tl|tr|bl|br|custom", "offset": [0,0], "opacity": 1.0 },
  "text": { "lines": [{ "value": "DJ KAGURA", "lang": "en" }, { "value": "神楽", "lang": "ja" }], "font": "Zen Antique", "size": 96, "color": "#FF2E93", "stroke": { "w": 4, "color": "#000" } },
  "effect": { "id": "01-neon-tube-flicker", "params": { "intensity": 0.8, "speed": 1.0 } },
  "audioReactive": { "mode": "kick|bass|mid|high|beat|energy|spectrum|none", "sensitivity": 0.7, "smoothing": 0.3, "buildupBoost": true },
  "transition": { "in": "elastic", "out": "fade", "durationMs": 400 },
  "autoHide": { "enabled": false, "afterMs": 8000 },
  "hotkey": "Alt+1",
  "moodBinding": null
}
```
Lưu theo thư mục `presets/overlay/*.json`; chuyển Preset bằng một chạm / Alt+1..9; tối đa 1 Overlay Preset hoạt động (+1 đang chuyển tiếp).

## 2. Crowd Hype Trigger — 12 trigger

| # | Trigger | Hành vi trên Stage Output | Thời lượng | Kiểu |
|---|---------|---------------------------|-----------|------|
| 1 | 3-2-1 DROP Countdown | Số 3-2-1 khổng lồ đồng bộ BPM, kết bằng "DROP!" + flash | ~3 beat/bar (theo BPM) | one-shot |
| 2 | HANDS UP / 手を上げろ! | Chữ lớn EN/JP + biểu tượng bàn tay nảy theo beat | 4 bar | one-shot / giữ |
| 3 | JUMP! / 跳べ! | Chữ nảy lên xuống mạnh, nền rung | 4 bar | one-shot |
| 4 | MAKE SOME NOISE! | Chữ + sóng âm phình theo mic/âm lượng | 4–8 bar | one-shot |
| 5 | Strobe / Flash Burst | Nháy trắng theo beat/tần số cố định | giữ phím / 2 s | **hold** (có giới hạn an toàn) |
| 6 | Sakura Confetti Shower | Mưa cánh hoa sakura + confetti toàn màn hình | 6 s | one-shot |
| 7 | Katana Screen Slash | Vệt chém chéo, màn hình tách đôi rồi hợp lại | 0.6 s | one-shot |
| 8 | Domain Expansion Darken | Nền tối dần, vignette đỏ/tím, chữ Hán cuộn (kiểu mở lãnh địa) | 4 bar | toggle |
| 9 | Speedline Hyperdrive | Speedline hướng tâm + warp tốc độ | giữ phím | **hold** |
| 10 | DJ Shoutout Banner | Banner trượt ngang với text tùy ý (tên khách, chúc mừng) | 6–10 s | one-shot (text nhập sẵn) |
| 11 | Encore / アンコール! | Chữ アンコール! nhấp nháy lặp + vỗ tay (hiệu ứng) | tới khi tắt | toggle |
| 12 | Master Blackout | Tắt TOÀN BỘ hình ảnh Stage Output ngay lập tức (đen) | tới khi gỡ | toggle, ưu tiên cao nhất |

Quy tắc chung: trigger kích hoạt bằng phím/nút Control Deck; tùy chọn **Beat-Quantize** (chờ beat/bar kế tiếp, mặc định bật trừ Strobe, Slash, Blackout); có thể xếp chồng tối đa 2 trigger (trừ Blackout).

### 2.1 Master Blackout — hành vi đề xuất
- Phím: `Esc` đôi? → đề xuất **`B`** (toggle) + nút đỏ lớn Control Deck; **không** quantize, phản hồi ≤ 1 frame (cắt cứng, không fade; tùy chọn `Shift+B` = fade 0.5 s).
- Ẩn mọi layer kể cả Overlay & Hype; audio engine/DSP vẫn chạy ngầm; Control Deck hiển thị cảnh báo đỏ "BLACKOUT ACTIVE".
- Gỡ: nhấn lại `B` → khôi phục đúng trạng thái trước (không reset trigger đang chạy ngầm — **cần chốt**).

## 3. Render Z-order (dưới → trên)

| Tầng | Layer | Ghi chú |
|------|-------|---------|
| 1 | Background Shader | Procedural Anime Shader theo Mood |
| 2 | Anime Cut-in | Anime Cut-in Deck |
| 3 | Post-FX | Bloom, chromatic aberration, glitch toàn cục |
| 4 | Text/Logo Overlay | Overlay Preset (không bị Post-FX làm méo — **xem câu hỏi**) |
| 5 | Crowd Hype Trigger | Phủ trên Overlay |
| 6 | Master Blackout | Trên cùng, che tất cả |

Ghi chú: Domain Expansion Darken và Strobe là trigger toàn màn hình nhưng vẫn ở tầng 5; Katana Slash cần chụp framebuffer các tầng 1–4 để tách đôi.

## 4. Bản đồ phím tắt đề xuất

| Phím | Chức năng |
|------|-----------|
| `1`–`6` | Chọn Mood (Zen, Cyberpunk, Action, Euphoric, Dark, Retro) |
| `Q W E R / A S D F / G H J` | Crowd Hype Trigger #1–#11 (lưới 3 hàng; chốt ở Q23) |
| `B` | **Master Blackout** (nút đỏ khẩn cấp luôn hiện, tách khỏi lưới pad): phím `B` cắt ngay; bấm chuột phải giữ ~0,3 giây; `Shift+B` fade-out 0,5 s |
| `Space` | Bật/tắt Overlay hiện tại |
| `Alt+1`…`Alt+9` | Chuyển Overlay Preset 1–9 |
| `[` / `]` | Overlay Preset trước/sau |
| `\` | Đổi hiệu ứng Overlay ngẫu nhiên trong nhóm |
| `Shift+phím pad` | Trigger ở chế độ **không quantize** |
| `Esc` | Hủy mọi trigger đang chạy (không phải Blackout) |
| `Ctrl+Shift+B` | Blackout cứng ở cấp OS-hook (dự phòng khi Control Deck mất focus) |

Mọi phím có thể remap; trigger #1–#10 sắp xếp lại theo bảng trong Control Deck; hỗ trợ MIDI-map về sau.

## 5. An toàn & hiệu năng
- Strobe: giới hạn ≤ 3 Hz mặc định (cảnh báo photosensitive), mở khóa ≤ 10 Hz bằng cờ rõ ràng.
- Font/Logo preload để chuyển Preset không giật; mục tiêu 60 fps với 1 Overlay + 2 Trigger.

## 6. Câu hỏi mở
Xem phần phản hồi cho người dùng (grilling).

# KAGURA VJ — Đặc tả tổng hợp

Phần mềm visual thời gian thực cho DJ, phong cách Nhật Bản/anime, chạy trên Windows. Thuật ngữ theo [GLOSSARY.md](../GLOSSARY.md). Tham chiếu nghệ thuật và nhịp cảm xúc: Porter Robinson — Secret Sky Set (2020).

> Lưu ý: các số liệu (hiệu năng, quota, độ trễ) trong các tài liệu nguồn là ước lượng, chưa đo. Prototype 007 chưa được kiểm thử trên trình duyệt.

## Quyết định chính

| Mảng | Quyết định | Nguồn |
| --- | --- | --- |
| Runtime | Electron; WASAPI loopback sẵn; ASIO ngoài MVP; DSP chạy ở Control Deck, gửi đặc trưng sang Stage Output | [001](research/001-runtime-audio-capture.md) |
| AI & nguồn clip | Gemini Flash-Lite → Ollama qwen2.5:3b → heuristic; clip từ local, Sakugabooru, GIPHY, yt-dlp (opt-in) | [002](research/002-free-llm-anime-apis.md) |
| Shader | 54 shader, 6 Mood × 9; GPU rời 60fps, có iGPU Mode; SafeStrobe ≤3 Hz (mở được ≤10 Hz) | [003](drafts/003-shader-catalog-draft.md) |
| Overlay & Crowd Hype | 24 overlay, 12 trigger, Master Blackout | [004](drafts/004-overlay-and-crowd-hype-draft.md) |
| DSP & Cue-Sheet | Neo cue theo sự kiện; DSP là nguồn sự thật | [005](drafts/005-live-dsp-and-cue-sheet-draft.md) |
| Clip Discovery | Review Queue; Auto-Live chỉ phát clip đã duyệt; Stream-safe Mode | [006](drafts/006-ai-clip-discovery-review-queue-draft.md) |
| Control Deck | Chuẩn Apple Design; pad Q W E R / A S D F / G H J; Blackout nút đỏ riêng | [007](prototypes/007-control-deck-prototype.html) |
| Render | Compositor 6 tầng, 1080p 60fps, Adaptive Quality | [008](drafts/008-webgl2-render-pipeline-draft.md) |

Memo 001: [001-runtime-audio-capture.md](research/001-runtime-audio-capture.md)

## Lộ trình triển khai

1. **Phase 0 — Spike (S1–S4):** đo độ trễ loopback, thử audio interface thật, 2 cửa sổ 60fps, MessagePort.
2. **Phase 1 — MVP:** Electron, Control Deck chuẩn Apple Design, Live DSP cơ bản, compositor, 12 shader khởi đầu, Master Blackout.
3. **Phase 2 — Nội dung đầy đủ:** 54 shader, 24 overlay, 12 Crowd Hype Trigger, Adaptive Quality và iGPU Mode.
4. **Phase 3 — AI & đóng gói:** Mixset Cue-Sheet, Clip Discovery + Review Queue, Stream-safe Mode, installer Windows, test ổn định 2 giờ.

## Ngoài phạm vi đợt 1

MIDI controller cứng, DMX/Art-Net, macOS/Linux.

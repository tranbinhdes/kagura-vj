---
id: map
title: KAGURA VJ — Real-time Japanese & Anime DJ Visual Software
labels: [wayfinder:map]
status: completed
---

## Destination

Hoàn thiện đặc tả kiến trúc & thiết kế chi tiết cho **KAGURA VJ** (Desktop App Windows 60fps, Dual-Window **Control Deck** chuẩn `/apple-design` + **Stage Output**, 50+ **Procedural Anime Shader** theo 6 **Mood**, 20+ hiệu ứng Text/Logo, **Crowd Hype Trigger**, **Anime Cut-in Deck** với AI tìm/tải Local & Internet, **Live DSP Engine** 0ms + **Mixset AI Cue-Sheet** dùng Hybrid Free LLM), làm nền tảng để xây dựng phần mềm hoàn chỉnh.

## Notes

- Domain: biểu diễn visual DJ/VJ thời gian thực, thẩm mỹ Nhật Bản/anime. Xem [GLOSSARY.md](../GLOSSARY.md).
- Skills cần tham khảo: `grilling`, `domain-modeling`, `apple-design`, `prototype`, `research`.
- Tham chiếu nghệ thuật và nhịp cảm xúc: Porter Robinson — Secret Sky Set (2020) (YouTube).
- Ưu tiên: thảo luận bằng tiếng Việt, UI song ngữ EN–VI, mục tiêu Windows, giao diện Apple Design (phản hồi tức thì, spring có thể ngắt, vật liệu kính mờ).

## Decisions so far

<!-- Mỗi ticket đóng sẽ thêm một dòng: [tên ticket](link): tóm tắt một câu -->

- [Desktop Runtime & Windows Audio Capture (Electron vs. Tauri)](tickets/001-desktop-runtime-and-audio-capture.md): Chọn Electron (WASAPI loopback sẵn, DSP một nơi gửi đặc trưng sang Stage Output); ASIO ngoài MVP.
- [Free LLM Audio Limits & Anime Cut-in Source APIs](tickets/002-free-llm-and-anime-source-apis.md): Gemini Flash-Lite → Ollama qwen2.5:3b → heuristic; clip từ local, Sakugabooru, GIPHY, yt-dlp opt-in.
- [50+ Japanese & Anime Procedural Shader Catalog](tickets/003-visual-catalog-50-japanese-anime-shaders.md): 54 shader, GPU rời 60fps kèm iGPU Mode, SafeStrobe ≤3 Hz, DJ ghim Mood thắng.
- [20+ Text/Logo Overlay Effects & Crowd Hype Triggers](tickets/004-text-logo-20-effects-and-crowd-hype-triggers.md): 24 overlay, 12 trigger, Blackout phím B, overlay trên Post-FX.
- [Live DSP Engine & Mixset AI Cue-Sheet Schema](tickets/005-live-dsp-and-mixset-cue-sheet-architecture.md): Neo cue theo sự kiện; DSP là nguồn sự thật, AI chỉ chuẩn bị trước.
- [AI Anime Cut-in Discovery, Local Indexing & Review Queue UX](tickets/006-ai-anime-clip-discovery-and-review-queue.md): Auto-Live chỉ phát clip đã duyệt; thêm Stream-safe Mode.
- [Apple-Design Control Deck UI & Hotkey Layout Prototype](tickets/007-control-deck-apple-design-prototype.md): Pad Q W E R / A S D F / G H J, phím 1–6 chọn Mood, Blackout nút đỏ riêng.
- [WebGL2 Multi-Layer Render Pipeline & Dual-Window Sync](tickets/008-webgl2-dual-window-render-pipeline.md): 1080p 60fps, hạ chất lượng gợi ý trước, tự động khi bật Auto.

Bản đặc tả tổng hợp: [KAGURA-VJ-SPEC.md](../docs/KAGURA-VJ-SPEC.md).

## Not yet specified

- Installer Windows & kiểm tra driver/GPU trước khi chạy.
- Kế hoạch test ổn định show 2 giờ ở 60fps & rò rỉ VRAM.
- Lộ trình triển khai sau khi xong spec (MVP → đủ 50+ Shader & 20+ Overlay → AI Mixset & Auto-Downloader).

## Out of scope

- Kết nối MIDI Controller cứng và DMX/Art-Net ánh sáng sân khấu (để bản nâng cấp sau).
- Bản build macOS/Linux ở Phase 1.

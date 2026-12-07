---
id: "005"
title: Live DSP Engine & Mixset AI Cue-Sheet Schema
labels: [wayfinder:grilling]
status: closed
assignee: null
blocked_by: ["001", "002"]
---

## Question

Sau khi có kết quả [Desktop Runtime & Windows Audio Capture](001-desktop-runtime-and-audio-capture.md) và [Free LLM Audio Limits & Anime Cut-in Source APIs](002-free-llm-and-anime-source-apis.md): **Live DSP Engine** phát hiện BPM/drop/**Mood** thế nào, và schema của **Mixset AI Cue-Sheet** (mốc thời gian, mood, hiệu ứng, ghi đè thủ công, fallback offline) ra sao?

## Resolution

Mặc định neo cue theo sự kiện: DJ chơi ở deck ngoài, KAGURA nghe qua loopback hoặc audio interface; chế độ tự phát file mixset khóa theo thời gian là tùy chọn. DSP là nguồn sự thật: white-out/flash chỉ bắn khi DSP xác nhận, AI chỉ chuẩn bị trước. Ưu tiên: Master Blackout > DJ override > cue DJ đã sửa > cue AI > Live DSP. Chi tiết: [bản nháp 005](../../docs/drafts/005-live-dsp-and-cue-sheet-draft.md).

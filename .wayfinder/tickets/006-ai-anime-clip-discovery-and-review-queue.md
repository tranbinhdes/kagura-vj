---
id: "006"
title: AI Anime Cut-in Discovery, Local Indexing & Review Queue UX
labels: [wayfinder:grilling]
status: closed
assignee: null
blocked_by: ["002"]
---

## Question

Sau khi có [Free LLM Audio Limits & Anime Cut-in Source APIs](002-free-llm-and-anime-source-apis.md): quy trình AI quét thư mục máy, tìm/tải từ internet, gắn thẻ **Mood**, và trải nghiệm **Review Queue** / **Auto-Live** (thư mục cấp phép, cache, quản lý dung lượng) được thiết kế thế nào?

## Resolution

Auto-Live chỉ phát clip đã qua Review Queue (pool đã duyệt, chọn lại theo Mood). Thêm **Stream-safe Mode**: chỉ dùng clip local của DJ, tắt Sakugabooru/GIPHY/yt-dlp khi stream hoặc ghi hình. Chi tiết: [bản nháp 006](../../docs/drafts/006-ai-clip-discovery-review-queue-draft.md).

---
id: "002"
title: Free LLM Audio Limits & Anime Cut-in Source APIs
labels: [wayfinder:research]
status: closed
assignee: null
blocked_by: []
---

## Question

Giới hạn thực tế của Gemini Free API (độ dài/dung lượng audio, quota, định dạng) và Ollama local cho phân tích mixset là gì? Nguồn clip anime nào (Sakugabooru, Tenor/GIPHY…) có API ổn định, điều khoản sử dụng cho phép tải về cache?

## Resolution

LLM Router: Gemini 2.5 Flash-Lite (online, ưu tiên gửi tóm tắt DSP dạng text) → Ollama qwen2.5:3b (offline) → heuristic. Nguồn clip: thư mục local → Sakugabooru → GIPHY → yt-dlp (opt-in, không dùng cho Auto-Live); Tenor loại vì có thể đã ngừng. Hạn mức free và trạng thái Tenor cần xác minh. Chi tiết: [002-free-llm-anime-apis.md](../../docs/research/002-free-llm-anime-apis.md).

---
id: "008"
title: WebGL2 Multi-Layer Render Pipeline & Dual-Window Sync
labels: [wayfinder:grilling]
status: closed
assignee: null
blocked_by: ["001", "003", "004"]
---

## Question

Sau khi có [Desktop Runtime & Windows Audio Capture](001-desktop-runtime-and-audio-capture.md), [50+ Japanese & Anime Procedural Shader Catalog](003-visual-catalog-50-japanese-anime-shaders.md) và [20+ Text/Logo Overlay Effects & Crowd Hype Triggers](004-text-logo-20-effects-and-crowd-hype-triggers.md): pipeline render nhiều lớp (nền, cut-in, overlay) và cách đồng bộ **Control Deck** với **Stage Output** để giữ 60fps được thiết kế thế nào?

## Resolution

Stage Output mặc định 1080p 60fps, hỗ trợ 4K. Thứ tự hạ tải: hạ độ phân giải → bỏ Post-FX đắt → cap 30fps. Mặc định chỉ gợi ý để DJ xác nhận; tự đổi trong show chỉ khi bật "Auto". Overlay mặc định `affectedByPostFX=false`. Chi tiết: [bản nháp 008](../../docs/drafts/008-webgl2-render-pipeline-draft.md).

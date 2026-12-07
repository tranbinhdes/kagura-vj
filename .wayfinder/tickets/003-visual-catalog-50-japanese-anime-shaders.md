---
id: "003"
title: 50+ Japanese & Anime Procedural Shader Catalog
labels: [wayfinder:grilling]
status: closed
assignee: null
blocked_by: []
---

## Question

Danh mục cụ thể 50+ **Procedural Anime Shader** chia theo 6 **Mood** là gì (tên, mô tả, cách phản ứng theo bass/beat)? Quy tắc chuyển cảnh (cross-fade, hard-cut khi Drop, manga-wipe) và xoay vòng luân phiên ra sao?

## Resolution

Chốt danh mục 54 shader (6 Mood × 9), xem [bản nháp](../../docs/drafts/003-shader-catalog-draft.md). GPU rời là mục tiêu chính (60fps, giữ 6 shader nặng), kèm iGPU Mode và Adaptive Quality (hạ độ phân giải, cho phép tụt fps). SafeStrobe ≤3 Hz mặc định, DJ mở được tới ≤10 Hz. DSP tự đề xuất Mood nhưng DJ ghim tay luôn thắng; shader đổi ở đầu bar, hard-cut khi Drop cắt ngay. Tham chiếu nghệ thuật và nhịp: Porter Robinson — Secret Sky Set (2020).

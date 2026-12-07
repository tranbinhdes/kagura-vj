---
id: "004"
title: 20+ Text/Logo Overlay Effects & Crowd Hype Triggers
labels: [wayfinder:grilling]
status: closed
assignee: null
blocked_by: []
---

## Question

Danh mục 20+ hiệu ứng Text/Logo (**Overlay Preset**, chế độ audio-reactive) và bộ **Crowd Hype Trigger** (đếm ngược Drop, 手を上げろ, Jump, Flash/Strobe, Sakura Burst…) gồm những gì? Phím tắt và hành vi của **Master Blackout** thế nào?

## Resolution

Chốt 24 hiệu ứng Text/Logo và 12 Crowd Hype Trigger, xem [bản nháp](../../docs/drafts/004-overlay-and-crowd-hype-draft.md). Master Blackout: `B` cắt cứng 1 frame, `Shift+B` fade 0,5 giây, khôi phục đúng trạng thái trước đó, có phím dự phòng khi Control Deck mất focus. Overlay nằm trên Post-FX (cờ `affectedByPostFX` cho Glitch/Datamosh); Crowd Hype xếp chồng lên overlay, riêng Domain Expansion và Blackout tạm ẩn overlay. SafeStrobe ≤3 Hz mặc định, mở được tới ≤10 Hz. Tham chiếu: Secret Sky Set (2020).

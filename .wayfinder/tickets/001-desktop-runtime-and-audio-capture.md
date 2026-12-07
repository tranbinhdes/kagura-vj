---
id: "001"
title: Desktop Runtime & Windows Audio Capture (Electron vs. Tauri)
labels: [wayfinder:research]
status: closed
assignee: null
blocked_by: []
---

## Question

Nên chọn Electron hay Tauri cho **KAGURA VJ** trên Windows? Cần nghiên cứu: hiệu năng WebGL2 60fps, chạy 2 cửa sổ (**Control Deck** + **Stage Output**) đa màn hình, và cách thu **System Audio Loopback** (WASAPI) cùng audio interface ngoài với độ trễ thấp cho **Live DSP Engine**.

## Resolution

Chọn **Electron**: có WASAPI loopback sẵn (`setDisplayMediaRequestHandler`, `audio:'loopback'`), audio interface qua WASAPI/`getUserMedia`, ASIO để ngoài MVP. Live DSP chạy ở Control Deck rồi gửi vector đặc trưng ~60Hz sang Stage Output qua MessagePort. Số liệu size/RAM/độ trễ chưa đo thực tế; cần spike S1–S4 trước khi chốt. Chi tiết: [001-runtime-audio-capture.md](../../docs/research/001-runtime-audio-capture.md).

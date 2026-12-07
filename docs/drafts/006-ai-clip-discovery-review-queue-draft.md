# Draft 006 — AI Anime Cut-in Discovery, Local Indexing & Review Queue

> Trạng thái: **bản nháp để grilling** · Phụ thuộc: ticket 006, research 002, GLOSSARY. Thuật ngữ: **Anime Cut-in Deck**, **Review Queue**, **Auto-Live**, **Mood**, **Control Deck**, **Stage Output**.

## 1. Nguyên tắc
1. **Offline-first**: show không bao giờ phụ thuộc internet; Deck ưu tiên clip trong máy.
2. **Chỉ quét thư mục được cấp phép** (allow-list do DJ chọn). Không đụng thư mục khác.
3. **Mọi clip AI tìm/tải → `pending` → Review Queue**, trừ khi DJ bật **Auto-Live** (và vẫn bị chặn bởi bộ lọc an toàn).
4. Ghi nguồn (attribution) cho mọi clip; không phân phối lại.

## 2. Quét & lập chỉ mục thư mục máy

**Cấp phép:** lần đầu, DJ thêm thư mục (`Add folder`) → lưu `allowed_folders` trong config. Quét đệ quy, đuôi `mp4/webm/mov/mkv/gif`, bỏ qua symlink ra ngoài allow-list, có nút *Remove folder* (xoá index của thư mục đó).

**Pipeline (nền, ưu tiên thấp, không ảnh hưởng FPS Stage Output):**
```
watcher (khởi động + FS events) → ffprobe (duration, fps, size)
 → lọc: 0.5–10 s hoặc tự cắt shot (PySceneDetect) → thumbnail + preview 480p
 → heuristic Mood → (tuỳ chọn) LLM tinh chỉnh → ghi SQLite
```
Khoá định danh: `md5` (hoặc xxhash cho file lớn) + đường dẫn; quét tăng dần theo `mtime/size`.

**Gắn Mood tự động (3 tầng, rẻ → đắt):**
| Tầng | Cách làm | Chi phí |
|---|---|---|
| H1 Heuristic hình ảnh | Lấy 3–5 khung/shot: hue/saturation/brightness trung bình, tỉ lệ neon (cyan/magenta), tông ấm, độ tương phản; **motion**: mean optical flow/frame-diff, tần suất cắt cảnh | CPU, ms/clip |
| H2 Luật → Mood | Ví dụ: motion cao + tương phản cao → Action/Hype; neon + tối → Cyberpunk; pastel sáng + motion thấp → Zen/Chill; tông cam-hồng-tím → City Pop; tối + saturation thấp + motion giật → Dark/Phonk; sáng, rực, motion vừa-cao → Euphoric | CPU |
| H3 LLM (tuỳ chọn, mặc định tắt) | Gửi **text mô tả** (palette, motion score, tên file, tag Sakugabooru) cho Gemini Flash-Lite / Ollama `qwen2.5:3b` với schema JSON `enum` 6 Mood; chỉ chạy cho clip độ tin cậy H2 thấp. Không gửi video thô (quota, riêng tư) | quota-aware, cache |

Lưu `mood_primary`, `mood_scores{}`, `confidence`, `mood_source (heuristic|llm|manual)`. DJ sửa tay → `manual` ghi đè và dùng làm dữ liệu hiệu chỉnh ngưỡng. Router LLM dùng lại thiết kế research 002 §5 (Gemini → Ollama → heuristic).

**Schema SQLite (dùng chung local + internet):**
`clips(id, source[local|sakugabooru|giphy|ytdlp], source_id, path, url, md5, duration, mood_primary, mood_scores, motion, palette, tags, rating, license_note, status[pending|approved|rejected], fetched_at, last_used_at, size_bytes)`.

## 3. Khám phá & tải từ internet

Kích hoạt từ **Cue-Sheet** (`cutin_queries` theo Mood) hoặc nút *Find more for this Mood*. Chạy nền, tách khỏi render loop.

| Nguồn | Vai trò | Quy tắc |
|---|---|---|
| **Sakugabooru** | Chính | `post.json`, luôn `rating:safe`, loại `questionable/explicit`; throttle ≥1–2 s/req, 1 kết nối, User-Agent `KaguraVJ/x.y`; map Mood→tag (research 002 §5, cần thử nghiệm) |
| **GIPHY** | Phụ (fallback) | Cần key (beta ~100 call/giờ); ép `rating=g`; ưu tiên MP4; cache TTL ngắn, giữ ID/URL, hiển thị attribution |
| **yt-dlp** | Opt-in | Mặc định **tắt**; chỉ cho **URL do DJ dán**, không tự tìm/tải; cảnh báo ToS/bản quyền lần đầu; `--download-archive`, sleep, `--max-filesize`, cắt đoạn; gặp 429/bot-check → dừng & báo, không lách |
| Tenor | Loại | Ngừng hoạt động (cần xác minh) |

**Xử lý sau tải:** kiểm `md5` (trùng → bỏ) → ffmpeg transcode **H.264 720p, ≤3–5 s, không audio, GOP ngắn** (seek/phát tức thì) → thumbnail + preview → chạy H1/H2 Mood → ghi `pending`.

**Cache:** `cache/cutins/<source>/<id>.mp4` + `index.sqlite`. **LRU cap** mặc định 5 GB (chỉnh được): xoá theo `last_used_at`; **không bao giờ xoá clip đang `approved` trong Set đang mở/được ghim** (pin); clip local không bị đụng (chỉ cache tải về). Blocklist tag chỉnh được. Retry exponential backoff; trạng thái hiển thị ở Control Deck (đang tải/lỗi/đạt cap).

## 4. UX: Review Queue vs Auto-Live

### Review Queue (mặc định)
- Panel trong Control Deck: lưới thumbnail + preview tự lặp (muted), badge Mood/nguồn/rating.
- **Phím nhanh:** `→`/`A` = Approve, `←`/`R` = Reject, `↑` = đổi Mood (menu 1–6), `Space` = preview full trên Control Deck (không lên Stage Output), `Z` = undo, `B` = block tag/nguồn. Click: nút ✓/✗ lớn, kéo-thả tới Mood bin. Thao tác hàng loạt: chọn nhiều + Approve all.
- Mục tiêu: duyệt 1 clip < 1 s. Clip đã `rejected` lưu md5 để không tải lại. Huy hiệu số clip đang chờ.
- Chỉ `approved` vào Deck. Tag Mood hiển thị để sửa trong lúc duyệt.

### Auto-Live (công tắc, mặc định TẮT)
- Cho clip AI tải **phát thẳng** lên Stage Output, bỏ qua Review Queue.
- **Guardrail cứng (không tắt được):** chỉ Sakugabooru `rating:safe` / GIPHY `g`; không yt-dlp; qua blocklist; đã transcode xong; có Mood confidence ≥ ngưỡng. Clip đủ điều kiện vẫn lưu `pending_review_after` để duyệt hậu kỳ (hiện danh sách "đã phát tự động" → Reject sẽ cấm lần sau).
- Nút `Master Blackout` luôn thắng; banner đỏ "AUTO-LIVE ON" trên Control Deck.

### Phát cut-in đồng bộ beat (tinh thần Porter Robinson *Secret Sky* Set 2020)
Cảm hứng: anime/cut cảnh đập đúng nhịp, ngắn, gắt, gắn với cảm xúc đoạn nhạc (build → drop).
- **Quantize:** cut-in chỉ bắt đầu trên **beat/bar** từ Live DSP Engine (hoặc Cue-Sheet); độ dài = 1/2/4 beat (hoặc 1 bar), kết thúc trên beat.
- **Trigger theo cấu trúc:** build-up → clip tăng tần suất (mỗi beat → nửa beat); **drop** → 1 clip dài full-bleed + flash; breakdown → thưa, clip Zen.
- **Chọn clip:** lọc theo Mood hiện tại, trọng số theo motion (drop ưu tiên motion cao), tránh lặp (cooldown/shuffle bag), ưu tiên local > cache.
- **Transition:** hard cut / flash trắng / glitch 1–3 frame, theo Mood; clip bắt đầu ở frame "action" (in-point tự chọn theo motion peak).
- **Latency:** preload trước 1 bar vào texture; decode H.264 720p; nếu chưa kịp → bỏ cut-in (không bao giờ khựng hình).
- Tuỳ chỉnh: mật độ cut-in, độ dài, bật/tắt theo Mood.

## 5. Rủi ro & mục cần xác minh
- [ ] Ngưỡng heuristic Mood cần hiệu chỉnh bằng dữ liệu thật (đo confusion với tag tay).
- [ ] Sakugabooru: `rating`, tên tag, Terms; GIPHY: rating/attribution/cache.
- [ ] Pháp lý: stream/ghi show chứa clip có bản quyền (DMCA/Content ID) — khuyến cáo trong UI.
- [ ] CPU optical flow khi đang render show → throttle/idle-only scanning.

## 6. Câu hỏi grilling
Xem phản hồi gửi parent.

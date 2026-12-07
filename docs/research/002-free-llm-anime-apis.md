# Research 002 — Free LLM (Gemini/Ollama) & Nguồn Anime Cut-in

> Ngày: 2026-12-04 · Phương pháp: `search_web` (tóm tắt có trích dẫn, nhiều nguồn là blog/reddit nên **độ tin cậy trung bình**). Mức tin cậy ghi ở từng mục: ✅ khá chắc · ⚠️ cần xác minh trên dashboard/tài liệu chính thức trước khi hard-code.

## 0. Tóm tắt nhanh

| Chủ đề | Kết luận |
|---|---|
| Gemini audio | Nhận audio trực tiếp (WAV/MP3/FLAC/AAC/OGG/M4A/Opus…), tối đa ~9.5 giờ/prompt, 32 token/giây (~1.920 token/phút) ✅ |
| Files API | ≤ 2 GB/file, 20 GB/project, tự xoá sau 48 giờ ✅ |
| Free-tier quota | Rất thấp & hay đổi: ~5–15 RPM, ~20–1.000 RPD tuỳ model, ~250K TPM ⚠️ (xem quota thực trong AI Studio) |
| Ollama | Hỗ trợ Structured Outputs (JSON Schema qua `format`) ✅ → phù hợp biến *tóm tắt DSP dạng text* thành Cue-Sheet JSON. Model 3–4B chạy được trên máy 8 GB RAM ✅ |
| Sakugabooru | API Danbooru-style `/post.json`, không cần key, nhưng phải throttle + User-Agent riêng ✅ (chi tiết ToS cần đọc trực tiếp) |
| Tenor | ⚠️ **Nguồn tìm kiếm báo Tenor API đã ngừng nhận key mới từ 13/01/2026 và tắt hẳn 30/06/2026 → KHÔNG dùng** (cần xác minh nhanh, nhưng rủi ro đủ lớn để loại) |
| GIPHY | Beta key miễn phí ~100 call/giờ ✅; muốn hơn phải xin Production key |
| yt-dlp | Dùng được cho nguồn *do người dùng cung cấp URL*; tải từ YouTube vi phạm ToS YouTube và có rủi ro bản quyền ✅ |

## 1. Google Gemini API — Free Tier

### 1.1 Audio input
- Định dạng MIME: `audio/wav`, `audio/mp3`, `audio/aiff`, `audio/aac`, `audio/ogg`, `audio/flac` (cùng M4A/Opus/WebM…) ✅.
- Audio bị downsample về 16 Kbps, đa kênh gộp mono ✅ → **Gemini không "nghe" chất lượng cao**; phù hợp cảm nhận mood/cấu trúc (intro/build/drop), *không* phù hợp tìm beat chính xác ms. Phải để DSP cục bộ lo BPM/onset.
- Độ dài tối đa ~9.5 giờ/prompt; 32 token/giây ⇒ mixset 1 giờ ≈ 115K token, 2 giờ ≈ 230K token ✅ (còn trong context 1M của dòng 2.5 Flash/Flash-Lite).
- **Cảnh báo quota:** mixset 2 giờ ≈ 230K token xấp xỉ giới hạn TPM ~250K của free tier ⚠️ → nên cắt mixset thành chunk 10–20 phút hoặc gửi audio nén thấp (mono 16 kHz) và gửi thêm DSP summary.

### 1.2 Files API
- ≤ 2 GB/file, tổng 20 GB/project, tự xoá sau 48 giờ ✅. Inline payload giới hạn (~20–100 MB tuỳ nguồn) → **luôn dùng Files API cho mixset**; không dựa vào việc file còn tồn tại (cache kết quả Cue-Sheet cục bộ).

### 1.3 Rate limit free tier ⚠️
- Tính **theo project** (không theo API key), reset RPD lúc 00:00 giờ Pacific ✅.
- Flash/Flash-Lite: ~5–15 RPM; ~20–1.000 RPD; ~250K TPM. Google thường xuyên đổi và deprecate model/preview → **không hard-code số**; đọc cấu hình từ `config.json` và xử lý HTTP 429 bằng exponential backoff.
- Dữ liệu free tier có thể được Google dùng để cải thiện sản phẩm (lưu ý riêng tư nếu mixset chưa phát hành) ⚠️.

### 1.4 Model khuyến nghị
- **Mặc định: Gemini 2.5 Flash-Lite** (quota rộng nhất, đủ cho tác vụ cấu trúc/JSON); nâng lên **2.5 Flash** khi cần chất lượng nhận định mood tốt hơn. Dùng `response_mime_type="application/json"` + `response_schema` để ép JSON ✅ (tính năng chuẩn của Gemini API).
- Kiểm tra tên model còn hiệu lực lúc phát triển (alias có thể chuyển sang thế hệ mới).

### 1.5 Hai chế độ gọi
1. **Audio trực tiếp** (chất lượng mood tốt, tốn token).
2. **Text-only DSP summary** (rẻ, ~vài K token cho cả mixset) — *khuyến nghị làm mặc định*, audio chỉ gửi cho đoạn mơ hồ.

## 2. Ollama — Fallback offline

Ollama hỗ trợ `format` = JSON Schema (structured outputs) ✅ → dùng để ép đúng schema Mixset AI Cue-Sheet.

| Model | Tải (Q4) | RAM tối thiểu / khuyến nghị | Ghi chú |
|---|---|---|---|
| `gemma3:1b` | ~0.8 GB | 4 / 8 GB | Rất nhẹ, JSON đơn giản, dễ sai mood |
| `qwen2.5:3b` | ~1.9 GB | 6–8 / 8–16 GB | **Đề xuất mặc định**: bám schema/JSON tốt trong nhóm 3B |
| `llama3.2:3b` | ~2.0 GB | 6–8 / 8–16 GB | Thay thế tương đương |
| `phi4-mini` (3.8B) | ~2.3–2.5 GB | 8 / 16 GB | Suy luận tốt, nặng hơn |
| `gemma3:4b` | ~3.3 GB | 8 / 12–16 GB | Chất lượng cao nhất nhóm nhỏ |

(Số RAM từ blog bên thứ ba ⚠️ — chỉ mang tính ước lượng.)

**Thiết kế đầu vào cho LLM nhỏ:** đừng đưa raw audio. DSP (librosa/essentia/aubio) tính mỗi segment 8–16 bar: `{t_start, t_end, bpm, rms_energy, spectral_centroid, onset_density, low/mid/high ratio, energy_delta}` → LLM chỉ **phân loại Mood + chọn hiệu ứng** theo enum. Giữ context 2–8K token, chia chunk ~20 segment/lần, `temperature` 0–0.2, schema có `enum` cho Mood (6 Mood trong GLOSSARY) → hậu kiểm bằng validator, fallback sang luật heuristic (energy → Mood) nếu JSON hỏng.

## 3. Nguồn clip anime cut-in

### 3.1 Sakugabooru ✅ (nguồn chính đề xuất)
- Danbooru-style: `GET https://www.sakugabooru.com/post.json?tags=<tags>&limit=<n>&page=<p>` — không cần API key cho đọc ✅.
- Hosting do cộng đồng tự nuôi, băng thông hạn chế → **throttle ≥ 1–2 s/request, 1 kết nối tải đồng thời, User-Agent mô tả app (`KaguraVJ/0.x (contact)`)**, tránh bulk-scrape.
- Lọc: Sakugabooru có trường `rating` (s/q/e) theo mô hình Danbooru ⚠️ (xác minh qua thử `post.json`); luôn thêm `rating:safe` vào tags và loại bỏ post có tag nhạy cảm (`-rating:questionable -rating:explicit`). Sau lọc API vẫn qua **Review Queue** (đúng GLOSSARY) vì tag có thể sai.
- Nội dung: bản quyền thuộc studio/animator; trang phục vụ tham khảo/học thuật. **Chỉ lưu cache cục bộ, không phân phối lại**; lưu `post_id`, `source`, `tags`, `md5`, URL gốc để ghi nguồn. Định dạng thường MP4/WebM, có file preview nhỏ (tốt cho preview trong Control Deck).
- ⚠️ Đọc trang Terms/Help của site trước khi release.

### 3.2 GIPHY ✅ (nguồn bổ sung, GIF/meme)
- Cần API key; **beta key ~100 call/giờ**, muốn hơn phải đăng ký Production ✅.
- Có tham số `rating` (g/pg/pg-13/r) → **ép `rating=g` hoặc `pg`** ⚠️ xác minh tham số trong docs.
- ToS GIPHY yêu cầu hiển thị attribution/“Powered by GIPHY” và hạn chế lưu trữ lâu dài nội dung — nên **cache ngắn hạn (TTL), giữ ID/URL thay vì lưu vĩnh viễn** ⚠️; dùng dạng MP4 nhẹ thay vì GIF khi có thể.
- Chất lượng anime thấp (reaction GIF, watermark), dùng như fallback.

### 3.3 Tenor ⚠️ — loại khỏi thiết kế
- Kết quả tìm kiếm: ngừng key mới 13/01/2026, tắt API ngày 30/06/2026 (Discord, X… chuyển sang GIPHY/Klipy). Nguồn gồm Medium/Reddit nên cần xác minh, nhưng không đáng đầu tư dù đúng hay sai. (Trước đó: giới hạn mặc định ~1 req/s; cache cho phép nhưng phải refresh URL định kỳ.)
- Ứng viên thay thế để khảo sát sau: **Klipy** (chưa xác minh).

### 3.4 yt-dlp — "Media Downloader" cho URL do người dùng đưa
- Ưu: hỗ trợ hàng nghìn site, trích xuất định dạng, cắt đoạn (`--download-sections`), chuyển mã bằng ffmpeg.
- **ToS/pháp lý:** YouTube cấm tải trừ khi có nút tải chính thức; tải nội dung có bản quyền có thể là vi phạm bản quyền ngoài ToS ✅. → App chỉ **là công cụ**, DJ tự chịu trách nhiệm; hiển thị cảnh báo lần đầu, **mặc định tắt**, không tự động tìm & tải clip YouTube cho Auto-Live. Tránh dùng cho phân phối/stream công khai; nếu DJ stream/ghi hình show, rủi ro DMCA/Content ID.
- Thực hành tốt: `--download-archive archive.txt` (không tải lại), `--sleep-requests 1`, `--sleep-interval 5 --max-sleep-interval 15`, `--limit-rate`, `--max-filesize`, `-f "bv*[height<=720][ext=mp4]"`, bắt lỗi 429/“confirm you’re not a bot” → dừng & báo, **không** vượt bot-check bằng cách tự động hoá lách (tuân thủ chính sách chống bot).
- yt-dlp cần cập nhật thường xuyên (site đổi) → bundle kèm cơ chế `yt-dlp -U` hoặc nhắc người dùng.

## 4. Caching & an toàn nội dung (áp dụng chung)

1. **Cache cục bộ** `cache/cutins/<source>/<id>.mp4` + `index.sqlite` (source, id, url, tags, rating, md5, license_note, fetched_at, status: `pending|approved|rejected`).
2. Mọi clip tải về → `pending` → **Review Queue**; chỉ `approved` vào Anime Cut-in Deck. **Auto-Live** chỉ cho clip đã qua bộ lọc rating an toàn + (khuyến nghị) giới hạn nguồn Sakugabooru `rating:safe`.
3. Chuyển mã sẵn về H.264 720p ≤ ~3–5 s/clip để phát mượt và giảm tải GPU.
4. Dedupe theo `md5`; giới hạn dung lượng cache (LRU, ví dụ 5 GB).
5. Blocklist tag cục bộ (người dùng chỉnh được); không bao giờ dùng `rating:explicit/questionable`.
6. Offline-first: Deck luôn ưu tiên clip trong thư mục máy; mạng chỉ là bổ sung (show không được phụ thuộc internet).
7. Lưu attribution (source URL) để hiện trong Control Deck.

## 5. Kiến trúc đề xuất: Hybrid AI & Media Downloader

```
Mixset file ──► Live/Offline DSP (librosa/essentia): BPM, onset, energy, bands
                       │ segment summary JSON (text nhỏ)
                       ▼
        ┌─────── LLM Router ────────┐
        │ 1. Gemini 2.5 Flash-Lite  │  (online, JSON schema, quota-aware, backoff)
        │ 2. Ollama qwen2.5:3b      │  (offline fallback, format=JSON Schema)
        │ 3. Heuristic rules        │  (energy→Mood, không cần AI)
        └───────────┬───────────────┘
                    ▼ validate (jsonschema) ──► Mixset AI Cue-Sheet (cache theo hash file)
                    
Cue-Sheet có thể kèm "cutin_queries" (tag Mood→anime) ──► Media Downloader:
   Local folder (ưu tiên) → Sakugabooru (rating:safe, throttle) → GIPHY (rating g, fallback)
   → yt-dlp (opt-in, URL do người dùng) ──► transcode ──► Review Queue ──► Cut-in Deck
```

**Quy tắc router:** thử Gemini nếu có key & còn quota → lỗi 429/mạng/timeout ⇒ Ollama (nếu cài) ⇒ heuristic. Mọi đầu ra đều qua cùng JSON schema + validator; cache theo SHA-256 mixset + phiên bản prompt để không tiêu quota lần hai.

**Mapping Mood → tag Sakugabooru gợi ý (cần thử nghiệm):** Action/Hype → `fighting`, `effects`; Euphoric/Anime OP → `opening`, `animated_opening`(⚠️ xác minh tên tag); Cyberpunk → `mecha`, `science_fiction`; Zen/Chill → `nature`, `water`; Dark/Phonk → `smoke`, `dark`; City Pop → `city`, `night`.

## 6. Rủi ro & việc cần xác minh tiếp
- [ ] Quota Gemini thực tế trên dashboard AI Studio của chính tài khoản (con số khác nhau theo nguồn).
- [ ] Tên model Gemini hiện hành & thời điểm deprecate.
- [ ] Thử `post.json` Sakugabooru: trường `rating`, `file_url`, `preview_url`, cú pháp tag; đọc trang Terms.
- [ ] Xác nhận docs GIPHY: tham số `rating`, yêu cầu attribution, chính sách lưu cache.
- [ ] Xác nhận trạng thái Tenor (trang developers.google.com/tenor) và cân nhắc Klipy.
- [ ] Đo chất lượng JSON/Mood của qwen2.5:3b vs gemma3:4b bằng bộ mixset mẫu.
- [ ] Quyết định chính sách pháp lý khi DJ stream show (nhạc + clip anime có bản quyền).

## 7. Nguồn (qua search_web; link redirect)
Google AI docs (audio understanding, Files API, rate limits), ollama.com (structured outputs), tài liệu/blog GIPHY & Tenor, ytdlp.org, các bài apidog/viblo/zimaspace/lumadock (quota & RAM ước lượng). Các con số từ blog/reddit đã đánh dấu ⚠️.

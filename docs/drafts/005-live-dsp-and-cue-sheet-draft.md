# Draft 005 — Live DSP Engine & Mixset AI Cue-Sheet

> Trạng thái: **bản nháp để grilling**. Thuật ngữ theo `GLOSSARY.md`. Dựa trên kết luận ticket 001 (Electron, WASAPI loopback qua `audio:'loopback'`) và 002 (Gemini free tier, Ollama local). Mọi con số ngưỡng/ms là **giá trị khởi điểm cần hiệu chỉnh bằng mixset thật**, không phải số đã đo.

## 1. Live DSP Engine

### 1.1 Nguồn vào & đường ống

```
[System loopback (WASAPI)]──┐
                            ├─► MediaStream ─► AudioContext ─► AudioWorklet "dsp-worklet"
[Audio interface (mic/line)]┘   (chọn ở Control Deck)           │ (128-sample quantum → ring buffer 2048)
                                                                ▼
                                  FFT 2048 (hop 512) ─► bands, flux, onset ─► Beat/Bar Tracker
                                                                ▼
                                  Buildup/Drop Detector ─► Mood Classifier (6 Mood, EMA)
                                                                ▼
                        DspFrame (~60 Hz, struct nhỏ) ─► MessagePort ─► Control Deck ─► IPC/BroadcastChannel ─► Stage Output
```

- **Loopback**: main process `setDisplayMediaRequestHandler(... audio:'loopback')`; renderer `getDisplayMedia`, hủy video track ngay. Cảnh báo ở Control Deck khi master volume Windows = 0 (loopback là post-mixer).
- **Interface ngoài**: `getUserMedia({audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:2}})`; chọn `deviceId`. Bắt buộc tắt xử lý giọng nói, nếu không kick bị nén/gate.
- **Chỉ DSP trong AudioWorklet** (không `ScriptProcessor`, không chạy trên main thread). Worklet chỉ **không** nối tới destination (không phát lại tiếng → tránh feedback/độ trễ).
- Chỉ **DspFrame** (vài trăm byte) đi sang Stage Output, không đẩy PCM. Stage Output chạy shader độc lập 60 fps, nội suy theo DspFrame mới nhất.
- Có `dspSource` hot-swap: đổi nguồn không reset Beat Tracker nếu BPM còn khớp ±3%.

### 1.2 Băng tần (FFT bands)

FFT 2048 @ 48 kHz (~23 Hz/bin), cửa sổ Hann, hop 512 (~10.7 ms). Tính năng lượng RMS mỗi băng, chuẩn hóa bằng AGC chậm (cửa sổ ~8 s) để độc lập với mức master của DJ.

| Băng | Dải (Hz) | Dùng cho |
|---|---|---|
| sub | 20–60 | rung/camera shake, drop |
| kick | 60–150 | beat gate, pulse |
| bass | 150–400 | độ dày, Dark/Phonk |
| lowMid | 400–1k | thân nhạc, vocal thấp |
| mid | 1k–4k | lead/vocal, Euphoric |
| presence | 4k–8k | hi-hat, snare |
| air | 8k–16k | riser, sáng, sparkle |

Đặc trưng phụ: **spectral centroid**, **spectral flux** (onset), **rolloff 85%**, **RMS/crest factor**, độ rộng stereo (L−R) nếu nguồn stereo. Mỗi giá trị có `value` (nhanh, attack 5 ms/release 120 ms) và `avg` (chậm, ~2 s) để shader lấy "xung" = value/avg.

### 1.3 BPM / Beat / Bar Tracker

1. **Onset strength** từ spectral flux có trọng số băng kick+snare (low-flux log-compressed).
2. **Tempo**: autocorrelation của onset envelope (cửa sổ ~8 s, hop 1 s) → histogram BPM; ràng buộc 70–180 BPM, gộp họ nửa/đôi (octave) theo ưu tiên vùng 120–150 cho EDM/anime-pop; **Viterbi/leaky-integrator** để tránh nhảy.
3. **Beat phase**: PLL (phase-locked loop) bám kick; xuất `beatPhase ∈ [0,1)`, `beatIndex`. Khi lệch pha > 25% beat liên tục 4 beat → resync cứng.
4. **Bar/Phrase**: giả định 4/4 (v1). `barPhase` (4 beat), `phrase` (8/16/32 beat) bằng cách tìm "downbeat" qua năng lượng sub/kick + sự kiện thay đổi spectral lớn (rút kick, vào bass). Cấp **độ tin cậy** `tempoConf`, `barConf` ∈ [0,1].
5. **Mixset đổi bài** (beatmatch kéo dài, tempo trượt): chấp nhận tempo drift ±6% / 32 beat; nếu `tempoConf < 0.4` → shader chạy chế độ "free-run" theo envelope, **không** ép quantize cut-in.
6. **Tap/Nudge thủ công** (Control Deck): phím Tap Tempo, `[`/`]` nudge pha ±10 ms, "Set Downbeat Now". Thao tác tay khóa tracker 8 bar trước khi auto lấy lại.

Độ trễ mục tiêu loopback → shader: ≤ 60 ms (đo spike); bù trừ `latencyOffsetMs` do DJ hiệu chỉnh cho màn LED/máy chiếu.

### 1.4 Buildup & Drop Detector

Máy trạng thái trên cấp độ **bar**, kết hợp tín hiệu liên tục:

```
 STEADY ──(riser + HP rise + kick thưa)──► BUILDUP ──(silence/pre-drop gap ≤ 1 bar)──► BREATH
    ▲                                         │                                        │
    │                                         └──(không có drop sau 32 bar)──► STEADY  ▼
    └──────────(decay 8–16 bar)──────────── DROP ◄──(kick+sub quay lại, energy jump)──┘
```

Điểm số `buildupScore` (0–1) = trọng số của: (a) **centroid tăng đều** (độ dốc dương ≥ 4 beat), (b) **air/presence tăng** trong khi **sub/kick giảm hoặc thưa hóa** (snare roll: onset density nhân đôi theo 1/8→1/16→1/32), (c) RMS tăng + crest factor giảm, (d) highpass-sweep (năng lượng dưới ~200 Hz tụt).
`dropScore` bắt khi: trong ≤ 1 beat sau BREATH/BUILDUP, **sub+kick vọt ≥ +6 dB so với avg 2 bar** và `barPhase≈0` (quantize về downbeat gần nhất, ± 1/8 beat).
- Phát sự kiện: `buildup_start`, `buildup_progress(0..1)`, `pre_drop_gap`, `drop(confidence)`, `drop_end`.
- **Countdown dự đoán**: khi `buildupScore>0.6` và chu kỳ phrase biết, ước lượng `barsToDrop` (8/4/2/1) để cấp cho **Crowd Hype Trigger** đếm ngược và white-out chuẩn xác.
- Bài giảm dần/ambient (không có drop): `dropScore` tối đa bị kẹp, tránh false positive; có cờ `emotionalRelease` (xem 1.5) thay vì drop vật lý.
- Tinh chỉnh bằng 3 profile: `edm-hard`, `melodic` (mặc định, kiểu Porter Robinson), `ambient`.

### 1.5 Mood Classifier (6 Mood) & cung cảm xúc

**6 Mood** (GLOSSARY): Zen/Chill, Cyberpunk/Neo-Tokyo, Action/Hype, Euphoric/Anime OP, Dark/Phonk, Retro/City Pop 80s.

Không dùng model nặng ở v1: **bộ phân loại luật/nhẹ chạy 1 Hz** trên cửa sổ 4–8 s, ra softmax 6 chiều:

| Mood | Dấu hiệu chính (khởi điểm) |
|---|---|
| Zen/Chill | BPM < 100 hoặc energy thấp, centroid thấp–trung, onset density thấp, dynamic range cao |
| Cyberpunk/Neo-Tokyo | 110–140 BPM, bass+presence nổi, centroid trung–cao, flux đều (arp/synth sắc) |
| Action/Hype | 140–180 BPM hoặc energy cao, kick dày, onset density cao, crest factor thấp |
| Euphoric/Anime OP | energy tăng, **mid/air nổi** (lead/vocal sáng), BPM 125–175, sau buildup, centroid cao |
| Dark/Phonk | bass/sub áp đảo, centroid thấp, BPM 130–160 (cowbell/808), mid-high thấp |
| Retro/City Pop 80s | 90–125 BPM, lowMid/mid ấm, swing/off-beat, air vừa phải, ít sub |

Ổn định: **EMA (τ≈6 s)** + **hysteresis**: đổi Mood chỉ khi Mood mới dẫn ≥ 0.15 trong ≥ 8 s **hoặc** gặp `drop` (đổi tức thì được phép). `minDwell` = 16 bar, trừ override của DJ.

**Cung cảm xúc (Emotional Arc)** — lớp trên Mood, mô hình hoá bằng `arcState` + `intensity ∈ [0,1]` cho kiểu set melodic như Porter Robinson – *Secret Sky Set 2020* (*lấy cảm hứng cấu trúc, không sao chép nội dung; mixset thật cần được kiểm chứng*):

| arcState | Đặc trưng nhạc | Hành vi hình ảnh (gợi ý) |
|---|---|---|
| `intro_calm` | pad, ít kick, energy thấp | Zen/Chill, bokeh/sakura chậm, intensity 0.1–0.3 |
| `warm_rise` | melody xuất hiện, kick vào dần | Retro/Cyberpunk nhẹ, ánh sáng ấm lên |
| `tension` | buildup dài, riser, filter sweep | co hẹp khung, rung nhẹ, countdown tiềm ẩn |
| `euphoric_release` | **drop melodic**, lead + vocal chop, kick+sub | Euphoric/Anime OP, white-out → bung màu, sakura burst, intensity 0.9–1 |
| `afterglow` | decay sau drop, giữ hòa âm | giữ Euphoric nhưng giảm cường độ, sparkle |
| `heavy_turn` | bass nặng, tối | Dark/Phonk, tương phản cao |
| `cooldown`/`outro` | tiết chế, tempo hạ | Zen/Chill, fade |

Quy tắc: arc là **máy trạng thái có thứ tự mềm** (không cho nhảy `intro_calm → euphoric_release` nếu không có buildup/drop thật). Intensity dùng đường cong mượt (smoothstep) và **ngân sách cường độ**: sau mỗi `euphoric_release`, cấm lặp white-out trong 16 bar để chống mệt mắt. Nhiều drop liên tiếp ⇒ tăng "đỉnh" khác biệt (palette/shader biến thể), không chỉ tăng sáng.

> An toàn thị giác: giới hạn flash ≤ 3 lần/giây, white-out ≥ 250 ms ramp (WCAG 2.3.1 / nguy cơ động kinh). Đặt `safeMode` mặc định BẬT cho white-out toàn màn.

### 1.6 Hợp đồng đầu ra `DspFrame` (60 Hz)

```json
{
  "t": 123456.789,
  "bands": {"sub":0.62,"kick":0.81,"bass":0.55,"lowMid":0.30,"mid":0.44,"presence":0.28,"air":0.15},
  "rms": 0.58, "centroid": 0.47, "flux": 0.33,
  "tempo": {"bpm":128.0,"conf":0.86,"beatPhase":0.42,"barPhase":0.61,"beatIndex":153,"phrase":2},
  "structure": {"state":"BUILDUP","buildup":0.72,"barsToDrop":2,"drop":false,"dropConf":0.0},
  "mood": {"top":"euphoric_anime_op","probs":{"zen_chill":0.04,"cyberpunk":0.12,"action_hype":0.18,"euphoric_anime_op":0.55,"dark_phonk":0.02,"retro_city_pop":0.09},"arc":"tension","intensity":0.72},
  "source": "loopback"
}
```

## 2. Mixset AI Cue-Sheet

### 2.1 Quy trình

```
Upload mixset (mp3/wav/flac, 30–120 phút)
  → SHA-256(file)  ──► cache hit? ──► nạp Cue-Sheet (bỏ qua AI)
  → Pha A (cục bộ, miễn phí): phân tích offline bằng chính DSP (BPM map, bar grid, buildup/drop, energy curve, mood probs) mỗi 1 s
  → Pha B (LLM): gửi **bản tóm tắt đặc trưng + (tuỳ) audio nén** để gán segment/mood-arc/cue
  → Hợp nhất + Validate JSON Schema + ép quy tắc (beat-quantize, an toàn thị giác)
  → Lưu cache + Review ở Control Deck
```

Nguyên tắc: **DSP cục bộ là nguồn sự thật cho thời điểm** (drop/buildup/bar), **LLM chỉ là nguồn "ý nghĩa"** (đặt segment, đặt tên, chọn mood/arc, chọn cue). Timestamp do LLM đưa ra được **snap** vào bar/drop gần nhất từ Pha A (≤ ±1 bar), tránh LLM ảo giác thời gian.

### 2.2 Fallback chain

| Bậc | Công cụ | Đầu vào | Khi nào rớt bậc |
|---|---|---|---|
| 1 | **Gemini 2.5 Flash-Lite** (free tier, Files API) | audio nén (mono, 16–22 kHz, cắt chunk 10–15 phút, overlap 10 s) **+** bảng đặc trưng Pha A | 429/quota, lỗi mạng, JSON không hợp lệ sau 2 lần retry (response schema/structured output) |
| 2 | **Ollama `qwen2.5:3b`** (local, `format`=JSON schema) | **chỉ bảng đặc trưng Pha A** (qwen2.5:3b không nghe audio) | Ollama không chạy, timeout, JSON hỏng sau 2 lần |
| 3 | **Heuristic thuần** | Pha A | luôn thành công |

Ghi `meta.generator` = `gemini-2.5-flash-lite | ollama:qwen2.5:3b | heuristic` và `meta.degraded=true` khi bậc ≥ 2. Heuristic: segment cắt tại điểm đổi energy/mood lớn nhất (tối thiểu 32 bar), mood = argmax trung bình, cue theo bảng cố định (drop→white-out+cut-in, buildup→shader tension). Tên model/quota là **giả định** theo ticket 002; cần xác minh trên dashboard AI Studio trước khi hardcode (để config, không hardcode).

### 2.3 Cache SHA-256

- Khoá: `sha256(audioBytes)` (stream hash, không đọc hết vào RAM) + `schemaVersion` + `dspVersion` + `generatorId` + `promptVersion`.
- Lưu: `%APPDATA%/KAGURA VJ/cuesheets/<sha256>/{cuesheet.v1.json, features.json, meta.json}`.
- Hit: nạp ngay; DJ có thể bấm "Regenerate" (giữ bản cũ làm `.bak`). Bản **DJ đã chỉnh sửa** lưu riêng `cuesheet.user.json` và **không bao giờ bị ghi đè** bởi regenerate (chỉ diff/merge theo `id`).
- Thay đổi `dspVersion` ⇒ chỉ làm lại Pha A, hỏi trước khi gọi LLM lại.
- Tuỳ chọn: file cắt/chuyển định dạng đổi hash ⇒ cache miss; chấp nhận ở v1 (không dùng fingerprint âm thanh).

### 2.4 JSON Schema (v1) — rút gọn

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "KaguraCueSheet",
  "type": "object",
  "required": ["schemaVersion","meta","audio","grid","segments","cues"],
  "properties": {
    "schemaVersion": {"const": 1},
    "meta": {
      "type":"object",
      "required":["generator","createdAt","degraded"],
      "properties":{
        "generator":{"enum":["gemini-2.5-flash-lite","ollama:qwen2.5:3b","heuristic","manual"]},
        "degraded":{"type":"boolean"},
        "createdAt":{"type":"string","format":"date-time"},
        "dspVersion":{"type":"string"}, "promptVersion":{"type":"string"},
        "title":{"type":"string"}
      }
    },
    "audio": {
      "type":"object",
      "required":["sha256","durationSec"],
      "properties":{"sha256":{"type":"string","pattern":"^[0-9a-f]{64}$"},"durationSec":{"type":"number"},"fileName":{"type":"string"}}
    },
    "grid": {
      "type":"object",
      "description":"Bản đồ nhịp để quantize",
      "required":["tempoMap"],
      "properties":{"tempoMap":{"type":"array","items":{
        "type":"object","required":["tSec","bpm","downbeatSec"],
        "properties":{"tSec":{"type":"number"},"bpm":{"type":"number"},"downbeatSec":{"type":"number"},"beatsPerBar":{"type":"integer","default":4}}}}}
    },
    "segments": {
      "type":"array",
      "items":{
        "type":"object",
        "required":["id","startSec","endSec","mood","arc","intensity"],
        "properties":{
          "id":{"type":"string"},
          "startSec":{"type":"number"}, "endSec":{"type":"number"},
          "mood":{"enum":["zen_chill","cyberpunk","action_hype","euphoric_anime_op","dark_phonk","retro_city_pop"]},
          "moodSecondary":{"enum":["zen_chill","cyberpunk","action_hype","euphoric_anime_op","dark_phonk","retro_city_pop",null]},
          "arc":{"enum":["intro_calm","warm_rise","tension","euphoric_release","afterglow","heavy_turn","cooldown"]},
          "intensity":{"type":"array","description":"keyframe [tSec,0..1]","items":{"type":"array","prefixItems":[{"type":"number"},{"type":"number"}]}},
          "shader":{"type":"object","properties":{"preset":{"type":"string"},"palette":{"type":"string"},"params":{"type":"object"}}},
          "label":{"type":"string"},
          "confidence":{"type":"number","minimum":0,"maximum":1}
        }
      }
    },
    "cues": {
      "type":"array",
      "items":{
        "type":"object",
        "required":["id","type","tSec"],
        "properties":{
          "id":{"type":"string"},
          "type":{"enum":["shader_change","transition","cutin","white_out","flash","sakura_burst","text_overlay","blackout_hint"]},
          "tSec":{"type":"number"},
          "quantize":{"enum":["none","beat","bar","phrase"],"default":"bar"},
          "durationSec":{"type":"number"},
          "payload":{"type":"object","description":"vd: {preset}, {style:'wipe|glitch|zoom'}, {query:'tag/query', clipId}, {rampMs, hold, color}"},
          "anchor":{"enum":["time","drop","buildup_start","segment_start"],"default":"time"},
          "offsetBars":{"type":"number","description":"khi anchor != time: lệch so với sự kiện live"},
          "priority":{"type":"integer","default":50},
          "safety":{"type":"object","properties":{"flashLimited":{"type":"boolean"}}}
        }
      }
    },
    "overrides": {"type":"array","description":"Chỉnh sửa của DJ (xem 2.5)","items":{"type":"object"}}
  }
}
```

Ví dụ cue ngắn:

```json
{"id":"c042","type":"white_out","tSec":1832.4,"quantize":"bar","anchor":"drop",
 "payload":{"rampMs":400,"holdMs":150,"color":"#ffffff","then":{"type":"shader_change","preset":"sakura_bloom"}},
 "priority":60,"safety":{"flashLimited":true}}
```

### 2.5 Chạy cue sheet & độ ưu tiên (manual DJ override)

**Hai chế độ đồng bộ**:
1. **Time-locked**: DJ phát mixset trong KAGURA (hoặc nhập mốc "Sync Now" lúc mixset đang chạy ở thiết bị khác). Đồng hồ cue = `mixClock`, hiệu chỉnh offset bằng cách khớp downbeat/drop live với `grid`.
2. **Event-anchored** (mặc định khi chạy từ loopback/interface): cue có `anchor:drop|buildup_start` bám **sự kiện live** của DSP; `tSec` chỉ là dự báo. Tự bỏ sync nếu sai lệch drop > 2 bar liên tục 2 lần → quay về Live DSP thuần và báo ở Control Deck.

**Thứ tự ưu tiên (cao → thấp)**:

| # | Nguồn | Hành vi |
|---|---|---|
| 0 | **Master Blackout** | tuyệt đối, tắt mọi thứ, cue sheet tạm dừng cho đến khi DJ "Resume" |
| 1 | **Manual DJ override** (phím/nút: đổi Mood/shader, cut-in tay, Crowd Hype Trigger) | thắng mọi cue; mỗi override có **TTL** (mặc định 8 bar hoặc "pin" đến khi nhả) và ghi vào `overrides[]` |
| 2 | Cue của DJ chỉnh sửa trong Control Deck (`cuesheet.user.json`) | thay thế cue AI cùng `id` |
| 3 | Cue AI từ cue-sheet | chạy theo quantize/anchor |
| 4 | **Live DSP tự động** (Mood/arc/drop thời gian thực) | nền mặc định khi không có cue |

Quy tắc xung đột: cue cùng loại trong cửa sổ 1 beat → lấy `priority` cao hơn; cue bị override chặn **không** dồn lại sau khi override hết (bỏ, không replay) trừ khi `queue:true`. Cut-in từ Review Queue/Auto-Live vẫn tuân thủ cờ Auto-Live; cue AI không bao giờ bỏ qua **Review Queue** nếu Auto-Live tắt (cue `cutin` chỉ dùng clip đã ở **Anime Cut-in Deck**).
`overrides[]` mẫu: `{"tSec":1840.0,"action":"force_mood","value":"dark_phonk","ttlBars":16,"by":"dj"}`.

### 2.6 Prompt/đầu vào LLM (tóm tắt)

- Đưa vào: `grid`, energy/centroid curve (1 s → nén còn ~4 s/điểm), danh sách `buildup/drop` đã phát hiện, mood probs, profile (`melodic`...), thư viện cut-in có sẵn (tag, không đường dẫn), ràng buộc an toàn.
- Yêu cầu ra: **chỉ JSON theo schema** (structured output), tối đa N cue/10 phút (mặc định 24), segment ≥ 32 bar.
- Validate: schema → timestamp tăng dần, không chồng lặp, snap lưới, kẹp flash, enum Mood hợp lệ; lỗi → retry (1 lần kèm thông báo lỗi) → bậc fallback kế.
- Chunk dài: sinh theo cửa sổ 10–15 phút với "ngữ cảnh trước" (arc state cuối) để cung cảm xúc liền mạch, rồi hợp nhất.

## 3. Rủi ro & kiểm chứng cần làm

- [ ] Spike đo độ trễ loopback→Stage Output và độ chính xác BPM/downbeat trên 3 mixset mẫu (EDM, melodic, ambient).
- [ ] Bộ nhãn tay (10–20 phút) để hiệu chỉnh ngưỡng buildup/drop và Mood; đo precision/recall drop.
- [ ] Xác minh quota/giới hạn audio của Gemini Flash-Lite và tên model hiện hành (ticket 002 ⚠️).
- [ ] Đo chất lượng JSON qwen2.5:3b khi chỉ có đặc trưng số.
- [ ] Giả định 4/4: set có 3/4, breakdown nửa nhịp, DJ loop/scratch làm tracker lệch.
- [ ] Phát trực tiếp mixset có bản quyền: chính sách pháp lý (ngoài phạm vi ticket).
- [ ] Mô tả "Secret Sky Set 2020" ở 1.5 là mô hình hoá cảm hứng, cần nghe/đối chiếu thực tế trước khi chốt arc.

## 4. Câu hỏi grilling (chưa chốt)

1. Cue-sheet chạy **time-locked** (KAGURA tự phát file mixset) hay **event-anchored** (DJ chơi ở deck ngoài, KAGURA chỉ nghe)? Quyết định này đổi kiến trúc đồng hồ và độ tin cậy.
2. Khi AI cue và Live DSP **mâu thuẫn** (AI nói drop ở 30:12, DSP nghe không thấy drop) — tin ai, và white-out toàn màn được phép bắn "ảo" hay phải chờ DSP xác nhận?

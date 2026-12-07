# DRAFT 003 — Danh mục 54 Procedural Anime Shader (KAGURA VJ)

> Trạng thái: **BẢN NHÁP cấu trúc, chờ HITL duyệt**. Ticket 003 chưa đóng.
> Thuật ngữ theo GLOSSARY: **Mood**, **Procedural Anime Shader**, **Live DSP Engine**, **Stage Output**, **Crowd Hype Trigger**.

Quy ước cột: **Phản ứng chính** = Bass / Mid / High / Drop. **GPU** = Low (≤0.5 ms @1080p, mid-range GPU) / Med (0.5–1.5 ms) / High (1.5–3 ms, có raymarch/nhiều lớp FBM).

---

## 1. Zen / Chill (ZC)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| ZC-01 | Sakura Drift | Cánh hoa anh đào rơi chậm trên nền gradient hoàng hôn, parallax 3 lớp | Mid: tốc độ gió; Drop: gió thốc cuốn hoa | Low |
| ZC-02 | Koi Pond Ripples | Mặt hồ tối, cá koi cam trắng bơi, gợn sóng đồng tâm | Bass: sinh gợn sóng; High: lấp lánh mặt nước | Med |
| ZC-03 | Moonlit Bamboo | Rừng tre silhouette, ánh trăng xuyên lá, sương mù | Mid: tre đung đưa; Drop: trăng sáng bừng | Med |
| ZC-04 | Zen Sand Garden | Vườn cát karesansui, đường vân tròn tự vẽ quanh đá | Bass: biên độ vân; Mid: tốc độ vẽ | Low |
| ZC-05 | Firefly Summer Festival | Đom đóm và lồng đèn chochin lơ lửng, bokeh ấm | High: đom đóm nhấp nháy; Bass: lồng đèn phập phồng | Low |
| ZC-06 | Misty Mountain Ink | Núi sumi-e nhiều lớp, mực loang, sương trôi | Mid: sương trôi; Drop: mực loang bùng | Med |
| ZC-07 | Paper Lantern Sky (Tōrō Nagashi) | Đèn giấy thả trôi trên sông đêm, phản chiếu | Bass: đèn nhấp sáng; High: tia phản chiếu | Med |
| ZC-08 | Rainy Window Lo-fi | Cửa sổ mưa đêm, giọt nước chảy, đèn phố mờ | High: mật độ giọt; Bass: bokeh rung | Med |
| ZC-09 | Ensō Breath | Vòng tròn ensō nét cọ thở vào/ra trên giấy washi | Bass: kích thước vòng; Drop: nét cọ vẽ mới | Low |

## 2. Cyberpunk / Neo-Tokyo (CN)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| CN-01 | Neon Kanji Rain | Mưa ký tự katakana/kanji neon rơi kiểu ma trận | High: tốc độ rơi; Drop: đổi màu toàn bộ | Low |
| CN-02 | Shibuya Crossing Grid | Lưới phố nhìn từ trên, đèn xe và biển hiệu chạy | Bass: pulse biển hiệu; Mid: dòng xe | Med |
| CN-03 | Akira Highway | Đường cao tốc tuyến tính, vệt đèn xe máy đỏ kiểu Akira | Mid: tốc độ lao; Drop: warp speed | Med |
| CN-04 | Holo Billboard Glitch | Biển quảng cáo hologram, RGB split, scanline | High: glitch; Bass: dịch chuyển kênh màu | Low |
| CN-05 | Neon Alley Raymarch | Hẻm Tokyo raymarch, ống neon, hơi nước | Bass: neon rung sáng; Drop: đổi palette | High |
| CN-06 | Data Stream Torii | Cổng torii wireframe, luồng dữ liệu chạy qua | Mid: luồng dữ liệu; Bass: torii phình | Med |
| CN-07 | Skyline Voxel Pulse | Skyline voxel Neo-Tokyo, tòa nhà cao thấp theo phổ | Bass/Mid: chiều cao tòa nhà theo FFT | Med |
| CN-08 | Cyber Oni Mask Scan | Mặt nạ oni dạng lưới điểm, tia quét laser | High: tia quét; Drop: mặt nạ gầm/mở mắt | Med |
| CN-09 | Circuit Sakura | Mạch điện PCB nở thành cánh hoa anh đào phát sáng | Mid: dòng điện chạy; Drop: nở hoa | Med |

## 3. Action / Hype (AH)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| AH-01 | Shonen Speed Lines | Speed lines hướng tâm trắng/đen kiểu manga | Bass: độ dày; Drop: tụ tâm cực mạnh | Low |
| AH-02 | Impact Frame Flash | Khung impact trắng-đen đảo màu, halftone | Bass: flash đảo màu theo kick | Low |
| AH-03 | Aura Burst (Super Saiyan style) | Hào quang năng lượng bốc lên, tia sét | Bass: kích cỡ aura; High: tia sét | Med |
| AH-04 | Shockwave Rings | Vòng sóng xung kích lan ra, rung camera | Bass: sinh vòng; Drop: vòng khổng lồ | Low |
| AH-05 | Slash Cuts (Kenshi) | Vệt chém katana cắt màn hình thành mảnh trượt | Mid: tần suất chém; Drop: chém X toàn màn | Med |
| AH-06 | Mecha Hangar Alert | Hangar mecha, đèn cảnh báo xoay, chevron cảnh báo | Bass: đèn xoay; Drop: alarm đỏ | Low |
| AH-07 | Fire Tornado Kitsune | Lốc lửa FBM cuộn, bóng cáo chín đuôi | Bass: cường độ lửa; Mid: xoáy | High |
| AH-08 | Halftone Explosion | Vụ nổ halftone dot kiểu truyện tranh, onomatopoeia | Bass: dot nở; Drop: nổ toàn màn | Low |
| AH-09 | Lightning Raijin | Sấm sét phân nhánh trên nền trời bão, trống Raijin | High: nhánh sét; Drop: sét đánh giữa màn | Med |

## 4. Euphoric / Anime OP (EO)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| EO-01 | Sunrise Rays Opening | Tia nắng xòe từ chân trời, lens flare anime | Mid: xoay tia; Drop: flare bùng | Low |
| EO-02 | Cloud Sea Gradient | Biển mây tầng trời xanh cinematic kiểu Shinkai | Mid: mây trôi; High: sparkle | Med |
| EO-03 | Shooting Star Shower | Mưa sao băng đuôi dài, nền tím xanh | High: số sao; Drop: sao băng khổng lồ | Low |
| EO-04 | Rainbow Prism Burst | Lăng kính cầu vồng tỏa từ tâm | Bass: kích cỡ; Drop: bùng tia | Low |
| EO-05 | Confetti Sakura Storm | Cánh hoa + confetti xoáy bão hân hoan | Mid: xoáy; Drop: sakura burst | Med |
| EO-06 | Starry Night Train | Đoàn tàu bay qua dải ngân hà, ray ánh sao | Mid: tốc độ tàu; High: ánh sao | Med |
| EO-07 | Idol Stage Spotlights | Sân khấu idol, đèn rọi quét, glowstick sóng | Bass: đèn rọi; Mid: sóng glowstick | Med |
| EO-08 | Kaleidoscope Mandala | Mandala kaleidoscope đối xứng 8–16 cánh, pastel | Mid: xoay; Bass: co giãn | Med |
| EO-09 | Wind Chime Sparkle | Gió chuông furin, hạt sáng bay dưới nắng | High: sparkle; Mid: gió | Low |

## 5. Dark / Phonk (DP)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| DP-01 | Drift Night Touge | Đường đèo đêm kiểu Initial D, vệt đèn pha, khói lốp | Bass: rung camera/khói; Drop: drift flash | Med |
| DP-02 | Blood Moon Gate | Trăng đỏ máu sau cổng torii đen, sương đỏ | Bass: trăng phập phồng; Drop: đỏ rực | Low |
| DP-03 | Cowbell Glitch VHS | VHS tracking, nhiễu băng, glitch nặng | High: nhiễu; Bass: tracking giật | Low |
| DP-04 | Shadow Oni Silhouette | Bóng oni khổng lồ nổi trong khói đen | Bass: oni tiến lại; Drop: mắt đỏ mở | Med |
| DP-05 | Skull Smoke Vortex | Xoáy khói FBM thành hình sọ | Bass: xoáy mạnh; Mid: biến dạng | High |
| DP-06 | Katana Red Slash | Nền đen, vệt chém đỏ, tia lửa thép | Drop: chém; High: tia lửa | Low |
| DP-07 | Abandoned Arcade Strobe | Arcade bỏ hoang, màn CRT chớp, strobe lạnh | Bass: strobe (có giới hạn an toàn); Mid: CRT | Med |
| DP-08 | Night Rain Neon Drift | Mưa đêm, biển hiệu kanji đỏ phản chiếu mặt đường | Mid: mưa; Bass: phản chiếu | Med |
| DP-09 | Crimson Spider Lily | Hoa bỉ ngạn (higanbana) đỏ nở nhanh trên nền đen | Bass: nở hoa; Drop: nở rộ lan toàn màn | Med |

## 6. Retro / City Pop 80s (RC)

| ID | Tên | Mô tả hình ảnh | Phản ứng chính | GPU |
|---|---|---|---|---|
| RC-01 | Synthwave Sunset Grid | Mặt trời sọc, lưới perspective chạy tới | Bass: sun pulse; Mid: tốc độ lưới | Low |
| RC-02 | Palm Beach Vaporwave | Cọ, bờ biển, tượng, gradient hồng–xanh ngọc | Mid: sóng; High: sparkle | Low |
| RC-03 | Cel-Shaded Cityscape Night | Thành phố đêm vẽ cel 80s, cửa sổ sáng nhấp nháy | Bass/Mid: cửa sổ sáng theo FFT | Med |
| RC-04 | Retro Anime Grain Sky | Bầu trời cel 80s có film grain, mây tô tay | Mid: mây; High: grain | Low |
| RC-05 | Neon Roller Rink | Sàn rink, quả cầu disco, tia màu | Bass: disco ball; High: tia sáng | Med |
| RC-06 | Cassette Tape Reels | Cuộn băng cassette xoay, sóng EQ pixel | Bass: cuộn quay; Mid: EQ | Low |
| RC-07 | Memphis Pattern Pop | Hoa văn Memphis hình học, zigzag, chấm | Bass: scale; Drop: đổi pattern | Low |
| RC-08 | Convertible Coastal Drive | Xe mui trần lái ven biển, cọ và đèn trôi qua | Mid: tốc độ; Drop: tăng tốc | Med |
| RC-09 | CRT Pixel Tokyo | Pixel art skyline Tokyo, màn CRT bo cong | High: scanline/flicker; Bass: đèn cửa sổ | Low |

**Tổng: 6 Mood × 9 = 54 shader.** Phân bố GPU: Low ≈ 20, Med ≈ 28, High ≈ 6 (CN-05, AH-07, DP-05 + vài shader raymarch) — ngân sách cần chốt theo phần cứng mục tiêu (xem câu hỏi grilling).

---

## 2. Hợp đồng GLSL Uniform chuẩn (Uniform Contract v0.1)

Mọi shader **bắt buộc** chỉ đọc các uniform dưới đây (không tự gọi audio riêng). Live DSP Engine cập nhật mỗi frame.

```glsl
#version 300 es
precision highp float;

// ---- Thời gian & nhịp ----
uniform float uTime;          // giây từ khi shader bật (không reset khi đổi Mood)
uniform float uDelta;         // delta frame (giây)
uniform vec2  uResolution;    // pixel Stage Output
uniform float uBpm;           // BPM ước lượng (60–200), làm mượt
uniform float uBeatPhase;     // 0..1 pha trong 1 beat (0 = đúng beat)
uniform float uBarPhase;      // 0..1 pha trong 1 ô nhịp (4 beat)
uniform int   uBeatCount;     // đếm beat tăng dần (dùng để seed ngẫu nhiên theo beat)

// ---- Dải tần (đã chuẩn hóa 0..1, có smoothing + auto-gain) ----
uniform float uBass;          // ~20–150 Hz
uniform float uMid;           // ~150 Hz–2 kHz
uniform float uHigh;          // ~2–16 kHz
uniform float uEnergy;        // tổng năng lượng tổng thể (RMS chuẩn hóa)
uniform sampler2D uSpectrum;  // 1D texture 256x1, FFT log-scale (tùy chọn nâng cao)

// ---- Sự kiện ----
uniform float uBeatPulse;     // spike 1.0 tại beat, decay mũ về 0 (~250 ms)
uniform float uBuildup;       // 0..1, tăng dần khi DSP phát hiện buildup
uniform float uDropImpulse;   // spike 1.0 khi Drop, decay ~1.2 s
uniform float uHypeImpulse;   // spike khi DJ bấm Crowd Hype Trigger (decay ~1 s)

// ---- Điều khiển DJ (Control Deck) ----
uniform float uIntensity;     // 0..1 master intensity của DJ (nhân biên độ phản ứng)
uniform vec3  uPalette[5];    // bảng màu 5 màu của Mood hiện hành (tối→sáng/accent)
uniform float uSeed;          // seed ổn định cho mỗi lần bật shader
uniform float uSafeStrobe;    // 1.0 = bật giới hạn strobe/flash (an toàn quang động)

// ---- Chuyển cảnh (do engine set, shader không tự dùng trừ transition shader) ----
uniform float uTransition;    // 0..1 tiến trình chuyển cảnh
uniform sampler2D uPrevFrame; // frame cảnh trước (cho cross-fade/wipe)

out vec4 fragColor;
```

**Quy tắc hợp đồng**
1. Output luôn là `fragColor` RGB trong gamma-space, alpha = 1.
2. Biên độ phản ứng = `uX * uIntensity`; ở `uIntensity = 0` shader vẫn chạy nền êm (ambient) — không đen màn.
3. Mọi flash/strobe phải nhân `mix(1.0, 0.35, uSafeStrobe)` và không vượt 3 lần chớp/giây khi `uSafeStrobe = 1`.
4. Màu **chỉ** lấy từ `uPalette` (+ đen/trắng) để đổi Mood/palette không sửa code.
5. Mỗi shader khai báo metadata JSON kèm theo: `id`, `mood`, `gpuCost`, `reactsTo[]`, `supportsDrop` (bool), `minBars` (số ô nhịp tối thiểu nên giữ).
6. Ngân sách: tổng frame ≤ 16.6 ms @60 fps; shader High chỉ chạy được khi engine bật chế độ "Quality"; có `uResolution` scale động (0.5–1.0) làm fallback.
7. Không dùng texture ngoài (procedural thuần), ngoại trừ `uSpectrum`, `uPrevFrame`.

---

## 3. Quy tắc chuyển cảnh & Auto-cycle (nháp)

### 3.1 Các kiểu chuyển cảnh

| Kiểu | Khi dùng | Thời lượng | Chi tiết |
|---|---|---|---|
| **Cross-fade** | Mặc định, đổi cùng Mood, nhạc êm (Zen, City Pop) | 2–4 beat (theo `uBpm`) | `mix(prev, next, smoothstep(uTransition))`, ease-in-out |
| **Hard-cut on Drop** | `uDropImpulse` vượt ngưỡng | 0 frame (+ flash trắng/đen 80 ms, theo `uSafeStrobe`) | Cắt cứng sang shader "supportsDrop" của Mood hiện tại; ưu tiên cao nhất, hủy mọi chuyển cảnh đang chạy |
| **Manga-wipe** | Đổi Mood hoặc đổi đoạn (Mixset AI Cue-Sheet), nhạc năng lượng trung–cao | 1 beat (nhanh) hoặc 1 bar (chậm) | Mặt nạ procedural: panel truyện tranh trượt chéo / speed-line quét / vệt mực; viền đen kiểu khung manga |
| **Beat-glitch cut** | Mood Cyberpunk/Phonk, trên beat mạnh | 1/2 beat | Chia khối + RGB split rồi cắt |
| **Sakura-dissolve** | Euphoric / Zen, đổi shader | 1 bar | Cánh hoa che màn rồi mở ra cảnh mới |

Chọn mặc định theo Mood: Zen→Cross-fade; Cyberpunk→Beat-glitch; Action→Manga-wipe; Euphoric→Sakura-dissolve; Dark/Phonk→Beat-glitch/Hard-cut; Retro→Cross-fade (+ wipe ngang kiểu VHS tùy chọn).

### 3.2 Auto-cycle (xoay vòng luân phiên)

1. **Bar-quantized**: mọi lần đổi shader chỉ xảy ra tại `uBarPhase ≈ 0` (đầu ô nhịp); cho phép lệch ≤ 1/8 beat. Ngoại lệ duy nhất: Hard-cut on Drop.
2. **Thời gian giữ (dwell)** theo năng lượng: `uEnergy` thấp → 16–32 bar; trung bình → 8–16 bar; cao → 4–8 bar. Tôn trọng `minBars` của shader.
3. **Chọn kế tiếp**: bốc ngẫu nhiên có trọng số trong 9 shader của Mood hiện tại, **không lặp** shader trong 5 lượt gần nhất; ưu tiên GPU cost ≤ ngân sách hiện tại; nếu FPS < 55 thì loại High.
4. **Buildup**: khi `uBuildup > 0.6`, khóa auto-cycle (không đổi) và tăng dần `uIntensity` hiệu dụng; chuẩn bị shader supportsDrop cho Drop kế tiếp.
5. **Sau Drop**: giữ shader Drop ≥ 8 bar rồi mới quay lại chu kỳ thường.
6. **Đổi Mood**: do Live DSP Engine đề xuất, cần ổn định ≥ 8 bar (hysteresis) mới chuyển, dùng Manga-wipe; DJ có thể ghim Mood thủ công (Mood Lock).
7. **Ghi đè của DJ**: ghim shader / tắt auto-cycle / Master Blackout luôn thắng mọi luật tự động. Crowd Hype Trigger chồng thêm `uHypeImpulse`, không làm đổi shader.
8. **Chế độ Mixset AI Cue-Sheet**: cue-sheet quyết định Mood + shader theo mốc thời gian; auto-cycle chỉ chạy trong từng đoạn.

```text
Pseudo-code vòng lặp:
mỗi frame:
  if DropDetected: hardCut(pickDropShader(mood)); lockCycle(8 bars)
  elif Master Blackout: output black
  elif cycleEnabled and !locked and barBoundary and dwellElapsed(energy):
       next = weightedPick(mood.shaders, exclude=recent5, maxCost=budget)
       startTransition(defaultTransition(mood), duration=beats(2..4) | 1 bar)
```

---

## 4. Việc còn mở cho HITL

- Duyệt/đổi tên/thay thế shader trong 54 mục (đang là nháp, chưa có độ ưu tiên dựng).
- Chốt ngân sách GPU mục tiêu & ngưỡng strobe an toàn.
- Quyết định cấu hình `supportsDrop` cho từng Mood (mỗi Mood nên có tối thiểu 2–3 shader Drop).
- Ticket **003 chưa đóng**; `map.md` và file ticket không bị chỉnh sửa.

# 009 – Nghiên cứu: làm VJ visual thật ấn tượng cho festival (KAGURA VJ)

> **Chú thích độ tin cậy**
> - **[V]** = đã xác minh từ kết quả tìm kiếm web (nguồn ở mục 1). Lưu ý: công cụ `search_web` trả về bản tóm tắt tổng hợp kèm link redirect; chỉ các URL "canonical" nêu rõ trong nội dung tóm tắt mới được liệt kê.
> - **[S]** = đề xuất / suy luận của người viết (kinh nghiệm shader & thiết kế), chưa có nguồn trực tiếp.
> - **[C]** = quan sát trực tiếp từ code của dự án.

## 1. Nguồn đã tìm được

| # | Nguồn | URL | Dùng cho |
|---|---|---|---|
| 1 | Iñigo Quilez – Domain Warping | https://iquilezles.org/articles/warp/ | warp lồng nhau `fbm(p+fbm(p+fbm(p)))` |
| 2 | K. Narkowicz – ACES Filmic Tone Mapping Curve | https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/ | công thức ACES xấp xỉ |
| 3 | Live Design Online (Secret Sky / Nurture lighting) | livedesignonline.com (chỉ biết domain từ citation) | lighting/laser tiết chế theo cảm xúc |
| 4 | Conscious Electronic (Nurture Live) | consciouselectronic.com | LED enclosure, cấu trúc sân khấu |
| 5 | Substream Magazine (Madeon Good Faith) | substreammagazine.com | triết lý visual Good Faith |
| 6 | Dave Rupert (Akira cel palette) | daverupert.com | bảng màu cel Akira (300+ màu) |
| 7 | Starloops (VJ tips LED/blend) | starloops.eu | tránh trắng cháy, deep black |
| 8 | anyma.com / weraveyou.com | anyma.com | persona kỹ thuật số hybrid của Anyma |

Hạn chế trung thực: chưa tìm được tài liệu kỹ thuật cụ thể cho ISOxo/Knock2, YOASOBI/Ado arena, hay Resolume Japanese VJ packs; các phần đó dưới đây là **[S]**.

## 2. Học từ các show tiêu biểu

- **Porter Robinson – Secret Sky / Nurture** **[V]**: enclosure LED cao ~16ft bao quanh, tường + sàn đồng bộ; art direction thiên nhiên siêu bão hòa; laser/đèn **tiết chế**, màu và cường độ bám theo cảm xúc nhạc thay vì liên tục chói. → Bài học **[S]**: visual không cần luôn sáng; khoảng "thở" làm drop mạnh hơn.
- **Madeon – Good Faith** **[V]**: palette ấm (vàng gold, trắng mềm, xanh thiên thanh) và bùng nổ neon ở đoạn cao trào; mỗi cue là một "nhịp kể chuyện"; sync timecode. → **[S]**: giữ 1 palette chủ đạo/đoạn, neon chỉ cho drop.
- **Anyma** **[V]** (mức tổng quát): nhân vật humanoid/cyborg 3D khổng lồ, kể chuyện điện ảnh. → **[S]**: tương phản lớn (nền gần đen, chủ thể phát sáng, chiều sâu), camera chuyển động chậm có "độ nặng". Với shader thuần: tunnel/corridor raymarch + một "chủ thể" trung tâm (cổng Torii, mandala).
- **ISOxo/Knock2 (bass house, glitch, meme-anime)**, **YOASOBI/Ado (arena, đồ họa illustration + typography)** **[S]**: nét mực dày, halftone, màu phẳng bão hòa, cắt cảnh theo nhịp, chữ kanji/typo lớn.
- **Nguyên tắc LED wall** **[V]** (Starloops/NMR tóm tắt): tránh khối trắng 255 liên tục (chói khán giả hàng đầu, cháy camera broadcast); tận dụng **đen thật** (pixel tắt) → hiệu ứng "cửa sổ 3D"; có macro Master Brightness/Contrast/Saturation; trắng chỉ dùng cho flash drop tích tắc.

## 3. Chẩn đoán: vì sao shader Zen bị "washed-out / blown-out"

Quan sát từ [packA.ts](file:///D:/Antigravity%20Project/kagura-vj/src/graphics/shaders/packA.ts) (`finish()`, ZEN_01/02) và [webgl2Compositor.ts](file:///D:/Antigravity%20Project/kagura-vj/src/graphics/webgl2Compositor.ts) (`POST_FRAG`) **[C]**:

1. **Không có tone-mapping**: `finish()` kết thúc bằng `clamp(c,0,1)`; `POST_FRAG` cũng không tone-map. Mọi giá trị >1 (do cộng dồn) bị cắt cứng → vùng sáng phẳng, mất màu (kênh nào >1 thì bão hòa về trắng) → "cháy".
2. **Cộng dồn additive không kiểm soát**: ZEN_02 cộng `uPalette[2]*ring*(0.2+uBass*0.6)` ×3 vòng + fbm + spark; `finish` thêm `uPalette[4]*uDropImpulse*0.6`. Nhiều lớp cộng lên nền đã trung bình-sáng → tổng dễ >1.
3. **Nền không có đen**: nền Zen là `mix(palette[a], palette[b], ...)` (mức xám trung/pastel) → toàn khung ở mid-high luminance, không có điểm đen để làm neo tương phản → trông "mờ/nhạt" (washed-out) dù đỉnh vẫn cháy.
4. **Vignette quá nhẹ**: `mix(0.7,1.0,v)` chỉ tối tối đa 30%; `c = mix(c*0.55, c, mix(0.5,1,uIntensity))` chỉ là hệ số tuyến tính, không tạo đường cong tương phản.
5. **Bloom chạy trên dữ liệu đã clamp (LDR)**: bloom ngưỡng 0.6 trên ảnh đã ≤1 → cộng thêm `bloom*0.07..` lên cả ảnh đã sáng → thêm cháy; thiếu HDR nên bloom không phân biệt "sáng thật" và "chỉ là pastel".
6. **Flash drop**: `uDropImpulse` cộng palette[4] (thường là màu sáng nhất) lên toàn khung → whiteout lan tỏa thay vì flash cục bộ.
7. **Không có curve/gamma có chủ đích**: palette hiểu là sRGB nhưng cộng/mix như tuyến tính → mix pastel cho kết quả nhạt.

### Quy tắc phơi sáng & tương phản (đề xuất **[S]**, hợp với **[V]** về LED)
- Render shader ra giá trị **HDR tuyến tính** (không clamp trong shader; dùng framebuffer `RGBA16F` nếu có `EXT_color_buffer_float`, nếu không thì giữ shader ≤ ~2.0 và tone-map ngay ở cuối shader).
- Một lần tone-map duy nhất (ACES) ở cuối pipeline; **không** `clamp` sớm.
- Nền: luminance trung bình khung ≈ 0.08–0.18 (sau tone-map); **≥ 35–50% pixel gần đen** (<0.03) ở mood tối; pixel sáng nhất ≤ 0.95 chỉ chiếm <3% diện tích, trừ flash drop.
- Emissive: màu bão hòa cao (chroma lớn) giá trị 1.5–4.0 trước tone-map → sau ACES vẫn giữ sắc, không trắng hóa quá sớm.
- Trắng thuần chỉ tối đa 1–2 beat/drop; ở `uSafeStrobe` giảm biên độ flash ≥ 60% và không cộng toàn khung.
- Pre-exposure: `col *= mix(0.8, 1.4, uEnergy)`; hạ về 0.8 trong breakdown để có đen.
- Dùng "contrast S-curve" nhẹ sau tone-map: `col = col*col*(3.0-2.0*col)` trộn 30%.

## 4. Công thức GLSL ES 3.00 (ngắn gọn, 60fps)

### 4.1 Raymarch tunnel/corridor (≤ 64 bước, có early-out)
```glsl
float map(vec3 p){                       // hành lang/tunnel + cột lặp
  p.xy *= rot(p.z*0.05);                 // xoắn nhẹ theo chiều sâu
  float tun = 1.2 - length(p.xy);        // thành tunnel (nội thất)
  vec3 q = p; q.z = mod(q.z+2.0, 4.0)-2.0;
  float ring = abs(length(q.xy)-1.0) - 0.04;           // vòng/cổng lặp
  ring = max(ring, abs(q.z)-0.08);
  return min(-tun, ring);                 // ring = emissive
}
vec3 march(vec3 ro, vec3 rd, out float glow){
  float t=0.0; glow=0.0;
  for(int i=0;i<64;i++){
    vec3 p=ro+rd*t; float d=map(p);
    glow += 0.012/(0.02+abs(d));          // tích lũy phát sáng (giới hạn!)
    if(d<0.002||t>40.0) break;
    t+=d*0.8;                             // 0.8: an toàn khi có warp (Lipschitz) [V: IQ/warp]
  }
  return ro+rd*t;
}
// Torii: 2 cột (sdBox) + 2 xà ngang (kasagi cong nhẹ), tô đỏ-cam emissive trên nền đen.
```
Mẹo **[S]**: dùng `glow = min(glow, 3.0)`; giảm bước (32) khi `uIntensity` thấp; camera đẩy tiến `ro.z = uTime*speed + kick`.

### 4.2 KIFS fold (mandala neon)
```glsl
vec3 kifs(vec2 p){
  vec3 acc=vec3(0); float s=1.0;
  for(int i=0;i<6;i++){
    p = abs(p) - vec2(0.45+0.1*uMid, 0.3);   // fold
    p *= rot(0.4 + uTime*0.05 + uBass*0.3);   // xoay mỗi lần lặp
    p *= 1.35; s *= 1.35;
    float d = abs(length(p)-0.5)/s;           // đường mảnh, chia theo scale
    acc += pal(float(i)*0.17+uTime*0.03) * 0.004/(d+0.004);
  }
  return acc;
}
```
### 4.3 FBM domain warp (nhiều octave, IQ) **[V: ý tưởng]**
```glsl
float warpedFbm(vec2 p, float t){
  vec2 q = vec2(fbm(p+t*0.05), fbm(p+vec2(5.2,1.3)));
  vec2 r = vec2(fbm(p+3.0*q+vec2(1.7,9.2)+t*0.1), fbm(p+3.0*q+vec2(8.3,2.8)));
  return fbm(p+3.0*r);
}
```
Ngân sách **[S]**: 3 tầng × 5 octave = 15 vnoise/pixel — ổn ở 1080p; dùng 4 octave khi 4K.

### 4.4 ACES filmic **[V]** (Narkowicz)
```glsl
vec3 aces(vec3 x){
  const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
}
// cuối shader: c = aces(c*exposure); (nếu pipeline hiển thị sRGB, pow(c, vec3(1/2.2)) chỉ 1 lần)
```
Narkowicz đã pre-expose (input 1.0 → ~0.8); nhân 0.6 trước nếu muốn khớp ACES gốc **[V]**.

### 4.5 Radial zoom-blur / shockwave (post)
```glsl
vec3 radial(sampler2D tx, vec2 uv, vec2 ctr, float k){   // k ~ 0.0–0.08 theo uDrop/uBeatPulse
  vec3 s=vec3(0); float w=0.;
  for(int i=0;i<10;i++){
    float f=float(i)/10.; float wt=1.-f;
    s += texture(tx, mix(uv, ctr, f*k)).rgb*wt; w+=wt;
  }
  return s/w;
}
// Shockwave: vec2 d=uv-ctr; float r=length(d); float ring=exp(-pow((r-age*0.9)*12.,2.));
// uv += normalize(d)*ring*0.03*(1.-age);   // lệch uv rồi mới sample
```
### 4.6 Kaleidoscope mirror fold
```glsl
vec2 kaleido(vec2 p, float n){
  float a=atan(p.y,p.x), r=length(p), s=6.2831853/n;
  a=abs(mod(a,s)-s*0.5);
  return r*vec2(cos(a),sin(a));
}
```
### 4.7 Chromatic split (tách theo bán kính, đã có trong POST_FRAG — nên hạ biên độ nền, tăng ở drop)
```glsl
vec2 c=vUv-0.5; float ca=0.0008+0.012*uDrop+0.003*uBeatPulse;
col=vec3(texture(uTex,vUv+c*ca*2.).r, texture(uTex,vUv).g, texture(uTex,vUv-c*ca*2.).b);
```
### 4.8 Cel quantize + halftone + ink edge
```glsl
vec3 cel(vec3 c, float levels){ return floor(c*levels+0.5)/levels; }   // 3–4 mức
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
float halftone(vec2 fc, float l){                    // chấm lớn khi tối
  vec2 g=rot(0.4)*fc/6.0; float d=length(fract(g)-.5);
  return step(d, sqrt(1.-l)*0.5);
}
float ink(sampler2D t, vec2 uv, vec2 px){            // Sobel rẻ trên luma
  float a=luma(texture(t,uv+vec2(-px.x,0)).rgb), b=luma(texture(t,uv+vec2(px.x,0)).rgb);
  float c=luma(texture(t,uv+vec2(0,-px.y)).rgb), d=luma(texture(t,uv+vec2(0,px.y)).rgb);
  return smoothstep(0.08,0.25,length(vec2(b-a,d-c)));
}
// final: col = mix(cel(col,4.), vec3(0.02,0.0,0.05), ink(...));
```
### 4.9 God-rays volumetric (rẻ, không raymarch)
```glsl
vec3 godrays(sampler2D t, vec2 uv, vec2 L){ vec3 s=vec3(0); vec2 d=(L-uv)/24.;
  float w=1.; for(int i=0;i<24;i++){ uv+=d; s+=max(texture(t,uv).rgb-0.7,0.)*w; w*=0.94; }
  return s*0.06; }
```
### 4.10 Bloom tốt hơn **[S]**
Thay vòng 12-tap bằng bloom mip-chain (downsample 4–5 mức, 13-tap Karis average ở mức đầu để tránh firefly), ngưỡng mềm `knee`; cộng **trước** ACES.

## 5. Màu sắc cho LED wall (đề xuất **[S]**, mô tả phim: **[V]** từ tóm tắt tìm kiếm)

Quy tắc chung **[S]**: mỗi cảnh = 1 màu nền tối (V<0.15) + 1 màu chủ đạo + 1 màu nhấn bổ sung; bão hòa cao nhưng không dùng >3 hue cùng lúc; tránh pastel nhạt trên diện rộng (rửa trôi).

| Nguồn cảm hứng | Đặc trưng **[V]** | Palette gợi ý (hex) **[S]** |
|---|---|---|
| Akira | đỏ chói + cam điện trên nền xám bê tông/tím đậm, xanh navy | `#0B0714 #C8102E #FF5A1F #3B1C5A #E8E3D0` |
| Evangelion | xanh acid + tím + cảnh báo vàng/đen | `#07040F #5B2A86 #7CFC00 #FFB000 #F5F5F5` |
| Edgerunners | cyan–magenta–vàng acid trên đen tuyền, chromatic aberration | `#030308 #00F0FF #FF2A9D #F8F32B #7A00FF` |
| Shinkai | hoàng hôn magenta–cam–tím; mây phát sáng | `#0B1030 #5A3FA0 #E8468A #FF9A5A #FFE8B0` |
| Demon Slayer (suy luận) | xanh lục sẫm + đỏ/cam lửa, nét mực | `#050B0A #0E5D4A #E63A2E #FF9F1C #F1E9D2` |
| Jujutsu Kaisen (suy luận) | tím-xanh lam năng lượng nguyền, đen nhiều | `#04030A #3A1C9E #00B4FF #B14AED #E9F3FF` |
| Ghost in the Shell (suy luận) | xanh lục ma trận, cyan lạnh | `#020807 #00FF9C #00A8A8 #0A3D62 #D6FFF3` |
| City pop | hồng-cam-xanh turquoise sunset | `#120A2A #FF5FA2 #FF9E7A #22D3EE #FFF1B8` |
| Ghibli | xanh lá, trời xanh, kem; ấm tự nhiên | `#0E2A1F #3E8E5A #8AD1E8 #F2D98B #FFF6E0` |

## 6. Nâng cấp theo từng mood trong 6 mood (đề xuất **[S]**)
Giả định 6 mood của dự án gồm: zen, cyberpunk, action (đã có trong pack A) + 3 mood còn lại trong pack B; áp dụng theo nhóm tính chất.

1. **Zen**: nền xanh-đen/tím-đen sâu (Shinkai/Ghibli), chỉ **2–3 điểm sáng** emissive (đèn lồng, đom đóm, trăng) + god-rays qua sương mỏng. Warp FBM chậm làm mây/sương; ACES + nền gần đen. Tuyệt đối không cộng ring dày; ring beat chỉ ≤0.25 emissive. Torii/lantern corridor raymarch chậm = "wow" mà không cháy.
2. **Cyberpunk**: hành lang raymarch + biển hiệu neon (cyan/magenta) trên đen; mưa + phản chiếu giả (mirror y); chromatic aberration tăng theo `uHigh`; scanline/glitch ở snare; bloom mạnh nhưng ngưỡng cao.
3. **Action/Shonen**: cel-shaded + ink edge dày, halftone, speed-lines xuyên tâm, camera FOV kick; màu phẳng 3–4 mức (Demon Slayer/JJK); drop = shockwave + nét mực đảo màu 2–3 frame (chú ý `uSafeStrobe`).
4. **Mood "cosmic/mandala" (KIFS)**: mandala neon nhiều lớp, xoay ngược chiều, thở theo `uBass`; nền đen, đường mảnh phát sáng (công thức 4.2).
5. **Mood "retro/city-pop/sunset"**: grid synthwave + mặt trời kẻ sọc + gradient hồng–cam; quantize nhẹ + halftone; chỉ 3 hue.
6. **Mood "mecha/Evangelion/GitS"**: HUD/wireframe, hexagon, chữ kanji/typo, màu cảnh báo vàng-đen và xanh acid; tunnel dữ liệu (raymarch) + glitch block theo nhịp.

Chung: mỗi shader nên có **một hero element** (cổng, mặt trời, mandala, nhân vật silhouette), nền tối, chuyển động chậm theo `uTime` và chỉ **kick** theo beat.

## 7. Choreography beat / build-up / drop

**[V]** (từ tổng hợp VJ guide): build-up = nén không gian (tunnel hẹp, đường hội tụ), tăng tốc/tần số theo bậc (1 bar → 1/2 → 1/4 → 1/8), thu hẹp palette về đơn sắc căng thẳng; trước drop có thể **cắt đen** 1/4–1/2 beat ("hơi thở") hoặc whiteout 1 beat; drop = bùng nổ ra ngoài, chuyển từ cơ khí/cứng sang hữu cơ/bão hòa; bass → screen-shake/scale punch, mid/snare → glitch/RGB shift, high → particle/noise.

**[S]** áp dụng với uniform hiện có:
- `kick = pow(uBeatPulse, 2.0)`; FOV: `fov = base - 0.12*kick - 0.4*uDropImpulse` (zoom-in) rồi hồi mượt; hoặc `ro.z += 0.3*kick`.
- **Build-up** (khi `uEnergy` tăng): `compress = smoothstep(0.3,1.0,uEnergy)`: thu hẹp bán kính tunnel, tăng tốc `speed *= 1+2*compress`, giảm saturation/palette về 1 hue, hạ exposure 20% (tạo "áp suất"), tăng chromatic nhẹ.
- **Pre-drop**: 1/4 beat exposure → 0.1 (gần đen), sau đó:
- **Drop** (`uDropImpulse`): flash **cục bộ ở tâm** (`exp(-r*3)`) tối đa ~1.5 HDR (không cộng toàn khung), shockwave radial blur `k=0.06*uDropImpulse`, chromatic split 0.01, mở rộng bán kính tunnel ×1.5 và đổi sang palette bão hòa; decay `exp(-t*4)`.
- **Hệ số an toàn**: `uSafeStrobe` giảm biên độ flash/inversion ≥60%, không quá 3 flash/giây; đồng thời giới hạn luminance trung bình khung.
- **Dùng 3 nhịp thời gian**: micro (kick, ~100ms), nhịp (beat phase), macro (energy/30s) để tránh cảm giác lặp.

## 8. Khuyến nghị hành động (ưu tiên)
1. Đổi pipeline: shader xuất HDR, **một** `aces()` ở cuối `finish()`/POST; bỏ `clamp` sớm.
2. Sửa `finish()`: flash drop cục bộ + giới hạn; vignette sâu hơn; thêm đường cong tương phản.
3. Viết lại nền Zen thành gần đen + hero emissive; thêm exposure động theo `uEnergy`.
4. Bloom chạy trên HDR với ngưỡng mềm, cộng trước tone-map.
5. Thêm các hàm chung (aces, kaleido, godrays, cel/ink) vào PRELUDE để các pack dùng lại.
6. Chuẩn hóa choreography (§7) thành helper `choreo()` trả về `compress`, `kick`, `drop` dùng chung.

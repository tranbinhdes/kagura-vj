// KAGURA VJ - Zen Mood Shader Pack Extension (zen_10 .. zen_26, 17 shaders).
// Contract: GLSL ES 3.00 strict, Linear HDR output via finish(col, uv), uPalette[5] only,
// SafeStrobe compliant (localized flashes scaled by sf()/S), NO musicWave in Zen, 60 FPS iGPU budgeted.
import type { ShaderMeta } from '../../shared/types';
import { mk, mkFull, H } from './prelude';

// ================================================================ ZEN_10: Suminagashi Ink Drift
const ZEN_10_HELP = `
float warpNoiseZ10(vec2 q) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(q);
    q = mat2(1.6, 1.2, -1.2, 1.6) * q * 0.92 + vec2(3.1, 7.4);
    a *= 0.5;
  }
  return v;
}
`;
const ZEN_10 = `
  vec2 qp = p * rot(t * 0.03);
  float r = length(qp);
  float a = atan(qp.y, qp.x + 1e-5);
  vec2 uvW = qp * 2.1;
  float ts = t * 0.12 + E * 0.08;
  vec2 q1 = vec2(warpNoiseZ10(uvW + vec2(0.0, ts)), warpNoiseZ10(uvW + vec2(5.2, 1.3) - ts * 0.8));
  vec2 q2 = vec2(warpNoiseZ10(uvW + 2.8 * q1 + vec2(1.7, 9.2) + ts * 0.5), warpNoiseZ10(uvW + 2.8 * q1 + vec2(8.3, 2.8) - ts * 0.4));
  float fld = warpNoiseZ10(uvW + 2.4 * q2);
  float rings = r * (7.5 + 1.2 * uBass) - t * 0.18 + fld * 9.5 + (q1.x - q2.y) * 2.4;
  float crest = exp(-abs(sin(rings)) * (8.5 - 2.0 * K));
  float fine = exp(-abs(sin(rings * 2.0 + 0.7)) * 16.0);
  float mask = smoothstep(1.05, 0.12, r);
  vec3 inkTint = mix(P1, mix(P2, P3, smoothstep(0.25, 0.75, fld)), 0.55 + 0.45 * sin(q1.y * 4.0 + a));
  vec3 col = P0 * (0.055 * exp(-r * 1.1) + 0.035 * fld * mask);
  col += inkTint * crest * mask * (0.95 + 0.65 * uBass + 0.65 * K * S);
  col += P4 * fine * mask * (0.42 + 0.75 * K * S + 0.35 * uMid);
  col += P2 * exp(-r * 4.5) * (0.14 + 0.25 * uBass);
  col += dropBurst(p, vec2(0.0)) * 0.65;
  col += dropGlow(p) * 0.7;
`;

// ================================================================ ZEN_11: Shoji Maple Silhouette
const ZEN_11_HELP = `
float sdMapleZ11(vec2 q, float sz) {
  q /= max(sz, 1e-4);
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  float lobes = 0.52 + 0.36 * cos(a * 5.0) + 0.12 * cos(a * 10.0);
  float d = (r - lobes * 0.42) * sz;
  return d;
}
`;
const ZEN_11 = `
  vec2 mp = vec2(0.18, 0.12);
  float md = length(p - mp);
  float moonR = 0.21 * (1.0 + 0.06 * uBass + 0.07 * K);
  vec3 paperLit = P0 * (0.055 * exp(-md * 1.4)) + P2 * exp(-md * 3.8) * (0.38 + 0.28 * uBass);
  paperLit += P3 * smoothstep(moonR + 0.025, moonR - 0.01, md) * (1.15 + 0.55 * K * S);
  paperLit += P4 * smoothstep(moonR * 0.7, moonR * 0.18, md) * (0.75 + 0.5 * K * S);
  float shadow = 0.0;
  vec3 leafRim = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float seed = hash11(fi * 7.3 + 1.9);
    float fall = fract(seed + t * (0.045 + 0.025 * seed + 0.015 * E));
    vec2 lc = vec2(mix(-0.75, 0.75, fract(seed * 3.7 + 0.2 * sin(t * 0.35 + fi * 2.1))) + 0.08 * uBass * sin(t * 0.9 + fi), 0.65 - fall * 1.3);
    vec2 lq = (p - lc) * rot(t * (0.35 + 0.3 * seed) + fi * 1.7);
    float dL = sdMapleZ11(lq, 0.09 + 0.04 * seed);
    float mL = smoothstep(0.012, -0.004, dL);
    shadow = max(shadow, mL * (0.82 - 0.12 * seed));
    leafRim += mix(P3, P4, seed) * exp(-abs(dL) * 95.0) * (0.45 + 0.7 * K * S) * smoothstep(0.6, 0.1, length(lc - mp));
  }
  vec3 col = mix(paperLit, P0 * 0.03, shadow) + leafRim;
  // Shoji kumiko wooden lattice
  vec2 g = p * vec2(3.2, 4.4);
  vec2 gf = abs(fract(g) - 0.5);
  float barX = smoothstep(0.028, 0.012, gf.x);
  float barY = smoothstep(0.024, 0.010, gf.y);
  float frame = smoothstep(0.46, 0.48, max(abs(p.x * 0.56), abs(p.y * 0.88)));
  float wood = clamp(max(max(barX, barY), frame), 0.0, 1.0);
  float bevel = exp(-min(gf.x, gf.y) * 65.0) * (1.0 - wood);
  col = mix(col, P0 * 0.025, wood * 0.96);
  col += P4 * bevel * 0.12 * (0.7 + 0.5 * K * S);
  col += dropGlow(p - mp) * 0.65;
`;

// ================================================================ ZEN_12: Kintsugi Golden Veins
const ZEN_12_HELP = `
vec3 voroKintsugiZ12(vec2 x, float jitter) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(jitter + 6.28318 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(jitter + 6.28318 * o);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 1e-5) {
        float dist = dot(0.5 * (mr + r), normalize(r - mr));
        md2 = min(md2, dist);
      }
    }
  }
  return vec3(md2, hash21(n + mg), sqrt(max(md, 0.0)));
}
`;
const ZEN_12 = `
  vec2 qp = p * 3.1 + vec2(sin(t * 0.06), cos(t * 0.05)) * 0.25;
  qp += (vec2(vnoise(qp * 1.8), vnoise(qp * 1.8 + 7.3)) - 0.5) * (0.22 + 0.05 * uBass);
  vec3 vk = voroKintsugiZ12(qp, t * 0.12);
  float bDist = vk.x;
  float cid = vk.y;
  float rDist = length(p);
  float vig = smoothstep(1.15, 0.18, rDist);
  float shardTex = 0.85 + 0.15 * vnoise(qp * 6.0 + cid * 19.0);
  vec3 ceramic = P0 * (0.03 + 0.04 * cid) * shardTex * (0.5 + 0.5 * vig);
  float wave = 0.5 + 0.5 * sin(rDist * 6.0 - uBeatPhase * 6.28318 + cid * 3.14);
  float crackW = 0.012 + 0.007 * uBass + 0.006 * K;
  float core = smoothstep(crackW, crackW * 0.12, bDist);
  float halo = exp(-bDist * 42.0);
  vec3 goldBase = mix(P3, P4, 0.45 + 0.4 * wave);
  vec3 goldGlow = mix(P2, P3, cid);
  vec3 col = ceramic;
  col += goldGlow * halo * vig * (0.35 + 0.45 * uBass + 0.35 * wave);
  col += goldBase * core * (0.4 + 0.6 * vig) * (1.5 + 1.05 * K * S + 0.5 * wave);
  col += P4 * exp(-bDist * 130.0) * (0.65 + 0.85 * K * S);
  col += dropBurst(p, vec2(0.0)) * 0.65;
  col += dropGlow(p) * 0.75;
`;

// ================================================================ ZEN_13: Chladni Water Cymatics
const ZEN_13 = `
  vec2 cp = p * rot(t * 0.04);
  float r = length(cp);
  float a = atan(cp.y, cp.x + 1e-5);
  float mPh = fract(t * 0.045);
  float blend = smoothstep(0.15, 0.85, mPh);
  float idx = floor(t * 0.045);
  float n1 = 3.0 + mod(idx, 3.0);
  float m1 = 5.0 + mod(idx * 2.0, 4.0);
  float n2 = 3.0 + mod(idx + 1.0, 3.0);
  float m2 = 5.0 + mod((idx + 1.0) * 2.0, 4.0);
  vec2 sc = cp * 3.14159 * (1.15 + 0.12 * uBass);
  float w1 = cos(n1 * sc.x) * cos(m1 * sc.y) - cos(m1 * sc.x) * cos(n1 * sc.y);
  float w2 = cos(n2 * sc.x) * cos(m2 * sc.y) - cos(m2 * sc.x) * cos(n2 * sc.y);
  float nodal = mix(w1, w2, blend);
  float radial = cos(r * 22.0 - uBeatPhase * 6.28318) * cos(a * 6.0);
  float field = mix(nodal, radial, 0.24 + 0.14 * uMid);
  float line = exp(-abs(field) * (10.5 - 3.0 * K));
  float fine = smoothstep(0.08, 0.01, abs(field));
  float plate = smoothstep(0.72, 0.15, r);
  vec3 col = P0 * (0.05 + 0.03 * abs(field) * plate);
  col += mix(P1, P2, 0.5 + 0.5 * sin(r * 4.0 - t * 0.4)) * line * plate * (0.9 + 0.65 * uBass);
  col += mix(P3, P4, 0.6) * fine * plate * (1.05 + 0.85 * K * S);
  col += P2 * exp(-abs(r - 0.52 * (1.0 + 0.05 * K)) * 40.0) * (0.35 + 0.45 * uBass);
  col += dropGlow(p) * 0.65;
`;

// ================================================================ ZEN_14: Origami Lotus Unfold
const ZEN_14 = `
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  float breath = 1.0 + 0.12 * sin(uBeatPhase * 6.28318) + 0.1 * uBass + 0.08 * K;
  vec3 col = P0 * 0.05;
  // Soft calm water ripples behind lotus
  float rip = exp(-abs(sin(r * 24.0 - t * 1.4 - uBass * 1.8)) * 7.5) * exp(-r * 2.1);
  col += P1 * rip * (0.22 + 0.28 * uBass);
  // Two origami petal tiers (outer 8, inner 8 offset)
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float nPet = 8.0;
    float sec = 6.2831853 / nPet;
    float rotOff = fl * (sec * 0.5) + t * (0.06 - fl * 0.11);
    float ang = a + rotOff;
    float fold = abs(fract(ang / sec) - 0.5) * sec;
    float px = r * cos(fold);
    float py = r * sin(fold);
    float reach = (0.40 - fl * 0.13) * breath;
    float width = (0.13 - fl * 0.038) * (1.0 + 0.06 * uMid);
    float taper = smoothstep(0.0, reach, px) * (1.0 - smoothstep(reach * 0.55, reach * 1.04, px));
    float dPetal = py - width * taper;
    float inside = smoothstep(0.008, -0.006, dPetal) * step(0.03, px) * step(px, reach * 1.02);
    float crease = exp(-py * 65.0) * inside;
    float edge = exp(-abs(dPetal) * 100.0) * step(0.03, px) * step(px, reach * 1.04);
    float facet = 0.62 + 0.38 * sign(fract(ang / sec) - 0.5) * (0.4 + 0.6 * sin(rotOff));
    vec3 pCol = mix(P1, fl < 0.5 ? P2 : P3, smoothstep(0.05, reach, px)) * facet;
    col = mix(col, P0 * 0.06 + pCol * (0.45 + 0.35 * uBass), inside * 0.85);
    col += mix(P3, P4, fl) * (edge * 0.9 + crease * 0.55) * (0.85 + 0.75 * K * S);
  }
  // Luminous lotus stamen center
  float coreD = length(p);
  col += P4 * smoothstep(0.045, 0.012, coreD) * (1.5 + 0.75 * K * S);
  col += P3 * exp(-coreD * 16.0) * (0.5 + 0.45 * uBass);
  col += dropBurst(p, vec2(0.0)) * 0.65;
  col += dropGlow(p) * 0.65;
`;

// ================================================================ ZEN_15: Tanabata Bamboo Stream
const ZEN_15 = `
  vec2 qp = p * rot(-0.38);
  vec3 col = P0 * (0.032 + 0.035 * exp(-abs(qp.y) * 2.8));
  // Amanogawa Milky Way diagonal star stream
  float river = exp(-qp.y * qp.y * 16.0);
  float mist = vnoise(qp * vec2(2.4, 5.0) + vec2(-t * 0.08, 0.0));
  col += mix(P1, P2, mist) * river * (0.14 + 0.18 * mist + 0.18 * uBass);
  // Two twinkling star density layers
  for (int l = 0; l < 2; l++) {
    float fl = float(l);
    vec2 sg = (qp + vec2(-t * (0.04 + fl * 0.03), 0.0)) * (26.0 + fl * 24.0);
    vec2 id = floor(sg);
    vec2 f = fract(sg) - 0.5;
    float h = hash21(id + fl * 17.0);
    float star = smoothstep(0.15, 0.02, length(f - (hash22(id) - 0.5) * 0.45));
    float tw = 0.55 + 0.45 * sin(t * (2.2 + 3.0 * h) + h * 40.0);
    float dens = mix(0.98, 0.91, river);
    col += mix(P2, P4, h) * star * step(dens, h) * tw * (0.85 + 0.65 * uHigh + 0.45 * K * S);
  }
  // Hanging glowing Tanzaku wish slips swaying in breeze
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float sway = sin(t * 1.1 + fi * 1.9) * (0.022 + 0.025 * uBass);
    vec2 tc = vec2(-0.52 + fi * 0.26 + sway, 0.14 - 0.12 * sin(fi * 2.4));
    vec2 tp = (p - tc) * rot(sway * 2.4);
    float dBox = sdb(tp, vec2(0.024, 0.085));
    float strD = sdseg(p, vec2(tc.x - sway * 0.6, 0.65), tc + vec2(0.0, 0.085));
    float paper = smoothstep(0.005, -0.002, dBox);
    float rim = exp(-max(dBox, 0.0) * 75.0);
    vec3 slipCol = pal(fi * 0.23 + 0.1);
    col += P2 * exp(-strD * 220.0) * 0.24;
    col = mix(col, slipCol * (0.8 + 0.55 * K * S), paper * 0.88);
    col += slipCol * rim * (0.32 + 0.32 * uBass);
  }
  col += dropBurst(p, vec2(0.0, 0.05)) * 0.6;
  col += dropGlow(p) * 0.6;
`;

// ================================================================ ZEN_16: Fuji Aurora Horizon
const ZEN_16 = `
  float hor = -0.14;
  vec3 col = P0 * (0.04 + 0.05 * exp(-length(p) * 1.6));
  // Subtle night stars above horizon
  vec2 sg = p * 56.0;
  float sh = hash21(floor(sg));
  float star = smoothstep(0.24, 0.02, length(fract(sg) - 0.5));
  col += P4 * star * step(0.988, sh) * step(hor + 0.05, p.y) * (0.6 + 0.7 * uHigh);
  // Analytical 8-layer aurora silk curtain above Mt. Fuji
  vec3 aur = vec3(0.0);
  if (p.y > hor) {
    for (int i = 0; i < 8; i++) {
      float fi = float(i) / 7.0;
      float waveX = p.x * (2.6 + fi * 1.4) + sin(p.x * 3.2 - t * 0.35 + fi * 1.7) * (0.35 + 0.25 * uBass);
      float curtain = exp(-abs(p.y - (0.14 + 0.14 * sin(waveX) + fi * 0.12)) * (24.0 - 6.0 * fi));
      float ribbon = 0.55 + 0.45 * sin(p.x * 18.0 + t * 0.9 + fi * 4.0);
      vec3 ac = mix(P1, mix(P2, P3, fi), 0.5 + 0.5 * sin(fi * 3.1 + t * 0.25));
      aur += ac * curtain * ribbon * (0.12 + 0.11 * uBass + 0.11 * K * S);
    }
    col += aur * smoothstep(hor, hor + 0.14, p.y) * exp(-abs(p.x) * 0.65);
  }
  // Mount Fuji silhouette curve
  float ax = abs(p.x);
  float fujiH = hor + 0.34 * exp(-ax * ax * 6.5) * (1.0 - 0.18 * exp(-ax * ax * 90.0));
  float fujiMask = smoothstep(0.005, -0.004, p.y - fujiH) * step(hor, p.y);
  float snow = smoothstep(fujiH - 0.11 + 0.015 * sin(p.x * 38.0), fujiH - 0.08, p.y) * fujiMask;
  float rim = exp(-abs(p.y - fujiH) * 90.0) * step(hor, p.y);
  col = mix(col, P0 * 0.025, fujiMask);
  col += mix(P2, P4, 0.7) * snow * (0.85 + 0.65 * K * S);
  col += P3 * rim * (0.7 + 0.8 * K * S) * exp(-ax * 1.6);
  // Mirror reflection on Lake Kawaguchi below horizon
  if (p.y < hor) {
    float dy = hor - p.y;
    float rip = sin(dy * 95.0 - t * 2.2) * (0.006 + 0.014 * uBass);
    float rx = abs(p.x + rip);
    float rFuji = hor + 0.34 * exp(-rx * rx * 6.5) * (1.0 - 0.18 * exp(-rx * rx * 90.0));
    float refY = hor + dy * 1.15;
    float rAur = exp(-abs(refY - (0.16 + 0.1 * sin(rx * 3.0 - t * 0.35))) * 12.0);
    vec3 lake = P0 * 0.03 + mix(P1, P2, 0.5) * rAur * (0.22 + 0.22 * uBass) * exp(-rx * 0.7);
    float rSnow = smoothstep(rFuji - 0.11, rFuji - 0.08, refY) * step(refY, rFuji);
    lake += P4 * rSnow * 0.45 * (0.7 + 0.5 * K);
    lake *= 0.75 + 0.25 * sin(dy * 150.0 + t * 3.0);
    col = mix(col, lake, smoothstep(hor, hor - 0.01, p.y));
  }
  col += P2 * exp(-abs(p.y - hor) * 55.0) * (0.28 + 0.35 * K);
  col += dropGlow(p - vec2(0.0, 0.14)) * 0.7;
`;

// ================================================================ ZEN_17: Raindrop Stone Ripples
const ZEN_17 = `
  float rCenter = length(p);
  vec3 col = P0 * (0.06 + 0.04 * exp(-rCenter * 1.5));
  float height = 0.0;
  float sheen = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float ph = fract(t * (0.28 + 0.05 * fi) + hash11(fi * 11.3));
    float cyc = floor(t * (0.28 + 0.05 * fi) + hash11(fi * 11.3));
    vec2 center = (hash22(vec2(fi, cyc)) - 0.5) * vec2(1.1, 0.72);
    if (i == 0) center = vec2(0.0);
    float d = length(p - center);
    float rad = ph * (0.62 + 0.15 * uBass);
    float ring = exp(-abs(d - rad) * (24.0 - 6.0 * ph)) * (1.0 - ph);
    float osc = sin((d - rad) * 46.0) * ring;
    height += osc;
    sheen += ring * (0.85 + 0.5 * uBass);
  }
  // Beat-synced central ripple
  float beatR = fract(uBeatPhase) * (0.58 + 0.12 * uBass);
  float beatRingW = exp(-abs(rCenter - beatR) * 28.0) * (1.0 - fract(uBeatPhase));
  sheen += beatRingW * (0.95 * K * S + 0.5 * uBass);
  float spec = pow(max(0.5 + 0.5 * height, 0.0), 4.0);
  col += mix(P1, P2, smoothstep(0.0, 1.2, sheen)) * sheen * 1.15;
  col += mix(P3, P4, 0.65) * spec * smoothstep(0.15, 0.9, sheen) * (1.2 + 0.9 * K * S);
  col += P4 * exp(-rCenter * 14.0) * (0.25 + 0.65 * K * S);
  col += dropBurst(p, vec2(0.0)) * 0.65;
  col += dropGlow(p) * 0.75;
`;

// ================================================================ ZEN_18: Celestial Astrolabe
const ZEN_18 = `
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  vec3 col = P0 * (0.065 + 0.05 * exp(-r * 2.2));
  // Subtle star dust behind astrolabe
  vec2 sg = p * 52.0;
  float sh = hash21(floor(sg));
  col += P4 * step(0.986, sh) * smoothstep(0.25, 0.02, length(fract(sg) - 0.5)) * (0.5 + 0.7 * uHigh);
  // 4 concentric precision astrolabe rings with ticks & orbiting nodes
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float baseR = 0.13 + fi * 0.095 + 0.012 * uBass * (fi + 1.0) * 0.4 + 0.014 * K;
    float spd = (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) * (0.14 + 0.06 * fi);
    float ang = a + t * spd + uBeatPhase * 0.25 * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
    float ringD = abs(r - baseR);
    float arcMask = smoothstep(0.08, 0.35, 0.5 + 0.5 * sin(ang * (2.0 + fi) + fi));
    float ticks = smoothstep(0.22, 0.05, abs(fract(ang * (12.0 + fi * 6.0) / 6.28318) - 0.5));
    float tickBand = exp(-abs(r - (baseR + 0.012)) * 110.0) * ticks;
    vec3 rc = mix(P1, mix(P2, P3, fi / 3.0), 0.5);
    col += rc * (0.0022 / (ringD + 0.0022)) * (0.65 + 0.55 * arcMask) * (0.85 + 0.65 * K * S);
    col += P4 * tickBand * (0.45 + 0.7 * uMid);
    // Orbiting planet node
    float na = -t * spd * 1.4 + fi * 1.57;
    vec2 npos = vec2(cos(na), sin(na)) * baseR;
    float nd = length(p - npos);
    col += mix(P3, P4, 0.5) * smoothstep(0.018, 0.004, nd) * (1.6 + 1.1 * K * S);
    col += P2 * exp(-nd * 26.0) * (0.45 + 0.5 * uBass);
  }
  // Crosshair meridian lines
  float crossL = min(abs(p.x), abs(p.y));
  col += P2 * exp(-crossL * 140.0) * smoothstep(0.46, 0.08, r) * (0.28 + 0.35 * K);
  col += P4 * smoothstep(0.026, 0.006, r) * (2.0 + 0.9 * K * S);
  col += dropBurst(p, vec2(0.0)) * 0.75;
  col += dropGlow(p) * 0.75;
`;

// ================================================================ ZEN_19: Mist Pagoda Steps (HIGH, <=24 raymarch steps, early-out, 0 fbm inside loop)
const ZEN_19 = `
  float sway = 0.12 * sin(t * 0.22);
  vec3 ro = vec3(sway, 0.75 + t * 0.22, t * (0.56 + 0.16 * E));
  // Keep camera aligned with ascending steps
  float stepPhase = ro.z / 0.72;
  ro.y = stepPhase * 0.28 + 0.72 + 0.03 * sin(uBeatPhase * 6.28318) * uBass;
  vec3 rd = normalize(vec3(p.x, p.y + 0.26, 1.35));
  float td = 0.2;
  float hit = 0.0;
  vec3 hitPos = ro;
  for (int i = 0; i < 24; i++) {
    vec3 q = ro + rd * td;
    // Place pagoda relative to moving camera z so it stays looming in mist ahead
    float zId = floor(q.z / 0.72);
    float stairY = q.y - zId * 0.28;
    float dSteps = sdBox3(vec3(q.x, stairY + 0.45, mod(q.z, 0.72) - 0.36), vec3(1.15, 0.45, 0.37));
    float dRail = sdBox3(vec3(abs(q.x) - 1.18, stairY - 0.12, mod(q.z, 0.72) - 0.36), vec3(0.09, 0.24, 0.37));
    float dzPag = q.z - (ro.z + 11.0);
    float dyPag = q.y - (ro.y + 0.9);
    float dPag = 100.0;
    for (int e = 0; e < 3; e++) {
      float fe = float(e);
      dPag = min(dPag, sdBox3(vec3(q.x, dyPag - fe * 0.62, dzPag), vec3(1.65 - fe * 0.38, 0.08, 0.55)));
    }
    float d = min(min(dSteps, dRail), dPag);
    if (d < 0.014) {
      hit = 1.0;
      hitPos = q;
      break;
    }
    td += max(d * 0.85, 0.06);
    if (td > 24.0) break;
  }
  vec3 col = P0 * (0.035 + 0.045 * exp(-length(p) * 1.5)) + P1 * 0.025 * exp(-length(p - vec2(0.0, 0.2)) * 2.2);
  // Warm moon glow behind pagoda silhouette
  vec2 mp = vec2(0.0, 0.24);
  float mDist = length(p - mp);
  col += P2 * exp(-mDist * 4.8) * (0.28 + 0.28 * uBass);
  col += P4 * smoothstep(0.14, 0.12, mDist) * 1.4;
  if (hit > 0.5) {
    float fog = exp(-td * 0.11);
    float zId = floor(hitPos.z / 0.72);
    float chase = pow(max(0.5 + 0.5 * sin(zId * 0.9 - uBeatPhase * 6.28318), 0.0), 3.0);
    float edgeGlow = exp(-abs(abs(hitPos.x) - 1.12) * 7.5);
    float lant = exp(-length(vec2(abs(hitPos.x) - 1.18, mod(hitPos.z, 2.88) - 1.44)) * 7.2);
    vec3 stone = P0 * 0.03 + P1 * 0.04 * fog;
    stone += mix(P2, P3, chase) * edgeGlow * 0.38 * fog;
    stone += mix(P3, P4, 0.5) * lant * (1.2 + 1.0 * K * S + 0.55 * chase) * fog;
    col = mix(col, stone, fog);
  }
  // Analytical ground mist veil
  float mist = exp(-abs(p.y + 0.12 + 0.05 * sin(p.x * 3.0 - t * 0.4)) * 10.5);
  col += mix(P1, P2, 0.5) * mist * (0.12 + 0.16 * uBass) * exp(-abs(p.x) * 0.7);
  col += dropGlow(p - mp) * 0.7;
`;

// ================================================================ ZEN_20: Cedar Night Fireflies
const ZEN_20 = `
  float r = length(p);
  vec3 col = mix(P0 * 0.06, P1 * 0.05, smoothstep(0.9, 0.1, r));
  // Subtle cedar tree trunk silhouettes at left/right edges
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float tx = (fi < 2.0 ? -1.0 : 1.0) * (0.48 + 0.24 * mod(fi, 2.0));
    float sway = sin(t * 0.4 + fi) * 0.015 * (1.0 + uBass);
    float dTree = abs(p.x - tx - sway * (p.y + 0.5)) - (0.045 + 0.02 * mod(fi, 2.0));
    col = mix(col, P0 * 0.03, smoothstep(0.012, -0.008, dTree) * 0.88);
  }
  // 16 wandering fireflies in 10 loop iterations (2 per iteration)
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    for (int j = 0; j < 2; j++) {
      float fj = float(j);
      float id = fi * 2.0 + fj;
      float s1 = hash11(id * 3.17 + 0.7);
      float s2 = hash11(id * 9.41 + 2.3);
      float sp = 0.28 + 0.32 * s1 + 0.15 * uMid;
      vec2 fpos = vec2(
        sin(t * sp + s1 * 18.0) * (0.35 + 0.45 * s2) + (s1 - 0.5) * 0.35,
        cos(t * sp * 0.83 + s2 * 14.0) * (0.24 + 0.22 * s1) + sin(t * 0.3 + id) * 0.05
      );
      float d = length(p - fpos);
      float blink = pow(max(0.5 + 0.5 * sin(t * (1.1 + 1.4 * s2) + s1 * 25.0), 0.0), 3.0);
      float glow = (0.00028 / (d * d + 0.00018)) * (0.25 + 0.85 * blink) * (0.85 + 0.85 * K * S + 0.5 * uBass);
      float core = smoothstep(0.014, 0.003, d) * (0.4 + 0.8 * blink);
      col += mix(P3, P4, s2) * glow + P4 * core * 1.4;
    }
  }
  col += dropBurst(p, vec2(0.0)) * 0.85;
  col += dropGlow(p) * 0.7;
`;

// ================================================================ ZEN_21: Glass Prism Caustics
const ZEN_21_HELP = `
float causticNetZ21(vec2 q, float tm) {
  vec2 p1 = q * 4.2 + vec2(sin(tm * 0.35), cos(tm * 0.28)) * 0.8;
  vec2 p2 = (q * rot(0.95)) * 4.6 - vec2(cos(tm * 0.31), sin(tm * 0.42)) * 0.7;
  float w1 = abs(sin(p1.x + sin(p1.y * 1.3 + tm * 0.6)) + cos(p1.y + sin(p1.x * 1.1 - tm * 0.5)));
  float w2 = abs(sin(p2.x + cos(p2.y * 1.2 - tm * 0.5)) + sin(p2.y + cos(p2.x * 1.4 + tm * 0.4)));
  float net = min(w1, w2);
  return exp(-net * 10.5);
}
`;
const ZEN_21 = `
  float r = length(p);
  vec2 dir = p / (r + 1e-4);
  float disp = 0.01 + 0.018 * uBass + 0.014 * K;
  float tm = t * 0.75 + uBeatPhase * 0.25;
  float cR = causticNetZ21(p + dir * disp, tm);
  float cG = causticNetZ21(p, tm);
  float cB = causticNetZ21(p - dir * disp, tm);
  vec3 caustics = P1 * cR * 0.8 + P2 * cG * 0.9 + P3 * cB * 0.8;
  float fade = smoothstep(0.88, 0.06, r);
  vec3 col = P0 * (0.045 * exp(-r * 1.1)) + caustics * fade * (0.62 + 0.58 * uBass);
  // Central floating crystal diamond SDF
  vec2 dp = p * rot(t * 0.09);
  float dDia = (abs(dp.x) * 1.35 + abs(dp.y) - (0.24 + 0.03 * K + 0.02 * uBass)) * 0.65;
  float inner = smoothstep(0.008, -0.006, dDia);
  float bevel = exp(-abs(dDia) * 75.0);
  float facet = 0.5 + 0.5 * sin((dp.x - dp.y) * 18.0 + t * 0.8);
  col = mix(col, col * 0.5 + P2 * 0.28 * facet, inner * 0.72);
  col += mix(P3, P4, facet) * bevel * (1.3 + 0.95 * K * S);
  col += P4 * exp(-abs(r - 0.32 * (1.0 + 0.08 * K)) * 40.0) * 0.3 * uBass;
  col += dropGlow(p) * 0.7;
`;

// ================================================================ ZEN_22: Sumi-e Brush Wave
const ZEN_22 = `
  vec3 col = mix(P0 * 0.06, P1 * 0.08, smoothstep(-0.4, 0.5, p.y));
  // Subtle distant moon disc
  vec2 mp = vec2(-0.34, 0.25);
  float md = length(p - mp);
  col += P4 * smoothstep(0.085, 0.078, md) * 1.45;
  col += P2 * exp(-md * 5.0) * (0.28 + 0.25 * uBass);
  // 6 stylized sumi-e curling wave layers
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float depth = fi / 5.0;
    float baseY = mix(0.12, -0.34, depth);
    float freq = 3.6 + fi * 0.85;
    float ph = t * (0.45 + 0.14 * fi) + fi * 1.4 - uBeatPhase * 0.6;
    float amp = (0.075 - 0.006 * fi) * (1.0 + 0.45 * uBass + 0.2 * K);
    // Trochoid-like sharp crest shape
    float sx = p.x * freq - ph;
    float waveY = baseY + amp * (sin(sx) + 0.34 * sin(sx * 2.0 + 0.6));
    float d = p.y - waveY;
    float body = smoothstep(0.006, -0.005, d);
    float bristle = 0.65 + 0.35 * vnoise(vec2(p.x * 38.0 - ph * 3.0, d * 120.0 + fi));
    float crest = exp(-abs(d) * 58.0) * smoothstep(0.2, 0.95, sin(sx + 0.5)) * bristle;
    vec3 wBody = P0 * (0.04 + 0.05 * (1.0 - depth)) + P1 * 0.14 * (1.0 - depth) * exp(-max(-d, 0.0) * 9.0);
    col = mix(col, wBody, body);
    col += mix(P2, P4, 0.35 + 0.45 * K * S) * crest * (1.1 + 0.9 * K * S + 0.4 * uBass);
  }
  col += dropGlow(p) * 0.7;
`;

// ================================================================ ZEN_23: Floating Torii Mirage
// Flapping cranes orbiting floating Torii over reflective water + 3-layer rim light
const ZEN_23_HELP = `
float sdCraneZ23(vec2 q, float flap) {
  // Crane body + extended neck/beak + arched flapping wings via sdVesica
  float body = sdVesica(rot(1.5708) * q, 0.024, 0.017);
  float neck = sdOrientedBox(q, vec2(0.014, 0.002), vec2(0.038, 0.012), 0.0035);
  float wingU = sdVesica(rot(0.42 + flap * 0.55) * (q - vec2(-0.002, 0.014)), 0.032, 0.023);
  float wingL = sdVesica(rot(-0.55 + flap * 0.4) * (q - vec2(-0.004, -0.008)), 0.022, 0.016);
  return min(min(body, neck), min(wingU, wingL));
}
`;
const ZEN_23 = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float hor = -0.10;
  vec3 col = mix(P0 * 0.055, P1 * 0.11, smoothstep(hor, 0.52, p.y));
  // Crescent moon via sdMoon + soft halo
  vec2 mp = vec2(0.0, 0.21);
  float mDist = length(p - mp);
  float moonD = sdMoon(rot(-0.55) * (p - mp), 0.042, 0.118, 0.098);
  col += P2 * exp(-mDist * 3.8) * (0.32 + 0.32 * uBass);
  col += P4 * aaFill(moonD) * (2.1 + 0.7 * K * S);
  // Mirror reflection coordinates below horizon
  vec2 rp = p;
  float isWater = step(p.y, hor);
  if (isWater > 0.5) {
    float dy = hor - p.y;
    rp = vec2(p.x + sin(dy * 95.0 - t * 2.4) * (0.008 + 0.014 * uBass), 2.0 * hor - p.y);
  }
  // 2D SDF Floating Torii Gate (tapered pillars, curved kasagi lintel, nuki crossbeam) + Stone Lanterns
  float pil = sdTrapezoid(vec2(abs(rp.x) - 0.16, rp.y - (hor + 0.11)), 0.019, 0.014, 0.125);
  float kasY = hor + 0.238 + 0.22 * rp.x * rp.x;
  float kas = sdTrapezoid(vec2(rp.x, rp.y - kasY), 0.25, 0.275, 0.017);
  float nuki = sdb(vec2(rp.x, rp.y - (hor + 0.178)), vec2(0.20, 0.011));
  float gakuzuka = sdb(vec2(rp.x, rp.y - (hor + 0.208)), vec2(0.016, 0.025));
  float dTorii = min(min(pil, kas), min(nuki, gakuzuka));
  float toriiMask = aaFill(dTorii);
  float toriiRim = exp(-abs(dTorii) * 95.0);
  // Twin stone lanterns at +/-0.35
  vec2 lp = vec2(abs(rp.x) - 0.35, rp.y - (hor + 0.052));
  float lantBody = min(sdTrapezoid(lp, 0.024, 0.016, 0.052), sdTrapezoid(lp - vec2(0.0, 0.055), 0.036, 0.008, 0.016));
  float lantGlow = exp(-length(lp - vec2(0.0, 0.03)) * 26.0) * (1.35 + 1.1 * K * S + 0.5 * uBass);
  vec3 scene = col;
  scene = mix(scene, P0 * 0.022, min(1.0, toriiMask + aaFill(lantBody)));
  scene += mix(P3, P4, 0.4) * toriiRim * (0.75 + 0.75 * K * S);
  scene += mix(P3, P4, 0.6) * lantGlow;
  // 5 flapping cranes orbiting around the moon & floating Torii
  float dCranes = 10.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float orbA = t * (0.28 + 0.04 * fi) + fi * 1.256;
    vec2 cPos = vec2(cos(orbA) * (0.34 + 0.05 * sin(fi * 2.1)), 0.22 + sin(orbA * 2.0) * 0.09);
    float dirSign = -sin(orbA) >= 0.0 ? 1.0 : -1.0;
    vec2 cq = (rp - cPos) * vec2(dirSign, 1.0);
    float flap = sin(t * (5.2 + 0.6 * fi) + fi * 1.7 + uBeatPhase * 3.14159);
    dCranes = min(dCranes, sdCraneZ23(cq, flap));
  }
  scene = mix(scene, P0 * 0.015, aaFill(dCranes));
  scene += P4 * exp(-abs(dCranes) * 145.0) * (1.1 + 0.85 * K * S);
  if (isWater > 0.5) {
    float dy = hor - p.y;
    float sh = 0.65 + 0.35 * sin(dy * 150.0 + t * 3.0);
    col = P0 * 0.05 + scene * 0.54 * sh * exp(-dy * 2.1);
    float waterRing = exp(-abs(dy - fract(uBeatPhase) * 0.25) * 45.0) * (1.0 - fract(uBeatPhase));
    col += P2 * waterRing * (0.35 + 0.55 * uBass);
  } else {
    col = scene;
  }
  col += P2 * exp(-abs(p.y - hor) * 55.0) * (0.34 + 0.38 * K);
  col += dropGlow(p - mp) * 0.75;
`;

// ================================================================ ZEN_24: Silent Shrine Snowfall
const ZEN_24 = `
  vec3 col = mix(P0 * 0.06, P1 * 0.09, smoothstep(-0.35, 0.55, p.y));
  // Soft distant temple lantern glow from lower left
  vec2 lc = vec2(-0.38, -0.26);
  float ld = length(p - lc);
  col += P3 * exp(-ld * 4.2) * (0.45 + 0.45 * K * S + 0.3 * uBass);
  col += P4 * smoothstep(0.055, 0.025, ld) * (1.5 + 0.8 * K * S);
  // Temple roof eaves silhouette at bottom
  float roofY = -0.34 + 0.14 * exp(-(p.x + 0.38) * (p.x + 0.38) * 6.0);
  float roof = smoothstep(0.006, -0.004, p.y - roofY);
  // 3 parallax layers of gentle falling snow bokeh
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = 5.5 + fi * 4.2;
    float spd = 0.08 + fi * 0.05;
    float wind = sin(t * 0.35 + fi) * (0.18 + 0.22 * uBass);
    vec2 q = p * sc + vec2(-t * wind, t * spd * (1.0 + 0.25 * E)) + fi * 7.3;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash21(id + fi * 13.0);
    vec2 off = (hash22(id + fi * 5.0) - 0.5) * 0.45;
    off.x += 0.12 * sin(t * 1.1 + h * 19.0);
    float d = length(f - off);
    float rSnow = mix(0.11, 0.055, fi / 2.0) * (0.7 + 0.5 * h);
    float flake = smoothstep(rSnow, rSnow * 0.35, d) * step(0.55, h);
    vec3 fc = mix(P2, P4, 0.4 + 0.5 * h);
    float nearLit = 1.0 + 0.8 * exp(-ld * 2.5) + 0.55 * K * S * (1.0 - fi * 0.3);
    col += fc * flake * nearLit * (0.95 - fi * 0.2);
  }
  col = mix(col, P0 * 0.035, roof * 0.92);
  col += P3 * exp(-abs(p.y - roofY) * 85.0) * (0.65 + 0.7 * K * S);
  col += dropGlow(p - lc) * 0.75;
`;

// ================================================================ ZEN_25: Bioluminescent Tide
const ZEN_25 = `
  vec2 qp = p * rot(-0.22);
  vec3 col = P0 * (0.035 + 0.02 * smoothstep(-0.4, 0.4, qp.y));
  float tide = sin(uBeatPhase * 6.28318) * (0.045 + 0.055 * uBass);
  // 3 receding bioluminescent wave fronts along diagonal beach
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float waveY = -0.22 + fi * 0.11 + tide * (1.0 - fi * 0.25) + 0.045 * sin(qp.x * 4.5 + t * 0.7 + fi * 2.1);
    float d = qp.y - waveY;
    float surf = exp(-abs(d) * (54.0 - fi * 6.0));
    float trail = exp(-max(-d, 0.0) * 16.0) * step(d, 0.02);
    // Sparkling plankton along the swash line
    vec2 pg = qp * (26.0 + fi * 10.0) + vec2(t * 0.3, 0.0);
    float spk = step(0.89, hash21(floor(pg))) * smoothstep(0.22, 0.02, length(fract(pg) - 0.5));
    vec3 wCol = mix(P1, P2, 0.5 + 0.5 * sin(qp.x * 2.5 + fi));
    col += wCol * trail * (0.16 + 0.18 * uBass);
    col += mix(P2, P4, 0.45) * surf * (0.62 + 0.55 * K * S + 0.3 * uBass);
    col += P4 * spk * exp(-abs(d) * 26.0) * (0.8 + 0.75 * K * S + 0.45 * uHigh);
  }
  col += dropBurst(p, vec2(0.0)) * 0.58;
  col += dropGlow(p) * 0.65;
`;

// ================================================================ ZEN_26: Mandala Breath Bloom
const ZEN_26 = `
void main() {
  ${H}
  float t = uTime;
  float D = uDropImpulse;
  float K = uBeatPulse;
  float S = sf();
  p *= 1.0 - 0.05 * K * K - 0.06 * D;
  float breath = 1.0 + 0.09 * sin(uBeatPhase * 6.28318) + 0.08 * uBass + 0.06 * K;
  vec2 qp = (p / breath) * rot(t * 0.04);
  float r = length(qp);
  float a = atan(qp.y, qp.x + 1e-5);
  vec3 col = P0 * (0.065 + 0.04 * exp(-r * 2.0));
  // 12-fold sacred symmetry petal lattice across 6 harmonic rings
  float sym = 12.0;
  float sec = 6.2831853 / sym;
  float fa = abs(fract(a / sec) - 0.5) * sec;
  vec2 sp = vec2(cos(fa), sin(fa)) * r;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float ringR = 0.08 + fi * 0.072;
    float dCircle = abs(length(sp - vec2(ringR, 0.0)) - ringR * 0.52);
    float dRing = abs(r - ringR);
    float wave = 0.5 + 0.5 * sin(fi * 1.1 - uBeatPhase * 6.28318);
    vec3 mc = mix(P1, mix(P2, P3, fi / 5.0), 0.4 + 0.4 * wave);
    col += mc * (0.0014 / (dCircle + 0.0018)) * smoothstep(0.62, 0.05, r) * (0.7 + 0.75 * K * S + 0.5 * wave);
    col += P4 * (0.0009 / (dRing + 0.0022)) * (0.55 + 0.65 * uBass + 0.55 * wave);
  }
  // Radiant inner lotus seed
  col += P4 * smoothstep(0.032, 0.006, r) * (2.0 + 0.9 * K * S);
  col += P3 * exp(-r * 10.0) * (0.45 + 0.55 * uBass);
  col += dropBurst(p, vec2(0.0)) * 0.85;
  col += dropGlow(p) * 0.8;
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// ================================================================ ZEN_27: AE Liquid Harmonic Ribbon
const ZEN_27 = `
  vec3 col = mix(P0 * 0.06, P1 * 0.09, smoothstep(-0.35, 0.55, p.y));
  float hor = -0.06;
  float x01 = clamp(uv.x, 0.0, 1.0);
  // Smooth continuous AE spectrum envelope + symmetric center fold option
  float sL = aeSpec(x01);
  float sN = aeSpec(clamp(x01 - 0.015, 0.0, 1.0));
  float sP = aeSpec(clamp(x01 + 0.015, 0.0, 1.0));
  float spec = 0.25 * sN + 0.5 * sL + 0.25 * sP;
  float pk = aePeak(x01);

  float env = 0.25 + 0.75 * sin(x01 * 3.14159265);
  float wave = sin(p.x * 4.5 - t * 1.4) * (0.015 + 0.03 * uBass) + sin(p.x * 11.0 + t * 2.1) * 0.008;
  float h = (0.025 + 0.34 * spec * (0.7 + 0.5 * K)) * env;
  float pkH = (0.032 + 0.36 * pk * (0.7 + 0.5 * K)) * env;

  float isWater = step(p.y, hor);
  float yLocal = isWater > 0.5 ? (hor - p.y) : (p.y - hor);
  float ripple = isWater > 0.5 ? sin(yLocal * 95.0 - t * 2.6) * (0.004 + 0.008 * spec) : 0.0;
  float hEff = max(0.008, h + ripple);

  float dFill = yLocal - hEff;
  float ribbonFill = smoothstep(0.012, -0.012, dFill) * smoothstep(-0.02, 0.02, yLocal);
  float crestLine = exp(-abs(dFill) * 95.0);
  float peakTrace = exp(-abs(yLocal - pkH) * 140.0);

  // Subtle harmonic sub-ribbon inside fill
  float subWave = sin(p.x * 7.0 + t * 1.8) * 0.02 * spec;
  float dSub = abs(yLocal - (hEff * 0.52 + subWave));
  float subGlow = exp(-dSub * 85.0) * ribbonFill;

  vec3 ribCol = mix(P1, mix(P2, P3, x01), 0.35 + 0.45 * spec);
  float reflFade = isWater > 0.5 ? (0.46 * exp(-yLocal * 3.2)) : 1.0;

  col += ribCol * ribbonFill * (0.28 + 0.55 * spec) * reflFade;
  col += mix(P2, P4, 0.55) * crestLine * (1.2 + 0.9 * K * S) * reflFade;
  col += P3 * subGlow * (0.55 + 0.6 * uBass) * reflFade;
  col += P4 * peakTrace * (0.7 + 0.7 * K * S) * reflFade;

  // Horizon water line sheen
  col += mix(P2, P4, 0.5) * exp(-abs(p.y - hor) * 120.0) * (0.65 + 0.55 * K);
  col += dropGlow(p - vec2(0.0, hor)) * 0.65;
`;

// ================================================================ ZEN_28: AE Starlight Zen Wave
const ZEN_28 = `
  vec3 col = mix(P0 * 0.055, P1 * 0.075, smoothstep(-0.45, 0.55, p.y));
  // Gentle distant starfield bokeh
  vec2 sg = p * 26.0 + vec2(t * 0.05, 0.0);
  float sh = hash21(floor(sg));
  col += P4 * step(0.95, sh) * exp(-length(fract(sg) - 0.5) * 9.0) * (0.35 + 0.55 * uHigh);

  // 4 layered analog waves driven by 64-band aeSpec + glowing sample nodes
  for (int layer = 0; layer < 4; layer++) {
    float fl = float(layer);
    float yBase = -0.18 + fl * 0.12;
    float xOff = fl * 0.08;
    float ux = clamp(uv.x, 0.0, 1.0);
    float s0 = aeSpec(fract(ux * 0.85 + xOff));
    float s1 = aeSpec(clamp(ux * 0.85 + xOff + 0.02, 0.0, 1.0));
    float sp = mix(s0, s1, 0.5);
    float pk = aePeak(fract(ux * 0.85 + xOff));

    float yCurve = yBase + (sp * 0.19 * (0.7 + 0.5 * K) - 0.02) * sin(ux * 3.14159265)
                 + sin(p.x * (5.0 + fl * 2.0) + t * (0.9 + 0.25 * fl)) * (0.015 + 0.02 * sp);
    float d = abs(p.y - yCurve);
    float w = max(fwidth(d), 0.002);
    float core = 1.0 - smoothstep(0.0015, 0.0015 + w * 1.5, d);
    float halo = exp(-d * (42.0 - fl * 5.0));

    vec3 lc = mix(P1, mix(P2, P3, fl / 3.0), 0.35 + 0.5 * sp);
    col += lc * halo * (0.35 + 0.65 * sp + 0.35 * K * S);
    col += P4 * core * (0.9 + 0.7 * K * S);

    // 32 discrete sample nodes along each wave
    float cell = ux * 32.0;
    float cx = (floor(cell) + 0.5) / 32.0;
    float cSpec = aeSpec(fract(cx * 0.85 + xOff));
    float cPk = aePeak(fract(cx * 0.85 + xOff));
    float cy = yBase + (cSpec * 0.19 * (0.7 + 0.5 * K) - 0.02) * sin(cx * 3.14159265)
             + sin((cx - 0.5) * (5.0 + fl * 2.0) + t * (0.9 + 0.25 * fl)) * (0.015 + 0.02 * cSpec);
    float asp = uResolution.x / max(uResolution.y, 1.0);
    float dNode = length(vec2((ux - cx) * asp, p.y - cy));
    float nodeR = 0.0055 + 0.006 * cPk;
    float nodeMask = 1.0 - smoothstep(nodeR, nodeR + 0.003, dNode);
    col += mix(P3, P4, 0.6) * nodeMask * (1.1 + 0.9 * K * S);
    col += P4 * exp(-dNode * 95.0) * (0.28 + 0.45 * cPk);
  }
  col += dropGlow(p) * 0.7;
`;

export const SHADERS_ZEN_EXT: ShaderMeta[] = [
  mk('zen_10', 'Suminagashi Ink Drift', '墨流し漂流', 'zen', 'med', ZEN_10_HELP, ZEN_10),
  mk('zen_11', 'Shoji Maple Silhouette', '障子と紅葉', 'zen', 'low', ZEN_11_HELP, ZEN_11),
  mk('zen_12', 'Kintsugi Golden Veins', '金継ぎの光脈', 'zen', 'med', ZEN_12_HELP, ZEN_12),
  mk('zen_13', 'Chladni Water Cymatics', '水のクラドニ共鳴', 'zen', 'low', '', ZEN_13),
  mk('zen_14', 'Origami Lotus Unfold', '折り紙蓮華', 'zen', 'low', '', ZEN_14),
  mk('zen_15', 'Tanabata Bamboo Stream', '七夕の天の川', 'zen', 'med', '', ZEN_15),
  mk('zen_16', 'Fuji Aurora Horizon', '富士と極光', 'zen', 'med', '', ZEN_16),
  mk('zen_17', 'Raindrop Stone Ripples', '雨粒と黒石', 'zen', 'low', '', ZEN_17),
  mk('zen_18', 'Celestial Astrolabe', '天体観測儀', 'zen', 'med', '', ZEN_18),
  mk('zen_19', 'Mist Pagoda Steps', '霧の五重塔', 'zen', 'high', '', ZEN_19),
  mk('zen_20', 'Cedar Night Fireflies', '杉林の蛍', 'zen', 'low', '', ZEN_20),
  mk('zen_21', 'Glass Prism Caustics', '硝子プリズム光斑', 'zen', 'med', ZEN_21_HELP, ZEN_21),
  mk('zen_22', 'Sumi-e Brush Wave', '墨絵の波濤', 'zen', 'low', '', ZEN_22),
  mk('zen_23', 'Floating Torii Mirage', '浮島鳥居の蜃気楼', 'zen', 'med', ZEN_23_HELP, ZEN_23),
  mk('zen_24', 'Silent Shrine Snowfall', '静寂の雪夜', 'zen', 'low', '', ZEN_24),
  mk('zen_25', 'Bioluminescent Tide', '夜光虫の汀', 'zen', 'low', '', ZEN_25),
  mkFull('zen_26', 'Mandala Breath Bloom', '曼荼羅の呼吸', 'zen', 'med', ZEN_26),
  mk('zen_27', 'AE Liquid Harmonic Ribbon', '液晶調和リボン', 'zen', 'low', '', ZEN_27),
  mk('zen_28', 'AE Starlight Zen Wave', '星明かりの波形', 'zen', 'med', '', ZEN_28),
];

// KAGURA VJ - Shader pack B: 27 GLSL ES 3.00 fragment shaders (9 euphoric, 9 dark, 9 retro).
// v2 "visual excellence" overhaul: LINEAR HDR output (no clamp / no tone-map; compositor applies ACES once),
// near-black bases + emissive hero elements (1.5-4.0), palette-driven colour, localized drop shockwaves.
import type { ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

// ================================================================ EUPHORIC
// 01 Sunrise over a mirror sea with prism god-rays & shimmering sea reflections
const EO_SUNRISE = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  vec2 sc0 = vec2(0.0, 0.28);
  vec2 h = p - sc0;
  float r = length(h);
  float ang = atan(h.y, h.x);
  vec3 col = mix(P1 * 0.2 + P0 * 0.16, P0 * 0.09, smoothstep(0.0, 0.78, p.y));
  col += P3 * exp(-abs(p.y) * 9.0) * (0.28 + 0.22 * uBass);
  float up = smoothstep(-0.02, 0.05, p.y);
  float rayMask = pow(0.5 + 0.5 * sin(ang * 18.0 + t * 0.35), 4.0) * (0.5 + 0.5 * sin(ang * 5.0 - t * 0.18 + uMid * 2.0));
  vec3 rc = mix(P3, pal(ang * 0.159 + t * 0.04), 0.72);
  col += rc * rayMask * exp(-r * 1.85) * (0.45 + 1.15 * E + 0.55 * K) * up;
  float R = 0.095 * (1.0 + 0.14 * K + 0.08 * uBass);
  col += mix(P3, P4, 0.5) * 1.95 * smoothstep(R, R - 0.012, r);
  col += mix(P2, P3, 0.6) * 0.35 / (1.0 + r * r * 60.0);
  float cl = smoothstep(0.58, 0.84, fbm(vec2(p.x * 2.5 + t * 0.04, p.y * 9.0)));
  col += mix(P3, P4, 0.35) * cl * smoothstep(0.02, 0.24, p.y) * (1.0 - smoothstep(0.26, 0.5, p.y)) * (0.28 + 0.26 * K);
  float y = max(-p.y, 0.0);
  vec3 sea = mix(P1 * 0.14 + P0 * 0.1, P0 * 0.04, smoothstep(0.0, 0.5, y));
  float wv = 0.5 + 0.5 * sin(y * 92.0 / (y + 0.14) - t * 2.6 - uBass * 3.0 + sin(p.x * 8.5 + t * 1.4) * (0.8 + 0.8 * uMid));
  float gl = pow(wv, 5.5) * exp(-abs(p.x) * (2.6 + y * 9.0)) * exp(-y * 1.9);
  sea += mix(P3, P4, 0.5) * gl * (1.55 + 0.75 * K) + P3 * exp(-abs(p.x) * 2.2) * exp(-y * 6.0) * (0.3 + 0.32 * uBass);
  col = mix(col, sea, 1.0 - up);
  col += dropBurst(p, sc0);
  col += pal(ang * 0.159 + 0.5) * shock(r) * 2.0 * up;
`;

// 02 Secret Sky: crisp deep-sky volumetric sunlit clouds & prism sunrays
const EO_SECRET_SKY = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  vec2 sun = vec2(0.28, 0.29);
  vec3 col = mix(P0 * 0.2 + P1 * 0.13, P0 * 0.08, smoothstep(-0.5, 0.7, p.y));
  vec2 ds = p - sun;
  float rs = length(ds);
  float ang = atan(ds.y, ds.x);
  float sunR = 0.058 * (1.0 + 0.14 * K + 0.08 * uBass);
  col += mix(P3, P4, 0.55) * (2.0 * smoothstep(sunR, sunR - 0.014, rs) + 0.34 / (1.0 + rs * rs * 70.0));
  float rayMask = pow(0.5 + 0.5 * sin(ang * 22.0 + t * 0.18), 5.5) * (0.5 + 0.5 * sin(ang * 7.0 - t * 0.12 + uMid * 1.5));
  col += mix(P3, pal(ang * 0.159 + rs * 1.5 + t * 0.03), 0.72) * rayMask * exp(-rs * 1.65) * (0.55 + 1.2 * E + 0.65 * K);
  float tt = t * (0.07 + 0.045 * E) + 0.014 * K;
  vec2 sdir = normalize(sun - vec2(0.0, 0.05));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float fz = fract(tt + fi / 3.0);
    float seed = floor(tt + fi / 3.0) * 7.31 + fi * 13.7;
    vec2 q = p * mix(3.4, 0.75, fz) * vec2(1.0, 1.5) + vec2(seed, seed * 0.37);
    float d = fbm(q + vec2(fbm(q * 0.7 + t * 0.03)));
    float dl = fbm(q + sdir * 0.22);
    float al = smoothstep(0.0, 0.18, fz) * smoothstep(1.0, 0.75, fz);
    float m = smoothstep(0.56, 0.83, d) * al * 0.88;
    float lit = pow(clamp((d - dl) * 5.4 + 0.48, 0.0, 1.0), 1.9);
    vec3 cc = mix(P0 * 0.14 + P1 * 0.09, mix(P3, P4, 0.55) * (1.08 + 0.42 * K), lit);
    cc += pal(fi * 0.28 + t * 0.04) * lit * (0.35 + 0.55 * uBass);
    col = mix(col, cc, m);
  }
  col += dropBurst(p, sun);
  col += pal(ang * 0.159 + 0.2) * shock(rs) * 2.2;
`;

// 03 Shinkai twilight meteor shower + sonic-ring hero comet, EQ city lights & ridge wave
const EO_COMET = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  vec3 col = mix(P2 * 0.18 + P0 * 0.16, P1 * 0.09, smoothstep(-0.26, 0.5, p.y));
  col = mix(col, P0 * 0.05, smoothstep(0.2, 0.85, p.y));
  float band = exp(-pow((p.x * 0.5 + p.y * 0.8 - 0.15) * 3.0, 2.0));
  col += P4 * 0.12 * band * pow(fbm(p * 6.0 + 3.0), 2.0) * (1.8 + 0.8 * uMid);
  vec2 g = p * 55.0;
  float h0 = hash21(floor(g));
  float star = step(0.962, h0) * (1.0 - smoothstep(0.0, 0.3, length(fract(g) - 0.5)));
  star *= 0.55 + 0.45 * sin(t * 2.2 + h0 * 60.0);
  col += P4 * star * (0.85 + 1.5 * uHigh + 0.6 * K) * smoothstep(-0.1, 0.3, p.y);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float drv = i < 6 ? (0.8 + 0.6 * K) : D;
    float hs = hash11(fi * 3.7 + 1.0);
    float per = i < 6 ? (2.2 + 1.5 * hs) : 1.0;
    float ph = i < 6 ? fract(t / per + hs * 7.0) : clamp(1.0 - D, 0.0, 1.0) * 0.999;
    vec2 dir = normalize(vec2(-1.0, -0.45 - 0.3 * hs));
    vec2 st = vec2(0.9 - hs * 0.8, 0.55 + 0.1 * hash11(fi + 9.0));
    if (i >= 6) st = vec2(0.5 - hs * 1.0, 0.7);
    vec2 hd = st + dir * ph * 1.9;
    float len = (0.35 + 0.15 * hs) * (1.0 + 0.35 * uBass);
    vec2 pa = p - hd;
    float s = clamp(dot(pa, -dir) / len, 0.0, 1.0);
    float d = length(pa + dir * s * len);
    float fade = smoothstep(0.0, 0.1, ph) * smoothstep(1.0, 0.8, ph) * drv;
    col += mix(P4, P1, s) * exp(-d * 170.0) * (1.0 - s) * fade * 3.1;
    col += P4 * exp(-length(pa) * 58.0) * fade * 1.6;
  }
  float k = fract(t * 0.065);
  vec2 ch = vec2(mix(0.85, -0.85, k), 0.27 + 0.06 * sin(k * 6.0));
  vec2 cd = normalize(vec2(1.0, 0.3));
  vec2 cp = p - ch;
  float cs = clamp(dot(cp, cd) / 0.9, 0.0, 1.0);
  float cdist = length(cp - cd * cs * 0.9);
  col += mix(P4, P2, cs) * exp(-cdist * (58.0 + cs * 40.0)) * (1.0 - cs) * (2.1 + 0.8 * uBass);
  col += P4 * 3.2 * exp(-length(cp) * 38.0) * (1.0 + 0.65 * K);
  float ridge = -0.28 + 0.07 * fbm(vec2(p.x * 2.5 + 3.0, 1.0)) + 0.05 * fbm(vec2(p.x * 7.0, 4.0));
  float below = smoothstep(ridge + 0.004, ridge - 0.004, p.y);
  vec3 ground = P0 * 0.02;
  vec2 cg = p * vec2(90.0, 60.0);
  float ch2 = hash21(floor(cg));
  float lights = step(0.92, ch2) * (1.0 - smoothstep(0.0, 0.35, length(fract(cg) - 0.5)));
  ground += mix(P4, pal(ch2 * 3.0), 0.55) * lights * smoothstep(-0.28, -0.5, p.y) * (1.5 + 1.2 * K + 0.8 * uBass) * step(p.y, ridge - 0.03);
  ground += P3 * exp(-abs(p.y - ridge) * 45.0) * (0.22 + 0.45 * K);
  col = mix(col, ground, below);
  col += dropBurst(p, ch);
  col += pal(p.x * 0.5 + 0.3) * shock(length(p - vec2(0.0, 0.2))) * 1.8;
`;

// 04 Prism: white beam enters a glass prism, rainbow fan explodes out
const EO_PRISM = `
  vec3 col = P0 * 0.05;
  vec2 q = p / (1.0 + 0.1 * K);
  float r = length(q);
  col += P2 * 0.05 * fbm(q * 4.0 + t * 0.05) * smoothstep(1.0, 0.0, r);
  vec2 ent = vec2(-0.06, 0.0);
  // input beam
  float bx = q.x - (-0.9);
  float beam = exp(-abs(q.y - (q.x + 0.06) * 0.0) * 120.0) * smoothstep(-0.95, -0.8, q.x) * step(q.x, ent.x);
  col += P4 * beam * 3.0;
  col += P4 * exp(-abs(q.y) * 18.0) * step(q.x, ent.x) * 0.25;
  // spectral fan from exit point
  vec2 ex = vec2(0.07, -0.02);
  vec2 fp = q - ex;
  float fa = atan(fp.y, max(fp.x, 0.0001));
  float spread = 0.62 * (1.0 + 1.5 * D + 0.3 * E);
  float s = clamp((fa + spread * 0.7) / spread, 0.0, 1.0);
  float inside = smoothstep(0.0, 0.03, s) * smoothstep(1.0, 0.97, s) * step(0.0, fp.x);
  float fr = length(fp);
  vec3 sp = pal(s * 0.95 + t * 0.03);
  float ribs = 0.65 + 0.35 * sin(fa * 90.0 + t * 2.0 + fr * 6.0);
  col += sp * inside * ribs * exp(-fr * 1.3) * (1.4 + 1.4 * uMid);
  // prism body
  float d = sdTri(rot(0.0) * (q - vec2(0.0, -0.005)) * vec2(1.0, 1.0), 0.17);
  float edge = exp(-abs(d) * 90.0);
  col = mix(col, col * 0.3 + P2 * 0.1, smoothstep(0.0, -0.01, d));
  col += P4 * edge * (2.0 + 1.5 * K) + P3 * exp(-max(d, 0.0) * 14.0) * 0.4;
  col += pal(q.y * 2.0 + t * 0.1) * smoothstep(0.0, -0.1, d) * 0.15;
  // anamorphic streak + sparkles
  col += P4 * exp(-abs(q.y) * 90.0) * exp(-abs(q.x) * 1.3) * 0.3 * (0.5 + E);
  vec2 g = q * 30.0;
  float hh = hash21(floor(g));
  col += pal(hh * 5.0) * step(0.97, hh) * (1.0 - smoothstep(0.0, 0.3, length(fract(g) - 0.5))) * (0.5 + 0.5 * sin(t * 3.0 + hh * 40.0)) * 1.5 * inside;
  col += pal(r * 2.0 - t * 0.2) * shock(length(q - ex)) * 2.0;
`;

// 05 Refractive crystal confetti stream with depth-of-field bokeh
const EO_CONFETTI = `
  vec3 col = mix(P0 * 0.04, P1 * 0.08, smoothstep(-0.5, 0.5, p.y));
  float r0 = length(p);
  float a0 = atan(p.y, abs(p.x) < 1e-5 ? 1e-5 : p.x);
  // Central prismatic radiance & soft god-rays
  col += P4 * 1.9 * smoothstep(0.085, 0.065, r0) * (1.0 + 0.35 * K);
  col += P3 * exp(-r0 * 5.2) * (0.45 + 0.35 * uBass);
  col += mix(P4, P2, 0.5) * pow(max(0.5 + 0.5 * sin(a0 * 10.0 + t * 0.25), 0.0), 4.0) * exp(-r0 * 2.1) * 0.48 * (0.5 + E);
  float boost = 1.0 + 2.8 * shock(r0);
  // 5 depth layers: far soft DOF bokeh -> sharp foreground refractive crystal shards & vesica petals
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float z = fract(t * 0.075 + fi * 0.2);
    float sc = mix(13.5, 2.8, z * z);
    vec2 q = p * sc + vec2(fi * 17.3 + floor(t * 0.075 + fi * 0.2) * 5.1, 0.0);
    q += vec2(sin(t * 0.75 + fi) * 1.1, t * 1.25 * (0.45 + z));
    vec2 id = floor(q);
    vec2 l = fract(q) - 0.5;
    float h = hash21(id + fi * 31.0);
    float ex = step(0.46, h);
    vec2 jit = (hash22(id + fi) - 0.5) * 0.38;
    l -= jit;
    float spin = h * 6.283 + t * (0.7 + h * 1.4);
    l = rot(spin) * l;
    // Refractive crystal parallelogram / trapezoid shard vs sdVesica sakura petal
    float dShard = sdParallelogram(l, 0.16, 0.065, 0.07);
    float dPetal = sdVesica(l * vec2(1.0, 1.15), 0.18, 0.09);
    float shp = h > 0.68 ? dShard : dPetal;
    // Depth-of-field circle-of-confusion blur on very far / very close layers
    float coc = 0.015 + 0.075 * abs(z - 0.58);
    float body = (1.0 - smoothstep(-coc, coc, shp)) * ex;
    float facet = 0.55 + 0.45 * sin(l.x * 16.0 + l.y * 12.0 + spin);
    // Refractive dispersion rim (R/B slight offset)
    float rimR = exp(-abs(shp - 0.01) * (42.0 - 20.0 * abs(z - 0.58)));
    float rimB = exp(-abs(shp + 0.01) * (42.0 - 20.0 * abs(z - 0.58)));
    vec3 cc = h > 0.68 ? pal(h * 7.0 + t * 0.05) * (1.25 + 0.6 * facet) : mix(P3, P4, fract(h * 7.0)) * (0.9 + 0.45 * facet);
    float depthA = smoothstep(0.0, 0.14, z) * smoothstep(1.0, 0.84, z);
    col += (cc * body * 0.68 + (P1 * rimR + P3 * rimB) * 0.55 * ex) * depthA * boost * (0.48 + 0.65 * z + 0.4 * K);
    // Soft circular bokeh orbs in out-of-focus planes
    float dBokeh = length(l) - (0.18 + 0.1 * fract(h * 9.3));
    float bokeh = smoothstep(0.06, -0.04, dBokeh) * (0.35 + 0.65 * smoothstep(-0.08, 0.0, dBokeh));
    col += pal(h * 5.0) * bokeh * step(0.82, h) * (1.0 - smoothstep(0.3, 0.7, z)) * depthA * 0.45;
  }
  col += pal(r0) * shock(r0) * 1.1;
`;

// 06 Elevated DJ / Idol stage booth + continuous 3-neighbor smin crowd waving lightsticks on beat
const EO_SPOTLIGHTS_HELPER = `
float sdLimbE6(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float performerD(vec2 sp, float t, float k) {
  // Proportioned idol / DJ upper-body behind booth: waist, sloped shoulders, neck, head, ponytail, bent arms
  float waist = sdLimbE6(sp, vec2(0.0, 0.046), vec2(0.0, 0.130), 0.023, 0.034);
  float shld  = sdLimbE6(sp, vec2(-0.036, 0.124), vec2(0.036, 0.124), 0.013, 0.013);
  float torso = smin(waist, shld, 0.011);
  // Distinct slender neck & anime head + jaw
  float neck  = sdLimbE6(sp, vec2(0.0, 0.130), vec2(0.0, 0.160), 0.011, 0.0095);
  float jaw   = sdLimbE6(sp, vec2(0.0, 0.162), vec2(0.0, 0.180), 0.014, 0.024);
  float head  = length(sp - vec2(0.0, 0.184)) - 0.026;
  // Swaying idol ponytail trailing left from back of head
  float sway  = 0.008 * sin(t * 3.2);
  float ptA   = sdLimbE6(sp, vec2(-0.018, 0.186), vec2(-0.042 - sway, 0.152), 0.013, 0.012);
  float ptB   = sdLimbE6(sp, vec2(-0.042 - sway, 0.152), vec2(-0.056 - sway * 1.4, 0.114), 0.012, 0.004);
  float pony  = smin(ptA, ptB, 0.010);
  // Subtle outer-crown headset silhouette (strictly outer rim/earcups, zero bleed inside head)
  float earL  = length(sp - vec2(-0.027, 0.183)) - 0.008;
  float earR  = length(sp - vec2(0.027, 0.183)) - 0.008;
  float crown = sdArc(sp - vec2(0.0, 0.184), vec2(sin(1.25), cos(1.25)), 0.029, 0.003);
  float headSet = min(min(earL, earR), crown);
  float headGrp = smin(neck, smin(smin(head, jaw, 0.007), pony, 0.009), 0.008);
  headGrp = smin(headGrp, headSet, 0.004);
  // Bent two-segment raised cueing arm (right) & deck arm (left)
  float rUp   = sdLimbE6(sp, vec2(0.034, 0.124), vec2(0.068, 0.112), 0.012, 0.010);
  float rFore = sdLimbE6(sp, vec2(0.068, 0.112), vec2(0.088, 0.174 + 0.022 * k), 0.010, 0.008);
  float armR  = smin(rUp, rFore, 0.008);
  float lUp   = sdLimbE6(sp, vec2(-0.034, 0.124), vec2(-0.058, 0.094), 0.012, 0.010);
  float lFore = sdLimbE6(sp, vec2(-0.058, 0.094), vec2(-0.042, 0.058), 0.010, 0.008);
  float armL  = smin(lUp, lFore, 0.008);
  float perf  = smin(torso, headGrp, 0.010);
  perf = smin(perf, armR, 0.009);
  perf = smin(perf, armL, 0.009);
  return perf;
}
float crowdRowD(vec2 p, float fr, float k, float beatPh, float bass) {
  float nCols = 13.0 + fr * 5.0;
  float px = p.x * nCols + fr * 0.41;
  float cid = floor(px);
  float crowdD = 1.0;
  for (int j = -1; j <= 1; j++) {
    float nid = cid + float(j);
    float hh = hash21(vec2(nid, fr * 7.0 + 3.0));
    float cx = (nid + 0.5 - fr * 0.41 + (hh - 0.5) * 0.24) / nCols;
    float baseY = -0.33 - fr * 0.088 + 0.026 * hh + 0.018 * k * (0.4 + hh);
    vec2 q = p - vec2(cx, baseY);
    float torso = sdUnevenCapsule(q - vec2(0.0, -0.14), 0.052, 0.036, 0.125);
    float head  = length(q - vec2(0.0, 0.015)) - (0.022 + 0.003 * fr);
    float person = smin(torso, head, 0.015);
    float hasStick = step(0.32, hh);
    if (hasStick > 0.5) {
      float waveAng = sin(beatPh * 6.2831853 + hh * 1.6) * (0.28 + 0.24 * bass);
      vec2 shPos = vec2(0.024, -0.014);
      vec2 elbow = shPos + vec2(0.014, 0.026);
      vec2 hand  = shPos + vec2(sin(waveAng), cos(waveAng)) * (0.080 + 0.026 * k);
      float arm  = smin(sdLimbE6(q, shPos, elbow, 0.009, 0.0075), sdLimbE6(q, elbow, hand, 0.0075, 0.006), 0.006);
      person = smin(person, arm, 0.010);
    }
    crowdD = (j == -1) ? person : smin(crowdD, person, 0.034);
  }
  return crowdD;
}
`;
const EO_SPOTLIGHTS = `
  vec3 col = P0 * 0.035;
  float haze = 0.55 + 0.85 * fbm(p * 2.8 + vec2(0.0, t * 0.12));
  // Volumetric sweeping stage spotlights from overhead truss
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec2 o = vec2((fi - 3.0) * 0.27, 0.58);
    float ang = sin(t * 0.72 + fi * 1.3) * 0.42 + (fi - 3.0) * 0.08 + K * 0.14 * sin(fi * 3.0);
    ang = mix(ang, -(o.x) * 0.85, D);
    vec2 d = p - o;
    float a = atan(d.x, max(-d.y, 1e-4));
    float len = length(d);
    float w = 0.062 + 0.018 * sin(fi);
    float cone = smoothstep(w, w * 0.12, abs(a - ang)) * step(d.y, 0.0);
    col += pal(fi / 7.0 + t * 0.03) * cone * exp(-len * 1.05) * haze * (0.85 + 0.65 * E + 0.5 * K * S);
  }
  // Elevated central stage deck + LED booth fascia
  vec2 sp = p - vec2(0.0, -0.14);
  float stageDeck = sdTrapezoid(sp - vec2(0.0, -0.055), 0.38, 0.32, 0.035);
  float djBooth = sdTrapezoid(sp - vec2(0.0, 0.012), 0.15, 0.135, 0.042);
  float perfD = performerD(sp, t, K);
  float stageHero = min(min(stageDeck, djBooth), perfD);
  // Stage floor glow pool & solid performer + strictly exterior directional spotlight rim
  float pool = exp(-length((sp - vec2(0.0, -0.02)) * vec2(0.9, 3.2)) * 5.2);
  col += P4 * pool * (0.9 + 1.4 * D + 0.65 * K);
  col = mix(col, P0 * 0.012, aaFill(stageHero));
  vec2 ep = vec2(0.002, 0.0);
  vec2 nPerf = normalize(vec2(
    performerD(sp + ep.xy, t, K) - performerD(sp - ep.xy, t, K),
    performerD(sp + ep.yx, t, K) - performerD(sp - ep.yx, t, K)
  ) + 1e-5);
  vec2 perfLight = normalize(vec2(0.0, 0.58) - p);
  float perfDir = 0.25 + 0.75 * pow(max(dot(nPerf, perfLight), 0.0), 1.3);
  float perfRimMask = smoothstep(-0.0005, 0.0025, perfD) * step(0.048, sp.y);
  col += P4 * perfRimMask * exp(-max(perfD, 0.0) * 135.0) * perfDir * (1.3 + 0.95 * K * S);
  // Glowing LED equalizer panel on front of DJ booth
  float boothLed = step(abs(sp.x), 0.11) * step(abs(sp.y - 0.012), 0.022) * step(0.42, fract(sp.x * 28.0));
  col += pal(sp.x * 2.5 + t * 0.2) * boothLed * (0.8 + 1.5 * uBass + 0.8 * K);
  // Continuous 3-neighbor smin-merged audience silhouette waves + subtle exterior top backlight + overhead lightsticks
  for (int row = 0; row < 2; row++) {
    float fr = float(row);
    float crowdD = crowdRowD(p, fr, K, uBeatPhase, uBass);
    float pMask = aaFill(crowdD);
    col = mix(col, P0 * (0.007 - fr * 0.003), pMask);
    vec2 nCrowd = normalize(vec2(
      crowdRowD(p + ep.xy, fr, K, uBeatPhase, uBass) - crowdRowD(p - ep.xy, fr, K, uBeatPhase, uBass),
      crowdRowD(p + ep.yx, fr, K, uBeatPhase, uBass) - crowdRowD(p - ep.yx, fr, K, uBeatPhase, uBass)
    ) + 1e-5);
    float topMask = smoothstep(-0.0005, 0.0025, crowdD) * smoothstep(0.05, 0.85, nCrowd.y);
    col += P3 * topMask * exp(-max(crowdD, 0.0) * 145.0) * (0.18 + 0.24 * K) * (1.0 - fr * 0.35);
    // Lightsticks strictly overhead from neighbor hands
    float nCols = 13.0 + fr * 5.0;
    float px = p.x * nCols + fr * 0.41;
    float cid = floor(px);
    for (int j = -1; j <= 1; j++) {
      float nid = cid + float(j);
      float hh = hash21(vec2(nid, fr * 7.0 + 3.0));
      float hasStick = step(0.32, hh);
      if (hasStick > 0.5) {
        float cx = (nid + 0.5 - fr * 0.41 + (hh - 0.5) * 0.24) / nCols;
        float baseY = -0.33 - fr * 0.088 + 0.026 * hh + 0.018 * K * (0.4 + hh);
        float waveAng = sin(uBeatPhase * 6.2831853 + hh * 1.6) * (0.28 + 0.24 * uBass);
        vec2 shPos = vec2(cx + 0.024, baseY - 0.014);
        vec2 armTip = shPos + vec2(sin(waveAng), cos(waveAng)) * (0.084 + 0.026 * K);
        vec2 stickEnd = armTip + vec2(sin(waveAng), cos(waveAng)) * 0.036;
        float stickD = sdOrientedBox(p, armTip, stickEnd, 0.0032);
        col += pal(hh * 5.0 + t * 0.12) * (aaFill(stickD) * 2.0 + exp(-max(stickD, 0.0) * 95.0) * 0.42) * (0.75 + 0.85 * K * S);
      }
    }
  }
  col += pal(length(p) + 0.3) * shock(length(p - vec2(0.0, -0.14))) * 1.4;
`;

// 07 Kaleidoscope mandala (KIFS fold) with lotus core
const EO_KALEIDO = `
  vec3 col = P0 * 0.03;
  float r = length(p);
  float a = atan(p.y, p.x) + t * 0.05;
  float n = 8.0;
  float sec = 6.2831853 / n;
  a = abs(mod(a, sec) - sec * 0.5);
  vec2 q = r * vec2(cos(a), sin(a));
  float cmp = smoothstep(0.3, 1.0, E);
  float acc = 0.0;
  vec3 gl = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    q = abs(q) - vec2(0.2 + 0.04 * sin(t * 0.3 + fi), 0.09);
    q = rot(0.55 + t * (0.04 + 0.05 * cmp) + uMid * 0.2) * q;
    q *= 1.14;
    float d1 = abs(sdb(q, vec2(0.11, 0.012)));
    float d2 = abs(length(q) - 0.09 - 0.02 * K);
    gl += pal(fi * 0.17 + t * 0.04) * (exp(-d1 * 70.0) * 1.2 + exp(-d2 * 90.0) * 0.8);
  }
  col += gl * (0.45 + 0.5 * E) * smoothstep(1.1, 0.1, r);
  // lotus core
  float ang = atan(p.y, p.x);
  float rad = 0.15 * (0.55 + 0.45 * abs(cos(ang * 4.0 + t * 0.2))) * (1.0 + 0.2 * K + 0.4 * D);
  col += P4 * exp(-abs(r - rad) * 90.0) * 2.8;
  col += mix(P3, P4, 0.6) * exp(-r * 16.0) * 3.0;
  col += pal(r * 3.0 - t * 0.3) * shock(r) * 2.2;
`;

// 08 Nurture-style digital meadow fly-through with beat scanwaves, sun spectrum ring & horizon wave
const EO_MEADOW = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  float y0 = 0.03 + 0.015 * K;
  vec3 sky = mix(P1 * 0.18 + P0 * 0.16, P0 * 0.08, smoothstep(y0, y0 + 0.65, p.y));
  vec2 sp = vec2(0.0, y0 + 0.15);
  float rs = length(p - sp);
  float sunR = 0.095 * (1.0 + 0.12 * K + 0.07 * uBass);
  sky += P4 * 3.1 * smoothstep(sunR, sunR - 0.014, rs) + P3 * 0.55 / (1.0 + rs * rs * 28.0);
  float cl = smoothstep(0.55, 0.84, fbm(vec2(p.x * 2.0 + t * 0.04, p.y * 7.0))) * smoothstep(y0, y0 + 0.15, p.y) * (1.0 - smoothstep(0.3, 0.55, p.y));
  sky += mix(P3, P4, 0.4) * cl * 0.28;
  float dy = max(y0 - p.y, 0.002);
  float z = 1.0 / dy;
  float zz = z + t * (4.0 + 2.2 * E) + 0.35 * K;
  float xw = p.x * z;
  float wind = sin(zz * 0.75 + xw * 0.4 + t * 1.8);
  float beatSweep = pow(0.5 + 0.5 * sin(zz * 0.7 - t * max(uBpm, 60.0) / 60.0 * 3.14159), 5.0);
  float g1 = vnoise(vec2(xw * 10.0, zz * 2.0));
  float g2 = vnoise(vec2(xw * 28.0, zz * 5.0));
  vec3 gc = mix(P0 * 0.12, P1 * 0.62, g1 * 0.6 + g2 * 0.4) * (0.65 + 0.5 * wind);
  gc += P2 * beatSweep * (0.35 + 0.75 * uBass);
  gc += P4 * pow(g2, 5.5) * (0.75 + 0.8 * K) * max(wind, 0.0);
  float path = smoothstep(0.55, 0.35, abs(xw - 0.8 * sin(zz * 0.15)));
  gc = mix(gc, P0 * 0.15 + P3 * (0.28 + 0.35 * beatSweep) * (0.7 + 0.3 * g1), path * 0.75);
  vec2 fc = vec2(xw * 1.6, zz * 1.6);
  vec2 fid = floor(fc);
  vec2 fl = fract(fc) - 0.5;
  float fh = hash21(fid);
  float bloom = 1.0 + 0.25 * K + 1.2 * shock(length(vec2(p.x, dy * 2.0)));
  float rad = (0.17 + 0.05 * sin(t * 2.5 + fh * 20.0)) * bloom;
  float petal = 0.7 + 0.3 * cos(atan(fl.y, fl.x) * 5.0);
  float fm = step(0.78, fh) * smoothstep(rad * petal, rad * petal * 0.58, length(fl)) * (1.0 - path);
  gc += pal(fh * 7.0) * fm * 3.2 * bloom * (0.55 + E + 0.4 * uBass);
  float fog = smoothstep(0.0, 0.14, dy);
  vec3 ground = mix(P0 * 0.16 + P1 * 0.12, gc, fog);
  vec3 col = mix(sky, ground, step(p.y, y0));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p * (7.0 + 4.0 * fi) + vec2(t * 0.25 * (fi + 1.0), -t * (0.55 + 0.3 * E));
    vec2 id = floor(q);
    vec2 l = fract(q) - 0.5 - (hash22(id) - 0.5) * 0.5;
    float hh = hash21(id + fi * 9.0);
    col += P4 * step(0.78, hh) * exp(-length(l) * (14.0 + 6.0 * fi)) * (0.7 + 0.8 * K + 0.5 * sin(t * 2.5 + hh * 30.0)) * 1.3;
  }
  col += dropBurst(p, sp);
`;

// 09 Wind chimes in a rich dusk sky: bass-swinging glass bells, harmonic rings & dusk soundwave
const EO_CHIME = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  vec3 col = mix(P1 * 0.15 + P0 * 0.16, P0 * 0.06, smoothstep(-0.4, 0.6, p.y));
  col += P2 * 0.07 * fbm(p * 2.2 + t * 0.04);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 q = p * (4.0 + 2.0 * fi) + vec2(t * 0.06 * (fi + 1.0), t * 0.05);
    vec2 id = floor(q);
    vec2 l = fract(q) - 0.5;
    float hh = hash21(id + fi * 5.0);
    col += pal(hh * 4.0) * step(0.72, hh) * smoothstep(0.35, 0.05, length(l)) * (0.12 + 0.18 * K) * (0.6 + 0.4 * sin(t * 1.8 + hh * 30.0));
  }
  vec2 centerBell = vec2(0.0, 0.18);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float hx = (fi - 2.0) * 0.35;
    float L = 0.34 + 0.11 * hash11(fi * 2.1);
    vec2 pv = vec2(hx, 0.6);
    float ang = sin(t * (1.3 + 0.18 * fi) + fi * 1.9) * (0.12 + 0.16 * uBass) + K * 0.24 * sin(fi * 2.2 + t * 2.0) + D * 0.32 * sin(t * 6.0 + fi);
    vec2 lp = rot(ang) * (p - pv);
    vec2 c = vec2(0.0, -L);
    float dome = max(length(lp - c) - 0.076, c.y - lp.y);
    float skirt = sdb(lp - c - vec2(0.0, -0.02), vec2(0.08, 0.014));
    float bell = min(dome, skirt);
    float str = sdseg(lp, vec2(0.0), c + vec2(0.0, 0.07)) - 0.002;
    float clap = length(lp - c - vec2(0.0, -0.045)) - 0.015;
    vec2 tp = rot(ang * 0.75) * (lp - c - vec2(0.0, -0.16));
    float tan_ = sdb(tp, vec2(0.023, 0.092));
    col += P4 * exp(-max(str, 0.0) * 350.0) * 0.6;
    float bm = smoothstep(0.004, -0.004, bell);
    vec3 glass = mix(P1 * 0.18, P4 * 0.75, smoothstep(-0.06, 0.0, lp.y - c.y) * 0.45);
    col = mix(col, glass, bm * 0.88);
    col += P4 * exp(-abs(bell) * 105.0) * (1.5 + 1.5 * K + 0.8 * uMid + 1.5 * D);
    col += P3 * smoothstep(0.004, -0.004, clap) * (2.6 + 1.5 * K);
    float tm = smoothstep(0.004, -0.004, tan_);
    col = mix(col, pal(fi * 0.23 + t * 0.04) * (1.15 + 0.6 * K), tm * 0.85);
    vec2 bc = pv + rot(-ang) * c;
    if (i == 2) centerBell = bc;
    float rr = length(p - bc);
    float ph = fract(t * (0.65 + 0.25 * E) + fi * 0.2);
    col += pal(fi * 0.2) * exp(-pow((rr - ph * 0.55) * 30.0, 2.0)) * (1.0 - ph) * 0.75 * (K + 0.35 + 0.5 * uHigh);
    vec2 sd = p - bc;
    float spark = exp(-abs(sd.x) * 85.0) * exp(-abs(sd.y) * 4.0) + exp(-abs(sd.y) * 85.0) * exp(-abs(sd.x) * 4.0);
    col += P4 * spark * (0.25 + 0.65 * K * S);
  }
  col += dropBurst(p, centerBell);
  col += pal(length(p)) * shock(length(p - vec2(0.0, 0.1))) * 1.4;
`;

// ================================================================ DARK
// 01 Night touge drift: JDM widebody rear silhouette (GT wing, sloped glass, diffuser, cambered wheels, exhaust flames)
const DP_TOUGE_HELPER = `
vec3 drawJdmWidebody(vec3 bg, vec2 cp, float t, float k, float bass, float dImp, float sFlag) {
  vec2 sp = vec2(abs(cp.x), cp.y);
  // Sloped rear fastback cabin & widebody haunches
  float cabin = sdTrapezoid(cp - vec2(0.0, 0.052), 0.095, 0.068, 0.034);
  float glass = sdTrapezoid(cp - vec2(0.0, 0.056), 0.082, 0.058, 0.026);
  float body  = sdTrapezoid(cp - vec2(0.0, 0.004), 0.148, 0.132, 0.032);
  float fender = sdUnevenCapsule((sp - vec2(0.125, -0.012)) * rot(0.2), 0.034, 0.022, 0.038);
  float bumper = sdTrapezoid(cp - vec2(0.0, -0.034), 0.128, 0.146, 0.015);
  float chassis = smin(smin(cabin, body, 0.012), min(fender, bumper), 0.01);
  // Cambered wide rear wheels
  float wheel = sdParallelogram(sp - vec2(0.136, -0.046), 0.025, 0.026, -0.008);
  // GT wing (high-mount blade + swan-neck struts + angled endplates)
  float wingBlade = sdb(cp - vec2(0.0, 0.104 - 0.06 * cp.x * cp.x), vec2(0.155, 0.0055));
  float wingStrut = sdOrientedBox(sp, vec2(0.062, 0.045), vec2(0.072, 0.102), 0.0045);
  float wingPlate = sdParallelogram(sp - vec2(0.156, 0.098), 0.005, 0.018, 0.005);
  float wing = min(wingBlade, min(wingStrut, wingPlate));
  // Rear diffuser fins
  float diffBox = sdb(cp - vec2(0.0, -0.048), vec2(0.082, 0.012));
  float fin1 = sdOrientedBox(sp, vec2(0.025, -0.058), vec2(0.028, -0.038), 0.003);
  float fin2 = sdOrientedBox(sp, vec2(0.058, -0.058), vec2(0.064, -0.038), 0.003);
  float carFull = min(min(chassis, wheel), wing);
  vec3 col = bg;
  // Car body + glass reflection + 3-layer rim light
  col = mix(col, P0 * 0.008 + P2 * 0.035 * smoothstep(0.04, 0.09, cp.y), aaFill(carFull));
  col = mix(col, P0 * 0.015 + P3 * 0.12 * smoothstep(-0.04, 0.06, cp.x + cp.y), aaFill(glass));
  col = mix(col, P0 * 0.004, aaFill(diffBox));
  col += P3 * aaFill(min(fin1, fin2)) * 0.45;
  col += mix(P3, P4, 0.4) * exp(-abs(carFull) * 145.0) * (0.75 + 0.9 * k * sFlag + 0.5 * bass);
  col += P1 * exp(-max(carFull, 0.0) * 22.0) * (0.25 + 0.35 * bass);
  // Sharp angular LED taillights
  float tailBar = sdOrientedBox(sp, vec2(0.058, 0.012), vec2(0.128, 0.020), 0.006);
  float tailSub = sdOrientedBox(sp, vec2(0.066, 0.002), vec2(0.118, 0.007), 0.0035);
  float tDist = min(tailBar, tailSub);
  float tPulse = 1.3 + 1.4 * k * sFlag + 0.8 * bass + 1.4 * dImp;
  col += P1 * exp(-max(tDist, 0.0) * 65.0) * 2.2 * tPulse;
  col += P4 * aaFill(tDist) * 2.8 * tPulse;
  // Dual exhaust tips + kick-triggered plasma backfire flames
  vec2 exP = sp - vec2(0.092, -0.044);
  float exTip = length(exP) - 0.011;
  col = mix(col, P0 * 0.02, aaFill(exTip));
  float flamePower = clamp(k * 0.95 + bass * 0.55 + dImp * 0.9, 0.0, 1.5);
  float flLen = 0.018 + 0.042 * flamePower + 0.012 * sin(t * 48.0 + sp.x * 12.0);
  float flameD = sdVesica(vec2(exP.x, exP.y + flLen * 0.5), flLen * 0.72, flLen * 0.45);
  col += mix(P3, P4, 0.65) * exp(-max(flameD, 0.0) * 85.0) * flamePower * 2.4 * sFlag;
  return col;
}
`;
const DP_TOUGE = `
  p /= 1.0 + 0.09 * K + 0.07 * uBass;
  float y0 = 0.02;
  vec3 col = mix(P2 * 0.14, P0 * 0.02, smoothstep(y0, 0.7, p.y));
  float ridge = y0 + 0.07 * fbm(vec2(p.x * 3.0 + 5.0, 2.0)) + 0.1 * smoothstep(0.0, 1.2, abs(p.x));
  col = mix(col, P0 * 0.01, step(p.y, ridge));
  vec2 sg = p * 60.0;
  col += P4 * step(0.985, hash21(floor(sg))) * 0.8 * smoothstep(ridge, ridge + 0.3, p.y);
  float dy = max(y0 - p.y, 0.002);
  float z = 1.0 / dy;
  float bend = sin(t * 0.18) * 0.9 + sin(t * 0.07) * 0.5;
  float xw = p.x * z - bend * z * z * 0.012;
  float zz = z + t * (6.5 + 4.0 * D);
  float road = smoothstep(1.05, 0.96, abs(xw));
  vec3 rc = P0 * 0.03 + P2 * 0.05 * vnoise(vec2(xw * 6.0, zz * 0.5));
  rc += P4 * 0.38 * exp(-z * 0.024) * smoothstep(0.7, 0.0, abs(xw));
  float dash = step(abs(xw), 0.04) * step(fract(zz * 0.2), 0.5);
  rc += P4 * dash * (1.2 + 0.9 * K);
  float side = smoothstep(0.06, 0.02, abs(abs(xw) - 0.96));
  rc += P3 * side * (0.65 + 0.65 * uBass);
  float refl = smoothstep(0.1, 0.03, abs(abs(xw) - 1.18)) * step(fract(zz * 0.25), 0.12);
  float fogg = smoothstep(0.0, 0.1, dy);
  vec3 ground = mix(P2 * 0.1, mix(P0 * 0.01, rc, road) + P3 * refl * (2.6 + 1.6 * K), fogg);
  col = mix(col, ground, step(p.y, y0));
  // JDM widebody drift car with counter-steer yaw & suspension bounce on beat
  vec2 cp = (p - vec2(sin(t * 0.8) * 0.12, -0.17 + 0.016 * K)) * rot(sin(t * 0.8) * 0.06);
  // Tire drift smoke billowing behind rear fenders
  float sm = fbm(vec2(p.x * 5.0 - t * 0.8 * sign(sin(t * 0.8)), p.y * 8.0 - t * 0.6))
           * exp(-length((p - vec2(sin(t * 0.8) * 0.12, -0.22)) * vec2(1.0, 2.5)) * 4.8);
  col += (P1 * 0.65 + P3 * 0.25) * sm * (0.8 + 2.1 * uBass + 0.9 * K);
  col = drawJdmWidebody(col, cp, t, K, uBass, D, S);
  // Speed streaks from vanishing point on beat/drop
  float ang = atan(p.y - y0, abs(p.x) < 1e-5 ? 1e-5 : p.x);
  col += P4 * pow(max(hash11(floor(ang * 70.0)), 0.0), 10.0) * (D + 0.45 * K * S) * exp(-length(p - vec2(0.0, y0)) * 2.0) * 1.8;
`;

// 02 Blood moon eclipse + dark Torii silhouette over black water
const DP_BLOOD_MOON = `
  vec2 mc = vec2(0.0, 0.14);
  float mr = 0.27 * (1.0 + 0.03 * K + 0.1 * D);
  float horizon = -0.3;
  vec2 q = p;
  float refl = step(p.y, horizon);
  if (p.y < horizon) {
    q.y = 2.0 * horizon - p.y;
    q.x += sin(p.y * 70.0 + t * 1.5) * 0.012 * (1.0 + uBass) * smoothstep(horizon, horizon - 0.3, p.y);
  }
  vec3 col = P0 * 0.02 + P2 * 0.03 * fbm(q * 3.0 + t * 0.02);
  vec2 d = q - mc;
  float r = length(d);
  float moon = smoothstep(mr, mr - 0.006, r);
  float cr = fbm(d * 9.0 + 2.0);
  vec3 mcol = mix(P1 * 0.9, P3 * 1.8, smoothstep(0.3, 0.8, cr) * smoothstep(mr, 0.0, r) * 0.7 + 0.2 * (1.0 - r / mr));
  col += mcol * moon * (1.2 + 0.4 * K);
  // eclipse occluder (shifts slowly) + corona
  vec2 oc = mc + vec2(0.07 * sin(t * 0.07), 0.05 * cos(t * 0.05));
  float occ = smoothstep(mr * 0.97, mr * 0.97 - 0.006, length(q - oc));
  col = mix(col, P0 * 0.01, occ * moon);
  col += P3 * exp(-abs(r - mr) * 28.0) * 0.6 + P1 * exp(-max(r - mr, 0.0) * 6.0) * 0.4;
  col += P4 * exp(-abs(r - mr) * 120.0) * 0.8 * (1.0 - occ * 0.8);
  vec2 sg = q * 45.0;
  col += P4 * step(0.985, hash21(floor(sg))) * (1.0 - moon) * 0.8 * step(horizon, p.y);
  // torii
  vec2 tq = p - vec2(0.0, 0.0);
  float tp = 0.0;
  float piers = min(sdb(tq - vec2(-0.2, -0.12), vec2(0.022, 0.3)), sdb(tq - vec2(0.2, -0.12), vec2(0.022, 0.3)));
  float kasa = sdb(vec2(tq.x, tq.y - 0.3 - 0.045 * tq.x * tq.x * 6.0), vec2(0.36, 0.024));
  float shim = sdb(tq - vec2(0.0, 0.25), vec2(0.28, 0.014));
  float nuki = sdb(tq - vec2(0.0, 0.14), vec2(0.21, 0.014));
  float td = min(min(piers, kasa), min(shim, nuki));
  float tm = smoothstep(0.003, -0.003, td);
  float baseTorii = tm * step(horizon, p.y);
  col = mix(col, P0 * 0.003, baseTorii);
  col += P1 * exp(-abs(td) * 150.0) * 0.5 * (1.0 - baseTorii) * step(horizon, p.y) * (0.5 + moon);
  // water + fog
  float fogb = exp(-pow((p.y - (-0.2)) * 7.0, 2.0)) * fbm(vec2(p.x * 2.0 + t * 0.05, p.y * 6.0));
  col += P1 * fogb * 0.25;
  col = mix(col, col * vec3(0.55) + P1 * 0.015, refl * smoothstep(horizon, horizon - 0.02, p.y) * 0.0);
  col *= mix(1.0, 0.45, refl);
  col += P1 * exp(-abs(p.y - horizon) * 90.0) * 0.4;
  // embers
  vec2 eg = p * vec2(14.0, 9.0) + vec2(0.0, -t * 0.4);
  vec2 eid = floor(eg);
  float eh = hash21(eid);
  col += P3 * step(0.9, eh) * exp(-length(fract(eg) - 0.5 - (hash22(eid) - 0.5) * 0.5) * 22.0) * 1.5 * (0.3 + E);
  col += P3 * shock(length(p - mc)) * 2.0;
`;

// 03 Brutalist prism monolith portal in volumetric fog (no flat triangle!)
const DP_VHS_HELPER = `
vec3 brutalPortal(vec2 q, float t, float k, float bass, float dImp, float sFlag) {
  vec3 c = P0 * 0.025;
  // Distant volumetric fog & god-rays radiating from portal rift
  float r = length(q);
  float fog = vnoise(vec2(q.x * 2.6 + t * 0.14, q.y * 1.8 - t * 0.08));
  float ray = pow(max(0.5 + 0.5 * sin(atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x) * 8.0 + t * 0.3), 0.0), 3.0);
  c += mix(P1, P2, 0.45) * ray * exp(-r * 1.8) * (0.28 + 0.42 * bass + 0.3 * fog);
  // Perspective brutalist concrete floor & ceiling slabs
  float dFloor = max(q.y + 0.24, 0.0);
  c += P2 * 0.09 * exp(-dFloor * 6.0) * (0.4 + 0.6 * fog);
  // Layered brutalist flanking buttress monoliths
  vec2 sp = vec2(abs(q.x), q.y);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float xOff = 0.28 + fi * 0.19;
    float slant = 0.06 * (fi + 1.0);
    float slab = sdParallelogram(sp - vec2(xOff, -0.02), 0.065 - fi * 0.012, 0.46 - fi * 0.05, -slant);
    float mask = aaFill(slab);
    float rim = exp(-abs(slab) * 95.0) * smoothstep(0.0, 0.15, xOff - sp.x + 0.08);
    c = mix(c, P0 * (0.015 + 0.008 * fi) + P1 * 0.02 * fog, mask * 0.92);
    c += mix(P1, P3, fi * 0.35) * rim * (0.75 + 0.85 * k * sFlag) * (1.0 - fi * 0.2);
  }
  // Central levitating brutalist prism monolith & glowing vertical portal rift
  float bob = 0.018 * sin(t * 1.4) + 0.016 * k;
  vec2 mp = q - vec2(0.0, 0.02 + bob);
  float leftFacet  = sdTrapezoid(mp - vec2(-0.075, 0.0), 0.075, 0.042, 0.25);
  float rightFacet = sdTrapezoid(mp - vec2(0.075, 0.0), 0.075, 0.042, 0.25);
  float outerMono = sdTrapezoid(mp, 0.17, 0.11, 0.29);
  float portalSlit = sdOrientedBox(mp, vec2(0.0, -0.22), vec2(0.0, 0.22), 0.014 + 0.012 * bass + 0.018 * dImp);
  float monoD = max(outerMono, -portalSlit);
  float mMask = aaFill(monoD);
  vec3 stoneShade = P0 * 0.012 + P2 * 0.05 * smoothstep(-0.15, 0.15, mp.x);
  c = mix(c, stoneShade, mMask);
  // 3-layer rim light + blazing portal core
  c += P4 * exp(-max(portalSlit, 0.0) * 45.0) * (2.1 + 1.6 * k * sFlag + 1.2 * dImp);
  c += P3 * exp(-abs(outerMono) * 95.0) * (1.2 + 0.9 * k * sFlag);
  c += P1 * exp(-abs(min(leftFacet, rightFacet)) * 70.0) * 0.45;
  // Swirling low ground fog across base
  float lowFog = exp(-abs(q.y + 0.25) * 8.5) * (0.45 + 0.55 * fog);
  c += mix(P2, P3, 0.4) * lowFog * (0.45 + 0.75 * bass);
  return c;
}
`;
const DP_VHS = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float split = 0.002 + 0.009 * uHigh + 0.014 * D * S;
  vec3 cR = brutalPortal(p + vec2(split, 0.0), t, K, uBass, D, S);
  vec3 cG = brutalPortal(p, t, K, uBass, D, S);
  vec3 cB = brutalPortal(p - vec2(split, 0.0), t, K, uBass, D, S);
  vec3 col = vec3(cR.r, cG.g, cB.b);
  col *= 0.9 + 0.1 * sin(gl_FragCoord.y * 2.5);
  col += P4 * shock(length(p)) * 1.4 * S;
`;

// 04 Oni hologram
const DP_ONI_HELPER = `
float hornD(vec2 q, vec2 a, vec2 b) {
  vec2 pa = q - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(0.07, 0.004, h);
}
`;
const DP_ONI = `
  vec3 col = P0 * 0.02;
  vec2 gp = p;
  float ar = atan(gp.y, gp.x);
  float rr = length(gp);
  col += P2 * 0.1 * pow(0.5 + 0.5 * sin(ar * 24.0 + t * 0.3), 8.0) * smoothstep(0.2, 0.9, rr);
  col += P1 * exp(-abs(rr - 0.58 - 0.02 * K) * 50.0) * 0.4;
  col += P3 * exp(-abs(rr - 0.64) * 120.0) * 0.4 * step(0.3, fract(ar * 3.0 - t * 0.2));
  vec2 q = p * 1.45;
  q.x += step(0.985, hash11(floor(t * 6.0))) * 0.02;
  float face = (length(q / vec2(0.43, 0.5)) - 1.0) * 0.4;
  float horns = min(hornD(vec2(abs(q.x), q.y), vec2(0.2, 0.38), vec2(0.4, 0.8)), 1.0);
  float jaw = sdb(q - vec2(0.0, -0.3), vec2(0.26, 0.08));
  float mask = min(min(face, horns), jaw);
  float inside = smoothstep(0.004, -0.004, mask);
  float scan = 0.5 + 0.5 * sin(q.y * 140.0 - t * 5.0);
  float flick = 0.85 + 0.15 * sin(t * 2.5);
  col += P1 * (0.1 + 0.18 * scan) * inside * flick;
  col += P1 * exp(-abs(mask) * 55.0) * 2.0 * flick + P3 * exp(-abs(mask) * 12.0) * 0.25;
  // eyes, brows, mouth, fangs
  vec2 aq = vec2(abs(q.x), q.y);
  float eye = sdseg(aq, vec2(0.07, 0.07), vec2(0.22, 0.15)) - 0.022;
  float brow = sdseg(aq, vec2(0.04, 0.2), vec2(0.27, 0.3)) - 0.02;
  float mth = sdseg(q, vec2(-0.27, -0.2), vec2(0.27, -0.2)) - 0.008;
  float open = 0.05 + 0.1 * uBass;
  float fx = hornD(vec2(abs(q.x) - 0.12, -(q.y + 0.2) + 0.0), vec2(0.0, 0.0), vec2(0.0, 0.1 + open));
  float fang = (fx + 0.0) - 0.0;
  col += P4 * (exp(-max(eye, 0.0) * 60.0) * 3.0 + exp(-max(eye, 0.0) * 8.0) * 0.5) * (1.0 + 1.5 * D);
  col += P3 * exp(-abs(brow) * 80.0) * 2.0 + P3 * exp(-abs(mth) * 90.0) * 2.0;
  col += P4 * smoothstep(0.003, -0.003, fang) * 1.5 * step(-0.2, -(q.y)) ;
  // sweep + data glitch blocks (localized)
  float sw = exp(-pow((fract(t * 0.2) * 2.0 - 1.0 - q.y) * 14.0, 2.0));
  col += P4 * sw * inside * 1.2;
  vec2 bg = floor(p * vec2(16.0, 10.0));
  float gb = step(0.96 - 0.3 * D, hash21(bg + floor(t * 8.0))) * inside;
  col += P3 * gb * (0.8 + 2.0 * D);
  col += P4 * shock(length(q - vec2(0.0, 0.1))) * 1.6;
`;

// 05 Samurai in flowing haori & hakama wielding curved sdArc Katana under crimson moon
const DP_KATANA_HELPER = `
float sdLimbD5(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float samuraiD(vec2 sp, float t, float bass) {
  // Grounded pleated hakama + obi waist
  float hakamaL = sdTrapezoid(rot(-0.10) * (sp - vec2(-0.036, -0.13)), 0.056, 0.034, 0.135);
  float hakamaR = sdTrapezoid(rot(0.12) * (sp - vec2(0.038, -0.13)), 0.056, 0.034, 0.135);
  float obi     = sdb(sp - vec2(0.0, -0.012), vec2(0.052, 0.020));
  float hakama  = smin(smin(hakamaL, hakamaR, 0.024), obi, 0.018);
  // Tapered torso + sloped shoulders + billowing haori cloak
  float torso   = sdLimbD5(sp, vec2(0.0, -0.008), vec2(0.004, 0.104), 0.034, 0.046);
  float shld    = sdLimbD5(sp, vec2(-0.042, 0.096), vec2(0.044, 0.096), 0.017, 0.017);
  float cloak   = sdLimbD5(sp, vec2(-0.016, 0.095), vec2(-0.070 - 0.014 * bass, -0.042), 0.024, 0.054);
  float upper   = smin(smin(torso, shld, 0.014), cloak, 0.018);
  // Distinct tapered neck, anime head, topknot & curved windblown headband ribbon
  float neck    = sdLimbD5(sp, vec2(0.004, 0.104), vec2(0.008, 0.142), 0.015, 0.0125);
  float jaw     = sdLimbD5(sp, vec2(0.012, 0.142), vec2(0.010, 0.164), 0.016, 0.026);
  float head    = length(sp - vec2(0.009, 0.165)) - 0.029;
  float knot    = sdLimbD5(sp, vec2(-0.012, 0.184), vec2(-0.035, 0.210), 0.010, 0.005);
  vec2 rp = sp - vec2(-0.014, 0.172);
  float uR = clamp(-rp.x / 0.115, 0.0, 1.0);
  float ribY = rp.y - (-0.022 * uR + 0.014 * sin(uR * 5.2 - t * 5.5) * (0.7 + 0.5 * bass));
  float ribW = 0.006 * smoothstep(1.02, 0.65, uR) * smoothstep(-0.02, 0.06, uR);
  float ribbon = max(abs(ribY) - max(ribW, 0.001), max(rp.x - 0.005, -rp.x - 0.115));
  float headGrp = smin(neck, smin(smin(head, jaw, 0.008), knot, 0.008), 0.009);
  headGrp = smin(headGrp, ribbon, 0.006);
  // Bent two-segment sword arm gripping katana hilt + tsuba guard
  float armU    = sdLimbD5(sp, vec2(0.042, 0.096), vec2(0.076, 0.062), 0.015, 0.012);
  float armF    = sdLimbD5(sp, vec2(0.076, 0.062), vec2(0.116, 0.054), 0.012, 0.010);
  float arm     = smin(armU, armF, 0.009);
  float hilt    = sdLimbD5(sp, vec2(0.068, 0.030), vec2(0.128, 0.056), 0.0065, 0.0065);
  float tsuba   = sdLimbD5(sp, vec2(0.120, 0.068), vec2(0.134, 0.042), 0.0045, 0.0045);
  float grip    = smin(arm, min(hilt, tsuba), 0.005);
  float sam = smin(hakama, upper, 0.018);
  sam = smin(sam, headGrp, 0.011);
  return smin(sam, grip, 0.010);
}
`;
const DP_KATANA = `
  p /= 1.0 + 0.08 * K + 0.05 * uBass;
  vec3 col = P0 * 0.02;
  float smk = fbm(p * 2.6 + vec2(t * 0.07, 0.0));
  col += P2 * 0.07 * smk * (0.5 + E) + P1 * 0.04 * smoothstep(0.4, 1.0, E) * smk;
  // Giant crimson moon behind Samurai (calibrated for rich crimson contrast under bloom without 12-tap ring cloning)
  vec2 mp = vec2(0.10, 0.08);
  float md = length(p - mp);
  float moonR = 0.31 * (1.0 + 0.04 * K + 0.06 * D);
  float moonM = aaFill(md - moonR);
  float crater = 0.75 + 0.25 * fbm((p - mp) * 7.5 + 1.4);
  vec2 sp = p - vec2(-0.11, -0.10);
  float sam = samuraiD(sp, t, uBass);
  float samMask = aaFill(sam);
  float moonMargin = mix(0.62, 1.0, smoothstep(0.006, 0.055, sam));
  col += mix(P1 * 0.48, P3 * 0.62, crater) * moonM * moonMargin * (0.90 + 0.25 * K);
  col += P1 * exp(-max(md - moonR, 0.0) * 6.5) * (0.36 + 0.34 * uBass);
  col += P3 * exp(-max(md - moonR, 0.0) * 28.0) * smoothstep(-0.002, 0.004, md - moonR) * 0.35;
  // Beat-triggered solid crimson crescent katana slash arcs + shockwave (behind samurai silhouette)
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float id = bi - fk;
    float age = fk + uBeatPhase;
    float ang = (hash11(id * 1.7) - 0.5) * 2.1 + 0.35;
    vec2 qp = rot(ang) * (p - vec2(0.08, 0.0));
    float sArc = sdArc(qp, vec2(sin(1.05), cos(1.05)), 0.42 + 0.08 * fk, 0.007 * exp(-age * 1.2));
    float vis = exp(-age * 1.9);
    col += P4 * aaFill(sArc) * vis * 0.95 * S;
    col += P1 * exp(-max(sArc, 0.0) * 24.0) * vis * 0.75;
  }
  col += P3 * shock(length(p - mp)) * 0.95;
  // Solid opaque samurai core occludes moon, slash arcs & embers on d < 0
  col = mix(col, P0 * 0.006, samMask);
  // Strictly exterior crimson moonlight directional rim (d > 0 only, calibrated against bloom bleed)
  vec2 e = vec2(0.0025, 0.0);
  vec2 nSam = normalize(vec2(
    samuraiD(sp + e.xy, t, uBass) - samuraiD(sp - e.xy, t, uBass),
    samuraiD(sp + e.yx, t, uBass) - samuraiD(sp - e.yx, t, uBass)
  ) + 1e-5);
  vec2 moonDir = normalize(mp - p);
  float rimDir = pow(max(dot(nSam, moonDir), 0.0), 1.25);
  float rimMask = smoothstep(-0.0005, 0.0025, sam);
  float mistFade = smoothstep(-0.26, -0.05, sp.y);
  float groundMist = exp(-abs(p.y + 0.34) * 9.5) * (0.45 + 0.55 * smk);
  col += mix(P1, P4, rimDir * 0.65) * rimMask * exp(-max(sam, 0.0) * 140.0) * (0.18 + 0.82 * rimDir) * mistFade * (0.58 + 0.28 * K * S);
  col += P1 * groundMist * (0.35 + 0.45 * uBass);
  // Solid glowing katana blade extending strictly outside samurai hands/hilt (zero interior bleed)
  vec2 katCenter = sp - vec2(-0.077, 0.534);
  float bladeArc = sdArc(rot(-2.351) * katCenter, vec2(sin(0.42), cos(0.42)), 0.52, 0.0065);
  float outSam = 1.0 - samMask;
  col = mix(col, P4 * (1.25 + 0.45 * K * S), aaFill(bladeArc) * outSam);
  col += mix(P1, P4, 0.4) * exp(-max(bladeArc, 0.0) * 70.0) * smoothstep(-0.0005, 0.0025, bladeArc) * outSam * (0.65 + 0.45 * K * S);
`;

// 06 3D data-fragmentation arcade corridor
const DP_ARCADE = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  vec3 col = P0 * 0.02;
  vec2 q = vec2(p.x, p.y * 1.15);
  float cmp = smoothstep(0.3, 1.0, E);
  float W = 0.58 - 0.08 * cmp;
  float dx = abs(q.x) / W;
  float dyy = abs(q.y) / 0.39;
  float dd = max(dx, dyy);
  float z = 1.0 / max(dd, 0.02);
  bool sideWall = dx > dyy;
  float zz = z + t * (2.2 + 1.6 * cmp + 1.5 * D);
  float cid = floor(zz * 0.75);
  float cf = fract(zz * 0.75);
  float h = hash21(vec2(cid, step(0.0, q.x) + 3.0 * (sideWall ? 0.0 : 1.0)));
  float vv = sideWall ? q.y * z / 0.39 : q.x * z / W;
  float fog = exp(-z * 0.19);
  vec3 wall = P0 * 0.018 + P2 * 0.03 * vnoise(vec2(zz * 3.5, vv * 3.5));
  if (sideWall) {
    // 3D perspective arcade cabinet silhouettes along left & right walls
    vec2 cp = vec2(cf - 0.5, vv);
    float cabBody = sdTrapezoid(cp - vec2(0.0, -0.15), 0.36, 0.28, 0.42);
    float cabScr = sdParallelogram(cp - vec2(0.0, 0.14), 0.22, 0.16, -0.05);
    float tick = floor(t * (0.8 + h * 1.6));
    float alive = step(0.22, hash11(cid * 3.3 + 7.0));
    vec3 sc = pal(h * 3.2 + tick * 0.11);
    float scan = 0.55 + 0.45 * step(0.45, fract(vv * 10.0 + t * (0.7 + h)));
    wall = mix(wall, P0 * 0.012, aaFill(cabBody));
    wall += P1 * exp(-abs(cabBody) * 55.0) * 0.35;
    wall = mix(wall, sc * scan * (1.2 + 0.9 * K * S), aaFill(cabScr) * alive);
    wall += P4 * exp(-abs(cabScr) * 75.0) * alive * 0.65;
  } else {
    // Ceiling data conduits + reflective wet floor grid
    float lt = step(abs(vv), 0.22) * smoothstep(0.12, 0.22, cf) * smoothstep(0.88, 0.78, cf);
    float live = 0.45 + 0.55 * step(0.32, hash11(cid * 5.1)) * (0.7 + 0.3 * sin(t * 2.0 + h * 25.0));
    if (q.y > 0.0) wall += P4 * lt * live * (1.2 + 0.6 * K);
    else {
      float fGrid = exp(-abs(fract(vv * 3.0) - 0.5) * 28.0) + exp(-abs(cf - 0.5) * 22.0);
      wall += mix(P1, P3, 0.4) * fGrid * 0.22 * (1.0 + 0.8 * uBass);
    }
  }
  col = wall * fog;
  // Floating 3D data-fragmentation shards drifting down the corridor
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float fz = fract(t * 0.22 + fi * 0.166);
    float sc = mix(0.22, 1.55, fz * fz);
    float fh = hash11(fi * 7.3 + floor(t * 0.22 + fi * 0.166) * 11.1);
    vec2 fpos = vec2((fh - 0.5) * 0.72, (fract(fh * 5.3) - 0.5) * 0.42) * sc;
    vec2 fp = rot(t * 0.9 + fi) * (p - fpos);
    float frag = sdParallelogram(fp, 0.022 * sc, 0.012 * sc, 0.008 * sc);
    float vis = smoothstep(0.0, 0.2, fz) * smoothstep(1.0, 0.85, fz);
    col += pal(fh * 4.0 + t * 0.05) * (aaFill(frag) * 1.1 + exp(-abs(frag) * 120.0) * 0.6) * vis * (0.8 + 0.8 * K);
  }
  // Distant glowing holographic terminal monolith at corridor vanishing point
  float mono = sdTrapezoid(p - vec2(0.0, 0.01), 0.115 * (1.0 + 0.08 * K), 0.095, 0.085);
  col = mix(col, P0 * 0.015, aaFill(mono));
  vec2 pg = floor((p - vec2(0.0, 0.01)) * 56.0);
  vec3 monoData = pal(hash21(pg + floor(t * 2.5)) * 0.6 + t * 0.05) * (0.7 + 0.9 * step(0.65, hash21(pg * 1.3 + floor(t * 3.0))));
  col = mix(col, monoData * 1.5, aaFill(mono + 0.012));
  col += P4 * exp(-abs(mono) * 115.0) * (1.4 + 0.9 * K * S);
  col += P3 * shock(length(p)) * 1.3;
  // Stage visibility lift so dark_06 arcade corridor reads clearly on LED walls
  col = col * 1.85 + P1 * 0.09 * smoothstep(1.1, 0.1, length(p)) * (0.7 + 0.5 * uBass);
`;

// 07 Trench-coat figure holding Japanese wagasa umbrella in neon rain reflection
const DP_RAIN_HELPER = `
vec3 street(vec2 q, float t) {
  vec3 c = mix(P2 * 0.12, P0 * 0.02, smoothstep(-0.2, 0.7, q.y));
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 3.0 + fl * 2.2;
    float x = q.x * sc + fl * 7.0 + t * 0.02 * (fl + 1.0);
    float id = floor(x);
    float hh = hash11(id * 1.3 + fl * 17.0);
    float top = -0.25 + (0.25 + 0.3 * hh) * (1.0 - fl * 0.25);
    float inb = step(q.y, top) * step(abs(fract(x) - 0.5), 0.46);
    vec3 bc = P0 * (0.03 - fl * 0.006) + P2 * 0.03 * (1.0 - fl * 0.3);
    vec2 wg = vec2(fract(x) * 6.0, q.y * 18.0 * (1.0 + fl * 0.3));
    float win = step(0.6, hash21(floor(wg) + id * 3.0 + fl)) * step(fract(wg.x), 0.6) * step(fract(wg.y), 0.55);
    bc += P4 * win * 0.5 * (0.6 - fl * 0.12);
    float sx = abs(fract(x) - 0.3);
    float sign_ = step(0.45, hh) * step(sx, 0.045) * step(q.y, top - 0.05) * step(top - 0.4, q.y);
    float sh = 0.6 + 0.4 * sin(t * 1.2 + hh * 30.0);
    bc += pal(hh * 3.0 + fl * 0.3) * sign_ * 2.4 * sh * (1.0 + 0.6 * uBeatPulse);
    bc += pal(hh * 3.0 + fl * 0.3) * exp(-sx * 12.0) * step(0.45, hh) * 0.12 * step(q.y, top);
    c = mix(c, bc, inb);
  }
  return c;
}
float sdLimbD7(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float wagasaFigure(vec2 up, float t, float bass) {
  // Natural stepped legs & boots standing at origin up, feet near y = -0.09
  float thighL = sdLimbD7(up, vec2(-0.013, -0.008), vec2(-0.017, -0.048), 0.014, 0.011);
  float shinL  = sdLimbD7(up, vec2(-0.017, -0.048), vec2(-0.021, -0.088), 0.011, 0.0085);
  float bootL  = sdVesica(rot(0.16) * (up - vec2(-0.024, -0.091)), 0.015, 0.009);
  float thighR = sdLimbD7(up, vec2(0.013, -0.008), vec2(0.019, -0.048), 0.014, 0.011);
  float shinR  = sdLimbD7(up, vec2(0.019, -0.048), vec2(0.023, -0.088), 0.011, 0.0085);
  float bootR  = sdVesica(rot(-0.18) * (up - vec2(0.026, -0.091)), 0.015, 0.009);
  float legs   = min(smin(smin(thighL, shinL, 0.007), bootL, 0.005), smin(smin(thighR, shinR, 0.007), bootR, 0.005));
  // Flared trench coat + sloped shoulders
  float coat   = sdTrapezoid(up - vec2(0.0, 0.036), 0.045, 0.025, 0.064);
  float shld   = sdLimbD7(up, vec2(-0.028, 0.106), vec2(0.028, 0.106), 0.012, 0.012);
  float coatGrp = smin(coat, shld, 0.015);
  // Upturned collar + distinct neck + slightly tilted anime head
  float collar = sdTrapezoid(up - vec2(0.0, 0.118), 0.025, 0.019, 0.011);
  float neck   = sdLimbD7(up, vec2(0.0, 0.114), vec2(0.003, 0.140), 0.010, 0.0085);
  float head   = length(up - vec2(0.005, 0.156)) - 0.021;
  float hairBk = length(up - vec2(-0.004, 0.153)) - 0.017;
  float headGrp = smin(smin(collar, neck, 0.007), smin(head, hairBk, 0.008), 0.008);
  // Bent two-segment sleeve holding bamboo wagasa handle
  float armU   = sdLimbD7(up, vec2(0.026, 0.106), vec2(0.044, 0.092), 0.012, 0.010);
  float armF   = sdLimbD7(up, vec2(0.044, 0.092), vec2(0.055, 0.128), 0.010, 0.0085);
  float arm    = smin(armU, armF, 0.007);
  // Authentic solid sloped conical Japanese wagasa umbrella profile + slender bamboo shaft
  vec2 wp = rot(-0.14) * (up - vec2(0.048, 0.194));
  float shaft  = sdLimbD7(wp, vec2(0.0, -0.078), vec2(0.0, 0.056), 0.0032, 0.0030);
  float cone   = sdTrapezoid(wp - vec2(0.0, 0.030), 0.156, 0.010, 0.025);
  float finial = sdLimbD7(wp, vec2(0.0, 0.052), vec2(0.0, 0.072), 0.0055, 0.0018);
  float umb    = smin(min(cone, finial), shaft, 0.004);
  float fig = smin(legs, coatGrp, 0.014);
  fig = smin(fig, headGrp, 0.009);
  fig = smin(fig, arm, 0.008);
  return smin(fig, umb, 0.004);
}
`;
const DP_RAIN = `
  float hz = -0.18;
  vec2 q = p;
  float wet = step(p.y, hz);
  if (wet > 0.5) {
    q.y = 2.0 * hz - p.y;
    q.x += (vnoise(vec2(p.x * 20.0, p.y * 40.0 + t)) - 0.5) * 0.026 * (1.0 + 1.8 * uHigh + uBass);
  }
  vec3 col = street(q, t);
  // Raindrop ripples in wet puddle
  vec2 rg = vec2(p.x * 5.0, (p.y - hz) * 12.0);
  vec2 rid = floor(rg);
  float rh = hash21(rid);
  float rp = fract(t * 0.8 + rh * 5.0);
  float rd = length((fract(rg) - 0.5) * vec2(1.0, 0.5));
  // Trench-coat figure + wagasa umbrella (both upright & reflected in puddle)
  vec2 figCenter = vec2(-0.36, hz + 0.09);
  vec2 fq = q - figCenter;
  float figD = wagasaFigure(fq, t, uBass);
  float figM = aaFill(figD);
  vec3 figCol = mix(P0 * 0.006, P1 * 0.035, clamp((q.y - hz) * 2.5, 0.0, 1.0));
  col = mix(col, figCol, figM);
  // Strictly exterior wet neon directional rim-light (in both upright and puddle reflection)
  vec2 e = vec2(0.002, 0.0);
  vec2 nFig = normalize(vec2(
    wagasaFigure(fq + e.xy, t, uBass) - wagasaFigure(fq - e.xy, t, uBass),
    wagasaFigure(fq + e.yx, t, uBass) - wagasaFigure(fq - e.yx, t, uBass)
  ) + 1e-5);
  vec2 neonDir = normalize(vec2(0.55, 0.45));
  float rimDir = pow(max(dot(nFig, neonDir), 0.0), 1.25);
  float rimMask = smoothstep(-0.0005, 0.0025, figD);
  col += mix(P3, P4, rimDir) * rimMask * exp(-max(figD, 0.0) * 140.0) * (0.20 + 0.80 * rimDir) * (1.05 + 0.85 * K * S);
  col += P1 * rimMask * exp(-max(figD, 0.0) * 22.0) * (0.25 + 0.75 * rimDir) * (0.35 + 0.45 * uBass);
  if (wet > 0.5) {
    col = col * 0.58 + P1 * 0.015;
    col += P4 * step(0.5, rh) * exp(-pow((rd - rp * 0.5) * 18.0, 2.0)) * (1.0 - rp) * 0.55;
  }
  // Diagonal rain streaks
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 rq = rot(0.12) * p;
    vec2 g = vec2(rq.x * (62.0 + 38.0 * fi), rq.y * (3.0 + fi) + t * (5.2 + 3.0 * fi));
    float id = floor(g.x);
    float h = hash11(id + fi * 31.0);
    float y = fract(g.y + h * 10.0);
    float streak = step(0.6, h) * smoothstep(0.0, 0.05, y) * smoothstep(0.35, 0.0, y) * smoothstep(0.35, 0.5, 0.5 - abs(fract(g.x) - 0.5));
    col += P4 * streak * (0.28 + 0.2 * fi) * 0.85;
  }
  // Distant wet neon bokeh
  vec2 bg = p * 5.0 + vec2(t * 0.05, 0.0);
  vec2 bid = floor(bg);
  float bh = hash21(bid);
  col += pal(bh * 4.0) * step(0.82, bh) * smoothstep(0.28, 0.16, length(fract(bg) - 0.5)) * 0.16;
  col += P4 * shock(length(p)) * 1.5;
  // Wet street neon reflection lift so dark_07 never crushes to near-black
  col = col * 1.95 + mix(P1, P2, 0.4) * 0.10 * exp(-abs(p.y + 0.18) * 3.5) * (0.75 + 0.45 * uBass);
`;

// 08 Crimson spider lily (higanbana) with fireflies
const DP_LILY = `
  vec3 col = P0 * 0.02 + P1 * 0.04 * fbm(p * 3.0 + t * 0.03) * smoothstep(1.0, 0.0, length(p));
  float r = length(p);
  float a = atan(p.y, p.x) - t * 0.04;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float n = 12.0 + 5.0 * fk;
    float sec = 6.2831853 / n;
    float la = mod(a + fk * 0.37, sec) - sec * 0.5;
    float reach = 0.28 + 0.13 * fk + 0.06 * uBass + 0.08 * K + 0.2 * D;
    float cur = 0.38 * sec * sin((r - 0.06) * (9.0 - fk * 1.5) + fk * 1.7);
    float dl = abs(la - cur) * r;
    float inr = smoothstep(0.03, 0.08, r) * smoothstep(reach + 0.02, reach - 0.04, r);
    vec3 fc = mix(P1, P3, smoothstep(0.05, reach, r));
    col += fc * exp(-dl * (110.0 + 40.0 * fk)) * inr * 2.0;
    col += fc * exp(-dl * 25.0) * inr * 0.15;
    float tip = exp(-(pow((r - reach) * 55.0, 2.0) + pow(dl * 90.0, 2.0)));
    col += P4 * tip * 3.5;
  }
  col += P1 * exp(-r * 18.0) * 2.0 + P4 * exp(-r * 60.0) * 3.0;
  // petals-in-mist rings
  col += P3 * exp(-abs(r - 0.62 - 0.02 * K) * 120.0) * 0.12;
  // fireflies
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 g = p * (6.0 + 3.0 * fi) + vec2(sin(t * 0.3 + fi) * 0.5, -t * 0.25);
    vec2 id = floor(g);
    float h = hash21(id + fi * 7.0);
    vec2 l = fract(g) - 0.5 - (hash22(id) - 0.5) * 0.6;
    col += P4 * step(0.82, h) * exp(-length(l) * 24.0) * (0.5 + 0.5 * sin(t * 1.3 + h * 40.0)) * 1.5;
  }
  col += P3 * shock(r) * 2.0;
`;

// 09 Domain-warped crimson sumi-e ink explosion
const DP_SUMI = `
  vec2 q = p * 1.4;
  float r = length(q);
  float w0 = fbm(q * 1.5 + t * 0.08);
  vec2 w2 = vec2(w0, fbm(q * 1.8 + w0 * 2.4 + vec2(1.7, 9.2) - t * 0.05));
  float f = fbm(q * 1.2 + 3.2 * w2);
  float R = 0.32 + 0.12 * K + 0.7 * D + 0.1 * E;
  float dens = f + (R - r) * 1.4;
  float ink = smoothstep(0.38, 0.62, dens);
  vec3 col = P0 * 0.015;
  col = mix(col, P1 * (0.5 + 1.6 * f), ink);
  float f2 = fbm(q * 3.5 + w2 * 2.0);
  float vein = smoothstep(0.03, 0.0, abs(f2 - 0.5) - 0.015);
  col *= 1.0 - vein * 0.9 * ink;
  float edge = exp(-abs(dens - 0.5) * 22.0);
  col += P3 * edge * 1.4 + P4 * edge * edge * 0.9;
  col += P4 * exp(-r * 14.0) * (0.5 + 1.5 * D);
  // splatter droplets outside the burst
  vec2 sg = q * 9.0;
  vec2 sid = floor(sg);
  float sh = hash21(sid);
  vec2 sl = fract(sg) - 0.5 - (hash22(sid) - 0.5) * 0.5;
  float drop = step(0.86, sh) * smoothstep(0.16, 0.08, length(sl)) * smoothstep(R * 0.8, R + 0.3, r) * smoothstep(R + 1.0, R + 0.2, r);
  col += P1 * 1.5 * drop;
  col += P3 * shock(r) * 1.0;
`;

// ================================================================ RETRO
// 01 City pop sunset: striped sun, neon grid, palm silhouettes
const RC_GRID = `
  float y0 = 0.02;
  vec3 col = mix(P3 * 0.7, P2 * 0.4, smoothstep(y0, 0.35, p.y));
  col = mix(col, P0 * 0.08, smoothstep(0.25, 0.8, p.y));
  vec2 sc = p - vec2(0.0, 0.2);
  float rs = length(sc);
  float R = 0.27 * (1.0 + 0.04 * K);
  float stripes = step(0.5, fract((sc.y + 0.3) * 18.0 + 0.0)) ;
  float cutF = smoothstep(0.1, -0.2, sc.y);
  float sun = smoothstep(R, R - 0.006, rs) * mix(1.0, stripes, cutF * 0.95);
  vec3 sunC = mix(P3, P4, smoothstep(-0.2, 0.25, sc.y)) * 2.6;
  col += P3 * 0.5 / (1.0 + rs * rs * 18.0);
  col = mix(col, sunC, sun);
  // skyline silhouette
  float x = p.x * 14.0;
  float bh = 0.015 + 0.07 * hash11(floor(x) * 1.7) * smoothstep(0.0, 1.0, abs(p.x) * 1.2);
  float bld = step(p.y, y0 + bh) * step(y0, p.y);
  col = mix(col, P0 * 0.02, bld);
  col += P4 * 0.8 * bld * step(0.82, hash21(floor(vec2(x * 4.0, (p.y - y0) * 120.0)))) * 0.6;
  // ground grid
  float dy = max(y0 - p.y, 0.002);
  float z = 1.0 / dy;
  vec2 gp = vec2(p.x * z * 0.9, z * 0.7 + t * (1.4 + 3.0 * D));
  vec2 fw = fwidth(gp);
  vec2 gq = abs(fract(gp - 0.5) - 0.5) / max(fw, vec2(0.0001));
  float line = 1.0 - min(min(gq.x, gq.y), 1.0);
  float fogg = smoothstep(0.0, 0.12, dy);
  vec3 ground = P0 * 0.02 + P1 * 0.04 * fogg;
  ground += mix(P1, P2, 0.4) * line * fogg * (1.6 + 1.6 * K);
  ground += P3 * exp(-dy * 18.0) * 0.5;
  float ringG = shock(length(vec2(p.x, dy * 2.2)));
  ground += P4 * line * ringG * 2.5;
  col = mix(col, ground, step(p.y, y0));
  // palms
  for (int i = 0; i < 2; i++) {
    float sgn = i == 0 ? -1.0 : 1.0;
    vec2 pp = p - vec2(sgn * 0.62, y0);
    float lean = sgn * 0.08;
    float trunk = sdseg(pp, vec2(0.0), vec2(lean, 0.38)) - 0.012;
    vec2 cr = pp - vec2(lean, 0.38);
    float ca = atan(cr.y, cr.x);
    float fr = length(cr) - 0.16 * pow(abs(cos(ca * 3.0 + sin(t) * 0.1)), 0.7) * (1.0 + 0.1 * K);
    float pm = smoothstep(0.003, -0.003, min(trunk, max(fr, cr.y * -1.0 - 0.1 + 0.0 * ca)));
    col = mix(col, P0 * 0.01, pm);
  }
  col += P4 * shock(rs) * 1.5;
`;

// 02 Chrome vaporwave spheres on a checker floor, iridescent reflections
const RC_PALM_HELPER = `
vec3 envc(vec3 r) {
  float y = r.y;
  vec3 sky = mix(P3 * 0.8, P1 * 0.12, smoothstep(0.0, 0.5, y));
  sky = mix(sky, P0 * 0.04, smoothstep(0.4, 1.0, y));
  sky += P2 * exp(-abs(y) * 14.0) * 1.0;
  vec3 sd = normalize(vec3(0.0, 0.14, 1.0));
  float ds = max(dot(r, sd), 0.0);
  float bands = mix(1.0, step(0.5, fract(r.y * 40.0)), smoothstep(0.14, 0.0, r.y) * 0.7);
  sky += P4 * (pow(ds, 400.0) * 9.0 * bands + pow(ds, 14.0) * 0.5);
  if (y < -0.001) {
    vec2 g = r.xz / (-y);
    g.y += uTime * 1.5;
    vec2 c = floor(g * 0.7);
    float ch = mod(c.x + c.y, 2.0);
    vec3 fl = mix(P0 * 0.03, P1 * 0.4, ch);
    vec2 ln = abs(fract(g * 0.7) - 0.5);
    fl += P2 * smoothstep(0.46, 0.5, max(ln.x, ln.y)) * 0.8;
    return mix(fl, P2 * 0.8, smoothstep(-0.25, 0.0, y));
  }
  return sky;
}
vec3 sphC(int i) {
  float f = float(i);
  float a = uTime * 0.25 + f * 2.094;
  return vec3(sin(a) * 1.8, 0.8 + 0.14 * sin(uTime * 0.9 + f * 2.0) + 0.14 * uBeatPulse, 3.0 + cos(a) * 1.0);
}
vec4 spheres(vec3 ro, vec3 rd) {
  float best = 1e9;
  int bi_ = -1;
  for (int i = 0; i < 3; i++) {
    vec3 c = sphC(i);
    float r = 0.78 + 0.1 * float(i == 1) + 0.12 * uDropImpulse;
    vec3 oc = ro - c;
    float b = dot(oc, rd);
    float cc = dot(oc, oc) - r * r;
    float h = b * b - cc;
    if (h > 0.0) {
      float tt = -b - sqrt(h);
      if (tt > 0.0 && tt < best) { best = tt; bi_ = i; }
    }
  }
  if (bi_ < 0) return vec4(0.0);
  vec3 c = sphC(bi_);
  vec3 n = normalize(ro + rd * best - c);
  vec3 rf = reflect(rd, n);
  float fr = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
  vec3 ir = mix(vec3(1.0), pal(dot(n, rd) * 1.3 + n.y * 0.6 + uTime * 0.05 + float(bi_) * 0.3) * 1.8, 0.6);
  vec3 col = envc(rf) * ir + pal(n.y + float(bi_) * 0.3) * fr * 1.2;
  return vec4(col, 1.0);
}
`;
const RC_PALM = `
  vec3 ro = vec3(0.0, 1.0, -2.0);
  vec3 rd = normalize(vec3(p, 1.7));
  vec4 sp = spheres(ro, rd);
  vec3 col = envc(rd);
  if (rd.y < -0.001) {
    float tf = -ro.y / rd.y;
    vec3 hp = ro + rd * tf;
    float sh = 1.0;
    for (int i = 0; i < 3; i++) {
      vec3 c = sphC(i);
      sh *= smoothstep(0.2, 1.3, length(hp.xz - c.xz) / 0.8);
    }
    col *= mix(0.3, 1.0, sh);
    vec3 rdr = vec3(rd.x, -rd.y, rd.z);
    vec4 rs = spheres(hp, rdr);
    col = mix(col, rs.rgb * 0.7, rs.a * 0.7 * exp(-tf * 0.08));
  }
  col = mix(col, sp.rgb, sp.a);
  col += pal(length(p) * 2.0) * shock(length(p)) * 1.6;
`;

// 03 Outrun Tokyo highway fly-through + JDM widebody supercar hero
const RC_CITY = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float y0 = 0.0;
  vec3 col = mix(P2 * 0.55, P1 * 0.12, smoothstep(0.0, 0.5, p.y));
  col = mix(col, P0 * 0.05, smoothstep(0.35, 0.9, p.y));
  col += P3 * exp(-abs(p.y) * 7.0) * 0.48;
  vec2 sp = p - vec2(0.12, 0.11);
  float rs = length(sp);
  float R = 0.2 * (1.0 + 0.03 * K);
  float sstripe = mix(1.0, step(0.5, fract((sp.y + 0.3) * 16.0)), smoothstep(0.1, -0.15, sp.y) * 0.9);
  col = mix(col, mix(P3, P4, smoothstep(-0.2, 0.2, sp.y)) * 2.3, smoothstep(R, R - 0.006, rs) * sstripe);
  col += P3 * 0.38 / (1.0 + rs * rs * 20.0);
  float sway = sin(t * 0.3) * 0.03;
  for (int L = 0; L < 4; L++) {
    float fl = float(L);
    float sc = 4.0 + fl * 2.6;
    float x = (p.x + sway * (fl + 1.0) * 0.3) * sc + fl * 11.0;
    float id = floor(x);
    float hh = hash11(id * 1.7 + fl * 5.0);
    float hgt = (0.05 + 0.2 * hh) * (1.0 - fl * 0.18) + 0.03 * K * hh;
    float inb = step(0.0, p.y) * step(p.y, hgt) * step(abs(fract(x) - 0.5), 0.45);
    vec3 bc = mix(P0 * 0.01, P2 * 0.06, fl * 0.3);
    vec2 wg = vec2(fract(x) * 7.0, p.y * (20.0 + fl * 6.0));
    float win = step(0.55, hash21(floor(wg) + id * 2.0 + fl * 3.0)) * step(fract(wg.x), 0.6) * step(fract(wg.y), 0.5);
    bc += mix(P4, pal(hh * 3.0), 0.4) * win * (0.8 - fl * 0.12);
    float neon = step(0.8, hh) * step(abs(p.y - hgt * 0.7), 0.012);
    bc += pal(hh * 4.0) * neon * 2.0;
    col = mix(col, bc, inb);
  }
  // Tokyo tower
  float ty = p.y;
  float s = clamp(ty / 0.55, 0.0, 1.0);
  float w = mix(0.08, 0.004, pow(max(s, 0.0), 0.8));
  vec2 tq = vec2(p.x + 0.38, ty);
  float tin = step(0.0, ty) * step(ty, 0.55) * step(abs(tq.x), w);
  float lat = abs(fract(ty * 22.0 + tq.x * 22.0 * sign(tq.x)) - 0.5);
  vec3 tcol = P0 * 0.01 + P1 * 0.5 * smoothstep(0.1, 0.0, lat) + P3 * 1.0 * smoothstep(0.012, 0.0, abs(abs(tq.x) - w));
  col = mix(col, tcol, tin);
  float beacon = exp(-length(vec2(tq.x, ty - 0.56)) * 70.0) * (0.6 + 0.4 * K) + exp(-length(vec2(tq.x, ty - 0.56)) * 15.0) * 0.2;
  col += P1 * 3.8 * beacon;
  // Highway deck
  float dy = max(-p.y, 0.002);
  float z = 1.0 / dy;
  float zz = z + t * (7.5 + 3.0 * E);
  float xw = p.x * z;
  float road = smoothstep(2.2, 2.1, abs(xw));
  vec3 rc = P0 * 0.02 + P2 * 0.04 * vnoise(vec2(xw * 6.0, zz * 0.4));
  float lane = step(abs(abs(xw) - 0.75), 0.05) * step(fract(zz * 0.25), 0.5);
  rc += P4 * lane * 1.4;
  rc += mix(P1, P3, 0.5) * smoothstep(0.1, 0.03, abs(abs(xw) - 2.1)) * 2.0;
  float fogg = smoothstep(0.0, 0.08, dy);
  vec3 ground = mix(P3 * 0.28, rc * road + P0 * 0.01 * (1.0 - road), fogg);
  ground += P1 * exp(-dy * 30.0) * 0.3;
  col = mix(col, ground, step(p.y, 0.0));
  // Hero JDM widebody supercar cruising center-right lane
  vec2 carP = (p - vec2(0.06 * sin(t * 0.7), -0.22 + 0.012 * K)) * 0.92;
  col = drawJdmWidebody(col, carP, t, K, uBass, D, S);
  col += P4 * shock(rs) * 1.4;
`;

// 04 Retro anime film sky: high-contrast twilight cel cumulonimbus, sun spectrum ring & oscilloscope wave
const RC_GRAIN_SKY = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  vec2 pj = p + (hash22(vec2(floor(t * 12.0), 3.0)) - 0.5) * 0.004;
  vec3 col = mix(P1 * 0.2 + P0 * 0.16, P0 * 0.07, smoothstep(-0.4, 0.7, pj.y));
  vec2 sp = vec2(0.42, 0.26);
  float rs = length(pj - sp);
  float sunR = 0.062 * (1.0 + 0.14 * K + 0.08 * uBass);
  col += P4 * 3.0 * step(rs, sunR);
  col += P3 * step(rs, sunR * 1.9) * 0.38 + P2 * step(rs, sunR * 3.1) * 0.16;
  col += beatRing(pj, sp, 0.115);
  vec2 q = pj * 2.4;
  float mound = exp(-pow((q.x + 0.22) * 0.9, 2.0)) * smoothstep(-1.1, -0.1, q.y) * (1.0 - smoothstep(0.4, 1.2, q.y)) * 1.25;
  float d = fbm(q * 1.5 + vec2(t * 0.03, -t * 0.02)) * 0.65 + mound * (0.68 + 0.08 * K + 0.05 * uBass) - 0.2;
  vec2 sdir = normalize(sp - pj);
  float dl = fbm((q + sdir * 0.2) * 1.5 + vec2(t * 0.03, -t * 0.02)) * 0.65 + mound * 0.68 - 0.2;
  float m = step(0.52, d);
  float l = clamp((d - dl) * 7.2 + 0.46, 0.0, 1.0);
  float band = floor(l * 3.0 + 0.35) / 3.0;
  vec3 cc = P0 * 0.12 + P1 * 0.12;
  cc = mix(cc, P2 * 0.42 + P3 * 0.2, step(0.32, band));
  cc = mix(cc, P4 * (1.35 + 0.55 * K), step(0.68, band));
  col = mix(col, cc, m);
  float edge = smoothstep(0.016, 0.0, abs(d - 0.52));
  col = mix(col, P0 * 0.02, edge * 0.85);
  col += P3 * smoothstep(0.028, 0.0, abs(d - 0.52)) * step(0.5, l) * (0.55 + 0.9 * K);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 bp = pj - vec2(-0.5 + fract(t * 0.045 + fi * 0.3) * 1.2, 0.3 + fi * 0.03);
    float fl = sin(t * 5.0 + fi * 2.0) * 0.014;
    float bd = min(sdseg(bp, vec2(-0.02, fl), vec2(0.0, 0.0)), sdseg(bp, vec2(0.0, 0.0), vec2(0.02, fl))) - 0.002;
    col = mix(col, P4 * 0.9, smoothstep(0.002, -0.002, bd));
  }
  col += musicWave(pj, -0.25, 0.08);
  col += dropBurst(pj, sp);
  float leak = exp(-uv.x * 4.5) * (0.28 + 0.22 * sin(t * 0.5) + 0.2 * uBass);
  col += mix(P3, P1, 0.5) * leak * 0.45;
  float gr = hash21(gl_FragCoord.xy + floor(t * 24.0) * 7.3) - 0.5;
  col *= 1.0 + gr * 0.18;
  float scr = step(0.997, hash11(floor(uv.x * 60.0) + floor(t * 6.0))) * step(0.3, hash11(floor(t * 6.0) + 2.0));
  col += P4 * scr * 0.3;
  col += P4 * shock(rs) * 1.4;
`;

// 05 Neon roller rink: mirror ball with sweeping light spots, disco-tile floor
const RC_RINK = `
  vec3 col = P0 * 0.03;
  vec2 bc = vec2(0.0, 0.3);
  vec2 bp = p - bc;
  float br = 0.17 * (1.0 + 0.05 * K + 0.1 * D);
  float bl = length(bp);
  // back wall neon strips
  col += pal(p.x * 0.8 + t * 0.05) * pow(0.5 + 0.5 * sin(p.x * 10.0 + p.y * 3.0 + t), 6.0) * 0.08 * smoothstep(0.0, 0.3, p.y);
  // floor
  float dy = max(-p.y + 0.0, 0.002);
  float z = 1.0 / dy;
  vec2 gp = vec2(p.x * z * 1.1, z * 0.9 + t * 0.8);
  vec2 cid = floor(gp);
  vec2 cl = fract(gp);
  float ch = hash21(cid);
  float cyc = 0.5 + 0.5 * sin(t * 1.5 + ch * 20.0 + length(cid) * 0.5);
  vec3 tile = pal(ch + t * 0.04) * cyc * 0.4 * (0.5 + E);
  float seam = smoothstep(0.04, 0.0, min(min(cl.x, 1.0 - cl.x), min(cl.y, 1.0 - cl.y)));
  vec3 floorC = (tile + P4 * seam * 0.3) * smoothstep(0.0, 0.1, dy) * exp(-dy * 0.0);
  floorC *= 0.7 + 0.8 * exp(-length(vec2(p.x, p.y + 0.4)) * 1.5);
  col += floorC * step(p.y, -0.01);
  // rotating light spots
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float ring = mod(fi, 3.0);
    float aa = fi * 0.7854 * 0.8 + t * (0.25 + 0.05 * ring) * (mod(fi, 2.0) < 1.0 ? 1.0 : -1.0);
    float rad = 0.25 + ring * 0.2 + 0.1 * sin(t * 0.5 + fi);
    vec2 sp = bc + vec2(cos(aa) * rad * 1.8, sin(aa) * rad * 1.0 - 0.1 * ring);
    float sz = 0.02 + 0.012 * ring;
    float d = length(p - sp);
    col += pal(fi * 0.11 + t * 0.03) * exp(-d / sz) * 0.35 * (0.6 + 0.8 * K);
  }
  // mirror ball
  if (bl < br) {
    float zc = sqrt(max(br * br - bl * bl, 0.0)) / br;
    vec3 n = normalize(vec3(bp / br, zc));
    vec2 fa = vec2(atan(n.x, n.z), asin(clamp(n.y, -1.0, 1.0)));
    vec2 fid = floor(fa * vec2(9.0, 9.0));
    float fh = hash21(fid);
    float spark = pow(fh, 5.0);
    vec3 bcol = P0 * 0.02 + mix(P2, P4, fh) * 0.25 * (0.4 + 0.6 * fh);
    bcol += pal(fh * 3.0 + t * 0.2) * spark * (4.0 + 3.0 * K);
    float grid = smoothstep(0.05, 0.0, min(fract(fa.x * 9.0 / 1.0), 1.0 - fract(fa.x * 9.0))) ;
    col = bcol * (1.0 - 0.3 * grid);
    col += P4 * pow(max(n.y * 0.5 + n.x * 0.3, 0.0), 6.0) * 0.4;
  } else {
    col += P4 * exp(-(bl - br) * 12.0) * 0.4;
  }
  col += P4 * smoothstep(0.01, 0.0, abs(p.x)) * step(bc.y + br, p.y) * 0.5;
  col += pal(bl * 2.0) * shock(bl) * 1.5;
`;

// 06 Precision mechanical cassette tape: brushed metal, translucent window, toothed reels, tick ruler
const RC_CASSETTE = `
  p /= 1.0 + 0.06 * K + 0.05 * uBass;
  vec3 col = P0 * 0.035;
  // Subtle deck EQ backlight behind cassette housing
  float bx = floor((p.x + 0.9) * 18.0);
  float bh = mix(mix(uBass, uMid, smoothstep(0.0, 18.0, bx)), uHigh, smoothstep(10.0, 32.0, bx));
  bh = 0.08 + 0.58 * bh * (0.65 + 0.35 * hash11(bx + floor(t * 6.0))) + 0.18 * K;
  float inx = step(abs(fract((p.x + 0.9) * 18.0) - 0.5), 0.36);
  float bar = inx * step(p.y + 0.42, bh) * step(-0.42, p.y);
  col += pal(bx * 0.04 + 0.1) * bar * 0.42;
  vec2 q = p / (1.0 + 0.035 * K);
  vec2 sq = vec2(abs(q.x), q.y);
  // Outer brushed-metal cassette housing with bottom trapezoid tape bridge
  float shell = sdb(q, vec2(0.54, 0.34)) - 0.025;
  float bridge = sdTrapezoid(q - vec2(0.0, -0.31), 0.38, 0.32, 0.068);
  float brush = 0.88 + 0.12 * vnoise(vec2(q.x * 8.0, q.y * 210.0));
  float bodyM = aaFill(shell);
  vec3 metalCol = (P0 * 0.055 + P2 * 0.06 * smoothstep(-0.34, 0.34, q.y)) * brush;
  col = mix(col, metalCol, bodyM);
  col = mix(col, P0 * 0.03 + P2 * 0.04, aaFill(bridge));
  col += P4 * exp(-abs(shell) * 115.0) * (0.85 + 0.65 * K);
  col += P1 * exp(-max(shell, 0.0) * 18.0) * (0.28 + 0.35 * uBass);
  // Corner precision Phillips screws + guide pin holes on bridge
  float screw = length(vec2(abs(q.x) - 0.48, abs(q.y) - 0.285)) - 0.015;
  float guide = length(vec2(abs(q.x) - 0.22, q.y + 0.315)) - 0.014;
  col = mix(col, P4 * 0.45, aaFill(screw));
  col = mix(col, P0 * 0.01, aaFill(guide));
  // Label recess & brushed anodized header stripes
  float lab = sdb(q - vec2(0.0, 0.145), vec2(0.43, 0.125)) - 0.012;
  float labM = aaFill(lab);
  vec3 labCol = mix(P1 * 0.14 + P0 * 0.05, P3 * 0.26, smoothstep(0.02, 0.27, q.y));
  col = mix(col, labCol, labM);
  col += P4 * exp(-abs(lab) * 145.0) * 0.65;
  float stripeA = sdb(q - vec2(0.0, 0.22), vec2(0.41, 0.012));
  float stripeB = sdb(q - vec2(0.0, 0.185), vec2(0.41, 0.008));
  col = mix(col, P3 * 1.1, aaFill(stripeA));
  col = mix(col, P4 * 0.9, aaFill(stripeB));
  // Smoked translucent tape inspection window
  float win = sdb(q - vec2(0.0, -0.04), vec2(0.35, 0.098)) - 0.014;
  float winM = aaFill(win);
  col = mix(col, P0 * 0.014 + P2 * 0.025 * smoothstep(-0.14, 0.06, q.y), winM);
  col += P4 * exp(-abs(win) * 155.0) * 0.85;
  // Precision millimeter tick ruler across center window
  float tickX = fract((q.x + 0.11) * 45.0) - 0.5;
  float tickIn = step(abs(q.x), 0.105) * step(abs(q.y + 0.04), 0.024);
  float tickLine = exp(-abs(tickX) * 28.0) * tickIn;
  col += P4 * (tickLine * 0.75 + exp(-abs(q.y + 0.04) * 160.0) * step(abs(q.x), 0.105) * 0.5);
  // Dual precision mechanical reels + wound tape spools
  float spin = t * (2.1 + 2.5 * E + 4.8 * D) + K * 0.35;
  for (int i = 0; i < 2; i++) {
    float sgn = i == 0 ? -1.0 : 1.0;
    vec2 rCenter = vec2(sgn * 0.20, -0.04);
    vec2 rc = q - rCenter;
    float rl = length(rc);
    float wound = 0.072 + 0.024 * sgn * sin(t * 0.09) + 0.008 * uBass;
    // Wound magnetic tape pack with concentric sheen
    float tapePack = aaFill(rl - wound) * (1.0 - aaFill(rl - 0.048));
    float groove = 0.7 + 0.3 * sin(rl * 340.0);
    col = mix(col, (P2 * 0.22 + P1 * 0.14) * groove, tapePack * winM);
    col += P1 * exp(-abs(rl - wound) * 150.0) * (0.8 + 0.7 * K);
    // 6-tooth mechanical hub gear inside reel
    float a = atan(rc.y, abs(rc.x) < 1e-5 ? 1e-5 : rc.x) + spin;
    float teeth = smoothstep(0.28, 0.08, abs(fract(a * 6.0 / 6.2831853) - 0.5)) * step(0.024, rl) * step(rl, 0.036);
    float spokes = smoothstep(0.22, 0.05, abs(fract(a * 3.0 / 6.2831853) - 0.5)) * step(0.036, rl) * step(rl, 0.048);
    col = mix(col, P4 * 0.9, aaFill(abs(rl - 0.048) - 0.004));
    col += P4 * (teeth * 1.8 + spokes * 1.4);
    col = mix(col, P0 * 0.008, aaFill(rl - 0.024));
    col += beatRing(q, rCenter, 0.088) * 0.55;
  }
  // Translucent window glass glare reflection
  float glare = exp(-abs((q.x + q.y * 0.6) - 0.06) * 28.0) * winM;
  col += P4 * glare * 0.16;
  // Moving magnetic tape tension ribbon at bottom bridge
  float tWave = (sin(q.x * 26.0 - t * 9.0) * uBass + sin(q.x * 58.0 + t * 13.0) * uMid * 0.6) * 0.015;
  float tape = abs(q.y - (-0.285 + tWave));
  col += P4 * (0.0012 / (tape + 0.0014)) * step(abs(q.x), 0.24) * (0.9 + 0.8 * K);
  col += dropBurst(q, vec2(0.0, -0.04));
  col += P4 * shock(length(q)) * 1.3;
`;

// 07 Layered 3D Memphis geometry with depth shadows & perspective grid
const RC_MEMPHIS_HELPER = `
float shpM(vec2 l, float h) {
  float k = floor(h * 6.0);
  if (k < 1.0) return length(l) - 0.24;
  if (k < 2.0) return sdParallelogram(l, 0.22, 0.12, 0.09);
  if (k < 3.0) return sdArc(l, vec2(sin(1.2), cos(1.2)), 0.21, 0.055);
  if (k < 4.0) return min(sdb(l, vec2(0.28, 0.065)), sdb(l, vec2(0.065, 0.28)));
  if (k < 5.0) return abs(length(l) - 0.20) - 0.055;
  return sdTrapezoid(l, 0.24, 0.14, 0.16);
}
`;
const RC_MEMPHIS = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float hz = 0.08;
  vec3 col = mix(P0 * 0.06, P2 * 0.11, smoothstep(0.65, hz, p.y));
  // Retro perspective laser grid floor below hz
  if (p.y < hz) {
    float dy = max(hz - p.y, 0.003);
    float z = 1.0 / dy;
    vec2 gp = vec2(p.x * z * 0.85, z * 0.65 + t * (2.4 + 1.8 * E));
    vec2 gw = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.0005));
    float line = 1.0 - min(min(gw.x, gw.y), 1.0);
    col = P0 * 0.02 + mix(P1, P3, 0.45) * line * smoothstep(0.0, 0.14, dy) * (0.85 + 0.85 * K);
  }
  col += P4 * exp(-abs(p.y - hz) * 95.0) * (0.55 + 0.6 * K);
  // 3 parallax depth planes of extruded 3D Memphis forms with directional drop shadows
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 2.8 + fl * 1.75;
    vec2 dir = vec2(cos(0.55 + fl * 1.15), sin(0.55 + fl * 1.15)) * (0.14 + 0.07 * fl);
    vec2 q = p * sc + dir * t * sc * 0.52 + vec2(fl * 9.7, fl * 3.1);
    vec2 id = floor(q);
    vec2 l = fract(q) - 0.5;
    float h = hash21(id + fl * 13.0);
    l = rot((h - 0.5) * 3.0 + t * (h - 0.5) * 0.7) * l;
    float pop = 1.0 + (0.15 * K + 0.4 * shock(length(id / sc))) * h;
    l /= pop;
    float kind = fract(h * 7.31);
    // Offset 3D extrusion thickness + directional shadow offset
    vec2 sh = vec2(0.075, -0.075);
    vec2 ex = vec2(0.028, -0.028);
    float ds = shpM(l - sh, kind);
    float dExt = shpM(l - ex, kind);
    float dTop = shpM(l, kind);
    float keep = step(0.42, hash21(id * 1.3 + fl));
    // Soft shadow + dark extruded bevel side + lit top face
    col = mix(col, P0 * 0.01, smoothstep(0.03, -0.02, ds) * keep * 0.72);
    vec3 baseC = pal(h * 3.7 + fl * 0.3 + t * 0.03);
    col = mix(col, baseC * 0.38, aaFill(dExt) * keep);
    float gradTop = 0.85 + 0.45 * (l.y - l.x);
    col = mix(col, baseC * 1.35 * gradTop, aaFill(dTop) * keep);
    // Halftone dot pattern + specular top-left rim
    float dots = step(0.5, fract(h * 11.0)) * smoothstep(0.12, 0.07, length(fract(l * 10.0) - 0.5)) * aaFill(dTop) * keep;
    col = mix(col, P0 * 0.03, dots * 0.5);
    col += P4 * exp(-abs(dTop) * 85.0) * keep * (0.35 + 0.45 * K);
  }
`;

// 08 Convertible coastal drive: back-to-front JDM widebody convertible, occupants, translucent windshield & exterior sunset rim
const RC_COAST_HELPER = `
float sdLimbR8(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float coastHeadrestsD(vec2 cp) {
  return sdb(vec2(abs(cp.x) - 0.056, cp.y - 0.060), vec2(0.017, 0.018));
}
float coastOccupantsD(vec2 cp, float t) {
  // Driver (left) & Passenger (right) with sloped shoulders, distinct necks, heads & smooth windblown hair
  float drvChest = sdLimbR8(cp, vec2(-0.056, 0.020), vec2(-0.056, 0.060), 0.028, 0.024);
  float drvShld  = sdLimbR8(cp, vec2(-0.088, 0.050), vec2(-0.024, 0.050), 0.015, 0.015);
  float drvNeck  = sdLimbR8(cp, vec2(-0.056, 0.058), vec2(-0.056, 0.078), 0.010, 0.009);
  float drvHead  = length(cp - vec2(-0.056, 0.097)) - 0.022;
  float driver   = smin(smin(drvChest, drvShld, 0.012), smin(drvNeck, drvHead, 0.008), 0.009);
  float pasChest = sdLimbR8(cp, vec2(0.056, 0.020), vec2(0.056, 0.058), 0.026, 0.022);
  float pasShld  = sdLimbR8(cp, vec2(0.026, 0.048), vec2(0.086, 0.048), 0.014, 0.014);
  float pasNeck  = sdLimbR8(cp, vec2(0.056, 0.056), vec2(0.056, 0.076), 0.0095, 0.0085);
  float pasHead  = length(cp - vec2(0.056, 0.094)) - 0.021;
  // Smooth flowing windblown hair streaming cleanly from passenger
  vec2 hp = cp - vec2(0.062, 0.097);
  float uH = clamp(hp.x / 0.145, 0.0, 1.0);
  float hairY = hp.y - (-0.016 * uH + 0.013 * sin(uH * 5.2 - t * 11.5));
  float hairW = 0.010 * smoothstep(1.02, 0.55, uH) * smoothstep(-0.02, 0.06, uH);
  float hair  = max(abs(hairY) - max(hairW, 0.001), max(-hp.x - 0.006, hp.x - 0.145));
  float passg = smin(smin(pasChest, pasShld, 0.012), smin(pasNeck, smin(pasHead, hair, 0.010), 0.008), 0.009);
  return min(driver, passg);
}
float coastCarLowerD(vec2 cp) {
  vec2 csp = vec2(abs(cp.x), cp.y);
  float deck   = sdTrapezoid(cp - vec2(0.0, 0.014), 0.155, 0.140, 0.034);
  float fender = sdUnevenCapsule((csp - vec2(0.132, -0.006)) * rot(0.2), 0.036, 0.024, 0.038);
  float wheel  = sdParallelogram(csp - vec2(0.144, -0.042), 0.026, 0.026, -0.008);
  float diff   = sdb(cp - vec2(0.0, -0.034), vec2(0.088, 0.012));
  float mirror = sdTrapezoid(csp - vec2(0.155, 0.044), 0.014, 0.010, 0.009);
  float mArm   = sdLimbR8(csp, vec2(0.132, 0.038), vec2(0.152, 0.044), 0.004, 0.004);
  float body   = smin(smin(deck, fender, 0.012), min(wheel, diff), 0.008);
  return smin(body, min(mirror, mArm), 0.006);
}
float coastWindshieldFrameD(vec2 cp) {
  float outer = sdTrapezoid(cp - vec2(0.0, 0.066), 0.118, 0.094, 0.023);
  float inner = sdTrapezoid(cp - vec2(0.0, 0.064), 0.109, 0.086, 0.018);
  return max(outer, -inner);
}
float coastPerimeterD(vec2 cp, float t) {
  return min(coastCarLowerD(cp), min(coastWindshieldFrameD(cp), min(coastHeadrestsD(cp), coastOccupantsD(cp, t))));
}
`;
const RC_COAST = `
  p /= 1.0 + 0.1 * K + 0.08 * uBass;
  float y0 = 0.06;
  vec3 col = mix(P2 * 0.24 + P0 * 0.14, P0 * 0.06, smoothstep(y0, 0.68, p.y));
  col += P3 * exp(-abs(p.y - y0) * 10.0) * (0.28 + 0.25 * uBass);
  vec2 spc = vec2(-0.25, y0 + 0.085);
  vec2 sp = p - spc;
  float rs = length(sp);
  float sunR = 0.13 * (1.0 + 0.1 * K + 0.06 * uBass);
  float sunm = smoothstep(sunR, sunR - 0.005, rs) * mix(1.0, step(0.5, fract(sp.y * 22.0)), smoothstep(0.03, -0.1, sp.y));
  col += P3 * 0.45 / (1.0 + rs * rs * 25.0);
  col = mix(col, mix(P3, P4, 0.62) * 2.6, sunm * step(y0, p.y));
  col += beatRing(p, spc, sunR * 1.32) * step(y0 - 0.02, p.y);
  float dy = max(y0 - p.y, 0.002);
  float z = 1.0 / dy;
  float zz = z + t * (9.5 + 3.5 * E) + 0.45 * K;
  float bend = sin(t * 0.15) * 0.6;
  float xw = p.x * z - bend * z * z * 0.008;
  float onRoad = smoothstep(0.95, 0.88, abs(xw - 0.2));
  float sea = step(xw, -0.8);
  vec3 seaC = mix(P1 * 0.14 + P0 * 0.08, P0 * 0.03, smoothstep(0.0, 0.5, dy));
  float wv = 0.5 + 0.5 * sin(zz * 1.3 + xw * 4.0 + t * 2.2 + uBass * 3.0);
  float glit = pow(max(wv, 0.0), 7.0) * exp(-abs(p.x + 0.25) * 3.8) * exp(-dy * 4.5);
  seaC += P4 * glit * (2.5 + 1.1 * K) + P3 * exp(-abs(p.x + 0.25) * 3.0) * exp(-dy * 9.0) * (0.45 + 0.45 * uBass);
  vec3 hill = P0 * 0.02 + P2 * 0.03 * vnoise(vec2(xw * 3.0, zz * 0.3));
  vec3 road = P0 * 0.03 + P2 * 0.05 * vnoise(vec2(xw * 6.0, zz * 0.4));
  road += P4 * step(abs(xw - 0.2), 0.038) * step(fract(zz * 0.25), 0.5) * (1.5 + 0.8 * K);
  road += P3 * smoothstep(0.065, 0.02, abs(abs(xw - 0.2) - 0.86)) * (0.9 + 0.9 * uBass);
  float guard = step(abs(xw + 0.95), 0.05) * step(fract(zz * 0.4), 0.5);
  vec3 g = mix(mix(hill, seaC, sea), road, onRoad);
  g += P4 * guard * 0.9;
  g = mix(P0 * 0.15 + P3 * 0.22, g, smoothstep(0.0, 0.07, dy));
  col = mix(col, g, step(p.y, y0));
  col += musicWave(p, y0, 0.065);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float pz = 2.0 + 12.0 * fract(fi * 0.25 - t * (0.16 + 0.06 * E));
    float sx = 2.1 / pz;
    float by = y0 - 1.0 / pz;
    vec2 pp = p - vec2(sx, by);
    float hgt = 2.4 / pz;
    float trunk = sdseg(pp, vec2(0.0), vec2(0.15 / pz, hgt)) - 0.03 / pz;
    vec2 cr = pp - vec2(0.15 / pz, hgt);
    float ca = atan(cr.y, abs(cr.x) < 1e-5 ? 1e-5 : cr.x);
    float fr = length(cr) - 0.9 / pz * pow(max(abs(cos(ca * 3.5)), 0.0), 0.8) * (0.6 + 0.08 * K);
    float pD = min(trunk, fr);
    float pm = smoothstep(0.003, -0.003, pD);
    col = mix(col, P0 * 0.008, pm * smoothstep(1.2, 3.0, pz));
    col += P3 * exp(-max(pD, 0.0) * 120.0) * smoothstep(-0.0005, 0.0025, pD) * (0.25 + 0.35 * K) * smoothstep(1.2, 3.0, pz);
  }
  // JDM widebody convertible rendered strictly back-to-front:
  // (1) headrests -> (2) occupants -> (3) translucent windshield & frame -> (4) rear deck/fenders/diffuser
  vec2 cp = p - vec2(0.06 + 0.012 * sin(t * 2.5), -0.26 + 0.016 * K);
  vec2 csp = vec2(abs(cp.x), cp.y);
  float wGlass = sdTrapezoid(cp - vec2(0.0, 0.064), 0.109, 0.086, 0.018);
  float wFrame = coastWindshieldFrameD(cp);
  float hRest  = coastHeadrestsD(cp);
  float occD   = coastOccupantsD(cp, t);
  float lowerD = coastCarLowerD(cp);
  // 1. Headrests
  col = mix(col, P0 * 0.014, aaFill(hRest));
  // 2. Proportioned driver & passenger solid silhouettes (zero internal outlines)
  col = mix(col, P0 * 0.008 + P1 * 0.018 * smoothstep(0.04, 0.11, cp.y), aaFill(occD));
  // 3. Translucent tinted windshield & crisp A-pillar header frame
  float glassMask = aaFill(max(wGlass, -(cp.y - 0.046)));
  col = mix(col, P2 * 0.12 + P3 * 0.07, glassMask * 0.30);
  col = mix(col, P0 * 0.009, aaFill(wFrame));
  // 4. Rear deck, widebody fenders, cambered wheels, diffuser & mirrors below waist-line
  col = mix(col, P0 * 0.009 + P2 * 0.03 * smoothstep(-0.02, 0.05, cp.y), aaFill(lowerD));
  // Strictly exterior sunset directional rim around outer car + occupant perimeter only
  float perimD = coastPerimeterD(cp, t);
  vec2 e = vec2(0.002, 0.0);
  vec2 nPerim = normalize(vec2(
    coastPerimeterD(cp + e.xy, t) - coastPerimeterD(cp - e.xy, t),
    coastPerimeterD(cp + e.yx, t) - coastPerimeterD(cp - e.yx, t)
  ) + 1e-5);
  vec2 sunDir = normalize(spc - p);
  float rimDir = pow(max(dot(nPerim, sunDir), 0.0), 1.25);
  float rimMask = smoothstep(-0.0005, 0.0025, perimD);
  col += mix(P3, P4, rimDir) * rimMask * exp(-max(perimD, 0.0) * 145.0) * (0.30 + 0.70 * rimDir) * (0.85 + 0.85 * K * S);
  // Sharp LED taillights + dual exhaust flames on kick (restrained bloom so body & occupants stay crisp)
  float tailBar = sdOrientedBox(csp, vec2(0.068, 0.016), vec2(0.132, 0.022), 0.005);
  float tPulse = 1.0 + 0.9 * K * S + 0.6 * uBass + 1.0 * D;
  col += P1 * exp(-max(tailBar, 0.0) * 105.0) * 1.2 * tPulse + P4 * aaFill(tailBar) * 2.0 * tPulse;
  vec2 exP = csp - vec2(0.098, -0.032);
  float flP = clamp(K * 0.85 + uBass * 0.50 + D * 0.85, 0.0, 1.4);
  float flL = 0.015 + 0.032 * flP;
  float flameD = sdVesica(vec2(exP.x, exP.y + flL * 0.5), flL * 0.68, flL * 0.42);
  col += mix(P3, P4, 0.65) * exp(-max(flameD, 0.0) * 110.0) * flP * 1.6 * S;
  col += dropBurst(p, spc);
  col += P4 * shock(rs) * 1.5;
`;

// 09 CRT pixel Tokyo: low-res skyline, Tokyo Tower beacon, curvature + phosphor mask
const RC_CRT_HELPER = `
vec3 pixCity(vec2 q, float t) {
  vec3 c = mix(P2 * 0.35, P0 * 0.03, smoothstep(-0.3, 0.5, q.y));
  float dith = hash21(floor(q * 160.0)) * 0.1;
  c = floor((c + dith) * 8.0) / 8.0;
  vec2 mc = vec2(0.4, 0.28);
  c += P4 * 2.5 * step(length(q - mc), 0.05);
  c += P3 * 0.3 * step(length(q - mc), 0.09);
  for (int L = 0; L < 2; L++) {
    float fl = float(L);
    float x = q.x * (10.0 + fl * 6.0) + fl * 5.0;
    float id = floor(x);
    float hh = hash11(id * 1.7 + fl * 9.0);
    float top = -0.3 + (0.1 + 0.28 * hh) * (1.0 - fl * 0.3);
    float inb = step(q.y, top);
    vec3 bc = mix(P0 * 0.02, P2 * 0.06, fl);
    vec2 wg = vec2(fract(x) * 5.0, q.y * (28.0 + fl * 8.0));
    float win = step(0.5, hash21(floor(wg) + id * 3.0 + fl * 2.0)) * step(fract(wg.x), 0.6) * step(fract(wg.y), 0.5);
    float blink = step(0.3, hash21(floor(wg) + floor(t * 0.5) * 0.37));
    bc += mix(P4, P3, hh) * win * blink * (1.0 - fl * 0.3) * 1.2;
    float ne = step(0.82, hh) * step(abs(q.y - (top - 0.04)), 0.01) * step(abs(fract(x) - 0.5), 0.35);
    bc += pal(hh * 4.0) * ne * 3.0;
    c = mix(c, bc, inb);
  }
  float ty = q.y + 0.3;
  float s = clamp(ty / 0.62, 0.0, 1.0);
  float w = mix(0.07, 0.004, pow(s, 0.8));
  vec2 tq = vec2(q.x + 0.15, ty);
  float tin = step(0.0, ty) * step(ty, 0.62) * step(abs(tq.x), w);
  float lat = step(0.35, abs(fract(ty * 20.0 + abs(tq.x) * 20.0) - 0.5));
  c = mix(c, P0 * 0.01 + P1 * 0.9 * lat + P3 * 0.6 * step(abs(abs(tq.x) - w), 0.006), tin);
  float bd = length(vec2(tq.x, ty - 0.64));
  float bpul = 0.4 + 0.6 * smoothstep(0.0, 0.3, uBeatPulse);
  c += P1 * 4.0 * step(bd, 0.012) * bpul + P4 * step(abs(bd - (1.0 - uDropImpulse) * 0.7), 0.012) * uDropImpulse * 3.0;
  float rain = step(0.97, hash21(vec2(floor(q.x * 160.0), floor(q.y * 90.0 + t * 25.0 * (0.5 + hash11(floor(q.x * 160.0)))))));
  c += P4 * rain * 0.5 * step(-0.3, q.y);
  return c;
}
`;
const RC_CRT_TOKYO = `
  vec2 cu = uv * 2.0 - 1.0;
  cu *= 1.0 + 0.06 * dot(cu, cu);
  float outside = step(abs(cu.x), 1.0) * step(abs(cu.y), 1.0);
  vec2 cuv = cu * 0.5 + 0.5;
  vec2 res = vec2(192.0, 108.0);
  vec2 pxq = (floor(cuv * res) + 0.5) / res;
  vec2 q = (pxq - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
  vec3 col = pixCity(q, t);
  vec3 bl = pixCity(q + vec2(2.5 / res.x, 0.0), t) * 0.5;
  col += max(bl - 1.0, 0.0) * 0.3 + bl * 0.15;
  float scan = 0.7 + 0.3 * sin(gl_FragCoord.y * 3.14159);
  float msk = 0.85 + 0.15 * sin(gl_FragCoord.x * 2.094 + vec3(0.0, 2.094, 4.188)).x;
  vec3 mask3 = 0.82 + 0.18 * sin(gl_FragCoord.x * 2.094 + vec3(0.0, 2.094, 4.188));
  col *= scan * mask3;
  col *= 1.0 - 0.015 * uHigh * sin(t * 6.0 + cuv.y * 10.0);
  col *= outside;
`;

export const SHADERS_PACK_B: ShaderMeta[] = [
  // ---- euphoric
  mk('euphoric_01', 'Sunrise Prism God-Rays', '朝焼けのプリズム光芒', 'euphoric', 'low', '', EO_SUNRISE),
  mk('euphoric_02', 'Secret Sky Volumetric Clouds', 'シークレットスカイ 体積雲', 'euphoric', 'high', '', EO_SECRET_SKY),
  mk('euphoric_03', 'Shinkai Meteor Shower', '新海の流星群', 'euphoric', 'med', '', EO_COMET),
  mk('euphoric_04', 'Rainbow Prism Burst', '虹のプリズムバースト', 'euphoric', 'low', '', EO_PRISM),
  mk('euphoric_05', 'Confetti Sakura Storm', '紙吹雪と桜吹雪', 'euphoric', 'med', '', EO_CONFETTI),
  mk('euphoric_06', 'Idol Stage Spotlights', 'アイドルステージの光', 'euphoric', 'med', EO_SPOTLIGHTS_HELPER, EO_SPOTLIGHTS),
  mk('euphoric_07', 'Kaleidoscope Mandala', '万華鏡マンダラ', 'euphoric', 'med', '', EO_KALEIDO),
  mk('euphoric_08', 'Digital Meadow Flythrough', 'デジタルの草原', 'euphoric', 'med', '', EO_MEADOW),
  mk('euphoric_09', 'Wind Chime Sparkle', '風鈴のきらめき', 'euphoric', 'low', '', EO_CHIME),
  // ---- dark
  mk('dark_01', 'Drift Night Touge', '夜の峠ドリフト', 'dark', 'med', DP_TOUGE_HELPER, DP_TOUGE),
  mk('dark_02', 'Blood Moon Torii Eclipse', '血月の鳥居', 'dark', 'med', '', DP_BLOOD_MOON),
  mk('dark_03', 'Cowbell Glitch VHS', 'VHSグリッチ', 'dark', 'low', DP_VHS_HELPER, DP_VHS),
  mk('dark_04', 'Oni Hologram', '鬼のホログラム', 'dark', 'med', DP_ONI_HELPER, DP_ONI),
  mk('dark_05', 'Katana Red Slash', '紅の斬撃', 'dark', 'low', DP_KATANA_HELPER, DP_KATANA),
  mk('dark_06', 'Abandoned Arcade Corridor', '廃墟ゲーセン', 'dark', 'med', '', DP_ARCADE),
  mk('dark_07', 'Night Rain Neon Street', '夜雨のネオン', 'dark', 'med', DP_RAIN_HELPER, DP_RAIN),
  mk('dark_08', 'Crimson Spider Lily', '曼珠沙華', 'dark', 'med', '', DP_LILY),
  mk('dark_09', 'Sumi-e Crimson Ink Explosion', '墨絵の紅爆発', 'dark', 'high', '', DP_SUMI),
  // ---- retro
  mk('retro_01', 'City Pop Sunset Grid', 'シティポップ夕景グリッド', 'retro', 'low', '', RC_GRID),
  mk('retro_02', 'Chrome Vapor Spheres', 'クロームベイパー球体', 'retro', 'med', RC_PALM_HELPER, RC_PALM),
  mk('retro_03', 'Outrun Tokyo Highway', 'アウトラン東京ハイウェイ', 'retro', 'med', DP_TOUGE_HELPER, RC_CITY),
  mk('retro_04', 'Retro Anime Cel Sky', 'レトロアニメの空', 'retro', 'med', '', RC_GRAIN_SKY),
  mk('retro_05', 'Neon Roller Rink', 'ネオンローラーリンク', 'retro', 'med', '', RC_RINK),
  mk('retro_06', 'Cassette Tape Reels', 'カセットテープ', 'retro', 'low', '', RC_CASSETTE),
  mk('retro_07', 'Memphis Pattern Pop', 'メンフィスポップ', 'retro', 'low', RC_MEMPHIS_HELPER, RC_MEMPHIS),
  mk('retro_08', 'Convertible Coastal Drive', 'オープンカー海岸線', 'retro', 'med', RC_COAST_HELPER, RC_COAST),
  mk('retro_09', 'CRT Pixel Tokyo', 'ブラウン管ピクセル東京', 'retro', 'low', RC_CRT_HELPER, RC_CRT_TOKYO),
];

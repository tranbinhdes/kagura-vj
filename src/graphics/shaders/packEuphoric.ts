// KAGURA VJ - Euphoric / Anime OP Shader Pack Extension (euphoric_10..euphoric_26, 17 shaders).
// Output contract: LINEAR HDR (no clamp/tonemap; postfx.ts applies ACES once).
// Strict GLSL ES 3.00, pure Kick+Bass reactivity (no musicWave), 60 FPS iGPU budgeted.
import type { ShaderMeta } from '../../shared/types';
import { mk, mkFull, H } from './prelude';

// 10. Aurora Silk Curtains — multi-ribbon polar curtains over arctic peaks & fjord mirror
const EO_AURORA_SILK = `
  p /= 1.0 + 0.08 * K + 0.06 * uBass;
  vec3 col = mix(P0 * 0.02, P0 * 0.045 + P1 * 0.015, smoothstep(-0.15, 0.55, p.y));
  // crisp night stars above horizon
  vec2 sg = p * 52.0;
  float sh = hash21(floor(sg));
  float star = step(0.968, sh) * smoothstep(0.32, 0.0, length(fract(sg) - 0.5));
  star *= 0.55 + 0.45 * sin(t * 2.1 + sh * 50.0);
  col += P4 * star * (0.65 + 0.75 * uHigh + 0.4 * K) * smoothstep(-0.05, 0.25, p.y);
  // flowing aurora silk ribbons
  vec3 aur = vec3(0.0);
  float horizon = -0.14;
  float yUp = max(p.y - horizon, 0.0);
  float above = smoothstep(-0.03, 0.05, p.y - horizon);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float phase = t * (0.28 + 0.07 * fi) + fi * 1.7;
    float wave = 0.13 * sin(p.x * (2.2 + 0.6 * fi) + phase)
               + 0.055 * cos(p.x * 4.5 - phase * 1.3 + uBass * 1.8);
    float baseLine = 0.09 + 0.085 * fi + wave;
    float dy = yUp - baseLine;
    float curtain = exp(-max(dy, 0.0) * (6.2 - 1.1 * K - 0.7 * uBass)) * smoothstep(-0.035, 0.012, dy);
    float fold = 0.52 + 0.48 * sin(p.x * (12.0 + 3.0 * fi) + sin(p.x * 3.0 + t * 0.5) * 3.5 + t * 0.8);
    float raysV = pow(max(fold, 0.0), 2.8);
    vec3 rc = mix(pal(fi * 0.23 + p.x * 0.2 + t * 0.03), P4, smoothstep(0.025, 0.0, abs(dy)) * 0.45);
    aur += rc * curtain * (0.24 + 0.52 * raysV) * (0.5 + 0.45 * E + 0.45 * K * S);
  }
  col += aur * above;
  // mountain ridge silhouette & mirror fjord reflection
  float ridge = horizon + 0.045 * sin(p.x * 3.7 + 1.1) + 0.03 * cos(p.x * 9.3) + 0.02 * abs(sin(p.x * 16.0));
  float isPeak = smoothstep(ridge + 0.005, ridge - 0.005, p.y) * step(horizon, p.y);
  col = mix(col, P0 * 0.015, isPeak);
  if (p.y < horizon) {
    float ry = horizon - p.y;
    float ripple = sin(ry * 120.0 / (ry + 0.12) - t * 2.8 - uBass * 2.4) * 0.015;
    vec3 ref = P0 * 0.018 + aur * 0.36 * exp(-ry * 3.0) * (0.6 + 0.4 * sin(p.x * 14.0 + ripple * 40.0 + t));
    ref += P4 * exp(-abs(ry) * 52.0) * (0.16 + 0.38 * K * S);
    col = ref;
  }
  col += dropBurst(p, vec2(0.0, 0.22));
  col += pal(p.x * 0.35 + t * 0.08) * shock(length(p - vec2(0.0, 0.18))) * 1.4;
`;

// 11. Cathedral Rose Window — gothic polar stained glass tracery & sweeping light beams
const EO_ROSE_WINDOW = `
  vec2 q = p / (1.0 + 0.07 * K + 0.05 * uBass);
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  vec3 col = P0 * 0.02;
  // rotating outer & inner stained-glass sectors
  float rotA = a + t * 0.06 + uBeatPhase * 0.12;
  float n12 = 12.0;
  float sec12 = 6.2831853 / n12;
  float id12 = floor(rotA / sec12);
  float la12 = abs(mod(rotA, sec12) - sec12 * 0.5);
  vec2 p12 = r * vec2(cos(la12), sin(la12));
  // lancet arch SDF inside 12-fold sector
  float ringOuter = abs(r - 0.42) - 0.012;
  float ringMid = abs(r - 0.27) - 0.01;
  float ringInner = abs(r - 0.115) - 0.008;
  float spoke = abs(p12.y) - 0.007;
  float arch = abs(length(p12 - vec2(0.34, 0.0)) - 0.075) - 0.008;
  float trefoil = abs(length(p12 - vec2(0.19, 0.0)) - 0.046) - 0.007;
  // 6-fold inner petals
  float n6 = 6.0;
  float sec6 = 6.2831853 / n6;
  float la6 = abs(mod(a - t * 0.09, sec6) - sec6 * 0.5);
  vec2 p6 = r * vec2(cos(la6), sin(la6));
  float innerPetal = abs(length(p6 - vec2(0.072, 0.0)) - 0.043) - 0.006;
  float lead = min(min(ringOuter, ringMid), min(ringInner, min(spoke, min(arch, min(trefoil, innerPetal)))));
  // glass transmission color
  float hCell = hash11(id12 * 3.17 + floor(r * 7.0) * 11.3);
  float sweep = 0.45 + 0.55 * sin(a * 3.0 - t * 1.1 + r * 4.0);
  vec3 glass = pal(id12 / n12 + r * 0.75 + t * 0.03) * (0.28 + 0.48 * sweep + 0.35 * E + 0.45 * K * S);
  glass += P4 * 0.25 * pow(max(0.5 + 0.5 * sin(a * 6.0 + t * 0.8), 0.0), 4.0) * (0.35 + uMid);
  float inWindow = smoothstep(0.435, 0.42, r);
  float leadMask = smoothstep(0.01, 0.002, lead);
  col = mix(col, glass * (0.6 + 0.4 * hCell), inWindow);
  col = mix(col, P0 * 0.018, leadMask * inWindow);
  // glowing tracer highlight along lead seams & central oculus
  col += mix(P3, P4, 0.5) * exp(-abs(lead) * 120.0) * inWindow * (0.35 + 0.75 * K * S + 0.35 * uMid);
  col += P4 * exp(-r * 15.0) * (1.2 + 0.9 * K * S + 1.0 * D);
  // exterior cathedral light shafts
  float shaft = pow(max(0.5 + 0.5 * sin(a * 12.0 + t * 0.2), 0.0), 7.0) * exp(-max(r - 0.42, 0.0) * 4.5);
  col += pal(a * 0.159 + 0.2) * shaft * (1.0 - inWindow) * (0.35 + 0.55 * E + 0.5 * D * S);
  col += pal(r * 1.6 - t * 0.2) * shock(r) * 1.5;
`;

// 12. Harmonic Lissajous Light Ribbons — glowing parametric curves & resonance nodes
const EO_LISSAJOUS_HELPER = `
vec2 liss(float s, float t, float b, float m) {
  float x = 0.52 * sin(3.0 * s + t * 0.7 + b * 0.35) + 0.1 * cos(5.0 * s - t * 0.4);
  float y = 0.31 * sin(2.0 * s - t * 0.55 + m * 0.4) + 0.07 * sin(6.0 * s + t * 0.9);
  return vec2(x, y);
}
`;
const EO_LISSAJOUS = `
  vec3 col = P0 * 0.018;
  float r0 = length(p);
  col += P1 * 0.025 * exp(-r0 * 3.0) * (0.5 + 0.5 * E);
  // 3 intertwined harmonic ribbons evaluated over 24 analytical segments
  for (int j = 0; j < 3; j++) {
    float fj = float(j);
    float dMin = 9.0;
    float sBest = 0.0;
    float tOff = t * (0.42 + 0.12 * fj) + fj * 2.094;
    vec2 prev = liss(0.0, tOff, uBass, uMid);
    for (int i = 1; i <= 24; i++) {
      float s = float(i) * 6.2831853 / 24.0;
      vec2 cur = liss(s, tOff, uBass, uMid);
      float d = sdseg(p, prev, cur);
      if (d < dMin) {
        dMin = d;
        sBest = s;
      }
      prev = cur;
    }
    vec3 rc = pal(fj * 0.33 + sBest * 0.159 + t * 0.05);
    float core = exp(-dMin * (175.0 - 25.0 * K)) * (0.72 + 0.65 * K * S + 0.35 * uBass);
    float halo = exp(-dMin * 85.0) * (0.12 + 0.18 * E);
    col += rc * halo + mix(rc, P4, 0.5) * core;
    // harmonic travelling orb along each ribbon
    vec2 orbPos = liss(fract(uBeatPhase + fj * 0.33) * 6.2831853, tOff, uBass, uMid);
    float dOrb = length(p - orbPos);
    col += P4 * exp(-dOrb * 68.0) * (0.55 + 0.75 * K * S);
  }
  // orbital starlight dust
  vec2 g = p * 26.0;
  float hh = hash21(floor(g));
  col += pal(hh * 3.0) * step(0.958, hh) * exp(-length(fract(g) - 0.5) * 9.0) * (0.5 + 0.8 * uHigh + 0.5 * K);
  col += dropGlow(p);
  col += pal(r0 * 1.5 - t * 0.25) * shock(r0) * 1.4;
`;

// 13. Floating Sky Lanterns Over Sea — warm lantern parallax layers & mirror sea streaks
const EO_SKY_LANTERNS = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float hor = -0.16;
  vec3 col = mix(P0 * 0.045 + P2 * 0.025, P0 * 0.018, smoothstep(hor, 0.55, p.y));
  vec3 lanternAcc = vec3(0.0);
  // 3 parallax depth layers of ascending paper lanterns
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float sc = mix(11.0, 4.5, fl * 0.45);
    float spd = (0.35 + 0.2 * fl) * (1.0 + 0.25 * E + 0.35 * D);
    vec2 q = p * sc;
    q.x += sin(t * 0.35 + fl * 2.1 + p.y * 1.8) * 0.45;
    q.y -= t * spd + fl * 3.7;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash21(id + fl * 19.0);
    if (h > 0.64) {
      vec2 jit = (hash22(id + fl * 7.0) - 0.5) * 0.42;
      vec2 lp = rot((h - 0.5) * 0.22 + sin(t * 1.4 + h * 15.0) * 0.08) * (f - jit);
      // tapered lantern paper body
      float taper = clamp(0.16 + 0.045 * lp.y, 0.08, 0.21);
      float body = sdb(lp, vec2(taper, 0.2));
      float glow = exp(-length(lp - vec2(0.0, -0.06)) * 10.5);
      float rim = smoothstep(0.035, -0.02, body);
      float candle = exp(-length(lp - vec2(0.0, -0.11)) * 15.0);
      vec3 lc = mix(P3, P2, fract(h * 5.0)) * (0.75 + 0.45 * fl * 0.3);
      vec3 core = P4 * (1.25 + 1.0 * K * S + 0.6 * uBass);
      float maskAbove = smoothstep(hor - 0.04, hor + 0.06, p.y);
      lanternAcc += (lc * (rim * 0.85 + glow * 0.32) + core * candle * rim) * maskAbove * (0.45 + 0.45 * fl * 0.4);
    }
  }
  col += lanternAcc;
  // distant warm horizon mist & mirror sea reflections
  col += P3 * exp(-abs(p.y - hor) * 22.0) * (0.14 + 0.2 * uBass);
  if (p.y < hor) {
    float dy = hor - p.y;
    vec3 sea = mix(P0 * 0.028, P0 * 0.012, smoothstep(0.0, 0.35, dy));
    float wv = 0.5 + 0.5 * sin(dy * 95.0 / (dy + 0.1) - t * 2.2 - uBass * 2.5 + sin(p.x * 9.0 + t) * 0.7);
    float refl = pow(max(wv, 0.0), 5.0) * exp(-dy * 4.0);
    float colStreak = 0.5 + 0.5 * sin(p.x * 16.0 + sin(t * 0.6) * 2.0);
    sea += mix(P3, P4, 0.45) * refl * (0.28 + 0.78 * colStreak) * (0.65 + 0.65 * K * S);
    col = sea;
  }
  col += dropBurst(p, vec2(0.0, 0.15));
  col += pal(p.x * 0.4 + 0.2) * shock(length(p - vec2(0.0, 0.12))) * 1.4;
`;

// 14. Diamond Dust Crystal Bokeh — hexagonal photographic bokeh & ice prism glints
const EO_DIAMOND_BOKEH_HELPER = `
float hexDist(vec2 p) {
  p = abs(p);
  return max(p.x * 0.8660254 + p.y * 0.5, p.y);
}
`;
const EO_DIAMOND_BOKEH = `
  vec3 col = mix(P0 * 0.03, P0 * 0.07 + P1 * 0.03, smoothstep(-0.5, 0.6, p.y + p.x * 0.3));
  // diagonal sunlit shaft from top-right
  vec2 sun = vec2(0.55, 0.42);
  vec2 sd = p - sun;
  float angS = atan(sd.y, sd.x + 1e-5);
  float beam = pow(max(0.5 + 0.5 * sin(angS * 10.0 + t * 0.25), 0.0), 5.0) * exp(-length(sd) * 1.35);
  col += mix(P3, P4, 0.4) * beam * (0.28 + 0.35 * E + 0.3 * K * S);
  // 4 parallax layers of hexagonal crystal bokeh
  for (int l = 0; l < 4; l++) {
    float fl = float(l);
    float sc = 2.6 + fl * 1.9;
    vec2 q = p * sc + vec2(t * (0.08 + 0.04 * fl), -t * (0.06 + 0.03 * fl));
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash21(id + fl * 29.0);
    if (h > 0.42) {
      vec2 off = (hash22(id + fl * 11.0) - 0.5) * 0.42;
      vec2 bp = rot(h * 1.047 + t * 0.15 * (h - 0.5)) * (f - off);
      float rad = (0.14 + 0.16 * fract(h * 7.3)) * (1.0 + 0.12 * K + 0.08 * uBass);
      float hd = hexDist(bp);
      float body = smoothstep(rad, rad - 0.035, hd) * 0.34;
      float rim = exp(-abs(hd - rad) * 48.0) * 0.72;
      vec3 bc = pal(h * 4.0 + fl * 0.18 + t * 0.03);
      float tw = 0.65 + 0.35 * sin(t * 2.4 + h * 37.0);
      col += bc * (body + rim) * tw * (0.55 + 0.6 * E + 0.55 * K * S);
    }
  }
  // crisp 6-point diamond dust sparkles
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float h = hash11(fi * 5.3 + 2.1);
    vec2 sp = vec2(fract(h * 7.3 + t * 0.025 * (0.4 + h)) - 0.5, fract(h * 13.7 - t * 0.035) - 0.5) * vec2(1.55, 0.92);
    vec2 dp = rot(fi * 0.52) * (p - sp);
    float star = exp(-abs(dp.x) * 140.0) * exp(-abs(dp.y) * 16.0)
               + exp(-abs(dp.y) * 140.0) * exp(-abs(dp.x) * 16.0)
               + exp(-length(dp) * 42.0) * 0.8;
    float tw = pow(max(0.5 + 0.5 * sin(t * 3.1 + fi * 4.2), 0.0), 3.0);
    col += P4 * star * tw * (0.65 + 1.1 * uHigh + 0.9 * K * S);
  }
  col += dropBurst(p, vec2(0.0));
  col += pal(length(p) * 1.5) * shock(length(p)) * 1.4;
`;

// 15. Milky Way Spiral Nebula — tilted logarithmic spiral galaxy, star clusters & pulsar ring
const EO_SPIRAL_NEBULA = `
  vec2 q = rot(0.32 + t * 0.02) * p;
  q.y *= 1.65; // tilted disk perspective
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  vec3 col = P0 * 0.018;
  // single fbm call outside loops for nebula dust texture
  float nebNoise = fbm(q * 3.4 + vec2(t * 0.04, -t * 0.03));
  float safeR = max(r, 0.025);
  float logSpiral = a * 2.0 - log(safeR) * 3.1 + t * 0.45 + uBass * 0.35;
  float arms = pow(max(0.5 + 0.5 * sin(logSpiral), 0.0), 3.0);
  float armFine = pow(max(0.5 + 0.5 * sin(logSpiral * 2.0 + nebNoise * 3.5), 0.0), 3.6);
  float diskEnv = exp(-r * 3.3) * smoothstep(0.015, 0.09, r);
  vec3 armCol = mix(pal(a * 0.159 + r * 0.8 + t * 0.03), P1, 0.35);
  col += armCol * (arms * 0.85 + armFine * 0.5) * diskEnv * (0.65 + 0.75 * E + 0.6 * K * S);
  col += P2 * nebNoise * exp(-r * 3.8) * (0.2 + 0.28 * uMid);
  // radiant galactic core
  float coreR = 0.06 * (1.0 + 0.18 * K + 0.1 * uBass);
  col += P4 * (1.6 * exp(-r * 20.0) + 0.55 * smoothstep(coreR * 1.7, 0.0, r)) * (0.9 + 0.65 * K * S);
  col += P3 * exp(-r * 8.0) * (0.45 + 0.45 * uBass);
  // star clusters embedded along arms + deep background starfield
  vec2 sg = p * 46.0;
  float sh = hash21(floor(sg));
  float st = step(0.958, sh) * exp(-length(fract(sg) - 0.5) * 9.0);
  col += mix(P4, pal(sh * 5.0), 0.45) * st * (0.55 + 0.85 * uHigh + 0.5 * K);
  // pulsar beat ring in galactic plane
  float pr = fract(uBeatPhase) * 0.78;
  float pRing = exp(-abs(r - pr) * 38.0) * (1.0 - fract(uBeatPhase));
  col += P4 * pRing * (0.35 + 0.85 * K * S + 0.45 * uBass);
  col += dropBurst(q, vec2(0.0));
  col += pal(r * 2.0 - t * 0.2) * shock(r) * 1.6;
`;

// 16. Rainbow Soap-Film Iridescence — thin-film optical interference bubbles & fluid sheen
const EO_SOAP_FILM_HELPER = `
vec3 thinFilmPal(float phase, float cosTheta) {
  vec3 wave = vec3(600.0, 540.0, 450.0);
  vec3 interf = 0.5 + 0.5 * cos(phase * (6.2831853 / wave) * 95.0);
  vec3 palCol = pal(fract(phase * 0.32));
  return mix(interf, palCol, 0.52) * (1.15 - 0.4 * cosTheta * cosTheta);
}
`;
const EO_SOAP_FILM = `
  vec3 col = P0 * 0.018;
  // subtle localized nebula sheen near center
  float bgSwirl = sin(p.x * 3.1 + sin(p.y * 2.6 + t * 0.35)) + cos(p.y * 3.4 - t * 0.28);
  col += pal(bgSwirl * 0.25 + t * 0.03) * 0.025 * exp(-length(p) * 1.6) * (0.6 + 0.4 * E);
  // 5 floating iridescent soap bubbles
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float h = hash11(fi * 4.7 + 1.3);
    vec2 center = vec2(
      sin(t * (0.28 + 0.08 * fi) + fi * 1.9) * (0.45 - 0.05 * fi),
      cos(t * (0.23 + 0.06 * fi) + fi * 2.7) * 0.24
    );
    if (i == 0) center = vec2(0.0, 0.02 * sin(t * 0.7));
    float rad = (i == 0 ? 0.24 : 0.085 + 0.065 * h) * (1.0 + 0.09 * K + 0.07 * uBass);
    vec2 q = p - center;
    float d = length(q);
    if (d < rad * 1.25) {
      float rNorm = clamp(d / max(rad, 1e-4), 0.0, 1.0);
      float inside = smoothstep(rad, rad - 0.008, d);
      float z = sqrt(max(1.0 - rNorm * rNorm, 0.0));
      float fresnel = pow(max(1.0 - z, 0.0), 2.4);
      float thick = 4.0 + 3.2 * sin(q.x * 11.0 + q.y * 8.0 + t * 0.9 + fi)
                  + 1.6 * cos(length(q) * 18.0 - t * 1.3 - uMid * 2.0);
      vec3 film = thinFilmPal(thick + t * 0.4, z);
      // crisp window-light specular arc on upper-left of each bubble
      vec2 specPos = q / max(rad, 1e-4) - vec2(-0.36, 0.38);
      float spec = exp(-dot(specPos, specPos) * 26.0) * (1.6 + 1.0 * K * S);
      float rim = exp(-abs(d - rad) * 95.0) * (1.1 + 0.9 * K * S);
      col += film * (0.14 + 1.05 * fresnel) * inside * (0.75 + 0.55 * E);
      col += P4 * (spec * inside + rim * 0.85);
    }
  }
  col += dropGlow(p);
  col += pal(length(p) * 1.7 + t * 0.15) * shock(length(p)) * 1.5;
`;

// 17. Angelic Feather Light Burst — symmetrical radiant light wings & floating down-feathers
const EO_ANGELIC_WINGS = `
  p /= 1.0 + 0.08 * K + 0.06 * uBass;
  vec3 col = P0 * 0.02;
  float r = length(p);
  float a = atan(p.y, abs(p.x) + 1e-5);
  // central heavenly radiance & god-ray halo
  float halo = exp(-r * 8.0) * (1.1 + 0.8 * K * S + 1.0 * D);
  float raysA = pow(max(0.5 + 0.5 * sin(a * 16.0 - t * 0.4), 0.0), 5.0) * exp(-r * 3.0);
  col += P4 * halo + mix(P3, P4, 0.4) * raysA * (0.32 + 0.48 * E);
  // bilateral symmetric feather plumes (7 plumes per wing)
  vec2 sym = vec2(abs(p.x), p.y);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float wingAng = 0.58 - fi * 0.17 + 0.07 * sin(t * 1.6 + fi * 0.5) + 0.08 * uBass;
    vec2 fp = rot(-wingAng) * (sym - vec2(0.06 + fi * 0.055, -0.02 + 0.04 * cos(fi * 0.7)));
    float featherLen = 0.23 + 0.036 * (6.0 - fi);
    float arc = 0.04 * sin(fp.x * 8.0);
    vec2 vaneP = vec2(fp.x - featherLen * 0.5, fp.y - arc);
    float vane = length(vec2(vaneP.x * 0.45, vaneP.y * 2.5)) - 0.045;
    float quill = sdseg(fp, vec2(0.0, 0.0), vec2(featherLen * 0.9, 0.04 * sin(featherLen * 7.0)));
    float mVane = smoothstep(0.012, -0.008, vane);
    float edgeVane = exp(-abs(vane) * 95.0);
    vec3 fc = mix(pal(fi * 0.14 + t * 0.04), P4, 0.4);
    col += fc * (mVane * 0.28 + edgeVane * 0.6) * (0.55 + 0.55 * E + 0.55 * K * S);
    col += P4 * exp(-quill * 150.0) * 0.55;
  }
  // drifting luminous down-feathers
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float h = hash11(fi * 9.1 + 3.0);
    vec2 dp = vec2(
      fract(h * 3.7 + sin(t * 0.4 + fi) * 0.08) - 0.5,
      fract(h * 5.3 - t * (0.08 + 0.04 * h)) - 0.5
    ) * vec2(1.5, 0.95);
    vec2 lp = rot(t * 0.8 + fi * 2.0) * (p - dp);
    float d = length(lp * vec2(0.65, 2.2));
    col += P4 * exp(-d * 55.0) * (0.7 + 0.8 * K * S);
  }
  col += dropBurst(p, vec2(0.0));
  col += pal(r * 2.0) * shock(r) * 1.5;
`;

// 18. Orbital Dyson Halo Rings — analytical 3D ray-plane intersections around a glowing star
const EO_DYSON_RINGS = `
  vec3 col = P0 * 0.028;
  vec3 ro = vec3(0.0, 0.08, -2.15 + 0.16 * K + 0.1 * uBass);
  vec3 rd = normalize(vec3(p, 1.45));
  // starfield backdrop
  vec2 bg = p * 44.0;
  float bh = hash21(floor(bg));
  col += P4 * step(0.965, bh) * exp(-length(fract(bg) - 0.5) * 10.0) * (0.45 + 0.7 * uHigh);
  // central glowing Dyson star
  float bProj = dot(-ro, rd);
  vec3 closest = ro + rd * max(bProj, 0.0);
  float starDist = length(closest);
  float starR = 0.14 * (1.0 + 0.14 * K + 0.08 * uBass);
  col += mix(P3, P4, 0.6) * (2.1 * smoothstep(starR, starR * 0.78, starDist) + 0.42 * exp(-starDist * 5.5));
  // 5 tilted analytical 3D orbital halo rings
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float tiltX = 0.55 + 0.24 * sin(t * 0.22 + fi * 1.3);
    float tiltZ = fi * 0.52 + t * (0.09 + 0.03 * fi) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
    vec3 n = vec3(sin(tiltZ) * cos(tiltX), cos(tiltZ) * cos(tiltX), sin(tiltX));
    n = normalize(n);
    float denom = dot(rd, n);
    if (abs(denom) > 0.03) {
      float hitT = dot(-ro, n) / denom;
      if (hitT > 0.15) {
        vec3 hp = ro + rd * hitT;
        float hr = length(hp);
        float ringR = 0.34 + fi * 0.155 + 0.025 * K * sin(fi * 2.0 + 1.0);
        float dr = abs(hr - ringR);
        if (dr < 0.07) {
          // local tangent angle on the ring plane
          vec3 refUp = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 uAxis = normalize(cross(refUp, n));
          vec3 vAxis = cross(n, uAxis);
          float ang = atan(dot(hp, vAxis), dot(hp, uAxis) + 1e-5) + t * (0.35 + 0.15 * fi);
          float seg = 0.55 + 0.45 * sin(ang * (8.0 + 4.0 * fi));
          float arcMask = smoothstep(0.18, 0.55, seg);
          float line = exp(-dr * 135.0) * (1.2 + 1.1 * K * S + 0.6 * uMid);
          float glow = exp(-dr * 28.0) * 0.32 * arcMask;
          // depth occlusion behind star sphere
          float front = (hitT < bProj || starDist > starR) ? 1.0 : 0.12;
          vec3 rc = pal(fi * 0.21 + ang * 0.159 + t * 0.03);
          col += rc * (line * (0.55 + 0.65 * arcMask) + glow) * front * (0.7 + 0.6 * E);
        }
      }
    }
  }
  col += dropBurst(p, vec2(0.0));
  col += pal(starDist * 2.0) * shock(starDist) * 1.7;
`;

// 19. Shinkai Twilight Train Reflection — headphone girl by twilight train window looking at sunset sea
const EO_TWILIGHT_TRAIN_HELPERS = `
float eo19Limb(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float eo19GirlD(vec2 p, float t, float bass, out float earMask) {
  vec2 gp = p - vec2(0.29, -0.16);
  float sway = 0.004 * sin(t * 1.35) + 0.005 * bass;
  // Sweater/coat torso & upper chest leaning gently toward carriage window
  float lowerTorso = eo19Limb(gp, vec2(0.052, -0.24), vec2(0.022, -0.02), 0.114, 0.064);
  float upperBack = eo19Limb(gp, vec2(0.022, -0.08), vec2(0.002, 0.024 + sway * 0.4), 0.062, 0.040);
  float torso = smin(lowerTorso, upperBack, 0.024);
  // Relaxed bent two-segment arm resting naturally down on the window sill
  float upperArm = eo19Limb(gp, vec2(-0.010, 0.006 + sway * 0.4), vec2(-0.066, -0.078), 0.025, 0.019);
  float forearm = eo19Limb(gp, vec2(-0.066, -0.078), vec2(-0.148, -0.104), 0.019, 0.013);
  float hand = length(gp - vec2(-0.155, -0.102)) - 0.013;
  float arm = smin(smin(upperArm, forearm, 0.010), hand, 0.006);
  // Slender anime neck
  float neck = eo19Limb(gp, vec2(0.005, 0.015), vec2(-0.008, 0.090 + sway), 0.018, 0.013);
  // Refined Makoto Shinkai 3/4 side-profile head facing left (-x) toward setting sun
  vec2 hp = gp - vec2(-0.015, 0.128 + sway);
  float cranium = length(vec2((hp.x - 0.005) * 1.03, hp.y - 0.006)) - 0.047;
  float jaw = eo19Limb(hp, vec2(0.002, -0.002), vec2(-0.028, -0.042), 0.030, 0.010);
  float cheek = eo19Limb(hp, vec2(-0.018, 0.016), vec2(-0.036, -0.018), 0.016, 0.011);
  float nose = eo19Limb(hp, vec2(-0.035, 0.002), vec2(-0.045, -0.010), 0.005, 0.002);
  float head = smin(smin(cranium, jaw, 0.010), smin(cheek, nose, 0.006), 0.005);
  // Sleek flowing anime bob hair + delicate forehead bangs + curved wind strands
  float hairCrown = length(vec2((hp.x - 0.012) * 0.98, hp.y - 0.010)) - 0.050;
  float hairBack = eo19Limb(hp, vec2(0.022, 0.012), vec2(0.044, -0.072), 0.034, 0.015);
  float hairTip = eo19Limb(hp, vec2(0.044, -0.072), vec2(0.022, -0.104), 0.015, 0.004);
  float bangs = eo19Limb(hp, vec2(-0.010, 0.044), vec2(-0.044, 0.014), 0.015, 0.004);
  float sideLock = eo19Limb(hp, vec2(0.002, 0.012), vec2(-0.008, -0.068), 0.013, 0.004);
  float fl = 0.008 * sin(t * 2.8) + 0.007 * bass;
  vec2 swp = vec2(hp.x, hp.y + max(hp.x - 0.02, 0.0) * max(hp.x - 0.02, 0.0) * 4.2);
  float strand1 = eo19Limb(swp, vec2(0.032, 0.004), vec2(0.086 + fl, -0.028), 0.009, 0.002);
  float strand2 = eo19Limb(swp, vec2(0.032, -0.024), vec2(0.078 + fl * 0.7, -0.062), 0.007, 0.002);
  float hair = smin(smin(hairCrown, smin(hairBack, hairTip, 0.010), 0.012),
                    smin(smin(bangs, sideLock, 0.008), min(strand1, strand2), 0.008), 0.010);
  // Subtle over-ear headphone silhouette hugging crown & ear (solid, zero white rings)
  float band = sdArc(rot(-0.18) * (hp - vec2(0.004, 0.004)), vec2(sin(1.10), cos(1.10)), 0.053, 0.005);
  float earcup = length((hp - vec2(0.012, -0.005)) * vec2(1.15, 0.90)) - 0.018;
  earMask = smoothstep(0.003, -0.003, min(band, earcup));
  float body = smin(smin(torso, arm, 0.018), neck, 0.016);
  float fig = smin(body, smin(head, hair, 0.008), 0.012);
  return smin(fig, min(band, earcup), 0.005);
}
`;

const EO_TWILIGHT_TRAIN = `
  p /= 1.0 + 0.05 * K + 0.04 * uBass;
  float hor = -0.05;
  // Twilight sunset gradient sky
  vec3 sky = mix(P3 * 0.45 + P2 * 0.25, P1 * 0.18 + P0 * 0.08, smoothstep(hor, 0.24, p.y));
  sky = mix(sky, P0 * 0.025, smoothstep(0.2, 0.58, p.y));
  vec2 sun = vec2(-0.18, 0.09);
  float rs = length(p - sun);
  sky += P4 * (1.45 * smoothstep(0.085, 0.072, rs) + 0.35 * exp(-rs * 5.8)) * (1.0 + 0.4 * K * S);
  float cl = smoothstep(0.55, 0.85, vnoise(vec2(p.x * 3.5 + t * 0.12, p.y * 12.0)));
  sky += mix(P3, P4, 0.4) * cl * smoothstep(hor, hor + 0.18, p.y) * smoothstep(0.42, 0.14, p.y) * (0.28 + 0.22 * K);
  // Shimmering twilight ocean below horizon
  vec3 sea = mix(P1 * 0.12 + P0 * 0.07, P0 * 0.025, smoothstep(hor, -0.42, p.y));
  float dy = max(hor - p.y, 0.002);
  float wave = 0.5 + 0.5 * sin(dy * 110.0 / (dy + 0.12) - t * 3.2 - uBass * 2.8 + sin(p.x * 7.0 + t * 1.5) * 0.8);
  float sunRefl = pow(max(wave, 0.0), 5.0) * exp(-abs(p.x - sun.x) * (2.6 + dy * 8.0)) * exp(-dy * 2.4);
  sea += mix(P3, P4, 0.55) * sunRefl * (1.5 + 0.8 * K * S);
  vec3 view = mix(sea, sky, step(hor, p.y));
  // Rushing catenary poles outside carriage window
  float speed = 2.6 + 2.4 * E + 1.4 * uBass;
  float poleX = fract(p.x * 0.85 + t * speed * 0.45) - 0.5;
  float pole = smoothstep(0.012, 0.004, abs(poleX));
  float wire = smoothstep(0.004, 0.001, abs(p.y - 0.24 - 0.03 * cos(poleX * 6.2831)));
  view = mix(view, P0 * 0.025, max(pole * step(-0.22, p.y), wire) * 0.88);
  // Carriage window frame (panoramic twilight glass)
  float winBox = sdb(p - vec2(0.0, 0.04), vec2(0.68, 0.28)) - 0.03;
  float mullion = abs(p.x + 0.22) - 0.012;
  float inGlass = aaFill(winBox) * (1.0 - aaFill(mullion));
  vec3 interior = P0 * 0.016 + P2 * 0.025 * smoothstep(-0.35, 0.25, p.y);
  float glassSpark = exp(-length(p - vec2(0.32, 0.18)) * 9.0) * (0.1 + 0.18 * K * S);
  vec3 col = mix(interior, view + P3 * glassSpark, inGlass);
  col += P3 * exp(-abs(winBox) * 125.0) * (0.35 + 0.5 * K * S);
  // Anatomically proportioned anime 3/4 side-profile girl silhouette looking out at sunset sea
  float earMask = 0.0;
  float girl = eo19GirlD(p, t, uBass, earMask);
  float gMask = aaFill(girl);
  // Solid opaque dark interior with subtle ambient depth & dark-toned headphone cue (<= 0.12, zero rings)
  vec3 darkGirl = mix(P0 * 0.008, P0 * 0.014 + P1 * 0.018, clamp(0.5 + (p.y + 0.15) * 1.4, 0.0, 1.0));
  darkGirl = mix(darkGirl, P0 * 0.020 + P2 * 0.035, earMask * 0.12);
  col = mix(col, darkGirl, gMask);
  // Strictly exterior warm golden sunset directional rim-light (d >= 0)
  if (girl > -0.002 && girl < 0.05) {
    float dummy = 0.0;
    vec2 e = vec2(0.0015, 0.0);
    vec2 gn = normalize(vec2(
      eo19GirlD(p + e.xy, t, uBass, dummy) - eo19GirlD(p - e.xy, t, uBass, dummy),
      eo19GirlD(p + e.yx, t, uBass, dummy) - eo19GirlD(p - e.yx, t, uBass, dummy)
    ) + 1e-6);
    vec2 sunDir = normalize(sun - p);
    float rimMask = smoothstep(-0.0005, 0.0025, girl);
    float facing = pow(max(dot(gn, sunDir), 0.0), 1.3);
    float rim = rimMask * facing * (exp(-max(girl, 0.0) * 165.0) * 1.35 + exp(-max(girl, 0.0) * 58.0) * 0.14);
    col += mix(P3, P4, 0.6) * rim * (0.9 + 0.75 * K * S);
  }
  col += dropBurst(p, sun);
  col += pal(p.x * 0.4 + 0.2) * shock(rs) * 1.4;
`;

// 20. Prism Flower Mandala — nested analytical polar rose petals with dispersion rims
const EO_PRISM_FLOWER = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  vec3 col = P0 * 0.03;
  // 4 nested blooming petal tiers
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float petals = 6.0 + fi * 2.0;
    float spin = t * (0.18 - 0.06 * fi) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
    float wave = 0.55 + 0.45 * cos(a * petals + spin + sin(r * 8.0 - t) * 0.25);
    float baseR = (0.12 + fi * 0.115) * (1.0 + 0.14 * K + 0.08 * uBass + 0.16 * D);
    float rad = baseR * wave;
    float d = abs(r - rad);
    float fillM = smoothstep(rad + 0.01, rad - 0.04, r) * 0.16;
    float rim = exp(-d * 85.0) * (1.35 + 1.15 * K * S);
    vec3 pc = pal(fi * 0.24 + a * 0.159 + t * 0.04);
    vec3 disp = vec3(
      exp(-abs(r - (rad + 0.006)) * 85.0),
      exp(-d * 85.0),
      exp(-abs(r - (rad - 0.006)) * 85.0)
    );
    col += pc * fillM * (0.7 + 0.5 * E) + pc * rim * 0.75 + disp * pc * 0.55;
  }
  // glowing crystal stamen core
  col += P4 * exp(-r * 16.0) * (1.8 + 1.4 * K * S + 1.2 * D);
  col += dropBurst(q, vec2(0.0));
  col += pal(a * 0.159 + r) * shock(r) * 1.9;
`;

// 21. Starlight Harp Wave Strings — plucked resonant cosmic strings across bass/mid/high
const EO_HARP_STRINGS = `
  vec3 col = P0 * 0.018;
  float r0 = length(p);
  col += P1 * 0.022 * exp(-r0 * 3.0) * (0.5 + 0.5 * E);
  // 11 luminous resonant strings
  for (int i = 0; i < 11; i++) {
    float fi = float(i);
    float u = fi / 10.0;
    float x0 = (u - 0.5) * 1.12;
    float band = mix(uBass, mix(uMid, uHigh, smoothstep(0.35, 0.9, u)), smoothstep(0.1, 0.75, u));
    float modeN = 1.0 + mod(fi, 3.0);
    float env = cos(clamp(p.y * 2.6, -1.5708, 1.5708));
    float vib = sin(p.y * (7.0 + 4.0 * modeN) + t * (10.0 + 3.0 * fi))
              * (0.004 + 0.032 * band + 0.02 * K * (1.0 - abs(u - 0.5))) * max(env, 0.0);
    float d = abs(p.x - (x0 + vib));
    float strCore = exp(-d * 195.0) * (0.75 + 1.25 * band + 0.75 * K * S) * smoothstep(0.42, 0.34, abs(p.y));
    float strHalo = exp(-d * 68.0) * (0.12 + 0.28 * band + 0.14 * E) * smoothstep(0.42, 0.34, abs(p.y));
    vec3 sc = pal(u * 0.85 + t * 0.03);
    col += sc * strHalo + mix(sc, P4, 0.6) * strCore;
    // luminous pluck node sliding along each string
    float ny = sin(t * (0.8 + 0.15 * fi) + fi * 1.7) * 0.26;
    float nd = length(p - vec2(x0 + vib, ny));
    col += P4 * exp(-nd * 52.0) * (0.45 + 0.95 * band + 0.75 * K * S);
  }
  // subtle celestial harp arch frame at top & bottom
  float archMask = smoothstep(0.62, 0.54, abs(p.x));
  float topArc = abs(p.y - (0.36 + 0.07 * cos(p.x * 1.8)));
  float botArc = abs(p.y + (0.36 + 0.05 * cos(p.x * 1.8)));
  col += P3 * (exp(-topArc * 90.0) + exp(-botArc * 90.0)) * archMask * (0.45 + 0.5 * K * S);
  col += dropGlow(p);
  col += pal(p.x * 0.5 + 0.3) * shock(r0) * 1.4;
`;

// 22. Bioluminescent Jellyfish Drift — translucent pulsing bells & glowing tentacles
const EO_JELLYFISH = `
  p /= 1.0 + 0.06 * K + 0.04 * uBass;
  vec3 col = mix(P0 * 0.028, P0 * 0.065 + P1 * 0.025, smoothstep(-0.5, 0.6, p.y));
  // ascending deep-sea bioluminescent plankton
  vec2 pg = p * 24.0 - vec2(0.0, t * 0.6);
  float ph = hash21(floor(pg));
  col += pal(ph * 4.0) * step(0.95, ph) * exp(-length(fract(pg) - 0.5) * 9.5) * (0.6 + 0.7 * uHigh + 0.5 * K);
  // 5 graceful drifting jellyfish
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float h = hash11(fi * 6.3 + 2.0);
    float scale = i == 0 ? 1.0 : (0.55 + 0.35 * h);
    float driftY = fract(h * 2.3 + t * (0.06 + 0.025 * h)) * 1.3 - 0.65;
    vec2 center = i == 0
      ? vec2(0.08 * sin(t * 0.5), 0.05 + 0.06 * cos(t * 0.7))
      : vec2((h - 0.5) * 1.35 + 0.08 * sin(t * 0.6 + fi), driftY);
    // rhythmic propulsion contraction synced to beat phase
    float pulse = sin(uBeatPhase * 6.2831853 - fi * 0.8) * 0.5 + 0.5;
    float squeeze = 1.0 + 0.14 * pulse + 0.1 * K;
    vec2 jp = rot(sin(t * 0.5 + fi) * 0.14) * ((p - center) / max(scale, 0.2));
    vec2 bp = vec2(jp.x * squeeze, jp.y / max(squeeze * 0.92, 0.5));
    // bell dome SDF
    float dome = max(length(bp) - 0.13, -bp.y - 0.02);
    float rimWave = 0.012 * sin(bp.x * 38.0 + t * 2.0);
    dome = max(dome, -bp.y - 0.015 + rimWave);
    float inBell = smoothstep(0.01, -0.008, dome);
    float bellEdge = exp(-abs(dome) * 85.0);
    float organ = exp(-length(bp - vec2(0.0, 0.045)) * 22.0);
    vec3 jc = pal(fi * 0.22 + t * 0.04);
    col += jc * (inBell * 0.32 + bellEdge * 0.95) * (0.75 + 0.6 * E + 0.65 * K * S);
    col += P4 * organ * (1.1 + 0.9 * K * S);
    // 4 undulating tentacles per jellyfish
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float tx = (fk - 1.5) * 0.036;
      float tLen = 0.26 + 0.06 * sin(fk * 2.1);
      if (jp.y < 0.0 && jp.y > -tLen && abs(jp.x) < 0.16) {
        float sway = sin(jp.y * 14.0 - t * 3.2 + fi + fk) * (0.016 + 0.02 * uBass) * (-jp.y / tLen);
        float td = abs(jp.x - (tx + sway));
        float fade = smoothstep(-tLen, -0.02, jp.y);
        col += mix(jc, P4, 0.4) * exp(-td * 120.0) * fade * (0.6 + 0.65 * K * S + 0.4 * uMid);
      }
    }
  }
  col += dropBurst(p, vec2(0.0, 0.05));
  col += pal(length(p) * 1.6) * shock(length(p)) * 1.6;
`;

// 23. Golden Hour Cloud-Sea Horizon — bounded 22-step volumetric 3D cloud-sea flyover (NO fbm inside loop!)
const EO_CLOUD_SEA_HELPER = `
float cloudField(vec3 q, float t) {
  vec3 w = q * vec3(0.65, 1.35, 0.55) + vec3(0.0, 0.0, t * 0.6);
  float g = sin(w.x * 1.7 + cos(w.z * 1.3)) + cos(w.z * 1.9 - sin(w.x * 1.4));
  float g2 = sin(w.x * 3.8 - w.z * 3.1) * 0.4;
  return 0.5 + 0.28 * g + 0.22 * g2;
}
`;
const EO_CLOUD_SEA = `
  vec3 col = mix(P3 * 0.14 + P1 * 0.08, P0 * 0.018, smoothstep(-0.04, 0.36, p.y));
  vec2 sun = vec2(0.0, 0.12);
  float rs = length(p - sun);
  float sunR = 0.068 * (1.0 + 0.12 * K + 0.07 * uBass);
  col += P4 * (1.9 * smoothstep(sunR, sunR * 0.78, rs) + 0.38 * exp(-rs * 5.8)) * (0.95 + 0.5 * K * S);
  // bounded volumetric cloud-sea raymarch (22 steps, early-out, zero fbm inside loop)
  vec3 ro = vec3(0.0, 0.58 - 0.06 * K, t * 1.4);
  vec3 rd = normalize(vec3(p.x, p.y - 0.06, 1.35));
  vec3 sunDir = normalize(vec3(0.0, 0.18, 1.0));
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float maxDist = 14.0;
  float st = 0.52;
  if (rd.y < 0.06) {
    float marchT = 1.2;
    for (int i = 0; i < 22; i++) {
      if (trans < 0.06 || marchT > maxDist) break;
      vec3 pos = ro + rd * marchT;
      if (pos.y < 0.18 && pos.y > -1.35) {
        float d = cloudField(pos, t);
        float heightProfile = smoothstep(-1.25, -0.35, pos.y) * smoothstep(0.18, -0.15, pos.y);
        float dens = smoothstep(0.58, 0.98, d) * heightProfile;
        if (dens > 0.015) {
          float sunLit = smoothstep(-0.5, 0.08, pos.y) * (0.45 + 0.55 * max(dot(rd, sunDir), 0.0));
          vec3 cDark = P0 * 0.028 + P1 * 0.04;
          vec3 cLit = mix(P3, P4, 0.5) * (0.85 + 0.38 * K * S + 0.3 * uBass);
          vec3 sampleCol = mix(cDark, cLit, sunLit);
          float alpha = dens * 0.44;
          acc += trans * sampleCol * alpha;
          trans *= (1.0 - alpha);
        }
      }
      marchT += st;
    }
  }
  col = col * trans + acc;
  // subtle cloud-top silver lining glow near sun
  col += mix(P3, P4, 0.6) * exp(-rs * 3.5) * (0.14 + 0.25 * E) * (1.0 - trans);
  col += dropBurst(p, sun);
  col += pal(rs * 1.8) * shock(rs) * 1.6;
`;

// 24. Cosmic Butterfly Attractor — harmonic butterfly-wing luminous orbital ribbons
const EO_BUTTERFLY = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  vec3 col = P0 * 0.03;
  float r = length(q);
  // mirror symmetry + gentle wing flap compression
  float flap = 0.85 + 0.22 * sin(uBeatPhase * 6.2831853) + 0.14 * K;
  vec2 w = vec2(abs(q.x) / max(flap, 0.4), q.y);
  float wa = atan(w.y, w.x + 1e-5);
  float wr = length(w);
  // 4 layered harmonic butterfly-wing curves
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ph = t * (0.45 + 0.12 * fi) + fi * 0.6;
    float wingEnv = 0.24 * (1.0 + 0.12 * fi)
      * (0.52 + 0.48 * sin(wa * 2.0 + 0.45) + 0.25 * cos(wa * 4.0 - 0.8) + 0.12 * sin(ph));
    // pinch at center body
    wingEnv *= smoothstep(0.03, 0.26, abs(w.x) + 0.15 * abs(w.y));
    float d = abs(wr - wingEnv);
    float line = exp(-d * (85.0 - 15.0 * fi)) * (1.1 + 0.9 * K * S + 0.5 * uBass);
    float vein = pow(max(0.5 + 0.5 * sin(wa * 18.0 + wr * 14.0 - t * 1.5), 0.0), 4.0)
               * smoothstep(wingEnv, wingEnv * 0.45, wr) * 0.28;
    vec3 bc = pal(fi * 0.23 + wa * 0.2 + t * 0.04);
    col += bc * (line + vein * (0.5 + E));
  }
  // luminous butterfly body & antennae
  float body = exp(-length(vec2(q.x * 12.0, q.y * 2.6)) * 14.0);
  col += P4 * body * (1.5 + 1.1 * K * S);
  // wingtip stardust
  vec2 sg = q * 34.0;
  float sh = hash21(floor(sg));
  col += pal(sh * 5.0) * step(0.955, sh) * exp(-length(fract(sg) - 0.5) * 9.0) * (0.6 + 0.9 * uHigh + 0.5 * K);
  col += dropBurst(q, vec2(0.0));
  col += pal(r * 2.0 - t * 0.2) * shock(r) * 1.7;
`;

// 25. Dreamcatcher Astral Threads — nested geometric chord webs & hanging luminous charms
const EO_DREAMCATCHER = `
  vec2 q = p / (1.0 + 0.07 * K + 0.05 * uBass);
  vec2 c = vec2(0.0, 0.09);
  vec2 d = q - c;
  float r = length(d);
  float a = atan(d.y, d.x + 1e-5);
  vec3 col = P0 * 0.03;
  col += P2 * 0.06 * exp(-r * 2.6) * (0.5 + 0.6 * E);
  // outer wooden/gold hoop + glowing inner rings
  float hoop = abs(r - 0.31);
  col += mix(P3, P4, 0.5) * exp(-hoop * 115.0) * (1.6 + 1.2 * K * S);
  // 3 nested astral web tiers formed by rotated straight-chord polygons
  float minThread = 9.0;
  for (int tier = 0; tier < 3; tier++) {
    float ft = float(tier);
    float ringR = 0.295 - ft * 0.085;
    float spin = t * (0.14 + 0.06 * ft) * (mod(ft, 2.0) < 0.5 ? 1.0 : -1.0);
    float nPts = 8.0;
    float sec = 6.2831853 / nPts;
    float la = mod(a + spin, sec) - sec * 0.5;
    // analytical distance to chord spanning [-sec/2, +sec/2] on circle of radius ringR
    float chordDist = abs(r * cos(la) - ringR * cos(sec * 0.5));
    float thread = abs(chordDist);
    vec3 tc = pal(ft * 0.28 + a * 0.159 + t * 0.03);
    col += tc * exp(-thread * 135.0) * smoothstep(ringR + 0.02, ringR * 0.45, r) * (0.75 + 0.85 * K * S + 0.4 * uMid);
    minThread = min(minThread, thread);
  }
  // glowing center gem
  col += P4 * exp(-r * 22.0) * (1.7 + 1.3 * K * S + 1.1 * D);
  // 3 hanging feather charms swaying to uBass
  for (int i = 0; i < 3; i++) {
    float fi = float(i) - 1.0;
    vec2 anchor = c + vec2(fi * 0.17, -sqrt(max(0.31 * 0.31 - (fi * 0.17) * (fi * 0.17), 0.0)));
    float sway = sin(t * 1.7 + fi * 1.4) * (0.12 + 0.14 * uBass) + K * 0.14 * fi;
    vec2 cp = rot(sway) * (q - anchor);
    float cord = sdseg(cp, vec2(0.0), vec2(0.0, -0.09));
    float charm = length(vec2(cp.x * 2.1, (cp.y + 0.15) * 0.65)) - 0.038;
    col += P4 * exp(-cord * 160.0) * 0.7;
    vec3 cc = pal(0.2 + fi * 0.25 + t * 0.04);
    col += cc * (smoothstep(0.01, -0.005, charm) * 0.55 + exp(-abs(charm) * 100.0) * 1.1) * (0.7 + 0.7 * K * S);
  }
  col += dropBurst(q, c);
  col += pal(a * 0.159 + r) * shock(r) * 1.6;
`;

// 26. Shooting-Star Wishing Well — celestial reflection pool, wish meteors & concentric ripples (uses mkFull + H)
const EO_WISHING_WELL = `
void main() {
  ${H}
  float t = uTime;
  float D = uDropImpulse;
  float K = uBeatPulse;
  float E = clamp(uEnergy, 0.0, 1.0);
  float S = sf();
  p *= 1.0 - 0.05 * K * K - 0.06 * D;
  vec2 c = vec2(0.0, -0.02);
  vec2 q = p - c;
  float r = length(q * vec2(1.0, 1.25));
  float a = atan(q.y, q.x + 1e-5);
  vec3 col = P0 * 0.03;
  // twilight stone well rim & outer fireflies
  float wellR = 0.42;
  float inPool = smoothstep(wellR, wellR - 0.015, r);
  float rim = exp(-abs(r - wellR) * 85.0);
  // reflected Milky Way vortex + ripple rings inside pool
  float rip = sin(r * 48.0 - t * 3.4 - uBeatPhase * 6.2831853) * 0.5 + 0.5;
  float ripPulse = exp(-abs(r - fract(uBeatPhase) * wellR) * 45.0) * (1.0 - fract(uBeatPhase));
  float swirl = 0.5 + 0.5 * sin(a * 3.0 + log(max(r, 0.03)) * 2.5 - t * 0.4);
  vec3 poolCol = P0 * 0.05 + mix(P1, P2, swirl) * (0.28 + 0.35 * E) * exp(-r * 1.6);
  poolCol += P3 * pow(max(rip, 0.0), 4.0) * (0.22 + 0.35 * uBass);
  poolCol += P4 * ripPulse * (0.65 + 0.9 * K * S);
  // reflected shooting stars gliding across the water mirror
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float hs = hash11(fi * 4.3 + 1.7);
    float ph = fract(t * (0.32 + 0.14 * hs) + hs * 5.0);
    vec2 dir = normalize(vec2(1.0, -0.55 - 0.25 * hs));
    vec2 st = vec2(-0.32 + 0.22 * hs, 0.24 - 0.14 * fi * 0.35);
    vec2 hd = st + dir * ph * 0.58;
    float s = clamp(dot(q - hd, -dir) / 0.18, 0.0, 1.0);
    float d = length((q - hd) + dir * s * 0.18);
    float fade = smoothstep(0.0, 0.15, ph) * smoothstep(1.0, 0.75, ph);
    poolCol += mix(P4, pal(hs * 4.0), s) * exp(-d * 130.0) * (1.0 - s) * fade * (1.3 + 0.9 * K * S);
  }
  col = mix(col, poolCol, inPool);
  col += mix(P3, P4, 0.5) * rim * (1.1 + 0.9 * K * S);
  // ascending wish-sparks rising around the wishing well
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float h = hash11(fi * 7.1 + 3.3);
    float ph = fract(t * (0.14 + 0.08 * h) + h * 4.0);
    float ang = h * 6.2831853 + sin(t * 0.7 + fi) * 0.25;
    vec2 sp = c + vec2(cos(ang) * (0.18 + 0.32 * h), -0.18 + ph * 0.65);
    float sd = length(p - sp);
    float fade = smoothstep(0.0, 0.2, ph) * smoothstep(1.0, 0.7, ph);
    col += pal(h * 3.0 + t * 0.04) * exp(-sd * 48.0) * fade * (0.9 + 0.9 * K * S + 0.6 * uHigh);
  }
  col += dropBurst(p, c);
  col += pal(r * 2.0 + t * 0.1) * shock(r) * 1.8;
  col *= 1.0 - 0.12 * smoothstep(0.6, 1.0, E) * (1.0 - D);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// 27. AE Prism Harmonic Ribbon — prismatic multi-band ribbon + sparkle crest
const EO_AE_PRISM_RIBBON = `
  vec3 col = mix(P0 * 0.04, P1 * 0.07, smoothstep(-0.4, 0.55, p.y));
  float x01 = clamp(uv.x, 0.0, 1.0);
  float env = 0.22 + 0.78 * sin(x01 * 3.14159265);
  float sp0 = aeSpec(x01);
  float spL = aeSpec(clamp(x01 - 0.02, 0.0, 1.0));
  float spR = aeSpec(clamp(x01 + 0.02, 0.0, 1.0));
  float spec = 0.25 * spL + 0.5 * sp0 + 0.25 * spR;
  float pk = aePeak(x01);

  // 5 overlapping prismatic harmonic ribbons
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float bandX = clamp(x01 + (fi - 2.0) * 0.018, 0.0, 1.0);
    float bSpec = aeSpec(bandX);
    float yOff = (fi - 2.0) * 0.032;
    float wave = sin(p.x * (3.6 + fi * 0.7) - t * (1.2 + fi * 0.22)) * (0.02 + 0.035 * bSpec);
    float ribY = yOff + ((bSpec - 0.22) * 0.38 * (0.75 + 0.4 * K) + wave) * env;
    float d = abs(p.y - ribY);
    float w = max(fwidth(d), 0.002);
    float core = 1.0 - smoothstep(0.002, 0.002 + w * 1.5, d);
    float glow = exp(-d * (34.0 + fi * 4.0));
    vec3 rc = pal(fi * 0.18 + x01 * 0.6 + t * 0.04);
    col += rc * glow * (0.38 + 0.7 * bSpec + 0.35 * K * S);
    col += mix(rc, P4, 0.55) * core * (0.95 + 0.75 * K * S);
  }

  // Sparkle crest dots along peak envelope
  float crestY = (pk * 0.32 * (0.75 + 0.4 * K)) * env + 0.06;
  float cell = uv.x * 36.0;
  float cx = (floor(cell) + 0.5) / 36.0;
  float cPk = aePeak(cx);
  float cy = (cPk * 0.32 * (0.75 + 0.4 * K)) * (0.22 + 0.78 * sin(cx * 3.14159265)) + 0.06;
  float asp = uResolution.x / max(uResolution.y, 1.0);
  float dDot = length(vec2((uv.x - cx) * asp, p.y - cy));
  float starCross = exp(-abs((uv.x - cx) * asp) * 240.0) * exp(-abs(p.y - cy) * 65.0)
                  + exp(-abs(p.y - cy) * 240.0) * exp(-abs((uv.x - cx) * asp) * 65.0);
  col += P4 * (smoothstep(0.011, 0.003, dDot) + starCross * 0.75) * (0.4 + 1.1 * cPk + 0.6 * K * S);
  col += P3 * exp(-abs(p.y - crestY) * 120.0) * 0.35;
  col += dropGlow(p) * 0.75;
`;

// 28. AE Horizon Aurora Equalizer — Secret Sky horizon equalizer + aurora curtain
const EO_AE_HORIZON_AURORA = `
  float hor = -0.14;
  vec3 col = mix(P1 * 0.12 + P0 * 0.06, P0 * 0.025, smoothstep(hor, 0.58, p.y));

  // Secret Sky pastel aurora curtain driven by smoothed aeSpec
  float x01 = clamp(uv.x, 0.0, 1.0);
  float specSmooth = 0.25 * aeSpec(clamp(x01 - 0.025, 0.0, 1.0)) + 0.5 * aeSpec(x01) + 0.25 * aeSpec(clamp(x01 + 0.025, 0.0, 1.0));
  float curtainWave = sin(p.x * 4.2 + t * 0.55) * 0.06 + sin(p.x * 9.5 - t * 0.85) * 0.025;
  float aurBase = hor + 0.18 + curtainWave;
  float aurTop = aurBase + 0.16 + 0.26 * specSmooth * (0.7 + 0.5 * K);
  float inAur = smoothstep(aurBase - 0.04, aurBase + 0.06, p.y) * smoothstep(aurTop + 0.08, aurTop - 0.08, p.y);
  float raysA = 0.55 + 0.45 * sin(p.x * 28.0 + sin(p.y * 8.0 + t * 0.7) * 2.0 + t * 0.9);
  vec3 aurCol = pal(x01 * 0.75 + p.y * 0.35 + t * 0.03);
  col += aurCol * inAur * raysA * (0.35 + 0.75 * specSmooth + 0.35 * K * S) * step(hor, p.y);

  // 64-bar horizon equalizer + water reflection below horizon
  float nBars = 64.0;
  float bCoord = clamp((uv.x - 0.04) / 0.92, 0.0, 1.0) * nBars;
  float bx = (floor(bCoord) + 0.5) / nBars;
  float fx = abs(fract(bCoord) - 0.5);
  float inSpan = step(0.04, uv.x) * step(uv.x, 0.96);
  float bSpec = aeSpec(bx);
  float bPk = aePeak(bx);
  float barH = (0.01 + 0.28 * bSpec) * (0.8 + 0.35 * K + 0.25 * D);
  float pkH = (0.014 + 0.30 * bPk) * (0.8 + 0.35 * K + 0.25 * D);

  float dBarX = fx - 0.34;
  float wx = max(fwidth(dBarX), 0.02);
  float barX = (1.0 - smoothstep(-wx, wx, dBarX)) * inSpan;

  float dy = p.y - hor;
  float isWater = step(dy, 0.0);
  float absY = abs(dy);
  float wobble = isWater > 0.5 ? sin(absY * 110.0 - t * 3.0) * 0.01 : 0.0;
  float reflFade = isWater > 0.5 ? (0.48 * exp(-absY * 3.5)) : 1.0;

  float inBar = smoothstep(barH + 0.004, barH - 0.004, absY + wobble) * barX;
  vec3 barCol = mix(P2, mix(P3, P4, clamp(absY / max(barH, 0.01), 0.0, 1.0)), bx * 0.5);
  col += barCol * inBar * (0.95 + 0.85 * K * S) * reflFade;
  col += P4 * smoothstep(0.004, 0.0, abs(absY - pkH)) * barX * (1.3 + 0.8 * K * S) * reflFade;

  // Horizon shimmer line
  col += P4 * exp(-abs(dy) * 120.0) * (0.8 + 0.8 * K * S);
  col += dropGlow(p - vec2(0.0, hor)) * 0.75;
`;

export const SHADERS_EUPHORIC_EXT: ShaderMeta[] = [
  mk('euphoric_10', 'Aurora Silk Curtains', '極光の絹カーテン', 'euphoric', 'med', '', EO_AURORA_SILK),
  mk('euphoric_11', 'Cathedral Rose Window', '星彩の薔薇窓', 'euphoric', 'low', '', EO_ROSE_WINDOW),
  mk('euphoric_12', 'Harmonic Lissajous Ribbons', '調和のリサジュー光帯', 'euphoric', 'med', EO_LISSAJOUS_HELPER, EO_LISSAJOUS),
  mk('euphoric_13', 'Sky Lanterns Over Sea', '海上の天燈夜', 'euphoric', 'med', '', EO_SKY_LANTERNS),
  mk('euphoric_14', 'Diamond Dust Crystal Bokeh', 'ダイヤモンドダストの煌めき', 'euphoric', 'low', EO_DIAMOND_BOKEH_HELPER, EO_DIAMOND_BOKEH),
  mk('euphoric_15', 'Milky Way Spiral Nebula', '天の川・螺旋星雲', 'euphoric', 'med', '', EO_SPIRAL_NEBULA),
  mk('euphoric_16', 'Soap-Film Iridescence', 'シャボン膜の虹彩干渉', 'euphoric', 'low', EO_SOAP_FILM_HELPER, EO_SOAP_FILM),
  mk('euphoric_17', 'Angelic Feather Light Burst', '天使の羽根と光の奔流', 'euphoric', 'med', '', EO_ANGELIC_WINGS),
  mk('euphoric_18', 'Orbital Dyson Halo Rings', '軌道ダイソン・光輪群', 'euphoric', 'med', '', EO_DYSON_RINGS),
  mk('euphoric_19', 'Twilight Train Reflection', '黄昏電車の車窓反射', 'euphoric', 'med', EO_TWILIGHT_TRAIN_HELPERS, EO_TWILIGHT_TRAIN),
  mk('euphoric_20', 'Prism Flower Mandala', 'プリズム蓮華マンダラ', 'euphoric', 'low', '', EO_PRISM_FLOWER),
  mk('euphoric_21', 'Starlight Harp Strings', '星琴の共鳴弦', 'euphoric', 'low', '', EO_HARP_STRINGS),
  mk('euphoric_22', 'Bioluminescent Jellyfish Drift', '深海クラゲの蒼き舞', 'euphoric', 'med', '', EO_JELLYFISH),
  mk('euphoric_23', 'Golden Hour Cloud-Sea', '雲海の黄金彼方', 'euphoric', 'high', EO_CLOUD_SEA_HELPER, EO_CLOUD_SEA),
  mk('euphoric_24', 'Cosmic Butterfly Attractor', 'コズミック・バタフライ軌道', 'euphoric', 'low', '', EO_BUTTERFLY),
  mk('euphoric_25', 'Dreamcatcher Astral Threads', '星紡ぎのドリームキャッチャー', 'euphoric', 'med', '', EO_DREAMCATCHER),
  mkFull('euphoric_26', 'Shooting-Star Wishing Well', '流れ星の願い井戸', 'euphoric', 'med', EO_WISHING_WELL),
  mk('euphoric_27', 'AE Prism Harmonic Ribbon', 'プリズム調和リボン', 'euphoric', 'med', '', EO_AE_PRISM_RIBBON),
  mk('euphoric_28', 'AE Horizon Aurora Equalizer', '極光ホライゾンEQ', 'euphoric', 'med', '', EO_AE_HORIZON_AURORA),
];

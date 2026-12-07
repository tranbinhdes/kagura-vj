// KAGURA VJ - Shared GLSL ES 3.00 Prelude & Shader Builders for Pack Extensions.
// OUTPUT CONTRACT: LINEAR HDR (values may exceed 1.0). No clamp / tone-map here - compositor applies ACES once.
// All colors come from uPalette[5] (P0 dark base, P1 primary, P2 secondary, P3 accent, P4 highlight).
// Strobe-safe: flashes are localized and scaled by sf() / sflash() (uSafeStrobe); no full-screen flashing above 3 Hz.
import type { GpuCost, MoodId, ShaderMeta } from '../../shared/types';

export const PRELUDE = `#version 300 es
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
uniform float uBpm;
uniform float uBeatPhase;
uniform float uBass;
uniform float uMid;
uniform float uHigh;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uDropImpulse;
uniform float uIntensity;
uniform float uSafeStrobe;
uniform vec3 uPalette[5];
uniform sampler2D uAudioTex;
out vec4 fragColor;

#define P0 uPalette[0]
#define P1 uPalette[1]
#define P2 uPalette[2]
#define P3 uPalette[3]
#define P4 uPalette[4]

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v * 1.142857;
}
mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}
// Cycles through the 4 bright palette colours (1..4); P0 stays the dark base.
vec3 pal(float t) {
  float x = fract(t) * 4.0;
  int i = int(floor(x));
  int j = (i + 1) % 4;
  return mix(uPalette[1 + i], uPalette[1 + j], smoothstep(0.0, 1.0, fract(x)));
}
// Linear HDR finish: gentle vignette + intensity + dithering only. NO clamp, NO tone-map.
vec3 finish(vec3 c, vec2 uv) {
  float v = smoothstep(1.2, 0.25, length(uv - 0.5) * 1.4);
  c *= mix(0.6, 1.0, v);
  c *= mix(0.55, 1.0, uIntensity);
  c += (hash21(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) / 255.0;
  return max(c, vec3(0.0));
}
// SafeStrobe multiplier + SDF / audio helpers
float sf() { return mix(1.0, 0.35, uSafeStrobe); }
float sflash() { return sf(); }
float sdb(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdBox(vec2 p, vec2 b) { return sdb(p, b); }
float sdseg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}
float seg(vec2 p, vec2 a, vec2 b) { return sdseg(p, a, b); }
float sdTri(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}
float sdBox3(vec3 p, vec3 b) {
  vec3 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(max(d.x, d.y), d.z), 0.0);
}
float fill(float d, float w) { return 1.0 - smoothstep(0.0, max(w, 1e-5), d); }
// Smooth minimum & anti-aliased SDF primitives (Inigo Quilez)
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 1e-5);
  return min(a, b) - h * h * k * 0.25;
}
float aaFill(float d) {
  float w = max(fwidth(d), 1e-4);
  return 1.0 - smoothstep(-w, w, d);
}
float sdOrientedBox(vec2 p, vec2 a, vec2 b, float th) {
  float l = length(b - a);
  vec2 d = (b - a) / max(l, 1e-5);
  vec2 q = p - (a + b) * 0.5;
  q = mat2(d.x, -d.y, d.y, d.x) * q;
  q = abs(q) - vec2(l * 0.5, th);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
float sdTrapezoid(vec2 p, float r1, float r2, float he) {
  vec2 k1 = vec2(r2, he);
  vec2 k2 = vec2(r2 - r1, 2.0 * he);
  p.x = abs(p.x);
  vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
  vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / max(dot(k2, k2), 1e-6), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float sdParallelogram(vec2 p, float wi, float he, float sk) {
  vec2 e = vec2(sk, he);
  p = (p.y < 0.0) ? -p : p;
  vec2 w = p - e; w.x -= clamp(w.x, -wi, wi);
  vec2 d = vec2(dot(w, w), -w.y);
  float s = p.x * e.y - p.y * e.x;
  p = (s < 0.0) ? -p : p;
  vec2 v = p - vec2(wi, 0.0); v -= e * clamp(dot(v, e) / max(dot(e, e), 1e-6), -1.0, 1.0);
  d = min(d, vec2(dot(v, v), wi * he - abs(s)));
  return sqrt(d.x) * sign(-d.y);
}
float sdUnevenCapsule(vec2 p, float r1, float r2, float h) {
  p.x = abs(p.x);
  float b = (r1 - r2) / max(h, 1e-5);
  float a = sqrt(max(1.0 - b * b, 0.0));
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a * h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}
float sdCutDisk(vec2 p, float r, float h) {
  float w = sqrt(max(r * r - h * h, 0.0));
  p.x = abs(p.x);
  float s = max((h - r) * p.x * p.x + w * w * (h + r - 2.0 * p.y), h * p.x - w * p.y);
  return (s < 0.0) ? length(p) - r : (p.x < w) ? h - p.y : length(p - vec2(w, h));
}
float sdArc(vec2 p, vec2 sc, float ra, float rb) {
  p.x = abs(p.x);
  return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * ra) : abs(length(p) - ra)) - rb;
}
float sdVesica(vec2 p, float r, float d) {
  p = abs(p);
  float b = sqrt(max(r * r - d * d, 0.0));
  return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
float sdMoon(vec2 p, float d, float ra, float rb) {
  p.y = abs(p.y);
  float a = (ra * ra - rb * rb + d * d) / max(2.0 * d, 1e-5);
  float b = sqrt(max(ra * ra - a * a, 0.0));
  if (d * (p.x * b - p.y * a) > d * d * max(b - p.y, 0.0))
    return length(p - vec2(a, b));
  return max((length(p) - ra), -(length(p - vec2(d, 0.0)) - rb));
}
// Expanding localized drop ring: bright at radius r equal to the shock front.
float shock(float r) {
  float w = (r - (1.0 - uDropImpulse) * 1.6) * 6.0;
  return uDropImpulse * exp(-w * w) * mix(1.0, 0.6, uSafeStrobe);
}
float kick() { return uBeatPulse * uBeatPulse; }
float beatT() { return uTime * uBpm / 60.0; }
float build() { return smoothstep(0.3, 1.0, uEnergy); }
// Localized drop flash + expansion (never full-screen white).
vec3 dropGlow(vec2 p) {
  return P4 * (uDropImpulse * sf() * 1.6) * exp(-length(p) * 3.2);
}
// Seamless angular god-ray noise around a light centre (0..1).
float rays(vec2 q, float n, float t) {
  vec2 d = q / (length(q) + 1e-4);
  return vnoise(d * n + vec2(t, -t * 0.7));
}
// Neon KIFS fold (thin emissive lines).
vec3 kifs(vec2 p, float tw) {
  vec3 acc = vec3(0.0);
  float s = 1.0;
  for (int i = 0; i < 6; i++) {
    p = abs(p) - vec2(0.45 + 0.1 * uMid, 0.3);
    p *= rot(0.4 + tw + uBass * 0.2);
    p *= 1.35;
    s *= 1.35;
    float d = abs(length(p) - 0.5) / s;
    acc += mix(P1, P3, fract(float(i) * 0.37)) * 0.004 / (d + 0.004);
  }
  return acc;
}
// Glowing neon dual-ribbon soundwave + mini EQ spectrum bars along y = y0.
vec3 musicWave(vec2 p, float y0, float amp) {
  float env = 0.42 + 0.58 * cos(clamp(p.x * 1.35, -1.5708, 1.5708));
  float bt = uTime * (3.0 + 1.4 * clamp(uEnergy, 0.0, 1.0));
  float wB = sin(p.x * 5.2 - bt * 1.35) * (0.28 + 0.95 * uBass + 0.5 * uBeatPulse);
  float wM = sin(p.x * 12.5 + bt * 2.05) * (0.16 + 0.68 * uMid);
  float wH = sin(p.x * 27.0 - bt * 3.4) * (0.08 + 0.5 * uHigh);
  float y1 = y0 + (wB + wM + wH) * amp * env;
  float y2 = y0 + (-wB * 0.68 + wM * 0.82 - wH * 0.85) * amp * 0.72 * env;
  float d1 = abs(p.y - y1);
  float d2 = abs(p.y - y2);
  float bx = floor((p.x + 1.2) * 22.0);
  float bh = hash21(vec2(bx, 4.7));
  float band = mix(uBass, mix(uMid, uHigh, smoothstep(0.35, 0.9, bh)), smoothstep(0.1, 0.75, bh));
  float barH = (0.012 + (0.085 + 0.075 * uBeatPulse) * band * (0.65 + 0.35 * sin(uTime * 4.5 + bx * 1.3))) * (amp / 0.075) * env;
  float barX = smoothstep(0.38, 0.16, abs(fract((p.x + 1.2) * 22.0) - 0.5));
  float barM = barX * smoothstep(barH, 0.0, abs(p.y - y0));
  float react = 0.75 + 0.85 * uBeatPulse * sf() + 0.55 * uBass + 0.65 * uDropImpulse * sf();
  vec3 c = P4 * (0.002 / (d1 + 0.0018)) * 0.9 * react;
  c += P3 * exp(-d1 * 38.0) * 0.65 * react;
  c += P2 * (0.0015 / (d2 + 0.0022)) * 0.7 * react;
  c += pal(bx * 0.06 + uTime * 0.05) * barM * (0.5 + 0.9 * band) * react;
  return c;
}
// 64-band After Effects spectrum & peak-hold samplers (uAudioTex 64x2 R8).
float aeSpec(float x) {
  return texture(uAudioTex, vec2(clamp(x, 0.0, 1.0), 0.25)).r;
}
float aePeak(float x) {
  return texture(uAudioTex, vec2(clamp(x, 0.0, 1.0), 0.75)).r;
}
// Smooth concentric pulse halo + expanding bass ripple around focal point c.
vec3 beatRing(vec2 p, vec2 c, float baseR) {
  vec2 q = p - c;
  float r = length(q);
  float R = baseR * (1.0 + 0.14 * uBeatPulse + 0.1 * uBass);
  float dr = abs(r - R);
  float ph = fract(uTime * max(uBpm, 60.0) / 120.0);
  float ripR = baseR + ph * (0.42 + 0.34 * uBass);
  float rip = exp(-abs(r - ripR) * 42.0) * (1.0 - ph) * (0.35 + 0.85 * uBass + 0.65 * uBeatPulse) * sf();
  vec3 col = mix(P3, P4, 0.55) * (0.0017 / (dr + 0.0022)) * (0.55 + 0.9 * uBeatPulse * sf() + 0.45 * clamp(uEnergy, 0.0, 1.0));
  col += pal(ph + 0.25) * rip * 1.15;
  return col;
}
// Localized drop petal/sparkle burst + ambient beat sparkles around focal point c.
vec3 dropBurst(vec2 p, vec2 c) {
  float dr = uDropImpulse;
  float k = uBeatPulse;
  vec2 q = p - c;
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5) + uTime * 0.25;
  float n = 24.0;
  float sec = 6.2831853 / n;
  float id = mod(floor(a / sec), n);
  float h = hash21(vec2(id, 3.7));
  float la = (fract(a / sec) - 0.5) * sec;
  float burstR = 0.06 + (1.0 - dr) * (0.48 + 0.42 * h);
  vec2 lv = rot(h * 3.14 + uTime * 1.8) * vec2(r - burstR, la * r);
  float d = length(lv * vec2(1.0, 2.2));
  vec3 pc = mix(pal(h), P4, 0.4);
  float sparks = (0.00045 / (d * d + 0.00016)) * dr * 1.5 * sf();
  float orbR = 0.12 + 0.3 * fract(h * 3.1 + uTime * (0.16 + 0.14 * clamp(uEnergy, 0.0, 1.0)));
  vec2 ov = vec2(r - orbR, la * r);
  float od = length(ov * vec2(1.2, 1.8));
  float beatSparks = (0.0002 / (od * od + 0.00022)) * (0.2 + 1.05 * k * sf() + 0.65 * uHigh) * step(0.45, h);
  return pc * (sparks + beatSparks);
}
`;

export const H = `vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / max(uResolution.y, 1.0);
  float asp = uResolution.x / max(uResolution.y, 1.0);`;

export const HEAD = `
void main() {
  vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / max(uResolution.y, 1.0);
  float t = uTime;
  float D = uDropImpulse;
  float K = uBeatPulse;
  float E = clamp(uEnergy, 0.0, 1.0);
  float S = sf();
  float bi = floor(t * uBpm / 60.0);
  p *= 1.0 - 0.05 * K * K - 0.06 * D; // camera / FOV kick
`;

export const TAIL = `
  col *= 1.0 - 0.12 * smoothstep(0.6, 1.0, E) * (1.0 - D); // build-up pressure
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

export const mk = (
  id: string,
  name: string,
  jpName: string,
  mood: MoodId,
  gpuCost: GpuCost,
  helpers: string,
  body: string
): ShaderMeta => ({
  id,
  name,
  jpName,
  mood,
  gpuCost,
  fragmentSource: PRELUDE + helpers + HEAD + body + TAIL,
});

export const mkFull = (
  id: string,
  name: string,
  jpName: string,
  mood: MoodId,
  gpuCost: GpuCost,
  body: string
): ShaderMeta => ({
  id,
  name,
  jpName,
  mood,
  gpuCost,
  fragmentSource: PRELUDE + body,
});

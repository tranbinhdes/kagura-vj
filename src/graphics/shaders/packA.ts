// KAGURA VJ - Shader Pack A: 27 GLSL ES 3.00 fragment shaders (9 zen, 9 cyberpunk, 9 action).
// Aesthetic: Japanese anime + Porter Robinson "Secret Sky" 2020, festival LED-wall oriented:
// true-black backgrounds, crisp emissive neon, a clear hero element, camera kicks on uBeatPulse,
// build-up compression (uEnergy) and localized drop bursts (uDropImpulse).
// OUTPUT CONTRACT: LINEAR HDR (values may exceed 1.0). No clamp / tone-map here - the compositor applies ACES once.
// All colors come from uPalette[5] (0 dark base, 1 primary, 2 secondary, 3 accent, 4 highlight).
// Strobe-safe: flashes are localized and scaled by sflash() (uSafeStrobe); no full-screen flashing above 3 Hz.
import type { ShaderMeta } from '../../shared/types';
import { H, mkFull as mk } from './prelude';

// ================================================================ ZEN
// Torii lantern corridor: raymarched infinite gates, beat-chasing pillars, soundwave floor.
const ZEN_01 = `
float gateD(vec3 q) {
  float pil = sdBox3(vec3(abs(q.x) - 1.25, q.y + 0.1, q.z), vec3(0.11, 1.35, 0.11));
  float kas = sdBox3(vec3(q.x, q.y - 1.5 - 0.06 * q.x * q.x, q.z), vec3(1.85, 0.08, 0.15));
  float nuki = sdBox3(vec3(q.x, q.y - 0.95, q.z), vec3(1.25, 0.06, 0.07));
  return min(pil, min(kas, nuki));
}
float mapZ1(vec3 p) {
  vec3 q = p;
  q.z = mod(p.z, 5.0) - 2.5;
  return gateD(q);
}
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  float b = beatT();
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  float fov = 1.32 + 0.22 * k + 0.25 * bu + 0.32 * dr;
  vec3 ro = vec3(0.26 * sin(uTime * 0.28), 0.15 + 0.06 * sin(b * 3.14159) * (0.4 + uBass), uTime * (2.4 + 0.9 * uEnergy) + 0.28 * uBeatPulse);
  vec3 rd = normalize(vec3(p, fov));
  rd.xz *= rot(0.08 * sin(uTime * 0.2));
  float t = 0.3;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 26; i++) {
    vec3 q = ro + rd * t;
    float d = mapZ1(q);
    float gid = floor(q.z / 5.0);
    float gBeat = pow(0.5 + 0.5 * sin(gid * 1.05 - b * 3.14159), 4.0);
    vec3 gc = mix(P1, P3, 0.5 + 0.5 * sin(gid * 0.9 + uTime * 0.35)) * (0.85 + 0.95 * gBeat + 0.55 * uBass);
    float fg = exp(-t * 0.048);
    if (d < 0.015) {
      acc += gc * 1.85 * fg;
      break;
    }
    float dt = max(d * 0.94, 0.085);
    acc += gc * exp(-d * 4.2) * dt * 0.62 * fg;
    t += dt;
    if (t > 55.0) break;
  }
  vec3 col = acc + P0 * 0.18;
  if (rd.y < -0.01) {
    float tg = (-1.45 - ro.y) / rd.y;
    vec3 gp = ro + rd * tg;
    float fgf = exp(-tg * 0.065);
    float path = 0.024 / (abs(abs(gp.x) - 0.36 - 0.08 * sin(gp.z * 0.8 - uTime * 4.0) * uBass) + 0.02);
    float chase = pow(0.5 + 0.5 * sin(gp.z * 1.2 - b * 3.14159 * 2.0), 3.0);
    col += P2 * path * (0.25 + 0.9 * chase + 0.5 * k) * fgf;
    float refl = exp(-abs(abs(gp.x) - 1.25) * 6.0) * exp(-pow(mod(gp.z, 5.0) - 2.5, 2.0) * 3.0);
    col += P1 * refl * (1.4 + 0.9 * uBass) * fgf;
  }
  vec2 vp = vec2(0.0, 0.04);
  float r0 = length(p - vp);
  col += P2 * exp(-r0 * 3.4) * (0.16 + 0.38 * uBass);
  col += P4 * smoothstep(0.45, 0.95, rays(p - vp, 7.0, uTime * 0.12)) * exp(-r0 * 2.2) * 0.28 * (0.5 + uMid + 0.4 * k);
  col += dropBurst(p, vp);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Cliffside traveler facing vast sea of clouds & giant moon with 3-layer rim-light.
const ZEN_02 = `
float sdLimbZ2(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float travelerD(vec2 q, float t, float bass, float k) {
  // Cliff ledge on lower-left
  float cliff = max(q.y + 0.16 - 0.05 * sin(q.x * 4.5), q.x - 0.14 + (q.y + 0.35) * 0.28);
  // Anatomically proportioned anime traveler at x = -0.22, feet at y = -0.15
  vec2 fp = q - vec2(-0.22, -0.15);
  // Two-segment tapered legs & grounded boots
  float thighL = sdLimbZ2(fp, vec2(-0.015, 0.136), vec2(-0.025, 0.068), 0.021, 0.015);
  float shinL  = sdLimbZ2(fp, vec2(-0.025, 0.068), vec2(-0.030, 0.004), 0.015, 0.010);
  float bootL  = sdVesica(rot(0.15) * (fp - vec2(-0.026, -0.002)), 0.020, 0.012);
  float thighR = sdLimbZ2(fp, vec2(0.014, 0.136), vec2(0.028, 0.072), 0.021, 0.015);
  float shinR  = sdLimbZ2(fp, vec2(0.028, 0.072), vec2(0.034, 0.004), 0.015, 0.010);
  float bootR  = sdVesica(rot(-0.18) * (fp - vec2(0.040, -0.002)), 0.020, 0.012);
  float legs   = smin(min(smin(thighL, shinL, 0.009), bootL), min(smin(thighR, shinR, 0.009), bootR), 0.014);
  // Tapered torso + sloped shoulders
  float core   = sdLimbZ2(fp, vec2(0.0, 0.128), vec2(0.006, 0.256), 0.023, 0.035);
  float shld   = sdLimbZ2(fp, vec2(-0.030, 0.246), vec2(0.036, 0.244), 0.015, 0.015);
  float torso  = smin(core, shld, 0.014);
  // Flowing wind-blown haori / cloak trailing left
  float wind = 0.018 * sin(t * 2.1) + 0.022 * bass;
  float cloakA = sdLimbZ2(fp, vec2(-0.010, 0.244), vec2(-0.042 - wind * 0.55, 0.105), 0.026, 0.044 + wind * 0.25);
  float cloakB = sdLimbZ2(fp, vec2(-0.004, 0.210), vec2(-0.014 - wind * 0.30, 0.068), 0.028, 0.036);
  float cloak  = smin(cloakA, cloakB, 0.020);
  // Distinct slender neck, anime profile head & swept hair
  float neck = sdLimbZ2(fp, vec2(0.006, 0.254), vec2(0.010, 0.292), 0.012, 0.0105);
  float jaw  = sdLimbZ2(fp, vec2(0.014, 0.294), vec2(0.013, 0.316), 0.014, 0.023);
  float head = length(fp - vec2(0.012, 0.318)) - 0.026;
  float hair = sdLimbZ2(fp, vec2(-0.004, 0.320), vec2(-0.026 - 0.008 * sin(t * 2.4), 0.300), 0.018, 0.005);
  float headGrp = smin(neck, smin(smin(head, jaw, 0.008), hair, 0.009), 0.009);
  // Smoothly curved windblown scarf trailing left from collar
  vec2 sp = fp - vec2(-0.006, 0.262);
  float uSc = clamp(-sp.x / 0.23, 0.0, 1.0);
  float scarfY = sp.y - (-0.025 * uSc + 0.014 * sin(uSc * 6.2 - t * 4.2) * (0.7 + 0.5 * bass));
  float scarfW = (0.010 + 0.003 * k) * smoothstep(1.02, 0.65, uSc) * smoothstep(-0.02, 0.08, uSc);
  float scarf = max(abs(scarfY) - max(scarfW, 0.001), max(sp.x - 0.008, -sp.x - 0.23));
  // Bent two-segment arm holding tall traveler staff
  float upperArm = sdLimbZ2(fp, vec2(0.032, 0.244), vec2(0.058, 0.204), 0.013, 0.011);
  float foreArm  = sdLimbZ2(fp, vec2(0.058, 0.204), vec2(0.082, 0.224), 0.011, 0.009);
  float armR  = smin(upperArm, foreArm, 0.008);
  float staff = sdLimbZ2(fp, vec2(0.068, -0.005), vec2(0.094, 0.392), 0.0045, 0.0040);
  float staffFinial = length(fp - vec2(0.094, 0.396)) - 0.010;
  float fig = smin(legs, torso, 0.016);
  fig = smin(fig, cloak, 0.020);
  fig = smin(fig, headGrp, 0.010);
  fig = smin(fig, scarf, 0.010);
  fig = smin(fig, armR, 0.010);
  fig = smin(fig, min(staff, staffFinial), 0.005);
  return min(cliff, fig);
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + 0.12 * uBeatPulse + 0.09 * uBass + 0.08 * dr;
  vec2 mp = vec2(0.24, 0.19);
  vec3 col = mix(P0 * 0.18, P1 * 0.16, smoothstep(-0.35, 0.55, p.y));
  // Twinkling high-altitude stars
  vec2 sg = p * 76.0;
  vec2 stf = fract(sg) - 0.5;
  float sh = hash21(floor(sg));
  col += P4 * step(0.988, sh) * smoothstep(0.25, 0.0, length(stf)) * (0.45 + 0.85 * uHigh + 0.45 * sin(uTime * 3.0 + sh * 60.0)) * smoothstep(-0.05, 0.42, p.y);
  // Giant luminous moon + beat spectrum corona
  float md = length(p - mp);
  float R = 0.155 * (1.0 + 0.11 * uBeatPulse + 0.07 * uBass + 0.22 * dr);
  float moonFill = aaFill(md - R);
  if (md < R + 0.02) {
    float moonSurf = 0.86 + 0.14 * vnoise((p - mp) * 24.0);
    col += P4 * moonFill * 2.8 * moonSurf;
  }
  col += P3 * exp(-md * 4.5) * (0.36 + 0.55 * uBass + 0.45 * k);
  col += P2 * exp(-md * 11.0) * (0.75 + 0.65 * k);
  col += P4 * pow(smoothstep(0.4, 0.95, rays(p - mp, 5.0, uTime * 0.08)), 2.0) * exp(-md * 2.2) * 0.52 * (0.55 + uMid + 0.6 * k);
  // Sea of clouds (3 volumetric parallax wave ridges; skip upper sky where cMask === 0)
  if (p.y < 0.22) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float z = fi / 2.0;
      float baseY = mix(0.02, -0.24, z);
      float ridge = baseY + (fbm(vec2(p.x * (1.6 + z * 1.1) + fi * 6.4 + uTime * (0.04 + 0.02 * fi), 1.5)) - 0.5) * mix(0.16, 0.24, z);
      ridge += 0.015 * sin(p.x * 5.0 - beatT() * 3.14159 + fi) * (uBass + k);
      float cMask = smoothstep(0.008, -0.008, p.y - ridge);
      float lit = exp(-abs(p.y - ridge) * 18.0) * exp(-abs(p.x - mp.x) * 1.1);
      vec3 cloudCol = mix(P0 * 0.14, P1 * 0.24, 1.0 - z) + mix(P2, P3, 0.45) * lit * (0.65 + 0.95 * uBass + 0.85 * k);
      col = mix(col, cloudCol, cMask * (0.85 - 0.1 * z));
      col += P4 * exp(-abs(p.y - ridge) * 75.0) * exp(-abs(p.x - mp.x) * 1.3) * (0.35 + 0.8 * k + 0.4 * uBass);
    }
  }
  // Foreground cliff & traveler silhouette: solid ink fill + strictly exterior directional rim from moon
  float td = travelerD(p, uTime, uBass, k);
  float tFill = aaFill(td);
  vec2 nrm = vec2(0.0, 1.0);
  if (td > -0.005 && td < 0.10) {
    vec2 e = vec2(0.002, 0.0);
    nrm = normalize(vec2(
      travelerD(p + e.xy, uTime, uBass, k) - td,
      travelerD(p + e.yx, uTime, uBass, k) - td
    ) + 1e-5);
  }
  vec2 lightDir = normalize(mp - p);
  float rimDir = pow(max(dot(nrm, lightDir), 0.0), 1.3);
  float rimMask = smoothstep(-0.0005, 0.0025, td);
  float tightRim = rimMask * exp(-max(td, 0.0) * 130.0) * (0.15 + 0.85 * rimDir);
  float wrapHalo = rimMask * exp(-max(td, 0.0) * 18.0) * (0.15 + 0.70 * rimDir);
  col = mix(col, P0 * 0.015 + P1 * 0.025 * smoothstep(-0.25, 0.25, p.y), tFill);
  col += mix(P3, P4, rimDir) * tightRim * (1.35 + 1.15 * k * sf() + 0.55 * uBass);
  col += P2 * wrapHalo * (0.42 + 0.60 * uBass);
  col += dropBurst(p, mp);
  col += dropGlow(p - mp * 0.5);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Moonlit bamboo: high-contrast stalks swaying to bass, neon nodes, moon spectrum ring & forest wave.
const ZEN_03 = `
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  vec2 ml = vec2(0.2, 0.32);
  vec3 col = mix(P0 * 0.18, P1 * 0.11, uv.y);
  float md = length(p - ml);
  col += P2 * exp(-md * 2.8) * (0.38 + 0.32 * uBass);
  col += P4 * smoothstep(0.078, 0.072, md) * 3.1;
  col += P3 * exp(-md * 9.0) * (0.75 + 0.5 * k);
  col += P4 * smoothstep(0.42, 0.95, rays(p - ml, 4.0, uTime * 0.09)) * exp(-md * 1.8) * 0.52 * (0.55 + 0.75 * uMid);
  for (int i = 0; i < 4; i++) {
    float z = float(i) / 3.0;
    float sc = mix(11.0, 3.0, z);
    float sway = sin(p.y * 1.5 + uTime * 0.75 + z * 3.0) * 0.12 * (0.8 + 1.35 * uBass + 0.5 * k);
    float x = p.x * sc + sway * sc + float(i) * 13.7 + uTime * 0.04 * (z + 0.2);
    float id = floor(x);
    float f = fract(x) - 0.5;
    float hh = hash21(vec2(id, z * 10.0));
    float off = (hh - 0.5) * 0.4;
    float w = mix(0.05, 0.14, z) * (0.7 + 0.6 * hash21(vec2(id, 3.3)));
    float d = abs(f - off) - w;
    float mask = smoothstep(0.02, -0.02, d) * step(0.3, hash21(vec2(id, 7.7 + z)));
    float facing = sign(ml.x - p.x);
    float side = smoothstep(-0.03, 0.03, facing * (f - off));
    float rim = exp(d * 14.0) * side;
    float node = smoothstep(0.022, 0.0, abs(fract(p.y * sc * 0.3 + hh * 5.0) - 0.5) - 0.465);
    vec3 lc = P0 * 0.03 + P2 * rim * mix(1.8, 0.75, z) * (0.85 + 0.9 * k) + P3 * node * (0.65 + 1.3 * uMid + 0.8 * k) * (0.4 + 0.6 * side);
    col = mix(col, lc, mask);
  }
  for (int j = 0; j < 2; j++) {
    float sc = 6.0 + float(j) * 5.0;
    vec2 q = p * sc + vec2(0.0, uTime * (0.14 + 0.1 * uEnergy) * float(j + 1));
    vec2 id = floor(q);
    float h = hash21(id + float(j) * 4.0);
    vec2 c = vec2(0.5) + 0.32 * vec2(sin(uTime * (0.8 + h) + h * 30.0), cos(uTime * (0.7 + h) + h * 17.0));
    vec2 v = fract(q) - c;
    float g = 0.00085 / (dot(v, v) * 0.02 + 0.00038) * (0.5 + 0.5 * sin(uTime * 3.0 + h * 30.0));
    col += mix(P3, P4, h) * g * step(0.6, h) * (0.85 + 1.3 * k + 0.7 * uHigh);
  }
  col += dropBurst(p, ml);
  col += dropGlow(p - ml * 0.3);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Sinusoidal swimming Koi with sdVesica pectoral/caudal fins over zen pond ripples.
const ZEN_04 = `
vec2 koiD(vec2 q, float t, float phase, float sc, float bass, float k) {
  vec2 lp = q / sc;
  // Sinusoidal S-curve swim along x
  float swim = t * 2.2 + phase;
  float bend = (0.08 + 0.04 * bass) * sin(lp.x * 7.0 - swim) * smoothstep(0.32, -0.25, lp.x);
  vec2 sp = vec2(lp.x, lp.y - bend);
  // Tapered Koi torso (head at +x, tail at -x)
  float body = sdUnevenCapsule(vec2(sp.y, 0.22 - sp.x), 0.072, 0.015, 0.44);
  // Pectoral fins via rotated sdVesica
  vec2 pfP = vec2(abs(sp.y) - 0.042, sp.x - 0.06);
  float pec = sdVesica(rot(0.65 + 0.15 * sin(swim + 1.0)) * pfP, 0.11, 0.062);
  // Pelvic fins
  vec2 pvP = vec2(abs(sp.y) - 0.025, sp.x + 0.08);
  float pelv = sdVesica(rot(0.55) * pvP, 0.065, 0.038);
  // Flowing caudal tail fin (split twin lobes with sdVesica)
  vec2 tp = sp - vec2(-0.24, 0.0);
  float tailWob = 0.18 * sin(swim - 1.8);
  float lobeA = sdVesica(rot(0.48 + tailWob) * (tp - vec2(-0.04, 0.042)), 0.13, 0.082);
  float lobeB = sdVesica(rot(-0.48 + tailWob) * (tp - vec2(-0.04, -0.042)), 0.13, 0.082);
  float tail = smin(lobeA, lobeB, 0.025);
  float fins = min(min(pec, pelv), tail);
  float full = smin(body, fins, 0.016) * sc;
  // Dorsal fin spine ridge
  float dorsal = sdOrientedBox(sp, vec2(-0.14, 0.0), vec2(0.11, 0.0), 0.008) * sc;
  return vec2(full, dorsal);
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + 0.08 * uBeatPulse + 0.06 * uBass + 0.06 * dr;
  // Tranquil deep zen pond gradient + reflected crescent moon glow
  vec3 col = mix(P0 * 0.14, P0 * 0.05 + P1 * 0.08, smoothstep(-0.5, 0.5, p.y));
  vec2 moonPos = vec2(0.28, 0.24);
  float md = length(p - moonPos);
  col += P2 * exp(-md * 3.8) * (0.28 + 0.35 * uBass);
  col += P3 * exp(-abs(md - 0.14) * 32.0) * 0.22;
  // Concentric water ripples around pond stones & beat pulses
  float rCenter = length(p);
  float pondRip = exp(-abs(sin(rCenter * 22.0 - beatT() * 3.14159 - uBass * 2.0)) * 9.0) * exp(-rCenter * 1.4);
  col += mix(P1, P2, 0.5) * pondRip * (0.28 + 0.55 * uBass + 0.45 * k);
  // Subtle submerged zen river pebbles
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 st = vec2(-0.48 + fi * 0.48, -0.28 + 0.18 * sin(fi * 2.7));
    float sd = length((p - st) * vec2(1.0, 1.35)) - (0.09 + 0.02 * fi);
    col = mix(col, P0 * 0.03, aaFill(sd) * 0.65);
    col += P2 * exp(-abs(sd) * 45.0) * (0.22 + 0.35 * uBass);
  }
  // Two orbiting sinusoidal Koi fish (hero + companion)
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float ang = uTime * (0.34 - fi * 0.06) + fi * 3.14159;
    vec2 center = vec2(cos(ang) * 0.34, sin(ang * 2.0) * 0.16 + (fi - 0.5) * 0.08);
    vec2 vel = vec2(-sin(ang) * 0.34, cos(ang * 2.0) * 0.32);
    float headAng = atan(vel.y, abs(vel.x) < 1e-5 ? 1e-5 : vel.x);
    if (vel.x < 0.0) headAng = 3.14159265 - atan(vel.y, -vel.x);
    vec2 kp = rot(-headAng) * (p - center);
    float sc = fi < 0.5 ? 1.05 : 0.78;
    vec2 kd = koiD(kp, uTime, fi * 2.3, sc, uBass, k);
    float dKoi = kd.x;
    float dDorsal = kd.y;
    // Wake ripples trailing behind each Koi
    float wake = exp(-abs(length(kp + vec2(0.24 * sc, 0.0)) - fract(uBeatPhase + fi * 0.5) * 0.38) * 36.0) * (1.0 - fract(uBeatPhase + fi * 0.5));
    col += P3 * wake * (0.4 + 0.7 * k + 0.4 * uBass);
    // Koi body pattern (Kohaku / Showa patches) + 3-layer rim-light
    float koiMask = aaFill(dKoi);
    float spots = smoothstep(0.42, 0.62, vnoise(kp * 14.0 + fi * 7.1));
    vec3 koiCol = mix(P0 * 0.035 + P1 * 0.22, mix(P3 * 0.75, P2 * 0.65, fi), spots);
    koiCol += P4 * aaFill(dDorsal) * (0.45 + 0.55 * k);
    float rim = exp(-abs(dKoi) * 125.0) * smoothstep(-0.004, 0.006, dKoi);
    float halo = exp(-max(dKoi, 0.0) * 26.0);
    col = mix(col, koiCol, koiMask * 0.94);
    col += mix(P3, P4, 0.55) * rim * (0.95 + 0.95 * k * sf() + 0.45 * uBass);
    col += P2 * halo * (0.24 + 0.35 * uBass);
  }
  col += dropBurst(p, vec2(0.0));
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Hanabi: beat-synchronized fireworks with spectrum rings mirrored over a live soundwave lake.
const ZEN_05 = `
void main() {
  ${H}
  float k = kick();
  float b = beatT();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  float hor = -0.2;
  vec2 pp = p;
  float wm = 1.0;
  if (p.y < hor) {
    pp = vec2(p.x + (0.012 + 0.018 * uBass) * sin(p.y * 75.0 + uTime * 3.2), 2.0 * hor - p.y);
    wm = 0.52 * (0.7 + 0.3 * sin(p.y * 160.0 + uTime * 4.0));
  }
  vec3 col = mix(P0 * 0.16, P1 * 0.09, smoothstep(hor, 0.6, pp.y));
  vec3 fw = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = (b * 1.2 + fi) / 3.0;
    float id = floor(ph);
    float age = fract(ph);
    float s1 = hash21(vec2(id, fi + 1.0));
    float s2 = hash21(vec2(id + 5.0, fi + 9.0));
    vec2 c = vec2((s1 - 0.5) * 1.25, 0.09 + 0.28 * s2);
    vec3 tint = mix(mix(P2, P3, s1), P4, 0.3 * s2);
    float lt = 0.12;
    if (age < lt) {
      float u = age / lt;
      vec2 cp = vec2(c.x + 0.015 * sin(u * 20.0), mix(hor, c.y, u));
      float d = length(pp - cp);
      fw += P4 * 0.00075 / (d * d + 0.00012);
    } else {
      float ra = (age - lt) / (1.0 - lt);
      float R = (0.3 + 0.22 * s2) * (1.0 - pow(1.0 - ra, 3.0)) * (1.0 + 0.18 * uBass + 0.4 * dr);
      float fade = pow(1.0 - ra, 1.45) * (0.85 + 0.65 * k);
      vec2 g = vec2(0.0, -ra * ra * 0.18);
      for (int j = 0; j < 16; j++) {
        float fj = float(j);
        float ang = 6.2832 * fj / 16.0 + s1 * 6.28;
        float shell = mod(fj, 2.0) < 1.0 ? 1.0 : 0.62;
        float spd = shell * (0.85 + 0.3 * hash21(vec2(fj, id + fi)));
        vec2 pos = c + vec2(cos(ang), sin(ang)) * R * spd + g;
        vec2 dv = pp - pos;
        fw += mix(tint, P4, 0.5 * hash21(vec2(fj, 3.0))) * fade * 0.00078 / (dot(dv, dv) + 0.00012);
      }
      fw += tint * exp(-abs(length(pp - c - g) - R * 0.78) * 32.0) * 0.45 * fade;
      fw += tint * exp(-length(pp - c) * 3.5) * 0.12 * fade;
    }
  }
  col += fw * wm;
  float ridge = hor + 0.028 + 0.048 * fbm(vec2(p.x * 2.5, 1.0));
  if (p.y > hor && p.y < ridge) col *= 0.08;
  col += dropBurst(p, vec2(0.0, 0.15));
  col += dropGlow(p - vec2(0.0, 0.1));
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Shinkai-style cloud rift: deep twilight clouds, blazing beat-pulsed sun rift, spectrum halo & ridge wave.
const ZEN_06 = `
float cloudF(vec2 q, float t) {
  float w = fbm(q + t * 0.05);
  vec2 b = vec2(w, fbm(q + vec2(5.2, 1.3) - t * 0.04 + w * 1.4));
  return fbm(q + 2.4 * b + vec2(t * 0.04, 0.0));
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  vec2 sp = vec2(0.0, 0.28);
  vec2 q = p * 2.2;
  vec2 L = normalize(sp - p + 1e-4);
  float ct = uTime * (1.0 + 0.35 * uEnergy);
  float d0 = cloudF(q, ct);
  float d1 = cloudF(q + L * 0.13, ct);
  float dens = smoothstep(0.4, 0.75, d0);
  float lit = clamp((d0 - d1) * 9.5, 0.0, 1.0);
  float sr = length(p - sp);
  vec3 col = P0 * 0.18 + P1 * 0.1 * exp(-sr * 1.8);
  float sunR = 0.072 * (1.0 + 0.12 * uBeatPulse + 0.08 * uBass + 0.32 * dr);
  vec3 sun = mix(P3, P4, 0.55) * smoothstep(sunR, sunR - 0.008, sr) * 2.0 + P3 * exp(-sr * 5.8) * (0.9 + 0.55 * uBass) + P2 * exp(-sr * 2.2) * 0.32;
  col += sun * (1.0 - dens * 0.9);
  col += mix(P3, P4, 0.5) * pow(smoothstep(0.4, 0.95, rays(p - sp, 6.0, uTime * 0.11)), 2.0) * exp(-sr * 1.9) * (1.0 - dens * 0.78) * 0.44 * (0.6 + uMid + 0.4 * k);
  vec3 cc = P0 * 0.06 + P1 * 0.06 + P3 * lit * (1.75 + 0.85 * k + 0.55 * uBass) * exp(-sr * 1.25) + P2 * lit * 0.42 + mix(P3, P4, 0.5) * lit * lit * (1.15 + 0.55 * k) * exp(-sr * 2.8);
  col = mix(col, cc, dens);
  float h = -0.34 + (fbm(vec2(p.x * 2.4, 3.0)) - 0.5) * 0.26;
  float ms = smoothstep(0.004, -0.004, p.y - h);
  col = mix(col, P0 * 0.02, ms);
  col += P3 * exp(-abs(p.y - h) * 58.0) * (0.55 + 0.85 * k + 0.5 * uBass) * exp(-abs(p.x) * 1.3);
  col += dropBurst(p, sp);
  col += dropGlow(p - sp);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Paper lantern sky: beat-flaring rising lanterns, hero lantern spectrum halo, and river soundwave.
const ZEN_07 = `
vec3 lanternLayer(vec2 p, float sc, float spd, float seed, float dim) {
  vec2 q = p * sc + vec2(seed * 10.0, -uTime * spd * (1.0 + 0.45 * uEnergy));
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float h = hash21(id + seed);
  float h2 = hash21(id + seed + 3.7);
  vec2 off = (vec2(h, h2) - 0.5) * 0.3;
  off.x += 0.09 * sin(uTime * 0.85 + h * 20.0) * (1.0 + 0.6 * uBass);
  vec2 v = f - off;
  float bScale = 1.0 + 0.08 * uBeatPulse * h2;
  float d = sdBox(v / bScale, vec2(0.1, 0.14)) - 0.04;
  float grad = clamp(1.0 - (v.y + 0.18) * 2.2, 0.35, 1.35);
  float flick = 0.85 + 0.15 * sin(uTime * 8.0 + h * 50.0);
  float ribs = 0.85 + 0.15 * sin(v.x * 70.0);
  float audioFlare = 1.0 + 0.95 * kick() * (0.4 + 0.6 * h2) + 0.45 * uBass;
  vec3 c = mix(P2, P3, h2) * smoothstep(0.02, -0.06, d) * grad * flick * ribs * 2.4 * audioFlare;
  c += mix(P2, P3, h2) * exp(-max(d, 0.0) * 10.0) * 0.48 * audioFlare;
  return c * step(0.45, h) * dim;
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  vec3 col = mix(P0 * 0.16, P1 * 0.09, uv.y);
  vec2 sg = p * 70.0;
  col += P4 * step(0.992, hash21(floor(sg))) * smoothstep(0.3, 0.0, length(fract(sg) - 0.5)) * (0.55 + 0.85 * uHigh);
  col += lanternLayer(p, 9.0, 0.1, 1.0, 0.38);
  col += lanternLayer(p, 6.0, 0.18, 2.0, 0.68);
  col += lanternLayer(p, 3.4, 0.28, 3.0, 1.0);
  vec2 hc = vec2(0.03 * sin(uTime * 0.6), 0.03 * sin(uTime * 1.1) + 0.02);
  vec2 hv = p - hc;
  float sc = 1.0 + 0.1 * uBeatPulse + 0.06 * uBass + 0.22 * dr;
  float hd = sdBox(hv / sc, vec2(0.15, 0.22)) - 0.06;
  float hg = clamp(1.0 - (hv.y + 0.28) * 1.8, 0.4, 1.45);
  col += mix(P3, P4, 0.4) * smoothstep(0.02, -0.08, hd) * hg * (0.88 + 0.12 * sin(uTime * 7.0)) * 2.75 * (0.95 + 0.65 * k + 0.35 * uBass);
  col += P3 * exp(-max(hd, 0.0) * 6.0) * (0.6 + 0.45 * uBass);
  col += dropBurst(p, hc);
  col += dropGlow(p - hc);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Rainy window lo-fi: bass-swelling city bokeh, neon sign spectrum ring, and lo-fi window soundwave.
const ZEN_08 = `
vec3 bokehLayer(vec2 p, float sc, float seed, float dim) {
  vec2 q = p * sc + vec2(seed * 7.0, seed * 3.0);
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float h = hash21(id + seed);
  float h2 = hash21(id + seed + 11.0);
  vec2 off = (vec2(h, h2) - 0.5) * 0.4;
  float l = length(f - off);
  float r = (0.17 + 0.12 * h2) * (1.0 + 0.22 * uBass * h2 + 0.15 * uBeatPulse);
  float disc = smoothstep(r, r - 0.04, l) * (0.55 + 0.95 * smoothstep(r - 0.12, r, l));
  vec3 c = pal(h * 0.8 + 0.1 + seed * 0.1);
  c = mix(c, P3, 0.25);
  float on = step(0.45, h) * (0.9 + 1.35 * kick() * step(0.55, h2) + 0.5 * uMid * h);
  return c * disc * on * dim * 1.15;
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  vec3 col = mix(P0 * 0.16, P1 * 0.08, uv.y);
  col += bokehLayer(p, 4.0, 1.0, 0.72);
  col += bokehLayer(p, 7.0, 2.0, 0.62);
  col += bokehLayer(p, 11.0, 3.0, 0.52);
  vec2 sc = vec2(-0.28, 0.14);
  float sd = sdBox(p - sc, vec2(0.28, 0.1)) - 0.03;
  float sflick = 0.85 + 0.15 * sin(uTime * 11.0) * step(0.4, sin(uTime * 0.7));
  col += P3 * (0.026 / (abs(sd) + 0.024)) * 0.65 * sflick * (1.0 + 0.85 * k + 0.45 * uBass);
  col += P2 * exp(-max(sd, 0.0) * 3.5) * 0.14;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = vec2(p.x * (14.0 + fi * 9.0), p.y * 2.0) + vec2(fi * 17.0, 0.0);
    float cid = floor(q.x);
    float h = hash21(vec2(cid, fi + 5.0));
    float y = fract(h * 9.0 - uTime * (0.09 + 0.14 * h + 0.06 * uEnergy) + fi * 0.37);
    float yy = q.y * 0.5 + 0.5;
    float fx = fract(q.x) - 0.5 + (h - 0.5) * 0.4;
    float head = smoothstep(0.1, 0.0, length(vec2(fx * 0.7, (yy - y) * 1.4)));
    float tr = smoothstep(0.016, 0.0, abs(fx)) * step(y, yy) * smoothstep(0.38, 0.0, yy - y);
    col += P4 * (head * 0.65 + tr * 0.42) * step(0.38, h) * (1.0 + 0.6 * uHigh);
  }
  col += dropBurst(p, sc);
  col += dropGlow(p - sc);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Enso: audio-oscillating dry-brush ink circle over reactive KIFS mandala, spectrum ring & center wave.
const ZEN_09 = `
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  p /= 1.0 + uBeatPulse * 0.12 + uBass * 0.08 + dr * 0.08;
  float r = length(p);
  float a = atan(p.y, p.x);
  float audioW = sin(a * 6.0 + uTime * 3.0) * uBass * 0.024 + sin(a * 14.0 - uTime * 4.5) * uMid * 0.015;
  float R = 0.32 * (1.0 + 0.03 * sin(uTime * 1.1) + 0.09 * uBass + 0.09 * uBeatPulse + 0.22 * dr) + audioW;
  float ang = fract(a / 6.2832 - uTime * (0.05 + 0.04 * uEnergy));
  float w = mix(0.072, 0.014, pow(ang, 1.4)) * (1.0 + 0.42 * uBass + 0.25 * k);
  float warp = (fbm(vec2(cos(a), sin(a)) * 2.5 + vec2(uTime * 0.14, 0.0)) - 0.5) * 0.035;
  float d = abs(r - R - warp) - w;
  float body = smoothstep(0.004, -0.004, d) * step(ang, 0.92) * smoothstep(0.0, 0.03, ang);
  float bristle = smoothstep(0.25, 0.75, vnoise(vec2((r - R) * 260.0, 3.0)));
  body *= mix(1.0, bristle, smoothstep(0.1, 0.9, ang) * 0.85);
  vec3 col = P0 * 0.14 * exp(-r * 1.4);
  col += mix(P3, P4, ang) * body * (2.5 + 1.1 * k);
  col += P2 * exp(-max(d, 0.0) * 16.0) * (0.5 + 0.5 * uBass) * step(ang, 0.94);
  col += kifs(p * 1.08, uTime * 0.07) * (0.38 + 0.45 * uMid + 0.35 * k) * smoothstep(0.06, 0.48, r);
  vec2 sg = floor(p * 40.0);
  float sh = hash21(sg);
  float sr = length(fract(p * 40.0) - 0.5);
  col += P3 * step(0.965, sh) * smoothstep(0.2, 0.05, sr) * exp(-abs(r - R) * 8.0) * (0.95 + 0.9 * uHigh);
  col += P4 * exp(-r * 20.0) * (0.6 + 0.9 * k);
  col += dropBurst(p, vec2(0.0));
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// ================================================================ CYBERPUNK
// Neon kanji rain: 3 parallax layers of falling glyph columns with chromatic split, HUD ring hero + scan sweep.
const CYB_01 = `
float glyph(vec2 f, float seed) {
  vec2 g = floor(f * vec2(4.0, 5.0));
  float bit = step(0.5, hash21(g + seed));
  vec2 m = fract(f * vec2(4.0, 5.0));
  float box = step(0.15, m.x) * step(m.x, 0.85) * step(0.15, m.y) * step(m.y, 0.85);
  return bit * box;
}
vec2 rainL(vec2 p, float sc, float spd, float seed, float xoff) {
  vec2 q = vec2((p.x + xoff) * sc, p.y * sc * 0.55);
  float cx = floor(q.x);
  float h = hash21(vec2(cx, seed));
  vec2 f = fract(q);
  float row = floor(q.y);
  float ph = fract(-row * 0.04 - uTime * spd * (0.35 + 0.5 * h) + h * 9.0);
  float tr = pow(ph, 5.0);
  float gl = glyph(f, hash21(vec2(row + cx * 13.0, floor(uTime * 2.0 + h * 5.0) + seed)));
  float on = step(0.25, hash21(vec2(cx, seed + 4.0)));
  return vec2(gl * tr * on, step(0.96, ph) * gl * on);
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float bu = build();
  float r = length(p);
  vec3 col = vec3(0.0);
  float ang = atan(p.y, p.x);
  float rr = 0.38 * (1.0 + 0.04 * k + 0.2 * dr);
  float seg1 = step(0.4, fract((ang + uTime * 0.4) * 1.9099));
  col += P3 * seg1 * 0.012 / (abs(r - rr) + 0.006);
  float seg2 = step(0.5, fract((ang - uTime * 0.6) * 3.8197));
  col += P2 * seg2 * 0.007 / (abs(r - rr * 0.82) + 0.005);
  col += P1 * 0.1 * exp(-abs(r - rr) * 6.0);
  float ca = 0.002 + 0.012 * uHigh + 0.006 * k;
  vec2 n0 = rainL(p, 14.0, 1.2 + bu, 1.0, 0.0);
  vec2 nr = rainL(p, 14.0, 1.2 + bu, 1.0, ca);
  vec2 nb = rainL(p, 14.0, 1.2 + bu, 1.0, -ca);
  col += vec3(nr.x * P1.r, n0.x * P1.g, nb.x * P1.b) * 2.0 + P4 * n0.y * 3.0;
  vec2 m1 = rainL(p, 24.0, 0.9, 2.0, 0.0);
  col += P2 * m1.x * 1.2 + P4 * m1.y * 1.5;
  vec2 m2 = rainL(p, 40.0, 0.6, 3.0, 0.0);
  col += P3 * m2.x * 0.8;
  float y0 = fract(beatT() * 0.25) * 2.4 - 1.2;
  float band = exp(-abs(p.y - y0) * 12.0);
  col += P2 * band * 0.35 + col * band * 0.8;
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Shibuya canyon: rectangular street tunnel with lit facades, neon strips, zebra crossings and wet road.
const CYB_02 = `
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  float b = beatT();
  float fov = 1.2 + 0.2 * k + 0.25 * bu + 0.25 * dr;
  vec3 ro = vec3(0.0, -0.2, 0.0);
  vec3 rd = normalize(vec3(p, fov));
  rd.xy *= rot(0.04 * sin(uTime * 0.3));
  float W = 1.1;
  float FL = -0.7;
  float CE = 2.6;
  float tx = W / max(abs(rd.x), 1e-3);
  float ty = rd.y < 0.0 ? (FL - ro.y) / rd.y : (CE - ro.y) / max(rd.y, 1e-3);
  float t = min(tx, ty);
  bool wall = tx < ty;
  vec3 hp = ro + rd * t;
  float zz = hp.z + uTime * 3.0;
  float fog = exp(-t * 0.1);
  vec3 col = vec3(0.0);
  if (wall) {
    float v = hp.y;
    float bz = floor(zz / 3.2);
    float hb = hash21(vec2(bz, sign(rd.x)));
    vec2 wc = vec2(zz * 1.8, v * 3.5);
    vec2 id = floor(wc);
    vec2 f = fract(wc) - 0.5;
    float lit = step(0.5, hash21(id + hb * 50.0)) * (0.6 + 0.4 * sin(uTime * (1.0 + hash21(id)) * 2.0 + hash21(id) * 20.0));
    float win = smoothstep(0.38, 0.3, abs(f.x)) * smoothstep(0.38, 0.3, abs(f.y));
    vec3 bc = mix(P1, P2, hb);
    col = bc * win * lit * 1.5;
    float fz = fract(zz / 3.2);
    float strip = smoothstep(0.03, 0.0, min(fz, 1.0 - fz));
    col += mix(P3, P4, hb) * strip * 3.0 * step(v, 1.6);
    float band = exp(-abs(v - (0.2 + hb * 1.4)) * 30.0) * step(0.5, hb);
    col += P2 * band * 2.0;
    float bb = step(0.82, hb) * smoothstep(0.35, 0.3, abs(fz - 0.5)) * smoothstep(0.3, 0.25, abs(v - 0.9));
    col += mix(P3, P2, 0.5 + 0.5 * sin(zz * 2.0 + uTime)) * bb * (1.8 + 1.0 * k);
  } else if (rd.y < 0.0) {
    float cw = step(0.5, fract(hp.x * 2.5)) * step(mod(zz, 10.0), 2.2);
    col += P4 * cw * 0.7;
    col += P3 * step(abs(hp.x), 0.03) * step(0.5, fract(zz * 0.5)) * 1.5;
    float near = exp(-(W - abs(hp.x)) * 2.5);
    col += mix(P1, P2, 0.5 + 0.5 * sin(zz * 0.7)) * near * 0.45 * (0.5 + 0.5 * sin(zz * 4.0));
    col += P1 * 0.04;
  } else {
    col += P1 * 0.04 + P2 * 0.1 * exp(-abs(hp.x) * 2.0);
  }
  col *= fog;
  float wave = pow(0.5 + 0.5 * sin(zz * 0.4 - b * 3.1416), 6.0);
  col *= 0.75 + 0.5 * wave + 0.5 * k;
  col += P2 * exp(-length(p) * 4.0) * 0.5;
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Neo-Tokyo Cyberpunk Widebody GT Supercar driving straight ahead into the horizon with perspective tail-light trails.
const CYB_03 = `
float cyberCarD(vec2 cp, out float dCabinWin, out float dTires, out float dWing) {
  vec2 sp = vec2(abs(cp.x), cp.y);
  // Grounded wide rear slicks
  dTires = sdb(sp - vec2(0.148, -0.044), vec2(0.036, 0.035)) - 0.006;
  // Widebody rear fenders + lower diffuser valence + tapered fastback greenhouse
  float lowerBody = sdTrapezoid(cp - vec2(0.0, -0.012), 0.188, 0.172, 0.034) - 0.009;
  float shoulder  = sdTrapezoid(cp - vec2(0.0, 0.023), 0.172, 0.138, 0.016) - 0.007;
  float cabin     = sdTrapezoid(cp - vec2(0.0, 0.050), 0.130, 0.084, 0.020) - 0.007;
  float mirrors   = sdb(sp - vec2(0.144, 0.042), vec2(0.016, 0.005)) - 0.0028;
  // Swan-neck GT rear wing elevated cleanly above fastback roofline + sculpted endplates
  float wingArc   = 0.025 * cp.x * cp.x;
  float wingBlade = sdb(cp - vec2(0.0, 0.098 + wingArc), vec2(0.174, 0.0042)) - 0.002;
  float wingStrut = sdb(sp - vec2(0.062, 0.072), vec2(0.0042, 0.026));
  float wingEnd   = sdb(sp - vec2(0.174, 0.092), vec2(0.0042, 0.015)) - 0.0015;
  dWing           = min(min(wingBlade, wingStrut), wingEnd);
  float body      = smin(smin(lowerBody, shoulder, 0.009), cabin, 0.009);
  body            = min(min(body, mirrors), dWing);
  dCabinWin       = sdTrapezoid(cp - vec2(0.0, 0.051), 0.106, 0.070, 0.0135) - 0.004;
  return min(body, dTires);
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  vec2 q = p * (1.0 - 0.045 * k - 0.055 * dr - 0.035 * uBass);
  float hor = 0.06;
  vec3 col = P0 * 0.16 + P1 * 0.12 * exp(-abs(q.y - hor) * 5.0);
  // Giant Neo-Tokyo sliced moon ahead on horizon
  vec2 mp = vec2(0.0, 0.27);
  float md = length(q - mp);
  float mr = 0.19 * (1.0 + 0.06 * k);
  float stripes = smoothstep(0.0, 0.025, fract(q.y * 28.0));
  col += P3 * aaFill(md - mr) * 1.9 * mix(1.0, stripes, smoothstep(0.24, 0.0, q.y - mp.y + 0.10));
  col += P4 * exp(-abs(md - mr) * 45.0) * 0.80;
  col += P2 * exp(-md * 3.4) * 0.36;
  // Distant Neo-Tokyo skyline silhouettes flanking the highway vanishing point
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = 8.0 + fi * 8.5;
    float x = q.x * sc + fi * 11.0;
    float id = floor(x);
    float bx = (id + 0.5 - fi * 11.0) / sc;
    float centerGap = smoothstep(0.06, 0.25, abs(bx));
    float bh = (0.04 + (0.18 - fi * 0.035) * pow(hash21(vec2(id, fi)), 1.5)) * mix(0.35, 1.0, centerGap);
    float top = hor + bh;
    if (q.y > hor && q.y < top) {
      vec2 wc = vec2(x * 3.2, q.y * (60.0 - fi * 10.0));
      float lit = step(0.72, hash21(floor(wc) + fi * 9.0));
      float wsh = smoothstep(0.4, 0.3, abs(fract(wc.x) - 0.5)) * smoothstep(0.4, 0.3, abs(fract(wc.y) - 0.5));
      col = P0 * 0.025 + mix(P2, P4, 0.5) * lit * wsh * (0.9 - fi * 0.25);
      col += P3 * exp(-(top - q.y) * 115.0) * 0.35 * (1.0 - fi * 0.3);
    }
  }
  col += P1 * exp(-abs(q.y - hor) * 26.0) * 0.55;
  // Smooth forward lane weave & suspension dynamics
  float carX = sin(uTime * 0.85) * 0.042;
  float carRoll = -cos(uTime * 0.85) * 0.022;
  float carY = -0.215 + 0.008 * k;
  // Perspective 3-lane highway rushing straight toward the camera (GT supercar ~57% of center lane)
  if (q.y < hor) {
    float dy = hor - q.y;
    float z = 0.36 / max(dy, 0.002);
    float x = q.x * z;
    float speed = 11.5 + 5.0 * clamp(uEnergy, 0.0, 1.0) + 4.0 * dr;
    float zz = z + uTime * speed;
    vec3 rc = P0 * 0.045 + P1 * 0.022 * vnoise(vec2(x * 1.4, zz * 0.28));
    float road = step(abs(x), 1.82);
    // Dashed lane dividers framing the hero GT lane (+/-0.45) and outer lanes (+/-1.35)
    float lane = 0.0;
    for (int i = 0; i < 4; i++) {
      float lx = -1.35 + float(i) * 0.90;
      lane = max(lane, smoothstep(0.036, 0.012, abs(x - lx)));
    }
    rc += P4 * lane * step(0.50, fract(zz * 0.34)) * 0.72 * road;
    // Continuous glowing highway shoulder rails & rushing neon gantry light pillars
    float rail = smoothstep(0.06, 0.015, abs(abs(x) - 1.76));
    rc += mix(P2, P3, 0.4) * rail * (0.42 + 0.28 * k);
    float gantryZ = fract(zz / 4.2) * 4.2 - 2.1;
    float pillar = smoothstep(0.45, 0.0, length(vec2(abs(x) - 1.92, gantryZ)));
    rc += P2 * pillar * (1.55 + 0.85 * k);
    // Subtle moonlit wet-asphalt center sheen
    float moonSheen = exp(-abs(x) * 1.8) * (0.14 + 0.10 * vnoise(vec2(x * 6.0, zz * 1.2)));
    rc += mix(P3, P1, 0.5) * moonSheen * road;
    // Wet asphalt perspective tail-light & exhaust reflections anchored directly under rear bumper/tires
    float behindCar = smoothstep(carY - 0.020, carY - 0.090, q.y);
    float perspSpread = (hor - q.y) / max(hor - (carY - 0.045), 0.05);
    float rx = (q.x - carX) / max(perspSpread, 0.25);
    float lampRefl = exp(-abs(abs(rx) - 0.136) * 26.0);
    float exRefl   = exp(-abs(abs(rx) - 0.102) * 32.0);
    float barRefl  = exp(-abs(rx) * 10.0) * smoothstep(0.16, 0.02, abs(rx));
    float shimmer  = 0.72 + 0.28 * sin(zz * 2.0 + q.x * 32.0);
    vec3 reflCol   = mix(P1, P4, 0.42) * (lampRefl + 0.30 * barRefl) + mix(P2, P4, 0.55) * (0.65 * exRefl);
    rc += reflCol * behindCar * shimmer * (0.95 + 0.90 * k + 0.55 * uBass + 0.45 * dr);
    // Ground contact shadow directly beneath chassis & wide rear tires
    float underShadow = smoothstep(0.24, 0.06, length((q - vec2(carX, carY - 0.072)) * vec2(1.0, 3.8)));
    rc *= 1.0 - 0.86 * underShadow;
    col = mix(col, rc, clamp(1.5 / z + 0.18, 0.0, 1.0)) + P1 * 0.14 * exp(-dy * 20.0);
  }
  // Radial warp speed streaks along outer road periphery on Kick/Drop
  float ang = atan(q.y - hor, q.x + 1e-5);
  float streak = pow(0.5 + 0.5 * sin(ang * 48.0 + hash11(floor(ang * 24.0)) * 6.0), 10.0);
  col += mix(P2, P4, 0.4) * streak * smoothstep(0.24, 0.65, length(q - vec2(0.0, hor))) * (0.16 * k + 0.55 * dr);
  // Hero Widebody Cyberpunk GT Supercar driving straight ahead
  vec2 cp = rot(carRoll) * (q - vec2(carX, carY));
  float dWin, dTires, dWing;
  float dCar = cyberCarD(cp, dWin, dTires, dWing);
  float carMask = aaFill(dCar);
  vec2 nrm = vec2(0.0, 1.0);
  if (dCar > -0.005 && dCar < 0.045) {
    vec2 e = vec2(0.002, 0.0);
    float w1, t1, g1;
    nrm = normalize(vec2(
      cyberCarD(cp + e.xy, w1, t1, g1) - dCar,
      cyberCarD(cp + e.yx, w1, t1, g1) - dCar
    ) + 1e-5);
  }
  vec2 lightDir = normalize(rot(carRoll) * (mp - vec2(carX, carY)));
  float rimDir = pow(max(dot(nrm, lightDir), 0.0), 1.2);
  float rimMask = smoothstep(-0.0005, 0.0025, dCar);
  // Solid obsidian bodywork + sculpted widebody rear haunch highlights + wheel-well separation
  vec2 sp = vec2(abs(cp.x), cp.y);
  float haunchHi = exp(-abs(cp.y - 0.025) * 120.0) * smoothstep(0.06, 0.16, sp.x) * smoothstep(0.18, 0.14, sp.x);
  float wheelGap = aaFill(abs(sdb(sp - vec2(0.148, -0.022), vec2(0.041, 0.024))) - 0.0025) * step(cp.y, -0.008);
  vec3 carCol = P0 * 0.014 + P2 * 0.035 * smoothstep(-0.04, 0.075, cp.y) + mix(P3, P4, 0.4) * haunchHi * 0.28;
  carCol = mix(carCol, P0 * 0.004, max(aaFill(dTires), wheelGap * 0.85));
  // Rear fastback glass reflection + solid driver & passenger seat silhouettes
  float winMask = aaFill(dWin);
  float driverHead = length(cp - vec2(0.035, 0.052)) - 0.011;
  float driverShld = sdTrapezoid(cp - vec2(0.035, 0.038), 0.023, 0.014, 0.009);
  float passSeat   = sdTrapezoid(cp - vec2(-0.035, 0.042), 0.020, 0.012, 0.011);
  float occMask    = aaFill(min(smin(driverHead, driverShld, 0.005), passSeat));
  vec3 glassCol    = mix(P0 * 0.03, P3 * 0.30 + P4 * 0.18, smoothstep(0.036, 0.068, cp.y));
  glassCol         = mix(glassCol, P0 * 0.008, occMask);
  carCol           = mix(carCol, glassCol, winMask);
  // Subtle metallic bevel on GT wing blade & endplates
  carCol           = mix(carCol, P0 * 0.02 + P2 * 0.08 * smoothstep(0.085, 0.104, cp.y), aaFill(dWing) * 0.7);
  // Crisp Cyberpunk full-width LED lightbar + twin outer brake clusters + rear deck high-mount stop
  float ledBar     = aaFill(sdb(cp - vec2(0.0, 0.010), vec2(0.168, 0.0030)));
  float outerTop   = aaFill(sdb(sp - vec2(0.136, 0.013), vec2(0.028, 0.0042)) - 0.0015);
  float outerBot   = aaFill(sdb(sp - vec2(0.140, 0.002), vec2(0.024, 0.0035)) - 0.0015);
  float outerSide  = aaFill(sdb(sp - vec2(0.162, 0.0075), vec2(0.0042, 0.0095)) - 0.0012);
  float innerTick  = aaFill(sdb(sp - vec2(0.088, 0.010), vec2(0.007, 0.0055)));
  float thirdBrake = aaFill(sdb(cp - vec2(0.0, 0.071), vec2(0.032, 0.0020)));
  float tailGlow   = clamp(ledBar + outerTop + outerBot + outerSide + innerTick + thirdBrake, 0.0, 1.0);
  carCol           = mix(carCol, mix(P1, P4, 0.48) * (2.3 + 1.4 * k * sf()), tailGlow);
  // Recessed rear aero diffuser + crisp vertical strakes + quad plasma exhausts
  float diffRecess = aaFill(sdb(cp - vec2(0.0, -0.034), vec2(0.082, 0.015)) - 0.003);
  carCol           = mix(carCol, P0 * 0.004, diffRecess * 0.9);
  float strakes    = aaFill(sdb(vec2(mod(cp.x + 0.075, 0.03) - 0.015, cp.y + 0.034), vec2(0.0022, 0.012))) * step(abs(cp.x), 0.072);
  carCol          += P2 * strakes * 0.32;
  float exhaustD   = min(length(sp - vec2(0.095, -0.034)) - 0.0072, length(sp - vec2(0.113, -0.034)) - 0.0072);
  float exBoost    = 1.9 + 2.3 * k * sf() + 0.9 * uBass + 1.4 * dr * sf();
  carCol          += mix(P2, P4, 0.62) * aaFill(exhaustD) * exBoost;
  col = mix(col, carCol, carMask);
  // Strictly exterior skyline rim-light + localized tailbar & plasma exhaust bloom
  col += mix(P3, P4, rimDir) * rimMask * exp(-max(dCar, 0.0) * 145.0) * (0.28 + 0.72 * rimDir) * (1.35 + 0.95 * k * sf());
  col += P1 * exp(-length((cp - vec2(0.0, 0.010)) * vec2(0.55, 2.8)) * 22.0) * (0.65 + 0.75 * k + 0.45 * uBass);
  col += P2 * exp(-length((sp - vec2(0.104, -0.034)) * vec2(1.4, 2.2)) * 38.0) * (0.35 + 0.55 * k + 0.75 * dr);
  col += dropGlow(q - mp * 0.2);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Multi-ring aerospace holographic radar HUD with sdArc rings, pitch ladder, target brackets & sweep.
const CYB_04 = `
vec3 holo(vec2 p) {
  float r = length(p);
  float a = atan(p.y, abs(p.x) < 1e-5 ? 1e-5 : p.x);
  float k = kick();
  vec3 c = P0 * 0.03;
  // Fine tactical polar grid
  float polarGrid = exp(-abs(fract(r * 8.0) - 0.5) * 35.0) * 0.14 * smoothstep(0.85, 0.15, r);
  c += P1 * polarGrid;
  // Rotating radar sweep cone + leading edge
  float sweepA = mod(-uTime * (1.6 + 0.6 * uEnergy), 6.2831853) - 3.14159265;
  float angDiff = mod(sweepA - a + 6.2831853, 6.2831853);
  float sweepTrail = exp(-angDiff * 2.8) * step(angDiff, 1.6) * smoothstep(0.46, 0.04, r);
  float sweepEdge = exp(-angDiff * 75.0) * smoothstep(0.46, 0.04, r);
  c += P2 * sweepTrail * (0.42 + 0.55 * uBass);
  c += P4 * sweepEdge * (1.8 + 1.0 * k);
  // Multi-ring aerospace segmented sdArc rings
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rad = (0.14 + fi * 0.095) * (1.0 + 0.035 * k + 0.025 * uBass);
    float dirv = mod(fi, 2.0) < 1.0 ? 1.0 : -1.0;
    vec2 rp = rot(uTime * (0.35 + fi * 0.18) * dirv) * p;
    float arcW = 0.65 + 0.55 * sin(fi * 1.7 + uTime * 0.5);
    float dArc = sdArc(rp, vec2(sin(arcW), cos(arcW)), rad, 0.003);
    float dOpp = sdArc(-rp, vec2(sin(arcW * 0.7), cos(arcW * 0.7)), rad, 0.0025);
    float ringD = min(dArc, dOpp);
    c += mix(P1, P3, fi / 3.0) * (aaFill(ringD) * 1.4 + exp(-max(ringD, 0.0) * 90.0) * 0.55) * (0.85 + 0.7 * k);
  }
  // Degree tick ring
  float ticks = smoothstep(0.28, 0.08, abs(fract((a + uTime * 0.15) * 36.0 / 6.2831853) - 0.5));
  c += P3 * ticks * exp(-abs(r - 0.37) * 95.0) * (0.6 + 0.6 * uMid);
  // Aerospace artificial horizon pitch ladder (tilted with uMid)
  vec2 hp = rot(0.18 * sin(uTime * 0.7) + 0.12 * uBass * sin(uTime * 2.0)) * p;
  for (int i = -1; i <= 1; i++) {
    float fi = float(i);
    float yOff = fi * 0.10;
    float barL = sdOrientedBox(vec2(abs(hp.x), hp.y), vec2(0.055, yOff), vec2(0.135, yOff), 0.0025);
    float tickV = sdOrientedBox(vec2(abs(hp.x), hp.y), vec2(0.135, yOff), vec2(0.135, yOff - sign(fi + 0.1) * 0.016), 0.0022);
    c += P4 * aaFill(min(barL, tickV)) * (0.85 + 0.65 * k);
  }
  // Target lock-on diamond & corner brackets
  vec2 tp = rot(0.785398) * p;
  float lockD = abs(sdBox(tp, vec2(0.068 * (1.0 + 0.12 * k))));
  c += P4 * exp(-lockD * 130.0) * (1.8 + 1.2 * k);
  // Side altitude / telemetry ladders via sdOrientedBox
  vec2 sp = vec2(abs(p.x), p.y);
  float sideRail = sdOrientedBox(sp, vec2(0.56, -0.30), vec2(0.56, 0.30), 0.003);
  float altScroll = fract(p.y * 10.0 + uTime * 0.8);
  float sideTicks = step(0.42, altScroll) * step(abs(sp.x - 0.60), 0.032) * step(abs(p.y), 0.28);
  c += P2 * (aaFill(sideRail) + sideTicks * 0.75) * (0.8 + 0.5 * uBass);
  // Outer HUD frame corners
  float frame = abs(sdBox(p, vec2(0.76, 0.42)));
  float cornerMask = step(0.52, abs(p.x)) + step(0.26, abs(p.y));
  c += P3 * exp(-frame * 115.0) * clamp(cornerMask, 0.0, 1.0) * 0.95;
  return c;
}
void main() {
  ${H}
  float k = kick();
  vec2 pp = p;
  float row = floor(p.y * 16.0);
  float g = floor(uTime * 8.0);
  float act = step(0.91 - 0.22 * uHigh * sflash(), hash21(vec2(row, g)));
  pp.x += (hash21(vec2(row, g + 3.0)) - 0.5) * 0.18 * act * sflash();
  float ca = 0.003 + 0.012 * uHigh + 0.008 * k + 0.01 * uDropImpulse;
  vec3 col = vec3(holo(pp + vec2(ca, 0.0)).r, holo(pp).g, holo(pp - vec2(ca, 0.0)).b);
  col *= 0.84 + 0.16 * sin(p.y * 420.0 + uTime * 5.0);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Neon alley: raymarched alley with neon signs, floor light strips, fog and a cheap wet-floor reflection.
const CYB_05 = `
float gE;
float mapA(vec3 p) {
  float cz = floor(p.z / 3.0);
  float side = p.x < 0.0 ? -1.0 : 1.0;
  float hh = hash21(vec2(cz, side * 3.1));
  float w = 1.5 - 0.3 * hh;
  float dW = w - abs(p.x);
  float dF = p.y + 1.0;
  vec3 q = vec3(abs(p.x) - w + 0.06, p.y - 0.1, mod(p.z, 3.0) - 1.5);
  float sgn = sdBox3(q, vec3(0.04, 0.35 + 0.6 * hh, 0.05 + 0.05 * hh));
  float bar = sdBox3(vec3(q.x, p.y - (0.2 + hh * 1.2), q.z), vec3(0.04, 0.04, 0.7));
  float strip = sdBox3(vec3(abs(p.x) - 0.9, p.y + 0.99, mod(p.z, 1.5) - 0.75), vec3(0.03, 0.01, 0.3));
  float beam = sdBox3(vec3(p.x, p.y - 1.5, mod(p.z, 6.0) - 3.0), vec3(2.0, 0.05, 0.08));
  gE = min(sgn, min(bar, strip));
  return min(min(dW, dF), min(gE, beam));
}
vec3 neonAt(vec3 q) {
  float cz = floor(q.z / 3.0);
  float h = hash21(vec2(cz, 7.0));
  vec3 c = mix(P1, P2, h);
  if (q.y < -0.9) c = P3;
  return c;
}
vec3 glowMarch(vec3 ro, vec3 rd) {
  float t = 0.06;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec3 q = ro + rd * t;
    float d = mapA(q);
    float dt = max(d * 0.95, 0.11);
    acc += neonAt(q) * exp(-gE * 5.0) * dt * 0.68 * exp(-t * 0.08);
    t += dt;
    if (t > 32.0) break;
  }
  return acc;
}
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  float fov = 1.3 + 0.2 * k + 0.3 * bu + 0.3 * dr;
  vec3 ro = vec3(0.15 * sin(uTime * 0.3), -0.35 + 0.05 * sin(uTime * 0.5), uTime * 2.2);
  vec3 rd = normalize(vec3(p, fov));
  rd.xz *= rot(0.06 * sin(uTime * 0.2));
  float t = 0.1;
  vec3 acc = vec3(0.0);
  bool hit = false;
  vec3 hp = ro;
  for (int i = 0; i < 24; i++) {
    vec3 q = ro + rd * t;
    float d = mapA(q);
    float dt = max(d * 0.94, 0.065);
    acc += neonAt(q) * exp(-gE * 5.0) * dt * 0.74 * exp(-t * 0.07);
    if (d < 0.01) {
      hit = true;
      hp = q;
      break;
    }
    t += dt;
    if (t > 38.0) break;
  }
  vec3 col = acc;
  if (hit) {
    if (hp.y < -0.97) {
      vec3 rr = vec3(rd.x, -rd.y, rd.z);
      col += glowMarch(hp + vec3(0.0, 0.03, 0.0), rr) * 0.45;
    }
    if (gE < 0.02) col += neonAt(hp) * 1.6 * exp(-t * 0.07);
    col += P0 * 0.2 + P1 * 0.02;
  }
  col += P1 * 0.1 * fbm(vec2(p.x * 2.0, p.y * 3.0 + uTime * 0.1)) * exp(-length(p) * 1.5);
  col += P2 * exp(-length(p) * 4.0) * 0.25;
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Data stream torii: wireframe-glow torii gates over lane lines carrying light packets.
const CYB_06 = `
float gW;
float gK;
float gateC(vec3 q) {
  float pil = sdBox3(vec3(abs(q.x) - 1.1, q.y, q.z), vec3(0.07, 1.2, 0.07));
  float kas = sdBox3(vec3(q.x, q.y - 1.28 - 0.1 * q.x * q.x, q.z), vec3(1.7, 0.06, 0.1));
  float nuki = sdBox3(vec3(q.x, q.y - 0.8, q.z), vec3(1.1, 0.04, 0.05));
  return min(pil, min(kas, nuki));
}
float mapC(vec3 p) {
  vec3 q = p;
  q.z = mod(p.z, 4.0) - 2.0;
  float g = abs(gateC(q)) - 0.02;
  float xr = abs(mod(p.x + 0.5, 1.0) - 0.5);
  float dy = abs(p.y - 0.2) - 1.45;
  float ln = length(vec2(xr, dy)) - 0.012;
  float pk = 0.3 + 2.0 * pow(0.5 + 0.5 * sin(p.z * 1.7 - uTime * 6.0 + floor(p.x + 0.5) * 2.0), 12.0);
  if (g < ln) {
    gK = 0.0;
    gW = 1.0;
    return g;
  }
  gK = 1.0;
  gW = pk;
  return ln;
}
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  vec2 pg = p;
  float row = floor(p.y * 12.0);
  float gt = floor(uTime * 8.0);
  float act = step(0.93 - 0.25 * uHigh * sflash(), hash21(vec2(row, gt))) * sflash();
  pg.x += (hash21(vec2(row, gt + 1.0)) - 0.5) * 0.25 * act;
  float fov = 1.3 + 0.2 * k + 0.35 * bu + 0.35 * dr;
  vec3 ro = vec3(0.1 * sin(uTime * 0.3), 0.15, uTime * 3.2);
  vec3 rd = normalize(vec3(pg, fov));
  rd.xy *= rot(0.05 * sin(uTime * 0.25));
  float t = 0.2;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    vec3 q = ro + rd * t;
    float d = mapC(q);
    float gid = floor(q.z / 4.0);
    vec3 c = gK < 0.5 ? mix(P1, P2, 0.5 + 0.5 * sin(gid * 0.8 + uTime * 0.4)) * 1.4 : mix(P3, P4, clamp((gW - 0.3) * 0.5, 0.0, 1.0));
    float fg = exp(-t * 0.042);
    float dt = max(d * 0.95, 0.09);
    acc += c * gW * exp(-d * 6.0) * dt * 0.55 * fg;
    t += dt;
    if (t > 46.0) break;
  }
  vec3 col = acc;
  col += P1 * exp(-length(p) * 3.5) * (0.25 + 0.3 * uBass);
  col += P2 * 0.03 * fbm(p * 4.0 + uTime * 0.1);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Skyline voxel pulse: flying over a grid city of beat-pulsing towers; sweep wave rolls out every 4 beats.
const CYB_07 = `
float bldg(vec2 c) {
  if (abs(c.x) < 1.0 || hash21(c) < 0.15) return 0.0;
  float h = hash21(c + 4.0);
  return (0.4 + 2.2 * h * h) * (1.0 + 0.3 * kick() * h + 0.25 * uBass);
}
float mapV(vec3 p) {
  vec2 base = floor(p.xz - 0.5);
  float d = p.y;
  for (int i = 0; i < 4; i++) {
    vec2 id = base + vec2(mod(float(i), 2.0), floor(float(i) * 0.5));
    vec2 c = id + 0.5;
    float h = bldg(c);
    if (h > 0.01) {
      vec3 q = p - vec3(c.x, h * 0.5, c.y);
      d = min(d, sdBox3(q, vec3(0.36, h * 0.5, 0.36)));
    }
  }
  return d;
}
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  float b = beatT();
  float fov = 1.25 + 0.2 * k + 0.3 * bu + 0.3 * dr;
  vec3 ro = vec3(0.0, 2.2 + 0.2 * sin(uTime * 0.4), uTime * 3.0);
  vec3 rd = normalize(vec3(p, fov));
  float pa = -0.22;
  rd = vec3(rd.x, rd.y * cos(pa) + rd.z * sin(pa), rd.z * cos(pa) - rd.y * sin(pa));
  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 24; i++) {
    float d = mapV(ro + rd * t);
    if (d < 0.008) {
      hit = true;
      break;
    }
    t += d * 0.94;
    if (t > 38.0) break;
  }
  vec3 col = P0 * 0.3 + P1 * 0.15 * exp(-abs(rd.y) * 6.0);
  if (hit) {
    vec3 pos = ro + rd * t;
    vec2 e = vec2(0.012, 0.0);
    float d0 = mapV(pos);
    vec3 n = normalize(vec3(mapV(pos + e.xyy) - d0, mapV(pos + e.yxy) - d0, mapV(pos + e.yyx) - d0));
    float rg = length(pos.xz - ro.xz);
    float wv = exp(-pow((rg - fract(b * 0.25) * 40.0) * 0.4, 2.0));
    vec3 sc;
    if (pos.y < 0.02) {
      vec2 g = abs(fract(pos.xz) - 0.5);
      float line = smoothstep(0.46, 0.5, max(g.x, g.y));
      sc = P1 * line * 0.9 + P0 * 0.05;
      sc += P3 * step(abs(pos.x), 0.03) * step(0.5, fract(pos.z * 0.5)) * 1.2;
    } else if (n.y > 0.5) {
      vec2 cc = floor(pos.xz) + 0.5;
      vec2 lp = pos.xz - cc;
      float ed = max(abs(lp.x), abs(lp.y));
      sc = P2 * 3.0 * smoothstep(0.29, 0.35, ed) + P1 * 0.06;
    } else {
      float u = abs(n.x) > 0.5 ? pos.z : pos.x;
      vec2 wc = vec2(u * 5.0, pos.y * 5.0);
      vec2 id = floor(wc);
      float hw = hash21(id + floor(pos.xz) * 3.0);
      float win = step(0.5, hw) * smoothstep(0.4, 0.3, abs(fract(wc.x) - 0.5)) * smoothstep(0.42, 0.3, abs(fract(wc.y) - 0.5));
      sc = mix(P1, P3, hw) * win * 1.9 * (1.0 + 0.8 * k * step(0.8, hw)) + P0 * 0.04;
    }
    sc += P3 * wv * 1.3 * (0.3 + 0.7 * step(0.5, 1.0 - pos.y * 0.2));
    col = mix(sc, P1 * 0.1, 1.0 - exp(-t * 0.05));
  }
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Cyber oni mask: neon wireframe oni (horns, slit eyes, fangs) with a scan sweep over a data grid.
const CYB_08 = `
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  vec2 q = p / (1.0 + 0.04 * k + 0.1 * dr);
  q.y += 0.04;
  vec2 pq = vec2(q.x * (1.0 + max(-q.y, 0.0) * 1.2), q.y);
  float dH = (length(pq / vec2(0.34, 0.46)) - 1.0) * 0.3;
  vec2 ap = vec2(abs(q.x), q.y);
  float dHorn = seg(ap, vec2(0.14, 0.38), vec2(0.3, 0.78)) - 0.03;
  float dHead = min(dH, dHorn);
  vec2 e = rot(0.5) * (ap - vec2(0.15, 0.1));
  float dEye = sdBox(e, vec2(0.09, 0.022));
  float dBrow = seg(ap, vec2(0.05, 0.2), vec2(0.24, 0.3)) - 0.012;
  float dNose = seg(ap, vec2(0.0, 0.0), vec2(0.03, -0.1)) - 0.008;
  float dMouth = abs(q.y + 0.2 + 0.1 * q.x * q.x * 4.0) - 0.008;
  dMouth = max(dMouth, abs(q.x) - 0.2);
  float dFang = min(seg(ap, vec2(0.1, -0.2), vec2(0.12, -0.32)), seg(ap, vec2(0.03, -0.2), vec2(0.04, -0.28))) - 0.01;
  vec3 col = vec3(0.0);
  float inside = smoothstep(0.004, -0.004, dHead);
  col += P1 * (0.007 / (abs(dHead) + 0.007)) * 1.6;
  col += P3 * (0.005 / (abs(min(dBrow, min(dNose, min(dMouth, dFang)))) + 0.005));
  col += P4 * smoothstep(0.004, -0.004, dEye) * 3.2 * (0.8 + 0.4 * k);
  col += P3 * exp(-max(dEye, 0.0) * 40.0) * 0.5;
  float mesh = smoothstep(0.03, 0.0, abs(fract(q.x * 14.0) - 0.5) - 0.47) + smoothstep(0.03, 0.0, abs(fract(q.y * 14.0) - 0.5) - 0.47);
  col += P2 * mesh * 0.12 * inside;
  float y0 = sin(uTime * 0.8) * 0.5;
  col += P4 * exp(-abs(q.y - y0) * 25.0) * (inside * 0.8 + 0.1);
  float r = length(p);
  col += P1 * 0.15 * exp(-r * 2.5);
  float gx = abs(fract(p.x * 12.0) - 0.5);
  float colHit = step(0.7, hash21(vec2(floor(p.x * 12.0), floor(uTime * 2.0 + p.y * 3.0))));
  col += P2 * colHit * step(0.46, gx) * 0.5 * (1.0 - inside);
  col += P4 * exp(-abs(r - (1.0 - dr) * 0.9) * 35.0) * dr * 0.8 * sflash();
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Circuit sakura: Truchet neon circuit boards with travelling data pulses and a giant blooming circuit sakura.
const CYB_09 = `
vec3 circuit(vec2 p, float sc, float seed, float bright) {
  vec2 q = p * sc;
  vec2 id = floor(q);
  vec2 f = fract(q);
  float h = hash21(id + seed);
  if (h > 0.5) f.x = 1.0 - f.x;
  float h2 = hash21(id + seed + 9.0);
  float d = abs(f.x - f.y) * 0.7071;
  float line = smoothstep(0.03, 0.0, d - 0.012);
  float pulse = pow(0.5 + 0.5 * sin((f.x + f.y) * 6.283 - uTime * 3.0 + h2 * 30.0), 8.0);
  vec3 c = mix(P1, P3, h2) * line * (0.6 + 2.2 * pulse) * bright;
  float nd = min(length(f), length(f - 1.0));
  c += P4 * smoothstep(0.1, 0.07, nd) * 1.2 * bright;
  c += P2 * smoothstep(0.015, 0.0, abs(nd - 0.14)) * bright;
  return c;
}
float flowerD(vec2 q, float R) {
  float a = atan(q.y, q.x);
  float r = length(q);
  return r - R * (0.55 + 0.45 * pow(abs(cos(2.5 * a)), 0.7));
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float r = length(p);
  vec3 col = circuit(p + vec2(0.0, uTime * 0.05), 5.0, 1.0, 1.0) * 0.8;
  col += circuit(p * rot(0.3) + vec2(uTime * 0.03, 0.0), 9.0, 5.0, 0.5);
  col *= smoothstep(0.26, 0.5, r);
  float R = 0.27 * (1.0 + 0.06 * k + 0.25 * dr + 0.04 * sin(uTime));
  vec2 fq = p * rot(uTime * 0.1);
  float fd = flowerD(fq, R);
  col += mix(P2, P3, smoothstep(0.0, R, length(fq))) * smoothstep(0.01, -0.02, fd) * 1.5;
  col += P4 * (0.006 / (abs(fd) + 0.006)) * 1.2;
  float ar = atan(fq.y, fq.x);
  col += P4 * smoothstep(0.015, 0.0, abs(sin(ar * 5.0) * length(fq) * 0.6) - 0.002) * step(length(fq), R * 0.5) * 0.9;
  col += P4 * exp(-length(fq) * 30.0) * 2.5;
  col += P1 * 0.0 + P3 * exp(-abs(r - R * 1.5) * 20.0) * 0.4 * (0.5 + 0.5 * sin(atan(p.y, p.x) * 12.0 - uTime * 2.0));
  vec2 gq = vec2(p.x * 6.0 + sin(uTime * 0.3), p.y * 6.0 + uTime * 0.6);
  vec2 gid = floor(gq);
  float gh = hash21(gid);
  vec2 gf = (fract(gq) - 0.5) * rot(gh * 6.28 + uTime * (0.5 + gh));
  float fd2 = flowerD(gf, 0.16);
  col += P3 * (0.01 / (abs(fd2) + 0.01)) * 0.3 * step(0.82, gh) * smoothstep(0.3, 0.45, r);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// ================================================================ ACTION
// Shonen focus lines: layered radial speed lines tightening with build-up, impact-star hero.
const ACT_01 = `
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float bu = build();
  float r = length(p);
  float a = atan(p.y, p.x);
  vec2 dir = p / (r + 1e-4);
  vec3 col = P1 * 0.04 * exp(-r * 2.0);
  float R0 = (0.17 + 0.04 * k) * (1.0 - 0.25 * bu) + 0.1 * dr;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float n = 8.0 + fi * 7.0 + bu * 10.0;
    float v = vnoise(dir * n + vec2(uTime * (2.0 + fi), fi * 9.0));
    float l = pow(smoothstep(0.55, 0.95, v), 3.0);
    l *= smoothstep(0.25, 0.8, vnoise(dir * n * 0.5 + vec2(r * 4.0 - uTime * 9.0 * (1.0 + fi * 0.5), fi)));
    l *= smoothstep(R0, R0 + 0.35, r);
    vec3 lc = mix(P2, P4, fi * 0.45);
    col += lc * l * (1.1 + fi * 0.9);
  }
  float starR = 0.07 + 0.06 * pow(abs(cos(a * 6.0 + uTime * 0.5)), 3.0);
  starR *= 1.0 + 0.3 * k + 0.5 * dr;
  float sd = r - starR;
  col += P4 * smoothstep(0.004, -0.004, sd) * 4.0;
  col += P3 * (0.01 / (abs(sd - 0.02) + 0.01)) * 0.8;
  col += P2 * exp(-r * 5.0) * 0.5;
  col += P3 * exp(-abs(r - R0) * 25.0) * 0.4;
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Impact frame: cracks (Voronoi edges), jagged inverted burst, ink slit; a new hit every 2 beats.
const ACT_02 = `
void main() {
  ${H}
  float k = kick();
  float b = beatT();
  float id = floor(b / 2.0);
  float age = fract(b / 2.0);
  vec2 c = (vec2(hash21(vec2(id, 1.0)), hash21(vec2(id, 2.0))) - 0.5) * vec2(0.9, 0.4);
  vec2 q = p - c;
  float r = length(q);
  vec2 dir = q / (r + 1e-4);
  vec2 g = q * 5.0;
  vec2 ig = floor(g);
  vec2 fg = fract(g);
  float md = 8.0;
  float md2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = vec2(hash21(ig + o + id), hash21(ig + o + id + 17.3));
      vec2 rr = o + pt - fg;
      float dd = dot(rr, rr);
      if (dd < md) {
        md2 = md;
        md = dd;
      } else if (dd < md2) {
        md2 = dd;
      }
    }
  }
  float edge = sqrt(md2) - sqrt(md);
  float crack = smoothstep(0.09, 0.0, edge);
  float reach = 0.2 + age * 1.1;
  float rm = smoothstep(reach, reach - 0.25, r);
  float fade = pow(1.0 - age, 0.6);
  vec3 col = P1 * 0.03;
  col += P4 * crack * rm * 2.6 * fade;
  col += P2 * crack * 0.15 * exp(-r * 1.5);
  float jag = 0.5 + 0.5 * vnoise(dir * 4.0 + id) + 0.35 * vnoise(dir * 11.0 + id);
  float R = (0.1 + 0.4 * pow(1.0 - age, 2.0)) * (0.7 + 0.5 * jag);
  float d = r - R;
  float fmask = smoothstep(0.0, -0.02, d);
  float core = smoothstep(-0.03, -0.08, d);
  col += P2 * fmask * 1.3 * (1.0 - core);
  col += P4 * smoothstep(0.025, 0.0, abs(d)) * 3.2 * sflash();
  col += P3 * exp(-max(d, 0.0) * 14.0) * 0.5 * fade;
  float ang = hash21(vec2(id, 5.0)) * 3.14159;
  vec2 sdv = vec2(cos(ang), sin(ang));
  float across = dot(p - c, vec2(-sdv.y, sdv.x));
  float along = dot(p - c, sdv);
  col += P3 * (0.006 / (abs(across) + 0.006)) * smoothstep(1.2, 0.0, abs(along)) * (0.4 + 0.6 * (1.0 - age)) * 0.9;
  col += P4 * exp(-r * 18.0) * pow(1.0 - age, 3.0) * 2.0 * sflash();
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Martial stance aura burst: heroic anime martial anatomy + swept hair locks + curved cloth sash + 3-layer rim-light.
const ACT_03 = `
vec3 heatRamp(float h) {
  vec3 r = mix(P1, P2, smoothstep(0.2, 0.6, h));
  r = mix(r, P3, smoothstep(0.5, 0.9, h));
  r = mix(r, P4, smoothstep(0.85, 1.3, h));
  return r * h * 1.18;
}
float sdLimb(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float figureD(vec2 q, float t, float bass, float k) {
  vec2 qp = q - vec2(0.0, -0.02);
  // Wide heroic martial stance with tapered thigh/calf musculature & gi trousers
  float thighL = sdLimb(qp, vec2(-0.028, -0.025), vec2(-0.105, -0.138), 0.036, 0.024);
  float shinL  = sdLimb(qp, vec2(-0.105, -0.138), vec2(-0.125, -0.275), 0.025, 0.015);
  float bootL  = sdVesica(rot(0.25) * (qp - vec2(-0.136, -0.282)), 0.028, 0.016);
  float thighR = sdLimb(qp, vec2(0.028, -0.025), vec2(0.098, -0.138), 0.036, 0.024);
  float shinR  = sdLimb(qp, vec2(0.098, -0.138), vec2(0.118, -0.275), 0.025, 0.015);
  float bootR  = sdVesica(rot(-0.22) * (qp - vec2(0.130, -0.282)), 0.028, 0.016);
  float legs = smin(min(smin(thighL, shinL, 0.012), bootL), min(smin(thighR, shinR, 0.012), bootR), 0.024);
  // Heroic V-tapered torso + deltoid shoulders + flared martial gi waist hem
  float core = sdLimb(qp, vec2(0.0, -0.015), vec2(0.002, 0.135), 0.038, 0.062);
  float deltoidL = length(qp - vec2(-0.066, 0.126)) - 0.027;
  float deltoidR = length(qp - vec2(0.066, 0.126)) - 0.027;
  float giSkirt = sdTrapezoid(qp - vec2(0.0, -0.035), 0.066, 0.042, 0.038);
  float torso = smin(smin(core, giSkirt, 0.018), min(deltoidL, deltoidR), 0.016);
  // Foreshortened dynamic martial guard arms & clenched fists merged organically via smin
  float armL  = sdLimb(qp, vec2(-0.066, 0.126), vec2(-0.124, 0.062), 0.023, 0.017);
  float foreL = sdLimb(qp, vec2(-0.124, 0.062), vec2(-0.072, 0.024), 0.020, 0.015);
  float fistL = length(qp - vec2(-0.068, 0.022)) - 0.019;
  float armR  = sdLimb(qp, vec2(0.066, 0.126), vec2(0.126, 0.084), 0.023, 0.017);
  float foreR = sdLimb(qp, vec2(0.126, 0.084), vec2(0.162, 0.152 + 0.010 * k), 0.021, 0.015);
  float fistR = length(qp - vec2(0.164, 0.158 + 0.010 * k)) - 0.018;
  float leftArm  = smin(smin(armL, foreL, 0.010), fistL, 0.006);
  float rightArm = smin(smin(armR, foreR, 0.010), fistR, 0.006);
  // Tapered anime jawline/head & neck
  float neck = sdLimb(qp, vec2(0.0, 0.132), vec2(0.0, 0.178), 0.018, 0.015);
  float jaw  = sdLimb(qp, vec2(0.002, 0.180), vec2(0.002, 0.214), 0.019, 0.030);
  float head = length(qp - vec2(0.002, 0.218)) - 0.032;
  // Smoothly curved wind-swept anime hair locks smin-blended into scalp (asymmetrical dynamic sweep)
  vec2 hp = qp - vec2(0.002, 0.218);
  float fl = 0.008 * sin(t * 9.5) + 0.009 * bass;
  float scalp = length(hp - vec2(-0.005, 0.008)) - 0.034;
  vec2 hwl = vec2(hp.x + max(hp.y + 0.01, 0.0) * max(hp.y + 0.01, 0.0) * 5.2, hp.y);
  float lockL1 = sdLimb(hwl, vec2(-0.020, 0.002), vec2(-0.068 - fl, 0.018), 0.020, 0.004);
  float lockL2 = sdLimb(hwl, vec2(-0.014, 0.014), vec2(-0.056 - fl * 0.8, 0.048), 0.022, 0.005);
  float lockC  = sdLimb(hwl, vec2(-0.002, 0.018), vec2(-0.024 + fl * 0.4, 0.068 + 0.008 * bass), 0.024, 0.006);
  float lockR1 = sdLimb(hwl, vec2(0.010, 0.016),  vec2(0.016 + fl * 0.5, 0.058), 0.020, 0.005);
  float lockR2 = sdLimb(vec2(hp.x - max(hp.y + 0.01, 0.0) * max(hp.y + 0.01, 0.0) * 3.5, hp.y), vec2(0.018, 0.006), vec2(0.044 + fl * 0.7, 0.030), 0.017, 0.004);
  float hair = smin(scalp, smin(smin(lockL1, lockL2, 0.012), smin(lockC, smin(lockR1, lockR2, 0.011), 0.012), 0.012), 0.012);
  // Curved billowing cloth belt sash draped downward-left from waist
  vec2 sp2 = qp - vec2(-0.040, -0.026);
  float uS = clamp(-sp2.x / 0.145, 0.0, 1.0);
  float waveSash = sp2.y - (-0.105 * uS + 0.016 * sin(uS * 5.2 - t * 7.5) * (0.7 + bass));
  float sashW = (0.011 + 0.004 * uS) * smoothstep(1.03, 0.72, uS) * smoothstep(-0.02, 0.06, uS);
  float sash = max(abs(waveSash) - max(sashW, 0.001), max(sp2.x - 0.006, -sp2.x - 0.145));
  float body = smin(torso, legs, 0.020);
  body = smin(body, leftArm, 0.014);
  body = smin(body, rightArm, 0.014);
  body = smin(body, sash, 0.014);
  body = smin(body, smin(neck, smin(jaw, head, 0.008), 0.010), 0.012);
  return smin(body, hair, 0.010);
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float bu = build();
  vec2 q = p + vec2(0.0, 0.06);
  // Martial silhouette SDF computed first so aura pocket & interior occlusion protect silhouette under bloom
  float sd = figureD(q, uTime, uBass, k);
  float fMask = aaFill(sd);
  float auraPocket = mix(0.08, 1.0, smoothstep(0.014, 0.095, sd));
  float n = fbm(vec2(q.x * 3.5, q.y * 1.4 - uTime * 2.6));
  float n2 = fbm(vec2(q.x * 5.2 + 5.0, q.y * 2.5 - uTime * 3.2));
  float width = 0.30 + 0.07 * uBass + 0.12 * bu + 0.24 * dr + 0.05 * k;
  float body = length(q * vec2(1.0, 0.62));
  float f = 1.0 - body / (width + (n - 0.5) * 0.45 + max(q.y, 0.0) * 0.26);
  float heat = pow(clamp(f, 0.0, 1.0), 1.3) + n2 * 0.22 * clamp(f, 0.0, 1.0);
  vec3 col = heatRamp(heat) * auraPocket;
  col += P2 * 0.10 * exp(-length(q) * 2.0) * auraPocket;
  col += P4 * pow(smoothstep(0.5, 0.95, rays(q, 7.0, uTime * 0.3)), 2.0) * exp(-length(q) * 2.2) * 0.22 * auraPocket;
  // Levitating shattered ground debris chunks (solid core + restrained exterior aura edge)
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 dq = vec2(q.x * (5.0 + fi * 4.0) + fi * 9.0, q.y * (4.0 + fi * 3.0) - uTime * (0.65 + fi * 0.45));
    vec2 id = floor(dq);
    vec2 ff = fract(dq) - 0.5;
    float h = hash21(id + fi * 3.0);
    float dRock = sdParallelogram(rot(h * 6.28 + uTime) * ff, 0.11, 0.07, 0.04);
    float near = smoothstep(0.72, 0.22, abs(q.x));
    float on = step(0.83, h) * near;
    col = mix(col, P0 * 0.025, aaFill(dRock) * on);
    col += P3 * 0.24 * exp(-max(dRock, 0.0) * 24.0) * smoothstep(-0.0005, 0.0025, dRock) * on;
  }
  vec2 sg = vec2(q.x * 30.0, q.y * 30.0 - uTime * 6.0);
  float eh = hash21(floor(sg));
  col += P4 * step(0.985, eh) * smoothstep(0.35, 0.0, length(fract(sg) - 0.5)) * 0.48 * smoothstep(0.65, 0.1, abs(q.x));
  // Ground shockwave ring + charged ki sphere in raised right hand (behind silhouette core, bloom-safe)
  vec2 orbPos = vec2(0.186, 0.146 + 0.010 * k);
  float age = fract(beatT());
  vec2 gq = (q - vec2(0.0, -0.32)) * vec2(1.0, 3.0);
  col += P3 * exp(-abs(length(gq) - age * 1.3) * 25.0) * (1.0 - age) * (0.45 + 0.25 * k);
  col += P4 * exp(-length(q - orbPos) * 52.0) * (0.45 + 0.25 * k * sf() + 0.15 * uBass);
  col += P3 * exp(-length(q - orbPos) * 22.0) * (0.32 + 0.22 * uBass);
  col += dropGlow(q);
  // Solid opaque dark martial silhouette occludes all interior aura/sparks/orb/bloom
  col = mix(col, P0 * 0.008, fMask);
  // Crisp strictly-exterior directional rim-light (lum < 0.58 so Vogel bloom produces ZERO ghost-line clones inside body)
  vec2 nrm = vec2(0.0, 1.0);
  if (sd > -0.005 && sd < 0.065) {
    vec2 e = vec2(0.002, 0.0);
    nrm = normalize(vec2(
      figureD(q + e.xy, uTime, uBass, k) - sd,
      figureD(q + e.yx, uTime, uBass, k) - sd
    ) + 1e-5);
  }
  vec2 orbDir = normalize(orbPos - q);
  float rimDir = 0.20 + 0.80 * pow(max(dot(nrm, orbDir), 0.0), 1.3);
  float outerMask = smoothstep(-0.0005, 0.0025, sd);
  col += mix(P3, P4, 0.30) * exp(-max(sd, 0.0) * 145.0) * outerMask * rimDir * (0.36 + 0.14 * k * sf());
  col += P3 * exp(-max(sd, 0.0) * 32.0) * outerMask * rimDir * (0.12 + 0.10 * uBass);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Shockwave core: staggered chromatic expanding rings with jagged fronts, trailing dust and local core flash.
const ACT_04 = `
float ringE(float d, float age) {
  float edge = exp(-abs(d) * (60.0 / (0.6 + age)));
  float trail = smoothstep(-0.35, 0.0, d) * step(d, 0.0) * 0.35;
  return edge * 1.6 + trail;
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float b = beatT();
  float r = length(p);
  vec2 dir = p / (r + 1e-4);
  vec3 col = P1 * 0.06 * exp(-r * 1.5);
  vec3 rc = mix(P3, P4, 0.5);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = b * 0.5 + fi / 3.0;
    float rid = floor(ph);
    float age = fract(ph);
    float R = 1.35 * (1.0 - pow(1.0 - age, 3.0)) * (1.0 + 0.2 * dr);
    float life = pow(1.0 - age, 1.5);
    float wob = (vnoise(dir * 5.0 + fi * 7.0 + rid * 3.1) - 0.5) * 0.06 * age;
    float dd = r - R - wob;
    vec3 e = vec3(ringE(dd - 0.012, age), ringE(dd, age), ringE(dd + 0.012, age));
    col += rc * e * life * sflash() * 1.4;
    float streak = smoothstep(0.3, 0.8, vnoise(dir * 28.0 + vec2(rid, fi)));
    col += P2 * smoothstep(-0.5, 0.0, dd) * step(dd, 0.0) * streak * 0.55 * life;
  }
  float cf = pow(1.0 - fract(b), 6.0);
  col += P4 * exp(-r * 8.0) * (0.6 + 2.2 * cf) * sflash();
  col += P3 * exp(-r * 3.0) * (0.15 + 0.3 * uBass);
  col += P2 * 0.06 * fbm(dir * 3.0 + r * 3.0 - uTime * 0.2);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Slash cuts: katana strokes land on every beat; tapered white-hot core, afterglow, impact sparks.
const ACT_05 = `
void main() {
  ${H}
  float k = kick();
  float b = beatT();
  vec3 col = P0 * 0.3 + P1 * 0.05 * fbm(p * 2.5 + vec2(uTime * 0.05, 0.0));
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float idx = floor(b) - fi;
    float age = fract(b) + fi;
    float ang = hash21(vec2(idx, 1.0)) * 3.14159;
    float off = (hash21(vec2(idx, 2.0)) - 0.5) * 0.7;
    vec2 dv = vec2(cos(ang), sin(ang));
    vec2 nv = vec2(-dv.y, dv.x);
    vec2 c = nv * off;
    float along = dot(p - c, dv);
    float across = dot(p - c, nv);
    float prog = smoothstep(0.0, 0.18, age);
    float head = mix(-1.1, 1.1, prog);
    float vis = smoothstep(head, head - 0.06, along);
    float fade = exp(-age * 1.6) * step(age, 3.5);
    float taper = clamp(1.0 - abs(along) / 1.15, 0.0, 1.0);
    float w = (0.004 + 0.012 * taper) * (1.0 + age * 2.0);
    float core = smoothstep(w, 0.0, abs(across)) * vis;
    float glow = exp(-abs(across) * 18.0 / (1.0 + age)) * vis;
    col += P4 * core * 4.0 * fade * sflash();
    col += P2 * glow * 0.9 * fade;
    col += P3 * exp(-abs(across) * 60.0) * vis * fade * 0.8;
    float hd = length(vec2(along - head, across));
    col += P4 * (0.003 / (hd * hd + 0.003)) * 0.25 * fade * step(prog, 0.999) * (1.0 - prog * 0.0);
    float sp = hash21(floor((p - c) * 40.0) + idx);
    col += P3 * step(0.985, sp) * exp(-abs(across) * 6.0) * vis * fade * 1.5;
  }
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Mecha hangar alert: ribbed rectangular corridor with hazard stripes, chasing alarm lights, sweeping beams and a blast door.
const ACT_06 = `
void main() {
  ${H}
  float k = kick();
  float bu = build();
  float dr = uDropImpulse;
  float fov = 1.25 + 0.2 * k + 0.3 * bu + 0.3 * dr;
  vec3 rd = normalize(vec3(p, fov));
  float W = 1.0;
  float Hh = 0.8;
  float tx = W / max(abs(rd.x), 1e-3);
  float ty = Hh / max(abs(rd.y), 1e-3);
  float t = min(tx, ty);
  bool wall = tx < ty;
  vec3 hp = rd * t;
  float zz = hp.z + uTime * 4.0;
  float u = wall ? hp.y : hp.x;
  float fog = exp(-t * 0.18);
  float chase = pow(0.5 + 0.5 * sin(zz * 0.6 - uTime * 3.0), 6.0);
  vec3 col = P0 * 0.15;
  float rib = smoothstep(0.1, 0.0, abs(fract(zz * 0.5) - 0.5) - 0.4);
  col += P3 * rib * (0.25 + 2.2 * chase);
  float lowBand = wall ? smoothstep(-Hh + 0.3, -Hh, hp.y) : 0.0;
  float hz = step(0.5, fract((u + zz) * 2.0));
  col += P4 * hz * lowBand * 0.7 + P0 * 0.05;
  if (!wall && hp.y > 0.0) {
    float lb = smoothstep(0.1, 0.06, abs(abs(hp.x) - 0.5));
    col += P4 * lb * step(0.4, fract(zz * 0.5)) * 1.0;
  }
  if (!wall && hp.y < 0.0) {
    col += P3 * smoothstep(0.03, 0.0, abs(abs(hp.x) - 0.7)) * (0.4 + 1.6 * chase);
    col += P1 * 0.08 * fbm(vec2(hp.x * 3.0, zz * 0.5));
  }
  col *= fog;
  float r = length(p);
  float a = atan(p.y, p.x);
  float beam = pow(0.5 + 0.5 * cos((a - uTime * 1.2) * 2.0), 12.0) * exp(-r * 1.5);
  col += P3 * beam * 0.9;
  float doorR = 0.09 + 0.12 * dr;
  float seg1 = step(0.4, fract((a + uTime * 0.5) * 1.9099));
  col += P4 * seg1 * 0.008 / (abs(r - doorR) + 0.005);
  col += P3 * 0.006 / (abs(r - doorR * 0.55) + 0.006) * 0.8;
  col += P3 * exp(-r * 8.0) * (0.3 + 0.5 * k);
  col += dropGlow(p);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Fire tornado: swirling flame funnel with embers, orbiting foxfire orbs and a hot ground glow.
const ACT_07 = `
vec3 fireRamp(float h) {
  vec3 r = mix(P1, P2, smoothstep(0.2, 0.6, h));
  r = mix(r, P3, smoothstep(0.5, 0.9, h));
  r = mix(r, P4, smoothstep(0.85, 1.3, h));
  return r * h * 2.3;
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float bu = build();
  float y = p.y + 0.45;
  vec3 col = vec3(0.0);
  float wd = 0.07 + 0.36 * smoothstep(0.0, 1.1, y) * (1.0 + 0.15 * bu + 0.1 * k) + 0.08 * uBass + 0.15 * dr * smoothstep(0.0, 0.5, y);
  float sway = sin(y * 3.0 - uTime * 1.2) * 0.06 * y;
  float x = (p.x - sway) / max(wd, 1e-3);
  for (int l = 0; l < 2; l++) {
    float fl = float(l);
    float tw = y * 5.0 - uTime * (3.0 + fl) + fl * 2.0;
    float n = fbm(vec2(x * 2.0 + sin(tw) * 0.8 + fl * 3.7, y * 4.0 - uTime * (2.5 + fl * 1.3)));
    float mask = smoothstep(1.0, 0.4, abs(x) + (n - 0.5) * 0.9) * smoothstep(-0.05, 0.08, y) * smoothstep(1.5, 0.9, y);
    float heat = mask * (0.4 + 0.8 * n) * (1.3 - 0.5 * abs(x));
    col += fireRamp(heat) * (l == 0 ? 0.8 : 1.0);
  }
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    float h1 = hash21(vec2(fi, 1.0));
    float h2 = hash21(vec2(fi, 2.0));
    float ey = fract(h2 - uTime * (0.12 + 0.12 * h1)) * 1.3;
    float ew = 0.07 + 0.36 * smoothstep(0.0, 1.1, ey + 0.0);
    float ex = sin(uTime * (1.0 + h1) + fi * 3.0) * ew * 1.15 + sway;
    vec2 dv = p - vec2(ex, ey - 0.45);
    col += mix(P3, P4, h1) * 0.0004 / (dot(dv, dv) + 0.00008) * (1.0 - ey * 0.5);
  }
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float a = uTime * (0.9 + fi * 0.2) + fi * 2.1;
    vec2 op = vec2(cos(a) * 0.5, sin(a) * 0.08 + 0.05 + fi * 0.18);
    float dd = length(p - op);
    float front = 0.6 + 0.4 * sin(a + 1.57);
    col += P4 * 0.0012 / (dd * dd + 0.0006) * front;
    col += P3 * exp(-dd * 18.0) * 0.5 * front;
  }
  float gl = length((p - vec2(0.0, -0.45)) * vec2(1.0, 3.5));
  col += P2 * exp(-gl * 3.0) * 1.0 + P3 * exp(-gl * 8.0) * 0.8;
  float age = fract(beatT());
  col += P3 * exp(-abs(length((p - vec2(0.0, -0.45)) * vec2(1.0, 3.5)) - age * 1.2) * 20.0) * (1.0 - age) * 0.6;
  col += dropGlow(p - vec2(0.0, -0.2));
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Halftone explosion: rotated-grid halftone fireball with starburst rays and coarse secondary dot layer.
const ACT_08 = `
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float b = beatT();
  float id = floor(b * 0.5);
  float age = fract(b * 0.5);
  vec2 c = (vec2(hash21(vec2(id, 3.0)), hash21(vec2(id, 4.0))) - 0.5) * vec2(0.5, 0.2);
  vec2 q = p - c;
  float r = length(q);
  float a = atan(q.y, q.x);
  float R = (0.15 + 0.5 * (1.0 - pow(1.0 - age, 3.0))) * (1.0 + 0.5 * dr);
  float n = fbm(q * 4.0 + vec2(0.0, uTime * 0.5) + id);
  float dens = smoothstep(R + (n - 0.5) * 0.3, R * 0.2, r);
  float L = dens * (0.3 + 0.7 * (1.0 - r / max(R, 0.01)));
  L += 0.6 * smoothstep(R * 1.7, R * 0.5, r) * pow(0.5 + 0.5 * cos(a * 8.0 + id), 8.0);
  L *= mix(1.0, 0.45, smoothstep(0.5, 1.0, age));
  L = clamp(L, 0.0, 1.2);
  vec2 g = rot(0.785) * p / 0.024;
  vec2 f = fract(g) - 0.5;
  float rad = 0.62 * sqrt(clamp(L, 0.0, 1.0));
  float dotM = smoothstep(rad, rad - 0.08, length(f));
  vec3 dc = mix(P1, P3, smoothstep(0.2, 0.7, L));
  dc = mix(dc, P4, smoothstep(0.7, 1.0, L));
  vec3 col = dc * dotM * 2.2;
  col += P4 * smoothstep(0.9, 1.05, L) * 2.5 * sflash();
  float L2 = 0.4 * exp(-r * 2.2) * (1.0 - dens);
  vec2 g2 = rot(0.26) * p / 0.045;
  float rad2 = 0.55 * sqrt(L2);
  col += P2 * smoothstep(rad2, rad2 - 0.1, length(fract(g2) - 0.5)) * 0.9;
  col += P3 * exp(-abs(r - R) * 30.0) * 0.5 * (1.0 - age);
  col += P4 * exp(-r * 10.0) * pow(1.0 - age, 4.0) * 1.8 * sflash();
  col += dropGlow(p - c);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

// Lightning Raijin: forked bolts strike on every beat through a lit storm, with a ring of tomoe drums.
const ACT_09 = `
float boltX(float y, float seed) {
  float dx = 0.0;
  float amp = 0.22;
  float fq = 1.6;
  for (int i = 0; i < 5; i++) {
    dx += amp * (vnoise(vec2(y * fq + seed * 7.3, seed)) - 0.5) * 2.0;
    amp *= 0.5;
    fq *= 2.1;
  }
  return dx;
}
void main() {
  ${H}
  float k = kick();
  float dr = uDropImpulse;
  float b = beatT();
  vec3 col = P0 * 0.3;
  float cl = fbm(vec2(p.x * 1.6 + uTime * 0.04, p.y * 2.2 - uTime * 0.03) + fbm(p * 2.0 + uTime * 0.05) * 1.5);
  float cm = smoothstep(0.1, 0.6, p.y + 0.15) * cl;
  col += P1 * 0.2 * cm;
  float lightAmt = 0.0;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float idx = floor(b) - fi;
    float age = fract(b) + fi;
    float hs = hash21(vec2(idx, 1.0));
    float on = step(0.3, hs);
    float x0 = (hs - 0.5) * 1.2;
    float fl = exp(-age * 5.0) * on * sflash();
    float bx = x0 + boltX(p.y, idx) * smoothstep(-0.6, 0.6, p.y) * 0.7 + boltX(p.y * 0.6, idx + 3.0) * 0.3;
    float d = abs(p.x - bx);
    float vy = smoothstep(-0.55, -0.5, p.y);
    float w = 0.003 + 0.004 * dr;
    float core = smoothstep(w * 2.0, 0.0, d) * vy * on;
    float glw = (0.012 / (d + 0.012)) * vy * on;
    float brY = 0.0 - 0.1 * hs;
    float bd = abs(p.x - bx - (brY - p.y) * 0.55 * (hs > 0.6 ? 1.0 : -1.0) - boltX(p.y * 1.3, idx + 9.0) * 0.3);
    float bm = step(p.y, brY) * smoothstep(-0.5, brY, p.y) * on;
    float bcore = smoothstep(0.006, 0.0, bd) * bm * 0.7;
    float fade = exp(-age * 4.0);
    col += P4 * (core * 4.0 + bcore * 3.0) * fade;
    col += P2 * glw * 0.5 * fade;
    col += P3 * exp(-d * 2.2) * fl * 0.9 * (0.3 + cl);
    lightAmt += fl;
  }
  float h = -0.5 + (fbm(vec2(p.x * 3.0, 5.0)) - 0.5) * 0.1;
  col = mix(col, P0 * 0.02 + P2 * 0.12 * lightAmt, smoothstep(0.004, -0.004, p.y - h));
  float rr = 0.34;
  vec2 dc = vec2(0.0, 0.05);
  col += P2 * (0.004 / (abs(length(p - dc) - rr) + 0.004)) * 0.5;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float a = fi * 0.7854 + uTime * 0.15;
    vec2 dpos = dc + vec2(cos(a), sin(a)) * rr;
    float dd = length(p - dpos) - 0.035 * (1.0 + 0.4 * k * mod(fi, 2.0));
    col += P3 * smoothstep(0.004, -0.004, dd) * 1.2;
    col += P4 * (0.005 / (abs(dd) + 0.005)) * 0.5;
  }
  col += dropGlow(p - dc);
  fragColor = vec4(finish(col, uv), 1.0);
}
`;

export const SHADERS_PACK_A: ShaderMeta[] = [
  mk('zen_01', 'Torii Lantern Corridor', '鳥居の回廊', 'zen', 'high', ZEN_01),
  mk('zen_02', 'Moon Over Ink Mountains', '月と水墨の山', 'zen', 'med', ZEN_02),
  mk('zen_03', 'Moonlit Bamboo', '月下の竹林', 'zen', 'med', ZEN_03),
  mk('zen_04', 'Zen Sand Garden', '枯山水', 'zen', 'low', ZEN_04),
  mk('zen_05', 'Hanabi Reflections', '花火の水鏡', 'zen', 'med', ZEN_05),
  mk('zen_06', 'Shinkai Cloud Rift', '雲間の光', 'zen', 'med', ZEN_06),
  mk('zen_07', 'Paper Lantern Sky', '灯籠流し', 'zen', 'med', ZEN_07),
  mk('zen_08', 'Rainy Window Lo-fi', '雨の窓辺', 'zen', 'low', ZEN_08),
  mk('zen_09', 'Ensō Breath', '円相の息吹', 'zen', 'low', ZEN_09),
  mk('cyberpunk_01', 'Neon Kanji Rain', 'ネオン漢字雨', 'cyberpunk', 'med', CYB_01),
  mk('cyberpunk_02', 'Shibuya Canyon', '渋谷スクランブル', 'cyberpunk', 'med', CYB_02),
  mk('cyberpunk_03', 'Cyber Highway GT', 'ネオンハイウェイGT', 'cyberpunk', 'med', CYB_03),
  mk('cyberpunk_04', 'Holo Billboard Glitch', 'ホロ看板グリッチ', 'cyberpunk', 'low', CYB_04),
  mk('cyberpunk_05', 'Neon Alley Raymarch', 'ネオン路地裏', 'cyberpunk', 'high', CYB_05),
  mk('cyberpunk_06', 'Data Stream Torii', '電脳鳥居', 'cyberpunk', 'med', CYB_06),
  mk('cyberpunk_07', 'Skyline Voxel Pulse', '摩天楼ボクセル', 'cyberpunk', 'med', CYB_07),
  mk('cyberpunk_08', 'Cyber Oni Mask Scan', 'サイバー鬼面', 'cyberpunk', 'low', CYB_08),
  mk('cyberpunk_09', 'Circuit Sakura', '回路桜', 'cyberpunk', 'med', CYB_09),
  mk('action_01', 'Shonen Focus Lines', '少年集中線', 'action', 'low', ACT_01),
  mk('action_02', 'Impact Frame Crack', 'インパクトフレーム', 'action', 'low', ACT_02),
  mk('action_03', 'Aura Burst', '気合オーラ', 'action', 'med', ACT_03),
  mk('action_04', 'Shockwave Core', '衝撃波リング', 'action', 'low', ACT_04),
  mk('action_05', 'Slash Cuts', '剣士の斬撃', 'action', 'med', ACT_05),
  mk('action_06', 'Mecha Hangar Alert', '格納庫警報', 'action', 'low', ACT_06),
  mk('action_07', 'Fire Tornado Kitsune', '九尾の火焔旋風', 'action', 'high', ACT_07),
  mk('action_08', 'Halftone Explosion', 'ハーフトーン爆発', 'action', 'low', ACT_08),
  mk('action_09', 'Lightning Raijin', '雷神の轟き', 'action', 'med', ACT_09)
];

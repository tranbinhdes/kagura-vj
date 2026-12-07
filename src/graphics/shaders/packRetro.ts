// KAGURA VJ - Retro / City Pop 80s Extension Pack (16 original GLSL ES 3.00 shaders: retro_10..retro_25).
// Contract: LINEAR HDR output via finish(col, uv); uPalette[5] (P0..P4) only; localized SafeStrobe via S / sf();
// strict GLSL ES 3.00 (guarded atan/div/pow, explicit float literals, fixed loop bounds); 60 FPS iGPU budget.
import type { ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

// -----------------------------------------------------------------------------
// retro_10: Vector Wireframe Mountains (med)
// 80s Battlezone / synthwave wireframe ridge canyon with painter-occluded depth slices
// -----------------------------------------------------------------------------
const RETRO_10_HELPERS = `
float mtnHeight(float x, float z) {
  float canyon = smoothstep(0.35, 1.9, abs(x));
  float ridge = abs(sin(x * 1.15 + z * 0.22) * 0.55 + sin(x * 2.4 - z * 0.37) * 0.28 + cos(x * 4.1 + z * 0.6) * 0.14);
  return canyon * (0.14 + ridge * (0.48 + 0.28 * uBass + 0.18 * uBeatPulse));
}
`;
const RETRO_10_BODY = `
  float hz = 0.08;
  vec3 col = mix(P0 * 0.14 + P2 * 0.08, P0 * 0.025, smoothstep(hz, 0.72, p.y));
  // Faint vector starfield above horizon
  vec2 stg = p * 52.0;
  float sth = hash21(floor(stg));
  col += P4 * step(0.986, sth) * smoothstep(0.28, 0.04, length(fract(stg) - 0.5)) * smoothstep(hz + 0.06, hz + 0.35, p.y) * (0.5 + 0.5 * sin(t * 2.2 + sth * 40.0));
  // Distant wireframe triangle sun on horizon
  vec2 sp = p - vec2(0.0, hz + 0.19);
  float tri = sdTri(vec2(sp.x, -sp.y), 0.22 * (1.0 + 0.05 * K));
  float triEdge = exp(-abs(tri) * 95.0);
  float scanCut = step(0.32, fract((sp.y + 0.3) * 16.0)) + step(0.06, sp.y);
  col += mix(P3, P4, smoothstep(-0.15, 0.2, sp.y)) * triEdge * clamp(scanCut, 0.0, 1.0) * (1.8 + 0.8 * K) * step(hz, p.y);
  col += P1 * exp(-max(tri, 0.0) * 10.0) * 0.32 * step(hz, p.y);
  // Perspective laser road grid in canyon floor
  float dy = max(hz - p.y, 0.003);
  float zFloor = 1.0 / dy;
  float speed = t * (3.2 + 2.4 * E) + 0.45 * K;
  vec2 gp = vec2(p.x * zFloor * 0.85, zFloor * 0.75 + speed);
  vec2 gw = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.0005));
  float gridL = 1.0 - min(min(gw.x, gw.y), 1.0);
  float fogg = smoothstep(0.0, 0.12, dy);
  vec3 floorC = P0 * 0.02 + mix(P1, P2, 0.45) * gridL * fogg * (1.1 + 1.2 * K) * smoothstep(1.8, 0.3, abs(p.x * zFloor * 0.5));
  col = mix(col, floorC, step(p.y, hz));
  // 18 painter's-order wireframe mountain slices (front-to-back occlusion tracking)
  float occY = -1.0;
  float scrollZ = t * 2.4 + 0.3 * K;
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    float sliceZ = 1.15 + fi * 0.38;
    float wz = sliceZ + floor(scrollZ * 2.63) * 0.38;
    float zFrac = fract(scrollZ * 2.63);
    float effZ = max(sliceZ - zFrac * 0.38, 0.65);
    float worldX = p.x * effZ * 0.95;
    float h = mtnHeight(worldX, wz);
    float projY = hz + (h - 0.24) / effZ;
    if (projY > occY) {
      float distEdge = projY - p.y;
      if (distEdge > 0.0) {
        float depthFade = exp(-fi * 0.09);
        float wire = exp(-distEdge * (140.0 - fi * 3.5));
        float crossWire = exp(-abs(fract(worldX * 1.4) - 0.5) * 28.0) * exp(-distEdge * 32.0) * 0.45;
        vec3 wc = mix(P3, P1, fi / 18.0) * (1.7 + 1.1 * K * S);
        vec3 fillC = P0 * 0.018 + wc * (wire + crossWire) * depthFade;
        col = mix(col, fillC, smoothstep(-0.003, 0.003, distEdge));
        occY = projY;
      }
    }
  }
  col += P4 * exp(-abs(p.y - hz) * 90.0) * (0.45 + 0.55 * K);
  col += pal(length(p) * 1.4) * shock(length(p - vec2(0.0, hz))) * 1.6 * S;
`;

// -----------------------------------------------------------------------------
// retro_11: VHS Tracking Synth Wave (low)
// Analog tape tracking distortion + multi-oscillator synth waveforms + OSD timecode
// -----------------------------------------------------------------------------
const RETRO_11_HELPERS = `
vec3 synthTrace(vec2 q, float t, float k, float bass, float mid, float high) {
  vec3 c = P0 * 0.03;
  // Subtle CRT phosphor grid
  vec2 cg = abs(fract(q * 8.0) - 0.5);
  float gr = smoothstep(0.48, 0.5, max(cg.x, cg.y));
  c += P2 * gr * 0.04;
  // Dual analog synth carrier waves
  float ph = t * 3.4;
  float yA = 0.16 * sin(q.x * 6.5 - ph) * (0.45 + 0.9 * bass + 0.5 * k)
           + 0.05 * sin(q.x * 17.0 + ph * 1.8) * (0.3 + mid);
  float yB = -0.14 * cos(q.x * 5.0 + ph * 0.85) * (0.4 + 0.75 * mid + 0.4 * k)
           + 0.035 * sin(q.x * 31.0 - ph * 2.5) * (0.2 + high);
  float dA = abs(q.y - yA);
  float dB = abs(q.y - yB);
  c += P1 * (0.0018 / (dA + 0.0024)) * (0.8 + 0.75 * k);
  c += P3 * (0.0016 / (dB + 0.0026)) * (0.75 + 0.7 * bass);
  // Central harmonic Lissajous ribbon
  float yC = 0.07 * sin(q.x * 11.0 - ph * 1.4) * cos(q.x * 3.0 + t);
  c += P4 * exp(-abs(q.y - yC) * 95.0) * (1.0 + 0.7 * k);
  // Tape-deck VU segmented bar strip near bottom
  float bx = floor((q.x + 0.8) * 20.0);
  float inBar = step(abs(fract((q.x + 0.8) * 20.0) - 0.5), 0.34) * step(abs(q.x), 0.76);
  float barLvl = 0.04 + 0.14 * (0.4 + 0.6 * hash11(bx * 3.1 + floor(t * 8.0))) * (0.3 + bass + k * 0.7);
  float segY = step(0.35, fract((q.y + 0.36) * 45.0));
  float barMask = inBar * segY * step(-0.36, q.y) * step(q.y, -0.36 + barLvl);
  c += mix(P3, P1, smoothstep(-0.36, -0.22, q.y)) * barMask * 1.4;
  // Corner OSD tracking marker
  float osd = smoothstep(0.003, -0.003, sdb(q - vec2(-0.62, 0.36), vec2(0.09, 0.025)));
  c += P4 * osd * 0.9 * step(0.25, fract(t * 0.8));
  return c;
}
`;
const RETRO_11_BODY = `
  float bandY = fract(t * 0.16);
  float inBand = smoothstep(0.11, 0.0, abs(uv.y - bandY));
  float row = floor(uv.y * 135.0);
  float rowHash = hash11(row + floor(t * 14.0) * 7.3);
  float jitter = (rowHash - 0.5) * (0.012 + 0.09 * inBand * (0.5 + uBass + D));
  float wave = sin(uv.y * 34.0 + t * 8.0) * (0.002 + 0.008 * inBand + 0.006 * K);
  vec2 q = p + vec2(jitter + wave, 0.0);
  float split = 0.005 + 0.018 * inBand + 0.014 * uHigh + 0.022 * D * S;
  vec3 cR = synthTrace(q + vec2(split, 0.0), t, K, uBass, uMid, uHigh);
  vec3 cG = synthTrace(q, t, K, uBass, uMid, uHigh);
  vec3 cB = synthTrace(q - vec2(split, 0.0), t, K, uBass, uMid, uHigh);
  vec3 col = vec3(cR.r, cG.g, cB.b);
  // Magnetic tape snow inside tracking band only
  float snow = hash21(vec2(floor(gl_FragCoord.x * 0.5), row + floor(t * 24.0)));
  col += P4 * snow * inBand * (0.35 + 0.65 * K * S);
  // Fine CRT scanlines
  col *= 0.82 + 0.18 * sin(gl_FragCoord.y * 3.14159);
  col += pal(length(p)) * shock(length(p)) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_12: 80s Arcade Laser Horizon (low)
// Perspective chevron boost tunnel + sweeping overhead vector lasers + diamond reticle
// -----------------------------------------------------------------------------
const RETRO_12_BODY = `
  float hz = 0.02;
  vec3 col = P0 * 0.02;
  // Starry void sky
  vec2 sg = p * 44.0;
  float sh = hash21(floor(sg));
  col += P4 * step(0.985, sh) * smoothstep(0.25, 0.02, length(fract(sg) - 0.5)) * step(hz, p.y) * 0.65;
  // Perspective floor & ceiling laser planes
  float dy = abs(p.y - hz);
  float z = 1.0 / max(dy, 0.003);
  float speed = t * (4.2 + 2.8 * E) + 0.55 * K;
  float xw = p.x * z;
  float fade = smoothstep(0.0, 0.12, dy);
  if (p.y < hz) {
    // Arcade grid + glowing central chevron boost pads
    vec2 gp = vec2(xw * 0.65, z * 0.7 + speed);
    vec2 gw = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.0005));
    float line = 1.0 - min(min(gw.x, gw.y), 1.0);
    col += mix(P2, P1, 0.4) * line * fade * (0.75 + 0.85 * K);
    float chevCoord = fract((z * 0.4 + speed * 0.6) - abs(xw) * 0.45);
    float chev = smoothstep(0.14, 0.03, abs(chevCoord - 0.5)) * step(abs(xw), 1.35);
    col += P3 * chev * fade * (0.8 + 0.9 * K + 0.7 * D * S);
  } else {
    // Overhead sweeping laser fan beams radiating from horizon
    float a = atan(p.y - hz, p.x + 1e-5);
    float beams = pow(max(0.5 + 0.5 * sin(a * 14.0 + sin(t * 1.1) * 1.4 + uMid * 2.0), 0.0), 12.0);
    float pulseWave = 0.6 + 0.4 * sin(z * 1.6 - speed * 1.5);
    col += pal(a * 0.35 + t * 0.04) * beams * pulseWave * fade * (0.7 + 0.7 * uHigh + 0.65 * K);
  }
  // Central arcade diamond wireframe target
  vec2 dp = rot(0.785398 + sin(t * 0.5) * 0.15) * (p - vec2(0.0, hz + 0.02));
  float dDia = abs(sdb(dp, vec2(0.16 + 0.03 * K)));
  float dIn = abs(sdb(rot(0.785398) * dp, vec2(0.08 + 0.02 * uBass)));
  col += P4 * exp(-dDia * 105.0) * (1.5 + 0.9 * K);
  col += P3 * exp(-dIn * 125.0) * (1.2 + 0.8 * uBass);
  // Horizon neon seam
  col += P4 * exp(-dy * 115.0) * (0.7 + 0.7 * K);
  col += pal(length(p) * 1.5) * shock(length(p - vec2(0.0, hz))) * 0.9 * S;
`;

// -----------------------------------------------------------------------------
// retro_13: Vinyl Groove Reflection (low)
// Spinning 12-inch vinyl LP with anisotropic iridescent grooves, BPM strobe dots & tonearm
// -----------------------------------------------------------------------------
const RETRO_13_BODY = `
  vec3 col = P0 * 0.015;
  vec2 c = vec2(-0.06, 0.0);
  vec2 q = p - c;
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  float spin = t * (uBpm / 60.0) * 1.0472;
  float discR = 0.42 * (1.0 + 0.025 * K);
  float onDisc = smoothstep(discR + 0.004, discR - 0.004, r);
  // Subtle ambient rim glow behind platter
  col += P2 * exp(-max(r - discR, 0.0) * 28.0) * (0.25 + 0.35 * uBass);
  if (onDisc > 0.001) {
    // Anisotropic specular sweep across spinning vinyl grooves
    float grooveMod = sin(r * 260.0 + sin(a * 3.0 + spin) * 0.35);
    float trackGaps = smoothstep(0.015, 0.0, abs(fract(r * 14.0) - 0.5));
    float aniso = pow(max(abs(cos(a * 2.0 - 0.8 + sin(t * 0.4) * 0.3)), 0.0), 8.0);
    float spec = aniso * (0.55 + 0.45 * grooveMod) * (1.0 - 0.5 * trackGaps);
    vec3 grooveCol = P0 * 0.015 + mix(P3, P1, 0.5 + 0.5 * sin(r * 12.0 + a)) * spec * (1.1 + 0.9 * K + 0.5 * uHigh);
    // Audio-reactive groove highlight ring
    float audioRing = exp(-abs(r - (0.22 + 0.14 * fract(uBeatPhase))) * 65.0) * (0.35 + 0.75 * K);
    grooveCol += P4 * audioRing * (0.6 + 0.4 * grooveMod);
    // Center paper label (r < 0.135)
    float lbl = smoothstep(0.138, 0.134, r);
    float ra = a + spin;
    float lblStripe = step(0.0, sin(ra * 2.0)) * 0.35 + 0.65;
    vec3 lblCol = mix(P1, P3, smoothstep(0.04, 0.13, r)) * lblStripe * (0.65 + 0.3 * K);
    lblCol += P4 * exp(-abs(r - 0.09) * 140.0) * 1.1;
    // Spindle hole
    float hole = smoothstep(0.018, 0.014, r);
    vec3 discCol = mix(grooveCol, lblCol, lbl);
    discCol = mix(discCol, P0 * 0.01, hole);
    // Strobe platter dots along outer bevel
    float strobeRing = exp(-abs(r - (discR - 0.018)) * 180.0);
    float dots = smoothstep(0.25, 0.55, sin((a + spin * 1.5) * 48.0));
    discCol += P4 * strobeRing * dots * (1.0 + 0.9 * K);
    col = mix(col, discCol, onDisc);
  }
  col += P4 * exp(-abs(r - discR) * 130.0) * (0.6 + 0.65 * K);
  // Tonearm silhouette & glowing stylus LED on the right
  vec2 pivot = vec2(0.46, 0.28);
  vec2 elbow = vec2(0.36, -0.02);
  vec2 head = vec2(0.21 + 0.012 * sin(t * 2.0), -0.17);
  float arm1 = sdseg(p, pivot, elbow) - 0.011;
  float arm2 = sdseg(p, elbow, head) - 0.009;
  float cart = sdb(rot(-0.7) * (p - head), vec2(0.026, 0.014));
  float armD = min(min(arm1, arm2), cart);
  col = mix(col, P0 * 0.015, smoothstep(0.003, -0.003, armD));
  col += P4 * exp(-abs(armD) * 140.0) * 0.55;
  // Glowing stylus laser point on groove
  col += P1 * exp(-length(p - head) * 75.0) * (2.0 + 1.1 * K + 1.2 * D * S);
  col += beatRing(p, c, 0.455) * 0.35;
  col += pal(r * 2.5) * shock(r) * 0.8 * S;
`;

// -----------------------------------------------------------------------------
// retro_14: Neon Palm Boulevard (med)
// Symmetric night boulevard cruise with passing neon arches, streetlamps & palm silhouettes
// -----------------------------------------------------------------------------
const RETRO_14_BODY = `
  float hz = 0.05;
  vec3 col = mix(P2 * 0.07 + P0 * 0.06, P0 * 0.015, smoothstep(hz, 0.72, p.y));
  // Crescent retro moon + horizon glow
  vec2 mc = vec2(0.0, hz + 0.24);
  float m1 = smoothstep(0.125, 0.119, length(p - mc));
  float m2 = smoothstep(0.11, 0.104, length(p - (mc + vec2(0.035, 0.022))));
  float cres = max(m1 - m2, 0.0);
  col += P4 * cres * (2.1 + 0.55 * K);
  col += P3 * exp(-length(p - mc) * 8.5) * 0.2;
  col += P1 * exp(-abs(p.y - hz) * 20.0) * (0.28 + 0.25 * uBass);
  // Wet asphalt perspective road + dashed center line
  float dy = max(hz - p.y, 0.003);
  float z = 1.0 / dy;
  float speed = t * (4.5 + 2.8 * E) + 0.4 * K;
  float xw = p.x * z;
  float onRoad = smoothstep(1.65, 1.55, abs(xw));
  float fogg = smoothstep(0.0, 0.12, dy);
  vec3 road = P0 * 0.018 + P2 * 0.02 * vnoise(vec2(xw * 4.0, z * 0.4 + speed));
  float dash = step(abs(xw), 0.05) * step(fract(z * 0.35 + speed * 0.5), 0.48);
  road += P4 * dash * (1.2 + 0.7 * K);
  float curb = smoothstep(0.09, 0.02, abs(abs(xw) - 1.55));
  road += P1 * curb * (1.0 + 0.8 * uBass);
  // Specular wet reflection pools along road edges
  float refl = exp(-abs(abs(xw) - 1.1) * 4.5) * (0.35 + 0.65 * sin(z * 1.4 + speed * 1.8));
  road += P3 * max(refl, 0.0) * 0.48;
  col = mix(col, mix(P0 * 0.018, road, onRoad) * fogg, step(p.y, hz));
  // 8 pairs of flying neon boulevard palms & light arches
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float pz = 1.1 + 7.5 * fract(fi * 0.125 - t * (0.28 + 0.14 * E));
    float invZ = 1.0 / pz;
    float baseX = 1.65 * invZ;
    float baseY = hz - 0.95 * invZ;
    float hgt = 1.95 * invZ;
    float fadeZ = smoothstep(8.5, 5.0, pz) * smoothstep(0.95, 1.35, pz);
    // Overhead neon arch on every second pair
    if (i == 0 || i == 2 || i == 4 || i == 6) {
      float archR = baseX;
      float archD = abs(length(p - vec2(0.0, baseY + hgt * 0.85)) - archR);
      float archMask = step(baseY + hgt * 0.85, p.y);
      col += pal(fi * 0.18 + t * 0.05) * exp(-archD * (110.0 * pz * 0.35)) * archMask * fadeZ * (0.7 + 0.75 * K);
    }
    for (int s = 0; s < 2; s++) {
      float sgn = s == 0 ? -1.0 : 1.0;
      vec2 pp = p - vec2(sgn * baseX, baseY);
      float lean = sgn * 0.12 * invZ;
      float trunk = sdseg(pp, vec2(0.0), vec2(lean, hgt)) - 0.026 * invZ;
      vec2 cr = pp - vec2(lean, hgt);
      float ca = atan(cr.y, cr.x + 1e-5);
      float frond = length(cr) - 0.62 * invZ * pow(max(abs(cos(ca * 3.5)), 0.0), 0.75) * (0.7 + 0.08 * K);
      float pm = smoothstep(0.004, -0.004, min(trunk, frond));
      col = mix(col, P0 * 0.01, pm * fadeZ);
      col += P3 * exp(-abs(min(trunk, frond)) * 135.0) * fadeZ * (0.3 + 0.45 * K);
    }
  }
  col += pal(p.x * 0.5 + 0.2) * shock(length(p - vec2(0.0, hz))) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_15: XY Oscilloscope Lissajous (med)
// Tektronix CRT phosphor vector Lissajous knot with graticule ticks & beam head
// -----------------------------------------------------------------------------
const RETRO_15_BODY = `
  vec3 col = P0 * 0.015;
  // Calibrated CRT graticule crosshairs & ticks
  float ax = exp(-abs(p.x) * 280.0) + exp(-abs(p.y) * 280.0);
  float ticksX = exp(-abs(fract(p.x * 10.0) - 0.5) * 95.0) * exp(-abs(p.y) * 110.0);
  float ticksY = exp(-abs(fract(p.y * 10.0) - 0.5) * 95.0) * exp(-abs(p.x) * 110.0);
  col += P3 * (ax * 0.09 + (ticksX + ticksY) * 0.14);
  // Subtle rounded CRT bezel shadow
  float bezel = sdb(p, vec2(0.68, 0.42)) - 0.04;
  float inScope = smoothstep(0.005, -0.005, bezel);
  col += P2 * exp(-abs(bezel) * 90.0) * (0.35 + 0.35 * K);
  // Parametric XY Lissajous curve via 24 connected segments
  float fX = 3.0;
  float fY = 2.0 + step(0.5, fract(t * 0.06));
  float ph = t * 0.65 + uBass * 1.4;
  float amp = 0.33 * (1.0 + 0.14 * K + 0.12 * uBass);
  float minD = 10.0;
  float minD2 = 10.0;
  vec2 prev = vec2(sin(ph) * amp * 1.35, sin(0.0) * amp);
  vec2 prev2 = prev * 0.72;
  vec2 headPt = prev;
  float headPhase = fract(t * 0.45) * 6.2831853;
  for (int i = 1; i <= 24; i++) {
    float s = float(i) / 24.0 * 6.2831853;
    float wob = 1.0 + 0.15 * uMid * sin(s * 5.0 - t * 3.0) + 0.08 * uHigh * cos(s * 9.0 + t * 5.0);
    vec2 cur = vec2(sin(fX * s + ph) * 1.35, sin(fY * s + 0.35 * sin(t * 0.4))) * amp * wob;
    vec2 cur2 = vec2(sin((fX + 1.0) * s - ph * 0.7) * 1.35, cos(fY * s)) * amp * 0.68;
    minD = min(minD, sdseg(p, prev, cur));
    minD2 = min(minD2, sdseg(p, prev2, cur2));
    prev = cur;
    prev2 = cur2;
  }
  headPt = vec2(sin(fX * headPhase + ph) * 1.35, sin(fY * headPhase + 0.35 * sin(t * 0.4))) * amp;
  // Crisp phosphor electron beam core + tight bloom
  vec3 beam = P4 * (0.0012 / (minD + 0.0022)) * (0.85 + 0.75 * K)
            + P3 * exp(-minD * 75.0) * (1.1 + 0.7 * uBass)
            + P1 * (0.0007 / (minD2 + 0.0028)) * (0.5 + 0.6 * uMid);
  col += beam * inScope;
  // Bright traveling electron spot
  col += P4 * exp(-length(p - headPt) * 58.0) * (2.2 + 1.2 * K + 1.4 * D * S) * inScope;
  col *= 0.85 + 0.15 * sin(gl_FragCoord.y * 2.5);
  col += pal(length(p) * 2.0) * shock(length(p)) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_16: LCD Dot Matrix Pulse (low)
// Retro pocket LCD / LED dot-matrix pixel board with quantized radial wave & equalizer
// -----------------------------------------------------------------------------
const RETRO_16_BODY = `
  vec3 col = P0 * 0.025;
  vec2 gridRes = vec2(44.0, 26.0);
  vec2 gp = p * 22.0;
  vec2 cell = floor(gp);
  vec2 f = fract(gp) - 0.5;
  // Quantized cell center in normalized coordinates
  vec2 cp = (cell + 0.5) / 22.0;
  float r = length(cp);
  float a = atan(cp.y, cp.x + 1e-5);
  // Quantized rotating starburst + expanding beat ring + column EQ
  float ring = exp(-abs(r - fract(uBeatPhase) * 0.85) * 14.0) * (0.4 + 0.8 * K);
  float star = pow(max(0.5 + 0.5 * sin(a * 6.0 - t * 2.2 + r * 6.0), 0.0), 4.0) * exp(-r * 1.6);
  float eqH = 0.08 + 0.36 * mix(uBass, uHigh, abs(cp.x) * 0.9) * (0.55 + 0.45 * hash11(cell.x * 2.3 + floor(t * 6.0)));
  float eqMask = step(abs(cp.y + 0.28), eqH * 0.55) * step(abs(cp.x), 0.75);
  float val = clamp(ring * 1.1 + star * (0.6 + 0.8 * E) + eqMask * 0.85 + D * 0.7 * exp(-r * 2.5), 0.0, 1.5);
  // Crisp rounded square pixel SDF + subtle LCD shadow
  float pix = sdb(f, vec2(0.36));
  float pixSh = sdb(f - vec2(0.06, -0.06), vec2(0.36));
  float onPix = smoothstep(0.04, -0.04, pix);
  float shPix = smoothstep(0.04, -0.04, pixSh);
  float lvl = floor(clamp(val, 0.0, 1.0) * 4.0) / 4.0;
  vec3 pixCol = pal(r * 0.9 + cell.x * 0.02 + t * 0.04) * (0.25 + 2.1 * lvl) * (1.0 + 0.45 * K);
  col += P0 * 0.05 * shPix * step(0.15, lvl);
  col = mix(col, P0 * 0.04 + pixCol * step(0.12, lvl), onPix);
  col += P4 * shock(r) * onPix * 1.4 * S;
`;

// -----------------------------------------------------------------------------
// retro_17: Miami Chrome Triangle Sun (med)
// Airbrushed 80s chrome triangle over striped sun & rippling neon bay with star glints
// -----------------------------------------------------------------------------
const RETRO_17_BODY = `
  float hz = -0.08;
  vec3 col = mix(P1 * 0.055 + P0 * 0.05, P0 * 0.015, smoothstep(hz, 0.7, p.y));
  // Synthwave sliced sun
  vec2 sp = p - vec2(0.0, hz + 0.18);
  float rs = length(sp);
  float sunR = 0.25 * (1.0 + 0.04 * K);
  float stripes = mix(1.0, step(0.45, fract((sp.y + 0.25) * 18.0)), smoothstep(0.05, -0.18, sp.y));
  float sunM = smoothstep(sunR, sunR - 0.005, rs) * stripes * step(hz, p.y);
  col += P3 * exp(-rs * 11.0) * 0.22 * step(hz, p.y);
  col = mix(col, mix(P3, P4, smoothstep(-0.18, 0.22, sp.y)) * 1.85, sunM);
  // Perspective rippling neon ocean below hz
  float dy = max(hz - p.y, 0.003);
  float z = 1.0 / dy;
  float wv = 0.5 + 0.5 * sin(z * 1.6 - t * 3.2 - uBass * 2.5 + sin(p.x * 7.0 + t) * 0.8);
  float seaGlint = pow(max(wv, 0.0), 7.0) * exp(-abs(p.x) * (2.8 + dy * 6.0)) * exp(-dy * 4.5);
  vec3 sea = P0 * 0.018 + P2 * 0.025 * smoothstep(0.0, 0.25, dy) + mix(P3, P4, 0.5) * seaGlint * (1.8 + 0.85 * K);
  col = mix(col, sea, step(p.y, hz));
  // Inverted Miami Chrome Triangle hero
  vec2 tp = p - vec2(0.0, 0.12 + 0.015 * sin(t * 1.2));
  float dTri = sdTri(vec2(tp.x, -tp.y), 0.23 * (1.0 + 0.05 * K));
  float triIn = smoothstep(0.005, -0.005, dTri);
  if (triIn > 0.001) {
    // Airbrushed chrome horizon reflection inside triangle
    float chromeY = tp.y * 3.6 + 0.08 * sin(tp.x * 16.0 + t * 2.0 + uMid * 3.0);
    vec3 chromeSky = mix(P2 * 0.45, P4 * 1.5, smoothstep(0.0, 0.55, chromeY));
    vec3 chromeGnd = mix(P0 * 0.04, P1 * 1.1, smoothstep(-0.55, 0.0, chromeY));
    vec3 chrome = mix(chromeGnd, chromeSky, step(0.0, chromeY));
    chrome += P4 * exp(-abs(chromeY) * 16.0) * (1.3 + 0.8 * K);
    // Bevel highlight
    float bevel = exp(-abs(dTri) * 55.0);
    chrome += P4 * bevel * 0.8;
    col = mix(col, chrome, triIn);
  }
  col += P4 * exp(-abs(dTri) * 110.0) * (1.5 + 0.9 * K);
  // 4-point airbrush star glints at triangle vertices
  for (int i = 0; i < 3; i++) {
    vec2 vp = i == 0 ? vec2(0.0, -0.14) : (i == 1 ? vec2(-0.22, 0.23) : vec2(0.22, 0.23));
    vec2 sd = abs(tp - vp);
    float star = exp(-sd.x * 95.0) * exp(-sd.y * 11.0) + exp(-sd.y * 95.0) * exp(-sd.x * 11.0);
    float tw = 0.55 + 0.45 * sin(t * 3.2 + float(i) * 2.1 + K * 2.0);
    col += P4 * star * tw * (1.2 + 1.0 * K * S);
  }
  col += pal(rs * 2.0) * shock(rs) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_18: Disco Ball Facet Prism (med)
// Hanging faceted mirror ball in dark club void casting sweeping volumetric rays
// -----------------------------------------------------------------------------
const RETRO_18_BODY = `
  vec3 col = P0 * 0.02;
  vec2 bc = vec2(0.0, 0.08);
  vec2 bp = p - bc;
  float r = length(bp);
  float a = atan(bp.y, bp.x + 1e-5);
  float ballR = 0.24 * (1.0 + 0.04 * K + 0.07 * D);
  // 14 volumetric rotating light rays radiating outward in club haze
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float rayA = fi * 0.4488 + t * (0.28 + 0.05 * mod(fi, 3.0)) * dir;
    float da = abs(mod(a - rayA + 3.14159, 6.2831853) - 3.14159);
    float beam = smoothstep(0.085, 0.008, da) * exp(-max(r - ballR, 0.0) * 1.8) * step(ballR * 0.9, r);
    col += pal(fi * 0.14 + t * 0.05) * beam * (0.38 + 0.55 * K * S + 0.35 * uHigh);
  }
  // Hanging rod
  col += P4 * exp(-abs(p.x) * 180.0) * step(bc.y + ballR, p.y) * 0.7;
  // Faceted mirror sphere
  if (r < ballR) {
    float z = sqrt(max(ballR * ballR - r * r, 0.0)) / ballR;
    vec3 n = normalize(vec3(bp / ballR, z));
    float lon = atan(n.x, n.z + 1e-5) + t * (0.65 + 0.35 * E);
    float lat = asin(clamp(n.y, -1.0, 1.0));
    vec2 fgrid = vec2(lon * 6.5, lat * 9.0);
    vec2 fid = floor(fgrid);
    vec2 ffrac = abs(fract(fgrid) - 0.5);
    float fh = hash21(fid);
    vec3 facetN = normalize(n + vec3(fh - 0.5, fract(fh * 7.3) - 0.5, fract(fh * 3.1) - 0.5) * 0.35);
    vec3 refl = reflect(vec3(0.0, 0.0, -1.0), facetN);
    float glint = pow(max(refl.y * 0.6 + refl.x * 0.5, 0.0), 10.0);
    float seam = smoothstep(0.42, 0.49, max(ffrac.x, ffrac.y));
    vec3 fcol = mix(P0 * 0.04, pal(fh * 2.5 + t * 0.08), 0.55) * (0.45 + 0.75 * fh);
    fcol += P4 * glint * (2.6 + 1.8 * K + 1.5 * D * S);
    fcol *= 1.0 - 0.65 * seam;
    col = fcol;
  } else {
    col += P4 * exp(-(r - ballR) * 28.0) * (0.6 + 0.6 * K);
  }
  col += beatRing(p, bc, ballR * 1.18) * 0.55;
  col += dropBurst(p, bc);
`;

// -----------------------------------------------------------------------------
// retro_19: SMPTE Color-Bar Prism (low)
// Broadcast SMPTE test-card bars fractured through glass prism diamonds over dark CRT
// -----------------------------------------------------------------------------
const RETRO_19_BODY = `
  vec3 col = P0 * 0.015;
  // Dark CRT frame + outer tick border
  float frame = sdb(p, vec2(0.7, 0.4)) - 0.03;
  float inFrame = smoothstep(0.004, -0.004, frame);
  // Central prism diamond distortion field
  vec2 dp = rot(0.785398 + sin(t * 0.35) * 0.12) * p;
  float prismD = sdb(dp, vec2(0.22 + 0.03 * K));
  float inPrism = smoothstep(0.004, -0.004, prismD);
  vec2 q = mix(p, p * 0.72 + vec2(0.04 * sin(p.y * 16.0 + t * 2.0), 0.0), inPrism);
  // 7 vertical SMPTE color bars inside a compact band (high-contrast negative space above/below)
  float bandMask = step(abs(q.y - 0.04), 0.15) * step(abs(q.x), 0.58);
  float colIdx = floor((q.x + 0.58) / 1.16 * 7.0);
  float barPulse = 0.5 + 0.45 * sin(t * 3.0 + colIdx * 1.1 + uBass * 2.5);
  vec3 barCol = pal(colIdx * 0.1428 + 0.05) * (0.65 + 0.45 * K) * barPulse;
  // Lower pluge dark/pulse strip
  float lowerMask = step(-0.22, q.y) * step(q.y, -0.15) * step(abs(q.x), 0.58);
  float lIdx = floor((q.x + 0.58) / 1.16 * 7.0);
  vec3 lowCol = mix(P0 * 0.03, P4 * 0.9, step(0.5, mod(lIdx, 2.0)) * (0.35 + 0.5 * uMid));
  vec3 card = P0 * 0.015 + barCol * bandMask + lowCol * lowerMask;
  // Broadcast bullseye & crosshair reticle
  float r = length(p);
  float ring1 = exp(-abs(r - (0.26 + 0.02 * K)) * 115.0);
  float ring2 = exp(-abs(r - 0.13) * 125.0);
  float crossH = (exp(-abs(p.x) * 200.0) + exp(-abs(p.y) * 200.0)) * step(r, 0.34);
  card += P4 * (ring1 + ring2 * 0.75 + crossH * 0.55) * (0.9 + 0.6 * K);
  // Diagonal glass prism specular edge
  card += P4 * exp(-abs(prismD) * 110.0) * (1.5 + 0.95 * K);
  col = mix(col, card, inFrame);
  col += P3 * exp(-abs(frame) * 90.0) * (0.6 + 0.5 * K);
  // Rolling analog sync bar
  float syncY = fract(t * 0.18) * 1.0 - 0.5;
  col += P4 * exp(-abs(p.y - syncY) * 55.0) * 0.25 * inFrame;
  col *= 0.86 + 0.14 * sin(gl_FragCoord.y * 3.14159);
  col += pal(r * 2.0) * shock(r) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_20: Synthwave Ferris Wheel (med)
// Boardwalk neon ferris wheel silhouetted over dark bay reflection & twilight horizon
// -----------------------------------------------------------------------------
const RETRO_20_BODY = `
  float hz = -0.22;
  vec2 q = p;
  float isWater = step(p.y, hz);
  if (isWater > 0.5) {
    q.y = 2.0 * hz - p.y;
    q.x += sin(p.y * 65.0 + t * 2.4) * 0.012 * (1.0 + uBass);
  }
  vec3 col = mix(P2 * 0.055 + P0 * 0.06, P0 * 0.015, smoothstep(hz, 0.7, q.y));
  col += P3 * exp(-abs(q.y - hz) * 24.0) * (0.25 + 0.25 * uBass);
  vec2 wc = vec2(0.0, 0.14);
  vec2 wp = q - wc;
  float wr = length(wp);
  float wa = atan(wp.y, wp.x + 1e-5);
  float spin = t * (0.28 + 0.22 * E);
  float R = 0.28 * (1.0 + 0.03 * K);
  // A-frame support legs
  float leg1 = sdseg(q, wc, vec2(-0.18, hz - 0.02)) - 0.008;
  float leg2 = sdseg(q, wc, vec2(0.18, hz - 0.02)) - 0.008;
  float legs = min(leg1, leg2);
  col = mix(col, P0 * 0.01, smoothstep(0.003, -0.003, legs));
  col += P2 * exp(-abs(legs) * 140.0) * 0.55;
  // Neon outer & inner wheel rims
  float rim1 = exp(-abs(wr - R) * 125.0);
  float rim2 = exp(-abs(wr - R * 0.78) * 130.0);
  float rim3 = exp(-abs(wr - 0.045) * 135.0);
  col += P1 * rim1 * (1.5 + 1.0 * K) + P3 * rim2 * (1.2 + 0.7 * uBass) + P4 * rim3 * 1.7;
  // 12 rotating spokes + glowing gondolas
  float nSpoke = 12.0;
  float sec = 6.2831853 / nSpoke;
  float sa = abs(mod(wa + spin + sec * 0.5, sec) - sec * 0.5);
  float spoke = exp(-sa * wr * 160.0) * step(0.04, wr) * step(wr, R);
  col += P2 * spoke * (0.7 + 0.5 * uMid);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float ga = fi * sec - spin;
    vec2 gp = wc + vec2(cos(ga), sin(ga)) * R;
    float gd = sdb(q - (gp - vec2(0.0, 0.022)), vec2(0.018, 0.014));
    vec3 gc = pal(fi / 12.0 + t * 0.05);
    col += gc * exp(-max(gd, 0.0) * 150.0) * (1.5 + 0.9 * K);
  }
  // Hub starburst
  col += P4 * exp(-wr * 36.0) * (1.3 + 0.9 * K);
  // Water attenuation & shimmer
  if (isWater > 0.5) {
    col *= 0.35;
    float sh = pow(max(0.5 + 0.5 * sin(p.y * 85.0 + t * 3.0), 0.0), 5.0);
    col += P3 * sh * exp(-abs(p.x) * 3.5) * 0.25;
  }
  col += P4 * exp(-abs(p.y - hz) * 125.0) * (0.55 + 0.5 * K);
  col += pal(wr * 2.0) * shock(wr) * 0.85 * S;
`;

// -----------------------------------------------------------------------------
// retro_21: CRT RGB Phosphor Triad (low)
// Macro Trinitron aperture-grille RGB phosphor subpixels over curved vector rings
// -----------------------------------------------------------------------------
const RETRO_21_BODY = `
  vec2 cu = uv * 2.0 - 1.0;
  cu *= 1.0 + 0.1 * dot(cu, cu);
  float inCrt = step(abs(cu.x), 0.96) * step(abs(cu.y), 0.94);
  vec2 q = cu * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0) * 0.5;
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  // Concentric neon CRT test rings + audio wave ribbons
  float rings = exp(-abs(fract(r * 4.5 - t * 0.55 - 0.15 * K) - 0.5) * 14.0);
  float waveY = 0.14 * sin(q.x * 9.0 - t * 3.5) * (0.4 + uBass + 0.6 * K);
  float wave = exp(-abs(q.y - waveY) * 42.0);
  float star = pow(max(0.5 + 0.5 * cos(a * 8.0 + t * 0.9), 0.0), 6.0) * exp(-r * 2.4);
  vec3 src = P0 * 0.02
           + pal(r * 0.9 + t * 0.06) * rings * (1.2 + 0.9 * K)
           + P4 * wave * (1.5 + 1.0 * K)
           + P3 * star * (0.9 + 0.8 * uMid);
  // Macro RGB phosphor triad aperture-grille mask (visible glowing RGB stripes + dark mask gaps)
  vec2 pg = gl_FragCoord.xy * 0.42;
  float subX = fract(pg.x);
  float subY = fract(pg.y + floor(pg.x) * 0.5);
  float slot = smoothstep(0.08, 0.22, subY) * smoothstep(0.95, 0.8, subY);
  float rMask = smoothstep(0.36, 0.18, abs(subX - 0.17));
  float gMask = smoothstep(0.36, 0.18, abs(subX - 0.50));
  float bMask = smoothstep(0.36, 0.18, abs(subX - 0.83));
  vec3 triad = vec3(rMask, gMask, bMask) * slot * 2.35;
  vec3 col = src * triad * inCrt;
  // Subtle CRT glass bezel reflection
  col += P2 * exp(-abs(max(abs(cu.x) - 0.96, abs(cu.y) - 0.94)) * 90.0) * 0.45;
  col += pal(r * 2.0) * shock(r) * 1.4 * S * inCrt;
`;

// -----------------------------------------------------------------------------
// retro_22: Arcade Starfield Warp (med)
// Twin-wing starfighter with twin thruster plumes + multi-layer starfield warp
// -----------------------------------------------------------------------------
const RETRO_22_HELPERS = `
float starfighterD(vec2 sp) {
  vec2 asp = vec2(abs(sp.x), sp.y);
  // Central aerodynamic fuselage nose cone + cockpit canopy
  float nose = sdTrapezoid(sp - vec2(0.0, 0.03), 0.028, 0.006, 0.115);
  float spine = sdb(sp - vec2(0.0, -0.045), vec2(0.028, 0.055));
  // Swept twin main wings + inner intake nacelles
  float wing = sdParallelogram(asp - vec2(0.088, -0.045), 0.072, 0.032, -0.045);
  float wingTip = sdOrientedBox(asp, vec2(0.162, -0.095), vec2(0.162, 0.015), 0.005);
  float engine = sdTrapezoid(asp - vec2(0.042, -0.065), 0.016, 0.020, 0.045);
  float tailFin = sdParallelogram(asp - vec2(0.048, -0.085), 0.014, 0.026, -0.018);
  float ship = smin(nose, spine, 0.008);
  ship = min(ship, min(wing, min(wingTip, min(engine, tailFin))));
  return ship;
}
`;
const RETRO_22_BODY = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  vec3 col = P0 * 0.018;
  // 3-layer starfield warp streaks accelerating on energy & beat
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float spd = 0.35 + fi * 0.24 + 0.32 * E;
    vec2 sg = vec2(p.x * (22.0 + fi * 14.0), (p.y + t * spd) * (10.0 + fi * 6.0));
    vec2 sid = floor(sg);
    float sh = hash21(sid + fi * 19.0);
    vec2 sf = fract(sg) - 0.5;
    float streakLen = 0.08 + 0.22 * E + 0.14 * D;
    float star = step(0.945, sh) * exp(-abs(sf.x) * 14.0) * smoothstep(streakLen, 0.0, abs(sf.y));
    col += mix(P4, P3, fi * 0.4) * star * (0.6 + 0.6 * uHigh + 0.5 * K);
  }
  // Distant perspective warp grid lines at edges
  float sideGrid = exp(-abs(fract(p.x * 5.0) - 0.5) * 45.0) * smoothstep(0.25, 0.72, abs(p.x)) * 0.16;
  col += P1 * sideGrid * (0.6 + 0.8 * uBass);
  // Twin plasma laser bolts firing forward on beat
  float boltY = fract(uBeatPhase) * 1.15 - 0.25;
  for (int s = 0; s < 2; s++) {
    float sgn = s == 0 ? -1.0 : 1.0;
    vec2 bp = p - vec2(sgn * 0.162 + sin(t * 1.3) * 0.24, boltY);
    float bolt = exp(-abs(bp.x) * 135.0) * smoothstep(0.11, 0.0, abs(bp.y));
    col += P4 * bolt * (2.0 + 1.4 * K * S);
  }
  // Swept twin-wing starfighter with banking tilt & twin thruster plumes
  float bank = cos(t * 1.3) * 0.26;
  vec2 shipPos = vec2(sin(t * 1.3) * 0.24, -0.18 + 0.025 * sin(t * 2.4) + 0.018 * K);
  vec2 sp = rot(bank) * (p - shipPos);
  // Twin afterburner thruster plumes
  float plumeLen = 0.11 + 0.08 * K + 0.07 * uBass + 0.12 * D;
  for (int s = 0; s < 2; s++) {
    float sgn = s == 0 ? -1.0 : 1.0;
    vec2 tp = sp - vec2(sgn * 0.042, -0.112);
    float flicker = 0.88 + 0.12 * sin(t * 48.0 + sgn * 3.0);
    float plume = sdVesica(vec2(tp.x, tp.y + plumeLen * 0.45), plumeLen * 0.58 * flicker, plumeLen * 0.44);
    col += mix(P1, P3, 0.5) * exp(-max(plume, 0.0) * 55.0) * (1.5 + 1.3 * K * S + 0.8 * uBass);
    col += P4 * aaFill(plume * 1.45) * (2.2 + 1.2 * K * S);
  }
  float dShip = starfighterD(sp);
  float canopy = sdVesica(sp - vec2(0.0, 0.025), 0.036, 0.024);
  col = mix(col, P0 * 0.015 + P2 * 0.12 * smoothstep(-0.1, 0.1, sp.y), aaFill(dShip));
  col = mix(col, mix(P3, P4, 0.5) * 0.9, aaFill(canopy));
  // 3-layer rim-light along swept wings
  col += P4 * exp(-abs(dShip) * 140.0) * (1.4 + 0.9 * K * S);
  col += P1 * exp(-max(dShip, 0.0) * 24.0) * (0.45 + 0.55 * uBass);
  col += dropBurst(p, shipPos);
  col += pal(length(p) * 2.0) * shock(length(p - shipPos)) * 1.5 * S;
`;

// -----------------------------------------------------------------------------
// retro_23: Monorail Twilight Sky (med)
// Aerodynamic monorail bullet nose with lit cabin passenger silhouettes over twilight Tokyo
// -----------------------------------------------------------------------------
const RETRO_23_HELPERS = `
float r23Limb(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float r23TrainD(vec2 tp) {
  float body = sdb(tp - vec2(-0.16, 0.002), vec2(0.34, 0.056)) - 0.016;
  float noseUpper = r23Limb(tp, vec2(0.14, 0.022), vec2(0.385, -0.032), 0.048, 0.015);
  float noseLower = r23Limb(tp, vec2(0.12, -0.036), vec2(0.382, -0.038), 0.032, 0.016);
  return smin(body, smin(noseUpper, noseLower, 0.018), 0.022);
}
float r23PassengerD(vec2 lp, float wid) {
  float h1 = hash11(wid * 3.7 + 1.0);
  float h2 = hash11(wid * 7.3 + 2.0);
  if (h1 > 0.88) return 1.0;
  vec2 pp = lp - vec2((h1 - 0.5) * 0.018, (h2 - 0.5) * 0.005);
  float head = length(vec2(pp.x * 1.04, pp.y - 0.006)) - 0.0125;
  float neck = r23Limb(pp, vec2(0.0, -0.012), vec2(0.0, -0.002), 0.0065, 0.0055);
  float shld = r23Limb(pp, vec2(-0.022, -0.017), vec2(0.022, -0.017), 0.011, 0.011);
  float torso = r23Limb(pp, vec2(0.0, -0.042), vec2(0.0, -0.015), 0.027, 0.020);
  return smin(smin(torso, shld, 0.009), smin(neck, head, 0.004), 0.006);
}
`;

const RETRO_23_BODY = `
  p /= 1.0 + 0.05 * K + 0.04 * uBass;
  vec3 col = mix(P2 * 0.09 + P0 * 0.07, P0 * 0.018, smoothstep(-0.15, 0.65, p.y));
  // Twilight crescent moon via sdMoon
  vec2 mc = vec2(-0.42, 0.28);
  float moonD = sdMoon(rot(-0.45) * (p - mc), 0.036, 0.072, 0.058);
  col += P4 * aaFill(moonD) * 2.1;
  col += P3 * exp(-length(p - mc) * 9.5) * 0.28;
  // Background city silhouette + twinkling windows
  float cx = p.x * 11.0 + t * 0.08;
  float cid = floor(cx);
  float ch = hash11(cid * 2.7 + 3.0);
  float top = -0.34 + 0.24 * ch;
  float inBld = step(p.y, top);
  vec3 bld = P0 * 0.015;
  vec2 wg = vec2(fract(cx) * 5.0, p.y * 24.0);
  float win = step(0.62, hash21(floor(wg) + cid * 5.0)) * step(fract(wg.x), 0.55) * step(fract(wg.y), 0.5);
  bld += mix(P3, P4, ch) * win * 0.72 * step(p.y, top - 0.02);
  col = mix(col, bld, inBld);
  // Elevated monorail viaduct beam & glowing guideway rail
  vec2 rp = rot(-0.08) * (p - vec2(0.0, -0.02));
  float beam = sdb(rp - vec2(0.0, -0.055), vec2(1.4, 0.028));
  col = mix(col, P0 * 0.015 + P2 * 0.03, aaFill(beam));
  float railGlow = exp(-abs(rp.y - (-0.026)) * 135.0);
  col += P1 * railGlow * (1.2 + 0.9 * K);
  float px = fract(rp.x * 3.2 + t * 0.42) - 0.5;
  float pylon = step(abs(px), 0.055) * step(rp.y, -0.08);
  col = mix(col, P0 * 0.012, pylon);
  float marker = exp(-abs(px) * 45.0) * exp(-abs(rp.y - (-0.055)) * 115.0);
  col += P3 * marker * (1.2 + 1.0 * K);
  // Aerodynamic monorail train nose + passenger cabin gliding smoothly
  float trainX = fract(t * 0.12) * 2.6 - 1.3;
  vec2 tp = rp - vec2(trainX, 0.038);
  // Sleek fuselage body + smoothly sculpted aerodynamic bullet nose on right (+x)
  float trainD = r23TrainD(tp);
  // Flush wraparound sloped cockpit windshield
  float cockpit = sdParallelogram(tp - vec2(0.245, 0.016), 0.048, 0.013, -0.036);
  float trainM = aaFill(trainD);
  float shellInnerM = aaFill(trainD + 0.004);
  vec3 shellCol = mix(P0 * 0.02 + P2 * 0.08, P4 * 0.16, smoothstep(-0.045, 0.06, tp.y));
  col = mix(col, shellCol, trainM);
  col = mix(col, mix(P0 * 0.015, P4 * 0.42 + P3 * 0.30, smoothstep(-0.01, 0.025, tp.y)), aaFill(cockpit) * shellInnerM);
  // Warm illuminated cabin windows with natural single-per-window passenger silhouettes
  float wid = floor((tp.x + 0.055) / 0.11);
  vec2 winP = vec2(mod(tp.x + 0.055, 0.11) - 0.055, tp.y - 0.010);
  float cabWin = sdb(winP, vec2(0.042, 0.026)) - 0.005;
  float inCab = step(-0.385, tp.x) * step(tp.x, 0.165) * aaFill(cabWin);
  float passD = r23PassengerD(winP, wid);
  float passMask = aaFill(passD);
  vec3 winLit = mix(P3, P4, 0.55) * (1.85 + 0.8 * K);
  winLit = mix(winLit, P0 * 0.022, passMask * 0.92);
  col = mix(col, winLit, inCab * trainM);
  // Racing livery accent stripe clipped cleanly inside hull + strictly exterior rim-light
  float stripe = smoothstep(0.004, 0.001, abs(tp.y + 0.032)) * aaFill(trainD + 0.005);
  col += P1 * stripe * (1.1 + 0.65 * K);
  if (trainD > -0.002 && trainD < 0.045) {
    vec2 e = vec2(0.0015, 0.0);
    vec2 tn = normalize(vec2(
      r23TrainD(tp + e.xy) - r23TrainD(tp - e.xy),
      r23TrainD(tp + e.yx) - r23TrainD(tp - e.yx)
    ) + 1e-6);
    vec2 moonDir = normalize(vec2(-0.35, 0.94));
    float tRimMask = smoothstep(-0.0005, 0.0025, trainD);
    float tFacing = max(dot(tn, moonDir), 0.0);
    col += mix(P3, P4, 0.65) * tRimMask * tFacing * exp(-max(trainD, 0.0) * 140.0) * (1.15 + 0.75 * K * S);
  }
  // Forward aerodynamic headlight cone
  vec2 hp = tp - vec2(0.398, -0.035);
  float cone = smoothstep(0.09, 0.0, abs(hp.y) - hp.x * 0.22) * step(0.0, hp.x) * exp(-hp.x * 3.2);
  col += P4 * cone * (1.15 + 0.95 * K);
  col += pal(length(p)) * shock(length(p - vec2(trainX, 0.03))) * 0.9 * S;
`;

// -----------------------------------------------------------------------------
// retro_24: Cassette VU Meter Glow (med)
// Dual vintage backlit analog needle VU meters + central VFD peak-hold equalizer
// -----------------------------------------------------------------------------
const RETRO_24_BODY = `
  vec3 col = P0 * 0.015;
  // Brushed dark aluminum hi-fi faceplate
  float plate = sdb(p, vec2(0.76, 0.42)) - 0.02;
  float inPlate = smoothstep(0.004, -0.004, plate);
  float brush = 0.85 + 0.15 * vnoise(vec2(p.x * 6.0, p.y * 190.0));
  col = mix(col, (P0 * 0.022 + P2 * 0.01) * brush, inPlate);
  col += P2 * exp(-abs(plate) * 105.0) * 0.55;
  // Dual backlit analog VU meter windows (Left = Bass/Kick, Right = Mid/High)
  for (int i = 0; i < 2; i++) {
    float sgn = i == 0 ? -1.0 : 1.0;
    vec2 vc = vec2(sgn * 0.37, 0.09);
    vec2 vp = p - vc;
    float win = sdb(vp, vec2(0.25, 0.17)) - 0.015;
    float inWin = smoothstep(0.004, -0.004, win);
    vec3 dial = mix(P3 * 0.14, P4 * 0.26, smoothstep(-0.17, 0.14, vp.y)) * (0.8 + 0.35 * K);
    // Curved dB scale arc & red overload zone
    vec2 np = vp - vec2(0.0, -0.14);
    float nr = length(np);
    float na = atan(np.y, np.x + 1e-5);
    float arc = exp(-abs(nr - 0.22) * 140.0) * step(0.82, na) * step(na, 2.32);
    float ticks = exp(-abs(fract(na * 8.0) - 0.5) * 38.0) * exp(-abs(nr - 0.22) * 55.0) * step(0.82, na) * step(na, 2.32);
    vec3 scaleCol = na < 1.28 ? P1 * 1.9 : P4 * 1.1;
    dial += scaleCol * (arc + ticks * 0.7);
    // Audio-driven swinging needle
    float lvl = i == 0 ? clamp(uBass * 0.72 + K * 0.48, 0.0, 1.15) : clamp(uMid * 0.65 + uHigh * 0.4 + K * 0.3, 0.0, 1.15);
    float nAng = mix(2.26, 0.88, clamp(lvl, 0.0, 1.0));
    vec2 tip = vec2(cos(nAng), sin(nAng)) * 0.235;
    float nd = sdseg(np, vec2(0.0), tip);
    dial += P0 * 0.01 * smoothstep(0.006, 0.002, nd);
    dial += P4 * exp(-nd * 180.0) * (1.0 + 0.8 * K);
    col = mix(col, dial, inWin);
    col += P4 * exp(-abs(win) * 125.0) * (0.75 + 0.5 * K);
  }
  // Central VFD segmented equalizer bar matrix below meters
  vec2 ep = p - vec2(0.0, -0.22);
  float eqBox = sdb(ep, vec2(0.62, 0.1)) - 0.01;
  col = mix(col, P0 * 0.012, smoothstep(0.004, -0.004, eqBox));
  col += P2 * exp(-abs(eqBox) * 120.0) * 0.45;
  float bx = floor((ep.x + 0.6) * 20.0);
  float band = mix(uBass, mix(uMid, uHigh, smoothstep(8.0, 20.0, bx)), smoothstep(0.0, 12.0, bx));
  float bh = 0.02 + 0.14 * clamp(band * (0.7 + 0.3 * hash11(bx * 1.7 + floor(t * 7.0))) + 0.22 * K, 0.0, 1.0);
  float inBar = step(abs(fract((ep.x + 0.6) * 20.0) - 0.5), 0.34) * step(abs(ep.x), 0.58);
  float segY = step(0.32, fract((ep.y + 0.085) * 55.0));
  float barOn = inBar * segY * step(-0.085, ep.y) * step(ep.y, -0.085 + bh);
  col += mix(P3, P1, smoothstep(-0.085, 0.06, ep.y)) * barOn * (1.35 + 0.7 * K);
  // Glowing peak indicator LEDs
  col += P1 * exp(-length(p - vec2(0.0, 0.29)) * 55.0) * (0.9 + 1.8 * K * S);
  col += pal(length(p)) * shock(length(p)) * 0.8 * S;
`;

// -----------------------------------------------------------------------------
// retro_25: Vaporwave Marble Pedestal (high)
// 3D raymarched classical marble pedestal + levitating chrome crystal over neon grid
// (Bounded <= 26 raymarch steps, early-out, zero fbm inside raymarch loop!)
// -----------------------------------------------------------------------------
const RETRO_25_HELPERS = `
float sdOcta(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}
float sdCyl(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}
vec2 mapVapor(vec3 p, float t, float k, float dImp) {
  // Fluted classical pedestal
  vec3 qp = p - vec3(0.0, -0.68, 0.0);
  float colR = 0.34 - 0.018 * cos(atan(qp.z, qp.x + 1e-5) * 12.0);
  float column = sdCyl(qp, colR, 0.58);
  float capTop = sdBox3(p - vec3(0.0, -0.07, 0.0), vec3(0.46, 0.06, 0.46));
  float capBot = sdBox3(p - vec3(0.0, -1.24, 0.0), vec3(0.48, 0.07, 0.48));
  float ped = min(column, min(capTop, capBot));
  // Levitating rotating octahedron crystal above pedestal
  vec3 cp = p - vec3(0.0, 0.58 + 0.07 * sin(t * 1.4) + 0.08 * k, 0.0);
  cp.xz = rot(t * 0.65) * cp.xz;
  cp.xy = rot(0.35 * sin(t * 0.5)) * cp.xy;
  float gem = sdOcta(cp, 0.42 * (1.0 + 0.1 * k + 0.16 * dImp));
  float d = min(ped, gem);
  float matId = gem < ped ? 2.0 : 1.0;
  return vec2(d, matId);
}
vec3 calcNormVapor(vec3 p, float t, float k, float dImp) {
  vec2 e = vec2(0.0025, 0.0);
  return normalize(vec3(
    mapVapor(p + e.xyy, t, k, dImp).x - mapVapor(p - e.xyy, t, k, dImp).x,
    mapVapor(p + e.yxy, t, k, dImp).x - mapVapor(p - e.yxy, t, k, dImp).x,
    mapVapor(p + e.yyx, t, k, dImp).x - mapVapor(p - e.yyx, t, k, dImp).x
  ));
}
`;
const RETRO_25_BODY = `
  vec3 ro = vec3(sin(t * 0.18) * 0.45, 0.24, -3.15);
  vec3 rd = normalize(vec3(p.x, p.y - 0.04, 1.55));
  // Background twilight sky + distant striped vaporwave sun
  vec3 col = mix(P2 * 0.055 + P0 * 0.06, P0 * 0.015, smoothstep(-0.05, 0.65, rd.y));
  vec2 sunUv = vec2(rd.x, rd.y - 0.12);
  float sunD = length(sunUv);
  float sunStripe = mix(1.0, step(0.45, fract((sunUv.y + 0.2) * 18.0)), smoothstep(0.04, -0.15, sunUv.y));
  col = mix(col, mix(P3, P4, smoothstep(-0.15, 0.18, sunUv.y)) * 1.65, smoothstep(0.24, 0.23, sunD) * sunStripe * step(-0.02, rd.y));
  // Infinite perspective neon floor grid at y = -1.31
  if (rd.y < -0.002) {
    float tf = (-1.31 - ro.y) / rd.y;
    if (tf > 0.0 && tf < 28.0) {
      vec3 fp = ro + rd * tf;
      vec2 gp = fp.xz * 0.75 + vec2(0.0, t * 0.9);
      vec2 gw = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.001));
      float line = 1.0 - min(min(gw.x, gw.y), 1.0);
      float fog = exp(-tf * 0.1);
      col = P0 * 0.015 + mix(P1, P3, 0.45) * line * fog * (0.85 + 0.75 * K);
    }
  }
  // Bounded 26-step raymarch for marble pedestal & floating crystal
  float dist = 0.0;
  float matId = 0.0;
  bool hit = false;
  for (int i = 0; i < 26; i++) {
    vec3 pos = ro + rd * dist;
    vec2 res = mapVapor(pos, t, K, D);
    if (res.x < 0.012) {
      hit = true;
      matId = res.y;
      break;
    }
    dist += res.x;
    if (dist > 14.0) break;
  }
  if (hit) {
    vec3 hp = ro + rd * dist;
    vec3 n = calcNormVapor(hp, t, K, D);
    vec3 l1 = normalize(vec3(1.8, 2.2, -1.6));
    vec3 l2 = normalize(vec3(-2.0, 0.6, -1.0));
    float diff1 = max(dot(n, l1), 0.0);
    float diff2 = max(dot(n, l2), 0.0);
    float fres = pow(max(1.0 - max(dot(-rd, n), 0.0), 0.0), 3.0);
    if (matId < 1.5) {
      // Procedural marble veining evaluated ONCE at hit point
      float vein = abs(sin((hp.x * 2.4 + hp.y * 1.8 + vnoise(hp.xz * 3.5 + hp.y * 2.0) * 2.5) * 3.2));
      float mLine = smoothstep(0.18, 0.0, vein);
      vec3 baseM = mix(P0 * 0.1 + P2 * 0.06, P4 * 0.45, 0.3) * (0.3 + 0.65 * diff1 + 0.4 * diff2);
      baseM += mix(P1, P3, 0.5) * mLine * (0.4 + 0.45 * K);
      baseM += P3 * fres * 0.65;
      col = baseM;
    } else {
      // Iridescent chrome octahedron crystal
      vec3 rf = reflect(rd, n);
      vec3 env = mix(P1 * 0.22, P4 * 1.6, smoothstep(-0.3, 0.6, rf.y)) + P3 * exp(-abs(rf.y) * 11.0) * 1.1;
      col = env * (0.65 + 0.55 * diff1) + pal(dot(n, rd) * 1.2 + t * 0.08) * fres * (1.3 + 0.8 * K);
    }
  }
  col += pal(length(p) * 1.5) * shock(length(p)) * 0.8 * S;
`;

// -----------------------------------------------------------------------------
// retro_26: AE Analog Spline & Dots (low)
// CRT analog spline curve + sample dots + warm phosphor graticule
// -----------------------------------------------------------------------------
const RETRO_26_BODY = `
  vec2 cu = uv * 2.0 - 1.0;
  cu *= 1.0 + 0.06 * dot(cu, cu);
  float inCrt = step(abs(cu.x), 0.98) * step(abs(cu.y), 0.96);
  vec2 q = cu * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0) * 0.5;
  vec3 col = P0 * 0.018;

  // Vintage studio oscilloscope graticule grid
  vec2 gr = abs(fract(q * 6.0) - 0.5);
  float gridL = exp(-min(gr.x, gr.y) * 55.0) * 0.14;
  col += P2 * gridL;
  col += P2 * exp(-min(abs(q.x), abs(q.y)) * 90.0) * 0.24;

  // Smooth AE spline curve via 3-tap quadratic blend of aeSpec
  float x01 = clamp(cu.x * 0.5 + 0.5, 0.0, 1.0);
  float sM = aeSpec(x01);
  float sL = aeSpec(clamp(x01 - 0.02, 0.0, 1.0));
  float sR = aeSpec(clamp(x01 + 0.02, 0.0, 1.0));
  float spec = 0.25 * sL + 0.5 * sM + 0.25 * sR;
  float pk = aePeak(x01);

  float yWave = -0.14 + spec * 0.42 * (0.8 + 0.35 * K) + sin(q.x * 10.0 - t * 3.0) * (0.01 + 0.02 * spec);
  float yPeak = -0.14 + pk * 0.42 * (0.8 + 0.35 * K);

  float dCurve = abs(q.y - yWave);
  float w = max(fwidth(dCurve), 0.002);
  float core = 1.0 - smoothstep(0.002, 0.002 + w * 1.5, dCurve);
  col += mix(P1, P3, x01) * exp(-dCurve * 36.0) * (0.55 + 0.75 * K * S);
  col += P4 * core * (1.25 + 0.85 * K * S);
  col += P3 * exp(-abs(q.y - yPeak) * 115.0) * 0.55;

  // 32 discrete glowing sample dots
  float cell = x01 * 32.0;
  float cx = (floor(cell) + 0.5) / 32.0;
  float cSpec = aeSpec(cx);
  float cY = -0.14 + cSpec * 0.42 * (0.8 + 0.35 * K) + sin(((cx * 2.0 - 1.0) * (uResolution.x / max(uResolution.y, 1.0)) * 0.5) * 10.0 - t * 3.0) * (0.01 + 0.02 * cSpec);
  float asp = uResolution.x / max(uResolution.y, 1.0);
  float dDot = length(vec2((x01 - cx) * asp * 0.8, q.y - cY));
  col += P4 * (smoothstep(0.009, 0.003, dDot) + exp(-dDot * 80.0) * 0.45) * (1.0 + 0.9 * K * S);

  col *= (0.86 + 0.14 * sin(gl_FragCoord.y * 3.14159)) * inCrt;
  col += P4 * shock(length(q)) * 1.1 * S * inCrt;
`;

// -----------------------------------------------------------------------------
// retro_27: AE 80s Studio Oscilloscope (low)
// Dual-trace 80s studio phosphor grid oscilloscope (L+R phase-offset aeSpec traces)
// -----------------------------------------------------------------------------
const RETRO_27_BODY = `
  vec3 col = P0 * 0.016;
  // Studio phosphor graticule + tick rulers
  vec2 gg = abs(fract(p * 5.0) - 0.5);
  col += P2 * exp(-min(gg.x, gg.y) * 60.0) * 0.14;
  float axisTick = exp(-abs(fract(p.x * 25.0) - 0.5) * 35.0) * exp(-abs(p.y) * 45.0);
  col += P2 * (exp(-abs(p.y) * 110.0) * 0.28 + axisTick * 0.35);

  float x01 = clamp(uv.x, 0.0, 1.0);
  float specA = aeSpec(x01);
  float specB = aeSpec(1.0 - x01);
  float pkA = aePeak(x01);

  // Trace A (upper positive channel) & Trace B (lower inverted channel)
  float modA = sin(p.x * 16.0 - t * 6.0) * (0.015 + 0.035 * specA);
  float modB = cos(p.x * 14.0 + t * 5.2) * (0.015 + 0.035 * specB);
  float yA = 0.09 + (specA * 0.30 * (0.8 + 0.4 * K) + modA) * (0.35 + 0.65 * sin(x01 * 3.14159));
  float yB = -0.09 - (specB * 0.30 * (0.8 + 0.4 * K) + modB) * (0.35 + 0.65 * sin(x01 * 3.14159));
  float yPk = 0.09 + (pkA * 0.32 * (0.8 + 0.4 * K)) * (0.35 + 0.65 * sin(x01 * 3.14159));

  float dA = abs(p.y - yA);
  float dB = abs(p.y - yB);
  float wA = max(fwidth(dA), 0.002);
  float wB = max(fwidth(dB), 0.002);

  col += P3 * exp(-dA * 38.0) * (0.65 + 0.75 * K * S);
  col += P4 * (1.0 - smoothstep(0.002, 0.002 + wA * 1.5, dA)) * (1.2 + 0.8 * K * S);
  col += P1 * exp(-dB * 38.0) * (0.65 + 0.75 * K * S);
  col += P4 * (1.0 - smoothstep(0.002, 0.002 + wB * 1.5, dB)) * (1.1 + 0.8 * K * S);
  col += P2 * exp(-abs(p.y - yPk) * 120.0) * 0.55;

  // Phosphor beam sweep highlight
  float sweepX = fract(t * 0.45);
  float beam = exp(-abs(uv.x - sweepX) * 24.0);
  col += P4 * beam * (exp(-dA * 22.0) + exp(-dB * 22.0)) * 0.55;
  col *= 0.88 + 0.12 * sin(gl_FragCoord.y * 3.14159);
  col += dropGlow(p) * 0.7;
`;

export const SHADERS_RETRO_EXT: ShaderMeta[] = [
  mk('retro_10', 'Vector Wireframe Mountains', 'ワイヤーフレーム山脈', 'retro', 'med', RETRO_10_HELPERS, RETRO_10_BODY),
  mk('retro_11', 'VHS Tracking Synth Wave', 'VHSトラッキング波形', 'retro', 'low', RETRO_11_HELPERS, RETRO_11_BODY),
  mk('retro_12', '80s Arcade Laser Horizon', '80sレーザーホライゾン', 'retro', 'low', '', RETRO_12_BODY),
  mk('retro_13', 'Vinyl Groove Reflection', 'アナログレコードの輝き', 'retro', 'low', '', RETRO_13_BODY),
  mk('retro_14', 'Neon Palm Boulevard', 'ネオン椰子ブールバード', 'retro', 'med', '', RETRO_14_BODY),
  mk('retro_15', 'XY Oscilloscope Lissajous', 'XYオシロスコープ', 'retro', 'med', '', RETRO_15_BODY),
  mk('retro_16', 'LCD Dot Matrix Pulse', 'ドットマトリクス液晶', 'retro', 'low', '', RETRO_16_BODY),
  mk('retro_17', 'Miami Chrome Triangle Sun', 'マイアミクローム三角太陽', 'retro', 'med', '', RETRO_17_BODY),
  mk('retro_18', 'Disco Ball Facet Prism', 'ミラーボール閃光', 'retro', 'med', '', RETRO_18_BODY),
  mk('retro_19', 'SMPTE Color-Bar Prism', 'カラーバー・プリズム', 'retro', 'low', '', RETRO_19_BODY),
  mk('retro_20', 'Synthwave Ferris Wheel', '夕暮れの観覧車', 'retro', 'med', '', RETRO_20_BODY),
  mk('retro_21', 'CRT RGB Phosphor Triad', 'CRT蛍光体トライアド', 'retro', 'low', '', RETRO_21_BODY),
  mk('retro_22', 'Arcade Starfield Warp', 'アーケード星間ワープ', 'retro', 'med', RETRO_22_HELPERS, RETRO_22_BODY),
  mk('retro_23', 'Monorail Twilight Sky', 'トワイライト・モノレール', 'retro', 'med', RETRO_23_HELPERS, RETRO_23_BODY),
  mk('retro_24', 'Cassette VU Meter Glow', 'カセットVUメーター', 'retro', 'med', '', RETRO_24_BODY),
  mk('retro_25', 'Vaporwave Marble Pedestal', '大理石ペデスタルの夢', 'retro', 'high', RETRO_25_HELPERS, RETRO_25_BODY),
  mk('retro_26', 'AE Analog Spline & Dots', 'アナログ曲線と輝点', 'retro', 'low', '', RETRO_26_BODY),
  mk('retro_27', 'AE 80s Studio Oscilloscope', '80年代オシロスコープ', 'retro', 'low', '', RETRO_27_BODY),
];

// KAGURA VJ - Cyberpunk / Neo-Tokyo Extension Pack (cyberpunk_10 .. cyberpunk_26, 17 shaders).
// Output contract: Linear HDR via finish(col, uv) in prelude.ts (no clamp / tone-map here).
// Pure Kick + Bass reactivity (uBeatPulse, uBass, uBeatPhase, uEnergy, uDropImpulse) + SafeStrobe sf().
import type { ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

// -----------------------------------------------------------------------------
// cyberpunk_10: Hex Neural Shield (low)
// Spherical hexagonal force-field dome with beat-driven geodesic energy waves.
// -----------------------------------------------------------------------------
const CYB_10_HELPERS = `
float hexCellDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}
vec4 hexCoords(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float edge = 0.5 - hexCellDist(gv);
  vec2 id = uv - gv;
  return vec4(gv.x, gv.y, id.x, id.y + edge * 0.0);
}
`;
const CYB_10_BODY = `
  float k = kick();
  float R = 0.43 * (1.0 + 0.06 * k + 0.05 * uBass + 0.14 * D);
  float r = length(p);
  vec3 col = P0 * (0.06 + 0.04 * exp(-r * 2.2));

  // Spherical dome warp inside shield radius
  float inside = smoothstep(R + 0.01, R - 0.01, r);
  float zDome = sqrt(max(R * R - r * r, 0.0)) / max(R, 1e-4);
  vec2 sp = p / max(0.35 + 0.65 * zDome, 1e-4);
  sp = rot(t * 0.08 + uBass * 0.15) * sp;
  vec2 gridUv = sp * 11.0 + vec2(0.0, t * 0.25);

  vec4 hc = hexCoords(gridUv);
  float hd = 0.5 - hexCellDist(hc.xy);
  float cellLine = smoothstep(0.036, 0.008, hd);
  float cellHash = hash21(floor(hc.zw * 2.0 + 0.5));

  // Geodesic neural wave traveling radially + along phase
  float wavePos = fract(uBeatPhase * 0.5) * 0.65;
  float wave = exp(-abs(r - wavePos) * 32.0) * (0.45 + 0.9 * k + 0.6 * uBass);
  float cellPulse = pow(0.5 + 0.5 * sin(cellHash * 6.28318 - t * 3.2 + r * 8.0), 5.0);

  vec3 hexCol = mix(P1, P2, cellHash) * cellLine * (0.28 + 0.95 * cellPulse + 1.2 * wave * S);
  hexCol += P3 * smoothstep(0.11, 0.0, length(hc.xy)) * step(0.76, cellHash) * (0.3 + 0.8 * uHigh);
  col += hexCol * inside * (0.45 + 0.5 * zDome);

  // Shield rim & equatorial neural ring
  float rim = exp(-abs(r - R) * 52.0) * (0.9 + 1.1 * k * S + 0.6 * uBass);
  col += mix(P2, P4, 0.5 + 0.5 * k) * rim;
  col += P3 * (0.0018 / (abs(r - R * 1.14) + 0.0035)) * step(0.42, fract(atan(p.y, p.x + 1e-5) * 3.0 / 3.14159 + t * 0.35)) * (0.4 + 0.6 * uMid);

  // Outer ambient telemetry sparks
  vec2 sg = floor(p * 34.0);
  float sh = hash21(sg + floor(t * 2.0));
  col += P4 * step(0.988, sh) * smoothstep(0.35, 0.0, length(fract(p * 34.0) - 0.5)) * (1.0 - inside) * (0.6 + uHigh);
  col += shock(r) * P3 * 1.1 * S;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_11: Orbital Laser Grid (low)
// Satellite view over planetary horizon with sweeping orbital targeting beams.
// -----------------------------------------------------------------------------
const CYB_11_BODY = `
  float k = kick();
  vec3 col = P0 * 0.07;

  // Curved planetary limb at bottom
  vec2 planetC = vec2(0.0, -1.65);
  float planetR = 1.48;
  float dp = length(p - planetC) - planetR;
  float onPlanet = smoothstep(0.006, -0.006, dp);

  // Perspective surface grid on planet
  if (dp < 0.02) {
    vec2 gp = vec2(p.x / max(0.32 - p.y, 0.08), 0.28 / max(0.22 - p.y, 0.04));
    gp.y += t * (1.4 + 0.8 * E);
    vec2 gf = abs(fract(gp * 1.6) - 0.5);
    float gLine = smoothstep(0.45, 0.495, max(gf.x, gf.y));
    float scanWave = pow(0.5 + 0.5 * sin(gp.y * 0.9 - uBeatPhase * 6.28318), 6.0);
    vec3 surf = P0 * 0.05 + mix(P1, P2, scanWave) * gLine * (0.6 + 1.3 * uBass + 0.9 * k) * exp(-max(gp.y - t * (1.4 + 0.8 * E), 0.0) * 0.12);
    col = mix(col, surf, onPlanet);
  }

  // Atmosphere horizon arc
  col += mix(P2, P4, 0.4) * exp(-abs(dp) * 55.0) * (1.1 + 0.9 * uBass + 0.8 * k);
  col += P1 * exp(-max(dp, 0.0) * 14.0) * 0.35;

  // Orbiting satellite nodes & sweeping tactical laser beams
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ang = t * (0.35 + fi * 0.14) + fi * 2.094;
    vec2 sat = vec2(sin(ang) * (0.48 - fi * 0.08), 0.32 + 0.07 * cos(ang * 1.7 + fi));
    vec2 target = vec2(sin(t * (0.55 + fi * 0.2) + fi * 1.7) * 0.42, -0.22 - fi * 0.05);

    float dBeam = sdseg(p, sat, target);
    float beamPulse = 0.7 + 0.9 * k * S + 0.5 * uBass;
    col += mix(P3, P4, fi * 0.35) * (0.0018 / (dBeam + 0.0018)) * beamPulse;

    // Ground impact cross + ring
    float dImp = length((p - target) * vec2(1.0, 2.1));
    float impR = 0.04 + 0.05 * fract(uBeatPhase + fi * 0.33);
    col += P4 * exp(-abs(dImp - impR) * 45.0) * (0.6 + 0.9 * k) * S;

    // Satellite triangle icon
    float dSat = sdTri((rot(t + fi) * (p - sat)), 0.022 * (1.0 + 0.25 * k));
    col += P2 * fill(dSat, 0.004) * 2.1;
  }

  // Upper orbit telemetry ring
  float r = length(p);
  float orbArc = smoothstep(0.004, 0.0, abs(r - 0.68)) * step(0.18, p.y);
  col += P1 * orbArc * 0.45 * (0.6 + 0.6 * uMid);
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_12: Lightcycle Ribbon Arena (med)
// Analytic ray-plane Tron floor + orthogonal glowing lightcycle wall trails.
// -----------------------------------------------------------------------------
const CYB_12_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;

  // Camera cruising forward above dark reflective grid arena
  float fov = 1.2 + 0.18 * k + 0.2 * D;
  vec3 ro = vec3(0.55 * sin(t * 0.32), 0.72 + 0.08 * sin(t * 0.9), t * (4.2 + 1.8 * E));
  vec3 rd = normalize(vec3(p, fov));
  rd.xy *= rot(0.06 * sin(t * 0.28));

  // Sky glow above horizon
  if (rd.y >= 0.0) {
    col += P1 * exp(-rd.y * 12.0) * (0.28 + 0.25 * uBass);
    float dHor = exp(-abs(rd.y) * 48.0);
    col += P2 * dHor * (0.9 + 0.8 * k);
  }

  // Analytic floor plane y = 0
  if (rd.y < -0.005) {
    float tf = -ro.y / rd.y;
    vec3 fp = ro + rd * tf;
    float fog = exp(-tf * 0.055);
    vec2 g = abs(fract(fp.xz * 0.75) - 0.5);
    float gridLine = smoothstep(0.45, 0.495, max(g.x, g.y));
    float beatZ = pow(0.5 + 0.5 * sin(fp.z * 0.5 - uBeatPhase * 6.28318), 6.0);
    col += mix(P1, P2, 0.35 + 0.5 * beatZ) * gridLine * (0.45 + 0.75 * uBass + 0.6 * k) * fog;

    // 4 parallel lightcycle ribbon tracks with step-turns
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float laneBase = (fi - 1.5) * 1.15;
      float segZ = floor((fp.z + fi * 3.0) * 0.25);
      float laneOff = (hash21(vec2(segZ, fi + 1.0)) - 0.5) * 0.85;
      float rx = laneBase + laneOff;
      float dLane = abs(fp.x - rx);

      // Ribbon head packet & fading tail along Z
      float spd = (fi < 2.0 ? 1.0 : -0.75) * (6.0 + 3.0 * uBass);
      float phaseZ = fract((fp.z - t * spd + fi * 5.7) * 0.08);
      float trail = smoothstep(0.0, 0.06, phaseZ) * smoothstep(0.75, 0.04, phaseZ);
      vec3 rc = mix(P2, P3, fi / 3.0);
      float core = 0.016 / (dLane + 0.014);
      col += rc * core * trail * (0.8 + 1.2 * k + 0.6 * uBass) * fog;
      col += P4 * smoothstep(0.05, 0.0, dLane) * smoothstep(0.06, 0.0, phaseZ) * 2.8 * S * fog;
    }
  }

  // Twin vertical light-barrier beams framing the horizon
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    float bx = side * (0.62 - 0.08 * uBass);
    float dBar = abs(p.x - bx);
    col += mix(P1, P3, float(i)) * (0.0022 / (dBar + 0.003)) * smoothstep(0.45, 0.0, abs(p.y)) * (0.45 + 0.6 * k);
  }
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_13: Mecha HUD Reticle (low)
// Tactical multi-ring mecha cockpit targeting reticle with pitch ladder & ticks.
// -----------------------------------------------------------------------------
const CYB_13_BODY = `
  float k = kick();
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  vec3 col = P0 * 0.07;

  // Faint background tactical millimeter grid
  vec2 bg = abs(fract(p * 12.0) - 0.5);
  float bgGrid = smoothstep(0.47, 0.495, max(bg.x, bg.y));
  col += P1 * bgGrid * 0.08 * exp(-r * 1.1);

  // Outer azimuth ring with 36 tick marks
  float R1 = 0.44 * (1.0 + 0.04 * k + 0.08 * D);
  float seg1 = smoothstep(0.32, 0.1, abs(fract((a + t * 0.18) * 36.0 / 6.2831853) - 0.5));
  float ring1 = exp(-abs(r - R1) * 95.0) * (0.4 + 0.6 * step(0.15, sin(a * 4.0 + t * 0.5)));
  col += P2 * (ring1 + seg1 * exp(-abs(r - (R1 + 0.032)) * 90.0) * 0.9) * (0.85 + 0.8 * k);

  // Counter-rotating dashed inner ring
  float R2 = 0.30 * (1.0 - 0.03 * k + 0.05 * uBass);
  float dash2 = step(0.35, fract((a - t * 0.45) * 12.0 / 6.2831853));
  col += P1 * dash2 * (0.0035 / (abs(r - R2) + 0.003)) * (0.9 + 0.7 * uMid);

  // Rotating triangular lock-on reticle
  vec2 rp = rot(t * 0.55 + uBeatPhase * 1.5708 * 0.25) * p;
  float tri = abs(sdTri(rp, 0.14 * (1.0 + 0.08 * k + 0.12 * D)));
  col += P4 * (0.0022 / (tri + 0.002)) * (1.0 + 1.1 * k * S);

  // Central diamond & horizontal pitch ladder bars
  float diam = abs(abs(p.x) + abs(p.y) - (0.055 + 0.03 * k));
  col += P3 * (0.002 / (diam + 0.002)) * 1.4;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    float fi = float(i);
    float ly = fi * 0.07 + 0.02 * sin(t * 1.8 + fi);
    float dLadder = sdseg(vec2(abs(p.x), p.y), vec2(0.11, ly), vec2(0.18, ly));
    float barLit = 0.5 + 0.5 * step(abs(fi) * 0.3, uBass + 0.3 * k);
    col += P2 * exp(-dLadder * 160.0) * barLit;
  }

  // 4 corner bracket frames
  vec2 ap = abs(p);
  float brkX = sdseg(ap, vec2(0.56, 0.34), vec2(0.64, 0.34));
  float brkY = sdseg(ap, vec2(0.64, 0.34), vec2(0.64, 0.26));
  col += P3 * exp(-min(brkX, brkY) * 140.0) * (1.1 + 0.8 * k);

  // Audio-reactive beat ring around center
  col += beatRing(p, vec2(0.0), 0.21) * 0.65;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_14: Isometric Neon Towers (med)
// Diamond isometric grid of glowing cyber skyscrapers bouncing as 3D EQ blocks.
// -----------------------------------------------------------------------------
const CYB_14_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;

  // Isometric basis transform
  vec2 q = p * 4.4;
  q.y += t * 0.35 * (1.0 + 0.4 * E);
  vec2 iso = vec2(q.x * 0.866 + q.y * 1.5, -q.x * 0.866 + q.y * 1.5);
  vec2 baseId = floor(iso);

  // Layer staggered isometric rows back-to-front (4x4 neighborhood, towers extend upward from lower bases)
  for (int dy = 1; dy >= -2; dy--) {
    for (int dx = 1; dx >= -2; dx--) {
      vec2 id = baseId + vec2(float(dx), float(dy));
      float h1 = hash21(id);
      if (h1 < 0.36) continue;
      float h2 = hash21(id + 19.3);

      // Cell center back in screen space
      vec2 cIso = id + 0.5;
      vec2 cScreen = vec2((cIso.x - cIso.y) / 1.73205, (cIso.x + cIso.y) / 3.0);
      vec2 lp = q - cScreen;

      float band = mix(uBass, mix(uMid, uHigh, h2), h1);
      float bh = (0.24 + 0.62 * h1 * h1) * (0.85 + 0.45 * band + 0.3 * k * h2 + 0.2 * D);
      float w = 0.42;

      // Top diamond roof shifted up by tower height bh
      vec2 rp = lp - vec2(0.0, bh);
      float roofD = abs(rp.x) * 0.577 + abs(rp.y);
      float roofMask = smoothstep(w * 0.58, w * 0.55, roofD);
      float roofEdge = exp(-abs(roofD - w * 0.56) * 34.0);

      // Left and right vertical faces
      float inX = step(abs(lp.x), w);
      float sideTop = bh - abs(lp.x) * 0.577;
      float sideBot = -abs(lp.x) * 0.577;
      float sideMask = inX * step(sideBot, lp.y) * step(lp.y, sideTop);

      if (sideMask > 0.5 || roofMask > 0.5) {
        vec3 baseTone = P0 * 0.03;
        float winY = fract((lp.y + abs(lp.x) * 0.577) * 7.5);
        float winX = fract(lp.x * 7.5);
        float win = smoothstep(0.28, 0.16, abs(winX - 0.5)) * smoothstep(0.28, 0.16, abs(winY - 0.5));
        float lit = step(0.56, hash21(vec2(floor(lp.x * 7.5), floor((lp.y + abs(lp.x) * 0.577) * 7.5)) + id * 7.0));
        float sideShade = lp.x < 0.0 ? 0.72 : 0.30;
        vec3 towerCol = baseTone + mix(P1, P2, h2) * win * lit * sideShade * (0.8 + 0.65 * k);
        // Vertical neon conduit edge
        float edgeCol = exp(-abs(abs(lp.x) - w) * 42.0) + exp(-abs(lp.x) * 48.0);
        towerCol += P3 * edgeCol * 0.32 * sideMask;

        vec3 roofCol = P0 * 0.05 + mix(P2, P4, h2) * roofEdge * (1.1 + 0.9 * k);
        col = mix(col, towerCol, sideMask);
        col = mix(col, roofCol, roofMask);
      }
    }
  }
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_15: Matrix Barcode Glitch (low)
// Crisp cybernetic telemetry barcodes, scan-block glitches & localized RGB split.
// -----------------------------------------------------------------------------
const CYB_15_HELPERS = `
float barcodeField(vec2 q, float tVal, float kVal, float uB, float uH) {
  float bandId = floor(q.y * 5.0);
  float bh = hash21(vec2(bandId, 1.7));
  float spd = (bh - 0.5) * 1.4 * (1.0 + uB * 0.8);
  float xShift = tVal * spd;

  // Beat-synced discrete horizontal glitch slice
  float gt = floor(tVal * 6.0);
  float gRow = floor(q.y * 14.0);
  float gOn = step(0.88 - 0.25 * uH * sf(), hash21(vec2(gRow, gt)));
  xShift += (hash21(vec2(gRow, gt + 5.0)) - 0.5) * 0.35 * gOn * sf();

  float colScale = 26.0 + 38.0 * bh;
  float colId = floor((q.x + xShift) * colScale);
  float ch = hash21(vec2(colId, bandId * 13.0 + floor(tVal * 1.5 * (0.5 + bh))));
  float barW = 0.14 + 0.28 * hash21(vec2(colId + 3.0, bandId));
  float inBar = smoothstep(barW, barW - 0.05, abs(fract((q.x + xShift) * colScale) - 0.5));
  float inRow = smoothstep(0.30, 0.22, abs(fract(q.y * 5.0) - 0.5));

  float activeGate = step(0.56, ch) * step(0.30, bh);
  float pulseWave = 0.45 + 0.55 * sin(colId * 0.35 - tVal * 5.0 + bandId);
  return inBar * inRow * activeGate * (0.35 + 0.7 * pulseWave + 0.55 * kVal);
}
`;
const CYB_15_BODY = `
  float k = kick();
  vec3 col = P0 * 0.05;

  // Localized RGB chromatic split proportional to Highs + Kick + Drop
  float ca = (0.004 + 0.015 * uHigh + 0.012 * k + 0.018 * D) * S;
  float rCh = barcodeField(p + vec2(ca, 0.0), t, k, uBass, uHigh);
  float gCh = barcodeField(p, t, k, uBass, uHigh);
  float bCh = barcodeField(p - vec2(ca, 0.0), t, k, uBass, uHigh);

  vec3 codeCol = vec3(
    rCh * mix(P1.r, P4.r, 0.35),
    gCh * mix(P2.g, P4.g, 0.35),
    bCh * mix(P3.b, P4.b, 0.35)
  );
  // Keep strong dark negative space in outer edges + horizontal divider gaps
  float frameMask = smoothstep(0.76, 0.44, abs(p.x)) * smoothstep(0.42, 0.28, abs(p.y));
  col += codeCol * (0.12 + 0.72 * frameMask);

  // Laser barcode reader sweep beam
  float scanY = sin(t * 1.7 + uBeatPhase * 0.5) * 0.34;
  float dScan = abs(p.y - scanY);
  col += P4 * (0.0018 / (dScan + 0.002)) * (0.7 + 1.1 * k * S + 0.4 * uBass);
  col += P2 * exp(-dScan * 24.0) * codeCol * 1.1;

  // Crisp center telemetry box border
  float dBox = abs(sdb(p, vec2(0.58, 0.36)));
  col += P3 * exp(-dBox * 105.0) * (0.75 + 0.8 * k);
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_16: Cybernetic DNA Helix (med)
// Perspective 3D double-helix strand with glowing nucleotide rungs & data nodes.
// -----------------------------------------------------------------------------
const CYB_16_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;

  // Subtle vertical bio-telemetry rules
  float ruleX = exp(-abs(abs(p.x) - 0.42) * 110.0) * 0.35;
  col += P1 * ruleX * (0.5 + 0.5 * uMid);

  vec2 q = rot(0.28 * sin(t * 0.25)) * p;
  float amp = 0.24 * (1.0 + 0.16 * uBass + 0.14 * k + 0.18 * D);
  float freq = 5.4;
  float scroll = t * (1.6 + 0.9 * E);

  // 16 discrete 3D nucleotide base-pairs
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float yLocal = (fi / 15.0 - 0.5) * 1.05;
    float yWrapped = mod(yLocal + scroll * 0.08 + 0.525, 1.05) - 0.525;
    float ph = yWrapped * freq + t * 2.1;

    float x1 = sin(ph) * amp;
    float z1 = cos(ph);
    float x2 = -x1;
    float z2 = -z1;

    float sc1 = 1.0 / (1.8 - 0.45 * z1);
    float sc2 = 1.0 / (1.8 - 0.45 * z2);
    vec2 n1 = vec2(x1 * sc1 * 1.45, yWrapped);
    vec2 n2 = vec2(x2 * sc2 * 1.45, yWrapped);

    // Connecting base-pair rung
    float dRung = sdseg(q, n1, n2);
    float rungWave = pow(0.5 + 0.5 * sin(yWrapped * 8.0 - uBeatPhase * 6.28318), 4.0);
    vec3 rungCol = mix(P1, P3, 0.5 + 0.5 * sin(fi * 0.7 + t));
    col += rungCol * (0.0009 / (dRung + 0.0018)) * (0.45 + 0.9 * rungWave + 0.7 * k);

    // Strand backbone nodes (depth-shaded)
    float d1 = length(q - n1);
    float d2 = length(q - n2);
    float sz1 = 0.016 * sc1 * (1.0 + 0.35 * k);
    float sz2 = 0.016 * sc2 * (1.0 + 0.35 * k);
    col += mix(P2, P4, smoothstep(-1.0, 1.0, z1)) * (0.00028 / (d1 * d1 + 0.00018)) * (0.6 + 0.5 * z1) * (0.8 + 0.8 * uBass);
    col += mix(P3, P4, smoothstep(-1.0, 1.0, z2)) * (0.00028 / (d2 * d2 + 0.00018)) * (0.6 + 0.5 * z2) * (0.8 + 0.8 * uBass);
    col += P4 * (smoothstep(sz1, sz1 * 0.4, d1) + smoothstep(sz2, sz2 * 0.4, d2)) * 1.4;
  }

  // Continuous sine backbone glow traces
  float phC = q.y * freq + t * 2.1;
  float b1 = abs(q.x - sin(phC) * amp * 1.45 / (1.8 - 0.45 * cos(phC)));
  float b2 = abs(q.x + sin(phC) * amp * 1.45 / (1.8 + 0.45 * cos(phC)));
  col += P2 * (0.0018 / (b1 + 0.003)) * 0.75;
  col += P1 * (0.0018 / (b2 + 0.003)) * 0.75;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_17: Shibuya Rain Reflections (med)
// Wet asphalt reflecting neon vertical towers + diagonal rain & puddle ripples.
// -----------------------------------------------------------------------------
const CYB_17_BODY = `
  float k = kick();
  float hor = 0.06;
  vec3 col = P0 * 0.06;

  // Upper skyline vertical neon columns
  vec2 q = p;
  bool isWater = p.y < hor;
  if (isWater) {
    float depth = max(hor - p.y, 0.008);
    float rippleWobble = sin(p.y * 120.0 + t * 7.0) * 0.008 + sin(p.x * 40.0 - p.y * 85.0 + t * 5.0) * 0.005 * (1.0 + 1.4 * uBass);
    q = vec2(p.x + rippleWobble * (1.0 + 0.6 * k), 2.0 * hor - p.y);
  }

  // 10 neon tower signs & street lights above horizon
  float colScale = 12.0;
  float cx = floor(q.x * colScale);
  float fx = fract(q.x * colScale) - 0.5;
  float ch = hash21(vec2(cx, 3.1));
  float ch2 = hash21(vec2(cx, 8.4));
  float topY = hor + 0.10 + 0.34 * ch;

  vec3 cityCol = P0 * 0.04;
  if (q.y >= hor && q.y < topY && ch > 0.16) {
    // Building silhouette + neon vertical sign strip
    cityCol = P0 * 0.03;
    float signMask = smoothstep(0.14, 0.04, abs(fx - (ch2 - 0.5) * 0.45)) * step(hor + 0.04, q.y);
    float glyphSeg = step(0.35, fract(q.y * (18.0 + 14.0 * ch2) + t * 0.25 * (ch - 0.5)));
    float pulse = 0.65 + 0.85 * k * step(0.55, ch2) + 0.5 * uBass;
    vec3 neonC = mix(P1, mix(P2, P3, ch2), ch);
    cityCol += neonC * signMask * glyphSeg * (1.6 + 1.2 * pulse);
    cityCol += P4 * exp(-abs(q.y - topY) * 90.0) * 0.9 * step(0.5, ch);
  }

  // Horizon bridge glow
  cityCol += mix(P2, P3, 0.5) * exp(-abs(q.y - hor) * 32.0) * (0.7 + 0.8 * k);

  if (isWater) {
    float waterFade = smoothstep(0.0, 0.45, hor - p.y);
    col = cityCol * mix(0.68, 0.32, waterFade);
    // Concentric puddle raindrop rings
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float ph = fract(t * (0.55 + 0.15 * fi) + fi * 0.25);
      float id = floor(t * (0.55 + 0.15 * fi) + fi * 0.25);
      vec2 rc = vec2((hash21(vec2(id, fi)) - 0.5) * 1.35, -0.05 - 0.38 * hash21(vec2(id + 3.0, fi)));
      float rd = length((p - rc) * vec2(1.0, 2.6));
      float rRing = ph * (0.16 + 0.12 * uBass + 0.08 * k);
      col += mix(P2, P4, 0.4) * exp(-abs(rd - rRing) * 65.0) * (1.0 - ph) * (0.65 + 0.85 * k);
    }
  } else {
    col = cityCol;
  }

  // Diagonal rain streaks across frame
  vec2 rp = rot(0.14) * p;
  float rCol = floor(rp.x * 46.0);
  float rh = hash21(vec2(rCol, 11.2));
  float ry = fract(rp.y * 2.4 + t * (1.9 + 1.1 * rh + 0.6 * E) + rh * 7.0);
  float streak = smoothstep(0.08, 0.0, abs(fract(rp.x * 46.0) - 0.5)) * smoothstep(0.28, 0.0, ry) * step(0.52, rh);
  col += P4 * streak * (0.35 + 0.7 * uHigh);
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_18: Quantum Circuit Traces (low)
// Multi-scale PCB copper/quantum traces with IC chip packages & current packets.
// -----------------------------------------------------------------------------
const CYB_18_HELPERS = `
vec3 pcbLayer(vec2 q, float sc, float seed, float tVal, float kVal, float uB) {
  vec2 g = q * sc;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float h = hash21(id + seed);
  float h2 = hash21(id + seed + 17.3);

  // Diagonal or L-shaped Manhattan trace routing
  float dTrace;
  float along;
  if (h < 0.35) {
    dTrace = abs(f.x - f.y) * 0.7071;
    along = (f.x + f.y) * 0.5;
  } else if (h < 0.7) {
    dTrace = abs(f.x + f.y - 1.0) * 0.7071;
    along = (f.x - f.y + 1.0) * 0.5;
  } else {
    dTrace = min(abs(f.x - 0.5), abs(f.y - 0.5));
    along = f.x + f.y;
  }

  float traceMask = smoothstep(0.055, 0.015, dTrace);
  float packet = pow(0.5 + 0.5 * sin(along * 6.28318 - tVal * (3.2 + 1.8 * uB) + h2 * 25.0), 8.0);
  vec3 c = mix(P1, P2, h2) * traceMask * (0.28 + 1.9 * packet * (0.7 + 0.8 * kVal));

  // Via pad ring at cell corners
  float padD = min(length(f), length(f - 1.0));
  c += P3 * smoothstep(0.025, 0.0, abs(padD - 0.11)) * 0.75;
  c += P4 * smoothstep(0.06, 0.03, padD) * (0.4 + 0.8 * kVal);
  return c;
}
`;
const CYB_18_BODY = `
  float k = kick();
  vec3 col = P0 * 0.05;

  vec2 drift = vec2(t * 0.04, t * 0.03);
  col += pcbLayer(p + drift, 5.5, 1.0, t, k, uBass) * 0.95;
  col += pcbLayer(p * rot(0.7854) - drift * 0.7, 9.5, 9.0, t, k, uBass) * 0.48;

  // Central quantum processor IC package
  vec2 qp = rot(0.06 * sin(t * 0.4)) * p;
  float icSize = 0.18 * (1.0 + 0.06 * k + 0.1 * D);
  float dIC = sdb(qp, vec2(icSize));
  if (dIC < 0.04) {
    // Dark silicon die with glowing inner quantum core
    col = mix(col, P0 * 0.04, smoothstep(0.008, -0.008, dIC));
    float dieBorder = exp(-abs(dIC) * 85.0);
    col += P3 * dieBorder * (1.2 + 1.2 * k);
    float innerRing = exp(-abs(length(qp) - icSize * 0.52) * 75.0);
    col += P4 * innerRing * (1.0 + 1.3 * k * S + 0.6 * uBass);
    col += P2 * exp(-length(qp) * 16.0) * (0.8 + 1.0 * uBass);
  }
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_19: Tachyon Warp Tunnel (med)
// Analytic ray-cylinder relativistic tunnel with spiraling tachyon filaments.
// -----------------------------------------------------------------------------
const CYB_19_BODY = `
  float k = kick();
  vec3 col = P0 * 0.05;

  // Slightly swaying warp camera axis
  vec2 q = p - vec2(0.07 * sin(t * 0.65), 0.05 * cos(t * 0.5));
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);

  // Analytic cylinder depth z = R / r
  float z = 0.65 / (r + 0.035);
  float speed = t * (4.2 + 2.8 * E + 2.0 * uBass);
  float twist = a + z * 0.28 * sin(t * 0.2) + t * 0.25;

  // Spiral tachyon energy ribs
  float nRibs = 12.0;
  float ribAng = fract(twist * nRibs / 6.2831853);
  float ribId = floor(twist * nRibs / 6.2831853);
  float rh = hash21(vec2(ribId, 4.3));
  float ribLine = smoothstep(0.08, 0.015, abs(ribAng - 0.5));

  // Axial warp streaks racing toward viewer
  float streakPhase = fract(z * 0.35 - speed * 0.45 + rh * 8.0);
  float streak = smoothstep(0.0, 0.08, streakPhase) * smoothstep(0.55, 0.05, streakPhase);

  // Beat-quantized shock rings down tunnel depth
  float ringWave = pow(0.5 + 0.5 * sin(z * 1.4 - uBeatPhase * 6.28318 - speed * 0.3), 14.0);
  float depthFade = smoothstep(0.04, 0.22, r) * exp(-z * 0.14);

  vec3 ribCol = mix(P1, mix(P2, P3, rh), 0.5 + 0.5 * sin(z * 0.2 - t));
  col += ribCol * ribLine * (0.22 + 1.85 * streak) * (0.65 + 0.75 * k + 0.45 * uBass) * depthFade;
  col += mix(P3, P4, 0.4) * ringWave * (0.2 + 0.8 * ribLine) * (0.55 + 0.95 * k * S) * depthFade;

  // Central singularity dark aperture + bright event rim
  col *= smoothstep(0.02, 0.14, r);
  col += P4 * exp(-abs(r - (0.075 + 0.03 * k + 0.05 * D)) * 52.0) * (0.9 + 1.0 * k * S);
  col += dropGlow(q);
`;

// -----------------------------------------------------------------------------
// cyberpunk_20: Tokyo Monorail Rails (med)
// Elevated nocturnal maglev rails curving through dark Neo-Tokyo viaducts.
// -----------------------------------------------------------------------------
const CYB_20_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;
  float hor = 0.08;

  if (p.y > hor) {
    // Distant dark sky & subtle overhead viaduct glow
    col += P1 * exp(-(p.y - hor) * 14.0) * (0.08 + 0.10 * uBass);
    vec2 sg = floor(p * 65.0);
    col += P4 * step(0.992, hash21(sg)) * smoothstep(0.3, 0.0, length(fract(p * 65.0) - 0.5)) * (0.4 + 0.7 * uHigh);
  } else {
    float dy = max(hor - p.y, 0.005);
    float z = 0.28 / dy;
    float curve = 0.45 * sin(t * 0.4 + z * 0.08) * (1.0 - exp(-z * 0.12));
    float x = p.x * z - curve;
    float zz = z + t * (9.5 + 4.5 * E + 3.0 * uBass);
    float fog = exp(-z * 0.085);

    // Elevated concrete track deck + twin glowing maglev rails
    float deckMask = smoothstep(0.85, 0.75, abs(x));
    col = mix(col, P0 * 0.03, deckMask);
    float railD = min(abs(abs(x) - 0.42), abs(abs(x) - 0.58));
    float railGlow = exp(-railD * 32.0) * (0.75 + 0.75 * uBass + 0.6 * k);
    col += mix(P2, P4, 0.4) * railGlow * fog;

    // Cross-ties / sleepers pulsing with beat
    float tiePhase = fract(zz * 0.65);
    float tie = smoothstep(0.16, 0.03, abs(tiePhase - 0.5)) * deckMask;
    float tieBeat = pow(0.5 + 0.5 * sin(zz * 0.35 - uBeatPhase * 6.28318), 6.0);
    col += mix(P1, P3, tieBeat) * tie * (0.28 + 1.15 * tieBeat + 0.55 * k) * fog;
  }

  // Passing overhead catenary gantries in perspective
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ph = fract(t * (0.65 + 0.25 * E) + fi * 0.25);
    float gz = 1.0 / (0.08 + ph * 1.6);
    float gScale = gz * 0.11;
    float gx = 0.45 * sin(t * 0.4 + gz * 0.08) * (1.0 - exp(-gz * 0.12)) / max(gz, 0.5);
    vec2 gp = p - vec2(gx, hor);
    float post = min(abs(gp.x - gScale * 0.85), abs(gp.x + gScale * 0.85));
    float arch = abs(gp.y - gScale * 0.55);
    float inArch = step(hor - gScale * 0.2, p.y) * step(p.y, hor + gScale * 0.58);
    float inSpan = step(abs(gp.x), gScale * 0.88);
    float dGantry = min(max(post, 1.0 - inArch), max(arch, 1.0 - inSpan));
    float gGlow = exp(-dGantry * 80.0) * smoothstep(0.0, 0.15, ph) * (1.0 - ph);
    col += mix(P1, P3, 0.5) * gGlow * (1.1 + 1.1 * k * S);
  }

  // Streaking train tail-lights along horizon
  col += P3 * exp(-abs(p.y - hor) * 35.0) * exp(-abs(p.x) * 2.2) * (0.8 + 0.9 * k);
  col += dropGlow(p - vec2(0.0, hor));
`;

// -----------------------------------------------------------------------------
// cyberpunk_21: EMP Shockwave Lattice (low)
// Geodesic triangular cyber lattice deformed by expanding EMP shockwave rings.
// -----------------------------------------------------------------------------
const CYB_21_BODY = `
  float k = kick();
  float r = length(p);
  vec3 col = P0 * 0.05;

  // Expanding EMP front synced to beat phase + drop shock
  float empR = fract(uBeatPhase * 0.5) * 1.05;
  float empFront = exp(-abs(r - empR) * 18.0) * (0.55 + 1.1 * k * S + 0.7 * uBass) + shock(r) * 1.4;

  // Radial displacement of coordinate space by EMP wave
  vec2 dir = p / (r + 1e-4);
  vec2 q = p - dir * empFront * 0.045 * (1.0 + 0.6 * uBass);
  q = rot(0.12 * sin(t * 0.3)) * q * 7.5;

  // Triangular grid via skew transformation
  const float SQ3 = 1.7320508;
  vec2 skew = vec2(q.x - q.y / SQ3, q.y * 2.0 / SQ3);
  vec2 id = floor(skew);
  vec2 f = fract(skew);
  float triFlip = step(1.0, f.x + f.y);
  float dEdge = min(min(f.x, f.y), abs(f.x + f.y - 1.0));
  float cellH = hash21(id + triFlip * 0.5);

  float edgeLine = smoothstep(0.07, 0.014, dEdge);
  float activeCell = step(0.28, cellH);
  float shimmer = 0.5 + 0.5 * sin(cellH * 20.0 + t * 4.5 + uHigh * 4.0);

  vec3 latCol = mix(P1, P2, cellH) * edgeLine * activeCell * (0.32 + 0.45 * shimmer);
  latCol += mix(P3, P4, 0.6) * edgeLine * empFront * 2.6;
  latCol += P4 * smoothstep(0.12, 0.0, min(length(f), length(f - 1.0))) * empFront * 1.5;

  col += latCol * smoothstep(1.15, 0.25, r);
  col += P3 * empFront * 0.35;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_22: Neon Katana Dojo (med)
// Minimalist cyber dojo tatami grid + razor-sharp beat-triggered katana arcs.
// -----------------------------------------------------------------------------
const CYB_22_BODY = `
  float k = kick();
  vec3 col = P0 * 0.05;

  // Perspective dojo floor grid below horizon
  float hor = -0.14;
  if (p.y < hor) {
    float dy = hor - p.y;
    float z = 0.32 / max(dy, 0.006);
    vec2 fg = vec2(p.x * z, z + t * 1.2);
    vec2 g = abs(fract(fg * 0.7) - 0.5);
    float tatami = smoothstep(0.46, 0.495, max(g.x, g.y));
    col += P1 * tatami * 0.55 * exp(-z * 0.08) * (0.7 + 0.6 * uBass);
  }
  col += P2 * exp(-abs(p.y - hor) * 42.0) * (0.55 + 0.65 * k);

  // 3 rapid crossed neon katana slash crescents keyed to beat index
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float bStep = bi - fi;
    float age = fract(t * max(uBpm, 60.0) / 60.0 * 0.5 + fi * 0.33);
    float fade = exp(-age * 4.2) * (0.75 + 0.9 * k * S + 0.6 * uBass);
    float ang = (hash21(vec2(bStep, fi + 2.1)) - 0.5) * 2.5;
    vec2 offset = (vec2(hash21(vec2(bStep, fi + 5.0)), hash21(vec2(bStep, fi + 9.0))) - 0.5) * vec2(0.55, 0.32);
    vec2 sp = rot(ang) * (p - offset);

    // Curved crescent blade SDF: thick center tapering toward tips
    float arcY = sp.y - 0.22 * sp.x * sp.x;
    float taper = smoothstep(0.62, 0.0, abs(sp.x));
    float dBlade = abs(arcY) - (0.004 + 0.012 * taper * (1.0 + 0.5 * uBass));
    float bladeMask = step(abs(sp.x), 0.62);

    vec3 slashCol = mix(P3, P4, taper);
    col += slashCol * (0.0024 / (max(dBlade, 0.0) + 0.0022)) * bladeMask * fade;
    col += P4 * smoothstep(0.006, 0.0, dBlade) * bladeMask * fade * 2.2;
  }

  // Rising plasma sparks along slash center
  vec2 spGrid = vec2(p.x * 26.0, p.y * 26.0 - t * 3.5);
  float sh = hash21(floor(spGrid));
  col += P3 * step(0.986, sh) * smoothstep(0.3, 0.0, length(fract(spGrid) - 0.5)) * (0.6 + 1.2 * uHigh);
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_23: Volumetric Scan Radar (low)
// Tilted holographic tactical radar scope with phosphor sweep trail & blips.
// -----------------------------------------------------------------------------
const CYB_23_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;

  // Perspective tilt on radar disc
  vec2 q = p * vec2(1.0, 1.55);
  float r = length(q);
  float a = atan(q.y, q.x + 1e-5);
  float R = 0.52 * (1.0 + 0.04 * k + 0.06 * D);

  // Concentric calibrated range rings
  float ringMask = 0.0;
  for (int i = 1; i <= 4; i++) {
    float ri = R * float(i) * 0.25;
    ringMask += exp(-abs(r - ri) * 95.0) * (0.45 + 0.55 * step(float(i), 1.0 + 3.0 * uBass));
  }
  float crossHair = exp(-min(abs(q.x), abs(q.y)) * 120.0) * step(r, R);
  col += P1 * (ringMask + crossHair * 0.5) * step(r, R * 1.02) * (0.7 + 0.6 * uMid);

  // Rotating phosphor sweep wedge with exponential decay trail
  float sweepA = -t * (2.2 + 0.8 * E);
  float relA = fract((a - sweepA) / 6.2831853);
  float wedge = pow(1.0 - relA, 5.0) * step(r, R);
  float beamLine = exp(-min(relA, 1.0 - relA) * 75.0) * step(r, R);
  col += P2 * wedge * (0.45 + 0.65 * uBass);
  col += P4 * beamLine * (1.5 + 1.0 * k * S);

  // 8 tactical target blips illuminating as sweep passes
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float ba = hash11(fi * 7.1) * 6.2831853;
    float br = R * (0.22 + 0.68 * hash11(fi * 13.7));
    vec2 bp = vec2(cos(ba), sin(ba)) * br;
    float pingAge = fract((ba - sweepA) / 6.2831853);
    float pingFade = pow(1.0 - pingAge, 3.0);
    float dBlip = length(q - bp);
    col += mix(P3, P4, pingFade) * (0.00024 / (dBlip * dBlip + 0.00018)) * (0.25 + 1.5 * pingFade + 0.9 * k);
  }

  // Outer radar bezel ticks
  float bezelTick = smoothstep(0.32, 0.1, abs(fract(a * 64.0 / 6.2831853) - 0.5)) * exp(-abs(r - (R + 0.03)) * 100.0);
  col += P3 * bezelTick * 0.85;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_24: 4D Hypercube Tesseract (med)
// True 4D rotation (XW, YZ, ZW) projecting 16 vertices & 32 edges onto screen.
// -----------------------------------------------------------------------------
const CYB_24_HELPERS = `
vec2 project4D(vec4 v, float axw, float ayz, float azw) {
  float cx = cos(axw), sx = sin(axw);
  float cy = cos(ayz), sy = sin(ayz);
  float cz = cos(azw), sz = sin(azw);

  // XW plane
  v.xw = vec2(v.x * cx - v.w * sx, v.x * sx + v.w * cx);
  // YZ plane
  v.yz = vec2(v.y * cy - v.z * sy, v.y * sy + v.z * cy);
  // ZW plane
  v.zw = vec2(v.z * cz - v.w * sz, v.z * sz + v.w * cz);

  float wDist = 2.45 - v.w;
  vec3 v3 = v.xyz / max(wDist, 0.6);
  float zDist = 2.6 - v3.z;
  return v3.xy / max(zDist, 0.7) * 1.15;
}
`;
const CYB_24_BODY = `
  float k = kick();
  vec3 col = P0 * 0.06;

  float axw = t * 0.55 + uBass * 0.35;
  float ayz = t * 0.38 + 0.25 * sin(t * 0.4);
  float azw = t * 0.44 + uBeatPhase * 0.2;
  float pulseScale = 1.0 + 0.12 * k + 0.16 * D;

  vec2 pts[16];
  for (int i = 0; i < 16; i++) {
    vec4 v = vec4(
      (i & 1) == 0 ? -1.0 : 1.0,
      (i & 2) == 0 ? -1.0 : 1.0,
      (i & 4) == 0 ? -1.0 : 1.0,
      (i & 8) == 0 ? -1.0 : 1.0
    ) * 0.78 * pulseScale;
    pts[i] = project4D(v, axw, ayz, azw);
  }

  // 32 edges: connect pairs differing in exactly 1 bit (4 bits * 8 edges)
  float dMin = 10.0;
  vec3 edgeAcc = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    for (int b = 0; b < 4; b++) {
      int j = i ^ (1 << b);
      if (i < j) {
        float d = sdseg(p, pts[i], pts[j]);
        dMin = min(dMin, d);
        vec3 ec = b == 3 ? P3 : mix(P1, P2, float(b) * 0.5);
        edgeAcc += ec * (0.00044 / (d + 0.0014)) * (0.55 + 0.75 * k * S + 0.4 * uBass);
      }
    }
  }
  col += edgeAcc * 0.34;
  col += P4 * smoothstep(0.005, 0.0, dMin) * (1.5 + 0.8 * k);

  // Vertex energy nodes
  for (int i = 0; i < 16; i++) {
    float dv = length(p - pts[i]);
    col += P4 * (0.00010 / (dv * dv + 0.00012)) * (0.55 + 0.65 * uHigh);
  }
  col += beatRing(p, vec2(0.0), 0.46) * 0.35;
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_25: Electric Plasma Arcs (med)
// High-voltage Tesla pylons discharging jagged noise-warped plasma bolts.
// -----------------------------------------------------------------------------
const CYB_25_HELPERS = `
float arcDist(vec2 p, vec2 a, vec2 b, float seed, float tVal, float amp) {
  vec2 ba = b - a;
  float len2 = max(dot(ba, ba), 1e-5);
  float h = clamp(dot(p - a, ba) / len2, 0.0, 1.0);
  vec2 proj = a + ba * h;
  vec2 perp = normalize(vec2(-ba.y, ba.x) + vec2(1e-5));
  float env = sin(h * 3.14159265);
  float j1 = vnoise(vec2(h * 7.5 + seed, tVal * 11.0 + seed)) - 0.5;
  float j2 = vnoise(vec2(h * 18.0 - seed * 2.0, tVal * 17.0)) - 0.5;
  vec2 displaced = proj + perp * (j1 * 0.22 + j2 * 0.09) * amp * env;
  return length(p - displaced);
}
`;
const CYB_25_BODY = `
  float k = kick();
  vec3 col = P0 * 0.05;

  // Two opposing high-voltage Tesla electrodes
  vec2 eL = vec2(-0.52 + 0.04 * sin(t * 1.4), 0.06 * sin(t * 0.9));
  vec2 eR = vec2( 0.52 - 0.04 * sin(t * 1.4), -0.06 * cos(t * 0.8));

  // Ionized chamber magnetic field lines
  float rMid = length(p);
  float magLines = exp(-abs(sin(p.y * 14.0 + p.x * p.x * 6.0 - t * 2.0)) * 34.0) * exp(-rMid * 2.4);
  col += P1 * magLines * 0.14 * (0.5 + 0.6 * uBass);

  // 4 jagged plasma discharge arcs between electrodes
  float amp = 0.8 + 0.65 * uBass + 0.5 * k + 0.7 * D;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float dArc = arcDist(p, eL, eR, fi * 7.3 + bi * 0.13, t, amp);
    float w = 0.0018 + 0.002 * k + 0.0015 * uHigh;
    vec3 arcCol = mix(P2, P3, fi / 3.0);
    col += arcCol * (0.0011 / (dArc + 0.0014)) * (0.55 + 0.95 * k * S + 0.5 * uBass);
    col += P4 * smoothstep(w * 2.0, 0.0, dArc) * (1.4 + 1.1 * k * S);
  }

  // Secondary vertical corona arcs on drop/kick
  float dVert = arcDist(p, vec2(0.0, -0.45), vec2(0.0, 0.45), 31.7, t * 1.3, 0.65);
  col += P3 * (0.0009 / (dVert + 0.002)) * (0.25 + 1.1 * D * S + 0.5 * uHigh);

  // Electrode emitter cores + rings
  for (int i = 0; i < 2; i++) {
    vec2 ep = i == 0 ? eL : eR;
    float de = length(p - ep);
    col += P2 * exp(-de * 14.0) * (0.65 + 0.75 * k);
    col += P4 * smoothstep(0.028, 0.01, de) * 2.2;
    col += P3 * exp(-abs(de - (0.065 + 0.025 * k)) * 65.0) * 1.0;
  }
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_26: Orbital Megastructure (high)
// 26-step raymarched monumental Dyson ring corridor with early-out & slit glow.
// Zero fbm() inside raymarch loop; crisp dark void negative space + neon ribs.
// -----------------------------------------------------------------------------
const CYB_26_HELPERS = `
float megaMap(vec3 p, out float slitD) {
  // Repeating ring ribs along Z
  vec3 q = p;
  float cellZ = 3.2;
  q.z = mod(p.z, cellZ) - cellZ * 0.5;

  // Radial symmetry fold into 8 orbital sectors
  float a = atan(q.y, q.x + 1e-5);
  float sec = 6.2831853 / 8.0;
  float ma = mod(a + sec * 0.5, sec) - sec * 0.5;
  float r = length(q.xy);
  vec3 s = vec3(r * cos(ma), r * sin(ma), q.z);

  // Outer Dyson ring shell (inverted radius > 2.35) + monumental rib pillars
  float shell = 2.45 - r;
  float rib = sdBox3(s - vec3(2.15, 0.0, 0.0), vec3(0.45, 0.24, 0.36));
  float ringFlange = sdBox3(vec3(r - 2.35, 0.0, q.z), vec3(0.18, 10.0, 0.14));
  slitD = abs(q.z) - 0.05;
  slitD = max(slitD, 2.25 - r);

  return min(shell, min(rib, ringFlange));
}
`;
const CYB_26_BODY = `
  float k = kick();
  vec3 col = P0 * 0.04;

  float fov = 1.25 + 0.18 * k + 0.22 * D;
  vec3 ro = vec3(0.18 * sin(t * 0.24), 0.12 * cos(t * 0.31), t * (2.8 + 1.2 * E));
  vec3 rd = normalize(vec3(p, fov));
  rd.xy *= rot(0.14 * sin(t * 0.18) + t * 0.04);

  float td = 0.25;
  float minSlit = 10.0;
  vec3 acc = vec3(0.0);
  bool hit = false;
  vec3 hp = ro;

  for (int i = 0; i < 26; i++) {
    vec3 q = ro + rd * td;
    float slitD = 10.0;
    float d = megaMap(q, slitD);
    minSlit = min(minSlit, slitD);

    float zId = floor(q.z / 3.2);
    float pulse = pow(0.5 + 0.5 * sin(zId * 0.9 - uBeatPhase * 6.28318), 5.0);
    vec3 slitCol = mix(P1, P3, 0.5 + 0.5 * sin(zId * 0.6 + t * 0.4));
    float fg = exp(-td * 0.055);
    float dt = max(d * 0.85, 0.06);
    acc += slitCol * exp(-max(slitD, 0.0) * 6.5) * dt * (0.45 + 1.15 * pulse + 0.7 * k) * fg;

    if (d < 0.012) {
      hit = true;
      hp = q;
      break;
    }
    td += dt;
    if (td > 36.0) break;
  }

  col += acc;
  if (hit) {
    float fg = exp(-td * 0.055);
    float zId = floor(hp.z / 3.2);
    float ribGlow = pow(0.5 + 0.5 * sin(zId * 0.9 - uBeatPhase * 6.28318), 4.0);
    float panel = smoothstep(0.06, 0.0, abs(fract(atan(hp.y, hp.x + 1e-5) * 16.0 / 6.2831853) - 0.5));
    col += P0 * 0.05 * fg + mix(P2, P4, ribGlow) * panel * (0.55 + 0.9 * k + 0.5 * uBass) * fg;
  }

  // Distant orbital reactor star core
  float rC = length(p);
  col += P2 * exp(-rC * 4.8) * (0.35 + 0.45 * uBass);
  col += P4 * exp(-rC * 16.0) * (0.6 + 0.9 * k * S);
  col += dropGlow(p);
`;

// -----------------------------------------------------------------------------
// cyberpunk_27: AE Side A&B Studio Digital (low)
// Crisp 64-bar mirrored A&B digital equalizer with segmented LED cells & baseline
// -----------------------------------------------------------------------------
const CYB_27_BODY = `
  float k = kick();
  vec3 col = P0 * 0.035;
  // Subtle cyber grid backdrop
  vec2 bgG = abs(fract(p * 8.0) - 0.5);
  float gridL = exp(-min(bgG.x, bgG.y) * 55.0) * 0.08 * (0.5 + 0.5 * uBass);
  col += P1 * gridL;

  float x01 = clamp((uv.x - 0.05) / 0.90, 0.0, 1.0);
  float inSpan = step(0.05, uv.x) * step(uv.x, 0.95);
  float nBars = 64.0;
  float bCoord = x01 * nBars;
  float bx = (floor(bCoord) + 0.5) / nBars;
  float fx = abs(fract(bCoord) - 0.5);

  float spec = aeSpec(bx);
  float pk = aePeak(bx);
  float barH = (0.014 + 0.38 * spec) * (0.82 + 0.35 * K + 0.25 * D);
  float peakY = (0.018 + 0.40 * pk) * (0.82 + 0.35 * K + 0.25 * D);

  // Crisp SDF bar width with fwidth AA
  float dBarX = fx - 0.34;
  float wx = max(fwidth(dBarX), 0.02);
  float barMaskX = (1.0 - smoothstep(-wx, wx, dBarX)) * inSpan;

  // Mirrored Side A (upper) & Side B (lower)
  float ay = abs(p.y);
  float seg = step(0.24, fract(ay * 68.0));
  float inBarY = smoothstep(barH + 0.004, barH - 0.004, ay);
  float vFrac = clamp(ay / max(barH, 0.01), 0.0, 1.0);
  vec3 barCol = mix(P1, mix(P2, P3, vFrac), bx * 0.5 + vFrac * 0.5);

  col += barCol * barMaskX * inBarY * seg * (1.05 + 0.9 * K * S);
  col += P2 * barMaskX * exp(-max(ay - barH, 0.0) * 32.0) * 0.35 * spec;

  // Floating peak-hold cap
  float dCap = abs(ay - peakY) - 0.005;
  float capMask = smoothstep(0.003, -0.002, dCap) * barMaskX;
  col += P4 * capMask * (1.45 + 0.95 * K * S);

  // Studio laser center baseline
  col += mix(P2, P4, 0.5) * exp(-abs(p.y) * 140.0) * inSpan * (0.75 + 0.85 * K * S);
  col += dropGlow(p) * 0.7;
`;

// -----------------------------------------------------------------------------
// cyberpunk_28: AE Neon Mirror Analyzer (med)
// Dual mirrored analyzer + floating aePeak caps + subtle chromatic reflection floor
// -----------------------------------------------------------------------------
const CYB_28_BODY = `
  float k = kick();
  vec3 col = P0 * 0.03;
  float x01 = clamp(uv.x, 0.0, 1.0);
  // Symmetric bass-center mirror mapping (0 = center, 1 = edges)
  float symX = abs(x01 - 0.5) * 2.0;
  float nBars = 48.0;
  float bCoord = symX * nBars;
  float bx = (floor(bCoord) + 0.5) / nBars;
  float fx = abs(fract(bCoord) - 0.5);

  float spec = aeSpec(bx);
  float pk = aePeak(bx);
  float hor = -0.08;
  float amp = 0.38 * (0.85 + 0.4 * K + 0.3 * D);
  float h = 0.012 + spec * amp;
  float pkH = 0.016 + pk * amp;

  float dBarX = fx - 0.33;
  float wx = max(fwidth(dBarX), 0.02);
  float barX = 1.0 - smoothstep(-wx, wx, dBarX);

  float dy = p.y - hor;
  float absY = abs(dy);
  float isRefl = step(dy, 0.0);
  float reflMul = mix(1.0, 0.42 * exp(-absY * 3.8), isRefl);

  // Continuous neon curve backdrop behind bars
  float smoothSpec = aeSpec(symX);
  float dCurve = abs(absY - (0.015 + smoothSpec * amp * 1.05));
  col += P2 * exp(-dCurve * 48.0) * (0.55 + 0.65 * K * S) * reflMul;

  // Dual mirrored bars + hot core spine
  float inBar = smoothstep(h + 0.004, h - 0.004, absY) * barX;
  float coreSpine = smoothstep(0.14, 0.02, fx) * smoothstep(h, 0.0, absY);
  vec3 cBar = mix(P1, mix(P3, P2, bx), clamp(absY / max(h, 0.01), 0.0, 1.0));
  col += cBar * inBar * (0.95 + 0.85 * K * S) * reflMul;
  col += P4 * coreSpine * (0.65 + 0.6 * spec) * reflMul;

  // Floating aePeak cap + vertical trail
  float capD = abs(absY - pkH) - 0.0045;
  col += P4 * smoothstep(0.003, -0.002, capD) * barX * (1.55 + 0.9 * K * S) * reflMul;

  // Horizon floor laser
  col += mix(P3, P4, 0.5) * exp(-abs(dy) * 110.0) * (0.8 + 0.9 * K * S);
  col += dropGlow(p - vec2(0.0, hor)) * 0.75;
`;

export const SHADERS_CYBERPUNK_EXT: ShaderMeta[] = [
  mk('cyberpunk_10', 'Hex Neural Shield', '六角神経シールド', 'cyberpunk', 'low', CYB_10_HELPERS, CYB_10_BODY),
  mk('cyberpunk_11', 'Orbital Laser Grid', '衛星レーザー網', 'cyberpunk', 'low', '', CYB_11_BODY),
  mk('cyberpunk_12', 'Lightcycle Ribbon Arena', '光輪トラック', 'cyberpunk', 'med', '', CYB_12_BODY),
  mk('cyberpunk_13', 'Mecha HUD Reticle', '機動照準HUD', 'cyberpunk', 'low', '', CYB_13_BODY),
  mk('cyberpunk_14', 'Isometric Neon Towers', '等角電脳都市', 'cyberpunk', 'med', '', CYB_14_BODY),
  mk('cyberpunk_15', 'Matrix Barcode Glitch', '電脳バーコード', 'cyberpunk', 'low', CYB_15_HELPERS, CYB_15_BODY),
  mk('cyberpunk_16', 'Cybernetic DNA Helix', '電脳二重螺旋', 'cyberpunk', 'med', '', CYB_16_BODY),
  mk('cyberpunk_17', 'Shibuya Rain Reflections', '渋谷雨夜反射', 'cyberpunk', 'med', '', CYB_17_BODY),
  mk('cyberpunk_18', 'Quantum Circuit Traces', '量子回路基板', 'cyberpunk', 'low', CYB_18_HELPERS, CYB_18_BODY),
  mk('cyberpunk_19', 'Tachyon Warp Tunnel', 'タキオン超光速', 'cyberpunk', 'med', '', CYB_19_BODY),
  mk('cyberpunk_20', 'Tokyo Monorail Rails', '東京モノレール', 'cyberpunk', 'med', '', CYB_20_BODY),
  mk('cyberpunk_21', 'EMP Shockwave Lattice', '電磁パルス格子', 'cyberpunk', 'low', '', CYB_21_BODY),
  mk('cyberpunk_22', 'Neon Katana Dojo', '電脳剣術道場', 'cyberpunk', 'med', '', CYB_22_BODY),
  mk('cyberpunk_23', 'Volumetric Scan Radar', '立体走査レーダー', 'cyberpunk', 'low', '', CYB_23_BODY),
  mk('cyberpunk_24', '4D Hypercube Tesseract', '四次元超立方体', 'cyberpunk', 'med', CYB_24_HELPERS, CYB_24_BODY),
  mk('cyberpunk_25', 'Electric Plasma Arcs', '高圧プラズマ放電', 'cyberpunk', 'med', CYB_25_HELPERS, CYB_25_BODY),
  mk('cyberpunk_26', 'Orbital Megastructure', '軌道メガ構造体', 'cyberpunk', 'high', CYB_26_HELPERS, CYB_26_BODY),
  mk('cyberpunk_27', 'AE Side A&B Studio Digital', 'AE対称デジタル波形', 'cyberpunk', 'low', '', CYB_27_BODY),
  mk('cyberpunk_28', 'AE Neon Mirror Analyzer', 'ネオン鏡面スペクトラム', 'cyberpunk', 'med', '', CYB_28_BODY),
];

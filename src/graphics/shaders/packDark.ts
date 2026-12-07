// KAGURA VJ - Dark Mood Extension Pack (`dark_10`..`dark_25`, 16 shaders).
// Output contract: LINEAR HDR via finish(col, uv); deep obsidian negative space + sharp emissive accents.
// GLSL ES 3.00 strict (explicit floats, guarded divisions/pow/atan, constant loop bounds, no reserved keywords).
import type { ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

// ================================================================
// dark_10: Black Hole Gravitational Lensing (med)
// Analytical curved-spacetime ray deflection around event horizon + Doppler accretion disk
// ================================================================
const DARK_10_HELPERS = `
float bhDisk(vec3 p, float t, float bass, float kick) {
  float r = length(p.xz);
  float a = atan(p.z, abs(p.x) < 1e-5 ? 1e-5 : p.x);
  float spin = t * (1.4 + 1.2 * bass) + 4.2 / (r + 0.35);
  float band = 0.5 + 0.5 * sin(a * 3.0 - spin + sin(r * 9.0) * 1.2);
  float ring = 0.5 + 0.5 * cos(r * 18.0 - t * 2.5 - bass * 2.0);
  float profile = smoothstep(0.48, 0.66, r) * smoothstep(2.05, 0.85, r);
  return profile * (0.4 + 0.6 * band) * (0.6 + 0.4 * ring) * (0.85 + 0.45 * kick);
}
`;
const DARK_10_BODY = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  vec3 col = P0 * 0.015;
  // Subtle lensed background starfield
  vec2 starUv = q * (1.0 + 0.25 / (dot(q, q) + 0.08));
  vec2 sg = starUv * 44.0;
  float sh = hash21(floor(sg));
  float star = step(0.985, sh) * smoothstep(0.32, 0.05, length(fract(sg) - 0.5));
  col += P3 * star * (0.4 + 0.35 * uHigh) * smoothstep(0.22, 0.45, length(q));

  // Camera & ray
  float tilt = 0.25 + 0.07 * sin(t * 0.35) + 0.04 * uBass;
  vec3 ro = vec3(0.0, sin(tilt) * 3.8, -cos(tilt) * 3.8);
  vec3 fwd = normalize(-ro);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up = cross(fwd, right);
  vec3 rd = normalize(fwd * 1.55 + right * q.x + up * q.y);

  vec3 pos = ro;
  vec3 vel = rd;
  vec3 accum = vec3(0.0);
  float rs = 0.44 * (1.0 + 0.05 * uBass + 0.04 * K);
  float minR = 10.0;
  bool captured = false;

  // 18-step curved geodesic trace (zero fbm in loop)
  for (int i = 0; i < 18; i++) {
    float r = length(pos);
    minR = min(minR, r);
    if (r < rs) {
      captured = true;
      break;
    }
    if (r > 6.5 && i > 5) break;
    float dt = clamp(r * 0.22, 0.07, 0.36);
    vec3 acc = -pos * (0.62 * rs / max(r * r * r, 0.02));
    vel = normalize(vel + acc * dt);
    vec3 nextPos = pos + vel * dt;

    // Equatorial plane crossing (y = 0)
    if ((pos.y * nextPos.y <= 0.0) && (abs(pos.y - nextPos.y) > 1e-5)) {
      float frac = clamp(abs(pos.y) / max(abs(pos.y - nextPos.y), 1e-4), 0.0, 1.0);
      vec3 hit = mix(pos, nextPos, frac);
      float d = bhDisk(hit, t, uBass, K);
      float doppler = clamp(1.0 - hit.x * 0.42, 0.35, 1.75);
      vec3 dCol = mix(P1, P4, smoothstep(0.45, 1.45, doppler)) * d * doppler;
      accum += dCol * 0.85;
    }
    pos = nextPos;
  }

  // Photon sphere Einstein ring
  float photonRing = exp(-abs(minR - rs * 1.38) * 38.0);
  float outerHalo = exp(-max(minR - rs * 1.38, 0.0) * 11.5);
  col = mix(col, P0 * 0.002, captured ? 0.98 : 0.0);
  col += accum * (captured ? 0.78 : 0.95);
  col += mix(P3, P4, 0.65) * photonRing * (1.6 + 1.2 * K * S + 0.6 * uBass);
  col += P1 * outerHalo * (0.16 + 0.22 * uBass);

  // Drop gravitational shockwave
  col += P4 * shock(length(q)) * 1.5;
`;

// ================================================================
// dark_11: Obsidian Voronoi Monoliths (low)
// Analytical 2-pass Voronoi edge distance with dark specular facets + crimson magma fissures
// ================================================================
const DARK_11_HELPERS = `
vec3 voroObsidian(vec2 x, float t, float bass) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t * 0.35 + 6.2831 * o + bass * 0.4);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }
  float edge = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t * 0.35 + 6.2831 * o + bass * 0.4);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 1e-4) {
        edge = min(edge, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec3(sqrt(max(md, 0.0)), max(edge, 0.0), hash21(n + mg));
}
`;
const DARK_11_BODY = `
  vec2 q = rot(sin(t * 0.14) * 0.12) * p;
  vec2 drift = vec2(t * 0.07, -t * 0.04);
  vec3 v = voroObsidian(q * 3.4 + drift, t, uBass);
  vec3 vSub = voroObsidian(q * 6.8 - drift * 0.7, t * 0.7, uBass);

  // Faceted obsidian surface shading
  float bevel = smoothstep(0.0, 0.14, v.y);
  vec3 normalApprox = normalize(vec3(sin(v.z * 19.0 + q.x * 2.0) * 0.35, cos(v.z * 23.0 + q.y * 2.0) * 0.35, 1.0));
  vec3 lightDir = normalize(vec3(cos(t * 0.6) * 0.8, sin(t * 0.45) * 0.6, 0.7));
  float spec = pow(max(dot(reflect(-lightDir, normalApprox), vec3(0.0, 0.0, 1.0)), 0.0), 28.0);
  float facetGlow = smoothstep(0.65, 0.05, v.x) * 0.05 * (0.5 + v.z);

  vec3 col = P0 * (0.03 + 0.05 * v.z) * bevel;
  col += mix(P2, P3, 0.5) * spec * (0.55 + 0.65 * uMid) * bevel;
  col += P2 * facetGlow;

  // Razor-sharp pulsing fissures
  float crackPulse = 0.55 + 1.35 * K * S + 0.9 * uBass + 1.2 * D * S;
  float primaryCrack = exp(-v.y * (34.0 - 12.0 * clamp(uBass, 0.0, 1.0)));
  float hairCrack = exp(-vSub.y * 55.0) * 0.45 * smoothstep(0.4, 0.9, v.z);
  float wave = 0.65 + 0.35 * sin(length(q) * 7.0 - uBeatPhase * 6.2831853);
  col += mix(P1, P4, primaryCrack) * primaryCrack * crackPulse * wave * 2.4;
  col += P3 * hairCrack * (0.5 + K * S);

  // Drop seismic fissure shock
  col += P4 * shock(length(q)) * (0.6 + 2.2 * exp(-v.y * 18.0));
`;

// ================================================================
// dark_12: Crimson Occult Sigil Rotation (low)
// Multi-ring counter-rotating hexagram, 9-gon star, runic ticks, inscribed triangles
// ================================================================
const DARK_12_HELPERS = `
float sdPolyN(vec2 p, float r, float sides) {
  float a = atan(p.y, abs(p.x) < 1e-5 ? 1e-5 : p.x) + 3.14159265;
  float sec = 6.2831853 / max(sides, 3.0);
  float d = floor(0.5 + a / sec) * sec - a;
  return length(p) * cos(d) - r;
}
`;
const DARK_12_BODY = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  float r = length(q);
  float a = atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x);
  vec3 col = P0 * 0.02 + P2 * 0.03 * exp(-r * 2.4);

  // Counter-rotating beat-snapped frames
  float snap = bi * 0.2618 + smoothstep(0.0, 0.25, uBeatPhase) * 0.2618;
  vec2 q1 = rot(t * 0.18 + snap * 0.35) * q;
  vec2 q2 = rot(-t * 0.26 - snap * 0.5) * q;
  vec2 q3 = rot(t * 0.42) * q;

  // Outer double ring + runic tick segments
  float ringOut = abs(r - (0.44 + 0.02 * K));
  float ringMid = abs(r - 0.36);
  float ringIn = abs(r - (0.17 + 0.015 * uBass));
  float ticks = smoothstep(0.32, 0.12, abs(fract((a + t * 0.2) * 18.0 / 6.2831853) - 0.5));
  float tickBand = ticks * smoothstep(0.43, 0.415, r) * smoothstep(0.365, 0.38, r);

  // Intersecting occult triangles + 6-point hexagram + 9-gon seal
  float tri1 = abs(sdPolyN(q1, 0.23, 3.0));
  float tri2 = abs(sdPolyN(rot(3.14159265 / 3.0) * q1, 0.23, 3.0));
  float nonagon = abs(sdPolyN(q2, 0.33, 9.0));
  float innerSq = abs(sdb(q3, vec2(0.11)));

  // Sigil crosshairs
  float crossLines = min(abs(q2.x), abs(q2.y)) + smoothstep(0.16, 0.19, r) * 0.5;

  float react = 0.75 + 0.95 * K * S + 0.55 * uBass;
  col += P1 * (exp(-ringOut * 85.0) * 1.4 + 0.0007 / (ringOut + 0.0024)) * react;
  col += P3 * (exp(-ringMid * 95.0) * 0.9 + 0.0005 / (ringMid + 0.0022)) * (0.7 + 0.5 * uMid);
  col += P4 * (exp(-ringIn * 85.0) * 1.4 + 0.0007 / (ringIn + 0.002)) * (0.85 + 1.0 * K * S);
  col += pal(a * 0.318 + t * 0.05) * tickBand * (0.75 + 1.1 * uBass);

  col += P4 * exp(-min(tri1, tri2) * 105.0) * 1.9 * react;
  col += P1 * exp(-min(tri1, tri2) * 28.0) * 0.35 * react;
  col += P3 * exp(-nonagon * 115.0) * (1.2 + 0.8 * uHigh);
  col += P4 * exp(-innerSq * 110.0) * (1.1 + 0.9 * K * S);
  col += P1 * exp(-crossLines * 125.0) * 0.95;

  // Central occult core eye
  col += P4 * exp(-r * 28.0) * (1.1 + 1.3 * K * S + 1.0 * D * S);
  col += P4 * shock(r) * 1.5;
`;

// ================================================================
// dark_13: Phonk Drift Canyon (med)
// Canyon cliff corridor + JDM widebody drift car (GT wing, diffuser, cambered wheels, exhaust flame)
// ================================================================
const DARK_13_HELPERS = `
vec3 drawCanyonJdm(vec3 bg, vec2 cp, float t, float k, float bass, float dImp, float sFlag) {
  vec2 sp = vec2(abs(cp.x), cp.y);
  float cabin = sdTrapezoid(cp - vec2(0.0, 0.052), 0.095, 0.068, 0.034);
  float glass = sdTrapezoid(cp - vec2(0.0, 0.056), 0.082, 0.058, 0.026);
  float body  = sdTrapezoid(cp - vec2(0.0, 0.004), 0.148, 0.132, 0.032);
  float fender = sdUnevenCapsule((sp - vec2(0.125, -0.012)) * rot(0.2), 0.034, 0.022, 0.038);
  float bumper = sdTrapezoid(cp - vec2(0.0, -0.034), 0.128, 0.146, 0.015);
  float chassis = smin(smin(cabin, body, 0.012), min(fender, bumper), 0.01);
  float wheel = sdParallelogram(sp - vec2(0.136, -0.046), 0.025, 0.026, -0.008);
  float wingBlade = sdb(cp - vec2(0.0, 0.104 - 0.06 * cp.x * cp.x), vec2(0.155, 0.0055));
  float wingStrut = sdOrientedBox(sp, vec2(0.062, 0.045), vec2(0.072, 0.102), 0.0045);
  float wingPlate = sdParallelogram(sp - vec2(0.156, 0.098), 0.005, 0.018, 0.005);
  float wing = min(wingBlade, min(wingStrut, wingPlate));
  float diffBox = sdb(cp - vec2(0.0, -0.048), vec2(0.082, 0.012));
  float fin1 = sdOrientedBox(sp, vec2(0.025, -0.058), vec2(0.028, -0.038), 0.003);
  float fin2 = sdOrientedBox(sp, vec2(0.058, -0.058), vec2(0.064, -0.038), 0.003);
  float carFull = min(min(chassis, wheel), wing);
  vec3 col = bg;
  col = mix(col, P0 * 0.008 + P2 * 0.03 * smoothstep(0.04, 0.09, cp.y), aaFill(carFull));
  col = mix(col, P0 * 0.015 + P3 * 0.11 * smoothstep(-0.04, 0.06, cp.x + cp.y), aaFill(glass));
  col = mix(col, P0 * 0.004, aaFill(diffBox));
  col += P3 * aaFill(min(fin1, fin2)) * 0.45;
  col += mix(P1, P4, 0.45) * exp(-abs(carFull) * 145.0) * (0.85 + 0.9 * k * sFlag + 0.5 * bass);
  col += P1 * exp(-max(carFull, 0.0) * 22.0) * (0.28 + 0.35 * bass);
  float tailBar = sdOrientedBox(sp, vec2(0.058, 0.012), vec2(0.128, 0.020), 0.006);
  float tailSub = sdOrientedBox(sp, vec2(0.066, 0.002), vec2(0.118, 0.007), 0.0035);
  float tDist = min(tailBar, tailSub);
  float tPulse = 1.3 + 1.4 * k * sFlag + 0.8 * bass + 1.4 * dImp;
  col += P1 * exp(-max(tDist, 0.0) * 65.0) * 2.2 * tPulse + P4 * aaFill(tDist) * 2.8 * tPulse;
  vec2 exP = sp - vec2(0.092, -0.044);
  col = mix(col, P0 * 0.02, aaFill(length(exP) - 0.011));
  float flP = clamp(k * 0.95 + bass * 0.55 + dImp * 0.9, 0.0, 1.5);
  float flL = 0.018 + 0.042 * flP + 0.01 * sin(t * 46.0 + sp.x * 12.0);
  float flameD = sdVesica(vec2(exP.x, exP.y + flL * 0.5), flL * 0.72, flL * 0.45);
  col += mix(P3, P4, 0.65) * exp(-max(flameD, 0.0) * 85.0) * flP * 2.4 * sFlag;
  return col;
}
`;
const DARK_13_BODY = `
  p /= 1.0 + 0.07 * K + 0.05 * uBass;
  float y0 = 0.04;
  vec3 col = mix(P0 * 0.03, P2 * 0.05, smoothstep(0.6, y0, p.y));
  vec2 stg = p * 52.0;
  col += P3 * step(0.986, hash21(floor(stg))) * 0.55 * smoothstep(y0 + 0.08, y0 + 0.35, p.y);
  float sway = sin(t * 0.48) * 0.14 + sin(t * 0.21) * 0.08;
  float px = p.x - sway * smoothstep(0.0, 0.5, abs(p.y - y0));
  float dy = abs(p.y - y0);
  float z = 1.0 / max(dy, 0.003);
  float spd = t * (8.5 + 4.5 * E + 5.0 * D);
  float zz = z + spd;
  float wallEdge = 0.18 + dy * 1.35 + 0.05 * sin(zz * 0.7 + sign(px) * 1.3);
  float inCanyon = step(abs(px), wallEdge);
  if (p.y < y0) {
    float xRoad = px * z;
    float roadW = 1.35;
    float onRoad = smoothstep(roadW, roadW - 0.08, abs(xRoad));
    float wetNoise = vnoise(vec2(xRoad * 3.5, zz * 0.35));
    vec3 roadCol = P0 * 0.02 + P2 * 0.04 * wetNoise;
    float centerDash = step(abs(xRoad), 0.045) * step(fract(zz * 0.24), 0.45);
    float edgeLine = smoothstep(0.09, 0.02, abs(abs(xRoad) - 1.18));
    roadCol += P3 * centerDash * 1.2 + P1 * edgeLine * (1.2 + 0.9 * K);
    float laneDrift = sin(zz * 0.22 - t * 0.9) * 0.36;
    float tailL = exp(-abs(xRoad - (laneDrift - 0.34)) * (9.5 + 3.0 * uBass));
    float tailR = exp(-abs(xRoad - (laneDrift + 0.34)) * (9.5 + 3.0 * uBass));
    roadCol += P4 * (tailL + tailR) * 1.4 * (0.75 + 0.85 * K * S + 0.75 * uBass) * exp(-z * 0.045);
    float gantry = pow(max(0.5 + 0.5 * cos(zz * 1.1), 0.0), 10.0);
    roadCol += mix(P1, P4, 0.35) * gantry * 0.65 * exp(-z * 0.04);
    col = mix(P0 * 0.015, roadCol * onRoad + P0 * 0.01 * (1.0 - onRoad), smoothstep(0.0, 0.09, dy));
  } else {
    float cliff = 1.0 - inCanyon;
    float strata = 0.5 + 0.5 * sin(p.y * 36.0 + vnoise(vec2(px * 4.0, p.y * 8.0)) * 3.0);
    vec3 cliffCol = P0 * 0.018 + P2 * 0.03 * strata * smoothstep(0.5, 0.05, dy);
    cliffCol += P1 * exp(-abs(abs(px) - wallEdge) * 65.0) * (0.4 + 0.7 * K);
    col = mix(col, cliffCol, cliff);
    float zSky = 1.0 / max(p.y - y0, 0.012);
    float zg = zSky + spd;
    float bar = pow(max(0.5 + 0.5 * cos(zg * 1.1), 0.0), 16.0) * inCanyon * smoothstep(0.01, 0.08, p.y - y0);
    col += P4 * bar * (0.9 + 1.2 * K * S) * exp(-zSky * 0.08);
  }
  vec2 heroPos = vec2(sway * 0.32 + sin(t * 1.6) * 0.06, -0.17 + 0.014 * K);
  vec2 cp = (p - heroPos) * rot(sin(t * 1.6) * 0.05);
  col = drawCanyonJdm(col, cp * 0.94, t, K, uBass, D, S);
  col += P4 * shock(length(p - vec2(0.0, y0))) * 1.6;
`;

// ================================================================
// dark_14: Abyssal Trench Sonar Pulse (low)
// Sweeping deep-sea radar beam, concentric range rings, bathymetric contours & ping blips
// ================================================================
const DARK_14_BODY = `
  vec2 q = p;
  float r = length(q);
  float a = atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x);
  vec3 col = P0 * 0.025;

  // Bathymetric terrain contour lines
  float topo = vnoise(q * 3.8 + vec2(t * 0.05, -t * 0.04)) + 0.35 * vnoise(q * 8.5);
  float iso = abs(fract(topo * 7.5) - 0.5);
  float isoLine = exp(-iso * 26.0);
  col += mix(P2, P3, 0.4) * isoLine * (0.28 + 0.55 * uBass) * smoothstep(0.95, 0.15, r);

  // Rotating sonar sweep cone
  float sweepA = mod(-t * (1.45 + 0.8 * E), 6.2831853) - 3.14159265;
  float angDiff = mod(sweepA - a + 6.2831853, 6.2831853);
  float trail = exp(-angDiff * 2.6) * step(angDiff, 1.8) * smoothstep(0.82, 0.04, r);
  float beamLine = exp(-angDiff * 65.0) * smoothstep(0.82, 0.03, r);
  col += mix(P1, P3, 0.35) * trail * (0.45 + 0.6 * uMid);
  col += P4 * beamLine * (1.9 + 0.9 * K);

  // Range rings + crosshair ticks
  for (int i = 1; i <= 4; i++) {
    float rr = float(i) * 0.18;
    float ring = exp(-abs(r - rr) * 140.0);
    col += P3 * ring * (0.35 + 0.35 * uBass);
  }
  float crossAxis = exp(-min(abs(q.x), abs(q.y)) * 180.0) * smoothstep(0.75, 0.05, r);
  col += P2 * crossAxis * 0.45;

  // Beat-triggered outward sonar ping wavefront
  float pingR = uBeatPhase * 0.85;
  float ping = exp(-abs(r - pingR) * 42.0) * (1.0 - uBeatPhase) * (1.2 + 1.5 * K * S + 0.8 * uBass);
  col += P4 * ping;

  // Bathymetric anomaly blips illuminated by sonar sweep
  vec2 bg = q * 6.5;
  vec2 bid = floor(bg);
  float bh = hash21(bid);
  vec2 bpos = (bid + 0.5 + (hash22(bid) - 0.5) * 0.45) / 6.5;
  float bAng = atan(bpos.y, abs(bpos.x) < 1e-5 ? 1e-5 : bpos.x);
  float bDiff = mod(sweepA - bAng + 6.2831853, 6.2831853);
  float bVis = step(0.82, bh) * exp(-bDiff * 1.4) * smoothstep(0.72, 0.12, length(bpos));
  float bd = length(q - bpos);
  col += P4 * exp(-bd * 85.0) * bVis * (2.2 + 1.5 * K * S);

  col += P4 * shock(r) * 1.8;
`;

// ================================================================
// dark_15: Laser Trap Web (low)
// Intersecting razor-sharp vault security laser beams + glowing intersection nodes
// ================================================================
const DARK_15_BODY = `
  vec2 q = p;
  vec3 col = P0 * 0.02 + P2 * 0.025 * exp(-length(q) * 2.0);
  float energyAcc = 0.0;
  vec3 beamCol = vec3(0.0);
  float hotSpots = 0.0;

  // 10 sweeping laser beams spanning across the frame
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float h = hash11(fi * 3.17 + 1.9);
    float ang = fi * 0.6283 + sin(t * (0.4 + 0.25 * h) + fi) * (0.28 + 0.18 * uBass) + bi * 0.08 * (h - 0.5);
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 nrm = vec2(-dir.y, dir.x);
    float offset = sin(t * (0.55 + 0.3 * h) + fi * 2.1) * 0.34 + 0.06 * K * sin(fi * 4.0);
    float dist = abs(dot(q, nrm) - offset);

    float core = exp(-dist * 155.0);
    float halo = exp(-dist * 24.0);
    float pulse = 0.65 + 0.35 * sin(t * 3.0 + fi * 1.7) + 0.85 * K * S + 0.6 * uBass;
    vec3 lc = mix(P1, P4, step(0.5, fract(fi * 0.31)));

    // Accumulate intersection spark energy where two or more beams overlap
    hotSpots += energyAcc * core;
    energyAcc += core;

    beamCol += lc * (core * 2.1 + halo * 0.16) * pulse;
  }

  col += beamCol;
  col += P4 * clamp(hotSpots, 0.0, 2.0) * (2.2 + 1.5 * K * S + 1.4 * D * S);

  // Subtle corner emitter nodes along perimeter
  float frameRing = exp(-abs(length(q) - (0.62 + 0.04 * D)) * 90.0);
  col += P3 * frameRing * (0.25 + 0.45 * uBass);
  col += P4 * shock(length(q)) * 1.7;
`;

// ================================================================
// dark_16: Cursed Domain Iris Dilation (med)
// Eldritch radial iris fibers, contracting/dilating slit pupil, orbital seal & dark veins
// ================================================================
const DARK_16_BODY = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  float r = length(q);
  float a = atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x);
  vec3 col = P0 * 0.018;

  // Eyelid almond mask (opens wider on drop / high energy)
  float lidOpen = 0.44 + 0.12 * E + 0.16 * D;
  float lidCurve = abs(q.y) - lidOpen * max(0.0, 1.0 - (q.x * q.x) / 0.85);
  float inEye = smoothstep(0.02, -0.02, lidCurve);

  // Iris body
  float irisR = 0.31 + 0.02 * uBass;
  float irisMask = smoothstep(irisR, irisR - 0.015, r);
  float fiber = 0.5 + 0.5 * sin(a * 42.0 + vnoise(vec2(a * 6.0, r * 14.0 - t * 1.4)) * 5.0);
  float fiber2 = 0.5 + 0.5 * cos(a * 19.0 - r * 26.0 + t * 1.8);
  vec3 irisCol = mix(P1 * 0.55, P4 * 1.55, pow(max(fiber, 0.0), 2.2) * (0.6 + 0.4 * fiber2));
  irisCol += P3 * exp(-abs(r - irisR * 0.72) * 55.0) * (0.5 + 0.8 * K * S);

  // Dilating cursed slit pupil
  float slitW = clamp(0.032 + 0.075 * K + 0.055 * uBass + 0.06 * D, 0.02, 0.16);
  float pupilD = length(vec2(q.x / slitW, q.y / 0.21)) - 1.0;
  float inPupil = smoothstep(0.04, -0.04, pupilD);

  vec3 eyeCol = P0 * 0.02 + P2 * 0.06 * smoothstep(0.65, 0.25, r);
  eyeCol = mix(eyeCol, irisCol * (0.85 + 0.9 * K * S + 0.6 * uBass), irisMask);
  eyeCol = mix(eyeCol, P0 * 0.002, inPupil);
  // Specular sclera/pupil glint
  eyeCol += P4 * exp(-length(q - vec2(-0.09, 0.08)) * 42.0) * 2.4;

  // Orbital cursed rune ring inside iris
  float runeRing = exp(-abs(r - irisR) * 80.0);
  float runes = step(0.45, fract((a + t * 0.3) * 12.0 / 6.2831853));
  eyeCol += P4 * runeRing * (1.2 + 0.9 * runes + 0.8 * K * S);

  col = mix(col, eyeCol, inEye);

  // Sclera rim outline & dark shadow veins outside eye
  col += P1 * exp(-abs(lidCurve) * 85.0) * (1.4 + 1.0 * uBass) * step(abs(q.x), 0.92);
  float vein = exp(-abs(sin(a * 9.0 + sin(r * 12.0 + t * 0.5) * 1.2)) * 18.0) * smoothstep(0.28, 0.75, r);
  col += P1 * vein * (0.28 + 0.5 * uBass) * (1.0 - inEye * 0.6);

  col += P4 * shock(r) * 1.8;
`;

// ================================================================
// dark_17: Shadow Flame Tendrils (med)
// Rising curl-advected dark flames with blazing emissive rims & rising embers
// ================================================================
const DARK_17_BODY = `
  vec2 q = p;
  float upFlow = t * (0.85 + 0.65 * E + 0.6 * uBass);
  vec2 w = vec2(
    vnoise(vec2(q.x * 3.4, q.y * 2.2 - upFlow)),
    vnoise(vec2(q.x * 3.4 + 5.2, q.y * 2.2 - upFlow * 1.15))
  ) - 0.5;

  float field = fbm(vec2(q.x * 2.8 + w.x * 1.6, q.y * 1.9 - upFlow * 0.75 + w.y * 1.1));
  // Taper upward from base hearth
  float maskShape = 0.78 - smoothstep(-0.55, 0.55, q.y) * 0.58 - abs(q.x) * 0.72;
  float flame = field + maskShape * 0.65 + 0.14 * uBass + 0.12 * K;

  float body = smoothstep(0.68, 0.82, flame);
  float rim = exp(-abs(flame - 0.73) * 34.0);
  float innerCore = exp(-abs(flame - 0.92) * 22.0) * body;

  vec3 col = P0 * 0.015 + P2 * 0.025 * exp(-length(q - vec2(0.0, -0.3)) * 2.4);
  // Black shadow flame silhouette + scorching rim
  col = mix(col, P0 * 0.003, body * 0.94);
  col += mix(P1, P4, rim) * rim * (1.55 + 1.05 * K * S + 0.75 * uBass);
  col += P1 * innerCore * (0.7 + 0.6 * uMid);

  // Rising cinder sparks
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 eg = vec2(q.x * (12.0 + 6.0 * fi) + sin(t * 1.5 + q.y * 4.0) * 0.6, q.y * (8.0 + 4.0 * fi) - t * (2.2 + fi));
    vec2 eid = floor(eg);
    float eh = hash21(eid + fi * 13.0);
    vec2 el = fract(eg) - 0.5 - (hash22(eid) - 0.5) * 0.5;
    col += P4 * step(0.84, eh) * exp(-length(el) * 22.0) * (1.2 + 1.2 * K * S + E);
  }
  col += P4 * shock(length(q - vec2(0.0, -0.2))) * 1.6;
`;

// ================================================================
// dark_18: Brutalist Concrete Corridor (high)
// 26-step raymarched monolithic tunnel, overhead light slits, floor puddle specular
// ================================================================
const DARK_18_HELPERS = `
float sdBrutalTunnel(vec3 p) {
  vec3 q = p;
  q.z = mod(q.z + 1.5, 3.0) - 1.5;
  // Hollow corridor cross section
  float room = -sdBox3(q, vec3(2.2, 1.8, 1.6));
  // Heavy side buttress pillars
  vec3 qp = q;
  qp.x = abs(qp.x) - 1.95;
  float pillars = sdBox3(qp, vec3(0.38, 1.85, 0.36));
  // Ceiling cross-beams
  float beam = sdBox3(q - vec3(0.0, 1.65, 0.0), vec3(2.3, 0.25, 0.28));
  return min(room, min(pillars, beam));
}
`;
const DARK_18_BODY = `
  float camZ = t * (3.2 + 1.8 * E + 2.5 * D);
  float headBob = sin(uBeatPhase * 6.2831853) * (0.04 + 0.06 * uBass);
  vec3 ro = vec3(sin(t * 0.35) * 0.18, -0.25 + headBob, camZ);
  vec3 rd = normalize(vec3(p.x, p.y - 0.04, 1.35));

  float tDist = 0.0;
  float minD = 10.0;
  bool hit = false;

  // <= 26 raymarch steps with strict early-out, zero fbm inside loop
  for (int i = 0; i < 26; i++) {
    vec3 pos = ro + rd * tDist;
    float d = sdBrutalTunnel(pos);
    minD = min(minD, d);
    if (d < 0.012) {
      hit = true;
      break;
    }
    if (tDist > 22.0) break;
    tDist += d * 0.85;
  }

  vec3 col = P0 * 0.018;
  if (hit) {
    vec3 hp = ro + rd * tDist;
    vec2 e = vec2(0.015, 0.0);
    vec3 n = normalize(vec3(
      sdBrutalTunnel(hp + e.xyy) - sdBrutalTunnel(hp - e.xyy),
      sdBrutalTunnel(hp + e.yxy) - sdBrutalTunnel(hp - e.yxy),
      sdBrutalTunnel(hp + e.yyx) - sdBrutalTunnel(hp - e.yyx)
    ));
    float cellId = floor((hp.z + 1.5) / 3.0);
    float cellPhase = fract(cellId * 0.25 - bi * 0.25);
    float slitPulse = 0.45 + 1.45 * exp(-cellPhase * 3.5) * (0.5 + K * S + 0.6 * uBass);

    // Overhead recessed light slit
    float localZ = mod(hp.z + 1.5, 3.0) - 1.5;
    float ceilingSlit = step(1.45, hp.y) * smoothstep(0.24, 0.05, abs(localZ)) * smoothstep(0.9, 0.15, abs(hp.x));
    // Floor wet concrete reflection of overhead slits
    float floorStrip = step(hp.y, -1.65) * smoothstep(0.85, 0.05, abs(hp.x)) * (0.35 + 0.65 * vnoise(hp.xz * 2.2));
    float floorGlow = floorStrip * smoothstep(0.75, 0.05, abs(localZ)) * slitPulse;

    float fresnel = pow(max(1.0 - max(dot(-rd, n), 0.0), 0.0), 3.0);
    float grit = 0.75 + 0.25 * vnoise(hp.xy * 4.5 + hp.z * 1.5);
    vec3 wallCol = (P0 * 0.03 + P2 * 0.055 * grit) * (0.4 + 0.6 * max(n.y, 0.0));
    wallCol += P1 * fresnel * 0.35 * (0.5 + uBass);
    wallCol += mix(P3, P4, 0.65) * ceilingSlit * slitPulse * 2.8;
    wallCol += P1 * floorGlow * 1.1;

    float fog = exp(-tDist * 0.125);
    col = mix(P0 * 0.015, wallCol, fog);
  }

  // Far vanishing slit glow + drop shockwave + architectural ambient lift
  float vanish = exp(-length(p - vec2(0.0, 0.04)) * 6.5);
  col += P4 * vanish * (0.55 + 0.9 * K * S + 1.2 * D * S);
  col += P4 * shock(length(p)) * 1.5;
  col = col * 1.9 + P1 * 0.10 * smoothstep(1.1, 0.15, length(p)) * (0.75 + 0.45 * uBass);
`;

// ================================================================
// dark_19: Geometric Oni Wireframe (med)
// 3D-projected faceted low-poly Oni mask wireframe with angular brow, horns & fangs
// ================================================================
const DARK_19_HELPERS = `
vec2 projOni(vec3 v, float yaw, float pitch) {
  v.xz = rot(yaw) * v.xz;
  v.yz = rot(pitch) * v.yz;
  float z = 2.6 + v.z;
  return v.xy / max(z, 0.5) * 1.55;
}
float wireEdge(vec2 p, vec2 a, vec2 b) {
  return sdseg(p, a, b);
}
`;
const DARK_19_BODY = `
  vec2 q = p;
  float yaw = sin(t * 0.75) * 0.28 + sin(t * 1.6) * 0.06 * uMid;
  float pitch = sin(uBeatPhase * 6.2831853) * 0.08 * (0.4 + uBass) - 0.06 * K;

  // Symmetric half-coordinate wireframe projection (mirror x)
  float dEdge = 10.0;
  float dEye = 10.0;
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? 1.0 : -1.0;
    vec3 vTop   = vec3(0.0, 0.34, 0.14);
    vec3 vCrown = vec3(s * 0.24, 0.30, 0.05);
    vec3 vTemple= vec3(s * 0.38, 0.12, -0.06);
    vec3 vCheek = vec3(s * 0.32, -0.14, 0.04);
    vec3 vJaw   = vec3(s * 0.18, -0.34 - 0.04 * uBass, 0.10);
    vec3 vChin  = vec3(0.0, -0.40 - 0.05 * uBass, 0.16);
    vec3 vBridge= vec3(0.0, 0.08, 0.24);
    vec3 vNose  = vec3(0.0, -0.08, 0.28);
    vec3 vHorn1 = vec3(s * 0.18, 0.30, 0.08);
    vec3 vHorn2 = vec3(s * 0.31, 0.52, 0.02);
    vec3 vHorn3 = vec3(s * 0.42, 0.72 + 0.06 * K, 0.12);

    vec2 pTop    = projOni(vTop, yaw, pitch);
    vec2 pCrown  = projOni(vCrown, yaw, pitch);
    vec2 pTemple = projOni(vTemple, yaw, pitch);
    vec2 pCheek  = projOni(vCheek, yaw, pitch);
    vec2 pJaw    = projOni(vJaw, yaw, pitch);
    vec2 pChin   = projOni(vChin, yaw, pitch);
    vec2 pBridge = projOni(vBridge, yaw, pitch);
    vec2 pNose   = projOni(vNose, yaw, pitch);
    vec2 pH1     = projOni(vHorn1, yaw, pitch);
    vec2 pH2     = projOni(vHorn2, yaw, pitch);
    vec2 pH3     = projOni(vHorn3, yaw, pitch);

    dEdge = min(dEdge, wireEdge(q, pTop, pCrown));
    dEdge = min(dEdge, wireEdge(q, pCrown, pTemple));
    dEdge = min(dEdge, wireEdge(q, pTemple, pCheek));
    dEdge = min(dEdge, wireEdge(q, pCheek, pJaw));
    dEdge = min(dEdge, wireEdge(q, pJaw, pChin));
    dEdge = min(dEdge, wireEdge(q, pTop, pBridge));
    dEdge = min(dEdge, wireEdge(q, pBridge, pNose));
    dEdge = min(dEdge, wireEdge(q, pBridge, pCrown));
    dEdge = min(dEdge, wireEdge(q, pNose, pCheek));
    dEdge = min(dEdge, wireEdge(q, pNose, pJaw));
    dEdge = min(dEdge, wireEdge(q, pH1, pH2));
    dEdge = min(dEdge, wireEdge(q, pH2, pH3));
    dEdge = min(dEdge, wireEdge(q, pCrown, pH2));

    // Fierce slanted eye slit + fang
    vec2 pEyeA = projOni(vec3(s * 0.08, 0.06, 0.19), yaw, pitch);
    vec2 pEyeB = projOni(vec3(s * 0.25, 0.14, 0.10), yaw, pitch);
    dEye = min(dEye, wireEdge(q, pEyeA, pEyeB));

    vec2 pFangA = projOni(vec3(s * 0.12, -0.22, 0.17), yaw, pitch);
    vec2 pFangB = projOni(vec3(s * 0.10, -0.10 - 0.05 * K, 0.22), yaw, pitch);
    dEdge = min(dEdge, wireEdge(q, pFangA, pFangB));
  }

  // Sparse dark perspective depth grid behind mask
  float gy = abs(fract(q.x * 6.0) - 0.5);
  float gx = abs(fract(q.y * 6.0 - t * 0.3) - 0.5);
  float bgGrid = exp(-min(gx, gy) * 45.0) * 0.14 * smoothstep(0.9, 0.2, length(q));

  vec3 col = P0 * 0.02 + P2 * bgGrid;
  float pulse = 1.0 + 1.25 * K * S + 0.7 * uBass;
  col += P1 * exp(-dEdge * 95.0) * 2.4 * pulse;
  col += P3 * exp(-dEdge * 22.0) * 0.22 * pulse;
  col += P4 * exp(-dEye * 70.0) * (2.6 + 1.8 * K * S + 1.5 * D * S);
  col += P4 * shock(length(q)) * 1.6;
`;

// ================================================================
// dark_20: Blood Rain on Dark Chrome (low)
// Glossy dark chrome surface with expanding raindrop impact rings + crimson rain streaks
// ================================================================
const DARK_20_BODY = `
  vec2 q = p;
  vec3 col = P0 * 0.022;

  // Perspective chrome plane + horizon
  float hz = 0.12;
  float onPlane = step(q.y, hz);
  float dy = max(hz - q.y, 0.015);
  vec2 planeUv = vec2(q.x / (dy + 0.18), 0.7 / (dy + 0.08));

  // Raindrop impact ripple rings across 2 tiled grids
  float ripH = 0.0;
  vec2 grad = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    vec2 g = planeUv * (2.6 + 1.8 * fl) + vec2(fl * 5.7, fl * 3.1);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash21(id + fl * 19.0);
    vec2 center = (hash22(id + fl * 7.0) - 0.5) * 0.45;
    vec2 dv = f - center;
    float d = length(dv);
    float age = fract(t * (0.75 + 0.4 * h + 0.35 * E) + h * 4.0);
    float ringR = age * 0.48;
    float ring = exp(-abs(d - ringR) * 28.0) * (1.0 - age) * step(0.35, h);
    ripH += ring;
    grad += (dv / max(d, 1e-4)) * ring * (0.4 + 0.8 * uBass);
  }

  // Dark chrome Fresnel & specular reflections distorted by ripples
  vec3 reflDir = normalize(vec3(grad.x * 1.4, 0.22 + abs(grad.y), 1.0));
  float spec = pow(max(reflDir.x * 0.2 + reflDir.y * 0.9, 0.0), 12.0);
  vec3 chromeCol = P0 * 0.025 + P2 * 0.06 * smoothstep(0.0, 0.3, dy);
  chromeCol += mix(P1, P4, ripH) * ripH * (1.4 + 1.3 * K * S + 0.8 * uBass) * onPlane;
  chromeCol += P3 * spec * (0.35 + 0.6 * uMid) * onPlane;

  col = mix(col, chromeCol, onPlane);
  // Subtle crimson horizon glow
  col += P1 * exp(-abs(q.y - hz) * 32.0) * (0.45 + 0.65 * uBass);

  // Diagonal blood rain streaks across the dark air
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 rq = rot(0.14) * q;
    vec2 rg = vec2(rq.x * (52.0 + 34.0 * fi), rq.y * (2.6 + fi) + t * (6.5 + 3.5 * fi + 3.0 * D));
    float rid = floor(rg.x);
    float rh = hash11(rid + fi * 29.0);
    float ry = fract(rg.y + rh * 11.0);
    float rx = abs(fract(rg.x) - 0.5);
    float streak = step(0.62, rh) * smoothstep(0.0, 0.05, ry) * smoothstep(0.32, 0.0, ry) * smoothstep(0.28, 0.04, rx);
    col += mix(P1, P4, fi) * streak * (0.65 + 0.85 * K * S);
  }
  col += P4 * shock(length(q - vec2(0.0, hz))) * 1.6;
`;

// ================================================================
// dark_21: Void Singularity Event Horizon (med)
// Warped spacetime funnel wireframe + orbital debris arcs spiraling into the abyss
// ================================================================
const DARK_21_BODY = `
  vec2 q = p / (1.0 + 0.08 * K + 0.06 * uBass);
  float r = length(q);
  float a = atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x);
  vec3 col = P0 * 0.018;

  // Funnel spacetime warp depth
  float well = 1.0 / (r + 0.09);
  float twist = a + well * (0.42 + 0.25 * uBass) - t * (0.55 + 0.4 * E);
  float depthGrid = well * (1.1 + 0.35 * K) + t * (2.2 + 2.5 * D);

  float radLine = exp(-abs(fract(twist * 12.0 / 6.2831853) - 0.5) * 28.0);
  float ringLine = exp(-abs(fract(depthGrid * 0.45) - 0.5) * 22.0);
  float gridVal = max(radLine * 0.75, ringLine);

  float holeR = 0.14 * (1.0 + 0.12 * uBass);
  float fadeIn = smoothstep(holeR * 0.85, holeR * 1.7, r) * smoothstep(1.1, 0.25, r);
  col += mix(P2, P1, smoothstep(0.55, 0.18, r)) * gridVal * fadeIn * (1.1 + 0.9 * K * S);

  // Spiraling accretion debris arcs
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float orbR = 0.20 + fi * 0.095 + 0.02 * sin(t * 2.0 + fi);
    float arcA = mod(a + t * (1.1 - fi * 0.18) + fi * 1.57, 6.2831853);
    float arcMask = smoothstep(1.2, 0.05, arcA);
    float arcD = abs(r - orbR);
    col += mix(P3, P4, fi * 0.25) * exp(-arcD * 115.0) * arcMask * (1.4 + 1.1 * K * S);
  }

  // Event horizon pitch-black core + Hawking rim
  float coreMask = smoothstep(holeR, holeR - 0.012, r);
  col = mix(col, P0 * 0.002, coreMask);
  col += P4 * exp(-abs(r - holeR) * 65.0) * (1.9 + 1.6 * K * S + 1.4 * D * S);
  col += P4 * shock(r) * 1.9;
`;

// ================================================================
// dark_22: Underground Club Laser Cage (med)
// Warehouse perspective DJ booth + multi-row audience silhouettes waving lightsticks under laser fans
// ================================================================
const DARK_22_HELPERS = `
float d22Limb(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float len = length(ba);
  vec2 d = ba / max(len, 1e-5);
  vec2 q = p - a;
  vec2 lp = vec2(d.y * q.x - d.x * q.y, d.x * q.x + d.y * q.y);
  return sdUnevenCapsule(lp, r1, r2, len);
}
float d22DjD(vec2 sp, float t, float k) {
  float bob = -0.005 * k + 0.003 * sin(t * 4.2);
  float torso = d22Limb(sp, vec2(0.0, 0.032), vec2(0.0, 0.118 + bob * 0.5), 0.035, 0.047);
  float shoulders = d22Limb(sp, vec2(-0.052, 0.110 + bob * 0.5), vec2(0.052, 0.110 + bob * 0.5), 0.017, 0.017);
  float neck = d22Limb(sp, vec2(0.0, 0.116 + bob * 0.5), vec2(0.0, 0.145 + bob), 0.016, 0.013);
  float head = d22Limb(sp, vec2(0.0, 0.146 + bob), vec2(0.0, 0.166 + bob), 0.022, 0.024);
  float hpCup = length(vec2(abs(sp.x) - 0.025, sp.y - (0.156 + bob))) - 0.009;
  // Bent two-segment raised hype arm (left) + mixer arm (right)
  float armL1 = d22Limb(sp, vec2(-0.048, 0.110 + bob * 0.5), vec2(-0.082, 0.142 + 0.012 * k), 0.014, 0.011);
  float armL2 = d22Limb(sp, vec2(-0.082, 0.142 + 0.012 * k), vec2(-0.068, 0.194 + 0.026 * k), 0.011, 0.008);
  float fistL = length(sp - vec2(-0.067, 0.199 + 0.026 * k)) - 0.010;
  float armL = smin(smin(armL1, armL2, 0.007), fistL, 0.005);
  float armR1 = d22Limb(sp, vec2(0.048, 0.110 + bob * 0.5), vec2(0.076, 0.084), 0.014, 0.011);
  float armR2 = d22Limb(sp, vec2(0.076, 0.084), vec2(0.046, 0.052), 0.011, 0.008);
  float armR = smin(armR1, armR2, 0.007);
  float upper = smin(smin(torso, shoulders, 0.018), smin(neck, smin(head, hpCup, 0.004), 0.009), 0.012);
  return smin(upper, min(armL, armR), 0.011);
}
void d22CrowdCol(vec2 q, float cid, float fr, float k, float bass, float beatPhase,
                 out float personD, out vec2 stickA, out vec2 stickB, out float hasStick, out float hh) {
  float nCols = 14.0 + fr * 5.0;
  float cellX = (cid + 0.5 - fr * 0.37) / nCols;
  hh = hash21(vec2(cid, fr * 7.0 + 3.0));
  float h2 = hash21(vec2(cid * 1.7 + 5.0, fr * 11.0));
  float baseY = -0.33 - fr * 0.095 + 0.030 * hh + 0.020 * k * (0.45 + hh);
  vec2 lp = vec2(q.x - cellX, q.y - baseY);
  float pHead = length(vec2(lp.x, lp.y * 0.94)) - (0.019 + 0.004 * fr);
  float pNeck = d22Limb(lp, vec2(0.0, -0.028), vec2(0.0, -0.008), 0.011 + 0.002 * fr, 0.009 + 0.002 * fr);
  float shW = 0.034 + 0.008 * h2 + 0.006 * fr;
  float pShoulders = d22Limb(lp, vec2(-shW, -0.042), vec2(shW, -0.042), 0.017, 0.017);
  float pTorso = d22Limb(lp, vec2(0.0, -0.145), vec2(0.0, -0.038), 0.058 + 0.008 * fr, 0.036 + 0.005 * fr);
  float body = smin(smin(pTorso, pShoulders, 0.018), smin(pNeck, pHead, 0.008), 0.010);
  hasStick = step(0.32, hh);
  float side = step(0.5, h2) * 2.0 - 1.0;
  float waveAng = sin(beatPhase * 6.2831853 + hh * 2.1) * (0.28 + 0.24 * bass) + side * 0.16;
  vec2 a0 = vec2(side * shW * 0.82, -0.038);
  vec2 a1 = a0 + vec2(side * 0.015, 0.034);
  vec2 a2 = a1 + vec2(sin(waveAng), cos(waveAng)) * (0.042 + 0.016 * k);
  float arm1 = d22Limb(lp, a0, a1, 0.010, 0.008);
  float arm2 = d22Limb(lp, a1, a2, 0.008, 0.006);
  float pArm = smin(arm1, arm2, 0.006);
  float raised = max(hasStick, step(0.65, h2));
  personD = raised > 0.5 ? smin(body, pArm, 0.008) : body;
  stickA = vec2(cellX, baseY) + a2;
  stickB = stickA + vec2(sin(waveAng), cos(waveAng)) * 0.028;
}
float d22CrowdRowD(vec2 q, float fr, float k, float bass, float beatPhase) {
  float nCols = 14.0 + fr * 5.0;
  float cid = floor(q.x * nCols + fr * 0.37);
  vec2 sA, sB;
  float hs, hh;
  float dL, dC, dR;
  d22CrowdCol(q, cid - 1.0, fr, k, bass, beatPhase, dL, sA, sB, hs, hh);
  d22CrowdCol(q, cid,       fr, k, bass, beatPhase, dC, sA, sB, hs, hh);
  d22CrowdCol(q, cid + 1.0, fr, k, bass, beatPhase, dR, sA, sB, hs, hh);
  return smin(smin(dL, dC, 0.026), dR, 0.026);
}
`;

const DARK_22_BODY = `
  vec2 q = p;
  vec3 col = P0 * 0.018;
  float haze = vnoise(vec2(q.x * 2.5 + t * 0.15, q.y * 4.0 - t * 0.2));
  float floorHaze = exp(-abs(q.y + 0.25) * 5.2) * (0.45 + 0.55 * haze);
  col += P1 * floorHaze * (0.35 + 0.85 * uBass + 0.6 * K * S);
  float sweep = sin(t * 0.9 + uBeatPhase * 1.57) * 0.42;
  for (int bank = 0; bank < 2; bank++) {
    float sgn = bank == 0 ? -1.0 : 1.0;
    vec2 origin = vec2(sgn * 0.52, 0.48);
    vec2 dv = q - origin;
    float dist = length(dv);
    float ang = atan(dv.x, max(-dv.y, 1e-4));
    float fanAng = ang + sgn * (0.34 + sweep * 0.55);
    float rayPattern = pow(max(0.5 + 0.5 * cos(fanAng * 18.0 + sgn * t * 1.2), 0.0), 16.0);
    float coneMask = smoothstep(0.65, 0.42, abs(fanAng)) * step(dv.y, 0.02);
    float beam = rayPattern * coneMask * exp(-dist * 0.85);
    vec3 lc = bank == 0 ? P1 : P4;
    col += lc * beam * (1.35 + 1.2 * K * S + 0.7 * uBass) * (0.55 + 0.45 * haze);
    col += P3 * exp(-dist * 38.0) * (1.2 + 0.8 * K * S);
  }
  float barY = -0.25 + fract(uBeatPhase * 0.5 + t * 0.25) * 0.68;
  float barLine = exp(-abs(q.y - barY) * 120.0) * smoothstep(0.85, 0.2, abs(q.x));
  col += P3 * barLine * (1.1 + 1.1 * K * S);
  // Central elevated DJ booth + subwoofer stacks + backlit DJ silhouette
  vec2 sp = q - vec2(0.0, -0.15);
  float stageDeck = sdTrapezoid(sp - vec2(0.0, -0.048), 0.36, 0.30, 0.030);
  float djBooth = sdTrapezoid(sp - vec2(0.0, 0.015), 0.145, 0.130, 0.038);
  float spkStacks = sdb(vec2(abs(sp.x) - 0.58, sp.y + 0.02), vec2(0.085, 0.135));
  float djFig = d22DjD(sp, t, K);
  float boothAll = min(min(stageDeck, djBooth), min(spkStacks, djFig));
  col = mix(col, P0 * 0.008, aaFill(boothAll));
  if (djFig > -0.002 && djFig < 0.045) {
    vec2 e = vec2(0.0015, 0.0);
    vec2 dn = normalize(vec2(
      d22DjD(sp + e.xy, t, K) - d22DjD(sp - e.xy, t, K),
      d22DjD(sp + e.yx, t, K) - d22DjD(sp - e.yx, t, K)
    ) + 1e-6);
    vec2 djLight = normalize(vec2(-sin(t * 0.9) * 0.35, 0.94));
    float djRimMask = smoothstep(-0.0005, 0.0025, djFig) * smoothstep(-0.002, 0.004, djBooth);
    float djFacing = max(dot(dn, djLight), 0.0);
    col += P4 * djRimMask * djFacing * exp(-max(djFig, 0.0) * 140.0) * (1.25 + 0.95 * K * S);
  }
  col += P1 * exp(-abs(spkStacks) * 110.0) * (0.4 + 0.7 * uBass);
  float subCone = exp(-abs(length(vec2(abs(sp.x) - 0.58, sp.y + 0.04)) - (0.042 + 0.014 * uBass)) * 90.0);
  col += P3 * subCone * (0.9 + 1.1 * K);
  float boothLed = step(abs(sp.x), 0.105) * step(abs(sp.y - 0.015), 0.016) * step(0.45, fract(sp.x * 26.0));
  col += P4 * boothLed * (0.9 + 1.4 * uBass + 0.9 * K * S);
  // 2-row continuous 3-neighbor smin crowd silhouette + beat-synced lightsticks
  for (int row = 0; row < 2; row++) {
    float fr = float(row);
    float nCols = 14.0 + fr * 5.0;
    float cid = floor(q.x * nCols + fr * 0.37);
    float crowdD = d22CrowdRowD(q, fr, K, uBass, uBeatPhase);
    col = mix(col, P0 * (0.008 - fr * 0.004), aaFill(crowdD));
    if (crowdD > -0.002 && crowdD < 0.032) {
      vec2 e = vec2(0.002, 0.0);
      vec2 cn = normalize(vec2(
        d22CrowdRowD(q + e.xy, fr, K, uBass, uBeatPhase) - d22CrowdRowD(q - e.xy, fr, K, uBass, uBeatPhase),
        d22CrowdRowD(q + e.yx, fr, K, uBass, uBeatPhase) - d22CrowdRowD(q - e.yx, fr, K, uBass, uBeatPhase)
      ) + 1e-6);
      float cRimMask = smoothstep(-0.0005, 0.0025, crowdD);
      float cFacing = max(cn.y, 0.0);
      col += mix(P1, P4, 0.3) * cRimMask * cFacing * exp(-max(crowdD, 0.0) * 145.0) * (0.55 + 0.55 * K * S) * (1.0 - fr * 0.35);
    }
    for (int dc = -1; dc <= 1; dc++) {
      float dummyD, hasStick, hh;
      vec2 sA, sB;
      d22CrowdCol(q, cid + float(dc), fr, K, uBass, uBeatPhase, dummyD, sA, sB, hasStick, hh);
      float stickD = sdOrientedBox(q, sA, sB, 0.0034);
      float stickFill = aaFill(stickD);
      col += mix(P1, P4, fract(hh * 5.0)) * hasStick * (stickFill * 2.2 + exp(-max(stickD, 0.0) * 58.0) * 0.85) * (0.7 + 0.9 * K * S);
    }
  }
  col += P4 * shock(length(q - vec2(0.0, 0.1))) * 1.5;
`;

// ================================================================
// dark_23: Glitch CRT Static Abyss (low)
// Curved analog CRT void with dead-channel interference, sync tear & oscilloscope spike
// ================================================================
const DARK_23_BODY = `
  // Barrel CRT curvature
  vec2 cu = uv * 2.0 - 1.0;
  cu *= 1.0 + 0.09 * dot(cu, cu);
  float inside = step(abs(cu.x), 1.0) * step(abs(cu.y), 1.0);
  vec2 q = cu * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0) * 0.55;

  // Horizontal sync tear driven by kick & high frequencies
  float row = floor(cu.y * 72.0);
  float tearSeed = hash11(row * 2.3 + floor(t * 8.0) * 5.7);
  float tear = step(0.92 - 0.14 * K, tearSeed) * (tearSeed - 0.5) * (0.08 + 0.18 * uBass);
  q.x += tear;

  vec3 col = P0 * 0.02;
  // Rolling dark hum-bar
  float humY = fract(t * 0.22) * 2.0 - 1.0;
  float hum = exp(-abs(cu.y - humY) * 6.5);
  col += P2 * hum * 0.16;

  // Concentric analog interference rings
  float r = length(q);
  float ring = 0.5 + 0.5 * sin(r * 38.0 - t * 4.5 - uBass * 3.0);
  col += P1 * pow(max(ring, 0.0), 6.0) * exp(-r * 2.4) * (0.55 + 0.75 * uMid);

  // Dead-channel signal waveform cutting across center
  float waveY = sin(q.x * 18.0 + t * 9.0) * (0.03 + 0.14 * uBass + 0.11 * K) * exp(-abs(q.x) * 1.8);
  float trace = exp(-abs(q.y - waveY) * 95.0);
  col += P4 * trace * (2.2 + 1.4 * K * S);
  col += P3 * exp(-abs(q.y - waveY) * 24.0) * 0.35;

  // Sparse CRT snow bursts + phosphor scanlines
  float snow = step(0.955 - 0.06 * D, hash21(floor(gl_FragCoord.xy * 0.5) + floor(t * 24.0)));
  col += P3 * snow * (0.35 + 0.9 * hum + 0.8 * D * S);
  float scan = 0.76 + 0.24 * sin(gl_FragCoord.y * 3.14159);
  col *= scan * inside;
  col += P4 * shock(r) * 1.4 * inside;
`;

// ================================================================
// dark_24: Gothic Cathedral Shadow Arches (med)
// 6-layer analytical gothic pointed-arch colonnade receding into darkness + lancet glow
// ================================================================
const DARK_24_HELPERS = `
float sdGothicArch(vec2 p, float w, float h) {
  // Pointed gothic arch cutout (negative inside arch)
  float side = abs(p.x) - w;
  float topY = p.y - h;
  float arcR = w * 1.42;
  float arc = length(vec2(abs(p.x) + w * 0.42, max(p.y, 0.0))) - arcR;
  float rect = max(side, -p.y - 0.7);
  return max(rect, p.y > 0.0 ? arc : topY * -1.0);
}
`;
const DARK_24_BODY = `
  vec2 q = p;
  vec3 col = P0 * 0.018;

  // Backlit stained-glass lancet rose core in deep apse
  vec2 apse = q - vec2(0.0, 0.08);
  float ar = length(apse);
  float aa = atan(apse.y, abs(apse.x) < 1e-5 ? 1e-5 : apse.x);
  float rosePattern = pow(max(0.5 + 0.5 * cos(aa * 12.0 + t * 0.15), 0.0), 4.0)
                    * exp(-abs(ar - 0.16) * 10.0);
  float lancetShaft = exp(-abs(q.x) * 9.0) * smoothstep(-0.35, 0.25, q.y) * smoothstep(0.6, 0.1, q.y);
  col += mix(P1, P4, 0.55) * rosePattern * (1.35 + 1.1 * K * S + 0.8 * uBass);
  col += P2 * exp(-ar * 3.8) * (0.45 + 0.35 * uMid) + P1 * lancetShaft * (0.35 + 0.45 * uBass);

  // 6 receding pointed-arch colonnade layers
  float flow = t * (0.52 + 0.28 * E + 0.35 * D);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float z = fract(flow + fi / 6.0);
    float scale = mix(0.28, 2.35, z * z);
    vec2 lp = q / max(scale, 0.05);
    float archD = sdGothicArch(lp, 0.34, 0.46);
    float pillarMask = smoothstep(-0.02, 0.01, archD);
    float rimGlow = exp(-abs(archD) * 44.0);

    float depthFade = smoothstep(0.0, 0.15, z) * smoothstep(1.0, 0.82, z);
    vec3 stone = P0 * (0.016 + 0.022 * z) + P2 * 0.025 * z;
    col = mix(col, stone, pillarMask * depthFade * 0.90);
    col += mix(P1, P3, z * 0.6) * rimGlow * depthFade * (1.05 + 0.95 * K * S + 0.55 * uBass);
  }

  // Drifting incense dust motes
  vec2 dg = q * 9.0 + vec2(sin(t * 0.3) * 0.4, -t * 0.22);
  vec2 did = floor(dg);
  float dh = hash21(did);
  col += P3 * step(0.86, dh) * exp(-length(fract(dg) - 0.5) * 20.0) * (0.5 + 0.7 * uHigh);
  col += P4 * shock(ar) * 1.6;
  // Cathedral rim-light visibility lift so dark_24 gothic arches read vividly on stage
  col = col * 2.4 + mix(P1, P3, 0.35) * 0.12 * smoothstep(1.15, 0.1, length(q)) * (0.75 + 0.5 * uBass);
`;

// ================================================================
// dark_25: Liquid Mercury Ripples (low)
// Analytical wave heightfield + normal-mapped chrome horizon reflection + beat shockwave
// ================================================================
const DARK_25_HELPERS = `
float mercuryH(vec2 p, float t, float bass, float kick, float phase) {
  float r = length(p);
  float w1 = sin(p.x * 5.2 + p.y * 3.1 - t * 2.2) * 0.045;
  float w2 = cos(p.x * 3.7 - p.y * 6.4 + t * 1.7) * 0.038;
  float w3 = sin(r * 14.0 - phase * 6.2831853 - t * 1.4) * (0.03 + 0.055 * bass + 0.045 * kick);
  float w4 = sin(p.y * 11.0 + sin(p.x * 4.0 + t) * 1.8) * 0.02;
  return w1 + w2 + w3 + w4;
}
`;
const DARK_25_BODY = `
  vec2 q = p;
  float eps = 0.012;
  float h0 = mercuryH(q, t, uBass, K, uBeatPhase);
  float hx = mercuryH(q + vec2(eps, 0.0), t, uBass, K, uBeatPhase);
  float hy = mercuryH(q + vec2(0.0, eps), t, uBass, K, uBeatPhase);
  vec3 n = normalize(vec3((h0 - hx) / eps, (h0 - hy) / eps, 1.0));

  vec3 view = normalize(vec3(q * 0.45, -1.0));
  vec3 refl = reflect(view, n);

  // Dark metallic studio environment reflection
  float band = smoothstep(-0.15, 0.25, refl.y);
  float streak = pow(max(0.5 + 0.5 * sin(refl.x * 7.5 + refl.y * 5.0 + t * 0.4), 0.0), 8.0);
  float fresnel = pow(max(1.0 - max(dot(-view, n), 0.0), 0.0), 3.2);

  vec3 env = mix(P0 * 0.025, P2 * 0.16, band);
  env += mix(P1, P3, 0.45) * streak * (0.45 + 0.65 * uMid);

  // Sharp specular glints from two moving lights
  vec3 l1 = normalize(vec3(cos(t * 0.55) * 0.8, 0.65, 0.55));
  vec3 l2 = normalize(vec3(-sin(t * 0.4) * 0.7, -0.5, 0.6));
  float sp1 = pow(max(dot(refl, l1), 0.0), 42.0);
  float sp2 = pow(max(dot(refl, l2), 0.0), 32.0);

  vec3 col = env * (0.75 + 0.45 * fresnel);
  col += P4 * sp1 * (2.2 + 1.4 * K * S + 0.9 * uBass);
  col += P3 * sp2 * (1.2 + 0.9 * D * S);
  col += P1 * fresnel * (0.3 + 0.55 * uBass);

  // Drop mercury crest shockwave
  col += P4 * shock(length(q)) * 1.7;
`;

// ================================================================
// dark_26: AE 3D Sound Keys Horizon (med)
// Perspective 3D horizon wave field (12 depth ridges, zero raymarching > 16 steps)
// ================================================================
const DARK_26_BODY = `
  vec3 col = P0 * 0.022;
  float hor = 0.24;
  // Distant crimson/void horizon haze
  col += P1 * exp(-abs(p.y - hor) * 8.0) * (0.18 + 0.32 * uBass);

  // 12 perspective 3D Sound Keys wave slices receding toward horizon
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float zNorm = fract(fi / 12.0 - t * (0.28 + 0.14 * E));
    float persp = mix(0.22, 1.15, zNorm * zNorm);
    float baseY = mix(hor, -0.44, zNorm * zNorm);
    float x01 = clamp(p.x / max(persp, 0.18) * 0.55 + 0.5, 0.0, 1.0);
    float symX = abs(x01 - 0.5) * 2.0;
    float spec = aeSpec(symX);
    float pk = aePeak(symX);

    float waveH = (0.015 + 0.22 * spec * (0.7 + 0.5 * K + 0.3 * D)) * persp;
    float pkH = (0.018 + 0.235 * pk * (0.7 + 0.5 * K + 0.3 * D)) * persp;
    float yRidge = baseY + waveH;
    float d = p.y - yRidge;

    float depthFade = smoothstep(0.0, 0.15, zNorm) * smoothstep(1.0, 0.82, zNorm);
    // Dark obsidian silhouette body occluding ridges behind it + glowing neon crest
    float occ = smoothstep(0.005, -0.005, d) * step(p.y, hor + 0.22);
    vec3 ridgeCol = mix(P1, P3, zNorm * 0.7);
    col = mix(col, P0 * 0.012, occ * depthFade * 0.85);
    col += ridgeCol * exp(-abs(d) * 105.0) * depthFade * (1.05 + 0.95 * K * S);
    col += P4 * exp(-abs(p.y - (baseY + pkH)) * 150.0) * depthFade * (0.45 + 0.65 * K * S);
  }
  col += P4 * shock(length(p - vec2(0.0, hor))) * 1.4;
`;

// ================================================================
// dark_27: AE Sub-Bass Canyon (low)
// Symmetric dark monolith bars + razor-sharp sub-bass peak line
// ================================================================
const DARK_27_BODY = `
  vec3 col = P0 * 0.018;
  float x01 = clamp(uv.x, 0.0, 1.0);
  // Center-focused sub-bass energy canyon (edges = sub-bass walls, center = high)
  float canyonX = 1.0 - abs(x01 - 0.5) * 2.0;
  float nBars = 48.0;
  float bCoord = canyonX * nBars;
  float bx = (floor(bCoord) + 0.5) / nBars;
  float fx = abs(fract(bCoord) - 0.5);

  float spec = aeSpec(bx);
  float pk = aePeak(bx);
  float barH = (0.025 + 0.42 * spec) * (0.85 + 0.4 * K + 0.3 * D);
  float pkH = (0.032 + 0.44 * pk) * (0.85 + 0.4 * K + 0.3 * D);

  float dBarX = fx - 0.38;
  float wx = max(fwidth(dBarX), 0.02);
  float barX = 1.0 - smoothstep(-wx, wx, dBarX);

  // Dark obsidian monolith columns rising from bottom & descending from top
  float topY = 0.48 - barH * 0.85;
  float botY = -0.48 + barH;
  float inBot = smoothstep(botY + 0.004, botY - 0.004, p.y) * barX;
  float inTop = smoothstep(topY - 0.004, topY + 0.004, p.y) * barX;

  col = mix(col, P0 * 0.008 + P1 * 0.08 * smoothstep(-0.48, botY, p.y), inBot);
  col = mix(col, P0 * 0.008 + P2 * 0.07 * smoothstep(0.48, topY, p.y), inTop);

  // Razor edge rim + sub-bass peak line across canyon
  float rimBot = exp(-abs(p.y - botY) * 110.0) * barX;
  float rimTop = exp(-abs(p.y - topY) * 110.0) * barX;
  col += mix(P1, P4, 0.4) * (rimBot + rimTop * 0.7) * (1.2 + 1.0 * K * S);

  float smoothPk = aePeak(canyonX);
  float pkLineY = -0.48 + (0.032 + 0.44 * smoothPk) * (0.85 + 0.4 * K + 0.3 * D);
  col += P4 * exp(-abs(p.y - pkLineY) * 140.0) * (0.95 + 0.9 * K * S);
  col += P3 * exp(-abs(p.y - (-0.48 + pkH)) * 120.0) * barX * 0.65;

  // Sub-bass horizon pulse in canyon center + canyon wall illumination lift
  col += P1 * exp(-abs(p.y) * 16.0) * (0.22 + 0.45 * uBass + 0.35 * K * S);
  col = col * 1.85 + mix(P1, P2, 0.45) * 0.08 * (0.65 + 0.45 * uBass);
  col += P4 * shock(length(p)) * 1.5;
`;

export const SHADERS_DARK_EXT: ShaderMeta[] = [
  mk('dark_10', 'Black Hole Lensing', '特異点ブラックホール', 'dark', 'med', DARK_10_HELPERS, DARK_10_BODY),
  mk('dark_11', 'Obsidian Voronoi Monoliths', '黒曜石のモノリス', 'dark', 'low', DARK_11_HELPERS, DARK_11_BODY),
  mk('dark_12', 'Crimson Occult Sigil', '深紅の魔方陣', 'dark', 'low', DARK_12_HELPERS, DARK_12_BODY),
  mk('dark_13', 'Phonk Drift Canyon', '真夜中キャニオン疾走', 'dark', 'med', DARK_13_HELPERS, DARK_13_BODY),
  mk('dark_14', 'Abyssal Trench Sonar', '深海ソナーパルス', 'dark', 'low', '', DARK_14_BODY),
  mk('dark_15', 'Laser Trap Web', '紅蓮レーザー網', 'dark', 'low', '', DARK_15_BODY),
  mk('dark_16', 'Cursed Domain Iris', '呪縛の瞳孔', 'dark', 'med', '', DARK_16_BODY),
  mk('dark_17', 'Shadow Flame Tendrils', '黒炎の触手', 'dark', 'med', '', DARK_17_BODY),
  mk('dark_18', 'Brutalist Corridor', 'ブルータリズム回廊', 'dark', 'high', DARK_18_HELPERS, DARK_18_BODY),
  mk('dark_19', 'Geometric Oni Wireframe', '幾何学鬼ワイヤーフレーム', 'dark', 'med', DARK_19_HELPERS, DARK_19_BODY),
  mk('dark_20', 'Blood Rain Dark Chrome', '黒鋼の血雨', 'dark', 'low', '', DARK_20_BODY),
  mk('dark_21', 'Void Event Horizon', '虚無の地平線', 'dark', 'med', '', DARK_21_BODY),
  mk('dark_22', 'Underground Laser Cage', '地下クラブのレーザー檻', 'dark', 'med', DARK_22_HELPERS, DARK_22_BODY),
  mk('dark_23', 'CRT Static Abyss', 'ブラウン管の深淵', 'dark', 'low', '', DARK_23_BODY),
  mk('dark_24', 'Gothic Shadow Arches', 'ゴシック影の尖塔回廊', 'dark', 'med', DARK_24_HELPERS, DARK_24_BODY),
  mk('dark_25', 'Liquid Mercury Ripples', '水銀リップルの深淵', 'dark', 'low', DARK_25_HELPERS, DARK_25_BODY),
  mk('dark_26', 'AE 3D Sound Keys Horizon', '3D音階地平線', 'dark', 'med', '', DARK_26_BODY),
  mk('dark_27', 'AE Sub-Bass Canyon', '重低音キャニオン', 'dark', 'low', '', DARK_27_BODY),
];

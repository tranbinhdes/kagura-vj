// KAGURA VJ - Action / Hype Extended Shader Pack (action_10..action_26, 17 shaders).
// Output contract: LINEAR HDR via finish(col, uv). Strobe-safe (localized flashes * S/sf()).
// Pure Kick+Bass reactivity via uBeatPulse (K), uBass, uBeatPhase, uEnergy (E), uDropImpulse (D).
import type { ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

// action_10: Dragon Spiral Vortex (med) — logarithmic dual-arm flame vortex with swirling embers & eye core.
const ACT_10_HELPERS = `
vec3 flamePal10(float h) {
  vec3 c = mix(P1, P2, smoothstep(0.15, 0.55, h));
  c = mix(c, P3, smoothstep(0.50, 0.85, h));
  return mix(c, P4, smoothstep(0.85, 1.25, h)) * h * 1.45;
}
`;
const ACT_10_BODY = `
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  float spin = t * (1.6 + 0.9 * E + 0.5 * uBass);
  float lr = log(max(r, 0.015));
  float nField = fbm(vec2(lr * 2.4 - t * 1.8, sin(a * 2.0 + lr * 3.0) * 1.4));
  float arm1 = sin(a * 2.0 - lr * 6.5 - spin + nField * 2.6);
  float arm2 = cos(a * 3.0 + lr * 4.5 - spin * 0.8 + nField * 1.8);
  float ridge = pow(max(0.5 + 0.5 * arm1, 0.0), 4.0) * 0.8 + pow(max(0.5 + 0.5 * arm2, 0.0), 5.0) * 0.45;
  float mask = smoothstep(0.92, 0.12, r) * smoothstep(0.02, 0.14, r);
  float heat = ridge * mask * (0.75 + 0.55 * uBass + 0.5 * K + 0.6 * D);
  vec3 col = P0 * 0.04 + flamePal10(heat);

  // Swirling ember sparks along spiral stream
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float h = hash11(fi * 19.3 + 3.1);
    float prog = fract(h - t * (0.28 + 0.18 * E + 0.1 * h));
    float er = 0.06 + prog * 0.78;
    float ea = prog * 6.8 + fi * 0.7854 + spin * 0.4;
    vec2 ep = vec2(cos(ea), sin(ea)) * er;
    float ed = length(p - ep);
    col += mix(P2, P4, h) * (0.00055 / (ed * ed + 0.00022)) * (1.0 - prog) * (0.7 + 0.9 * K * S);
  }

  // Dragon eye core + localized beat shock
  float eye = length(vec2(p.x * 1.1, p.y * 2.1));
  float coreR = 0.055 + 0.025 * K + 0.03 * D;
  col += P4 * exp(-max(eye - coreR * 0.4, 0.0) * 28.0) * (1.6 + 1.4 * K * S);
  col += P3 * exp(-abs(r - (0.18 + 0.14 * uBass)) * 22.0) * (0.4 + 0.7 * K);
  col += dropGlow(p) + dropBurst(p, vec2(0.0));
`;

// action_11: Dual-Blade Cross Slash (low) — curved twin crescent katana arcs colliding on beat.
const ACT_11_BODY = `
  float r = length(p);
  vec3 col = P0 * 0.06;
  float cyc = beatT() * 0.5;
  float idx = floor(cyc);
  float age = fract(cyc);
  float arcProg = smoothstep(0.0, 0.32, age);
  float fade = exp(-age * 2.1);

  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float side = fi < 0.5 ? 1.0 : -1.0;
    float tilt = (hash21(vec2(idx, fi + 1.0)) - 0.5) * 1.1 + side * 0.62;
    vec2 q = rot(tilt) * p;
    vec2 center = vec2(0.0, side * 0.36);
    vec2 qc = q - center;
    float cr = length(qc);
    float ca = atan(qc.y, qc.x + 1e-5);
    float arcR = 0.48 + 0.06 * uBass + 0.08 * D;
    float sweep = mix(-1.45, 1.45, arcProg) * side;
    float arcSpan = side > 0.0
      ? smoothstep(sweep, sweep - 0.18, ca + 1.5708) * smoothstep(-1.55, -1.2, ca + 1.5708)
      : smoothstep(sweep, sweep + 0.18, ca - 1.5708) * smoothstep(1.55, 1.2, ca - 1.5708);
    float bladeW = (0.005 + 0.016 * (1.0 - abs(ca) * 0.3)) * (1.0 + 0.5 * K);
    float dc = abs(cr - arcR);
    float core = smoothstep(bladeW, 0.0, dc) * arcSpan;
    float trail = exp(-dc * 30.0) * arcSpan;
    col += P4 * core * 3.4 * fade * S;
    col += mix(P1, P3, fi) * trail * (1.1 + 0.9 * K) * fade;
  }

  // Cross impact flare at center
  float crossG = exp(-abs(p.x) * 42.0) * exp(-abs(p.y) * 4.5) + exp(-abs(p.y) * 42.0) * exp(-abs(p.x) * 4.5);
  col += P4 * crossG * (0.45 + 1.5 * K * S + 1.2 * D * S) * fade;
  col += P2 * exp(-r * 6.5) * (0.25 + 0.55 * uBass);
  col += dropGlow(p);
`;

// action_12: Supernova Shockwave (low) — collapsing core & multi-shell plasma eruption with polar jets.
const ACT_12_BODY = `
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  vec2 dir = p / (r + 1e-4);
  vec3 col = P0 * 0.05;

  // Polar relativistic jets
  float jetAngle = abs(sin(a + t * 0.15));
  float jetCone = pow(max(1.0 - jetAngle, 0.0), 10.0) * exp(-r * 1.6);
  float jetNoise = 0.65 + 0.35 * vnoise(vec2(r * 9.0 - t * 7.0, a * 4.0));
  col += mix(P2, P4, 0.55) * jetCone * jetNoise * (0.9 + 1.1 * uBass + 1.0 * K * S);

  // Expanding supernova plasma shells synced to beat phase
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float ph = fract(uBeatPhase + fi * 0.25);
    float shellR = 0.06 + ph * (0.78 + 0.18 * D);
    float w = (vnoise(dir * (4.0 + fi * 2.0) + vec2(t * 0.8, fi * 5.1)) - 0.5) * 0.055;
    float d = abs(r - shellR - w);
    float life = pow(max(1.0 - ph, 0.0), 1.4);
    col += pal(fi * 0.23 + ph * 0.4) * exp(-d * 48.0) * life * (1.2 + 0.9 * K * S);
  }

  //Implosion/explosion core
  float coreR = 0.08 * (1.0 - 0.35 * E) + 0.045 * K + 0.06 * D;
  col += P4 * smoothstep(coreR, coreR * 0.2, r) * (2.6 + 1.4 * K * S);
  col += P3 * exp(-r * 5.0) * (0.45 + 0.65 * uBass);
  col += dropGlow(p);
`;

// action_13: Meteor Barrage Field (med) — diagonal re-entry meteor streaks hitting impact horizon.
const ACT_13_BODY = `
  vec3 col = P0 * 0.06;
  float hy = -0.28;
  float horizonGlow = exp(-abs(p.y - hy) * 14.0) * (0.35 + 0.65 * uBass);
  col += P1 * horizonGlow;

  // Perspective ground grid below horizon
  if (p.y < hy) {
    float gz = 0.35 / max(hy - p.y, 0.02);
    float gx = p.x * gz;
    float grid = smoothstep(0.05, 0.0, abs(fract(gx * 0.9) - 0.5) - 0.45)
               + smoothstep(0.05, 0.0, abs(fract(gz * 0.4 - t * 2.2) - 0.5) - 0.45);
    col += P2 * grid * exp(-gz * 0.18) * 0.45 * (0.6 + 0.7 * uBass);
  }

  // Diagonal meteor barrage across 10 trajectories
  vec2 vel = normalize(vec2(-0.78, -0.62));
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float h1 = hash11(fi * 13.7 + 1.9);
    float h2 = hash11(fi * 31.3 + 7.4);
    float speed = 0.55 + 0.45 * h1 + 0.35 * E;
    float prog = fract(t * speed + h2);
    vec2 impact = vec2((h1 - 0.5) * 1.45, hy + (h2 - 0.5) * 0.14);
    vec2 head = impact - vel * (1.0 - prog) * 1.65;
    vec2 tail = head - vel * (0.24 + 0.18 * uBass + 0.15 * D);
    float d = sdseg(p, tail, head);
    float w = 0.002 + 0.003 * h2;
    col += mix(P2, P4, 0.5 + 0.5 * h1) * (w / (d + w * 0.8)) * (0.45 + 0.65 * K * S) * smoothstep(1.0, 0.88, prog);

    // Impact ring burst near horizon when meteor lands
    float ringAge = fract(prog * 1.0);
    float hitMask = smoothstep(0.75, 0.98, prog);
    vec2 iq = (p - impact) * vec2(1.0, 2.8);
    float ir = length(iq);
    float rr = (prog - 0.75) * 1.25;
    col += P3 * exp(-abs(ir - rr) * 32.0) * hitMask * (1.0 - ringAge * 0.4) * (1.1 + 1.1 * K * S);
  }
  col += dropGlow(p - vec2(0.0, hy));
`;

// action_14: Manga Panel Fracture (low) — dynamic comic panel gutters with kinetic speed-streak fills.
const ACT_14_BODY = `
  vec3 col = P0 * 0.05;
  float bar = floor(beatT() * 0.5);
  float pulse = K * S;
  float split = 0.014 + 0.024 * K + 0.032 * D;

  // Define 3 intersecting tilted panel cut lines per bar
  float a1 = 0.32 + (hash11(bar * 3.1 + 1.0) - 0.5) * 0.45;
  float a2 = -0.88 + (hash11(bar * 5.7 + 2.0) - 0.5) * 0.45;
  float a3 = 1.42 + (hash11(bar * 7.3 + 3.0) - 0.5) * 0.35;

  float d1 = dot(p, vec2(cos(a1), sin(a1))) - 0.08 * sin(t * 0.9);
  float d2 = dot(p, vec2(cos(a2), sin(a2))) + 0.12 * cos(t * 0.7);
  float d3 = dot(p, vec2(cos(a3), sin(a3))) - 0.05;

  float panelId = (d1 > 0.0 ? 1.0 : 0.0) + (d2 > 0.0 ? 2.0 : 0.0) + (d3 > 0.0 ? 4.0 : 0.0);
  float ph = hash11(panelId + bar * 11.0);
  float minEdge = min(abs(d1), min(abs(d2), abs(d3)));

  // Per-panel kinetic directional speed-streaks
  vec2 qp = rot(ph * 3.14159 + t * 0.25) * p;
  float streaks = pow(max(0.5 + 0.5 * sin(qp.y * (42.0 + 18.0 * ph) + t * 14.0 * (ph - 0.45)), 0.0), 6.0);
  float radial = pow(max(0.5 + 0.5 * sin(atan(p.y, p.x + 1e-5) * 18.0 + ph * 6.28 - t * 6.0), 0.0), 8.0);
  float fillPattern = mix(streaks, radial, step(0.55, ph));
  float panelActive = step(0.32, fract(ph + uBeatPhase * 0.5));
  float maskInside = smoothstep(split, split + 0.012, minEdge);

  col += pal(panelId * 0.17 + bar * 0.13) * fillPattern * panelActive * maskInside * (0.45 + 0.85 * uBass + 0.65 * pulse);

  // Crisp glowing panel borders
  float border = exp(-abs(minEdge - split) * 95.0);
  float gutterGlow = smoothstep(split * 1.4, 0.0, minEdge);
  col += P4 * border * (1.8 + 1.5 * pulse + 1.2 * D);
  col += P1 * gutterGlow * (0.18 + 0.35 * uBass);
  col += dropGlow(p);
`;

// action_15: Mecha Thruster Tunnel (high) — 3D raymarched hex afterburner nozzle & Mach-diamond plasma.
const ACT_15_HELPERS = `
float hexPrism15(vec3 p, float r) {
  vec3 q = abs(p);
  return max(q.x * 0.866025 + q.y * 0.5, q.y) - r;
}
`;
const ACT_15_BODY = `
  float fov = 1.15 + 0.22 * K + 0.28 * D;
  vec3 ro = vec3(0.08 * sin(t * 1.1), 0.08 * cos(t * 0.9), t * (4.2 + 2.4 * E));
  vec3 rd = normalize(vec3(p, fov));
  rd.xy *= rot(0.14 * sin(t * 0.7));

  float td = 0.2;
  vec3 col = P0 * 0.03;
  vec3 acc = vec3(0.0);

  for (int i = 0; i < 26; i++) {
    vec3 q = ro + rd * td;
    float pulseR = 0.92 + 0.12 * sin(q.z * 0.8 - t * 5.0) * (0.4 + uBass) + 0.08 * K;
    float wall = -hexPrism15(q, pulseR);
    float ringZ = abs(fract(q.z * 0.35) - 0.5) - 0.04;
    float fin = max(wall - 0.04, ringZ);
    float d = min(wall, fin);

    // Mach shock diamonds suspended along centerline
    float dz = fract(q.z * 0.28) - 0.5;
    float diamondR = max(0.02, 0.18 * (1.0 - abs(dz) * 1.8) * (0.75 + 0.45 * uBass + 0.35 * K));
    float diamond = length(q.xy) - diamondR;

    float fg = exp(-td * 0.22) * smoothstep(0.8, 2.2, td);
    acc += mix(P1, P3, 0.5 + 0.5 * sin(q.z * 0.5)) * smoothstep(0.05, 0.0, max(fin, 0.0)) * 0.08 * fg * (0.7 + 0.7 * K * S);
    acc += P4 * exp(-max(diamond, 0.0) * 34.0) * 0.06 * fg * (0.75 + 0.7 * uBass + 0.55 * D * S);

    if (d < 0.012 || td > 22.0) break;
    td += max(d * 0.85, 0.08);
  }

  col += acc;
  float centerJet = exp(-length(p) * 11.0) * (0.4 + 0.6 * uBass + 0.55 * K * S);
  col += mix(P2, P4, 0.65) * centerJet;
  col += dropGlow(p);
`;

// action_16: Crimson Storm Lattice (low) — hexagonal electric mesh with jagged arc discharges on beat.
const ACT_16_BODY = `
  vec3 col = P0 * 0.05;
  vec2 q = p * (3.2 + 0.6 * uBass);
  q *= rot(0.18 * sin(t * 0.4));

  // Hexagonal tiling coordinates
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(q, s) - s * 0.5;
  vec2 b = mod(q - s * 0.5, s) - s * 0.5;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = q - gv;
  float h = hash21(floor(id * 2.0 + 0.5));

  float hexD = max(abs(gv.x) * 0.866025 + abs(gv.y) * 0.5, abs(gv.y)) - 0.46;
  float zap = (vnoise(q * 6.0 + vec2(t * 9.0, -t * 7.0)) - 0.5) * 0.055 * (0.4 + uBass + K);
  float edge = abs(hexD + zap);

  float cellPulse = pow(max(0.5 + 0.5 * sin(h * 12.0 - uBeatPhase * 6.2831853), 0.0), 4.0);
  float arc = 0.0055 / (edge + 0.0055);
  float radialWave = exp(-abs(length(p) - fract(uBeatPhase) * 1.15) * 18.0);

  col += mix(P1, P3, cellPulse) * arc * (0.45 + 1.15 * cellPulse * K * S + 0.75 * radialWave);
  col += P4 * exp(-edge * 60.0) * (0.4 + 1.2 * K * S * cellPulse);

  // Node discharge sparks
  float nodeD = length(gv);
  col += P4 * (0.0025 / (nodeD * nodeD + 0.0012)) * (0.2 + 0.9 * K * S) * step(0.45, h);
  col += dropGlow(p);
`;

// action_17: Orbital Railgun Charge (med) — twin converging accelerator rails & hyper-collimated beam.
const ACT_17_BODY = `
  vec3 col = P0 * 0.03;
  float ang = 0.16 * sin(t * 0.35);
  vec2 q = rot(ang) * p;
  float x = q.x;
  float y = abs(q.y);

  // Twin tapered electromagnetic rails
  float railOffset = 0.13 + 0.06 * smoothstep(-0.8, 0.8, x);
  float dRail = abs(y - railOffset) - 0.01;
  float railMask = smoothstep(0.92, 0.86, abs(x));
  col += P2 * exp(-max(dRail, 0.0) * 70.0) * railMask * (0.75 + 0.65 * uBass);
  col += P4 * smoothstep(0.007, 0.0, dRail) * railMask * 1.5;

  // Cascading accelerator coils pulling energy toward muzzle (x -> +0.8)
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float cx = -0.75 + fi * 0.19;
    float seq = pow(max(0.5 + 0.5 * sin(fi * 0.85 - t * 8.0 - uBeatPhase * 6.2831853), 0.0), 4.0);
    float dCoil = sdseg(vec2(q.x, y), vec2(cx, 0.03), vec2(cx, railOffset + 0.03));
    col += mix(P1, P4, seq) * exp(-dCoil * 55.0) * (0.4 + 1.2 * seq * (0.5 + K * S));
  }

  // Hyper-collimated central railgun beam firing on kick/drop
  float fire = 0.25 + 1.05 * K + 1.2 * D;
  float beamW = 0.007 + 0.022 * K + 0.032 * D;
  float beamCore = smoothstep(beamW, 0.0, y) * (0.7 + 0.3 * sin(x * 30.0 - t * 24.0));
  float beamHalo = exp(-y * (34.0 - 10.0 * clamp(K + D, 0.0, 1.0)));
  col += P4 * beamCore * 2.8 * fire * S;
  col += P3 * beamHalo * 0.75 * fire;

  // Muzzle shock ring
  float mz = length(vec2((q.x - 0.55) * 2.2, q.y));
  col += P4 * exp(-abs(mz - (0.12 + 0.32 * fract(uBeatPhase))) * 35.0) * (0.5 + 1.0 * K * S);
  col += dropGlow(q - vec2(0.45, 0.0));
`;

// action_18: Boss Phase Overdrive (med) — geometric target sigil + orbiting crest shards & energy aura.
const ACT_18_BODY = `
  vec3 col = P0 * 0.03;
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);

  // Outer rotating geometric lock-on ring
  float outerR = 0.42 + 0.05 * uBass + 0.04 * K;
  float dRing1 = abs(r - outerR);
  float notches = step(0.25, fract(a * 12.0 / 6.2831853 + t * 0.2));
  col += P2 * exp(-dRing1 * 65.0) * (0.5 + 0.9 * notches) * (0.8 + 0.8 * K);

  // Counter-rotating polygon sigil
  vec2 qp = rot(-t * 0.65) * p;
  float pa = atan(qp.y, qp.x + 1e-5);
  float poly = cos(floor(0.5 + pa * 6.0 / 6.2831853) * (6.2831853 / 6.0) - pa) * length(qp);
  float dPoly = abs(poly - (0.27 + 0.04 * K + 0.05 * D));
  col += P3 * exp(-dPoly * 72.0) * (0.9 + 1.1 * K * S);

  // Orbiting diamond crest shards
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float oa = fi * 1.0471975 + t * 0.9 + 0.3 * sin(t * 2.0 + fi);
    float orad = 0.34 + 0.06 * sin(t * 3.0 + fi * 1.7) + 0.05 * uBass;
    vec2 sp = rot(oa) * (p - vec2(cos(oa), sin(oa)) * orad);
    float sd = sdTri(sp, 0.036 + 0.015 * K);
    col += P4 * smoothstep(0.005, -0.003, sd) * (1.5 + 1.0 * K * S);
    col += P1 * exp(-max(sd, 0.0) * 55.0) * 0.7;
  }

  // Boss core aura burst
  float aura = 0.6 + 0.4 * vnoise(vec2(a * 6.0, r * 8.0 - t * 5.0));
  col += P1 * exp(-r * 5.4) * aura * (0.55 + 0.85 * uBass + 0.65 * D);
  col += P4 * exp(-r * 18.0) * (1.1 + 1.3 * K * S);
  col += dropBurst(p, vec2(0.0)) + dropGlow(p);
`;

// action_19: Sonic Boom Mach Cone (low) — nested supersonic condensation cones & wake turbulence.
const ACT_19_BODY = `
  vec3 col = P0 * 0.04;
  float dir = mod(floor(beatT() * 0.25), 2.0) < 0.5 ? 1.0 : -1.0;
  vec2 q = vec2(p.x * dir, p.y);
  float noseX = mix(-0.15, 0.55, 0.5 + 0.5 * sin(t * 1.2 + uBeatPhase * 1.5)) + 0.08 * K;
  vec2 np = q - vec2(noseX, 0.0);

  // Nested Prandtl-Glauert Mach cones behind supersonic nose
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float slope = 0.48 + fi * 0.16 + 0.06 * uBass;
    float shift = fi * 0.15;
    float xBack = np.x + shift;
    float coneD = abs(abs(np.y) + xBack * slope);
    float valid = step(xBack, 0.04);
    float fade = exp(min(xBack, 0.0) * 1.1) * valid;
    col += pal(fi * 0.24 + 0.1) * (exp(-coneD * 38.0) * 1.2 + 0.007 / (coneD + 0.007)) * fade * (0.75 + 0.9 * K * S + 0.55 * D);
  }

  // Supersonic condensation rings & shock disc at nose
  float disc = length(vec2(np.x * 3.0, np.y));
  col += P4 * exp(-disc * 14.0) * (1.4 + 1.2 * K * S);
  float condRing = exp(-abs(length(vec2(np.x * 2.4, np.y)) - (0.14 + 0.06 * uBass)) * 32.0);
  col += P3 * condRing * (0.8 + 0.9 * K * S);
  float wake = exp(-abs(np.y) * 18.0) * step(np.x, 0.0) * exp(np.x * 1.3);
  float turb = 0.55 + 0.45 * sin(np.x * 32.0 - t * 22.0);
  col += P2 * wake * turb * (0.9 + 0.8 * uBass);
  col += dropGlow(np);
`;

// action_20: Prism Shatter Burst (med) — Voronoi glass shards flying outward with RGB dispersion.
const ACT_20_BODY = `
  vec3 col = P0 * 0.05;
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  float burst = fract(beatT() * 0.5);
  vec2 dir = p / (r + 1e-4);
  vec2 q = (p - dir * burst * 0.22 * (0.6 + K + D)) * 3.8;
  vec2 ig = floor(q);
  vec2 fg = fract(q);

  float md = 8.0;
  float md2 = 8.0;
  vec2 bestId = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pt = hash22(ig + o);
      pt = 0.5 + 0.38 * sin(t * 1.4 + 6.2831 * pt);
      vec2 rr = o + pt - fg;
      float dd = dot(rr, rr);
      if (dd < md) {
        md2 = md;
        md = dd;
        bestId = ig + o;
      } else if (dd < md2) {
        md2 = dd;
      }
    }
  }

  float edge = sqrt(md2) - sqrt(md);
  float ch = hash21(bestId);
  float facetMask = smoothstep(0.95, 0.15, r) * step(0.35, ch + 0.4 * K);

  // Chromatic spectral shard fill + sharp specular edge
  vec3 disp = vec3(
    0.5 + 0.5 * sin(ch * 12.0 + r * 6.0),
    0.5 + 0.5 * sin(ch * 12.0 + r * 6.0 + 2.09),
    0.5 + 0.5 * sin(ch * 12.0 + r * 6.0 + 4.18)
  );
  vec3 shardCol = mix(pal(ch), disp * P3, 0.45);
  col += shardCol * (1.0 - smoothstep(0.0, 0.18, edge)) * facetMask * (0.45 + 0.85 * uBass);
  col += P4 * smoothstep(0.045, 0.0, edge) * smoothstep(1.05, 0.15, r) * (1.4 + 1.3 * K * S + 1.0 * D * S);
  col += P2 * exp(-r * 6.0) * (0.35 + 0.6 * uBass);
  col += dropGlow(p);
`;

// action_21: Blazing Phoenix Wings (med) — mirrored feathered energy wings & solar crest core.
const ACT_21_BODY = `
  vec3 col = P0 * 0.03;
  vec2 q = vec2(abs(p.x), p.y + 0.05);
  float flap = sin(t * 3.6 + uBeatPhase * 6.2831853) * (0.12 + 0.14 * K + 0.18 * uBass);

  // 7 sweeping wing feathers per side
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float ang = 0.22 + fi * 0.17 + flap * (0.5 + fi * 0.08);
    float len = 0.68 - fi * 0.045 + 0.08 * uBass + 0.1 * D;
    vec2 tip = vec2(cos(ang), sin(ang)) * len + vec2(0.04, 0.02 * sin(q.x * 8.0 - t * 5.0));
    float d = sdseg(q, vec2(0.03, -0.02 + fi * 0.015), tip);
    float glow = exp(-d * 48.0) + 0.0028 / (d + 0.0028);
    col += mix(P1, mix(P2, P3, fi / 6.0), 0.55) * glow * (0.45 + 0.55 * K * S);
    col += P4 * smoothstep(0.007, 0.0, d) * 0.9;
  }

  // Phoenix tail plume + central crest
  float tailD = abs(q.x) + max(0.0, q.y + 0.05) * 1.4;
  float plume = exp(-tailD * 12.0) * smoothstep(0.1, -0.45, p.y);
  col += P2 * plume * (0.65 + 0.75 * uBass);

  float coreR = length(p - vec2(0.0, -0.02));
  col += P4 * exp(-coreR * 16.0) * (1.4 + 1.3 * K * S + 1.1 * D);
  col += dropGlow(p);
`;

// action_22: Hyperdrive Star Warp (low) — cylindrical radial star streaks accelerating with Energy/Bass.
const ACT_22_BODY = `
  vec3 col = P0 * 0.04;
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);
  float speed = 1.4 + 2.2 * E + 1.2 * uBass + 1.8 * D;

  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sectors = 28.0 + fi * 18.0;
    float secId = floor(a * sectors / 6.2831853);
    float secF = abs(fract(a * sectors / 6.2831853) - 0.5);
    float h = hash21(vec2(secId, fi * 7.1 + 2.3));
    float z = fract(0.28 / max(r, 0.04) - t * speed * (0.5 + 0.5 * h) + h * 9.0);
    float streak = smoothstep(0.24, 0.02, secF) * smoothstep(0.0, 0.15, z) * smoothstep(0.95, 0.25, z);
    float radialFade = smoothstep(0.04, 0.22, r);
    col += pal(h + fi * 0.28) * streak * radialFade * (0.75 + 0.9 * K * S + 0.8 * uBass) * step(0.35, h);
  }

  // Central warp singularity glow
  col += P3 * exp(-r * 8.5) * (0.5 + 0.85 * uBass);
  col += P4 * exp(-r * 22.0) * (1.2 + 1.3 * K * S + 1.4 * D * S);
  col += dropGlow(p);
`;

// action_23: Magma Fissure Quake (med) — perspective tectonic basalt plates cracking over molten magma.
const ACT_23_BODY = `
  vec3 col = P0 * 0.05;
  float shakeY = sin(t * 28.0) * 0.014 * (K + 0.5 * D);
  vec2 qp = p + vec2(0.0, shakeY);

  // Horizon sky glow + ground plane raycast
  float hy = 0.08;
  col += P1 * exp(-abs(qp.y - hy) * 10.0) * (0.35 + 0.65 * uBass);

  if (qp.y < hy) {
    float depth = 0.45 / max(hy - qp.y, 0.02);
    vec2 gp = vec2(qp.x * depth, depth + t * 1.4);
    float n = fbm(gp * 1.15);
    float ridge = abs(n - 0.5);
    float fissure = smoothstep(0.085 + 0.03 * uBass + 0.04 * D, 0.008, ridge);
    float molten = exp(-ridge * 24.0) * (0.9 + 1.2 * K * S + 1.0 * uBass);
    float fog = exp(-depth * 0.12);
    vec3 ground = P0 * 0.04 + mix(P1, P2, fissure) * fissure * 1.6 + P4 * molten;
    col = mix(col, ground * fog, smoothstep(hy, hy - 0.04, qp.y));
  } else {
    // Rising volcanic ash/ember glow above horizon
    float ash = vnoise(vec2(qp.x * 5.0, qp.y * 4.0 - t * 2.2));
    col += P2 * pow(max(ash, 0.0), 3.0) * exp(-(qp.y - hy) * 4.5) * (0.5 + 0.8 * uBass);
  }
  col += dropGlow(p - vec2(0.0, hy));
`;

// action_24: Bullet-Time Tracer Rings (low) — helical ballistic tracers & concentric time-dilation ripples.
const ACT_24_BODY = `
  vec3 col = P0 * 0.03;
  float r = length(p);

  // Time-dilation concentric ripple rings
  float ripple = sin(r * 26.0 - uBeatPhase * 6.2831853);
  col += P1 * pow(max(ripple, 0.0), 8.0) * exp(-r * 3.4) * (0.35 + 0.6 * uBass);

  // 6 spiraling ballistic tracer arcs
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float baseA = fi * 1.0471975 + t * 0.55;
    float spiralR = 0.1 + 0.52 * fract(t * 0.45 + fi * 0.1667);
    vec2 head = vec2(cos(baseA + spiralR * 3.0), sin(baseA + spiralR * 3.0)) * spiralR;
    vec2 tail = vec2(cos(baseA + spiralR * 3.0 - 0.45), sin(baseA + spiralR * 3.0 - 0.45)) * max(spiralR - 0.16, 0.02);
    float d = sdseg(p, tail, head);
    col += mix(P2, P4, fract(fi * 0.31)) * exp(-d * 65.0) * (0.85 + 1.1 * K * S);
    float tipD = length(p - head);
    col += P4 * exp(-tipD * 42.0) * (1.5 + 1.4 * K * S);
  }

  // Central crosshair & beat ring
  float cross = min(abs(p.x), abs(p.y));
  col += P3 * exp(-cross * 95.0) * exp(-r * 5.0) * (0.45 + 0.75 * K);
  col += beatRing(p, vec2(0.0), 0.16) * 0.65;
  col += dropGlow(p);
`;

// action_25: Cyclone Wind Blades (low) — counter-rotating kamaitachi vacuum scythe arcs.
const ACT_25_BODY = `
  vec3 col = P0 * 0.05;
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);

  // 3 counter-rotating vortex bands with crescent wind scythes
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float bandR = 0.18 + fi * 0.18 + 0.04 * sin(t * 2.5 + fi) + 0.04 * uBass;
    float spin = a * dir + t * (2.2 + fi * 0.7) + fi * 2.1;
    float arc = pow(max(0.5 + 0.5 * cos(spin * 2.0), 0.0), 4.0);
    float d = abs(r - bandR - 0.04 * sin(spin * 2.0));
    float blade = (0.005 / (d + 0.0045)) * arc;
    col += pal(fi * 0.28 + 0.15) * blade * (0.7 + 1.0 * K * S + 0.6 * uBass);
    col += P4 * exp(-d * 55.0) * arc * (0.8 + 1.1 * K * S);
  }

  // Outer slipstream vortex swirl
  float swirl = pow(max(0.5 + 0.5 * sin(a * 8.0 + r * 14.0 - t * 6.0), 0.0), 5.0);
  col += P2 * swirl * smoothstep(0.15, 0.55, r) * smoothstep(0.95, 0.4, r) * (0.3 + 0.6 * uBass);
  col += P4 * exp(-r * 14.0) * (0.7 + 0.9 * K * S);
  col += dropGlow(p);
`;

// action_26: Reactor Core Meltdown (med) — turbine containment rings & critical plasma core vents.
const ACT_26_BODY = `
  vec3 col = P0 * 0.03;
  float r = length(p);
  float a = atan(p.y, p.x + 1e-5);

  // Unstable pulsing plasma core
  float coreWob = 0.022 * sin(a * 6.0 + t * 8.0) * (0.4 + uBass + K);
  float coreR = 0.13 + 0.035 * K + 0.04 * uBass + 0.05 * D + coreWob;
  col += P4 * smoothstep(coreR, coreR * 0.25, r) * (2.2 + 1.4 * K * S);
  col += P2 * exp(-abs(r - coreR) * 32.0) * (1.1 + 1.0 * K * S);

  // 8 radial plasma exhaust vents between turbine blades
  float ventSec = 6.2831853 / 8.0;
  float va = abs(fract((a + t * 0.45) / ventSec) - 0.5) * ventSec;
  float ventMask = smoothstep(0.14, 0.03, va) * smoothstep(0.17, 0.26, r);
  float jetWave = 0.6 + 0.4 * sin(r * 28.0 - t * 18.0);
  col += mix(P1, P3, jetWave) * ventMask * exp(-r * 3.1) * (0.5 + 0.95 * uBass + 1.0 * D * S);

  // Concentric magnetic containment turbine rings
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rr = 0.25 + fi * 0.12 + 0.02 * K;
    float spin = a + t * (0.8 + fi * 0.35) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
    float segMask = step(0.28, fract(spin * (4.0 + fi) / 6.2831853));
    float dr = abs(r - rr);
    col += mix(P2, P4, fi * 0.25) * exp(-dr * 72.0) * segMask * (0.75 + 0.9 * K * S);
  }
  col += dropBurst(p, vec2(0.0)) * 0.6 + dropGlow(p);
`;

// action_27: AE Linear Laser Equalizer (low) — sharp linear laser bars + peak trail caps.
const ACT_27_BODY = `
  vec3 col = P0 * 0.03;
  // Perspective speedline grid above/below baseline
  float x01 = clamp((uv.x - 0.04) / 0.92, 0.0, 1.0);
  float inSpan = step(0.04, uv.x) * step(uv.x, 0.96);
  float nBars = 64.0;
  float bCoord = x01 * nBars;
  float bx = (floor(bCoord) + 0.5) / nBars;
  float fx = abs(fract(bCoord) - 0.5);

  float spec = aeSpec(bx);
  float pk = aePeak(bx);
  float barH = (0.02 + 0.42 * spec) * (0.8 + 0.42 * K + 0.3 * D);
  float pkH = (0.026 + 0.44 * pk) * (0.8 + 0.42 * K + 0.3 * D);

  // Diagonal katana-sharp laser shear
  float shearX = clamp((uv.x + p.y * 0.14 - 0.04) / 0.92, 0.0, 1.0);
  float sCoord = shearX * nBars;
  float sbx = (floor(sCoord) + 0.5) / nBars;
  float sfx = abs(fract(sCoord) - 0.5);
  float sSpec = aeSpec(sbx);
  float sPk = aePeak(sbx);
  float sBarH = (0.02 + 0.42 * sSpec) * (0.8 + 0.42 * K + 0.3 * D);
  float sPkH = (0.026 + 0.44 * sPk) * (0.8 + 0.42 * K + 0.3 * D);

  float ay = abs(p.y);
  float dBarX = sfx - 0.28;
  float wx = max(fwidth(dBarX), 0.02);
  float barX = (1.0 - smoothstep(-wx, wx, dBarX)) * step(0.04, shearX * 0.92 + 0.04) * step(shearX * 0.92 + 0.04, 0.96);

  float inBar = smoothstep(sBarH + 0.004, sBarH - 0.004, ay) * barX;
  float laserCore = smoothstep(0.10, 0.01, sfx) * smoothstep(sBarH, 0.0, ay);
  vec3 lCol = mix(P1, P3, clamp(ay / max(sBarH, 0.01), 0.0, 1.0));
  col += lCol * inBar * (1.1 + 0.95 * K * S);
  col += P4 * laserCore * (0.75 + 0.8 * sSpec);

  // Peak trail cap + hot halo
  float dCap = abs(ay - sPkH) - 0.0055;
  col += P4 * smoothstep(0.003, -0.002, dCap) * barX * (1.6 + 1.0 * K * S);
  col += P2 * exp(-max(abs(ay - sBarH), 0.0) * 45.0) * barX * 0.45;

  // High-voltage center rail
  col += P4 * exp(-abs(p.y) * 150.0) * inSpan * (0.8 + 0.9 * K * S);
  col += dropGlow(p) * 0.8;
`;

// action_28: AE Kinetic Wave Matrix (med) — multi-row kinetic bar/dot matrix driven by aeSpec.
const ACT_28_BODY = `
  vec3 col = P0 * 0.03;
  float x01 = clamp((uv.x - 0.06) / 0.88, 0.0, 1.0);
  float y01 = clamp((uv.y - 0.14) / 0.72, 0.0, 1.0);
  float inFrame = step(0.06, uv.x) * step(uv.x, 0.94) * step(0.14, uv.y) * step(uv.y, 0.86);

  float cols = 32.0;
  float rows = 16.0;
  vec2 gc = vec2(x01 * cols, y01 * rows);
  vec2 cid = floor(gc);
  vec2 f = fract(gc) - 0.5;

  float bx = (cid.x + 0.5) / cols;
  float rowNorm = (cid.y + 0.5) / rows;
  float spec = aeSpec(bx);
  float pk = aePeak(bx);

  float level = clamp(spec * (0.85 + 0.45 * K + 0.35 * D), 0.0, 1.0);
  float pkLevel = clamp(pk * (0.85 + 0.45 * K + 0.35 * D), 0.0, 1.0);

  // Symmetric center-out or bottom-up row activation
  float distFromCenter = abs(rowNorm - 0.5) * 2.0;
  float lit = step(distFromCenter, level);
  float isPeakCell = step(abs(distFromCenter - pkLevel), 1.1 / rows);

  // Rounded LED matrix cell SDF with fwidth AA
  float dCell = sdb(f, vec2(0.32, 0.28)) - 0.06;
  float cellMask = aaFill(dCell) * inFrame;
  float cellGlow = exp(-max(dCell, 0.0) * 14.0) * inFrame;

  vec3 cellCol = mix(P1, mix(P2, P3, distFromCenter), bx * 0.35 + distFromCenter * 0.65);
  col += cellCol * cellMask * lit * (1.2 + 0.9 * K * S);
  col += cellCol * cellGlow * lit * 0.28;
  col += P4 * cellMask * isPeakCell * (1.6 + 1.1 * K * S);
  col += P2 * cellMask * (1.0 - lit) * (1.0 - isPeakCell) * 0.04;

  // Kinetic center scanline pulse
  col += P4 * exp(-abs(p.y) * 120.0) * (0.45 + 0.75 * K * S);
  col += dropGlow(p) * 0.75;
`;

export const SHADERS_ACTION_EXT: ShaderMeta[] = [
  mk('action_10', 'Dragon Spiral Vortex', '龍炎の渦', 'action', 'med', ACT_10_HELPERS, ACT_10_BODY),
  mk('action_11', 'Dual-Blade Cross Slash', '双剣クロス斬撃', 'action', 'low', '', ACT_11_BODY),
  mk('action_12', 'Supernova Shockwave', '超新星衝撃波', 'action', 'low', '', ACT_12_BODY),
  mk('action_13', 'Meteor Barrage Field', '流星群爆撃', 'action', 'med', '', ACT_13_BODY),
  mk('action_14', 'Manga Panel Fracture', '漫画コマ砕け', 'action', 'low', '', ACT_14_BODY),
  mk('action_15', 'Mecha Thruster Tunnel', '機甲バーニア', 'action', 'high', ACT_15_HELPERS, ACT_15_BODY),
  mk('action_16', 'Crimson Storm Lattice', '紅蓮電網', 'action', 'low', '', ACT_16_BODY),
  mk('action_17', 'Orbital Railgun Charge', '軌道レールガン', 'action', 'med', '', ACT_17_BODY),
  mk('action_18', 'Boss Phase Overdrive', '覚醒オーラ', 'action', 'med', '', ACT_18_BODY),
  mk('action_19', 'Sonic Boom Mach Cone', '音速マッハコーン', 'action', 'low', '', ACT_19_BODY),
  mk('action_20', 'Prism Shatter Burst', '砕け散るプリズム', 'action', 'med', '', ACT_20_BODY),
  mk('action_21', 'Blazing Phoenix Wings', '不死鳥の翼', 'action', 'med', '', ACT_21_BODY),
  mk('action_22', 'Hyperdrive Star Warp', '超光速ワープ', 'action', 'low', '', ACT_22_BODY),
  mk('action_23', 'Magma Fissure Quake', '地殻マグマ亀裂', 'action', 'med', '', ACT_23_BODY),
  mk('action_24', 'Bullet-Time Tracer Rings', 'バレットタイム弾道', 'action', 'low', '', ACT_24_BODY),
  mk('action_25', 'Cyclone Wind Blades', '烈風鎌鼬', 'action', 'low', '', ACT_25_BODY),
  mk('action_26', 'Reactor Core Meltdown', '炉心臨界パルス', 'action', 'med', '', ACT_26_BODY),
  mk('action_27', 'AE Linear Laser Equalizer', '線形レーザーEQ', 'action', 'low', '', ACT_27_BODY),
  mk('action_28', 'AE Kinetic Wave Matrix', '動体波形マトリクス', 'action', 'med', '', ACT_28_BODY),
];

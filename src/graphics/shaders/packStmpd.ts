// KAGURA VJ - STMPD RCRDS Inspired Mainstage Shader Pack (72 GLSL ES 3.00 shaders: 12 architectural archetypes x 6 moods).
// Aesthetic: Martin Garrix / STMPD RCRDS YouTube & Tomorrowland LED stage identity —
// Swiss Brutalist minimalism, deep obsidian blacks, crisp +/x monolith geometry, liquid chrome,
// volumetric stadium lasers, optical Moire, topographic contours, anamorphic flares, and dot-matrix LED walls.
// Output contract: LINEAR HDR via finish(col, uv). Strobe-safe (* S / sf()). 60 FPS iGPU-friendly (low/med cost).
import type { GpuCost, MoodId, ShaderMeta } from '../../shared/types';
import { mk } from './prelude';

interface StmpdMoodProfile {
  mood: MoodId;
  prefix: string;
  speedMul: number;
  rotBias: number;
  density: number;
  contrast: number;
  glowGain: number;
  tagEn: string;
  tagJp: string;
}

const MOOD_PROFILES: readonly StmpdMoodProfile[] = [
  { mood: 'zen', prefix: 'stmpd_zen', speedMul: 0.58, rotBias: 0.12, density: 0.85, contrast: 0.92, glowGain: 0.85, tagEn: 'Minimal', tagJp: '静寂' },
  { mood: 'cyberpunk', prefix: 'stmpd_cyber', speedMul: 1.05, rotBias: 0.42, density: 1.15, contrast: 1.15, glowGain: 1.10, tagEn: 'Cyber', tagJp: '電脳' },
  { mood: 'action', prefix: 'stmpd_act', speedMul: 1.28, rotBias: 0.78, density: 1.25, contrast: 1.25, glowGain: 1.22, tagEn: 'Mainstage', tagJp: '衝撃' },
  { mood: 'euphoric', prefix: 'stmpd_euph', speedMul: 0.92, rotBias: 0.25, density: 1.00, contrast: 1.05, glowGain: 1.18, tagEn: 'Anthem', tagJp: '昇華' },
  { mood: 'dark', prefix: 'stmpd_dark', speedMul: 0.88, rotBias: 0.62, density: 1.10, contrast: 1.32, glowGain: 0.95, tagEn: 'Obsidian', tagJp: '深淵' },
  { mood: 'retro', prefix: 'stmpd_retro', speedMul: 0.82, rotBias: 0.35, density: 0.95, contrast: 1.08, glowGain: 1.05, tagEn: 'Analog', tagJp: '懐古' },
];

const f = (n: number): string => n.toFixed(3);

interface ArchetypeDef {
  idx: string;
  name: string;
  jp: string;
  cost: GpuCost;
  helpers?: string;
  buildBody: (m: StmpdMoodProfile) => string;
}

const ARCHETYPES: readonly ArchetypeDef[] = [
  // 01: Iconic STMPD / Garrix + & x Monolith
  {
    idx: '01',
    name: 'STMPD Plus Monolith',
    jp: 'スタンプ十字',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.45 * m.speedMul)};
  float beatRot = ${f(m.rotBias)} * 0.7854 + smoothstep(0.0, 0.35, fract(uBeatPhase)) * 0.08 * K;
  vec2 q = rot(beatRot + sin(sp * 0.6) * 0.14) * p;
  float armL = (0.34 + 0.05 * uBass + 0.06 * K) * ${f(0.92 + 0.08 * m.density)};
  float armW = 0.062 + 0.014 * uBass;
  float dPlus = min(sdBox(q, vec2(armL, armW)), sdBox(q, vec2(armW, armL)));
  float dOuter = abs(dPlus - (0.045 + 0.03 * K)) - 0.0045;

  // Repeating echoing monolith rings
  vec2 q2 = rot(-beatRot * 0.5) * p;
  float r = length(p);
  float wave = fract(r * ${f(3.2 * m.density)} - sp * 1.1);
  float ring = exp(-abs(wave - 0.5) * 26.0) * smoothstep(0.95, 0.15, r);

  // Subtle architectural grid backdrop
  vec2 g = abs(fract(q2 * ${f(6.0 * m.density)} - 0.5) - 0.5);
  float grid = smoothstep(0.022, 0.004, min(g.x, g.y)) * 0.16;

  vec3 col = P0 * 0.03 + P1 * grid * (0.45 + 0.55 * E);
  col += mix(P1, P2, 0.5 + 0.5 * sin(sp)) * ring * (0.32 + 0.55 * uBass);
  // Obsidian dark-glass monolith core keeps DJ text razor-readable while neon & chrome rims punch hard!
  float fillMask = smoothstep(0.008, -0.008, dPlus);
  float innerBevel = smoothstep(-0.028, -0.004, dPlus) * fillMask;
  float rim = exp(-abs(dPlus) * 62.0);
  float echoRim = exp(-abs(dOuter) * 58.0);
  col = mix(col, P0 * 0.14 + P1 * 0.22 * (0.5 + 0.5 * K), fillMask * 0.92);
  col += P2 * innerBevel * (0.55 + 0.55 * K) * ${f(m.glowGain)};
  col += P4 * rim * (0.95 + 0.85 * K * S) * ${f(m.glowGain)};
  col += P2 * echoRim * (0.85 + 0.90 * K) * ${f(m.glowGain)};
  col += dropGlow(p) * 0.55;
`,
  },

  // 02: Swiss Brutalist Perspective LED Grid
  {
    idx: '02',
    name: 'STMPD Brutalist Grid',
    jp: '建築グリッド',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.95 * m.speedMul)};
  vec2 q = p;
  q.y += 0.06 * sin(sp * 0.5);
  float plane = abs(q.y) + 0.11;
  float z = 0.52 / plane;
  vec2 gp = vec2(q.x * z, z - sp * 1.65);
  vec2 cell = floor(gp * ${f(1.8 * m.density)});
  vec2 gv = fract(gp * ${f(1.8 * m.density)}) - 0.5;
  float line = smoothstep(0.045, 0.008, min(abs(gv.x - 0.5), abs(gv.y - 0.5)))
             + smoothstep(0.045, 0.008, min(abs(gv.x + 0.5), abs(gv.y + 0.5)));
  float spec = texture(uAudioTex, vec2(clamp(abs(q.x) * 0.7, 0.02, 0.98), 0.25)).r;
  float h = hash21(cell + floor(bi * 0.5) * 0.17);
  float tileLit = step(0.76 - 0.22 * K - 0.15 * spec, h) * smoothstep(0.42, 0.32, max(abs(gv.x), abs(gv.y)));
  float fog = exp(-z * 0.24) * smoothstep(0.02, 0.14, abs(q.y));
  float horizon = exp(-abs(q.y) * 28.0) * (0.9 + 1.1 * K * S);

  vec3 col = P0 * 0.025;
  col += mix(P1, P2, clamp(z * 0.18, 0.0, 1.0)) * line * fog * (0.55 + 0.65 * uBass) * ${f(m.glowGain)};
  col += mix(P2, P4, 0.6) * tileLit * fog * (0.55 + 0.85 * K * S);
  col += P4 * horizon * ${f(m.glowGain)};
  col += dropGlow(p) * 0.55;
`,
  },

  // 03: Liquid Chrome Stage Sphere (Rebuilt: Cinema 4D / Octane 3-point studio lighting + smooth metallic Fresnel)
  {
    idx: '03',
    name: 'STMPD Liquid Chrome',
    jp: '液体クローム',
    cost: 'med',
    buildBody: (m) => `
  float sp = t * ${f(0.75 * m.speedMul)};
  float rad = 0.34 + 0.042 * uBass + 0.035 * K;
  float r = length(p);
  float ang = atan(p.y, p.x + 1e-5);
  float disp = sin(ang * ${f(4.0 + Math.round(m.density * 2.0))} + sp * 2.1) * 0.020 * (0.4 + uBass)
             + cos(ang * 3.0 - sp * 1.6) * 0.015 * (0.3 + K);
  float dr = r - (rad + disp);

  vec3 col = P0 * 0.03;
  // Architectural stage spotlight beams + concentric dark halo behind orb
  float beam = pow(max(0.0, cos(ang * 2.0 + sp * 0.55 + ${f(m.rotBias)})), 8.0);
  col += mix(P1, P2, 0.45) * beam * exp(-r * 1.35) * (0.42 + 0.55 * uBass);
  col += P2 * exp(-abs(r - (rad + 0.12 + 0.04 * K)) * 32.0) * (0.35 + 0.45 * K);

  if (dr < 0.02) {
    vec2 spUv = p / max(rad + disp, 0.05);
    float z = sqrt(max(0.0, 1.0 - dot(spUv, spUv)));
    vec3 n = normalize(vec3(spUv, z));
    float ripple = fbm(n.xy * ${f(2.6 * m.density)} + vec2(sp * 0.45, -sp * 0.35));
    n = normalize(n + vec3(ripple - 0.5, cos(ripple * 4.5) * 0.14, 0.0) * (0.24 + 0.18 * K));
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 refl = reflect(-viewDir, n);
    // Smooth studio horizon reflection (dark obsidian core + sleek cyan/chrome horizon bands, zero harsh cow-spots!)
    float horBand = exp(-abs(refl.y - 0.15 * sin(sp + refl.x * 2.2)) * 4.2);
    float subBand = 0.5 + 0.5 * sin(refl.y * 3.2 - refl.x * 2.4 + sp * 0.8);
    vec3 lKey = normalize(vec3(cos(sp * 0.8) * 0.75, 0.65, 0.72));
    vec3 lRim = normalize(vec3(-cos(sp * 0.8) * 0.8, -0.55, 0.45));
    float specKey = pow(max(dot(n, normalize(lKey + viewDir)), 0.0), 36.0);
    float specRim = pow(max(dot(n, normalize(lRim + viewDir)), 0.0), 22.0);
    float fres = pow(1.0 - max(n.z, 0.0), 2.8);
    vec3 chrome = P0 * 0.18
      + mix(P1, P2, subBand) * (0.22 + 0.52 * horBand)
      + P2 * fres * (0.95 + 0.55 * uBass)
      + P4 * specKey * (0.95 + 0.65 * K * S)
      + P1 * specRim * (0.75 + 0.45 * K);
    float mask = smoothstep(0.012, -0.008, dr);
    col = mix(col, chrome * ${f(m.glowGain)}, mask);
  }
  col += mix(P2, P4, 0.65) * exp(-abs(dr) * 62.0) * (0.72 + 0.82 * K * S);
  col += dropGlow(p) * 0.45;
`,
  },

  // 04: Volumetric Mainstage Laser Array
  {
    idx: '04',
    name: 'STMPD Laser Array',
    jp: 'レーザー配列',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.85 * m.speedMul)};
  vec3 col = P0 * 0.02;
  // Subtle stage smoke density
  float haze = 0.55 + 0.45 * fbm(p * 2.2 + vec2(sp * 0.2, -sp * 0.15));
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float side = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;
    float slot = floor(fi * 0.5) - 1.5;
    vec2 orig = vec2(side * 0.58, 0.56);
    float sweep = sin(sp * (0.9 + 0.15 * fi) + slot * 0.65 + ${f(m.rotBias)}) * (0.42 + 0.18 * uBass);
    float ang = -1.5708 - side * 0.34 + slot * 0.16 + sweep;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 rel = p - orig;
    float along = dot(rel, dir);
    float perp = abs(dot(rel, vec2(-dir.y, dir.x)));
    if (along > 0.0) {
      float core = exp(-perp * (95.0 - 25.0 * K)) * exp(-along * 0.55);
      float cone = exp(-perp * 14.0) * exp(-along * 0.85) * haze * 0.24;
      vec3 lc = mod(fi, 3.0) < 1.0 ? P4 : (mod(fi, 3.0) < 2.0 ? P2 : P1);
      col += lc * (core * (0.95 + 1.15 * K * S) + cone * (0.45 + 0.65 * uBass)) * ${f(m.glowGain)};
    }
  }
  // Floor reflection glow
  float floorRef = exp(-abs(p.y + 0.42) * 18.0) * (0.35 + 0.65 * uBass);
  col += mix(P1, P2, 0.5) * floorRef;
  col += dropGlow(p) * 0.6;
`,
  },

  // 05: Swiss Optical Moire Interference
  {
    idx: '05',
    name: 'STMPD Optical Moire',
    jp: '光学モアレ',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.55 * m.speedMul)};
  vec2 c1 = vec2(sin(sp * 0.8) * 0.22, cos(sp * 0.6) * 0.14);
  vec2 c2 = -c1;
  float freq = ${f(38.0 * m.density)} + 6.0 * uBass;
  float w1 = sin(length(p - c1) * freq - sp * 4.0);
  float w2 = sin(length(p - c2) * freq - sp * 3.4);
  float moire = 0.5 + 0.5 * (w1 * w2);
  float sharp = smoothstep(0.62 - 0.14 * K, 0.94, moire);
  float vig = smoothstep(1.1, 0.15, length(p));
  vec3 col = P0 * 0.02;
  col += mix(P1, P2, 0.5 + 0.5 * w1) * sharp * vig * (0.75 + 0.85 * uBass) * ${f(m.glowGain)};
  col += P4 * pow(sharp, 3.0) * vig * (0.45 + 0.85 * K * S);
  col += dropGlow(p) * 0.5;
`,
  },

  // 06: Kinetic Horizon 64-Band FFT Equalizer
  {
    idx: '06',
    name: 'STMPD Horizon Bars',
    jp: '地平線波形',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.65 * m.speedMul)};
  float symX = abs(p.x);
  float cols = ${f(22.0 * m.density)};
  float colId = floor(symX * cols);
  float colFx = fract(symX * cols);
  float bin = clamp(colId / cols, 0.02, 0.96);
  float amp = texture(uAudioTex, vec2(bin, 0.25)).r;
  float peak = texture(uAudioTex, vec2(bin, 0.75)).r;
  float barH = 0.04 + amp * (0.34 + 0.16 * uBass) + 0.04 * K;
  float gap = smoothstep(0.08, 0.16, colFx) * smoothstep(0.92, 0.84, colFx);
  float inBar = smoothstep(barH, barH - 0.015, abs(p.y)) * gap;
  float peakDot = exp(-abs(abs(p.y) - (0.055 + peak * 0.38)) * 75.0) * gap;
  float horizon = exp(-abs(p.y) * 55.0) * (0.85 + 1.0 * K * S);
  float reflFade = p.y < 0.0 ? 0.42 : 1.0;

  vec3 col = P0 * 0.025;
  vec3 barCol = mix(P1, P2, clamp(abs(p.y) / max(barH, 0.05), 0.0, 1.0));
  col += barCol * inBar * reflFade * (0.85 + 0.65 * K) * ${f(m.glowGain)};
  col += P4 * peakDot * reflFade * (0.9 + 0.8 * K * S);
  col += P4 * horizon * (0.65 + 0.45 * sin(sp + symX * 4.0));
  col += dropGlow(p) * 0.5;
`,
  },

  // 07: Geometric Tunnel Monolith Gates
  {
    idx: '07',
    name: 'STMPD Gate Tunnel',
    jp: '幾何学回廊',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.72 * m.speedMul)};
  vec3 col = P0 * 0.02;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float z = fract(fi / 7.0 - sp * 0.42);
    float scale = mix(1.25, 0.06, z);
    float rotA = (z * 0.65 + ${f(m.rotBias)}) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
    vec2 q = rot(rotA) * p;
    float d = abs(sdBox(q, vec2(scale * 0.62, scale * 0.36))) - (0.004 + 0.003 * (1.0 - z));
    float fade = smoothstep(0.0, 0.16, z) * smoothstep(1.0, 0.72, z);
    float glow = exp(-abs(d) * (62.0 - 18.0 * K)) * fade;
    vec3 gc = mix(P1, P2, z);
    col += mix(gc, P4, pow(glow, 2.0)) * glow * (0.72 + 0.95 * K * S) * ${f(m.glowGain)};
  }
  col += dropGlow(p) * 0.55;
`,
  },

  // 08: Topographic Bass Contours
  {
    idx: '08',
    name: 'STMPD Topo Contours',
    jp: '等高線音波',
    cost: 'med',
    buildBody: (m) => `
  float sp = t * ${f(0.42 * m.speedMul)};
  vec2 q = p * ${f(2.4 * m.density)};
  float n = fbm(q + vec2(sp * 0.35, -sp * 0.25));
  float n2 = fbm(q * 1.6 - vec2(n * 1.4, sp * 0.4));
  float hVal = n * 0.6 + n2 * 0.4 + 0.18 * uBass * exp(-length(p) * 1.8);
  float bands = hVal * ${f(14.0 * m.density)};
  float line = smoothstep(0.14, 0.02, abs(fract(bands) - 0.5));
  float major = smoothstep(0.09, 0.01, abs(fract(bands * 0.25) - 0.5));
  float vig = smoothstep(1.15, 0.2, length(p));
  vec3 col = P0 * 0.03;
  col += mix(P1, P2, hVal) * line * vig * (0.62 + 0.55 * uBass) * ${f(m.glowGain)};
  col += P4 * major * vig * (0.75 + 0.95 * K * S);
  col += dropGlow(p) * 0.45;
`,
  },

  // 09: Anamorphic Stadium Lens Flare (Upgraded: 6-point cinema star + multi-ring optical bokeh + dust)
  {
    idx: '09',
    name: 'STMPD Anamorphic Flare',
    jp: 'アナモル光条',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.62 * m.speedMul)};
  vec2 center = vec2(sin(sp * 0.7) * 0.22, cos(sp * 0.5) * 0.07);
  vec2 q = p - center;
  float r = length(q);
  float ang = atan(q.y, q.x + 1e-5);
  float streakH = exp(-abs(q.y) * (46.0 - 12.0 * K)) * exp(-abs(q.x) * 1.15);
  float streakH2 = exp(-abs(q.y) * 12.0) * exp(-abs(q.x) * 1.8) * 0.24;
  float star6 = pow(max(0.0, cos(ang * 3.0 + sp * 0.25)), 16.0) * exp(-r * 3.2);
  float core = 0.007 / (r * r + 0.010);
  float ring1 = exp(-abs(r - (0.28 + 0.07 * uBass)) * 38.0);
  float ring2 = exp(-abs(length(p + center * 1.35) - 0.16) * 30.0) * 0.65;
  float ring3 = exp(-abs(length(p - center * 1.85) - 0.09) * 32.0) * 0.55;
  // Subtle optical bokeh discs along flare axis
  float bokeh1 = smoothstep(0.085, 0.065, length(p + center * 0.85)) * 0.18;
  float bokeh2 = smoothstep(0.055, 0.038, length(p + center * 1.95)) * 0.22;
  vec3 col = P0 * 0.025;
  col += P2 * (streakH + streakH2) * (0.95 + 1.15 * K * S) * ${f(m.glowGain)};
  col += mix(P1, P4, 0.6) * star6 * (0.75 + 0.85 * K * S);
  col += P4 * core * (0.45 + 0.55 * K * S);
  col += mix(P1, P2, 0.5) * (ring1 + ring2 + ring3) * (0.62 + 0.72 * uBass);
  col += P3 * (bokeh1 + bokeh2) * (0.7 + 0.5 * K);
  col += dropGlow(p) * 0.55;
`,
  },

  // 10: Dot Matrix Stadium LED Wall
  {
    idx: '10',
    name: 'STMPD LED Matrix',
    jp: 'LEDマトリクス',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.75 * m.speedMul)};
  float gridN = ${f(22.0 * m.density)};
  vec2 gp = p * gridN;
  vec2 id = floor(gp);
  vec2 gv = fract(gp) - 0.5;
  vec2 cellPos = (id + 0.5) / gridN;
  float dist = length(cellPos);
  float pulseWave = 0.5 + 0.5 * sin(dist * 16.0 - sp * 4.5 + ${f(m.rotBias)} * 3.0);
  float crossMask = max(exp(-abs(cellPos.x) * 10.0), exp(-abs(cellPos.y) * 10.0));
  float spec = texture(uAudioTex, vec2(clamp(abs(cellPos.x) * 0.8, 0.02, 0.98), 0.25)).r;
  float ledOn = clamp(pulseWave * 0.55 + crossMask * 0.45 * (0.4 + K) + spec * 0.55, 0.0, 1.0);
  float dotR = mix(0.10, 0.34, ledOn);
  float dotMask = smoothstep(dotR + 0.06, dotR - 0.04, length(gv));

  vec3 col = P0 * 0.02;
  vec3 ledCol = mix(P1, mix(P2, P4, crossMask * 0.65), ledOn);
  col += ledCol * dotMask * (0.45 + 1.15 * ledOn * (0.7 + 0.5 * K * S)) * ${f(m.glowGain)};
  col += dropGlow(p) * 0.45;
`,
  },

  // 11: Architectural Glass Prism Bars (Refined: deep obsidian glass troughs + razor chromatic edges)
  {
    idx: '11',
    name: 'STMPD Glass Prism',
    jp: 'ガラスプリズム',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(0.55 * m.speedMul)};
  vec2 q = rot(${f(0.22 + m.rotBias * 0.4)}) * p;
  float slatN = ${f(10.0 * m.density)};
  float slatId = floor(q.x * slatN);
  float slatX = fract(q.x * slatN) - 0.5;
  float shift = sin(slatId * 1.7 + sp * 1.4) * 0.20 + 0.08 * K * sin(slatId * 2.9);
  float beamY = exp(-abs(q.y - shift) * (12.5 - 2.5 * uBass));
  float edge = exp(-abs(abs(slatX) - 0.46) * 48.0);
  float rCh = exp(-abs(q.y - shift - 0.022 * (0.5 + K)) * 14.0);
  float bCh = exp(-abs(q.y - shift + 0.022 * (0.5 + K)) * 14.0);

  vec3 col = P0 * 0.025;
  col += P1 * rCh * 0.62 + P2 * beamY * 0.72 + P3 * bCh * 0.55;
  col *= (0.52 + 0.58 * uBass + 0.48 * K * S) * ${f(m.glowGain)};
  col += P4 * edge * (0.22 + 0.48 * beamY) * (0.55 + 0.55 * K);
  col += dropGlow(p) * 0.45;
`,
  },

  // 12: Industrial Strobe Chevrons & Kinetic Stripes
  {
    idx: '12',
    name: 'STMPD Kinetic Chevrons',
    jp: '高速シェブロン',
    cost: 'low',
    buildBody: (m) => `
  float sp = t * ${f(1.15 * m.speedMul)};
  vec2 q = rot(${f(m.rotBias * 0.25)}) * p;
  float chev = abs(q.x) * 1.35 + q.y;
  float stripe = fract(chev * ${f(5.5 * m.density)} - sp * 1.45);
  float bar = smoothstep(0.16, 0.22, stripe) * smoothstep(0.56 - 0.12 * K, 0.48 - 0.12 * K, stripe);
  float rim = exp(-abs(stripe - 0.20) * 48.0);
  float centerSpine = exp(-abs(q.x) * 45.0) * (0.5 + 0.9 * K * S);
  float vig = smoothstep(1.1, 0.18, length(p));

  vec3 col = P0 * 0.02;
  col += mix(P1, P2, smoothstep(-0.4, 0.4, q.y)) * bar * vig * (0.52 + 0.75 * uBass) * ${f(m.glowGain)};
  col += P4 * (rim * vig * (0.75 + 0.95 * K * S) + centerSpine);
  col += dropGlow(p) * 0.6;
`,
  },
];

export const SHADERS_STMPD_EXT: ShaderMeta[] = MOOD_PROFILES.flatMap((m) =>
  ARCHETYPES.map((a) =>
    mk(
      `${m.prefix}_${a.idx}`,
      `${a.name} · ${m.tagEn}`,
      `${a.jp}・${m.tagJp}`,
      m.mood,
      a.cost,
      a.helpers ?? '',
      a.buildBody(m)
    )
  )
);

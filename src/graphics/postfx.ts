// KAGURA VJ - final post pass (GLSL ES 3.00). Input: LINEAR HDR (float FBO when available).
// ACES filmic tone-mapping is applied exactly once here, followed by sRGB-ish gamma encode.
// uMode: 0 bloom, 1 clean, 2 glitch, 3 kaleidoscope, 4 anime_cel, 5 drop_warp, 6 drop_laser, 7 drop_prism, 8 drop_strobe.
// uLite=1 -> tone-map only (+ light vignette).

export const POST_MODE_INDEX: Record<string, number> = {
  bloom: 0,
  clean: 1,
  glitch: 2,
  kaleidoscope: 3,
  anime_cel: 4,
  drop_warp: 5,
  drop_laser: 6,
  drop_prism: 7,
  drop_strobe: 8
};

export const POST_UNIFORMS = [
  'uTex', 'uRes', 'uLite', 'uMode', 'uBeatPulse', 'uDrop', 'uIntensity', 'uTime', 'uSafe', 'uBass', 'uEnergy',
  'uKick', 'uBgBounce', 'uBeatPhase'
];

export const POST_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uLite;
uniform float uMode;
uniform float uBeatPulse;
uniform float uDrop;
uniform float uIntensity;
uniform float uTime;
uniform float uSafe;
uniform float uBass;
uniform float uEnergy;
uniform float uKick;
uniform float uBgBounce;
uniform float uBeatPhase;
out vec4 fragColor;

float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 aces(vec3 x) {
  x = clamp(x, vec3(0.0), vec3(65504.0));
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 finish(vec3 ldr, vec2 uv, float beat, float drop) {
  // Fast hardware sqrt gamma (~3x faster than 3-channel pow(1/2.2) on Intel UHD iGPU)
  vec3 g = sqrt(max(ldr, vec3(0.0)));
  // STMPD Mainstage contrast S-curve -> deep obsidian blacks, rich highlights, zero washout
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.44);
  g = max(g - 0.016, 0.0) * 1.016;
  // Smart Center Clarity Guard: gently tames overblown white-out (>0.74 luma) right behind DJ Text/Logo
  // while leaving dark and mid-tone visuals 100% untouched!
  vec2 c = uv - 0.5;
  float ctrZone = exp(-dot(c * vec2(2.1, 3.2), c * vec2(2.1, 3.2)));
  float cLuma = lum(g);
  float overBright = smoothstep(0.70, 0.98, cLuma) * ctrZone;
  g *= 1.0 - 0.24 * overBright;
  float v = smoothstep(0.30, 0.95, length(c * vec2(uRes.x / uRes.y, 1.0)) * 1.25);
  g *= 1.0 - v * (0.32 + 0.22 * beat + 0.15 * drop);
  return g;
}

void main() {
  vec2 uv = vUv;
  float pulse = clamp(uBeatPulse, 0.0, 1.0);
  float drop = clamp(uDrop, 0.0, 1.0);
  float inten = 0.4 + 0.6 * clamp(uIntensity, 0.0, 1.0);

  if (uLite > 0.5) {
    vec3 hdr = texture(uTex, uv).rgb;
    fragColor = vec4(finish(aces(hdr), uv, 0.0, 0.0), 1.0);
    return;
  }

  float asp = uRes.x / uRes.y;
  vec2 px = 1.0 / uRes;
  int mode = int(uMode + 0.5);
  float kick = clamp(uKick, 0.0, 1.4);
  float bassSmooth = clamp(uBass, 0.0, 1.3);
  float kickImpact = kick * (0.72 + 0.28 * bassSmooth);
  float bgB = max(uBgBounce, 0.0);

  // ---- emotional non-linear stage camera pump + gentle bass breathing sway & soft ripple
  float kickCurve = pow(max(kickImpact, 0.0), 1.32);
  if (bgB > 0.01) {
    float pump = clamp((0.064 * kickCurve + 0.024 * bassSmooth + 0.042 * pulse + 0.14 * drop) * bgB, 0.0, 0.28);
    float sway = sin(uBeatPhase * 6.2831853) * 0.011 * clamp(bassSmooth * 0.72 + pulse * 0.35 + drop * 0.45, 0.0, 1.15) * bgB;
    vec2 camP = (uv - 0.5) * vec2(asp, 1.0);
    float cs = cos(sway);
    float sn = sin(sway);
    camP = mat2(cs, -sn, sn, cs) * camP * (1.0 - pump);
    uv = camP / vec2(asp, 1.0) + 0.5;

    float ringR = fract(uBeatPhase) * 0.85;
    float ringW = exp(-abs(length((uv - 0.5) * vec2(asp, 1.0)) - ringR) * 20.0)
      * (0.010 * pulse + 0.011 * kickCurve + 0.005 * bassSmooth + 0.028 * drop) * bgB;
    uv -= normalize(uv - 0.5 + vec2(1e-5)) * ringW;
    uv = clamp(uv, 0.001, 0.999);
  }

  // ---- rate-limited strobe & diagonal impact slice params (mode == 8)
  float strobeHz = uSafe > 0.5 ? 2.8 : 9.0; // strictly <=3 Hz when uSafe > 0.5, <=10 Hz otherwise
  float strobeCycle = uTime * strobeHz;
  float strobeOn = step(fract(strobeCycle), uSafe > 0.5 ? 0.32 : 0.42);
  float strobeGate = strobeOn * smoothstep(0.10, 0.65, pulse + drop + kickImpact * 0.8);
  float diagSigned = 0.0;

  // ---- mode specific UV transforms
  if (mode == 3) { // kaleidoscope, 6 or 8 fold depending on energy (stepped, no flicker)
    vec2 p = (uv - 0.5) * vec2(asp, 1.0);
    float r = length(p);
    float a = atan(p.y, p.x) + uTime * 0.08 + uBass * 0.35 + drop * 0.6;
    float n = uEnergy > 0.55 ? 8.0 : 6.0;
    float seg = 6.2831853 / n;
    a = mod(a, seg);
    a = abs(a - seg * 0.5);
    r *= 1.0 - 0.12 * pulse;
    p = vec2(cos(a), sin(a)) * r;
    uv = p / vec2(asp, 1.0) + 0.5;
    uv = 1.0 - abs(1.0 - mod(uv, 2.0)); // mirror repeat
  } else if (mode == 5) { // barrel / tunnel punch on kick, bass & drop (bounded to prevent corner inversion/stretch!)
    vec2 p = uv - 0.5;
    float r2 = min(dot(p * vec2(asp, 1.0), p * vec2(asp, 1.0)), 0.85);
    float k = clamp(0.14 * kickImpact + 0.08 * bassSmooth + 0.28 * drop + 0.10 * pulse, 0.0, 0.36);
    float warpScale = max(0.68, 1.0 - k * r2 * 0.52) * max(0.84, 1.0 - 0.07 * drop - 0.035 * kickImpact - 0.02 * bassSmooth);
    p *= warpScale;
    uv = p + 0.5;
    uv = clamp(uv, 0.001, 0.999);
  } else if (mode == 2) { // STMPD refined digital signal tear (crisp thin scanlines only, no ugly square block tears!)
    float amp = clamp(pulse * 0.72 + drop * 0.45, 0.0, 1.0) * (uSafe > 0.5 ? 0.5 : 0.85);
    float tq = floor(uTime * 12.0);
    float row = floor(uv.y * 140.0);
    float hr = hash21(vec2(row, tq));
    if (hr > 1.0 - 0.08 * amp) uv.x += (hash21(vec2(row, tq + 7.0)) - 0.5) * 0.022 * amp;
    uv.x = clamp(uv.x, 0.001, 0.999);
  } else if (mode == 7) { // drop_prism: concentric circular shockwave distortion
    vec2 p = (uv - 0.5) * vec2(asp, 1.0);
    float r = length(p);
    float wavePhase = fract(uBeatPhase + uTime * 0.22);
    float ringR = mix(0.06, 0.92, wavePhase);
    float ringR2 = mix(0.06, 0.92, fract(wavePhase + 0.5));
    float shockAmt = (0.042 * drop + 0.024 * kickImpact + 0.020 * pulse) * inten;
    float waveEnv = exp(-abs(r - ringR) * 18.0) * sin((r - ringR) * 40.0);
    float waveEnv2 = exp(-abs(r - ringR2) * 14.0) * 0.55;
    vec2 dir = normalize(p + vec2(1e-5));
    uv += dir * (waveEnv - waveEnv2) * shockAmt / vec2(asp, 1.0);
    uv = clamp(uv, 0.001, 0.999);
  } else if (mode == 8) { // drop_strobe: diagonal impact frame slice
    float sliceSeed = floor(strobeCycle);
    float diagAng = 0.52 + (hash11(sliceSeed) - 0.5) * 0.28;
    vec2 dNorm = vec2(cos(diagAng), sin(diagAng));
    vec2 dTan = vec2(-dNorm.y, dNorm.x);
    diagSigned = dot((uv - 0.5) * vec2(asp, 1.0), dNorm);
    float sliceSide = diagSigned >= 0.0 ? 1.0 : -1.0;
    float splitShift = (0.015 + 0.032 * drop + 0.018 * kickImpact) * strobeGate * inten;
    uv = clamp(uv + dTan * sliceSide * splitShift / vec2(asp, 1.0), 0.001, 0.999);
  }

  // ---- shockwave radial zoom blur + chromatic split (only trigger heavy 5-tap blur on real Drop/heavy kick peaks!)
  vec2 cdir = uv - 0.5;
  float peakKick = max(0.0, kick - 0.52);
  float ca = (0.0010 + 0.010 * drop) * inten + (0.0032 * peakKick + 0.0025 * pulse) * bgB;
  if (mode == 2) ca += 0.0035 * pulse;
  float zb = (0.045 * drop) * inten + (0.008 * peakKick) * min(bgB, 1.5);
  vec3 hdr;
  if (mode == 7) { // drop_prism: 3-way RGB spectral dispersion + shockwave iridescent rim
    float prismSplit = (0.008 + 0.018 * drop + 0.010 * kickImpact + 0.008 * pulse) * inten;
    vec2 pDir = normalize(cdir + vec2(1e-4));
    vec2 pTan = vec2(-pDir.y, pDir.x);
    hdr.r = texture(uTex, clamp(uv + (pDir * 1.10 + pTan * 0.35) * prismSplit, 0.001, 0.999)).r;
    hdr.g = texture(uTex, clamp(uv - pTan * 0.45 * prismSplit, 0.001, 0.999)).g;
    hdr.b = texture(uTex, clamp(uv - (pDir * 1.10 - pTan * 0.35) * prismSplit, 0.001, 0.999)).b;
    vec2 lp = (uv - 0.5) * vec2(asp, 1.0);
    float ringR = mix(0.06, 0.92, fract(uBeatPhase + uTime * 0.22));
    float ringRim = exp(-abs(length(lp) - ringR) * 28.0);
    vec3 specCol = 0.5 + 0.5 * cos(6.28318 * (length(lp) * 1.4 - uTime * 0.35 + vec3(0.0, 0.33, 0.67)));
    hdr += specCol * ringRim * (0.28 + 0.45 * drop + 0.24 * pulse) * inten;
  } else if (zb > 0.016) {
    // Fast 5-tap radial zoom blur + 2-tap chromatic fringe (7 fetches vs 24!)
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float f = float(i) * 0.25;
      acc += texture(uTex, uv - cdir * zb * f * 2.0).rgb;
    }
    acc *= 0.2;
    float rCh = texture(uTex, uv - cdir * ca * 2.0).r;
    float bCh = texture(uTex, uv + cdir * ca * 2.0).b;
    hdr = vec3(mix(acc.r, rCh, 0.65), acc.g, mix(acc.b, bCh, 0.65));
  } else if (ca > 0.0012) {
    hdr.r = texture(uTex, uv - cdir * ca * 2.0).r;
    hdr.g = texture(uTex, uv).g;
    hdr.b = texture(uTex, uv + cdir * ca * 2.0).b;
  } else {
    // 1-tap fast path between beats (cuts 66% texture fetches when chromatic split is negligible)
    hdr = texture(uTex, uv).rgb;
  }

  // ---- normalized 4-tap bilinear Kawase diamond bloom (0 sin/cos/sqrt, highlight-only -> never white-outs bright shaders!)
  if (mode == 0) {
    vec3 s0 = texture(uTex, uv + vec2( 5.5,  2.5) * px).rgb;
    vec3 s1 = texture(uTex, uv + vec2(-5.5, -2.5) * px).rgb;
    vec3 s2 = texture(uTex, uv + vec2(-2.5, 13.5) * px).rgb;
    vec3 s3 = texture(uTex, uv + vec2( 2.5,-13.5) * px).rgb;
    vec3 b0 = max(s0 - vec3(0.72), vec3(0.0));
    vec3 b1 = max(s1 - vec3(0.72), vec3(0.0));
    vec3 b2 = max(s2 - vec3(0.72), vec3(0.0)) * 0.78;
    vec3 b3 = max(s3 - vec3(0.72), vec3(0.0)) * 0.78;
    vec3 bloom = (b0 + b1 + b2 + b3) * 0.25;
    float baseLuma = lum(hdr);
    float brightDamp = 1.0 - smoothstep(0.85, 1.85, baseLuma) * 0.65;
    hdr += bloom * (0.45 + 0.26 * pulse + 0.32 * drop) * (0.5 + 0.5 * inten) * brightDamp;
  } else if (mode == 6) { // drop_laser: 10 crisp festival laser beams + horizontal anamorphic lens flare
    vec2 lp = (uv - 0.5) * vec2(asp, 1.0);
    vec3 laserAdd = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      float fi = float(i);
      float side = i < 5 ? -1.0 : 1.0;
      float idxInSide = mod(fi, 5.0) - 2.0;
      vec2 origin = vec2(side * 0.34 * asp, 0.56);
      float sweep = sin(uBeatPhase * 6.2831853 + fi * 0.63 + uTime * 1.15) * (0.26 + 0.24 * bassSmooth);
      float baseAng = -1.5707963 - side * 0.22 + idxInSide * 0.20 + sweep;
      vec2 dir = vec2(cos(baseAng), sin(baseAng));
      vec2 rel = lp - origin;
      float along = dot(rel, dir);
      float perp = abs(rel.x * dir.y - rel.y * dir.x);
      float beamW = 0.0026 + 0.0018 * pulse;
      float mask = step(0.0, along);
      float core = exp(-perp / max(beamW, 1e-4)) * mask;
      float halo = exp(-perp / (beamW * 6.0)) * 0.22 * mask;
      float fadeDist = exp(-along * 0.55);
      vec3 beamCol = mix(vec3(0.08, 0.92, 1.0), vec3(1.0, 0.22, 0.66), mod(fi, 3.0) * 0.5);
      if (i == 2 || i == 7) beamCol = vec3(0.98, 0.92, 0.55);
      laserAdd += beamCol * (core * 1.15 + halo) * fadeDist;
    }
    float laserPower = (0.42 + 0.45 * pulse + 0.55 * drop + 0.25 * bassSmooth) * inten * mix(1.0, 0.72, uSafe);
    vec3 sceneBright = vec3(0.0);
    for (int k = -2; k <= 2; k++) {
      vec3 s = texture(uTex, vec2(clamp(uv.x + float(k) * 0.022, 0.001, 0.999), uv.y)).rgb;
      sceneBright += max(s - 0.62, 0.0);
    }
    float flareBand = exp(-abs(uv.y - 0.5) * (28.0 - 10.0 * drop));
    float flareX = exp(-abs(uv.x - 0.5) * 3.0);
    vec3 anamorphic = sceneBright * 0.22 * vec3(0.35, 0.85, 1.10)
      + vec3(0.28, 0.78, 1.0) * flareBand * flareX * (0.28 + 0.55 * drop + 0.25 * pulse);
    hdr += laserAdd * laserPower + anamorphic * inten;
  }

  if (bgB > 0.01) {
    float hdrLift = (0.10 * kickImpact + 0.08 * pulse + 0.05 * bassSmooth + 0.16 * drop) * clamp(bgB, 0.0, 1.6) * mix(1.0, 0.55, uSafe);
    hdr *= 1.0 + hdrLift;
  }

  // Soft HDR highlight roll-off preserves pastel colors & god-rays on bright shaders (e.g. Sunrise Prism)
  float hdrLuma = lum(hdr);
  if (hdrLuma > 1.25) {
    hdr *= 1.0 / (1.0 + (hdrLuma - 1.25) * 0.42);
  }

  vec3 ldr = aces(hdr);

  // ---- anime cel: banded luminance + Sobel ink
  if (mode == 4) {
    float l = lum(ldr);
    float q = floor(l * 5.0 + 0.5) / 5.0;
    vec3 banded = ldr * (q / max(l, 0.02));
    ldr = mix(ldr, clamp(banded, 0.0, 1.0), 0.85);
    float t00 = lum(aces(texture(uTex, uv + px * vec2(-1.3, -1.3)).rgb));
    float t10 = lum(aces(texture(uTex, uv + px * vec2( 0.0, -1.3)).rgb));
    float t20 = lum(aces(texture(uTex, uv + px * vec2( 1.3, -1.3)).rgb));
    float t01 = lum(aces(texture(uTex, uv + px * vec2(-1.3,  0.0)).rgb));
    float t21 = lum(aces(texture(uTex, uv + px * vec2( 1.3,  0.0)).rgb));
    float t02 = lum(aces(texture(uTex, uv + px * vec2(-1.3,  1.3)).rgb));
    float t12 = lum(aces(texture(uTex, uv + px * vec2( 0.0,  1.3)).rgb));
    float t22 = lum(aces(texture(uTex, uv + px * vec2( 1.3,  1.3)).rgb));
    float gx = -t00 - 2.0 * t01 - t02 + t20 + 2.0 * t21 + t22;
    float gy = -t00 - 2.0 * t10 - t20 + t02 + 2.0 * t12 + t22;
    float edge = length(vec2(gx, gy));
    ldr = mix(ldr, vec3(0.01, 0.005, 0.02), smoothstep(0.22, 0.55, edge) * 0.92);
  } else if (mode == 8) { // drop_strobe: diagonal impact frame contrast flash & razor seam
    float flashAmp = (uSafe > 0.5 ? 0.18 : 0.44) * strobeGate * inten;
    vec3 punched = clamp((ldr - 0.36) * 1.85 + 0.42, 0.0, 1.0);
    ldr = mix(ldr, punched, 0.55 * strobeGate);
    ldr = clamp(ldr + vec3(flashAmp), 0.0, 1.0);
    float seam = smoothstep(0.007, 0.0, abs(diagSigned));
    ldr = mix(ldr, vec3(0.95, 0.96, 0.99), seam * (0.40 + 0.55 * strobeGate));
  }

  vec3 col = finish(ldr, uv, pulse, drop);
  // subtle film grain (static-rate noise, no luminance flicker of the mean)
  float gr = hash21(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5;
  col += gr * 0.03 * (1.0 - col * 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

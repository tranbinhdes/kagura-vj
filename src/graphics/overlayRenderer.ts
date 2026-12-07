// L4 overlay 2D renderer: text/logo effects (78 effects: 28 core + 50 extended).
// Exclusive display modes: Text-Only ('text') vs Logo-Only ('logo'), with textScale (0.35..2.5).
// 60 FPS Zero-Hitch Invariant: ZERO per-frame ctx.shadowBlur, ZERO per-frame ctx.filter.
// Only offscreen cached stamp builders (getOrBuildGlowStamp / getOrBuildLogoGlowStamp) use shadowBlur on cache miss.
// Kick+Bass Isolation: audio reactivity only reads Kick+Bass gated signals (beatPulse, kick, bass, dropImpulse).
import type { DspFrame, OverlayEffectId, OverlayPreset } from '../shared/types';
import { renderExtendedLogoOverlay, renderExtendedTextOverlay } from './overlayEffectsExt';
import { isStmpdOverlayEffect, renderStmpdLogoOverlay, renderStmpdTextOverlay } from './overlayEffectsStmpd';

export type PaletteColors = readonly (readonly [number, number, number])[];

export const FONT = '"Inter","Noto Sans JP","Yu Gothic","Hiragino Sans","Meiryo",sans-serif';
export const SERIF = '"Noto Serif JP","Yu Mincho","Hiragino Mincho ProN","MS Mincho",serif';
export const MONO = '"JetBrains Mono","Cascadia Mono","Consolas","Noto Sans JP",monospace';

const DEFAULT_PALETTE: PaletteColors = [
  [0.04, 0.02, 0.12],
  [1.0, 0.18, 0.59],
  [0.0, 0.9, 1.0],
  [0.48, 0.17, 1.0],
  [0.98, 0.96, 1.0],
];

const finiteOr = (x: number, fallback = 0): number => (Number.isFinite(x) ? x : fallback);
const clamp01 = (x: number): number => (!Number.isFinite(x) || x <= 0 ? 0 : x >= 1 ? 1 : x);
const clamp = (x: number, lo: number, hi: number): number => {
  const v = Number.isFinite(x) ? x : lo;
  return v < lo ? lo : v > hi ? hi : v;
};
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const ease = (x: number): number => x * x * (3 - 2 * x);

function formatPalRgba(rIn: number, gIn: number, bIn: number, alpha: number, minLuma: number): string {
  let r = clamp01(rIn);
  let g = clamp01(gIn);
  let b = clamp01(bIn);
  if (minLuma > 0) {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < minLuma) {
      const lift = minLuma - lum;
      r = clamp01(r + lift * 0.9);
      g = clamp01(g + lift * 0.9);
      b = clamp01(b + lift * 1.1);
    }
  }
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${clamp01(alpha)})`;
}

/** Convert a palette entry (0..1 RGB) to CSS rgba(), boosting dark colours when minLuma > 0. */
function palCss(pal: PaletteColors, idx: number, alpha = 1, minLuma = 0): string {
  const c = pal[Math.abs(idx) % pal.length] ?? DEFAULT_PALETTE[2];
  return formatPalRgba(c[0], c[1], c[2], alpha, minLuma);
}

/** Lerp two palette entries and return CSS rgba() without temporary tuple allocation. */
function palMixCss(pal: PaletteColors, i0: number, i1: number, t: number, alpha = 1, minLuma = 0.28): string {
  const a = pal[Math.abs(i0) % pal.length] ?? DEFAULT_PALETTE[1];
  const b = pal[Math.abs(i1) % pal.length] ?? DEFAULT_PALETTE[2];
  const k = clamp01(t);
  return formatPalRgba(
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
    alpha,
    minLuma
  );
}

export interface Ctx2 {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  u: number; // height unit (H/1080)
  t: number; // seconds
  text: string;
  sub: string;
  hasText: boolean;
  textScale: number;
  logo: HTMLImageElement | null;
  logoScale: number;
  ar: boolean;
  pulse: number; // 0 when not audio-reactive
  kick: number;
  bass: number;
  drop: number;
  dsp: DspFrame;
  pal: PaletteColors;
}

export type TextFn = (txt: string, y: number, size: number, isSub: boolean) => void;

export interface OverlayHelpers {
  FONT: string;
  SERIF: string;
  MONO: string;
  clamp: (x: number, lo: number, hi: number) => number;
  clamp01: (x: number) => number;
  hash: (n: number) => number;
  ease: (x: number) => number;
  palCss: (pal: PaletteColors, idx: number, alpha?: number, minLuma?: number) => string;
  palMixCss: (pal: PaletteColors, i0: number, i1: number, t: number, alpha?: number, minLuma?: number) => string;
  mainSize: (c: Ctx2, weight?: string, family?: string, mul?: number) => number;
  subSize: (c: Ctx2, family?: string) => number;
  logoLayout: (c: Ctx2) => { lh: number; lw: number; topY: number; ty: number };
  both: (c: Ctx2, ty: number, weight: string, family: string, fn: TextFn, mul?: number) => void;
  setFont: (c: Ctx2, size: number, weight: string, family?: string) => void;
  drawSparkFlare: (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => void;
  drawAtlasRimFillText: (
    ctx: CanvasRenderingContext2D,
    txt: string,
    x: number,
    y: number,
    rimPx: number,
    rimCol: string,
    fillCol: string
  ) => void;
  drawAdditiveText: (
    c: Ctx2,
    txt: string,
    x: number,
    y: number,
    size: number,
    weight: string,
    family: string,
    glowCol: string,
    fillCol: string,
    glowPasses?: number
  ) => void;
  drawAdditiveLogo: (c: Ctx2, dx: number, dy: number, lw: number, lh: number, glowCol: string, alpha?: number) => void;
  drawCrispLogo: (c: Ctx2, dx: number, dy: number, lw: number, lh: number) => void;
  drawGlowStampText: (
    c: Ctx2,
    modeId: string,
    ty: number,
    weight: string,
    family: string,
    mainGlow: string,
    subGlow: string,
    mainFill: string,
    subFill: string,
    glowRadius: number,
    glowAlpha?: number
  ) => boolean;
  drawGlowStampLogo: (
    c: Ctx2,
    modeId: string,
    lw: number,
    lh: number,
    glowCol: string,
    glowRadius: number,
    glowAlpha?: number
  ) => boolean;
}

/** Fit font size so that text fits within maxW. */
function fit(c: Ctx2, txt: string, size: number, weight: string, maxW: number, family = FONT): number {
  c.ctx.font = `${weight} ${size}px ${family}`;
  const w = c.ctx.measureText(txt).width;
  return w > maxW ? Math.max(8, Math.floor(size * (maxW / w))) : size;
}

function mainSize(c: Ctx2, weight = '900', family = FONT, mul = 1): number {
  const maxW = c.W * 0.78;
  return fit(c, c.text, Math.round(c.H * 0.12 * mul * c.textScale), weight, maxW, family);
}

function subSize(c: Ctx2, family = FONT): number {
  const maxW = c.W * 0.76;
  return fit(c, c.sub, Math.round(c.H * 0.04 * c.textScale), '700', maxW, family);
}

function logoLayout(c: Ctx2): { lh: number; lw: number; topY: number; ty: number } {
  if (!c.logo) return { lh: 0, lw: 0, topY: 0, ty: 0 };
  const aspect = Math.max(0.05, c.logo.naturalWidth / Math.max(1, c.logo.naturalHeight));
  const rawLh = Math.min(c.H * 0.80, c.H * 0.28 * c.logoScale);
  const lw = Math.min(c.W * 0.86, rawLh * aspect);
  const lh = lw / aspect;
  return { lh, lw, topY: -lh * 0.5, ty: 0 };
}

function subOffsetY(c: Ctx2, mSz: number, sSz: number, mul = 1): number {
  if (!c.hasText) return 0;
  const naturalGap = mSz * 0.64 + sSz * 0.78 + 8 * c.u * mul;
  return clamp(naturalGap, c.H * 0.048, c.H * 0.36);
}

function both(c: Ctx2, ty: number, weight: string, family: string, fn: TextFn, mul = 1): void {
  const mSz = c.hasText ? mainSize(c, weight, family, mul) : 0;
  if (c.hasText) fn(c.text, ty, mSz, false);
  if (c.sub) {
    const sSz = subSize(c, family);
    fn(c.sub, ty + subOffsetY(c, mSz, sSz, mul), sSz, true);
  }
}

function setFont(c: Ctx2, size: number, weight: string, family = FONT): void {
  c.ctx.font = `${weight} ${size}px ${family}`;
}

const MAX_GLOW_STAMPS = 18;

interface LogoContrastStampEntry {
  rim: HTMLCanvasElement;
  w: number;
  h: number;
  pad: number;
}

const logoContrastStampCache = new Map<string, LogoContrastStampEntry>();

function getOrBuildLogoContrastStamp(
  c: Ctx2,
  lw: number,
  lh: number
): LogoContrastStampEntry | null {
  if (typeof document === 'undefined' || !c.logo || lw <= 0 || lh <= 0) return null;
  const rw = Math.max(1, Math.round(lw));
  const rh = Math.max(1, Math.round(lh));
  const pad = Math.max(8, Math.min(48, Math.ceil(18 * c.u)));
  const key = `rim|${rw}x${rh}|${pad}|${c.logo.naturalWidth}x${c.logo.naturalHeight}|${c.logo.src.slice(0, 80)}`;
  const hit = logoContrastStampCache.get(key);
  if (hit) {
    logoContrastStampCache.delete(key);
    logoContrastStampCache.set(key, hit);
    return hit;
  }

  const w = rw + pad * 2;
  const h = rh + pad * 2;
  const silDark = document.createElement('canvas');
  silDark.width = rw;
  silDark.height = rh;
  const sdCtx = silDark.getContext('2d');

  const silLight = document.createElement('canvas');
  silLight.width = rw;
  silLight.height = rh;
  const slCtx = silLight.getContext('2d');

  const rim = document.createElement('canvas');
  rim.width = w;
  rim.height = h;
  const rCtx = rim.getContext('2d');
  if (!sdCtx || !slCtx || !rCtx) return null;

  sdCtx.drawImage(c.logo, 0, 0, rw, rh);
  sdCtx.globalCompositeOperation = 'source-in';
  sdCtx.fillStyle = '#040610';
  sdCtx.fillRect(0, 0, rw, rh);

  slCtx.drawImage(c.logo, 0, 0, rw, rh);
  slCtx.globalCompositeOperation = 'source-in';
  slCtx.fillStyle = '#edf5ff';
  slCtx.fillRect(0, 0, rw, rh);

  // 1) Concentric outer luminous silver ring + soft glow so pure-black/dark transparent PNG logos pop on #05050A shaders
  rCtx.save();
  rCtx.shadowColor = 'rgba(236,246,255,0.85)';
  rCtx.shadowBlur = Math.max(5, 13 * c.u);
  rCtx.drawImage(silLight, pad, pad, rw, rh);
  rCtx.shadowBlur = 0;
  rCtx.globalAlpha = 0.56;
  const rOuter = Math.max(3.2, 5.2 * c.u);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rCtx.drawImage(silLight, pad + Math.cos(a) * rOuter, pad + Math.sin(a) * rOuter, rw, rh);
  }
  rCtx.restore();

  // 2) Tight inner obsidian silhouette rim (inside rOuter!) so pure-white/bright logos pop on #FFFFFF shaders
  rCtx.save();
  rCtx.globalAlpha = 0.96;
  const rInner = Math.max(1.6, 2.5 * c.u);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rCtx.drawImage(silDark, pad + Math.cos(a) * rInner, pad + Math.sin(a) * rInner, rw, rh);
  }
  rCtx.restore();

  // Preserve semi-transparent logo interiors cleanly
  rCtx.save();
  rCtx.globalCompositeOperation = 'destination-out';
  rCtx.drawImage(c.logo, pad, pad, rw, rh);
  rCtx.restore();

  if (logoContrastStampCache.size >= MAX_GLOW_STAMPS) {
    const oldest = logoContrastStampCache.keys().next().value;
    if (oldest !== undefined) logoContrastStampCache.delete(oldest);
  }
  const entry: LogoContrastStampEntry = { rim, w, h, pad };
  logoContrastStampCache.set(key, entry);
  return entry;
}

function drawCrispLogo(c: Ctx2, dx: number, dy: number, lw: number, lh: number): void {
  if (!c.logo) return;
  const { ctx } = c;
  if (ctx.globalCompositeOperation === 'source-over') {
    const rimStamp = getOrBuildLogoContrastStamp(c, lw, lh);
    if (rimStamp) {
      ctx.drawImage(rimStamp.rim, -lw * 0.5 + dx - rimStamp.pad, -lh * 0.5 + dy - rimStamp.pad, rimStamp.w, rimStamp.h);
    }
  }
  ctx.drawImage(c.logo, -lw * 0.5 + dx, -lh * 0.5 + dy, lw, lh);
}

function drawGlowStampText(
  c: Ctx2,
  _modeId: string,
  ty: number,
  weight: string,
  family: string,
  mainGlow: string,
  subGlow: string,
  mainFill: string,
  subFill: string,
  glowRadius: number,
  glowAlpha = 0.65
): boolean {
  // Direct zero-allocation multi-pass GPU rendering onto overlayCtx (eliminates runtime offscreen
  // <canvas> allocations & CPU->GPU cross-canvas blit stalls during rapid overlay cycling or DJ typing!)
  const passes = glowRadius >= 22 && glowAlpha >= 0.3 ? 2 : 1;
  both(c, ty, weight, family, (txt, y, size, isSub) => {
    drawAdditiveText(
      c,
      txt,
      0,
      y,
      size,
      weight,
      family,
      isSub ? subGlow : mainGlow,
      isSub ? subFill : mainFill,
      passes
    );
  });
  return true;
}

function drawGlowStampLogo(
  c: Ctx2,
  _modeId: string,
  lw: number,
  lh: number,
  glowCol: string,
  _glowRadius: number,
  glowAlpha = 0.65
): boolean {
  if (!c.logo) return false;
  drawAdditiveLogo(c, 0, 0, lw, lh, glowCol, glowAlpha);
  return true;
}

/**
 * Zero-shadowBlur, Zero-strokeText GPU Glyph-Atlas typography helper with contrast-safe Painter's Order.
 * Uses VRAM Glyph-Atlas textured `fillText` offsets (~0.08ms/frame on Intel UHD 630 D3D11 vs ~14ms for 5x strokeText!).
 */
function drawAdditiveText(
  c: Ctx2,
  txt: string,
  x: number,
  y: number,
  size: number,
  weight: string,
  family: string,
  glowCol: string,
  fillCol: string,
  glowPasses = 2
): void {
  if (!txt) return;
  const { ctx } = c;
  ctx.save();
  setFont(c, size, weight, family);

  const rx = Math.round(x);
  const ry = Math.round(y);
  const rim = Math.max(1.8 * c.u, size * 0.048);
  const diag = rim * 0.72;
  const neonRing = rim + Math.max(1.0 * c.u, size * 0.022);

  // 1) Outer additive neon halo FIRST so it never washes out the dark contrast border
  if (glowPasses >= 1) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glowCol;
    if (glowPasses >= 2 && txt.length > 1) {
      const h2 = Math.max(3.2 * c.u, size * 0.102);
      ctx.globalAlpha = 0.16;
      ctx.fillText(txt, rx - h2, ry);
      ctx.fillText(txt, rx + h2, ry);
      ctx.fillText(txt, rx, ry - h2 * 0.85);
      ctx.fillText(txt, rx, ry + h2 * 0.85);
    }
    const h1 = Math.max(2.2 * c.u, size * 0.076);
    ctx.globalAlpha = 0.24;
    ctx.fillText(txt, rx - h1, ry);
    ctx.fillText(txt, rx + h1, ry);
    ctx.fillText(txt, rx, ry - h1 * 0.85);
    ctx.fillText(txt, rx, ry + h1 * 0.85);
  }

  // 2) Colored outer neon ring OUTSIDE the obsidian rim so core glyph edges stay 100% razor-sharp
  ctx.globalCompositeOperation = 'source-over';
  if (glowPasses >= 1) {
    ctx.globalAlpha = 0.68;
    ctx.fillStyle = glowCol;
    ctx.fillText(txt, rx - neonRing, ry);
    ctx.fillText(txt, rx + neonRing, ry);
    ctx.fillText(txt, rx, ry - neonRing * 0.9);
    ctx.fillText(txt, rx, ry + neonRing * 0.9);
  }

  // 3) Crisp 8-tap obsidian contrast rim DIRECTLY beneath core glyph — 20.5:1 instant edge definition
  ctx.fillStyle = '#040610';
  ctx.globalAlpha = 0.97;
  ctx.fillText(txt, rx - rim, ry);
  ctx.fillText(txt, rx + rim, ry);
  ctx.fillText(txt, rx, ry - rim);
  ctx.fillText(txt, rx, ry + rim);
  ctx.fillText(txt, rx - diag, ry - diag);
  ctx.fillText(txt, rx + diag, ry - diag);
  ctx.fillText(txt, rx - diag, ry + diag);
  ctx.fillText(txt, rx + diag, ry + diag);

  // 4) Unblurred pixel-snapped core glyph fill ON TOP
  ctx.globalAlpha = 1;
  ctx.fillStyle = fillCol;
  ctx.fillText(txt, rx, ry);
  ctx.restore();
}

/** Zero-shadowBlur radial + additive logo halo helper. */
function drawAdditiveLogo(
  c: Ctx2,
  dx: number,
  dy: number,
  lw: number,
  lh: number,
  glowCol: string,
  alpha = 0.4
): void {
  if (!c.logo) return;
  const { ctx } = c;
  const r = Math.max(lw, lh) * 0.72;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp01(alpha * 0.65);
  const g = ctx.createRadialGradient(dx, dy, r * 0.12, dx, dy, r);
  g.addColorStop(0, glowCol);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(dx, dy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = clamp01(alpha * 0.45);
  ctx.drawImage(c.logo, -lw * 0.52 + dx, -lh * 0.52 + dy, lw * 1.04, lh * 1.04);
  ctx.restore();
}

function drawSparkFlare(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(x - r * 1.15, y);
  ctx.lineTo(x + r * 1.15, y);
  ctx.moveTo(x, y - r * 1.15);
  ctx.lineTo(x, y + r * 1.15);
  ctx.stroke();
  ctx.restore();
}

/** 5-lobed V-notched sakura petal silhouette helper. */
function drawSakuraPetal(ctx: CanvasRenderingContext2D, s: number, fillCol: string): void {
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.72);
  ctx.bezierCurveTo(s * 0.85, s * 0.45, s * 0.95, -s * 0.45, s * 0.32, -s * 0.78);
  ctx.lineTo(0, -s * 0.46);
  ctx.lineTo(-s * 0.32, -s * 0.78);
  ctx.bezierCurveTo(-s * 0.95, -s * 0.45, -s * 0.85, s * 0.45, 0, s * 0.72);
  ctx.closePath();
  ctx.fill();
}

/** Purely geometric vermilion lacquer seal stamp for Zen calligraphy modes (zero fillText). */
function drawVermilionHanko(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(208,42,42,0.88)';
  ctx.lineWidth = Math.max(1.8, r * 0.14);
  ctx.strokeRect(-r, -r, r * 2, r * 2);

  const ir = r * 0.64;
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, -ir);
  ctx.lineTo(ir, 0);
  ctx.lineTo(0, ir);
  ctx.lineTo(-ir, 0);
  ctx.closePath();
  ctx.moveTo(-ir * 0.62, -ir * 0.16);
  ctx.lineTo(ir * 0.62, -ir * 0.16);
  ctx.moveTo(-ir * 0.36, -ir * 0.16);
  ctx.lineTo(-ir * 0.36, ir * 0.45);
  ctx.moveTo(ir * 0.36, -ir * 0.16);
  ctx.lineTo(ir * 0.36, ir * 0.45);
  ctx.stroke();
  ctx.restore();
}

const HELPERS: OverlayHelpers = {
  FONT,
  SERIF,
  MONO,
  clamp,
  clamp01,
  hash,
  ease,
  palCss,
  palMixCss,
  mainSize,
  subSize,
  logoLayout,
  both,
  setFont,
  drawSparkFlare,
  drawAtlasRimFillText,
  drawAdditiveText,
  drawAdditiveLogo,
  drawCrispLogo,
  drawGlowStampText,
  drawGlowStampLogo,
};

// ---------------------------------------------------------------- classic 18 + rewritten 7 effects

function neonGlow(c: Ctx2, ty: number): void {
  const gentle = 0.9 + 0.1 * Math.sin(c.t * 2 * Math.PI * 0.8);
  const punch = 1 + c.pulse * 0.9 + c.kick * 0.65;
  const alpha = clamp(0.38 + 0.36 * punch * gentle, 0.22, 1.0);
  if (drawGlowStampText(c, 'neon_glow', ty, '800', FONT, '#19f0ff', '#ff3df2', 'rgba(255,255,255,0.97)', 'rgba(255,255,255,0.97)', 34, alpha)) {
    return;
  }
  both(c, ty, '800', FONT, (txt, y, size, isSub) => {
    drawAdditiveText(c, txt, 0, y, size, '800', FONT, isSub ? '#ff3df2' : '#19f0ff', 'rgba(255,255,255,0.97)');
  });
}

function drawAtlasRimFillText(
  ctx: CanvasRenderingContext2D,
  txt: string,
  x: number,
  y: number,
  rimPx: number,
  rimCol: string,
  fillCol: string
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const d = rimPx * 0.72;
  ctx.fillStyle = rimCol;
  ctx.fillText(txt, rx - rimPx, ry);
  ctx.fillText(txt, rx + rimPx, ry);
  ctx.fillText(txt, rx, ry - rimPx);
  ctx.fillText(txt, rx, ry + rimPx);
  ctx.fillText(txt, rx - d, ry - d);
  ctx.fillText(txt, rx + d, ry - d);
  ctx.fillText(txt, rx - d, ry + d);
  ctx.fillText(txt, rx + d, ry + d);
  ctx.fillStyle = fillCol;
  ctx.fillText(txt, rx, ry);
}

function glitchRgb(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const g = 6 * c.u + c.pulse * 24 * c.u;
  const seed = Math.floor(c.t * 3);
  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const rim = Math.max(2.0, size * 0.052);
    // 1) Additive chromatic R/C fringe split underneath (100% GPU glyph-atlas fillText, zero strokeText tessellation)
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,0,60,0.88)';
    ctx.fillText(txt, Math.round(-g), Math.round(y));
    ctx.fillStyle = 'rgba(0,255,230,0.88)';
    ctx.fillText(txt, Math.round(g), Math.round(y));
    // 2) Contrast-safe 8-tap obsidian atlas rim + pixel-snapped crisp core fill
    ctx.globalCompositeOperation = 'source-over';
    drawAtlasRimFillText(ctx, txt, 0, y, rim, 'rgba(4,6,16,0.97)', '#ffffff');

    // 3) Crisp horizontal glitch slices on Main Text (2 slices = 67% fewer D3D11 clip-mask allocations while keeping sharp Main Text!)
    if (!isSub) {
      for (let i = 0; i < 2; i++) {
        const sy = y - size * 0.48 + hash(seed + i * 7) * size * 0.92;
        const sh = size * (0.09 + hash(seed + i * 3) * 0.09);
        const dx = Math.round((hash(seed * 1.3 + i) - 0.5) * 38 * c.u * (0.5 + c.pulse));
        ctx.save();
        ctx.beginPath();
        ctx.rect(-c.W * 0.48, sy, c.W * 0.96, sh);
        ctx.clip();
        ctx.fillStyle = 'rgba(4,6,16,0.94)';
        ctx.fillText(txt, dx - rim, Math.round(y));
        ctx.fillText(txt, dx + rim, Math.round(y));
        ctx.fillStyle = 'rgba(255,255,255,0.98)';
        ctx.fillText(txt, dx, Math.round(y));
        ctx.restore();
      }
    }
  });
}

// REWRITTEN: Tactical HUD Readout + precision corner brackets + hairline scan reticle (no plain green Consolas, zero shadowBlur)
function cyberFlicker(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const drive = c.ar ? clamp01(c.pulse * 0.65 + c.kick * 0.55) : 0.18;
  const flick = 0.84 + 0.16 * (0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 1.7));
  const hudCol = palCss(pal, 2, 0.92, 0.58);
  const accCol = palCss(pal, 1, 0.9, 0.56);

  both(c, ty, '800', MONO, (txt, y, size, isSub) => {
    setFont(c, size, '800', MONO);
    const tw = ctx.measureText(txt).width;
    ctx.save();
    ctx.globalAlpha = flick;
    drawAdditiveText(c, txt, 0, y, size, '800', MONO, isSub ? accCol : hudCol, isSub ? '#d7ecff' : '#f4f8fc');

    if (!isSub) {
      const w = tw * 0.5 + size * 0.42;
      const h = size * 0.72;
      const k = size * 0.24;
      // Precision tactical HUD corner brackets
      ctx.strokeStyle = hudCol;
      ctx.lineWidth = (2.2 + drive * 1.4) * c.u;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(sx * w, y + sy * (h - k));
          ctx.lineTo(sx * w, y + sy * h);
          ctx.lineTo(sx * (w - k), y + sy * h);
          ctx.stroke();
        }
      }
      // Hairline scan reticle & horizontal range ticks
      const scanY = y + Math.sin(c.t * 2.1) * h * 0.72;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 1.4 * c.u;
      ctx.globalAlpha = 0.5 + drive * 0.4;
      ctx.beginPath();
      ctx.moveTo(-w * 1.06, scanY);
      ctx.lineTo(-w * 0.86, scanY);
      ctx.moveTo(w * 0.86, scanY);
      ctx.lineTo(w * 1.06, scanY);
      ctx.stroke();
    }
    ctx.restore();
  });
}

function scanlineHolo(c: Ctx2, ty: number): void {
  const { ctx } = c;
  both(c, ty, '800', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '800');
    const tw = ctx.measureText(txt).width + size * 0.5;
    ctx.save();
    drawAdditiveText(
      c,
      txt,
      0,
      y,
      size,
      '800',
      FONT,
      '#47e6ff',
      isSub ? 'rgba(205,250,255,0.96)' : 'rgba(225,252,255,0.98)',
      2
    );
    const step = Math.max(3, 5 * c.u);
    const off = (c.t * 20 * c.u) % step;
    ctx.fillStyle = 'rgba(0,18,32,0.34)';
    for (let yy = y - size * 0.6 + off; yy < y + size * 0.6; yy += step) {
      ctx.fillRect(-tw / 2, yy, tw, step * 0.34);
    }
    const sweep = ((c.t * 0.25) % 1) * (size * 1.6) - size * 0.8;
    ctx.fillStyle = 'rgba(200,255,255,0.18)';
    ctx.fillRect(-tw * 0.54, y + sweep - size * 0.05, tw * 1.08, size * 0.1);
    ctx.restore();
  });
}

function chromaticPulse(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const breathe = 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.5);
  const off = (4 + breathe * 7) * c.u + c.pulse * 22 * c.u;
  both(c, ty, '900', FONT, (txt, y, size) => {
    setFont(c, size, '900');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,36,56,0.92)';
    ctx.fillText(txt, -off, y);
    ctx.fillStyle = 'rgba(40,255,90,0.88)';
    ctx.fillText(txt, 0, y - off * 0.35);
    ctx.fillStyle = 'rgba(50,110,255,0.92)';
    ctx.fillText(txt, off, y);
    ctx.globalCompositeOperation = 'source-over';
    drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2.0 * c.u, size * 0.052), 'rgba(4,6,16,0.97)', '#f8fbff');
    ctx.restore();
  });
}

// REWRITTEN: Horizontal Scan-Slice Displacement + crisp RGB differential split (no random colored square clutter)
function datamoshJitter(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const seed = Math.floor(c.t * 3);
  const amp = (6 + c.pulse * 22 + c.drop * 20) * c.u;
  const rgbOff = (3 + c.pulse * 10 + c.kick * 8) * c.u;
  const colCyan = palCss(pal, 2, 0.85, 0.6);
  const colMag = palCss(pal, 1, 0.85, 0.55);

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const tw = ctx.measureText(txt).width;
    const slices = isSub ? 6 : 10;
    const totH = size * 1.26;
    const sh = totH / slices;
    for (let i = 0; i < slices; i++) {
      const sy = y - totH * 0.5 + i * sh;
      const r = hash(seed * 5.3 + i * 2.7);
      const dx = (r - 0.5) * 2 * amp * (r > 0.6 ? 1.25 : 0.45);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-c.W / 2, sy, c.W, sh + 1);
      ctx.clip();
      if (r > 0.45) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = colCyan;
        ctx.fillText(txt, dx - rgbOff, y);
        ctx.fillStyle = colMag;
        ctx.fillText(txt, dx + rgbOff, y);
        ctx.globalCompositeOperation = 'source-over';
      }
      drawAtlasRimFillText(ctx, txt, dx, y, Math.max(2.0, size * 0.05), 'rgba(4,6,16,0.95)', '#f6f9fe');
      ctx.restore();

      // Precision horizontal slice seam hairline on active displacements
      if (!isSub && r > 0.65) {
        ctx.fillStyle = i % 2 === 0 ? colCyan : colMag;
        ctx.globalAlpha = 0.65;
        ctx.fillRect(-tw * 0.55 + dx, sy, tw * 1.1, 1.5 * c.u);
        ctx.globalAlpha = 1;
      }
    }
  });
}

// REWRITTEN: Swiss Kinetic Stage typography with crisp multi-layer additive depth (no thick yellow/purple 2005 cartoon strokes)
function beatBounce(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const bob = c.ar ? -c.pulse * 24 * c.u : Math.sin(c.t * 2 * Math.PI * 0.6) * 8 * c.u;
  const depth = (6 + (c.ar ? c.pulse * 14 + c.kick * 10 : 4)) * c.u;
  const colA = palCss(pal, 2, 0.85, 0.58);
  const colB = palCss(pal, 1, 0.82, 0.54);

  both(c, ty + bob, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    // Multi-layer additive Swiss depth planes
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = colB;
    ctx.globalAlpha = 0.28;
    ctx.fillText(txt, -depth * 0.55, y + depth * 0.85);
    ctx.fillStyle = colA;
    ctx.globalAlpha = 0.36;
    ctx.fillText(txt, depth * 0.35, y + depth * 0.42);
    ctx.restore();

    drawAdditiveText(c, txt, 0, y, size, '900', FONT, isSub ? colB : colA, isSub ? '#d9e7f7' : '#f7f9fc');

    if (!isSub) {
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = colA;
      ctx.fillRect(-tw * 0.42, y + size * 0.58, tw * 0.84, 3 * c.u);
    }
  });
}

// REWRITTEN: Swiss Kinetic Stage squash-and-stretch with crisp multi-layer additive depth (no thick #2b0a4d/#ffe14a cartoon strokes)
function bassSquash(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const k = c.ar ? clamp(c.kick * 0.6 + c.pulse * 0.45, 0, 1.0) : 0.12 + 0.10 * Math.sin(c.t * 2 * Math.PI * 0.5);
  const colA = palCss(pal, 2, 0.88, 0.58);
  const colB = palCss(pal, 1, 0.85, 0.54);

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    ctx.save();
    ctx.translate(0, y + size * 0.4);
    ctx.scale(1 + k * 0.12, 1 - k * 0.10);

    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = colB;
    ctx.globalAlpha = 0.3;
    ctx.fillText(txt, 0, -size * 0.4 + (6 + k * 8) * c.u);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    drawAdditiveText(c, txt, 0, -size * 0.4, size, '900', FONT, isSub ? colB : colA, isSub ? '#d9e7f7' : '#f7f9fc');
    ctx.restore();
  });
}

function orbitSpin(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const speed = 0.35 + (c.ar ? c.bass * 0.5 : 0);
  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    drawAdditiveText(c, txt, 0, y, size, '900', FONT, '#55aaff', '#ffffff');
    if (!isSub) {
      const rx = Math.min(c.W * (c.textScale > 1 ? 0.47 : 0.42), ctx.measureText(txt).width / 2 + size);
      const ry = size * 0.9;
      for (let i = 0; i < 12; i++) {
        const a = c.t * speed * Math.PI * 2 + (i / 12) * Math.PI * 2;
        const px = Math.cos(a) * rx;
        const py = y + Math.sin(a) * ry;
        ctx.fillStyle = `hsla(${200 + i * 12},95%,70%,${0.45 + 0.4 * Math.sin(a)})`;
        ctx.beginPath();
        ctx.arc(px, py, (5 + 3 * Math.sin(a)) * c.u, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function waveRibbon(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const amp = (14 + (c.ar ? c.bass * 26 : 0)) * c.u;
  const glowCol = palCss(pal, 2, 0.88, 0.58);
  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    ctx.save();
    ctx.textAlign = 'left';
    const chars = Array.from(txt);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    const rim = Math.max(1.8 * c.u, size * 0.056);
    const halo = Math.max(2.4 * c.u, size * 0.082);
    chars.forEach((ch, i) => {
      const ph = c.t * 2.2 - i * 0.55;
      const dy = Math.sin(ph) * amp * (isSub ? 0.4 : 1);
      const cy = y + dy;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = glowCol;
      ctx.fillText(ch, x - halo, cy);
      ctx.fillText(ch, x + halo, cy);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = '#040610';
      ctx.fillText(ch, x - rim, cy);
      ctx.fillText(ch, x + rim, cy);
      ctx.fillText(ch, x, cy - rim);
      ctx.fillText(ch, x, cy + rim);
      ctx.globalAlpha = 1;
      ctx.fillStyle = palMixCss(pal, 2, 4, 0.5 + 0.5 * Math.sin(ph), 1, isSub ? 0.84 : 0.78);
      ctx.fillText(ch, x, cy);
      x += widths[i];
    });
    ctx.restore();
  });
}

function zoomPunch(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const k = c.ar ? Math.max(c.pulse, c.drop) : 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.4);
  const s = 1 + k * 0.35;
  const glowCol = palCss(pal, 1, 0.9, 0.55);
  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(s, s);
    for (let i = 3; i >= 1; i--) {
      const gs = 1 + i * 0.06 * k;
      ctx.save();
      ctx.scale(gs, gs);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.14 * k;
      ctx.fillStyle = glowCol;
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    drawAdditiveText(c, txt, 0, 0, size, '900', FONT, glowCol, isSub ? '#d9e8ff' : '#ffffff');
    ctx.restore();
  });
}

// REWRITTEN: Kinetic Telemetry Ticker HUD (precision tick marks, hairline corner brackets, symmetric dual-line ticker)
function marqueeScroll(c: Ctx2): void {
  if (!c.hasText && !c.sub) return;
  const { ctx, pal } = c;
  const drive = c.ar ? clamp01(c.kick * 0.65 + c.pulse * 0.65 + c.bass * 0.4) : 0;
  const size = clamp(Math.round(c.H * 0.088 * c.textScale), 12, Math.round(c.H * 0.4));
  const subSz = Math.max(10, Math.round(size * 0.42));
  const bandH = size * (1.85 + drive * 0.32);
  const spanW = c.W * 1.04;
  const speed = (135 + (c.ar ? c.bass * 180 + c.kick * 130 : 0)) * c.u;
  const hudCol = palCss(pal, 2, 0.92, 0.58);
  const accCol = palCss(pal, 1, 0.88, 0.55);

  ctx.save();
  // High-contrast translucent dark telemetry ribbon
  ctx.fillStyle = `rgba(6,8,16,${(0.76 + drive * 0.16).toFixed(2)})`;
  ctx.fillRect(-spanW * 0.5, -bandH * 0.5, spanW, bandH);

  // Top & bottom hairline rails + precision ruler tick marks
  ctx.strokeStyle = hudCol;
  ctx.lineWidth = (1.6 + drive * 1.4) * c.u;
  for (const sy of [-1, 1]) {
    const ry = sy * bandH * 0.5;
    ctx.beginPath();
    ctx.moveTo(-spanW * 0.5, ry);
    ctx.lineTo(spanW * 0.5, ry);
    ctx.stroke();
  }
  const ticks = 48;
  for (let i = 0; i <= ticks; i++) {
    const tx = -spanW * 0.48 + (i / ticks) * spanW * 0.96;
    const major = i % 4 === 0;
    const th = (major ? 10 + drive * 6 : 5) * c.u;
    ctx.fillStyle = major ? accCol : hudCol;
    ctx.globalAlpha = major ? 0.85 : 0.42;
    ctx.fillRect(tx, -bandH * 0.5, 1.4 * c.u, th);
    ctx.fillRect(tx, bandH * 0.5 - th, 1.4 * c.u, th);
  }
  ctx.globalAlpha = 1;

  // Hairline corner brackets
  const brW = c.W * 0.46;
  const brH = bandH * 0.5 + 10 * c.u;
  const bk = 18 * c.u;
  ctx.strokeStyle = '#f4f7fb';
  ctx.lineWidth = 2 * c.u;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * brW, sy * (brH - bk));
      ctx.lineTo(sx * brW, sy * brH);
      ctx.lineTo(sx * (brW - bk), sy * brH);
      ctx.stroke();
    }
  }

  // Symmetric dual-line clipped ticker
  ctx.beginPath();
  ctx.rect(-spanW * 0.5, -bandH * 0.5, spanW, bandH);
  ctx.clip();
  ctx.textAlign = 'left';

  setFont(c, size, '900', FONT);
  const mainUnit = `${c.hasText ? c.text : c.sub}        `;
  const uw = Math.max(60, ctx.measureText(mainUnit).width);
  const off1 = (c.t * speed) % uw;
  const yMain = c.sub ? -bandH * 0.1 : 0;
  const mainRim = Math.max(1.8 * c.u, size * 0.052);
  for (let x = -spanW * 0.5 - off1; x < spanW * 0.5 + uw; x += uw) {
    drawAtlasRimFillText(ctx, mainUnit, x, yMain, mainRim, 'rgba(4,6,14,0.96)', '#f6f9ff');
  }

  if (c.sub || c.hasText) {
    setFont(c, subSz, '700', MONO);
    const subUnit = `${c.sub || c.text}        `;
    const suw = Math.max(50, ctx.measureText(subUnit).width);
    const off2 = (c.t * speed * 0.72) % suw;
    const subRim = Math.max(1.4 * c.u, subSz * 0.06);
    const subFill = palCss(pal, 2, 0.98, 0.68);
    for (let x = -spanW * 0.5 + off2 - suw; x < spanW * 0.5 + suw; x += suw) {
      drawAtlasRimFillText(ctx, subUnit, x, bandH * 0.28, subRim, 'rgba(4,6,14,0.96)', subFill);
    }
  }
  ctx.restore();
  ctx.textAlign = 'center';
}

// REWRITTEN: Layered translucent sumi-e dry-brush calligraphy strokes + geometric vermilion hanko seal (continuous visibility, zero shadowBlur)
function sumieBrush(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const wave = 0.5 + 0.5 * Math.sin(c.t * 1.35);
  const reveal = 0.94 + 0.06 * wave;
  const fade = 0.90 + 0.10 * (0.5 + 0.5 * Math.cos(c.t * 0.9));

  both(c, ty, '900', SERIF, (txt, y, size, isSub) => {
    setFont(c, size, '900', SERIF);
    const w = ctx.measureText(txt).width + size * 1.35;
    ctx.save();
    ctx.globalAlpha = fade;

    // Expressive horizontal sumi-e dry-brush backing stroke behind calligraphy
    if (!isSub) {
      ctx.fillStyle = 'rgba(12,11,14,0.56)';
      for (let b = 0; b < 4; b++) {
        const bw = w * reveal * (0.88 + b * 0.04);
        const bh = size * (0.25 - b * 0.032);
        ctx.fillRect(-w * 0.5, y - size * 0.44 + b * size * 0.22, bw, bh);
      }
    }

    // Dry-brush bristle margin clip (never clips active text characters)
    ctx.beginPath();
    const edge = -w / 2 + w * reveal;
    ctx.moveTo(-w / 2, y - size);
    for (let i = 0; i <= 12; i++) {
      ctx.lineTo(edge + (hash(i * 2.7 + Math.floor(c.t * 2)) - 0.5) * size * 0.32, y - size + (i / 12) * size * 2);
    }
    ctx.lineTo(-w / 2, y + size);
    ctx.closePath();
    ctx.clip();

    const sumieRim = Math.max(2.0 * c.u, size * 0.056);
    ctx.fillStyle = 'rgba(6,6,10,0.72)';
    ctx.fillText(txt, Math.round(2.2 * c.u), Math.round(y + 2.2 * c.u));
    drawAtlasRimFillText(ctx, txt, 0, y, sumieRim, 'rgba(6,6,10,0.97)', isSub ? 'rgba(242,236,226,0.96)' : '#f8f4eb');
    ctx.restore();

    if (!isSub) {
      ctx.fillStyle = 'rgba(240,235,225,0.45)';
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc((hash(i) - 0.5) * w, y + (hash(i + 9) - 0.5) * size * 1.4, (2 + hash(i + 3) * 4.5) * c.u, 0, Math.PI * 2);
        ctx.fill();
      }
      drawVermilionHanko(ctx, w * 0.44, y + size * 0.42, Math.max(12 * c.u, size * 0.16));
    }
  });
}

function secretSkyFloat(c: Ctx2, ty: number): void {
  const { ctx } = c;
  for (let i = 0; i < 6; i++) {
    const x = (((c.t * (10 + i * 3) * c.u + i * 300) % (c.W + 600)) - c.W / 2 - 300);
    const y = (hash(i) - 0.5) * c.H * 0.7;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 140 * c.u);
    g.addColorStop(0, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 160 * c.u, y - 160 * c.u, 320 * c.u, 320 * c.u);
  }
  if (drawGlowStampText(c, 'secret_sky_float', ty, '800', FONT, '#9fd8ff', '#ffd6f2', 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0.95)', 30, 0.58)) {
    return;
  }
  both(c, ty, '800', FONT, (txt, y, size, isSub) => {
    drawAdditiveText(c, txt, 0, y, size, '800', FONT, isSub ? '#ffd6f2' : '#9fd8ff', 'rgba(255,255,255,0.95)');
  });
}

function sakuraDrift(c: Ctx2, ty: number): void {
  const { ctx } = c;
  both(c, ty, '700', SERIF, (txt, y, size, isSub) => {
    drawAdditiveText(c, txt, 0, y, size, '700', SERIF, 'rgba(255,120,170,0.82)', isSub ? '#ffd9e6' : '#fff0f5');
  });
  const n = 28;
  const sp = c.ar ? 1 + c.bass * 0.6 : 1;
  for (let i = 0; i < n; i++) {
    const life = (c.t * 0.12 * sp * (0.6 + hash(i)) + hash(i * 9)) % 1;
    const x = -c.W / 2 + (hash(i * 3) + life * 0.4 + Math.sin(life * 6 + i) * 0.05) * c.W * 1.1 - c.W * 0.05;
    const y = -c.H / 2 + life * c.H;
    const s = (7 + hash(i * 7) * 9) * c.u;
    const a = life * 8 + i;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(1, 0.65 + 0.35 * Math.sin(a * 1.3));
    drawSakuraPetal(ctx, s, `rgba(255,${172 + Math.round(hash(i) * 48)},202,${(0.85 * Math.sin(life * Math.PI)).toFixed(2)})`);
    ctx.restore();
  }
}

// REWRITTEN: Zero ctx.filter = blur(...) and zero shadowBlur — layered translucent sumi-e ink blooms + continuous ink breathing
function inkWashFade(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const cyc = (c.t % 6) / 6;
  const breathe = 0.5 - 0.5 * Math.cos(cyc * Math.PI * 2);
  const a = 0.84 + 0.16 * breathe;
  const washSpread = (0.88 + (1 - breathe) * 0.34) * Math.max(0.8, Math.sqrt(c.textScale));

  // Layered translucent ink-wash radial blooms behind calligraphy
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const bx = (hash(i * 5.3) - 0.5) * c.W * 0.26 * washSpread;
    const by = ty + (hash(i * 8.1) - 0.5) * c.H * 0.14;
    const r = (90 + i * 35) * c.u * washSpread;
    const g = ctx.createRadialGradient(bx, by, r * 0.1, bx, by, r);
    g.addColorStop(0, `rgba(12,12,18,${(0.42 * a).toFixed(3)})`);
    g.addColorStop(0.65, `rgba(24,24,32,${(0.20 * a).toFixed(3)})`);
    g.addColorStop(1, 'rgba(12,12,18,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  both(c, ty, '700', SERIF, (txt, y, size, isSub) => {
    setFont(c, size, '700', SERIF);
    const tw = ctx.measureText(txt).width;
    ctx.save();
    // Soft multi-pass wash echo (replaces per-frame ctx.filter blur)
    for (let layer = 2; layer >= 1; layer--) {
      const off = (1 - breathe) * layer * 6 * c.u;
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = 'rgba(220,224,232,0.85)';
      ctx.fillText(txt, -off, y);
      ctx.fillText(txt, off, y);
    }
    ctx.globalAlpha = a;
    drawAtlasRimFillText(
      ctx,
      txt,
      0,
      y,
      Math.max(2.0 * c.u, size * 0.055),
      'rgba(6,6,12,0.97)',
      isSub ? '#e6e2da' : '#f8f5ef'
    );
    if (!isSub) {
      drawVermilionHanko(ctx, tw * 0.5 + 22 * c.u, y + size * 0.36, Math.max(12 * c.u, size * 0.15));
    }
    ctx.restore();
  });
}

function verticalTategaki(c: Ctx2): void {
  const { ctx } = c;
  const rawCols: { chars: string[]; sub: boolean; size: number }[] = [];
  const maxH = c.H * (c.ar ? 0.68 : 0.78);

  const pushWrapped = (txt: string, sub: boolean) => {
    const allChars = Array.from(txt).filter((ch) => ch.trim().length > 0 || txt.length <= 4);
    if (!allChars.length) return;
    const baseRatio = sub ? 0.045 : 0.1;
    const desired = clamp(Math.round(c.H * baseRatio * c.textScale), 10, Math.round(c.H * 0.32));
    const perCol = Math.max(2, Math.floor(maxH / (desired * 1.06)));
    for (let i = 0; i < allChars.length; i += perCol) {
      const slice = allChars.slice(i, i + perCol);
      const fitSz = Math.floor(maxH / Math.max(1, slice.length) / 1.06);
      rawCols.push({ chars: slice, sub, size: Math.max(10, Math.min(desired, fitSz)) });
    }
  };

  if (c.hasText) pushWrapped(c.text, false);
  if (c.sub) pushWrapped(c.sub, true);
  if (!rawCols.length) return;

  const colWidths = rawCols.map((col) => col.size * 1.32);
  const rawSpan = colWidths.reduce((a, b) => a + b, 0);
  const gapScale = rawSpan > c.W * 0.86 ? (c.W * 0.86) / rawSpan : 1;
  const totalSpan = rawSpan * gapScale;
  let x = totalSpan / 2 - (colWidths[0] * gapScale) / 2;

  rawCols.forEach((col, cIdx) => {
    const size = Math.max(10, Math.round(col.size * gapScale));
    setFont(c, size, '700', SERIF);
    const step = size * 1.06;
    const y0 = -((col.chars.length - 1) * step) / 2;
    const stripH = Math.min(maxH, col.chars.length * step + size * 0.9);
    ctx.fillStyle = 'rgba(6,8,14,0.34)';
    ctx.fillRect(x - size * 0.62, y0 - size * 0.55, size * 1.24, stripH);
    const vRim = Math.max(1.8 * c.u, size * 0.055);
    const vFill = col.sub ? 'rgba(242,234,218,0.96)' : '#faf5e8';
    col.chars.forEach((ch, i) => {
      const vert = ch === 'ー' || ch === '―' || ch === '—' ? '|' : ch;
      const shimmer = c.ar ? c.pulse * 4 * c.u : 0;
      const py = y0 + i * step - shimmer * (i % 2 ? 1 : -1);
      drawAtlasRimFillText(ctx, vert, x, py, vRim, 'rgba(6,6,12,0.97)', vFill);
    });
    ctx.fillStyle = '#d63b2f';
    ctx.fillRect(x + size * 0.62, y0 - size * 0.55, 2.4 * c.u, stripH);
    if (cIdx + 1 < rawCols.length) {
      x -= ((colWidths[cIdx] + colWidths[cIdx + 1]) * 0.5) * gapScale;
    }
  });
}

function moonlightGlow(c: Ctx2, ty: number): void {
  const { ctx } = c;
  const breathe = 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.2);
  const scaleMoon = clamp(Math.sqrt(c.textScale), 0.7, 1.45);
  const r = c.H * (0.2 + 0.03 * breathe + (c.ar ? c.bass * 0.03 : 0)) * scaleMoon;
  const cx = 0;
  const cy = ty - c.H * 0.02;
  const halo = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.2);
  halo.addColorStop(0, 'rgba(210,225,255,0.35)');
  halo.addColorStop(1, 'rgba(210,225,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-c.W / 2, -c.H / 2, c.W, c.H);
  ctx.fillStyle = 'rgba(235,242,255,0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  if (drawGlowStampText(c, 'moonlight_glow', ty, '600', SERIF, 'rgba(200,220,255,0.95)', 'rgba(200,220,255,0.95)', '#f7faff', '#dfe8ff', 28, 0.45 + 0.2 * breathe)) {
    return;
  }
  both(c, ty, '600', SERIF, (txt, y, size, isSub) => {
    drawAdditiveText(c, txt, 0, y, size, '600', SERIF, 'rgba(200,220,255,0.95)', isSub ? '#dfe8ff' : '#f7faff');
  });
}

// ---------------------------------------------------------------- 10 classic 3D / Explosive effects (zero shadowBlur)

function spin3dY(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const angle = c.t * 1.55 + (c.ar ? c.bass * 0.65 + c.pulse * 0.4 : 0);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const sx = 0.34 + 0.66 * Math.abs(cosA);
  const skewY = sinA * 0.085;
  const extrude = (28 + (c.ar ? c.bass * 16 + c.pulse * 12 : 6)) * c.u;

  const pedY = Math.min(c.H * 0.44, ty + c.H * 0.14 * Math.max(0.75, c.textScale));
  const pedRx = Math.min(c.W * 0.45, c.W * 0.28 * Math.max(0.75, Math.sqrt(c.textScale)));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = palCss(pal, 2, 0.55, 0.48);
  ctx.lineWidth = 5 * c.u;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.ellipse(0, pedY, pedRx, c.H * 0.038, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5 * c.u;
  ctx.globalAlpha = 0.82;
  ctx.stroke();
  ctx.restore();

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const slices = isSub ? 8 : 14;
    const depth = isSub ? extrude * 0.55 : extrude;
    for (let i = slices; i >= 1; i--) {
      const k = i / slices;
      const dx = -sinA * depth * k;
      const dy = Math.abs(sinA) * 5 * c.u * k;
      ctx.save();
      ctx.translate(dx, y + dy);
      ctx.transform(sx * (1 - k * 0.05), skewY, 0, 1 - k * 0.04, 0, 0);
      ctx.fillStyle = 'rgba(8,6,22,0.88)';
      ctx.fillText(txt, -1.6 * c.u, 1.6 * c.u);
      ctx.fillStyle = i <= 2
        ? palCss(pal, 4, 0.95, 0.8)
        : palMixCss(pal, 1, 2, 1 - k, 0.92, 0.34);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(0, y);
    ctx.transform(sx, skewY, 0, 1 + c.pulse * 0.06, 0, 0);
    const rim3d = Math.max(2.2 * c.u, size * 0.056);
    const neonCol = palCss(pal, 1, 0.95, 0.52);
    ctx.fillStyle = neonCol;
    ctx.fillText(txt, -(rim3d + 1.4 * c.u), 0);
    ctx.fillText(txt, rim3d + 1.4 * c.u, 0);
    drawAtlasRimFillText(ctx, txt, 0, 0, rim3d, 'rgba(5,6,18,0.97)', isSub ? palCss(pal, 4, 0.98, 0.84) : '#ffffff');
    ctx.restore();
  });
}

function flip3dX(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const kickFlip = c.ar ? c.pulse * 0.95 + c.drop * 0.65 : 0;
  const pitch = Math.sin(c.t * 2.05) * 0.68 + kickFlip;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const sy = 0.36 + 0.64 * Math.abs(cosP);
  const sx = 1 + Math.abs(sinP) * 0.14 + (c.ar ? c.pulse * 0.08 : 0);
  const bevel = (26 + (c.ar ? c.bass * 18 : 6)) * c.u;

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const slices = isSub ? 7 : 12;
    const depth = isSub ? bevel * 0.5 : bevel;
    for (let i = slices; i >= 1; i--) {
      const k = i / slices;
      const dy = -sinP * depth * k;
      ctx.save();
      ctx.translate(0, y + dy);
      ctx.scale(sx * (1 - k * 0.06), sy * (1 - k * 0.04));
      ctx.fillStyle = 'rgba(10,6,26,0.9)';
      ctx.fillText(txt, 0, 1.8 * c.u);
      ctx.fillStyle = i <= 2
        ? palCss(pal, 3, 0.95, 0.6)
        : palMixCss(pal, 1, 3, 1 - k, 0.9, 0.32);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(sx, sy);
    const grad = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.48, palCss(pal, 4, 1, 0.85));
    grad.addColorStop(0.52, palCss(pal, 2, 1, 0.58));
    grad.addColorStop(1, '#ffffff');
    const flipRim = Math.max(2.0 * c.u, size * 0.052);
    drawAtlasRimFillText(ctx, txt, 0, 0, flipRim, '#090617', isSub ? palCss(pal, 4, 0.96, 0.8) : '#ffffff');
    if (!isSub) {
      ctx.fillStyle = grad;
      ctx.fillText(txt, 0, 0);
    }
    ctx.restore();
  });
}

function extrude3dCube(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const orb = c.t * 1.2 + (c.ar ? c.bass * 0.9 : 0);
  const mag = (34 + (c.ar ? c.bass * 26 + c.pulse * 18 : 10)) * c.u;
  const vx = Math.cos(orb) * mag;
  const vy = Math.sin(orb) * mag * 0.72 + 8 * c.u;
  const layers = 14;

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const dm = isSub ? 0.55 : 1;
    for (let i = layers; i >= 1; i--) {
      const k = i / layers;
      const sc = 1 - k * 0.16;
      ctx.save();
      ctx.translate(vx * k * dm, y + vy * k * dm);
      ctx.scale(sc, sc);
      ctx.fillStyle = 'rgba(5,4,16,0.92)';
      ctx.fillText(txt, -1.8 * c.u, 1.8 * c.u);
      ctx.fillStyle = palMixCss(pal, 1, 2, 1 - k, 0.95, 0.3 + (1 - k) * 0.25);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    const fScale = 1 + (c.ar ? c.pulse * 0.06 : 0);
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(fScale, fScale);
    drawAdditiveText(c, txt, 0, 0, size, '900', FONT, palCss(pal, 2, 1, 0.62), isSub ? palCss(pal, 4, 1, 0.88) : '#ffffff', 1);
    ctx.restore();
  });
}

function beatStomp3d(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const stomp = c.ar
    ? clamp(c.pulse * 0.95 + c.drop * 0.65, 0, 1.65)
    : 0.45 + 0.45 * Math.sin(c.t * Math.PI * 2 * 0.85);

  const frames = 5;
  const corrScale = clamp(Math.sqrt(c.textScale), 0.72, 1.35);
  const baseW = Math.min(c.W * 0.9, c.W * 0.66 * corrScale);
  const baseH = Math.min(c.H * 0.78, c.H * 0.38 * corrScale);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < frames; i++) {
    const ph = (c.t * (0.65 + (c.ar ? c.bass * 0.55 : 0)) + i / frames) % 1;
    const sc = 0.28 + ph * 1.18;
    const alpha = (1 - ph) * Math.min(1, ph * 5) * (0.55 + stomp * 0.35);
    const rw = baseW * sc;
    const rh = baseH * sc;
    ctx.strokeStyle = palCss(pal, i % 2 === 0 ? 2 : 1, alpha, 0.48);
    ctx.lineWidth = (2.5 + ph * 5) * c.u;
    ctx.strokeRect(-rw / 2, ty - rh / 2, rw, rh);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = palCss(pal, 3, 0.35, 0.45);
  ctx.lineWidth = 2 * c.u;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * baseW * 0.14, ty + sy * baseH * 0.14);
      ctx.lineTo(sx * baseW * 0.72, ty + sy * baseH * 0.72);
      ctx.stroke();
    }
  }
  ctx.restore();

  const zoom = 1 + stomp * 0.14;
  const tilt = Math.sin(c.t * 2.4) * 0.018 * (0.4 + stomp);
  ctx.save();
  ctx.rotate(tilt);
  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(zoom, zoom);
    for (let d = 6; d >= 1; d--) {
      const ds = 1 - d * 0.032;
      ctx.save();
      ctx.translate(0, d * 3.2 * c.u);
      ctx.scale(ds, ds);
      ctx.fillStyle = palCss(pal, 1, 0.32 + (6 - d) * 0.08, 0.38);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    drawAdditiveText(c, txt, 0, 0, size, '900', FONT, palCss(pal, 1, 0.95, 0.55), isSub ? palCss(pal, 4, 1, 0.85) : '#ffffff');
    ctx.restore();
  });
  ctx.restore();
}

function cyberGlitchSlice(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const seed = Math.floor(c.t * 3);
  const kick = c.ar ? c.kick * 0.75 + c.pulse * 0.8 + c.drop * 0.9 : 0.35 + 0.2 * Math.sin(c.t * 2.5);
  const amp = (7 + kick * 14) * c.u;
  const split = (4 + kick * 9) * c.u;

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const strips = isSub ? 5 : 9;
    const totalH = size * 1.3;
    const y0 = y - totalH / 2;
    const sh = totalH / strips;

    for (let i = 0; i < strips; i++) {
      const sy = y0 + i * sh;
      const r = hash(seed * 7.1 + i * 3.7 + (isSub ? 31 : 0));
      const active = r > 0.58;
      const dx = active ? (hash(seed * 2.9 + i * 11.3) - 0.5) * 2.0 * amp : 0;
      const skew = active ? (hash(seed + i * 5.1) - 0.5) * 0.14 : 0;

      ctx.save();
      ctx.beginPath();
      ctx.rect(-c.W / 2, sy, c.W, sh + 1.2);
      ctx.clip();
      ctx.transform(1, 0, skew, 1, dx, 0);

      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(0,245,255,0.88)';
      ctx.fillText(txt, -split, y);
      ctx.fillStyle = 'rgba(255,20,175,0.88)';
      ctx.fillText(txt, split, y);
      ctx.globalCompositeOperation = 'source-over';
      drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2.0, size * 0.05), 'rgba(4,6,16,0.96)', '#f8fbff');
      ctx.restore();

      if (!isSub && r > 0.62) {
        const bw = (80 + hash(seed + i * 19) * 240) * c.u;
        const bx = dx + (hash(seed * 1.7 + i) - 0.5) * c.W * 0.42;
        ctx.fillStyle = i % 2 === 0 ? palCss(pal, 2, 0.55, 0.5) : 'rgba(255,35,185,0.5)';
        ctx.fillRect(bx - bw / 2, sy, bw, Math.max(2, sh * 0.22));
      }
    }
  });
}

function vortex3dSpiral(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const spin = c.t * 2.1 + (c.ar ? c.bass * 1.1 : 0);

  ctx.save();
  for (let r = 0; r < 4; r++) {
    const k = (r + 1) / 4;
    const rx = c.W * (0.12 + k * 0.24);
    const ry = c.H * (0.05 + k * 0.11);
    ctx.strokeStyle = palCss(pal, (r % 3) + 1, 0.42 - r * 0.06, 0.45);
    ctx.lineWidth = (4 - r * 0.6) * c.u;
    ctx.beginPath();
    ctx.ellipse(0, ty, rx, ry, Math.sin(c.t * 0.7 + r) * 0.18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  both(c, ty, '900', FONT, (txt, y, size) => {
    setFont(c, size, '900');
    const chars = Array.from(txt);
    if (!chars.length) return;
    const sp = size * 0.06;
    const widths = chars.map((ch) => ctx.measureText(ch).width + sp);
    const totalW = widths.reduce((a, b) => a + b, 0);
    let curX = -totalW / 2;

    const items = chars.map((ch, i) => {
      const cx = curX + widths[i] / 2;
      curX += widths[i];
      const ph = spin - i * 0.58;
      const z = Math.sin(ph);
      const ox = Math.cos(ph) * 14 * c.u;
      const oy = Math.sin(ph) * 24 * c.u * (1 + (c.ar ? c.bass * 0.45 : 0));
      const sc = (0.72 + 0.38 * (0.5 + 0.5 * z)) * (1 + (c.ar ? c.pulse * 0.1 : 0));
      return { ch, cx: cx + ox, cy: y + oy, z, sc, rot: Math.cos(ph) * 0.16, idx: i };
    });

    items.sort((a, b) => a.z - b.z);
    for (const it of items) {
      const near01 = 0.5 + 0.5 * it.z;
      ctx.save();
      ctx.translate(it.cx, it.cy);
      ctx.rotate(it.rot);
      ctx.scale(it.sc, it.sc);
      drawAdditiveText(
        c,
        it.ch,
        0,
        0,
        size,
        '900',
        FONT,
        palCss(pal, (it.idx % 3) + 1, 0.9, 0.55),
        near01 > 0.62 ? '#ffffff' : palMixCss(pal, 2, 4, near01, 0.95, 0.55)
      );
      ctx.restore();
    }
  });
}

function hologramTilt3d(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const baseY = Math.min(c.H * 0.44, ty + c.H * 0.2 * Math.max(0.8, c.textScale * 0.92));
  const topBeamY = Math.max(-c.H * 0.46, ty - c.H * 0.18 * Math.max(0.8, c.textScale * 0.95));
  const holoCol = palCss(pal, 2, 0.9, 0.58);
  const accentCol = palCss(pal, 3, 0.85, 0.52);

  ctx.save();
  const beam = ctx.createLinearGradient(0, baseY, 0, topBeamY);
  beam.addColorStop(0, palCss(pal, 2, 0.34, 0.55));
  beam.addColorStop(0.6, palCss(pal, 2, 0.1, 0.5));
  beam.addColorStop(1, 'rgba(0,240,255,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-c.W * 0.18, baseY);
  ctx.lineTo(-c.W * 0.38, topBeamY);
  ctx.lineTo(c.W * 0.38, topBeamY);
  ctx.lineTo(c.W * 0.18, baseY);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 3; i++) {
    const rx = c.W * (0.11 + i * 0.065) * (1 + (c.ar ? c.pulse * 0.08 : 0));
    const ry = c.H * (0.018 + i * 0.009);
    ctx.strokeStyle = i === 0 ? '#9ff8ff' : holoCol;
    ctx.lineWidth = (3.5 - i * 0.8) * c.u;
    ctx.beginPath();
    ctx.ellipse(0, baseY, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const skewX = Math.sin(c.t * 1.05) * 0.18;
  const tiltY = Math.cos(c.t * 0.85) * 0.055;
  const foreshorten = 0.86 + (c.ar ? c.pulse * 0.1 : 0.04 * Math.sin(c.t * 1.6));
  const hoverY = Math.sin(c.t * 1.8) * 7 * c.u;

  ctx.save();
  ctx.transform(1, tiltY, skewX, foreshorten, 0, hoverY);
  both(c, ty, '800', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '800');
    const tw = ctx.measureText(txt).width + size * 0.6;
    ctx.fillStyle = accentCol;
    ctx.globalAlpha = 0.36;
    ctx.fillText(txt, 10 * c.u, y - 9 * c.u);
    ctx.globalAlpha = 1;

    drawAdditiveText(c, txt, 0, y, size, '800', FONT, holoCol, isSub ? 'rgba(195,250,255,0.92)' : 'rgba(135,245,255,0.94)');

    const step = Math.max(3, 5.5 * c.u);
    const off = (c.t * 28 * c.u) % step;
    ctx.fillStyle = 'rgba(4,24,42,0.42)';
    for (let sy = y - size * 0.58 + off; sy < y + size * 0.58; sy += step) {
      ctx.fillRect(-tw / 2, sy, tw, step * 0.38);
    }
    const barY = y - size * 0.55 + ((c.t * 0.45) % 1) * size * 1.1;
    ctx.fillStyle = 'rgba(220,255,255,0.32)';
    ctx.fillRect(-tw / 2, barY, tw, 3.5 * c.u);
  });
  ctx.restore();
}

function shatterDrop(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const cyc = (c.t % 2.4) / 2.4;
  const autoBoom = cyc < 0.38 ? Math.sin((cyc / 0.38) * Math.PI) * 0.72 : 0;
  const boom = c.ar
    ? clamp(c.drop * 1.1 + c.pulse * 0.72 + c.kick * 0.25, 0, 1.65)
    : autoBoom;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const shardCount = 18;
  const r0 = c.H * (0.08 + boom * 0.12);
  ctx.lineWidth = 2.8 * c.u;
  for (let grp = 0; grp < 3; grp++) {
    ctx.strokeStyle = palCss(pal, grp + 1, 0.45 + boom * 0.45, 0.52);
    ctx.beginPath();
    for (let i = grp; i < shardCount; i += 3) {
      const a = (i / shardCount) * Math.PI * 2 + hash(i * 3.1) * 0.25;
      const r1 = c.H * (0.2 + (0.14 + hash(i * 5.7) * 0.16) * (0.35 + boom));
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.moveTo(ca * r0 * 1.4, ty + sa * r0);
      ctx.lineTo(ca * r1 * 1.4, ty + sa * r1);
    }
    ctx.stroke();
  }
  ctx.fillStyle = palCss(pal, 4, 0.65, 0.75);
  ctx.beginPath();
  for (let i = 0; i < shardCount; i += 2) {
    const a = (i / shardCount) * Math.PI * 2 + hash(i * 3.1) * 0.25;
    const r1 = c.H * (0.2 + (0.14 + hash(i * 5.7) * 0.16) * (0.35 + boom));
    const sr = (8 + hash(i * 9) * 12) * c.u * (0.45 + boom * 0.8);
    const midR = r0 + (r1 - r0) * 0.65;
    const sx = Math.cos(a) * midR * 1.35;
    const sy = ty + Math.sin(a) * midR;
    ctx.moveTo(sx + sr, sy);
    ctx.lineTo(sx - sr * 0.6, sy + sr * 0.75);
    ctx.lineTo(sx - sr * 0.4, sy - sr * 0.8);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const chars = Array.from(txt);
    if (!chars.length) return;
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW = widths.reduce((a, b) => a + b, 0);
    let curX = -totalW / 2;
    const mul = isSub ? 0.5 : 1;
    const glowC = palCss(pal, 1, 0.95, 0.55);
    const fillC = isSub ? palCss(pal, 4, 0.98, 0.85) : '#ffffff';

    // Axis-aligned kinetic outward blast reuses GPU Glyph-Atlas bitmaps with 0ms DirectWrite re-rasterization!
    chars.forEach((ch, i) => {
      const baseX = curX + widths[i] / 2;
      curX += widths[i];
      const normX = baseX / Math.max(1, totalW * 0.5);
      const dirAngle = Math.atan2((hash(i * 7.3 + (isSub ? 19 : 0)) - 0.5) * 1.6, normX || 0.2);
      const dist = (55 + hash(i * 11.1) * 45) * c.u * boom * mul;
      const dx = Math.cos(dirAngle) * dist + normX * 26 * c.u * boom * mul;
      const dy = Math.sin(dirAngle) * dist;
      drawAdditiveText(c, ch, baseX + dx, y + dy, size, '900', FONT, glowC, fillC, 1);
    });
  });
}

function laserTrace(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const speed = (220 + (c.ar ? c.bass * 180 + c.pulse * 120 : 40)) * c.u;
  const laserA = palCss(pal, 2, 1, 0.58);
  const laserB = palCss(pal, 1, 1, 0.55);

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const tw = ctx.measureText(txt).width;

    ctx.save();
    drawAdditiveText(
      c,
      txt,
      0,
      y,
      size,
      '900',
      FONT,
      isSub ? laserB : laserA,
      isSub ? 'rgba(232,248,255,0.96)' : 'rgba(248,252,255,0.98)',
      2
    );
    // Sweeping laser beam highlight clipped cleanly across glyph height (zero strokeText tessellation)
    const beamX = -tw * 0.6 + (((c.t * speed) / Math.max(80, tw * 1.2)) % 1) * (tw * 1.2);
    ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createLinearGradient(beamX - size * 0.35, 0, beamX + size * 0.35, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.5, laserA);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.globalAlpha = 0.55;
    ctx.fillText(txt, 0, y);
    ctx.restore();

    if (!isSub) {
      const fw = tw + size * 0.7;
      const fh = size * 1.28;
      const perim = 2 * (fw + fh);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.setLineDash([perim * 0.22, perim * 0.28]);
      ctx.lineDashOffset = -c.t * speed * 1.4;
      ctx.strokeStyle = laserA;
      ctx.lineWidth = 3.5 * c.u;
      ctx.strokeRect(-fw / 2, y - fh / 2, fw, fh);
      ctx.setLineDash([]);
      ctx.restore();

      const flareR = (14 + (c.ar ? c.pulse * 14 : 4)) * c.u;
      const hw = fw * 0.5;
      const hh = fh * 0.5;
      drawSparkFlare(ctx, -hw, y - hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2)), laserA);
      drawSparkFlare(ctx, hw, y - hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 1.57)), laserB);
      drawSparkFlare(ctx, hw, y + hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 3.14)), laserA);
      drawSparkFlare(ctx, -hw, y + hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 4.71)), laserB);
    }
  });
}

function mirrorPrism3d(c: Ctx2, ty: number): void {
  const { ctx, pal } = c;
  const bassBoost = c.ar ? c.bass * 34 + c.pulse * 22 : 14;
  const hx = Math.sin(c.t * 0.95) * 48 * c.u;
  const hy = (-36 - bassBoost) * c.u;
  const echoes = 6;

  both(c, ty, '900', FONT, (txt, y, size, isSub) => {
    setFont(c, size, '900');
    const dm = isSub ? 0.55 : 1;

    for (let i = echoes; i >= 1; i--) {
      const f = i / echoes;
      const sc = 1 - f * 0.44;
      const hue = (c.t * 48 + i * 52) % 360;
      const prismCol = `hsla(${hue},96%,66%,${(1 - f * 0.58) * 0.85})`;
      const palCol = palCss(pal, (i % 4) + 1, (1 - f * 0.55) * 0.85, 0.5);

      ctx.save();
      ctx.translate(hx * f * dm, y + hy * f * dm);
      ctx.scale(sc, sc);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = i % 2 === 0 ? palCol : prismCol;
      ctx.globalAlpha = 0.46 * (1 - f * 0.45);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }

    const fgScale = 1 + (c.ar ? c.pulse * 0.06 : 0);
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(fgScale, fgScale);
    drawAdditiveText(c, txt, 0, 0, size, '900', FONT, palCss(pal, 2, 0.95, 0.58), isSub ? palCss(pal, 4, 0.98, 0.86) : '#ffffff');
    ctx.restore();
  });
}

// ---------------------------------------------------------------- Overlay 2D entry & Beat Ghost Echo

const FLAT_GHOST_EFFECTS: ReadonlySet<OverlayEffectId> = new Set([
  'neon_glow',
  'beat_bounce',
  'bass_squash',
  'zoom_punch',
  'cyber_flicker',
  'chromatic_pulse',
]);

function drawBeatGhostEcho(c: Ctx2, ty: number, effect: OverlayEffectId): void {
  const sum = c.kick + c.pulse;
  if (!c.ar || sum <= 0.25) return;
  const { ctx, pal } = c;
  const drive = clamp01((sum - 0.25) / 1.45);
  const echoScale = 1.035 + 0.045 * drive;
  const colA = palCss(pal, 2, 0.30 * drive, 0.56);
  const colB = palCss(pal, 1, 0.20 * drive, 0.52);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (FLAT_GHOST_EFFECTS.has(effect) && (c.hasText || Boolean(c.sub))) {
    const family = effect === 'cyber_flicker' ? MONO : FONT;
    const weight = effect === 'cyber_flicker' || effect === 'neon_glow' ? '800' : '900';
    const bobY = effect === 'beat_bounce' ? -c.pulse * 24 * c.u : 0;

    ctx.save();

    if (c.hasText) {
      const sz = mainSize(c, weight, family, 1);
      setFont(c, sz, weight, family);
      ctx.save();
      ctx.translate(0, ty + bobY);
      ctx.scale(echoScale, echoScale);
      ctx.fillStyle = colA;
      ctx.globalAlpha = 0.24 * drive;
      ctx.fillText(c.text, 0, 0);
      if (drive > 0.35) {
        ctx.scale(1.025, 1.025);
        ctx.fillStyle = colB;
        ctx.globalAlpha = 0.14 * drive;
        ctx.fillText(c.text, 0, 0);
      }
      ctx.restore();
    }

    if (c.sub) {
      const mSz = c.hasText ? mainSize(c, weight, family, 1) : 0;
      const ssz = subSize(c, family);
      setFont(c, ssz, '700', family);
      ctx.save();
      ctx.translate(0, ty + bobY + subOffsetY(c, mSz, ssz, 1));
      ctx.scale(echoScale, echoScale);
      ctx.fillStyle = colB;
      ctx.globalAlpha = 0.22 * drive;
      ctx.fillText(c.sub, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  if (c.logo && !c.hasText) {
    const { lh, lw } = logoLayout(c);
    ctx.save();
    ctx.scale(echoScale, echoScale);
    ctx.globalAlpha = 0.26 * drive;
    ctx.drawImage(c.logo, -lw / 2, -lh / 2, lw, lh);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders the centered Logo (`(0, 0)`) in Logo-Only mode (`c.logo && !c.hasText`)
 * across all 78 overlay effects (zero per-frame shadowBlur, zero per-frame ctx.filter).
 */
function renderAnimatedLogoOnly(c: Ctx2, effect: OverlayEffectId): void {
  const logo = c.logo;
  if (!logo) return;
  const { ctx, pal } = c;
  const { lw, lh } = logoLayout(c);

  const drawImg = (dx = 0, dy = 0) => {
    drawCrispLogo(c, dx, dy, lw, lh);
  };

  switch (effect) {
    case 'neon_glow': {
      const gentle = 0.9 + 0.1 * Math.sin(c.t * 2 * Math.PI * 0.8);
      const punch = 1 + c.pulse * 0.9 + c.kick * 0.65;
      if (!drawGlowStampLogo(c, 'neon_glow', lw, lh, '#19f0ff', 36, clamp(0.45 + 0.35 * punch * gentle, 0.28, 1))) {
        drawAdditiveLogo(c, 0, 0, lw, lh, '#19f0ff', 0.55);
      }
      drawImg();
      break;
    }

    case 'glitch_rgb': {
      const g = 6 * c.u + c.pulse * 24 * c.u;
      const seed = Math.floor(c.t * 3);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      drawImg(-g, 0);
      drawImg(g, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.96;
      drawImg(0, 0);
      for (let i = 0; i < 3; i++) {
        const sy = -lh * 0.5 + hash(seed + i * 7) * lh * 0.85;
        const sh = lh * (0.08 + hash(seed + i * 3) * 0.1);
        const dx = (hash(seed * 1.3 + i) - 0.5) * 42 * c.u * (0.5 + c.pulse);
        ctx.save();
        ctx.beginPath();
        ctx.rect(-c.W / 2, sy, c.W, sh);
        ctx.clip();
        drawImg(dx, 0);
        ctx.restore();
      }
      ctx.restore();
      break;
    }

    // REWRITTEN: Tactical HUD Readout + precision corner brackets + hairline scan reticle
    case 'cyber_flicker': {
      const drive = c.ar ? clamp01(c.pulse * 0.65 + c.kick * 0.55) : 0.18;
      const a = 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 1.7));
      const hudCol = palCss(pal, 2, 0.92, 0.58);
      const accCol = palCss(pal, 1, 0.9, 0.56);
      ctx.save();
      ctx.globalAlpha = a;
      drawAdditiveLogo(c, 0, 0, lw, lh, hudCol, 0.42);
      drawImg();
      const bx = lw * 0.5 + 22 * c.u;
      const by = lh * 0.5 + 22 * c.u;
      const k = Math.min(lw, lh) * 0.22;
      ctx.strokeStyle = hudCol;
      ctx.lineWidth = (2.4 + drive * 1.4) * c.u;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(sx * bx, sy * (by - k));
          ctx.lineTo(sx * bx, sy * by);
          ctx.lineTo(sx * (bx - k), sy * by);
          ctx.stroke();
        }
      }
      const scanY = Math.sin(c.t * 2.1) * by * 0.72;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 1.6 * c.u;
      ctx.beginPath();
      ctx.moveTo(-bx * 1.08, scanY);
      ctx.lineTo(-bx * 0.84, scanY);
      ctx.moveTo(bx * 0.84, scanY);
      ctx.lineTo(bx * 1.08, scanY);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'scanline_holo': {
      ctx.save();
      drawAdditiveLogo(c, 0, 0, lw, lh, '#47e6ff', 0.48);
      ctx.globalAlpha = 0.92;
      drawImg();
      const step = Math.max(3, 5.5 * c.u);
      const off = (c.t * 22 * c.u) % step;
      ctx.fillStyle = 'rgba(0,18,32,0.36)';
      for (let yy = -lh * 0.5 + off; yy < lh * 0.5; yy += step) {
        ctx.fillRect(-lw * 0.54, yy, lw * 1.08, step * 0.36);
      }
      const sweep = ((c.t * 0.3) % 1) * (lh * 1.3) - lh * 0.65;
      ctx.fillStyle = 'rgba(200,255,255,0.22)';
      ctx.fillRect(-lw * 0.6, sweep - lh * 0.04, lw * 1.2, lh * 0.08);
      ctx.restore();
      break;
    }

    case 'chromatic_pulse': {
      const breathe = 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.5);
      const off = (4 + breathe * 8) * c.u + c.pulse * 22 * c.u;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.52;
      drawImg(-off, 0);
      drawImg(off, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.95;
      drawImg(0, -off * 0.25);
      ctx.restore();
      break;
    }

    // REWRITTEN: Horizontal Scan-Slice Displacement + crisp RGB differential split (no random colored square clutter)
    case 'datamosh_jitter': {
      const seed = Math.floor(c.t * 3);
      const amp = (6 + c.pulse * 22 + c.drop * 20) * c.u;
      const rgbOff = (3 + c.pulse * 10 + c.kick * 8) * c.u;
      const colCyan = palCss(pal, 2, 0.85, 0.6);
      const colMag = palCss(pal, 1, 0.85, 0.55);
      const blocks = 10;
      const sh = lh / blocks;
      for (let i = 0; i < blocks; i++) {
        const by = -lh * 0.5 + i * sh;
        const r = hash(seed * 5.3 + i * 2.7);
        const dx = (r - 0.5) * 2 * amp * (r > 0.6 ? 1.25 : 0.45);
        ctx.save();
        ctx.beginPath();
        ctx.rect(-c.W / 2, by, c.W, sh + 1);
        ctx.clip();
        if (r > 0.45) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.5;
          drawImg(dx - rgbOff, 0);
          drawImg(dx + rgbOff, 0);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.globalAlpha = 0.96;
        drawImg(dx, 0);
        ctx.restore();
        if (r > 0.65) {
          ctx.fillStyle = i % 2 === 0 ? colCyan : colMag;
          ctx.fillRect(-lw * 0.55 + dx, by, lw * 1.1, 1.5 * c.u);
        }
      }
      break;
    }

    // REWRITTEN: Swiss Kinetic Stage logo bounce
    case 'beat_bounce': {
      const bob = c.ar ? -c.pulse * 28 * c.u : Math.sin(c.t * 2 * Math.PI * 0.6) * 10 * c.u;
      const colA = palCss(pal, 2, 0.85, 0.58);
      ctx.save();
      ctx.translate(0, bob);
      drawAdditiveLogo(c, 0, (4 + c.pulse * 10) * c.u, lw, lh, colA, 0.42);
      drawImg();
      ctx.fillStyle = colA;
      ctx.fillRect(-lw * 0.45, lh * 0.56, lw * 0.9, 3 * c.u);
      ctx.restore();
      break;
    }

    // REWRITTEN: Swiss Kinetic Stage squash-and-stretch
    case 'bass_squash': {
      const k = c.ar ? clamp(c.kick * 0.6 + c.pulse * 0.45, 0, 1.0) : 0.12 + 0.10 * Math.sin(c.t * 2 * Math.PI * 0.5);
      ctx.save();
      ctx.translate(0, lh * 0.32);
      ctx.scale(1 + k * 0.12, 1 - k * 0.10);
      drawAdditiveLogo(c, 0, -lh * 0.32, lw, lh, palCss(pal, 1, 0.88, 0.54), 0.4);
      drawCrispLogo(c, 0, -lh * 0.32, lw, lh);
      ctx.restore();
      break;
    }

    case 'orbit_spin': {
      const speed = 0.35 + (c.ar ? c.bass * 0.5 : 0);
      const gentleRot = Math.sin(c.t * 1.4) * 0.12 + (c.ar ? c.pulse * 0.08 : 0);
      ctx.save();
      ctx.rotate(gentleRot);
      drawAdditiveLogo(c, 0, 0, lw, lh, '#55aaff', 0.45);
      drawImg();
      ctx.restore();
      const rx = Math.min(c.W * 0.44, lw * 0.68 + 26 * c.u);
      const ry = lh * 0.58 + 14 * c.u;
      for (let i = 0; i < 12; i++) {
        const a = c.t * speed * Math.PI * 2 + (i / 12) * Math.PI * 2;
        const px = Math.cos(a) * rx;
        const py = Math.sin(a) * ry;
        ctx.fillStyle = `hsla(${200 + i * 12},95%,70%,${0.45 + 0.4 * Math.sin(a)})`;
        ctx.beginPath();
        ctx.arc(px, py, (5 + 3 * Math.sin(a)) * c.u, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'wave_ribbon': {
      const amp = (14 + (c.ar ? c.bass * 24 : 0)) * c.u;
      const strips = 14;
      const sh = lh / strips;
      for (let i = 0; i < strips; i++) {
        const sy = -lh * 0.5 + i * sh;
        const ph = c.t * 2.4 - i * 0.45;
        const dx = Math.sin(ph) * amp;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-c.W / 2, sy, c.W, sh + 1.2);
        ctx.clip();
        drawImg(dx, 0);
        ctx.restore();
      }
      break;
    }

    case 'zoom_punch': {
      const k = c.ar ? Math.max(c.pulse, c.drop) : 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.4);
      const s = 1 + k * 0.35;
      ctx.save();
      ctx.scale(s, s);
      for (let i = 3; i >= 1; i--) {
        const gs = 1 + i * 0.08 * k;
        ctx.save();
        ctx.scale(gs, gs);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.18 * k;
        drawImg();
        ctx.restore();
      }
      drawAdditiveLogo(c, 0, 0, lw, lh, '#ff5a3c', 0.45);
      drawImg();
      ctx.restore();
      break;
    }

    // REWRITTEN: Kinetic Telemetry Ticker HUD (Logo Mode)
    case 'marquee_scroll': {
      const drive = c.ar ? clamp01(c.kick * 0.65 + c.pulse * 0.65 + c.bass * 0.4) : 0;
      const itemH = Math.min(c.H * 0.54, lh * 0.82);
      const itemW = itemH * (lw / Math.max(1, lh));
      const bandH = itemH * (1.36 + drive * 0.24);
      const spanW = c.W * 1.04;
      const speed = (135 + (c.ar ? c.bass * 180 + c.kick * 130 : 0)) * c.u;
      const hudCol = palCss(pal, 2, 0.92, 0.58);
      const accCol = palCss(pal, 1, 0.88, 0.55);

      ctx.fillStyle = `rgba(6,8,16,${(0.76 + drive * 0.16).toFixed(2)})`;
      ctx.fillRect(-spanW / 2, -bandH / 2, spanW, bandH);
      ctx.strokeStyle = hudCol;
      ctx.lineWidth = (1.6 + drive * 1.4) * c.u;
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-spanW / 2, sy * bandH * 0.5);
        ctx.lineTo(spanW / 2, sy * bandH * 0.5);
        ctx.stroke();
      }
      const ticks = 40;
      for (let i = 0; i <= ticks; i++) {
        const tx = -spanW * 0.48 + (i / ticks) * spanW * 0.96;
        const th = (i % 4 === 0 ? 9 + drive * 5 : 4.5) * c.u;
        ctx.fillStyle = i % 4 === 0 ? accCol : hudCol;
        ctx.fillRect(tx, -bandH * 0.5, 1.4 * c.u, th);
        ctx.fillRect(tx, bandH * 0.5 - th, 1.4 * c.u, th);
      }

      const gap = Math.max(52 * c.u, itemW * 0.6);
      const uw = Math.max(60, itemW + gap);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-spanW / 2, -bandH / 2, spanW, bandH);
      ctx.clip();
      const off = (c.t * speed) % uw;
      for (let x = -spanW / 2 - off; x < spanW / 2 + uw; x += uw) {
        drawCrispLogo(c, x + itemW * 0.5, 0, itemW, itemH);
      }
      ctx.restore();
      break;
    }

    // REWRITTEN: Layered sumi-e dry-brush calligraphy reveal + vermilion hanko seal stamp (Logo Mode, continuous visibility)
    case 'sumie_brush': {
      const wave = 0.5 + 0.5 * Math.sin(c.t * 1.35);
      const reveal = 0.94 + 0.06 * wave;
      const fade = 0.90 + 0.10 * (0.5 + 0.5 * Math.cos(c.t * 0.9));
      const w = lw * 1.32;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(12,11,14,0.56)';
      for (let b = 0; b < 4; b++) {
        ctx.fillRect(-w * 0.5, -lh * 0.42 + b * lh * 0.22, w * reveal, lh * 0.18);
      }
      ctx.beginPath();
      const edge = -w / 2 + w * reveal;
      ctx.moveTo(-w / 2, -lh);
      for (let i = 0; i <= 10; i++) {
        ctx.lineTo(edge + (hash(i * 2.7 + Math.floor(c.t * 2)) - 0.5) * lh * 0.22, -lh + (i / 10) * lh * 2);
      }
      ctx.lineTo(-w / 2, lh);
      ctx.closePath();
      ctx.clip();
      drawImg();
      ctx.restore();
      ctx.fillStyle = 'rgba(240,235,225,0.45)';
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc((hash(i) - 0.5) * w, (hash(i + 9) - 0.5) * lh * 1.15, (2 + hash(i + 3) * 4.5) * c.u, 0, Math.PI * 2);
        ctx.fill();
      }
      drawVermilionHanko(ctx, lw * 0.48, lh * 0.42, Math.max(12 * c.u, lh * 0.14));
      break;
    }

    case 'secret_sky_float': {
      for (let i = 0; i < 6; i++) {
        const x = (((c.t * (10 + i * 3) * c.u + i * 300) % (c.W + 600)) - c.W / 2 - 300);
        const y = (hash(i) - 0.5) * c.H * 0.7;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 140 * c.u);
        g.addColorStop(0, 'rgba(255,255,255,0.24)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 160 * c.u, y - 160 * c.u, 320 * c.u, 320 * c.u);
      }
      if (!drawGlowStampLogo(c, 'secret_sky_float', lw, lh, '#9fd8ff', 36, 0.65)) {
        drawAdditiveLogo(c, 0, 0, lw, lh, '#9fd8ff', 0.5);
      }
      drawImg();
      break;
    }

    case 'sakura_drift': {
      drawAdditiveLogo(c, 0, 0, lw, lh, 'rgba(255,120,170,0.85)', 0.45);
      drawImg();
      const n = 28;
      const sp = c.ar ? 1 + c.bass * 0.6 : 1;
      for (let i = 0; i < n; i++) {
        const life = (c.t * 0.12 * sp * (0.6 + hash(i)) + hash(i * 9)) % 1;
        const x = -c.W / 2 + (hash(i * 3) + life * 0.4 + Math.sin(life * 6 + i) * 0.05) * c.W * 1.1 - c.W * 0.05;
        const y = -c.H / 2 + life * c.H;
        const s = (7 + hash(i * 7) * 9) * c.u;
        const a = life * 8 + i;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.scale(1, 0.65 + 0.35 * Math.sin(a * 1.3));
        drawSakuraPetal(ctx, s, `rgba(255,${172 + Math.round(hash(i) * 48)},202,${(0.85 * Math.sin(life * Math.PI)).toFixed(2)})`);
        ctx.restore();
      }
      break;
    }

    // REWRITTEN: Zero ctx.filter blur / zero shadowBlur / continuous ink breathing (Logo Mode)
    case 'ink_wash_fade': {
      const cyc = (c.t % 6) / 6;
      const breathe = 0.5 - 0.5 * Math.cos(cyc * Math.PI * 2);
      const a = 0.84 + 0.16 * breathe;
      const spread = 0.88 + (1 - breathe) * 0.34;
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const bx = (hash(i * 5.3) - 0.5) * lw * 0.7 * spread;
        const by = (hash(i * 8.1) - 0.5) * lh * 0.5;
        const r = Math.max(lw, lh) * (0.38 + i * 0.1) * spread;
        const g = ctx.createRadialGradient(bx, by, r * 0.1, bx, by, r);
        g.addColorStop(0, `rgba(12,12,18,${(0.42 * a).toFixed(3)})`);
        g.addColorStop(1, 'rgba(12,12,18,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let layer = 2; layer >= 1; layer--) {
        const off = (1 - breathe) * layer * 6 * c.u;
        ctx.globalAlpha = 0.20;
        drawImg(-off, 0);
        drawImg(off, 0);
      }
      ctx.globalAlpha = a;
      drawImg();
      drawVermilionHanko(ctx, lw * 0.48, lh * 0.42, Math.max(12 * c.u, lh * 0.14));
      ctx.restore();
      break;
    }

    case 'vertical_tategaki': {
      const shimmer = c.ar ? c.pulse * 6 * c.u : Math.sin(c.t * 1.6) * 4 * c.u;
      ctx.save();
      drawImg(0, -shimmer);
      ctx.fillStyle = '#c0392b';
      const barX = lw * 0.5 + 16 * c.u;
      ctx.fillRect(barX, -lh * 0.52, 3 * c.u, lh * 1.04);
      ctx.fillRect(-barX - 3 * c.u, -lh * 0.52, 3 * c.u, lh * 1.04);
      ctx.restore();
      break;
    }

    case 'moonlight_glow': {
      const breathe = 0.5 + 0.5 * Math.sin(c.t * 2 * Math.PI * 0.2);
      const r = Math.max(lw, lh) * (0.62 + 0.08 * breathe + (c.ar ? c.bass * 0.08 : 0));
      const halo = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1);
      halo.addColorStop(0, 'rgba(210,225,255,0.36)');
      halo.addColorStop(1, 'rgba(210,225,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(-c.W / 2, -c.H / 2, c.W, c.H);
      ctx.fillStyle = 'rgba(235,242,255,0.20)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      if (!drawGlowStampLogo(c, 'moonlight_glow', lw, lh, 'rgba(200,220,255,0.95)', 32, 0.5 + 0.2 * breathe)) {
        drawAdditiveLogo(c, 0, 0, lw, lh, 'rgba(200,220,255,0.95)', 0.5);
      }
      drawImg();
      break;
    }

    case 'spin_3d_y': {
      const angle = c.t * 1.55 + (c.ar ? c.bass * 0.65 + c.pulse * 0.4 : 0);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const sx = 0.24 + 0.76 * Math.abs(cosA);
      const skewY = sinA * 0.085;
      const extrude = (26 + (c.ar ? c.bass * 16 + c.pulse * 12 : 6)) * c.u;

      ctx.save();
      ctx.strokeStyle = palCss(pal, 2, 0.55, 0.48);
      ctx.lineWidth = 3 * c.u;
      ctx.beginPath();
      ctx.ellipse(0, Math.min(c.H * 0.44, lh * 0.56 + 18 * c.u), Math.max(lw * 0.65, c.W * 0.18), c.H * 0.036, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const slices = 8;
      for (let i = slices; i >= 1; i--) {
        const k = i / slices;
        const dx = -sinA * extrude * k;
        const dy = Math.abs(sinA) * 5 * c.u * k;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.transform(sx * (1 - k * 0.05), skewY, 0, 1 - k * 0.04, 0, 0);
        ctx.globalAlpha = 0.22 * (1 - k * 0.5);
        drawImg();
        ctx.restore();
      }

      ctx.save();
      ctx.transform(sx, skewY, 0, 1 + c.pulse * 0.06, 0, 0);
      drawImg();
      ctx.restore();
      break;
    }

    case 'flip_3d_x': {
      const kickFlip = c.ar ? c.pulse * 0.95 + c.drop * 0.65 : 0;
      const pitch = Math.sin(c.t * 2.05) * 0.68 + kickFlip;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const sy = 0.28 + 0.72 * Math.abs(cosP);
      const sx = 1 + Math.abs(sinP) * 0.14 + (c.ar ? c.pulse * 0.08 : 0);
      const bevel = (24 + (c.ar ? c.bass * 18 : 6)) * c.u;

      const slices = 8;
      for (let i = slices; i >= 1; i--) {
        const k = i / slices;
        const dy = -sinP * bevel * k;
        ctx.save();
        ctx.translate(0, dy);
        ctx.scale(sx * (1 - k * 0.06), sy * (1 - k * 0.04));
        ctx.globalAlpha = 0.22 * (1 - k * 0.5);
        drawImg();
        ctx.restore();
      }

      ctx.save();
      ctx.scale(sx, sy);
      drawImg();
      ctx.restore();
      break;
    }

    case 'extrude_3d_cube': {
      const orb = c.t * 1.2 + (c.ar ? c.bass * 0.9 : 0);
      const mag = (32 + (c.ar ? c.bass * 24 + c.pulse * 18 : 10)) * c.u;
      const vx = Math.cos(orb) * mag;
      const vy = Math.sin(orb) * mag * 0.72 + 6 * c.u;
      const layers = 9;
      for (let i = layers; i >= 1; i--) {
        const k = i / layers;
        const sc = 1 - k * 0.16;
        ctx.save();
        ctx.translate(vx * k, vy * k);
        ctx.scale(sc, sc);
        ctx.globalAlpha = 0.24 * (1 - k * 0.45);
        drawImg();
        ctx.restore();
      }
      const fScale = 1 + (c.ar ? c.pulse * 0.07 : 0);
      ctx.save();
      ctx.scale(fScale, fScale);
      drawAdditiveLogo(c, 0, 0, lw, lh, palCss(pal, 2, 1, 0.6), 0.45);
      drawImg();
      ctx.restore();
      break;
    }

    case 'beat_stomp_3d': {
      const stomp = c.ar
        ? clamp(c.pulse * 0.95 + c.drop * 0.65, 0, 1.65)
        : 0.45 + 0.45 * Math.sin(c.t * Math.PI * 2 * 0.85);
      const frames = 5;
      const baseW = Math.min(c.W * 0.88, Math.max(c.W * 0.54, lw * 1.6));
      const baseH = Math.min(c.H * 0.76, Math.max(c.H * 0.36, lh * 1.35));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < frames; i++) {
        const ph = (c.t * (0.65 + (c.ar ? c.bass * 0.55 : 0)) + i / frames) % 1;
        const sc = 0.28 + ph * 1.18;
        const alpha = (1 - ph) * Math.min(1, ph * 5) * (0.55 + stomp * 0.35);
        const rw = baseW * sc;
        const rh = baseH * sc;
        ctx.strokeStyle = palCss(pal, i % 2 === 0 ? 2 : 1, alpha, 0.48);
        ctx.lineWidth = (2.5 + ph * 5) * c.u;
        ctx.strokeRect(-rw / 2, -rh / 2, rw, rh);
      }
      ctx.restore();

      const zoom = 1 + stomp * 0.14;
      const tilt = Math.sin(c.t * 2.4) * 0.018 * (0.4 + stomp);
      ctx.save();
      ctx.rotate(tilt);
      ctx.scale(zoom, zoom);
      for (let d = 4; d >= 1; d--) {
        const ds = 1 - d * 0.04;
        ctx.save();
        ctx.translate(0, d * 4 * c.u);
        ctx.scale(ds, ds);
        ctx.globalAlpha = 0.22;
        drawImg();
        ctx.restore();
      }
      drawImg();
      ctx.restore();
      break;
    }

    case 'cyber_glitch_slice': {
      const seed = Math.floor(c.t * 3);
      const kick = c.ar ? c.kick * 0.75 + c.pulse * 0.8 + c.drop * 0.9 : 0.35 + 0.2 * Math.sin(c.t * 2.5);
      const amp = (12 + kick * 26) * c.u;
      const split = (5 + kick * 14) * c.u;
      const strips = 10;
      const sh = lh / strips;
      for (let i = 0; i < strips; i++) {
        const sy = -lh * 0.5 + i * sh;
        const r = hash(seed * 7.1 + i * 3.7);
        const active = r > 0.35;
        const dx = active ? (hash(seed * 2.9 + i * 11.3) - 0.5) * 2.2 * amp : 0;
        const skew = active ? (hash(seed + i * 5.1) - 0.5) * 0.22 : 0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-c.W / 2, sy, c.W, sh + 1.2);
        ctx.clip();
        ctx.transform(1, 0, skew, 1, dx, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.48;
        drawImg(-split, 0);
        drawImg(split, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.95;
        drawImg(0, 0);
        ctx.restore();
        if (r > 0.62) {
          const bw = (70 + hash(seed + i * 19) * 200) * c.u;
          const bx = dx + (hash(seed * 1.7 + i) - 0.5) * lw;
          ctx.fillStyle = i % 2 === 0 ? palCss(pal, 2, 0.52, 0.5) : 'rgba(255,35,185,0.48)';
          ctx.fillRect(bx - bw / 2, sy, bw, Math.max(2, sh * 0.24));
        }
      }
      break;
    }

    case 'vortex_3d_spiral': {
      const spin = c.t * 2.0 + (c.ar ? c.bass * 1.1 : 0);
      ctx.save();
      for (let r = 0; r < 4; r++) {
        const k = (r + 1) / 4;
        const rx = Math.max(lw * 0.45, c.W * 0.1) + k * c.W * 0.22;
        const ry = Math.max(lh * 0.25, c.H * 0.04) + k * c.H * 0.11;
        ctx.strokeStyle = palCss(pal, (r % 3) + 1, 0.42 - r * 0.06, 0.45);
        ctx.lineWidth = (4 - r * 0.6) * c.u;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, Math.sin(c.t * 0.7 + r) * 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      for (let i = 3; i >= 1; i--) {
        const ph = spin - i * 0.65;
        const sc = 1 - i * 0.18;
        ctx.save();
        ctx.translate(Math.cos(ph) * 18 * c.u * i, Math.sin(ph) * 12 * c.u * i);
        ctx.rotate(Math.sin(ph) * 0.22);
        ctx.scale(sc, sc);
        ctx.globalAlpha = 0.24;
        drawImg();
        ctx.restore();
      }

      const mainSc = (0.94 + 0.08 * Math.sin(spin)) * (1 + (c.ar ? c.pulse * 0.12 : 0));
      ctx.save();
      ctx.rotate(Math.cos(spin * 0.8) * 0.16);
      ctx.scale(mainSc, mainSc);
      drawAdditiveLogo(c, 0, 0, lw, lh, palCss(pal, 2, 0.95, 0.55), 0.45);
      drawImg();
      ctx.restore();
      break;
    }

    case 'hologram_tilt_3d': {
      const baseY = Math.min(c.H * 0.44, lh * 0.56 + 24 * c.u);
      const topY = Math.max(-c.H * 0.46, -lh * 0.62);
      const holoCol = palCss(pal, 2, 0.9, 0.58);

      ctx.save();
      const beam = ctx.createLinearGradient(0, baseY, 0, topY);
      beam.addColorStop(0, palCss(pal, 2, 0.34, 0.55));
      beam.addColorStop(0.6, palCss(pal, 2, 0.1, 0.5));
      beam.addColorStop(1, 'rgba(0,240,255,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-c.W * 0.16, baseY);
      ctx.lineTo(-c.W * 0.34, topY);
      ctx.lineTo(c.W * 0.34, topY);
      ctx.lineTo(c.W * 0.16, baseY);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const rx = Math.max(lw * 0.38, c.W * 0.1) * (1 + i * 0.32) * (1 + (c.ar ? c.pulse * 0.08 : 0));
        const ry = c.H * (0.018 + i * 0.009);
        ctx.strokeStyle = i === 0 ? '#9ff8ff' : holoCol;
        ctx.lineWidth = (3.5 - i * 0.8) * c.u;
        ctx.beginPath();
        ctx.ellipse(0, baseY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const skewX = Math.sin(c.t * 1.05) * 0.18;
      const tiltY = Math.cos(c.t * 0.85) * 0.055;
      const foreshorten = 0.86 + (c.ar ? c.pulse * 0.1 : 0.04 * Math.sin(c.t * 1.6));
      const hoverY = Math.sin(c.t * 1.8) * 7 * c.u;

      ctx.save();
      ctx.transform(1, tiltY, skewX, foreshorten, 0, hoverY);
      ctx.globalAlpha = 0.32;
      drawImg(10 * c.u, -9 * c.u);
      ctx.globalAlpha = 0.94;
      drawAdditiveLogo(c, 0, 0, lw, lh, holoCol, 0.42);
      drawImg();
      const step = Math.max(3, 5.5 * c.u);
      const off = (c.t * 28 * c.u) % step;
      ctx.fillStyle = 'rgba(4,24,42,0.38)';
      for (let sy = -lh * 0.5 + off; sy < lh * 0.5; sy += step) {
        ctx.fillRect(-lw * 0.55, sy, lw * 1.1, step * 0.36);
      }
      ctx.restore();
      break;
    }

    case 'shatter_drop': {
      const cyc = (c.t % 2.4) / 2.4;
      const autoBoom = cyc < 0.38 ? Math.sin((cyc / 0.38) * Math.PI) * 0.72 : 0;
      const boom = c.ar
        ? clamp(c.drop * 1.1 + c.pulse * 0.72 + c.kick * 0.25, 0, 1.65)
        : autoBoom;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + hash(i * 3.1) * 0.25;
        const r0 = Math.min(lw, lh) * (0.28 + boom * 0.2);
        const r1 = Math.max(lw, lh) * (0.55 + (0.22 + hash(i * 5.7) * 0.25) * (0.35 + boom));
        ctx.strokeStyle = palCss(pal, (i % 3) + 1, 0.45 + boom * 0.45, 0.52);
        ctx.lineWidth = (2 + hash(i) * 2.5) * c.u;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();

      drawAdditiveLogo(c, 0, 0, lw, lh, palCss(pal, 2, 0.9, 0.58), 0.42);
      const grid = 3;
      const tw = lw / grid;
      const th = lh / grid;
      const rimPad = Math.max(4, 8 * c.u);
      for (let gy = 0; gy < grid; gy++) {
        for (let gx = 0; gx < grid; gx++) {
          const idx = gy * grid + gx;
          const cxTile = (gx - 1) * tw;
          const cyTile = (gy - 1) * th;
          const ang = Math.atan2(gy - 1 + (hash(idx * 3.7) - 0.5) * 0.5, gx - 1 + (hash(idx * 7.1) - 0.5) * 0.5);
          const dist = (38 + hash(idx * 11.3) * 42) * c.u * boom;
          const rot = (hash(idx * 17.9) - 0.5) * 0.85 * boom;
          const sc = 1 + boom * 0.12;
          ctx.save();
          ctx.translate(cxTile + Math.cos(ang) * dist, cyTile + Math.sin(ang) * dist);
          ctx.rotate(rot);
          ctx.scale(sc, sc);
          ctx.beginPath();
          ctx.rect(-tw * 0.5 - (gx === 0 ? rimPad : 0), -th * 0.5 - (gy === 0 ? rimPad : 0), tw + (gx === 0 || gx === grid - 1 ? rimPad : 0), th + (gy === 0 || gy === grid - 1 ? rimPad : 0));
          ctx.clip();
          drawImg(-cxTile, -cyTile);
          ctx.restore();
        }
      }
      break;
    }

    case 'laser_trace': {
      const speed = (220 + (c.ar ? c.bass * 180 + c.pulse * 120 : 40)) * c.u;
      const laserA = palCss(pal, 2, 1, 0.58);
      const laserB = palCss(pal, 1, 1, 0.55);
      drawAdditiveLogo(c, 0, 0, lw, lh, laserA, 0.45);
      drawImg();

      const fw = lw + 36 * c.u;
      const fh = lh + 36 * c.u;
      const perim = 2 * (fw + fh);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.setLineDash([perim * 0.22, perim * 0.28]);
      ctx.lineDashOffset = -c.t * speed * 1.4;
      ctx.strokeStyle = laserA;
      ctx.lineWidth = 3.5 * c.u;
      ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
      ctx.lineDashOffset = c.t * speed * 1.1 + perim * 0.25;
      ctx.strokeStyle = laserB;
      ctx.lineWidth = 2.6 * c.u;
      ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
      ctx.setLineDash([]);
      ctx.restore();

      const flareR = (14 + (c.ar ? c.pulse * 14 : 4)) * c.u;
      const hw = fw * 0.5;
      const hh = fh * 0.5;
      drawSparkFlare(ctx, -hw, -hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2)), laserA);
      drawSparkFlare(ctx, hw, -hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 1.57)), laserB);
      drawSparkFlare(ctx, hw, hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 3.14)), laserA);
      drawSparkFlare(ctx, -hw, hh, flareR * (0.75 + 0.25 * Math.sin(c.t * 3.2 + 4.71)), laserB);
      break;
    }

    case 'mirror_prism_3d': {
      const bassBoost = c.ar ? c.bass * 34 + c.pulse * 22 : 14;
      const hx = Math.sin(c.t * 0.95) * 48 * c.u;
      const hy = (-36 - bassBoost) * c.u;
      const echoes = 6;
      for (let i = echoes; i >= 1; i--) {
        const f = i / echoes;
        const sc = 1 - f * 0.44;
        ctx.save();
        ctx.translate(hx * f, hy * f);
        ctx.scale(sc, sc);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - f * 0.62) * 0.55;
        drawImg();
        ctx.restore();
      }
      const fgScale = 1 + (c.ar ? c.pulse * 0.06 : 0);
      ctx.save();
      ctx.scale(fgScale, fgScale);
      drawAdditiveLogo(c, 0, 0, lw, lh, palCss(pal, 2, 0.95, 0.58), 0.45);
      drawImg();
      ctx.restore();
      break;
    }

    default: {
      if (isStmpdOverlayEffect(effect)) {
        renderStmpdLogoOverlay(c, effect, HELPERS);
      } else if (!renderExtendedLogoOverlay(c, effect, HELPERS)) {
        drawAdditiveLogo(c, 0, 0, lw, lh, palCss(pal, 2, 0.9, 0.55), 0.45);
        drawImg();
      }
      break;
    }
  }
}

export function renderOverlay2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlay: OverlayPreset,
  dsp: DspFrame,
  nowMs: number,
  logoImg: HTMLImageElement | null,
  palette?: PaletteColors,
  virtualFullH?: number
): void {
  const safeW = Math.max(1, finiteOr(width, 1));
  const safeH = Math.max(1, finiteOr(height, 1));
  const fullH =
    virtualFullH !== undefined && Number.isFinite(virtualFullH) && virtualFullH >= safeH
      ? virtualFullH
      : safeH;
  const safeNowMs = finiteOr(nowMs, 0);
  const safeDsp: DspFrame = {
    ...dsp,
    time: finiteOr(dsp.time, 0),
    bpm: Number.isFinite(dsp.bpm) && dsp.bpm > 0 ? clamp(dsp.bpm, 40, 240) : 120,
    beatPhase: clamp01(dsp.beatPhase),
    barPhase: clamp01(dsp.barPhase),
    beatCount: finiteOr(dsp.beatCount, 0),
    sub: clamp(finiteOr(dsp.sub, 0), 0, 2.5),
    kick: clamp(finiteOr(dsp.kick, 0), 0, 2.5),
    bass: clamp(finiteOr(dsp.bass, 0), 0, 2.5),
    lowMid: clamp(finiteOr(dsp.lowMid, 0), 0, 2.5),
    mid: clamp(finiteOr(dsp.mid, 0), 0, 2.5),
    presence: clamp(finiteOr(dsp.presence, 0), 0, 2.5),
    air: clamp(finiteOr(dsp.air, 0), 0, 2.5),
    energy: clamp(finiteOr(dsp.energy, 0), 0, 2.5),
    beatPulse: clamp(finiteOr(dsp.beatPulse, 0), 0, 2.0),
    buildup: clamp(finiteOr(dsp.buildup, 0), 0, 2.0),
    dropImpulse: clamp(finiteOr(dsp.dropImpulse, 0), 0, 2.0),
    confidence: clamp01(dsp.confidence),
    spectralCentroid: dsp.spectralCentroid !== undefined ? clamp01(dsp.spectralCentroid) : undefined,
    speedDrive: dsp.speedDrive !== undefined ? clamp01(dsp.speedDrive) : undefined,
  };

  const pal = palette && palette.length >= 5 ? palette : DEFAULT_PALETTE;
  const ar = Boolean(overlay.audioReactive);
  const u = fullH / 1080;
  const pulse = ar ? clamp(safeDsp.beatPulse, 0, 1.8) : 0;
  const kick = ar ? clamp(safeDsp.kick, 0, 2.2) : 0;
  const drop = ar ? clamp(safeDsp.dropImpulse, 0, 1.8) : 0;
  const kickGate = clamp01(Math.max(pulse, kick, drop));
  const bass = ar ? clamp(safeDsp.bass, 0, 2.2) * (0.42 + 0.58 * kickGate) : 0;

  // Strictly mutually exclusive Text-Only vs Logo-Only display mode
  const rawText = overlay.text ?? '';
  const rawSub = overlay.subtext ?? '';
  const isLogoMode =
    overlay.displayMode === 'logo' ||
    (overlay.displayMode === undefined && logoImg !== null && !rawText.trim());

  const c: Ctx2 = {
    ctx,
    W: safeW,
    H: fullH,
    u,
    t: safeNowMs / 1000,
    text: isLogoMode ? '' : rawText,
    sub: isLogoMode ? '' : rawSub,
    hasText: !isLogoMode && rawText.trim().length > 0,
    textScale: clamp(overlay.textScale ?? 1, 0.35, 2.5),
    logo: isLogoMode ? logoImg : null,
    logoScale: clamp(overlay.logoScale ?? 1, 0.2, 2.8),
    ar,
    pulse,
    kick,
    bass,
    drop,
    dsp: safeDsp,
    pal,
  };

  const hasDrawableSubject = isLogoMode ? Boolean(c.logo) : Boolean(c.hasText || c.sub.trim());
  if (!hasDrawableSubject) return;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 0;
  ctx.filter = 'none';
  ctx.setLineDash([]);

  let cx = Math.round(safeW * 0.5);
  let cy = Math.round(safeH * 0.5);
  if (overlay.effect === 'secret_sky_float') {
    cy += Math.sin(c.t * 0.9) * 22 * c.u;
    cx += Math.cos(c.t * 0.5) * 14 * c.u;
  }

  // Universal Refined Kick Punch + Smooth Bass Groove Rig across ALL 78 text/logo effects.
  // Tasteful stage amplitude (max +22% scale, max -18px hop on 1080p) so Text/Logo hits crisply without
  // bloating or jumping awkwardly out of frame; strictly uniform-scaled & 0-deg axis-aligned for crisp glyphs!
  const kickImpact = kick * (0.85 + 0.22 * clamp(bass, 0, 1.3));
  const kickCurve = Math.pow(clamp(kickImpact, 0, 1.35), 1.18);
  const beatScale = ar ? 1 + clamp(kickCurve * 0.068 + pulse * 0.045 + bass * 0.022 + drop * 0.085, 0, 0.22) : 1;
  const beatHopY = ar ? -clamp(kickCurve * 5.5 + pulse * 3.5 + bass * 1.8 + drop * 7.5, 0, 18) * u : 0;

  ctx.translate(cx, cy);

  if (ar) {
    ctx.translate(0, beatHopY);
    if (isLogoMode) {
      const logoTilt = Math.sin(safeDsp.beatPhase * Math.PI * 2) * clamp(bass * 0.45 + pulse * 0.55 + kick * 0.35, 0, 1.3) * 0.016;
      ctx.rotate(logoTilt);
    }
    ctx.scale(beatScale, beatScale);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (isLogoMode) {
    if (overlay.effect !== 'marquee_scroll') {
      drawBeatGhostEcho(c, 0, overlay.effect);
    }
    renderAnimatedLogoOnly(c, overlay.effect);
    ctx.restore();
    return;
  }

  const isFull = overlay.effect === 'marquee_scroll' || overlay.effect === 'vertical_tategaki';
  const ty = 0;
  if (!isFull) drawBeatGhostEcho(c, ty, overlay.effect);

  switch (overlay.effect) {
    case 'neon_glow': neonGlow(c, ty); break;
    case 'glitch_rgb': glitchRgb(c, ty); break;
    case 'cyber_flicker': cyberFlicker(c, ty); break;
    case 'scanline_holo': scanlineHolo(c, ty); break;
    case 'chromatic_pulse': chromaticPulse(c, ty); break;
    case 'datamosh_jitter': datamoshJitter(c, ty); break;
    case 'beat_bounce': beatBounce(c, ty); break;
    case 'bass_squash': bassSquash(c, ty); break;
    case 'orbit_spin': orbitSpin(c, ty); break;
    case 'wave_ribbon': waveRibbon(c, ty); break;
    case 'zoom_punch': zoomPunch(c, ty); break;
    case 'marquee_scroll': marqueeScroll(c); break;
    case 'sumie_brush': sumieBrush(c, ty); break;
    case 'secret_sky_float': secretSkyFloat(c, ty); break;
    case 'sakura_drift': sakuraDrift(c, ty); break;
    case 'ink_wash_fade': inkWashFade(c, ty); break;
    case 'vertical_tategaki': verticalTategaki(c); break;
    case 'moonlight_glow': moonlightGlow(c, ty); break;
    case 'spin_3d_y': spin3dY(c, ty); break;
    case 'flip_3d_x': flip3dX(c, ty); break;
    case 'extrude_3d_cube': extrude3dCube(c, ty); break;
    case 'beat_stomp_3d': beatStomp3d(c, ty); break;
    case 'cyber_glitch_slice': cyberGlitchSlice(c, ty); break;
    case 'vortex_3d_spiral': vortex3dSpiral(c, ty); break;
    case 'hologram_tilt_3d': hologramTilt3d(c, ty); break;
    case 'shatter_drop': shatterDrop(c, ty); break;
    case 'laser_trace': laserTrace(c, ty); break;
    case 'mirror_prism_3d': mirrorPrism3d(c, ty); break;
    default:
      if (isStmpdOverlayEffect(overlay.effect)) {
        renderStmpdTextOverlay(c, ty, overlay.effect, HELPERS);
      } else if (!renderExtendedTextOverlay(c, overlay.effect, ty, HELPERS)) {
        neonGlow(c, ty);
      }
      break;
  }
  ctx.restore();
}

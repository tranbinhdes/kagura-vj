// Extended 50 L4 overlay effects for KAGURA VJ v2.4 (Neon +10, Kinetic +10, Zen +8, 3D +8, Drop +14).
// 60 FPS Zero-Hitch Invariant: ZERO per-frame ctx.shadowBlur, ZERO per-frame ctx.filter.
// Kick+Bass Isolation Invariant: NEVER read dsp.mid, dsp.presence, dsp.air, dsp.lowMid, dsp.energy,
// dsp.buildup, dsp.beatPhase, or dsp.barPhase. Only use c.t, c.ar, c.pulse, c.kick, c.bass, c.drop.

import type { OverlayEffectId } from '../shared/types';
import type { Ctx2, OverlayHelpers } from './overlayRenderer';
import type { StmpdOverlayEffectId } from './overlayEffectsStmpd';

export type LegacyOverlayEffectId =
  | 'neon_glow' | 'glitch_rgb' | 'cyber_flicker' | 'scanline_holo' | 'chromatic_pulse' | 'datamosh_jitter'
  | 'beat_bounce' | 'bass_squash' | 'orbit_spin' | 'wave_ribbon' | 'zoom_punch' | 'marquee_scroll'
  | 'sumie_brush' | 'secret_sky_float' | 'sakura_drift' | 'ink_wash_fade' | 'vertical_tategaki' | 'moonlight_glow'
  | 'spin_3d_y' | 'flip_3d_x' | 'extrude_3d_cube' | 'beat_stomp_3d' | 'cyber_glitch_slice' | 'vortex_3d_spiral'
  | 'hologram_tilt_3d' | 'shatter_drop' | 'laser_trace' | 'mirror_prism_3d';

export type ExtendedOverlayEffectId = Exclude<OverlayEffectId, LegacyOverlayEffectId | StmpdOverlayEffectId>;

type ExtTextRenderer = (c: Ctx2, ty: number, h: OverlayHelpers) => void;
type ExtLogoRenderer = (c: Ctx2, h: OverlayHelpers) => void;

const RGB_PRISM_BEAM_COLORS = ['rgba(255,40,90,0.22)', 'rgba(60,255,140,0.20)', 'rgba(60,150,255,0.22)'] as const;
const DROP_PRISM_TEXT_BEAMS = ['rgba(255,40,90,0.28)', 'rgba(255,210,40,0.24)', 'rgba(40,240,255,0.28)', 'rgba(155,70,255,0.26)'] as const;
const DROP_PRISM_LOGO_BEAMS = ['rgba(255,40,90,0.34)', 'rgba(40,240,255,0.34)', 'rgba(155,70,255,0.32)'] as const;
const STAR_PTS_X = new Float32Array(10);
const STAR_PTS_Y = new Float32Array(10);

// Shared deterministic helpers
function drawBolt(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  segs: number,
  jitter: number,
  seed: number,
  hashFn: (n: number) => number,
  col: string,
  width: number
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 1; i < segs; i++) {
    const k = i / segs;
    const off = (hashFn(seed + i * 13.7) - 0.5) * 2 * jitter * Math.sin(k * Math.PI);
    ctx.lineTo(x0 + dx * k + nx * off, y0 + dy * k + ny * off);
  }
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = col;
  ctx.lineWidth = width * 2.8;
  ctx.globalAlpha = 0.28;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.globalAlpha = 0.88;
  ctx.stroke();
  ctx.strokeStyle = '#f4f8ff';
  ctx.lineWidth = Math.max(1, width * 0.42);
  ctx.globalAlpha = 0.95;
  ctx.stroke();
  ctx.restore();
}

function drawRadialBurstRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  thick: number,
  col: string,
  alpha: number
): void {
  if (r <= 1 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.globalAlpha = alpha * 0.35;
  ctx.lineWidth = thick * 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSoftOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  coreCol: string,
  outerCol: string,
  alpha = 1
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, coreCol);
  g.addColorStop(0.42, outerCol);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMapleLeaf(ctx: CanvasRenderingContext2D, size: number, fillCol: string, veinCol: string): void {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.22, -size * 0.38);
  ctx.lineTo(size * 0.88, -size * 0.42);
  ctx.lineTo(size * 0.44, -size * 0.04);
  ctx.lineTo(size * 0.78, size * 0.44);
  ctx.lineTo(size * 0.16, size * 0.32);
  ctx.lineTo(0, size * 0.78);
  ctx.lineTo(-size * 0.16, size * 0.32);
  ctx.lineTo(-size * 0.78, size * 0.44);
  ctx.lineTo(-size * 0.44, -size * 0.04);
  ctx.lineTo(-size * 0.88, -size * 0.42);
  ctx.lineTo(-size * 0.22, -size * 0.38);
  ctx.closePath();
  ctx.fillStyle = fillCol;
  ctx.fill();
  ctx.strokeStyle = veinCol;
  ctx.lineWidth = Math.max(0.8, size * 0.07);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.92);
  ctx.lineTo(0, -size * 0.72);
  ctx.moveTo(0, 0);
  ctx.lineTo(size * 0.52, -size * 0.25);
  ctx.moveTo(0, 0);
  ctx.lineTo(-size * 0.52, -size * 0.25);
  ctx.stroke();
}

function drawHankoStamp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(208,42,42,0.88)';
  ctx.lineWidth = Math.max(1.8, r * 0.13);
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

// ================================================================
// 1. NEON / GLITCH (+10)
// ================================================================

function renderPlasmaArcText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.65 + c.kick * 0.55 + c.drop * 0.4) : 0.25;
  const seed = Math.floor(c.t * 4);
  const colA = h.palCss(pal, 2, 0.95, 0.58);
  const colB = h.palCss(pal, 3, 0.9, 0.55);
  const span = Math.min(c.W * 0.45, c.W * 0.34 * Math.max(0.8, Math.sqrt(c.textScale)));
  const amp = (14 + drive * 28) * c.u;

  for (let i = 0; i < 4; i++) {
    const yOff = (i - 1.5) * 26 * c.u;
    drawBolt(ctx, -span, ty + yOff, span, ty - yOff * 0.7, 12, amp, seed * 11 + i * 29, h.hash, i % 2 === 0 ? colA : colB, (2.2 + drive * 1.4) * c.u);
  }
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? colB : colA, '#f5faff');
  });
}

function renderPlasmaArcLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.65 + c.kick * 0.55 + c.drop * 0.4) : 0.25;
  const seed = Math.floor(c.t * 4);
  const colA = h.palCss(pal, 2, 0.95, 0.58);
  const colB = h.palCss(pal, 3, 0.9, 0.55);
  const amp = (14 + drive * 26) * c.u;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + c.t * 0.8;
    const rx = lw * 0.62;
    const ry = lh * 0.55;
    drawBolt(ctx, Math.cos(a) * rx, Math.sin(a) * ry, -Math.cos(a) * rx, -Math.sin(a) * ry, 10, amp, seed * 13 + i * 23, h.hash, i % 2 === 0 ? colA : colB, (2.4 + drive * 1.4) * c.u);
  }
  h.drawAdditiveLogo(c, 0, 0, lw, lh, colA, 0.45 + drive * 0.35);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderCyberBarcodeText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.kick * 0.6 + c.pulse * 0.55 + c.bass * 0.35 + c.drop * 0.45) : 0.2;
  const col = h.palCss(pal, 2, 0.92, 0.58);
  const acc = h.palCss(pal, 1, 0.92, 0.54);
  const frameScale = 1 + drive * 0.14;
  const hw = Math.min(c.W * 0.44, c.W * 0.32 * Math.max(0.78, Math.sqrt(c.textScale))) * frameScale;
  const hh = c.H * 0.17 * Math.min(1.3, c.textScale) * frameScale;
  const br = Math.min(hw, hh) * 0.34;
  const rgbOff = c.ar ? drive * 15 * c.u : 2 * c.u;

  // Cybernetic HUD reticle corner brackets + horizontal laser scan sweep (zero vertical barcode bars)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = (2.2 + drive * 1.8) * c.u;
  ctx.globalAlpha = 0.68 + drive * 0.3;
  ctx.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(sx * hw, ty + sy * (hh - br));
      ctx.lineTo(sx * hw, ty + sy * hh);
      ctx.lineTo(sx * (hw - br), ty + sy * hh);
    }
  }
  // Outer reticle side ticks
  ctx.moveTo(-hw * 1.07, ty);
  ctx.lineTo(-hw * 0.96, ty);
  ctx.moveTo(hw * 0.96, ty);
  ctx.lineTo(hw * 1.07, ty);
  ctx.stroke();

  // Horizontal laser scan sweep line across reticle
  const scanY = ty + Math.sin(c.t * 2.4) * hh * 0.82;
  ctx.strokeStyle = acc;
  ctx.lineWidth = (3.8 + drive * 3.2) * c.u;
  ctx.globalAlpha = 0.25 + drive * 0.35;
  ctx.beginPath();
  ctx.moveTo(-hw * 1.04, scanY);
  ctx.lineTo(hw * 1.04, scanY);
  ctx.stroke();
  ctx.strokeStyle = '#f5fbff';
  ctx.lineWidth = (1.4 + drive * 1.0) * c.u;
  ctx.globalAlpha = 0.68 + drive * 0.3;
  ctx.stroke();
  ctx.restore();

  h.both(c, ty, '900', h.MONO, (txt, y, size, isSub) => {
    if (rgbOff > 0.25) {
      h.setFont(c, size, '900', h.MONO);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + drive * 0.35;
      ctx.fillStyle = col;
      ctx.fillText(txt, -rgbOff, y);
      ctx.fillStyle = acc;
      ctx.fillText(txt, rgbOff, y);
      ctx.restore();
    }
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.MONO, isSub ? acc : col, '#f4f7fb', 1);
  });
}

function renderCyberBarcodeLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.kick * 0.6 + c.pulse * 0.55 + c.bass * 0.35 + c.drop * 0.45) : 0.2;
  const col = h.palCss(pal, 2, 0.92, 0.58);
  const acc = h.palCss(pal, 1, 0.92, 0.54);
  const frameScale = 1 + drive * 0.14;
  const hw = (lw * 0.62 + 24 * c.u) * frameScale;
  const hh = (lh * 0.58 + 20 * c.u) * frameScale;
  const br = Math.min(hw, hh) * 0.32;
  const rgbOff = c.ar ? drive * 15 * c.u : 2 * c.u;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = (2.4 + drive * 1.8) * c.u;
  ctx.globalAlpha = 0.7 + drive * 0.28;
  ctx.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(sx * hw, sy * (hh - br));
      ctx.lineTo(sx * hw, sy * hh);
      ctx.lineTo(sx * (hw - br), sy * hh);
    }
  }
  ctx.moveTo(-hw * 1.07, 0);
  ctx.lineTo(-hw * 0.96, 0);
  ctx.moveTo(hw * 0.96, 0);
  ctx.lineTo(hw * 1.07, 0);
  ctx.stroke();

  const scanY = Math.sin(c.t * 2.4) * hh * 0.82;
  ctx.strokeStyle = acc;
  ctx.lineWidth = (3.8 + drive * 3.0) * c.u;
  ctx.globalAlpha = 0.28 + drive * 0.35;
  ctx.beginPath();
  ctx.moveTo(-hw * 1.04, scanY);
  ctx.lineTo(hw * 1.04, scanY);
  ctx.stroke();
  ctx.strokeStyle = '#f5fbff';
  ctx.lineWidth = (1.5 + drive) * c.u;
  ctx.globalAlpha = 0.72 + drive * 0.26;
  ctx.stroke();
  ctx.restore();

  if (rgbOff > 0.25) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.32 + drive * 0.32;
    ctx.drawImage(logo, -lw / 2 - rgbOff, -lh / 2, lw, lh);
    ctx.drawImage(logo, -lw / 2 + rgbOff, -lh / 2, lw, lh);
    ctx.restore();
  }
  h.drawAdditiveLogo(c, 0, 0, lw, lh, col, 0.36 + drive * 0.28);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderRgbPrismSplitText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const ang = c.t * 1.1;
  const dist = (6 + (c.ar ? c.pulse * 18 + c.kick * 14 + c.bass * 8 : 4)) * c.u;
  const dx = Math.cos(ang) * dist;
  const dy = Math.sin(ang) * dist * 0.55;

  // Spectral refraction diagonal flare beams
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beamW = Math.max(18, 28 * c.u + dist * 1.5);
  for (let i = 0; i < RGB_PRISM_BEAM_COLORS.length; i++) {
    ctx.save();
    ctx.translate((i - 1) * dist * 0.9, ty);
    ctx.rotate(-0.42);
    ctx.fillStyle = RGB_PRISM_BEAM_COLORS[i];
    ctx.fillRect(-c.W * 0.42, -beamW * 0.5, c.W * 0.84, beamW);
    ctx.restore();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,36,80,0.88)';
    ctx.fillText(txt, -dx, y - dy);
    ctx.fillStyle = 'rgba(50,255,130,0.84)';
    ctx.fillText(txt, 0, y + dy * 0.8);
    ctx.fillStyle = 'rgba(40,150,255,0.90)';
    ctx.fillText(txt, dx, y - dy * 0.4);
    ctx.globalCompositeOperation = 'source-over';
    h.drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2.0 * c.u, size * 0.052), 'rgba(4,6,16,0.97)', 'rgba(252,253,255,0.99)');
    ctx.restore();
  });
}

function renderRgbPrismSplitLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const ang = c.t * 1.1;
  const dist = (7 + (c.ar ? c.pulse * 20 + c.kick * 14 + c.bass * 8 : 5)) * c.u;
  const dx = Math.cos(ang) * dist;
  const dy = Math.sin(ang) * dist * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.58;
  ctx.drawImage(logo, -lw / 2 - dx, -lh / 2 - dy, lw, lh);
  ctx.drawImage(logo, -lw / 2 + dx, -lh / 2 + dy * 0.6, lw, lh);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.96;
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderNeonTubeFlickerText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { pal } = c;
  // Safe <= 2.5 Hz gentle ballast envelope + kick surge
  const ballast = 0.78 + 0.22 * Math.sin(c.t * 2 * Math.PI * 1.2 + Math.sin(c.t * 2.1));
  const surge = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65) : 0.25;
  const colMain = h.palCss(pal, 2, 0.95, 0.58);
  const colSub = h.palCss(pal, 1, 0.95, 0.55);
  h.drawGlowStampText(c, 'neon_tube_flicker', ty, '800', h.FONT, colMain, colSub, 'rgba(255,255,255,0.98)', 'rgba(255,245,252,0.96)', 28, 0.35 + surge * 0.55 * ballast);
}

function renderNeonTubeFlickerLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const ballast = 0.78 + 0.22 * Math.sin(c.t * 2 * Math.PI * 1.2);
  const surge = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65) : 0.25;
  const col = h.palCss(pal, 2, 0.95, 0.58);
  h.drawGlowStampLogo(c, 'neon_tube_flicker', lw, lh, col, 28, (0.4 + surge * 0.5) * ballast);
  ctx.save();
  ctx.globalAlpha = 0.88 + 0.12 * ballast;
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderVhsTrackingTearText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const seed = Math.floor(c.t * 3);
  const tear = (6 + (c.ar ? c.kick * 24 + c.pulse * 22 + c.drop * 20 : 5)) * c.u;

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    const strips = 9;
    const totH = size * 1.28;
    const sh = totH / strips;
    for (let i = 0; i < strips; i++) {
      const sy = y - totH * 0.5 + i * sh;
      const isTorn = i >= strips - 2 || h.hash(seed * 7.3 + i * 2.9) > 0.65;
      const dx = isTorn ? (h.hash(seed * 4.1 + i * 9.7) - 0.5) * 2.2 * tear : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
      ctx.clip();
      const rim = Math.max(2.0, size * 0.05);
      ctx.fillStyle = 'rgba(255,60,115,0.75)';
      ctx.fillText(txt, dx - 3 * c.u - tear * 0.2, y);
      ctx.fillStyle = 'rgba(60,240,255,0.75)';
      ctx.fillText(txt, dx + 3 * c.u + tear * 0.2, y);
      ctx.fillStyle = 'rgba(4,6,16,0.95)';
      ctx.fillText(txt, dx - rim, y);
      ctx.fillText(txt, dx + rim, y);
      ctx.fillText(txt, dx, y - rim * 0.85);
      ctx.fillText(txt, dx, y + rim * 0.85);
      ctx.fillStyle = '#f6f8fc';
      ctx.fillText(txt, dx, y);
      ctx.restore();
    }
    // Crisp horizontal VHS tracking noise bar
    const barY = y + ((c.t * 0.42) % 1 - 0.5) * totH * 1.4;
    ctx.fillStyle = 'rgba(240,250,255,0.38)';
    ctx.fillRect(-c.W * 0.44, barY, c.W * 0.88, 2.5 * c.u);
  });
}

function renderVhsTrackingTearLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const seed = Math.floor(c.t * 3);
  const tear = (6 + (c.ar ? c.kick * 24 + c.pulse * 22 + c.drop * 20 : 5)) * c.u;
  const strips = 9;
  const sh = lh / strips;
  for (let i = 0; i < strips; i++) {
    const sy = -lh * 0.5 + i * sh;
    const isTorn = i >= strips - 2 || h.hash(seed * 7.3 + i * 2.9) > 0.65;
    const dx = isTorn ? (h.hash(seed * 4.1 + i * 9.7) - 0.5) * 2.2 * tear : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
    ctx.clip();
    h.drawCrispLogo(c, dx, 0, lw, lh);
    ctx.restore();
  }
  const barY = ((c.t * 0.42) % 1 - 0.5) * lh * 1.2;
  ctx.fillStyle = 'rgba(235,248,255,0.42)';
  ctx.fillRect(-lw * 0.65, barY, lw * 1.3, 2.5 * c.u);
}

function renderPixelSortGlitchText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65 + c.drop * 0.5) : 0.22;
  const colA = h.palCss(pal, 2, 0.85, 0.56);
  const colB = h.palCss(pal, 1, 0.85, 0.52);
  const seed = Math.floor(c.t * 3);

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.setFont(c, size, '900');
    const tw = ctx.measureText(txt).width;
    const streaks = isSub ? 8 : 16;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < streaks; i++) {
      const rx = (h.hash(seed + i * 7.1) - 0.5) * tw;
      const len = (22 + h.hash(seed * 2 + i * 11.3) * 90 * (0.35 + drive)) * c.u;
      const sy = y - size * 0.42 + (i / streaks) * size * 0.84;
      ctx.fillStyle = i % 2 === 0 ? colA : colB;
      ctx.globalAlpha = 0.35 + drive * 0.4;
      ctx.fillRect(rx, sy, len * (i % 2 === 0 ? 1 : -1), Math.max(2, size * 0.055));
    }
    ctx.restore();
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, colA, '#f5f8ff');
  });
}

function renderPixelSortGlitchLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65 + c.drop * 0.5) : 0.22;
  const colA = h.palCss(pal, 2, 0.85, 0.56);
  const colB = h.palCss(pal, 1, 0.85, 0.52);
  const seed = Math.floor(c.t * 3);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const rx = (h.hash(seed + i * 7.1) - 0.5) * lw * 0.9;
    const len = (24 + h.hash(seed * 2 + i * 11.3) * 110 * (0.35 + drive)) * c.u;
    const sy = -lh * 0.46 + (i / 16) * lh * 0.92;
    ctx.fillStyle = i % 2 === 0 ? colA : colB;
    ctx.globalAlpha = 0.4 + drive * 0.42;
    ctx.fillRect(rx, sy, len * (i % 2 === 0 ? 1 : -1), Math.max(2.5, lh * 0.04));
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderAuroraShimmerText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.55) : 0.22;
  const w = c.W * 0.86;
  const bandH = c.H * (0.34 + drive * 0.14);

  // Flowing iridescent aurora ribbons behind typography
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let r = 0; r < 3; r++) {
    const grad = ctx.createLinearGradient(-w * 0.5, ty - bandH * 0.5, w * 0.5, ty + bandH * 0.5);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.28, h.palCss(pal, (r % 3) + 1, 0.22 + drive * 0.18, 0.5));
    grad.addColorStop(0.55, h.palCss(pal, ((r + 1) % 3) + 1, 0.26 + drive * 0.2, 0.58));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    const yBase = ty + (r - 1) * 28 * c.u;
    ctx.moveTo(-w * 0.5, yBase);
    for (let s = 0; s <= 12; s++) {
      const px = -w * 0.5 + (s / 12) * w;
      const py = yBase + Math.sin(c.t * 1.4 + s * 0.65 + r * 1.8) * (24 + drive * 22) * c.u;
      ctx.lineTo(px, py - bandH * 0.28);
    }
    for (let s = 12; s >= 0; s--) {
      const px = -w * 0.5 + (s / 12) * w;
      const py = yBase + Math.sin(c.t * 1.4 + s * 0.65 + r * 1.8) * (24 + drive * 22) * c.u;
      ctx.lineTo(px, py + bandH * 0.28);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  h.both(c, ty, '800', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '800', h.FONT, h.palCss(pal, isSub ? 3 : 2, 0.9, 0.58), '#f5fdff');
  });
}

function renderAuroraShimmerLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.55) : 0.22;
  const w = Math.max(lw * 1.8, c.W * 0.65);
  const bandH = Math.max(lh * 1.1, c.H * 0.28);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let r = 0; r < 3; r++) {
    const grad = ctx.createLinearGradient(-w * 0.5, -bandH * 0.5, w * 0.5, bandH * 0.5);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, h.palCss(pal, (r % 3) + 1, 0.28 + drive * 0.22, 0.55));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-w * 0.5, (r - 1) * 26 * c.u - bandH * 0.35, w, bandH * 0.7);
  }
  ctx.restore();
  h.drawAdditiveLogo(c, 0, 0, lw, lh, h.palCss(pal, 2, 0.9, 0.58), 0.42);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderLaserScanGridText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.7 + c.kick * 0.6 + c.bass * 0.35) : 0.22;
  const col = h.palCss(pal, 2, 0.85, 0.55);
  const acc = h.palCss(pal, 1, 0.85, 0.52);

  // Perspective laser horizon grid behind text (batched into 1 stroke call instead of 18)
  ctx.save();
  const topY = ty + c.H * 0.06;
  const botY = Math.min(c.H * 0.47, ty + c.H * 0.36);
  ctx.strokeStyle = col;
  ctx.lineWidth = (1.4 + drive * 1.0) * c.u;
  ctx.globalAlpha = 0.45 + drive * 0.35;
  ctx.beginPath();
  for (let i = -6; i <= 6; i++) {
    ctx.moveTo(i * c.W * 0.045, topY);
    ctx.lineTo(i * c.W * 0.14, botY);
  }
  const rows = 5;
  const scroll = (c.t * (0.9 + drive * 1.4)) % 1;
  for (let r = 0; r < rows; r++) {
    const k = Math.pow((r + scroll) / rows, 1.7);
    const ry = topY + (botY - topY) * k;
    const hw = c.W * (0.27 + k * 0.34);
    ctx.moveTo(-hw, ry);
    ctx.lineTo(hw, ry);
  }
  ctx.stroke();
  // Sweeping laser crosshair
  const sy = ty + Math.sin(c.t * 2.3) * c.H * 0.12;
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = acc;
  ctx.lineWidth = 2.5 * c.u;
  ctx.beginPath();
  ctx.moveTo(-c.W * 0.44, sy);
  ctx.lineTo(c.W * 0.44, sy);
  ctx.stroke();
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? acc : col, '#f4fbff');
  });
}

function renderLaserScanGridLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.7 + c.kick * 0.6 + c.bass * 0.35) : 0.22;
  const col = h.palCss(pal, 2, 0.85, 0.55);
  const acc = h.palCss(pal, 1, 0.85, 0.52);
  ctx.save();
  const topY = lh * 0.12;
  const botY = Math.min(c.H * 0.46, lh * 0.68);
  ctx.strokeStyle = col;
  ctx.lineWidth = (1.5 + drive) * c.u;
  ctx.globalAlpha = 0.5 + drive * 0.35;
  ctx.beginPath();
  for (let i = -5; i <= 5; i++) {
    ctx.moveTo(i * lw * 0.09, topY);
    ctx.lineTo(i * lw * 0.24, botY);
  }
  const scroll = (c.t * (0.9 + drive * 1.4)) % 1;
  for (let r = 0; r < 5; r++) {
    const k = Math.pow((r + scroll) / 5, 1.6);
    const ry = topY + (botY - topY) * k;
    const hw = lw * (0.55 + k * 0.65);
    ctx.moveTo(-hw, ry);
    ctx.lineTo(hw, ry);
  }
  ctx.stroke();
  ctx.restore();
  h.drawAdditiveLogo(c, 0, 0, lw, lh, acc, 0.4);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderToxicAcidGlowText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65 + c.bass * 0.4) : 0.25;
  const acid = '#b8ff28';
  const emerald = '#22ff88';

  // Rising acid containment bubbles
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const life = (c.t * (0.35 + drive * 0.35) + h.hash(i * 5.3)) % 1;
    const bx = (h.hash(i * 9.7) - 0.5) * c.W * 0.72;
    const by = ty + c.H * 0.22 - life * c.H * 0.44;
    const r = (4 + h.hash(i * 3.1) * 9 + drive * 5) * c.u;
    ctx.strokeStyle = i % 2 === 0 ? acid : emerald;
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.7;
    ctx.lineWidth = 2 * c.u;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? emerald : acid, isSub ? '#e9ffcb' : '#f4ffd6');
  });
}

function renderToxicAcidGlowLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.65 + c.bass * 0.4) : 0.25;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const life = (c.t * (0.35 + drive * 0.35) + h.hash(i * 5.3)) % 1;
    const bx = (h.hash(i * 9.7) - 0.5) * lw * 1.4;
    const by = lh * 0.55 - life * lh * 1.15;
    const r = (4 + h.hash(i * 3.1) * 9 + drive * 5) * c.u;
    ctx.strokeStyle = i % 2 === 0 ? '#b8ff28' : '#22ff88';
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.72;
    ctx.lineWidth = 2 * c.u;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#b8ff28', 0.48 + drive * 0.3);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderBinaryMatrixText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.6 + c.kick * 0.45 + c.drop * 0.35) : 0.2;
  const cols = 16;
  const colW = (c.W * 0.82) / cols;
  const streakLen = (58 + drive * 84) * c.u;
  const nodeR = (2.4 + drive * 2.6) * c.u;

  // Vertical digital light-rain streaks + pulsing geometric data nodes (zero fillText characters)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#28f094';
  ctx.lineWidth = (2.0 + drive * 1.4) * c.u;
  ctx.globalAlpha = 0.28 + drive * 0.42;
  ctx.beginPath();
  for (let i = 0; i < cols; i++) {
    const x = -c.W * 0.41 + (i + 0.5) * colW;
    const speed = 0.38 + h.hash(i * 3.7) * 0.45 + drive * 0.4;
    const head = ((c.t * speed + h.hash(i * 7.1)) % 1) * c.H * 0.68 - c.H * 0.34;
    ctx.moveTo(x, ty + head);
    ctx.lineTo(x, ty + head - streakLen * (0.55 + h.hash(i * 5.3) * 0.55));
  }
  ctx.stroke();

  ctx.fillStyle = '#d8ffea';
  ctx.globalAlpha = 0.45 + drive * 0.48;
  ctx.beginPath();
  for (let i = 0; i < cols; i++) {
    const x = -c.W * 0.41 + (i + 0.5) * colW;
    const speed = 0.38 + h.hash(i * 3.7) * 0.45 + drive * 0.4;
    const head = ((c.t * speed + h.hash(i * 7.1)) % 1) * c.H * 0.68 - c.H * 0.34;
    ctx.moveTo(x + nodeR, ty + head);
    ctx.arc(x, ty + head, nodeR, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();

  h.both(c, ty, '900', h.MONO, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.MONO, '#28f094', '#f2fff8', 1);
  });
}

function renderBinaryMatrixLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.6 + c.kick * 0.45 + c.drop * 0.35) : 0.2;
  const cols = 14;
  const span = Math.max(lw * 1.45, c.W * 0.6);
  const streakLen = (48 + drive * 74) * c.u;
  const nodeR = (2.4 + drive * 2.5) * c.u;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#28f094';
  ctx.lineWidth = (2.0 + drive * 1.4) * c.u;
  ctx.globalAlpha = 0.3 + drive * 0.42;
  ctx.beginPath();
  for (let i = 0; i < cols; i++) {
    const x = -span * 0.5 + ((i + 0.5) / cols) * span;
    const head = ((c.t * (0.42 + h.hash(i * 3.7) * 0.42 + drive * 0.4) + h.hash(i * 7.1)) % 1) * lh * 1.4 - lh * 0.7;
    ctx.moveTo(x, head);
    ctx.lineTo(x, head - streakLen * (0.55 + h.hash(i * 5.3) * 0.5));
  }
  ctx.stroke();

  ctx.fillStyle = '#d8ffea';
  ctx.globalAlpha = 0.48 + drive * 0.45;
  ctx.beginPath();
  for (let i = 0; i < cols; i++) {
    const x = -span * 0.5 + ((i + 0.5) / cols) * span;
    const head = ((c.t * (0.42 + h.hash(i * 3.7) * 0.42 + drive * 0.4) + h.hash(i * 7.1)) % 1) * lh * 1.4 - lh * 0.7;
    ctx.moveTo(x + nodeR, head);
    ctx.arc(x, head, nodeR, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();

  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#28f094', 0.38 + drive * 0.25);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

// ================================================================
// 2. KINETIC / BOUNCE (+10)
// ================================================================

function renderElasticSpringText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const k = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.6, 0, 1.5) : 0.35;
  const osc = Math.sin(c.t * 9.5) * (0.14 + k * 0.24);
  const sx = 1 + osc;
  const sy = 1 - osc * 0.75;
  const col = h.palCss(pal, 2, 0.9, 0.55);
  const span = Math.min(c.W * 0.44, c.W * 0.34 * Math.max(0.8, Math.sqrt(c.textScale)));

  // Coiled spring tension lines at left & right anchors
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.2 * c.u;
  ctx.globalAlpha = 0.55 + k * 0.35;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    for (let s = 0; s <= 10; s++) {
      const f = s / 10;
      const px = dir * (span * 0.68 + f * span * 0.34 * sx);
      const py = ty + (s % 2 === 0 ? -1 : 1) * (s === 0 || s === 10 ? 0 : 12 * c.u / Math.max(0.6, sx));
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(0, ty);
  ctx.scale(sx, sy);
  h.both(c, 0, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 3 : 2, 0.9, 0.55), '#f7faff');
  });
  ctx.restore();
}

function renderElasticSpringLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const k = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.6, 0, 1.5) : 0.35;
  const osc = Math.sin(c.t * 9.5) * (0.14 + k * 0.24);
  const sx = 1 + osc;
  const sy = 1 - osc * 0.75;
  ctx.save();
  ctx.scale(sx, sy);
  h.drawAdditiveLogo(c, 0, 0, lw, lh, h.palCss(pal, 2, 0.9, 0.55), 0.4);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderPendulumSwingText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const amp = 0.16 + (c.ar ? c.bass * 0.14 + c.pulse * 0.1 : 0);
  const ang = Math.sin(c.t * 2.1) * amp;
  const pivotY = -c.H * 0.48;
  const col = h.palCss(pal, 2, 0.85, 0.55);

  ctx.save();
  ctx.translate(0, pivotY);
  ctx.rotate(ang);
  // Suspension rod + arc guide
  ctx.strokeStyle = col;
  ctx.lineWidth = 2 * c.u;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, ty - pivotY - c.H * 0.07);
  ctx.stroke();
  ctx.globalAlpha = 1;
  h.both(c, ty - pivotY, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.9, 0.55), '#f7faff');
  });
  ctx.restore();
}

function renderPendulumSwingLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const amp = 0.16 + (c.ar ? c.bass * 0.14 + c.pulse * 0.1 : 0);
  const ang = Math.sin(c.t * 2.1) * amp;
  const pivotY = -c.H * 0.48;
  ctx.save();
  ctx.translate(0, pivotY);
  ctx.rotate(ang);
  ctx.strokeStyle = h.palCss(pal, 2, 0.65, 0.55);
  ctx.lineWidth = 2 * c.u;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -pivotY - lh * 0.5);
  ctx.stroke();
  h.drawCrispLogo(c, 0, -pivotY, lw, lh);
  ctx.restore();
}

function renderEqualizerColumnsText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.kick * 0.55 + c.bass * 0.45 + c.pulse * 0.55 + c.drop * 0.45) : 0.22;
  const colA = h.palCss(pal, 2, 0.92, 0.58);
  const colB = h.palCss(pal, 1, 0.88, 0.54);
  const spanW = Math.min(c.W * 0.86, c.W * 0.66 * Math.max(0.8, Math.sqrt(c.textScale)));
  const auraR = c.H * (0.24 + drive * 0.14);

  // 1) Layered kinetic radial aura (zero vertical bars)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, ty, auraR * 0.08, 0, ty, auraR);
  g.addColorStop(0, h.palCss(pal, 2, 0.24 + drive * 0.34, 0.58));
  g.addColorStop(0.55, h.palCss(pal, 1, 0.12 + drive * 0.2, 0.54));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, ty, auraR, 0, Math.PI * 2);
  ctx.fill();

  // 2) Batched concentric radial shock-wave ellipses driven strictly by Kick+Bass
  const rx = spanW * (0.36 + drive * 0.16);
  const ry = c.H * (0.11 + drive * 0.08);
  ctx.strokeStyle = colA;
  ctx.lineWidth = (2.2 + drive * 2.2) * c.u;
  ctx.globalAlpha = 0.28 + drive * 0.55;
  ctx.beginPath();
  ctx.ellipse(0, ty, rx, ry, 0, 0, Math.PI * 2);
  ctx.moveTo(rx * 1.24, ty);
  ctx.ellipse(0, ty, rx * 1.24, ry * 1.28, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 3) Kinetic horizontal pulse wave ribbon flanking center
  const waveAmp = (6 + drive * 34) * c.u;
  ctx.strokeStyle = colB;
  ctx.lineWidth = (2.0 + drive * 1.8) * c.u;
  ctx.globalAlpha = 0.36 + drive * 0.48;
  ctx.beginPath();
  for (let s = 0; s <= 20; s++) {
    const f = s / 20;
    const x = (f - 0.5) * spanW;
    const env = Math.sin(f * Math.PI);
    const y = ty + Math.sin(c.t * 4.5 + f * Math.PI * 3.0) * waveAmp * env;
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // 4) Kinetic horizontal displacement echo + crisp foreground typography (bounded <= 12 draw calls total)
  const sliceShift = c.ar ? drive * 20 * c.u : 4 * c.u;
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    if (!isSub) {
      if (sliceShift > 0.5) {
        h.setFont(c, size, '900', h.FONT);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.28 + drive * 0.32;
        ctx.fillStyle = colA;
        ctx.fillText(txt, -sliceShift, y);
        ctx.fillStyle = colB;
        ctx.fillText(txt, sliceShift, y);
        ctx.restore();
      }
      h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, colA, '#f7faff', 1);
    } else {
      h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, colB, '#f7faff', 0);
    }
  });
}

function renderEqualizerColumnsLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.kick * 0.55 + c.bass * 0.45 + c.pulse * 0.55 + c.drop * 0.45) : 0.22;
  const colA = h.palCss(pal, 2, 0.92, 0.58);
  const colB = h.palCss(pal, 1, 0.88, 0.54);
  const auraR = Math.max(lw, lh) * (0.68 + drive * 0.34);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, auraR * 0.1, 0, 0, auraR);
  g.addColorStop(0, h.palCss(pal, 2, 0.26 + drive * 0.34, 0.58));
  g.addColorStop(0.55, h.palCss(pal, 1, 0.14 + drive * 0.2, 0.54));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  const rx = Math.max(lw * 0.65, c.W * 0.22) * (1 + drive * 0.24);
  const ry = Math.max(lh * 0.55, c.H * 0.14) * (1 + drive * 0.24);
  ctx.strokeStyle = colA;
  ctx.lineWidth = (2.2 + drive * 2.2) * c.u;
  ctx.globalAlpha = 0.3 + drive * 0.55;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.moveTo(rx * 1.24, 0);
  ctx.ellipse(0, 0, rx * 1.24, ry * 1.24, 0, 0, Math.PI * 2);
  ctx.stroke();

  const spanW = Math.max(lw * 1.45, c.W * 0.52);
  const waveAmp = (6 + drive * 32) * c.u;
  ctx.strokeStyle = colB;
  ctx.lineWidth = (2.0 + drive * 1.8) * c.u;
  ctx.globalAlpha = 0.36 + drive * 0.48;
  ctx.beginPath();
  for (let s = 0; s <= 20; s++) {
    const f = s / 20;
    const x = (f - 0.5) * spanW;
    const env = Math.sin(f * Math.PI);
    const y = Math.sin(c.t * 4.5 + f * Math.PI * 3.0) * waveAmp * env;
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const sliceShift = c.ar ? drive * 18 * c.u : 4 * c.u;
  if (sliceShift > 0.5) {
    ctx.globalAlpha = 0.26 + drive * 0.3;
    ctx.drawImage(logo, -lw / 2 - sliceShift, -lh / 2, lw, lh);
    ctx.drawImage(logo, -lw / 2 + sliceShift, -lh / 2, lw, lh);
  }
  ctx.restore();

  h.drawAdditiveLogo(c, 0, 0, lw, lh, colA, 0.38 + drive * 0.28);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderSpiralVortexInText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const spin = c.t * 2.4 + (c.ar ? c.bass * 1.2 : 0);
  const pull = c.ar ? h.clamp01(c.pulse * 0.7 + c.kick * 0.5) : 0.25;

  // Logarithmic spiral vortex arms behind subject
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let arm = 0; arm < 3; arm++) {
    ctx.strokeStyle = h.palCss(pal, arm + 1, 0.42 + pull * 0.35, 0.52);
    ctx.lineWidth = (2.4 + pull * 1.6) * c.u;
    ctx.beginPath();
    for (let s = 0; s <= 24; s++) {
      const k = s / 24;
      const r = (1 - k * 0.85) * c.H * 0.34;
      const a = spin + arm * ((Math.PI * 2) / 3) + k * 4.2;
      const px = Math.cos(a) * r * 1.4;
      const py = ty + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    const sc = 1 - pull * 0.08;
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(Math.sin(spin) * 0.08);
    ctx.scale(sc, sc);
    h.drawAdditiveText(c, txt, 0, 0, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.9, 0.56), '#f7faff');
    ctx.restore();
  });
}

function renderSpiralVortexInLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const spin = c.t * 2.4 + (c.ar ? c.bass * 1.2 : 0);
  const pull = c.ar ? h.clamp01(c.pulse * 0.7 + c.kick * 0.5) : 0.25;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let arm = 0; arm < 3; arm++) {
    ctx.strokeStyle = h.palCss(pal, arm + 1, 0.45 + pull * 0.35, 0.52);
    ctx.lineWidth = 2.6 * c.u;
    ctx.beginPath();
    for (let s = 0; s <= 22; s++) {
      const k = s / 22;
      const r = (1 - k * 0.85) * Math.max(lw, lh) * 0.75;
      const a = spin + arm * ((Math.PI * 2) / 3) + k * 4.0;
      if (s === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.rotate(Math.sin(spin) * 0.14);
  ctx.scale(1 - pull * 0.08, 1 - pull * 0.08);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderDoubleVisionShakeText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const shake = (5 + (c.ar ? c.kick * 28 + c.pulse * 22 : 4)) * c.u;
  const dx = Math.sin(c.t * 17) * shake;
  const dy = Math.cos(c.t * 13) * shake * 0.45;
  const colA = h.palCss(pal, 2, 0.78, 0.55);
  const colB = h.palCss(pal, 1, 0.78, 0.52);

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = colA;
    ctx.fillText(txt, -dx, y - dy);
    ctx.fillStyle = colB;
    ctx.fillText(txt, dx, y + dy);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.98;
    h.drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2.0 * c.u, size * 0.052), 'rgba(4,6,16,0.97)', '#f6f9ff');
    ctx.restore();
  });
}

function renderDoubleVisionShakeLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const shake = (5 + (c.ar ? c.kick * 28 + c.pulse * 22 : 4)) * c.u;
  const dx = Math.sin(c.t * 17) * shake;
  const dy = Math.cos(c.t * 13) * shake * 0.45;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.45;
  ctx.drawImage(logo, -lw / 2 - dx, -lh / 2 - dy, lw, lh);
  ctx.drawImage(logo, -lw / 2 + dx, -lh / 2 + dy, lw, lh);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.98;
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderGravitySlamText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const slam = c.ar ? h.clamp01(c.kick * 0.85 + c.pulse * 0.6 + c.drop * 0.5) : 0.25;
  const dropY = (1 - slam) * -28 * c.u + slam * 18 * c.u;
  const floorY = ty + c.H * 0.16 * Math.min(1.25, c.textScale);
  const col = h.palCss(pal, 2, 0.9, 0.56);

  // Impact stage floor shock line
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = (2 + slam * 4) * c.u;
  ctx.globalAlpha = 0.35 + slam * 0.6;
  const w = c.W * (0.28 + slam * 0.26);
  ctx.beginPath();
  ctx.moveTo(-w, floorY);
  ctx.lineTo(w, floorY);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(0, dropY);
  ctx.scale(1 + slam * 0.16, 1 - slam * 0.14);
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.9, 0.56), '#f8faff');
  });
  ctx.restore();
}

function renderGravitySlamLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const slam = c.ar ? h.clamp01(c.kick * 0.85 + c.pulse * 0.6 + c.drop * 0.5) : 0.25;
  const dropY = (1 - slam) * -26 * c.u + slam * 16 * c.u;
  const floorY = lh * 0.55 + 16 * c.u;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = h.palCss(pal, 2, 0.85, 0.56);
  ctx.lineWidth = (2 + slam * 4) * c.u;
  ctx.beginPath();
  ctx.moveTo(-lw * (0.6 + slam * 0.5), floorY);
  ctx.lineTo(lw * (0.6 + slam * 0.5), floorY);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(0, dropY);
  ctx.scale(1 + slam * 0.16, 1 - slam * 0.14);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderTurntableScratchText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const scratch = Math.sin(c.t * 4.5) * (0.14 + (c.ar ? c.pulse * 0.22 + c.kick * 0.16 : 0));
  const rBase = c.H * 0.24 * Math.min(1.25, Math.sqrt(c.textScale));
  const col = h.palCss(pal, 2, 0.72, 0.52);

  // Vinyl platter grooves behind text
  ctx.save();
  ctx.translate(0, ty);
  ctx.rotate(c.t * 0.9 + scratch * 2.5);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.6 * c.u;
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.22 + i * 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, rBase * (0.55 + i * 0.18), 0.15, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(0, ty);
  ctx.rotate(scratch);
  h.both(c, 0, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.9, 0.56), '#f5f8ff');
  });
  ctx.restore();
}

function renderTurntableScratchLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const scratch = Math.sin(c.t * 4.5) * (0.14 + (c.ar ? c.pulse * 0.22 + c.kick * 0.16 : 0));
  const rBase = Math.max(lw, lh) * 0.62;
  ctx.save();
  ctx.rotate(c.t * 0.9 + scratch * 2.5);
  ctx.strokeStyle = h.palCss(pal, 2, 0.68, 0.52);
  ctx.lineWidth = 2 * c.u;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, rBase * (0.62 + i * 0.14), 0.15, Math.PI * 1.85);
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.rotate(scratch);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderAccordionStretchText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const stretch = 1 + Math.sin(c.t * 2.8) * 0.06 + (c.ar ? Math.min(0.14, c.bass * 0.10 + c.pulse * 0.06) : 0);
  const col = h.palCss(pal, 2, 0.9, 0.55);

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.setFont(c, size, '900');
    const chars = Array.from(txt);
    const widths = chars.map((ch) => ctx.measureText(ch).width * stretch);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    ctx.save();
    ctx.textAlign = 'center';
    for (let i = 0; i < chars.length; i++) {
      const cx = x + widths[i] / 2;
      x += widths[i];
      h.drawAdditiveText(c, chars[i], cx, y, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.85, 0.55), col === '' ? '#fff' : '#f7faff');
    }
    ctx.restore();
  });
}

function renderAccordionStretchLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const stretch = 1 + Math.sin(c.t * 2.8) * 0.06 + (c.ar ? Math.min(0.14, c.bass * 0.10 + c.pulse * 0.06) : 0);
  ctx.save();
  ctx.scale(stretch, 1 / Math.sqrt(stretch));
  h.drawAdditiveLogo(c, 0, 0, lw, lh, h.palCss(pal, 2, 0.88, 0.55), 0.36);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderHeartbeatEkgText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const thump = c.ar ? h.clamp01(c.kick * 0.85 + c.pulse * 0.75) : 0.25;
  const ekgCol = h.palCss(pal, 1, 0.95, 0.58);
  const w = c.W * 0.82;
  const sweep = (c.t * 0.65) % 1;
  const spikeX = -w * 0.5 + sweep * w;
  const spikeH = (26 + thump * 85) * c.u;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = ekgCol;
  ctx.lineWidth = (2.6 + thump * 1.8) * c.u;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, ty);
  ctx.lineTo(spikeX - 24 * c.u, ty);
  ctx.lineTo(spikeX - 12 * c.u, ty - spikeH * 0.28);
  ctx.lineTo(spikeX, ty - spikeH);
  ctx.lineTo(spikeX + 10 * c.u, ty + spikeH * 0.65);
  ctx.lineTo(spikeX + 22 * c.u, ty);
  ctx.lineTo(w * 0.5, ty);
  ctx.stroke();
  ctx.restore();

  const sc = 1 + thump * 0.14;
  ctx.save();
  ctx.translate(0, ty);
  ctx.scale(sc, sc);
  h.both(c, 0, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, ekgCol, '#fff5f7');
  });
  ctx.restore();
}

function renderHeartbeatEkgLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const thump = c.ar ? h.clamp01(c.kick * 0.85 + c.pulse * 0.75) : 0.25;
  const ekgCol = h.palCss(pal, 1, 0.95, 0.58);
  const w = Math.max(lw * 1.7, c.W * 0.62);
  const spikeX = -w * 0.5 + ((c.t * 0.65) % 1) * w;
  const spikeH = (24 + thump * 80) * c.u;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = ekgCol;
  ctx.lineWidth = (2.6 + thump * 1.8) * c.u;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, 0);
  ctx.lineTo(spikeX - 20 * c.u, 0);
  ctx.lineTo(spikeX, -spikeH);
  ctx.lineTo(spikeX + 12 * c.u, spikeH * 0.6);
  ctx.lineTo(spikeX + 24 * c.u, 0);
  ctx.lineTo(w * 0.5, 0);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.scale(1 + thump * 0.14, 1 + thump * 0.14);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderSonicRippleEchoText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.55 + c.bass * 0.35) : 0.28;
  const colA = h.palCss(pal, 2, 0.88, 0.55);
  const colB = h.palCss(pal, 3, 0.82, 0.52);

  for (let i = 0; i < 4; i++) {
    const ph = (c.t * 0.75 + i / 4) % 1;
    const r = (40 + ph * (240 + drive * 120)) * c.u;
    drawRadialBurstRing(ctx, 0, ty, r, (2.8 - ph * 1.6) * c.u, i % 2 === 0 ? colA : colB, (1 - ph) * (0.35 + drive * 0.55));
  }

  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.setFont(c, size, '900');
    const echoSc = 1 + 0.08 * (0.4 + drive);
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(echoSc, echoSc);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22 + drive * 0.22;
    ctx.fillStyle = colA;
    ctx.fillText(txt, 0, 0);
    ctx.restore();
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? colB : colA, '#f7fbff');
  });
}

function renderSonicRippleEchoLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.55 + c.bass * 0.35) : 0.28;
  const colA = h.palCss(pal, 2, 0.88, 0.55);
  for (let i = 0; i < 4; i++) {
    const ph = (c.t * 0.75 + i / 4) % 1;
    const r = Math.max(lw, lh) * (0.35 + ph * (0.85 + drive * 0.45));
    drawRadialBurstRing(ctx, 0, 0, r, 2.5 * c.u, colA, (1 - ph) * (0.35 + drive * 0.55));
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.25 + drive * 0.28;
  const sc = 1.12 + drive * 0.14;
  ctx.drawImage(logo, (-lw * sc) / 2, (-lh * sc) / 2, lw * sc, lh * sc);
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

// ================================================================
// 3. ZEN / CALLIGRAPHY (+8)
// ================================================================

function renderKintsugiGoldText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const gleam = 0.65 + 0.35 * Math.sin(c.t * 1.7) + (c.ar ? c.pulse * 0.35 : 0);
  const span = c.W * 0.44;
  const seed = 7;

  // Fine branching gold lacquer seams
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let b = 0; b < 5; b++) {
    const y0 = ty + (b - 2) * 34 * c.u;
    ctx.strokeStyle = b % 2 === 0 ? '#ffd86b' : '#d49a1a';
    ctx.lineWidth = (1.6 + (b % 2) * 0.8) * c.u;
    ctx.globalAlpha = 0.42 * gleam;
    ctx.beginPath();
    ctx.moveTo(-span, y0);
    for (let s = 1; s <= 8; s++) {
      const k = s / 8;
      const py = y0 + (h.hash(seed + b * 17 + s * 5.3) - 0.5) * 44 * c.u;
      ctx.lineTo(-span + k * span * 2, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '700', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '700', h.SERIF, '#ffd86b', isSub ? '#f6dca0' : '#fff8e4');
  });
}

function renderKintsugiGoldLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const gleam = 0.65 + 0.35 * Math.sin(c.t * 1.7) + (c.ar ? c.pulse * 0.35 : 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let b = 0; b < 5; b++) {
    const y0 = (b - 2) * lh * 0.22;
    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 2 * c.u;
    ctx.globalAlpha = 0.42 * gleam;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.72, y0);
    for (let s = 1; s <= 7; s++) {
      ctx.lineTo(-lw * 0.72 + (s / 7) * lw * 1.44, y0 + (h.hash(b * 13 + s * 7.1) - 0.5) * lh * 0.25);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#ffd86b', 0.38 * gleam);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderToriiCrimsonSealText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const pulse = c.ar ? h.clamp01(c.pulse * 0.65 + c.bass * 0.4) : 0.15;
  const gw = Math.min(c.W * 0.82, c.W * 0.52 * Math.max(0.78, Math.sqrt(c.textScale)));
  const gh = c.H * 0.26 * Math.min(1.3, Math.sqrt(c.textScale));
  const vermilion = 'rgba(214,42,42,0.88)';

  // Minimalist Torii kasagi lintel + twin hashira pillars framing the title
  ctx.save();
  ctx.strokeStyle = vermilion;
  ctx.fillStyle = vermilion;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.68 + pulse * 0.28;
  // Curved top kasagi beam
  ctx.lineWidth = 7 * c.u;
  ctx.beginPath();
  ctx.moveTo(-gw * 0.54, ty - gh * 0.68);
  ctx.quadraticCurveTo(0, ty - gh * 0.56, gw * 0.54, ty - gh * 0.68);
  ctx.stroke();
  // Lower nuki crossbeam
  ctx.lineWidth = 4 * c.u;
  ctx.beginPath();
  ctx.moveTo(-gw * 0.44, ty - gh * 0.44);
  ctx.lineTo(gw * 0.44, ty - gh * 0.44);
  ctx.stroke();
  // Twin pillars
  ctx.lineWidth = 5 * c.u;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * gw * 0.36, ty - gh * 0.6);
    ctx.lineTo(sx * gw * 0.39, ty + gh * 0.7);
    ctx.stroke();
  }
  drawHankoStamp(ctx, gw * 0.46, ty + gh * 0.52, 16 * c.u);
  ctx.restore();

  h.both(c, ty, '800', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '800', h.SERIF, 'rgba(220,55,55,0.82)', isSub ? '#f6d8d4' : '#f8f3eb');
  });
}

function renderToriiCrimsonSealLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const pulse = c.ar ? h.clamp01(c.pulse * 0.65 + c.bass * 0.4) : 0.15;
  const gw = Math.max(lw * 1.35, c.W * 0.38);
  const gh = Math.max(lh * 0.9, c.H * 0.24);
  ctx.save();
  ctx.strokeStyle = 'rgba(214,42,42,0.88)';
  ctx.globalAlpha = 0.72 + pulse * 0.25;
  ctx.lineWidth = 7 * c.u;
  ctx.beginPath();
  ctx.moveTo(-gw * 0.54, -gh * 0.68);
  ctx.quadraticCurveTo(0, -gh * 0.56, gw * 0.54, -gh * 0.68);
  ctx.stroke();
  ctx.lineWidth = 5 * c.u;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * gw * 0.36, -gh * 0.6);
    ctx.lineTo(sx * gw * 0.39, gh * 0.68);
    ctx.stroke();
  }
  drawHankoStamp(ctx, gw * 0.46, gh * 0.5, 16 * c.u);
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderBambooWindSwayText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const sway = Math.sin(c.t * 1.4) * (0.045 + (c.ar ? c.bass * 0.06 : 0));

  // Silhouetted bamboo stalks flanking left/right
  ctx.save();
  ctx.strokeStyle = 'rgba(130,220,165,0.45)';
  for (let b = 0; b < 4; b++) {
    const side = b < 2 ? -1 : 1;
    const bx = side * (c.W * 0.34 + (b % 2) * 34 * c.u);
    const lean = Math.sin(c.t * 1.2 + b) * 18 * c.u + sway * 160 * c.u;
    ctx.lineWidth = (5 - (b % 2) * 1.5) * c.u;
    ctx.beginPath();
    ctx.moveTo(bx, c.H * 0.46);
    ctx.quadraticCurveTo(bx + lean * 0.5, 0, bx + lean, -c.H * 0.46);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.transform(1, 0, sway, 1, 0, 0);
  h.both(c, ty, '700', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '700', h.SERIF, 'rgba(120,230,165,0.78)', isSub ? '#d2f5de' : '#f2fcf5');
  });
  ctx.restore();
}

function renderBambooWindSwayLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const sway = Math.sin(c.t * 1.4) * (0.05 + (c.ar ? c.bass * 0.07 : 0));
  ctx.save();
  ctx.strokeStyle = 'rgba(130,220,165,0.48)';
  for (const side of [-1, 1]) {
    const bx = side * Math.max(lw * 0.65, c.W * 0.24);
    ctx.lineWidth = 4.5 * c.u;
    ctx.beginPath();
    ctx.moveTo(bx, c.H * 0.44);
    ctx.quadraticCurveTo(bx + sway * 90 * c.u, 0, bx + sway * 180 * c.u, -c.H * 0.44);
    ctx.stroke();
  }
  ctx.transform(1, 0, sway, 1, 0, 0);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderWaterMirrorReflectionText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const rip = 1 + (c.ar ? c.bass * 0.08 + c.pulse * 0.06 : 0);
  const horizonY = ty + c.H * 0.08 * Math.min(1.2, c.textScale);
  const col = h.palCss(pal, 2, 0.85, 0.56);

  // Upper crisp hero
  h.both(c, ty - c.H * 0.03, '800', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '800', h.SERIF, col, isSub ? '#c9ebff' : '#f4fbff');
  });

  // Water horizon hairline
  ctx.save();
  ctx.strokeStyle = 'rgba(180,235,255,0.52)';
  ctx.lineWidth = 1.6 * c.u;
  ctx.beginPath();
  ctx.moveTo(-c.W * 0.42, horizonY);
  ctx.lineTo(c.W * 0.42, horizonY);
  ctx.stroke();

  // Vertically flipped water-rippled reflection
  const refSize = h.mainSize(c, '800', h.SERIF, 1);
  h.setFont(c, refSize, '800', h.SERIF);
  const strips = 6;
  const sh = (refSize * 0.9) / strips;
  for (let i = 0; i < strips; i++) {
    const sy = horizonY + i * sh;
    const dx = Math.sin(c.t * 3.1 + i * 1.1) * (4 + rip * 7) * c.u;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
    ctx.clip();
    ctx.translate(dx, horizonY * 2 + c.H * 0.03 - ty);
    ctx.scale(1, -0.82);
    ctx.globalAlpha = (1 - i / strips) * 0.42;
    ctx.fillStyle = col;
    if (c.hasText) ctx.fillText(c.text, 0, ty);
    ctx.restore();
  }
  ctx.restore();
}

function renderWaterMirrorReflectionLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const rip = 1 + (c.ar ? c.bass * 0.08 + c.pulse * 0.06 : 0);
  const topOffset = -lh * 0.14;
  h.drawCrispLogo(c, 0, topOffset, lw, lh);
  const horizonY = lh * 0.38;
  ctx.strokeStyle = 'rgba(180,235,255,0.55)';
  ctx.lineWidth = 1.8 * c.u;
  ctx.beginPath();
  ctx.moveTo(-lw * 0.72, horizonY);
  ctx.lineTo(lw * 0.72, horizonY);
  ctx.stroke();
  const strips = 6;
  const sh = (lh * 0.7) / strips;
  for (let i = 0; i < strips; i++) {
    const sy = horizonY + i * sh;
    const dx = Math.sin(c.t * 3.1 + i * 1.1) * (4 + rip * 7) * c.u;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
    ctx.clip();
    ctx.translate(dx, horizonY * 2 - topOffset);
    ctx.scale(1, -0.78);
    ctx.globalAlpha = (1 - i / strips) * 0.42;
    h.drawCrispLogo(c, 0, 0, lw, lh);
    ctx.restore();
  }
}

function renderFireflyLanternsText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const glow = 0.65 + 0.35 * Math.sin(c.t * 2.1) + (c.ar ? c.pulse * 0.35 : 0);

  // Drifting warm amber fireflies
  for (let i = 0; i < 16; i++) {
    const ph = c.t * (0.18 + h.hash(i * 3.1) * 0.16) + h.hash(i * 7.7);
    const fx = (Math.sin(ph * 3.1 + i) * 0.38 + (h.hash(i * 5.9) - 0.5) * 0.45) * c.W;
    const fy = ty + (Math.cos(ph * 2.3 + i * 1.7) * 0.26) * c.H;
    const r = (9 + h.hash(i) * 14 + (c.ar ? c.pulse * 8 : 0)) * c.u;
    const flicker = 0.45 + 0.55 * Math.sin(c.t * 2.5 + i * 2.1);
    drawSoftOrb(ctx, fx, fy, r, '#fffbe0', 'rgba(255,190,65,0.65)', flicker * 0.85);
  }

  h.both(c, ty, '700', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '700', h.SERIF, `rgba(255,198,84,${(0.75 * glow).toFixed(2)})`, isSub ? '#ffe5a8' : '#fff7e0');
  });
}

function renderFireflyLanternsLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  for (let i = 0; i < 14; i++) {
    const ph = c.t * (0.2 + h.hash(i * 3.1) * 0.15) + h.hash(i * 7.7);
    const fx = Math.sin(ph * 3.1 + i) * lw * 0.72;
    const fy = Math.cos(ph * 2.3 + i * 1.7) * lh * 0.65;
    const r = (10 + h.hash(i) * 14 + (c.ar ? c.pulse * 8 : 0)) * c.u;
    drawSoftOrb(ctx, fx, fy, r, '#fffbe0', 'rgba(255,190,65,0.65)', 0.75);
  }
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#ffc654', 0.42);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderOrigamiFoldText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const open = 0.65 + 0.35 * Math.sin(c.t * 1.5) + (c.ar ? c.pulse * 0.32 : 0);
  const w = Math.min(c.W * 0.72, c.W * 0.44 * Math.max(0.8, Math.sqrt(c.textScale))) * open;
  const hh = c.H * 0.24 * open;

  // Symmetric geometric folded paper facet triangles behind text
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.sin(c.t * 0.7) * 0.2;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.2 + (i % 2) * 0.12, 0.48);
    ctx.strokeStyle = 'rgba(245,248,255,0.45)';
    ctx.lineWidth = 1.4 * c.u;
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(Math.cos(a) * w * 0.55, ty + Math.sin(a) * hh);
    ctx.lineTo(Math.cos(a + 0.9) * w * 0.48, ty + Math.sin(a + 0.9) * hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '800', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '800', h.FONT, h.palCss(pal, isSub ? 3 : 2, 0.85, 0.56), '#f8faff');
  });
}

function renderOrigamiFoldLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const open = 0.75 + 0.25 * Math.sin(c.t * 1.5) + (c.ar ? c.pulse * 0.28 : 0);
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.sin(c.t * 0.7) * 0.2;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.24, 0.48);
    ctx.strokeStyle = 'rgba(245,248,255,0.48)';
    ctx.lineWidth = 1.5 * c.u;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * lw * 0.65 * open, Math.sin(a) * lh * 0.65 * open);
    ctx.lineTo(Math.cos(a + 0.9) * lw * 0.58 * open, Math.sin(a + 0.9) * lh * 0.58 * open);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderStarlightConstellationText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const twinkle = 0.6 + 0.4 * Math.sin(c.t * 2.1) + (c.ar ? c.pulse * 0.4 : 0);
  const col = h.palCss(pal, 2, 0.82, 0.6);
  const count = 10;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3;
    const rx = (0.18 + h.hash(i * 5.1) * 0.22) * c.W;
    const ry = (0.1 + h.hash(i * 9.3) * 0.16) * c.H;
    STAR_PTS_X[i] = Math.cos(a) * rx;
    STAR_PTS_Y[i] = ty + Math.sin(a) * ry;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.3 * c.u;
  ctx.globalAlpha = 0.38 * twinkle;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    ctx.moveTo(STAR_PTS_X[i], STAR_PTS_Y[i]);
    ctx.lineTo(STAR_PTS_X[next], STAR_PTS_Y[next]);
  }
  ctx.stroke();
  const orbR = (8 + (c.ar ? c.pulse * 6 : 0)) * c.u;
  for (let i = 0; i < count; i++) {
    drawSoftOrb(ctx, STAR_PTS_X[i], STAR_PTS_Y[i], orbR, '#ffffff', col, 0.85);
  }
  ctx.restore();

  h.both(c, ty, '700', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '700', h.SERIF, col, isSub ? '#d8eaff' : '#f8fbff');
  });
}

function renderStarlightConstellationLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const col = h.palCss(pal, 2, 0.85, 0.6);
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + c.t * 0.15;
    STAR_PTS_X[i] = Math.cos(a) * lw * 0.72;
    STAR_PTS_Y[i] = Math.sin(a) * lh * 0.68;
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.4 * c.u;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    ctx.moveTo(STAR_PTS_X[i], STAR_PTS_Y[i]);
    ctx.lineTo(STAR_PTS_X[next], STAR_PTS_Y[next]);
  }
  ctx.stroke();
  const orbR = (8 + (c.ar ? c.pulse * 6 : 0)) * c.u;
  for (let i = 0; i < count; i++) {
    drawSoftOrb(ctx, STAR_PTS_X[i], STAR_PTS_Y[i], orbR, '#ffffff', col, 0.85);
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderAutumnMomijiFallText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  h.both(c, ty, '700', h.SERIF, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '700', h.SERIF, 'rgba(255,115,48,0.82)', isSub ? '#ffd7a8' : '#fff2e2');
  });
  const sp = c.ar ? 1 + c.bass * 0.65 : 1;
  for (let i = 0; i < 18; i++) {
    const life = (c.t * 0.13 * sp * (0.6 + h.hash(i)) + h.hash(i * 9)) % 1;
    const x = -c.W * 0.5 + (h.hash(i * 3) + life * 0.28 + Math.sin(life * 5 + i) * 0.06) * c.W * 1.05;
    const y = -c.H * 0.5 + life * c.H;
    const sz = (9 + h.hash(i * 7) * 10) * c.u;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(life * 6 + i);
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.88;
    drawMapleLeaf(ctx, sz, i % 3 === 0 ? '#e63b24' : i % 3 === 1 ? '#ff7a1a' : '#ffba3b', 'rgba(255,230,180,0.55)');
    ctx.restore();
  }
}

function renderAutumnMomijiFallLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#ff7a1a', 0.38);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  const sp = c.ar ? 1 + c.bass * 0.65 : 1;
  for (let i = 0; i < 16; i++) {
    const life = (c.t * 0.13 * sp * (0.6 + h.hash(i)) + h.hash(i * 9)) % 1;
    const x = -c.W * 0.5 + (h.hash(i * 3) + life * 0.28 + Math.sin(life * 5 + i) * 0.06) * c.W * 1.05;
    const y = -c.H * 0.5 + life * c.H;
    const sz = (9 + h.hash(i * 7) * 10) * c.u;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(life * 6 + i);
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.88;
    drawMapleLeaf(ctx, sz, i % 2 === 0 ? '#e63b24' : '#ff8c24', 'rgba(255,230,180,0.55)');
    ctx.restore();
  }
}

// ================================================================
// 4. 3D / EXPLOSIVE (+8)
// ================================================================

function renderGyroRings3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.6) : 0.22;
  const rx = Math.min(c.W * 0.44, c.W * 0.3 * Math.max(0.8, Math.sqrt(c.textScale)));

  const drawRing = (tilt: number, speed: number, colIdx: number, backHalf: boolean) => {
    const ry = rx * (0.28 + 0.14 * Math.abs(Math.sin(c.t * speed)));
    ctx.save();
    ctx.translate(0, ty);
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = h.palCss(pal, colIdx, 0.72 + drive * 0.25, 0.56);
    ctx.lineWidth = (3 + drive * 2) * c.u;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, backHalf ? Math.PI : 0, backHalf ? Math.PI * 2 : Math.PI);
    ctx.stroke();
    ctx.restore();
  };

  drawRing(0.45, 1.3, 1, true);
  drawRing(-0.45, 1.7, 2, true);
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 1 : 2, 0.9, 0.56), '#f8fbff');
  });
  drawRing(0.45, 1.3, 1, false);
  drawRing(-0.45, 1.7, 2, false);
}

function renderGyroRings3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.bass * 0.65 + c.pulse * 0.6) : 0.22;
  const rx = Math.max(lw, lh) * 0.68;
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i - 1) * 0.62 + c.t * (0.35 + i * 0.15));
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = h.palCss(pal, i + 1, 0.7 + drive * 0.25, 0.56);
    ctx.lineWidth = 3 * c.u;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, rx * (0.28 + 0.15 * Math.sin(c.t * 1.4 + i)), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderCrystalFacets3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.55) : 0.25;
  const r = c.H * 0.26 * Math.min(1.3, Math.sqrt(c.textScale)) * (1 + drive * 0.16);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + c.t * 0.4;
    const a1 = a0 + 0.55;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.2 + drive * 0.22, 0.52);
    ctx.strokeStyle = 'rgba(235,248,255,0.62)';
    ctx.lineWidth = 1.6 * c.u;
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(Math.cos(a0) * r * 1.4, ty + Math.sin(a0) * r);
    ctx.lineTo(Math.cos(a1) * r * 1.2, ty + Math.sin(a1) * r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.92, 0.6), '#ffffff');
  });
}

function renderCrystalFacets3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const drive = c.ar ? h.clamp01(c.pulse * 0.75 + c.kick * 0.55) : 0.25;
  const r = Math.max(lw, lh) * 0.68 * (1 + drive * 0.16);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2 + c.t * 0.4;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.22 + drive * 0.22, 0.52);
    ctx.strokeStyle = 'rgba(235,248,255,0.62)';
    ctx.lineWidth = 1.6 * c.u;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    ctx.lineTo(Math.cos(a0 + 0.55) * r * 0.86, Math.sin(a0 + 0.55) * r * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderInfinityTunnel3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const speed = 0.65 + (c.ar ? c.bass * 0.75 : 0);
  const baseW = c.W * 0.76;
  const baseH = c.H * 0.56;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const ph = (c.t * speed + i / 9) % 1;
    const sc = 0.12 + ph * ph * 1.1;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, ph * 0.75, 0.52);
    ctx.lineWidth = (1.5 + ph * 3.5) * c.u;
    ctx.strokeRect((-baseW * sc) / 2, ty - (baseH * sc) / 2, baseW * sc, baseH * sc);
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    for (let e = 3; e >= 1; e--) {
      const sc = 1 - e * 0.08;
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(sc, sc);
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = h.palCss(pal, e, 0.85, 0.5);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.92, 0.58), '#f8fbff');
  });
}

function renderInfinityTunnel3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const speed = 0.65 + (c.ar ? c.bass * 0.75 : 0);
  const baseW = Math.max(lw * 1.6, c.W * 0.68);
  const baseH = Math.max(lh * 1.5, c.H * 0.54);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const ph = (c.t * speed + i / 9) % 1;
    const sc = 0.12 + ph * ph * 1.1;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, ph * 0.75, 0.52);
    ctx.lineWidth = (1.5 + ph * 3.5) * c.u;
    ctx.strokeRect((-baseW * sc) / 2, (-baseH * sc) / 2, baseW * sc, baseH * sc);
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderCarouselOrbit3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const spin = c.t * 1.45 + (c.ar ? c.bass * 0.65 : 0);
  const rx = c.W * 0.34 * Math.min(1.25, Math.sqrt(c.textScale));
  const ry = c.H * 0.095 * Math.min(1.25, Math.sqrt(c.textScale));

  // Back half of 3D orbital ring + luminous nodes behind the single crisp text
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = h.palCss(pal, 2, 0.55, 0.58);
  ctx.lineWidth = 2.2 * c.u;
  ctx.beginPath();
  ctx.ellipse(0, ty, rx, ry, -0.06, Math.PI, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    const z = Math.sin(a);
    if (z >= 0) continue;
    const ox = Math.cos(a) * rx;
    const oy = ty + z * ry;
    const rad = (4.5 + 3 * (0.5 + 0.5 * z) + (c.ar ? c.pulse * 3.5 : 0)) * c.u;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.72, 0.62);
    ctx.beginPath();
    ctx.arc(ox, oy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Single crisp main text with subtle 3D orbital glide (zero overlapping duplicate text!)
  const glideX = Math.sin(spin * 0.5) * 14 * c.u;
  const beatSc = 1 + (c.ar ? c.pulse * 0.06 : 0);
  ctx.save();
  ctx.translate(glideX, 0);
  ctx.scale(beatSc, beatSc);
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.drawAdditiveText(
      c,
      txt,
      0,
      y,
      size,
      '900',
      h.FONT,
      h.palCss(pal, isSub ? 1 : 2, 0.9, 0.58),
      isSub ? h.palCss(pal, 4, 0.96, 0.84) : '#ffffff'
    );
  });
  ctx.restore();

  // Front half of 3D orbital ring + bright foreground nodes
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = h.palCss(pal, 1, 0.62, 0.62);
  ctx.lineWidth = 2.4 * c.u;
  ctx.beginPath();
  ctx.ellipse(0, ty, rx, ry, -0.06, 0, Math.PI);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    const z = Math.sin(a);
    if (z < 0) continue;
    const ox = Math.cos(a) * rx;
    const oy = ty + z * ry;
    const rad = (5.5 + 3.5 * z + (c.ar ? c.pulse * 4 : 0)) * c.u;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ox, oy, rad * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.85, 0.64);
    ctx.beginPath();
    ctx.arc(ox, oy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderCarouselOrbit3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const spin = c.t * 1.45 + (c.ar ? c.bass * 0.65 : 0);
  const rx = Math.max(lw * 0.72, c.W * 0.24);
  const ry = Math.max(lh * 0.22, c.H * 0.08);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = h.palCss(pal, 2, 0.55, 0.58);
  ctx.lineWidth = 2.2 * c.u;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, -0.06, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const beatSc = 1 + (c.ar ? c.pulse * 0.06 : 0);
  ctx.save();
  ctx.scale(beatSc, beatSc);
  h.drawAdditiveLogo(c, 0, 0, lw, lh, h.palCss(pal, 2, 0.9, 0.58), 0.42);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = h.palCss(pal, 1, 0.62, 0.62);
  ctx.lineWidth = 2.4 * c.u;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, -0.06, 0, Math.PI);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    const z = Math.sin(a);
    if (z < 0) continue;
    const rad = (5 + 3 * z + (c.ar ? c.pulse * 3.5 : 0)) * c.u;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.85, 0.64);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rx, z * ry, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderOrigamiPrism3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const rot = c.t * 0.9 + (c.ar ? c.bass * 0.5 : 0);
  const r = c.H * 0.25 * Math.min(1.25, Math.sqrt(c.textScale));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a0 = rot + (i / 6) * Math.PI * 2;
    const a1 = a0 + Math.PI / 3;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.24, 0.5);
    ctx.strokeStyle = h.palCss(pal, 4, 0.72, 0.72);
    ctx.lineWidth = 1.8 * c.u;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * r * 1.4, ty + Math.sin(a0) * r * 0.75);
    ctx.lineTo(Math.cos(a1) * r * 1.4, ty + Math.sin(a1) * r * 0.75);
    ctx.lineTo(0, ty - r * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.9, 0.58), '#f8fbff');
  });
}

function renderOrigamiPrism3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const rot = c.t * 0.9 + (c.ar ? c.bass * 0.5 : 0);
  const r = Math.max(lw, lh) * 0.65;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a0 = rot + (i / 6) * Math.PI * 2;
    const a1 = a0 + Math.PI / 3;
    ctx.fillStyle = h.palCss(pal, (i % 3) + 1, 0.24, 0.5);
    ctx.strokeStyle = h.palCss(pal, 4, 0.72, 0.72);
    ctx.lineWidth = 1.8 * c.u;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r * 0.65);
    ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r * 0.65);
    ctx.lineTo(0, -r * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderNeonWireframeDepthText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const col = h.palCss(pal, 2, 0.9, 0.58);
  const dx = Math.sin(c.t * 1.1) * 18 * c.u;
  const dy = (14 + (c.ar ? c.bass * 18 : 4)) * c.u;

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let d = 6; d >= 1; d--) {
      const k = d / 6;
      ctx.fillStyle = h.palCss(pal, (d % 2) + 1, 0.34 * (1 - k * 0.45), 0.5);
      ctx.fillText(txt, dx * k, y + dy * k);
    }
    ctx.restore();
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, col, '#ffffff');
  });
}

function renderNeonWireframeDepthLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const col = h.palCss(pal, 2, 0.9, 0.58);
  const dx = Math.sin(c.t * 1.1) * 18 * c.u;
  const dy = (14 + (c.ar ? c.bass * 18 : 4)) * c.u;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let d = 5; d >= 1; d--) {
    const k = d / 5;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2 * c.u;
    ctx.globalAlpha = 0.4 * (1 - k * 0.45);
    ctx.strokeRect(-lw / 2 + dx * k, -lh / 2 + dy * k, lw, lh);
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderStarfieldWarp3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const speed = 0.8 + (c.ar ? c.bass * 1.3 + c.pulse * 0.8 : 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + h.hash(i * 3.1) * 0.2;
    const ph = (c.t * speed * (0.6 + h.hash(i * 5.7) * 0.7) + h.hash(i * 9.1)) % 1;
    const r0 = ph * ph * c.W * 0.46;
    const r1 = r0 + (18 + ph * 80) * c.u;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, ph * 0.85, 0.6);
    ctx.lineWidth = (1.2 + ph * 2.4) * c.u;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, ty + Math.sin(a) * r0 * 0.65);
    ctx.lineTo(Math.cos(a) * r1, ty + Math.sin(a) * r1 * 0.65);
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.9, 0.58), '#f8fbff');
  });
}

function renderStarfieldWarp3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const speed = 0.8 + (c.ar ? c.bass * 1.3 + c.pulse * 0.8 : 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + h.hash(i * 3.1) * 0.2;
    const ph = (c.t * speed * (0.6 + h.hash(i * 5.7) * 0.7) + h.hash(i * 9.1)) % 1;
    const r0 = ph * ph * c.W * 0.46;
    const r1 = r0 + (18 + ph * 80) * c.u;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, ph * 0.85, 0.6);
    ctx.lineWidth = (1.2 + ph * 2.4) * c.u;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.65);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.65);
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderChromeBevel3dText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const shine = Math.sin(c.t * 1.9) * 0.22;
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    // Multi-step metallic extrusion
    for (let d = 5; d >= 1; d--) {
      ctx.fillStyle = d === 5 ? '#0b0e18' : d > 2 ? '#3f4a62' : '#8b9ab8';
      ctx.fillText(txt, d * 2.2 * c.u, y + d * 2.6 * c.u);
    }
    const grad = ctx.createLinearGradient(0, y - size * 0.55, 0, y + size * 0.55);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(h.clamp(0.45 + shine, 0.15, 0.82), '#d6e4f8');
    grad.addColorStop(h.clamp(0.5 + shine, 0.18, 0.86), h.palCss(pal, 2, 1, 0.56));
    grad.addColorStop(1, '#f4f8ff');
    const bevRim = Math.max(2.2 * c.u, size * 0.056);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(txt, Math.round(-1.2 * c.u), Math.round(y - 1.2 * c.u));
    h.drawAtlasRimFillText(ctx, txt, 0, y, bevRim, 'rgba(4,6,18,0.97)', '#ffffff');
    ctx.fillStyle = grad;
    ctx.fillText(txt, 0, Math.round(y));
  });
}

function renderChromeBevel3dLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  for (let d = 4; d >= 1; d--) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.drawImage(logo, -lw / 2 + d * 2.5 * c.u, -lh / 2 + d * 2.8 * c.u, lw, lh);
    ctx.restore();
  }
  h.drawAdditiveLogo(c, -1.5 * c.u, -1.5 * c.u, lw, lh, h.palCss(pal, 4, 0.9, 0.82), 0.35);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

// ================================================================
// 5. DROP IMPACT (+14)
// ================================================================

function renderDropSupernovaText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const boom = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.75 + c.kick * 0.45, 0, 1.6) : 0.45;
  const r = c.H * (0.28 + boom * 0.22);
  drawSoftOrb(ctx, 0, ty, r, '#ffffff', h.palCss(pal, 2, 0.65, 0.6), 0.6 + boom * 0.35);
  drawRadialBurstRing(ctx, 0, ty, r * 0.92, (4 + boom * 5) * c.u, h.palCss(pal, 4, 0.95, 0.8), 0.75);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + c.t * 0.5;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, 0.65, 0.6);
    ctx.lineWidth = (2 + boom * 3) * c.u;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.2, ty + Math.sin(a) * r * 0.2);
    ctx.lineTo(Math.cos(a) * r * 1.45, ty + Math.sin(a) * r * 1.1);
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 1, 0.62), '#ffffff');
  });
}

function renderDropSupernovaLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const boom = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.75 + c.kick * 0.45, 0, 1.6) : 0.45;
  const r = Math.max(lw, lh) * (0.65 + boom * 0.45);
  drawSoftOrb(ctx, 0, 0, r, '#ffffff', h.palCss(pal, 2, 0.65, 0.6), 0.6 + boom * 0.35);
  drawRadialBurstRing(ctx, 0, 0, r * 0.9, (4 + boom * 5) * c.u, '#ffffff', 0.7);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropBassCannonText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const boom = c.ar ? h.clamp(c.kick * 0.8 + c.bass * 0.55 + c.drop * 0.8, 0, 1.6) : 0.35;
  const sx = c.W * 0.34;
  for (const side of [-1, 1]) {
    for (let r = 0; r < 3; r++) {
      const rr = (36 + r * 30 + boom * 38) * c.u;
      drawRadialBurstRing(ctx, side * sx, ty, rr, 3 * c.u, h.palCss(pal, r + 1, 0.8, 0.55), 0.68);
    }
  }
  ctx.save();
  ctx.translate(0, ty);
  ctx.scale(1 + boom * 0.14, 1 - boom * 0.06);
  h.both(c, 0, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 1, 0.95, 0.56), '#ffffff');
  });
  ctx.restore();
}

function renderDropBassCannonLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const boom = c.ar ? h.clamp(c.kick * 0.8 + c.bass * 0.55 + c.drop * 0.8, 0, 1.6) : 0.35;
  const sx = Math.max(lw * 0.72, c.W * 0.28);
  for (const side of [-1, 1]) {
    for (let r = 0; r < 3; r++) {
      drawRadialBurstRing(ctx, side * sx, 0, (34 + r * 28 + boom * 36) * c.u, 3 * c.u, h.palCss(pal, r + 1, 0.8, 0.55), 0.68);
    }
  }
  ctx.save();
  ctx.scale(1 + boom * 0.15, 1 - boom * 0.06);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderDropLightningStormText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const boom = c.ar ? h.clamp(c.pulse * 0.8 + c.kick * 0.7 + c.drop * 0.7, 0, 1.5) : 0.35;
  const seed = Math.floor(c.t * 4);
  for (let i = 0; i < 6; i++) {
    const x0 = (h.hash(seed + i * 7.1) - 0.5) * c.W * 0.85;
    const x1 = (h.hash(seed + i * 11.3) - 0.5) * c.W * 0.52;
    drawBolt(ctx, x0, -c.H * 0.48, x1, ty + (i % 2 === 0 ? 1 : -1) * c.H * 0.14, 10, (22 + boom * 24) * c.u, seed * 19 + i * 31, h.hash, h.palCss(pal, (i % 2) + 2, 0.95, 0.65), (2.4 + boom * 1.6) * c.u);
  }
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, '#9be8ff', '#ffffff');
  });
}

function renderDropLightningStormLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const boom = c.ar ? h.clamp(c.pulse * 0.8 + c.kick * 0.7 + c.drop * 0.7, 0, 1.5) : 0.35;
  const seed = Math.floor(c.t * 4);
  for (let i = 0; i < 6; i++) {
    const x0 = (h.hash(seed + i * 7.1) - 0.5) * c.W * 0.85;
    const x1 = (h.hash(seed + i * 11.3) - 0.5) * lw * 1.1;
    drawBolt(ctx, x0, -c.H * 0.48, x1, (i % 2 === 0 ? 1 : -1) * lh * 0.35, 10, (20 + boom * 22) * c.u, seed * 19 + i * 31, h.hash, h.palCss(pal, 2, 0.95, 0.65), 2.8 * c.u);
  }
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#9be8ff', 0.45);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropLaserCageText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const sweep = Math.sin(c.t * 2.6) * (0.28 + (c.ar ? c.bass * 0.2 : 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = (2.6 + (c.ar ? c.pulse * 2 : 0)) * c.u;
  for (let grp = 0; grp < 3; grp++) {
    ctx.strokeStyle = h.palCss(pal, grp + 1, 0.72, 0.58);
    ctx.beginPath();
    for (let i = grp; i < 8; i += 3) {
      const xTop = ((i - 3.5) / 3.5) * c.W * 0.38;
      const xBot = xTop * 1.45 + Math.sin(sweep + i) * c.W * 0.14;
      ctx.moveTo(xTop, -c.H * 0.5);
      ctx.lineTo(xBot, c.H * 0.5);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.95, 0.6), '#ffffff');
  });
}

function renderDropLaserCageLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const sweep = Math.sin(c.t * 2.6) * (0.28 + (c.ar ? c.bass * 0.2 : 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 2.8 * c.u;
  for (let grp = 0; grp < 3; grp++) {
    ctx.strokeStyle = h.palCss(pal, grp + 1, 0.72, 0.58);
    ctx.beginPath();
    for (let i = grp; i < 8; i += 3) {
      const xTop = ((i - 3.5) / 3.5) * c.W * 0.38;
      ctx.moveTo(xTop, -c.H * 0.5);
      ctx.lineTo(xTop * 1.4 + Math.sin(sweep + i) * c.W * 0.14, c.H * 0.5);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropSeismicQuakeText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const q = c.ar ? h.clamp(c.kick * 0.9 + c.drop * 0.8 + c.pulse * 0.5, 0, 1.6) : 0.3;
  const jx = Math.sin(c.t * 23) * (4 + q * 18) * c.u;
  const jy = Math.cos(c.t * 19) * (3 + q * 14) * c.u;
  const col = h.palCss(pal, 1, 0.92, 0.56);

  // Tectonic crack line across center
  drawBolt(ctx, -c.W * 0.45, ty + c.H * 0.18, c.W * 0.45, ty + c.H * 0.18, 14, (14 + q * 16) * c.u, 41, h.hash, col, 2.8 * c.u);
  ctx.save();
  ctx.translate(jx, jy);
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, col, '#fff8f4');
  });
  ctx.restore();
}

function renderDropSeismicQuakeLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const q = c.ar ? h.clamp(c.kick * 0.9 + c.drop * 0.8 + c.pulse * 0.5, 0, 1.6) : 0.3;
  const jx = Math.sin(c.t * 23) * (4 + q * 18) * c.u;
  const jy = Math.cos(c.t * 19) * (3 + q * 14) * c.u;
  drawBolt(ctx, -c.W * 0.44, lh * 0.58, c.W * 0.44, lh * 0.58, 12, (12 + q * 16) * c.u, 41, h.hash, h.palCss(pal, 1, 0.9, 0.56), 2.8 * c.u);
  ctx.save();
  ctx.translate(jx, jy);
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderDropHyperWarpText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const warp = c.ar ? h.clamp(c.drop * 0.95 + c.pulse * 0.75 + c.bass * 0.45, 0, 1.6) : 0.35;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r0 = c.H * 0.14;
  const r1 = c.W * (0.35 + warp * 0.2);
  for (let grp = 0; grp < 3; grp++) {
    ctx.strokeStyle = h.palCss(pal, grp + 1, 0.45 + warp * 0.35, 0.58);
    ctx.lineWidth = (2 + grp) * c.u;
    ctx.beginPath();
    for (let i = grp; i < 20; i += 3) {
      const a = (i / 20) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.moveTo(ca * r0, ty + sa * r0 * 0.6);
      ctx.lineTo(ca * r1, ty + sa * r1 * 0.6);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.setFont(c, size, '900');
    for (let g = 3; g >= 1; g--) {
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(1 + g * 0.06 * warp, 1 + g * 0.06 * warp);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = h.palCss(pal, g, 0.85, 0.55);
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.95, 0.6), '#ffffff');
  });
}

function renderDropHyperWarpLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const warp = c.ar ? h.clamp(c.drop * 0.95 + c.pulse * 0.75 + c.bass * 0.45, 0, 1.6) : 0.35;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 2.4 * c.u;
  for (let grp = 0; grp < 3; grp++) {
    ctx.strokeStyle = h.palCss(pal, grp + 1, 0.48 + warp * 0.35, 0.58);
    ctx.beginPath();
    for (let i = grp; i < 20; i += 3) {
      const a = (i / 20) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.moveTo(ca * lw * 0.25, sa * lh * 0.25);
      ctx.lineTo(ca * c.W * 0.48, sa * c.H * 0.45);
    }
    ctx.stroke();
  }
  for (let g = 2; g >= 1; g--) {
    const sc = 1 + g * 0.08 * warp;
    ctx.globalAlpha = 0.24;
    ctx.drawImage(logo, (-lw * sc) / 2, (-lh * sc) / 2, lw * sc, lh * sc);
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropKatanaBlitzText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const blitz = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.7 + c.drop * 0.8, 0, 1.6) : 0.35;
  const slashes = 4;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < slashes; i++) {
    const ang = -0.55 + i * 0.38;
    const len = c.W * (0.42 + blitz * 0.22);
    const thick = (4 + blitz * 5) * c.u;
    ctx.save();
    ctx.translate((i - 1.5) * 40 * c.u, ty);
    ctx.rotate(ang);
    ctx.fillStyle = h.palCss(pal, (i % 2) + 1, 0.72, 0.62);
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -thick, len, 0);
    ctx.quadraticCurveTo(0, thick * 0.4, -len, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-len * 0.78, 0);
    ctx.quadraticCurveTo(0, -thick * 0.35, len * 0.78, 0);
    ctx.quadraticCurveTo(0, thick * 0.15, -len * 0.78, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 1, 0.95, 0.6), '#ffffff');
  });
}

function renderDropKatanaBlitzLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const blitz = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.7 + c.drop * 0.8, 0, 1.6) : 0.35;
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(-0.55 + i * 0.38);
    const len = Math.max(lw, c.W * 0.36) * (0.8 + blitz * 0.35);
    ctx.fillStyle = h.palCss(pal, (i % 2) + 1, 0.75, 0.62);
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -(5 + blitz * 5) * c.u, len, 0);
    ctx.quadraticCurveTo(0, 2 * c.u, -len, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderDropVortexNovaText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const nova = c.ar ? h.clamp(c.drop + c.pulse * 0.75 + c.bass * 0.45, 0, 1.6) : 0.35;
  const spin = c.t * 2.8;
  drawSoftOrb(ctx, 0, ty, c.H * (0.24 + nova * 0.16), '#ffffff', h.palCss(pal, 3, 0.55, 0.56), 0.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, 0.65, 0.55);
    ctx.lineWidth = (3 + nova * 2) * c.u;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const k = s / 12;
      const r = (30 + k * (190 + nova * 90)) * c.u;
      const px = Math.cos(a + k * 2.2) * r * 1.3;
      const py = ty + Math.sin(a + k * 2.2) * r * 0.85;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.95, 0.6), '#ffffff');
  });
}

function renderDropVortexNovaLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const nova = c.ar ? h.clamp(c.drop + c.pulse * 0.75 + c.bass * 0.45, 0, 1.6) : 0.35;
  const spin = c.t * 2.8;
  drawSoftOrb(ctx, 0, 0, Math.max(lw, lh) * (0.62 + nova * 0.3), '#ffffff', h.palCss(pal, 3, 0.55, 0.56), 0.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    ctx.strokeStyle = h.palCss(pal, (i % 3) + 1, 0.65, 0.55);
    ctx.lineWidth = 3 * c.u;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const k = s / 12;
      const r = (24 + k * (170 + nova * 80)) * c.u;
      if (s === 0) ctx.moveTo(Math.cos(a + k * 2.2) * r, Math.sin(a + k * 2.2) * r);
      else ctx.lineTo(Math.cos(a + k * 2.2) * r, Math.sin(a + k * 2.2) * r);
    }
    ctx.stroke();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropPrismCannonText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const blast = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.8 + c.kick * 0.5, 0, 1.6) : 0.35;
  const dx = (14 + blast * 28) * c.u;
  const dy = (5 + blast * 10) * c.u;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < DROP_PRISM_TEXT_BEAMS.length; i++) {
    ctx.save();
    ctx.translate(0, ty);
    ctx.rotate((i - 1.5) * 0.16);
    ctx.fillStyle = DROP_PRISM_TEXT_BEAMS[i];
    ctx.fillRect(-c.W * 0.5, -(12 + blast * 16) * c.u, c.W, (24 + blast * 32) * c.u);
    ctx.restore();
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
    h.setFont(c, size, '900');
    const mul = isSub ? 0.6 : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = 'rgba(255,45,95,0.9)';
    ctx.fillText(txt, -dx * mul, y - dy * mul);
    ctx.fillStyle = 'rgba(40,235,255,0.9)';
    ctx.fillText(txt, dx * mul, y + dy * mul);
    ctx.restore();
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, isSub ? 3 : 2, 0.9, 0.6), '#ffffff');
  });
}

function renderDropPrismCannonLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const blast = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.8 + c.kick * 0.5, 0, 1.6) : 0.35;
  const off = (8 + blast * 22) * c.u;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < DROP_PRISM_LOGO_BEAMS.length; i++) {
    ctx.save();
    ctx.rotate((i - 1) * 0.16);
    ctx.fillStyle = DROP_PRISM_LOGO_BEAMS[i];
    ctx.fillRect(-c.W * 0.5, -(14 + blast * 18) * c.u, c.W, (28 + blast * 36) * c.u);
    ctx.restore();
  }
  ctx.globalAlpha = 0.55;
  ctx.drawImage(logo, -lw / 2 - off, -lh / 2, lw, lh);
  ctx.drawImage(logo, -lw / 2 + off, -lh / 2, lw, lh);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.98;
  h.drawCrispLogo(c, 0, 0, lw, lh);
  ctx.restore();
}

function renderDropCyberOverloadText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const ov = c.ar ? h.clamp(c.pulse * 0.85 + c.kick * 0.75 + c.drop * 0.75, 0, 1.6) : 0.35;
  const seed = Math.floor(c.t * 3);
  const bw = Math.min(c.W * 0.88, c.W * 0.62 * Math.max(0.8, Math.sqrt(c.textScale)));
  const bh = c.H * 0.32 * Math.min(1.25, Math.sqrt(c.textScale));
  const col = h.palCss(pal, 2, 0.92, 0.6);
  const acc = h.palCss(pal, 1, 0.92, 0.58);

  // Corner warning HUD brackets (batched into 1 stroke call)
  ctx.save();
  ctx.strokeStyle = ov > 0.7 ? acc : col;
  ctx.lineWidth = (3 + ov * 2.5) * c.u;
  const k = 32 * c.u;
  ctx.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(sx * bw * 0.5, ty + sy * (bh * 0.5 - k));
      ctx.lineTo(sx * bw * 0.5, ty + sy * bh * 0.5);
      ctx.lineTo(sx * (bw * 0.5 - k), ty + sy * bh * 0.5);
    }
  }
  ctx.stroke();
  ctx.restore();

  h.both(c, ty, '900', h.MONO, (txt, y, size) => {
    h.setFont(c, size, '900', h.MONO);
    const slices = 7;
    const sh = (size * 1.24) / slices;
    for (let i = 0; i < slices; i++) {
      const sy = y - size * 0.62 + i * sh;
      const active = h.hash(seed * 5.7 + i * 3.1) > 0.52;
      const dx = active ? (h.hash(seed * 9 + i * 5.3) - 0.5) * (8 + ov * 16) * c.u : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
      ctx.clip();
      h.drawAdditiveText(c, txt, dx, y, size, '900', h.MONO, i % 2 === 0 ? col : acc, '#ffffff', 1);
      ctx.restore();
    }
  });
}

function renderDropCyberOverloadLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const ov = c.ar ? h.clamp(c.pulse * 0.85 + c.kick * 0.75 + c.drop * 0.75, 0, 1.6) : 0.35;
  const seed = Math.floor(c.t * 3);
  const slices = 7;
  const sh = lh / slices;
  for (let i = 0; i < slices; i++) {
    const sy = -lh * 0.5 + i * sh;
    const dx = (h.hash(seed * 9 + i * 5.3) - 0.5) * (10 + ov * 34) * c.u;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-c.W * 0.5, sy, c.W, sh + 1);
    ctx.clip();
    h.drawCrispLogo(c, dx, 0, lw, lh);
    ctx.restore();
  }
  ctx.strokeStyle = h.palCss(pal, 1, 0.9, 0.58);
  ctx.lineWidth = (3 + ov * 2) * c.u;
  ctx.strokeRect(-lw * 0.58, -lh * 0.58, lw * 1.16, lh * 1.16);
}

function renderDropPhoenixFlareText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx } = c;
  const flare = c.ar ? h.clamp(c.drop * 1.0 + c.pulse * 0.75 + c.bass * 0.4, 0, 1.6) : 0.35;

  // Sweeping twin flame wing arcs
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) {
    for (let f = 0; f < 3; f++) {
      const span = (180 + f * 65 + flare * 95) * c.u;
      const lift = (120 + f * 35 + flare * 70) * c.u;
      ctx.strokeStyle = f === 0 ? '#ffd84a' : f === 1 ? '#ff7b1c' : '#ff2e2e';
      ctx.lineWidth = (7 - f * 1.8 + flare * 4) * c.u;
      ctx.globalAlpha = 0.62 - f * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, ty + 20 * c.u);
      ctx.quadraticCurveTo(side * span * 0.55, ty - lift * 0.35 + Math.sin(c.t * 4 + f) * 18 * c.u, side * span, ty - lift);
      ctx.stroke();
    }
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, '#ff7b1c', '#fff7e2');
  });
}

function renderDropPhoenixFlareLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const flare = c.ar ? h.clamp(c.drop * 1.0 + c.pulse * 0.75 + c.bass * 0.4, 0, 1.6) : 0.35;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) {
    for (let f = 0; f < 3; f++) {
      const span = Math.max(lw * 0.85, (180 + f * 60 + flare * 90) * c.u);
      const lift = (110 + f * 30 + flare * 65) * c.u;
      ctx.strokeStyle = f === 0 ? '#ffd84a' : f === 1 ? '#ff7b1c' : '#ff2e2e';
      ctx.lineWidth = (6 - f * 1.5 + flare * 4) * c.u;
      ctx.globalAlpha = 0.62 - f * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, 16 * c.u);
      ctx.quadraticCurveTo(side * span * 0.55, -lift * 0.35, side * span, -lift);
      ctx.stroke();
    }
  }
  ctx.restore();
  h.drawAdditiveLogo(c, 0, 0, lw, lh, '#ff7b1c', 0.46);
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropSonicBoomText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const boom = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.85 + c.kick * 0.5, 0, 1.6) : 0.35;
  const col = h.palCss(pal, 2, 0.92, 0.6);

  // Mach-cone shockwave chevrons + double pressure rings
  for (let i = 0; i < 3; i++) {
    const r = (90 + i * 65 + boom * 75) * c.u;
    drawRadialBurstRing(ctx, 0, ty, r, (3.5 - i * 0.8) * c.u, i === 0 ? '#ffffff' : col, 0.72 - i * 0.16);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = (3 + boom * 2) * c.u;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 40 * c.u, ty - c.H * 0.28);
    ctx.lineTo(side * (160 + boom * 90) * c.u, ty);
    ctx.lineTo(side * 40 * c.u, ty + c.H * 0.28);
    ctx.stroke();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, col, '#ffffff');
  });
}

function renderDropSonicBoomLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const boom = c.ar ? h.clamp(c.drop * 1.1 + c.pulse * 0.85 + c.kick * 0.5, 0, 1.6) : 0.35;
  const col = h.palCss(pal, 2, 0.92, 0.6);
  for (let i = 0; i < 3; i++) {
    drawRadialBurstRing(ctx, 0, 0, Math.max(lw, lh) * (0.48 + i * 0.22 + boom * 0.24), 3.2 * c.u, col, 0.72 - i * 0.16);
  }
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropAtomicPulseText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const pulse = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.75 + c.drop * 0.7, 0, 1.6) : 0.35;
  const rx = c.W * (0.28 + pulse * 0.08);
  const ry = c.H * (0.09 + pulse * 0.04);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(0, ty);
    ctx.rotate((i * Math.PI) / 3 + c.t * 0.75);
    ctx.strokeStyle = h.palCss(pal, i + 1, 0.78, 0.58);
    ctx.lineWidth = (2.8 + pulse * 1.8) * c.u;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    const a = c.t * 3.5 + i * 2.1;
    drawSoftOrb(ctx, Math.cos(a) * rx, Math.sin(a) * ry, (10 + pulse * 8) * c.u, '#ffffff', h.palCss(pal, i + 1, 0.8, 0.6), 0.9);
    ctx.restore();
  }
  ctx.restore();

  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.95, 0.6), '#ffffff');
  });
}

function renderDropAtomicPulseLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const pulse = c.ar ? h.clamp(c.pulse * 0.9 + c.kick * 0.75 + c.drop * 0.7, 0, 1.6) : 0.35;
  const rx = Math.max(lw, lh) * (0.68 + pulse * 0.16);
  const ry = rx * 0.34;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3 + c.t * 0.75);
    ctx.strokeStyle = h.palCss(pal, i + 1, 0.78, 0.58);
    ctx.lineWidth = 3 * c.u;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

function renderDropMeteorShowerText(c: Ctx2, ty: number, h: OverlayHelpers): void {
  const { ctx, pal } = c;
  const boost = c.ar ? h.clamp(c.pulse * 0.8 + c.kick * 0.65 + c.drop * 0.7, 0, 1.5) : 0.3;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const ph = (c.t * (0.55 + h.hash(i * 3.7) * 0.4 + boost * 0.45) + h.hash(i * 7.3)) % 1;
    const x0 = -c.W * 0.45 + h.hash(i * 5.1) * c.W * 0.75 + ph * c.W * 0.35;
    const y0 = -c.H * 0.48 + ph * c.H * 0.96;
    const len = (75 + h.hash(i) * 85 + boost * 70) * c.u;
    const col = h.palCss(pal, (i % 3) + 1, 0.82, 0.6);
    ctx.strokeStyle = col;
    ctx.lineWidth = (2.5 + h.hash(i * 2) * 2) * c.u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 - len * 0.75, y0 - len * 0.55);
    ctx.stroke();
    drawSoftOrb(ctx, x0, y0, (9 + boost * 7) * c.u, '#ffffff', col, 0.9);
  }
  ctx.restore();
  h.both(c, ty, '900', h.FONT, (txt, y, size) => {
    h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, h.palCss(pal, 2, 0.95, 0.6), '#ffffff');
  });
}

function renderDropMeteorShowerLogo(c: Ctx2, h: OverlayHelpers): void {
  const { ctx, pal, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const boost = c.ar ? h.clamp(c.pulse * 0.8 + c.kick * 0.65 + c.drop * 0.7, 0, 1.5) : 0.3;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const ph = (c.t * (0.55 + h.hash(i * 3.7) * 0.4 + boost * 0.45) + h.hash(i * 7.3)) % 1;
    const x0 = -c.W * 0.45 + h.hash(i * 5.1) * c.W * 0.75 + ph * c.W * 0.35;
    const y0 = -c.H * 0.48 + ph * c.H * 0.96;
    const len = (75 + h.hash(i) * 85 + boost * 70) * c.u;
    const col = h.palCss(pal, (i % 3) + 1, 0.82, 0.6);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8 * c.u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 - len * 0.75, y0 - len * 0.55);
    ctx.stroke();
    drawSoftOrb(ctx, x0, y0, (9 + boost * 7) * c.u, '#ffffff', col, 0.9);
  }
  ctx.restore();
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

// ================================================================
// Exhaustive Typed Registries (Compile-time 50/50 completeness check)
// ================================================================

const EXT_TEXT_RENDERERS: Record<ExtendedOverlayEffectId, ExtTextRenderer> = {
  // Neon (+10)
  plasma_arc: renderPlasmaArcText,
  cyber_barcode: renderCyberBarcodeText,
  rgb_prism_split: renderRgbPrismSplitText,
  neon_tube_flicker: renderNeonTubeFlickerText,
  vhs_tracking_tear: renderVhsTrackingTearText,
  pixel_sort_glitch: renderPixelSortGlitchText,
  aurora_shimmer: renderAuroraShimmerText,
  laser_scan_grid: renderLaserScanGridText,
  toxic_acid_glow: renderToxicAcidGlowText,
  binary_matrix: renderBinaryMatrixText,
  // Kinetic (+10)
  elastic_spring: renderElasticSpringText,
  pendulum_swing: renderPendulumSwingText,
  equalizer_columns: renderEqualizerColumnsText,
  spiral_vortex_in: renderSpiralVortexInText,
  double_vision_shake: renderDoubleVisionShakeText,
  gravity_slam: renderGravitySlamText,
  turntable_scratch: renderTurntableScratchText,
  accordion_stretch: renderAccordionStretchText,
  heartbeat_ekg: renderHeartbeatEkgText,
  sonic_ripple_echo: renderSonicRippleEchoText,
  // Zen (+8)
  kintsugi_gold: renderKintsugiGoldText,
  torii_crimson_seal: renderToriiCrimsonSealText,
  bamboo_wind_sway: renderBambooWindSwayText,
  water_mirror_reflection: renderWaterMirrorReflectionText,
  firefly_lanterns: renderFireflyLanternsText,
  origami_fold: renderOrigamiFoldText,
  starlight_constellation: renderStarlightConstellationText,
  autumn_momiji_fall: renderAutumnMomijiFallText,
  // FX3D (+8)
  gyro_rings_3d: renderGyroRings3dText,
  crystal_facets_3d: renderCrystalFacets3dText,
  infinity_tunnel_3d: renderInfinityTunnel3dText,
  carousel_orbit_3d: renderCarouselOrbit3dText,
  origami_prism_3d: renderOrigamiPrism3dText,
  neon_wireframe_depth: renderNeonWireframeDepthText,
  starfield_warp_3d: renderStarfieldWarp3dText,
  chrome_bevel_3d: renderChromeBevel3dText,
  // Drop (+14)
  drop_supernova: renderDropSupernovaText,
  drop_bass_cannon: renderDropBassCannonText,
  drop_lightning_storm: renderDropLightningStormText,
  drop_laser_cage: renderDropLaserCageText,
  drop_seismic_quake: renderDropSeismicQuakeText,
  drop_hyper_warp: renderDropHyperWarpText,
  drop_katana_blitz: renderDropKatanaBlitzText,
  drop_vortex_nova: renderDropVortexNovaText,
  drop_prism_cannon: renderDropPrismCannonText,
  drop_cyber_overload: renderDropCyberOverloadText,
  drop_phoenix_flare: renderDropPhoenixFlareText,
  drop_sonic_boom: renderDropSonicBoomText,
  drop_atomic_pulse: renderDropAtomicPulseText,
  drop_meteor_shower: renderDropMeteorShowerText,
};

const EXT_LOGO_RENDERERS: Record<ExtendedOverlayEffectId, ExtLogoRenderer> = {
  // Neon (+10)
  plasma_arc: renderPlasmaArcLogo,
  cyber_barcode: renderCyberBarcodeLogo,
  rgb_prism_split: renderRgbPrismSplitLogo,
  neon_tube_flicker: renderNeonTubeFlickerLogo,
  vhs_tracking_tear: renderVhsTrackingTearLogo,
  pixel_sort_glitch: renderPixelSortGlitchLogo,
  aurora_shimmer: renderAuroraShimmerLogo,
  laser_scan_grid: renderLaserScanGridLogo,
  toxic_acid_glow: renderToxicAcidGlowLogo,
  binary_matrix: renderBinaryMatrixLogo,
  // Kinetic (+10)
  elastic_spring: renderElasticSpringLogo,
  pendulum_swing: renderPendulumSwingLogo,
  equalizer_columns: renderEqualizerColumnsLogo,
  spiral_vortex_in: renderSpiralVortexInLogo,
  double_vision_shake: renderDoubleVisionShakeLogo,
  gravity_slam: renderGravitySlamLogo,
  turntable_scratch: renderTurntableScratchLogo,
  accordion_stretch: renderAccordionStretchLogo,
  heartbeat_ekg: renderHeartbeatEkgLogo,
  sonic_ripple_echo: renderSonicRippleEchoLogo,
  // Zen (+8)
  kintsugi_gold: renderKintsugiGoldLogo,
  torii_crimson_seal: renderToriiCrimsonSealLogo,
  bamboo_wind_sway: renderBambooWindSwayLogo,
  water_mirror_reflection: renderWaterMirrorReflectionLogo,
  firefly_lanterns: renderFireflyLanternsLogo,
  origami_fold: renderOrigamiFoldLogo,
  starlight_constellation: renderStarlightConstellationLogo,
  autumn_momiji_fall: renderAutumnMomijiFallLogo,
  // FX3D (+8)
  gyro_rings_3d: renderGyroRings3dLogo,
  crystal_facets_3d: renderCrystalFacets3dLogo,
  infinity_tunnel_3d: renderInfinityTunnel3dLogo,
  carousel_orbit_3d: renderCarouselOrbit3dLogo,
  origami_prism_3d: renderOrigamiPrism3dLogo,
  neon_wireframe_depth: renderNeonWireframeDepthLogo,
  starfield_warp_3d: renderStarfieldWarp3dLogo,
  chrome_bevel_3d: renderChromeBevel3dLogo,
  // Drop (+14)
  drop_supernova: renderDropSupernovaLogo,
  drop_bass_cannon: renderDropBassCannonLogo,
  drop_lightning_storm: renderDropLightningStormLogo,
  drop_laser_cage: renderDropLaserCageLogo,
  drop_seismic_quake: renderDropSeismicQuakeLogo,
  drop_hyper_warp: renderDropHyperWarpLogo,
  drop_katana_blitz: renderDropKatanaBlitzLogo,
  drop_vortex_nova: renderDropVortexNovaLogo,
  drop_prism_cannon: renderDropPrismCannonLogo,
  drop_cyber_overload: renderDropCyberOverloadLogo,
  drop_phoenix_flare: renderDropPhoenixFlareLogo,
  drop_sonic_boom: renderDropSonicBoomLogo,
  drop_atomic_pulse: renderDropAtomicPulseLogo,
  drop_meteor_shower: renderDropMeteorShowerLogo,
};

const EXT_TEXT_MAP = new Map<OverlayEffectId, ExtTextRenderer>(
  Object.entries(EXT_TEXT_RENDERERS) as [OverlayEffectId, ExtTextRenderer][]
);
const EXT_LOGO_MAP = new Map<OverlayEffectId, ExtLogoRenderer>(
  Object.entries(EXT_LOGO_RENDERERS) as [OverlayEffectId, ExtLogoRenderer][]
);

export function renderExtendedTextOverlay(
  c: Ctx2,
  effect: OverlayEffectId,
  ty: number,
  helpers: OverlayHelpers
): boolean {
  const fn = EXT_TEXT_MAP.get(effect);
  if (!fn) return false;
  fn(c, ty, helpers);
  return true;
}

export function renderExtendedLogoOverlay(
  c: Ctx2,
  effect: OverlayEffectId,
  helpers: OverlayHelpers
): boolean {
  const fn = EXT_LOGO_MAP.get(effect);
  if (!fn) return false;
  fn(c, helpers);
  return true;
}

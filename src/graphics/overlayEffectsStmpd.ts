// STMPD RCRDS Inspired 28 Text & Logo Effects (zero per-frame shadowBlur / filter, 100% GPU Glyph-Atlas 60 FPS).
// Aesthetic: Swiss Brutalism, Martin Garrix +/x iconography, liquid chrome sweep, anamorphic stadium flares,
// architectural monolith slabs, dot-matrix LED framing, and crisp high-contrast mainstage typography.
import type { OverlayEffectId } from '../shared/types';
import type { Ctx2, OverlayHelpers } from './overlayRenderer';

export type StmpdOverlayEffectId =
  | 'stmpd_plus_frame'
  | 'stmpd_chrome_sweep'
  | 'stmpd_anamorphic_cut'
  | 'stmpd_led_dotmatrix'
  | 'stmpd_laser_crosshair'
  | 'stmpd_signal_tear'
  | 'stmpd_swiss_stack'
  | 'stmpd_brutalist_stamp'
  | 'stmpd_horizon_mirror'
  | 'stmpd_chevron_rush'
  | 'stmpd_sub_breathe'
  | 'stmpd_ticker_hud'
  | 'stmpd_minimal_outline'
  | 'stmpd_glass_refract'
  | 'stmpd_moire_halo'
  | 'stmpd_topo_wave'
  | 'stmpd_obsidian_glow'
  | 'stmpd_monolith_slab'
  | 'stmpd_tunnel_echo'
  | 'stmpd_prism_bars'
  | 'stmpd_steel_bevel'
  | 'stmpd_grid_extrude'
  | 'stmpd_wireframe_cage'
  | 'stmpd_stadium_strobe'
  | 'stmpd_shock_ring'
  | 'stmpd_garrix_burst'
  | 'stmpd_mainstage_bars'
  | 'stmpd_apex_impact'
  | 'modern_liquid_glass'
  | 'modern_kinetic_split'
  | 'modern_velvet_halo'
  | 'modern_titanium_edge'
  | 'modern_spotlight_sweep'
  | 'modern_pulse_underline'
  | 'modern_orbit_halo'
  | 'modern_mirror_deck'
  | 'modern_prism_frame'
  | 'modern_sub_shock'
  | 'modern_studio_clean';

const STMPD_SET = new Set<string>([
  'stmpd_plus_frame',
  'stmpd_chrome_sweep',
  'stmpd_anamorphic_cut',
  'stmpd_led_dotmatrix',
  'stmpd_laser_crosshair',
  'stmpd_signal_tear',
  'stmpd_swiss_stack',
  'stmpd_brutalist_stamp',
  'stmpd_horizon_mirror',
  'stmpd_chevron_rush',
  'stmpd_sub_breathe',
  'stmpd_ticker_hud',
  'stmpd_minimal_outline',
  'stmpd_glass_refract',
  'stmpd_moire_halo',
  'stmpd_topo_wave',
  'stmpd_obsidian_glow',
  'stmpd_monolith_slab',
  'stmpd_tunnel_echo',
  'stmpd_prism_bars',
  'stmpd_steel_bevel',
  'stmpd_grid_extrude',
  'stmpd_wireframe_cage',
  'stmpd_stadium_strobe',
  'stmpd_shock_ring',
  'stmpd_garrix_burst',
  'stmpd_mainstage_bars',
  'stmpd_apex_impact',
  'modern_liquid_glass',
  'modern_kinetic_split',
  'modern_velvet_halo',
  'modern_titanium_edge',
  'modern_spotlight_sweep',
  'modern_pulse_underline',
  'modern_orbit_halo',
  'modern_mirror_deck',
  'modern_prism_frame',
  'modern_sub_shock',
  'modern_studio_clean',
]);

export function isStmpdOverlayEffect(effect: OverlayEffectId): effect is StmpdOverlayEffectId {
  return STMPD_SET.has(effect);
}

/** Shared backdrop architectural graphics drawn strictly BEHIND Text or Logo (Painter's Order). */
function drawStmpdBackdrop(c: Ctx2, h: OverlayHelpers, effect: StmpdOverlayEffectId, boxW: number, boxH: number): void {
  const { ctx, pal, u, t, kick, pulse, bass, drop } = c;
  const k = h.clamp(kick * 0.7 + pulse * 0.5 + drop * 0.6, 0, 1.3);
  const colMain = h.palCss(pal, 2, 0.85, 0.62);
  const colAlt = h.palCss(pal, 1, 0.78, 0.56);
  const colWhite = `rgba(248,250,255,${(0.55 + 0.35 * h.clamp01(k)).toFixed(3)})`;
  const hw = boxW * 0.5;
  const hh = boxH * 0.5;

  ctx.save();
  switch (effect) {
    case 'stmpd_plus_frame':
    case 'stmpd_garrix_burst': {
      // Corner Swiss '+' / 'x' markers + crisp architectural frame
      const arm = (16 + k * 8) * u;
      ctx.strokeStyle = colWhite;
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      const corners: [number, number][] = [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]];
      for (const [cx, cy] of corners) {
        ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm);
      }
      if (effect === 'stmpd_garrix_burst') {
        const ray = (40 + k * 90) * u;
        ctx.moveTo(-hw - ray, 0); ctx.lineTo(-hw - 12 * u, 0);
        ctx.moveTo(hw + 12 * u, 0); ctx.lineTo(hw + ray, 0);
        ctx.moveTo(0, -hh - ray * 0.6); ctx.lineTo(0, -hh - 10 * u);
        ctx.moveTo(0, hh + 10 * u); ctx.lineTo(0, hh + ray * 0.6);
      }
      ctx.stroke();
      break;
    }
    case 'stmpd_anamorphic_cut':
    case 'stmpd_apex_impact': {
      // Horizontal stadium anamorphic light streak behind subject
      ctx.globalCompositeOperation = 'lighter';
      const w = boxW * (1.35 + k * 0.25);
      const streakH = (6 + k * 14) * u;
      const g = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.25, colMain);
      g.addColorStop(0.5, colWhite);
      g.addColorStop(0.75, colMain);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-w * 0.5, -streakH * 0.5, w, streakH);
      if (effect === 'stmpd_apex_impact') {
        ctx.strokeStyle = colWhite;
        ctx.lineWidth = 2.5 * u;
        ctx.strokeRect(-hw - 14 * u, -hh - 10 * u, boxW + 28 * u, boxH + 20 * u);
      }
      break;
    }
    case 'stmpd_led_dotmatrix': {
      // Crisp 2-row stadium dot matrix bar top & bottom
      const cols = 18;
      const step = boxW / cols;
      ctx.fillStyle = colMain;
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const x = -hw + i * step;
        const lit = 0.5 + 0.5 * Math.sin(t * 5 + i * 0.55);
        const r = (2.2 + lit * 2.2 + k * 1.4) * u;
        ctx.moveTo(x + r, -hh - 14 * u); ctx.arc(x, -hh - 14 * u, r, 0, Math.PI * 2);
        ctx.moveTo(x + r, hh + 14 * u); ctx.arc(x, hh + 14 * u, r, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }
    case 'stmpd_laser_crosshair': {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      const pad = 26 * u;
      ctx.moveTo(-hw - pad, -hh - pad); ctx.lineTo(-hw + 32 * u, -hh - pad);
      ctx.moveTo(-hw - pad, -hh - pad); ctx.lineTo(-hw - pad, -hh + 22 * u);
      ctx.moveTo(hw + pad, -hh - pad); ctx.lineTo(hw - 32 * u, -hh - pad);
      ctx.moveTo(hw + pad, -hh - pad); ctx.lineTo(hw + pad, -hh + 22 * u);
      ctx.moveTo(-hw - pad, hh + pad); ctx.lineTo(-hw + 32 * u, hh + pad);
      ctx.moveTo(-hw - pad, hh + pad); ctx.lineTo(-hw - pad, hh - 22 * u);
      ctx.moveTo(hw + pad, hh + pad); ctx.lineTo(hw - 32 * u, hh + pad);
      ctx.moveTo(hw + pad, hh + pad); ctx.lineTo(hw + pad, hh - 22 * u);
      ctx.stroke();
      break;
    }
    case 'stmpd_brutalist_stamp': {
      ctx.fillStyle = 'rgba(6,8,14,0.72)';
      ctx.fillRect(-hw - 18 * u, -hh - 12 * u, boxW + 36 * u, boxH + 24 * u);
      ctx.strokeStyle = colWhite;
      ctx.lineWidth = (3.5 + k * 2) * u;
      ctx.strokeRect(-hw - 18 * u, -hh - 12 * u, boxW + 36 * u, boxH + 24 * u);
      break;
    }
    case 'stmpd_chevron_rush': {
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 3.2 * u;
      const shift = (t * 65 * u) % (28 * u);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const d = i * 28 * u + shift;
        const lx = -hw - 20 * u - d;
        const rx = hw + 20 * u + d;
        const chH = hh * 0.72;
        ctx.moveTo(lx + 16 * u, -chH); ctx.lineTo(lx, 0); ctx.lineTo(lx + 16 * u, chH);
        ctx.moveTo(rx - 16 * u, -chH); ctx.lineTo(rx, 0); ctx.lineTo(rx - 16 * u, chH);
      }
      ctx.stroke();
      break;
    }
    case 'stmpd_ticker_hud': {
      // Pure geometric architectural HUD telemetry bars & corner tick marks (0 invented text!)
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh - 16 * u); ctx.lineTo(hw, -hh - 16 * u);
      ctx.moveTo(-hw, hh + 16 * u); ctx.lineTo(hw, hh + 16 * u);
      for (let i = 0; i <= 12; i++) {
        const tx = -hw + (i / 12) * boxW;
        const th = (i % 4 === 0 ? 10 : 5) * u;
        ctx.moveTo(tx, -hh - 16 * u); ctx.lineTo(tx, -hh - 16 * u - th);
        ctx.moveTo(tx, hh + 16 * u); ctx.lineTo(tx, hh + 16 * u + th);
      }
      ctx.stroke();
      const segW = (boxW * (0.28 + 0.42 * h.clamp01(k)));
      ctx.fillStyle = colWhite;
      ctx.fillRect(-segW * 0.5, -hh - 18 * u, segW, 4 * u);
      ctx.fillRect(-segW * 0.5, hh + 14 * u, segW, 4 * u);
      break;
    }
    case 'stmpd_moire_halo':
    case 'stmpd_shock_ring': {
      ctx.strokeStyle = effect === 'stmpd_shock_ring' ? colWhite : colMain;
      ctx.lineWidth = (effect === 'stmpd_shock_ring' ? 3 : 1.8) * u;
      const baseR = Math.max(hw * 0.42, hh * 0.95);
      ctx.beginPath();
      const rings = effect === 'stmpd_shock_ring' ? 3 : 5;
      for (let i = 0; i < rings; i++) {
        const ph = effect === 'stmpd_shock_ring' ? (t * 0.85 + i / rings) % 1 : i / rings;
        const r = baseR * (0.72 + ph * (0.65 + k * 0.25));
        ctx.moveTo(r, 0);
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      }
      ctx.stroke();
      break;
    }
    case 'stmpd_topo_wave': {
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      for (let row = -2; row <= 2; row++) {
        const y0 = row * 22 * u;
        for (let i = 0; i <= 24; i++) {
          const frac = i / 24;
          const x = -hw * 1.15 + frac * boxW * 1.15;
          const y = y0 + Math.sin(frac * 8 + t * 2.4 + row * 0.9) * (10 + bass * 18) * u;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      break;
    }
    case 'stmpd_prism_bars':
    case 'stmpd_glass_refract': {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = -2; i <= 2; i++) {
        const bx = i * (boxW * 0.22) + Math.sin(t * 1.6 + i) * 18 * u;
        ctx.fillStyle = i % 2 === 0 ? colMain : colAlt;
        ctx.globalAlpha = 0.14 + 0.12 * h.clamp01(k);
        ctx.fillRect(bx - 14 * u, -hh - 26 * u, 28 * u, boxH + 52 * u);
      }
      break;
    }
    case 'stmpd_grid_extrude':
    case 'stmpd_wireframe_cage': {
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 1.8 * u;
      ctx.beginPath();
      const step = 36 * u;
      for (let x = -hw; x <= hw; x += step) {
        ctx.moveTo(x, -hh - 16 * u); ctx.lineTo(x * 1.18, hh + 16 * u);
      }
      for (let y = -hh; y <= hh; y += step) {
        ctx.moveTo(-hw - 18 * u, y); ctx.lineTo(hw + 18 * u, y);
      }
      ctx.stroke();
      break;
    }
    case 'stmpd_mainstage_bars': {
      // Symmetrical Kick+Bass isolated LED pillars flanking left & right of Text/Logo (0% vocal/snare bleed!)
      const bars = 7;
      ctx.fillStyle = colMain;
      for (let i = 0; i < bars; i++) {
        const wave = 0.5 + 0.5 * Math.sin(t * 3.8 - i * 0.65);
        const drive = c.ar ? (0.35 + 0.65 * wave) * (0.25 + k * 0.95 + bass * 0.55) : 0.28 + 0.22 * wave;
        const bh = Math.max(12 * u, (18 + drive * 110) * u);
        const bw = 9 * u;
        const dx = hw + 22 * u + i * 16 * u;
        ctx.fillRect(-dx - bw, -bh * 0.5, bw, bh);
        ctx.fillRect(dx, -bh * 0.5, bw, bh);
      }
      break;
    }
    case 'stmpd_stadium_strobe': {
      if (k > 0.35) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = colWhite;
        ctx.globalAlpha = 0.18 * h.clamp01(k);
        ctx.fillRect(-hw * 1.3, -hh * 1.2, boxW * 1.3, boxH * 1.2);
      }
      break;
    }
    case 'modern_liquid_glass': {
      // Frosted Liquid Glass pill plaque with crisp specular edge sweep (2026 Apple / editorial aesthetic)
      const pw = boxW * 1.12;
      const ph = boxH * 1.16;
      const rad = Math.min(28 * u, ph * 0.32);
      const x = -pw * 0.5;
      const y = -ph * 0.5;
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + pw - rad, y);
      ctx.quadraticCurveTo(x + pw, y, x + pw, y + rad);
      ctx.lineTo(x + pw, y + ph - rad);
      ctx.quadraticCurveTo(x + pw, y + ph, x + pw - rad, y + ph);
      ctx.lineTo(x + rad, y + ph);
      ctx.quadraticCurveTo(x, y + ph, x, y + ph - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
      const fillGrad = ctx.createLinearGradient(x, y, x + pw, y + ph);
      fillGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
      fillGrad.addColorStop(0.5, 'rgba(12,18,32,0.44)');
      fillGrad.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = fillGrad;
      ctx.fill();
      const edgeGrad = ctx.createLinearGradient(x, y, x + pw, y + ph);
      const sp = (t * 0.35) % 1;
      edgeGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
      edgeGrad.addColorStop(h.clamp01(sp), `rgba(255,255,255,${(0.68 + 0.25 * h.clamp01(k)).toFixed(3)})`);
      edgeGrad.addColorStop(1, colMain);
      ctx.strokeStyle = edgeGrad;
      ctx.lineWidth = (1.8 + k * 1.0) * u;
      ctx.stroke();
      break;
    }
    case 'modern_velvet_halo': {
      // Smooth multi-stop radial velvet glow breathing strictly with Drum & Bass
      const r = Math.max(hw, hh) * (1.28 + h.clamp01(bass * 0.55 + k * 0.45) * 0.34);
      const rg = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
      rg.addColorStop(0, colMain);
      rg.addColorStop(0.45, colAlt);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28 + 0.24 * h.clamp01(k * 0.7 + bass * 0.5);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'modern_spotlight_sweep': {
      // Angled 22-deg studio spotlight beam sweeping cleanly across stage
      const beamX = ((t * 0.42) % 1.8 - 0.9) * boxW * 1.45;
      const bw = Math.max(54 * u, boxW * 0.24);
      ctx.save();
      ctx.rotate(-0.34);
      const sg = ctx.createLinearGradient(beamX - bw, 0, beamX + bw, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, `rgba(248,252,255,${(0.24 + 0.22 * h.clamp01(k)).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = sg;
      ctx.fillRect(beamX - bw, -hh * 1.65, bw * 2, boxH * 1.65);
      ctx.restore();
      break;
    }
    case 'modern_pulse_underline': {
      // Minimalist neon-white kinetic bar beneath text expanding cleanly on Kick & Bass
      const barW = boxW * (0.58 + 0.38 * h.clamp01(k * 0.75 + bass * 0.45));
      const yBar = hh * 0.86;
      const bg = ctx.createLinearGradient(-barW * 0.5, yBar, barW * 0.5, yBar);
      bg.addColorStop(0, 'rgba(255,255,255,0)');
      bg.addColorStop(0.25, colMain);
      bg.addColorStop(0.5, '#ffffff');
      bg.addColorStop(0.75, colAlt);
      bg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(-barW * 0.5, yBar, barW, (3.2 + k * 2.4) * u);
      break;
    }
    case 'modern_orbit_halo': {
      // Two sleek tilted orbital ellipses + tiny satellite dot orbiting cleanly
      const rx = hw * (1.16 + k * 0.08);
      const ry = hh * (0.72 + bass * 0.08);
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 1.8 * u;
      ctx.globalAlpha = 0.62 + 0.25 * h.clamp01(k);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, -0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = colWhite;
      ctx.lineWidth = 1.2 * u;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.06, ry * 0.84, 0.22, 0, Math.PI * 2);
      ctx.stroke();
      const ang = t * 1.65;
      const sx = Math.cos(ang) * rx;
      const sy = Math.sin(ang) * ry;
      ctx.save();
      ctx.rotate(-0.22);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(sx, sy, (3.6 + k * 2.2) * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'modern_prism_frame': {
      // Dual-layer razor-thin architectural prism frame with clean neon corner accents
      const pad = (14 + k * 6) * u;
      const fw = boxW + pad * 2;
      const fh = boxH + pad * 1.4;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.4 * u;
      ctx.strokeRect(-fw * 0.5, -fh * 0.5, fw, fh);
      const off = (4 + k * 4) * u;
      ctx.strokeStyle = colMain;
      ctx.lineWidth = 2.0 * u;
      const cl = 24 * u;
      ctx.beginPath();
      // Top-left & bottom-right crisp brackets
      ctx.moveTo(-fw * 0.5 - off, -fh * 0.5 + cl); ctx.lineTo(-fw * 0.5 - off, -fh * 0.5 - off); ctx.lineTo(-fw * 0.5 + cl, -fh * 0.5 - off);
      ctx.moveTo(fw * 0.5 + off, fh * 0.5 - cl); ctx.lineTo(fw * 0.5 + off, fh * 0.5 + off); ctx.lineTo(fw * 0.5 - cl, fh * 0.5 + off);
      ctx.stroke();
      ctx.strokeStyle = colAlt;
      ctx.beginPath();
      // Top-right & bottom-left crisp brackets
      ctx.moveTo(fw * 0.5 - cl, -fh * 0.5 - off); ctx.lineTo(fw * 0.5 + off, -fh * 0.5 - off); ctx.lineTo(fw * 0.5 + off, -fh * 0.5 + cl);
      ctx.moveTo(-fw * 0.5 + cl, fh * 0.5 + off); ctx.lineTo(-fw * 0.5 - off, fh * 0.5 + off); ctx.lineTo(-fw * 0.5 - off, fh * 0.5 - cl);
      ctx.stroke();
      break;
    }
    case 'modern_sub_shock': {
      // Two clean concentric sub-bass shockwave rings expanding from center on Kick/Sub
      const env = h.clamp01(k * 0.8 + bass * 0.5);
      for (let i = 0; i < 2; i++) {
        const phase = (t * 0.85 + i * 0.5) % 1;
        const rx = hw * (0.72 + phase * 0.88);
        const ry = hh * (0.72 + phase * 0.88);
        ctx.strokeStyle = i === 0 ? colMain : colWhite;
        ctx.lineWidth = (2.6 - phase * 1.4 + env * 1.6) * u;
        ctx.globalAlpha = (1 - phase) * (0.32 + 0.52 * env);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'modern_mirror_deck': {
      // Crisp stage horizon line beneath text/logo for clean floor reflection
      const lineW = boxW * 1.24;
      const lg = ctx.createLinearGradient(-lineW * 0.5, 0, lineW * 0.5, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, `rgba(255,255,255,${(0.45 + 0.35 * h.clamp01(k)).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(-lineW * 0.5, hh * 0.56, lineW, 1.8 * u);
      break;
    }
    case 'modern_studio_clean': {
      // Editorial studio subtle matte backing + balanced thin side hairlines
      const pw = boxW * 1.16;
      ctx.fillStyle = 'rgba(4,6,14,0.34)';
      ctx.fillRect(-pw * 0.5, -hh * 0.84, pw, boxH * 0.84);
      const tick = (28 + k * 14) * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.62)';
      ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.moveTo(-pw * 0.5 - tick - 10 * u, 0); ctx.lineTo(-pw * 0.5 - 10 * u, 0);
      ctx.moveTo(pw * 0.5 + 10 * u, 0); ctx.lineTo(pw * 0.5 + tick + 10 * u, 0);
      ctx.stroke();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export function renderStmpdTextOverlay(c: Ctx2, ty: number, effect: StmpdOverlayEffectId, h: OverlayHelpers): void {
  const { ctx, pal, u, t, kick, pulse, bass, drop } = c;
  const k = h.clamp(kick * 0.7 + pulse * 0.5 + drop * 0.5, 0, 1.3);
  const mSz = c.hasText ? h.mainSize(c, '900', h.FONT, 1) : 0;
  const boxW = Math.min(c.W * 0.84, Math.max(c.W * 0.42, (c.text.length || 6) * mSz * 0.68));
  const boxH = Math.max(c.H * 0.18, mSz * 1.55);

  drawStmpdBackdrop(c, h, effect, boxW, boxH);

  const glowMain = h.palCss(pal, 2, 0.92, 0.62);
  const glowAlt = h.palCss(pal, 1, 0.86, 0.56);
  const sweepPhase = (t * 0.75) % 1;

  switch (effect) {
    case 'stmpd_swiss_stack': {
      // Stacked kinetic ghost layers above & below main crisp text
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.setFont(c, size, '900', h.FONT);
        const gap = (10 + k * 14) * u;
        ctx.save();
        ctx.fillStyle = glowMain;
        ctx.globalAlpha = 0.24 + 0.14 * h.clamp01(k);
        ctx.fillText(txt, 0, y - gap);
        ctx.fillStyle = glowAlt;
        ctx.fillText(txt, 0, y + gap);
        ctx.restore();
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      return;
    }
    case 'stmpd_horizon_mirror':
    case 'modern_mirror_deck': {
      // Main crisp text + darkened vertical mirror reflection below
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        if (!isSub) {
          ctx.save();
          h.setFont(c, size, '900', h.FONT);
          ctx.translate(0, y + size * 0.96);
          ctx.scale(1, -0.58);
          ctx.fillStyle = glowMain;
          ctx.globalAlpha = 0.26 + 0.12 * h.clamp01(bass);
          ctx.fillText(txt, 0, 0);
          ctx.restore();
        }
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      return;
    }
    case 'stmpd_monolith_slab':
    case 'stmpd_tunnel_echo': {
      // Architectural 3D depth extrusion behind crisp white face
      const layers = effect === 'stmpd_tunnel_echo' ? 4 : 5;
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.setFont(c, size, '900', h.FONT);
        for (let d = layers; d >= 1; d--) {
          ctx.save();
          if (effect === 'stmpd_tunnel_echo') {
            const sc = 1 + d * (0.025 + k * 0.015);
            ctx.translate(0, y);
            ctx.scale(sc, sc);
            ctx.fillStyle = d % 2 === 0 ? glowMain : glowAlt;
            ctx.globalAlpha = 0.16 * (1 - d / (layers + 1));
            ctx.fillText(txt, 0, 0);
          } else {
            ctx.fillStyle = d === layers ? 'rgba(6,8,16,0.9)' : glowAlt;
            ctx.globalAlpha = 0.28 + (layers - d) * 0.08;
            ctx.fillText(txt, d * 2.5 * u, y + d * 3.2 * u);
          }
          ctx.restore();
        }
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      return;
    }
    case 'stmpd_chrome_sweep':
    case 'stmpd_steel_bevel':
    case 'modern_titanium_edge': {
      // Metallic chrome / brushed titanium linear gradient fill sweeping across crisp typography
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.setFont(c, size, '900', h.FONT);
        const grad = ctx.createLinearGradient(-boxW * 0.5, y - size * 0.5, boxW * 0.5, y + size * 0.5);
        const p0 = h.clamp01(sweepPhase - 0.18);
        const p1 = h.clamp01(sweepPhase);
        const p2 = h.clamp01(sweepPhase + 0.18);
        if (effect === 'modern_titanium_edge') {
          grad.addColorStop(0, '#c2cbd8');
          grad.addColorStop(p0, '#e2e9f4');
          grad.addColorStop(p1, '#ffffff');
          grad.addColorStop(p2, isSub ? '#c9d7eb' : '#d5deec');
          grad.addColorStop(1, '#aeb9ca');
        } else {
          grad.addColorStop(0, '#cfd8e8');
          grad.addColorStop(p0, '#eef4ff');
          grad.addColorStop(p1, '#ffffff');
          grad.addColorStop(p2, isSub ? '#b7d4ff' : '#dce6f5');
          grad.addColorStop(1, '#b8c4d8');
        }
        h.drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2, size * 0.032), '#040610', '#ffffff');
        ctx.save();
        ctx.fillStyle = grad;
        ctx.fillText(txt, 0, y);
        ctx.restore();
      });
      return;
    }
    case 'stmpd_signal_tear':
    case 'modern_kinetic_split': {
      // Clean thin horizontal optical split on kick/bass peaks (zero ugly square blocks!)
      const split = (effect === 'modern_kinetic_split' ? (1.8 + k * 5.2 + bass * 2.4) : (2.5 + k * 7)) * u;
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.setFont(c, size, '900', h.FONT);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = effect === 'modern_kinetic_split' ? 0.36 : 0.42;
        ctx.fillStyle = glowMain;
        ctx.fillText(txt, -split, y);
        ctx.fillStyle = glowAlt;
        ctx.fillText(txt, split, y);
        ctx.restore();
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      return;
    }
    case 'stmpd_sub_breathe': {
      const breathe = 1 + h.clamp(bass * 0.055 + Math.sin(t * 2.0) * 0.015, -0.02, 0.08);
      ctx.save();
      ctx.scale(breathe, breathe);
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      ctx.restore();
      return;
    }
    case 'stmpd_minimal_outline':
    case 'stmpd_obsidian_glow':
    case 'modern_studio_clean': {
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.setFont(c, size, '900', h.FONT);
        h.drawAtlasRimFillText(ctx, txt, 0, y, Math.max(2.5, size * 0.04), '#040610', isSub ? '#d8e4f5' : '#ffffff');
      });
      return;
    }
    default: {
      // All remaining STMPD architectural effects render razor-sharp Swiss high-contrast typography over their backdrop
      h.both(c, ty, '900', h.FONT, (txt, y, size, isSub) => {
        h.drawAdditiveText(c, txt, 0, y, size, '900', h.FONT, isSub ? glowAlt : glowMain, '#ffffff');
      });
      return;
    }
  }
}

export function renderStmpdLogoOverlay(c: Ctx2, effect: StmpdOverlayEffectId, h: OverlayHelpers): void {
  const { ctx, pal, u, t, kick, pulse, bass, drop, logo } = c;
  if (!logo) return;
  const { lw, lh } = h.logoLayout(c);
  const k = h.clamp(kick * 0.7 + pulse * 0.5 + drop * 0.5, 0, 1.3);
  const glowMain = h.palCss(pal, 2, 0.90, 0.58);
  const glowAlt = h.palCss(pal, 1, 0.84, 0.54);

  drawStmpdBackdrop(c, h, effect, lw * 1.18, lh * 1.18);

  if (effect === 'stmpd_horizon_mirror' || effect === 'modern_mirror_deck') {
    ctx.save();
    ctx.translate(0, lh * 0.92);
    ctx.scale(1, -0.52);
    ctx.globalAlpha = 0.24 + 0.1 * h.clamp01(bass);
    h.drawCrispLogo(c, 0, 0, lw, lh);
    ctx.restore();
  } else if (effect === 'stmpd_swiss_stack' || effect === 'stmpd_tunnel_echo') {
    const gap = (10 + k * 14) * u;
    ctx.save();
    ctx.globalAlpha = 0.24;
    h.drawAdditiveLogo(c, 0, -gap, lw * 1.03, lh * 1.03, glowMain, 0.3);
    h.drawAdditiveLogo(c, 0, gap, lw * 1.03, lh * 1.03, glowAlt, 0.3);
    ctx.restore();
  } else if (effect === 'stmpd_signal_tear' || effect === 'modern_kinetic_split') {
    const split = (effect === 'modern_kinetic_split' ? (2.2 + k * 5.2 + bass * 2.4) : (3 + k * 7)) * u;
    h.drawAdditiveLogo(c, -split, 0, lw, lh, glowMain, 0.34);
    h.drawAdditiveLogo(c, split, 0, lw, lh, glowAlt, 0.34);
  } else if (effect === 'stmpd_sub_breathe') {
    const breathe = 1 + h.clamp(bass * 0.055 + Math.sin(t * 2.0) * 0.015, -0.02, 0.08);
    ctx.save();
    ctx.scale(breathe, breathe);
    h.drawAdditiveLogo(c, 0, 0, lw, lh, glowMain, 0.42);
    h.drawCrispLogo(c, 0, 0, lw, lh);
    ctx.restore();
    return;
  }

  h.drawAdditiveLogo(c, 0, 0, lw, lh, glowMain, 0.42 + 0.14 * h.clamp01(k));
  h.drawCrispLogo(c, 0, 0, lw, lh);
}

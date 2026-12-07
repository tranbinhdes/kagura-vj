// Renders all 78 overlay effects on a 2D canvas in both Text mode and Logo mode,
// asserting visible pixels, 0 per-frame shadowBlur, 0 filter, zero extra text (SYNC/印/0/1/ｱ), NaN resilience, and < 1.2 ms/frame average render time.
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { readFileSync, unlinkSync } from 'node:fs';

const SAMPLE_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><defs><linearGradient id="kg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7cc4ff"/><stop offset="52%" stop-color="#ff8fb8"/><stop offset="100%" stop-color="#ffd96b"/></linearGradient><radialGradient id="sun" cx="50%" cy="44%" r="42%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="45%" stop-color="#ff8fb8" stop-opacity="0.72"/><stop offset="100%" stop-color="#7cc4ff" stop-opacity="0"/></radialGradient></defs><circle cx="120" cy="120" r="106" fill="rgba(10,12,24,0.74)" stroke="url(#kg)" stroke-width="5"/><circle cx="120" cy="112" r="68" fill="url(#sun)"/><circle cx="120" cy="120" r="94" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="1.5" stroke-dasharray="6 6"/><path d="M44 74 Q120 56 196 74 L190 88 Q120 74 50 88 Z" fill="url(#kg)"/><rect x="60" y="98" width="120" height="11" rx="5.5" fill="#ffffff"/><rect x="76" y="84" width="13" height="106" rx="5" fill="url(#kg)"/><rect x="151" y="84" width="13" height="106" rx="5" fill="url(#kg)"/><rect x="113" y="82" width="14" height="27" rx="4" fill="#ffd96b"/><text x="120" y="209" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="18" letter-spacing="5" fill="#ffffff">KAGURA</text></svg>`;
const SAMPLE_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(SAMPLE_LOGO_SVG)}`;

const out = 'tests/.overlay.bundle.js';
let browser;
try {
  await build({
    entryPoints: ['tests/overlay-entry.ts'],
    bundle: true, format: 'iife', globalName: 'Ov', outfile: out, logLevel: 'error'
  });

  browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.setContent('<canvas id=c width=960 height=540></canvas>');
  await page.addScriptTag({ content: readFileSync(out, 'utf8') });

  const res = await page.evaluate(async (logoDataUrl) => {
    const logoImg = new Image();
    await new Promise((resolve, reject) => {
      logoImg.onload = () => resolve();
      logoImg.onerror = () => reject(new Error('Failed to load SAMPLE_LOGO_DATA_URL'));
      logoImg.src = logoDataUrl;
    });
    if (typeof logoImg.decode === 'function') {
      await logoImg.decode();
    }
    if (!(logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0)) {
      throw new Error(`Logo image failed naturalWidth check: ${logoImg.naturalWidth}x${logoImg.naturalHeight}`);
    }

    const c = document.getElementById('c');
    const W = c.width;
    const H = c.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });

    // Instrument shadowBlur & filter on the per-frame render context to assert ZERO per-frame shadowBlur
    const protoDesc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur');
    const filterDesc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter');
    let mainShadowBlurViolations = 0;
    let mainFilterViolations = 0;
    if (protoDesc && protoDesc.set && protoDesc.get) {
      Object.defineProperty(ctx, 'shadowBlur', {
        configurable: true,
        get() { return protoDesc.get.call(this); },
        set(v) {
          if (Number(v) > 0) mainShadowBlurViolations++;
          protoDesc.set.call(this, v);
        }
      });
    }
    if (filterDesc && filterDesc.set && filterDesc.get) {
      Object.defineProperty(ctx, 'filter', {
        configurable: true,
        get() { return filterDesc.get.call(this); },
        set(v) {
          if (v && v !== 'none') mainFilterViolations++;
          filterDesc.set.call(this, v);
        }
      });
    }

    const spec64 = Array.from({ length: 64 }, (_, i) => {
      const x = i / 63;
      return Math.max(0.05, Math.min(1, 0.8 * Math.exp(-Math.pow((x - 0.16) * 4.5, 2)) + 0.35 * Math.sin(i * 0.4) ** 2 + 0.1));
    });
    const peak64 = spec64.map((v) => Math.min(1, v + 0.1));
    const dsp = {
      time: 0, bpm: 128, beatPhase: 0.3, barPhase: 0.2, beatCount: 3,
      sub: 0.5, kick: 0.6, bass: 0.7, lowMid: 0.4, mid: 0.4, presence: 0.3, air: 0.2,
      energy: 0.6, beatPulse: 0.8, buildup: 0.2, dropImpulse: 0.3, suggestedMood: 'zen', confidence: 0.8,
      spectrum64: spec64, peakHold64: peak64, speedDrive: 0.65
    };

    const out = [];
    const textSpyViolations = [];
    const spyTargets = new Set([
      'binary_matrix',
      'sumie_brush',
      'ink_wash_fade',
      'torii_crimson_seal',
      'marquee_scroll',
      'equalizer_columns',
      'cyber_barcode',
      ...Ov.OVERLAY_EFFECTS.filter((e) => e.group === 'drop').map((e) => e.id)
    ]);

    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    const origStrokeText = CanvasRenderingContext2D.prototype.strokeText;
    let spyActive = false;
    let capturedTexts = [];
    CanvasRenderingContext2D.prototype.fillText = function (txt, ...rest) {
      if (spyActive) capturedTexts.push(String(txt));
      return origFillText.call(this, txt, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function (txt, ...rest) {
      if (spyActive) capturedTexts.push(String(txt));
      return origStrokeText.call(this, txt, ...rest);
    };

    try {
      // 1. Functional correctness across all 78 overlays x Text/Logo x reactive + zero-extra-text spy
      for (const e of Ov.OVERLAY_EFFECTS) {
        for (const displayMode of ['text', 'logo']) {
          for (const reactive of [true, false]) {
            let err = '', lit = 0;
            try {
              const ov = {
                id: 't',
                name: 't',
                displayMode,
                text: 'DJ KAGURA',
                subtext: '\u795e\u697d \u2022 LIVE',
                textScale: 1,
                logoScale: 1,
                effect: e.id,
                affectedByPostFX: false,
                audioReactive: reactive,
                enabled: true
              };
              const shouldSpy = reactive && spyTargets.has(e.id);
              for (let f = 0; f < 4; f++) {
                ctx.clearRect(0, 0, W, H);
                if (shouldSpy && f === 0) {
                  capturedTexts = [];
                  spyActive = true;
                }
                Ov.renderOverlay2D(ctx, W, H, ov, dsp, 1000 + f * 233, displayMode === 'logo' ? logoImg : null);
                spyActive = false;
              }
              if (shouldSpy) {
                if (displayMode === 'logo' && capturedTexts.length > 0) {
                  textSpyViolations.push(`${e.id}:logo emitted ${JSON.stringify(capturedTexts.slice(0, 4))}`);
                } else if (displayMode === 'text') {
                  const badTxt = capturedTexts.filter(
                    (t) => /(SYNC|\u5370|\/|\u25c6|^[01\uff71\uff76\uff78\uff9797]$)/.test(t.trim()) ||
                      (!t.includes('DJ KAGURA') && !t.includes('\u795e\u697d'))
                  );
                  if (badTxt.length > 0) {
                    textSpyViolations.push(`${e.id}:text emitted extra ${JSON.stringify(badTxt.slice(0, 4))}`);
                  }
                }
              }
              const d = ctx.getImageData(0, 0, W, H).data;
              for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) lit++;
            } catch (x) { spyActive = false; err = String(x); }
            out.push({ id: e.id, displayMode, reactive, err, lit });
          }
        }
      }
    } finally {
      CanvasRenderingContext2D.prototype.fillText = origFillText;
      CanvasRenderingContext2D.prototype.strokeText = origStrokeText;
    }

    // 2. NaN / Infinity DspFrame resilience in renderOverlay2D (including drawBeatGhostEcho)
    const nanDsp = {
      time: Number.NaN,
      bpm: Number.NaN,
      beatPhase: Number.NaN,
      barPhase: Number.POSITIVE_INFINITY,
      beatCount: Number.NaN,
      sub: Number.NaN,
      kick: Number.POSITIVE_INFINITY,
      bass: Number.NaN,
      lowMid: Number.NaN,
      mid: Number.NaN,
      presence: Number.NaN,
      air: Number.NaN,
      energy: Number.NaN,
      beatPulse: Number.NaN,
      buildup: Number.NaN,
      dropImpulse: Number.NaN,
      suggestedMood: 'zen',
      confidence: Number.NaN,
      spectralCentroid: Number.NaN,
      spectrum64: new Array(64).fill(Number.NaN),
      peakHold64: new Array(64).fill(Number.POSITIVE_INFINITY),
      speedDrive: Number.NaN
    };
    let nanOverlayError = '';
    let nanRecoveryLit = 0;
    try {
      for (const eff of ['neon_glow', 'beat_bounce', 'shatter_drop']) {
        ctx.clearRect(0, 0, W, H);
        Ov.renderOverlay2D(
          ctx,
          W,
          H,
          {
            id: 'nan-test',
            name: 'nan-test',
            displayMode: 'text',
            text: 'DJ KAGURA',
            subtext: 'LIVE',
            textScale: 1,
            logoScale: 1,
            effect: eff,
            affectedByPostFX: false,
            audioReactive: true,
            enabled: true
          },
          nanDsp,
          Number.NaN,
          null
        );
      }
      // Subsequent valid frame must recover cleanly and render visible pixels
      ctx.clearRect(0, 0, W, H);
      Ov.renderOverlay2D(
        ctx,
        W,
        H,
        {
          id: 'nan-recover',
          name: 'nan-recover',
          displayMode: 'text',
          text: 'DJ KAGURA',
          subtext: 'LIVE',
          textScale: 1,
          logoScale: 1,
          effect: 'neon_glow',
          affectedByPostFX: false,
          audioReactive: true,
          enabled: true
        },
        dsp,
        2600,
        null
      );
      const recData = ctx.getImageData(0, 0, W, H).data;
      for (let i = 3; i < recData.length; i += 4 * 97) if (recData[i] > 0) nanRecoveryLit++;
    } catch (err) {
      nanOverlayError = String(err);
    }

    // 3. Steady-state per-frame performance benchmark across all 78 overlays (Text + Logo)
    const benchPresets = [];
    for (let i = 0; i < Ov.OVERLAY_EFFECTS.length; i++) {
      const e = Ov.OVERLAY_EFFECTS[i];
      const displayMode = i % 2 === 0 ? 'text' : 'logo';
      benchPresets.push({
        ov: {
          id: `b-${i}`,
          name: `b-${i}`,
          displayMode,
          text: 'DJ KAGURA',
          subtext: '\u795e\u697d \u2022 LIVE',
          textScale: 1,
          logoScale: 1,
          effect: e.id,
          affectedByPostFX: false,
          audioReactive: true,
          enabled: true
        },
        img: displayMode === 'logo' ? logoImg : null
      });
    }
    for (const item of benchPresets) {
      ctx.clearRect(0, 0, W, H);
      Ov.renderOverlay2D(ctx, W, H, item.ov, dsp, 3000, item.img);
    }

    const rounds = 4;
    const totalFrames = benchPresets.length * rounds;
    const t0 = performance.now();
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < benchPresets.length; i++) {
        const item = benchPresets[i];
        ctx.clearRect(0, 0, W, H);
        Ov.renderOverlay2D(ctx, W, H, item.ov, dsp, 3100 + r * 500 + i * 16, item.img);
      }
    }
    const elapsedMs = performance.now() - t0;
    const avgMsPerFrame = elapsedMs / totalFrames;

    return {
      out,
      textSpyViolations,
      naturalWidth: logoImg.naturalWidth,
      naturalHeight: logoImg.naturalHeight,
      mainShadowBlurViolations,
      mainFilterViolations,
      nanOverlayError,
      nanRecoveryLit,
      avgMsPerFrame,
      totalFrames,
      elapsedMs
    };
  }, SAMPLE_LOGO_DATA_URL);

  const bad = res.out.filter((r) => r.err || r.lit < 16);
  const effectTotal = new Set(res.out.map((r) => r.id)).size;
  const textRenders = res.out.filter((r) => r.displayMode === 'text').length;
  const logoRenders = res.out.filter((r) => r.displayMode === 'logo').length;

  const textSpyOk = res.textSpyViolations.length === 0;
  const nanOverlayOk = !res.nanOverlayError && res.nanRecoveryLit > 20;
  const shadowOk = res.mainShadowBlurViolations === 0 && res.mainFilterViolations === 0;
  const perfOk = res.avgMsPerFrame < 1.2;
  const countOk = effectTotal === 106 && res.out.length >= 212 && textRenders >= 106 && logoRenders >= 106;

  console.log(
    `effects=${effectTotal} renders=${res.out.length} text=${textRenders} logo=${logoRenders} logoDim=${res.naturalWidth}x${res.naturalHeight} ` +
    `avgMs=${res.avgMsPerFrame.toFixed(3)}ms (${res.totalFrames} frames in ${res.elapsedMs.toFixed(1)}ms) ` +
    `shadowBlurViolations=${res.mainShadowBlurViolations} filterViolations=${res.mainFilterViolations} ` +
    `textSpyViolations=${res.textSpyViolations.length} nanRecoveryLit=${res.nanRecoveryLit}`
  );
  for (const r of bad) console.log(`FAIL ${r.id} mode=${r.displayMode} reactive=${r.reactive} err=${r.err} litSamples=${r.lit}`);
  if (!textSpyOk) console.log(`FAIL extra stage text detected: ${res.textSpyViolations.join(' | ')}`);
  if (!nanOverlayOk) console.log(`FAIL NaN DspFrame overlay resilience failed: err="${res.nanOverlayError}" recoveryLit=${res.nanRecoveryLit}`);
  if (!shadowOk) console.log(`FAIL per-frame shadowBlur=${res.mainShadowBlurViolations} filter=${res.mainFilterViolations} (must be 0)`);
  if (!perfOk) console.log(`FAIL average render time ${res.avgMsPerFrame.toFixed(3)} ms/frame exceeds 1.2 ms/frame budget`);
  if (errs.length) console.log('pageerrors:', errs.join(' | '));
  if (!countOk) console.log(`FAIL expected 106 overlay effects across Text+Logo (>=212 renders), got effects=${effectTotal} renders=${res.out.length}`);

  const ok = bad.length === 0 && errs.length === 0 && countOk && textSpyOk && nanOverlayOk && shadowOk && perfOk;
  console.log(ok ? 'ALL 106 OVERLAYS (0 EXTRA TEXT + NaN RESILIENCE) RENDER WITH 0 shadowBlur AT < 1.2 ms/frame' : 'OVERLAY FAILURES');
  process.exitCode = ok ? 0 : 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  try { unlinkSync(out); } catch {}
}

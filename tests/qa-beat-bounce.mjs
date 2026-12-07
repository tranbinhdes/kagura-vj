// Mathematically proves:
// (1) all 78 overlay effects visibly bounce/scale (>=20%) on Kick+Bass Sound Keys with 0.0000 vocal bleed (>=300 Hz)
// (2) background shader + Post-FX physically zooms/ripples on Kick+Bass with 0.0000 vocal bleed and ordered Beat Level tiers
// (3) LiveDspEngine emits 64-band spectrum64 (len 64), peakHold64 (len 64), and speedDrive in [0, 1]
// (4) WebGL2Compositor AE Timewarp 2nd-order speedDrive modulation accelerates & decelerates smoothly with beatSpeedSync
// (5) CSS Visual Engine computeCssVisualSnapshot isolates Kick+Bass pulse from vocal/air/energy, handles blackout, and resists NaN
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { readFileSync, unlinkSync } from 'node:fs';

const out = 'tests/.bounce.bundle.js';
let browser;
try {
  await build({
    stdin: {
      contents: [
        `export * from './tests/beat-bounce-entry';`,
        `export { computeCssVisualSnapshot, CssVisualEngine } from './src/graphics/cssVisualEngine';`
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'ts'
    },
    bundle: true, format: 'iife', globalName: 'B', outfile: out, logLevel: 'error'
  });

  browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.setContent('<canvas id=ov width=960 height=540></canvas><canvas id=gl width=480 height=270 style="width:480px;height:270px"></canvas>');
  await page.addScriptTag({ content: readFileSync(out, 'utf8') });

  const report = await page.evaluate(async () => {
    const specQuiet = new Array(64).fill(0);
    const specLoud = Array.from({ length: 64 }, (_, i) => (i < 22 ? 0.92 : 0.35));
    const peakLoud = specLoud.map((v) => Math.min(1, v + 0.08));
    const specVocalOnly = Array.from({ length: 64 }, (_, i) => (i >= 24 ? 0.85 : 0.0)); // >= 300 Hz only

    const quiet = {
      time: 2.0, bpm: 128, beatPhase: 0.0, barPhase: 0.0, beatCount: 4,
      sub: 0, kick: 0, bass: 0, lowMid: 0, mid: 0, presence: 0, air: 0,
      energy: 0, beatPulse: 0, buildup: 0, dropImpulse: 0, suggestedMood: 'zen', confidence: 0.8,
      spectrum64: specQuiet, peakHold64: specQuiet, speedDrive: 0
    };
    const loud = {
      time: 2.0, bpm: 128, beatPhase: 0.15, barPhase: 0.04, beatCount: 4,
      sub: 0.9, kick: 1.0, bass: 0.95, lowMid: 0.7, mid: 0.65, presence: 0.5, air: 0.4,
      energy: 0.9, beatPulse: 1.0, buildup: 0.3, dropImpulse: 0.4, suggestedMood: 'action', confidence: 0.9,
      spectrum64: specLoud, peakHold64: peakLoud, speedDrive: 0.9
    };

    const vocalSnareOnly = {
      time: 2.0, bpm: 128, beatPhase: 0.25, barPhase: 0.06, beatCount: 4,
      sub: 0.0, kick: 0.0, bass: 0.0, lowMid: 0.65, mid: 0.85, presence: 0.90, air: 0.80,
      energy: 0.80, beatPulse: 0.0, buildup: 0.2, dropImpulse: 0.0, suggestedMood: 'action', confidence: 0.9,
      spectrum64: specVocalOnly, peakHold64: specVocalOnly, speedDrive: 0.05
    };
    const bassGrooveOnly = {
      time: 2.0, bpm: 128, beatPhase: 0.25, barPhase: 0.06, beatCount: 4,
      sub: 0.85, kick: 0.22, bass: 0.90, lowMid: 0.4, mid: 0.3, presence: 0.2, air: 0.1,
      energy: 0.55, beatPulse: 0.16, buildup: 0.0, dropImpulse: 0.0, suggestedMood: 'dark', confidence: 0.9,
      spectrum64: Array.from({ length: 64 }, (_, i) => (i < 18 ? 0.75 : 0.1)),
      peakHold64: Array.from({ length: 64 }, (_, i) => (i < 18 ? 0.80 : 0.15)),
      speedDrive: 0.25
    };

    // 1) Check ALL 78 text effects:
    const ovC = document.getElementById('ov');
    const ctx = ovC.getContext('2d', { willReadFrequently: true });
    const textDiffs = [];
    let maxVocalOnlyShift = 0;
    let avgBassGrooveShift = 0;
    for (const ef of B.OVERLAY_EFFECTS) {
      const preset = {
        id: 't', name: 't', text: 'DJ KAGURA', subtext: '神楽 • LIVE',
        effect: ef.id, affectedByPostFX: false, audioReactive: true, enabled: true
      };
      ctx.clearRect(0, 0, 960, 540);
      B.renderOverlay2D(ctx, 960, 540, preset, quiet, 2000, null);
      const dQ = ctx.getImageData(0, 0, 960, 540).data;

      ctx.clearRect(0, 0, 960, 540);
      B.renderOverlay2D(ctx, 960, 540, preset, vocalSnareOnly, 2000, null);
      const dVS = ctx.getImageData(0, 0, 960, 540).data;

      let vsChanged = 0, vsLit = 0;
      for (let i = 0; i < dQ.length; i += 16) {
        if (dQ[i + 3] > 10 || dVS[i + 3] > 10) {
          vsLit++;
          if (Math.abs(dQ[i] - dVS[i]) + Math.abs(dQ[i + 1] - dVS[i + 1]) + Math.abs(dQ[i + 2] - dVS[i + 2]) + Math.abs(dQ[i + 3] - dVS[i + 3]) > 25) {
            vsChanged++;
          }
        }
      }
      const vsFrac = vsLit ? vsChanged / vsLit : 0;
      if (vsFrac > maxVocalOnlyShift) maxVocalOnlyShift = vsFrac;

      ctx.clearRect(0, 0, 960, 540);
      B.renderOverlay2D(ctx, 960, 540, preset, bassGrooveOnly, 2000, null);
      const dBG = ctx.getImageData(0, 0, 960, 540).data;
      let bgChanged = 0, bgLit = 0;
      for (let i = 0; i < dQ.length; i += 16) {
        if (dQ[i + 3] > 10 || dBG[i + 3] > 10) {
          bgLit++;
          if (Math.abs(dQ[i] - dBG[i]) + Math.abs(dQ[i + 1] - dBG[i + 1]) + Math.abs(dQ[i + 2] - dBG[i + 2]) + Math.abs(dQ[i + 3] - dBG[i + 3]) > 20) {
            bgChanged++;
          }
        }
      }
      avgBassGrooveShift += bgLit ? bgChanged / bgLit : 0;

      ctx.clearRect(0, 0, 960, 540);
      B.renderOverlay2D(ctx, 960, 540, preset, loud, 2000, null);
      const dL = ctx.getImageData(0, 0, 960, 540).data;

      let changed = 0, litAny = 0;
      for (let i = 0; i < dQ.length; i += 16) {
        if (dQ[i + 3] > 10 || dL[i + 3] > 10) {
          litAny++;
          if (Math.abs(dQ[i] - dL[i]) + Math.abs(dQ[i + 1] - dL[i + 1]) + Math.abs(dQ[i + 2] - dL[i + 2]) + Math.abs(dQ[i + 3] - dL[i + 3]) > 25) {
            changed++;
          }
        }
      }
      const frac = litAny ? changed / litAny : 0;
      textDiffs.push({ id: ef.id, frac: Number(frac.toFixed(3)) });
    }

    // 2) Check pure Background (overlay OFF):
    const W = 480, H = 270;
    const mkCanvas = () => {
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      return cv;
    };
    const spinWait = (ms = 24) => {
      const t0 = performance.now();
      while (performance.now() - t0 < ms) { /* spin */ }
    };
    const avgRgbDiff = (a, b) => {
      let sum = 0, cnt = 0;
      for (let i = 0; i < a.length; i += 16) {
        cnt++;
        sum += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
      }
      return sum / cnt;
    };

    const staticClockState = {
      ...B.DEFAULT_STAGE_STATE,
      shaderId: B.ALL_SHADERS[0].id,
      bgBounce: 1.0,
      motion: { ...B.DEFAULT_STAGE_STATE.motion, beatSpeedSync: false, baseSpeed: 0.2 },
      overlay: { ...B.DEFAULT_STAGE_STATE.overlay, enabled: false }
    };
    const cv1 = mkCanvas();
    const compVS = new B.WebGL2Compositor(cv1);
    compVS.resize();
    compVS.update(quiet, staticClockState, 1000);
    compVS.render();
    const pxVsQuiet = new Uint8Array(W * H * 4);
    cv1.getContext('webgl2').readPixels(0, 0, W, H, cv1.getContext('webgl2').RGBA, cv1.getContext('webgl2').UNSIGNED_BYTE, pxVsQuiet);
    compVS.dispose();

    const cv2 = mkCanvas();
    const compVS2 = new B.WebGL2Compositor(cv2);
    compVS2.resize();
    const vsSamePhase = { ...vocalSnareOnly, beatPhase: quiet.beatPhase, barPhase: quiet.barPhase };
    compVS2.update(vsSamePhase, staticClockState, 1000);
    compVS2.render();
    const pxVsLoud = new Uint8Array(W * H * 4);
    cv2.getContext('webgl2').readPixels(0, 0, W, H, cv2.getContext('webgl2').RGBA, cv2.getContext('webgl2').UNSIGNED_BYTE, pxVsLoud);
    compVS2.dispose();
    const bgVocalOnlyDelta = Number(avgRgbDiff(pxVsQuiet, pxVsLoud).toFixed(4));

    const sampleShaders = ['zen_02', 'cyberpunk_01', 'action_01', 'euphoric_01', 'dark_01', 'retro_01'];
    const measureBgBounceTier = (bgVal) => {
      const cvQ = mkCanvas();
      const glQ = cvQ.getContext('webgl2');
      const cQ = new B.WebGL2Compositor(cvQ);
      cQ.resize();

      const cvL = mkCanvas();
      const glL = cvL.getContext('webgl2');
      const cL = new B.WebGL2Compositor(cvL);
      cL.resize();

      const pQ = new Uint8Array(W * H * 4);
      const pL = new Uint8Array(W * H * 4);
      let acc = 0;

      for (let sIdx = 0; sIdx < sampleShaders.length; sIdx++) {
        const st = {
          ...B.DEFAULT_STAGE_STATE,
          shaderId: sampleShaders[sIdx],
          transition: 'hardcut',
          bgBounce: bgVal,
          aiBgBounce: false,
          motion: { ...B.DEFAULT_STAGE_STATE.motion, beatSpeedSync: false, baseSpeed: 1.0 },
          overlay: { ...B.DEFAULT_STAGE_STATE.overlay, enabled: false }
        };
        if (sIdx > 0) spinWait(22);
        cQ.update(quiet, st, 1000 + sIdx * 30);
        cQ.render();
        glQ.readPixels(0, 0, W, H, glQ.RGBA, glQ.UNSIGNED_BYTE, pQ);

        cL.update({ ...loud, beatPhase: quiet.beatPhase, barPhase: quiet.barPhase, dropImpulse: 0 }, st, 1000 + sIdx * 30);
        cL.render();
        glL.readPixels(0, 0, W, H, glL.RGBA, glL.UNSIGNED_BYTE, pL);

        acc += avgRgbDiff(pQ, pL);
      }

      cQ.dispose();
      cL.dispose();
      return Number((acc / sampleShaders.length).toFixed(2));
    };

    const bgDeltaOff = measureBgBounceTier(0.0);
    const bgDeltaGentle = measureBgBounceTier(0.35);
    const bgDeltaBalanced = measureBgBounceTier(0.75);
    const bgDeltaHeavy = measureBgBounceTier(1.35);

    // 3) AE Timewarp speedDrive 2nd-order filter test on WebGL2Compositor
    const cvTw = mkCanvas();
    const cTw = new B.WebGL2Compositor(cvTw);
    cTw.resize();
    const twState = {
      ...B.DEFAULT_STAGE_STATE,
      shaderId: 'cyberpunk_27',
      transition: 'hardcut',
      audioSensitivity: 1.0,
      motion: { ...B.DEFAULT_STAGE_STATE.motion, beatSpeedSync: true, baseSpeed: 1.0, speedReact: 1.2 },
      overlay: { ...B.DEFAULT_STAGE_STATE.overlay, enabled: false }
    };
    const quietTwDsp = { ...quiet, speedDrive: 0.0, dropImpulse: 0.0 };
    const loudTwDsp = { ...loud, speedDrive: 0.95, dropImpulse: 0.6 };

    cTw.update(quietTwDsp, twState, 1000);
    cTw.render();
    const speedQuiet = Number(cTw.getCurrentSpeed().toFixed(4));

    // Step across real wall-clock frames (~20ms each) to exercise 2nd-order tau_rise=35ms
    let speedAfter1Rise = speedQuiet;
    for (let f = 1; f <= 8; f++) {
      spinWait(20);
      cTw.update(loudTwDsp, twState, 1000 + f * 20);
      cTw.render();
      if (f === 1) speedAfter1Rise = Number(cTw.getCurrentSpeed().toFixed(4));
    }
    const speedPeak = Number(cTw.getCurrentSpeed().toFixed(4));

    // Step back to quiet (~20ms each) to exercise 2nd-order tau_fall=180ms
    for (let f = 1; f <= 6; f++) {
      spinWait(20);
      cTw.update(quietTwDsp, twState, 1200 + f * 20);
      cTw.render();
    }
    const speedAfterFall = Number(cTw.getCurrentSpeed().toFixed(4));

    // Beat speed sync disabled -> locks to baseSpeed (allow ~900ms for tau_fall=180ms 2nd-order settle)
    const noSyncState = { ...twState, motion: { ...twState.motion, beatSpeedSync: false, baseSpeed: 1.15 } };
    for (let f = 1; f <= 48; f++) {
      spinWait(20);
      cTw.update(loudTwDsp, noSyncState, 1400 + f * 20);
      cTw.render();
    }
    const speedNoSync = Number(cTw.getCurrentSpeed().toFixed(4));

    // 3b) NaN / Infinity DspFrame resilience in WebGL2Compositor + clean recovery
    const nanCompDsp = {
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
      suggestedMood: 'cyberpunk',
      confidence: Number.NaN,
      spectrum64: new Array(64).fill(Number.NaN),
      peakHold64: new Array(64).fill(Number.POSITIVE_INFINITY),
      speedDrive: Number.NaN
    };
    let nanCompError = '';
    let speedDuringNan = 0;
    let speedAfterNanRecover = 0;
    let fallbackPeakFinite = false;
    try {
      spinWait(20);
      cTw.update(nanCompDsp, twState, 2400);
      cTw.render();
      // Also exercise 7-band fallback path with NaN bands (no spectrum64)
      const nan7Dsp = { ...nanCompDsp, spectrum64: undefined, peakHold64: undefined };
      spinWait(20);
      cTw.update(nan7Dsp, twState, 2420);
      cTw.render();
      speedDuringNan = cTw.getCurrentSpeed();
      fallbackPeakFinite = Array.from(cTw.fallbackPeak64).every((v) => Number.isFinite(v) && v >= 0 && v <= 1);

      for (let f = 1; f <= 6; f++) {
        spinWait(20);
        cTw.update(loudTwDsp, twState, 2450 + f * 20);
        cTw.render();
      }
      speedAfterNanRecover = Number(cTw.getCurrentSpeed().toFixed(4));
    } catch (err) {
      nanCompError = String(err);
    }
    cTw.dispose();

    // 4) LiveDspEngine runtime check for spectrum64 (len 64), peakHold64 (len 64), speedDrive
    const frames = [];
    const engine = new B.LiveDspEngine((f) => frames.push(f));
    await engine.start('demo');
    await new Promise((r) => setTimeout(r, 450));
    engine.stop();

    const lastFrame = frames[frames.length - 1] ?? null;
    const spec64Len = Array.isArray(lastFrame?.spectrum64) ? lastFrame.spectrum64.length : -1;
    const peak64Len = Array.isArray(lastFrame?.peakHold64) ? lastFrame.peakHold64.length : -1;
    const spec64Valid =
      spec64Len === 64 &&
      peak64Len === 64 &&
      lastFrame.spectrum64.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) &&
      lastFrame.peakHold64.every((v, idx) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 && v + 1e-6 >= lastFrame.spectrum64[idx]);
    const hasSpeedDrive = typeof lastFrame?.speedDrive === 'number' && Number.isFinite(lastFrame.speedDrive) && lastFrame.speedDrive >= 0 && lastFrame.speedDrive <= 1;

    // 5) CSS Visual Engine: Kick+Bass pulse vs vocal-only (0 bleed), blackout, and NaN resilience
    const cveBaseState = {
      ...B.DEFAULT_STAGE_STATE,
      mood: 'cyberpunk',
      bgBounce: 1.0,
      audioSensitivity: 1.0,
      cssEngineMode: 'auto',
      blackout: false,
      blackoutFade: false
    };
    const cveQuietSnap = B.computeCssVisualSnapshot(quiet, cveBaseState, 2000);
    const cveVocalSnap = B.computeCssVisualSnapshot(vocalSnareOnly, cveBaseState, 2000);
    const cveLoudSnap = B.computeCssVisualSnapshot(loud, cveBaseState, 2000);
    const cveBlackoutSnap = B.computeCssVisualSnapshot(loud, { ...cveBaseState, blackout: true, blackoutFade: false }, 2000);

    // Mount live CssVisualEngine DOM to verify computed transform has 0 bleed from air/energy
    const cveWrap = document.createElement('div');
    cveWrap.style.cssText = 'position:relative;width:480px;height:270px;';
    document.body.appendChild(cveWrap);
    const cveEngine = new B.CssVisualEngine(cveWrap);
    cveEngine.update(quiet, cveBaseState, 2000, 1.0);
    const frameLayer = cveWrap.querySelector('.cve-stage-frame');
    const auraLayer = cveWrap.querySelector('.cve-overlay-aura');
    const quietTransform = frameLayer ? getComputedStyle(frameLayer).transform : '';
    const quietAuraTransform = auraLayer ? getComputedStyle(auraLayer).transform : '';

    cveEngine.update({ ...vocalSnareOnly, time: quiet.time, beatPhase: quiet.beatPhase }, cveBaseState, 2000, 1.0);
    const vocalTransform = frameLayer ? getComputedStyle(frameLayer).transform : '';
    const vocalAuraTransform = auraLayer ? getComputedStyle(auraLayer).transform : '';
    const vocalPulseProp = cveWrap.style.getPropertyValue('--cve-pulse');
    const vocalBassProp = cveWrap.style.getPropertyValue('--cve-bass');
    const vocalAirProp = cveWrap.style.getPropertyValue('--cve-air');
    const vocalEnergyProp = cveWrap.style.getPropertyValue('--cve-energy');

    cveEngine.update(loud, { ...cveBaseState, blackout: true, blackoutFade: false }, 2020, 1.0);
    const blackoutAlphaProp = cveWrap.style.getPropertyValue('--cve-master-alpha');
    const blackoutDataset = cveWrap.dataset.blackout;

    // NaN resilience on computeCssVisualSnapshot + CssVisualEngine
    let cveNanError = '';
    let cveNanSnapFinite = false;
    let cveNanVarsClean = false;
    try {
      const nanSnap = B.computeCssVisualSnapshot(nanCompDsp, cveBaseState, Number.NaN, Number.NaN);
      const numFields = [
        nanSnap.pulse, nanSnap.bass, nanSnap.air, nanSnap.drop, nanSnap.energy,
        nanSnap.speed, nanSnap.phaseDeg, nanSnap.ringScale, nanSnap.hueDeg,
        nanSnap.intensity, nanSnap.overlayScale, nanSnap.masterAlpha
      ];
      cveNanSnapFinite = numFields.every((n) => typeof n === 'number' && Number.isFinite(n));
      cveEngine.update(nanCompDsp, cveBaseState, Number.NaN, Number.NaN);
      const propDump = cveWrap.getAttribute('style') || '';
      cveNanVarsClean = !/NaN|Infinity/i.test(propDump);
    } catch (err) {
      cveNanError = String(err);
    }
    cveEngine.dispose();
    cveWrap.remove();

    return {
      textDiffs,
      maxVocalOnlyShift: Number(maxVocalOnlyShift.toFixed(4)),
      avgBassGrooveShift: Number((avgBassGrooveShift / B.OVERLAY_EFFECTS.length).toFixed(3)),
      bgVocalOnlyDelta,
      bgDeltaOff,
      bgDeltaGentle,
      bgDeltaBalanced,
      bgDeltaHeavy,
      avgBgDelta: bgDeltaBalanced,
      timewarp: {
        speedQuiet,
        speedAfter1Rise,
        speedPeak,
        speedAfterFall,
        speedNoSync
      },
      nanResilience: {
        nanCompError,
        speedDuringNan: Number.isFinite(speedDuringNan) ? Number(speedDuringNan.toFixed(4)) : speedDuringNan,
        fallbackPeakFinite,
        speedAfterNanRecover
      },
      dspLive: {
        frameCount: frames.length,
        spec64Len,
        peak64Len,
        spec64Valid,
        hasSpeedDrive,
        speedDrive: lastFrame?.speedDrive ?? null
      },
      cssVisualEngine: {
        quietPulse: cveQuietSnap.pulse,
        quietBass: cveQuietSnap.bass,
        vocalPulse: cveVocalSnap.pulse,
        vocalBass: cveVocalSnap.bass,
        vocalAir: cveVocalSnap.air,
        vocalEnergy: cveVocalSnap.energy,
        loudPulse: cveLoudSnap.pulse,
        loudBass: cveLoudSnap.bass,
        blackoutMasterAlpha: cveBlackoutSnap.masterAlpha,
        vocalTransformUnchanged: quietTransform === vocalTransform && quietAuraTransform === vocalAuraTransform,
        vocalPulseProp,
        vocalBassProp,
        vocalAirProp,
        vocalEnergyProp,
        blackoutAlphaProp,
        blackoutDataset,
        cveNanError,
        cveNanSnapFinite,
        cveNanVarsClean
      }
    };
  });

  const staticTexts = report.textDiffs.filter((t) => t.frac < 0.20);
  const eqBounce = report.textDiffs.find((t) => t.id === 'equalizer_columns')?.frac ?? 0;
  const cyberBounce = report.textDiffs.find((t) => t.id === 'cyber_barcode')?.frac ?? 0;
  const countOk = report.textDiffs.length === 106;
  console.log(`Text Kick+Bass bounce verified: ${report.textDiffs.length - staticTexts.length}/${report.textDiffs.length} effects shifted >=20% of pixels on Kick+Bass (expected 106; equalizer_columns=${eqBounce}, cyber_barcode=${cyberBounce})`);
  console.log(`Vocal/Snare-only rejection (Overlay): max pixel shift = ${report.maxVocalOnlyShift} (must be 0)`);
  console.log(`Vocal/Snare-only rejection (Background WebGL2): RGB delta = ${report.bgVocalOnlyDelta} (must be 0)`);
  console.log(`Smooth Bass cushion follow-through: avg text pixel shift on Bass groove = ${report.avgBassGrooveShift} (must be > 0.08 so motion is never stiff)`);
  console.log(`Background Beat Level tiers (Kick+Bass RGB shift / 255): Off=${report.bgDeltaOff} < Gentle=${report.bgDeltaGentle} < Balanced=${report.bgDeltaBalanced} < Heavy=${report.bgDeltaHeavy}`);
  console.log(`AE Timewarp speedDrive: quiet=${report.timewarp.speedQuiet} -> rise1=${report.timewarp.speedAfter1Rise} -> peak=${report.timewarp.speedPeak} -> fall=${report.timewarp.speedAfterFall} | noSync=${report.timewarp.speedNoSync}`);
  console.log(`NaN DspFrame resilience (WebGL2Compositor): err="${report.nanResilience.nanCompError}" duringNaN=${report.nanResilience.speedDuringNan} fallbackPeakFinite=${report.nanResilience.fallbackPeakFinite} recover=${report.nanResilience.speedAfterNanRecover}`);
  console.log(`LiveDspEngine: frames=${report.dspLive.frameCount} spectrum64=${report.dspLive.spec64Len} peakHold64=${report.dspLive.peak64Len} valid=${report.dspLive.spec64Valid} speedDrive=${report.dspLive.speedDrive}`);
  console.log(
    `CSS Visual Engine: vocalPulse=${report.cssVisualEngine.vocalPulse} vocalBass=${report.cssVisualEngine.vocalBass} ` +
    `(vocalAir=${report.cssVisualEngine.vocalAir.toFixed(2)} vocalEnergy=${report.cssVisualEngine.vocalEnergy.toFixed(2)}) ` +
    `loudPulse=${report.cssVisualEngine.loudPulse.toFixed(2)} loudBass=${report.cssVisualEngine.loudBass.toFixed(2)} ` +
    `vocalTransformUnchanged=${report.cssVisualEngine.vocalTransformUnchanged} ` +
    `blackoutAlpha=${report.cssVisualEngine.blackoutMasterAlpha}/${report.cssVisualEngine.blackoutDataset} ` +
    `nanFinite=${report.cssVisualEngine.cveNanSnapFinite}/${report.cssVisualEngine.cveNanVarsClean}`
  );

  if (!countOk) console.log(`FAIL expected 106 overlay effects, got ${report.textDiffs.length}`);
  if (staticTexts.length) console.log('Weak text bounce:', staticTexts);

  const tiersOrdered =
    report.bgDeltaOff < report.bgDeltaGentle &&
    report.bgDeltaGentle < report.bgDeltaBalanced &&
    report.bgDeltaBalanced < report.bgDeltaHeavy;
  const timewarpOk =
    report.timewarp.speedQuiet < report.timewarp.speedAfter1Rise &&
    report.timewarp.speedAfter1Rise < report.timewarp.speedPeak &&
    report.timewarp.speedPeak > 1.4 &&
    report.timewarp.speedAfterFall < report.timewarp.speedPeak &&
    report.timewarp.speedAfterFall > report.timewarp.speedQuiet &&
    Math.abs(report.timewarp.speedNoSync - 1.15) < 0.03;
  const nanResilienceOk =
    !report.nanResilience.nanCompError &&
    Number.isFinite(report.nanResilience.speedDuringNan) &&
    report.nanResilience.fallbackPeakFinite &&
    Number.isFinite(report.nanResilience.speedAfterNanRecover) &&
    report.nanResilience.speedAfterNanRecover > 1.2;
  const dspOk =
    report.dspLive.frameCount > 0 &&
    report.dspLive.spec64Valid &&
    report.dspLive.hasSpeedDrive;
  const cveOk =
    report.cssVisualEngine.vocalPulse === 0 &&
    report.cssVisualEngine.vocalBass === 0 &&
    report.cssVisualEngine.vocalAir > 0.5 &&
    report.cssVisualEngine.vocalEnergy > 0.5 &&
    report.cssVisualEngine.loudPulse > 0.7 &&
    report.cssVisualEngine.loudBass > 0.7 &&
    report.cssVisualEngine.vocalTransformUnchanged &&
    Number(report.cssVisualEngine.vocalPulseProp) === 0 &&
    Number(report.cssVisualEngine.vocalBassProp) === 0 &&
    report.cssVisualEngine.blackoutMasterAlpha === 0 &&
    Number(report.cssVisualEngine.blackoutAlphaProp) === 0 &&
    report.cssVisualEngine.blackoutDataset === '1' &&
    !report.cssVisualEngine.cveNanError &&
    report.cssVisualEngine.cveNanSnapFinite &&
    report.cssVisualEngine.cveNanVarsClean;

  if (!timewarpOk) console.log('FAIL AE Timewarp speedDrive modulation check failed');
  if (!nanResilienceOk) console.log('FAIL NaN DspFrame WebGL2Compositor resilience check failed');
  if (!dspOk) console.log('FAIL LiveDspEngine spectrum64 / peakHold64 / speedDrive check failed');
  if (!cveOk) console.log('FAIL CSS Visual Engine Kick+Bass / vocal-bleed / blackout / NaN resilience check failed');

  const ok =
    countOk &&
    staticTexts.length === 0 &&
    report.maxVocalOnlyShift === 0 &&
    report.bgVocalOnlyDelta === 0 &&
    report.avgBassGrooveShift > 0.08 &&
    report.avgBgDelta > 4.0 &&
    tiersOrdered &&
    timewarpOk &&
    nanResilienceOk &&
    dspOk &&
    cveOk &&
    errs.length === 0;
  console.log(ok ? 'ALL 106 OVERLAY + KICK+BASS SOUND KEYS + spectrum64 + speedDrive + CSS VISUAL ENGINE CHECKS PASSED' : 'BEAT-BOUNCE CHECK FAILED');
  process.exitCode = ok ? 0 : 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  try { unlinkSync(out); } catch {}
  try { unlinkSync(out.replace(/\.js$/, '.css')); } catch {}
}

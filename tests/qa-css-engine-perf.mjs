/**
 * KAGURA VJ v2.5.2 — D3D11 60-FPS CSS Visual Engine Benchmark & Stage/Shader Contact Sheets
 *
 * 1. Launches Chromium with ANGLE D3D11 (--use-gl=angle --use-angle=d3d11) to exercise hardware iGPU path.
 * 2. Measures steady-state stage.html rAF frame times over 240 frames after warmup while WebGL2 +
 *    CSS Visual Engine (mode='auto') + active Text overlay + 60Hz pulsing DSP run simultaneously:
 *    asserts meanFps >= 58, 0 frames > 25 ms, and 0 React DOM re-renders.
 * 3. Under --render-audit, generates ONLY the 3 Stage/Shader PNG contact sheets in AUDIT_DIR:
 *    - v252_css_visual_engine_moods.png
 *    - v252_overlay_hype_drop_upgrades.png
 *    - v252_cyberpunk_03_highway_gt.png
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST = path.resolve('dist');
const AUDIT_DIR = 'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799';
const RENDER_AUDIT = process.argv.includes('--render-audit') || process.env.RENDER_AUDIT === '1';

const SAMPLE_LOGO_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">` +
  `<defs><linearGradient id="kg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7cc4ff"/><stop offset="52%" stop-color="#ff8fb8"/><stop offset="100%" stop-color="#ffd96b"/></linearGradient></defs>` +
  `<circle cx="120" cy="120" r="106" fill="rgba(10,12,24,0.8)" stroke="url(#kg)" stroke-width="5"/>` +
  `<path d="M44 74 Q120 56 196 74 L190 88 Q120 74 50 88 Z" fill="url(#kg)"/>` +
  `<rect x="60" y="98" width="120" height="11" rx="5.5" fill="#ffffff"/>` +
  `<rect x="76" y="84" width="13" height="106" rx="5" fill="url(#kg)"/>` +
  `<rect x="151" y="84" width="13" height="106" rx="5" fill="url(#kg)"/>` +
  `<rect x="113" y="82" width="14" height="27" rx="4" fill="#ffd96b"/>` +
  `</svg>`;
const SAMPLE_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(SAMPLE_LOGO_SVG)}`;

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let localServer = null;
let browser = null;

try {
  if (!existsSync(path.join(DIST, 'stage.html'))) {
    throw new Error('dist/stage.html not found — run `npm run build` first.');
  }

  let baseUrl = process.env.BASE ?? 'http://localhost:4173';
  let reachable = false;
  try {
    const res = await fetch(`${baseUrl}/stage.html`);
    reachable = res.ok;
  } catch {
    reachable = false;
  }

  if (!reachable) {
    const MIME = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.json': 'application/json'
    };
    localServer = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const rel = u.pathname === '/' ? '/stage.html' : u.pathname;
        const fp = path.join(DIST, path.normalize(rel));
        const data = await readFile(fp);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    await new Promise((r) => localServer.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${localServer.address().port}`;
  }

  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const stage = await ctx.newPage();
  stage.on('pageerror', (e) => errors.push(`[stage] pageerror: ${e.message}`));
  stage.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') errors.push(`console.error: ${t.slice(0, 350)}`);
    else if (m.type() === 'warning' && /shader|glsl|webgl|link|compile/i.test(t) && !/GPU stall/i.test(t)) {
      errors.push(`console.warn: ${t.slice(0, 350)}`);
    }
  });

  await stage.goto(`${baseUrl}/stage.html`);
  await stage.waitForSelector('canvas', { timeout: 10000 });
  await stage.waitForSelector('.kagura-cve-root', { timeout: 10000 });
  await sleep(400);

  // 1) Probe real GPU renderer string (D3D11 Intel UHD 630 vs SwiftShader fallback guard)
  const glInfo = await stage.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    if (!g) return { vendor: 'none', renderer: 'none', isSwiftShader: true };
    const dbg = g.getExtension('WEBGL_debug_renderer_info');
    const vendor = dbg ? String(g.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(g.getParameter(g.VENDOR));
    const renderer = dbg ? String(g.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER));
    return {
      vendor,
      renderer,
      isSwiftShader: /swiftshader/i.test(renderer)
    };
  });
  console.log(`WebGL2 GPU Renderer: vendor="${glInfo.vendor}" renderer="${glInfo.renderer}" swiftshaderFallback=${glInfo.isSwiftShader}`);
  check(
    'ANGLE D3D11 hardware WebGL2 active (not SwiftShader fallback)',
    !glInfo.isSwiftShader && /D3D11|Direct3D11/i.test(glInfo.renderer),
    glInfo.renderer
  );

  // 2) Steady-state stage.html benchmarks: 1280x720 + 1920x1080 (each in an isolated BrowserContext so background shader prewarm does not bleed across runs)
  const runStageBench = async ({ width, height, mood, shaderId, preShaderId = null, effect, warmupFrames = 120, label }) => {
    const benchCtx = await browser.newContext({ viewport: { width, height } });
    const benchStage = await benchCtx.newPage();
    benchStage.on('pageerror', (e) => errors.push(`[bench:${label}] pageerror: ${e.message}`));
    await benchStage.goto(`${baseUrl}/stage.html`);
    await benchStage.waitForSelector('canvas', { timeout: 10000 });
    await benchStage.waitForSelector('.kagura-cve-root', { timeout: 10000 });
    await sleep(300);
    const bench = await benchStage.evaluate(async ({ mood, shaderId, preShaderId, effect, warmupFrames }) => {
      const root = document.querySelector('.kagura-cve-root');
      const stageRoot = document.querySelector('.stage-root');
      const canvas = document.querySelector('canvas.stage-canvas');
      if (!root || !stageRoot || !canvas) return { ok: false, reason: 'missing stage DOM' };

      const initialLayers = Array.from(root.querySelectorAll(':scope > .cve-layer'));
      const hudEl = stageRoot.querySelector('.stage-hud');

      let domChildMutations = 0;
      let textMutations = 0;
      const obs = new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === 'childList') domChildMutations++;
          else if (m.type === 'characterData') textMutations++;
        }
      });
      obs.observe(stageRoot, { childList: true, characterData: true, subtree: true });

      const bc = new BroadcastChannel('kagura-vj-stage');
      const mkState = (sid) => ({
        mood,
        moodPinned: true,
        autoCycle: false,
        paletteId: 'auto',
        hueShift: 0,
        postFxMode: 'bloom',
        shaderId: sid,
        transition: 'crossfade',
        intensity: 1.05,
        audioSensitivity: 1.0,
        textSensitivity: 1.0,
        bgBounce: 0.85,
        aiBgBounce: false,
        dropImpactStyle: 'auto',
        safeStrobe: true,
        blackout: false,
        blackoutFade: false,
        activeTriggers: [],
        overlay: {
          id: effect,
          name: effect,
          displayMode: 'text',
          text: 'DJ KAGURA',
          subtext: 'TOKYO NIGHT',
          textScale: 1.15,
          logoScale: 1,
          effect,
          affectedByPostFX: false,
          audioReactive: true,
          enabled: true
        },
        aiOverlayPresetSync: false,
        overlayAutoCycle: false,
        overlayCycleScope: 'all',
        overlayCycleBars: 4,
        motion: { baseSpeed: 1.05, beatSpeedSync: true, speedReact: 1.15 },
        cssEngineMode: 'auto',
        adaptive: {
          mode: 'manual',
          igpuMode: true,
          renderScale: 0.67,
          targetFps: 60,
          postFxEnabled: true,
          currentFps: 60
        },
        shoutoutText: 'SHOUTOUT'
      });

      const spec64 = Array.from({ length: 64 }, (_, i) => Number(Math.max(0.08, 0.86 * Math.exp(-i / 18)).toFixed(3)));
      const peak64 = spec64.map((v) => Math.min(1, Number((v + 0.08).toFixed(3))));
      const sendPulseFrame = (idx) => {
        const beatPhase = (idx * 0.032) % 1;
        const pulse = Math.pow(Math.max(0, 1 - beatPhase * 2.2), 1.5);
        bc.postMessage({
          type: 'frame',
          dsp: {
            time: idx * 0.0166,
            bpm: 128,
            beatPhase,
            barPhase: (idx * 0.008) % 1,
            beatCount: Math.floor(idx / 30),
            sub: 0.65 + pulse * 0.3,
            kick: pulse,
            bass: 0.72 + pulse * 0.25,
            lowMid: 0.45,
            mid: 0.55,
            presence: 0.48,
            air: 0.42,
            energy: 0.78,
            beatPulse: pulse,
            buildup: 0.18,
            dropImpulse: 0.0,
            suggestedMood: mood,
            confidence: 0.92,
            songSection: 'chorus',
            spectrum64: spec64,
            peakHold64: peak64,
            speedDrive: 0.55 + pulse * 0.35
          }
        });
      };

      if (preShaderId) {
        bc.postMessage({ type: 'state', state: mkState(preShaderId) });
        await new Promise((resolve) => {
          let k = 0;
          const preStep = () => {
            sendPulseFrame(k);
            if (++k < 24) requestAnimationFrame(preStep);
            else resolve();
          };
          requestAnimationFrame(preStep);
        });
      }
      bc.postMessage({ type: 'state', state: mkState(shaderId) });

      const WARMUP_FRAMES = warmupFrames;
      const MEASURE_FRAMES = 240;
      const deltas = [];

      await new Promise((resolve) => {
        let frameIdx = 0;
        let lastTs = 0;
        const step = (ts) => {
          sendPulseFrame(frameIdx);
          if (lastTs > 0 && frameIdx >= WARMUP_FRAMES) {
            deltas.push(ts - lastTs);
          }
          lastTs = ts;
          frameIdx++;
          if (frameIdx < WARMUP_FRAMES + MEASURE_FRAMES) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });

      obs.disconnect();
      bc.close();

      const totalMs = deltas.reduce((a, b) => a + b, 0);
      const meanFrameMs = deltas.length ? totalMs / deltas.length : 999;
      const meanFps = meanFrameMs > 0 ? 1000 / meanFrameMs : 0;
      const maxFrameMs = deltas.length ? Math.max(...deltas) : 999;
      const p95Sorted = [...deltas].sort((a, b) => a - b);
      const p95FrameMs = p95Sorted[Math.floor(p95Sorted.length * 0.95)] ?? 999;
      const over25Count = deltas.filter((d) => d > 25).length;

      const sameRefs =
        stageRoot.querySelector('canvas.stage-canvas') === canvas &&
        stageRoot.querySelector('.stage-hud') === hudEl &&
        Array.from(root.querySelectorAll(':scope > .cve-layer')).every((el, idx) => el === initialLayers[idx]);

      return {
        ok: true,
        canvasW: canvas.width,
        canvasH: canvas.height,
        framesMeasured: deltas.length,
        meanFps: Number(meanFps.toFixed(2)),
        meanFrameMs: Number(meanFrameMs.toFixed(2)),
        p95FrameMs: Number(p95FrameMs.toFixed(2)),
        maxFrameMs: Number(maxFrameMs.toFixed(2)),
        over25Count,
        domChildMutations,
        textMutations,
        sameRefs,
        cveTextLen: (root.textContent || '').length,
        cvePulse: root.style.getPropertyValue('--cve-pulse'),
        cvePhase: root.style.getPropertyValue('--cve-phase'),
        cveMood: root.getAttribute('data-mood')
      };
    }, { mood, shaderId, preShaderId, effect, warmupFrames });
    await benchCtx.close();
    await sleep(300);

    console.log(`Steady-state Stage Benchmark [${label}]: ${JSON.stringify(bench)}`);

    check(
      `[${label}] Steady-state Stage FPS >= 58 over 240 frames with WebGL2 + CSS Visual Engine + overlay + 60Hz DSP`,
      Boolean(bench.ok && bench.framesMeasured >= 180 && bench.meanFps >= 58),
      `meanFps=${bench.meanFps} meanMs=${bench.meanFrameMs} p95Ms=${bench.p95FrameMs} canvas=${bench.canvasW}x${bench.canvasH}`
    );
    check(
      `[${label}] Zero frames > 25 ms in steady-state Stage loop`,
      Boolean(bench.ok && bench.over25Count === 0 && bench.maxFrameMs <= 25),
      `over25=${bench.over25Count} maxFrameMs=${bench.maxFrameMs}`
    );
    check(
      `[${label}] Zero React re-renders / DOM mutations during 240 frames of 60Hz CSS Visual Engine updates`,
      Boolean(
        bench.ok &&
        bench.domChildMutations === 0 &&
        bench.textMutations === 0 &&
        bench.sameRefs &&
        bench.cveTextLen === 0
      ),
      `childMut=${bench.domChildMutations} textMut=${bench.textMutations} sameRefs=${bench.sameRefs} cveTextLen=${bench.cveTextLen}`
    );
  };

  await runStageBench({
    width: 1280,
    height: 720,
    mood: 'cyberpunk',
    shaderId: 'cyberpunk_01',
    effect: 'glitch_rgb',
    warmupFrames: 480,
    label: '1280x720 cyberpunk_01'
  });
  await runStageBench({
    width: 1920,
    height: 1080,
    mood: 'zen',
    preShaderId: 'zen_01',
    shaderId: 'zen_02',
    effect: 'sumie_brush',
    warmupFrames: 480,
    label: '1920x1080 zen_01->zen_02'
  });
  await runStageBench({
    width: 1920,
    height: 1080,
    mood: 'cyberpunk',
    shaderId: 'cyberpunk_01',
    effect: 'glitch_rgb',
    warmupFrames: 480,
    label: '1920x1080 cyberpunk_01'
  });

  await stage.setViewportSize({ width: 1280, height: 720 });
  await sleep(150);

  // 3) Visual Contact Sheets (--render-audit): ONLY the 3 Stage/Shader PNG deliverables
  if (RENDER_AUDIT) {
    mkdirSync(AUDIT_DIR, { recursive: true });

    let lastAuditShaderId = '';
    const driveStageAndCapture = async (statePatch, dspPatch, waitMs = 200) => {
      const nextShaderId = statePatch.shaderId || 'cyberpunk_01';
      const shaderChanged = nextShaderId !== lastAuditShaderId;
      lastAuditShaderId = nextShaderId;

      const sendFrame = async (sp, dp) => {
        await stage.evaluate(({ statePatch: st, dspPatch: ds }) => {
          const bc = new BroadcastChannel('kagura-vj-stage');
          const baseState = {
            mood: 'cyberpunk',
            moodPinned: true,
            autoCycle: false,
            paletteId: 'auto',
            hueShift: 0,
            postFxMode: 'bloom',
            shaderId: 'cyberpunk_01',
            transition: 'hardcut',
            intensity: 1.1,
            audioSensitivity: 1.0,
            textSensitivity: 1.0,
            bgBounce: 0.9,
            aiBgBounce: false,
            dropImpactStyle: 'auto',
            safeStrobe: true,
            blackout: false,
            blackoutFade: false,
            activeTriggers: [],
            overlay: {
              id: 'neon_opening',
              name: 'Neon Opening',
              displayMode: 'text',
              text: 'DJ KAGURA',
              subtext: 'TOKYO NIGHT',
              textScale: 1.15,
              logoScale: 1.1,
              effect: 'neon_glow',
              affectedByPostFX: false,
              audioReactive: true,
              enabled: true
            },
            aiOverlayPresetSync: false,
            overlayAutoCycle: false,
            overlayCycleScope: 'all',
            overlayCycleBars: 4,
            motion: { baseSpeed: 1.0, beatSpeedSync: true, speedReact: 1.1 },
            cssEngineMode: 'auto',
            adaptive: {
              mode: 'manual',
              igpuMode: false,
              renderScale: 1,
              targetFps: 60,
              postFxEnabled: true,
              currentFps: 60
            },
            shoutoutText: 'SHOUTOUT'
          };
          const mergedState = {
            ...baseState,
            ...st,
            overlay: { ...baseState.overlay, ...(st.overlay || {}) }
          };
          const spec64 = Array.from({ length: 64 }, (_, i) => Number(Math.max(0.1, 0.88 * Math.exp(-i / 18)).toFixed(3)));
          const peak64 = spec64.map((v) => Math.min(1, Number((v + 0.08).toFixed(3))));
          const baseDsp = {
            time: 1.6,
            bpm: 128,
            beatPhase: 0.16,
            barPhase: 0.25,
            beatCount: 8,
            sub: 0.84,
            kick: 0.92,
            bass: 0.88,
            lowMid: 0.55,
            mid: 0.62,
            presence: 0.52,
            air: 0.48,
            energy: 0.84,
            beatPulse: 0.92,
            buildup: 0.2,
            dropImpulse: 0.0,
            suggestedMood: mergedState.mood,
            confidence: 0.94,
            songSection: 'chorus',
            spectrum64: spec64,
            peakHold64: peak64,
            speedDrive: 0.72
          };
          bc.postMessage({ type: 'state', state: mergedState });
          bc.postMessage({ type: 'frame', dsp: { ...baseDsp, ...ds } });
          bc.close();
        }, { statePatch: sp, dspPatch: dp });
      };

      await sendFrame(statePatch, dspPatch);
      if (shaderChanged) {
        // Allow async KHR_parallel_shader_compile to link the newly selected shader before final pose/capture
        await sleep(2400);
        const refreshedState = Array.isArray(statePatch.activeTriggers) && statePatch.activeTriggers.length
          ? { ...statePatch, activeTriggers: statePatch.activeTriggers.map((t) => ({ ...t, startedAt: Date.now() })) }
          : statePatch;
        await sendFrame(refreshedState, dspPatch);
      }
      await stage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await sleep(waitMs);
      return stage.screenshot({ animations: 'disabled', timeout: 60000 });
    };

    const composeContactSheet = async (cards, cols, width, height, title, subtitle, outFilename) => {
      const sheet = await ctx.newPage();
      await sheet.setViewportSize({ width, height });
      await sheet.setContent(`
        <body style="margin:0;padding:18px;background:#111216;color:#f1f2f5;font-family:Inter,Segoe UI,sans-serif;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h2 style="margin:0;font-size:17px;">${title}</h2>
            <span style="font-size:12px;color:#adb1bc;">${subtitle}</span>
          </div>
          <div id="grid" style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:12px;"></div>
        </body>
      `);
      await sheet.evaluate(async (items) => {
        const g = document.getElementById('grid');
        for (const it of items) {
          const card = document.createElement('div');
          card.style.cssText = 'background:#1a1b22;border:1px solid rgba(255,255,255,0.12);border-radius:8px;overflow:hidden;';
          const lbl = document.createElement('div');
          lbl.style.cssText = 'padding:6px 10px;font-size:12px;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;';
          lbl.innerHTML = `<span>${it.label}</span><span style="color:#9ea4b2;font-weight:400;">${it.meta || ''}</span>`;
          const img = document.createElement('img');
          img.style.cssText = 'display:block;width:100%;height:auto;';
          img.src = `data:image/png;base64,${it.b64}`;
          await new Promise((r) => { img.onload = r; });
          card.appendChild(lbl);
          card.appendChild(img);
          g.appendChild(card);
        }
      }, cards);
      const outPath = path.join(AUDIT_DIR, outFilename);
      await sheet.screenshot({ path: outPath, fullPage: true, animations: 'disabled' });
      await sheet.close();
      console.log(`Captured contact sheet -> ${outPath}`);
    };

    // Sheet 1: v252_css_visual_engine_moods.png (6-panel 3x2 across all 6 moods)
    const moodCases = [
      { mood: 'zen', shaderId: 'zen_01', effect: 'sumie_brush', subtext: 'ZEN GARDEN', label: 'Mood 1: Zen', meta: 'zen_01 · sumie_brush · CSS mist + halo' },
      { mood: 'cyberpunk', shaderId: 'cyberpunk_01', effect: 'glitch_rgb', subtext: 'NEO-TOKYO', label: 'Mood 2: Cyberpunk', meta: 'cyberpunk_01 · glitch_rgb · CSS scanners + conic' },
      { mood: 'action', shaderId: 'action_02', effect: 'beat_stomp_3d', subtext: 'MAX IMPACT', label: 'Mood 3: Action', meta: 'action_02 · beat_stomp_3d · CSS kinetic beam' },
      { mood: 'euphoric', shaderId: 'euphoric_01', effect: 'secret_sky_float', subtext: 'SECRET SKY', label: 'Mood 4: Euphoric', meta: 'euphoric_01 · secret_sky_float · CSS prism wash' },
      { mood: 'dark', shaderId: 'dark_02', effect: 'chromatic_pulse', subtext: 'VOID PULSE', label: 'Mood 5: Dark', meta: 'dark_02 · chromatic_pulse · CSS obsidian vignette' },
      { mood: 'retro', shaderId: 'retro_01', effect: 'neon_glow', subtext: 'CITY POP 84', label: 'Mood 6: Retro', meta: 'retro_01 · neon_glow · CSS louver + warm bloom' }
    ];
    const moodCards = [];
    for (const mc of moodCases) {
      const buf = await driveStageAndCapture(
        {
          mood: mc.mood,
          shaderId: mc.shaderId,
          paletteId: 'auto',
          postFxMode: 'bloom',
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: mc.subtext, effect: mc.effect, enabled: true }
        },
        { time: 2.1, songSection: 'chorus', suggestedMood: mc.mood },
        200
      );
      moodCards.push({ label: mc.label, meta: mc.meta, b64: buf.toString('base64') });
    }
    await composeContactSheet(
      moodCards,
      3,
      2160,
      920,
      'KAGURA VJ v2.5.2 — CSS Visual Engine + WebGL2 6-Mood Stage Showcase',
      `${glInfo.renderer} · stage.html · cssEngineMode="auto"`,
      'v252_css_visual_engine_moods.png'
    );

    // Sheet 2: v252_overlay_hype_drop_upgrades.png (Text, Logo, Hype pads, and Drop upgrades)
    const nowTs = Date.now();
    const upgradeCases = [
      {
        label: '1. Text Aura Upgrade (Neon)',
        meta: 'DJ KAGURA · neon_glow · Pure Brand',
        state: {
          mood: 'cyberpunk', shaderId: 'cyberpunk_04', postFxMode: 'bloom',
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'neon_glow', enabled: true }
        },
        dsp: { songSection: 'chorus', beatPulse: 0.9 }
      },
      {
        label: '2. Logo Aura Upgrade (Zen/Euphoric)',
        meta: 'Logo Mode · secret_sky_float · 0 EQ bars',
        state: {
          mood: 'euphoric', shaderId: 'euphoric_02', postFxMode: 'bloom',
          overlay: { displayMode: 'logo', logoDataUrl: SAMPLE_LOGO_DATA_URL, logoScale: 1.25, effect: 'secret_sky_float', enabled: true }
        },
        dsp: { songSection: 'chorus', beatPulse: 0.85 }
      },
      {
        label: '3. Hype: Katana Slash (D)',
        meta: 'action_04 · katana_slash + CSS steel sweep',
        state: {
          mood: 'action', shaderId: 'action_04', postFxMode: 'bloom',
          activeTriggers: [{ id: 'katana_slash', startedAt: nowTs }],
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'beat_stomp_3d', enabled: true }
        },
        dsp: { songSection: 'drop', dropImpulse: 0.7, beatPulse: 0.95 }
      },
      {
        label: '4. Hype: Laser Fan Drop (K)',
        meta: 'cyberpunk_05 · laser_fan_drop + dual truss',
        state: {
          mood: 'cyberpunk', shaderId: 'cyberpunk_05', postFxMode: 'drop_laser',
          activeTriggers: [{ id: 'laser_fan_drop', startedAt: nowTs }],
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'drop_laser_cage', enabled: true }
        },
        dsp: { songSection: 'drop', dropImpulse: 0.9, beatPulse: 1.0 }
      },
      {
        label: '5. Hype: Shockwave Drop (L)',
        meta: 'dark_03 · shockwave_drop + CSS ring scale',
        state: {
          mood: 'dark', shaderId: 'dark_03', postFxMode: 'drop_prism',
          activeTriggers: [{ id: 'shockwave_drop', startedAt: nowTs }],
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'drop_sonic_boom', enabled: true }
        },
        dsp: { songSection: 'drop', dropImpulse: 0.95, beatPulse: 1.0 }
      },
      {
        label: '6. Hype: Sakura Burst (S)',
        meta: 'zen_03 · sakura_burst + CSS corner bloom',
        state: {
          mood: 'zen', shaderId: 'zen_03', postFxMode: 'bloom',
          activeTriggers: [{ id: 'sakura_burst', startedAt: nowTs }],
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'sakura_drift', enabled: true }
        },
        dsp: { songSection: 'chorus', beatPulse: 0.8 }
      },
      {
        label: '7. Drop: Supernova + Text',
        meta: 'drop_supernova · drop_warp · 0 extra glyphs',
        state: {
          mood: 'action', shaderId: 'action_06', postFxMode: 'drop_warp',
          activeTriggers: [{ id: 'laser_fan_drop', startedAt: nowTs }],
          overlay: { displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', effect: 'drop_supernova', enabled: true }
        },
        dsp: { songSection: 'drop', dropImpulse: 1.0, beatPulse: 1.0 }
      },
      {
        label: '8. Drop: Prism Cannon + Logo',
        meta: 'drop_prism_cannon · drop_prism · Pure Logo',
        state: {
          mood: 'euphoric', shaderId: 'euphoric_05', postFxMode: 'drop_prism',
          activeTriggers: [{ id: 'shockwave_drop', startedAt: nowTs }],
          overlay: { displayMode: 'logo', logoDataUrl: SAMPLE_LOGO_DATA_URL, logoScale: 1.25, effect: 'drop_prism_cannon', enabled: true }
        },
        dsp: { songSection: 'drop', dropImpulse: 1.0, beatPulse: 1.0 }
      }
    ];
    const upgradeCards = [];
    for (const uc of upgradeCases) {
      const buf = await driveStageAndCapture(uc.state, uc.dsp, 200);
      upgradeCards.push({ label: uc.label, meta: uc.meta, b64: buf.toString('base64') });
    }
    await composeContactSheet(
      upgradeCards,
      4,
      2400,
      860,
      'KAGURA VJ v2.5.2 — Text, Logo, Hype & Drop CSS+WebGL2 Upgrades (Pure User Brand · 0 EQ Bars · 0 Extra Text)',
      'stage.html Live Composite',
      'v252_overlay_hype_drop_upgrades.png'
    );

    // Sheet 3: v252_cyberpunk_03_highway_gt.png (t=0.4s, t=1.2s, t=2.4s, drop)
    const cybPhases = [
      { label: 't = 0.4s (Cruise Lane Center)', meta: 'beatPulse=0.20 · clean Post-FX', dsp: { time: 0.4, beatPhase: 0.10, beatPulse: 0.20, kick: 0.20, bass: 0.35, dropImpulse: 0.0, songSection: 'verse' } },
      { label: 't = 1.2s (Kick Thrust + Weave)', meta: 'beatPulse=0.88 · exhaust flare', dsp: { time: 1.2, beatPhase: 0.35, beatPulse: 0.88, kick: 0.90, bass: 0.85, dropImpulse: 0.0, songSection: 'chorus' } },
      { label: 't = 2.4s (Vanishing-Point Chase)', meta: 'beatPulse=0.50 · tailRefl anchor', dsp: { time: 2.4, beatPhase: 0.65, beatPulse: 0.50, kick: 0.52, bass: 0.60, dropImpulse: 0.0, songSection: 'chorus' } },
      { label: 'DROP (Hyperboost + Shockwave)', meta: 'dropImpulse=1.0 · beatPulse=1.0', dsp: { time: 3.1, beatPhase: 0.05, beatPulse: 1.0, kick: 1.0, bass: 1.0, dropImpulse: 1.0, songSection: 'drop' } }
    ];
    const cybCards = [];
    for (const cp of cybPhases) {
      const buf = await driveStageAndCapture(
        {
          mood: 'cyberpunk',
          shaderId: 'cyberpunk_03',
          paletteId: 'auto',
          postFxMode: 'clean',
          cssEngineMode: 'off',
          intensity: 1.1,
          bgBounce: 0.65,
          overlay: { enabled: false }
        },
        cp.dsp,
        220
      );
      cybCards.push({ label: `cyberpunk_03 (Cyber Highway GT) · ${cp.label}`, meta: cp.meta, b64: buf.toString('base64') });
    }
    await composeContactSheet(
      cybCards,
      2,
      1920,
      1180,
      'KAGURA VJ v2.5.2 — cyberpunk_03 (Cyber Highway GT) Multi-Phase Visual Verification',
      `${glInfo.renderer} · Straight-Ahead Chase-Cam & Tail-Light Reflection Anchor`,
      'v252_cyberpunk_03_highway_gt.png'
    );
  }

  check('Zero runtime/console/shader errors during CSS Visual Engine benchmark', errors.length === 0, errors.slice(0, 5).join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, glRenderer: glInfo.renderer }, null, 2));
  process.exitCode = failed.length ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (localServer) localServer.close();
}

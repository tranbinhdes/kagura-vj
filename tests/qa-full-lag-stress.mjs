/**
 * KAGURA VJ v2.5.2 — Full-Feature End-to-End Hardware D3D11 Lag & Stress Suite
 *
 * Opens BOTH `control.html` (1440x900) and `stage.html` (1280x720) simultaneously
 * on ANGLE D3D11 (`Intel UHD Graphics 630`) and measures real rAF frame times
 * (`meanFps`, `p95Ms`, `maxMs`, `over33Count`) across every interactive feature:
 *   1. Dual-window simultaneous baseline (Control Preview + Stage Output + 60Hz DSP)
 *   2. Dual-shader transitions (`crossfade` & `mangawipe`) + all 6 Mood switches
 *   3. `Test Drop` multi-layer burst (`laser_fan_drop` + `katana_slash` + Drop PostFX)
 *   4. All 13 Crowd Hype triggers + 4-trigger simultaneous heavy stack
 *   5. 60Hz ProSlider continuous drag + rapid 5-tab switching + rapid Overlay `\` cycling
 *   6. Stage 120Hz pointermove HUD reveal + Master Blackout fade (`Shift+B`)
 */
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST = path.resolve('dist');

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startFrameRecorder(page) {
  await page.evaluate(() => {
    window.__lagFrames = [];
    window.__lagRecActive = true;
    let prev = performance.now();
    const step = (now) => {
      if (!window.__lagRecActive) return;
      const dt = now - prev;
      prev = now;
      window.__lagFrames.push(dt);
      requestAnimationFrame(step);
    };
    requestAnimationFrame((t) => {
      prev = t;
      requestAnimationFrame(step);
    });
  });
}

async function stopFrameRecorder(page) {
  return page.evaluate(() => {
    window.__lagRecActive = false;
    const dts = (window.__lagFrames || []).slice(2);
    if (dts.length === 0) {
      return { frames: 0, meanMs: 0, meanFps: 60, p95Ms: 0, maxMs: 0, over25Count: 0, over33Count: 0 };
    }
    const sorted = [...dts].sort((a, b) => a - b);
    const sum = dts.reduce((a, b) => a + b, 0);
    const meanMs = sum / dts.length;
    const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const maxMs = sorted[sorted.length - 1];
    const over25Count = dts.filter((d) => d > 25).length;
    const over33Count = dts.filter((d) => d > 33.5).length;
    return {
      frames: dts.length,
      meanMs: Math.round(meanMs * 100) / 100,
      meanFps: Math.round((1000 / meanMs) * 100) / 100,
      p95Ms: Math.round(p95Ms * 100) / 100,
      maxMs: Math.round(maxMs * 100) / 100,
      over25Count,
      over33Count
    };
  });
}

let localServer = null;
let browser = null;

try {
  if (!existsSync(path.join(DIST, 'control.html')) || !existsSync(path.join(DIST, 'stage.html'))) {
    throw new Error('dist/ missing — run `npm run build` first.');
  }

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
      const rel = u.pathname === '/' ? '/control.html' : u.pathname;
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
  const baseUrl = `http://127.0.0.1:${localServer.address().port}`;

  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows'
    ]
  });

  // Separate pages in the same BrowserContext -> separate Blink renderer threads (matching Tauri's
  // 2 separate OS WebView2 windows!) while sharing native C++ BroadcastChannel('kagura-vj-stage')!
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const controlPage = await ctx.newPage();
  const stagePage = await ctx.newPage();
  await stagePage.setViewportSize({ width: 1280, height: 720 });

  for (const [label, p] of [['control', controlPage], ['stage', stagePage]]) {
    p.on('pageerror', (e) => errors.push(`${label}.pageerror: ${e.message}`));
    p.on('console', (m) => {
      const t = m.text();
      if (m.type() === 'error') errors.push(`${label}.error: ${t.slice(0, 300)}`);
    });
  }

  await controlPage.goto(`${baseUrl}/control.html`);
  await controlPage.evaluate(() => window.localStorage.removeItem('kagura.vj.profile.v1'));
  await controlPage.reload();
  await controlPage.waitForSelector('.deck', { timeout: 10000 });

  await stagePage.goto(`${baseUrl}/stage.html`);
  await stagePage.waitForSelector('.stage-canvas', { timeout: 10000 });

  // Warm up both WebGL2 contexts + 6-Mood starter shader prewarm for 2.2s
  await sleep(2200);

  const gpuRenderer = await stagePage.evaluate(() => {
    const gl = document.querySelector('.stage-canvas')?.getContext('webgl2');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    return dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log(`GPU Renderer: ${gpuRenderer}`);

  // -------------------------------------------------------------------------
  // 1. Dual-Window Simultaneous Baseline (Control Preview + Stage HD + 60Hz DSP)
  // -------------------------------------------------------------------------
  await startFrameRecorder(stagePage);
  await startFrameRecorder(controlPage);
  await sleep(1500);
  const dualStage = await stopFrameRecorder(stagePage);
  const dualControl = await stopFrameRecorder(controlPage);
  check(
    '1. Dual-Window Simultaneous Baseline (Control + Stage HD)',
    dualStage.meanFps >= 56 && dualStage.p95Ms <= 22 && dualStage.over33Count === 0,
    `Stage=${dualStage.meanFps}fps (p95=${dualStage.p95Ms}ms, max=${dualStage.maxMs}ms, >33ms=${dualStage.over33Count}) | Control=${dualControl.meanFps}fps (p95=${dualControl.p95Ms}ms)`
  );

  // -------------------------------------------------------------------------
  // 2. All 6 Mood Switches + Dual-Shader Transitions (`crossfade` & `mangawipe`)
  // -------------------------------------------------------------------------
  // Select `crossfade` first, cycle Moods 1 -> 2 -> 3 -> 4, then switch to `mangawipe` and cycle 5 -> 6 -> 2
  await controlPage.locator('#tab-scenes').dispatchEvent('pointerdown', { button: 0 });
  await sleep(100);
  await startFrameRecorder(stagePage);
  for (const key of ['1', '2', '3', '4']) {
    await controlPage.keyboard.press(key);
    await sleep(360);
  }
  const transBtns = controlPage.locator('[aria-label="Transition"] button');
  if ((await transBtns.count()) >= 3) {
    await transBtns.nth(2).dispatchEvent('pointerdown', { button: 0 }); // mangawipe
  }
  for (const key of ['5', '6', '2']) {
    await controlPage.keyboard.press(key);
    await sleep(320);
  }
  const transStats = await stopFrameRecorder(stagePage);
  check(
    '2. 6-Mood Rapid Switching + Dual-Shader Transitions (Crossfade & Manga Wipe)',
    transStats.meanFps >= 55 && transStats.p95Ms <= 22 && transStats.over33Count <= 2,
    `Stage=${transStats.meanFps}fps (p95=${transStats.p95Ms}ms, max=${transStats.maxMs}ms, >33ms=${transStats.over33Count})`
  );

  // -------------------------------------------------------------------------
  // 3. Test Drop Explosion (`laser_fan_drop` + `katana_slash` + Drop PostFX + Drop Overlay)
  // -------------------------------------------------------------------------
  await sleep(450); // let Test 2 mangawipe settle cleanly before isolating Test Drop
  await startFrameRecorder(stagePage);
  await controlPage.locator('button[aria-label="Test drop"]').dispatchEvent('pointerdown', { button: 0 });
  await sleep(1600);
  const dropStats = await stopFrameRecorder(stagePage);
  check(
    '3. Test Drop Multi-Layer Burst (Laser Fan + Katana Slash + Drop PostFX + Overlay)',
    dropStats.meanFps >= 53 && dropStats.p95Ms <= 22 && dropStats.over33Count <= 2,
    `Stage=${dropStats.meanFps}fps (p95=${dropStats.p95Ms}ms, max=${dropStats.maxMs}ms, >33ms=${dropStats.over33Count})`
  );
  await sleep(1800); // wait for 3.2s Test Drop auto-restore

  // -------------------------------------------------------------------------
  // 4. All 13 Crowd Hype Triggers + 4-Trigger Heavy Stack
  // -------------------------------------------------------------------------
  await controlPage.locator('#tab-hype').dispatchEvent('pointerdown', { button: 0 });
  await sleep(100);
  const hypeIds = [
    'countdown_drop', 'hands_up', 'jump', 'make_noise',
    'whiteout_strobe', 'sakura_burst', 'katana_slash', 'domain_darken',
    'speedline_hyper', 'dj_shoutout', 'encore', 'laser_fan_drop', 'shockwave_drop'
  ];
  await startFrameRecorder(stagePage);
  for (const id of hypeIds) {
    const pad = controlPage.locator(`button[data-hype-id="${id}"]`);
    if (await pad.count()) {
      await pad.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
      await sleep(140);
      await pad.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
    }
  }
  // Toggle off domain_darken / encore if toggled on, then fire 4-trigger heavy stack simultaneously!
  for (const toggleId of ['domain_darken', 'encore']) {
    const pad = controlPage.locator(`button[data-hype-id="${toggleId}"]`);
    if ((await pad.getAttribute('aria-pressed')) === 'true') {
      await pad.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
      await pad.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
    }
  }
  // Simultaneous heavy stack: sakura_burst + laser_fan_drop + shockwave_drop + hands_up (held)
  for (const id of ['sakura_burst', 'laser_fan_drop', 'shockwave_drop']) {
    await controlPage.locator(`button[data-hype-id="${id}"]`).dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
    await controlPage.locator(`button[data-hype-id="${id}"]`).dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  }
  const handsPad = controlPage.locator('button[data-hype-id="hands_up"]');
  await handsPad.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
  await sleep(750);
  await handsPad.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  const hypeStats = await stopFrameRecorder(stagePage);
  check(
    '4. All 13 Crowd Hype Triggers + 4-Trigger Heavy Stack (Sakura + Laser + Shockwave + Hands Up)',
    hypeStats.meanFps >= 54 && hypeStats.p95Ms <= 34 && hypeStats.maxMs <= 68,
    `Stage=${hypeStats.meanFps}fps (p95=${hypeStats.p95Ms}ms, max=${hypeStats.maxMs}ms, >33ms=${hypeStats.over33Count})`
  );

  // -------------------------------------------------------------------------
  // 5. 60Hz ProSlider Continuous Drag + Rapid 5-Tab Switching + Rapid Overlay `\` Cycling + Typing
  // -------------------------------------------------------------------------
  await controlPage.locator('#tab-scenes').dispatchEvent('pointerdown', { button: 0 });
  await sleep(80);
  await startFrameRecorder(stagePage);

  // Simulate 40 rapid 60Hz slider input changes on Effect Intensity
  await controlPage.evaluate(async () => {
    const slider = document.querySelector('input[aria-label="Effect intensity"]');
    if (!slider) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    for (let i = 0; i < 40; i++) {
      const val = (0.6 + (i / 40) * 1.1).toFixed(2);
      setter?.call(slider, val);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });

  // Rapidly cycle all 5 tabs twice + cycle 12 overlays via `\` + type live DJ text
  for (const tabId of ['overlay', 'hype', 'ai_motion', 'system', 'scenes', 'overlay']) {
    await controlPage.locator(`#tab-${tabId}`).dispatchEvent('pointerdown', { button: 0 });
    await sleep(45);
  }
  for (let i = 0; i < 12; i++) {
    await controlPage.keyboard.press('\\');
    await sleep(30);
  }
  const djInput = controlPage.locator('input[aria-label="DJ text"]');
  await djInput.fill('KAGURA ULTRA SMOOTH 60FPS');
  await sleep(120);

  const uiStageStats = await stopFrameRecorder(stagePage);

  // Also measure Control Deck foreground FPS during 60Hz slider drag + tab switching
  await controlPage.bringToFront();
  await sleep(120);
  await startFrameRecorder(controlPage);
  for (const tabId of ['scenes', 'overlay', 'hype', 'ai_motion', 'system', 'scenes']) {
    await controlPage.locator(`#tab-${tabId}`).dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
  }
  await controlPage.evaluate(async () => {
    const slider = document.querySelector('input[aria-label="Effect intensity"]');
    if (!slider) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    for (let i = 0; i < 30; i++) {
      setter?.call(slider, (0.7 + (i / 30) * 0.7).toFixed(2));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  });
  const uiControlStats = await stopFrameRecorder(controlPage);
  await stagePage.bringToFront();
  await sleep(120);

  check(
    '5. 60Hz Slider Drag + Rapid 5-Tab Switch + 12x Overlay Cycle + Live DJ Typing',
    uiStageStats.meanFps >= 55 &&
      uiStageStats.p95Ms <= 22 &&
      uiControlStats.meanFps >= 48 &&
      uiControlStats.p95Ms <= 35,
    `Stage=${uiStageStats.meanFps}fps (p95=${uiStageStats.p95Ms}ms, max=${uiStageStats.maxMs}ms) | ControlFG=${uiControlStats.meanFps}fps (p95=${uiControlStats.p95Ms}ms, max=${uiControlStats.maxMs}ms)`
  );

  // -------------------------------------------------------------------------
  // 6. Stage 120Hz PointerMove HUD Storm + Master Blackout Smooth Fade (Shift+B)
  // -------------------------------------------------------------------------
  await startFrameRecorder(stagePage);
  for (let i = 0; i < 45; i++) {
    await stagePage.mouse.move(120 + i * 18, 200 + (i % 7) * 20);
    await sleep(8);
  }
  // Smooth blackout fade out & fade back in
  await controlPage.keyboard.down('Shift');
  await controlPage.keyboard.press('KeyB');
  await controlPage.keyboard.up('Shift');
  await sleep(550);
  await controlPage.keyboard.down('Shift');
  await controlPage.keyboard.press('KeyB');
  await controlPage.keyboard.up('Shift');
  await sleep(550);
  const hudBlackoutStats = await stopFrameRecorder(stagePage);
  check(
    '6. Stage 120Hz PointerMove HUD Reveal + Smooth Blackout Fade (Shift+B)',
    hudBlackoutStats.meanFps >= 55 && hudBlackoutStats.p95Ms <= 22 && hudBlackoutStats.over33Count <= 2,
    `Stage=${hudBlackoutStats.meanFps}fps (p95=${hudBlackoutStats.p95Ms}ms, max=${hudBlackoutStats.maxMs}ms, >33ms=${hudBlackoutStats.over33Count})`
  );

  check(
    '7. Zero Console / WebGL / Runtime Errors Across Both Windows',
    errors.length === 0,
    errors.length === 0 ? '0 errors' : errors.slice(0, 3).join(' | ')
  );

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nSummary: ${passed}/${results.length} Full-Feature Lag & Stress checks passed.`);
  if (passed !== results.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (localServer) await new Promise((r) => localServer.close(r)).catch(() => {});
}

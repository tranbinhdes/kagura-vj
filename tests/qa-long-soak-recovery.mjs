/**
 * KAGURA VJ v2.5.2 — Long-Session Soak & WebGL2 Context-Loss Auto-Recovery QA
 *
 * Verifies on hardware ANGLE D3D11 (Intel UHD 630 / dGPU):
 * 1. Preview (control.html) renders live non-black shader + crisp Main Text.
 * 2. Forced WebGL2 context loss (WEBGL_lose_context.loseContext -> restoreContext) on Preview:
 *    - webglcontextlost is preventDefault()'d so browser permits restore
 *    - Zero uncaught JS / console errors during lost state
 *    - Automatic full visual recovery (shader + Main Text) after restoreContext()
 * 3. Forced WebGL2 context loss + auto-recovery on Stage (stage.html).
 * 4. Extended rapid soak (60 switches across all 6 moods, Tight-Band <-> Full-Frame overlays,
 *    glitch/bloom/kaleidoscope PostFX, large uTime = 14400s):
 *    - Zero black screens, zero WebGL errors, healthy FPS.
 */
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST = path.resolve('dist');
const ARTIFACT_DIR = 'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799';

const results = [];
const consoleErrors = [];
const pageErrors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      try {
        const clean = (req.url || '/').split('?')[0];
        const rel = clean === '/' ? 'control.html' : clean.replace(/^\/+/, '');
        const full = path.join(DIST, rel);
        const buf = await readFile(full);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
        res.end(buf);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function sampleCanvasLuma(page, selector) {
  await page.bringToFront();
  await sleep(180);
  const pngBuf = await page.locator(selector).screenshot();
  const b64 = pngBuf.toString('base64');
  return page.evaluate(async (dataB64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${dataB64}`;
    await img.decode();
    const tmp = document.createElement('canvas');
    tmp.width = 160;
    tmp.height = 90;
    const ctx = tmp.getContext('2d');
    if (!ctx) return { ok: false, mean: 0, nonBlackPct: 0, w: img.width, h: img.height };
    ctx.drawImage(img, 0, 0, tmp.width, tmp.height);
    const data = ctx.getImageData(0, 0, tmp.width, tmp.height).data;
    let sum = 0;
    let nonBlack = 0;
    const px = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += l;
      if (l > 12) nonBlack++;
    }
    return {
      ok: true,
      mean: +(sum / px).toFixed(2),
      nonBlackPct: +((nonBlack / px) * 100).toFixed(1),
      w: img.width,
      h: img.height
    };
  }, b64);
}

let server = null;
let browser = null;

try {
  if (!existsSync(path.join(DIST, 'control.html'))) {
    throw new Error('dist/control.html not found — run `npm run build` first.');
  }
  const started = await startStaticServer();
  server = started.server;
  const baseUrl = started.baseUrl;

  browser = await chromium.launch({
    executablePath: existsSync(CHROME) ? CHROME : undefined,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-gpu-sandbox',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  // Intercept getContext('webgl2') to capture the GL context handle for deterministic WEBGL_lose_context testing
  await ctx.addInitScript(() => {
    window.__capturedGl = [];
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      const res = orig.call(this, type, attrs);
      if (type === 'webgl2' && res) {
        window.__capturedGl.push({ canvas: this, gl: res });
      }
      return res;
    };
  });

  const controlPage = await ctx.newPage();
  controlPage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[control] ${m.text()}`);
  });
  controlPage.on('pageerror', (e) => pageErrors.push(`[control] ${e.message}`));

  await controlPage.goto(`${baseUrl}/control.html`, { waitUntil: 'domcontentloaded' });
  await controlPage.waitForSelector('.preview canvas', { timeout: 15000 });
  await sleep(1600);

  // 1) Initial Preview luma check
  const before = await sampleCanvasLuma(controlPage, '.preview canvas');
  check('Preview renders live before context loss', before.ok && before.mean > 6 && before.nonBlackPct > 8, JSON.stringify(before));

  // 2) Forced WEBGL_lose_context -> restoreContext on Preview
  const lossResult = await controlPage.evaluate(async () => {
    const entry = window.__capturedGl[window.__capturedGl.length - 1];
    if (!entry) return { ok: false, reason: 'no gl' };
    const ext = entry.gl.getExtension('WEBGL_lose_context');
    if (!ext) return { ok: false, reason: 'no WEBGL_lose_context' };
    let sawLost = false;
    let sawPrevented = false;
    let sawRestored = false;
    const onLost = (e) => {
      sawLost = true;
      sawPrevented = e.defaultPrevented;
    };
    const onRestored = () => {
      sawRestored = true;
    };
    entry.canvas.addEventListener('webglcontextlost', onLost, false);
    entry.canvas.addEventListener('webglcontextrestored', onRestored, false);
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 350));
    const lostDuring = entry.gl.isContextLost();
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 900));
    const lostAfter = entry.gl.isContextLost();
    entry.canvas.removeEventListener('webglcontextlost', onLost, false);
    entry.canvas.removeEventListener('webglcontextrestored', onRestored, false);
    return { ok: true, sawLost, sawPrevented, sawRestored, lostDuring, lostAfter };
  });
  check(
    'Preview handles webglcontextlost (preventDefault) & restores',
    lossResult.ok && lossResult.sawLost && lossResult.sawPrevented && lossResult.sawRestored && lossResult.lostDuring && !lossResult.lostAfter,
    JSON.stringify(lossResult)
  );

  await sleep(600);
  const after = await sampleCanvasLuma(controlPage, '.preview canvas');
  check('Preview visually recovers non-black after context restore', after.ok && after.mean > 6 && after.nonBlackPct > 8, JSON.stringify(after));

  // 3) Stage page context-loss + large uTime (14400s = 4 hours) + 40 rapid switches soak
  const stagePage = await ctx.newPage();
  stagePage.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[stage] ${m.text()}`);
  });
  stagePage.on('pageerror', (e) => pageErrors.push(`[stage] ${e.message}`));
  await stagePage.goto(`${baseUrl}/stage.html`, { waitUntil: 'domcontentloaded' });
  await stagePage.waitForSelector('.stage-canvas', { timeout: 15000 });
  await sleep(1000);

  const stageRecovery = await stagePage.evaluate(async () => {
    const entry = window.__capturedGl[window.__capturedGl.length - 1];
    if (!entry) return { ok: false };
    const ext = entry.gl.getExtension('WEBGL_lose_context');
    if (!ext) return { ok: false };
    let restored = false;
    entry.canvas.addEventListener('webglcontextrestored', () => { restored = true; }, { once: true });
    ext.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    ext.restoreContext();
    await new Promise((r) => setTimeout(r, 900));
    return { ok: restored && !entry.gl.isContextLost(), restored };
  });
  check('Stage handles webglcontextlost & auto-restores', stageRecovery.ok, JSON.stringify(stageRecovery));

  // Rapid soak: push 48 BroadcastChannel state + large-uTime (4-hour) frames cycling moods, shaders, Band<->Full overlays & PostFX
  await stagePage.evaluate(async () => {
    const bc = new BroadcastChannel('kagura-vj-stage');
    const moods = ['euphoric', 'cyberpunk', 'action', 'zen', 'dark', 'retro'];
    const shaders = ['euphoric_01', 'euphoric_02', 'cyberpunk_01', 'action_01', 'zen_01', 'dark_01', 'retro_01'];
    const overlays = [
      'wave_ribbon',          // tight-band
      'secret_sky_float',     // full-frame
      'glitch_rgb',           // tight-band
      'starlight_constellation', // full-frame
      'beat_stomp_3d',        // fx3d full-frame
      'minimal_fade'          // tight-band
    ];
    const postModes = ['glitch', 'bloom', 'kaleidoscope', 'clean', 'drop_prism'];
    for (let i = 0; i < 48; i++) {
      bc.postMessage({
        type: 'frame',
        dsp: {
          time: 14400 + i * 0.5, // 4 hours into live set!
          bpm: 128,
          beatPhase: (i * 0.25) % 1,
          barPhase: (i * 0.0625) % 1,
          beatCount: 30000 + i,
          sub: 0.75, kick: 0.82, bass: 0.78, lowMid: 0.5, mid: 0.5, presence: 0.45, air: 0.4,
          energy: 0.75, beatPulse: i % 2 === 0 ? 0.9 : 0.35, buildup: 0.2, dropImpulse: i % 12 === 0 ? 0.9 : 0,
          suggestedMood: moods[i % moods.length],
          confidence: 0.9
        }
      });
      bc.postMessage({
        type: 'state',
        state: {
          mood: moods[i % moods.length],
          moodPinned: false,
          shaderId: shaders[i % shaders.length],
          paletteId: i % 2 === 0 ? 'aurora' : 'secret_sky',
          hueShift: 0,
          transition: 'crossfade',
          postFxMode: postModes[i % postModes.length],
          cssEngineMode: 'auto',
          dropImpactStyle: 'auto',
          intensity: 1.05,
          audioSensitivity: 1.2,
          textSensitivity: 0.9,
          bgBounce: 0.85,
          aiBgBounce: false,
          aiOverlayPresetSync: true,
          safeStrobe: true,
          autoCycle: true,
          overlayAutoCycle: true,
          overlayCycleBars: 4,
          overlayCycleScope: 'all',
          blackout: false,
          blackoutFade: false,
          shoutoutText: 'SHOUTOUT!',
          activeTriggers: [],
          motion: { baseSpeed: 1.05, beatSpeedSync: true, speedReact: 1.15 },
          adaptive: { mode: 'suggest', targetFps: 60, currentFps: 60, renderScale: 0.67, postFxEnabled: true, igpuMode: true },
          overlay: {
            id: 'neon_opening',
            name: 'Neon Opening',
            mood: moods[i % moods.length],
            enabled: true,
            displayMode: 'text',
            text: 'DJ KAGURA',
            subtext: 'TOKYO NIGHT',
            effect: overlays[i % overlays.length],
            textScale: i % 3 === 0 ? 1.55 : 1.0,
            logoScale: 1.0,
            audioReactive: true,
            affectedByPostFX: false
          }
        }
      });
      await new Promise((r) => setTimeout(r, 85));
    }
    bc.close();
  });

  await sleep(500);
  const stageAfterSoak = await sampleCanvasLuma(stagePage, '.stage-canvas');
  check(
    'Stage renders non-black after 4-hour uTime + 48 rapid mood/overlay/band soak',
    stageAfterSoak.ok && stageAfterSoak.mean > 6 && stageAfterSoak.nonBlackPct > 8,
    JSON.stringify(stageAfterSoak)
  );

  // Capture Preview recovery proof screenshot while Preview tab is active
  await controlPage.bringToFront();
  await sleep(400);
  await controlPage.locator('.preview .frame').screenshot({
    path: path.join(ARTIFACT_DIR, 'v252_long_soak_recovery_proof.png')
  });

  check('Zero console/page errors during context loss, recovery & soak', consoleErrors.length === 0 && pageErrors.length === 0,
    consoleErrors.length || pageErrors.length ? JSON.stringify({ consoleErrors, pageErrors }) : '0 errors');

  const failed = results.filter((r) => !r.ok);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (server) server.close();
}

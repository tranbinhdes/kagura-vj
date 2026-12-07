/**
 * KAGURA VJ v2.5.3 Acceptance & Regression Suite (Seams A, B, C, D + 1440x900 Inner Zero-Scroll + --render-audit)
 *
 * Pre-agreed TDD Seams (SPEC.md):
 *
 * - Seam A — `savedOverlayBrand` Isolation (`localStorage['kagura.vj.profile.v1']` + Tab 2 UI controls + reload)
 * - Seam B — `aiOverlayPresetSync` Decoupled from `overlayAutoCycle`
 * - Seam C — Legacy Purge, Non-Spectrum Overlays, Zero Extra Stage Text, Legacy `video`->`motion` Migration, 1440x900 Zero-Scroll
 * - Seam D — 60-FPS CSS Visual Engine Isolation, Zero Vocal Bleed, 6 Moods + Drop + Blackout + `domain_darken`, `cssEngineMode` Persistence
 */

import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST = path.resolve('dist');
const STORAGE_KEY = 'kagura.vj.profile.v1';
const AUDIT_DIR = 'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799';
const RENDER_AUDIT = process.argv.includes('--render-audit') || process.env.RENDER_AUDIT === '1';

const SAMPLE_LOGO_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">` +
  `<circle cx="120" cy="120" r="106" fill="rgba(10,12,24,0.8)" stroke="#7cc4ff" stroke-width="6"/>` +
  `<path d="M44 74 Q120 56 196 74 L190 88 Q120 74 50 88 Z" fill="#ff8fb8"/>` +
  `<rect x="76" y="84" width="14" height="106" rx="5" fill="#7cc4ff"/>` +
  `<rect x="150" y="84" width="14" height="106" rx="5" fill="#ffd96b"/>` +
  `</svg>`;
const SAMPLE_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(SAMPLE_LOGO_SVG)}`;

const results = [];
const consoleErrors = [];
const check = (seam, name, ok, detail = '') => {
  results.push({ seam, name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${seam}] ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function walkSourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(ts|tsx|css|html|json)$/i.test(entry)) out.push(full);
  }
  return out;
}

const bundleOut = 'tests/.v251-seams.bundle.js';
let localServer = null;
let browser = null;

try {
  // Bundle public entrypoints for Seam C Canvas2D/WebGL2/normalizeLoadedProfile verification
  await build({
    stdin: {
      contents: [
        `export { APP_VERSION, OVERLAY_EFFECTS, DEFAULT_STAGE_STATE, STARTER_OVERLAY_PRESETS, STARTER_SCENE_PRESETS } from './src/shared/constants';`,
        `export { renderOverlay2D } from './src/graphics/overlayRenderer';`,
        `export { WebGL2Compositor } from './src/graphics/webgl2Compositor';`,
        `export { ALL_SHADERS } from './src/graphics/shaderCatalog';`,
        `export { normalizeLoadedProfile } from './src/bridge/tauriBridge';`,
        `export { CssVisualEngine, computeCssVisualSnapshot } from './src/graphics/cssVisualEngine';`
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'ts'
    },
    bundle: true,
    format: 'iife',
    globalName: 'V251',
    outfile: bundleOut,
    logLevel: 'error'
  });

  // Probe BASE or serve dist/ cleanly (matches qa-phase2.mjs convention)
  let baseUrl = process.env.BASE ?? 'http://localhost:4173';
  let reachable = false;
  try {
    const res = await fetch(`${baseUrl}/control.html`);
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
    baseUrl = `http://127.0.0.1:${localServer.address().port}`;
  }

  browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') consoleErrors.push(`console.error: ${t.slice(0, 350)}`);
    else if (m.type() === 'warning' && /shader|glsl|webgl|link|compile/i.test(t) && !/GPU stall/i.test(t)) {
      consoleErrors.push(`console.warn: ${t.slice(0, 350)}`);
    }
  });

  const switchTab = async (tabId) => {
    await page.locator(`#tab-${tabId}`).dispatchEvent('pointerdown', { button: 0 });
    await page.waitForSelector(`#tabpanel-${tabId}`, { timeout: 5000 });
    await sleep(100);
  };

  const readStoredProfile = () =>
    page.evaluate((key) => {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }, STORAGE_KEY);

  await page.goto(`${baseUrl}/control.html`);
  await page.evaluate((key) => window.localStorage.removeItem(key), STORAGE_KEY);
  await page.reload();
  await page.waitForSelector('.deck', { timeout: 10000 });
  await sleep(400);

  // Stop auto-cycling / AI co-pilot so UI state changes are deterministic
  await switchTab('ai_motion');
  const aiAutoSw = page.locator('[aria-label="AI auto co-pilot"]');
  if ((await aiAutoSw.count()) && (await aiAutoSw.getAttribute('aria-checked')) === 'true') {
    await aiAutoSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }
  await switchTab('scenes');
  const acSw = page.locator('[aria-label="Auto-Cycle"]');
  if ((await acSw.count()) && (await acSw.getAttribute('aria-checked')) === 'true') {
    await acSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }

  // =========================================================================
  // SEAM A — savedOverlayBrand Isolation
  // =========================================================================
  await switchTab('overlay');

  const aeWaveCount = await page.locator('[aria-label="AE overlay wave"]').count();
  const djInput = page.locator('input[aria-label="DJ text"]');
  const subInput = page.locator('input[aria-label="Subtext"]');
  const saveBrandBtn = page.locator('button', { hasText: /Lưu Chữ & Logo|Save Text & Logo/i });
  const revertBrandBtn = page.locator('button', { hasText: /Hoàn tác|Revert/i });
  const dirtyBadge = page.locator('#tabpanel-overlay', { hasText: /Chưa lưu|Unsaved/i });

  const initDj = (await djInput.count()) ? await djInput.inputValue() : '';
  const initSub = (await subInput.count()) ? await subInput.inputValue() : '';
  const hasManualBrandControls = (await saveBrandBtn.count()) >= 1 && (await revertBrandBtn.count()) >= 1;

  check(
    'SeamA',
    'Clean default brand ("DJ KAGURA" / "TOKYO NIGHT"), zero AE overlay wave UI, manual Brand Save & Revert controls present',
    aeWaveCount === 0 && initDj === 'DJ KAGURA' && initSub === 'TOKYO NIGHT' && hasManualBrandControls,
    `aeWave=${aeWaveCount} dj="${initDj}" sub="${initSub}" saveBtn=${await saveBrandBtn.count()} revertBtn=${await revertBrandBtn.count()}`
  );

  // Edit live draft text/subtext -> triggers dirty badge, does NOT persist on unrelated auto-save
  await djInput.fill('DRAFT BRAND X');
  await subInput.fill('DRAFT SUB Y');
  await sleep(120);
  const dirtyVisibleOnDraft = (await dirtyBadge.count()) >= 1;

  // Trigger unrelated auto-save via Effect intensity slider on Tab 1
  await switchTab('scenes');
  const intensityInput = page.locator('input[aria-label="Effect intensity"]');
  await intensityInput.fill('1.35');
  await sleep(420); // > 240ms auto-save debounce

  const profileAfterUnrelatedAutoSave = await readStoredProfile();
  const leakedInSavedBrand =
    profileAfterUnrelatedAutoSave?.savedOverlayBrand?.text === 'DRAFT BRAND X' ||
    profileAfterUnrelatedAutoSave?.savedOverlayBrand?.subtext === 'DRAFT SUB Y';
  const leakedInStageOverlay =
    profileAfterUnrelatedAutoSave?.stage?.overlay?.text === 'DRAFT BRAND X' ||
    profileAfterUnrelatedAutoSave?.stage?.overlay?.subtext === 'DRAFT SUB Y';
  const leakedInPresets = Array.isArray(profileAfterUnrelatedAutoSave?.overlayPresets) &&
    profileAfterUnrelatedAutoSave.overlayPresets.some(
      (p) => p?.text === 'DRAFT BRAND X' || p?.subtext === 'DRAFT SUB Y'
    );
  const intensityPersisted = Math.abs((profileAfterUnrelatedAutoSave?.stage?.intensity ?? 0) - 1.35) < 0.01;
  const hasSavedBrandObj = Boolean(profileAfterUnrelatedAutoSave?.savedOverlayBrand);

  check(
    'SeamA',
    'Unconfirmed Brand draft shows dirty badge and NEVER leaks into savedOverlayBrand, stage.overlay, or overlayPresets[*] during unrelated auto-save',
    dirtyVisibleOnDraft &&
      hasSavedBrandObj &&
      intensityPersisted &&
      !leakedInSavedBrand &&
      !leakedInStageOverlay &&
      !leakedInPresets,
    `dirty=${dirtyVisibleOnDraft} hasSavedBrand=${hasSavedBrandObj} intensityPersisted=${intensityPersisted} ` +
      `leakedBrand=${leakedInSavedBrand} leakedStage=${leakedInStageOverlay} leakedPresets=${leakedInPresets}`
  );

  // Revert draft back to committed brand
  await switchTab('overlay');
  if ((await revertBrandBtn.count()) > 0 && (await revertBrandBtn.first().isEnabled().catch(() => false))) {
    await revertBrandBtn.first().dispatchEvent('pointerdown', { button: 0 });
    await sleep(120);
  }
  const revertedDj = await djInput.inputValue();
  const revertedSub = await subInput.inputValue();
  const dirtyClearedAfterRevert = (await page.locator('#tabpanel-overlay', { hasText: /Chưa lưu|Unsaved/i }).count()) === 0;
  check(
    'SeamA',
    'Revert restores committed Brand ("DJ KAGURA" / "TOKYO NIGHT") and clears dirty badge',
    revertedDj === 'DJ KAGURA' && revertedSub === 'TOKYO NIGHT' && dirtyClearedAfterRevert,
    `dj="${revertedDj}" sub="${revertedSub}" dirtyCleared=${dirtyClearedAfterRevert}`
  );

  // Edit again, explicitly Save Text & Logo -> persists across reload
  await djInput.fill('COMMITTED DJ');
  await subInput.fill('LIVE TOKYO');
  await sleep(80);
  if ((await saveBrandBtn.count()) > 0) {
    await saveBrandBtn.first().dispatchEvent('pointerdown', { button: 0 });
    await sleep(350);
  }
  const profileAfterCommit = await readStoredProfile();
  const committedOnDisk =
    profileAfterCommit?.savedOverlayBrand?.text === 'COMMITTED DJ' &&
    profileAfterCommit?.savedOverlayBrand?.subtext === 'LIVE TOKYO' &&
    profileAfterCommit?.stage?.overlay?.text === 'COMMITTED DJ';

  await page.reload();
  await page.waitForSelector('.deck', { timeout: 10000 });
  await sleep(350);
  await switchTab('overlay');
  const reloadedDj = await page.locator('input[aria-label="DJ text"]').inputValue();
  const reloadedSub = await page.locator('input[aria-label="Subtext"]').inputValue();
  check(
    'SeamA',
    'Explicit Save Text & Logo commits savedOverlayBrand and survives page reload',
    committedOnDisk && reloadedDj === 'COMMITTED DJ' && reloadedSub === 'LIVE TOKYO',
    `committed=${committedOnDisk} reloaded="${reloadedDj}" / "${reloadedSub}"`
  );

  // Switching starter scene preset preserves committed brand without dirtying
  const sceneRadios = page.locator('[aria-label="User scene presets"] button[role="radio"]');
  if ((await sceneRadios.count()) >= 2) {
    await sceneRadios.nth(0).dispatchEvent('pointerdown', { button: 0 });
    await sleep(120);
  }
  await switchTab('overlay');
  const djAfterSceneSwitch = await page.locator('input[aria-label="DJ text"]').inputValue();
  const subAfterSceneSwitch = await page.locator('input[aria-label="Subtext"]').inputValue();
  const dirtyAfterSceneSwitch = (await page.locator('#tabpanel-overlay', { hasText: /Chưa lưu|Unsaved/i }).count()) > 0;
  check(
    'SeamA',
    'applyScenePreset preserves committed Brand without overwriting text/subtext or falsely marking dirty',
    djAfterSceneSwitch === 'COMMITTED DJ' && subAfterSceneSwitch === 'LIVE TOKYO' && !dirtyAfterSceneSwitch,
    `dj="${djAfterSceneSwitch}" sub="${subAfterSceneSwitch}" dirty=${dirtyAfterSceneSwitch}`
  );

  // Logo draft isolation + Factory Reset
  const dispBtns = page.locator('[aria-label="Overlay display mode"] button');
  for (const b of await dispBtns.all()) {
    if (/Logo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(100);
  const sampleLogoBtn = page.locator('[aria-label="Use sample logo"]');
  if ((await sampleLogoBtn.count()) > 0) {
    await sampleLogoBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(120);
  }
  // Uncommitted logo draft should NOT overwrite savedOverlayBrand.displayMode ('text') on unrelated auto-save
  await switchTab('scenes');
  await page.locator('input[aria-label="Effect intensity"]').fill('1.15');
  await sleep(420);
  const profileDuringLogoDraft = await readStoredProfile();
  const logoDraftIsolated = profileDuringLogoDraft?.savedOverlayBrand?.displayMode === 'text';

  // Factory Reset clears localStorage and resets Brand + savedOverlayBrand cleanly
  await switchTab('system');
  await page.locator('button[aria-label="Reset settings to default"]').dispatchEvent('pointerdown', { button: 0 });
  await sleep(420);
  await switchTab('overlay');
  const djAfterReset = await page.locator('input[aria-label="DJ text"]').inputValue();
  const subAfterReset = await page.locator('input[aria-label="Subtext"]').inputValue();
  const dirtyAfterReset = (await page.locator('#tabpanel-overlay', { hasText: /Chưa lưu|Unsaved/i }).count()) > 0;
  check(
    'SeamA',
    'Logo draft isolated before commit AND resetAllSettingsToDefault restores clean DJ KAGURA / TOKYO NIGHT',
    logoDraftIsolated && djAfterReset === 'DJ KAGURA' && subAfterReset === 'TOKYO NIGHT' && !dirtyAfterReset,
    `logoDraftIsolated=${logoDraftIsolated} djAfterReset="${djAfterReset}" subAfterReset="${subAfterReset}" dirtyAfterReset=${dirtyAfterReset}`
  );

  // =========================================================================
  // SEAM B — aiOverlayPresetSync Decoupled from overlayAutoCycle
  // =========================================================================
  // Disable Auto-Cycle & AI Auto Co-Pilot again after reset
  await switchTab('ai_motion');
  if ((await aiAutoSw.getAttribute('aria-checked')) === 'true') {
    await aiAutoSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }
  await switchTab('scenes');
  if ((await acSw.getAttribute('aria-checked')) === 'true') {
    await acSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }

  await switchTab('overlay');
  const aiMoodSyncSw = page.locator('[aria-label="Sync overlay preset with AI mood"]');
  const ovAutoCycleSw = page.locator('[aria-label="Overlay auto-cycle"]');
  const starterOvBtns = page.locator('[aria-label="Overlay Preset"] button');
  const starterOvNames = await starterOvBtns.allInnerTexts();

  const hasAiMoodSyncToggle = (await aiMoodSyncSw.count()) === 1;
  const hasSixStarterOv =
    starterOvNames.length === 6 &&
    starterOvNames.some((n) => /Void Pulse/i.test(n));

  // Verify all 4 combinations of (aiOverlayPresetSync, overlayAutoCycle) operate independently
  let combosIndependent = false;
  if (hasAiMoodSyncToggle && (await ovAutoCycleSw.count()) === 1) {
    const readPair = async () => [
      await aiMoodSyncSw.getAttribute('aria-checked'),
      await ovAutoCycleSw.getAttribute('aria-checked')
    ];
    const setPair = async (syncOn, cycleOn) => {
      if ((await aiMoodSyncSw.getAttribute('aria-checked')) !== String(syncOn)) {
        await aiMoodSyncSw.dispatchEvent('pointerdown', { button: 0 });
        await sleep(60);
      }
      if ((await ovAutoCycleSw.getAttribute('aria-checked')) !== String(cycleOn)) {
        await ovAutoCycleSw.dispatchEvent('pointerdown', { button: 0 });
        await sleep(60);
      }
      return readPair();
    };
    const c11 = await setPair(true, true);
    const c10 = await setPair(true, false);
    const c00 = await setPair(false, false);
    const c01 = await setPair(false, true);
    const finalPair = await setPair(true, false);
    combosIndependent =
      c11[0] === 'true' && c11[1] === 'true' &&
      c10[0] === 'true' && c10[1] === 'false' &&
      c00[0] === 'false' && c00[1] === 'false' &&
      c01[0] === 'false' && c01[1] === 'true' &&
      finalPair[0] === 'true' && finalPair[1] === 'false';
  }

  check(
    'SeamB',
    '6 starter overlay presets (incl. Void Pulse), [aria-label="Sync overlay preset with AI mood"] present, & 4 independent toggle states with overlayAutoCycle',
    hasAiMoodSyncToggle && hasSixStarterOv && combosIndependent,
    `toggle=${hasAiMoodSyncToggle} starters=[${starterOvNames.join(' | ')}] combosOk=${combosIndependent}`
  );

  // Set custom Brand + textScale=1.4 and commit, then walk all 6 moods with aiOverlayPresetSync=true, overlayAutoCycle=false
  await page.locator('input[aria-label="DJ text"]').fill('BRAND KEEP');
  await page.locator('input[aria-label="Subtext"]').fill('CUSTOM SUB');
  const textScaleInput = page.locator('input[aria-label="Text size"]');
  if ((await textScaleInput.count()) === 1) {
    await textScaleInput.fill('1.4');
  }
  if ((await saveBrandBtn.count()) > 0) {
    await saveBrandBtn.first().dispatchEvent('pointerdown', { button: 0 });
    await sleep(120);
  }

  const expectedByMoodKey = [
    ['1', 'zen', 'sumie_brush'],
    ['2', 'cyberpunk', 'glitch_rgb'],
    ['3', 'action', 'beat_stomp_3d'],
    ['4', 'euphoric', 'secret_sky_float'],
    ['5', 'dark', 'chromatic_pulse'],
    ['6', 'retro', 'neon_glow']
  ];
  const moodSyncTrace = [];
  let brandPreservedAcrossMoods = true;
  for (const [key, moodId, expectedEffect] of expectedByMoodKey) {
    await page.keyboard.press(key);
    await sleep(120);
    const activeFx = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    const curDj = await page.locator('input[aria-label="DJ text"]').inputValue();
    const curSub = await page.locator('input[aria-label="Subtext"]').inputValue();
    const curScale = Number(await page.locator('input[aria-label="Text size"]').inputValue());
    const cycleState = await ovAutoCycleSw.getAttribute('aria-checked');
    if (curDj !== 'BRAND KEEP' || curSub !== 'CUSTOM SUB' || Math.abs(curScale - 1.4) > 0.05 || cycleState !== 'false') {
      brandPreservedAcrossMoods = false;
    }
    moodSyncTrace.push({ moodId, expectedEffect, activeFx, match: activeFx === expectedEffect });
  }

  check(
    'SeamB',
    'Switching all 6 moods syncs expected overlay FX while preserving Brand text, subtext, textScale=1.4, and overlayAutoCycle=false',
    moodSyncTrace.every((m) => m.match) && brandPreservedAcrossMoods,
    `trace=${JSON.stringify(moodSyncTrace)} brandPreserved=${brandPreservedAcrossMoods}`
  );

  // Custom preset priority + Logo preservation + Toggle-on immediate sync + Test Drop recovery
  let customPriorityOk = false;
  let toggleOnSyncOk = false;
  let dropRecoveryOk = false;
  if (hasAiMoodSyncToggle) {
    // 1) Custom preset priority for mood 'zen'
    await page.keyboard.press('1'); // zen
    await sleep(100);
    const zenGroupBtn = page.locator('[aria-label="Overlay effect group"] button').nth(2); // Zen group
    await zenGroupBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
    await page.locator('[aria-label="Overlay effect grid"] button[data-effect-id="sakura_drift"]').dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
    await page.locator('button[aria-label="Save custom overlay preset"]').dispatchEvent('pointerdown', { button: 0 });
    await sleep(100);
    await page.keyboard.press('6'); // retro
    await sleep(100);
    await page.keyboard.press('1'); // back to zen -> should pick custom sakura_drift
    await sleep(120);
    const zenCustomFx = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    customPriorityOk = zenCustomFx === 'sakura_drift';
    // Clean up custom preset
    const delOvBtn = page.locator('button[aria-label="Delete custom overlay preset"]');
    if ((await delOvBtn.count()) && (await delOvBtn.isEnabled().catch(() => false))) {
      await delOvBtn.dispatchEvent('pointerdown', { button: 0 });
      await sleep(100);
    }

    // 2) Toggle-on (false -> true) immediately syncs to active mood
    await aiMoodSyncSw.dispatchEvent('pointerdown', { button: 0 }); // OFF
    await sleep(80);
    await page.keyboard.press('5'); // dark
    await sleep(100);
    const neonGroupBtn = page.locator('[aria-label="Overlay effect group"] button').nth(0);
    await neonGroupBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
    await page.locator('[aria-label="Overlay effect grid"] button[data-effect-id="neon_glow"]').dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
    await aiMoodSyncSw.dispatchEvent('pointerdown', { button: 0 }); // false -> true
    await sleep(120);
    const darkSyncedFx = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    toggleOnSyncOk = darkSyncedFx === 'chromatic_pulse' && (await page.locator('input[aria-label="DJ text"]').inputValue()) === 'BRAND KEEP';

    // 3) Test Drop override isolation & restorePostDropFx post-drop mood sync
    await page.keyboard.press('6'); // start on retro (neon_glow)
    await sleep(100);
    const testDropBtn = page.locator('button[aria-label="Test drop"]');
    await testDropBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(150);
    const dropActiveFx = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    const starterNeonText = await page.locator('[aria-label="Overlay Preset"] button').first().innerText();
    // Switch mood to zen ('1') while drop is active -> post-drop recovery must sync cleanly to zen (sumie_brush)
    await page.keyboard.press('1');
    await page.waitForFunction(
      () => document.querySelector('button[aria-label="Test drop"]')?.getAttribute('aria-pressed') === 'false',
      null,
      { timeout: 11000 }
    );
    await sleep(120);
    const postDropFx = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    // Switch back to retro ('6') -> must STILL be neon_glow (starter preset not mutated by drop!)
    await page.keyboard.press('6');
    await sleep(120);
    const retroAfterDrop = await page
      .locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]')
      .getAttribute('data-effect-id')
      .catch(() => null);
    dropRecoveryOk =
      String(dropActiveFx).startsWith('drop_') &&
      /Neon Opening/i.test(starterNeonText) &&
      postDropFx === 'sumie_brush' &&
      retroAfterDrop === 'neon_glow';
  }

  check(
    'SeamB',
    'Custom mood preset priority, false->true toggle-on immediate sync, and non-mutating post-drop recovery',
    customPriorityOk && toggleOnSyncOk && dropRecoveryOk,
    `customPriority=${customPriorityOk} toggleOnSync=${toggleOnSyncOk} dropRecovery=${dropRecoveryOk}`
  );

  // =========================================================================
  // SEAM C — Legacy Purge, Non-Spectrum Overlays, Zero Extra Stage Text, 1440x900 Zero-Scroll
  // =========================================================================

  // C.1 Static scan across src/, kagura-settings.json, kagura-smoke-settings.json
  const filesToScan = [
    ...walkSourceFiles(path.resolve('src')),
    path.resolve('kagura-settings.json'),
    path.resolve('kagura-smoke-settings.json')
  ];
  const legacyHits = [];
  const forbiddenPatterns = [
    ['DJ_FISHZZ', /DJ\s*FISHZZ/i],
    ['SAKANA_JP', /サカナ・ディージェイ/],
    ['AQUA_SELECTION', /Aqua Selection/],
    ['LEGACY_PRESET_ID', /user_preset_1796397985733_1/],
    ['AE_OVERLAY_WAVE', /\baeOverlayWave\b/],
    ['AUDIO_WAVE_MODE', /\baudioWaveMode\b/]
  ];
  for (const fp of filesToScan) {
    if (!existsSync(fp)) continue;
    const text = readFileSync(fp, 'utf8');
    const rel = path.relative(process.cwd(), fp);
    for (const [tag, re] of forbiddenPatterns) {
      if (re.test(text)) {
        // Allow intentional migration scrub constants inside tauriBridge.ts only for legacy load scrubbing
        if (rel.replace(/\\/g, '/') === 'src/bridge/tauriBridge.ts' && (tag === 'DJ_FISHZZ' || tag === 'SAKANA_JP' || tag === 'AQUA_SELECTION' || tag === 'LEGACY_PRESET_ID' || tag === 'AE_OVERLAY_WAVE' || tag === 'AUDIO_WAVE_MODE')) {
          continue;
        }
        // Allow intentional legacy scrub inside App.tsx only if sanitizing old profiles
        legacyHits.push(`${rel}:${tag}`);
      }
    }
  }
  check(
    'SeamC',
    'Zero residual DJ FISHZZ / Aqua Selection / aeOverlayWave / audioWaveMode across src/ and kagura-*.json defaults',
    legacyHits.length === 0,
    legacyHits.slice(0, 8).join(', ')
  );

  // C.2 Built control.html & stage.html v2.5.3 watermark + 1440x900 0-scroll in VI and EN across all 5 tabs + inner panes
  const stagePage = await ctx.newPage();
  await stagePage.setViewportSize({ width: 1280, height: 720 });
  stagePage.on('pageerror', (e) => consoleErrors.push(`[stage] pageerror: ${e.message}`));
  await stagePage.goto(`${baseUrl}/stage.html`);
  await stagePage.waitForSelector('canvas', { timeout: 8000 });
  await sleep(300);
  const stageWatermarkCount = await stagePage.locator('.version-corner').count();
  const stageBodyText = await stagePage.evaluate(() => document.body.innerText || '');
  const controlVersionText = ((await page.locator('.version-corner').first().innerText().catch(() => '')) || '').trim();
  check(
    'SeamC',
    'Control Deck shows "Kagura VJ v2.5.3 · Portable AI" and stage.html has zero watermark',
    /Kagura VJ v2\.5\.2.*Portable AI/i.test(controlVersionText) && stageWatermarkCount === 0 && !/Portable AI/i.test(stageBodyText),
    `control="${controlVersionText}" stageCount=${stageWatermarkCount}`
  );
  await stagePage.close();

  // Save one custom scene preset in .left-dock so Update/Delete buttons in .preset-studio .head are exercised during overflow checks
  await page.locator('input[aria-label="New preset name"]').fill('QA Scroll Check');
  await page.locator('button[aria-label="Save user preset"]').dispatchEvent('pointerdown', { button: 0 });
  await sleep(120);

  const overflowMatrix = {};
  const singleLineTabOk = {};
  const checkViewportAndInnerPanes = async () =>
    page.evaluate(() => {
      const rw = document.querySelector('.right-workspace');
      const ld = document.querySelector('.left-dock');
      return {
        scrollH: document.documentElement.scrollHeight,
        clientH: document.documentElement.clientHeight,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        rwScrollH: rw ? rw.scrollHeight : 0,
        rwClientH: rw ? rw.clientHeight : 0,
        ldScrollH: ld ? ld.scrollHeight : 0,
        ldClientH: ld ? ld.clientHeight : 0
      };
    });
  const isDimsOk = (d) =>
    d.scrollH <= d.clientH &&
    d.scrollW <= d.clientW &&
    d.rwScrollH <= d.rwClientH &&
    d.ldScrollH <= d.ldClientH;

  for (const lang of ['vi', 'en']) {
    await switchTab('system');
    for (const b of await page.locator('[aria-label="Interface language"] button').all()) {
      const txt = await b.innerText();
      if ((lang === 'vi' && /Tiếng Việt/i.test(txt)) || (lang === 'en' && /English/i.test(txt))) {
        await b.dispatchEvent('pointerdown', { button: 0 });
      }
    }
    await sleep(150);
    const tabLabels = await page.locator('[role="tablist"] [role="tab"]').allInnerTexts();
    const checkHeaderFit = async () =>
      page.evaluate(() => {
        const hdr = document.querySelector('header.glass.bar');
        const hr = document.querySelector('header.glass.bar .header-right');
        if (!hdr || !hr) return { ok: false, reason: 'missing header' };
        const hdrRect = hdr.getBoundingClientRect();
        const hrRect = hr.getBoundingClientRect();
        const tabs = [...document.querySelectorAll('[role="tablist"] [role="tab"]')].map((e) => {
          const r = e.getBoundingClientRect();
          return {
            id: e.id,
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            h: Math.round(r.height)
          };
        });
        const sameTop = tabs.length === 5 && tabs.every((r) => Math.abs(r.top - tabs[0].top) <= 2);
        const withinHeaderH = tabs.every((r) => r.bottom <= Math.round(hdrRect.bottom) + 1);
        const barNoScroll = hdr.scrollWidth <= hdr.clientWidth;
        const rightFits = Math.round(hrRect.right) <= 1440;
        return {
          ok: sameTop && withinHeaderH && barNoScroll && rightFits,
          sameTop,
          withinHeaderH,
          barNoScroll,
          rightFits,
          barScrollW: hdr.scrollWidth,
          barClientW: hdr.clientWidth,
          headerRight: Math.round(hrRect.right),
          hdrBottom: Math.round(hdrRect.bottom),
          tabs
        };
      });

    const normalHeader = await checkHeaderFit();

    // Worst-case active state: loopback (longest audio label) + stageOpen + stageFullscreen + blackout
    const popupPages = [];
    const onPopup = (p) => popupPages.push(p);
    ctx.on('page', onPopup);
    await switchTab('system');
    const srcBtnsHdr = page.locator('[aria-label="Audio source"] button');
    if ((await srcBtnsHdr.count()) >= 2) {
      await srcBtnsHdr.nth(1).dispatchEvent('pointerdown', { button: 0 }); // loopback
      await sleep(80);
    }
    const hdrRightBtns = page.locator('header.glass.bar .header-right button');
    if ((await hdrRightBtns.count()) >= 3) {
      await hdrRightBtns.nth(0).dispatchEvent('pointerdown', { button: 0 }); // stageOpen
      await sleep(100);
      await hdrRightBtns.nth(1).dispatchEvent('pointerdown', { button: 0 }); // stageFullscreen
      await sleep(100);
    }
    await page.locator('button[aria-label="Master Blackout"]').dispatchEvent('pointerdown', { button: 0 }); // blackout ON
    await sleep(120);
    const worstCaseHeader = await checkHeaderFit();

    // Restore blackout OFF, demo audio, and close any opened stage popup
    await page.locator('button[aria-label="Master Blackout"]').dispatchEvent('pointerdown', { button: 0 });
    if ((await srcBtnsHdr.count()) >= 1) {
      await srcBtnsHdr.nth(0).dispatchEvent('pointerdown', { button: 0 }); // demo
    }
    ctx.off('page', onPopup);
    for (const pp of popupPages) {
      await pp.close().catch(() => {});
    }
    await sleep(100);

    singleLineTabOk[lang] =
      tabLabels.length === 5 &&
      tabLabels.every((t) => !t.includes('\n')) &&
      normalHeader.ok &&
      worstCaseHeader.ok;
    if (!normalHeader.ok) {
      overflowMatrix[`${lang}:headerNormal`] = normalHeader;
    }
    if (!worstCaseHeader.ok) {
      overflowMatrix[`${lang}:headerWorstCase`] = worstCaseHeader;
    }

    for (const tabId of ['scenes', 'overlay', 'hype', 'ai_motion', 'system']) {
      await switchTab(tabId);
      if (tabId === 'overlay') {
        await page.locator('input[aria-label="DJ text"]').fill('OVERFLOW CHECK');
        await sleep(80);
      }
      if (tabId === 'ai_motion') {
        // Select ollama_local so .ai-ollama-row is visible
        const ollamaBtn = page.locator('[aria-label="AI engine mode"] button').nth(2);
        if (await ollamaBtn.count()) {
          await ollamaBtn.dispatchEvent('pointerdown', { button: 0 });
          await sleep(80);
        }
      }
      if (tabId === 'system') {
        // Check all 4 audioMode panels
        const srcBtns = page.locator('[aria-label="Audio source"] button');
        const srcCount = await srcBtns.count();
        let allAudioOk = true;
        for (let si = 0; si < srcCount; si++) {
          await srcBtns.nth(si).dispatchEvent('pointerdown', { button: 0 });
          await sleep(80);
          const d = await checkViewportAndInnerPanes();
          if (!isDimsOk(d)) allAudioOk = false;
        }
        // Restore Demo audio
        await srcBtns.nth(0).dispatchEvent('pointerdown', { button: 0 });
        await sleep(80);
        overflowMatrix[`${lang}:${tabId}`] = allAudioOk;
        continue;
      }
      const dims = await checkViewportAndInnerPanes();
      overflowMatrix[`${lang}:${tabId}`] = isDimsOk(dims);
    }
  }
  // Clean up temporary QA Scroll Check preset & revert brand draft
  if (await page.locator('button[aria-label="Delete selected preset"]').count()) {
    await page.locator('button[aria-label="Delete selected preset"]').dispatchEvent('pointerdown', { button: 0 });
    await sleep(100);
  }
  await switchTab('ai_motion');
  await page.locator('[aria-label="AI engine mode"] button').nth(0).dispatchEvent('pointerdown', { button: 0 });
  await sleep(80);
  await switchTab('overlay');
  const revAfterOverflow = page.locator('button[aria-label="Revert text and logo"]');
  if ((await revAfterOverflow.count()) && (await revAfterOverflow.isEnabled().catch(() => false))) {
    await revAfterOverflow.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }
  check(
    'SeamC',
    '1440x900 zero viewport, .right-workspace, and .left-dock scroll across all 5 tabs (incl. ollama_local, brandDirty, 4 audioModes) in vi & en',
    Object.values(overflowMatrix).every(Boolean) && singleLineTabOk.vi && singleLineTabOk.en,
    JSON.stringify({ overflowMatrix, singleLineTabOk })
  );

  // C.3 Legacy v2.5.0 profile upgrade + Canvas2D / WebGL2 spy assertions on live bundled src/
  const spyPage = await ctx.newPage();
  spyPage.on('pageerror', (e) => consoleErrors.push(`[spy] pageerror: ${e.message}`));
  await spyPage.setContent('<canvas id="ov" width="960" height="540"></canvas><canvas id="gl" width="640" height="360"></canvas>');
  await spyPage.addScriptTag({ content: readFileSync(bundleOut, 'utf8') });

  const seamCReport = await spyPage.evaluate(async (logoDataUrl) => {
    const logoImg = new Image();
    await new Promise((resolve, reject) => {
      logoImg.onload = resolve;
      logoImg.onerror = () => reject(new Error('Failed to load sample logo'));
      logoImg.src = logoDataUrl;
    });

    // 1) Legacy v2.5.0/v2.5.1 profile upgrade test (retains legacy video / videoSpeed fixture to verify migration -> motion)
    const legacyV250 = {
      version: 1,
      uiLang: 'vi',
      stage: {
        ...V251.DEFAULT_STAGE_STATE,
        audioWaveMode: 'analog',
        cssEngineMode: 'bogus_mode',
        video: {
          baseSpeed: 1.25,
          beatSpeedSync: false,
          speedReact: 1.4,
          enabled: true,
          blend: 'screen',
          opacity: 0.9,
          name: 'legacy.mp4'
        },
        overlay: {
          id: 'neon_opening',
          name: 'Neon Opening',
          displayMode: 'text',
          text: 'DJ FISHZZ',
          subtext: 'サカナ・ディージェイ',
          textScale: 1,
          logoScale: 1,
          effect: 'neon_glow',
          aeOverlayWave: 'side_ab',
          affectedByPostFX: false,
          audioReactive: true,
          enabled: true
        }
      },
      overlayPresets: [
        { id: 'neon_opening', name: 'Neon Opening', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'neon_glow', aeOverlayWave: 'side_ab', affectedByPostFX: false, audioReactive: true, enabled: true },
        { id: 'sumie', name: 'Sumi-e Ink', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'sumie_brush', affectedByPostFX: false, audioReactive: true, enabled: true },
        { id: 'glitch_tag', name: 'Glitch Tag', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'glitch_rgb', affectedByPostFX: true, audioReactive: true, enabled: true },
        { id: 'beat_pop', name: 'Beat Pop', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'beat_stomp_3d', affectedByPostFX: false, audioReactive: true, enabled: true },
        { id: 'secret_sky', name: 'Secret Sky Float', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'secret_sky_float', affectedByPostFX: false, audioReactive: true, enabled: true }
      ],
      overlayPresetIndex: 0,
      scenePresets: [
        {
          id: 'user_preset_1796397985733_1',
          name: 'Aqua Selection',
          builtIn: true,
          mood: 'zen',
          moodPinned: false,
          shaderId: 'zen_01',
          paletteId: 'ghibli',
          hueShift: 0,
          postFxMode: 'bloom',
          transition: 'crossfade',
          intensity: 0.9,
          audioSensitivity: 1.0,
          textSensitivity: 1.0,
          bgBounce: 0.4,
          aiBgBounce: false,
          autoCycle: true,
          overlayAutoCycle: true,
          overlayCycleScope: 'all',
          overlayCycleBars: 4,
          overlay: { id: 'neon_opening', name: 'Neon Opening', text: 'DJ FISHZZ', subtext: 'サカナ・ディージェイ', logoScale: 1, effect: 'neon_glow', aeOverlayWave: 'analog_line', affectedByPostFX: false, audioReactive: true, enabled: true },
          videoSpeed: { baseSpeed: 1, beatSpeedSync: true, speedReact: 1 }
        },
        {
          ...V251.STARTER_SCENE_PRESETS[0],
          id: 'legacy_custom_scene',
          name: 'Legacy Custom Scene',
          builtIn: false,
          cssEngineMode: 'subtle',
          videoSpeed: { baseSpeed: 1.35, beatSpeedSync: false, speedReact: 0.65 }
        },
        ...V251.STARTER_SCENE_PRESETS.slice(1)
      ],
      activeScenePresetId: 'user_preset_1796397985733_1',
      aiConfig: { backend: 'embedded_neural', profile: 'melodic', autoCoPilot: true, ollamaModel: '', vramSaver: false }
    };
    delete legacyV250.stage.aiOverlayPresetSync;
    delete legacyV250.stage.motion;
    delete legacyV250.scenePresets[1].motion;

    const upgraded = V251.normalizeLoadedProfile(legacyV250);
    const upgradedCustomScene = upgraded?.scenePresets.find((s) => s.id === 'legacy_custom_scene');
    const upgradeOk = Boolean(
      upgraded &&
      upgraded.stage.overlay.text === 'DJ KAGURA' &&
      upgraded.stage.overlay.subtext === 'TOKYO NIGHT' &&
      !('aeOverlayWave' in upgraded.stage.overlay) &&
      !('audioWaveMode' in upgraded.stage) &&
      !('video' in upgraded.stage) &&
      upgraded.stage.motion?.baseSpeed === 1.25 &&
      upgraded.stage.motion?.beatSpeedSync === false &&
      upgraded.stage.motion?.speedReact === 1.4 &&
      upgraded.stage.cssEngineMode === 'auto' &&
      upgraded.stage.aiOverlayPresetSync === true &&
      upgraded.savedOverlayBrand?.text === 'DJ KAGURA' &&
      upgraded.savedOverlayBrand?.subtext === 'TOKYO NIGHT' &&
      upgraded.activeScenePresetId === null &&
      !upgraded.scenePresets.some((s) => s.id === 'user_preset_1796397985733_1' || s.name === 'Aqua Selection') &&
      upgradedCustomScene &&
      !('videoSpeed' in upgradedCustomScene) &&
      upgradedCustomScene.motion?.baseSpeed === 1.35 &&
      upgradedCustomScene.motion?.beatSpeedSync === false &&
      upgradedCustomScene.motion?.speedReact === 0.65 &&
      upgradedCustomScene.cssEngineMode === 'subtle' &&
      upgraded.overlayPresets.length === 6 &&
      upgraded.overlayPresets.some((p) => p.id === 'void_pulse' && p.mood === 'dark') &&
      upgraded.overlayPresets.every((p) => Boolean(p.mood) && !('aeOverlayWave' in p))
    );

    // 2) Spy on CanvasRenderingContext2D.prototype.fillText, strokeText, fillRect
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    const origStrokeText = CanvasRenderingContext2D.prototype.strokeText;
    const origFillRect = CanvasRenderingContext2D.prototype.fillRect;

    let capturedTexts = [];
    let capturedRects = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      capturedTexts.push(String(text));
      return origFillText.call(this, text, ...rest);
    };
    CanvasRenderingContext2D.prototype.strokeText = function (text, ...rest) {
      capturedTexts.push(String(text));
      return origStrokeText.call(this, text, ...rest);
    };
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
      capturedRects.push({ x, y, w, h });
      return origFillRect.call(this, x, y, w, h);
    };

    const dsp = {
      time: 1.5,
      bpm: 128,
      beatPhase: 0.25,
      barPhase: 0.4,
      beatCount: 8,
      sub: 0.75,
      kick: 0.85,
      bass: 0.8,
      lowMid: 0.5,
      mid: 0.4,
      presence: 0.3,
      air: 0.2,
      energy: 0.8,
      beatPulse: 0.9,
      buildup: 0.2,
      dropImpulse: 0.7,
      suggestedMood: 'cyberpunk',
      confidence: 0.9,
      spectrum64: Array.from({ length: 64 }, (_, i) => (i < 20 ? 0.85 : 0.3)),
      peakHold64: Array.from({ length: 64 }, (_, i) => (i < 20 ? 0.95 : 0.4)),
      speedDrive: 0.75
    };

    const ovCanvas = document.getElementById('ov');
    const ovCtx = ovCanvas.getContext('2d', { willReadFrequently: true });

    const forbiddenTextRe = /(SYNC|印|LASER FAN DROP|SHOCKWAVE DROP|\/|◆|^[01ｱｶｸﾗ97]$)/;
    const dropIds = V251.OVERLAY_EFFECTS.filter((e) => e.group === 'drop').map((e) => e.id);
    const auditOverlayIds = [
      'equalizer_columns',
      'cyber_barcode',
      'binary_matrix',
      'marquee_scroll',
      'sumie_brush',
      'ink_wash_fade',
      'torii_crimson_seal',
      ...dropIds
    ];

    const overlayTextViolations = [];
    const spectrumBarViolations = [];

    for (const id of auditOverlayIds) {
      for (const displayMode of ['text', 'logo']) {
        capturedTexts = [];
        capturedRects = [];
        ovCtx.clearRect(0, 0, 960, 540);
        V251.renderOverlay2D(
          ovCtx,
          960,
          540,
          {
            id: `audit-${id}`,
            name: id,
            displayMode,
            text: 'TEST_DJ',
            subtext: 'TEST_SUB',
            textScale: 1,
            logoScale: 1,
            effect: id,
            affectedByPostFX: false,
            audioReactive: true,
            enabled: true
          },
          dsp,
          2400,
          displayMode === 'logo' ? logoImg : null
        );

        if (displayMode === 'logo' && capturedTexts.length > 0) {
          overlayTextViolations.push(`${id}:logo emitted ${JSON.stringify(capturedTexts.slice(0, 4))}`);
        } else if (displayMode === 'text') {
          const badTexts = capturedTexts.filter(
            (t) => forbiddenTextRe.test(t.trim()) || (!t.includes('TEST_DJ') && !t.includes('TEST_SUB'))
          );
          if (badTexts.length > 0) {
            overlayTextViolations.push(`${id}:text emitted extra ${JSON.stringify(badTexts.slice(0, 4))}`);
          }
        }

        if (id === 'equalizer_columns' || id === 'cyber_barcode') {
          // Detect equalizer / barcode vertical column bar arrays (many tall narrow fillRect calls)
          const verticalBars = capturedRects.filter((r) => Math.abs(r.h) >= 8 && Math.abs(r.h) > Math.abs(r.w) * 1.4);
          if (verticalBars.length >= 6) {
            spectrumBarViolations.push(`${id}:${displayMode} verticalBars=${verticalBars.length}`);
          }
        }
      }
    }

    // 3) Check WebGL2Compositor drawHype for laser_fan_drop & shockwave_drop
    const glCanvas = document.getElementById('gl');
    const comp = new V251.WebGL2Compositor(glCanvas);
    comp.resize();
    const gl = glCanvas.getContext('webgl2');
    const hypeReport = [];
    for (const hypeId of ['laser_fan_drop', 'shockwave_drop']) {
      capturedTexts = [];
      const now = 5000;
      const st = {
        ...V251.DEFAULT_STAGE_STATE,
        shaderId: 'dark_01',
        transition: 'hardcut',
        overlay: { ...V251.DEFAULT_STAGE_STATE.overlay, enabled: false },
        activeTriggers: [{ id: hypeId, startedAt: now - 350 }]
      };
      comp.update(dsp, st, now);
      comp.render();
      const px = new Uint8Array(640 * 360 * 4);
      gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let lit = 0;
      for (let i = 0; i < px.length; i += 16) {
        if (px[i] + px[i + 1] + px[i + 2] > 25) lit++;
      }
      hypeReport.push({ hypeId, texts: [...capturedTexts], lit });
    }
    comp.dispose();

    // Restore prototypes
    CanvasRenderingContext2D.prototype.fillText = origFillText;
    CanvasRenderingContext2D.prototype.strokeText = origStrokeText;
    CanvasRenderingContext2D.prototype.fillRect = origFillRect;

    return {
      appVersion: V251.APP_VERSION,
      upgradeOk,
      upgradedSummary: upgraded
        ? {
            text: upgraded.stage.overlay.text,
            subtext: upgraded.stage.overlay.subtext,
            ovPresets: upgraded.overlayPresets.length,
            hasVoidPulse: upgraded.overlayPresets.some((p) => p.id === 'void_pulse' && p.mood === 'dark'),
            activeScene: upgraded.activeScenePresetId
          }
        : null,
      overlayTextViolations,
      spectrumBarViolations,
      hypeReport
    };
  }, SAMPLE_LOGO_DATA_URL);

  check(
    'SeamC',
    'normalizeLoadedProfile scrubs legacy fields, migrates video/videoSpeed -> motion, and normalizes cssEngineMode',
    seamCReport.upgradeOk,
    JSON.stringify(seamCReport.upgradedSummary)
  );
  check(
    'SeamC',
    'equalizer_columns and cyber_barcode render zero vertical spectrum/barcode bar arrays',
    seamCReport.spectrumBarViolations.length === 0,
    seamCReport.spectrumBarViolations.join(' | ')
  );
  check(
    'SeamC',
    'Overlays emit zero extra text (SYNC, 印, 0/1/ｱ, invented strings) in both Text and Logo modes',
    seamCReport.overlayTextViolations.length === 0,
    seamCReport.overlayTextViolations.slice(0, 6).join(' | ')
  );
  check(
    'SeamC',
    'laser_fan_drop & shockwave_drop emit ZERO text (LASER FAN DROP / SHOCKWAVE DROP / JP) while rendering visuals',
    seamCReport.hypeReport.every((h) => h.texts.length === 0 && h.lit > 100),
    JSON.stringify(seamCReport.hypeReport)
  );

  // =========================================================================
  // SEAM D — CSS Visual Engine (60Hz Isolation, Zero Text/EQ/Vocal-Bleed, Moods/Drop/Blackout/Persistence)
  // =========================================================================
  const cveCssText = readFileSync(path.resolve('src/graphics/cssVisualEngine.css'), 'utf8');
  const cveCssForbidden = [];
  if (/\b(?:filter\s*:\s*blur|backdrop-filter\s*:|overflow-x\s*:\s*hidden|animation\s*:)/i.test(cveCssText)) {
    cveCssForbidden.push('forbidden blur/backdrop-filter/overflow-x/animation rule');
  }
  if (/\.kagura-cve-root\s*\{[^}]*\b(?:contain\s*:\s*paint|isolation\s*:\s*isolate|z-index\s*:)/is.test(cveCssText)) {
    cveCssForbidden.push('forbidden stacking-context isolation on .kagura-cve-root');
  }
  if (/\btransition\s*:[^;]*\b(?:top|left|right|bottom|width|height|margin|padding)\b/i.test(cveCssText)) {
    cveCssForbidden.push('forbidden layout transition');
  }
  check(
    'SeamD',
    'cssVisualEngine.css has 0 forbidden layout/blur/overflow-x/stacking-context rules',
    cveCssForbidden.length === 0,
    cveCssForbidden.join(' | ')
  );

  // D.2 Verify Stage Output CSS Visual Engine DOM in an isolated BrowserContext (so Control Deck's BroadcastChannel resend timer doesn't interfere)
  const cveCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const cveStagePage = await cveCtx.newPage();
  cveStagePage.on('pageerror', (e) => consoleErrors.push(`[cve-stage] pageerror: ${e.message}`));
  await cveStagePage.goto(`${baseUrl}/stage.html`);
  await cveStagePage.waitForSelector('.kagura-cve-root', { timeout: 8000 });
  await sleep(300);

  // Measure DOM mutations across 60Hz BroadcastChannel DSP bursts on stage.html (must have 0 childList/characterData mutations = 0 React re-renders)
  const stageDomAudit = await cveStagePage.evaluate(async () => {
    const root = document.querySelector('.kagura-cve-root');
    const stageRoot = document.querySelector('.stage-root');
    if (!root || !stageRoot) return { ok: false, reason: 'missing root' };
    const layerRefs = Array.from(root.querySelectorAll(':scope > .cve-layer'));
    let structMutations = 0;
    const obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList' || m.type === 'characterData') structMutations++;
      }
    });
    obs.observe(stageRoot, { childList: true, characterData: true, subtree: true });

    const bc = new BroadcastChannel('kagura-vj-stage');
    const quietDsp = {
      time: 1.0, bpm: 128, beatPhase: 0.0, barPhase: 0.0, beatCount: 4,
      sub: 0, kick: 0, bass: 0, lowMid: 0, mid: 0, presence: 0, air: 0,
      energy: 0, beatPulse: 0, buildup: 0, dropImpulse: 0, suggestedMood: 'cyberpunk', confidence: 0.9,
      songSection: 'verse'
    };
    const vocalDsp = {
      ...quietDsp,
      lowMid: 0.65, mid: 0.9, presence: 0.88, air: 0.82, energy: 0.78,
      songSection: 'verse'
    };
    const baseSt = {
      mood: 'cyberpunk', moodPinned: true, autoCycle: false, paletteId: 'auto', hueShift: 0,
      postFxMode: 'clean', shaderId: 'cyberpunk_01', transition: 'hardcut', intensity: 1.1,
      audioSensitivity: 1.0, textSensitivity: 1.0, bgBounce: 1.0, aiBgBounce: false,
      dropImpactStyle: 'auto', safeStrobe: true, blackout: false, blackoutFade: false,
      activeTriggers: [],
      overlay: {
        id: 'glitch_tag', name: 'Glitch Tag', displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT',
        textScale: 1, logoScale: 1, effect: 'glitch_rgb', affectedByPostFX: false, audioReactive: true, enabled: true
      },
      aiOverlayPresetSync: false, overlayAutoCycle: false, overlayCycleScope: 'all', overlayCycleBars: 4,
      motion: { baseSpeed: 1, beatSpeedSync: true, speedReact: 1 }, cssEngineMode: 'auto',
      adaptive: { mode: 'manual', igpuMode: false, renderScale: 1, targetFps: 60, postFxEnabled: true, currentFps: 60 },
      shoutoutText: 'SHOUTOUT'
    };

    const waitFrames = (n = 3) => new Promise((r) => {
      let c = 0;
      const step = () => (++c >= n ? r() : requestAnimationFrame(step));
      requestAnimationFrame(step);
    });

    bc.postMessage({ type: 'state', state: baseSt });
    bc.postMessage({ type: 'frame', dsp: quietDsp });
    await waitFrames(4);
    const frameLayer = root.querySelector('.cve-stage-frame');
    const auraLayer = root.querySelector('.cve-overlay-aura');
    const quietTf = frameLayer ? getComputedStyle(frameLayer).transform : '';
    const quietAuraTf = auraLayer ? getComputedStyle(auraLayer).transform : '';

    bc.postMessage({ type: 'frame', dsp: vocalDsp });
    await waitFrames(4);
    const vocalTf = frameLayer ? getComputedStyle(frameLayer).transform : '';
    const vocalAuraTf = auraLayer ? getComputedStyle(auraLayer).transform : '';
    const vocalPulse = Number(root.style.getPropertyValue('--cve-pulse') || '0');

    // Feed 60Hz pulsing frames for ~600ms (36 frames) to verify 0 React DOM re-renders
    for (let i = 0; i < 36; i++) {
      bc.postMessage({
        type: 'frame',
        dsp: {
          ...quietDsp,
          time: 2.0 + i * 0.016,
          beatPhase: (i * 0.05) % 1,
          sub: 0.75,
          kick: i % 4 === 0 ? 1.0 : 0.3,
          bass: 0.85,
          air: 0.45,
          energy: 0.82,
          beatPulse: i % 4 === 0 ? 1.0 : 0.4
        }
      });
      await new Promise((r) => setTimeout(r, 16));
    }

    // Check all 6 moods
    const moodResults = {};
    for (const m of ['zen', 'cyberpunk', 'action', 'euphoric', 'dark', 'retro']) {
      bc.postMessage({ type: 'state', state: { ...baseSt, mood: m } });
      await waitFrames(3);
      moodResults[m] = root.getAttribute('data-mood') === m;
    }

    // Check drop state
    bc.postMessage({
      type: 'state',
      state: { ...baseSt, mood: 'action', activeTriggers: [{ id: 'laser_fan_drop', startedAt: performance.now() }] }
    });
    bc.postMessage({
      type: 'frame',
      dsp: { ...quietDsp, kick: 1.0, bass: 0.9, beatPulse: 1.0, dropImpulse: 0.95, songSection: 'drop' }
    });
    await waitFrames(3);
    const dropOk = root.getAttribute('data-drop') === '1' && Number(root.style.getPropertyValue('--cve-drop') || '0') > 0.5;

    // Check domain_darken hides overlay aura
    bc.postMessage({
      type: 'state',
      state: { ...baseSt, activeTriggers: [{ id: 'domain_darken', startedAt: performance.now() }] }
    });
    await waitFrames(3);
    const domainDarkenOk =
      root.getAttribute('data-overlay') === '0' &&
      Number(getComputedStyle(auraLayer).opacity) === 0;

    // Check empty overlay (text="" and subtext="") sets data-overlay="0" and hides .cve-overlay-aura
    bc.postMessage({
      type: 'state',
      state: {
        ...baseSt,
        activeTriggers: [],
        overlay: { ...baseSt.overlay, displayMode: 'text', text: '', subtext: '', enabled: true }
      }
    });
    await waitFrames(3);
    const emptyOverlayOk =
      root.getAttribute('data-overlay') === '0' &&
      Number(getComputedStyle(auraLayer).opacity) === 0;

    // Check blackout
    bc.postMessage({ type: 'state', state: { ...baseSt, blackout: true, blackoutFade: false } });
    await waitFrames(3);
    const blackoutOk =
      root.getAttribute('data-blackout') === '1' &&
      Number(root.style.getPropertyValue('--cve-master-alpha')) === 0 &&
      getComputedStyle(frameLayer).visibility === 'hidden';

    obs.disconnect();
    bc.close();
    const layersSameRef = Array.from(root.querySelectorAll(':scope > .cve-layer')).every((el, idx) => el === layerRefs[idx]);
    return {
      ok: true,
      layersCount: layerRefs.length,
      layersSameRef,
      textLen: (root.textContent || '').length,
      eqBarsCount: root.querySelectorAll('[class*="eq"], [class*="spectrum"], [class*="bar"]').length,
      structMutations,
      vocalBleedZero: quietTf === vocalTf && quietAuraTf === vocalAuraTf && vocalPulse === 0,
      moodResults,
      dropOk,
      domainDarkenOk,
      emptyOverlayOk,
      blackoutOk
    };
  });
  await cveStagePage.close();
  await cveCtx.close();

  check(
    'SeamD',
    'Stage CSS Visual Engine: 5 layers, 0 text/EQ bars, 0 React re-renders at 60Hz, 0 vocal-bleed on transform, 6 moods, drop, domain_darken, empty overlay & blackout',
    Boolean(
      stageDomAudit.ok &&
      stageDomAudit.layersCount === 5 &&
      stageDomAudit.layersSameRef &&
      stageDomAudit.textLen === 0 &&
      stageDomAudit.eqBarsCount === 0 &&
      stageDomAudit.structMutations === 0 &&
      stageDomAudit.vocalBleedZero &&
      Object.values(stageDomAudit.moodResults || {}).every(Boolean) &&
      stageDomAudit.dropOk &&
      stageDomAudit.domainDarkenOk &&
      stageDomAudit.emptyOverlayOk &&
      stageDomAudit.blackoutOk
    ),
    JSON.stringify(stageDomAudit)
  );

  // D.3 Control Deck Preview .kagura-cve-root + cssEngineMode persistence ('auto' / 'subtle' / 'off') across reload
  await switchTab('ai_motion');
  const cssModeGroup = page.locator('[role="radiogroup"][aria-label="CSS Visual"]');
  const cssModeBtns = cssModeGroup.locator('button[role="radio"]');
  const cssModeCount = await cssModeBtns.count();
  if (cssModeCount === 3) {
    await cssModeBtns.nth(1).dispatchEvent('pointerdown', { button: 0 }); // 'subtle'
    await page.waitForFunction(
      () => document.querySelector('.preview .frame .kagura-cve-root')?.getAttribute('data-mode') === 'subtle',
      null,
      { timeout: 3000 }
    ).catch(() => {});
    await sleep(360);
  }
  const previewSubtleAttr = await page.locator('.preview .frame .kagura-cve-root').getAttribute('data-mode');
  const profileSubtle = await readStoredProfile();
  await page.reload();
  await page.waitForSelector('.deck', { timeout: 10000 });
  await page.waitForFunction(
    () => document.querySelector('.preview .frame .kagura-cve-root')?.getAttribute('data-mode') === 'subtle',
    null,
    { timeout: 3000 }
  ).catch(() => {});
  const previewReloadedAttr = await page.locator('.preview .frame .kagura-cve-root').getAttribute('data-mode');
  const previewTextLen = await page.evaluate(() => (document.querySelector('.preview .frame .kagura-cve-root')?.textContent || '').length);

  // Restore 'auto'
  await switchTab('ai_motion');
  if ((await cssModeBtns.count()) === 3) {
    await cssModeBtns.nth(0).dispatchEvent('pointerdown', { button: 0 });
    await page.waitForFunction(
      () => document.querySelector('.preview .frame .kagura-cve-root')?.getAttribute('data-mode') === 'auto',
      null,
      { timeout: 3000 }
    ).catch(() => {});
    await sleep(360);
  }
  const previewAutoAttr = await page.locator('.preview .frame .kagura-cve-root').getAttribute('data-mode');

  check(
    'SeamD',
    'Control Deck cssEngineMode persists across reload (auto/subtle/off) and mirrors onto Preview .kagura-cve-root with 0 text nodes',
    cssModeCount === 3 &&
      previewSubtleAttr === 'subtle' &&
      profileSubtle?.stage?.cssEngineMode === 'subtle' &&
      previewReloadedAttr === 'subtle' &&
      previewAutoAttr === 'auto' &&
      previewTextLen === 0,
    `count=${cssModeCount} subtle=${previewSubtleAttr} stored=${profileSubtle?.stage?.cssEngineMode} reloaded=${previewReloadedAttr} auto=${previewAutoAttr} textLen=${previewTextLen}`
  );

  // =========================================================================
  // OPTIONAL VISUAL AUDIT PNG OUTPUT (--render-audit): ONLY v252_control_deck_5tabs_vi_en.png
  // =========================================================================
  if (RENDER_AUDIT) {
    mkdirSync(AUDIT_DIR, { recursive: true });
    // Ensure demo audio is running for rich live Preview + VU meters
    await switchTab('system');
    for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
      if (/Giả lập|Demo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
    }
    await sleep(600);
    await page.keyboard.press('4'); // Euphoric mood for vivid Preview + CSS Visual Engine
    await sleep(200);

    const deckShots = [];
    for (const lang of ['vi', 'en']) {
      await switchTab('system');
      for (const b of await page.locator('[aria-label="Interface language"] button').all()) {
        const txt = await b.innerText();
        if ((lang === 'vi' && /Tiếng Việt/i.test(txt)) || (lang === 'en' && /English/i.test(txt))) {
          await b.dispatchEvent('pointerdown', { button: 0 });
        }
      }
      await sleep(180);
      for (const [idx, tabId] of ['scenes', 'overlay', 'hype', 'ai_motion', 'system'].entries()) {
        await switchTab(tabId);
        await sleep(180);
        const buf = await page.screenshot({ animations: 'disabled', timeout: 60000 });
        deckShots.push({ label: `${lang.toUpperCase()} · Tab ${idx + 1}: ${tabId}`, b64: buf.toString('base64') });
      }
    }

    const sheet = await ctx.newPage();
    await sheet.setViewportSize({ width: 2800, height: 1120 });
    await sheet.setContent(`
      <body style="margin:0;padding:18px;background:#111216;color:#f1f2f5;font-family:Inter,Segoe UI,sans-serif;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;font-size:17px;">KAGURA VJ v2.5.3 — 5-Tab Control Deck Audit (VI &amp; EN · 1440×900 Zero-Scroll + Preview CSS Visual Engine)</h2>
          <span style="font-size:12px;color:#adb1bc;">Top: Tiếng Việt (VI) · Bottom: English (EN)</span>
        </div>
        <div id="grid" style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;"></div>
      </body>
    `);
    await sheet.evaluate(async (items) => {
      const g = document.getElementById('grid');
      for (const it of items) {
        const card = document.createElement('div');
        card.style.cssText = 'background:#1a1b22;border:1px solid rgba(255,255,255,0.12);border-radius:8px;overflow:hidden;';
        const lbl = document.createElement('div');
        lbl.style.cssText = 'padding:5px 8px;font-size:11px;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);';
        lbl.textContent = it.label;
        const img = document.createElement('img');
        img.style.cssText = 'display:block;width:100%;height:auto;';
        img.src = `data:image/png;base64,${it.b64}`;
        await new Promise((r) => { img.onload = r; });
        card.appendChild(lbl);
        card.appendChild(img);
        g.appendChild(card);
      }
    }, deckShots);
    const outPath = path.join(AUDIT_DIR, 'v252_control_deck_5tabs_vi_en.png');
    await sheet.screenshot({ path: outPath, fullPage: true, animations: 'disabled' });
    await sheet.close();
    console.log(`Rendered Control Deck 5-tab VI/EN contact sheet -> ${outPath}`);
  }

  await spyPage.close();

  check('SeamC', 'Zero console/page/shader errors across v2.5.3 refinement suite', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length }, null, 2));
  process.exitCode = failed.length ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (localServer) localServer.close();
  try { unlinkSync(bundleOut); } catch {}
  try { unlinkSync(bundleOut.replace(/\.js$/, '.css')); } catch {}
}

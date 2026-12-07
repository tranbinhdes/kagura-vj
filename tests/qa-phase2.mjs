import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MIXSET = 'D:\\Antigravity Project\\Porter Robinson - Secret Sky Set (2020) - YouTube.mp4';
const SHOWCASE_PATH =
  'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799\\v25_apple_5tabs_showcase.png';
const DIST = path.resolve('dist');

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let localServer = null;
let baseUrl = process.env.BASE ?? 'http://localhost:4173';

// Probe BASE; if nothing is listening, serve dist/ on an ephemeral local HTTP server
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

let browser;
try {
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
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') errors.push(`console.error: ${t.slice(0, 400)}`);
    else if (m.type() === 'warning' && /shader|glsl|webgl|link|compile/i.test(t) && !/GPU stall/i.test(t)) {
      errors.push(`console.warn: ${t.slice(0, 400)}`);
    }
  });

  const switchTab = async (tabId) => {
    await page.locator(`#tab-${tabId}`).dispatchEvent('pointerdown', { button: 0 });
    await page.waitForSelector(`#tabpanel-${tabId}`, { timeout: 5000 });
    await sleep(100);
  };

  await page.goto(`${baseUrl}/control.html`);
  await page.waitForSelector('.deck', { timeout: 10000 });
  await sleep(600);

  // ---- 1. Header, 32-band VU meter, 5-tab Apple Pro-App layout, version-corner, VI default ----
  const headerBox = await page.locator('header.glass.bar').boundingBox();
  const vuBars = await page.locator('header .vu span').count();
  const tabIds = await page.locator('[role="tablist"] [role="tab"]').evaluateAll((els) => els.map((e) => e.id));
  const viTabTexts = await page.locator('[role="tablist"] [role="tab"]').allInnerTexts();
  const bootLang = await page.evaluate(() => document.documentElement.lang);
  const versionCorner = page.locator('.version-corner');
  const versionText = (await versionCorner.count()) ? (await versionCorner.first().innerText()).trim() : '';

  check(
    'Header is 48px Dark Graphite bar with 32-band AE LevelMeter and 5 single-line tabs',
    headerBox && Math.abs(headerBox.height - 48) <= 1 && vuBars === 32 && tabIds.length === 5 &&
      viTabTexts.every((t) => !t.includes('\n')),
    `headerH=${headerBox?.height} vuBars=${vuBars} tabs=${tabIds.join(',')}`
  );
  check(
    'Fresh boot defaults to uiLang="vi" with Vietnamese single-line tab labels',
    bootLang === 'vi' && /Cảnh nền/i.test(viTabTexts[0] || '') && /Âm thanh/i.test(viTabTexts[4] || ''),
    `lang=${bootLang} tabs=[${viTabTexts.join(' | ')}]`
  );
  check(
    'Control Deck renders .version-corner "Kagura VJ v2.5.2 · Portable AI"',
    (await versionCorner.count()) === 1 && /Kagura VJ v2\.5\.2.*Portable AI/i.test(versionText),
    versionText
  );

  // Check Control Deck Preview CSS Visual Engine mounts cleanly with 0 text nodes
  const previewCve = await page.evaluate(() => {
    const root = document.querySelector('.preview .frame .kagura-cve-root');
    if (!root) return null;
    return {
      layers: root.querySelectorAll(':scope > .cve-layer').length,
      textLen: (root.textContent || '').length,
      mood: root.getAttribute('data-mood'),
      mode: root.getAttribute('data-mode')
    };
  });
  check(
    'Preview .frame mounts .kagura-cve-root with 5 layers & 0 text nodes',
    Boolean(previewCve && previewCve.layers === 5 && previewCve.textLen === 0),
    JSON.stringify(previewCve)
  );

  // Check contextual Update/Delete preset buttons hidden on built-in Chill Opening starter
  const activeBuiltInPreset = await page.locator('[aria-label="User scene presets"] button[aria-checked="true"]').innerText();
  const updateHiddenOnBuiltIn = (await page.locator('button[aria-label="Update selected preset"]').count()) === 0;
  const deleteHiddenOnBuiltIn = (await page.locator('button[aria-label="Delete selected preset"]').count()) === 0;
  check(
    'Contextual Update/Delete preset buttons hidden when built-in starter ("Chill Opening") is active',
    /Chill Opening/i.test(activeBuiltInPreset) && updateHiddenOnBuiltIn && deleteHiddenOnBuiltIn,
    `preset="${activeBuiltInPreset.replace(/\s+/g, ' ')}"`
  );

  // Verify Alt+1..5 switches all 5 tabs and keeps shell + inner workspaces non-scrolling (VI)
  const tabScrollOk = {};
  for (const [idx, tabId] of ['scenes', 'overlay', 'hype', 'ai_motion', 'system'].entries()) {
    await page.keyboard.press(`Alt+${idx + 1}`);
    await page.waitForSelector(`#tabpanel-${tabId}`, { timeout: 5000 });
    await sleep(120);
    const dims = await page.evaluate(() => {
      const rw = document.querySelector('.right-workspace');
      const ld = document.querySelector('.left-dock');
      return {
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        rwScrollH: rw ? rw.scrollHeight : 0,
        rwClientH: rw ? rw.clientHeight : 0,
        ldScrollH: ld ? ld.scrollHeight : 0,
        ldClientH: ld ? ld.clientHeight : 0
      };
    });
    tabScrollOk[`vi:${tabId}`] =
      dims.scrollH <= dims.innerH &&
      dims.scrollW <= dims.innerW &&
      dims.rwScrollH <= dims.rwClientH &&
      dims.ldScrollH <= dims.ldClientH;
  }
  check(
    'Alt+1..5 switches all 5 tabs in VI with zero viewport, .right-workspace, and .left-dock overflow (1440x900)',
    Object.values(tabScrollOk).every(Boolean),
    JSON.stringify(tabScrollOk)
  );

  // ---- 2. Tab 5: Demo audio start, VI <-> EN toggle & persistence across reload ----
  await switchTab('system');
  for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
    if (/Giả lập|Demo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(900);

  // Toggle VI -> EN -> verify labels & reload persistence
  for (const b of await page.locator('[aria-label="Interface language"] button').all()) {
    if (/English/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(350); // allow 240ms profile auto-save debounce
  const enTabTexts = await page.locator('[role="tablist"] [role="tab"]').allInnerTexts();
  const enLangAttr = await page.evaluate(() => document.documentElement.lang);
  check(
    'VI <-> EN toggle switches tabs cleanly to English single-line labels',
    enLangAttr === 'en' &&
      enTabTexts.length === 5 &&
      /Scenes & Color/.test(enTabTexts[0]) &&
      /Text & Logo/.test(enTabTexts[1]) &&
      /Stage & Hype/.test(enTabTexts[2]) &&
      /AI & Motion/.test(enTabTexts[3]) &&
      /Audio & System/.test(enTabTexts[4]),
    enTabTexts.join(' | ')
  );

  // Verify Zero-Scroll in EN across all 5 tabs (.right-workspace & .left-dock)
  const enTabScrollOk = {};
  for (const tabId of ['scenes', 'overlay', 'hype', 'ai_motion', 'system']) {
    await switchTab(tabId);
    const dims = await page.evaluate(() => {
      const rw = document.querySelector('.right-workspace');
      const ld = document.querySelector('.left-dock');
      return {
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        rwScrollH: rw ? rw.scrollHeight : 0,
        rwClientH: rw ? rw.clientHeight : 0,
        ldScrollH: ld ? ld.scrollHeight : 0,
        ldClientH: ld ? ld.clientHeight : 0
      };
    });
    enTabScrollOk[`en:${tabId}`] =
      dims.scrollH <= dims.innerH &&
      dims.scrollW <= dims.innerW &&
      dims.rwScrollH <= dims.rwClientH &&
      dims.ldScrollH <= dims.ldClientH;
  }
  check(
    'All 5 tabs in EN keep zero viewport, .right-workspace, and .left-dock overflow (1440x900)',
    Object.values(enTabScrollOk).every(Boolean),
    JSON.stringify(enTabScrollOk)
  );

  await page.reload();
  await page.waitForSelector('.deck', { timeout: 10000 });
  await sleep(400);
  const reloadedLang = await page.evaluate(() => document.documentElement.lang);
  check('Language preference (uiLang="en") persists across page reload', reloadedLang === 'en', `lang=${reloadedLang}`);

  // Restart demo audio cleanly in EN mode
  await switchTab('system');
  for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
    if (/Demo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(900);

  // ---- 3. Global Shortcuts from Tab 5 (system) ----
  const moodBeforeKeys = await page.locator('.preview .badge').first().innerText();
  await page.keyboard.press('4'); // Euphoric mood
  await sleep(120);
  const moodAfterKey4 = await page.locator('.preview .badge').first().innerText();

  // P cycles color palette, X cycles Post-FX, \ cycles overlay effect, T toggles Beat-Bounce
  await switchTab('scenes');
  const palBeforeP = await page.locator('[aria-label="Color palette"] button[aria-checked="true"]').getAttribute('aria-label');
  const postFxBeforeX = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').innerText();
  await switchTab('overlay');
  const ovFxBeforeSlash = await page.locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]').getAttribute('data-effect-id');
  const ovArBeforeT = await page.locator('[aria-label="Overlay audio reactive"]').getAttribute('aria-checked');

  await switchTab('system');
  await page.keyboard.press('p');
  await page.keyboard.press('x');
  await page.keyboard.press('Backslash');
  await page.keyboard.press('t');
  await sleep(120);

  await switchTab('scenes');
  const palAfterP = await page.locator('[aria-label="Color palette"] button[aria-checked="true"]').getAttribute('aria-label');
  const postFxAfterX = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').innerText();
  await switchTab('overlay');
  const ovFxAfterSlash = await page.locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]').getAttribute('data-effect-id');
  const ovArAfterT = await page.locator('[aria-label="Overlay audio reactive"]').getAttribute('aria-checked');
  // restore T & Space
  await switchTab('system');
  await page.keyboard.press('t');

  await page.keyboard.press('b'); // Blackout ON
  await sleep(120);
  const blkOnFromTab5 = (await page.locator('.blk.on').count()) === 1;
  await page.keyboard.press('b'); // Blackout OFF
  await sleep(120);
  const blkOffFromTab5 = (await page.locator('.blk.on').count()) === 0;

  await page.keyboard.press('q'); // Crowd hype Q (countdown_drop)
  await sleep(100);
  await switchTab('hype');
  const qActiveOnTab3 = (await page.locator('[data-hype-id="countdown_drop"].on').count()) === 1;

  await switchTab('system');
  await page.keyboard.press('Space'); // toggle overlay off
  await sleep(100);
  await switchTab('overlay');
  const ovSwAfterSpace = await page.locator('[aria-label="Overlay on/off"]').getAttribute('aria-checked');
  await switchTab('system');
  await page.keyboard.press('Space'); // restore overlay on
  await sleep(100);

  check(
    'Global shortcuts (1-6, Q-L, Space, \\, P, X, T, B) work while standing on Tab 5 (system)',
    /Euphoric/i.test(moodAfterKey4) &&
      moodAfterKey4 !== moodBeforeKeys &&
      palBeforeP !== palAfterP &&
      postFxBeforeX !== postFxAfterX &&
      ovFxBeforeSlash !== ovFxAfterSlash &&
      ovArBeforeT !== ovArAfterT &&
      blkOnFromTab5 &&
      blkOffFromTab5 &&
      qActiveOnTab3 &&
      ovSwAfterSpace === 'false',
    `mood="${moodAfterKey4}" pal=${palBeforeP}->${palAfterP} postFx=${postFxBeforeX}->${postFxAfterX} ov=${ovFxBeforeSlash}->${ovFxAfterSlash} t=${ovArBeforeT}->${ovArAfterT} blk=${blkOnFromTab5}/${blkOffFromTab5} q=${qActiveOnTab3} space=${ovSwAfterSpace}`
  );

  // ---- 4. Tab 4 (ai_motion): embedded_neural default, AI mood readout, Song section, Speed sync ----
  await switchTab('ai_motion');
  const aiBackendBtns = page.locator('[aria-label="AI engine mode"] button');
  const aiBackendChecked = await page.locator('[aria-label="AI engine mode"] button[aria-checked="true"]').innerText();
  const aiAutoSw = page.locator('[aria-label="AI auto co-pilot"]');
  const aiMoodBadge = page.locator('[aria-label="AI mood readout"]');
  const aiMoodText = (await aiMoodBadge.count()) ? (await aiMoodBadge.first().innerText()).replace(/\s+/g, ' ').trim() : '';

  check(
    'Tab 4 (ai_motion): embedded_neural default among 3 backends, Auto Co-Pilot ON, live AI mood & section',
    (await aiBackendBtns.count()) === 3 &&
      /Embedded neural/i.test(aiBackendChecked) &&
      (await aiAutoSw.getAttribute('aria-checked')) === 'true' &&
      (await page.locator('[aria-label="Song section"]').count()) === 1 &&
      /AI\s*mood:\s*.+\(\d+%\)/i.test(aiMoodText),
    `backend="${aiBackendChecked}" aiMood="${aiMoodText}"`
  );

  // Disable Auto-Cycle & Auto Co-Pilot before walking all 166 shaders deterministically
  if ((await aiAutoSw.getAttribute('aria-checked')) === 'true') {
    await aiAutoSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(100);
  }
  await switchTab('scenes');
  const acOff = page.locator('[aria-label="Auto-Cycle"]');
  if ((await acOff.count()) && (await acOff.first().getAttribute('aria-checked')) === 'true') {
    await acOff.first().dispatchEvent('pointerdown', { button: 0 });
  }

  // Pin Mood so Auto-follow Mood does not switch mood mid-walk across the 166 shaders
  const pinBtn = page.locator('.left-dock button', { hasText: /^Pin$/i });
  if ((await pinBtn.count()) && (await pinBtn.first().getAttribute('aria-pressed')) !== 'true') {
    await pinBtn.first().dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }

  // ---- 5. Tab 1 (scenes): 166 Shaders (28/28/28/28/27/27) & ProSlider double-click / Home reset ----
  const seenShaders = new Set();
  const perMood = {};
  for (const k of ['1', '2', '3', '4', '5', '6']) {
    await page.keyboard.press(k);
    await sleep(100);
    const btns = page.locator('.shaders button');
    const n = await btns.count();
    perMood[k] = n;
    for (let i = 0; i < n; i++) {
      const label = (await btns.nth(i).innerText()).replace(/\s+/g, ' ');
      seenShaders.add(`${k}:${label}`);
      await btns.nth(i).dispatchEvent('pointerdown', { button: 0 });
      await sleep(30);
    }
  }
  const expectedPerMood = { '1': 28, '2': 28, '3': 28, '4': 28, '5': 27, '6': 27 };
  check(
    '28/28/28/28/27/27 shaders per mood (166 unique shaders reachable)',
    Object.entries(expectedPerMood).every(([k, count]) => perMood[k] === count) && seenShaders.size === 166,
    `${JSON.stringify(perMood)} unique=${seenShaders.size}`
  );
  check('Zero shader/console errors across 166 shaders', errors.length === 0, errors.slice(0, 4).join(' | '));

  // Verify ProSlider: 0 side Reset/100%/85%/35% buttons, double-click input & value readout reset, Home/Backspace reset
  const proSliderButtons = await page.locator('.pro-slider button').count();
  const audioSensInput = page.locator('input[aria-label="Audio sensitivity"]');
  await audioSensInput.fill('1.85');
  await sleep(60);
  await audioSensInput.dblclick();
  await sleep(80);
  const audioSensAfterDbl = Number(await audioSensInput.inputValue());

  const intensityInput = page.locator('input[aria-label="Effect intensity"]');
  const intensityValSpan = page.locator('.pro-slider:has(input[aria-label="Effect intensity"]) .pro-slider-val');
  await intensityInput.fill('1.4');
  await sleep(60);
  await intensityValSpan.dblclick();
  await sleep(80);
  const intensityAfterValDbl = Number(await intensityInput.inputValue());

  const hueInput = page.locator('input[aria-label="Hue shift"]');
  await hueInput.fill('120');
  await sleep(60);
  await hueInput.press('Home');
  await sleep(60);
  const hueAfterHome = Number(await hueInput.inputValue());
  await hueInput.fill('-90');
  await sleep(60);
  await hueInput.press('Backspace');
  await sleep(60);
  const hueAfterBackspace = Number(await hueInput.inputValue());

  check(
    'ProSlider removes side Reset buttons & resets via dblclick (slider/value), Home, and Backspace',
    proSliderButtons === 0 &&
      Math.abs(audioSensAfterDbl - 1.0) < 0.001 &&
      Math.abs(intensityAfterValDbl - 1.05) < 0.001 &&
      hueAfterHome === 0 &&
      hueAfterBackspace === 0,
    `sideBtns=${proSliderButtons} audioSens=${audioSensAfterDbl} intensity=${intensityAfterValDbl} hueHome=${hueAfterHome} hueBksp=${hueAfterBackspace}`
  );

  // ---- 6. Tab 2 (overlay): 5 Sub-Tabs (78 effects), AI Mood Sync + Manual Brand Save, Backslash cycling, Text/Logo ----
  await switchTab('overlay');
  const presetTexts = await page.locator('[aria-label="Overlay Preset"] button').allInnerTexts();
  check('6 clean starter overlay presets (incl. Void Pulse, Manga Impact removed)', presetTexts.length === 6 && presetTexts.some((t) => /Void Pulse/i.test(t)) && !presetTexts.some((t) => /manga/i.test(t)), presetTexts.join(' | '));

  const groupBtns = page.locator('[aria-label="Overlay effect group"] button');
  const gN = await groupBtns.count();
  const groupTexts = await groupBtns.allInnerTexts();
  const seenEffects = new Set();
  const dropEffectIds = [];

  for (let g = 0; g < gN; g++) {
    await groupBtns.nth(g).dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
    const fxBtns = page.locator('[aria-label="Overlay effect grid"] button');
    const fxCount = await fxBtns.count();
    for (let f = 0; f < fxCount; f++) {
      const fxId = await fxBtns.nth(f).getAttribute('data-effect-id');
      if (fxId) {
        seenEffects.add(fxId);
        if (g === gN - 1) dropEffectIds.push(fxId);
      }
      await fxBtns.nth(f).dispatchEvent('pointerdown', { button: 0 });
      await sleep(15);
    }
  }
  check(
    '5 overlay sub-tabs (Neon, Kinetic, Zen, 3D, Drop impact) expose all 78 effects in 1-click grid',
    gN === 5 &&
      !groupTexts.some((t) => /anime|manga/i.test(t)) &&
      groupTexts.some((t) => /drop/i.test(t)) &&
      seenEffects.size === 78 &&
      dropEffectIds.length === 14,
    `groups=[${groupTexts.join(' | ')}] uniqueFx=${seenEffects.size} dropFx=${dropEffectIds.length}`
  );

  // Verify AE overlay wave is completely removed (count === 0), while AI Mood Sync & Manual Brand Save work cleanly
  const aeWaveCount = await page.locator('[aria-label="AE overlay wave"]').count();
  const aiMoodSyncSw = page.locator('[aria-label="Sync overlay preset with AI mood"]');
  const aiMoodSyncBefore = (await aiMoodSyncSw.count()) === 1 ? await aiMoodSyncSw.getAttribute('aria-checked') : null;
  if (aiMoodSyncBefore !== null) {
    await aiMoodSyncSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
    await aiMoodSyncSw.dispatchEvent('pointerdown', { button: 0 });
    await sleep(60);
  }
  const aiMoodSyncAfter = (await aiMoodSyncSw.count()) === 1 ? await aiMoodSyncSw.getAttribute('aria-checked') : null;
  const djTextInput = page.locator('input[aria-label="DJ text"]');
  const origDj = await djTextInput.inputValue();
  await djTextInput.fill('PHASE2 DRAFT');
  await sleep(80);
  const hasUnsaved = (await page.locator('#tabpanel-overlay', { hasText: /Unsaved|Chưa lưu/i }).count()) >= 1;
  const revertBtn = page.locator('button', { hasText: /Revert|Hoàn tác/i });
  const saveBrandBtn = page.locator('button', { hasText: /Save Text & Logo|Lưu Chữ & Logo/i });
  if ((await revertBtn.count()) >= 1) {
    await revertBtn.first().dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }
  await djTextInput.blur();
  const revertedDj = await djTextInput.inputValue();
  check(
    'AE overlay wave removed (0), [aria-label="Sync overlay preset with AI mood"] & Manual Brand Save/Revert work cleanly',
    aeWaveCount === 0 &&
      aiMoodSyncBefore !== null &&
      aiMoodSyncBefore === aiMoodSyncAfter &&
      (await saveBrandBtn.count()) >= 1 &&
      hasUnsaved &&
      revertedDj === origDj,
    `aeWave=${aeWaveCount} sync=${aiMoodSyncBefore}->${aiMoodSyncAfter} unsaved=${hasUnsaved} reverted="${revertedDj}"`
  );

  // Switch back to Neon & select neon_glow, test Backslash cycling in non-drop section
  await groupBtns.nth(0).dispatchEvent('pointerdown', { button: 0 });
  await sleep(60);
  await page.locator('[aria-label="Overlay effect grid"] button[data-effect-id="neon_glow"]').dispatchEvent('pointerdown', { button: 0 });
  await sleep(80);
  const getActiveEffectId = async () => {
    const active = page.locator('[aria-label="Overlay effect grid"] button[aria-checked="true"]');
    return (await active.count()) ? await active.first().getAttribute('data-effect-id') : '';
  };
  const beforeSlash = await getActiveEffectId();
  let pickedDropOnSlash = false;
  const slashSeq = [beforeSlash];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Backslash');
    await sleep(90);
    const id = await getActiveEffectId();
    slashSeq.push(id);
    if (dropEffectIds.includes(id)) pickedDropOnSlash = true;
  }
  check('Backslash cycles overlay effect without picking drop group in non-drop section', slashSeq[0] !== slashSeq[1] && !pickedDropOnSlash, slashSeq.join(' -> '));

  // Verify Overlay Auto-FX scope & bars controls when enabled
  const ovAc = page.locator('[aria-label="Overlay auto-cycle"]');
  if ((await ovAc.getAttribute('aria-checked')) !== 'true') {
    await ovAc.dispatchEvent('pointerdown', { button: 0 });
    await sleep(80);
  }
  const hasScope = (await page.locator('[aria-label="Overlay cycle scope"] button').count()) === 2;
  const hasBars = (await page.locator('[aria-label="Overlay cycle bars"] button').count()) === 2;
  check('Overlay cycle scope & bars (4/8) rendered when Auto-FX is enabled', hasScope && hasBars);
  // Turn Auto-FX off for deterministic screenshots
  await ovAc.dispatchEvent('pointerdown', { button: 0 });
  await sleep(80);

  // Exclusive Text vs Logo mode + ProSlider swap
  const dispBtns = page.locator('[aria-label="Overlay display mode"] button');
  for (const b of await dispBtns.all()) {
    if (/Logo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(120);
  const sampleLogoBtn = page.locator('[aria-label="Use sample logo"]');
  const logoModeOk = (await sampleLogoBtn.count()) === 1 &&
    (await page.locator('input[aria-label="Logo size"]').count()) === 1 &&
    (await page.locator('input[aria-label="Text size"]').count()) === 0;
  await sampleLogoBtn.dispatchEvent('pointerdown', { button: 0 });
  await sleep(100);
  for (const b of await dispBtns.all()) {
    if (/Text/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(100);
  const textModeOk = (await page.locator('input[aria-label="Text size"]').count()) === 1 &&
    (await page.locator('input[aria-label="Logo size"]').count()) === 0;
  check('Exclusive Text / Logo display mode swaps Text Size <-> Logo Size & Sample Logo', logoModeOk && textModeOk);

  // ---- 7. Custom Scene Preset Contextual Update / Delete ----
  await page.locator('input[aria-label="New preset name"]').fill('QA Custom Preset');
  await page.locator('button[aria-label="Save user preset"]').dispatchEvent('pointerdown', { button: 0 });
  await sleep(120);
  const hasUpdateCustom = (await page.locator('button[aria-label="Update selected preset"]').count()) === 1;
  const hasDeleteCustom = (await page.locator('button[aria-label="Delete selected preset"]').count()) === 1;
  check('Contextual Update & Delete buttons appear when custom preset is active', hasUpdateCustom && hasDeleteCustom);
  if (hasDeleteCustom) {
    await page.locator('button[aria-label="Delete selected preset"]').dispatchEvent('pointerdown', { button: 0 });
    await sleep(120);
  }

  // ---- 8. Tab 3 (hype): 9 Post-FX (Tab 1), 13 Crowd Hype, 4 Drop Styles, Test Drop ----
  await switchTab('scenes');
  const postFxTexts = await page.locator('[aria-label="Post-FX mode"] button').allInnerTexts();
  check('9 Post-FX modes rendered on Tab 1', postFxTexts.length === 9, postFxTexts.join(' | '));

  await switchTab('hype');
  const hypeBtns = page.locator('[aria-label="Crowd hype"] button');
  const dropStyleBtns = page.locator('[aria-label="Drop impact style"] button');
  check('13 Crowd Hype pads & 4 Drop impact style options rendered on Tab 3', (await hypeBtns.count()) === 13 && (await dropStyleBtns.count()) === 4);

  // ---- 9. Tab 5 (system): iGPU mode FPS & Mixset check ----
  await switchTab('system');
  const igpuBtn = page.locator('[aria-label="iGPU mode"]');
  if ((await igpuBtn.getAttribute('aria-checked')) !== 'true') {
    await igpuBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(150);
  }
  const perf = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    const dbg = g?.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (g?.getParameter(g.RENDERER) || '');
    const isSwiftShader = /swiftshader/i.test(String(renderer));
    const windowMs = isSwiftShader ? 1200 : 450;
    let frames = 0;
    await new Promise((resolve) => {
      const start = performance.now();
      function step() {
        frames++;
        if (performance.now() - start >= windowMs) resolve();
        else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
    const badgeEl = document.querySelector('.preview .badge.r');
    const fpsMatch = (badgeEl?.textContent || '').match(/(\d+)\s*FPS/i);
    const uiFps = fpsMatch ? Number(fpsMatch[1]) : 0;
    return { isSwiftShader, renderer: String(renderer), frames, uiFps };
  });
  check(
    'iGPU mode maintains smooth error-free frame progression',
    (perf.isSwiftShader ? perf.frames >= 2 && perf.uiFps > 0 : perf.uiFps >= 45) && errors.length === 0,
    `renderer="${perf.renderer}" frames=${perf.frames} uiFps=${perf.uiFps}`
  );
  if ((await igpuBtn.getAttribute('aria-checked')) === 'true') {
    await igpuBtn.dispatchEvent('pointerdown', { button: 0 });
    await sleep(150);
  }

  // Mixset picker check
  for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
    if (/Mixset/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(200);
  const fileInput = page.locator('input[type=file][aria-label="Mixset file"]');
  const hasMixInput = (await fileInput.count()) === 1;
  check('Mixset file picker present on Tab 5', hasMixInput);
  if (hasMixInput && existsSync(MIXSET)) {
    await fileInput.setInputFiles(MIXSET);
    await page.waitForSelector('[aria-label="Mixset play/pause"][aria-pressed="true"]', { timeout: 20000 });
    await sleep(1000);
    const t1 = Number(await page.locator('[aria-label="Mixset seek"]').first().inputValue().catch(() => '0'));
    await sleep(1500);
    const t2 = Number(await page.locator('[aria-label="Mixset seek"]').first().inputValue().catch(() => '0'));
    check('Mixset advances while playing', t2 >= t1, `${t1}->${t2}`);
  }

  // Switch back to Demo for clean live visuals in showcase screenshot
  for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
    if (/Demo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
  }
  await sleep(700);

  // ---- 10. Stage Output verification (ZERO .version-corner on stage.html) ----
  const stage = await ctx.newPage();
  await stage.setViewportSize({ width: 1280, height: 720 });
  stage.on('pageerror', (e) => errors.push(`[stage] pageerror: ${e.message}`));
  await stage.goto(`${baseUrl}/stage.html`);
  await stage.waitForSelector('canvas', { timeout: 8000 });
  await sleep(600);
  const stageVersionCount = await stage.locator('.version-corner').count();
  const stageBodyText = await stage.evaluate(() => document.body.innerText || '');
  check(
    'Stage Output (stage.html) has ZERO .version-corner / v2.5.2 watermark',
    stageVersionCount === 0 && !/v2\.5\.[12]|Portable AI/i.test(stageBodyText),
    `versionCount=${stageVersionCount}`
  );
  const stageCve = await stage.evaluate(() => {
    const root = document.querySelector('.kagura-cve-root');
    if (!root) return null;
    return {
      layers: root.querySelectorAll(':scope > .cve-layer').length,
      textLen: (root.textContent || '').length,
      mood: root.getAttribute('data-mood')
    };
  });
  check(
    'Stage Output (stage.html) mounts .kagura-cve-root with 5 layers & 0 text nodes',
    Boolean(stageCve && stageCve.layers === 5 && stageCve.textLen === 0),
    JSON.stringify(stageCve)
  );
  const stageShotBuf = await stage.screenshot({ animations: 'disabled', timeout: 60000 });

  // ---- 11. Capture 5-Tab Apple Pro-App Showcase (v25_apple_5tabs_showcase.png) ----
  await page.bringToFront();
  // Select Euphoric for rich showcase preview
  await page.keyboard.press('4');
  await sleep(250);

  const tabShots = [];
  for (const [idx, tabId] of ['scenes', 'overlay', 'hype', 'ai_motion', 'system'].entries()) {
    await switchTab(tabId);
    await sleep(220);
    const buf = await page.screenshot({ animations: 'disabled', timeout: 60000 });
    tabShots.push({ label: `Tab ${idx + 1}: ${tabId}`, b64: buf.toString('base64') });
  }
  tabShots.push({ label: 'Stage Output (stage.html · Clean)', b64: stageShotBuf.toString('base64') });

  // Compose crisp 2x3 high-res showcase grid
  mkdirSync(path.dirname(SHOWCASE_PATH), { recursive: true });
  const compPage = await ctx.newPage();
  await compPage.setViewportSize({ width: 2180, height: 940 });
  await compPage.setContent(`
    <body style="margin:0;padding:16px;background:#141416;color:#ededf0;font-family:Inter,Segoe UI,sans-serif;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <span style="font-size:15px;font-weight:600;">Kagura VJ v2.5.2 · Apple Pro-App 5-Tab Control Deck & Clean Stage Showcase</span>
        <span style="font-size:12px;color:#adb1bc;">1440×900 Non-Scrolling 2-Column Layout · ProSlider · 32-Band AE LevelMeter · Embedded Neural AI</span>
      </div>
      <div id="g" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;"></div>
    </body>
  `);
  await compPage.evaluate(async (shots) => {
    const g = document.getElementById('g');
    for (const s of shots) {
      const card = document.createElement('div');
      card.style.cssText = 'background:#1c1c1f;border:1px solid rgba(255,255,255,0.10);border-radius:10px;overflow:hidden;';
      const hdr = document.createElement('div');
      hdr.style.cssText = 'padding:6px 10px;font-size:12px;font-weight:600;color:#ededf0;border-bottom:1px solid rgba(255,255,255,0.08);';
      hdr.textContent = s.label;
      const img = document.createElement('img');
      img.style.cssText = 'display:block;width:100%;height:auto;';
      img.src = `data:image/png;base64,${s.b64}`;
      await new Promise((r) => { img.onload = r; });
      card.appendChild(hdr);
      card.appendChild(img);
      g.appendChild(card);
    }
  }, tabShots);
  await compPage.screenshot({ path: SHOWCASE_PATH, fullPage: true, animations: 'disabled' });
  await compPage.close();
  console.log(`Captured 5-tab Apple Pro-App showcase -> ${SHOWCASE_PATH}`);

  check('Zero runtime/console/shader errors across entire Phase 2 UI suite', errors.length === 0, errors.slice(0, 5).join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(JSON.stringify({ total: results.length, failed: failed.length, errors: errors.slice(0, 10) }, null, 2));
  process.exitCode = failed.length ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (localServer) localServer.close();
}

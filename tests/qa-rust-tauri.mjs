import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = 'D:\\Antigravity Project\\kagura-vj-rust';
const DIST = path.join(ROOT, 'dist');
const EXE_RELEASE = 'D:\\AI-Rust-Hub\\rust\\target-kagura\\release\\kagura-vj.exe';
const EXE_LOCAL = path.join(ROOT, 'kagura-vj.exe');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Native Rust .exe Smoke Test (--smoke-test)
const exePath = existsSync(EXE_LOCAL) ? EXE_LOCAL : EXE_RELEASE;
check('Native Rust kagura-vj.exe exists', existsSync(exePath), exePath);

if (existsSync(exePath)) {
  const szMb = (statSync(exePath).size / (1024 * 1024)).toFixed(2);
  check('Native Rust kagura-vj.exe non-empty PE binary', statSync(exePath).size > 500_000, `${szMb} MB`);

  const smoke = await new Promise((resolve) => {
    const proc = spawn(exePath, ['--smoke-test'], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      proc.kill();
      resolve({ code: -1, out, err: err + '\nTIMEOUT' });
    }, 25000);
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });

  check(
    'Native Rust .exe --smoke-test exits 0',
    smoke.code === 0,
    `code=${smoke.code} out=${smoke.out.trim().replace(/\s+/g, ' ')} ${smoke.err ? 'err=' + smoke.err.trim() : ''}`
  );
  check(
    'Native Rust cpal + rustfft + embedded dist UI verified live',
    smoke.out.includes('KAGURA_RUST_SMOKE_OK') &&
      smoke.out.includes('ui_mounted=true') &&
      !smoke.out.includes('localhost:5173'),
    smoke.out.trim().split('\n')[0] || ''
  );
}

// 2. Serve built dist/ over lightweight local HTTP server to test Tauri v2 IPC bridge & v2.5.2 UI
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

const server = http.createServer(async (req, res) => {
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

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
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

const pageErrors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  const calls = [];
  const callbacks = new Map();
  const listeners = new Map();
  let nextId = 1;

  window.__mock_ai_config__ = {
    backend: 'embedded_neural',
    profile: 'melodic',
    ollamaModel: 'llama3.2:latest',
    vramSaver: true,
    autoCoPilot: true
  };

  window.__KAGURA_TEST_CALLS__ = calls;
  window.__KAGURA_EMIT_TAURI__ = (event, payload) => {
    const list = listeners.get(event) || [];
    for (const handlerId of list) {
      const fn = callbacks.get(handlerId);
      if (fn) fn({ event, id: handlerId, payload });
    }
  };

  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (event, eventId) => {
      const list = listeners.get(event) || [];
      listeners.set(event, list.filter((x) => x !== eventId));
    }
  };

  window.__TAURI_INTERNALS__ = {
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { windowLabel: 'main', label: 'main' }
    },
    transformCallback: (cb, once = false) => {
      const id = nextId++;
      callbacks.set(id, (data) => {
        if (once) callbacks.delete(id);
        if (cb) cb(data);
      });
      return id;
    },
    unregisterCallback: (id) => {
      callbacks.delete(id);
    },
    convertFileSrc: (filePath, protocol = 'asset') =>
      `http://${protocol}.localhost/${encodeURIComponent(filePath)}`,
    invoke: async (cmd, args = {}) => {
      calls.push({ cmd, args });
      if (cmd === 'plugin:event|listen') {
        const arr = listeners.get(args.event) || [];
        arr.push(args.handler);
        listeners.set(args.event, arr);
        return args.handler;
      }
      if (cmd === 'plugin:event|unlisten') {
        const arr = listeners.get(args.event) || [];
        listeners.set(args.event, arr.filter((x) => x !== args.eventId));
        return null;
      }
      if (cmd === 'ping_rust') return 'kagura-rust-v2';
      if (cmd === 'list_audio_devices') {
        return [
          { id: 'loopback:0:Speakers (Realtek WASAPI)', label: 'Speakers (Realtek WASAPI)', kind: 'loopback', isDefault: true },
          { id: 'loopback:1:HDMI Stage Out', label: 'HDMI Stage Out', kind: 'loopback', isDefault: false },
          { id: 'input:0:Pioneer DJM-900NXS2 Line-In', label: 'Pioneer DJM-900NXS2 Line-In', kind: 'input', isDefault: true }
        ];
      }
      if (cmd === 'start_rust_audio') {
        return {
          running: true,
          mode: args.mode || 'demo',
          deviceId: args.deviceId || null,
          sampleRate: 48000,
          backend: 'cpal-wasapi'
        };
      }
      if (cmd === 'open_stage') return true;
      if (cmd === 'toggle_stage_fullscreen') return true;
      if (cmd === 'set_stage_fullscreen') return Boolean(args.fullscreen);
      if (cmd === 'close_stage') return true;
      if (cmd === 'plugin:window|is_fullscreen') return false;
      if (cmd === 'plugin:window|start_dragging') return null;
      if (cmd === 'get_cached_stage_state') return null;
      if (cmd === 'load_user_profile') {
        const raw = window.sessionStorage.getItem('__mock_disk_profile__');
        return raw ? JSON.parse(raw) : null;
      }
      if (cmd === 'save_user_profile') {
        window.sessionStorage.setItem('__mock_disk_profile__', JSON.stringify(args.profile));
        return 'D:\\Antigravity Project\\kagura-vj-rust\\kagura-settings.json';
      }
      if (cmd === 'get_ai_status' || cmd === 'set_ai_config' || cmd === 'wake_local_ollama') {
        if (cmd === 'set_ai_config' && args.config) {
          window.__mock_ai_config__ = { ...window.__mock_ai_config__, ...args.config };
        }
        const cfg = args.config || window.__mock_ai_config__ || {
          backend: 'embedded_neural',
          profile: 'melodic',
          ollamaModel: 'llama3.2:latest',
          vramSaver: true,
          autoCoPilot: true
        };
        const activeModel =
          cfg.backend === 'embedded_neural'
            ? 'embedded-neural-v1'
            : cfg.backend === 'acoustic_fast'
              ? 'kagura-acoustic-v2'
              : cfg.ollamaModel || 'llama3.2:latest';
        return {
          ollamaReachable: true,
          availableModels: ['llama3.2:latest'],
          activeModel,
          cacheHits: 2,
          totalInferences: 5,
          lastLatencyMs: cfg.backend === 'embedded_neural' ? 0.12 : 14,
          config: cfg
        };
      }
      if (cmd === 'request_ai_scene') {
        const sec = args.dsp?.songSection || 'drop';
        const isDrop = sec === 'drop';
        const cfg = window.__mock_ai_config__ || { backend: 'embedded_neural' };
        const generator =
          cfg.backend === 'embedded_neural'
            ? 'embedded-neural-v1'
            : cfg.backend === 'acoustic_fast'
              ? 'kagura-acoustic-v2'
              : 'ollama:llama3.2:latest / 4GB-saver';
        return {
          mood: isDrop ? 'action' : 'euphoric',
          shaderId: isDrop ? 'action_02' : 'euphoric_03',
          paletteId: isDrop ? 'hinokami' : 'secret_sky',
          postFxMode: isDrop ? 'drop_warp' : 'bloom',
          overlayEffect: isDrop ? 'drop_supernova' : 'neon_glow',
          intensity: 1.0,
          bgBounce: 1.0,
          arc: isDrop ? 'euphoric_release' : 'warm_rise',
          section: sec,
          generator,
          latencyMs: cfg.backend === 'embedded_neural' ? 0.12 : 14,
          reasonVi: isDrop
            ? '[DROP BÙNG NỔ] Dồn hiệu ứng drop_warp + drop_supernova vào Drop, giữ nguyên thanh kéo'
            : '[CAO TRÀO / CHORUS] Chuyển cảnh cao trào euphoric_03 (128 BPM), giữ nguyên thanh kéo'
        };
      }
      return null;
    }
  };
});

const page = await ctx.newPage();
page.on('pageerror', (e) => pageErrors.push(e.message));

const switchTab = async (idx) => {
  const tab = page.locator('[role="tablist"] [role="tab"]').nth(idx);
  await tab.dispatchEvent('pointerdown', { button: 0 });
  await sleep(120);
};

await page.goto(`${baseUrl}/control.html`);
await page.waitForSelector('.deck', { timeout: 10000 });
await sleep(500);

// 2a. Verify Control-Deck-only version-corner label
const versionCorner = page.locator('.version-corner');
const versionCornerText = (await versionCorner.count()) ? (await versionCorner.first().innerText()).trim() : '';
check(
  'Control Deck renders fixed .version-corner "Kagura VJ v2.5.2 · Portable AI"',
  (await versionCorner.count()) === 1 && /Kagura VJ v2\.5\.2.*Portable AI/i.test(versionCornerText),
  versionCornerText
);

// 2b. Verify fresh-boot defaults: uiLang='vi', Chill Opening (clean starter), embedded_neural
const tabTextsBoot = await page.locator('[role="tablist"] [role="tab"]').allInnerTexts();
const bootActivePreset = await page.locator('[aria-label="User scene presets"] button[aria-checked="true"]').allInnerTexts();
const bootActiveMood = await page.locator('.moods button[aria-pressed="true"]').allInnerTexts();
const bootActiveShader = await page.locator('.shaders button[aria-pressed="true"]').allInnerTexts();
const bootDark02Pressed = await page.locator('.shaders button').nth(1).getAttribute('aria-pressed');
const bootPaletteChecked = await page.locator('[aria-label="Color palette"] button[aria-label="Arctic Aurora"]').getAttribute('aria-checked');
const bootPostFxChecked = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').allInnerTexts();

check(
  'Fresh-boot defaults: uiLang="vi" (Vietnamese tab labels) & 5-tab Apple Pro-App segmented control',
  tabTextsBoot.length === 5 &&
    /Cảnh nền/i.test(tabTextsBoot[0] || '') &&
    /Chữ/i.test(tabTextsBoot[1] || '') &&
    /Âm thanh/i.test(tabTextsBoot[4] || ''),
  tabTextsBoot.map((t) => t.replace(/\s+/g, ' ')).join(' | ')
);

// Check Tab 2 (overlay) & Tab 4 (ai_motion) defaults on fresh boot before switching language
await switchTab(1); // Tab 2: overlay
const bootOvActiveEl = page.locator('[aria-label="Overlay effect grid"] button[aria-checked="true"], [aria-label="Overlay effect grid"] button[aria-pressed="true"]');
const bootOvEffect = (await bootOvActiveEl.count()) ? await bootOvActiveEl.first().getAttribute('data-effect-id') : '';
const bootTextSize = Number(await page.locator('input[aria-label="Text size"]').first().inputValue());

await switchTab(3); // Tab 4: ai_motion
const bootAiActiveBtn = page.locator('[aria-label="AI engine mode"] button[aria-checked="true"], [aria-label="AI engine mode"] button[aria-pressed="true"]');
const bootAiActiveText = (await bootAiActiveBtn.count()) ? (await bootAiActiveBtn.first().innerText()).trim() : '';
const bootAiBackendSetCalls = await page.evaluate(() =>
  window.__KAGURA_TEST_CALLS__
    .filter((c) => c.cmd === 'set_ai_config')
    .map((c) => c.args?.config?.backend)
);

check(
  'Fresh-boot default AI backend is embedded_neural (embedded-neural-v1)',
  /Neural nhúng sẵn|Embedded neural/i.test(bootAiActiveText) &&
    (bootAiBackendSetCalls.length === 0 || bootAiBackendSetCalls[bootAiBackendSetCalls.length - 1] === 'embedded_neural'),
  `activeBtn="${bootAiActiveText}" setCalls=${JSON.stringify(bootAiBackendSetCalls)}`
);

await switchTab(0); // Back to Tab 1: scenes

check(
  'Default boot preset "Chill Opening" active with dark mood, dark_02, aurora, glitch, neon_glow, textScale=1.0',
  bootActivePreset.length === 1 &&
    /Chill Opening/i.test(bootActivePreset[0]) &&
    bootActiveMood.length === 1 &&
    bootDark02Pressed === 'true' &&
    bootPaletteChecked === 'true' &&
    bootPostFxChecked.length === 1 &&
    /Nhiễu cyber|Cyber glitch/i.test(bootPostFxChecked[0]) &&
    bootOvEffect === 'neon_glow' &&
    Math.abs(bootTextSize - 1.0) < 0.001,
  `preset="${bootActivePreset[0]?.replace(/\s+/g, ' ')}" mood="${bootActiveMood[0]?.replace(/\s+/g, ' ')}" shader="${bootActiveShader[0]?.replace(/\s+/g, ' ')}" aurora=${bootPaletteChecked} postFx="${bootPostFxChecked[0]?.replace(/\s+/g, ' ')}" ov=${bootOvEffect} textSize=${bootTextSize}`
);

// Switch interface language to English in Tab 5 (system) to verify bilingual toggle + readable English assertions
await switchTab(4); // Tab 5: system
const langBtns = page.locator('[aria-label="Interface language"] button');
for (const b of await langBtns.all()) {
  if (/English/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
}
await sleep(150);
const tabTextsEn = await page.locator('[role="tablist"] [role="tab"]').allInnerTexts();
check(
  'Interface language toggle switches UI cleanly to English',
  tabTextsEn.some((t) => /Scenes/i.test(t)) && tabTextsEn.some((t) => /System/i.test(t)),
  tabTextsEn.map((t) => t.replace(/\s+/g, ' ')).join(' | ')
);
await switchTab(0);

// Emit synthetic Rust 128 BPM DSP frames (including 64-band spectrum64 & peakHold64 & speedDrive) into Tauri event listener
await page.evaluate(() => {
  const spec64 = Array.from({ length: 64 }, (_, i) => Number(Math.max(0.05, 0.85 * Math.exp(-i / 18)).toFixed(3)));
  const peak64 = spec64.map((v) => Math.min(1, Number((v + 0.08).toFixed(3))));
  for (let i = 0; i < 6; i++) {
    window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
      time: i * 0.016,
      bpm: 128,
      beatPhase: (i * 0.15) % 1,
      barPhase: (i * 0.04) % 1,
      beatCount: i,
      sub: 0.78,
      kick: 0.92,
      bass: 0.74,
      lowMid: 0.52,
      mid: 0.64,
      presence: 0.58,
      air: 0.45,
      energy: 0.76,
      beatPulse: 0.95,
      buildup: 0.2,
      dropImpulse: 0.0,
      suggestedMood: 'euphoric',
      confidence: 0.88,
      spectralCentroid: 0.68,
      emotionalArc: 'warm_rise',
      songSection: 'verse',
      spectrum64: spec64,
      peakHold64: peak64,
      speedDrive: 0.64
    });
  }
});
await sleep(350);

const pillText = await page.locator('.status-chip, .status-pill, .engine-pill').first().innerText();
check('Header displays WASAPI / Rust Engine status pill', /WASAPI|RUST/i.test(pillText), pillText);

const bpmText = await page.locator('header .meter b, header .bpm-readout').first().innerText();
check('BPM readout updates from Rust kagura://dsp-frame event', /128/.test(bpmText), `bpm=${bpmText}`);

// Tab 4 (ai_motion): verify AI Song Section, AI mood readout, Auto Co-Pilot, 3 backends
await switchTab(3);
const sectionBadge = page.locator('[aria-label="Song section"]');
const verseSectionText = await sectionBadge.first().innerText();
check('AI Song Section badge detects Verse section live', /Verse/i.test(verseSectionText), verseSectionText);

const aiMoodReadout = page.locator('[aria-label="AI mood readout"]');
const aiMoodReadoutText = (await aiMoodReadout.count()) ? (await aiMoodReadout.first().innerText()).replace(/\s+/g, ' ').trim() : '';
check(
  'Live AI mood readout badge updates from Rust kagura://dsp-frame',
  (await aiMoodReadout.count()) === 1 && /AI\s*mood:\s*.+\(\d+%\)/i.test(aiMoodReadoutText),
  aiMoodReadoutText
);

const autoPilotSwitch = page.locator('[aria-label="AI auto co-pilot"]');
check('Auto Co-Pilot enabled by default for automatic section transitions', (await autoPilotSwitch.first().getAttribute('aria-checked')) === 'true');

const aiEngineBtns = page.locator('[aria-label="AI engine mode"] button');
check('AI VJ Co-Pilot renders 3 backends (embedded_neural, acoustic_fast, ollama_local)', (await aiEngineBtns.count()) === 3);

// Select Euphoric mood via global shortcut '4', then inspect Tab 2 (overlay) & Tab 3 (hype) & Tab 1 (scenes)
await page.keyboard.press('4');
await page.waitForFunction(
  () => document.querySelector('.preview .frame .kagura-cve-root')?.getAttribute('data-mood') === 'euphoric',
  null,
  { timeout: 3000 }
).catch(() => {});

// Verify Control Deck Preview CSS Visual Engine mounts & updates --cve-pulse / data-mood on kagura://dsp-frame
const deckCveState = await page.evaluate(() => {
  const root = document.querySelector('.preview .frame .kagura-cve-root');
  if (!root) return null;
  return {
    layers: root.querySelectorAll(':scope > .cve-layer').length,
    textLen: (root.textContent || '').length,
    mood: root.getAttribute('data-mood'),
    pulse: root.style.getPropertyValue('--cve-pulse')
  };
});
check(
  'Control Deck Preview .kagura-cve-root updates --cve-pulse & data-mood with 0 text content',
  Boolean(deckCveState && deckCveState.layers === 5 && deckCveState.textLen === 0 && deckCveState.mood === 'euphoric' && Number(deckCveState.pulse) > 0.1),
  JSON.stringify(deckCveState)
);

await switchTab(1); // Tab 2: overlay
const presetNames = await page.locator('[aria-label="Overlay Preset"] button').allInnerTexts();
check(
  'Anime/Manga preset removed (6 clean presets incl. Void Pulse remain)',
  presetNames.length === 6 &&
    presetNames.some((t) => /Void Pulse/i.test(t)) &&
    !presetNames.some((t) => /manga|anime/i.test(t)),
  presetNames.join(' | ')
);

const groupButtons = page.locator('[aria-label="Overlay effect group"] button');
const groupNames = await groupButtons.allInnerTexts();
let totalEffectsAcrossGroups = 0;
for (let gi = 0; gi < (await groupButtons.count()); gi++) {
  await groupButtons.nth(gi).dispatchEvent('pointerdown', { button: 0 });
  await sleep(60);
  totalEffectsAcrossGroups += await page.locator('[aria-label="Overlay effect grid"] button').count();
}
check(
  'Anime/Manga effect group removed (5 clean sub-tabs totaling 78 FX in 1-click grid)',
  groupNames.length === 5 &&
    !groupNames.some((t) => /manga|anime/i.test(t)) &&
    groupNames.some((t) => /drop/i.test(t)) &&
    totalEffectsAcrossGroups === 78,
  `groups=[${groupNames.map((t) => t.replace(/\s+/g, ' ')).join(' | ')}] totalFx=${totalEffectsAcrossGroups}`
);

const dispModeBtns = page.locator('[aria-label="Overlay display mode"] button');
check('Exclusive Text / Logo display mode switcher rendered', (await dispModeBtns.count()) === 2);

const textSizeInput = page.locator('input[aria-label="Text size"]');
check('Text Size ProSlider active in Text mode (Logo Size hidden)', (await textSizeInput.count()) === 1 && (await page.locator('input[aria-label="Logo size"]').count()) === 0);
if (await textSizeInput.count()) {
  await textSizeInput.first().fill('1.5');
  await sleep(200);
}
await page.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-text-mode.png'), animations: 'disabled', timeout: 60000 });

// Switch to Logo mode -> Text inputs & Text Size disappear, Logo controls & Logo Size appear!
for (const b of await dispModeBtns.all()) {
  if (/Logo/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
}
await sleep(200);
const logoSizeInput = page.locator('input[aria-label="Logo size"]');
check(
  'Logo mode exclusively shows Logo controls & Logo Size ProSlider',
  (await logoSizeInput.count()) === 1 && (await page.locator('input[aria-label="Text size"]').count()) === 0
);
if (await logoSizeInput.count()) {
  await logoSizeInput.first().fill('1.65');
  await sleep(200);
}
await page.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-logo-mode.png'), animations: 'disabled', timeout: 60000 });

// Tab 1 (scenes): verify 9 Post-FX modes
await switchTab(0);
const postFxBtnTexts = await page.locator('[aria-label="Post-FX mode"] button').allInnerTexts();
check(
  '9 Post-FX modes rendered (including Festival laser, Prism shockwave, Impact split)',
  postFxBtnTexts.length === 9 &&
    postFxBtnTexts.some((t) => /Festival laser/i.test(t)) &&
    postFxBtnTexts.some((t) => /Prism shockwave/i.test(t)) &&
    postFxBtnTexts.some((t) => /Impact split/i.test(t)),
  `count=${postFxBtnTexts.length}`
);

// Tab 3 (hype): verify 13 Crowd Hype triggers & 4 Drop impact style options
await switchTab(2);
const hypeCount =
  (await page.locator('[aria-label="Crowd hype"] button').count()) ||
  (await page.locator('.pads button').count());
check('13 Crowd Hype triggers rendered (Q..J + K, L)', hypeCount === 13, `count=${hypeCount}`);

const dropStyleBtns = page.locator('[aria-label="Drop impact style"] button');
const dropStyleTexts = await dropStyleBtns.allInnerTexts();
check(
  'Drop impact style selector renders 4 options (Auto, Festival laser, Prism shockwave, Impact split)',
  dropStyleTexts.length === 4 &&
    dropStyleTexts.some((t) => /Auto/i.test(t)) &&
    dropStyleTexts.some((t) => /Festival laser/i.test(t)) &&
    dropStyleTexts.some((t) => /Prism shockwave/i.test(t)) &&
    dropStyleTexts.some((t) => /Impact split/i.test(t)),
  dropStyleTexts.map((t) => t.replace(/\s+/g, ' ')).join(' | ')
);

// Set custom user slider values BEFORE Chorus & Drop -> AI MUST NEVER modify any user slider!
await switchTab(0);
await page.locator('input[aria-label="Effect intensity"]').first().fill('0.85');
await page.locator('input[aria-label="Background bounce"]').first().fill('1.25');
await switchTab(1);
await page.locator('input[aria-label="Text sensitivity"]').first().fill('1.35');
await switchTab(3); // Tab 4: ai_motion
await page.locator('input[aria-label="Speed reactivity"]').first().fill('1.15');
await sleep(150);

const vramSwitch = page.locator('[aria-label="AI VRAM saver"]');
check('4GB VRAM Saver switch present', (await vramSwitch.count()) > 0);
const aiSuggestBtn = page.locator('button[aria-label="AI suggest scene"]');
check('AI Suggest Scene button present', (await aiSuggestBtn.count()) > 0);

const aiCallsBeforeNonClimax = await page.evaluate(
  () => window.__KAGURA_TEST_CALLS__.filter((c) => c.cmd === 'request_ai_scene').length
);

// 1) Emit Buildup frame -> Auto Co-Pilot MUST NOT hijack scene on non-climax sections!
await page.evaluate(() => {
  window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
    time: 8.0, bpm: 128, beatPhase: 0.25, barPhase: 0.25, beatCount: 20,
    sub: 0.35, kick: 0.45, bass: 0.40, lowMid: 0.45, mid: 0.55, presence: 0.62, air: 0.68,
    energy: 0.52, beatPulse: 0.4, buildup: 0.78, dropImpulse: 0.0,
    suggestedMood: 'cyberpunk', confidence: 0.85, spectralCentroid: 0.62,
    emotionalArc: 'tension', songSection: 'buildup'
  });
});
await sleep(250);
const aiCallsAfterBuildup = await page.evaluate(
  () => window.__KAGURA_TEST_CALLS__.filter((c) => c.cmd === 'request_ai_scene').length
);
check(
  'Auto Co-Pilot does NOT auto-switch scene on non-climax sections (Verse / Buildup)',
  aiCallsAfterBuildup === aiCallsBeforeNonClimax,
  `aiCalls=${aiCallsBeforeNonClimax}->${aiCallsAfterBuildup}`
);

// 2) Wait past Chorus gap & emit CHORUS -> Auto Co-Pilot switches climax scene ONLY, sliders untouched!
await sleep(2600);
await page.evaluate(() => {
  window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
    time: 10.8, bpm: 128, beatPhase: 0.5, barPhase: 0.5, beatCount: 28,
    sub: 0.68, kick: 0.82, bass: 0.72, lowMid: 0.58, mid: 0.74, presence: 0.70, air: 0.62,
    energy: 0.78, beatPulse: 0.88, buildup: 0.0, dropImpulse: 0.0,
    suggestedMood: 'euphoric', confidence: 0.90, spectralCentroid: 0.60,
    emotionalArc: 'euphoric_release', songSection: 'chorus'
  });
});
await sleep(300);
const aiCallsAfterChorus = await page.evaluate(
  () => window.__KAGURA_TEST_CALLS__.filter((c) => c.cmd === 'request_ai_scene').length
);
await switchTab(0);
const chorusPostFxPressed = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText();
check(
  'Auto Co-Pilot switches climax scene on CHORUS without forcing Drop Warp',
  aiCallsAfterChorus > aiCallsAfterBuildup && !/Drop Warp/i.test(chorusPostFxPressed),
  `aiCalls=${aiCallsAfterBuildup}->${aiCallsAfterChorus} postFx="${chorusPostFxPressed.replace(/\s+/g, ' ')}"`
);

// 3) Emit massive Kick + DROP frame -> Auto Co-Pilot switches Drop scene + keeps ALL user sliders locked!
await page.evaluate(() => {
  window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
    time: 12.0, bpm: 128, beatPhase: 0.0, barPhase: 0.0, beatCount: 32,
    sub: 0.92, kick: 1.0, bass: 0.90, lowMid: 0.62, mid: 0.74, presence: 0.72, air: 0.65,
    energy: 0.92, beatPulse: 1.0, buildup: 0.0, dropImpulse: 0.98,
    suggestedMood: 'action', confidence: 0.94, spectralCentroid: 0.64,
    emotionalArc: 'euphoric_release', songSection: 'drop'
  });
});
await sleep(350);
const dropPostFxPressed = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText();
const dropIntVal = Number(await page.locator('input[aria-label="Effect intensity"]').first().inputValue());
const dropBounceVal = Number(await page.locator('input[aria-label="Background bounce"]').first().inputValue());
await switchTab(1);
const dropTextSensVal = Number(await page.locator('input[aria-label="Text sensitivity"]').first().inputValue());
const dropLogoSizeVal = Number(await page.locator('input[aria-label="Logo size"]').first().inputValue());
await switchTab(3);
const dropSectionText = await sectionBadge.first().innerText();
const dropSpeedReactVal = Number(await page.locator('input[aria-label="Speed reactivity"]').first().inputValue());
check(
  'Auto Co-Pilot concentrates Drop Warp on DROP',
  /Drop/i.test(dropSectionText) && /Drop Warp/i.test(dropPostFxPressed),
  `section="${dropSectionText}" postFx="${dropPostFxPressed.replace(/\s+/g, ' ')}"`
);
check(
  'All user sliders remain 100% untouched by AI across Chorus & Drop',
  dropIntVal === 0.85 &&
    dropBounceVal === 1.25 &&
    dropTextSensVal === 1.35 &&
    dropSpeedReactVal === 1.15 &&
    dropLogoSizeVal === 1.65,
  `intensity=${dropIntVal} bgBounce=${dropBounceVal} textSens=${dropTextSensVal} speedReact=${dropSpeedReactVal} logoSize=${dropLogoSizeVal}`
);
await page.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-ai-copilot.png'), animations: 'disabled', timeout: 60000 });

// 4) Exit DROP back to Verse -> concentrated Drop FX restore cleanly to user baseline!
await page.evaluate(() => {
  window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
    time: 28.0, bpm: 128, beatPhase: 0.25, barPhase: 0.25, beatCount: 64,
    sub: 0.55, kick: 0.65, bass: 0.52, lowMid: 0.45, mid: 0.50, presence: 0.42, air: 0.35,
    energy: 0.48, beatPulse: 0.65, buildup: 0.0, dropImpulse: 0.0,
    suggestedMood: 'euphoric', confidence: 0.85, spectralCentroid: 0.52,
    emotionalArc: 'afterglow', songSection: 'verse'
  });
});
await sleep(250);
await switchTab(0);
const postDropFxText = await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText();
check(
  'Exiting DROP restores user baseline Post-FX cleanly',
  !/Drop Warp/i.test(postDropFxText),
  `postFx="${postDropFxText.replace(/\s+/g, ' ')}"`
);

// 4b) Test Drop combo + slider lock + auto-restore
await switchTab(2);
for (const b of await page.locator('[aria-label="Drop impact style"] button').all()) {
  if (/Prism shockwave/i.test(await b.innerText())) {
    await b.dispatchEvent('pointerdown', { button: 0 });
    break;
  }
}
await sleep(150);

const testDropBtn = page.locator('[aria-label="Test drop"]');
check('Test drop button rendered under Tauri IPC', (await testDropBtn.count()) === 1);
if ((await testDropBtn.count()) === 1) {
  await switchTab(0);
  const baseFxBeforeTestDrop = (await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText()).replace(/\s+/g, ' ');
  await testDropBtn.first().dispatchEvent('pointerdown', { button: 0 });
  await sleep(250);
  const testDropFx = (await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText()).replace(/\s+/g, ' ');
  await switchTab(2);
  const activeDropHype = await page.locator('.pads button.on, [aria-label="Crowd hype"] button.on').count();
  check(
    'Test drop activates Prism shockwave + Drop Hype',
    /Prism shockwave/i.test(testDropFx) && activeDropHype >= 1,
    `postFx="${testDropFx}" activeHype=${activeDropHype}`
  );
  await switchTab(0);
  let testDropRestored = false;
  for (let w = 0; w < 42; w++) {
    await sleep(250);
    const curFx = (await page.locator('[aria-label="Post-FX mode"] button[aria-checked="true"]').first().innerText()).replace(/\s+/g, ' ');
    if (curFx === baseFxBeforeTestDrop) {
      testDropRestored = true;
      break;
    }
  }
  check('Test drop auto-restores baseline Post-FX under Tauri IPC', testDropRestored);
}

// 5) Background Beat Level presets + AI Mood auto bounce
await switchTab(0);
const bgBeatBtns = page.locator('[aria-label="Background beat level"] button');
check('Background Beat Level renders 5 modes (Off, Gentle, Balanced, Heavy, AI Mood)', (await bgBeatBtns.count()) === 5);

const aiMoodBounceBtn = page.locator('button[aria-label="AI mood background bounce"]');
await aiMoodBounceBtn.first().dispatchEvent('pointerdown', { button: 0 });
await sleep(150);
await page.keyboard.press('1');
await sleep(150);
const zenBounceVal = Number(await page.locator('input[aria-label="Background bounce"]').first().inputValue());
await page.keyboard.press('3');
await sleep(150);
const actionBounceVal = Number(await page.locator('input[aria-label="Background bounce"]').first().inputValue());
check(
  'Optional AI Mood mode dynamically adjusts Background Bounce by song Mood (Zen 25% -> Action 135%)',
  zenBounceVal === 0.25 && actionBounceVal === 1.35,
  `zen=${zenBounceVal} action=${actionBounceVal}`
);

for (const b of await bgBeatBtns.all()) {
  if (/Gentle/i.test(await b.innerText())) await b.dispatchEvent('pointerdown', { button: 0 });
}
await sleep(150);
const gentleBounceVal = Number(await page.locator('input[aria-label="Background bounce"]').first().inputValue());
check(
  'Selecting Gentle preset sets soft 35% bounce and disengages AI Mood override',
  gentleBounceVal === 0.35 && (await aiMoodBounceBtn.first().getAttribute('aria-checked')) === 'false',
  `gentle=${gentleBounceVal}`
);

// 6) Tab 5 (system): Loopback & External audio sources + Tap BPM + Open Stage
await switchTab(4);
for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
  if (/Screen Audio/i.test(await b.innerText())) await b.click({ force: true });
}
await sleep(300);

const loopbackSel = page.locator('select[aria-label="WASAPI loopback output device"]');
const loopbackOpts = (await loopbackSel.count()) > 0
  ? await loopbackSel.locator('option').evaluateAll((os) => os.map((o) => o.textContent || ''))
  : [];
check(
  'WASAPI Loopback device selector rendered in Screen Audio mode',
  loopbackOpts.length >= 3 && loopbackOpts.some((t) => /Realtek WASAPI/.test(t)),
  loopbackOpts.join(' | ')
);
await page.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-loopback.png'), animations: 'disabled', timeout: 60000 });

for (const b of await page.locator('[aria-label="Audio source"] button').all()) {
  if (/External/i.test(await b.innerText())) await b.click({ force: true });
}
await sleep(250);

for (const b of await page.locator('button').all()) {
  const txt = await b.innerText();
  if (/Tap BPM/i.test(txt)) await b.click({ force: true });
  if (/Open stage/i.test(txt)) await b.click({ force: true });
}
await sleep(250);

// Global shortcut blackout event from Rust
await page.evaluate(() => window.__KAGURA_EMIT_TAURI__('kagura://blackout', null));
await sleep(150);
const blkActive = await page.locator('.blk.on').count();
check('Global shortcut kagura://blackout toggles Master Blackout', blkActive === 1);
await page.evaluate(() => window.__KAGURA_EMIT_TAURI__('kagura://blackout', false));
await sleep(150);

const invokedCmds = await page.evaluate(() => window.__KAGURA_TEST_CALLS__.map((c) => c.cmd));
check('Tauri IPC start_rust_audio invoked', invokedCmds.includes('start_rust_audio'));
check('Tauri IPC list_audio_devices invoked', invokedCmds.includes('list_audio_devices'));
check('Tauri IPC tap_rust_tempo invoked', invokedCmds.includes('tap_rust_tempo'));
check('Tauri IPC sync_stage_state invoked', invokedCmds.includes('sync_stage_state'));
check('Tauri IPC open_stage invoked', invokedCmds.includes('open_stage'));

// 7) Custom User Presets + Auto-Save persistence across reload
await switchTab(0);
const initialUserPresets = await page.locator('[aria-label="User scene presets"] button').allInnerTexts();
check(
  'Starter User Presets bank rendered (5 ready-to-play clean presets)',
  initialUserPresets.length === 5 &&
    !initialUserPresets.some((t) => /Aqua Selection/i.test(t)) &&
    initialUserPresets.some((t) => /Chill Opening/i.test(t)) &&
    initialUserPresets.some((t) => /Melodic Sky/i.test(t)) &&
    initialUserPresets.some((t) => /Cyber Groove/i.test(t)) &&
    initialUserPresets.some((t) => /Festival Hype/i.test(t)) &&
    initialUserPresets.some((t) => /Dark Eclipse/i.test(t)),
  initialUserPresets.map((t) => t.replace(/\s+/g, ' ')).join(' | ')
);

await page.locator('input[aria-label="Effect intensity"]').first().fill('1.15');
await page.locator('input[aria-label="New preset name"]').first().fill('Set VinaHouse Cua Toi');
await page.locator('button[aria-label="Save user preset"]').first().dispatchEvent('pointerdown', { button: 0 });
await sleep(150);

await page.locator('button[aria-label="Auto generate preset"]').first().dispatchEvent('pointerdown', { button: 0 });
await sleep(150);

const afterCreatePresets = await page.locator('[aria-label="User scene presets"] button').allInnerTexts();
check(
  'User custom preset & AI auto-generated preset created (5 -> 7 presets)',
  afterCreatePresets.length === 7 &&
    afterCreatePresets.some((t) => /Set VinaHouse Cua Toi/i.test(t)) &&
    afterCreatePresets.some((t) => /Auto /i.test(t)),
  afterCreatePresets.map((t) => t.replace(/\s+/g, ' ')).join(' | ')
);

await switchTab(1);
await page.locator('button[aria-label="Save custom overlay preset"]').first().dispatchEvent('pointerdown', { button: 0 });
await sleep(350);

const afterSaveCmds = await page.evaluate(() => window.__KAGURA_TEST_CALLS__.map((c) => c.cmd));
check('Auto-Save invokes Tauri IPC save_user_profile automatically', afterSaveCmds.includes('save_user_profile'));

await page.reload();
await page.waitForSelector('.deck', { timeout: 10000 });
await sleep(300);

const reloadedPresets = await page.locator('[aria-label="User scene presets"] button').allInnerTexts();
await switchTab(1);
const reloadedOvPresets = await page.locator('[aria-label="Overlay Preset"] button').allInnerTexts();
await switchTab(2);
const reloadedDropStyle = (await page.locator('[aria-label="Drop impact style"] button[aria-checked="true"]').allInnerTexts()).join(' ');
check(
  'Auto-Save restores custom & auto-generated presets + Drop impact style across reload',
  reloadedPresets.length === 7 &&
    reloadedPresets.some((t) => /Set VinaHouse Cua Toi/i.test(t)) &&
    reloadedOvPresets.length === 7 &&
    /Prism shockwave/i.test(reloadedDropStyle),
  `scenePresets=${reloadedPresets.length} overlayPresets=${reloadedOvPresets.length} dropStyle="${reloadedDropStyle.replace(/\s+/g, ' ')}"`
);

for (const b of await page.locator('[aria-label="User scene presets"] button').all()) {
  if (/Set VinaHouse Cua Toi/i.test(await b.innerText())) {
    await b.dispatchEvent('pointerdown', { button: 0 });
  }
}
await sleep(150);
await switchTab(0);
const restoredIntVal = Number(await page.locator('input[aria-label="Effect intensity"]').first().inputValue());
check('Selecting saved custom preset restores saved slider settings (1.15)', restoredIntVal === 1.15, `intensity=${restoredIntVal}`);
await page.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-presets-autosave.png'), animations: 'disabled', timeout: 60000 });

// 8) Backward-compatible profile loading:
//    Navigate to a bare same-origin URL first so the active page's `beforeunload` flush doesn't overwrite our seeded disk profile.
//    (a) Existing user profile on disk with explicit aiConfig.backend='ollama_local' & uiLang='en' preserves both
//    (b) Legacy profile on disk lacking aiConfig & uiLang defaults cleanly to embedded_neural & 'vi'
const seededBaseProfile = await page.evaluate(() => window.sessionStorage.getItem('__mock_disk_profile__'));
await page.goto(`${baseUrl}/__clean_origin__`);
await page.evaluate((raw) => {
  const prof = raw ? JSON.parse(raw) : {};
  prof.updatedAt = Date.now() + 1000;
  prof.uiLang = 'en';
  prof.aiConfig = {
    backend: 'ollama_local',
    profile: 'edm_hard',
    ollamaModel: 'qwen2.5:3b',
    vramSaver: true,
    autoCoPilot: true
  };
  window.sessionStorage.setItem('__mock_disk_profile__', JSON.stringify(prof));
  window.localStorage.removeItem('kagura.vj.profile.v1');
}, seededBaseProfile);
await page.goto(`${baseUrl}/control.html`);
await page.waitForSelector('.deck', { timeout: 10000 });
await sleep(450);
await switchTab(3);
const compatOllamaActive = (await page.locator('[aria-label="AI engine mode"] button[aria-checked="true"], [aria-label="AI engine mode"] button[aria-pressed="true"]').first().innerText()).trim();
const compatEnTab = (await page.locator('[role="tablist"] [role="tab"]').first().innerText()).trim();
check(
  'Backward-compatible profile preserves explicit ollama_local backend & uiLang="en"',
  /Ollama/i.test(compatOllamaActive) && /Scenes/i.test(compatEnTab),
  `ai="${compatOllamaActive}" tab0="${compatEnTab}"`
);

await page.goto(`${baseUrl}/__clean_origin__`);
await page.evaluate((raw) => {
  const prof = raw ? JSON.parse(raw) : {};
  prof.updatedAt = Date.now() + 2000;
  delete prof.aiConfig;
  delete prof.uiLang;
  window.sessionStorage.setItem('__mock_disk_profile__', JSON.stringify(prof));
  window.localStorage.removeItem('kagura.vj.profile.v1');
}, seededBaseProfile);
await page.goto(`${baseUrl}/control.html`);
await page.waitForSelector('.deck', { timeout: 10000 });
await sleep(450);
await switchTab(3);
const legacyFallbackAi = (await page.locator('[aria-label="AI engine mode"] button[aria-checked="true"], [aria-label="AI engine mode"] button[aria-pressed="true"]').first().innerText()).trim();
const legacyFallbackViTab = (await page.locator('[role="tablist"] [role="tab"]').first().innerText()).trim();
check(
  'Legacy profile without aiConfig/uiLang cleanly defaults to embedded_neural & uiLang="vi"',
  /Neural nhúng sẵn|Embedded/i.test(legacyFallbackAi) && /Cảnh nền/i.test(legacyFallbackViTab),
  `ai="${legacyFallbackAi}" tab0="${legacyFallbackViTab}"`
);

check('Zero page errors in Tauri Control Deck', pageErrors.length === 0, pageErrors.join(' | '));

// 9) Stage Output window ('stage.html') + Floating Fullscreen HUD + ABSENCE of version-corner!
const stagePage = await ctx.newPage();
await stagePage.setViewportSize({ width: 1280, height: 720 });
const stageErrors = [];
stagePage.on('pageerror', (e) => stageErrors.push(e.message));
await stagePage.goto(`${baseUrl}/stage.html`);
await stagePage.waitForSelector('canvas', { timeout: 8000 });
await sleep(300);

const stageVersionCount = await stagePage.locator('.version-corner').count();
const stageBodyText = await stagePage.evaluate(() => document.body.innerText || '');
check(
  'Stage Output window has ZERO .version-corner / v2.5.2 watermark',
  stageVersionCount === 0 && !/v2\.5\.[12]|Portable AI/i.test(stageBodyText),
  `versionCount=${stageVersionCount}`
);

const emitStageTestFrame = () =>
  stagePage.evaluate(() => {
    window.__KAGURA_EMIT_TAURI__('kagura://stage-state', {
      mood: 'euphoric',
      moodPinned: true,
      autoCycle: false,
      paletteId: 'auto',
      hueShift: 0,
      postFxMode: 'bloom',
      shaderId: 'euphoric_01',
      transition: 'crossfade',
      intensity: 1.05,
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
        id: 'secret_sky',
        name: 'Secret Sky Float',
        displayMode: 'text',
        text: 'DJ KAGURA',
        subtext: 'TOKYO NIGHT',
        textScale: 1,
        logoScale: 1,
        effect: 'secret_sky_float',
        affectedByPostFX: false,
        audioReactive: true,
        enabled: true
      },
      aiOverlayPresetSync: true,
      overlayAutoCycle: false,
      overlayCycleScope: 'all',
      overlayCycleBars: 4,
      motion: { baseSpeed: 1, beatSpeedSync: true, speedReact: 1 },
      cssEngineMode: 'auto',
      adaptive: { mode: 'manual', igpuMode: false, renderScale: 1, targetFps: 60, postFxEnabled: true, currentFps: 60 },
      shoutoutText: 'SHOUTOUT'
    });
    window.__KAGURA_EMIT_TAURI__('kagura://dsp-frame', {
      time: 1.5, bpm: 128, beatPhase: 0.2, barPhase: 0.05, beatCount: 8,
      sub: 0.8, kick: 0.9, bass: 0.7, lowMid: 0.5, mid: 0.6, presence: 0.6, air: 0.5,
      energy: 0.8, beatPulse: 0.9, buildup: 0.1, dropImpulse: 0.0, suggestedMood: 'euphoric', confidence: 0.9
    });
  });

await emitStageTestFrame();
try {
  await stagePage.waitForFunction(() => {
    const root = document.querySelector('.kagura-cve-root');
    if (!root) return false;
    return root.getAttribute('data-mood') === 'euphoric' && Number(root.style.getPropertyValue('--cve-pulse')) > 0.05;
  }, { timeout: 900 });
} catch {
  // Retry emit in case StageApp listener registration finished slightly after initial canvas mount
  await emitStageTestFrame();
  await stagePage.waitForFunction(() => {
    const root = document.querySelector('.kagura-cve-root');
    if (!root) return false;
    return root.getAttribute('data-mood') === 'euphoric' && Number(root.style.getPropertyValue('--cve-pulse')) > 0.05;
  }, { timeout: 2000 }).catch(() => {});
}

const stageCveState = await stagePage.evaluate(() => {
  const root = document.querySelector('.kagura-cve-root');
  if (!root) return null;
  return {
    layers: root.querySelectorAll(':scope > .cve-layer').length,
    textLen: (root.textContent || '').length,
    mood: root.getAttribute('data-mood'),
    pulse: root.style.getPropertyValue('--cve-pulse')
  };
});
check(
  'Stage Output .kagura-cve-root updates --cve-pulse & data-mood on kagura://dsp-frame with 0 text content',
  Boolean(stageCveState && stageCveState.layers === 5 && stageCveState.textLen === 0 && stageCveState.mood === 'euphoric' && Number(stageCveState.pulse) > 0.1),
  JSON.stringify(stageCveState)
);

await stagePage.mouse.move(640, 60);
await sleep(200);
const hudVisCount = await stagePage.locator('.stage-hud.vis').count();
check('Stage Output auto-hiding floating HUD reveals on mouse move', hudVisCount === 1);
await stagePage.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-stage-hud.png'), animations: 'disabled', timeout: 60000 });

await stagePage.keyboard.press('F11');
await sleep(150);
const stageInvoked = await stagePage.evaluate(() => window.__KAGURA_TEST_CALLS__.map((c) => c.cmd));
check('Stage Output F11 hotkey invokes toggle_stage_fullscreen', stageInvoked.includes('toggle_stage_fullscreen'), stageInvoked.join(', '));
await stagePage.screenshot({ path: path.join(ROOT, 'tests', 'qa-rust-stage.png'), animations: 'disabled', timeout: 60000 });
check('Zero page errors in Tauri Stage Output', stageErrors.length === 0, stageErrors.join(' | '));

await browser.close();
server.close();

const failed = results.filter((r) => !r.ok);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) process.exit(1);

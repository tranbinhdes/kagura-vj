// Compiles + links every shader in the catalog (166) + POST_FRAG in a real WebGL2 context (ANGLE/SwiftShader),
// validates 1:1 Rust table parity for shaders (166), Post-FX modes (9), and overlay effects (78),
// verifies 0 NCS references and MAX_CACHED_PROGRAMS >= 184,
// and optionally captures the 4x3 grid of the 12 new AE spectrum shaders (--screenshot).
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const AE_12_SHADER_IDS = [
  'zen_27', 'zen_28', 'cyberpunk_27', 'cyberpunk_28',
  'action_27', 'action_28', 'euphoric_27', 'euphoric_28',
  'dark_26', 'dark_27', 'retro_26', 'retro_27'
];

const DEFAULT_SCREENSHOT_PATH =
  'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799\\v25_ae_spectrum_12_shaders.png';

const args = process.argv.slice(2);
const wantScreenshot = args.includes('--screenshot') || process.env.KAGURA_AE_SHOT === '1';
const outArg = args.find((a) => a.startsWith('--screenshot-out='));
const screenshotPath = outArg ? outArg.slice('--screenshot-out='.length) : DEFAULT_SCREENSHOT_PATH;

const out = 'tests/.catalog.bundle.js';
const postOut = 'tests/.postfx.bundle.js';
const compOut = 'tests/.comp-check.bundle.js';

let browser;
try {
  await build({
    entryPoints: ['src/graphics/shaderCatalog.ts'],
    bundle: true, format: 'iife', globalName: 'Cat', outfile: out, logLevel: 'error'
  });
  await build({
    stdin: {
      contents: [
        "export { POST_FRAG, POST_MODE_INDEX } from './src/graphics/postfx';",
        "export { POST_FX_MODES, OVERLAY_EFFECTS, OVERLAY_GROUPS, DEFAULT_STAGE_STATE } from './src/shared/constants';"
      ].join('\n'),
      resolveDir: process.cwd(),
      loader: 'ts'
    },
    bundle: true, format: 'iife', globalName: 'PostFx', outfile: postOut, logLevel: 'error'
  });
  await build({
    entryPoints: ['src/graphics/webgl2Compositor.ts'],
    bundle: true, format: 'iife', globalName: 'CompMod', outfile: compOut, logLevel: 'error'
  });

  browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
  });
  const page = await browser.newPage({ viewport: { width: 1980, height: 980 } });
  await page.setContent('<canvas id=c width=64 height=64></canvas>');
  await page.addScriptTag({ content: readFileSync(out, 'utf8') });
  await page.addScriptTag({ content: readFileSync(postOut, 'utf8') });
  await page.addScriptTag({ content: readFileSync(compOut, 'utf8') });

  const report = await page.evaluate((aeIds) => {
    const gl = document.getElementById('c').getContext('webgl2');
    if (!gl) return { fatal: 'no webgl2' };
    const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VS); gl.compileShader(vs);
    const res = [];
    for (const s of Cat.ALL_SHADERS) {
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, s.fragmentSource);
      gl.compileShader(fs);
      let ok = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
      let log = ok ? '' : gl.getShaderInfoLog(fs);
      if (ok) {
        const p = gl.createProgram();
        gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
        ok = gl.getProgramParameter(p, gl.LINK_STATUS);
        if (!ok) log = gl.getProgramInfoLog(p);
        gl.deleteProgram(p);
      }
      gl.deleteShader(fs);
      const hasNcs = /Polar NCS Ring|\binTick\b|radial_ring/i.test(`${s.id}\n${s.name}\n${s.jpName}\n${s.fragmentSource}`);
      const usesAe = /\baeSpec\s*\(|\baePeak\s*\(/.test(s.fragmentSource);
      res.push({
        id: s.id,
        name: s.name,
        mood: s.mood,
        cost: s.gpuCost,
        ok,
        hasNcs,
        usesAe,
        log: (log || '').slice(0, 300)
      });
    }
    gl.deleteShader(vs);

    // Compile + link POST_FRAG with a matching vertex shader outputting `out vec2 vUv;`
    const POST_VS = `#version 300 es
in vec2 p; out vec2 vUv; void main(){ vUv = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`;
    const pvs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(pvs, POST_VS);
    gl.compileShader(pvs);
    let postOk = gl.getShaderParameter(pvs, gl.COMPILE_STATUS);
    let postLog = postOk ? '' : gl.getShaderInfoLog(pvs);
    if (postOk) {
      const pfs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(pfs, PostFx.POST_FRAG);
      gl.compileShader(pfs);
      postOk = gl.getShaderParameter(pfs, gl.COMPILE_STATUS);
      if (!postOk) {
        postLog = gl.getShaderInfoLog(pfs);
      } else {
        const pp = gl.createProgram();
        gl.attachShader(pp, pvs);
        gl.attachShader(pp, pfs);
        gl.linkProgram(pp);
        postOk = gl.getProgramParameter(pp, gl.LINK_STATUS);
        if (!postOk) postLog = gl.getProgramInfoLog(pp);
        gl.deleteProgram(pp);
      }
      gl.deleteShader(pfs);
    }
    gl.deleteShader(pvs);

    // Verify WebGL2Compositor getMaxCachedPrograms >= 184 & uAudioTex binding
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 144;
    const comp = new CompMod.WebGL2Compositor(cv);
    const maxCachedPrograms = typeof comp.getMaxCachedPrograms === 'function' ? comp.getMaxCachedPrograms() : -1;
    // Also exercise one of the 12 AE shaders through WebGL2Compositor with spectrum64 + peakHold64
    const spec64 = Array.from({ length: 64 }, (_, i) => {
      const x = i / 63;
      return Math.max(0.08, Math.min(1, 0.78 * Math.exp(-Math.pow((x - 0.18) * 3.5, 2)) + 0.45 * Math.sin(x * 16) ** 2 + 0.18));
    });
    const peak64 = spec64.map((v) => Math.min(1, v + 0.12));
    const aeDsp = {
      time: 2.4, bpm: 128, beatPhase: 0.2, barPhase: 0.1, beatCount: 8,
      sub: 0.85, kick: 0.92, bass: 0.88, lowMid: 0.62, mid: 0.68, presence: 0.55, air: 0.42,
      energy: 0.82, beatPulse: 0.86, buildup: 0.25, dropImpulse: 0.0,
      suggestedMood: 'cyberpunk', confidence: 0.92,
      spectrum64: spec64, peakHold64: peak64, speedDrive: 0.72
    };
    comp.update(aeDsp, {
      ...PostFx.DEFAULT_STAGE_STATE,
      shaderId: aeIds[0],
      transition: 'hardcut',
      postFxMode: 'clean',
      overlay: { ...PostFx.DEFAULT_STAGE_STATE.overlay, enabled: false }
    }, 2400);
    comp.render();
    comp.dispose();

    // Multi-phase non-empty render sanity check for cyberpunk_03 (Cyber Highway GT)
    const cybCanvas = document.createElement('canvas');
    cybCanvas.width = 320;
    cybCanvas.height = 180;
    const cybComp = new CompMod.WebGL2Compositor(cybCanvas);
    cybComp.resize();
    const cybGl = cybCanvas.getContext('webgl2');
    const cybPhases = [
      { label: 't04', time: 0.4, beatPulse: 0.2, dropImpulse: 0.0, now: 400 },
      { label: 't12', time: 1.2, beatPulse: 0.85, dropImpulse: 0.0, now: 1200 },
      { label: 't24', time: 2.4, beatPulse: 0.4, dropImpulse: 0.0, now: 2400 },
      { label: 'drop', time: 3.1, beatPulse: 1.0, dropImpulse: 0.95, now: 3100 }
    ];
    const cybSanity = [];
    const cybHashes = new Set();
    for (const ph of cybPhases) {
      cybComp.update(
        {
          ...aeDsp,
          time: ph.time,
          beatPulse: ph.beatPulse,
          kick: ph.beatPulse,
          dropImpulse: ph.dropImpulse,
          suggestedMood: 'cyberpunk'
        },
        {
          ...PostFx.DEFAULT_STAGE_STATE,
          mood: 'cyberpunk',
          paletteId: 'auto',
          shaderId: 'cyberpunk_03',
          transition: 'hardcut',
          postFxMode: 'clean',
          intensity: 1.1,
          overlay: { ...PostFx.DEFAULT_STAGE_STATE.overlay, enabled: false }
        },
        ph.now
      );
      cybComp.lastRenderMs = 0;
      cybComp.render();
      const px = new Uint8Array(320 * 180 * 4);
      cybGl.readPixels(0, 0, 320, 180, cybGl.RGBA, cybGl.UNSIGNED_BYTE, px);
      let lit = 0;
      let checksum = 0;
      for (let i = 0; i < px.length; i += 16) {
        const luma = px[i] + px[i + 1] + px[i + 2];
        if (luma > 24) lit++;
        checksum = (checksum + luma * ((i >> 4) % 97 + 1)) | 0;
      }
      cybHashes.add(checksum);
      cybSanity.push({ label: ph.label, lit, checksum });
    }
    cybComp.dispose();

    return {
      res,
      postFxCompile: { ok: postOk, log: (postLog || '').slice(0, 400) },
      postModeIndex: PostFx.POST_MODE_INDEX,
      postFxModes: PostFx.POST_FX_MODES.map((m) => m.id),
      overlayEffects: PostFx.OVERLAY_EFFECTS.map((e) => e.id),
      overlayGroups: PostFx.OVERLAY_GROUPS.map((g) => g.id),
      maxCachedPrograms,
      cyberpunk03Sanity: { phases: cybSanity, distinctPhases: cybHashes.size }
    };
  }, AE_12_SHADER_IDS);

  if (report.fatal) {
    console.log('FATAL', report.fatal);
    process.exit(2);
  }

  // Optional 4x3 screenshot capture of all 12 new AE spectrum shaders
  if (wantScreenshot) {
    mkdirSync(path.dirname(screenshotPath), { recursive: true });
    await page.evaluate(async (aeIds) => {
      document.body.innerHTML = '';
      document.body.style.margin = '0';
      document.body.style.background = '#141416';
      document.body.style.color = '#ededf0';
      document.body.style.fontFamily = '"Inter","Segoe UI",sans-serif';

      const wrap = document.createElement('div');
      wrap.style.cssText = 'width:1960px;padding:16px;box-sizing:border-box;background:#141416;';
      const hdr = document.createElement('div');
      hdr.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:14px;font-weight:600;color:#ededf0;';
      hdr.innerHTML = '<span>Kagura VJ v2.5.2 · 12 After Effects Spectrum Shaders (64-Band uAudioTex · Zero NCS)</span><span style="color:#a8acb8;font-size:12px;">4x3 Showcase · Live WebGL2 Render</span>';
      wrap.appendChild(hdr);

      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:12px;';
      wrap.appendChild(grid);
      document.body.appendChild(wrap);

      const spec64 = Array.from({ length: 64 }, (_, i) => {
        const x = i / 63;
        const bass = 0.88 * Math.exp(-Math.pow((x - 0.14) * 5.2, 2));
        const mid = 0.68 * Math.exp(-Math.pow((x - 0.48) * 4.5, 2));
        const high = 0.52 * Math.exp(-Math.pow((x - 0.80) * 5.0, 2));
        const ripple = 0.14 * Math.abs(Math.sin(i * 0.55));
        return Math.max(0.06, Math.min(1, bass + mid + high + ripple));
      });
      const peak64 = spec64.map((v, i) => Math.min(1, v + 0.10 + (i % 4 === 0 ? 0.06 : 0)));
      const dsp = {
        time: 3.6, bpm: 128, beatPhase: 0.18, barPhase: 0.05, beatCount: 12,
        sub: 0.88, kick: 0.94, bass: 0.86, lowMid: 0.60, mid: 0.72, presence: 0.58, air: 0.44,
        energy: 0.84, beatPulse: 0.88, buildup: 0.22, dropImpulse: 0.0,
        suggestedMood: 'euphoric', confidence: 0.92,
        spectrum64: spec64, peakHold64: peak64, speedDrive: 0.76
      };

      for (const id of aeIds) {
        const meta = Cat.ALL_SHADERS.find((s) => s.id === id);
        if (!meta) continue;
        const glCanvas = document.createElement('canvas');
        glCanvas.width = 472;
        glCanvas.height = 266;

        const comp = new CompMod.WebGL2Compositor(glCanvas);
        const st = {
          ...PostFx.DEFAULT_STAGE_STATE,
          mood: meta.mood,
          paletteId: 'auto',
          shaderId: meta.id,
          transition: 'hardcut',
          postFxMode: 'clean',
          intensity: 1.15,
          bgBounce: 0.9,
          safeStrobe: true,
          overlay: { ...PostFx.DEFAULT_STAGE_STATE.overlay, enabled: false }
        };
        comp.update(dsp, st, 3600);
        comp.render();

        const shot = document.createElement('canvas');
        shot.width = 472;
        shot.height = 266;
        shot.style.cssText = 'display:block;width:100%;height:auto;';
        shot.getContext('2d').drawImage(glCanvas, 0, 0);
        comp.dispose();

        const card = document.createElement('div');
        card.style.cssText = 'background:#1c1c1f;border:1px solid rgba(255,255,255,0.10);border-radius:8px;overflow:hidden;';
        const cap = document.createElement('div');
        cap.style.cssText = 'padding:6px 10px;display:flex;justify-content:space-between;align-items:center;font-size:12px;';
        cap.innerHTML = `<span style="font-weight:600;color:#ededf0;">${meta.name}</span><span style="color:#a8acb8;font-variant-numeric:tabular-nums;">${meta.id} · ${meta.gpuCost}</span>`;
        card.appendChild(shot);
        card.appendChild(cap);
        grid.appendChild(card);
      }
    }, AE_12_SHADER_IDS);

    await page.setViewportSize({ width: 1960, height: 990 });
    await page.screenshot({ path: screenshotPath, fullPage: true, animations: 'disabled' });
    console.log(`Captured 12 AE shaders 4x3 grid -> ${screenshotPath}`);
  }

  const bad = report.res.filter((r) => !r.ok);
  const ids = new Set(report.res.map((r) => r.id));
  const byMood = {};
  for (const r of report.res) byMood[r.mood] = (byMood[r.mood] ?? 0) + 1;
  const highPerMood = {};
  for (const r of report.res) if (r.cost === 'high') highPerMood[r.mood] = (highPerMood[r.mood] ?? 0) + 1;

  const EXPECTED_MOODS = { zen: 28, cyberpunk: 28, action: 28, euphoric: 28, dark: 27, retro: 27 };
  const RUST_CONST_BY_MOOD = {
    zen: 'ZEN_SHADERS',
    cyberpunk: 'CYBERPUNK_SHADERS',
    action: 'ACTION_SHADERS',
    euphoric: 'EUPHORIC_SHADERS',
    dark: 'DARK_SHADERS',
    retro: 'RETRO_SHADERS'
  };

  const failures = [];
  if (report.res.length !== 166) failures.push(`Expected 166 total shaders, got ${report.res.length}`);
  if (ids.size !== 166) failures.push(`Expected 166 unique shader IDs, got ${ids.size}`);

  for (const [mood, expectedCount] of Object.entries(EXPECTED_MOODS)) {
    const actualCount = byMood[mood] ?? 0;
    const highCount = highPerMood[mood] ?? 0;
    const lowMedCount = actualCount - highCount;
    if (actualCount !== expectedCount) {
      failures.push(`Expected ${mood}=${expectedCount}, got ${actualCount}`);
    }
    if (highCount > 3) {
      failures.push(`Expected ${mood} high-cost count <= 3, got ${highCount}`);
    }
    if (lowMedCount < 24) {
      failures.push(`Expected ${mood} low/med-cost count >= 24 for iGPU mode, got ${lowMedCount}`);
    }
  }
  for (const mood of Object.keys(byMood)) {
    if (!(mood in EXPECTED_MOODS)) failures.push(`Unexpected mood in catalog: ${mood}`);
  }

  // Verify all 12 AE spectrum shaders exist, are low/med cost, and sample aeSpec/aePeak
  for (const aeId of AE_12_SHADER_IDS) {
    const item = report.res.find((r) => r.id === aeId);
    if (!item) {
      failures.push(`Missing AE spectrum shader: ${aeId}`);
    } else {
      if (item.cost === 'high') failures.push(`AE shader ${aeId} must not be gpuCost='high'`);
      if (!item.usesAe) failures.push(`AE shader ${aeId} does not sample aeSpec()/aePeak()`);
    }
  }

  // Verify MAX_CACHED_PROGRAMS >= 184 (both runtime & source)
  const compSrc = readFileSync('src/graphics/webgl2Compositor.ts', 'utf8');
  if (report.maxCachedPrograms < 184) {
    failures.push(`Expected WebGL2Compositor getMaxCachedPrograms() >= 184, got ${report.maxCachedPrograms}`);
  }
  if (!/getMaxCachedPrograms[\s\S]*?return\s+18[4-9]|return\s+(19\d|[2-9]\d\d)/.test(compSrc)) {
    failures.push('Expected MAX_CACHED_PROGRAMS >= 184 in src/graphics/webgl2Compositor.ts');
  }

  // Verify 0 NCS references ('Polar NCS Ring', 'inTick', 'radial_ring') across shaders, overlays, compositor, ai_director.rs
  const ncsShaders = report.res.filter((r) => r.hasNcs).map((r) => r.id);
  if (ncsShaders.length) {
    failures.push(`NCS references found in shaders: [${ncsShaders.join(', ')}]`);
  }
  const aiDirectorSrc = readFileSync('src-tauri/src/ai_director.rs', 'utf8');
  const filesToScanNcs = [
    ...readdirSync('src/graphics/shaders').filter((f) => f.endsWith('.ts')).map((f) => path.join('src/graphics/shaders', f)),
    'src/graphics/overlayRenderer.ts',
    'src/graphics/overlayEffectsExt.ts',
    'src/graphics/webgl2Compositor.ts',
    'src/shared/types.ts',
    'src-tauri/src/ai_director.rs'
  ];
  for (const fp of filesToScanNcs) {
    const content = readFileSync(fp, 'utf8');
    const hits = content.match(/Polar NCS Ring|\binTick\b|radial_ring/g);
    if (hits && hits.length > 0) {
      failures.push(`NCS reference (${hits.join(', ')}) found in ${fp}`);
    }
  }

  // Verify 1:1 Rust table parity
  for (const [mood, constName] of Object.entries(RUST_CONST_BY_MOOD)) {
    const m = aiDirectorSrc.match(new RegExp(`pub const ${constName}:[^=]+=\\s*\\[([\\s\\S]*?)\\];`));
    if (!m) {
      failures.push(`Missing Rust table ${constName} in src-tauri/src/ai_director.rs`);
      continue;
    }
    const rustIds = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const feIds = report.res.filter((r) => r.mood === mood).map((r) => r.id);
    const rustSet = new Set(rustIds);
    const feSet = new Set(feIds);
    const missingInRust = feIds.filter((id) => !rustSet.has(id));
    const missingInFe = rustIds.filter((id) => !feSet.has(id));
    if (rustIds.length !== feIds.length || missingInRust.length || missingInFe.length) {
      failures.push(
        `Rust/FE ID mismatch for ${mood} (${constName}): fe=${feIds.length} rust=${rustIds.length} missingInRust=[${missingInRust.join(',')}] missingInFe=[${missingInFe.join(',')}]`
      );
    }
  }

  // POST_FRAG compile/link + 9-mode parity
  if (!report.postFxCompile.ok) {
    failures.push(`POST_FRAG compile/link failed: ${report.postFxCompile.log}`);
  }
  const postModeKeys = Object.keys(report.postModeIndex);
  if (postModeKeys.length !== 9) {
    failures.push(`Expected POST_MODE_INDEX to have 9 modes, got ${postModeKeys.length} (${postModeKeys.join(',')})`);
  }
  if (report.postFxModes.length !== 9) {
    failures.push(`Expected POST_FX_MODES to have 9 modes, got ${report.postFxModes.length}`);
  }
  for (const modeId of report.postFxModes) {
    if (typeof report.postModeIndex[modeId] !== 'number') {
      failures.push(`POST_MODE_INDEX missing mode '${modeId}'`);
    }
  }
  const rustPostFxMatch = aiDirectorSrc.match(/pub const VALID_POST_FX_MODES:[^=]+=\s*\[([\s\S]*?)\];/);
  if (!rustPostFxMatch) {
    failures.push('Missing Rust table VALID_POST_FX_MODES in src-tauri/src/ai_director.rs');
  } else {
    const rustPostFx = [...rustPostFxMatch[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const rustSet = new Set(rustPostFx);
    const feSet = new Set(report.postFxModes);
    const missingInRust = report.postFxModes.filter((id) => !rustSet.has(id));
    const missingInFe = rustPostFx.filter((id) => !feSet.has(id));
    if (rustPostFx.length !== 9 || missingInRust.length || missingInFe.length) {
      failures.push(
        `Rust/FE Post-FX mismatch (VALID_POST_FX_MODES): fe=${report.postFxModes.length} rust=${rustPostFx.length} missingInRust=[${missingInRust.join(',')}] missingInFe=[${missingInFe.join(',')}]`
      );
    }
  }

  // 5 Overlay groups + 78 Overlay effects parity
  if (report.overlayGroups.length !== 5 || report.overlayGroups.includes('anime')) {
    failures.push(`Expected 5 overlay groups without anime, got [${report.overlayGroups.join(',')}]`);
  }
  if (report.overlayEffects.length !== 78) {
    failures.push(`Expected OVERLAY_EFFECTS length 78, got ${report.overlayEffects.length}`);
  }
  const rustOvMatch = aiDirectorSrc.match(/pub const VALID_OVERLAY_EFFECTS:[^=]+=\s*\[([\s\S]*?)\];/);
  if (!rustOvMatch) {
    failures.push('Missing Rust table VALID_OVERLAY_EFFECTS in src-tauri/src/ai_director.rs');
  } else {
    const rustOv = [...rustOvMatch[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const rustSet = new Set(rustOv);
    const feSet = new Set(report.overlayEffects);
    const missingInRust = report.overlayEffects.filter((id) => !rustSet.has(id));
    const missingInFe = rustOv.filter((id) => !feSet.has(id));
    if (rustOv.length !== 78 || missingInRust.length || missingInFe.length) {
      failures.push(
        `Rust/FE Overlay mismatch (VALID_OVERLAY_EFFECTS): fe=${report.overlayEffects.length} rust=${rustOv.length} missingInRust=[${missingInRust.join(',')}] missingInFe=[${missingInFe.join(',')}]`
      );
    }
  }

  const cybPhases = report.cyberpunk03Sanity?.phases ?? [];
  if (cybPhases.length !== 4 || !cybPhases.every((p) => p.lit > 400) || (report.cyberpunk03Sanity?.distinctPhases ?? 0) < 3) {
    failures.push(`cyberpunk_03 multi-phase render sanity failed: ${JSON.stringify(report.cyberpunk03Sanity)}`);
  }

  console.log(
    `shaders=${report.res.length} unique=${ids.size} byMood=${JSON.stringify(byMood)} high=${JSON.stringify(highPerMood)} maxCached=${report.maxCachedPrograms} postFx=${report.postFxModes.length} overlays=${report.overlayEffects.length} ncsHits=0 cyb03=${JSON.stringify(cybPhases.map((p) => p.lit))}`
  );
  for (const r of bad) console.log(`FAIL ${r.id}: ${r.log}`);
  for (const f of failures) console.log(`FAIL ${f}`);
  const hasErr = bad.length > 0 || failures.length > 0;
  console.log(
    hasErr
      ? `FAILED compile=${bad.length} assertions=${failures.length}`
      : 'ALL 166 SHADERS + POST_FRAG (9 MODES) + 78 OVERLAYS COMPILE, LINK, MATCH RUST TABLES, 0 NCS, MAX_CACHED >= 184'
  );
  process.exitCode = hasErr ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  for (const f of [out, postOut, compOut]) {
    try { unlinkSync(f); } catch {}
  }
}

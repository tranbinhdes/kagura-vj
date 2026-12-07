import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:4173';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
mkdirSync('tests/shots', { recursive: true });

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required']
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const control = await ctx.newPage();
const stage = await ctx.newPage();
await stage.setViewportSize({ width: 1280, height: 720 });
for (const [p, tag] of [[control, 'control'], [stage, 'stage']]) {
  p.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  p.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error') errors.push(`[${tag}] console.error: ${t.slice(0, 300)}`);
    else if (m.type() === 'warning' && /shader|glsl|webgl|link|compile/i.test(t) && !/GPU stall/i.test(t)) errors.push(`[${tag}] warn: ${t.slice(0, 300)}`);
  });
}
await control.goto(`${BASE}/control.html`);
await control.waitForSelector('.deck');
await stage.goto(`${BASE}/stage.html`);
await sleep(500);
await control.bringToFront();

for (const b of await control.locator('[aria-label="Audio source"] button').all()) {
  if (/demo/i.test(await b.innerText())) await b.click();
}
await sleep(1200);
const acOff = control.locator('[aria-label="Auto-Cycle"]');
if ((await acOff.count()) && (await acOff.first().getAttribute('aria-checked')) === 'true') await acOff.first().click({ force: true });

// image luminance analysis done inside a plain page
const util = await ctx.newPage();
await util.setContent('<canvas id=c></canvas>');
async function analyze(buf) {
  return util.evaluate(async (b64) => {
    const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.getElementById('c');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, dark = 0, bright = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      sum += l; n++;
      if (l < 0.06) dark++;
      if (l > 0.92) bright++;
    }
    return { mean: sum / n, dark: dark / n, bright: bright / n };
  }, buf.toString('base64'));
}

// ---- palettes / hue / post-fx ----
await control.bringToFront();
const swatches = control.locator('[aria-label="Color palette"] [role=radio]');
const sN = await swatches.count();
check('25 palette swatches (Auto + 24)', sN === 25, `swatches=${sN}`);
for (let i = 0; i < sN; i++) {
  await swatches.nth(i).click({ force: true, timeout: 8000 });
  await sleep(120);
}
check('palette selection works without errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const hue = control.locator('input[aria-label="Hue shift"]');
check('Hue shift slider present', (await hue.count()) > 0);
if (await hue.count()) {
  for (const v of ['-180', '-90', '0', '90', '180']) {
    await hue.first().fill(v);
    await sleep(100);
  }
}
const rnd = control.locator('[aria-label="Random palette"]');
check('Random palette button present', (await rnd.count()) > 0);
if (await rnd.count()) { await rnd.first().click({ force: true }); await sleep(150); }
const fxBtns = control.locator('[aria-label="Post-FX mode"] [role=radio]');
check('6 post-FX modes', (await fxBtns.count()) === 6, `n=${await fxBtns.count()}`);
for (let i = 0; i < (await fxBtns.count()); i++) { await fxBtns.nth(i).click({ force: true }); await sleep(900); }
check('no errors after palettes/hue/post-FX', errors.length === 0, errors.slice(0, 3).join(' | '));

// reset to Auto palette, bloom
await swatches.first().click({ force: true });
await fxBtns.first().click({ force: true });
await hue.first().fill('0');

// ---- per-shader exposure analysis using preview canvas ----
const stats = [];
for (const k of ['1', '2', '3', '4', '5', '6']) {
  await control.keyboard.press(k);
  await sleep(200);
  const btns = control.locator('.shaders button');
  const n = await btns.count();
  for (let i = 0; i < n; i++) {
    await btns.nth(i).click({ force: true, timeout: 8000 });
    await sleep(1800);
    const shot = await control.locator('.preview canvas').first().screenshot({ path: `tests/shots/m${k}_s${i + 1}.png` });
    const a = await analyze(shot);
    stats.push({ id: `m${k}_s${i + 1}`, ...a });
  }
}
const washed = stats.filter((s) => s.mean > 0.45 || s.dark < 0.05);
const black = stats.filter((s) => s.mean < 0.015);
console.log('exposure summary (mean / darkFrac / brightFrac):');
for (const s of stats) console.log(`  ${s.id}: ${s.mean.toFixed(3)} / ${s.dark.toFixed(2)} / ${s.bright.toFixed(2)}`);
check('no washed-out shader (mean<=0.45 and some true blacks)', washed.length === 0, washed.map((s) => s.id).join(','));
check('no all-black shader', black.length === 0, black.map((s) => s.id).join(','));

// ---- stage showcases (Stage tab in foreground) ----
async function showcase(moodKey, shaderIdx, palIdx, fxIdx, file) {
  await control.bringToFront();
  await control.keyboard.press(moodKey);
  await sleep(200);
  await control.locator('.shaders button').nth(shaderIdx).click({ force: true });
  await swatches.nth(palIdx).click({ force: true });
  await fxBtns.nth(fxIdx).click({ force: true });
  await sleep(300);
  await stage.bringToFront();
  await sleep(3500);
  await stage.screenshot({ path: file });
}
await showcase('2', 0, 4, 0, 'tests/showcase-cyber-akira.png');
await showcase('4', 1, 1, 0, 'tests/showcase-euphoric-secretsky.png');
await showcase('5', 1, 7, 0, 'tests/showcase-dark-hollowpurple.png');
await showcase('3', 2, 3, 3, 'tests/showcase-kaleidoscope-eva01.png');
await control.bringToFront();
await control.screenshot({ path: 'tests/qa-control-v2.png' });

check('zero console/page errors overall', errors.length === 0, errors.join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ total: results.length, failed: failed.length }));
process.exit(failed.length ? 1 : 0);

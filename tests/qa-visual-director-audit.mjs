import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const ART = 'C:\\Users\\Aquamcvn\\.gemini\\antigravity\\brain\\ede7ac07-d939-4209-a33e-6f9ea97c6799';
const srv = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
const cat = await srv.ssrLoadModule('/src/graphics/shaderCatalog.ts');
const cst = await srv.ssrLoadModule('/src/shared/constants.ts');
const stmpdOv = await srv.ssrLoadModule('/src/graphics/overlayEffectsStmpd.ts');

const shaders = cat.ALL_SHADERS.map((s) => ({ id: s.id, name: s.name, mood: s.mood, src: s.fragmentSource }));
const palettes = Object.fromEntries(cst.MOODS.map((m) => [m.id, m.palette.flat()]));
const stmpdPal = cst.COLOR_PALETTES.find((p) => p.id === 'stmpd_chrome').palette.flat();
const stmpdOvIds = cst.OVERLAY_EFFECTS.filter((e) => stmpdOv.isStmpdOverlayEffect(e.id)).map((e) => ({ id: e.id, en: e.en }));
await srv.close();

const br = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11']
});
const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
await pg.setContent('<body style="margin:0;background:#05060a"><canvas id="gl" width="320" height="180"></canvas><canvas id="sheet" width="1280" height="720"></canvas></body>');

const audit = await pg.evaluate(({ shaders, palettes, stmpdPal }) => {
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true });
  const vsSrc = '#version 300 es\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}';
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const ab = new Uint8Array(128);
  for (let i = 0; i < 64; i++) {
    ab[i] = Math.round((0.35 + 0.55 * Math.exp(-i * 0.06)) * 255);
    ab[64 + i] = Math.min(255, ab[i] + 40);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 2, 0, gl.RED, gl.UNSIGNED_BYTE, ab);

  const sheet = document.getElementById('sheet');
  const sctx = sheet.getContext('2d');
  sctx.fillStyle = '#05060a';
  sctx.fillRect(0, 0, 1280, 720);
  const px = new Uint8Array(320 * 180 * 4);
  const issues = [];
  let stmpdSlot = 0;

  for (const sh of shaders) {
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, sh.src);
    gl.compileShader(fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      issues.push({ id: sh.id, issue: 'LINK_FAIL' });
      gl.deleteProgram(prog);
      continue;
    }
    gl.useProgram(prog);
    gl.viewport(0, 0, 320, 180);
    gl.uniform1f(gl.getUniformLocation(prog, 'uTime'), 4.2);
    gl.uniform2f(gl.getUniformLocation(prog, 'uResolution'), 320, 180);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBpm'), 128);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBeatPhase'), 0.15);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBass'), 0.72);
    gl.uniform1f(gl.getUniformLocation(prog, 'uMid'), 0.45);
    gl.uniform1f(gl.getUniformLocation(prog, 'uHigh'), 0.35);
    gl.uniform1f(gl.getUniformLocation(prog, 'uEnergy'), 0.68);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBeatPulse'), 0.75);
    gl.uniform1f(gl.getUniformLocation(prog, 'uDropImpulse'), 0.25);
    gl.uniform1f(gl.getUniformLocation(prog, 'uIntensity'), 1.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'uSafeStrobe'), 1.0);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uPalette'), sh.id.startsWith('stmpd_') ? stmpdPal : (palettes[sh.mood] || stmpdPal));
    gl.uniform1i(gl.getUniformLocation(prog, 'uAudioTex'), 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, px);

    let sum = 0, centerSum = 0, centerCnt = 0, satWhite = 0;
    for (let y = 0; y < 180; y += 2) {
      for (let x = 0; x < 320; x += 2) {
        const idx = (y * 320 + x) * 4;
        const l = 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
        sum += l;
        if (l > 235) satWhite++;
        if (x >= 96 && x <= 224 && y >= 54 && y <= 126) { centerSum += l; centerCnt++; }
      }
    }
    const total = 160 * 90;
    const mean = sum / total;
    const centerMean = centerSum / Math.max(1, centerCnt);
    const whitePct = (satWhite / total) * 100;
    if (mean < 10) issues.push({ id: sh.id, issue: 'TOO_DARK', mean: +mean.toFixed(1), center: +centerMean.toFixed(1) });
    else if (centerMean > 185 || whitePct > 38) issues.push({ id: sh.id, issue: 'TOO_BRIGHT_CENTER', mean: +mean.toFixed(1), center: +centerMean.toFixed(1), whitePct: +whitePct.toFixed(1) });

    if (sh.id.startsWith('stmpd_act_') && stmpdSlot < 12) {
      const col = stmpdSlot % 4;
      const row = Math.floor(stmpdSlot / 4);
      sctx.drawImage(cv, col * 320, row * 240, 320, 180);
      sctx.fillStyle = 'rgba(0,0,0,0.82)';
      sctx.fillRect(col * 320, row * 240 + 180, 320, 60);
      sctx.fillStyle = '#ffffff';
      sctx.font = '700 13px sans-serif';
      sctx.fillText(sh.id + ' | ' + sh.name, col * 320 + 8, row * 240 + 202);
      sctx.fillStyle = '#9aa8c7';
      sctx.font = '12px monospace';
      sctx.fillText('mean=' + mean.toFixed(0) + ' ctr=' + centerMean.toFixed(0) + ' w%=' + whitePct.toFixed(1), col * 320 + 8, row * 240 + 224);
      stmpdSlot++;
    }
    gl.deleteProgram(prog);
  }
  return { totalScanned: shaders.length, issuesCount: issues.length, issues, sheetUrl: sheet.toDataURL('image/png') };
}, { shaders, palettes, stmpdPal });

writeFileSync(ART + '\\audit_stmpd_12_archetypes.png', Buffer.from(audit.sheetUrl.split(',')[1], 'base64'));
console.log('AUDIT_SUMMARY:', JSON.stringify({
  totalScanned: audit.totalScanned,
  stmpdOverlayCount: stmpdOvIds.length,
  issuesCount: audit.issuesCount,
  tooDark: audit.issues.filter((i) => i.issue === 'TOO_DARK'),
  tooBright: audit.issues.filter((i) => i.issue === 'TOO_BRIGHT_CENTER').slice(0, 25),
  linkFail: audit.issues.filter((i) => i.issue === 'LINK_FAIL')
}, null, 2));
await br.close();

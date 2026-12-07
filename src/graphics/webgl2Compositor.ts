// KAGURA VJ - WebGL2 layered compositor.
// L1 background shader (+transitions) -> [L2 overlay if affectedByPostFX]
// -> L3 post-FX -> [L2 overlay otherwise] -> L4 crowd hype -> L5 master blackout.
import type {
  ActiveTrigger,
  CrowdHypeId,
  DspFrame,
  MoodId,
  MotionSpeedState,
  OverlayPreset,
  ShaderMeta,
  StageState,
  TransitionType
} from '../shared/types';
import { COLOR_PALETTES, CROWD_HYPE_TRIGGERS, MOODS, OVERLAY_EFFECTS } from '../shared/constants';
import { POST_FRAG, POST_MODE_INDEX, POST_UNIFORMS } from './postfx';
import { renderOverlay2D } from './overlayRenderer';
import { STARTER_SHADERS, getShaderById, getShadersByMood } from './shaderCatalog';

interface Target {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
}

const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const TRANSITION_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
uniform float uMode;
uniform vec2 uRes;
uniform vec2 uUvScale;
out vec4 fragColor;
void main() {
  vec2 maxUv = max(vec2(0.001), uUvScale - 0.5 / max(uRes, vec2(1.0)));
  vec2 sampleUv = clamp(vUv * uUvScale, vec2(0.0), maxUv);
  vec3 a = texture(uA, sampleUv).rgb;
  vec3 b = texture(uB, sampleUv).rgb;
  // Quintic smootherstep for silky musical acceleration/deceleration
  float t = clamp(uMix, 0.0, 1.0);
  float s = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  if (uMode < 0.5) {
    // Luma-weighted crossfade + gentle mid-transition energy bridge (+6% peak) eliminates muddy dip
    float lumaB = dot(b, vec3(0.2126, 0.7152, 0.0722));
    float lumaBias = clamp((lumaB - 0.35) * 0.28, -0.10, 0.14);
    float w = clamp(s + sin(s * 3.14159265) * lumaBias, 0.0, 1.0);
    vec3 blended = mix(a, b, w);
    blended *= 1.0 + sin(s * 3.14159265) * 0.06;
    fragColor = vec4(blended, 1.0);
    return;
  }
  // manga wipe: diagonal sweep with halftone edge and ink line at full output resolution
  float edge = vUv.x * 0.8 + vUv.y * 0.2;
  float aspect = uRes.x / uRes.y;
  vec2 hp = mat2(0.8, -0.6, 0.6, 0.8) * vec2(vUv.x * aspect, vUv.y) * 55.0;
  float dots = length(fract(hp) - 0.5);
  float front = s * 1.5 - 0.25;
  float d = front - edge;
  float reveal = smoothstep(-0.02, 0.02, d + (0.5 - dots) * 0.18);
  float ink = smoothstep(0.035, 0.0, abs(d)) * 0.9;
  vec3 c = mix(a, b, reveal);
  c = mix(c, vec3(0.02), ink);
  fragColor = vec4(c, 1.0);
}
`;

const TEX_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uSolid;
uniform float uUseTex;
uniform float uLinearHdr;
uniform vec4 uBand;
out vec4 fragColor;
void main() {
  if (uUseTex < 0.5) { fragColor = uSolid; return; }
  float topY = 1.0 - vUv.y;
  float bandV = (topY - uBand.x) * uBand.z;
  if (bandV < 0.0 || bandV > 1.0) { fragColor = vec4(0.0); return; }
  float bandFade = uBand.w > 0.5
    ? smoothstep(0.0, 0.045, bandV) * smoothstep(1.0, 0.955, bandV)
    : 1.0;
  vec4 c = texture(uTex, vec2(vUv.x, bandV));
  c.a *= bandFade;
  if (uLinearHdr < -0.01) {
    float k = clamp(-uLinearHdr, 0.0, 1.0);
    float a = c.a * k;
    fragColor = vec4(c.rgb * a, a);
    return;
  }
  if (uLinearHdr > 0.25) {
    float hdrGain = uLinearHdr > 0.75 ? 0.92 : 1.0;
    vec3 lin = pow(max(c.rgb, vec3(0.0)), vec3(2.2)) * hdrGain;
    float darkBoost = mix(1.22, 1.0, clamp(dot(c.rgb, vec3(0.3333)), 0.0, 1.0));
    float occ = clamp(c.a * darkBoost, 0.0, 1.0);
    fragColor = vec4(lin * c.a, occ);
    return;
  }
  fragColor = vec4(c.rgb * c.a, c.a);
}
`;

const FONT = '"Noto Sans JP","Yu Gothic","Hiragino Sans","Meiryo",sans-serif';
const finiteOr = (x: number | undefined, fallback = 0): number =>
  typeof x === 'number' && Number.isFinite(x) ? x : fallback;
const clamp = (x: number, lo: number, hi: number): number => {
  const v = Number.isFinite(x) ? x : lo;
  return v < lo ? lo : v > hi ? hi : v;
};
const clamp01 = (x: number): number => (!Number.isFinite(x) || x <= 0 ? 0 : x >= 1 ? 1 : x);
const clampMax = (x: number, hi: number): number => (!Number.isFinite(x) || x <= 0 ? 0 : x >= hi ? hi : x);
const easeOut = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);
const fract = (x: number): number => x - Math.floor(x);
const hashN = (n: number): number => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

type Uniforms = Record<string, WebGLUniformLocation | null>;

interface Prog {
  program: WebGLProgram;
  u: Uniforms;
}

interface KHRParallelShaderCompile {
  COMPLETION_STATUS_KHR: number;
}

interface PendingCompile {
  fs: WebGLShader;
  prog: WebGLProgram;
  phase: 'compile' | 'link';
}

const SHADER_UNIFORM_NAMES = [
  'uTime', 'uResolution', 'uBpm', 'uBeatPhase', 'uBass', 'uMid', 'uHigh', 'uEnergy',
  'uBeatPulse', 'uDropImpulse', 'uIntensity', 'uSafeStrobe', 'uPalette', 'uAudioTex'
];

const BAND_LOG_ANCHORS = [
  Math.log(40 / 20) / Math.log(800),
  Math.log(90 / 20) / Math.log(800),
  Math.log(165 / 20) / Math.log(800),
  Math.log(500 / 20) / Math.log(800),
  Math.log(2000 / 20) / Math.log(800),
  Math.log(5800 / 20) / Math.log(800),
  Math.log(11500 / 20) / Math.log(800)
];

const PALETTE_MAP = new Map(COLOR_PALETTES.map((p) => [p.id, p]));
const MOOD_MAP = new Map(MOODS.map((m) => [m.id, m]));
const CROWD_HYPE_MAP = new Map(CROWD_HYPE_TRIGGERS.map((t) => [t.id, t]));
const OVERLAY_GROUP_MAP = new Map(OVERLAY_EFFECTS.map((o) => [o.id, o.group]));
const FULL_FRAME_OVERLAY_IDS = new Set<string>([
  'marquee_scroll',
  'vertical_tategaki',
  'rgb_prism_split',
  'aurora_shimmer',
  'laser_scan_grid',
  'binary_matrix',
  'pendulum_swing',
  'equalizer_columns',
  'spiral_vortex_in',
  'turntable_scratch',
  'sonic_ripple_echo',
  'secret_sky_float',
  'sakura_drift',
  'autumn_momiji_fall',
  'firefly_lanterns',
  'starlight_constellation',
  'water_mirror_reflection',
  'bamboo_wind_sway',
  'ink_wash_fade',
  'moonlight_glow',
  'torii_crimson_seal',
  'origami_fold'
]);

const cssRgb = (c: number[], a = 1): string =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${clamp01(a)})`;

const hypeMetaOf = (id: CrowdHypeId): { jp: string; dur: number } => {
  const i = CROWD_HYPE_MAP.get(id);
  return { jp: i?.jp ?? '', dur: i?.durationMs ?? 0 };
};

export class WebGL2Compositor {
  public onSuggestion: ((suggestion: string) => void) | null = null;

  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject | null = null;
  private vs!: WebGLShader;
  private parallelExt: KHRParallelShaderCompile | null = null;
  private progs = new Map<string, Prog | null>();
  private pendingCompiles = new Map<string, PendingCompile>();
  private trans!: Prog;
  private post!: Prog;
  private tex!: Prog;

  private targets: { a: Target; b: Target; c: Target } | null = null;
  private tw = 0;
  private th = 0;

  private overlayBandCanvas = document.createElement('canvas');
  private overlayBandCtx: CanvasRenderingContext2D;
  private overlayBandTex!: WebGLTexture;
  private overlayFullCanvas = document.createElement('canvas');
  private overlayFullCtx: CanvasRenderingContext2D;
  private overlayFullTex!: WebGLTexture;
  private directOverlayCanvas: HTMLCanvasElement | null = null;
  private directOverlayCtx: CanvasRenderingContext2D | null = null;
  private directOverlayDrawn = false;
  private directOverlayLastFull = false;
  private directOverlayOpacity = '1';
  private hypeCanvas = document.createElement('canvas');
  private hypeCtx: CanvasRenderingContext2D;
  private hypeTex!: WebGLTexture;
  private audioTex!: WebGLTexture;
  private audioTexBytes = new Uint8Array(128);
  private fallbackPeak64 = new Float32Array(64);
  private texSizes = new Map<WebGLTexture, { w: number; h: number }>();
  private logoCache = new Map<string, HTMLImageElement>();
  private contextLost = false;
  private readonly onContextLost: (e: Event) => void;
  private readonly onContextRestored: () => void;

  // Dynamic musical shader speed (2nd-order AE Timewarp) & Accurate 64-Band FFT Spectrum Punch Envelope
  private speedStage1 = 1;
  private currentSpeed = 1;
  private aiBounceSmooth = 0.75;
  private liveEffectiveBgBounce = 0.75;
  private specPrevLow = 0;
  private specLowFloor = 0.12;
  private specPeakEnv = 0.35;
  private specPunchHoldSec = 0;
  private specPunchEnv = 0;
  private specBassEnv = 0;

  private dsp: DspFrame | null = null;
  private state: StageState | null = null;
  private nowMs = 0;
  private audioTime = 0;
  private lastAudioWall = 0;

  // shader / transition tracking
  private curShaderId = '';
  private prevShaderId = '';
  private desiredShaderId = '';
  private desiredTransition: TransitionType = 'crossfade';
  private desiredOnDrop = false;
  private transStart = 0;
  private transDur = 0;
  private transMode = 0;
  private renderCount = 0;
  private prewarmQueue: string[] = [];
  private prewarmQueueIdx = 0;
  private prewarmSeededMood: MoodId | null = null;
  private prewarmSeededIgpu: boolean | null = null;

  // L4 overlay & L5 hype cadence tracking + BPM-synced Kinetic Cross-Morph state
  private lastOverlayMs = -1e9;
  private lastOverlaySig = '';
  private curOverlayKey = '';
  private curOverlaySnapshot: OverlayPreset | null = null;
  private prevOverlaySnapshot: OverlayPreset | null = null;
  private ovTransStart = 0;
  private ovTransDur = 0;
  private lastHypeMs = -1e9;
  private lastHypeSig = '';
  private lastHypeAny = false;

  // L6
  private blackAlpha = 0;
  private lastUpdateMs = 0;

  // adaptive quality & hardware detection
  private isPreview = false;
  private isSoftwareGl = false;
  private isIntegratedGpu = false;
  private externalFpsCap: number | null = null;
  private frameTimes = new Float32Array(90);
  private frameTimeIdx = 0;
  private frameCount = 0;
  private frameTimeSum = 0;
  private lastRenderMs = 0;
  private lastFrameDeltaMs = 0;
  private fps = 60;
  private lastFpsCheck = 0;
  private lastSuggestAt = -1e9;
  private lowSince = 0;
  private autoScale: 1 | 0.67 | 0.5 = 1;
  private autoTarget: 60 | 30 = 60;
  private autoPostOff = false;
  private appliedScale = 1;
  private appliedIgpu = false;
  private appliedOvSharp = true;
  private ovBandFrac = 0.66;
  private ovBandVirtualH = 576;
  private ovFullVirtualH = 432;
  private disposed = false;

  // HDR pipeline: RGBA16F FBOs when EXT_color_buffer_float is present AND a test FBO is complete.
  private hdrFbo = false;

  // palette (resolved, lerped 0.6s on change, hue-shifted)
  private palKey = '';
  private palFrom = new Float32Array(15);
  private palTo = new Float32Array(15);
  private palCur = new Float32Array(15);
  private palStart = 0;
  private palOut = new Float32Array(15);
  private palRGB: [number, number, number][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];

  constructor(canvas: HTMLCanvasElement, opts?: { preview?: boolean; directOverlayCanvas?: HTMLCanvasElement | null }) {
    this.canvas = canvas;
    this.isPreview = !!opts?.preview;
    if (opts?.directOverlayCanvas) {
      // NEVER use `desynchronized: true` on a transparent 2D canvas stacked over WebGL2 in Win32/WebView2 F11:
      // it triggers DWM DirectComposition swapchain freezes on Intel UHD/Iris GPUs!
      const dctx = opts.directOverlayCanvas.getContext('2d', { alpha: true });
      if (dctx) {
        this.directOverlayCanvas = opts.directOverlayCanvas;
        this.directOverlayCtx = dctx;
      }
    }
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });
    if (!gl) throw new Error('WebGL2 not supported');
    this.gl = gl;
    this.parallelExt = gl.getExtension('KHR_parallel_shader_compile') as KHRParallelShaderCompile | null;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = String(
      (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? ''
    );
    this.isSoftwareGl = /swiftshader|llvmpipe|software|basic render/i.test(rendererInfo);
    this.isIntegratedGpu =
      !this.isSoftwareGl &&
      /intel.*(uhd|hd graphics|iris)|radeon\(tm\)\s*graphics|vega\s*\d|apple m\d/i.test(rendererInfo);
    const ob = this.overlayBandCanvas.getContext('2d');
    const ofull = this.overlayFullCanvas.getContext('2d');
    const h = this.hypeCanvas.getContext('2d');
    if (!ob || !ofull || !h) throw new Error('2D canvas unavailable');
    this.overlayBandCtx = ob;
    this.overlayFullCtx = ofull;
    this.hypeCtx = h;

    this.onContextLost = (e: Event) => {
      e.preventDefault();
      if (this.disposed) return;
      this.contextLost = true;
      this.pendingCompiles.clear();
      this.progs.clear();
      this.targets = null;
      this.tw = 0;
      this.th = 0;
      this.texSizes.clear();
      this.prevShaderId = '';
      this.transDur = 0;
      this.lastOverlaySig = '';
      this.prewarmSeededMood = null;
      this.prewarmSeededIgpu = null;
      console.warn('[compositor] WebGL2 context lost — waiting for automatic restore');
    };
    this.onContextRestored = () => {
      if (this.disposed) return;
      this.contextLost = false;
      if (this.initGlResources()) {
        this.lastOverlaySig = '';
        this.lastRenderMs = 0;
        this.lastAudioWall = 0;
        console.info('[compositor] WebGL2 context restored — resumed live rendering');
      } else {
        this.contextLost = true;
      }
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    // Pre-warm DirectWrite CJK & Latin font faces + Skia D3D11 additive radial-gradient pipeline once at startup
    // so first Hype / Test Drop burst never stalls!
    h.font = `900 32px ${FONT}`;
    h.fillStyle = 'rgba(0,0,0,0)';
    h.fillText('3 2 1 DROP 手を上げて 跳べ 騒げ 領域展開 アンコール', 0, 0);
    h.save();
    h.globalCompositeOperation = 'lighter';
    const warmGrad = h.createRadialGradient(2, 2, 0, 2, 2, 4);
    warmGrad.addColorStop(0, 'rgba(255,255,255,0.01)');
    warmGrad.addColorStop(1, 'rgba(0,0,0,0)');
    h.fillStyle = warmGrad;
    h.fillRect(0, 0, 4, 4);
    h.restore();
    h.clearRect(0, 0, this.hypeCanvas.width || 1, this.hypeCanvas.height || 1);

    if (!this.initGlResources()) {
      throw new Error('Compositor internal shader failed');
    }
  }

  private initGlResources(): boolean {
    const gl = this.gl;
    if (gl.isContextLost()) return false;
    this.parallelExt = gl.getExtension('KHR_parallel_shader_compile') as KHRParallelShaderCompile | null;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vs = this.compile(gl.VERTEX_SHADER, VERT);
    if (!vs) return false;
    this.vs = vs;
    const mkProg = (frag: string, names: string[]): Prog | null => {
      const p = this.link(frag);
      if (!p) return null;
      return { program: p, u: this.locs(p, names) };
    };
    const trans = mkProg(TRANSITION_FRAG, ['uA', 'uB', 'uMix', 'uMode', 'uRes', 'uUvScale']);
    const post = mkProg(POST_FRAG, POST_UNIFORMS);
    const tex = mkProg(TEX_FRAG, ['uTex', 'uSolid', 'uUseTex', 'uLinearHdr', 'uBand']);
    if (!trans || !post || !tex) return false;
    this.trans = trans;
    this.post = post;
    this.tex = tex;
    this.overlayBandTex = this.makeTex();
    this.overlayFullTex = this.makeTex();
    this.hypeTex = this.makeTex();
    this.audioTex = this.makeAudioTex();
    this.texSizes.clear();
    this.hdrFbo = this.isPreview ? false : this.detectFloatFbo();
    this.targets = null;
    this.tw = 0;
    this.th = 0;
    this.resize();
    this.prewarmInternalPipelines();
    return !gl.isContextLost();
  }

  private prewarmInternalPipelines(): void {
    if (!this.targets || this.gl.isContextLost()) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    // 1) Pre-specialize TRANSITION_FRAG (crossfade + mangawipe) into FBO c
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.c.fbo);
    gl.viewport(0, 0, 2, 2);
    gl.disable(gl.BLEND);
    gl.useProgram(this.trans.program);
    this.bindTex(0, this.targets.b.tex);
    this.bindTex(1, this.targets.a.tex);
    gl.uniform1i(this.trans.u.uA, 0);
    gl.uniform1i(this.trans.u.uB, 1);
    gl.uniform2f(this.trans.u.uRes, 16, 16);
    gl.uniform2f(this.trans.u.uUvScale, 1, 1);
    gl.uniform1f(this.trans.u.uMix, 0.5);
    for (let m = 0; m <= 1; m++) {
      gl.uniform1f(this.trans.u.uMode, m);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // 2) Pre-specialize TEX_FRAG premultiplied, HDR & clarity-anchor blend modes into FBO c
    for (const hdrMode of [0, 1, -0.92]) {
      this.blendTexture(this.overlayBandTex, hdrMode, true);
      this.blendTexture(this.overlayFullTex, hdrMode, false);
    }
    // 3) Pre-specialize ALL 9 POST_FRAG modes into default framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, 2, 2);
    gl.disable(gl.BLEND);
    gl.useProgram(this.post.program);
    this.bindTex(0, this.targets.c.tex);
    gl.uniform1i(this.post.u.uTex, 0);
    gl.uniform2f(this.post.u.uRes, 16, 16);
    gl.uniform1f(this.post.u.uLite, 0);
    gl.uniform1f(this.post.u.uIntensity, 1);
    for (const dropVal of [0, 0.8]) {
      gl.uniform1f(this.post.u.uDrop, dropVal);
      for (const safeFlag of [0, 1]) {
        gl.uniform1f(this.post.u.uSafe, safeFlag);
        for (let m = 0; m <= 8; m++) {
          gl.uniform1f(this.post.u.uMode, m);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      }
    }
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // ------------------------------------------------------------------ public API

  setExternalFpsCap(cap: number | null): void {
    this.externalFpsCap = cap !== null && cap > 0 ? cap : null;
  }

  hasIntegratedGpu(): boolean {
    return this.isIntegratedGpu;
  }

  hasSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  isContextLost(): boolean {
    return this.contextLost || this.gl.isContextLost();
  }

  resetAutoQuality(): void {
    this.autoScale = 1;
    this.autoTarget = 60;
    this.autoPostOff = false;
  }

  private commitShaderSwitch(
    nextId: string,
    transition: TransitionType,
    onDrop: boolean,
    nowMs: number
  ): void {
    if (nextId === this.curShaderId) return;
    if (!this.curShaderId) {
      this.curShaderId = nextId;
      return;
    }
    const mode = onDrop || transition === 'hardcut' ? 'hardcut' : transition;
    // Lock transition duration strictly to live musical BPM so visual switches land in rhythm!
    const liveBpm = this.dsp && Number.isFinite(this.dsp.bpm) && this.dsp.bpm > 40 ? clamp(this.dsp.bpm, 75, 175) : 124;
    const beatMs = 60000 / liveBpm;
    if (mode === 'hardcut') {
      // Micro-snap (1/5 beat ~95ms) on real Drops: punchy impact without jarring 1-frame tear
      this.prevShaderId = this.curShaderId;
      this.transStart = nowMs;
      this.transDur = Math.round(clamp(beatMs * 0.20, 80, 120));
      this.transMode = 0;
    } else {
      this.prevShaderId = this.curShaderId;
      this.transStart = nowMs;
      // 1 full beat for Manga Wipe, 2 full beats for Crossfade (bounded on iGPU for 60 FPS)
      this.transDur =
        mode === 'mangawipe'
          ? Math.round(clamp(beatMs, 380, 620))
          : Math.round(clamp(beatMs * 2, 650, this.isIntegratedGpu ? 940 : 1250));
      this.transMode = mode === 'mangawipe' ? 1 : 0;
    }
    this.curShaderId = nextId;
  }

  update(dsp: DspFrame, state: StageState, nowMs: number): void {
    this.dsp = dsp;
    this.state = state;
    const dt = this.lastUpdateMs ? Math.min(0.25, (nowMs - this.lastUpdateMs) / 1000) : 0;
    this.lastUpdateMs = nowMs;
    this.nowMs = nowMs;

    // L6 fade
    const target = state.blackout ? 1 : 0;
    if (!state.blackoutFade) this.blackAlpha = target;
    else if (this.blackAlpha < target) this.blackAlpha = Math.min(target, this.blackAlpha + dt / 0.5);
    else if (this.blackAlpha > target) this.blackAlpha = Math.max(target, this.blackAlpha - dt / 0.5);

    this.updatePalette(state, nowMs);

    // shader selection (never block live hardware frames waiting for cold shader compile!)
    const sens = clamp(finiteOr(state.audioSensitivity, 1), 0, 3.0);
    const dropScaled = clampMax(dsp.dropImpulse * sens, 1.2);
    const wanted = this.pickShader(state);
    if (wanted) {
      if (!this.curShaderId) {
        this.curShaderId = wanted.id;
        this.desiredShaderId = wanted.id;
      } else if (wanted.id === this.curShaderId) {
        this.desiredShaderId = wanted.id;
      } else {
        const onDrop = dropScaled > 0.7;
        const canAsyncDefer = Boolean(this.parallelExt && !this.isSoftwareGl);
        if (this.progs.has(wanted.id) || !canAsyncDefer) {
          this.desiredShaderId = wanted.id;
          this.commitShaderSwitch(wanted.id, state.transition, onDrop, nowMs);
        } else {
          this.desiredShaderId = wanted.id;
          this.desiredTransition = state.transition;
          this.desiredOnDrop = onDrop;
          this.startAsyncCompile(wanted.id);
        }
      }
    }
  }

  private needsFullFrameOverlay(ov?: OverlayPreset): boolean {
    if (!ov) return false;
    const grp = OVERLAY_GROUP_MAP.get(ov.effect);
    if (grp === 'fx3d' || grp === 'drop' || FULL_FRAME_OVERLAY_IDS.has(ov.effect)) {
      return true;
    }
    if ((ov.textScale ?? 1) > 1.32) return true;
    if (ov.displayMode === 'logo' && (ov.logoScale ?? 1) > 1.38) return true;
    return false;
  }

  resize(): void {
    if (this.disposed || this.contextLost || this.gl.isContextLost()) return;
    const cw = this.canvas.clientWidth || this.canvas.width || 1280;
    const ch = this.canvas.clientHeight || this.canvas.height || 720;
    const rawScale = this.effectiveScale();
    const dpr =
      typeof window !== 'undefined'
        ? Math.min(2, Math.max(1, window.devicePixelRatio || 1))
        : 1;
    const igpu = Boolean(this.state?.adaptive.igpuMode);
    const ovSharp = Boolean(this.state?.overlay.enabled ?? true);
    this.appliedScale = rawScale;
    this.appliedIgpu = igpu;
    this.appliedOvSharp = ovSharp;

    // 1) Output WebGL2 backbuffer: when Stage uses native 1:1 Direct-Display Overlay Canvas,
    //    WebGL2 ONLY renders the glowing background shader + bloom (zero text!), so 896x504 on iGPU
    //    gives huge 60-FPS headroom even with real Windows DWM 1920x1080 + Control Deck open!
    let w = Math.max(16, Math.round(cw * dpr));
    let h = Math.max(16, Math.round(ch * dpr));
    const maxW = this.isPreview ? 768 : this.isIntegratedGpu ? (this.directOverlayCanvas ? 768 : 1024) : 1920;
    const maxH = this.isPreview ? 432 : this.isIntegratedGpu ? (this.directOverlayCanvas ? 432 : 576) : 1080;
    if (w > maxW) {
      h = Math.max(16, Math.round(h * (maxW / w)));
      w = maxW;
    }
    if (h > maxH) {
      w = Math.max(16, Math.round(w * (maxH / h)));
      h = maxH;
    }
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;

    // 1b) Native 1:1 Direct-Display Overlay Canvas (Stage only):
    //     Fixed size (1600x900 on iGPU, 1920x1080 on dGPU) — NEVER resized during overlayAutoCycle
    //     to eliminate periodic Skia surface reallocation & DOM style micro-hitches!
    if (this.directOverlayCanvas && this.directOverlayCtx) {
      // Keep DirectWrite glyphs razor-sharp while cutting 1080p F11 DWM alpha-blend fillrate on Intel iGPU
      const maxDirectW = igpu ? 960 : this.isIntegratedGpu ? 1152 : 1920;
      const maxDirectH = igpu ? 540 : this.isIntegratedGpu ? 648 : 1080;
      let dw = Math.max(16, Math.round(cw * dpr));
      let dh = Math.max(16, Math.round(ch * dpr));
      if (dw > maxDirectW) {
        dh = Math.max(16, Math.round(dh * (maxDirectW / dw)));
        dw = maxDirectW;
      }
      if (dh > maxDirectH) {
        dw = Math.max(16, Math.round(dw * (maxDirectH / dh)));
        dh = maxDirectH;
      }
      if (this.directOverlayCanvas.width !== dw || this.directOverlayCanvas.height !== dh) {
        this.directOverlayCanvas.width = dw;
        this.directOverlayCanvas.height = dh;
        this.lastOverlaySig = '';
        this.directOverlayDrawn = false;
        this.directOverlayLastFull = false;
      }
    }

    // 2) Dual Persistent Overlay Canvases (Tight-Band 1:1 + Full-Frame):
    //    Pre-allocating both eliminates repeated Skia D3D11 surface + gl.texImage2D reallocations
    //    when overlayAutoCycle switches between centered and full-frame effects over multi-hour sets!
    const bandFrac = 0.66;
    const bw = w;
    const bh = Math.max(16, Math.round(h * bandFrac));
    this.ovBandFrac = bh / h;
    this.ovBandVirtualH = h;
    let bandResized = false;
    if (this.overlayBandCanvas.width !== bw) {
      this.overlayBandCanvas.width = bw;
      bandResized = true;
    }
    if (this.overlayBandCanvas.height !== bh) {
      this.overlayBandCanvas.height = bh;
      bandResized = true;
    }
    if (bandResized || !this.texSizes.has(this.overlayBandTex)) {
      this.lastOverlaySig = '';
      this.overlayBandCtx.clearRect(0, 0, bw, bh);
      this.uploadCanvas(this.overlayBandTex, this.overlayBandCanvas);
    }

    const maxOvW = this.isPreview ? 704 : this.isIntegratedGpu ? 832 : 1600;
    const maxOvH = this.isPreview ? 396 : this.isIntegratedGpu ? 468 : 900;
    let fwOv = w;
    let fhOv = h;
    if (fwOv > maxOvW) {
      fhOv = Math.max(16, Math.round(fhOv * (maxOvW / fwOv)));
      fwOv = maxOvW;
    }
    if (fhOv > maxOvH) {
      fwOv = Math.max(16, Math.round(fwOv * (maxOvH / fhOv)));
      fhOv = maxOvH;
    }
    this.ovFullVirtualH = fhOv;
    let fullResized = false;
    if (this.overlayFullCanvas.width !== fwOv) {
      this.overlayFullCanvas.width = fwOv;
      fullResized = true;
    }
    if (this.overlayFullCanvas.height !== fhOv) {
      this.overlayFullCanvas.height = fhOv;
      fullResized = true;
    }
    if (fullResized || !this.texSizes.has(this.overlayFullTex)) {
      this.lastOverlaySig = '';
      this.overlayFullCtx.clearRect(0, 0, fwOv, fhOv);
      this.uploadCanvas(this.overlayFullTex, this.overlayFullCanvas);
    }

    // 3) Transient Crowd Hype canvas keeps lightweight fillrate budget so multi-trigger bursts stay 60 FPS
    const maxHypeW = this.isPreview ? 640 : igpu ? 640 : this.isIntegratedGpu ? 768 : 960;
    const maxHypeH = this.isPreview ? 360 : igpu ? 360 : this.isIntegratedGpu ? 432 : 540;
    let hw = w;
    let hh = h;
    if (hw > maxHypeW) {
      hh = Math.max(16, Math.round(hh * (maxHypeW / hw)));
      hw = maxHypeW;
    }
    if (hh > maxHypeH) {
      hw = Math.max(16, Math.round(hw * (maxHypeH / hh)));
      hh = maxHypeH;
    }
    let hypeResized = false;
    if (this.hypeCanvas.width !== hw) {
      this.hypeCanvas.width = hw;
      hypeResized = true;
    }
    if (this.hypeCanvas.height !== hh) {
      this.hypeCanvas.height = hh;
      hypeResized = true;
    }
    // Pre-allocate Skia D3D11 shared hype canvas surface + WebGL texture upfront on resize
    if (hypeResized) {
      this.hypeCtx.clearRect(0, 0, hw, hh);
      this.uploadCanvas(this.hypeTex, this.hypeCanvas);
    }

    // 4) Balanced Background L1 FBO resolution: crisp in 1080p fullscreen while preserving 60 FPS on Intel iGPU!
    //    Avoids double-downscaling (igpuMode * 67% previously dropped to 429x241 -> blurry in fullscreen).
    const bgPriorityMul = ovSharp ? (this.isPreview ? 0.62 : this.isIntegratedGpu || igpu ? 0.84 : 0.90) : 1.0;
    const bgScale = this.isPreview ? bgPriorityMul : rawScale * bgPriorityMul;
    let fw = Math.max(16, Math.round(cw * bgScale));
    let fh = Math.max(16, Math.round(ch * bgScale));
    const maxFboW = this.isPreview
      ? 400
      : Math.max(448, Math.round((igpu ? 512 : this.isIntegratedGpu ? 576 : 1600) * rawScale));
    const maxFboH = this.isPreview
      ? 225
      : Math.max(252, Math.round((igpu ? 288 : this.isIntegratedGpu ? 324 : 900) * rawScale));
    if (fw > maxFboW) {
      fh = Math.max(16, Math.round(fh * (maxFboW / fw)));
      fw = maxFboW;
    }
    if (fh > maxFboH) {
      fw = Math.max(16, Math.round(fw * (maxFboH / fh)));
      fh = maxFboH;
    }
    this.allocTargets(fw, fh);
  }

  render(): boolean {
    if (this.disposed || !this.dsp || !this.state) return false;
    const gl = this.gl;
    if (this.contextLost || gl.isContextLost()) {
      this.contextLost = true;
      return false;
    }
    const state = this.state;
    const now = this.nowMs || performance.now();
    const wall = performance.now();

    // frame cap (check BEFORE scaling DSP or touching WebGL state)
    const baseCap = Math.min(state.adaptive.targetFps, this.autoTarget);
    const cap = this.externalFpsCap !== null ? Math.min(baseCap, this.externalFpsCap) : baseCap;
    if (this.lastRenderMs && wall - this.lastRenderMs < 1000 / cap - 1.5) return false;
    if (this.lastRenderMs) {
      const frameDeltaMs = wall - this.lastRenderMs;
      if (frameDeltaMs <= 250) {
        this.lastFrameDeltaMs = frameDeltaMs;
        this.trackFps(frameDeltaMs, wall);
      }
    }
    this.lastRenderMs = wall;

    const effectiveDsp = this.scaleDsp(this.dsp, state);

    // Pure 64-Band FFT Spectrum Onset Analyzer (Fast-Attack / Slow-Release, zero flaky songSection guessing!)
    const rawDt = this.lastAudioWall ? Math.max(0.001, Math.min(0.1, (wall - this.lastAudioWall) / 1000)) : 0.016;
    const bgB = this.updateSpectrumPunchAndBounce(effectiveDsp, state, rawDt);
    this.liveEffectiveBgBounce = bgB;

    // Text & Logo inherit the exact same fast-attack (22ms) / slow-release (`bgRelease`) spectrum punch!
    const textDsp = this.scaleTextDsp(this.dsp, state, bgB);

    // AE Timewarp Beat Speed Sync (2nd-order filter: tau_rise=35ms, tau_fall=180ms)
    const m: Partial<MotionSpeedState> | undefined = state.motion;
    const baseSpeed = clamp(finiteOr(m?.baseSpeed, 1.0), 0.2, 3.5);
    const beatSync = m?.beatSpeedSync ?? true;
    const react = clamp(finiteOr(m?.speedReact, 1.0), 0, 2.5);
    const kickBassSk = clamp01(0.55 * effectiveDsp.beatPulse + 0.45 * effectiveDsp.kick);
    const sens = clamp(finiteOr(state.audioSensitivity, 1.0), 0, 3.0);
    const drive =
      effectiveDsp.speedDrive !== undefined && Number.isFinite(effectiveDsp.speedDrive)
        ? clamp01(effectiveDsp.speedDrive * sens)
        : clamp01(0.72 * kickBassSk + 0.28 * effectiveDsp.buildup);
    const targetSpeed = !beatSync
      ? baseSpeed
      : clamp(baseSpeed * (0.65 + react * (0.95 * drive + 0.45 * effectiveDsp.dropImpulse)), 0.2, 3.5);

    if (!Number.isFinite(this.speedStage1)) this.speedStage1 = targetSpeed;
    if (!Number.isFinite(this.currentSpeed)) this.currentSpeed = targetSpeed;
    if (!Number.isFinite(this.audioTime)) this.audioTime = finiteOr(effectiveDsp.time, 0);

    let frameDt = 0.016;
    if (this.lastAudioWall === 0) {
      this.speedStage1 = targetSpeed;
      this.currentSpeed = targetSpeed;
      this.audioTime = finiteOr(effectiveDsp.time, 0);
      this.lastAudioWall = wall;
    } else {
      const dt = Math.max(0, Math.min(0.1, (wall - this.lastAudioWall) / 1000));
      frameDt = Number.isFinite(dt) ? dt : 0.016;
      this.lastAudioWall = wall;
      const tau1 = targetSpeed > this.speedStage1 ? 0.035 : 0.18;
      this.speedStage1 += (targetSpeed - this.speedStage1) * (1 - Math.exp(-frameDt / tau1));
      const tau2 = this.speedStage1 > this.currentSpeed ? 0.035 : 0.18;
      this.currentSpeed += (this.speedStage1 - this.currentSpeed) * (1 - Math.exp(-frameDt / tau2));
      if (!Number.isFinite(this.speedStage1)) this.speedStage1 = targetSpeed;
      if (!Number.isFinite(this.currentSpeed)) this.currentSpeed = targetSpeed;
      this.audioTime += Math.max(0, frameDt * this.currentSpeed * (0.65 + 0.55 * bgB));
      if (this.audioTime >= 3600) this.audioTime %= 3600;
    }

    this.uploadAudioTex(effectiveDsp, frameDt);

    // render scale / iGPU mode / overlay-enabled change (overlay band <-> full swaps zero-alloc!)
    if (
      !this.targets ||
      this.effectiveScale() !== this.appliedScale ||
      Boolean(state.adaptive.igpuMode) !== this.appliedIgpu ||
      Boolean(state.overlay.enabled) !== this.appliedOvSharp
    ) {
      this.resize();
    }
    if (!this.targets) return false;
    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    // L6: fully black -> skip everything
    if (this.blackAlpha >= 1) {
      if (this.directOverlayCanvas && this.directOverlayCtx && this.directOverlayDrawn) {
        this.directOverlayCtx.setTransform(1, 0, 0, 1, 0, 0);
        this.directOverlayCtx.clearRect(0, 0, this.directOverlayCanvas.width, this.directOverlayCanvas.height);
        this.directOverlayDrawn = false;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    }

    const domain = state.activeTriggers.some((t) => t.id === 'domain_darken');
    const postOn = state.adaptive.postFxEnabled && !this.autoPostOff;
    const ov = state.overlay;
    const showOverlay = ov.enabled && !domain;
    // Keep Main Text 100% crisp post-PostFX on integrated GPUs / iGPU mode so PostFX blur/glitch never softens text
    // AND avoid double full-screen overlay blending!
    const l4PrePost =
      showOverlay &&
      ov.affectedByPostFX &&
      state.postFxMode !== 'kaleidoscope' &&
      !this.isIntegratedGpu &&
      !state.adaptive.igpuMode;

    // Advance non-blocking 2-phase shader compilations & commit any newly ready shader switch
    this.pollPendingCompiles();
    if (this.desiredShaderId && this.desiredShaderId !== this.curShaderId && this.progs.has(this.desiredShaderId)) {
      this.commitShaderSwitch(this.desiredShaderId, this.desiredTransition, this.desiredOnDrop, now);
    }

    // ---- L1 (rendered into decoupled this.tw x this.th HDR FBOs)
    const FW = this.tw;
    const FH = this.th;
    const cur = this.curShaderId ? getShaderById(this.curShaderId) : undefined;
    const t = this.transDur > 0 ? clamp01((now - this.transStart) / this.transDur) : 1;
    const transitioning = this.prevShaderId !== '' && t < 1;
    if (!transitioning) this.prevShaderId = '';
    const { a, b, c } = this.targets;
    if (transitioning) {
      // Always render both transition sources at exact 1:1 FW x FH (uUvScale = 1, 1) so transitions
      // never zoom, crop, or stretch aspect ratio when switching between shaders!
      this.drawShader(this.prevShaderId, b, effectiveDsp, state, FW, FH);
      this.drawShader(this.curShaderId, a, effectiveDsp, state, FW, FH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
      gl.viewport(0, 0, FW, FH);
      gl.useProgram(this.trans.program);
      this.bindTex(0, b.tex);
      this.bindTex(1, a.tex);
      gl.uniform1i(this.trans.u.uA, 0);
      gl.uniform1i(this.trans.u.uB, 1);
      gl.uniform1f(this.trans.u.uMix, t);
      gl.uniform1f(this.trans.u.uMode, this.transMode);
      gl.uniform2f(this.trans.u.uRes, FW, FH);
      gl.uniform2f(this.trans.u.uUvScale, 1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (cur) {
      this.drawShader(cur.id, c, effectiveDsp, state);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
      gl.viewport(0, 0, FW, FH);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // Track BPM-synced Kinetic Cross-Morph when Text/Logo effect or content switches
    const ovMorphKey = showOverlay
      ? `${ov.effect}|${ov.displayMode ?? 'text'}|${ov.text}|${ov.subtext}|${ov.logoDataUrl ? ov.logoDataUrl.length : 0}`
      : '';
    if (showOverlay) {
      if (this.curOverlayKey && ovMorphKey !== this.curOverlayKey && this.curOverlaySnapshot) {
        const liveBpm = Number.isFinite(effectiveDsp.bpm) && effectiveDsp.bpm > 40 ? clamp(effectiveDsp.bpm, 75, 175) : 124;
        const beatMs = 60000 / liveBpm;
        this.prevOverlaySnapshot = this.curOverlaySnapshot;
        this.ovTransStart = now;
        // 0.65 beat smooth kinetic cross-morph (~260-360ms at 110-140 BPM)
        this.ovTransDur = Math.round(clamp(beatMs * 0.65, 220, 380));
      }
      if (ovMorphKey !== this.curOverlayKey) {
        this.curOverlayKey = ovMorphKey;
        this.curOverlaySnapshot = { ...ov };
      }
    } else {
      this.curOverlayKey = '';
      this.curOverlaySnapshot = null;
      this.prevOverlaySnapshot = null;
      this.ovTransDur = 0;
    }
    const ovMorphT =
      this.prevOverlaySnapshot && this.ovTransDur > 0 ? clamp01((now - this.ovTransStart) / this.ovTransDur) : 1;
    const isOvMorphing = Boolean(this.prevOverlaySnapshot && ovMorphT < 1);
    if (!isOvMorphing) {
      this.prevOverlaySnapshot = null;
    }

    // ---- L2/L4 (overlay: native 1:1 Full-HD/4K direct canvas on Stage when !l4PrePost, or WebGL2 fallback)
    const useDirectOverlay = Boolean(this.directOverlayCanvas && this.directOverlayCtx && !l4PrePost);
    const useFullOv = this.needsFullFrameOverlay(ov) || (isOvMorphing && this.needsFullFrameOverlay(this.prevOverlaySnapshot ?? undefined));
    const activeOvCanvas = useFullOv ? this.overlayFullCanvas : this.overlayBandCanvas;
    const activeOvCtx = useFullOv ? this.overlayFullCtx : this.overlayBandCtx;
    const activeOvTex = useFullOv ? this.overlayFullTex : this.overlayBandTex;
    const activeOvVirtualH = useFullOv ? this.ovFullVirtualH : this.ovBandVirtualH;
    const useCenterBand = !useFullOv && this.ovBandFrac < 0.999;

    if (useDirectOverlay && this.directOverlayCanvas && this.directOverlayCtx) {
      if (!showOverlay) {
        if (this.directOverlayDrawn) {
          this.directOverlayCtx.setTransform(1, 0, 0, 1, 0, 0);
          this.directOverlayCtx.clearRect(0, 0, this.directOverlayCanvas.width, this.directOverlayCanvas.height);
          this.directOverlayDrawn = false;
          this.directOverlayLastFull = false;
        }
      } else {
        const dw = this.directOverlayCanvas.width;
        const dh = this.directOverlayCanvas.height;
        const ovSig = `D|${useFullOv ? 'F' : 'B'}|${dw}x${dh}|${ov.effect}|${ov.displayMode ?? 'text'}|${ov.text}|${ov.subtext}|${ov.textScale ?? 1}|${ov.logoScale ?? 1}|${ov.logoDataUrl ? ov.logoDataUrl.length : 0}`;
        // Uncap cadence during active 0.3s Kinetic Cross-Morph so text transitions feel buttery 60 FPS!
        const minOvInterval = isOvMorphing ? 0 : this.isIntegratedGpu ? 33 : 0;
        if (ovSig !== this.lastOverlaySig || isOvMorphing || wall - this.lastOverlayMs >= minOvInterval) {
          this.lastOverlaySig = ovSig;
          this.lastOverlayMs = wall;
          const ctx = this.directOverlayCtx;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          // Dirty-rect clearRect: when centered -> centered (and not morphing), only clear middle 62% band
          if (!useFullOv && !this.directOverlayLastFull && this.directOverlayDrawn && !isOvMorphing) {
            const bandY = Math.floor(dh * 0.19);
            const bandH = Math.ceil(dh * 0.62);
            ctx.clearRect(0, bandY, dw, bandH);
          } else {
            ctx.clearRect(0, 0, dw, dh);
          }
          this.drawOverlayWithMorph(ctx, dw, dh, ov, textDsp, now, dh, ovMorphT);
          this.directOverlayDrawn = true;
          this.directOverlayLastFull = useFullOv;
        }
        const opStr = this.blackAlpha > 0 ? String(Math.max(0, 1 - this.blackAlpha)) : '1';
        if (opStr !== this.directOverlayOpacity) {
          this.directOverlayOpacity = opStr;
          this.directOverlayCanvas.style.opacity = opStr;
        }
      }
    } else {
      if (this.directOverlayCanvas && this.directOverlayCtx && this.directOverlayDrawn) {
        this.directOverlayCtx.setTransform(1, 0, 0, 1, 0, 0);
        this.directOverlayCtx.clearRect(0, 0, this.directOverlayCanvas.width, this.directOverlayCanvas.height);
        this.directOverlayDrawn = false;
      }
      if (showOverlay) {
        const ovSig = `${useFullOv ? 'F' : 'B'}|${ov.effect}|${ov.displayMode ?? 'text'}|${ov.text}|${ov.subtext}|${ov.textScale ?? 1}|${ov.logoScale ?? 1}|${ov.logoDataUrl ? ov.logoDataUrl.length : 0}`;
        const minOvInterval = isOvMorphing
          ? 0
          : this.isPreview
            ? 31
            : this.isIntegratedGpu && state.activeTriggers.length > 0
              ? 24
              : 0;
        if (ovSig !== this.lastOverlaySig || isOvMorphing || wall - this.lastOverlayMs >= minOvInterval) {
          this.lastOverlaySig = ovSig;
          this.lastOverlayMs = wall;
          this.drawL4(
            activeOvCtx,
            ov,
            textDsp,
            now,
            activeOvCanvas.width,
            activeOvCanvas.height,
            activeOvVirtualH,
            ovMorphT
          );
          this.uploadCanvas(activeOvTex, activeOvCanvas);
        }
      }
      if (showOverlay && l4PrePost) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
        gl.viewport(0, 0, FW, FH);
        this.blendTexture(activeOvTex, this.hdrFbo ? 1.0 : 0.5, useCenterBand, FW, FH);
      }
    }

    // ---- L3 post -> screen (reads sacrificed low-res c.tex -> 100% L2 texture cache hit, outputs crisp W x H)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.useProgram(this.post.program);
    this.bindTex(0, c.tex);
    gl.uniform1i(this.post.u.uTex, 0);
    gl.uniform2f(this.post.u.uRes, W, H);
    // tone-map ALWAYS runs; uLite=1 -> tone-map-only (post-FX off / adaptive)
    gl.uniform1f(this.post.u.uLite, postOn ? 0 : 1);
    gl.uniform1f(this.post.u.uMode, POST_MODE_INDEX[state.postFxMode] ?? 0);
    const postLowEnergy = clampMax(0.45 * effectiveDsp.sub + 0.40 * this.specBassEnv + 0.15 * this.specPunchEnv, 1.5);
    gl.uniform1f(this.post.u.uBeatPulse, clampMax(this.specPunchEnv * state.intensity * clamp(bgB, 0, 1.85), 1.6));
    gl.uniform1f(this.post.u.uDrop, effectiveDsp.dropImpulse);
    gl.uniform1f(this.post.u.uIntensity, state.intensity);
    gl.uniform1f(this.post.u.uTime, finiteOr(effectiveDsp.time, 0) % 3600);
    gl.uniform1f(this.post.u.uSafe, state.safeStrobe ? 1 : 0);
    gl.uniform1f(this.post.u.uBass, clampMax(this.specBassEnv, 1.6));
    gl.uniform1f(this.post.u.uEnergy, postLowEnergy);
    gl.uniform1f(this.post.u.uKick, clampMax(this.specPunchEnv, 1.6));
    gl.uniform1f(this.post.u.uBgBounce, bgB);
    gl.uniform1f(this.post.u.uBeatPhase, effectiveDsp.beatPhase);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- L4 (WebGL2 composite only when NOT using native 1:1 direct overlay canvas)
    if (showOverlay && !useDirectOverlay) {
      this.blendTexture(activeOvTex, l4PrePost ? -0.92 : 0, useCenterBand, W, H);
    }

    // ---- L5 hype (cadence-paced on iGPU/Preview to prevent dual-canvas D3D11 texSubImage2D saturation)
    if (state.activeTriggers.length > 0) {
      const hypeSig = state.activeTriggers.map((tr) => `${tr.id}:${tr.startedAt}`).join('|');
      const minHypeInterval = this.isPreview ? 32 : this.isIntegratedGpu || state.adaptive.igpuMode ? 24 : 0;
      if (hypeSig !== this.lastHypeSig || wall - this.lastHypeMs >= minHypeInterval) {
        this.lastHypeSig = hypeSig;
        this.lastHypeMs = wall;
        const any = this.drawHype(state, effectiveDsp, now, this.hypeCanvas.width, this.hypeCanvas.height);
        this.lastHypeAny = any;
        if (any) {
          this.uploadCanvas(this.hypeTex, this.hypeCanvas);
        }
      }
      if (this.lastHypeAny) {
        this.blendTexture(this.hypeTex, 0, false, W, H);
      }
    } else {
      this.lastHypeSig = '';
      this.lastHypeAny = false;
    }

    // ---- L6 fade
    if (this.blackAlpha > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.tex.program);
      gl.uniform1f(this.tex.u.uUseTex, 0);
      gl.uniform1f(this.tex.u.uLinearHdr, 0);
      gl.uniform4f(this.tex.u.uSolid, 0, 0, 0, this.blackAlpha);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }

    // Staggered background shader pre-warmer (eliminates Drop / Auto-Cycle compile stutter)
    this.renderCount++;
    this.stepPrewarm(state, transitioning, effectiveDsp);
    return true;
  }

  getFps(): number {
    return this.fps;
  }

  getCurrentSpeed(): number {
    return this.currentSpeed;
  }

  dispose(): void {
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored, false);
    const gl = this.gl;
    this.pendingCompiles.forEach((entry) => {
      gl.deleteShader(entry.fs);
      gl.deleteProgram(entry.prog);
    });
    this.pendingCompiles.clear();
    this.progs.forEach((p) => p && gl.deleteProgram(p.program));
    this.progs.clear();
    [this.trans, this.post, this.tex].forEach((p) => p && gl.deleteProgram(p.program));
    this.freeTargets();
    if (this.overlayBandTex) gl.deleteTexture(this.overlayBandTex);
    if (this.overlayFullTex) gl.deleteTexture(this.overlayFullTex);
    if (this.hypeTex) gl.deleteTexture(this.hypeTex);
    if (this.audioTex) gl.deleteTexture(this.audioTex);
    this.texSizes.clear();
    if (this.vs) gl.deleteShader(this.vs);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.logoCache.clear();
    const ext = gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }

  // ------------------------------------------------------------------ adaptive quality

  private effectiveScale(): 1 | 0.67 | 0.5 {
    const s = this.state ? this.state.adaptive.renderScale : 1;
    return (Math.min(s, this.autoScale) as 1 | 0.67 | 0.5);
  }

  private trackFps(frameMs: number, wall: number): void {
    const safeMs = Math.max(0, frameMs);
    if (this.frameCount < 90) {
      this.frameTimes[this.frameTimeIdx] = safeMs;
      this.frameTimeSum += safeMs;
      this.frameCount++;
    } else {
      this.frameTimeSum -= this.frameTimes[this.frameTimeIdx];
      this.frameTimes[this.frameTimeIdx] = safeMs;
      this.frameTimeSum += safeMs;
    }
    this.frameTimeIdx = (this.frameTimeIdx + 1) % 90;
    this.fps = this.frameCount > 0 && this.frameTimeSum > 0 ? 1000 / (this.frameTimeSum / this.frameCount) : 60;
    if (!this.state || wall - this.lastFpsCheck < 500 || this.frameCount < 30) return;
    this.lastFpsCheck = wall;
    const ad = this.state.adaptive;
    if (ad.mode === 'manual') return;
    const target = Math.min(ad.targetFps, this.autoTarget);
    if (this.fps < target * 0.8) {
      if (!this.lowSince) this.lowSince = wall;
    } else {
      this.lowSince = 0;
    }
    if (!this.lowSince || wall - this.lowSince < 1500 || wall - this.lastSuggestAt < 5000) return;
    const scale = this.effectiveScale();
    const fpsTxt = Math.round(this.fps);
    let msg = '';
    let apply: (() => void) | null = null;
    if (!ad.igpuMode && this.state.adaptive.postFxEnabled && !this.autoPostOff && scale === 1 && this.hasHighShader()) {
      msg = `FPS ${fpsTxt} thấp: bật iGPU mode (bỏ shader nặng) / Low FPS: enable iGPU mode`;
    } else if (scale === 1) {
      msg = `FPS ${fpsTxt} thấp: giảm Render Scale xuống 0.67 / Low FPS: lower render scale to 0.67`;
      apply = () => { this.autoScale = 0.67; };
    } else if (scale === 0.67) {
      msg = `FPS ${fpsTxt} thấp: giảm Render Scale xuống 0.5 / Low FPS: lower render scale to 0.5`;
      apply = () => { this.autoScale = 0.5; };
    } else if (ad.postFxEnabled && !this.autoPostOff) {
      msg = `FPS ${fpsTxt} thấp: tắt Post-FX / Low FPS: disable Post-FX`;
      apply = () => { this.autoPostOff = true; };
    } else if (target === 60) {
      msg = `FPS ${fpsTxt} thấp: giới hạn 30 FPS / Low FPS: cap to 30 FPS`;
      apply = () => { this.autoTarget = 30; };
    } else {
      this.lastSuggestAt = wall;
      return;
    }
    this.lastSuggestAt = wall;
    this.lowSince = 0;
    this.frameCount = 0;
    this.frameTimeIdx = 0;
    this.frameTimeSum = 0;
    if (ad.mode === 'auto') {
      if (apply) apply();
      else if (this.onSuggestion) this.onSuggestion(msg);
      if (apply && this.onSuggestion) this.onSuggestion('[auto] ' + msg);
    } else if (this.onSuggestion) {
      this.onSuggestion(msg);
    }
  }

  private hasHighShader(): boolean {
    const s = this.curShaderId ? getShaderById(this.curShaderId) : undefined;
    return !!s && s.gpuCost === 'high';
  }

  private pickShader(state: StageState): ShaderMeta | undefined {
    let s = getShaderById(state.shaderId);
    if (!s) s = getShadersByMood(state.mood)[0] ?? STARTER_SHADERS[0];
    if (s && state.adaptive.igpuMode && s.gpuCost === 'high') {
      const alts = getShadersByMood(s.mood).filter((x) => x.gpuCost !== 'high');
      alts.sort((x, y) => (x.gpuCost === 'med' ? 0 : 1) - (y.gpuCost === 'med' ? 0 : 1));
      if (alts.length) s = alts[0];
    }
    return s;
  }

  // ------------------------------------------------------------------ GL helpers

  private compile(type: number, src: string): WebGLShader | null {
    const gl = this.gl;
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('[compositor] shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  private link(fragSrc: string): WebGLProgram | null {
    const gl = this.gl;
    const fs = this.compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!fs) return null;
    const p = gl.createProgram();
    if (!p) return null;
    gl.attachShader(p, this.vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('[compositor] link error:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  private locs(p: WebGLProgram, names: string[]): Uniforms {
    const u: Uniforms = {};
    for (const n of names) u[n] = this.gl.getUniformLocation(p, n);
    return u;
  }

  private getMaxCachedPrograms(state?: StageState | null): number {
    // Bound D3D11 PSO/shader heap over multi-hour autoCycle sets on Intel iGPU / Preview
    if (this.isPreview) return 24;
    if (this.isIntegratedGpu || state?.adaptive.igpuMode || this.state?.adaptive.igpuMode) return 48;
    return 184;
  }

  private ensurePrewarmQueue(state: StageState): void {
    const igpu = Boolean(state.adaptive.igpuMode) || this.isIntegratedGpu;
    // On integrated GPUs, seed the 6 Mood starter shaders (`candidates[0]`) ONCE at startup
    // and never reset the queue on live Mood switches so background fxc compiles never stall live Drops!
    if (igpu && this.prewarmSeededMood !== null) return;
    if (this.prewarmSeededMood === state.mood && this.prewarmSeededIgpu === igpu) return;
    this.prewarmSeededMood = state.mood;
    this.prewarmSeededIgpu = igpu;

    const queue: string[] = [];
    const seen = new Set<string>();
    const push = (id: string): void => {
      if (!seen.has(id)) {
        seen.add(id);
        queue.push(id);
      }
    };

    // Priority 0: ALWAYS prewarm `candidates[0]` (selected by `setMood`) for ALL 6 Moods first!
    for (const m of MOODS) {
      const candidates = getShadersByMood(m.id);
      if (candidates[0]) push(candidates[0].id);
      if (state.adaptive.igpuMode) {
        const lowAlt = candidates.find((s) => s.gpuCost === 'low') ?? candidates.find((s) => s.gpuCost !== 'high');
        if (lowAlt) push(lowAlt.id);
      }
    }

    if (!igpu) {
      const activeAll = getShadersByMood(state.mood);
      const low = activeAll.filter((s) => s.gpuCost === 'low');
      const med = activeAll.filter((s) => s.gpuCost === 'med');
      const high = activeAll.filter((s) => s.gpuCost === 'high');

      for (const s of low) push(s.id);
      for (const s of med) push(s.id);
      for (const s of high) push(s.id);
    }

    this.prewarmQueue = queue;
    this.prewarmQueueIdx = 0;
  }

  private startAsyncCompile(id: string): boolean {
    if (this.contextLost || this.gl.isContextLost()) return false;
    if (this.progs.has(id) || this.pendingCompiles.has(id)) return false;
    const meta = getShaderById(id);
    if (!meta) {
      this.setCachedProg(id, null, true);
      return false;
    }
    const gl = this.gl;
    // Cancel stale non-desired pending compiles so rapid autoCycle switches never pile up D3D11 compiles
    if (this.pendingCompiles.size >= 2) {
      for (const [pendId, pendEntry] of this.pendingCompiles) {
        if (pendId !== this.desiredShaderId && pendId !== this.curShaderId) {
          this.pendingCompiles.delete(pendId);
          gl.deleteShader(pendEntry.fs);
          gl.deleteProgram(pendEntry.prog);
          if (this.pendingCompiles.size < 2) break;
        }
      }
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const prog = gl.createProgram();
    if (!fs || !prog) {
      if (fs) gl.deleteShader(fs);
      if (prog) gl.deleteProgram(prog);
      return false;
    }
    // Phase 1 ONLY: kick off async GLSL->HLSL compile without calling linkProgram yet
    // (calling linkProgram immediately forces ANGLE D3D11 to resolve compileShader synchronously!).
    gl.shaderSource(fs, meta.fragmentSource);
    gl.compileShader(fs);
    this.pendingCompiles.set(id, { fs, prog, phase: 'compile' });
    return true;
  }

  private pollPendingCompiles(): void {
    if (!this.parallelExt || this.pendingCompiles.size === 0 || this.contextLost || this.gl.isContextLost()) return;
    const gl = this.gl;
    const statusEnum = this.parallelExt.COMPLETION_STATUS_KHR;
    for (const [id, entry] of this.pendingCompiles) {
      if (entry.phase === 'compile') {
        if (gl.getShaderParameter(entry.fs, statusEnum)) {
          if (gl.isContextLost()) {
            this.contextLost = true;
            return;
          }
          if (!gl.getShaderParameter(entry.fs, gl.COMPILE_STATUS)) {
            console.error('[compositor] async shader compile error:', id, gl.getShaderInfoLog(entry.fs));
            this.pendingCompiles.delete(id);
            gl.deleteShader(entry.fs);
            gl.deleteProgram(entry.prog);
            this.setCachedProg(id, null, id !== this.desiredShaderId);
            break;
          }
          // Phase 2: shader translation finished; kick off async HLSL->DXBC D3DCompile link!
          gl.attachShader(entry.prog, this.vs);
          gl.attachShader(entry.prog, entry.fs);
          gl.linkProgram(entry.prog);
          entry.phase = 'link';
          break;
        }
      } else if (gl.getProgramParameter(entry.prog, statusEnum)) {
        if (gl.isContextLost()) {
          this.contextLost = true;
          return;
        }
        this.finalizePendingCompile(id, id !== this.desiredShaderId);
        break;
      }
    }
  }

  private finalizePendingCompile(id: string, isBackgroundPrewarm: boolean): Prog | null {
    const entry = this.pendingCompiles.get(id);
    if (!entry) return null;
    this.pendingCompiles.delete(id);
    const gl = this.gl;
    if (this.contextLost || gl.isContextLost()) {
      this.contextLost = true;
      return null;
    }
    if (entry.phase === 'compile') {
      gl.attachShader(entry.prog, this.vs);
      gl.attachShader(entry.prog, entry.fs);
      gl.linkProgram(entry.prog);
    }
    gl.deleteShader(entry.fs);
    let prog: Prog | null = null;
    if (gl.getProgramParameter(entry.prog, gl.LINK_STATUS)) {
      prog = { program: entry.prog, u: this.locs(entry.prog, SHADER_UNIFORM_NAMES) };
    } else {
      if (gl.isContextLost()) {
        this.contextLost = true;
        return null;
      }
      console.error('[compositor] link error:', gl.getProgramInfoLog(entry.prog));
      gl.deleteProgram(entry.prog);
    }
    if (!this.setCachedProg(id, prog, isBackgroundPrewarm)) {
      if (prog) this.gl.deleteProgram(prog.program);
      return null;
    }
    return prog;
  }

  private stepPrewarm(state: StageState, transitioning: boolean, effectiveDsp: DspFrame): void {
    // Preview compiles active shaders asynchronously on switch via startAsyncCompile;
    // skipping background prewarm in Preview halves D3D11 compiler driver contention!
    if (this.isPreview || this.isSoftwareGl) return;
    if (this.renderCount < 24) return;
    if (transitioning || effectiveDsp.dropImpulse > 0.25 || this.fps < 55 || this.lastFrameDeltaMs > 17.2) return;
    if ((this.isIntegratedGpu || state.adaptive.igpuMode) && (effectiveDsp.beatPulse > 0.25 || effectiveDsp.kick > 0.25)) return;
    if (!this.parallelExt) return;
    const stride = this.prewarmQueueIdx < 8 ? 12 : 20;
    if (this.renderCount % stride !== 0) return;

    const maxCached = this.getMaxCachedPrograms(state);
    if (this.progs.size + this.pendingCompiles.size >= maxCached - 2) return;
    if (this.pendingCompiles.size >= 1) return;

    this.ensurePrewarmQueue(state);
    while (this.prewarmQueueIdx < this.prewarmQueue.length) {
      const id = this.prewarmQueue[this.prewarmQueueIdx++];
      if (!this.progs.has(id) && !this.pendingCompiles.has(id)) {
        if (this.startAsyncCompile(id)) break;
      }
    }
  }

  private setCachedProg(id: string, prog: Prog | null, isBackgroundPrewarm: boolean): boolean {
    const maxCached = this.getMaxCachedPrograms();
    if (this.progs.has(id)) {
      const prev = this.progs.get(id);
      this.progs.delete(id);
      if (prev && prev !== prog) this.gl.deleteProgram(prev.program);
    }
    const activeMood = this.state?.mood;
    while (this.progs.size >= maxCached) {
      let victimId: string | null = null;
      let victimProg: Prog | null = null;
      for (const [candId, candProg] of this.progs) {
        if (candId === id || candId === this.curShaderId || candId === this.prevShaderId) continue;
        if (isBackgroundPrewarm && activeMood && getShaderById(candId)?.mood === activeMood) continue;
        victimId = candId;
        victimProg = candProg;
        break;
      }
      if (victimId === null) {
        return false;
      }
      this.progs.delete(victimId);
      if (victimProg) this.gl.deleteProgram(victimProg.program);
    }
    this.progs.set(id, prog);
    return true;
  }

  private getShaderProg(id: string, isBackgroundPrewarm = false): Prog | null {
    if (this.contextLost || this.gl.isContextLost()) {
      this.contextLost = true;
      return null;
    }
    if (this.progs.has(id)) {
      const existing = this.progs.get(id) ?? null;
      this.progs.delete(id);
      this.progs.set(id, existing);
      return existing;
    }
    if (this.pendingCompiles.has(id)) {
      return this.finalizePendingCompile(id, isBackgroundPrewarm);
    }
    const meta = getShaderById(id);
    let prog: Prog | null = null;
    if (meta) {
      const p = this.link(meta.fragmentSource);
      if (p) {
        prog = {
          program: p,
          u: this.locs(p, SHADER_UNIFORM_NAMES)
        };
      } else {
        if (this.gl.isContextLost()) {
          this.contextLost = true;
          return null;
        }
        console.error('[compositor] failed shader', id);
      }
    }
    if (!this.setCachedProg(id, prog, isBackgroundPrewarm)) {
      if (prog) this.gl.deleteProgram(prog.program);
      return null;
    }
    return prog;
  }

  private drawShader(
    id: string,
    target: Target,
    dsp: DspFrame,
    state: StageState,
    vw = this.tw,
    vh = this.th
  ): void {
    const gl = this.gl;
    const prog = this.getShaderProg(id);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, vw, vh);
    if (!prog) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    gl.useProgram(prog.program);
    const u = prog.u;
    // Strictly Kick + Bass uniforms ONLY (0% vocal/snare/mid/high bleed), driven by fast-attack/slow-release FFT spectrum envelope!
    const bgScale = clamp(finiteOr(this.liveEffectiveBgBounce, state.bgBounce ?? 0.55), 0, 2.0);
    const bassBody = clampMax(this.specBassEnv, 1.6);
    const lowEnergy = clampMax(0.38 * dsp.sub + 0.34 * this.specBassEnv + 0.28 * this.specPunchEnv, 1.5);
    gl.uniform1f(u.uTime, finiteOr(this.audioTime, 0));
    gl.uniform2f(u.uResolution, vw, vh);
    gl.uniform1f(u.uBpm, Number.isFinite(dsp.bpm) && dsp.bpm > 0 ? clamp(dsp.bpm, 40, 240) : 120);
    gl.uniform1f(u.uBeatPhase, bgScale > 0.01 ? clamp01(dsp.beatPhase) : 0);
    gl.uniform1f(u.uBass, bassBody * bgScale);
    gl.uniform1f(u.uMid, bassBody * 0.48 * bgScale);
    gl.uniform1f(u.uHigh, clampMax(this.specPunchEnv, 1.6) * 0.34 * bgScale);
    gl.uniform1f(u.uEnergy, lowEnergy * bgScale);
    gl.uniform1f(u.uBeatPulse, clampMax(this.specPunchEnv, 1.4) * bgScale * 0.78);
    gl.uniform1f(u.uDropImpulse, clampMax(dsp.dropImpulse, 1.2));
    gl.uniform1f(u.uIntensity, clamp(finiteOr(state.intensity, 1.0), 0, 3.0));
    gl.uniform1f(u.uSafeStrobe, state.safeStrobe ? 1 : 0);
    gl.uniform3fv(u.uPalette, this.palOut);
    this.bindTex(2, this.audioTex);
    if (u.uAudioTex) gl.uniform1i(u.uAudioTex, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private makeAudioTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 2, 0, gl.RED, gl.UNSIGNED_BYTE, this.audioTexBytes);
    return t;
  }

  private uploadAudioTex(dsp: DspFrame, dt: number): void {
    const gl = this.gl;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.25, dt) : 0.016;
    const spec = dsp.spectrum64;
    const peak = dsp.peakHold64;
    const bytes = this.audioTexBytes;
    if (spec && spec.length >= 64) {
      const hasPeak = Boolean(peak && peak.length >= 64);
      for (let i = 0; i < 64; i++) {
        const s = clamp01(spec[i]);
        bytes[i] = Math.round(s * 255);
        let p: number;
        if (hasPeak) {
          p = clamp01(peak![i]);
          this.fallbackPeak64[i] = p;
        } else {
          const prevP = Number.isFinite(this.fallbackPeak64[i]) ? this.fallbackPeak64[i] : 0;
          p = s >= prevP ? s : Math.max(s, prevP - 0.55 * safeDt);
          this.fallbackPeak64[i] = clamp01(p);
        }
        bytes[64 + i] = Math.round(p * 255);
      }
    } else {
      const bands = [
        clamp01(dsp.sub),
        clamp01(dsp.kick),
        clamp01(dsp.bass),
        clamp01(dsp.lowMid),
        clamp01(dsp.mid),
        clamp01(dsp.presence),
        clamp01(dsp.air)
      ];
      for (let i = 0; i < 64; i++) {
        const u = i / 63;
        let k = 0;
        while (k < 5 && u > BAND_LOG_ANCHORS[k + 1]) k++;
        const a0 = BAND_LOG_ANCHORS[k];
        const a1 = BAND_LOG_ANCHORS[k + 1];
        const t = a1 > a0 ? clamp01((u - a0) / (a1 - a0)) : 0;
        const m = 0.5 - 0.5 * Math.cos(t * Math.PI);
        const s = clamp01(bands[k] * (1 - m) + bands[k + 1] * m);
        bytes[i] = Math.round(s * 255);
        const prevP = Number.isFinite(this.fallbackPeak64[i]) ? this.fallbackPeak64[i] : 0;
        const p = s >= prevP ? s : Math.max(s, prevP - 0.55 * safeDt);
        this.fallbackPeak64[i] = clamp01(p);
        bytes[64 + i] = Math.round(p * 255);
      }
    }
    this.bindTex(2, this.audioTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.UNSIGNED_BYTE, bytes);
  }

  private makeTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    return t;
  }

  // Float render-target detection: needs EXT_color_buffer_float and a COMPLETE RGBA16F test FBO.
  private detectFloatFbo(): boolean {
    const gl = this.gl;
    if (!gl.getExtension('EXT_color_buffer_float')) return false;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  // ---- palette: resolve (auto -> mood), 0.6s lerp on change, hue shift (YIQ rotation)
  private updatePalette(state: StageState, nowMs: number): void {
    const palEntry = state.paletteId && state.paletteId !== 'auto' ? PALETTE_MAP.get(state.paletteId) : undefined;
    const pal: number[][] = palEntry ? palEntry.palette : (MOOD_MAP.get(state.mood) ?? MOODS[0]).palette;
    const key = palEntry ? palEntry.id : 'mood:' + state.mood;
    if (key !== this.palKey) {
      if (!this.palKey) {
        pal.forEach((c, i) => this.palCur.set(c, i * 3));
      }
      this.palFrom.set(this.palCur);
      pal.forEach((c, i) => this.palTo.set(c, i * 3));
      this.palStart = nowMs;
      this.palKey = key;
    }
    const k = clamp01((nowMs - this.palStart) / 600);
    const e = k * k * (3 - 2 * k);
    for (let i = 0; i < 15; i++) this.palCur[i] = this.palFrom[i] + (this.palTo[i] - this.palFrom[i]) * e;
    // hue rotation in YIQ space
    const ang = ((state.hueShift || 0) * Math.PI) / 180;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);
    for (let i = 0; i < 5; i++) {
      const r = this.palCur[i * 3];
      const g = this.palCur[i * 3 + 1];
      const b = this.palCur[i * 3 + 2];
      let y = 0.299 * r + 0.587 * g + 0.114 * b;
      let iq = 0.596 * r - 0.274 * g - 0.322 * b;
      let qq = 0.211 * r - 0.523 * g + 0.312 * b;
      const i2 = iq * cs - qq * sn;
      const q2 = iq * sn + qq * cs;
      iq = i2;
      qq = q2;
      const rOut = clamp01(y + 0.956 * iq + 0.621 * qq);
      const gOut = clamp01(y - 0.272 * iq - 0.647 * qq);
      const bOut = clamp01(y - 1.106 * iq + 1.703 * qq);
      const base = i * 3;
      this.palOut[base] = rOut;
      this.palOut[base + 1] = gOut;
      this.palOut[base + 2] = bOut;
      const rgb = this.palRGB[i];
      rgb[0] = rOut;
      rgb[1] = gOut;
      rgb[2] = bOut;
    }
  }

  private makeTarget(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.makeTex();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.hdrFbo) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex };
  }

  private freeTargets(): void {
    if (!this.targets) return;
    const gl = this.gl;
    for (const t of [this.targets.a, this.targets.b, this.targets.c]) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    this.targets = null;
  }

  private allocTargets(w: number, h: number): void {
    if (this.targets && this.tw === w && this.th === h) return;
    this.freeTargets();
    this.targets = { a: this.makeTarget(w, h), b: this.makeTarget(w, h), c: this.makeTarget(w, h) };
    this.tw = w;
    this.th = h;
  }

  private bindTex(unit: number, tex: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, tex);
  }

  private uploadCanvas(tex: WebGLTexture, cv: HTMLCanvasElement): void {
    const gl = this.gl;
    if (this.contextLost || gl.isContextLost()) return;
    const w = cv.width;
    const h = cv.height;
    if (w <= 0 || h <= 0) return;
    try {
      this.bindTex(0, tex);
      const prev = this.texSizes.get(tex);
      if (prev && prev.w === w && prev.h === h) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        this.texSizes.set(tex, { w, h });
      }
    } catch (err) {
      console.warn('[compositor] uploadCanvas recovered:', err);
    }
  }

  // Premultiplied-alpha blend of a texture over the currently bound framebuffer (with optional hardware scissor band).
  private blendTexture(
    tex: WebGLTexture,
    linearHdrMode = 0,
    useCenterBand = false,
    fbW = this.canvas.width,
    fbH = this.canvas.height
  ): void {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.tex.program);
    this.bindTex(0, tex);
    gl.uniform1i(this.tex.u.uTex, 0);
    gl.uniform1f(this.tex.u.uUseTex, 1);
    gl.uniform1f(this.tex.u.uLinearHdr, linearHdrMode);
    if (useCenterBand && this.ovBandFrac < 0.999) {
      const yTopStart = (1 - this.ovBandFrac) * 0.5;
      gl.uniform4f(this.tex.u.uBand, yTopStart, 1 - yTopStart, 1 / this.ovBandFrac, 1);
      const scY = Math.max(0, Math.floor(fbH * yTopStart) - 1);
      const scH = Math.min(fbH - scY, Math.ceil(fbH * this.ovBandFrac) + 2);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, scY, fbW, scH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    } else {
      gl.uniform4f(this.tex.u.uBand, 0, 1, 1, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  }

  /**
   * Pure 64-Band FFT Spectrum & Waveform Onset Analyzer (NO flaky songSection guessing!).
   * - Measures exact Sub (20-80Hz), Kick/Punch (80-185Hz), Mid/Vocal (185-2400Hz), and positive low-end spectral flux.
   * - Drives a snappy fast-attack (22ms) / smooth slow-release (user-tunable `state.bgRelease`, default 550ms)
   *   punch envelope so visuals hit HARD on real bass/kick transients and glide back smoothly!
   */
  private updateSpectrumPunchAndBounce(dsp: DspFrame, state: StageState, frameDt: number): number {
    const dt = Number.isFinite(frameDt) && frameDt > 0 ? Math.min(0.1, frameDt) : 0.016;
    const releaseTau = clamp(finiteOr(state.bgRelease, 0.55), 0.12, 1.25);

    // 1) Primary After Effects 64-Band Audio Spectrum Analyzer (20 Hz..16 kHz log-spaced `spectrum64` + `peakHold64`)
    //    Strictly isolated to Drum (Kick) & Bass (Sub/Bass) bins 0..19 (20-185 Hz), rejecting Vocal/Snare/Mid-High bins 24..63 (>=300 Hz)!
    const subBand = clamp01(dsp.sub);
    const kickBand = clamp01(dsp.kick);
    const bassBand = clamp01(dsp.bass);
    const beatBand = clamp01(dsp.beatPulse);
    const spec = dsp.spectrum64;
    const peak = dsp.peakHold64;

    let subSpec = subBand;
    let kickSpec = clamp01(0.65 * kickBand + 0.35 * bassBand);
    let aeVocalMidHigh = clamp01(
      0.38 * clamp01(dsp.lowMid) + 0.36 * clamp01(dsp.mid) + 0.26 * clamp01(dsp.presence + dsp.air)
    );

    if (spec && spec.length >= 64) {
      let sSub = 0, sKick = 0, sBassBody = 0, sVocalHigh = 0;
      for (let i = 0; i < 8; i++) {
        const v = clamp01(spec[i]);
        const p = peak && peak.length >= 64 ? clamp01(peak[i]) : v;
        sSub += 0.72 * v + 0.28 * p; // 20-55 Hz AE Sub
      }
      for (let i = 8; i < 16; i++) {
        const v = clamp01(spec[i]);
        const p = peak && peak.length >= 64 ? clamp01(peak[i]) : v;
        sKick += 0.78 * v + 0.22 * p; // 55-120 Hz AE Kick fundamental
      }
      for (let i = 16; i < 20; i++) {
        sBassBody += clamp01(spec[i]); // 120-185 Hz AE Bass punch
      }
      for (let i = 24; i < 64; i++) {
        sVocalHigh += clamp01(spec[i]); // >= 300 Hz AE Vocal / Piano / Guitar / Snare / Hi-hat
      }
      const aeSub = sSub / 8;
      const aeKick = sKick / 8;
      const aeBass = sBassBody / 4;
      const aeHigh = sVocalHigh / 40;

      // Blend AE 64-band Drum & Bass spectrum (primary 70%) with Cytomic SVF bands (30%)
      subSpec = clamp01(0.68 * aeSub + 0.32 * subBand);
      kickSpec = clamp01(0.55 * aeKick + 0.18 * aeBass + 0.27 * kickBand);
      aeVocalMidHigh = Math.max(aeVocalMidHigh, aeHigh);
    }

    // Hard Drum & Bass Presence + Dominance Gate: 0.0000 bounce when bins 0..19 & Drum/Bass bands are silent
    const lowCombined = 0.40 * subSpec + 0.60 * kickSpec;
    const drumBassPresence = clamp01(Math.max(lowCombined, kickBand, beatBand, subBand * 0.85, bassBand * 0.85) * 4.5);
    const lowDomRaw = (lowCombined * 1.45) / Math.max(0.08, lowCombined * 1.45 + aeVocalMidHigh * 0.90);
    const domSmooth = clamp01((lowDomRaw - 0.16) / 0.38);
    const drumBassGate = drumBassPresence * (domSmooth * domSmooth * (3 - 2 * domSmooth));

    // 2) Adaptive Drum/Bass floor, dynamic peak headroom & positive onset flux
    const floorTau = lowCombined < this.specLowFloor ? 0.28 : 0.85;
    this.specLowFloor += (lowCombined - this.specLowFloor) * (1 - Math.exp(-dt / floorTau));
    const peakTau = lowCombined > this.specPeakEnv ? 0.08 : 2.6;
    this.specPeakEnv += (Math.max(lowCombined, 0.16) - this.specPeakEnv) * (1 - Math.exp(-dt / peakTau));
    const lowExcess = Math.max(0, lowCombined - this.specLowFloor * 1.04);
    const lowFlux = Math.max(0, lowCombined - this.specPrevLow);
    this.specPrevLow = lowCombined;

    const dynamicSpan = clamp01((this.specPeakEnv - this.specLowFloor * 0.85) * 2.4);
    const musicalDynamics = 0.62 + 0.38 * dynamicSpan;
    const barP = clamp01(dsp.barPhase);
    const downbeatAccent = barP < 0.14 || barP > 0.94 ? 1.18 : 1.0;

    // 3) Drum & Bass ONLY punch target (gated strictly by drumBassGate -> 0% vocal/snare/mid bleed!)
    const rawPunch = clampMax(
      (lowFlux * 2.45 + lowExcess * 1.75 + kickBand * 0.62 + beatBand * 0.48 + dsp.dropImpulse * 0.50 * drumBassPresence) *
        musicalDynamics *
        downbeatAccent *
        drumBassGate,
      1.6
    );
    const shapedPunch = rawPunch > 0.015 ? Math.min(1.5, Math.pow(rawPunch, 0.88) * 1.14) : 0;

    // 4) Fast Attack (20ms) + 28ms Peak Micro-Sustain + Slow Smooth Release (`bgRelease`)
    if (shapedPunch >= this.specPunchEnv) {
      this.specPunchEnv += (shapedPunch - this.specPunchEnv) * (1 - Math.exp(-dt / 0.020));
      if (shapedPunch > 0.34) {
        this.specPunchHoldSec = 0.028;
      }
    } else if (this.specPunchHoldSec > 0) {
      this.specPunchHoldSec = Math.max(0, this.specPunchHoldSec - dt);
      this.specPunchEnv += (shapedPunch - this.specPunchEnv) * (1 - Math.exp(-dt / (releaseTau * 3.2)));
    } else {
      const tailFactor = 1.0 + 0.35 * (1.0 - clamp01(this.specPunchEnv));
      this.specPunchEnv += (shapedPunch - this.specPunchEnv) * (1 - Math.exp(-dt / (releaseTau * tailFactor)));
    }
    if (!Number.isFinite(this.specPunchEnv) || this.specPunchEnv < 0.002) this.specPunchEnv = 0;

    const rawBass = clampMax(
      (0.48 * subSpec + 0.52 * Math.max(kickBand, bassBand)) * (0.75 + 0.25 * dynamicSpan) * drumBassGate,
      1.5
    );
    const bassTau = rawBass > this.specBassEnv ? 0.042 : releaseTau * 1.2;
    this.specBassEnv += (rawBass - this.specBassEnv) * (1 - Math.exp(-dt / bassTau));
    if (!Number.isFinite(this.specBassEnv) || this.specBassEnv < 0.002) this.specBassEnv = 0;

    // 5) Manual vs AI Auto-Drum/Bass Gain (zero vocal/energy bleed!)
    const manual = clamp(finiteOr(state.bgBounce, 0.75), 0, 2.0);
    if (!state.aiBgBounce) {
      this.aiBounceSmooth = manual;
      return manual;
    }

    const activeDrumFloor = clamp01((lowCombined + kickBand * 0.55) * 1.55) * drumBassGate;
    const autoTarget = clamp(
      (0.22 + 0.92 * domSmooth + 0.58 * this.specPunchEnv) * (0.25 + 0.75 * activeDrumFloor),
      0.15,
      1.75
    );
    const autoTau = autoTarget > this.aiBounceSmooth ? 0.055 : releaseTau * 1.1;
    this.aiBounceSmooth += (autoTarget - this.aiBounceSmooth) * (1 - Math.exp(-dt / autoTau));
    if (!Number.isFinite(this.aiBounceSmooth)) this.aiBounceSmooth = manual;
    return clamp(this.aiBounceSmooth, 0.15, 1.80);
  }

  // ------------------------------------------------------------------ L4 audio wave + overlay (2D)

  private scaleDsp(dsp: DspFrame, state: StageState): DspFrame {
    const sens = clamp(finiteOr(state.audioSensitivity, 1), 0, 3.0);
    return {
      ...dsp,
      time: finiteOr(dsp.time, 0),
      bpm: Number.isFinite(dsp.bpm) && dsp.bpm > 0 ? clamp(dsp.bpm, 40, 240) : 120,
      beatPhase: clamp01(dsp.beatPhase),
      barPhase: clamp01(dsp.barPhase),
      sub: clampMax(dsp.sub * sens, 1.6),
      kick: clampMax(dsp.kick * sens, 1.6),
      bass: clampMax(dsp.bass * sens, 1.6),
      lowMid: clampMax(dsp.lowMid * sens, 1.6),
      mid: clampMax(dsp.mid * sens, 1.6),
      presence: clampMax(dsp.presence * sens, 1.6),
      air: clampMax(dsp.air * sens, 1.6),
      energy: clampMax(dsp.energy * sens, 1.4),
      beatPulse: clampMax(dsp.beatPulse * sens, 1.2),
      buildup: clampMax(dsp.buildup * sens, 1.2),
      dropImpulse: clampMax(dsp.dropImpulse * sens, 1.2),
      speedDrive: dsp.speedDrive !== undefined ? clamp01(dsp.speedDrive) : undefined
    };
  }

  private scaleTextDsp(dsp: DspFrame, state: StageState, bgB: number): DspFrame {
    const manualTSens = clamp(finiteOr(state.textSensitivity, 0.4), 0, 2.0);
    // When AI Text Bounce is enabled, modulate Text/Logo reactivity dynamically from the 64-band FFT spectrum envelope
    const tSens = state.aiTextBounce
      ? clamp(0.28 + 0.52 * clamp01(this.specPunchEnv), 0.25, 0.85)
      : manualTSens;
    // Refined sync: Text/Logo inherits the 64-band FFT fast-attack/slow-release envelope with balanced stage amplitude
    const bounceGain = clamp(0.65 + 0.45 * bgB, 0.35, 1.25);
    const textDrive = tSens * bounceGain;
    const punchKick = clampMax(this.specPunchEnv * textDrive, 1.35);
    const punchBass = clampMax(this.specBassEnv * textDrive, 1.35);
    const punchEnergy = clampMax(
      (0.32 * dsp.sub + 0.36 * this.specBassEnv + 0.32 * this.specPunchEnv) * textDrive,
      1.35
    );
    return {
      ...dsp,
      time: finiteOr(dsp.time, 0),
      bpm: Number.isFinite(dsp.bpm) && dsp.bpm > 0 ? clamp(dsp.bpm, 40, 240) : 120,
      beatPhase: clamp01(dsp.beatPhase),
      barPhase: clamp01(dsp.barPhase),
      sub: clampMax(Math.max(dsp.sub, this.specBassEnv * 0.75) * textDrive, 1.35),
      kick: punchKick,
      bass: punchBass,
      // Strictly Drum & Bass ONLY for Text/Logo (0% vocal/mid/presence/air/buildup leak!)
      lowMid: 0,
      mid: 0,
      presence: 0,
      air: 0,
      energy: punchEnergy,
      beatPulse: clampMax(this.specPunchEnv * 0.92 * textDrive, 1.3),
      buildup: 0,
      dropImpulse: clampMax(dsp.dropImpulse * textDrive, 1.35),
      speedDrive: dsp.speedDrive !== undefined ? clamp01(dsp.speedDrive) : undefined
    };
  }

  private getLogo(url: string): HTMLImageElement | null {
    let img = this.logoCache.get(url);
    if (!img) {
      if (this.logoCache.size >= 8) {
        const oldest = this.logoCache.keys().next().value;
        if (oldest !== undefined) this.logoCache.delete(oldest);
      }
      img = new Image();
      img.src = url;
      this.logoCache.set(url, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private drawOverlayWithMorph(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    ov: OverlayPreset,
    textDsp: DspFrame,
    now: number,
    virtualH: number,
    morphT: number
  ): void {
    const curLogo = ov.logoDataUrl ? this.getLogo(ov.logoDataUrl) : null;
    if (!this.prevOverlaySnapshot || morphT >= 1) {
      try {
        renderOverlay2D(ctx, W, H, ov, textDsp, now, curLogo, this.palRGB, virtualH);
      } catch (err) {
        console.warn('[compositor] overlay draw error recovered:', err);
      }
      return;
    }

    // Single-Pass Sequential Out -> In transition (NEVER draws two texts overlapping on top of each other!)
    // Uses canvas `destination-in` alpha mask so even effects that internally override `ctx.globalAlpha = 1` fade cleanly.
    const split = 0.42;
    const shiftPx = (virtualH / 1080) * 8;
    let activePreset: OverlayPreset;
    let activeLogo: HTMLImageElement | null;
    let fadeAlpha: number;
    let scale: number;
    let offsetY: number;

    if (morphT < split) {
      const p = clamp01(morphT / split);
      const e = p * p; // smooth ease-in exit
      activePreset = this.prevOverlaySnapshot;
      activeLogo = activePreset.logoDataUrl ? this.getLogo(activePreset.logoDataUrl) : null;
      fadeAlpha = clamp01(1 - e);
      scale = 1 - 0.05 * e;
      offsetY = -shiftPx * e;
    } else {
      const p = clamp01((morphT - split) / (1 - split));
      const e = easeOut(p); // silky ease-out entrance
      activePreset = ov;
      activeLogo = curLogo;
      fadeAlpha = clamp01(e);
      scale = 0.94 + 0.06 * e;
      offsetY = shiftPx * (1 - e);
    }

    if (fadeAlpha <= 0.01) return;

    ctx.save();
    ctx.translate(W * 0.5, H * 0.5 + offsetY);
    ctx.scale(scale, scale);
    ctx.translate(-W * 0.5, -H * 0.5);
    try {
      renderOverlay2D(ctx, W, H, activePreset, textDsp, now, activeLogo, this.palRGB, virtualH);
    } catch (err) {
      console.warn('[compositor] sequential overlay draw error recovered:', err);
    }
    ctx.restore();

    if (fadeAlpha < 0.995) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = `rgba(0,0,0,${fadeAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  private drawL4(
    ctx: CanvasRenderingContext2D,
    ov: OverlayPreset,
    textDsp: DspFrame,
    now: number,
    W: number,
    H: number,
    virtualH: number,
    morphT = 1
  ): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.drawOverlayWithMorph(ctx, W, H, ov, textDsp, now, virtualH, morphT);
  }

  // ------------------------------------------------------------------ L5 crowd hype (2D)

  private drawHype(state: StageState, dsp: DspFrame, now: number, W: number, H: number): boolean {
    const rawTriggers = state.activeTriggers;
    if (rawTriggers.length === 0) return false;
    // Fast pre-check: skip 2D canvas clearRect if all triggers have already expired!
    let hasLiveTrigger = false;
    for (let i = 0; i < rawTriggers.length; i++) {
      const trg = rawTriggers[i];
      const elapsedS = (now - trg.startedAt) / 1000;
      if (elapsedS < 0) continue;
      const dur = hypeMetaOf(trg.id).dur;
      if (dur <= 0 || elapsedS <= dur / 1000) {
        hasLiveTrigger = true;
        break;
      }
    }
    if (!hasLiveTrigger) return false;

    const ctx = this.hypeCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const u = H / 1080;
    const pal = this.palRGB;
    const css = cssRgb;
    let any = false;
    // domain darken first (below other hype elements); avoid allocating a copy unless needed
    let ordered: readonly ActiveTrigger[] = rawTriggers;
    if (rawTriggers.length > 1) {
      let needsSort = false;
      for (let i = 1; i < rawTriggers.length; i++) {
        if (rawTriggers[i].id === 'domain_darken') {
          needsSort = true;
          break;
        }
      }
      if (needsSort) {
        ordered = [...rawTriggers].sort(
          (a, b) => (a.id === 'domain_darken' ? -1 : 0) - (b.id === 'domain_darken' ? -1 : 0)
        );
      }
    }
    // Direct GPU Glyph-Atlas multi-pass typography: ZERO ctx.strokeText CJK Bezier tessellation,
    // ZERO ctx.shadowBlur, and ZERO offscreen <canvas> allocations (~0.06ms per phrase on D3D11!)
    const bigText = (txt: string, x: number, y: number, size: number, fill: string, stroke: string, alpha = 1): void => {
      const a = clamp01(alpha);
      if (a <= 0.005 || !txt || size < 4) return;
      const sz = Math.round(size);
      const rim = Math.max(2, sz * 0.058);
      const diag = rim * 0.72;
      const halo = Math.max(3, sz * 0.095);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${sz}px ${FONT}`;
      // 1) Additive outer neon aura via 4 GPU glyph-atlas quads
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * 0.28;
      ctx.fillStyle = stroke;
      ctx.fillText(txt, x - halo, y);
      ctx.fillText(txt, x + halo, y);
      ctx.fillText(txt, x, y - halo * 0.85);
      ctx.fillText(txt, x, y + halo * 0.85);
      // 2) Crisp 8-tap obsidian contrast rim via GPU glyph-atlas quads
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a * 0.94;
      ctx.fillStyle = 'rgba(8,10,16,0.96)';
      ctx.fillText(txt, x - rim, y);
      ctx.fillText(txt, x + rim, y);
      ctx.fillText(txt, x, y - rim);
      ctx.fillText(txt, x, y + rim);
      ctx.fillText(txt, x - diag, y - diag);
      ctx.fillText(txt, x + diag, y - diag);
      ctx.fillText(txt, x - diag, y + diag);
      ctx.fillText(txt, x + diag, y + diag);
      // 3) Crisp bright core face
      ctx.globalAlpha = a;
      ctx.fillStyle = fill;
      ctx.fillText(txt, x, y);
      ctx.restore();
    };

    const drawHudBrackets = (cx: number, cy: number, bw: number, bh: number, arm: number, col: string, alpha: number): void => {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp01(alpha);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, 2.5 * u);
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const bx = cx + sx * bw;
          const by = cy + sy * bh;
          ctx.moveTo(bx - sx * arm, by);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx, by - sy * arm);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    const c1 = css(pal[1]);
    const c2 = css(pal[2]);
    const c3 = css(pal[3]);

    for (const trg of ordered) {
      const t = (now - trg.startedAt) / 1000;
      if (t < 0) continue;
      const { jp, dur } = hypeMetaOf(trg.id);
      const fade = dur > 0 ? Math.min(easeOut(t / 0.2), 1 - clamp01((t - (dur / 1000 - 0.35)) / 0.35)) : easeOut(t / 0.3);
      if (dur > 0 && t > dur / 1000) continue;
      const bp = dsp.beatPulse;
      const cx = W / 2;
      const cy = H / 2;
      switch (trg.id) {
        case 'countdown_drop': {
          any = true;
          if (t < 3) {
            const n = 3 - Math.floor(t);
            const f = fract(t);
            const s = 1 + (1 - easeOut(f * 3)) * 0.45;
            const ringR = H * 0.31;
            const r0 = ringR * 1.07;
            const rLit = ringR * 1.15;
            const rDim = ringR * 1.11;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            // Batched segmented HUD tick ring (2 stroke calls instead of 24)
            ctx.strokeStyle = c2;
            ctx.lineWidth = 4 * u;
            ctx.beginPath();
            for (let i = 0; i < 24; i++) {
              if (i / 24 > 1 - f) continue;
              const ang = (i / 24) * Math.PI * 2 - Math.PI / 2;
              const ca = Math.cos(ang);
              const sa = Math.sin(ang);
              ctx.moveTo(cx + ca * r0, cy + sa * r0);
              ctx.lineTo(cx + ca * rLit, cy + sa * rLit);
            }
            ctx.stroke();
            ctx.strokeStyle = css(pal[1], 0.22);
            ctx.lineWidth = 2 * u;
            ctx.beginPath();
            for (let i = 0; i < 24; i++) {
              if (i / 24 <= 1 - f) continue;
              const ang = (i / 24) * Math.PI * 2 - Math.PI / 2;
              const ca = Math.cos(ang);
              const sa = Math.sin(ang);
              ctx.moveTo(cx + ca * r0, cy + sa * r0);
              ctx.lineTo(cx + ca * rDim, cy + sa * rDim);
            }
            ctx.stroke();
            // Sweeping countdown arc + outer pulse ring
            ctx.strokeStyle = c1;
            ctx.lineWidth = 8 * u;
            ctx.globalAlpha = 0.85 * (1 - f * 0.25);
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - f));
            ctx.stroke();
            ctx.strokeStyle = c3;
            ctx.lineWidth = 3 * u;
            ctx.globalAlpha = (1 - f) * 0.75;
            ctx.beginPath();
            ctx.arc(cx, cy, H * (0.18 + 0.32 * f), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            drawHudBrackets(cx, cy, H * 0.42, H * 0.34, 24 * u, c2, 0.7 * (1 - f * 0.3));
            bigText(String(n), cx, cy, H * 0.44 * s, '#f4f5f8', c1, 1 - f * 0.35);
          } else {
            const dtDrop = t - 3;
            const alphaDrop = 1 - clamp01(dtDrop / 0.22);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = c2;
            ctx.lineWidth = 6 * u;
            ctx.globalAlpha = alphaDrop * 0.9;
            ctx.beginPath();
            ctx.arc(cx, cy, H * (0.14 + dtDrop * 2.2), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            bigText('DROP', cx, cy, H * 0.28 * (1 + dtDrop * 1.4), '#f4f5f8', c1, alphaDrop);
          }
          break;
        }
        case 'hands_up': {
          any = true;
          // Upward chevron energy waves
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let w = 0; w < 4; w++) {
            const wf = fract(t * 0.75 + w * 0.25);
            const wy = H * (0.88 - wf * 0.72);
            const span = W * (0.28 + wf * 0.14);
            ctx.globalAlpha = fade * (1 - wf) * 0.55;
            ctx.strokeStyle = w % 2 === 0 ? c2 : c3;
            ctx.lineWidth = (4 + bp * 3) * u;
            ctx.beginPath();
            ctx.moveTo(cx - span, wy + 28 * u);
            ctx.lineTo(cx, wy - 28 * u);
            ctx.lineTo(cx + span, wy + 28 * u);
            ctx.stroke();
          }
          // Symmetric side spectrum bars
          const barCount = 8;
          for (let b = 0; b < barCount; b++) {
            const bandVal = clamp01((b % 2 === 0 ? dsp.bass : dsp.kick) * 0.7 + bp * 0.5 + 0.18 * Math.sin(t * 6 + b));
            const bw = (22 + bandVal * 95) * u;
            const by = cy - (barCount * 0.5 - b - 0.5) * 26 * u;
            ctx.globalAlpha = fade * (0.35 + bandVal * 0.5);
            ctx.fillStyle = b % 2 === 0 ? c1 : c2;
            ctx.fillRect(24 * u, by - 5 * u, bw, 10 * u);
            ctx.fillRect(W - 24 * u - bw, by - 5 * u, bw, 10 * u);
          }
          ctx.restore();

          // Batched concert crowd silhouettes + glowing lightsticks (6 draw calls instead of 60!)
          const crowdCount = 15;
          const baseY = H + 8 * u;
          ctx.save();
          ctx.globalAlpha = fade * 0.88;
          ctx.fillStyle = 'rgba(10,12,18,0.92)';
          ctx.beginPath();
          for (let i = 0; i < crowdCount; i++) {
            const x = W * ((i + 0.5) / crowdCount);
            ctx.moveTo(x + 22 * u, baseY - 26 * u);
            ctx.arc(x, baseY - 26 * u, 22 * u, Math.PI, 0);
          }
          ctx.fill();

          ctx.strokeStyle = 'rgba(10,12,18,0.92)';
          ctx.lineWidth = 10 * u;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let i = 0; i < crowdCount; i++) {
            const x = W * ((i + 0.5) / crowdCount);
            const sway = Math.sin(dsp.beatPhase * Math.PI * 2 + i * 0.85 + t * 2.2) * 16 * u;
            const bounce = (bp * 18 + Math.abs(Math.sin(t * 4 + i)) * 8) * u;
            const armTipX = x + sway * 1.4;
            const armTipY = H - (96 + (i % 3) * 16) * u - bounce;
            ctx.moveTo(x + 8 * u, baseY - 22 * u);
            ctx.quadraticCurveTo(x + 14 * u + sway * 0.5, armTipY + 34 * u, armTipX, armTipY);
          }
          ctx.stroke();

          ctx.globalCompositeOperation = 'lighter';
          const stickCols = [c1, c2, c3];
          ctx.lineWidth = 14 * u;
          ctx.globalAlpha = fade * 0.45;
          for (let grp = 0; grp < 3; grp++) {
            ctx.strokeStyle = stickCols[grp];
            ctx.beginPath();
            for (let i = grp; i < crowdCount; i += 3) {
              const x = W * ((i + 0.5) / crowdCount);
              const sway = Math.sin(dsp.beatPhase * Math.PI * 2 + i * 0.85 + t * 2.2) * 16 * u;
              const bounce = (bp * 18 + Math.abs(Math.sin(t * 4 + i)) * 8) * u;
              const armTipX = x + sway * 1.4;
              const armTipY = H - (96 + grp * 16) * u - bounce;
              const stickAng = Math.atan2(armTipY - (baseY - 40 * u), armTipX - x) + sway * 0.008;
              ctx.moveTo(armTipX, armTipY);
              ctx.lineTo(armTipX + Math.cos(stickAng) * 38 * u, armTipY + Math.sin(stickAng) * 38 * u);
            }
            ctx.stroke();
          }
          ctx.globalAlpha = fade * 0.95;
          ctx.strokeStyle = '#f5f6fa';
          ctx.lineWidth = 4 * u;
          ctx.beginPath();
          for (let i = 0; i < crowdCount; i++) {
            const x = W * ((i + 0.5) / crowdCount);
            const sway = Math.sin(dsp.beatPhase * Math.PI * 2 + i * 0.85 + t * 2.2) * 16 * u;
            const bounce = (bp * 18 + Math.abs(Math.sin(t * 4 + i)) * 8) * u;
            const armTipX = x + sway * 1.4;
            const armTipY = H - (96 + (i % 3) * 16) * u - bounce;
            const stickAng = Math.atan2(armTipY - (baseY - 40 * u), armTipX - x) + sway * 0.008;
            ctx.moveTo(armTipX, armTipY);
            ctx.lineTo(armTipX + Math.cos(stickAng) * 38 * u, armTipY + Math.sin(stickAng) * 38 * u);
          }
          ctx.stroke();
          ctx.restore();

          drawHudBrackets(cx, cy, H * 0.56, H * 0.24, 22 * u, c2, fade * 0.75);
          bigText(jp, cx, cy - H * 0.04, H * 0.19 * (1 + bp * 0.08), '#f4f5f8', c1, fade);
          bigText('HANDS UP', cx, cy + H * 0.13, H * 0.065, c3, c2, fade);
          break;
        }
        case 'jump': {
          any = true;
          const hop = Math.abs(Math.sin(t * Math.PI * 2 * (dsp.bpm / 120))) * H * 0.08;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          // Batched vertical kinetic HUD rails + ticks (1 stroke call instead of 16)
          ctx.globalAlpha = fade * 0.45;
          ctx.strokeStyle = c2;
          ctx.lineWidth = 2.5 * u;
          ctx.beginPath();
          for (const sx of [-1, 1]) {
            const rx = cx + sx * W * 0.36;
            ctx.moveTo(rx, H * 0.18);
            ctx.lineTo(rx, H * 0.82);
            for (let k = 0; k <= 6; k++) {
              const ty = H * (0.2 + k * 0.1) - hop * 0.35;
              ctx.moveTo(rx - sx * 12 * u, ty);
              ctx.lineTo(rx + sx * 4 * u, ty);
            }
          }
          ctx.stroke();
          // Stacked upward chevrons + bass floor bar
          for (let c = 0; c < 3; c++) {
            const yOff = H * 0.72 - c * 28 * u - hop * 0.5;
            ctx.globalAlpha = fade * (0.65 - c * 0.16);
            ctx.strokeStyle = c % 2 === 0 ? c1 : c3;
            ctx.lineWidth = 5 * u;
            ctx.beginPath();
            ctx.moveTo(cx - 80 * u, yOff + 18 * u);
            ctx.lineTo(cx, yOff);
            ctx.lineTo(cx + 80 * u, yOff + 18 * u);
            ctx.stroke();
          }
          ctx.globalAlpha = fade * (0.45 + bp * 0.4);
          ctx.fillStyle = c2;
          ctx.fillRect(cx - W * 0.25, H * 0.86, W * 0.5, (4 + bp * 6) * u);
          ctx.restore();
          bigText(jp, cx, cy - hop - H * 0.03, H * 0.22, '#f4f5f8', c1, fade);
          bigText('JUMP', cx, cy + H * 0.14 - hop * 0.3, H * 0.068, c3, c2, fade);
          break;
        }
        case 'make_noise': {
          any = true;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 4; i++) {
            const f = fract(t * 0.9 + i / 4);
            const r = H * (0.12 + 0.58 * f);
            ctx.globalAlpha = (1 - f) * 0.75 * fade;
            ctx.strokeStyle = i % 2 === 0 ? c2 : c1;
            ctx.lineWidth = (6 - f * 3) * u;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            // Batched radial tick notches into the ring path (4 strokes total instead of 52!)
            for (let k = 0; k < 12; k++) {
              const a = (k / 12) * Math.PI * 2 + t * 0.4;
              const ca = Math.cos(a);
              const sa = Math.sin(a);
              ctx.moveTo(cx + ca * (r - 8 * u), cy + sa * (r - 8 * u));
              ctx.lineTo(cx + ca * (r + 12 * u), cy + sa * (r + 12 * u));
            }
            ctx.stroke();
          }
          ctx.restore();
          const sx = (hashN(Math.floor(now / 50)) - 0.5) * 12 * u * (0.5 + bp);
          const sy = (hashN(Math.floor(now / 50) + 9) - 0.5) * 12 * u * (0.5 + bp);
          drawHudBrackets(cx, cy, H * 0.58, H * 0.25, 22 * u, c2, fade * 0.75);
          bigText(jp, cx + sx, cy - H * 0.04 + sy, H * 0.19, '#f4f5f8', c1, fade);
          bigText('MAKE SOME NOISE', cx, cy + H * 0.14, H * 0.065, c3, c2, fade);
          break;
        }
        case 'whiteout_strobe': {
          any = true;
          const hz = state.safeStrobe ? 3 : 10; // hard cap: <=3Hz safe, <=10Hz otherwise
          const on = fract((now / 1000) * hz) < 0.5;
          if (on) {
            ctx.fillStyle = `rgba(244,245,248,${state.safeStrobe ? 0.80 : 0.94})`;
            ctx.fillRect(0, 0, W, H);
            drawHudBrackets(cx, cy, W * 0.44, H * 0.40, 32 * u, 'rgba(18,20,28,0.55)', 0.7);
          }
          break;
        }
        case 'sakura_burst': {
          any = true;
          const total = 4;
          const petalCount = 54;
          const burst = easeOut(t * 1.45);
          const baseAlpha = clamp01(1 - t / total) * fade;
          // Initial soft additive pink bloom on burst
          if (t < 0.65) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, H * 0.45);
            bg.addColorStop(0, `rgba(255,155,205,${0.32 * (1 - t / 0.65)})`);
            bg.addColorStop(1, 'rgba(255,155,205,0)');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
          // 5-lobed V-notched Bezier sakura petals rotating in 3D (single fill pass per petal, zero stroke stall)
          ctx.save();
          ctx.globalAlpha = baseAlpha;
          for (let i = 0; i < petalCount; i++) {
            const a = hashN(i) * Math.PI * 2;
            const sp = 0.22 + hashN(i + 1) * 0.88;
            const x = cx + Math.cos(a) * sp * W * 0.52 * burst + Math.sin(t * 2.1 + i) * 34 * u;
            const y = cy + Math.sin(a) * sp * H * 0.50 * burst + t * t * 56 * u * (0.45 + hashN(i + 2));
            const sz = (12.5 + hashN(i + 4) * 11.5) * u;
            const tumble = Math.cos(t * (2.5 + hashN(i + 6) * 3.0) + i * 1.3);
            const rot = t * (1.2 + hashN(i + 3) * 2.6) + i;
            const cr = Math.cos(rot);
            const sr = Math.sin(rot);
            const sx = Math.max(0.22, Math.abs(tumble));
            ctx.setTransform(cr * sx, sr * sx, -sr, cr, x, y);
            ctx.fillStyle = i % 3 === 0 ? '#ff94bd' : i % 3 === 1 ? '#ffc9de' : '#ffe4ef';
            ctx.beginPath();
            ctx.moveTo(0, sz * 0.75);
            ctx.bezierCurveTo(-sz * 0.72, sz * 0.25, -sz * 0.68, -sz * 0.62, -sz * 0.16, -sz * 0.72);
            ctx.lineTo(0, -sz * 0.42);
            ctx.lineTo(sz * 0.16, -sz * 0.72);
            ctx.bezierCurveTo(sz * 0.68, -sz * 0.62, sz * 0.72, sz * 0.25, 0, sz * 0.75);
            ctx.closePath();
            ctx.fill();
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          // Batched additive golden pollen particles (2 fill calls instead of 44!)
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = baseAlpha * 0.82;
          for (let grp = 0; grp < 2; grp++) {
            ctx.fillStyle = grp === 0 ? '#ffd978' : '#fff0b8';
            ctx.beginPath();
            for (let p = grp; p < 44; p += 2) {
              const pa = hashN(p + 200) * Math.PI * 2;
              const pr = (0.14 + hashN(p + 250) * 0.82) * burst;
              const px = cx + Math.cos(pa) * pr * W * 0.48 + Math.cos(t * 3 + p) * 20 * u;
              const py = cy + Math.sin(pa) * pr * H * 0.46 + t * 42 * u;
              const rad = (2.5 + hashN(p + 300) * 3.5) * u;
              ctx.moveTo(px + rad, py);
              ctx.arc(px, py, rad, 0, Math.PI * 2);
            }
            ctx.fill();
          }
          ctx.restore();
          break;
        }
        case 'katana_slash': {
          any = true;
          const p = clamp01(t / 0.14);
          const ang = -0.44;
          const len = Math.hypot(W, H) * 1.04;
          const a = clamp01(1 - (t - 0.14) / 0.76);
          const th = (16 - 11 * clamp01(t / 0.9)) * u;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const xStart = -len / 2;
          const xEnd = xStart + len * p;
          // Additive outer energy wake (zero shadowBlur)
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.42;
          ctx.fillStyle = c2;
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.quadraticCurveTo(0, -th * 2.4, xEnd, 0);
          ctx.quadraticCurveTo(0, th * 2.4, xStart, 0);
          ctx.fill();
          ctx.globalAlpha = a * 0.72;
          ctx.fillStyle = c1;
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.quadraticCurveTo(0, -th * 1.2, xEnd, 0);
          ctx.quadraticCurveTo(0, th * 1.2, xStart, 0);
          ctx.fill();
          // Razor-sharp bright steel core
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = a;
          ctx.fillStyle = '#f5f6fa';
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.quadraticCurveTo(0, -th * 0.48, xEnd, 0);
          ctx.quadraticCurveTo(0, th * 0.48, xStart, 0);
          ctx.fill();
          // Directional slash sparks
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.85;
          for (let s = 0; s < 16; s++) {
            const spx = xStart + (hashN(s + 11) * 0.8 + 0.1) * len * p + t * 240 * u * (s % 2 === 0 ? 1 : -1);
            const spy = (hashN(s + 41) - 0.5) * 48 * u * (1 + t * 2.5);
            ctx.fillStyle = s % 2 === 0 ? c2 : '#fff2c2';
            ctx.fillRect(spx - 10 * u, spy - 1.5 * u, 20 * u, 3 * u);
          }
          ctx.restore();
          if (t > 0.10 && t < 0.26) {
            ctx.fillStyle = `rgba(244,245,248,${0.44 * (1 - (t - 0.10) / 0.16) * (state.safeStrobe ? 0.5 : 1)})`;
            ctx.fillRect(0, 0, W, H);
          }
          break;
        }
        case 'domain_darken': {
          any = true;
          const k = easeOut(t / 0.55);
          const g = ctx.createRadialGradient(cx, cy, H * 0.08, cx, cy, H * 0.92);
          g.addColorStop(0, `rgba(14,8,28,${0.58 * k})`);
          g.addColorStop(1, `rgba(6,7,9,${0.92 * k})`);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
          // Rotating sacred geometric HUD seal
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = k * 0.45;
          ctx.strokeStyle = c1;
          ctx.lineWidth = 2.5 * u;
          ctx.beginPath();
          ctx.arc(cx, cy, H * 0.36, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = c2;
          ctx.lineWidth = 1.5 * u;
          ctx.translate(cx, cy);
          ctx.rotate(t * 0.35);
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const px = Math.cos(a) * H * 0.33;
            const py = Math.sin(a) * H * 0.33;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
          if (t < 2.4) {
            const a = clamp01(Math.min(t / 0.3, (2.4 - t) / 0.5));
            bigText(jp, cx, cy - H * 0.02, H * 0.19, '#f4f5f8', c1, a);
            bigText('DOMAIN EXPANSION', cx, cy + H * 0.14, H * 0.052, '#d8d2f2', c2, a);
          }
          break;
        }
        case 'speedline_hyper': {
          any = true;
          const n = 84;
          const seed = Math.floor(now / 65);
          const R = Math.hypot(W, H) * 0.52;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade * 0.78;
          // Batched into 3 fill() calls by color instead of 84 separate fill() calls!
          const wedgeColors = [c2, c1, '#e8edf8'];
          for (let grp = 0; grp < 3; grp++) {
            ctx.fillStyle = wedgeColors[grp];
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const bucket = i % 4 === 0 ? 0 : i % 4 === 1 ? 1 : 2;
              if (bucket !== grp) continue;
              const a = (i / n) * Math.PI * 2 + hashN(seed + i) * 0.05;
              const r1 = R * (0.28 + 0.36 * hashN(seed * 3 + i));
              const w = 0.008 + 0.014 * hashN(i + seed);
              ctx.moveTo(Math.cos(a - w) * R, Math.sin(a - w) * R);
              ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
              ctx.lineTo(Math.cos(a + w) * R, Math.sin(a + w) * R);
              ctx.closePath();
            }
            ctx.fill();
          }
          // Center kinetic ring
          ctx.strokeStyle = c2;
          ctx.lineWidth = (3 + bp * 4) * u;
          ctx.globalAlpha = fade * (0.45 + bp * 0.45);
          ctx.beginPath();
          ctx.arc(0, 0, H * (0.22 + bp * 0.04), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'dj_shoutout': {
          any = true;
          const slide = easeOut(t / 0.32);
          const boxW = W * 0.84;
          const boxH = H * 0.23;
          const cut = 26 * u;
          const x0 = cx - boxW / 2 + (1 - slide) * -W * 0.45;
          const y0 = cy - boxH / 2;
          // Chamfered Cyber-Glass Stage Callout frame
          const traceChamfer = (): void => {
            ctx.beginPath();
            ctx.moveTo(x0 + cut, y0);
            ctx.lineTo(x0 + boxW - cut, y0);
            ctx.lineTo(x0 + boxW, y0 + cut);
            ctx.lineTo(x0 + boxW, y0 + boxH - cut);
            ctx.lineTo(x0 + boxW - cut, y0 + boxH);
            ctx.lineTo(x0 + cut, y0 + boxH);
            ctx.lineTo(x0, y0 + boxH - cut);
            ctx.lineTo(x0, y0 + cut);
            ctx.closePath();
          };
          ctx.save();
          ctx.globalAlpha = fade;
          traceChamfer();
          ctx.fillStyle = 'rgba(13,15,21,0.88)';
          ctx.fill();
          ctx.strokeStyle = c2;
          ctx.lineWidth = 2.5 * u;
          ctx.stroke();
          // Additive rim + sweeping hairline accent
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade * 0.55;
          ctx.strokeStyle = c1;
          ctx.lineWidth = 5 * u;
          traceChamfer();
          ctx.stroke();
          const sweepX = x0 + cut + fract(t * 0.85) * (boxW - cut * 2 - 120 * u);
          ctx.globalAlpha = fade * 0.9;
          ctx.fillStyle = c3;
          ctx.fillRect(sweepX, y0 - 1.5 * u, 120 * u, 3 * u);
          ctx.fillRect(x0 + boxW - (sweepX - x0) - 120 * u, y0 + boxH - 1.5 * u, 120 * u, 3 * u);
          // Micro callout header tag
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = fade * 0.78;
          ctx.fillStyle = c2;
          ctx.font = `700 ${Math.round(14 * u)}px ${FONT}`;
          ctx.textAlign = 'left';
          ctx.fillText('STAGE CALLOUT // LIVE', x0 + cut + 12 * u, y0 + 22 * u);
          ctx.restore();
          drawHudBrackets(cx + (1 - slide) * -W * 0.45, cy, boxW * 0.515, boxH * 0.54, 18 * u, c3, fade * 0.85);
          bigText(state.shoutoutText, cx + (1 - slide) * -W * 0.45, cy + 8 * u, H * 0.085, '#f4f5f8', c1, fade);
          break;
        }
        case 'encore': {
          any = true;
          const s = 1 + bp * 0.07 + Math.sin(now / 320) * 0.02;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade * 0.85;
          // Radial warm stage bloom
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, H * 0.68);
          g.addColorStop(0, css(pal[2], 0.34));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
          // Dual angled stage spotlight cones from top corners
          for (const side of [-1, 1]) {
            const ox = cx + side * W * 0.42;
            const sway = Math.sin(t * 1.4 + side) * W * 0.08;
            const sg = ctx.createLinearGradient(ox, 0, cx + sway, H);
            sg.addColorStop(0, css(pal[3], 0.32));
            sg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.moveTo(ox - 18 * u, 0);
            ctx.lineTo(ox + 18 * u, 0);
            ctx.lineTo(cx + sway + W * 0.16, H);
            ctx.lineTo(cx + sway - W * 0.16, H);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          drawHudBrackets(cx, cy, H * 0.56, H * 0.25, 24 * u, c3, fade * 0.78);
          bigText(jp, cx, cy - H * 0.03, H * 0.20 * s, '#f4f5f8', c1, fade);
          bigText('ENCORE', cx, cy + H * 0.14, H * 0.068, c3, c2, fade);
          break;
        }
        case 'laser_fan_drop': {
          any = true;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const oy = H * 0.04;
          const dist = H * 1.35;
          // Pod flares (1 fill call)
          ctx.globalAlpha = fade * (0.65 + bp * 0.35);
          ctx.fillStyle = c2;
          ctx.beginPath();
          const podR = (14 + bp * 10) * u;
          for (const side of [-1, 1]) {
            const ox = cx + side * W * 0.34;
            ctx.moveTo(ox + podR, oy);
            ctx.arc(ox, oy, podR, 0, Math.PI * 2);
          }
          ctx.fill();

          // Batched outer laser cones by color (3 stroke calls instead of 12)
          const beamCols = [c2, c1, c3];
          ctx.globalAlpha = fade * (0.28 + bp * 0.25);
          ctx.lineWidth = (14 + bp * 8) * u;
          for (let grp = 0; grp < 3; grp++) {
            ctx.strokeStyle = beamCols[grp];
            ctx.beginPath();
            for (const side of [-1, 1]) {
              const ox = cx + side * W * 0.34;
              for (let i = grp; i < 6; i += 3) {
                const sweep = Math.sin(dsp.beatPhase * Math.PI * 2 + t * 3.2 + i * 0.55) * 0.34;
                const ang = Math.PI * 0.5 - side * 0.24 + (i - 2.5) * 0.19 + sweep;
                ctx.moveTo(ox, oy);
                ctx.lineTo(ox + Math.cos(ang) * dist, oy + Math.sin(ang) * dist);
              }
            }
            ctx.stroke();
          }

          // Batched crisp bright inner cores (1 stroke call instead of 12)
          ctx.globalAlpha = fade * 0.88;
          ctx.strokeStyle = '#f4f5f8';
          ctx.lineWidth = 2.6 * u;
          ctx.beginPath();
          for (const side of [-1, 1]) {
            const ox = cx + side * W * 0.34;
            for (let i = 0; i < 6; i++) {
              const sweep = Math.sin(dsp.beatPhase * Math.PI * 2 + t * 3.2 + i * 0.55) * 0.34;
              const ang = Math.PI * 0.5 - side * 0.24 + (i - 2.5) * 0.19 + sweep;
              ctx.moveTo(ox, oy);
              ctx.lineTo(ox + Math.cos(ang) * dist, oy + Math.sin(ang) * dist);
            }
          }
          ctx.stroke();

          // Horizontal anamorphic scan flare line across stage center
          ctx.globalAlpha = fade * (0.4 + bp * 0.4);
          ctx.fillStyle = c2;
          ctx.fillRect(0, cy - 2 * u, W, 4 * u);
          ctx.restore();
          break;
        }
        case 'shockwave_drop': {
          any = true;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          // 3 staggered expanding circular shockwave rings
          for (let rIdx = 0; rIdx < 3; rIdx++) {
            const rf = fract(t * 0.85 + rIdx * 0.33);
            const rad = H * (0.10 + rf * 0.78);
            const rAlpha = fade * (1 - rf) * (0.75 + bp * 0.25);
            ctx.globalAlpha = rAlpha;
            ctx.strokeStyle = rIdx === 0 ? c2 : rIdx === 1 ? c1 : c3;
            ctx.lineWidth = (10 - rf * 6) * u;
            ctx.beginPath();
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = rAlpha * 0.45;
            ctx.strokeStyle = c3;
            ctx.lineWidth = 2.5 * u;
            ctx.beginPath();
            ctx.arc(cx, cy, rad + 12 * u, 0, Math.PI * 2);
            ctx.stroke();
          }
          // Batched 16 radial telemetry impact ticks (1 stroke call instead of 16)
          const tickR0 = H * (0.24 + fract(t * 1.4) * 0.35);
          const tickR1 = tickR0 + (26 + bp * 24) * u;
          ctx.globalAlpha = fade * 0.72;
          ctx.strokeStyle = c2;
          ctx.lineWidth = 3 * u;
          ctx.beginPath();
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2 + t * 0.25;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            ctx.moveTo(cx + ca * tickR0, cy + sa * tickR0);
            ctx.lineTo(cx + ca * tickR1, cy + sa * tickR1);
          }
          ctx.stroke();
          ctx.restore();
          break;
        }
      }
    }
    return any;
  }
}

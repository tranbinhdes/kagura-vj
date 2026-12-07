// 60-FPS compositor-only CSS Visual Engine layered over the WebGL2 canvas.
// Drives CSS Houdini @property tokens directly in rAF (0 React re-renders, 0 DOM text, 0 vocal bleed).
import './cssVisualEngine.css';
import type {
  CrowdHypeId,
  CssVisualEngineMode,
  DspFrame,
  MoodId,
  MotionSpeedState,
  OverlayGroup,
  SongSection,
  StageState
} from '../shared/types';
import { COLOR_PALETTES, MOODS, OVERLAY_EFFECTS } from '../shared/constants';

export interface CssVisualSnapshot {
  mood: MoodId;
  section: SongSection;
  fxGroup: OverlayGroup;
  mode: CssVisualEngineMode;
  overlayEnabled: boolean;
  dropActive: boolean;
  hypeTokens: string;
  pulse: number;
  bass: number;
  air: number;
  drop: number;
  energy: number;
  speed: number;
  phaseDeg: number;
  ringScale: number;
  hueDeg: number;
  intensity: number;
  overlayScale: number;
  masterAlpha: number;
  accentA: string;
  accentB: string;
  accentC: string;
}

const LAYER_CLASSES = [
  'cve-stage-frame',
  'cve-beam-sweep',
  'cve-overlay-aura',
  'cve-drop-shockwave',
  'cve-hype-accent'
] as const;

const VALID_SECTIONS = new Set<SongSection>([
  'intro',
  'verse',
  'breakdown',
  'buildup',
  'drop',
  'chorus',
  'outro'
]);

const MOOD_MAP = new Map(MOODS.map((m) => [m.id, m]));
const PALETTE_MAP = new Map(COLOR_PALETTES.map((p) => [p.id, p]));
const OVERLAY_GROUP_MAP = new Map(OVERLAY_EFFECTS.map((e) => [e.id, e.group]));

const DEADBAND_NUM = 0.006;
const DEADBAND_DEG = 0.35;

const finiteOr = (x: unknown, fallback = 0): number =>
  typeof x === 'number' && Number.isFinite(x) ? x : fallback;

const clamp = (x: number, lo: number, hi: number): number => {
  const v = Number.isFinite(x) ? x : lo;
  return v < lo ? lo : v > hi ? hi : v;
};

const clamp01 = (x: number): number => (!Number.isFinite(x) || x <= 0 ? 0 : x >= 1 ? 1 : x);

function inferSectionSafe(dsp: DspFrame): SongSection {
  if (dsp.songSection && VALID_SECTIONS.has(dsp.songSection)) {
    return dsp.songSection;
  }
  const dropImp = clamp01(finiteOr(dsp.dropImpulse, 0));
  const buildup = clamp01(finiteOr(dsp.buildup, 0));
  const energy = clamp01(finiteOr(dsp.energy, 0));
  const kick = clamp01(finiteOr(dsp.kick, 0));
  const mid = clamp01(finiteOr(dsp.mid, 0));
  const presence = clamp01(finiteOr(dsp.presence, 0));
  if (dropImp > 0.35) return 'drop';
  if (buildup >= 0.28) return 'buildup';
  if (energy >= 0.56 && kick >= 0.32 && (mid + presence) * 0.5 >= 0.34) return 'chorus';
  if (energy < 0.22 && kick < 0.14) return 'intro';
  if (kick < 0.12 && energy < 0.44) return 'breakdown';
  return 'verse';
}

function shiftYiqRgbCss(rgb: readonly [number, number, number], hueDeg: number): string {
  const r = clamp01(finiteOr(rgb[0], 0));
  const g = clamp01(finiteOr(rgb[1], 0));
  const b = clamp01(finiteOr(rgb[2], 0));
  const ang = (hueDeg * Math.PI) / 180;
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const iq = 0.596 * r - 0.274 * g - 0.322 * b;
  const qq = 0.211 * r - 0.523 * g + 0.312 * b;
  const i2 = iq * cs - qq * sn;
  const q2 = iq * sn + qq * cs;
  const rOut = clamp01(y + 0.956 * i2 + 0.621 * q2);
  const gOut = clamp01(y - 0.272 * i2 - 0.647 * q2);
  const bOut = clamp01(y - 1.106 * i2 + 1.703 * q2);
  return `rgb(${Math.round(rOut * 255)}, ${Math.round(gOut * 255)}, ${Math.round(bOut * 255)})`;
}

export function computeCssVisualSnapshot(
  dsp: DspFrame,
  state: StageState,
  nowMs: number,
  liveSpeed?: number,
  prevState?: { phaseDeg: number; lastNowMs: number; blackAlpha: number }
): CssVisualSnapshot {
  const safeDsp = (dsp ?? {}) as Partial<DspFrame>;
  const safeState = (state ?? {}) as Partial<StageState>;
  const safeNowMs = finiteOr(nowMs, 0);

  const mood: MoodId = MOOD_MAP.has(safeState.mood as MoodId) ? (safeState.mood as MoodId) : 'dark';
  const moodInfo = MOOD_MAP.get(mood) ?? MOODS[0];
  const section = inferSectionSafe(safeDsp as DspFrame);
  const fxGroup: OverlayGroup =
    OVERLAY_GROUP_MAP.get(safeState.overlay?.effect as NonNullable<StageState['overlay']>['effect']) ?? 'neon';
  const mode: CssVisualEngineMode =
    safeState.cssEngineMode === 'subtle' || safeState.cssEngineMode === 'off' ? safeState.cssEngineMode : 'auto';

  const activeTriggers = Array.isArray(safeState.activeTriggers) ? safeState.activeTriggers : [];
  const seenHype = new Set<CrowdHypeId>();
  for (let i = 0; i < activeTriggers.length; i++) {
    const id = activeTriggers[i]?.id;
    if (typeof id === 'string' && id.length > 0) {
      seenHype.add(id);
    }
  }
  const hypeList = Array.from(seenHype);
  const hypeTokens = hypeList.join(' ');
  const hasDomainDarken = seenHype.has('domain_darken');
  const rawOverlay = safeState.overlay;
  const isLogoMode = rawOverlay?.displayMode === 'logo';
  const hasOverlayContent = isLogoMode
    ? Boolean(typeof rawOverlay?.logoDataUrl === 'string' && rawOverlay.logoDataUrl.trim().length > 0)
    : Boolean(
        (typeof rawOverlay?.text === 'string' && rawOverlay.text.trim().length > 0) ||
        (typeof rawOverlay?.subtext === 'string' && rawOverlay.subtext.trim().length > 0)
      );
  const overlayEnabled = Boolean(rawOverlay?.enabled) && hasOverlayContent && !hasDomainDarken;

  const sens = clamp(finiteOr(safeState.audioSensitivity, 1), 0, 3.0);
  const bgB = clamp(finiteOr(safeState.bgBounce, 0.75), 0, 2.0);
  const bounceScale = clamp(bgB, 0, 1.5);

  // Strictly Drum (Kick) & Bass isolated from After Effects 64-band spectrum64 (bins 0..19: 20-185 Hz) + SVF bands (0% vocal bleed)
  let aeSub = clamp01(finiteOr(safeDsp.sub, 0));
  let aeKick = clamp01(finiteOr(safeDsp.kick, 0));
  let aeBass = clamp01(finiteOr(safeDsp.bass, 0));
  const spec = safeDsp.spectrum64;
  if (Array.isArray(spec) && spec.length >= 64) {
    let sSub = 0, sKick = 0, sBass = 0;
    for (let i = 0; i < 8; i++) sSub += clamp01(finiteOr(spec[i], 0));
    for (let i = 8; i < 16; i++) sKick += clamp01(finiteOr(spec[i], 0));
    for (let i = 16; i < 20; i++) sBass += clamp01(finiteOr(spec[i], 0));
    aeSub = clamp01(0.65 * (sSub / 8) + 0.35 * aeSub);
    aeKick = clamp01(0.65 * (sKick / 8) + 0.35 * aeKick);
    aeBass = clamp01(0.65 * (sBass / 4) + 0.35 * aeBass);
  }
  const rawPulse = clamp01(finiteOr(safeDsp.beatPulse, 0) * sens) * 0.50 + clamp01(aeKick * sens) * 0.50;
  const rawBass = clamp01(aeSub * sens) * 0.45 + clamp01(aeBass * sens) * 0.55;
  const pulse = clamp(rawPulse * bounceScale, 0, 1.5);
  const bass = clamp(rawBass * bounceScale, 0, 1.5);

  // High-frequency shimmer & ambient energy (opacity-only in CSS, never motion transform)
  const air = clamp01(0.5 * clamp01(finiteOr(safeDsp.air, 0)) + 0.5 * clamp01(finiteOr(safeDsp.presence, 0)));
  const energy = clamp01(finiteOr(safeDsp.energy, 0));

  const rawDropImp = clamp01(finiteOr(safeDsp.dropImpulse, 0));
  const scaledDrop = clamp01(rawDropImp * Math.max(0.5, sens));
  const hasDropTrigger =
    seenHype.has('laser_fan_drop') ||
    seenHype.has('shockwave_drop') ||
    seenHype.has('countdown_drop') ||
    seenHype.has('katana_slash');
  const dropActive = section === 'drop' || rawDropImp > 0.35 || hasDropTrigger || scaledDrop > 0.02;
  const dropFloor = section === 'drop' ? 0.65 : hasDropTrigger ? 0.48 : 0;
  const drop = clamp(dropActive ? Math.max(scaledDrop, dropFloor) : scaledDrop, 0, 1.5);

  let speed: number;
  if (typeof liveSpeed === 'number' && Number.isFinite(liveSpeed)) {
    speed = clamp(liveSpeed, 0.2, 3.5);
  } else {
    const m: Partial<MotionSpeedState> | undefined = safeState.motion;
    const baseSpeed = clamp(finiteOr(m?.baseSpeed, 1), 0.2, 3.5);
    const beatSync = m?.beatSpeedSync ?? true;
    const react = clamp(finiteOr(m?.speedReact, 1), 0, 2.5);
    const kickBassSk = clamp01(0.55 * clamp01(finiteOr(safeDsp.beatPulse, 0)) + 0.45 * clamp01(finiteOr(safeDsp.kick, 0)));
    const drive =
      safeDsp.speedDrive !== undefined && Number.isFinite(safeDsp.speedDrive)
        ? clamp01(safeDsp.speedDrive * sens)
        : clamp01(0.72 * kickBassSk + 0.28 * clamp01(finiteOr(safeDsp.buildup, 0)));
    speed = !beatSync
      ? baseSpeed
      : clamp(baseSpeed * (0.65 + react * (0.95 * drive + 0.45 * rawDropImp)), 0.2, 3.5);
  }

  let phaseDeg: number;
  if (prevState && Number.isFinite(prevState.lastNowMs) && prevState.lastNowMs > 0 && safeNowMs >= prevState.lastNowMs) {
    const dt = clamp((safeNowMs - prevState.lastNowMs) / 1000, 0, 0.25);
    const prevDeg = finiteOr(prevState.phaseDeg, 0);
    phaseDeg = (((prevDeg + dt * speed * 32) % 360) + 360) % 360;
  } else {
    const tSec = finiteOr(safeDsp.time, 0);
    const bp = clamp01(finiteOr(safeDsp.beatPhase, 0));
    phaseDeg = (((tSec * 28 * speed + bp * 45) % 360) + 360) % 360;
  }

  const bp = clamp01(finiteOr(safeDsp.beatPhase, 0));
  const ringFrac = ((((phaseDeg / 360) * 1.35 + bp) % 1) + 1) % 1;
  const ringScale = clamp(0.25 + ringFrac * 1.35, 0.25, 1.6);

  const hueDeg = clamp(finiteOr(safeState.hueShift, 0), -180, 180);
  const modeGain = mode === 'off' ? 0 : mode === 'subtle' ? 0.55 : 1;
  const intensity = clamp(finiteOr(safeState.intensity, 1) * modeGain, 0, 1.5);

  const rawOvScale =
    safeState.overlay?.displayMode === 'logo'
      ? finiteOr(safeState.overlay?.logoScale, 1)
      : finiteOr(safeState.overlay?.textScale, 1);
  const overlayScale = clamp(rawOvScale, 0.6, 1.8);

  const targetBlack = safeState.blackout ? 1 : 0;
  let blackAlpha: number;
  if (prevState && Number.isFinite(prevState.lastNowMs) && prevState.lastNowMs > 0 && safeNowMs >= prevState.lastNowMs) {
    const dt = clamp((safeNowMs - prevState.lastNowMs) / 1000, 0, 0.25);
    const prevBlack = clamp01(finiteOr(prevState.blackAlpha, 0));
    if (!safeState.blackoutFade) {
      blackAlpha = targetBlack;
    } else if (prevBlack < targetBlack) {
      blackAlpha = Math.min(targetBlack, prevBlack + dt / 0.5);
    } else if (prevBlack > targetBlack) {
      blackAlpha = Math.max(targetBlack, prevBlack - dt / 0.5);
    } else {
      blackAlpha = prevBlack;
    }
  } else {
    blackAlpha = targetBlack;
  }

  const modeAlpha = mode === 'off' ? 0 : 1;
  const domainAlpha = hasDomainDarken ? 0.45 : 1;
  const masterAlpha = clamp01((1 - blackAlpha) * modeAlpha * domainAlpha);

  const palEntry =
    safeState.paletteId && safeState.paletteId !== 'auto' ? PALETTE_MAP.get(safeState.paletteId) : undefined;
  const pal = palEntry ? palEntry.palette : moodInfo.palette;
  const c3 = pal[3];
  const c3Luma = 0.299 * c3[0] + 0.587 * c3[1] + 0.114 * c3[2];
  const cAccentC = c3Luma >= 0.22 ? c3 : pal[4];

  return {
    mood,
    section,
    fxGroup,
    mode,
    overlayEnabled,
    dropActive,
    hypeTokens,
    pulse,
    bass,
    air,
    drop,
    energy,
    speed,
    phaseDeg,
    ringScale,
    hueDeg,
    intensity,
    overlayScale,
    masterAlpha,
    accentA: shiftYiqRgbCss(pal[1], hueDeg),
    accentB: shiftYiqRgbCss(pal[2], hueDeg),
    accentC: shiftYiqRgbCss(cAccentC, hueDeg)
  };
}

export class CssVisualEngine {
  private rootEl: HTMLElement;
  private motionState = { phaseDeg: 0, lastNowMs: 0, blackAlpha: 0 };
  private prevNums: Record<string, number> = Object.create(null);
  private prevStrs: Record<string, string> = Object.create(null);
  private prevDataset: Record<string, string> = Object.create(null);
  private disposed = false;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    rootEl.classList.add('kagura-cve-root');
    rootEl.setAttribute('aria-hidden', 'true');
    this.ensureLayers();
  }

  private ensureLayers(): void {
    const existing = this.rootEl.children;
    let matches = existing.length === LAYER_CLASSES.length;
    if (matches) {
      for (let i = 0; i < LAYER_CLASSES.length; i++) {
        const el = existing[i];
        if (!el || el.tagName !== 'DIV' || !el.classList.contains(LAYER_CLASSES[i])) {
          matches = false;
          break;
        }
      }
    }
    if (!matches) {
      while (this.rootEl.firstChild) {
        this.rootEl.removeChild(this.rootEl.firstChild);
      }
      const doc = this.rootEl.ownerDocument;
      for (let i = 0; i < LAYER_CLASSES.length; i++) {
        const layer = doc.createElement('div');
        layer.className = `cve-layer ${LAYER_CLASSES[i]}`;
        this.rootEl.appendChild(layer);
      }
    }
  }

  private setDatasetIfChanged(key: string, val: string): void {
    if (this.prevDataset[key] !== val) {
      this.prevDataset[key] = val;
      this.rootEl.dataset[key] = val;
    }
  }

  private setNumProp(prop: string, val: number, unit = '', deadband = DEADBAND_NUM): void {
    const safeVal = finiteOr(val, 0);
    const prev = this.prevNums[prop];
    if (prev !== undefined && Math.abs(safeVal - prev) < deadband) {
      return;
    }
    this.prevNums[prop] = safeVal;
    const formatted = unit === 'deg' ? `${safeVal.toFixed(1)}deg` : safeVal.toFixed(3);
    this.rootEl.style.setProperty(prop, formatted);
  }

  private setStrProp(prop: string, val: string): void {
    if (this.prevStrs[prop] !== val) {
      this.prevStrs[prop] = val;
      this.rootEl.style.setProperty(prop, val);
    }
  }

  update(dsp: DspFrame, state: StageState, nowMs: number, liveSpeed?: number): void {
    if (this.disposed) return;
    const safeNowMs = finiteOr(nowMs, 0);
    const snap = computeCssVisualSnapshot(dsp, state, safeNowMs, liveSpeed, this.motionState);

    const blackTarget = state?.blackout ? 1 : 0;
    const dt =
      this.motionState.lastNowMs > 0 && safeNowMs >= this.motionState.lastNowMs
        ? clamp((safeNowMs - this.motionState.lastNowMs) / 1000, 0, 0.25)
        : 0;
    let nextBlackAlpha = this.motionState.blackAlpha;
    if (!state?.blackoutFade) {
      nextBlackAlpha = blackTarget;
    } else if (nextBlackAlpha < blackTarget) {
      nextBlackAlpha = Math.min(blackTarget, nextBlackAlpha + dt / 0.5);
    } else if (nextBlackAlpha > blackTarget) {
      nextBlackAlpha = Math.max(blackTarget, nextBlackAlpha - dt / 0.5);
    }
    this.motionState = {
      phaseDeg: snap.phaseDeg,
      lastNowMs: safeNowMs,
      blackAlpha: nextBlackAlpha
    };

    const isBlackout = snap.masterAlpha <= 0.001;
    const hasWhiteout = snap.hypeTokens.includes('whiteout_strobe');
    let strobeOn = false;
    if (hasWhiteout && !isBlackout) {
      const hz = state?.safeStrobe !== false ? 3 : 10;
      const frac = (((safeNowMs / 1000) * hz) % 1 + 1) % 1;
      strobeOn = frac < 0.5;
    }

    this.setDatasetIfChanged('mood', snap.mood);
    this.setDatasetIfChanged('section', snap.section);
    this.setDatasetIfChanged('fxGroup', snap.fxGroup);
    this.setDatasetIfChanged('mode', snap.mode);
    this.setDatasetIfChanged('overlay', snap.overlayEnabled ? '1' : '0');
    this.setDatasetIfChanged('drop', snap.dropActive ? '1' : '0');
    this.setDatasetIfChanged('blackout', isBlackout ? '1' : '0');
    this.setDatasetIfChanged('hype', snap.hypeTokens);
    this.setDatasetIfChanged('strobe', strobeOn ? '1' : '0');

    this.setNumProp('--cve-pulse', snap.pulse);
    this.setNumProp('--cve-bass', snap.bass);
    this.setNumProp('--cve-air', snap.air);
    this.setNumProp('--cve-drop', snap.drop);
    this.setNumProp('--cve-energy', snap.energy);
    this.setNumProp('--cve-speed', snap.speed);
    this.setNumProp('--cve-phase', snap.phaseDeg, 'deg', DEADBAND_DEG);
    this.setNumProp('--cve-ring-scale', snap.ringScale);
    this.setNumProp('--cve-hue', snap.hueDeg, 'deg', DEADBAND_DEG);
    this.setNumProp('--cve-intensity', snap.intensity);
    this.setNumProp('--cve-ov-scale', snap.overlayScale);
    this.setNumProp('--cve-master-alpha', snap.masterAlpha);

    this.setStrProp('--cve-accent-a', snap.accentA);
    this.setStrProp('--cve-accent-b', snap.accentB);
    this.setStrProp('--cve-accent-c', snap.accentC);
  }

  reset(): void {
    if (this.disposed) return;
    this.motionState = { phaseDeg: 0, lastNowMs: 0, blackAlpha: 0 };
    this.prevNums = Object.create(null);
    this.prevStrs = Object.create(null);
    this.prevDataset = Object.create(null);
    this.setDatasetIfChanged('mood', 'dark');
    this.setDatasetIfChanged('section', 'intro');
    this.setDatasetIfChanged('fxGroup', 'neon');
    this.setDatasetIfChanged('mode', 'auto');
    this.setDatasetIfChanged('overlay', '1');
    this.setDatasetIfChanged('drop', '0');
    this.setDatasetIfChanged('blackout', '0');
    this.setDatasetIfChanged('hype', '');
    this.setDatasetIfChanged('strobe', '0');
    this.setNumProp('--cve-pulse', 0);
    this.setNumProp('--cve-bass', 0);
    this.setNumProp('--cve-air', 0);
    this.setNumProp('--cve-drop', 0);
    this.setNumProp('--cve-energy', 0);
    this.setNumProp('--cve-speed', 1);
    this.setNumProp('--cve-phase', 0, 'deg', DEADBAND_DEG);
    this.setNumProp('--cve-ring-scale', 0.35);
    this.setNumProp('--cve-hue', 0, 'deg', DEADBAND_DEG);
    this.setNumProp('--cve-intensity', 1);
    this.setNumProp('--cve-ov-scale', 1);
    this.setNumProp('--cve-master-alpha', 1);
  }

  dispose(): void {
    this.disposed = true;
    this.prevNums = Object.create(null);
    this.prevStrs = Object.create(null);
    this.prevDataset = Object.create(null);
  }
}

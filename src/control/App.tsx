import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import type {
  AiBackendMode,
  AiEngineConfig,
  AiGenreProfile,
  AiModelStatus,
  AiVjDecision,
  AudioSourceMode,
  CrowdHypeId,
  CssVisualEngineMode,
  DropImpactStyle,
  DspFrame,
  EmotionalArc,
  KaguraUserProfile,
  MoodId,
  MotionSpeedState,
  OverlayBrandSnapshot,
  OverlayDisplayMode,
  OverlayEffectId,
  OverlayPreset,
  PostFxMode,
  RustAudioDeviceInfo,
  SongSection,
  StageMessage,
  StageState,
  TransitionType,
  UserScenePreset
} from '../shared/types';
import {
  COLOR_PALETTES,
  CROWD_HYPE_TRIGGERS,
  DEFAULT_STAGE_STATE,
  MOODS,
  MOOD_OVERLAY_MAP,
  MOOD_PALETTE_MAP,
  OVERLAY_EFFECTS,
  OVERLAY_GROUPS,
  POST_FX_MODES,
  STARTER_OVERLAY_PRESETS,
  STARTER_SCENE_PRESETS
} from '../shared/constants';
import type { OverlayEffectInfo, OverlayGroup } from '../shared/constants';
import type { CrowdHypeInfo } from '../shared/constants';
import { LiveDspEngine, getAudioInputDevices } from '../audio/liveDspEngine';
import { STARTER_SHADERS, getShadersByMood } from '../graphics/shaderCatalog';
import { CssVisualEngine } from '../graphics/cssVisualEngine';
import { WebGL2Compositor } from '../graphics/webgl2Compositor';
import {
  DEFAULT_AI_CONFIG,
  buildInstantDropDecision,
  clearLocalUserProfile,
  getAiStatus,
  isStageOpenWindow,
  isTauri,
  listRustAudioDevices,
  listenBlackout,
  listenDspFrame,
  loadDiskUserProfile,
  openExternalUrl,
  openStageWindow,
  readLocalUserProfile,
  requestAiScene,
  saveDiskUserProfile,
  sendStageFrame,
  setAiConfig,
  setRustDemoAudible,
  startRustAudio,
  stopRustAudio,
  syncStageState,
  tapRustTempo,
  toggleStageFullscreenWindow,
  triggerBlackoutIpc,
  wakeLocalOllama,
  writeLocalUserProfile
} from '../bridge/tauriBridge';
import { ProSlider } from './ProSlider';
import { UI_LABELS } from './uiLabels';
import type { ControlTabId, UiLang } from './uiLabels';
import {
  APP_VERSION,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  checkLatestRelease
} from '../shared/updateChecker';
import type { UpdateCheckResult } from '../shared/updateChecker';

const ZERO_DSP: DspFrame = {
  time: 0,
  bpm: 120,
  beatPhase: 0,
  barPhase: 0,
  beatCount: 0,
  sub: 0,
  kick: 0,
  bass: 0,
  lowMid: 0,
  mid: 0,
  presence: 0,
  air: 0,
  energy: 0,
  beatPulse: 0,
  buildup: 0,
  dropImpulse: 0,
  suggestedMood: 'zen',
  confidence: 0,
  spectralCentroid: 0.5,
  emotionalArc: 'intro_calm',
  songSection: 'intro'
};

const MOOD_HOLD_MS = 2500;
const MOOD_MIN_GAP_MS = 6000;
const PREVIEW_W = 480;
const PREVIEW_H = 270;

const CONTROL_TABS: readonly ControlTabId[] = ['scenes', 'overlay', 'hype', 'ai_motion', 'system'];
const HYPE_ROW_1 = CROWD_HYPE_TRIGGERS.slice(0, 4);
const HYPE_ROW_2 = CROWD_HYPE_TRIGGERS.slice(4, 8);
const HYPE_ROW_3 = CROWD_HYPE_TRIGGERS.slice(8, 13);
const AUDIO_MODES: readonly AudioSourceMode[] = ['demo', 'loopback', 'external', 'mixset'];
const TRANSITIONS: readonly TransitionType[] = ['crossfade', 'hardcut', 'mangawipe'];
const BG_BEAT_LEVELS = [
  { id: 'off', value: 0 },
  { id: 'gentle', value: 0.35 },
  { id: 'balanced', value: 0.75 },
  { id: 'heavy', value: 1.35 }
] as const;
const TEXT_BEAT_LEVELS = [
  { id: 'off', value: 0 },
  { id: 'gentle', value: 0.3 },
  { id: 'balanced', value: 0.55 },
  { id: 'heavy', value: 0.95 }
] as const;
const AI_BACKEND_ORDER: readonly AiBackendMode[] = ['embedded_neural', 'acoustic_fast', 'ollama_local'];
const AI_GENRE_ORDER: readonly AiGenreProfile[] = ['melodic', 'edm_hard', 'ambient'];
const DROP_STYLE_ORDER: readonly DropImpactStyle[] = ['auto', 'laser', 'prism', 'strobe'];

const MOOD_BG_BOUNCE: Record<MoodId, number> = {
  zen: 0.25,
  retro: 0.45,
  euphoric: 0.70,
  cyberpunk: 0.85,
  dark: 1.10,
  action: 1.35
};

const computeAiMoodBounce = (mood: MoodId, isDrop: boolean): number => {
  const base = MOOD_BG_BOUNCE[mood] ?? 0.35;
  const target = isDrop ? Math.min(1.60, base + 0.25) : base;
  return Math.round(target * 20) / 20;
};

const resolveDropPostFx = (style: DropImpactStyle | undefined, fallback: StageState['postFxMode']): StageState['postFxMode'] => {
  if (style === 'laser') return 'drop_laser';
  if (style === 'prism') return 'drop_prism';
  if (style === 'strobe') return 'drop_strobe';
  return fallback;
};

const AI_CHORUS_MIN_GAP_MS = 2500;
const CYCLE_BARS = 8;
const MANUAL_PAUSE_BARS = 16;
const SHADER_HISTORY = 24;
const OVERLAY_MANUAL_PAUSE_BARS = 8;
const OVERLAY_HISTORY = 32;
const DROP_THRESHOLD = 0.7;
const DROP_COOLDOWN_MS = 2500;
const DROP_CUT_MS = 1200;

const SAMPLE_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><defs><linearGradient id="kg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7cc4ff"/><stop offset="52%" stop-color="#ff8fb8"/><stop offset="100%" stop-color="#ffd96b"/></linearGradient><radialGradient id="sun" cx="50%" cy="44%" r="42%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="45%" stop-color="#ff8fb8" stop-opacity="0.72"/><stop offset="100%" stop-color="#7cc4ff" stop-opacity="0"/></radialGradient></defs><circle cx="120" cy="120" r="106" fill="rgba(10,12,24,0.74)" stroke="url(#kg)" stroke-width="5"/><circle cx="120" cy="112" r="68" fill="url(#sun)"/><circle cx="120" cy="120" r="94" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="1.5" stroke-dasharray="6 6"/><path d="M44 74 Q120 56 196 74 L190 88 Q120 74 50 88 Z" fill="url(#kg)"/><rect x="60" y="98" width="120" height="11" rx="5.5" fill="#ffffff"/><rect x="76" y="84" width="13" height="106" rx="5" fill="url(#kg)"/><rect x="151" y="84" width="13" height="106" rx="5" fill="url(#kg)"/><rect x="113" y="82" width="14" height="27" rx="4" fill="#ffd96b"/><text x="120" y="209" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="18" letter-spacing="5" fill="#ffffff">KAGURA</text></svg>`;
const SAMPLE_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(SAMPLE_LOGO_SVG)}`;

const fmtTime = (t: number) => {
  const s = Math.max(0, Math.floor(Number.isFinite(t) ? t : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

type MixStatus = { loaded: boolean; name: string; playing: boolean; currentTime: number; duration: number };
const NO_MIX: MixStatus = { loaded: false, name: '', playing: false, currentTime: 0, duration: 0 };

const press = (fn: () => void) => ({
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
    if (e.button === 0 && !(e.currentTarget as HTMLButtonElement).disabled) fn();
  },
  onClick: (e: React.MouseEvent<HTMLElement>) => {
    if (e.detail === 0 && !(e.currentTarget as HTMLButtonElement).disabled) fn();
  }
});

const PALETTE_CYCLE = ['auto', ...COLOR_PALETTES.map((p) => p.id)];
const rgbCss = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
const paletteGradient = (p: readonly (readonly number[])[]) =>
  `linear-gradient(90deg, ${p.map((c, i) => `${rgbCss(c)} ${Math.round((i / (p.length - 1)) * 100)}%`).join(', ')})`;

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return type !== 'range' && type !== 'button' && type !== 'checkbox' && type !== 'radio' && type !== 'file';
  }
  return tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};

const BAND_KEYS = ['sub', 'kick', 'bass', 'lowMid', 'mid', 'presence', 'air'] as const;
const METER_BANDS = 32;
const METER_INDICES = Array.from({ length: METER_BANDS }, (_, i) => i);

const OVERLAY_EFFECT_BY_ID = new Map(OVERLAY_EFFECTS.map((e) => [e.id, e]));
const MOOD_BY_ID = new Map(MOODS.map((m) => [m.id, m]));
const PALETTE_ID_SET = new Set(COLOR_PALETTES.map((p) => p.id));
const POST_FX_ID_SET = new Set(POST_FX_MODES.map((m) => m.id));
const SHADER_BY_ID = new Map(STARTER_SHADERS.map((sh) => [sh.id, sh]));

// Precomputed CSS style & group lookup tables (eliminates per-render array map/filter/join churn)
const PALETTE_GRADIENT_BY_ID = new Map(COLOR_PALETTES.map((p) => [p.id, paletteGradient(p.palette)]));
const MOOD_GRADIENT_BY_ID = new Map(MOODS.map((m) => [m.id, paletteGradient(m.palette)]));
const MOOD_DOT_COLOR_BY_ID = new Map(MOODS.map((m) => [m.id, rgbCss(m.palette[1])]));
const OVERLAY_EFFECTS_BY_GROUP = new Map<OverlayGroup, typeof OVERLAY_EFFECTS>(
  OVERLAY_GROUPS.map((g) => [g.id, OVERLAY_EFFECTS.filter((x) => x.group === g.id)])
);

function extractOverlayBrand(
  ov: Partial<OverlayPreset> | Partial<OverlayBrandSnapshot> | undefined
): OverlayBrandSnapshot {
  const d = DEFAULT_STAGE_STATE.overlay;
  return {
    displayMode: ov?.displayMode === 'logo' ? 'logo' : 'text',
    text: typeof ov?.text === 'string' ? ov.text : d.text,
    subtext: typeof ov?.subtext === 'string' ? ov.subtext : d.subtext,
    textScale:
      typeof ov?.textScale === 'number' && Number.isFinite(ov.textScale)
        ? Math.max(0.35, Math.min(2.5, ov.textScale))
        : (d.textScale ?? 1),
    logoDataUrl:
      typeof ov?.logoDataUrl === 'string' && ov.logoDataUrl.length > 0 ? ov.logoDataUrl : undefined,
    logoScale:
      typeof ov?.logoScale === 'number' && Number.isFinite(ov.logoScale)
        ? Math.max(0.25, Math.min(2.5, ov.logoScale))
        : d.logoScale
  };
}

function isOverlayBrandEqual(a: OverlayBrandSnapshot, b: OverlayBrandSnapshot): boolean {
  return (
    a.displayMode === b.displayMode &&
    a.text === b.text &&
    a.subtext === b.subtext &&
    Math.abs(a.textScale - b.textScale) < 0.001 &&
    (a.logoDataUrl ?? '') === (b.logoDataUrl ?? '') &&
    Math.abs(a.logoScale - b.logoScale) < 0.001
  );
}

function pickMoodSyncedOverlayPresetIndex(presets: readonly OverlayPreset[], targetMood: MoodId): number {
  for (let i = presets.length - 1; i >= 0; i--) {
    const p = presets[i];
    if (p.id.startsWith('ov_custom_') && p.mood === targetMood) return i;
  }
  return presets.findIndex((p) => p.mood === targetMood);
}

function sanitizeStageForRestore(raw: Partial<StageState> | undefined, fallbackShader: string): StageState {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_STAGE_STATE,
      shaderId: fallbackShader,
      activeTriggers: [],
      overlay: { ...DEFAULT_STAGE_STATE.overlay },
      motion: { ...DEFAULT_STAGE_STATE.motion },
      adaptive: { ...DEFAULT_STAGE_STATE.adaptive }
    };
  }
  const validMood: MoodId = MOOD_BY_ID.has(raw.mood as MoodId) ? (raw.mood as MoodId) : DEFAULT_STAGE_STATE.mood;
  const defaultMoodShader =
    validMood === DEFAULT_STAGE_STATE.mood && SHADER_BY_ID.has(DEFAULT_STAGE_STATE.shaderId)
      ? DEFAULT_STAGE_STATE.shaderId
      : undefined;
  const validShader = SHADER_BY_ID.has(raw.shaderId as string)
    ? (raw.shaderId as string)
    : (defaultMoodShader ?? getShadersByMood(validMood)[0]?.id ?? fallbackShader);
  const validPostFx = POST_FX_ID_SET.has(raw.postFxMode as PostFxMode)
    ? (raw.postFxMode as PostFxMode)
    : DEFAULT_STAGE_STATE.postFxMode;
  const validTrans = TRANSITIONS.includes(raw.transition as TransitionType)
    ? (raw.transition as TransitionType)
    : DEFAULT_STAGE_STATE.transition;
  const validDropImpactStyle: DropImpactStyle =
    raw.dropImpactStyle === 'auto' ||
    raw.dropImpactStyle === 'laser' ||
    raw.dropImpactStyle === 'prism' ||
    raw.dropImpactStyle === 'strobe'
      ? raw.dropImpactStyle
      : DEFAULT_STAGE_STATE.dropImpactStyle ?? 'auto';
  const rawOv = raw.overlay ?? DEFAULT_STAGE_STATE.overlay;
  const validOvEffect = OVERLAY_EFFECT_BY_ID.has(rawOv.effect)
    ? rawOv.effect
    : DEFAULT_STAGE_STATE.overlay.effect;
  const cleanBrand = extractOverlayBrand(rawOv);
  const cleanOverlay: OverlayPreset = {
    id: typeof rawOv.id === 'string' ? rawOv.id : DEFAULT_STAGE_STATE.overlay.id,
    name: typeof rawOv.name === 'string' ? rawOv.name : DEFAULT_STAGE_STATE.overlay.name,
    ...(rawOv.mood ? { mood: rawOv.mood } : {}),
    ...cleanBrand,
    effect: validOvEffect,
    affectedByPostFX:
      typeof rawOv.affectedByPostFX === 'boolean'
        ? rawOv.affectedByPostFX
        : DEFAULT_STAGE_STATE.overlay.affectedByPostFX,
    audioReactive:
      typeof rawOv.audioReactive === 'boolean'
        ? rawOv.audioReactive
        : DEFAULT_STAGE_STATE.overlay.audioReactive,
    enabled:
      typeof rawOv.enabled === 'boolean'
        ? rawOv.enabled
        : DEFAULT_STAGE_STATE.overlay.enabled
  };
  const rawMotion: Partial<MotionSpeedState> =
    raw.motion ??
    (raw as Partial<StageState> & { video?: Partial<MotionSpeedState> }).video ??
    DEFAULT_STAGE_STATE.motion;
  const validCssEngineMode: CssVisualEngineMode =
    raw.cssEngineMode === 'auto' || raw.cssEngineMode === 'subtle' || raw.cssEngineMode === 'off'
      ? raw.cssEngineMode
      : (DEFAULT_STAGE_STATE.cssEngineMode ?? 'auto');

  return {
    ...DEFAULT_STAGE_STATE,
    mood: validMood,
    moodPinned: Boolean(raw.moodPinned),
    autoCycle: typeof raw.autoCycle === 'boolean' ? raw.autoCycle : DEFAULT_STAGE_STATE.autoCycle,
    paletteId: typeof raw.paletteId === 'string' ? raw.paletteId : DEFAULT_STAGE_STATE.paletteId,
    hueShift:
      typeof raw.hueShift === 'number' && Number.isFinite(raw.hueShift)
        ? raw.hueShift
        : DEFAULT_STAGE_STATE.hueShift,
    postFxMode: validPostFx,
    shaderId: validShader,
    transition: validTrans,
    intensity:
      typeof raw.intensity === 'number' && Number.isFinite(raw.intensity)
        ? raw.intensity
        : DEFAULT_STAGE_STATE.intensity,
    audioSensitivity:
      typeof raw.audioSensitivity === 'number' && Number.isFinite(raw.audioSensitivity)
        ? raw.audioSensitivity
        : DEFAULT_STAGE_STATE.audioSensitivity,
    textSensitivity:
      typeof raw.textSensitivity === 'number' && Number.isFinite(raw.textSensitivity)
        ? raw.textSensitivity
        : DEFAULT_STAGE_STATE.textSensitivity,
    bgBounce:
      typeof raw.bgBounce === 'number' && Number.isFinite(raw.bgBounce)
        ? raw.bgBounce
        : DEFAULT_STAGE_STATE.bgBounce,
    bgRelease:
      typeof raw.bgRelease === 'number' && Number.isFinite(raw.bgRelease)
        ? Math.max(0.15, Math.min(1.2, raw.bgRelease))
        : (DEFAULT_STAGE_STATE.bgRelease ?? 0.55),
    aiBgBounce:
      typeof raw.aiBgBounce === 'boolean' ? raw.aiBgBounce : DEFAULT_STAGE_STATE.aiBgBounce,
    aiTextBounce:
      typeof raw.aiTextBounce === 'boolean' ? raw.aiTextBounce : DEFAULT_STAGE_STATE.aiTextBounce,
    aiTransition:
      typeof raw.aiTransition === 'boolean' ? raw.aiTransition : DEFAULT_STAGE_STATE.aiTransition,
    aiPostFx:
      typeof raw.aiPostFx === 'boolean' ? raw.aiPostFx : DEFAULT_STAGE_STATE.aiPostFx,
    aiAutoHype:
      typeof raw.aiAutoHype === 'boolean' ? raw.aiAutoHype : DEFAULT_STAGE_STATE.aiAutoHype,
    dropImpactStyle: validDropImpactStyle,
    safeStrobe:
      typeof raw.safeStrobe === 'boolean' ? raw.safeStrobe : DEFAULT_STAGE_STATE.safeStrobe,
    blackout: false,
    blackoutFade: false,
    activeTriggers: [],
    overlay: cleanOverlay,
    aiOverlayPresetSync: raw.aiOverlayPresetSync !== false,
    overlayAutoCycle:
      typeof raw.overlayAutoCycle === 'boolean'
        ? raw.overlayAutoCycle
        : DEFAULT_STAGE_STATE.overlayAutoCycle,
    overlayCycleScope: raw.overlayCycleScope === 'group' ? 'group' : 'all',
    overlayCycleBars: raw.overlayCycleBars === 8 ? 8 : 4,
    motion: {
      baseSpeed:
        typeof rawMotion.baseSpeed === 'number' && Number.isFinite(rawMotion.baseSpeed)
          ? Math.max(0.25, Math.min(2.0, rawMotion.baseSpeed))
          : DEFAULT_STAGE_STATE.motion.baseSpeed,
      beatSpeedSync:
        typeof rawMotion.beatSpeedSync === 'boolean'
          ? rawMotion.beatSpeedSync
          : DEFAULT_STAGE_STATE.motion.beatSpeedSync,
      speedReact:
        typeof rawMotion.speedReact === 'number' && Number.isFinite(rawMotion.speedReact)
          ? Math.max(0, Math.min(2.0, rawMotion.speedReact))
          : DEFAULT_STAGE_STATE.motion.speedReact
    },
    cssEngineMode: validCssEngineMode,
    adaptive: {
      ...DEFAULT_STAGE_STATE.adaptive,
      ...(raw.adaptive ?? {}),
      suggestion: undefined
    },
    shoutoutText:
      typeof raw.shoutoutText === 'string' ? raw.shoutoutText : DEFAULT_STAGE_STATE.shoutoutText
  };
}

function buildScenePresetSnapshot(
  id: string,
  name: string,
  st: StageState,
  userTrans: TransitionType,
  builtIn = false,
  committedBrand?: OverlayBrandSnapshot
): UserScenePreset {
  return {
    id,
    name,
    builtIn,
    mood: st.mood,
    moodPinned: st.moodPinned,
    shaderId: st.shaderId,
    paletteId: st.paletteId,
    hueShift: st.hueShift,
    postFxMode: st.postFxMode,
    transition: userTrans,
    intensity: st.intensity,
    audioSensitivity: st.audioSensitivity,
    textSensitivity: st.textSensitivity,
    bgBounce: st.bgBounce,
    aiBgBounce: Boolean(st.aiBgBounce),
    autoCycle: st.autoCycle,
    aiOverlayPresetSync: st.aiOverlayPresetSync,
    overlayAutoCycle: st.overlayAutoCycle,
    overlayCycleScope: st.overlayCycleScope,
    overlayCycleBars: st.overlayCycleBars,
    overlay: committedBrand ? { ...st.overlay, ...committedBrand } : { ...st.overlay },
    motion: {
      baseSpeed: st.motion.baseSpeed,
      beatSpeedSync: st.motion.beatSpeedSync,
      speedReact: st.motion.speedReact
    },
    cssEngineMode: st.cssEngineMode ?? 'auto'
  };
}

// 32-band After Effects level meter updated directly via DOM refs in rAF (0 React re-renders).
function LevelMeter({ dspRef }: { dspRef: React.MutableRefObject<DspFrame> }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const prevScales = useRef<Float32Array>(new Float32Array(METER_BANDS));
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const d = dspRef.current;
      const spec = d.spectrum64;
      const hasSpec = Array.isArray(spec) && spec.length >= 64;
      const prev = prevScales.current;
      for (let i = 0; i < METER_BANDS; i++) {
        const el = bars.current[i];
        if (!el) continue;
        let v = 0;
        if (hasSpec) {
          const i0 = i * 2;
          v = Math.max(spec[i0] ?? 0, spec[i0 + 1] ?? 0);
        } else {
          const pos = (i / (METER_BANDS - 1)) * (BAND_KEYS.length - 1);
          const lo = Math.floor(pos);
          const hi = Math.min(BAND_KEYS.length - 1, lo + 1);
          const t = pos - lo;
          v = (d[BAND_KEYS[lo]] ?? 0) * (1 - t) + (d[BAND_KEYS[hi]] ?? 0) * t;
        }
        const clamped = Math.max(0.06, Math.min(1, v));
        if (Math.abs(clamped - prev[i]) >= 0.004) {
          prev[i] = clamped;
          el.style.transform = `scaleY(${clamped.toFixed(3)})`;
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dspRef]);

  return (
    <div className="vu" role="img" aria-label="Audio level meter">
      {METER_INDICES.map((i) => (
        <span key={i} ref={(el) => { bars.current[i] = el; }} />
      ))}
    </div>
  );
}

export function App() {
  const initialShader = DEFAULT_STAGE_STATE.shaderId || ((getShadersByMood(DEFAULT_STAGE_STATE.mood)[0] ?? STARTER_SHADERS[0])?.id ?? '');
  const bootProfileRef = useRef<KaguraUserProfile | null>(undefined as unknown as KaguraUserProfile | null);
  if (bootProfileRef.current === undefined) {
    bootProfileRef.current = readLocalUserProfile();
  }
  const bootProfile = bootProfileRef.current;

  const sanitizedInitial: StageState = sanitizeStageForRestore(bootProfile?.stage, initialShader);
  const initialBrand: OverlayBrandSnapshot = extractOverlayBrand(
    bootProfile?.savedOverlayBrand ?? sanitizedInitial.overlay
  );
  const initial: StageState = {
    ...sanitizedInitial,
    overlay: {
      ...sanitizedInitial.overlay,
      ...initialBrand
    }
  };
  const initialOverlayPresets: OverlayPreset[] =
    Array.isArray(bootProfile?.overlayPresets) && bootProfile!.overlayPresets.length > 0
      ? bootProfile!.overlayPresets.map((p) => ({ ...p }))
      : STARTER_OVERLAY_PRESETS.map((p) => ({ ...p }));
  const defaultOvIdx = Math.max(
    0,
    initialOverlayPresets.findIndex((p) => p.id === DEFAULT_STAGE_STATE.overlay.id)
  );
  const initialOvIdx = Math.max(
    0,
    Math.min(initialOverlayPresets.length - 1, bootProfile?.overlayPresetIndex ?? defaultOvIdx)
  );
  const starterById = new Map(STARTER_SCENE_PRESETS.map((sp) => [sp.id, sp]));
  const initialScenePresets: UserScenePreset[] =
    Array.isArray(bootProfile?.scenePresets) && bootProfile!.scenePresets.length > 0
      ? bootProfile!.scenePresets.map((p) => {
          const fresh = p.builtIn ? starterById.get(p.id) : undefined;
          if (fresh) {
            return { ...fresh, overlay: { ...fresh.overlay }, motion: { ...fresh.motion } };
          }
          return { ...p, overlay: { ...p.overlay }, motion: { ...(p.motion ?? DEFAULT_STAGE_STATE.motion) } };
        })
      : STARTER_SCENE_PRESETS.map((p) => ({ ...p, overlay: { ...p.overlay }, motion: { ...p.motion } }));
  const bootAudioMode: AudioSourceMode =
    bootProfile?.audioPrefs?.mode && bootProfile.audioPrefs.mode !== 'mixset'
      ? (isTauri() ? bootProfile.audioPrefs.mode : 'demo')
      : 'demo';

  const [uiLang, setUiLang] = useState<UiLang>(bootProfile?.uiLang === 'en' ? 'en' : 'vi');
  const uiLangRef = useRef<UiLang>(uiLang);
  uiLangRef.current = uiLang;
  const [activeTab, setActiveTab] = useState<ControlTabId>('scenes');
  const activeTabRef = useRef<ControlTabId>(activeTab);
  activeTabRef.current = activeTab;
  const [aboutOpen, setAboutOpen] = useState(false);
  const [aboutTab, setAboutTab] = useState<'overview' | 'ai_system' | 'shortcuts' | 'legal'>('overview');
  const aboutOpenRef = useRef(false);
  aboutOpenRef.current = aboutOpen;
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateToastDismissed, setUpdateToastDismissed] = useState(false);

  const runUpdateCheck = useCallback(async () => {
    setUpdateChecking(true);
    try {
      const res = await checkLatestRelease();
      setUpdateInfo(res);
      if (res.status === 'update_available') {
        setUpdateToastDismissed(false);
      }
    } finally {
      setUpdateChecking(false);
    }
  }, []);

  // Automatically check GitHub Releases once on every app startup (non-blocking, silent when offline)
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    const timer = window.setTimeout(() => {
      void runUpdateCheck();
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);
  const tabRefs = useRef<Record<ControlTabId, HTMLButtonElement | null>>({
    scenes: null,
    overlay: null,
    hype: null,
    ai_motion: null,
    system: null
  });

  const stateRef = useRef<StageState>(initial);
  const [stage, setStageView] = useState<StageState>(initial);
  const [savedOverlayBrand, setSavedOverlayBrand] = useState<OverlayBrandSnapshot>(initialBrand);
  const savedOverlayBrandRef = useRef<OverlayBrandSnapshot>(initialBrand);
  const [brandSavedNotice, setBrandSavedNotice] = useState(false);
  const brandSavedTimerRef = useRef<number | null>(null);
  const [newOvPresetName, setNewOvPresetName] = useState('');
  const newOvPresetNameRef = useRef(newOvPresetName);
  newOvPresetNameRef.current = newOvPresetName;
  const buildCurrentProfileSnapshotRef = useRef<() => KaguraUserProfile>(() => {
    throw new Error('Profile snapshot builder not initialized');
  });
  const [presets, setPresets] = useState<OverlayPreset[]>(initialOverlayPresets);
  const presetsRef = useRef(presets);
  const presetIdx = useRef(initialOvIdx);
  const [presetIndex, setPresetIndex] = useState(initialOvIdx);

  const [scenePresets, setScenePresets] = useState<UserScenePreset[]>(initialScenePresets);
  const scenePresetsRef = useRef<UserScenePreset[]>(scenePresets);
  scenePresetsRef.current = scenePresets;
  const [activeScenePresetId, setActiveScenePresetId] = useState<string | null>(
    bootProfile ? (bootProfile.activeScenePresetId ?? null) : STARTER_SCENE_PRESETS[0].id
  );
  const activeScenePresetIdRef = useRef<string | null>(activeScenePresetId);
  activeScenePresetIdRef.current = activeScenePresetId;
  const [newPresetName, setNewPresetName] = useState('');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const autoGenCounterRef = useRef(1);
  const profileUpdatedAtRef = useRef<number>(bootProfile?.updatedAt ?? 0);

  const dspRef = useRef<DspFrame>(ZERO_DSP);
  const [bpm, setBpm] = useState(0);
  const [fps, setFps] = useState(60);
  const [audioMode, setAudioMode] = useState<AudioSourceMode>(bootAudioMode);
  const audioModeRef = useRef<AudioSourceMode>(bootAudioMode);
  const [devices, setDevices] = useState<{ deviceId: string; label: string }[]>([]);
  const [deviceId, setDeviceId] = useState(bootProfile?.audioPrefs?.deviceId ?? '');
  const [loopbackDevices, setLoopbackDevices] = useState<RustAudioDeviceInfo[]>([]);
  const [loopbackDeviceId, setLoopbackDeviceId] = useState(bootProfile?.audioPrefs?.loopbackDeviceId ?? '');
  const [demoAudible, setDemoAudibleS] = useState(Boolean(bootProfile?.audioPrefs?.demoAudible));
  const demoAudibleRef = useRef(Boolean(bootProfile?.audioPrefs?.demoAudible));
  const [audioMsg, setAudioMsg] = useState('');
  const [stageOpen, setStageOpen] = useState(false);
  const stageOpenRef = useRef(false);
  const [stageFullscreen, setStageFullscreen] = useState(false);
  const stageFullscreenRef = useRef(false);
  const stagePopupRef = useRef<Window | null>(null);
  const stateSyncRafRef = useRef(0);
  const [suggested, setSuggested] = useState<MoodId | null>(null);
  const [mix, setMix] = useState<MixStatus>(NO_MIX);
  const [liveSpeed, setLiveSpeed] = useState(1);
  const [ovGroup, setOvGroup] = useState<OverlayGroup>(
    () => OVERLAY_EFFECTS.find((x) => x.id === initial.overlay.effect)?.group ?? 'neon'
  );
  const ovGroupRef = useRef<OverlayGroup>(ovGroup);
  ovGroupRef.current = ovGroup;
  const [cycleInfo, setCycleInfo] = useState('');
  const [ovCycleInfo, setOvCycleInfo] = useState('');
  const seeking = useRef(false);

  const cycle = useRef({
    prevPhase: 0,
    bars: 0,
    pauseBars: 0,
    history: [] as string[],
    lastDrop: 0,
    userTransition: initial.transition as TransitionType,
    restore: 0
  });
  const ovCycle = useRef({
    bars: 0,
    pauseBars: 0,
    history: [] as OverlayEffectId[],
    lastDrop: 0
  });
  // No-repeat Fisher-Yates Shuffle Bags (guarantees 100% of mood shaders & overlays play before any repeat!)
  const shaderBagsRef = useRef<Map<string, string[]>>(new Map());
  const overlayBagsRef = useRef<Map<string, OverlayEffectId[]>>(new Map());

  const [aiConfig, setAiConfigState] = useState<AiEngineConfig>(() => ({
    ...DEFAULT_AI_CONFIG,
    ...(bootProfile?.aiConfig ?? {})
  }));
  const aiConfigRef = useRef<AiEngineConfig>(aiConfig);
  aiConfigRef.current = aiConfig;
  const [aiStatus, setAiStatus] = useState<AiModelStatus>(() => ({
    ollamaReachable: false,
    availableModels: [],
    activeModel: 'embedded-neural-v1',
    cacheHits: 0,
    totalInferences: 0,
    lastLatencyMs: 0.05,
    config: { ...DEFAULT_AI_CONFIG }
  }));
  const [aiDecision, setAiDecision] = useState<AiVjDecision | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiWaking, setAiWaking] = useState(false);
  const [liveArc, setLiveArc] = useState<EmotionalArc>('intro_calm');
  const liveArcRef = useRef<EmotionalArc>('intro_calm');
  const lastArcUiRef = useRef(0);
  const [liveSection, setLiveSection] = useState<SongSection>('intro');
  const liveSectionRef = useRef<SongSection>('intro');
  const liveSectionUiRef = useRef<SongSection>('intro');
  const lastSectionUiRef = useRef(0);
  const [liveSuggestedMood, setLiveSuggestedMood] = useState<MoodId>(DEFAULT_STAGE_STATE.mood);
  const [liveConfidence, setLiveConfidence] = useState(0);
  const liveSuggestedMoodRef = useRef<MoodId>(DEFAULT_STAGE_STATE.mood);
  const liveConfidenceRef = useRef(0);
  const lastMoodUiRef = useRef(0);
  const aiAutoRef = useRef({
    prevSection: 'intro' as SongSection,
    lastTriggerMs: 0,
    lastDropTriggerMs: -10000,
    inFlight: false,
    reqSeq: 0
  });
  const dropFxOverrideRef = useRef<{
    active: boolean;
    postFxMode: StageState['postFxMode'];
    overlayEffect: OverlayEffectId;
    affectedByPostFX: boolean;
    overlayEnabled: boolean;
    preDropMood: MoodId;
  }>({
    active: false,
    postFxMode: DEFAULT_STAGE_STATE.postFxMode,
    overlayEffect: DEFAULT_STAGE_STATE.overlay.effect,
    affectedByPostFX: DEFAULT_STAGE_STATE.overlay.affectedByPostFX,
    overlayEnabled: DEFAULT_STAGE_STATE.overlay.enabled,
    preDropMood: DEFAULT_STAGE_STATE.mood
  });
  const testDropActiveRef = useRef(false);
  const testDropTimerRef = useRef<number | null>(null);
  const testDropCursorRef = useRef(0);
  const [testDropActive, setTestDropActive] = useState(false);
  const restorePostDropFxRef = useRef<() => void>(() => undefined);
  const applyAiDecisionRef = useRef<(d: AiVjDecision) => void>(() => undefined);
  const triggerAiSceneRef = useRef<() => void>(() => undefined);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCveRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<LiveDspEngine | null>(null);
  const compositorRef = useRef<WebGL2Compositor | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const timers = useRef<Map<CrowdHypeId, number>>(new Map());
  const prevBlackout = useRef({ fade: false });
  const suggestionDismissed = useRef(false);
  const skipNextAutoSaveRef = useRef(false);

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  const send = useCallback((m: StageMessage) => {
    if (isTauri()) {
      if (m.type === 'state') void syncStageState(m.state).catch(() => undefined);
      else if (m.type === 'frame') void sendStageFrame(m.dsp).catch(() => undefined);
      else if (m.type === 'blackout') void triggerBlackoutIpc(m.on).catch(() => undefined);
    }
    if (bcRef.current) bcRef.current.postMessage(m);
  }, []);

  const flushStageState = useCallback(() => {
    stateSyncRafRef.current = 0;
    const latest = stateRef.current;
    if (isTauri()) {
      void syncStageState(latest).catch(() => undefined);
    }
    if (bcRef.current) bcRef.current.postMessage({ type: 'state', state: latest } satisfies StageMessage);
  }, []);

  const update = useCallback((fn: (s: StageState) => StageState) => {
    const n = fn(stateRef.current);
    stateRef.current = n;
    setStageView(n);
    if (stateSyncRafRef.current === 0) {
      stateSyncRafRef.current = requestAnimationFrame(flushStageState);
    }
  }, [flushStageState]);

  /* ---------- Transport to Stage ---------- */
  useEffect(() => {
    let alive = true;
    let unlistenBlackout: (() => void) | null = null;
    let unlistenStageStatus: (() => void) | null = null;
    const onBcMessage = (ev: MessageEvent<StageMessage>) => {
      if (!alive || !ev.data) return;
      if (ev.data.type === 'stage-status') {
        setStageOpen(Boolean(ev.data.open));
        setStageFullscreen(Boolean(ev.data.fullscreen));
      }
    };
    if (isTauri()) {
      void syncStageState(stateRef.current).catch(() => undefined);
      void isStageOpenWindow()
        .then((open) => { if (alive && open) setStageOpen(true); })
        .catch(() => undefined);
      listen<{ open: boolean; fullscreen: boolean }>('kagura://stage-status', (event) => {
        if (!alive || !event.payload) return;
        setStageOpen(Boolean(event.payload.open));
        setStageFullscreen(Boolean(event.payload.fullscreen));
      })
        .then((fn) => {
          if (alive) unlistenStageStatus = fn;
          else fn();
        })
        .catch(() => undefined);
      listenBlackout((payload) => {
        if (!alive) return;
        if (typeof payload === 'boolean') setBlackoutRef.current(payload, false, true);
        else toggleBlackoutRef.current(false);
      })
        .then((fn) => {
          if (alive) unlistenBlackout = fn;
          else fn();
        })
        .catch(() => undefined);
      bcRef.current = new BroadcastChannel('kagura-vj-stage');
      bcRef.current.onmessage = onBcMessage;
    } else {
      bcRef.current = new BroadcastChannel('kagura-vj-stage');
      bcRef.current.onmessage = onBcMessage;
    }
    const resend = window.setInterval(() => {
      if (!isTauri() && stagePopupRef.current && stagePopupRef.current.closed) {
        stagePopupRef.current = null;
        setStageOpen(false);
        setStageFullscreen(false);
      }
      if (isTauri()) {
        if (stagePopupRef.current && !stagePopupRef.current.closed) {
          bcRef.current?.postMessage({ type: 'state', state: stateRef.current } satisfies StageMessage);
        }
      } else {
        send({ type: 'state', state: stateRef.current });
      }
    }, 1000);
    return () => {
      alive = false;
      if (stateSyncRafRef.current) {
        cancelAnimationFrame(stateSyncRafRef.current);
        stateSyncRafRef.current = 0;
      }
      window.clearInterval(resend);
      unlistenStageStatus?.();
      unlistenBlackout?.();
      bcRef.current?.close();
      bcRef.current = null;
    };
  }, [send]);

  /* ---------- Mood & Shader Cycle ---------- */
  const rememberOverlayEffect = useCallback((id: OverlayEffectId) => {
    const h = ovCycle.current.history;
    if (h[h.length - 1] !== id) h.push(id);
    while (h.length > OVERLAY_HISTORY) h.shift();
  }, []);

  const applyMoodOverlaySyncToPresetRefs = useCallback((targetMood: MoodId): OverlayPreset | null => {
    const idx = pickMoodSyncedOverlayPresetIndex(presetsRef.current, targetMood);
    if (idx < 0) return null;
    const picked = presetsRef.current[idx];
    presetIdx.current = idx;
    setPresetIndex(idx);
    const grp = OVERLAY_EFFECT_BY_ID.get(picked.effect)?.group;
    if (grp) {
      ovGroupRef.current = grp;
      setOvGroup(grp);
    }
    ovCycle.current.bars = 0;
    ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
    rememberOverlayEffect(picked.effect);
    return picked;
  }, [rememberOverlayEffect]);

  const pickShaderForMoodRef = useRef<(mood: MoodId, currentId: string, igpuMode: boolean) => string | null>(() => null);
  const pickOverlayEffectRef = useRef<(s: StageState) => OverlayEffectInfo | null>(() => null);

  const setMood = useCallback((mood: MoodId, pin?: boolean) => {
    const prev = stateRef.current;
    cand.current = { mood: null, since: 0, last: performance.now() };
    setSuggested(null);
    const isAutoMoodSwitch = pin === undefined;
    let nextOvFromAuto: OverlayEffectInfo | null = null;
    let pickedSync: OverlayPreset | null = null;
    if (mood !== prev.mood && !dropFxOverrideRef.current.active) {
      if (isAutoMoodSwitch && prev.overlayAutoCycle) {
        // Automatic mood change: draw a fresh never-repeated overlay effect from the Shuffle Bag!
        nextOvFromAuto = pickOverlayEffectRef.current(prev);
        if (nextOvFromAuto) {
          ovCycle.current.bars = 0;
          rememberOverlayEffect(nextOvFromAuto.id);
          ovGroupRef.current = nextOvFromAuto.group;
          setOvGroup(nextOvFromAuto.group);
        }
      } else if (prev.aiOverlayPresetSync) {
        pickedSync = applyMoodOverlaySyncToPresetRefs(mood);
      }
    }
    const nextShaderId =
      prev.mood === mood
        ? prev.shaderId
        : (pickShaderForMoodRef.current(mood, prev.shaderId, prev.adaptive.igpuMode) ??
            getShadersByMood(mood)[0]?.id ??
            prev.shaderId);
    if (nextShaderId !== prev.shaderId) {
      const h = cycle.current.history;
      if (h[h.length - 1] !== nextShaderId) h.push(nextShaderId);
      while (h.length > SHADER_HISTORY) h.shift();
      cycle.current.bars = 0;
    }
    update((s) => {
      const keepShader = s.mood === mood ? s.shaderId : nextShaderId;
      const nextBounce = s.aiBgBounce ? computeAiMoodBounce(mood, liveSectionRef.current === 'drop') : s.bgBounce;
      const nextPostFx =
        s.mood !== mood && s.postFxMode === 'kaleidoscope' && !dropFxOverrideRef.current.active
          ? 'bloom'
          : s.postFxMode;
      return {
        ...s,
        mood,
        shaderId: keepShader,
        postFxMode: nextPostFx,
        moodPinned: pin ?? s.moodPinned,
        bgBounce: nextBounce,
        overlay: nextOvFromAuto
          ? {
              ...s.overlay,
              effect: nextOvFromAuto.id,
              affectedByPostFX: nextOvFromAuto.defaultPostFx
            }
          : pickedSync
            ? {
                ...s.overlay,
                effect: pickedSync.effect,
                audioReactive: pickedSync.audioReactive,
                affectedByPostFX: pickedSync.affectedByPostFX
              }
            : s.overlay
      };
    });
  }, [applyMoodOverlaySyncToPresetRefs, rememberOverlayEffect, update]);
  const setMoodRef = useRef(setMood);
  setMoodRef.current = setMood;

  const toggleAiOverlayPresetSync = useCallback(() => {
    const cur = stateRef.current;
    const nextSync = !cur.aiOverlayPresetSync;
    const pickedSync =
      nextSync && !dropFxOverrideRef.current.active
        ? applyMoodOverlaySyncToPresetRefs(cur.mood)
        : null;
    update((s) => ({
      ...s,
      aiOverlayPresetSync: nextSync,
      overlay: pickedSync
        ? {
            ...s.overlay,
            effect: pickedSync.effect,
            audioReactive: pickedSync.audioReactive,
            affectedByPostFX: pickedSync.affectedByPostFX
          }
        : s.overlay
    }));
  }, [applyMoodOverlaySyncToPresetRefs, update]);

  const cand = useRef<{ mood: MoodId | null; since: number; last: number }>({ mood: null, since: 0, last: 0 });
  const aiBounceCandRef = useRef<{ mood: MoodId | null; since: number; activeMood: MoodId }>({
    mood: null,
    since: 0,
    activeMood: DEFAULT_STAGE_STATE.mood
  });

  const rememberShader = (id: string) => {
    const h = cycle.current.history;
    if (h[h.length - 1] !== id) h.push(id);
    while (h.length > SHADER_HISTORY) h.shift();
  };

  const drawFromBag = <T extends string>(
    bags: Map<string, T[]>,
    key: string,
    poolIds: readonly T[],
    currentId: T,
    recent: readonly T[]
  ): T | null => {
    if (poolIds.length < 2) return null;
    const validSet = new Set(poolIds);
    let bag = bags.get(key)?.filter((id) => validSet.has(id)) ?? [];
    if (bag.length === 0) {
      bag = [...poolIds];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
      // Prevent seam repeat between the end of the previous cycle and the start of the new shuffled cycle
      const avoidTail = new Set<T>([currentId, ...recent.slice(-Math.min(6, poolIds.length - 1))]);
      const firstFreshIdx = bag.findIndex((id) => !avoidTail.has(id));
      if (firstFreshIdx > 0) {
        const picked = bag.splice(firstFreshIdx, 1)[0];
        bag.unshift(picked);
      }
    }
    const pickIdx = bag.findIndex((id) => id !== currentId && !recent.includes(id));
    const finalIdx = pickIdx >= 0 ? pickIdx : bag.findIndex((id) => id !== currentId);
    const chosen = finalIdx >= 0 ? bag.splice(finalIdx, 1)[0] : bag.shift() ?? null;
    bags.set(key, bag);
    return chosen;
  };

  const pickShaderForMood = (mood: MoodId, currentId: string, igpuMode: boolean): string | null => {
    const rawPool = getShadersByMood(mood);
    const nonHigh = igpuMode ? rawPool.filter((p) => p.gpuCost !== 'high') : rawPool;
    const pool = nonHigh.length >= 2 ? nonHigh : rawPool;
    if (pool.length < 2) return null;
    const ids = pool.map((p) => p.id);
    const recent = cycle.current.history.slice(-Math.min(18, ids.length - 1));
    return drawFromBag(shaderBagsRef.current, `${mood}:${igpuMode ? 'i' : 'f'}`, ids, currentId, recent);
  };

  const pickShader = (s: StageState): string | null =>
    pickShaderForMood(s.mood, s.shaderId, s.adaptive.igpuMode);

  const pickOverlayEffect = (s: StageState) => {
    const isDrop = liveSectionRef.current === 'drop';
    const scopeKey = s.overlayCycleScope === 'group' ? `grp:${ovGroupRef.current}` : isDrop ? 'all:drop' : 'all:norm';
    const pool = s.overlayCycleScope === 'group'
      ? OVERLAY_EFFECTS.filter((x) => x.group === ovGroupRef.current)
      : (isDrop ? OVERLAY_EFFECTS : OVERLAY_EFFECTS.filter((x) => x.group !== 'drop'));
    if (pool.length < 2) return null;
    const ids = pool.map((x) => x.id);
    const recent = ovCycle.current.history.slice(-Math.min(24, ids.length - 1));
    const chosenId = drawFromBag(overlayBagsRef.current, scopeKey, ids, s.overlay.effect, recent);
    return chosenId ? (OVERLAY_EFFECT_BY_ID.get(chosenId) ?? null) : null;
  };
  pickShaderForMoodRef.current = pickShaderForMood;
  pickOverlayEffectRef.current = pickOverlayEffect;

  const cycleTick = (f: DspFrame, now: number) => {
    const c = cycle.current;
    const wrapped = f.barPhase < c.prevPhase - 0.5;
    c.prevPhase = f.barPhase;

    const ac = aiAutoRef.current;
    const curSection: SongSection = f.songSection ?? 'intro';
    const prevSection = ac.prevSection;
    const sectionChanged = curSection !== prevSection;
    ac.prevSection = curSection;

    if (prevSection === 'drop' && curSection !== 'drop' && !testDropActiveRef.current) {
      restorePostDropFxRef.current();
    }

    const aiPilotOn = aiConfigRef.current.autoCoPilot;
    if (aiPilotOn) {
      const dropEnter =
        (curSection === 'drop' && sectionChanged) ||
        (f.dropImpulse > 0.72 && now - ac.lastDropTriggerMs > 4000);
      if (dropEnter) {
        ac.lastDropTriggerMs = now;
        ac.lastTriggerMs = now;
        cycle.current.pauseBars = CYCLE_BARS;
        ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
        if (ac.inFlight) {
          ac.reqSeq++;
          applyAiDecisionRef.current(
            buildInstantDropDecision(
              f,
              stateRef.current.shaderId,
              aiConfigRef.current.profile,
              aiConfigRef.current.vramSaver,
              stateRef.current.dropImpactStyle
            )
          );
        } else {
          triggerAiSceneRef.current();
        }
      } else if (sectionChanged && curSection === 'chorus') {
        if (!ac.inFlight && now - ac.lastTriggerMs >= AI_CHORUS_MIN_GAP_MS) {
          cycle.current.pauseBars = CYCLE_BARS;
          triggerAiSceneRef.current();
        }
      }
    }

    const s = stateRef.current;
    let changed: { shaderId: string; hardcut: boolean } | null = null;
    if (wrapped) {
      c.bars++;
      if (c.pauseBars > 0) c.pauseBars--;
      if (s.autoCycle && c.pauseBars === 0 && c.bars % CYCLE_BARS === 0) {
        const id = pickShader(s);
        if (id) changed = { shaderId: id, hardcut: false };
      }
    }
    if (!aiPilotOn && s.autoCycle && c.pauseBars === 0 && f.dropImpulse > DROP_THRESHOLD && now - c.lastDrop > DROP_COOLDOWN_MS) {
      c.lastDrop = now;
      const id = pickShader(s);
      if (id) changed = { shaderId: id, hardcut: true };
    }
    if (changed) {
      const { shaderId, hardcut } = changed;
      rememberShader(shaderId);
      const nextTrans: TransitionType = hardcut
        ? 'hardcut'
        : s.aiTransition
          ? (c.bars % 16 === 0 ? 'mangawipe' : 'crossfade')
          : s.transition;
      skipNextAutoSaveRef.current = true;
      update((st) => ({ ...st, shaderId, transition: nextTrans }));
      if (hardcut) {
        window.clearTimeout(c.restore);
        c.restore = window.setTimeout(() => {
          skipNextAutoSaveRef.current = true;
          update((st) => ({ ...st, transition: cycle.current.userTransition }));
        }, DROP_CUT_MS);
      }
    }

    const oc = ovCycle.current;
    const stOv = stateRef.current;
    let nextOv: (typeof OVERLAY_EFFECTS)[number] | null = null;
    if (wrapped) {
      if (oc.pauseBars > 0) {
        oc.pauseBars--;
      } else if (stOv.overlayAutoCycle && stOv.overlay.enabled) {
        oc.bars++;
        if (oc.bars >= stOv.overlayCycleBars) {
          oc.bars = 0;
          nextOv = pickOverlayEffect(stOv);
        }
      }
    }
    if (
      !aiPilotOn &&
      stOv.overlayAutoCycle &&
      stOv.overlay.enabled &&
      oc.pauseBars === 0 &&
      f.dropImpulse > DROP_THRESHOLD &&
      now - oc.lastDrop > DROP_COOLDOWN_MS
    ) {
      oc.lastDrop = now;
      oc.bars = 0;
      nextOv = pickOverlayEffect(stOv) ?? nextOv;
    }
    if (nextOv) {
      rememberOverlayEffect(nextOv.id);
      ovGroupRef.current = nextOv.group;
      setOvGroup(nextOv.group);
      skipNextAutoSaveRef.current = true;
      update((st) => ({ ...st, overlay: { ...st.overlay, effect: nextOv.id } }));
    }
  };
  const cycleTickRef = useRef(cycleTick);
  cycleTickRef.current = cycleTick;

  const pickShaderManual = (id: string) => {
    cycle.current.pauseBars = MANUAL_PAUSE_BARS;
    rememberShader(id);
    update((st) => ({ ...st, shaderId: id }));
  };

  const setTransition = (t: TransitionType) => {
    cycle.current.userTransition = t;
    window.clearTimeout(cycle.current.restore);
    update((st) => ({ ...st, transition: t }));
  };

  const setOverlayEffect = useCallback((id: OverlayEffectId) => {
    const info = OVERLAY_EFFECTS.find((x) => x.id === id);
    if (!info) return;
    if (dropFxOverrideRef.current.active) {
      dropFxOverrideRef.current.overlayEffect = id;
      dropFxOverrideRef.current.affectedByPostFX = info.defaultPostFx;
    }
    ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
    ovCycle.current.bars = 0;
    rememberOverlayEffect(id);
    ovGroupRef.current = info.group;
    setOvGroup(info.group);
    editOverlayRef.current({ effect: id, affectedByPostFX: info.defaultPostFx });
  }, []);

  const setOverlayGroup = useCallback((g: OverlayGroup) => {
    ovGroupRef.current = g;
    setOvGroup(g);
    ovCycle.current.bars = 0;
  }, []);

  const cycleOverlayEffect = useCallback(() => {
    const curId = stateRef.current.overlay.effect;
    const curInfo = OVERLAY_EFFECTS.find((x) => x.id === curId);
    const group = curInfo?.group ?? ovGroupRef.current;
    const list = OVERLAY_EFFECTS.filter((x) => x.group === group);
    if (!list.length) return;
    const idx = list.findIndex((x) => x.id === curId);
    const next = list[(idx + 1) % list.length];
    if (dropFxOverrideRef.current.active) {
      dropFxOverrideRef.current.overlayEffect = next.id;
      dropFxOverrideRef.current.affectedByPostFX = next.defaultPostFx;
    }
    ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
    ovCycle.current.bars = 0;
    rememberOverlayEffect(next.id);
    ovGroupRef.current = next.group;
    setOvGroup(next.group);
    editOverlayRef.current({ effect: next.id, affectedByPostFX: next.defaultPostFx });
  }, []);

  /* ---------- Audio engine ---------- */
  const lastSendRef = useRef(0);
  const lastUiRef = useRef(0);

  const handleDspFrame = useCallback((f: DspFrame, fromRust: boolean) => {
    dspRef.current = f;
    const now = performance.now();
    if (now - lastSendRef.current >= 16) {
      lastSendRef.current = now;
      if (!fromRust) {
        send({ type: 'frame', dsp: f });
      } else if (bcRef.current && stagePopupRef.current && !stagePopupRef.current.closed) {
        bcRef.current.postMessage({ type: 'frame', dsp: f } satisfies StageMessage);
      }
    }
    if (now - lastUiRef.current >= 400) {
      lastUiRef.current = now;
      const nextBpm = Math.round(f.bpm);
      setBpm((prev) => (prev === nextBpm ? prev : nextBpm));
    }
    const nextSection: SongSection = f.songSection ?? 'intro';
    liveSectionRef.current = nextSection;
    if (
      nextSection !== liveSectionUiRef.current &&
      (nextSection === 'drop' || now - lastSectionUiRef.current >= 300)
    ) {
      lastSectionUiRef.current = now;
      liveSectionUiRef.current = nextSection;
      if (activeTabRef.current === 'ai_motion') {
        setLiveSection(nextSection);
      }
    }
    if (now - lastArcUiRef.current >= 400) {
      lastArcUiRef.current = now;
      const nextArc: EmotionalArc = f.emotionalArc ?? 'intro_calm';
      if (nextArc !== liveArcRef.current) {
        liveArcRef.current = nextArc;
        if (activeTabRef.current === 'ai_motion') {
          setLiveArc(nextArc);
        }
      }
    }
    if (now - lastMoodUiRef.current >= 200) {
      lastMoodUiRef.current = now;
      const nextMood: MoodId = f.suggestedMood ?? 'zen';
      const nextConf = Math.max(0, Math.min(1, Number.isFinite(f.confidence) ? f.confidence : 0));
      if (nextMood !== liveSuggestedMoodRef.current) {
        liveSuggestedMoodRef.current = nextMood;
        if (activeTabRef.current === 'ai_motion') {
          setLiveSuggestedMood(nextMood);
        }
      }
      if (Math.abs(nextConf - liveConfidenceRef.current) >= 0.025) {
        liveConfidenceRef.current = nextConf;
        if (activeTabRef.current === 'ai_motion') {
          setLiveConfidence(nextConf);
        }
      }
    }
    cycleTickRef.current(f, now);

    // Pure 64-band FFT spectrum bounce now runs at 60Hz directly inside WebGL2Compositor
    // (zero flaky songSection classification, zero React re-renders, zero IPC spam!).

    const s = stateRef.current;
    const c = cand.current;
    const canAutoSwitchMood =
      !s.moodPinned &&
      (aiConfigRef.current.autoCoPilot
        ? nextSection === 'chorus' || nextSection === 'drop'
        : s.autoCycle);
    if (!s.moodPinned && f.suggestedMood !== s.mood && f.confidence > 0.4) {
      if (c.mood !== f.suggestedMood) {
        c.mood = f.suggestedMood;
        c.since = now;
        setSuggested(f.suggestedMood);
      } else if (canAutoSwitchMood && now - c.since > MOOD_HOLD_MS && now - c.last > MOOD_MIN_GAP_MS) {
        c.last = now;
        c.mood = null;
        setSuggested(null);
        setMoodRef.current(f.suggestedMood);
      }
    } else if (c.mood) {
      c.mood = null;
      setSuggested(null);
    }
  }, [send, update]);
  const handleDspFrameRef = useRef(handleDspFrame);
  handleDspFrameRef.current = handleDspFrame;

  const refreshRustDevices = useCallback(() => {
    if (!isTauri()) return;
    listRustAudioDevices()
      .then((list) => {
        setLoopbackDevices(list.filter((d) => d.kind === 'loopback'));
        setDevices(
          list
            .filter((d) => d.kind === 'input')
            .map((d) => ({ deviceId: d.id, label: d.label }))
        );
      })
      .catch((err) => setAudioMsg(String(err?.message ?? err)));
  }, []);

  useEffect(() => {
    let alive = true;
    let unlistenDsp: (() => void) | null = null;
    const engine = new LiveDspEngine((f) => {
      if (isTauri() && audioModeRef.current !== 'mixset') return;
      handleDspFrameRef.current(f, false);
    });
    engine.setGenreProfile(aiConfigRef.current.profile);
    engineRef.current = engine;

    if (isTauri()) {
      listenDspFrame((f) => {
        if (!alive || audioModeRef.current === 'mixset') return;
        handleDspFrameRef.current(f, true);
      })
        .then((fn) => {
          if (alive) unlistenDsp = fn;
          else fn();
        })
        .catch(() => undefined);
      const startMode: 'demo' | 'loopback' | 'external' =
        audioModeRef.current === 'loopback' || audioModeRef.current === 'external'
          ? audioModeRef.current
          : 'demo';
      const startDev =
        startMode === 'loopback'
          ? (loopbackDeviceId || null)
          : startMode === 'external'
            ? (deviceId || null)
            : null;
      startRustAudio(startMode, startDev, demoAudibleRef.current)
        .catch(() => {
          if (!alive) return;
          audioModeRef.current = 'demo';
          setAudioMode('demo');
          void startRustAudio('demo', null, demoAudibleRef.current).catch((e) => {
            if (alive) setAudioMsg(String(e?.message ?? e));
          });
        });
      refreshRustDevices();
    } else {
      engine.setDemoAudible(demoAudibleRef.current);
      engine.start('demo').catch((e) => setAudioMsg(String(e?.message ?? e)));
      getAudioInputDevices().then(setDevices).catch(() => undefined);
    }

    return () => {
      alive = false;
      unlistenDsp?.();
      if (isTauri()) void stopRustAudio().catch(() => undefined);
      engine.stop();
      engineRef.current = null;
    };
  }, [refreshRustDevices]);

  const changeAudio = useCallback((mode: AudioSourceMode, dev?: string) => {
    audioModeRef.current = mode;
    setAudioMode(mode);
    setAudioMsg('');
    const e = engineRef.current;

    if (isTauri()) {
      if (mode === 'mixset') {
        void stopRustAudio().catch(() => undefined);
        if (!e) return;
        e.stop();
        if (!e.getMixsetStatus().loaded) {
          setAudioMsg(UI_LABELS[uiLangRef.current].system.pickMixsetHint);
          return;
        }
        e.start('mixset').catch((err) => setAudioMsg(String(err?.message ?? err)));
        return;
      }
      e?.stop();
      const selectedId =
        mode === 'loopback'
          ? (dev !== undefined ? dev : loopbackDeviceId)
          : mode === 'external'
            ? (dev !== undefined ? dev : deviceId)
            : null;
      startRustAudio(mode, selectedId || null, demoAudibleRef.current)
        .catch((err) => setAudioMsg(String(err?.message ?? err)));
      refreshRustDevices();
      return;
    }

    if (!e) return;
    e.stop();
    if (mode === 'mixset' && !e.getMixsetStatus().loaded) {
      setAudioMsg(UI_LABELS[uiLangRef.current].system.pickMixsetHint);
      return;
    }
    e.start(mode, dev || undefined).catch((err) => setAudioMsg(String(err?.message ?? err)));
    getAudioInputDevices().then(setDevices).catch(() => undefined);
  }, [deviceId, loopbackDeviceId, refreshRustDevices]);

  const refreshCaptureSources = useCallback(() => {
    if (isTauri()) refreshRustDevices();
  }, [refreshRustDevices]);
  useEffect(() => { if (audioMode === 'loopback') refreshCaptureSources(); }, [audioMode, refreshCaptureSources]);

  const onMixsetFile = useCallback((file?: File) => {
    const e = engineRef.current;
    if (!file || !e) return;
    setAudioMsg('');
    if (isTauri()) void stopRustAudio().catch(() => undefined);
    e.stop();
    e.loadMixsetFile(file)
      .then(() => {
        audioModeRef.current = 'mixset';
        setAudioMode('mixset');
        setMix(e.getMixsetStatus());
        return e.start('mixset');
      })
      .then(() => setMix(e.getMixsetStatus()))
      .catch((err) => setAudioMsg(String(err?.message ?? err)));
  }, []);

  useEffect(() => {
    if (audioMode !== 'mixset') return;
    const t = window.setInterval(() => {
      const e = engineRef.current;
      if (e && !seeking.current) setMix(e.getMixsetStatus());
    }, 250);
    return () => window.clearInterval(t);
  }, [audioMode]);

  useEffect(() => {
    if (activeTab === 'ai_motion') {
      setLiveSection(liveSectionUiRef.current);
      setLiveArc(liveArcRef.current);
      setLiveSuggestedMood(liveSuggestedMoodRef.current);
      setLiveConfidence(liveConfidenceRef.current);
      const sp = compositorRef.current?.getCurrentSpeed() ?? 1;
      setLiveSpeed(sp);
    }
  }, [activeTab]);

  useEffect(() => {
    const t = window.setInterval(() => {
      const c = cycle.current;
      const nextCycle = c.pauseBars > 0 ? `${c.pauseBars}` : '';
      setCycleInfo((prev) => (prev === nextCycle ? prev : nextCycle));
      const oc = ovCycle.current;
      const nextOvCycle = oc.pauseBars > 0 ? `${oc.pauseBars}` : '';
      setOvCycleInfo((prev) => (prev === nextOvCycle ? prev : nextOvCycle));
    }, 500);
    const spT = window.setInterval(() => {
      if (activeTabRef.current !== 'ai_motion' || document.hidden) return;
      const sp = compositorRef.current?.getCurrentSpeed() ?? 1;
      setLiveSpeed((prev) => (Math.abs(prev - sp) >= 0.01 ? sp : prev));
    }, 200);
    return () => {
      window.clearInterval(t);
      window.clearInterval(spT);
    };
  }, []);

  /* ---------- Preview compositor ---------- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    let comp: WebGL2Compositor;
    try {
      comp = new WebGL2Compositor(canvas, { preview: true });
    } catch (err) {
      console.error('[control] preview WebGL2 init failed:', err);
      return;
    }
    compositorRef.current = comp;
    try {
      comp.resize();
    } catch { /* ignore transient 0x0 resize */ }
    const cve = previewCveRef.current ? new CssVisualEngine(previewCveRef.current) : null;
    const isSoftwareGl = comp.hasSoftwareGl();
    const isIgpu = comp.hasIntegratedGpu();
    let alive = true;
    let raf = 0;
    comp.onSuggestion = (text) => {
      if (isSoftwareGl) return;
      const s = stateRef.current;
      if (s.adaptive.mode === 'auto') applyAdaptive(text);
      else if (s.adaptive.mode === 'suggest' && !suggestionDismissed.current && s.adaptive.suggestion !== text) {
        update((st) => ({ ...st, adaptive: { ...st.adaptive, suggestion: text } }));
      }
    };
    const loop = () => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      // When Stage is fullscreen on an integrated GPU (or open while Control Deck is unfocused),
      // pause Preview WebGL2 completely (0% GPU!) so 100% of Intel UHD GPU goes to the live Stage output!
      if (isIgpu && (stageFullscreenRef.current || (stageOpenRef.current && !document.hasFocus()))) return;
      try {
        const now = performance.now();
        comp.update(dspRef.current, stateRef.current, now);
        if (comp.render() && !(isIgpu && stageOpenRef.current)) {
          cve?.update(dspRef.current, stateRef.current, now, comp.getCurrentSpeed());
        }
      } catch (err) {
        console.warn('[control] preview frame error recovered:', err);
      }
    };
    raf = requestAnimationFrame(loop);
    const fpsT = window.setInterval(() => {
      if (document.hidden) return;
      const f = compositorRef.current?.getFps() ?? 60;
      const v = Math.max(1, Math.round(f));
      setFps((prev) => (Math.abs(prev - v) < 2 ? prev : v));
      stateRef.current.adaptive.currentFps = v;
    }, 1000);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearInterval(fpsT);
      comp.onSuggestion = null;
      cve?.dispose();
      comp.dispose();
      compositorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stageOpenRef.current = stageOpen;
    stageFullscreenRef.current = stageFullscreen;
    const comp = compositorRef.current;
    if (!comp) return;
    if (stageFullscreen && comp.hasIntegratedGpu()) {
      comp.setExternalFpsCap(3);
    } else if (stageOpen && comp.hasIntegratedGpu()) {
      comp.setExternalFpsCap(5);
    } else {
      comp.setExternalFpsCap(null);
    }
  }, [stageOpen, stageFullscreen]);

  const patchAdaptive = useCallback((p: Partial<StageState['adaptive']>) => {
    update((s) => ({ ...s, adaptive: { ...s.adaptive, ...p } }));
  }, [update]);

  function applyAdaptive(text?: string) {
    const a = stateRef.current.adaptive;
    const next: Partial<StageState['adaptive']> = { igpuMode: true, suggestion: undefined };
    if (a.renderScale === 1) next.renderScale = 0.67;
    else if (a.renderScale === 0.67) next.renderScale = 0.5;
    else next.targetFps = 30;
    if (text && /30\s*fps/i.test(text)) next.targetFps = 30;
    patchAdaptive(next);
  }

  /* ---------- Triggers ---------- */
  const startTrigger = useCallback((id: CrowdHypeId) => {
    update((s) => ({
      ...s,
      activeTriggers: [...s.activeTriggers.filter((t) => t.id !== id), { id, startedAt: performance.now() }]
    }));
  }, [update]);
  const stopTrigger = useCallback((id: CrowdHypeId) => {
    update((s) => (s.activeTriggers.some((t) => t.id === id)
      ? { ...s, activeTriggers: s.activeTriggers.filter((t) => t.id !== id) } : s));
  }, [update]);

  const trig = useCallback((info: CrowdHypeInfo, phase: 'down' | 'up') => {
    if (info.kind === 'hold') {
      if (phase === 'down') startTrigger(info.id);
      else stopTrigger(info.id);
      return;
    }
    if (phase === 'up') return;
    if (info.kind === 'toggle') {
      if (stateRef.current.activeTriggers.some((t) => t.id === info.id)) stopTrigger(info.id);
      else startTrigger(info.id);
      return;
    }
    const old = timers.current.get(info.id);
    if (old) window.clearTimeout(old);
    startTrigger(info.id);
    timers.current.set(info.id, window.setTimeout(() => {
      timers.current.delete(info.id);
      stopTrigger(info.id);
    }, info.durationMs));
  }, [startTrigger, stopTrigger]);

  /* ---------- Blackout ---------- */
  const setBlackout = useCallback((on: boolean, fade: boolean, fromIpc = false) => {
    if (fromIpc && stateRef.current.blackout === on) return;
    if (on) prevBlackout.current.fade = fade;
    if (fromIpc) {
      const next: StageState = {
        ...stateRef.current,
        blackout: on,
        blackoutFade: on ? fade : prevBlackout.current.fade
      };
      stateRef.current = next;
      setStageView(next);
      if (isTauri()) void syncStageState(next).catch(() => undefined);
      if (bcRef.current) bcRef.current.postMessage({ type: 'blackout', on } satisfies StageMessage);
      return;
    }
    update((s) => ({ ...s, blackout: on, blackoutFade: on ? fade : prevBlackout.current.fade }));
    send({ type: 'blackout', on });
  }, [update, send]);
  const setBlackoutRef = useRef(setBlackout);
  setBlackoutRef.current = setBlackout;

  const toggleBlackout = useCallback((fade: boolean) => {
    setBlackout(!stateRef.current.blackout, fade);
  }, [setBlackout]);
  const toggleBlackoutRef = useRef(toggleBlackout);
  toggleBlackoutRef.current = toggleBlackout;

  /* ---------- Overlay ---------- */
  const applyPreset = useCallback((idx: number) => {
    const list = presetsRef.current;
    const i = ((idx % list.length) + list.length) % list.length;
    presetIdx.current = i;
    setPresetIndex(i);
    const picked = list[i];
    const grp = OVERLAY_EFFECT_BY_ID.get(picked.effect)?.group;
    if (grp) { ovGroupRef.current = grp; setOvGroup(grp); }
    if (dropFxOverrideRef.current.active) {
      dropFxOverrideRef.current.overlayEffect = picked.effect;
      dropFxOverrideRef.current.affectedByPostFX = picked.affectedByPostFX;
    }
    update((s) => ({
      ...s,
      overlay: {
        ...s.overlay,
        effect: picked.effect,
        audioReactive: picked.audioReactive,
        affectedByPostFX: picked.affectedByPostFX
      }
    }));
  }, [update]);

  const editOverlay = useCallback((p: Partial<OverlayPreset>) => {
    if (
      'text' in p ||
      'subtext' in p ||
      'displayMode' in p ||
      'textScale' in p ||
      'logoDataUrl' in p ||
      'logoScale' in p
    ) {
      setBrandSavedNotice(false);
    }
    update((s) => ({ ...s, overlay: { ...s.overlay, ...p } }));
  }, [update]);

  const editOverlayRef = useRef(editOverlay);
  editOverlayRef.current = editOverlay;

  const setDisplayMode = useCallback((mode: OverlayDisplayMode) => {
    const patch: Partial<OverlayPreset> = { displayMode: mode };
    if (mode === 'logo' && !stateRef.current.overlay.logoDataUrl) {
      patch.logoDataUrl = SAMPLE_LOGO_DATA_URL;
    }
    editOverlay(patch);
  }, [editOverlay]);

  const setTextScale = useCallback((v: number) => {
    const clamped = Math.max(0.35, Math.min(2.5, Math.round(v * 100) / 100));
    editOverlay({ textScale: clamped });
  }, [editOverlay]);

  const setLogoScale = useCallback((v: number) => {
    const clamped = Math.max(0.25, Math.min(2.5, Math.round(v * 100) / 100));
    editOverlay({ logoScale: clamped });
  }, [editOverlay]);

  const onLogo = (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|svg\+xml)$/.test(file.type)) {
      setAudioMsg(UI_LABELS[uiLangRef.current].overlay.logoPngSvgOnly);
      return;
    }
    const r = new FileReader();
    r.onload = () => editOverlay({ logoDataUrl: String(r.result), displayMode: 'logo' });
    r.readAsDataURL(file);
  };

  const triggerBrandSavedFeedback = useCallback(() => {
    setBrandSavedNotice(true);
    if (brandSavedTimerRef.current !== null) {
      window.clearTimeout(brandSavedTimerRef.current);
    }
    brandSavedTimerRef.current = window.setTimeout(() => {
      brandSavedTimerRef.current = null;
      setBrandSavedNotice(false);
    }, 2200);
  }, []);

  const commitOverlayBrand = useCallback(() => {
    const committed = extractOverlayBrand(stateRef.current.overlay);
    savedOverlayBrandRef.current = committed;
    setSavedOverlayBrand(committed);
    const nextPresets = presetsRef.current.map((p, idx) => ({
      ...p,
      displayMode: committed.displayMode,
      textScale: committed.textScale,
      logoDataUrl: committed.logoDataUrl,
      logoScale: committed.logoScale,
      ...(idx === presetIdx.current ? { text: committed.text, subtext: committed.subtext } : {})
    }));
    presetsRef.current = nextPresets;
    setPresets(nextPresets);
    triggerBrandSavedFeedback();
    const snap = buildCurrentProfileSnapshotRef.current();
    writeLocalUserProfile(snap);
    void saveDiskUserProfile(snap).finally(() => setSaveState('saved'));
  }, [triggerBrandSavedFeedback]);

  const revertOverlayBrand = useCallback(() => {
    const committed = savedOverlayBrandRef.current;
    setBrandSavedNotice(false);
    update((st) => ({
      ...st,
      overlay: {
        ...st.overlay,
        ...committed
      }
    }));
  }, [update]);

  const saveCustomOverlayPreset = useCallback((customName?: string) => {
    const cur = stateRef.current;
    const curOv = cur.overlay;
    const committed = extractOverlayBrand(curOv);
    savedOverlayBrandRef.current = committed;
    setSavedOverlayBrand(committed);
    const customCount = presetsRef.current.filter((p) => p.id.startsWith('ov_custom_')).length + 1;
    const labelBase =
      (committed.displayMode === 'logo' ? 'Logo' : committed.text.trim().slice(0, 12)) || 'Overlay';
    const rawName = typeof customName === 'string' ? customName : newOvPresetNameRef.current;
    const typedName = rawName.trim();
    const nextPreset: OverlayPreset = {
      ...curOv,
      ...committed,
      id: `ov_custom_${Date.now()}`,
      name: typedName || `${labelBase} #${customCount}`,
      mood: cur.mood
    };
    const nextList = [
      ...presetsRef.current.map((p) => ({
        ...p,
        displayMode: committed.displayMode,
        textScale: committed.textScale,
        logoDataUrl: committed.logoDataUrl,
        logoScale: committed.logoScale
      })),
      nextPreset
    ];
    presetsRef.current = nextList;
    setPresets(nextList);
    presetIdx.current = nextList.length - 1;
    setPresetIndex(nextList.length - 1);
    setNewOvPresetName('');
    triggerBrandSavedFeedback();
    const snap = buildCurrentProfileSnapshotRef.current();
    writeLocalUserProfile(snap);
    void saveDiskUserProfile(snap).finally(() => setSaveState('saved'));
  }, [triggerBrandSavedFeedback]);

  const deleteCustomOverlayPreset = useCallback(() => {
    const curIdx = presetIdx.current;
    const curPreset = presetsRef.current[curIdx];
    if (!curPreset || !curPreset.id.startsWith('ov_custom_') || presetsRef.current.length <= 1) return;
    const nextList = presetsRef.current.filter((_, idx) => idx !== curIdx);
    const nextIdx = Math.max(0, curIdx - 1);
    presetsRef.current = nextList;
    setPresets(nextList);
    presetIdx.current = nextIdx;
    setPresetIndex(nextIdx);
    const picked = nextList[nextIdx];
    if (picked) {
      const grp = OVERLAY_EFFECT_BY_ID.get(picked.effect)?.group;
      if (grp) {
        ovGroupRef.current = grp;
        setOvGroup(grp);
      }
      if (dropFxOverrideRef.current.active) {
        dropFxOverrideRef.current.overlayEffect = picked.effect;
        dropFxOverrideRef.current.affectedByPostFX = picked.affectedByPostFX;
      }
      update((st) => ({
        ...st,
        overlay: {
          ...st.overlay,
          effect: picked.effect,
          audioReactive: picked.audioReactive,
          affectedByPostFX: picked.affectedByPostFX
        }
      }));
    }
  }, [update]);

  const clearTestDropTimer = useCallback(() => {
    if (testDropTimerRef.current !== null) {
      window.clearTimeout(testDropTimerRef.current);
      testDropTimerRef.current = null;
    }
    testDropActiveRef.current = false;
    setTestDropActive(false);
  }, []);

  /* ---------- Scene Presets ---------- */
  const applyScenePreset = useCallback((p: UserScenePreset) => {
    clearTestDropTimer();
    dropFxOverrideRef.current.active = false;
    cand.current = { mood: null, since: 0, last: performance.now() };
    setSuggested(null);
    window.clearTimeout(cycle.current.restore);
    cycle.current.userTransition = p.transition;
    cycle.current.pauseBars = MANUAL_PAUSE_BARS;
    ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
    ovCycle.current.bars = 0;

    const validShader = SHADER_BY_ID.has(p.shaderId)
      ? p.shaderId
      : (getShadersByMood(p.mood)[0]?.id ?? stateRef.current.shaderId);
    const ovInfoFound = OVERLAY_EFFECT_BY_ID.get(p.overlay.effect);
    if (ovInfoFound) {
      ovGroupRef.current = ovInfoFound.group;
      setOvGroup(ovInfoFound.group);
    }

    setActiveScenePresetId(p.id);
    activeScenePresetIdRef.current = p.id;

    update((st) => ({
      ...st,
      mood: p.mood,
      moodPinned: p.moodPinned,
      shaderId: validShader,
      paletteId: p.paletteId,
      hueShift: p.hueShift,
      postFxMode: p.postFxMode,
      transition: p.transition,
      intensity: p.intensity,
      audioSensitivity: p.audioSensitivity,
      textSensitivity: p.textSensitivity,
      bgBounce: p.bgBounce,
      aiBgBounce: p.aiBgBounce,
      autoCycle: p.autoCycle,
      aiOverlayPresetSync: p.aiOverlayPresetSync !== false,
      overlayAutoCycle: p.overlayAutoCycle,
      overlayCycleScope: p.overlayCycleScope,
      overlayCycleBars: p.overlayCycleBars,
      overlay: {
        ...st.overlay,
        effect: p.overlay.effect,
        audioReactive: p.overlay.audioReactive,
        affectedByPostFX: p.overlay.affectedByPostFX,
        enabled: p.overlay.enabled
      },
      motion: {
        baseSpeed: p.motion.baseSpeed,
        beatSpeedSync: p.motion.beatSpeedSync,
        speedReact: p.motion.speedReact
      },
      cssEngineMode: p.cssEngineMode ?? 'auto'
    }));
  }, [clearTestDropTimer, update]);

  const createScenePresetFromCurrent = useCallback(() => {
    const trimmed = newPresetName.trim();
    const customNum = scenePresetsRef.current.filter((x) => !x.builtIn).length + 1;
    const moodInfo = MOOD_BY_ID.get(stateRef.current.mood);
    const name = trimmed || `Preset ${moodInfo?.en.split('/')[0].trim() ?? 'Custom'} #${customNum}`;
    const id = `user_preset_${Date.now()}_${customNum}`;
    const created = buildScenePresetSnapshot(
      id,
      name,
      stateRef.current,
      cycle.current.userTransition,
      false,
      savedOverlayBrandRef.current
    );
    const next = [...scenePresetsRef.current, created];
    scenePresetsRef.current = next;
    setScenePresets(next);
    setActiveScenePresetId(id);
    activeScenePresetIdRef.current = id;
    setNewPresetName('');
  }, [newPresetName]);

  const autoGenerateScenePreset = useCallback(() => {
    const cur = stateRef.current;
    const step = autoGenCounterRef.current++;
    const dsp = dspRef.current;
    const moodOrder: MoodId[] = ['euphoric', 'cyberpunk', 'action', 'retro', 'dark', 'zen'];
    const baseMood: MoodId =
      dsp.confidence > 0.45 && step === 1
        ? dsp.suggestedMood
        : moodOrder[(moodOrder.indexOf(cur.mood) + step) % moodOrder.length];
    const shaderPool = getShadersByMood(baseMood);
    const nonHigh = aiConfigRef.current.vramSaver
      ? shaderPool.filter((sh) => sh.gpuCost !== 'high')
      : shaderPool;
    const candidates = nonHigh.length > 0 ? nonHigh : shaderPool;
    const pickedShader =
      candidates.find((sh) => sh.id !== cur.shaderId) ??
      candidates[step % Math.max(1, candidates.length)];

    const palList = MOOD_PALETTE_MAP[baseMood];
    const pickedPalette = palList[step % palList.length] ?? 'auto';
    const ovList = MOOD_OVERLAY_MAP[baseMood];
    const pickedOvId = ovList[step % ovList.length] ?? 'neon_glow';
    const pickedOvInfo = OVERLAY_EFFECT_BY_ID.get(pickedOvId);
    const pickedPostFx: StageState['postFxMode'] =
      baseMood === 'cyberpunk'
        ? 'glitch'
        : baseMood === 'zen'
          ? 'clean'
          : 'bloom';
    const pickedBounce = MOOD_BG_BOUNCE[baseMood] ?? 0.35;
    const pickedIntensity =
      baseMood === 'zen' ? 0.85 : baseMood === 'action' || baseMood === 'dark' ? 1.15 : 0.95;

    const customNum = scenePresetsRef.current.filter((x) => !x.builtIn).length + 1;
    const trimmed = newPresetName.trim();
    const moodShort = MOOD_BY_ID.get(baseMood)?.en.split('/')[0].trim() ?? 'Auto';
    const name = trimmed || `Auto ${moodShort} #${customNum}`;
    const id = `auto_preset_${Date.now()}_${customNum}`;

    const generated: UserScenePreset = {
      id,
      name,
      builtIn: false,
      mood: baseMood,
      moodPinned: false,
      shaderId: pickedShader?.id ?? cur.shaderId,
      paletteId: pickedPalette,
      hueShift: 0,
      postFxMode: pickedPostFx,
      transition: baseMood === 'action' ? 'hardcut' : 'crossfade',
      intensity: pickedIntensity,
      audioSensitivity: cur.audioSensitivity,
      textSensitivity: cur.textSensitivity,
      bgBounce: pickedBounce,
      aiBgBounce: false,
      autoCycle: true,
      aiOverlayPresetSync: true,
      overlayAutoCycle: true,
      overlayCycleScope: 'all',
      overlayCycleBars: baseMood === 'zen' ? 8 : 4,
      overlay: {
        ...cur.overlay,
        ...savedOverlayBrandRef.current,
        effect: pickedOvId,
        affectedByPostFX: pickedOvInfo?.defaultPostFx ?? false
      },
      motion: {
        baseSpeed: cur.motion.baseSpeed,
        beatSpeedSync: cur.motion.beatSpeedSync,
        speedReact: cur.motion.speedReact
      },
      cssEngineMode: cur.cssEngineMode ?? 'auto'
    };

    const next = [...scenePresetsRef.current, generated];
    scenePresetsRef.current = next;
    setScenePresets(next);
    setNewPresetName('');
    applyScenePreset(generated);
  }, [applyScenePreset, newPresetName]);

  const updateSelectedScenePreset = useCallback(() => {
    const selId = activeScenePresetIdRef.current;
    if (!selId) return;
    const existing = scenePresetsRef.current.find((x) => x.id === selId);
    if (!existing) return;
    const updated = buildScenePresetSnapshot(
      existing.id,
      existing.name,
      stateRef.current,
      cycle.current.userTransition,
      Boolean(existing.builtIn),
      savedOverlayBrandRef.current
    );
    const next = scenePresetsRef.current.map((x) => (x.id === selId ? updated : x));
    scenePresetsRef.current = next;
    setScenePresets(next);
  }, []);

  const deleteSelectedScenePreset = useCallback(() => {
    const selId = activeScenePresetIdRef.current;
    if (!selId) return;
    const target = scenePresetsRef.current.find((x) => x.id === selId);
    if (!target || target.builtIn) return;
    const next = scenePresetsRef.current.filter((x) => x.id !== selId);
    scenePresetsRef.current = next;
    setScenePresets(next);
    setActiveScenePresetId(null);
    activeScenePresetIdRef.current = null;
  }, []);

  const resetAllSettingsToDefault = useCallback(() => {
    clearLocalUserProfile();
    const defShader = DEFAULT_STAGE_STATE.shaderId || ((getShadersByMood(DEFAULT_STAGE_STATE.mood)[0] ?? STARTER_SHADERS[0])?.id ?? '');
    const defStage: StageState = {
      ...DEFAULT_STAGE_STATE,
      shaderId: defShader,
      overlay: { ...DEFAULT_STAGE_STATE.overlay },
      motion: { ...DEFAULT_STAGE_STATE.motion },
      adaptive: { ...DEFAULT_STAGE_STATE.adaptive },
      activeTriggers: []
    };
    const defBrand = extractOverlayBrand(DEFAULT_STAGE_STATE.overlay);
    savedOverlayBrandRef.current = defBrand;
    setSavedOverlayBrand(defBrand);
    setBrandSavedNotice(false);
    setNewOvPresetName('');
    const defOvList = STARTER_OVERLAY_PRESETS.map((p) => ({ ...p }));
    const defOvIdx = Math.max(0, defOvList.findIndex((p) => p.id === DEFAULT_STAGE_STATE.overlay.id));
    const defSceneList = STARTER_SCENE_PRESETS.map((p) => ({
      ...p,
      overlay: { ...p.overlay },
      motion: { ...p.motion }
    }));
    cycle.current.userTransition = defStage.transition;
    clearTestDropTimer();
    dropFxOverrideRef.current.active = false;
    presetsRef.current = defOvList;
    setPresets(defOvList);
    presetIdx.current = defOvIdx;
    setPresetIndex(defOvIdx);
    scenePresetsRef.current = defSceneList;
    setScenePresets(defSceneList);
    setActiveScenePresetId(STARTER_SCENE_PRESETS[0].id);
    activeScenePresetIdRef.current = STARTER_SCENE_PRESETS[0].id;
    const defGrp = OVERLAY_EFFECT_BY_ID.get(defStage.overlay.effect)?.group ?? 'neon';
    ovGroupRef.current = defGrp;
    setOvGroup(defGrp);
    setUiLang('vi');
    update(() => defStage);
    if (isTauri()) {
      const snap: KaguraUserProfile = {
        ...buildCurrentProfileSnapshotRef.current(),
        uiLang: 'vi'
      };
      void saveDiskUserProfile(snap).finally(() => setSaveState('saved'));
    }
  }, [clearTestDropTimer, update]);

  /* ---------- Shader Motion Speed (AE Timewarp) ---------- */
  const patchMotion = useCallback((p: Partial<MotionSpeedState>) => {
    update((st) => ({ ...st, motion: { ...st.motion, ...p } }));
  }, [update]);

  const setBaseSpeed = useCallback((v: number) => {
    const clamped = Math.max(0.25, Math.min(2, Math.round(v * 100) / 100));
    patchMotion({ baseSpeed: clamped });
  }, [patchMotion]);

  const setSpeedReact = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(2, Math.round(v * 100) / 100));
    patchMotion({ speedReact: clamped });
  }, [patchMotion]);

  /* ---------- Color Palette & Post-FX ---------- */
  const setPalette = useCallback((paletteId: string) => update((st) => ({ ...st, paletteId })), [update]);
  const stepPalette = useCallback((dir: 1 | -1) => {
    update((st) => {
      const i = Math.max(0, PALETTE_CYCLE.indexOf(st.paletteId));
      return { ...st, paletteId: PALETTE_CYCLE[(i + dir + PALETTE_CYCLE.length) % PALETTE_CYCLE.length] };
    });
  }, [update]);
  const randomPalette = useCallback(() => {
    update((st) => {
      const pool = COLOR_PALETTES.filter((p) => p.id !== st.paletteId);
      return { ...st, paletteId: pool[Math.floor(Math.random() * pool.length)].id };
    });
  }, [update]);
  const setHue = useCallback((hueShift: number) => {
    const v = Math.max(-180, Math.min(180, Math.round(hueShift)));
    update((st) => ({ ...st, hueShift: v }));
  }, [update]);
  const setPostFx = useCallback((postFxMode: StageState['postFxMode']) => {
    if (dropFxOverrideRef.current.active) {
      dropFxOverrideRef.current.postFxMode = postFxMode;
    }
    update((st) => ({ ...st, postFxMode, aiPostFx: false }));
  }, [update]);
  const cyclePostFx = useCallback(() => {
    update((st) => {
      const i = POST_FX_MODES.findIndex((m) => m.id === st.postFxMode);
      const nextMode = POST_FX_MODES[(i + 1) % POST_FX_MODES.length].id;
      if (dropFxOverrideRef.current.active) {
        dropFxOverrideRef.current.postFxMode = nextMode;
      }
      return { ...st, postFxMode: nextMode };
    });
  }, [update]);

  /* ---------- Audio & Text Dynamics ---------- */
  const setAudioSensitivity = useCallback((v: number) => {
    const clamped = Math.max(0.2, Math.min(2.5, Math.round(v * 20) / 20));
    update((st) => ({ ...st, audioSensitivity: clamped }));
  }, [update]);
  const setTextSensitivity = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(2.5, Math.round(v * 20) / 20));
    update((st) => ({ ...st, textSensitivity: clamped, aiTextBounce: false }));
  }, [update]);
  const setIntensity = useCallback((v: number) => {
    const clamped = Math.max(0.2, Math.min(1.5, Math.round(v * 20) / 20));
    update((st) => ({ ...st, intensity: clamped }));
  }, [update]);
  const setBgBounce = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(2, Math.round(v * 20) / 20));
    update((st) => ({ ...st, bgBounce: clamped, aiBgBounce: false }));
  }, [update]);

  const setBgRelease = useCallback((v: number) => {
    const clamped = Math.max(0.15, Math.min(1.2, Math.round(v * 20) / 20));
    update((st) => ({ ...st, bgRelease: clamped }));
  }, [update]);

  const setAiBgBounceMode = useCallback((enabled: boolean) => {
    update((st) => ({ ...st, aiBgBounce: enabled }));
  }, [update]);

  /* ---------- AI VJ Co-Pilot Actions ---------- */
  const restorePostDropFx = useCallback(() => {
    const saved = dropFxOverrideRef.current;
    if (!saved.active) return;
    saved.active = false;
    const cur = stateRef.current;
    let freshOv: OverlayEffectInfo | null = null;
    let moodSynced: OverlayPreset | null = null;
    if (cur.overlayAutoCycle) {
      // Draw a fresh non-repeating overlay effect after Drop instead of repeating the pre-drop effect!
      freshOv = pickOverlayEffectRef.current(cur);
      if (freshOv) {
        ovCycle.current.bars = 0;
        ovCycle.current.pauseBars = 0;
        rememberOverlayEffect(freshOv.id);
        ovGroupRef.current = freshOv.group;
        setOvGroup(freshOv.group);
      }
    } else if (cur.aiOverlayPresetSync && cur.mood !== saved.preDropMood) {
      moodSynced = applyMoodOverlaySyncToPresetRefs(cur.mood);
    }
    if (!freshOv && !moodSynced) {
      const restoredInfo = OVERLAY_EFFECT_BY_ID.get(saved.overlayEffect);
      if (restoredInfo) {
        ovGroupRef.current = restoredInfo.group;
        setOvGroup(restoredInfo.group);
      }
    }
    skipNextAutoSaveRef.current = true;
    update((st) => ({
      ...st,
      postFxMode: saved.postFxMode,
      bgBounce: st.aiBgBounce ? computeAiMoodBounce(st.mood, false) : st.bgBounce,
      overlay: freshOv
        ? {
            ...st.overlay,
            effect: freshOv.id,
            affectedByPostFX: freshOv.defaultPostFx,
            enabled: saved.overlayEnabled
          }
        : moodSynced
          ? {
              ...st.overlay,
              effect: moodSynced.effect,
              audioReactive: moodSynced.audioReactive,
              affectedByPostFX: moodSynced.affectedByPostFX,
              enabled: saved.overlayEnabled
            }
          : {
              ...st.overlay,
              effect: saved.overlayEffect,
              affectedByPostFX: saved.affectedByPostFX,
              enabled: saved.overlayEnabled
            }
    }));
  }, [applyMoodOverlaySyncToPresetRefs, rememberOverlayEffect, update]);
  restorePostDropFxRef.current = restorePostDropFx;

  const triggerTestDrop = useCallback(() => {
    const cur = stateRef.current;
    if (testDropTimerRef.current !== null) {
      window.clearTimeout(testDropTimerRef.current);
      testDropTimerRef.current = null;
    }
    if (!dropFxOverrideRef.current.active) {
      dropFxOverrideRef.current = {
        active: true,
        postFxMode: cur.postFxMode,
        overlayEffect: cur.overlay.effect,
        affectedByPostFX: cur.overlay.affectedByPostFX,
        overlayEnabled: cur.overlay.enabled,
        preDropMood: cur.mood
      };
    }

    const step = testDropCursorRef.current++;
    const autoDropModes: StageState['postFxMode'][] = ['drop_laser', 'drop_prism', 'drop_strobe', 'drop_warp'];
    const nextPostFx = resolveDropPostFx(cur.dropImpactStyle, autoDropModes[step % autoDropModes.length]);

    const dropOverlays = OVERLAY_EFFECTS.filter((x) => x.group === 'drop');
    const pickedOv =
      dropOverlays[step % Math.max(1, dropOverlays.length)] ??
      OVERLAY_EFFECT_BY_ID.get('shatter_drop');

    if (pickedOv) {
      ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
      ovCycle.current.bars = 0;
      rememberOverlayEffect(pickedOv.id);
      ovGroupRef.current = pickedOv.group;
      setOvGroup(pickedOv.group);
    }

    const hypeId: CrowdHypeId =
      cur.dropImpactStyle === 'prism'
        ? 'shockwave_drop'
        : cur.dropImpactStyle === 'laser'
          ? 'laser_fan_drop'
          : step % 2 === 0
            ? 'laser_fan_drop'
            : 'shockwave_drop';
    const hypeInfo = CROWD_HYPE_TRIGGERS.find((x) => x.id === hypeId);
    const hypeDur = hypeInfo?.durationMs || 3200;
    const nowTs = performance.now();
    const oldHypeTimer = timers.current.get(hypeId);
    if (oldHypeTimer) window.clearTimeout(oldHypeTimer);
    timers.current.set(
      hypeId,
      window.setTimeout(() => {
        timers.current.delete(hypeId);
        stopTrigger(hypeId);
      }, hypeDur)
    );

    testDropActiveRef.current = true;
    setTestDropActive(true);
    skipNextAutoSaveRef.current = true;
    update((st) => ({
      ...st,
      postFxMode: nextPostFx,
      activeTriggers: [...st.activeTriggers.filter((t) => t.id !== hypeId), { id: hypeId, startedAt: nowTs }],
      overlay: pickedOv
        ? { ...st.overlay, enabled: true, effect: pickedOv.id, affectedByPostFX: pickedOv.defaultPostFx }
        : { ...st.overlay, enabled: true }
    }));

    testDropTimerRef.current = window.setTimeout(() => {
      testDropTimerRef.current = null;
      testDropActiveRef.current = false;
      setTestDropActive(false);
      restorePostDropFxRef.current();
    }, 8000);
  }, [stopTrigger, update]);

  const applyAiDecision = useCallback((d: AiVjDecision) => {
    const cur = stateRef.current;
    const validMood: MoodId = MOOD_BY_ID.has(d.mood) ? d.mood : cur.mood;
    const targetMood: MoodId = cur.moodPinned ? cur.mood : validMood;

    const candidateShader = SHADER_BY_ID.get(d.shaderId);
    let targetShader = cur.shaderId;
    const recentShaders = cycle.current.history.slice(-16);
    const aiCandidateFresh =
      candidateShader &&
      (!cur.moodPinned || candidateShader.mood === targetMood) &&
      candidateShader.id !== cur.shaderId &&
      !recentShaders.includes(candidateShader.id);
    if (aiCandidateFresh) {
      targetShader = candidateShader.id;
    } else {
      targetShader =
        pickShaderForMood(targetMood, cur.shaderId, cur.adaptive.igpuMode) ??
        getShadersByMood(targetMood)[0]?.id ??
        cur.shaderId;
    }

    const targetPalette =
      d.paletteId === 'auto' || PALETTE_ID_SET.has(d.paletteId)
        ? d.paletteId
        : 'auto';

    const sec: SongSection = d.section ?? liveSectionRef.current;
    const isActiveDrop = sec === 'drop' && liveSectionRef.current === 'drop';

    let nextPostFx: StageState['postFxMode'] = cur.postFxMode;
    let nextOverlayPatch: Pick<OverlayPreset, 'effect' | 'affectedByPostFX' | 'audioReactive'> | undefined;
    let nextTransition: TransitionType = cycle.current.userTransition;
    let nextTriggers = cur.activeTriggers;

    if (isActiveDrop) {
      if (!dropFxOverrideRef.current.active) {
        dropFxOverrideRef.current = {
          active: true,
          postFxMode: cur.postFxMode,
          overlayEffect: cur.overlay.effect,
          affectedByPostFX: cur.overlay.affectedByPostFX,
          overlayEnabled: cur.overlay.enabled,
          preDropMood: cur.mood
        };
      }
      skipNextAutoSaveRef.current = true;

      if (cur.aiPostFx !== false) {
        const candidatePostFx = POST_FX_ID_SET.has(d.postFxMode)
          ? d.postFxMode
          : 'drop_warp';
        const autoDropFx =
          candidatePostFx === 'clean' || candidatePostFx === 'bloom' || candidatePostFx === 'anime_cel'
            ? 'drop_warp'
            : candidatePostFx;
        nextPostFx = resolveDropPostFx(cur.dropImpactStyle, autoDropFx);
      }

      const dropOvCandidate = OVERLAY_EFFECT_BY_ID.get(d.overlayEffect);
      const recentOvs = ovCycle.current.history.slice(-14);
      const dropPoolIds = OVERLAY_EFFECTS.filter((x) => x.group === 'drop').map((x) => x.id);
      const chosenDropId =
        dropOvCandidate && dropOvCandidate.id !== cur.overlay.effect && !recentOvs.includes(dropOvCandidate.id)
          ? dropOvCandidate.id
          : (drawFromBag(overlayBagsRef.current, 'drop:ai', dropPoolIds, cur.overlay.effect, recentOvs) ??
              dropOvCandidate?.id ??
              'stmpd_apex_impact');
      const chosenDropOv = OVERLAY_EFFECT_BY_ID.get(chosenDropId);
      if (chosenDropOv) {
        ovCycle.current.pauseBars = OVERLAY_MANUAL_PAUSE_BARS;
        ovCycle.current.bars = 0;
        rememberOverlayEffect(chosenDropOv.id);
        ovGroupRef.current = chosenDropOv.group;
        setOvGroup(chosenDropOv.group);
        nextOverlayPatch = {
          effect: chosenDropOv.id,
          affectedByPostFX: chosenDropOv.defaultPostFx,
          audioReactive: cur.overlay.audioReactive
        };
      }

      nextTransition = cur.aiTransition !== false ? 'hardcut' : cycle.current.userTransition;
      window.clearTimeout(cycle.current.restore);
      cycle.current.restore = window.setTimeout(() => {
        skipNextAutoSaveRef.current = true;
        update((st) => ({ ...st, transition: cycle.current.userTransition }));
      }, DROP_CUT_MS);

      if (cur.aiAutoHype !== false && cur.activeTriggers.length === 0) {
        const nowTs = performance.now();
        const isHardDrop =
          targetMood === 'action' || targetMood === 'dark' || targetMood === 'cyberpunk';
        const burstSpecs: Array<{ id: CrowdHypeId; durMs: number }> = isHardDrop
          ? [
              { id: 'laser_fan_drop', durMs: 3500 },
              { id: 'katana_slash', durMs: 900 }
            ]
          : [
              { id: 'shockwave_drop', durMs: 2800 },
              { id: 'sakura_burst', durMs: 4000 }
            ];
        nextTriggers = burstSpecs.map((spec) => ({ id: spec.id, startedAt: nowTs }));
        for (const spec of burstSpecs) {
          const oldTimer = timers.current.get(spec.id);
          if (oldTimer) window.clearTimeout(oldTimer);
          timers.current.set(
            spec.id,
            window.setTimeout(() => {
              timers.current.delete(spec.id);
              stopTrigger(spec.id);
            }, spec.durMs)
          );
        }
      }
    } else {
      window.clearTimeout(cycle.current.restore);
      nextTransition = cur.aiTransition !== false
        ? (cycle.current.bars % 16 === 0 ? 'mangawipe' : 'crossfade')
        : cycle.current.userTransition;
      if (targetMood !== cur.mood && !dropFxOverrideRef.current.active) {
        if (cur.overlayAutoCycle) {
          const freshOv = pickOverlayEffectRef.current(cur);
          if (freshOv) {
            ovCycle.current.bars = 0;
            rememberOverlayEffect(freshOv.id);
            ovGroupRef.current = freshOv.group;
            setOvGroup(freshOv.group);
            nextOverlayPatch = {
              effect: freshOv.id,
              audioReactive: cur.overlay.audioReactive,
              affectedByPostFX: freshOv.defaultPostFx
            };
          }
        } else if (cur.aiOverlayPresetSync) {
          const synced = applyMoodOverlaySyncToPresetRefs(targetMood);
          if (synced) {
            nextOverlayPatch = {
              effect: synced.effect,
              audioReactive: synced.audioReactive,
              affectedByPostFX: synced.affectedByPostFX
            };
          }
        }
      }
    }

    // Reset bar counter (never freeze autoCycle!) so the Shuffle Bag keeps advancing smoothly without repeats
    cycle.current.bars = 0;
    rememberShader(targetShader);
    cand.current = { mood: null, since: 0, last: performance.now() };
    setSuggested(null);

    aiBounceCandRef.current = { mood: null, since: 0, activeMood: targetMood };
    update((st) => ({
      ...st,
      mood: targetMood,
      shaderId: targetShader,
      paletteId: targetPalette,
      postFxMode: nextPostFx,
      transition: nextTransition,
      bgBounce: st.aiBgBounce ? computeAiMoodBounce(targetMood, isActiveDrop) : st.bgBounce,
      activeTriggers: nextTriggers,
      overlay: nextOverlayPatch
        ? { ...st.overlay, ...nextOverlayPatch }
        : st.overlay
    }));

    if (d.section && d.section !== liveSectionUiRef.current) {
      liveSectionRef.current = d.section;
      liveSectionUiRef.current = d.section;
      setLiveSection(d.section);
    }
    if (d.arc && d.arc !== liveArcRef.current) {
      liveArcRef.current = d.arc;
      setLiveArc(d.arc);
    }
    setAiDecision(d);
    void getAiStatus().then(setAiStatus).catch(() => undefined);
  }, [applyMoodOverlaySyncToPresetRefs, stopTrigger, update]);
  applyAiDecisionRef.current = applyAiDecision;

  const triggerAiScene = useCallback(() => {
    const ac = aiAutoRef.current;
    if (ac.inFlight) return;
    ac.inFlight = true;
    ac.lastTriggerMs = performance.now();
    const mySeq = ++ac.reqSeq;
    setAiBusy(true);
    requestAiScene(dspRef.current, stateRef.current.shaderId, stateRef.current.dropImpactStyle)
      .then((decision) => {
        if (aiAutoRef.current.reqSeq !== mySeq) return;
        applyAiDecision(decision);
      })
      .catch((err) => {
        setAiDecision((prev) => ({
          mood: stateRef.current.mood,
          shaderId: stateRef.current.shaderId,
          paletteId: stateRef.current.paletteId,
          postFxMode: stateRef.current.postFxMode,
          overlayEffect: stateRef.current.overlay.effect,
          intensity: stateRef.current.intensity,
          bgBounce: stateRef.current.bgBounce,
          arc: liveArcRef.current,
          generator: prev?.generator ?? 'ai-fallback',
          latencyMs: 0,
          reasonVi: `AI unavailable: ${String(err?.message ?? err)}`
        }));
      })
      .finally(() => {
        aiAutoRef.current.inFlight = false;
        setAiBusy(false);
      });
  }, [applyAiDecision]);
  triggerAiSceneRef.current = triggerAiScene;

  const updateAiConfig = useCallback((patch: Partial<AiEngineConfig>) => {
    const next: AiEngineConfig = { ...aiConfigRef.current, ...patch };
    aiConfigRef.current = next;
    setAiConfigState(next);
    engineRef.current?.setGenreProfile(next.profile);
    setAiConfig(next)
      .then((st) => {
        setAiStatus(st);
        if (st.config) {
          aiConfigRef.current = st.config;
          setAiConfigState(st.config);
          engineRef.current?.setGenreProfile(st.config.profile);
        }
      })
      .catch(() => undefined);
  }, []);

  const onWakeOllama = useCallback(() => {
    if (aiWaking) return;
    setAiWaking(true);
    wakeLocalOllama()
      .then((st) => {
        setAiStatus(st);
        if (st.config) {
          aiConfigRef.current = st.config;
          setAiConfigState(st.config);
        }
      })
      .catch((err) => {
        setAiDecision((prev) => prev ?? {
          mood: stateRef.current.mood,
          shaderId: stateRef.current.shaderId,
          paletteId: stateRef.current.paletteId,
          postFxMode: stateRef.current.postFxMode,
          overlayEffect: stateRef.current.overlay.effect,
          intensity: stateRef.current.intensity,
          bgBounce: stateRef.current.bgBounce,
          arc: liveArcRef.current,
          generator: 'ollama-wake',
          latencyMs: 0,
          reasonVi: `Ollama start failed: ${String(err?.message ?? err)}`
        });
      })
      .finally(() => setAiWaking(false));
  }, [aiWaking]);

  useEffect(() => {
    let alive = true;
    const syncInitialAi = bootProfileRef.current?.aiConfig
      ? setAiConfig(aiConfigRef.current)
      : getAiStatus();
    syncInitialAi
      .then((st) => {
        if (!alive) return;
        setAiStatus(st);
        if (st.config) {
          aiConfigRef.current = st.config;
          setAiConfigState(st.config);
          engineRef.current?.setGenreProfile(st.config.profile);
        }
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  /* ---------- Profile Persistence ---------- */
  const buildCurrentProfileSnapshot = useCallback((): KaguraUserProfile => {
    const cur = stateRef.current;
    const ovOverride = dropFxOverrideRef.current;
    const committedBrand = savedOverlayBrandRef.current;
    const baseOverlay: OverlayPreset = ovOverride.active
      ? {
          ...cur.overlay,
          effect: ovOverride.overlayEffect,
          affectedByPostFX: ovOverride.affectedByPostFX,
          enabled: ovOverride.overlayEnabled
        }
      : cur.overlay;
    const persistedStageOverlay: OverlayPreset = {
      ...baseOverlay,
      ...committedBrand
    };
    const cleanStage: StageState = {
      ...cur,
      postFxMode: ovOverride.active ? ovOverride.postFxMode : cur.postFxMode,
      blackout: false,
      blackoutFade: false,
      activeTriggers: [],
      transition: cycle.current.userTransition,
      overlay: persistedStageOverlay,
      motion: { ...cur.motion },
      cssEngineMode: cur.cssEngineMode ?? 'auto',
      adaptive: {
        ...cur.adaptive,
        suggestion: undefined
      }
    };
    const nowTs = Date.now();
    profileUpdatedAtRef.current = nowTs;
    return {
      version: 1,
      updatedAt: nowTs,
      stage: cleanStage,
      overlayPresets: presetsRef.current.map((p, idx) => ({
        ...(ovOverride.active && idx === presetIdx.current
          ? { ...p, effect: ovOverride.overlayEffect, affectedByPostFX: ovOverride.affectedByPostFX }
          : p),
        displayMode: committedBrand.displayMode,
        textScale: committedBrand.textScale,
        logoDataUrl: committedBrand.logoDataUrl,
        logoScale: committedBrand.logoScale,
        text: p.id.startsWith('ov_custom_') ? p.text : committedBrand.text,
        subtext: p.id.startsWith('ov_custom_') ? p.subtext : committedBrand.subtext
      })),
      overlayPresetIndex: presetIdx.current,
      scenePresets: scenePresetsRef.current.map((p) => ({
        ...p,
        overlay: { ...p.overlay },
        motion: { ...p.motion }
      })),
      activeScenePresetId: activeScenePresetIdRef.current,
      savedOverlayBrand: { ...committedBrand },
      aiConfig: { ...aiConfigRef.current },
      uiLang,
      audioPrefs: {
        mode: audioModeRef.current === 'mixset' ? 'demo' : audioModeRef.current,
        deviceId,
        loopbackDeviceId,
        demoAudible: demoAudibleRef.current
      }
    };
  }, [deviceId, loopbackDeviceId, uiLang]);
  buildCurrentProfileSnapshotRef.current = buildCurrentProfileSnapshot;

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    loadDiskUserProfile()
      .then((diskProf) => {
        if (!alive || !diskProf) return;
        if (profileUpdatedAtRef.current > 0 && diskProf.updatedAt <= profileUpdatedAtRef.current) {
          return;
        }
        profileUpdatedAtRef.current = diskProf.updatedAt;
        writeLocalUserProfile(diskProf);
        const sanitizedStage = sanitizeStageForRestore(diskProf.stage, initialShader);
        const diskBrand = extractOverlayBrand(diskProf.savedOverlayBrand ?? sanitizedStage.overlay);
        savedOverlayBrandRef.current = diskBrand;
        setSavedOverlayBrand(diskBrand);
        setBrandSavedNotice(false);
        const restoredStage: StageState = {
          ...sanitizedStage,
          overlay: {
            ...sanitizedStage.overlay,
            ...diskBrand
          }
        };
        cycle.current.userTransition = restoredStage.transition;
        if (diskProf.uiLang === 'en' || diskProf.uiLang === 'vi') {
          setUiLang(diskProf.uiLang);
        }
        if (Array.isArray(diskProf.overlayPresets) && diskProf.overlayPresets.length > 0) {
          const ovCopy = diskProf.overlayPresets.map((p) => ({ ...p }));
          presetsRef.current = ovCopy;
          setPresets(ovCopy);
          const idx = Math.max(0, Math.min(ovCopy.length - 1, diskProf.overlayPresetIndex ?? 0));
          presetIdx.current = idx;
          setPresetIndex(idx);
        }
        if (Array.isArray(diskProf.scenePresets) && diskProf.scenePresets.length > 0) {
          const scCopy = diskProf.scenePresets.map((p) => ({
            ...p,
            overlay: { ...p.overlay },
            motion: { ...(p.motion ?? DEFAULT_STAGE_STATE.motion) }
          }));
          scenePresetsRef.current = scCopy;
          setScenePresets(scCopy);
        }
        setActiveScenePresetId(diskProf.activeScenePresetId ?? null);
        activeScenePresetIdRef.current = diskProf.activeScenePresetId ?? null;
        if (diskProf.aiConfig) {
          aiConfigRef.current = { ...DEFAULT_AI_CONFIG, ...diskProf.aiConfig };
          setAiConfigState(aiConfigRef.current);
          engineRef.current?.setGenreProfile(aiConfigRef.current.profile);
          void setAiConfig(aiConfigRef.current).then(setAiStatus).catch(() => undefined);
        }
        const grp = OVERLAY_EFFECT_BY_ID.get(restoredStage.overlay.effect)?.group;
        if (grp) {
          ovGroupRef.current = grp;
          setOvGroup(grp);
        }
        update(() => restoredStage);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [initialShader, update]);

  useEffect(() => {
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const snap = buildCurrentProfileSnapshot();
      void saveDiskUserProfile(snap).finally(() => setSaveState('saved'));
    }, 240);
    return () => window.clearTimeout(timer);
  }, [
    stage.mood,
    stage.moodPinned,
    stage.autoCycle,
    stage.paletteId,
    stage.hueShift,
    stage.postFxMode,
    stage.shaderId,
    stage.transition,
    stage.intensity,
    stage.audioSensitivity,
    stage.textSensitivity,
    stage.bgBounce,
    stage.aiBgBounce,
    stage.dropImpactStyle,
    stage.safeStrobe,
    stage.overlay,
    stage.aiOverlayPresetSync,
    stage.overlayAutoCycle,
    stage.overlayCycleScope,
    stage.overlayCycleBars,
    stage.motion,
    stage.cssEngineMode,
    stage.adaptive.mode,
    stage.adaptive.igpuMode,
    stage.adaptive.renderScale,
    stage.adaptive.targetFps,
    stage.adaptive.postFxEnabled,
    stage.shoutoutText,
    presets,
    presetIndex,
    scenePresets,
    activeScenePresetId,
    aiConfig,
    uiLang,
    audioMode,
    deviceId,
    loopbackDeviceId,
    demoAudible,
    buildCurrentProfileSnapshot
  ]);

  useEffect(() => {
    const flushOnUnload = () => {
      const snap = buildCurrentProfileSnapshot();
      void saveDiskUserProfile(snap);
    };
    window.addEventListener('beforeunload', flushOnUnload);
    return () => window.removeEventListener('beforeunload', flushOnUnload);
  }, [buildCurrentProfileSnapshot]);

  useEffect(() => {
    if (!isTauri() || aiConfig.backend !== 'ollama_local') return;
    const timer = window.setInterval(() => {
      void getAiStatus().then(setAiStatus).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [aiConfig.backend]);

  /* ---------- Global Hotkeys + Alt+1..5 Tab Switching ---------- */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'F11' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          if (isTauri()) {
            void syncStageState(stateRef.current).catch(() => undefined);
            void toggleStageFullscreenWindow()
              .then((fs) => {
                setStageOpen(true);
                if (typeof fs === 'boolean') setStageFullscreen(fs);
              })
              .catch(() => undefined);
          } else {
            bcRef.current?.postMessage({ type: 'toggle-fullscreen' });
          }
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key >= '1' && e.key <= '5') {
        e.preventDefault();
        const target = CONTROL_TABS[Number(e.key) - 1];
        if (target) setActiveTab(target);
        return;
      }
      if (e.key === 'Escape' && aboutOpenRef.current) {
        e.preventDefault();
        setAboutOpen(false);
        return;
      }
      if (e.key === 'Escape' && isTyping(e.target)) {
        (e.target as HTMLElement)?.blur?.();
        return;
      }
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        timers.current.forEach((tm) => window.clearTimeout(tm));
        timers.current.clear();
        if (stateRef.current.activeTriggers.length) update((st) => ({ ...st, activeTriggers: [] }));
        return;
      }
      if (e.key === '\\') { e.preventDefault(); if (!e.repeat) cycleOverlayEffect(); return; }
      const k = e.key.toLowerCase();
      if (k === 't') { if (!e.repeat) editOverlay({ audioReactive: !stateRef.current.overlay.audioReactive }); return; }
      if (k === 'p') { if (!e.repeat) stepPalette(e.shiftKey ? -1 : 1); return; }
      if (k === 'x') { if (!e.repeat) cyclePostFx(); return; }
      if (k === 'b') { e.preventDefault(); if (!e.repeat) toggleBlackout(e.shiftKey); return; }
      if (e.repeat) { if (k === ' ') e.preventDefault(); return; }
      if (k === ' ') { e.preventDefault(); editOverlay({ enabled: !stateRef.current.overlay.enabled }); return; }
      if (k === '[') { applyPreset(presetIdx.current - 1); return; }
      if (k === ']') { applyPreset(presetIdx.current + 1); return; }
      const m = MOODS.find((x) => x.key === k);
      if (m) { setMood(m.id); return; }
      const t = CROWD_HYPE_TRIGGERS.find((x) => x.key === k);
      if (t) trig(t, 'down');
    };
    const up = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const t = CROWD_HYPE_TRIGGERS.find((x) => x.key === e.key.toLowerCase());
      if (t) trig(t, 'up');
    };
    const blur = () => {
      CROWD_HYPE_TRIGGERS.filter((x) => x.kind === 'hold').forEach((x) => stopTrigger(x.id));
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [toggleBlackout, editOverlay, applyPreset, setMood, trig, stopTrigger, stepPalette, cyclePostFx, cycleOverlayEffect, update]);

  useEffect(() => () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    if (testDropTimerRef.current !== null) {
      window.clearTimeout(testDropTimerRef.current);
      testDropTimerRef.current = null;
    }
    if (brandSavedTimerRef.current !== null) {
      window.clearTimeout(brandSavedTimerRef.current);
      brandSavedTimerRef.current = null;
    }
    testDropActiveRef.current = false;
  }, []);

  /* ---------- Stage Window ---------- */
  const openCenteredStagePopup = (url: string): Window | null => {
    const w = 1280;
    const h = 720;
    const availW = window.screen?.availWidth || window.innerWidth || w;
    const availH = window.screen?.availHeight || window.innerHeight || h;
    const left = Math.max(0, Math.round((availW - w) / 2));
    const top = Math.max(0, Math.round((availH - h) / 2));
    return window.open(url, 'kagura-stage', `popup,width=${w},height=${h},left=${left},top=${top}`);
  };

  const openStage = () => {
    if (isTauri()) {
      void syncStageState(stateRef.current).catch(() => undefined);
      (openStageWindow as (fullscreen?: boolean) => Promise<boolean>)(false)
        .then(() => {
          setStageOpen(true);
          void syncStageState(stateRef.current).catch(() => undefined);
        })
        .catch((err) => setAudioMsg(String(err?.message ?? err)));
      return;
    }
    if (stagePopupRef.current && !stagePopupRef.current.closed) {
      stagePopupRef.current.focus();
      setStageOpen(true);
      bcRef.current?.postMessage({ type: 'state', state: stateRef.current } satisfies StageMessage);
      return;
    }
    const opened = openCenteredStagePopup('stage.html');
    stagePopupRef.current = opened;
    if (opened) {
      setStageOpen(true);
      setStageFullscreen(false);
      window.setTimeout(() => {
        bcRef.current?.postMessage({ type: 'state', state: stateRef.current } satisfies StageMessage);
      }, 120);
    }
  };

  const fullscreenStage = () => {
    if (isTauri()) {
      void syncStageState(stateRef.current).catch(() => undefined);
      if (stageOpen) {
        toggleStageFullscreenWindow()
          .then((fs) => {
            if (typeof fs === 'boolean') setStageFullscreen(fs);
          })
          .catch(() => {
            (openStageWindow as (fullscreen?: boolean) => Promise<boolean>)(true)
              .then(() => {
                setStageOpen(true);
                setStageFullscreen(true);
                void syncStageState(stateRef.current).catch(() => undefined);
              })
              .catch((err) => setAudioMsg(String(err?.message ?? err)));
          });
      } else {
        (openStageWindow as (fullscreen?: boolean) => Promise<boolean>)(true)
          .then(() => {
            setStageOpen(true);
            setStageFullscreen(true);
            void syncStageState(stateRef.current).catch(() => undefined);
          })
          .catch((err) => setAudioMsg(String(err?.message ?? err)));
      }
      return;
    }
    const pop = stagePopupRef.current;
    if (!pop || pop.closed) {
      const opened = openCenteredStagePopup('stage.html?autofs=1');
      stagePopupRef.current = opened;
      if (opened) {
        setStageOpen(true);
        setStageFullscreen(true);
        opened.focus();
        try {
          void opened.document?.documentElement?.requestFullscreen?.()?.catch?.(() => undefined);
        } catch {
          /* stage.html?autofs=1 also handles fullscreen inside popup */
        }
        window.setTimeout(() => {
          bcRef.current?.postMessage({ type: 'state', state: stateRef.current } satisfies StageMessage);
        }, 120);
      } else {
        setAudioMsg(UI_LABELS[uiLangRef.current].header.fullscreenPopupHint);
      }
    } else {
      pop.focus();
      setStageFullscreen((prev) => !prev);
      bcRef.current?.postMessage({ type: 'toggle-fullscreen' } satisfies StageMessage);
    }
  };

  const onTapTempo = () => {
    if (isTauri() && audioModeRef.current !== 'mixset') {
      void tapRustTempo().catch(() => undefined);
    } else {
      engineRef.current?.tapTempo();
    }
  };

  const onToggleDemoAudible = () => {
    const v = !demoAudibleRef.current;
    demoAudibleRef.current = v;
    setDemoAudibleS(v);
    if (isTauri()) void setRustDemoAudible(v).catch(() => undefined);
    engineRef.current?.setDemoAudible(v);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx = currentIdx;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % CONTROL_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + CONTROL_TABS.length) % CONTROL_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CONTROL_TABS.length - 1;
    else return;
    e.preventDefault();
    const nextTab = CONTROL_TABS[nextIdx];
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  /* ---------- Render State ---------- */
  const L = UI_LABELS[uiLang];
  const s = stage;
  const ov = s.overlay;
  const a = s.adaptive;
  const mood = MOOD_BY_ID.get(s.mood)!;
  const fpsClass = fps >= a.targetFps - 5 ? 'good' : fps >= a.targetFps / 2 ? 'warn' : 'bad';
  const shaders = useMemo(() => {
    const list = getShadersByMood(s.mood);
    return list.length ? list : STARTER_SHADERS;
  }, [s.mood]);
  const ovInfo = OVERLAY_EFFECT_BY_ID.get(ov.effect);
  const groupEffects = OVERLAY_EFFECTS_BY_GROUP.get(ovGroup) ?? OVERLAY_EFFECTS;
  const displayMode: OverlayDisplayMode = ov.displayMode ?? 'text';
  const textScaleVal = ov.textScale ?? 1;
  const logoScaleVal = ov.logoScale ?? 1;
  const bgBouncePct = Math.round(s.bgBounce * 100);
  const brandDirty = !isOverlayBrandEqual(extractOverlayBrand(ov), savedOverlayBrand);
  const activeScenePreset = scenePresets.find((x) => x.id === activeScenePresetId) ?? null;
  const isCustomSceneActive = Boolean(activeScenePreset && !activeScenePreset.builtIn);

  const tauriRuntime = isTauri();
  const ollamaModels = useMemo(
    () =>
      Array.from(
        new Set([
          ...aiStatus.availableModels,
          ...(aiConfig.ollamaModel ? [aiConfig.ollamaModel] : [])
        ])
      ),
    [aiStatus.availableModels, aiConfig.ollamaModel]
  );
  const showOllamaControls = aiConfig.backend === 'ollama_local' || aiStatus.availableModels.length > 0;
  const aiGenLabel = aiDecision?.generator ?? aiStatus.activeModel ?? 'embedded-neural-v1';
  const aiLatencyVal = aiDecision ? aiDecision.latencyMs : aiStatus.lastLatencyMs;
  const aiLatencyText = `${aiLatencyVal >= 10 ? Math.round(aiLatencyVal) : aiLatencyVal.toFixed(2)} ms`;
  const aiReasonText =
    aiDecision?.reasonVi ??
    (aiConfig.backend === 'ollama_local'
      ? L.aiMotion.defaultReasonOllama
      : aiConfig.backend === 'acoustic_fast'
        ? L.aiMotion.defaultReasonAcoustic
        : L.aiMotion.defaultReasonEmbedded);

  const engineLabel = tauriRuntime ? L.header.wasapi : L.header.web;
  const saveLabel = saveState === 'saving' ? L.header.saving : L.header.saved;
  const renderHypePad = (t: CrowdHypeInfo) => {
    const act = s.activeTriggers.find((x) => x.id === t.id);
    const label = L.hype.pads[t.id];
    const kindText = L.hype.kinds[t.kind];
    return (
      <button
        key={t.id}
        type="button"
        data-hype-id={t.id}
        className={`pad press${act ? ' on' : ''}`}
        aria-pressed={!!act}
        aria-label={`${label} (${t.key.toUpperCase()})`}
        title={`${label} (${t.key.toUpperCase()} · ${kindText})`}
        onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); trig(t, 'down'); } }}
        onPointerUp={() => trig(t, 'up')}
        onPointerCancel={() => trig(t, 'up')}
        onClick={(e) => { if (e.detail === 0) { trig(t, 'down'); trig(t, 'up'); } }}
      >
        <span className="pad-top">
          <span className="pad-title">{label}</span>
          <kbd>{t.key.toUpperCase()}</kbd>
        </span>
        <span className="pad-kind">{L.hype.kinds[t.kind]}</span>
        {act && (t.kind === 'oneshot'
          ? <span key={act.startedAt} className="fill" style={{ ['--dur' as string]: `${t.durationMs}ms` }} />
          : <span className="fill solid" />)}
      </button>
    );
  };

  return (
    <>
      <div className="sky" aria-hidden="true" />
      <div className="deck">
        <header className="glass bar" role="banner">
          <div className="header-left">
            <div className="logo">
              <svg className="brand-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6c6-1.5 12-1.5 18 0" />
                <path d="M5 10h14" />
                <path d="M7.5 6.5v13.5" />
                <path d="M16.5 6.5v13.5" />
                <path d="M12 6v4" />
              </svg>
              <h1>Kagura VJ</h1>
            </div>
            <button
              type="button"
              className={`status-chip press${tauriRuntime ? ' rust' : ''}`}
              aria-label="Auto-save status"
              title={L.header.audioJumpHint}
              {...press(() => setActiveTab('system'))}
            >
              <span className="status-dot" aria-hidden="true" />
              <span>{`${engineLabel} · ${L.system.audioSources[audioMode]} · ${saveLabel}`}</span>
            </button>
            <button
              type="button"
              className="meter press"
              aria-label="Tap BPM"
              title={L.header.tapHint}
              {...press(onTapTempo)}
            >
              <span className="small">{L.header.bpm}</span>
              <b>{bpm || 128}</b>
              <span className="tap-tag">{L.header.tap}</span>
            </button>
            <LevelMeter dspRef={dspRef} />
          </div>

          <nav className="seg header-tabs" role="tablist" aria-label="Control sections">
            {CONTROL_TABS.map((tabId, idx) => (
              <button
                key={tabId}
                ref={(el) => { tabRefs.current[tabId] = el; }}
                type="button"
                role="tab"
                id={`tab-${tabId}`}
                aria-selected={activeTab === tabId}
                aria-controls={`tabpanel-${tabId}`}
                tabIndex={activeTab === tabId ? 0 : -1}
                className="press"
                title={`Alt+${idx + 1}`}
                onPointerDown={(e) => {
                  if (e.button === 0) setActiveTab(tabId);
                }}
                onClick={(e) => {
                  if (e.detail === 0) setActiveTab(tabId);
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {L.tabs[tabId]}
              </button>
            ))}
          </nav>

          <div className="header-right">
            <button type="button" className="pill press" aria-pressed={stageOpen} {...press(openStage)}>
              {stageOpen ? L.header.stageLive : L.header.openStage}
            </button>
            <button type="button" className="pill press" aria-pressed={stageFullscreen} {...press(fullscreenStage)}>
              {stageFullscreen ? L.header.fullscreenOn : L.header.fullscreen}
            </button>
            <button
              type="button"
              className="blackout press"
              aria-pressed={s.blackout}
              aria-label="Master Blackout"
              title={L.header.blackoutHint}
              onPointerDown={(e) => {
                if (e.button === 0) toggleBlackout(e.shiftKey);
              }}
              onClick={(e) => {
                if (e.detail === 0) toggleBlackout(e.shiftKey);
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                <line x1="12" y1="2" x2="12" y2="12" />
              </svg>
              <span>{s.blackout ? L.header.restoreStage : L.header.blackout}</span>
              <kbd>B</kbd>
            </button>
          </div>
        </header>

        <main className="main">
          <section className="col left-dock" aria-label="Preview">
            <div className="glass preview">
              <div className="frame">
                <canvas ref={canvasRef} aria-label="Stage preview monitor" />
                <div className="kagura-cve-root" ref={previewCveRef} aria-hidden="true" />
                <span className="badge">
                  {uiLang === 'vi' ? mood.vi : mood.en}
                  {s.moodPinned && (
                    <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 17v5" />
                      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1z" />
                    </svg>
                  )}
                </span>
                <span className={`badge r ${fpsClass}`}>{fps} FPS</span>
                <div className={`blk${s.blackout ? ' on' : ''}`}>{L.left.blackoutActive}</div>
              </div>
              <div className="preview-foot">
                <div className="preview-quick-row">
                  <button
                    type="button"
                    className="pill press mini"
                    aria-pressed={ov.enabled}
                    aria-label="Quick toggle overlay"
                    title="Space"
                    {...press(() => editOverlay({ enabled: !stateRef.current.overlay.enabled }))}
                  >
                    <span>{L.left.quickOverlay}</span>
                    <kbd>Space</kbd>
                  </button>
                  <button
                    type="button"
                    className="pill press mini"
                    aria-pressed={aiConfig.autoCoPilot}
                    aria-label="Quick toggle AI co-pilot"
                    {...press(() => updateAiConfig({ autoCoPilot: !aiConfigRef.current.autoCoPilot }))}
                  >
                    <span>{L.left.quickAi}</span>
                  </button>
                </div>
                <span className="hint" title={L.left.shortcutHint}>{L.left.shortcutHint}</span>
              </div>
            </div>

            <div className="glass panel compact-panel">
              <div className="head">
                <span className="small">
                  {L.left.moodTitle}
                  <span className="head-meta">
                    {s.moodPinned
                      ? ` (${L.left.moodPinned})`
                      : suggested
                        ? ` (${L.left.moodSuggestPrefix}: ${uiLang === 'vi' ? MOOD_BY_ID.get(suggested)?.vi : MOOD_BY_ID.get(suggested)?.en})`
                        : ''}
                  </span>
                </span>
                <span className="row">
                  <button
                    type="button"
                    className="pill press mini"
                    aria-pressed={s.moodPinned}
                    {...press(() => update((st) => ({ ...st, moodPinned: !st.moodPinned })))}
                  >
                    {L.left.pinMood}
                  </button>
                  <button
                    type="button"
                    className="pill press mini drop-pill"
                    aria-label="Test drop"
                    aria-pressed={testDropActive}
                    {...press(triggerTestDrop)}
                  >
                    {testDropActive ? L.left.testingDrop : L.left.testDrop}
                  </button>
                </span>
              </div>
              <div className="moods">
                {MOODS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="pill press"
                    aria-pressed={s.mood === m.id}
                    title={`${uiLang === 'vi' ? m.vi : m.en} (${m.key})`}
                    {...press(() => setMood(m.id))}
                  >
                    <span className="mood-label">
                      <span
                        className="mdot"
                        style={{ ['--c' as string]: MOOD_DOT_COLOR_BY_ID.get(m.id) ?? '#7cc4ff' }}
                      />
                      <span>{uiLang === 'vi' ? m.vi : m.en.split('/')[0].trim()}</span>
                    </span>
                    <kbd>{m.key}</kbd>
                  </button>
                ))}
              </div>
            </div>

            <div className="glass panel preset-studio">
              <div className="head">
                <span className="small">{L.left.presetsTitle}</span>
                <span className="row">
                  {isCustomSceneActive && (
                    <>
                      <button
                        type="button"
                        className="pill press mini"
                        aria-label="Update selected preset"
                        {...press(updateSelectedScenePreset)}
                      >
                        {L.left.updatePreset}
                      </button>
                      <button
                        type="button"
                        className="pill press mini danger-pill"
                        aria-label="Delete selected preset"
                        {...press(deleteSelectedScenePreset)}
                      >
                        {L.left.deletePreset}
                      </button>
                    </>
                  )}
                  <span className="hint tnum">{scenePresets.length} {L.left.presetsCountSuffix}</span>
                </span>
              </div>

              <div className="preset-bank" role="radiogroup" aria-label="User scene presets">
                {scenePresets.map((sp) => {
                  const selected = activeScenePresetId === sp.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className="pill press preset-chip"
                      title={`${sp.name} (${Math.round(sp.bgBounce * 100)}%)`}
                      {...press(() => applyScenePreset(sp))}
                    >
                      <span className="preset-name">
                        <span
                          className="mdot"
                          style={{ ['--c' as string]: MOOD_DOT_COLOR_BY_ID.get(sp.mood) ?? '#7cc4ff' }}
                        />
                        <span>{sp.name}</span>
                      </span>
                      <span className="preset-tag tnum">{Math.round(sp.bgBounce * 100)}%</span>
                    </button>
                  );
                })}
              </div>

              <div className="preset-creator">
                <input
                  className="field preset-input"
                  aria-label="New preset name"
                  placeholder={L.left.presetPlaceholder}
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      createScenePresetFromCurrent();
                    }
                  }}
                />
                <button
                  type="button"
                  className="pill press mini"
                  aria-label="Save user preset"
                  {...press(createScenePresetFromCurrent)}
                >
                  {L.left.savePreset}
                </button>
                <button
                  type="button"
                  className="pill press mini ai-suggest"
                  aria-label="Auto generate preset"
                  {...press(autoGenerateScenePreset)}
                >
                  {L.left.autoMix}
                </button>
              </div>
            </div>
          </section>

          <section
            className="col right-workspace"
            role="tabpanel"
            id={`tabpanel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
          >
            {activeTab === 'scenes' && (
              <>
                <div className="glass panel">
                  <div className="head">
                    <span className="small">
                      {L.scenes.shadersTitle} ({shaders.length} {L.scenes.shadersUnit})
                    </span>
                    <span className="row">
                      <span className="hint" role="status">
                        {s.autoCycle
                          ? (cycleInfo ? `${L.scenes.autoCyclePaused} (${cycleInfo}b)` : L.scenes.autoCycleEvery)
                          : L.scenes.autoCycleOff}
                      </span>
                      <span className="ovsw">
                        <span className="hint">{L.scenes.autoCycle}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.autoCycle}
                          aria-label="Auto-Cycle"
                          {...press(() => { cycle.current.pauseBars = 0; update((st) => ({ ...st, autoCycle: !st.autoCycle })); })}
                        />
                      </span>
                    </span>
                  </div>
                  <div className="shaders">
                    {shaders.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        className="shader press"
                        aria-pressed={s.shaderId === sh.id}
                        title={sh.jpName}
                        {...press(() => pickShaderManual(sh.id))}
                      >
                        <span className="shader-name">{sh.name}</span>
                        <span className={`cost ${sh.gpuCost}`}>{sh.gpuCost}</span>
                      </button>
                    ))}
                  </div>

                  <div className="row2 top-gap">
                    <div>
                      <div className="head">
                        <span className="small">{L.scenes.transitionTitle}</span>
                      </div>
                      <div className="seg" role="radiogroup" aria-label="Transition">
                        {TRANSITIONS.map((t) => (
                          <button
                            key={t}
                            type="button"
                            role="radio"
                            aria-checked={!s.aiTransition && cycle.current.userTransition === t}
                            className="press"
                            {...press(() => {
                              setTransition(t);
                              update((st) => ({ ...st, aiTransition: false }));
                            })}
                          >
                            {L.scenes.transitions[t]}
                          </button>
                        ))}
                        <button
                          type="button"
                          role="radio"
                          aria-checked={Boolean(s.aiTransition)}
                          aria-label="AI auto transition"
                          className="press"
                          {...press(() => update((st) => ({ ...st, aiTransition: !st.aiTransition })))}
                        >
                          AI
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="head">
                        <span className="small">{L.scenes.beatLevelTitle}</span>
                        <span className="hint tnum">
                          {s.aiBgBounce ? `${L.scenes.beatAi} (${bgBouncePct}%)` : `${L.scenes.beatManual} (${bgBouncePct}%)`}
                        </span>
                      </div>
                      <div className="seg" role="radiogroup" aria-label="Background beat level">
                        {BG_BEAT_LEVELS.map((lvl) => {
                          const active =
                            !s.aiBgBounce &&
                            (lvl.value === 0
                              ? s.bgBounce <= 0.05
                              : lvl.value === 0.35
                                ? s.bgBounce > 0.05 && s.bgBounce <= 0.55
                                : lvl.value === 0.75
                                  ? s.bgBounce > 0.55 && s.bgBounce <= 1.05
                                  : s.bgBounce > 1.05);
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className="press"
                              {...press(() => setBgBounce(lvl.value))}
                            >
                              {L.scenes.beatLevels[lvl.id]}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          role="radio"
                          aria-checked={Boolean(s.aiBgBounce)}
                          aria-label="AI mood background bounce"
                          className="press"
                          {...press(() => setAiBgBounceMode(!stateRef.current.aiBgBounce))}
                        >
                          {L.scenes.beatLevels.ai}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="glass panel">
                  <div className="head">
                    <span className="small">{L.scenes.paletteTitle} <kbd>P</kbd></span>
                    <button
                      type="button"
                      className="pill press mini"
                      aria-label="Random palette"
                      {...press(randomPalette)}
                    >
                      {L.scenes.randomPalette}
                    </button>
                  </div>
                  <div className="swatches" role="radiogroup" aria-label="Color palette">
                    <button
                      type="button"
                      role="radio"
                      aria-label="Auto palette"
                      aria-checked={s.paletteId === 'auto'}
                      aria-pressed={s.paletteId === 'auto'}
                      className="swatch press auto"
                      {...press(() => setPalette('auto'))}
                    >
                      <span className="chip" style={{ background: MOOD_GRADIENT_BY_ID.get(mood.id) }} />
                      <span className="sn">{L.scenes.autoPalette}</span>
                    </button>
                    {COLOR_PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-label={p.en}
                        aria-checked={s.paletteId === p.id}
                        aria-pressed={s.paletteId === p.id}
                        className="swatch press"
                        title={`${p.en} / ${p.vi}`}
                        {...press(() => setPalette(p.id))}
                      >
                        <span className="chip" style={{ background: PALETTE_GRADIENT_BY_ID.get(p.id) }} />
                        <span className="sn">{uiLang === 'vi' ? p.vi : p.en}</span>
                      </button>
                    ))}
                  </div>

                  <div className="head top-gap">
                    <span className="small">{L.scenes.postFxTitle} <kbd>X</kbd></span>
                    <span className="ovsw">
                      <span className="hint">{L.scenes.aiAutoLabel}</span>
                      <button
                        type="button"
                        className="toggle press"
                        role="switch"
                        aria-checked={s.aiPostFx !== false}
                        aria-label="AI auto Post-FX"
                        {...press(() => update((st) => ({ ...st, aiPostFx: st.aiPostFx === false })))}
                      />
                    </span>
                  </div>
                  <div className="seg postfx-seg" role="radiogroup" aria-label="Post-FX mode">
                    {POST_FX_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={s.postFxMode === m.id}
                        className="press"
                        {...press(() => setPostFx(m.id))}
                      >
                        {L.scenes.postFx[m.id]}
                      </button>
                    ))}
                  </div>

                  <div className="fxgrid-2col top-gap" role="group" aria-label="Background reactivity controls">
                    <ProSlider
                      label={L.sliders.hueShift}
                      value={s.hueShift}
                      defaultValue={0}
                      min={-180}
                      max={180}
                      step={1}
                      onChange={setHue}
                      formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
                      ariaLabel="Hue shift"
                      title={L.sliders.resetHint}
                    />
                    <ProSlider
                      label={L.sliders.audioSensitivity}
                      value={s.audioSensitivity}
                      defaultValue={1}
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      onChange={setAudioSensitivity}
                      ariaLabel="Audio sensitivity"
                      title={L.sliders.resetHint}
                    />
                    <ProSlider
                      label={L.sliders.effectIntensity}
                      value={s.intensity}
                      defaultValue={DEFAULT_STAGE_STATE.intensity}
                      min={0.2}
                      max={1.5}
                      step={0.05}
                      onChange={setIntensity}
                      ariaLabel="Effect intensity"
                      title={L.sliders.resetHint}
                    />
                    <ProSlider
                      label={L.sliders.bgRelease}
                      value={s.bgRelease ?? DEFAULT_STAGE_STATE.bgRelease ?? 0.55}
                      defaultValue={DEFAULT_STAGE_STATE.bgRelease ?? 0.55}
                      min={0.15}
                      max={1.2}
                      step={0.05}
                      onChange={setBgRelease}
                      formatValue={(v) => `${Math.round(v * 1000)} ms`}
                      ariaLabel="Background bounce release"
                      title={L.sliders.resetHint}
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'overlay' && (
              <>
                <div className="glass panel">
                  <div className="head">
                    <span className="row">
                      <span className="small">{L.overlay.brandCardTitle}</span>
                      {brandDirty ? (
                        <span className="brand-status-chip dirty" role="status">
                          {L.overlay.unsavedBrand}
                        </span>
                      ) : brandSavedNotice ? (
                        <span className="brand-status-chip saved" role="status">
                          {L.overlay.savedBrand}
                        </span>
                      ) : null}
                    </span>
                    <span className="ovsw">
                      <span className="hint">{L.overlay.showOverlay}<kbd>Space</kbd></span>
                      <button
                        type="button"
                        className="toggle press"
                        role="switch"
                        aria-checked={ov.enabled}
                        aria-label="Overlay on/off"
                        {...press(() => editOverlay({ enabled: !stateRef.current.overlay.enabled }))}
                      />
                    </span>
                  </div>

                  <div className="brand-grid">
                    <div>
                      <span className="hint">{L.overlay.displayModeTitle}</span>
                      <div className="seg mini-seg" role="radiogroup" aria-label="Overlay display mode">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={displayMode === 'text'}
                          className="press"
                          {...press(() => setDisplayMode('text'))}
                        >
                          {L.overlay.modeText}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={displayMode === 'logo'}
                          className="press"
                          {...press(() => setDisplayMode('logo'))}
                        >
                          {L.overlay.modeLogo}
                        </button>
                      </div>
                    </div>

                    {displayMode === 'text' ? (
                      <div className="brand-inputs-row">
                        <label className="l">
                          <span className="hint">{L.overlay.djText}</span>
                          <input
                            className="field"
                            aria-label="DJ text"
                            value={ov.text}
                            onChange={(e) => editOverlay({ text: e.target.value })}
                          />
                        </label>
                        <label className="l">
                          <span className="hint">{L.overlay.subtext}</span>
                          <input
                            className="field"
                            aria-label="Subtext"
                            value={ov.subtext}
                            onChange={(e) => editOverlay({ subtext: e.target.value })}
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="brand-logo-row">
                        <label className="pill press file-pill">
                          <span>{L.overlay.uploadLogo}</span>
                          <input
                            type="file"
                            accept="image/png,image/svg+xml"
                            hidden
                            onChange={(e) => { onLogo(e.target.files?.[0]); e.target.value = ''; }}
                          />
                        </label>
                        <button
                          type="button"
                          className="pill press"
                          aria-label="Use sample logo"
                          {...press(() => editOverlay({ logoDataUrl: SAMPLE_LOGO_DATA_URL, displayMode: 'logo' }))}
                        >
                          {L.overlay.sampleLogo}
                        </button>
                        {ov.logoDataUrl && (
                          <img className="logoprev" src={ov.logoDataUrl} alt="Logo preview" />
                        )}
                      </div>
                    )}

                    <div className="brand-save-actions">
                      <button
                        type="button"
                        className="pill press brand-save-btn"
                        aria-label="Save text and logo"
                        {...press(commitOverlayBrand)}
                      >
                        {L.overlay.saveBrand}
                      </button>
                      <button
                        type="button"
                        className="pill press"
                        aria-label="Revert text and logo"
                        disabled={!brandDirty}
                        {...press(revertOverlayBrand)}
                      >
                        {L.overlay.revertBrand}
                      </button>
                    </div>
                  </div>

                  <div className="fxgrid-2col top-gap" role="group" aria-label="Brand size control">
                    {displayMode === 'text' ? (
                      <ProSlider
                        label={L.sliders.textSize}
                        value={textScaleVal}
                        defaultValue={1}
                        min={0.35}
                        max={2.5}
                        step={0.05}
                        onChange={setTextScale}
                        ariaLabel="Text size"
                        title={L.sliders.resetHint}
                      />
                    ) : (
                      <ProSlider
                        label={L.sliders.logoSize}
                        value={logoScaleVal}
                        defaultValue={1}
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        onChange={setLogoScale}
                        ariaLabel="Logo size"
                        title={L.sliders.resetHint}
                      />
                    )}
                    <div>
                      <div className="head">
                        <span className="small">{L.overlay.beatLevelTitle}</span>
                        <span className="hint tnum">
                          {s.aiTextBounce ? `${L.scenes.beatAi} (${Math.round(s.textSensitivity * 100)}%)` : `${Math.round(s.textSensitivity * 100)}%`}
                        </span>
                      </div>
                      <div className="seg" role="radiogroup" aria-label="Text beat level">
                        {TEXT_BEAT_LEVELS.map((lvl) => {
                          const active =
                            !s.aiTextBounce &&
                            (lvl.value === 0
                              ? !ov.audioReactive || s.textSensitivity <= 0.05
                              : ov.audioReactive &&
                                (lvl.value === 0.3
                                  ? s.textSensitivity > 0.05 && s.textSensitivity <= 0.42
                                  : lvl.value === 0.55
                                    ? s.textSensitivity > 0.42 && s.textSensitivity <= 0.75
                                    : s.textSensitivity > 0.75));
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className="press"
                              {...press(() => {
                                setTextSensitivity(lvl.value);
                                if (lvl.value > 0 && !ov.audioReactive) {
                                  editOverlay({ audioReactive: true });
                                }
                              })}
                            >
                              {L.scenes.beatLevels[lvl.id]}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          role="radio"
                          aria-checked={Boolean(s.aiTextBounce)}
                          aria-label="AI text bounce"
                          className="press"
                          {...press(() => {
                            const next = !stateRef.current.aiTextBounce;
                            update((st) => ({ ...st, aiTextBounce: next }));
                            if (next && !ov.audioReactive) {
                              editOverlay({ audioReactive: true });
                            }
                          })}
                        >
                          AI
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="glass panel">
                  <div className="head">
                    <span className="small">
                      {L.overlay.styleCardTitle} ({OVERLAY_EFFECTS.length})
                    </span>
                    <span className="row ovhead-switches">
                      <span className="hint">
                        {ovInfo ? (uiLang === 'vi' ? ovInfo.vi : ovInfo.en) : ''}
                        <kbd>\</kbd>
                        {s.overlayAutoCycle && ovCycleInfo ? ` (${L.overlay.cyclePaused} ${ovCycleInfo}b)` : ''}
                      </span>
                      <span className="ovsw">
                        <span className="hint">{L.overlay.aiMoodSync}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.aiOverlayPresetSync}
                          aria-label="Sync overlay preset with AI mood"
                          {...press(toggleAiOverlayPresetSync)}
                        />
                      </span>
                      <span className="ovsw-sep" aria-hidden="true" />
                      <span className="ovsw">
                        <span className="hint">{L.overlay.autoFx}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.overlayAutoCycle}
                          aria-label="Overlay auto-cycle"
                          {...press(() => {
                            ovCycle.current.pauseBars = 0;
                            ovCycle.current.bars = 0;
                            update((st) => ({ ...st, overlayAutoCycle: !st.overlayAutoCycle }));
                          })}
                        />
                      </span>
                    </span>
                  </div>

                  <div className="seg" role="radiogroup" aria-label="Overlay Preset">
                    {presets.map((p, i) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={i === presetIndex}
                        className="press"
                        title={p.name}
                        {...press(() => applyPreset(i))}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>

                  <div className="ov-preset-creator top-gap">
                    <input
                      className="field preset-input"
                      aria-label="Custom overlay preset name"
                      placeholder={L.overlay.presetNamePlaceholder}
                      value={newOvPresetName}
                      onChange={(e) => setNewOvPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveCustomOverlayPreset();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="pill press mini"
                      aria-label="Save custom overlay preset"
                      {...press(() => saveCustomOverlayPreset())}
                    >
                      {L.overlay.savePreset}
                    </button>
                    <button
                      type="button"
                      className="pill press mini danger-pill"
                      aria-label="Delete custom overlay preset"
                      disabled={!presets[presetIndex]?.id.startsWith('ov_custom_')}
                      {...press(deleteCustomOverlayPreset)}
                    >
                      {L.overlay.deletePreset}
                    </button>
                  </div>

                  {s.overlayAutoCycle && (
                    <div className="ovcycle-row">
                      <div className="seg mini-seg" role="radiogroup" aria-label="Overlay cycle scope">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={s.overlayCycleScope === 'all'}
                          className="press"
                          {...press(() => update((st) => ({ ...st, overlayCycleScope: 'all' })))}
                        >
                          {L.overlay.scopeAll}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={s.overlayCycleScope === 'group'}
                          className="press"
                          {...press(() => update((st) => ({ ...st, overlayCycleScope: 'group' })))}
                        >
                          {L.overlay.scopeGroup}
                        </button>
                      </div>
                      <div className="seg mini-seg" role="radiogroup" aria-label="Overlay cycle bars">
                        {([4, 8] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            role="radio"
                            aria-checked={s.overlayCycleBars === b}
                            className="press"
                            {...press(() => { ovCycle.current.bars = 0; update((st) => ({ ...st, overlayCycleBars: b })); })}
                          >
                            {b === 4 ? L.overlay.bars4 : L.overlay.bars8}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="seg ovgroups top-gap" role="radiogroup" aria-label="Overlay effect group">
                    {OVERLAY_GROUPS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        role="radio"
                        aria-checked={ovGroup === g.id}
                        className="press"
                        {...press(() => setOverlayGroup(g.id))}
                      >
                        {L.overlay.groups[g.id]}
                      </button>
                    ))}
                  </div>

                  <div className="ov-effect-grid top-gap" role="radiogroup" aria-label="Overlay effect grid">
                    {groupEffects.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        role="radio"
                        data-effect-id={x.id}
                        aria-checked={ov.effect === x.id}
                        className="ov-effect-item press"
                        title={`${x.en} / ${x.vi}`}
                        {...press(() => setOverlayEffect(x.id))}
                      >
                        {uiLang === 'vi' ? x.vi : x.en}
                      </button>
                    ))}
                  </div>

                  <div className="row top-gap switch-row">
                    <span className="ovsw">
                      <span className="hint">{L.overlay.beatBounce}<kbd>T</kbd></span>
                      <button
                        type="button"
                        className="toggle press"
                        role="switch"
                        aria-checked={ov.audioReactive}
                        aria-label="Overlay audio reactive"
                        {...press(() => editOverlay({ audioReactive: !stateRef.current.overlay.audioReactive }))}
                      />
                    </span>
                    <span className="ovsw">
                      <span className="hint">{L.overlay.postFxToggle}</span>
                      <button
                        type="button"
                        className="toggle press"
                        role="switch"
                        aria-checked={ov.affectedByPostFX}
                        aria-label="Overlay affected by PostFX"
                        {...press(() => editOverlay({ affectedByPostFX: !stateRef.current.overlay.affectedByPostFX }))}
                      />
                    </span>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'hype' && (
              <>
                <div className="glass panel">
                  <div className="head">
                    <span className="small">{L.hype.title}</span>
                    <span className="row">
                      <span className="hint">{L.hype.shortcutHint}</span>
                      <span className="ovsw">
                        <span className="hint">{L.scenes.aiAutoLabel}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.aiAutoHype !== false}
                          aria-label="AI auto Crowd Hype"
                          {...press(() => update((st) => ({ ...st, aiAutoHype: st.aiAutoHype === false })))}
                        />
                      </span>
                    </span>
                  </div>
                  <div className="pads-kb" role="group" aria-label="Crowd hype">
                    <div className="pads-row-4">{HYPE_ROW_1.map(renderHypePad)}</div>
                    <div className="pads-row-4">{HYPE_ROW_2.map(renderHypePad)}</div>
                    <div className="pads-row-5">{HYPE_ROW_3.map(renderHypePad)}</div>
                  </div>
                </div>

                <div className="glass panel">
                  <div className="row2 hype-bottom-row">
                    <div>
                      <div className="head">
                        <span className="small">{L.hype.dropStyleTitle}</span>
                      </div>
                      <div className="seg drop-seg" role="radiogroup" aria-label="Drop impact style">
                        {DROP_STYLE_ORDER.map((styleId) => (
                          <button
                            key={styleId}
                            type="button"
                            role="radio"
                            aria-checked={(s.dropImpactStyle ?? 'auto') === styleId}
                            className="press"
                            title={L.hype.dropStyles[styleId]}
                            {...press(() => update((prev) => ({ ...prev, dropImpactStyle: styleId })))}
                          >
                            {L.hype.dropStyles[styleId]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="head">
                        <span className="small">{L.hype.shoutoutTitle}</span>
                      </div>
                      <input
                        className="field"
                        aria-label="Shoutout text"
                        value={s.shoutoutText}
                        onChange={(e) => update((st) => ({ ...st, shoutoutText: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'ai_motion' && (
              <>
                <div className="glass panel ai-card">
                  <div className="head">
                    <span className="small">{L.aiMotion.aiTitle}</span>
                    <span className="row ai-pills">
                      <span className="section-pill" data-section={liveSection} aria-label="Song section">
                        {L.aiMotion.sections[liveSection]}
                      </span>
                      <span className="arc-pill" data-arc={liveArc} aria-label="Emotional arc">
                        {L.aiMotion.arcs[liveArc]}
                      </span>
                    </span>
                  </div>

                  <div className="ai-grid">
                    <div className="seg mini-seg" role="radiogroup" aria-label="AI engine mode">
                      {AI_BACKEND_ORDER.map((backendId) => (
                        <button
                          key={backendId}
                          type="button"
                          role="radio"
                          aria-checked={aiConfig.backend === backendId}
                          className="press"
                          {...press(() => updateAiConfig({ backend: backendId }))}
                        >
                          {L.aiMotion.backends[backendId]}
                        </button>
                      ))}
                    </div>

                    <div className="seg mini-seg" role="radiogroup" aria-label="AI genre profile">
                      {AI_GENRE_ORDER.map((profileId) => (
                        <button
                          key={profileId}
                          type="button"
                          role="radio"
                          aria-checked={aiConfig.profile === profileId}
                          className="press"
                          {...press(() => updateAiConfig({ profile: profileId }))}
                        >
                          {L.aiMotion.genres[profileId]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {showOllamaControls && (
                    <div className="ai-ollama-row">
                      <span className={`ai-status-tag${aiStatus.ollamaReachable ? ' ok' : ''}`}>
                        {aiStatus.ollamaReachable ? L.aiMotion.ollamaOnline : L.aiMotion.ollamaStandby}
                      </span>
                      <select
                        className="field ai-select"
                        aria-label="AI Ollama model"
                        value={aiConfig.ollamaModel}
                        onChange={(e) => updateAiConfig({ ollamaModel: e.target.value })}
                      >
                        <option value="">{L.aiMotion.ollamaAutoModel}</option>
                        {ollamaModels.map((model) => (
                          <option key={model} value={model}>{model}</option>
                        ))}
                      </select>
                      {!aiStatus.ollamaReachable && tauriRuntime && (
                        <button
                          type="button"
                          className="pill press ai-wake"
                          aria-label="Wake Ollama"
                          disabled={aiWaking}
                          {...press(onWakeOllama)}
                        >
                          {aiWaking ? L.aiMotion.wakingOllama : L.aiMotion.wakeOllama}
                        </button>
                      )}
                      <span className="ovsw">
                        <span className="hint">{L.aiMotion.vramSaver}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={aiConfig.vramSaver}
                          aria-label="AI VRAM saver"
                          {...press(() => updateAiConfig({ vramSaver: !aiConfigRef.current.vramSaver }))}
                        />
                      </span>
                    </div>
                  )}

                  <div className="ai-actions">
                    <button
                      type="button"
                      className="pill pill-inline press ai-suggest"
                      aria-label="AI suggest scene"
                      disabled={aiBusy}
                      {...press(triggerAiScene)}
                    >
                      <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2 12h3l3-7 4 14 3-7h7" />
                      </svg>
                      <span>{aiBusy ? L.aiMotion.analyzingBtn : L.aiMotion.suggestBtn}</span>
                    </button>
                    <span className="ovsw">
                      <span className="hint">{L.aiMotion.autoCoPilot}</span>
                      <button
                        type="button"
                        className="toggle press"
                        role="switch"
                        aria-checked={aiConfig.autoCoPilot}
                        aria-label="AI auto co-pilot"
                        {...press(() => updateAiConfig({ autoCoPilot: !aiConfigRef.current.autoCoPilot }))}
                      />
                    </span>
                  </div>

                  <div className="ai-sync-strip" role="group" aria-label="AI choreography sync">
                    <span className="small">{L.aiMotion.syncMatrixTitle}</span>
                    <span className="row ovhead-switches">
                      <span className="ovsw">
                        <span className="hint">{L.aiMotion.syncBgBounce}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={Boolean(s.aiBgBounce)}
                          aria-label="AI sync background bounce"
                          {...press(() => setAiBgBounceMode(!stateRef.current.aiBgBounce))}
                        />
                      </span>
                      <span className="ovsw-sep" aria-hidden="true" />
                      <span className="ovsw">
                        <span className="hint">{L.aiMotion.syncOverlayMood}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.aiOverlayPresetSync}
                          aria-label="AI sync overlay preset"
                          {...press(toggleAiOverlayPresetSync)}
                        />
                      </span>
                    </span>
                  </div>

                  <div className="ai-telemetry" aria-label="AI telemetry">
                    <span className="ai-chip ai-mood-chip" aria-label="AI mood readout">
                      {`${L.aiMotion.aiMoodPrefix}${L.aiMotion.moodNames[liveSuggestedMood]} (${Math.round(liveConfidence * 100)}%)`}
                    </span>
                    <span className="ai-chip">{aiGenLabel}</span>
                    <span className="ai-chip">{aiLatencyText}</span>
                    <span className="ai-chip">{aiStatus.cacheHits} {L.aiMotion.cacheUnit}</span>
                    <span className="ai-reason">{aiReasonText}</span>
                  </div>
                </div>

                <div className="glass panel">
                  <div className="head">
                    <span className="small">{L.aiMotion.motionTitle}</span>
                    <span className="row">
                      <span className="css-engine-ctrl">
                        <span className="hint">{L.aiMotion.cssEngine.label}</span>
                        <span className="seg compact-seg" role="radiogroup" aria-label={L.aiMotion.cssEngine.label}>
                          {(['auto', 'subtle', 'off'] as const).map((modeId) => (
                            <button
                              key={modeId}
                              type="button"
                              role="radio"
                              aria-checked={(s.cssEngineMode ?? 'auto') === modeId}
                              className="press"
                              {...press(() => update((st) => ({ ...st, cssEngineMode: modeId })))}
                            >
                              {L.aiMotion.cssEngine.modes[modeId]}
                            </button>
                          ))}
                        </span>
                      </span>
                      <span className={`speed-badge tnum${s.motion.beatSpeedSync ? ' sync' : ''}`} aria-label="Live motion speed">
                        {liveSpeed.toFixed(2)}×
                      </span>
                      <span className="ovsw">
                        <span className="hint">{L.aiMotion.speedSync}</span>
                        <button
                          type="button"
                          className="toggle press"
                          role="switch"
                          aria-checked={s.motion.beatSpeedSync}
                          aria-label="Beat speed sync"
                          {...press(() => patchMotion({ beatSpeedSync: !stateRef.current.motion.beatSpeedSync }))}
                        />
                      </span>
                    </span>
                  </div>

                  <div className="fxgrid-2col top-gap" role="group" aria-label="Motion speed controls">
                    <ProSlider
                      label={L.sliders.baseSpeed}
                      value={s.motion.baseSpeed}
                      defaultValue={1}
                      min={0.25}
                      max={2}
                      step={0.05}
                      onChange={setBaseSpeed}
                      ariaLabel="Base motion speed"
                      title={L.sliders.resetHint}
                    />
                    <ProSlider
                      label={L.sliders.speedReact}
                      value={s.motion.speedReact}
                      defaultValue={1}
                      min={0}
                      max={2}
                      step={0.05}
                      onChange={setSpeedReact}
                      disabled={!s.motion.beatSpeedSync}
                      ariaLabel="Speed reactivity"
                      title={L.sliders.resetHint}
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'system' && (
              <>
                <div className="glass panel">
                  <div className="head">
                    <span className="small">{L.system.audioTitle}</span>
                    <span className="row">
                      <button type="button" className="pill press mini" {...press(onTapTempo)}>
                        {L.system.tapBpm}
                      </button>
                      {audioMode === 'demo' && (
                        <span className="ovsw">
                          <span className="hint">{L.system.demoAudible}</span>
                          <button
                            type="button"
                            className="toggle press"
                            role="switch"
                            aria-checked={demoAudible}
                            aria-label="Demo audible"
                            {...press(onToggleDemoAudible)}
                          />
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="seg audiomodes" role="radiogroup" aria-label="Audio source">
                    {AUDIO_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={audioMode === m}
                        className="press"
                        {...press(() => changeAudio(
                          m,
                          m === 'external'
                            ? deviceId
                            : m === 'loopback' && tauriRuntime
                              ? loopbackDeviceId
                              : undefined
                        ))}
                      >
                        {L.system.audioSources[m]}
                      </button>
                    ))}
                  </div>

                  {audioMode === 'demo' && (
                    <div className="mixset" role="group" aria-label="Demo audio info">
                      <span className="hint">{L.system.demoHint}</span>
                    </div>
                  )}

                  {audioMode === 'mixset' && (
                    <div className="mixset" role="group" aria-label="Mixset player">
                      <div className="row">
                        <label className="pill press file-pill">
                          <span>{mix.loaded ? L.system.changeMixset : L.system.chooseMixset}</span>
                          <input
                            type="file"
                            hidden
                            aria-label="Mixset file"
                            accept=".mp3,.wav,.flac,.ogg,.m4a,.aac,.webm"
                            onChange={(e) => { onMixsetFile(e.target.files?.[0]); e.target.value = ''; }}
                          />
                        </label>
                        <button
                          type="button"
                          className="pill pill-inline press"
                          aria-label="Mixset play/pause"
                          aria-pressed={mix.playing}
                          disabled={!mix.loaded}
                          {...press(() => { engineRef.current?.toggleMixsetPlay(); setMix((m) => ({ ...m, playing: !m.playing })); })}
                        >
                          {mix.playing ? L.system.pause : L.system.play}
                        </button>
                        <span className="hint mixname" title={mix.name}>{mix.name || L.system.noFile}</span>
                      </div>
                      <div className="row mixrow">
                        <span className="hint tnum">{fmtTime(mix.currentTime)}</span>
                        <input
                          type="range"
                          aria-label="Mixset seek"
                          min={0}
                          max={Math.max(1, Math.floor(mix.duration))}
                          step={1}
                          value={Math.min(Math.floor(mix.currentTime), Math.max(1, Math.floor(mix.duration)))}
                          disabled={!mix.loaded}
                          aria-valuetext={`${fmtTime(mix.currentTime)} / ${fmtTime(mix.duration)}`}
                          onPointerDown={() => { seeking.current = true; }}
                          onPointerUp={() => { seeking.current = false; }}
                          onPointerCancel={() => { seeking.current = false; }}
                          onChange={(e) => { const v = Number(e.target.value); engineRef.current?.seekMixset(v); setMix((m) => ({ ...m, currentTime: v })); }}
                        />
                        <span className="hint tnum">{fmtTime(mix.duration)}</span>
                      </div>
                      <div className="row mixrow">
                        <span className="hint">{L.system.volume}</span>
                        <input
                          type="range"
                          aria-label="Mixset volume"
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={0.8}
                          onChange={(e) => engineRef.current?.setMixsetVolume(Number(e.target.value))}
                        />
                      </div>
                    </div>
                  )}

                  {audioMode === 'loopback' && (
                    <div className="mixset" role="group" aria-label="Screen audio">
                      {tauriRuntime ? (
                        <>
                          <span className="hint">{L.system.wasapiHint}</span>
                          <div className="row">
                            <select
                              className="field select-grow"
                              aria-label="WASAPI loopback output device"
                              value={loopbackDeviceId}
                              onChange={(e) => {
                                const id = e.target.value;
                                setLoopbackDeviceId(id);
                                changeAudio('loopback', id);
                              }}
                            >
                              <option value="">{L.system.defaultOutput}</option>
                              {loopbackDevices.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.label}{d.isDefault ? L.system.defaultDeviceSuffix : ''}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="pill press"
                              aria-label="Refresh audio devices"
                              {...press(refreshRustDevices)}
                            >
                              {L.system.refresh}
                            </button>
                          </div>
                        </>
                      ) : (
                        <span className="hint">{L.system.screenAudioHint}</span>
                      )}
                    </div>
                  )}

                  {audioMode === 'external' && (
                    <div className="mixset" role="group" aria-label="External audio input">
                      <span className="small">{L.system.inputDevice}</span>
                      <div className="row">
                        <select
                          className="field select-grow"
                          aria-label="Audio input device"
                          value={deviceId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setDeviceId(nextId);
                            changeAudio('external', nextId);
                          }}
                        >
                          <option value="">{L.system.defaultDevice}</option>
                          {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>)}
                        </select>
                        {tauriRuntime && (
                          <button
                            type="button"
                            className="pill press"
                            aria-label="Refresh audio devices"
                            {...press(refreshRustDevices)}
                          >
                            {L.system.refresh}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {audioMsg && <p className="hint top-gap" role="status">{audioMsg}</p>}
                </div>

                <div className="glass panel">
                  <div className="head">
                    <span className="small">{L.system.languageTitle}</span>
                    <div className="seg mini-seg" role="radiogroup" aria-label="Interface language">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={uiLang === 'vi'}
                        className="press"
                        {...press(() => setUiLang('vi'))}
                      >
                        {L.system.langVi}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={uiLang === 'en'}
                        className="press"
                        {...press(() => setUiLang('en'))}
                      >
                        {L.system.langEn}
                      </button>
                    </div>
                  </div>

                  <div className="sw">
                    <div>
                      <b>{L.system.safeStrobe}</b>
                      <span className="hint sw-sub">{s.safeStrobe ? L.system.safeStrobeOn : L.system.safeStrobeOff}</span>
                    </div>
                    <button
                      type="button"
                      className="toggle press"
                      role="switch"
                      aria-checked={s.safeStrobe}
                      aria-label="SafeStrobe"
                      {...press(() => update((st) => ({ ...st, safeStrobe: !st.safeStrobe })))}
                    />
                  </div>

                  <div className="sw">
                    <div>
                      <b>{L.system.igpuMode}</b>
                      <span className="hint sw-sub">{L.system.igpuDesc}</span>
                    </div>
                    <button
                      type="button"
                      className="toggle press"
                      role="switch"
                      aria-checked={a.igpuMode}
                      aria-label="iGPU mode"
                      {...press(() => {
                        compositorRef.current?.resetAutoQuality();
                        patchAdaptive(a.igpuMode
                          ? { igpuMode: false, renderScale: 1, targetFps: 60 }
                          : { igpuMode: true, renderScale: 0.67 });
                      })}
                    />
                  </div>

                  <div className="head top-gap">
                    <span className="small">{L.system.adaptiveTitle}</span>
                    <span className={`badge static-badge ${fpsClass}`}>{fps} FPS</span>
                  </div>
                  <div className="seg" role="radiogroup" aria-label="Adaptive mode">
                    {(['auto', 'suggest', 'manual'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={a.mode === m}
                        className="press"
                        {...press(() => {
                          suggestionDismissed.current = false;
                          if (m !== 'auto') compositorRef.current?.resetAutoQuality();
                          patchAdaptive({ mode: m, suggestion: undefined });
                        })}
                      >
                        {L.system.adaptiveModes[m]}
                      </button>
                    ))}
                  </div>

                  <div className="row2 top-gap">
                    <div>
                      <div className="head">
                        <span className="small">{L.system.renderScaleTitle}</span>
                      </div>
                      <div className="seg scaleseg" role="radiogroup" aria-label="Render scale">
                        {([1, 0.67, 0.5] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            role="radio"
                            aria-checked={a.renderScale === r}
                            className="press"
                            {...press(() => {
                              compositorRef.current?.resetAutoQuality();
                              patchAdaptive({
                                renderScale: r,
                                ...(a.mode === 'auto' ? { mode: 'manual' } : {})
                              });
                            })}
                          >
                            {Math.round(r * 100)}%
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="head">
                        <span className="small">{L.system.targetFpsTitle}</span>
                      </div>
                      <div className="seg scaleseg" role="radiogroup" aria-label="Target FPS">
                        {([60, 30] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            role="radio"
                            aria-checked={a.targetFps === f}
                            className="press"
                            {...press(() => {
                              compositorRef.current?.resetAutoQuality();
                              patchAdaptive({
                                targetFps: f,
                                ...(a.mode === 'auto' ? { mode: 'manual' } : {})
                              });
                            })}
                          >
                            {f} FPS
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {a.suggestion && a.mode === 'suggest' && (
                    <div className="banner" role="status">
                      <span className="btxt">{a.suggestion}</span>
                      <span className="row">
                        <button type="button" className="pill press mini" {...press(() => applyAdaptive(a.suggestion))}>
                          {L.system.apply}
                        </button>
                        <button
                          type="button"
                          className="pill press mini"
                          aria-label="Dismiss"
                          {...press(() => { suggestionDismissed.current = true; patchAdaptive({ suggestion: undefined }); })}
                        >
                          {L.system.close}
                        </button>
                      </span>
                    </div>
                  )}

                  <div className="row top-gap-lg switch-row system-footer-row">
                    <div className="row about-inline">
                      <span className="about-author-chip">{L.about.authorBadge}</span>
                      <button
                        type="button"
                        className="pill press mini"
                        aria-label={L.about.buttonLabel}
                        {...press(() => setAboutOpen(true))}
                      >
                        {L.about.buttonLabel}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="pill press danger-pill"
                      aria-label="Reset settings to default"
                      {...press(resetAllSettingsToDefault)}
                    >
                      {L.system.resetDefaults}
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </main>
      </div>
      <button
        type="button"
        className={updateInfo?.status === 'update_available' ? 'version-corner has-update' : 'version-corner'}
        title={
          updateInfo?.status === 'update_available'
            ? (uiLang === 'vi'
                ? `Có phiên bản mới v${updateInfo.latestVersion} — Bấm để xem & tải`
                : `New version v${updateInfo.latestVersion} available — Click to view`)
            : L.about.versionTooltip
        }
        aria-label={L.about.buttonLabel}
        onClick={() => setAboutOpen(true)}
      >
        {L.versionCorner}
      </button>
      {updateInfo?.status === 'update_available' && !updateToastDismissed && (
        <div className="glass update-toast" role="status" aria-live="polite">
          <div className="update-toast-txt">
            <strong>
              {uiLang === 'vi'
                ? `Có bản mới v${updateInfo.latestVersion}`
                : `Update v${updateInfo.latestVersion} available`}
            </strong>
            <span className="hint">
              {uiLang === 'vi' ? `Bản hiện tại v${APP_VERSION} · Miễn phí` : `Current v${APP_VERSION} · Free`}
            </span>
          </div>
          <button
            type="button"
            className="pill press mini active"
            {...press(() => void openExternalUrl(updateInfo.releaseUrl))}
          >
            {uiLang === 'vi' ? 'Tải về' : 'Download'}
          </button>
          <button
            type="button"
            className="pill press mini"
            aria-label={L.system.close}
            {...press(() => setUpdateToastDismissed(true))}
          >
            ×
          </button>
        </div>
      )}
      {aboutOpen && (
        <div
          className="about-backdrop"
          role="presentation"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setAboutOpen(false);
          }}
        >
          <div
            className="glass about-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-modal-title"
          >
            <div className="about-head">
              <div>
                <h2 id="about-modal-title">{L.about.modalTitle}</h2>
                <p className="about-copyright">{L.about.copyright}</p>
              </div>
              <button
                type="button"
                className="pill press mini"
                aria-label={L.system.close}
                {...press(() => setAboutOpen(false))}
              >
                {L.system.close}
              </button>
            </div>

            <div className="seg about-tabs" role="tablist" aria-label="About sections">
              {(['overview', 'ai_system', 'shortcuts', 'legal'] as const).map((tid) => (
                <button
                  key={tid}
                  type="button"
                  role="tab"
                  aria-selected={aboutTab === tid}
                  className="press"
                  {...press(() => setAboutTab(tid))}
                >
                  {L.about.tabs[tid]}
                </button>
              ))}
            </div>

            <div className="about-body">
              {aboutTab === 'overview' && (
                <>
                  <p className="about-summary">{L.about.summary}</p>
                  <div className="about-block">
                    <div className="small">{L.about.specsTitle}</div>
                    <div className="about-kv-grid">
                      {L.about.specs.map((item) => (
                        <div key={item.label} className="about-kv-item">
                          <span className="about-kv-label">{item.label}</span>
                          <strong className="about-kv-val">{item.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="about-block">
                    <div className="small">{L.about.highlightsTitle}</div>
                    <ul className="about-specs">
                      {L.about.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}

              {aboutTab === 'ai_system' && (
                <>
                  <div className="about-block">
                    <div className="small">{L.about.aiTitle}</div>
                    <div className="about-ai-grid">
                      {L.about.aiModes.map((m) => (
                        <div key={m.name} className="about-ai-card">
                          <div className="about-ai-top">
                            <strong>{m.name}</strong>
                            <span className="about-ai-badge">{m.badge}</span>
                          </div>
                          <p>{m.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="about-block">
                    <div className="small">{L.about.dspTitle}</div>
                    <p className="about-summary">{L.about.dspBody}</p>
                  </div>
                  <div className="about-block">
                    <div className="small">{L.about.reqTitle}</div>
                    <div className="about-kv-grid">
                      {L.about.reqItems.map((item) => (
                        <div key={item.label} className="about-kv-item">
                          <span className="about-kv-label">{item.label}</span>
                          <strong className="about-kv-val">{item.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {aboutTab === 'shortcuts' && (
                <>
                  <div className="about-block">
                    <div className="small">{L.about.shortcutsTitle}</div>
                    <div className="about-shortcut-grid">
                      {L.about.shortcuts.map((sc) => (
                        <div key={sc.key} className="about-shortcut-row">
                          <kbd>{sc.key}</kbd>
                          <span>{sc.action}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="about-block about-tip-box">
                    <p className="about-summary">{L.about.stageTip}</p>
                  </div>
                </>
              )}

              {aboutTab === 'legal' && (
                <>
                  <div className="about-block about-copyright-box">
                    <div className="small">{L.about.copyrightTitle}</div>
                    <p className="about-summary">{L.about.copyrightBody}</p>
                  </div>
                  <div className="about-block about-disclaimer-box">
                    <div className="small">{L.about.disclaimerTitle}</div>
                    <ul className="about-disclaimer-list">
                      {L.about.disclaimers.map((d) => (
                        <li key={d.title}>
                          <strong>{d.title}:</strong> {d.body}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>

            <div className="row switch-row about-footer">
              <div className="row about-update-row">
                <span className="about-author-chip">{L.about.authorBadge}</span>
                <button
                  type="button"
                  className="pill press mini"
                  disabled={updateChecking}
                  {...press(() => void runUpdateCheck())}
                >
                  {updateChecking
                    ? (uiLang === 'vi' ? 'Đang quét...' : 'Checking...')
                    : updateInfo?.status === 'update_available'
                      ? (uiLang === 'vi' ? `Bản mới v${updateInfo.latestVersion}` : `v${updateInfo.latestVersion} ready`)
                      : updateInfo?.status === 'up_to_date'
                        ? (uiLang === 'vi' ? `Mới nhất (v${APP_VERSION})` : `Up to date (v${APP_VERSION})`)
                        : (uiLang === 'vi' ? 'Quét bản mới' : 'Check updates')}
                </button>
                <button
                  type="button"
                  className="pill press mini"
                  {...press(() =>
                    void openExternalUrl(
                      updateInfo?.status === 'update_available'
                        ? updateInfo.releaseUrl
                        : GITHUB_RELEASES_URL
                    )
                  )}
                >
                  {updateInfo?.status === 'update_available'
                    ? (uiLang === 'vi' ? 'Tải bản mới' : 'Download')
                    : 'GitHub'}
                </button>
                <button
                  type="button"
                  className="pill press mini"
                  title={GITHUB_REPO_URL}
                  {...press(() => void openExternalUrl(GITHUB_REPO_URL))}
                >
                  MIT Free
                </button>
              </div>
              <button
                type="button"
                className="pill press"
                {...press(() => setAboutOpen(false))}
              >
                {L.about.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

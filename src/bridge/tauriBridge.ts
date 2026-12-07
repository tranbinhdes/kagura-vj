import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AiEngineConfig,
  AiGenreProfile,
  AiModelStatus,
  AiVjDecision,
  AudioEngineStatus,
  CssVisualEngineMode,
  DisplayInfo,
  DropImpactStyle,
  DspFrame,
  EmotionalArc,
  KaguraUserProfile,
  MoodId,
  MotionSpeedState,
  OverlayBrandSnapshot,
  OverlayEffectId,
  OverlayPreset,
  PostFxMode,
  RustAudioDeviceInfo,
  RustAudioMode,
  SongSection,
  StageState,
  UserScenePreset
} from '../shared/types';
import {
  COLOR_PALETTES,
  DEFAULT_STAGE_STATE,
  MOOD_OVERLAY_MAP,
  MOOD_PALETTE_MAP,
  OVERLAY_EFFECTS,
  POST_FX_MODES,
  STARTER_OVERLAY_PRESETS
} from '../shared/constants';
import { STARTER_SHADERS, getShadersByMood } from '../graphics/shaderCatalog';

/**
 * True when running inside the Tauri v2 native WebView2 window.
 * False when running in standard Chrome / Vite / Playwright web mode.
 */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const NOOP_UNLISTEN = () => { /* web fallback no-op */ };

/* ---------- System & Stage Window Commands ---------- */

export async function pingRust(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('ping_rust');
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    try {
      await invoke<void>('open_external_url', { url });
      return;
    } catch {
      /* fallback below */
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function getDisplays(): Promise<DisplayInfo[]> {
  if (isTauri()) {
    return invoke<DisplayInfo[]>('get_displays');
  }
  return [];
}

export async function openStageWindow(fullscreen?: boolean): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>('open_stage', fullscreen === undefined ? {} : { fullscreen });
}

export async function closeStageWindow(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('close_stage');
}

export async function toggleStageFullscreenWindow(): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>('toggle_stage_fullscreen');
}

export async function setStageFullscreenWindow(fullscreen: boolean): Promise<boolean> {
  if (isTauri()) {
    return invoke<boolean>('set_stage_fullscreen', { fullscreen });
  }
  if (typeof document !== 'undefined') {
    try {
      if (fullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!fullscreen && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      /* browser user-gesture restriction fallback */
    }
    return Boolean(document.fullscreenElement);
  }
  return false;
}

export async function startWindowDragging(): Promise<void> {
  if (!isTauri()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().startDragging();
  } catch {
    /* ignore drag errors when fullscreen or unsupported */
  }
}

export async function isStageOpenWindow(): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>('is_stage_open');
}

export async function syncStageState(state: StageState): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('sync_stage_state', { state });
}

export async function getCachedStageState(): Promise<StageState | null> {
  if (!isTauri()) return null;
  return invoke<StageState | null>('get_cached_stage_state');
}

export async function sendStageFrame(dsp: DspFrame): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('send_stage_frame', { dsp });
}

export async function triggerBlackoutIpc(on: boolean | null): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('trigger_blackout', { on });
}

/* ---------- Native Rust Audio DSP Commands ---------- */

export async function listRustAudioDevices(): Promise<RustAudioDeviceInfo[]> {
  if (!isTauri()) return [];
  return invoke<RustAudioDeviceInfo[]>('list_audio_devices');
}

export async function startRustAudio(
  mode: RustAudioMode,
  deviceId?: string | null,
  demoAudible = false
): Promise<AudioEngineStatus> {
  if (!isTauri()) {
    return {
      running: false,
      mode: null,
      deviceId: null,
      sampleRate: 48000,
      backend: 'web'
    };
  }
  return invoke<AudioEngineStatus>('start_rust_audio', {
    mode,
    deviceId: deviceId ? deviceId : null,
    demoAudible: Boolean(demoAudible)
  });
}

export async function stopRustAudio(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('stop_rust_audio');
}

export async function tapRustTempo(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('tap_rust_tempo');
}

export async function setRustDemoAudible(audible: boolean): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('set_rust_demo_audible', { audible });
}

export async function getRustAudioStatus(): Promise<AudioEngineStatus | null> {
  if (!isTauri()) return null;
  return invoke<AudioEngineStatus>('get_rust_audio_status');
}

/* ---------- Tauri Event Subscriptions ---------- */

export async function listenDspFrame(handler: (dsp: DspFrame) => void): Promise<() => void> {
  if (!isTauri()) return NOOP_UNLISTEN;
  return listen<DspFrame>('kagura://dsp-frame', (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function listenStageState(handler: (state: StageState) => void): Promise<() => void> {
  if (!isTauri()) return NOOP_UNLISTEN;
  return listen<StageState>('kagura://stage-state', (event) => {
    if (event.payload) handler(event.payload);
  });
}

export async function listenBlackout(handler: (on: boolean | null) => void): Promise<() => void> {
  if (!isTauri()) return NOOP_UNLISTEN;
  return listen<boolean | null>('kagura://blackout', (event) => {
    handler(event.payload ?? null);
  });
}

export async function listenStageStatus(
  handler: (status: { open: boolean; fullscreen: boolean }) => void
): Promise<() => void> {
  if (!isTauri()) return NOOP_UNLISTEN;
  return listen<{ open: boolean; fullscreen: boolean }>('kagura://stage-status', (event) => {
    if (event.payload) handler(event.payload);
  });
}

/* ---------- Auto-Saved User Profile & Custom Presets Persistence ---------- */

export const USER_PROFILE_STORAGE_KEY = 'kagura.vj.profile.v1';

function isValidAiBackend(v: unknown): v is AiEngineConfig['backend'] {
  return v === 'embedded_neural' || v === 'acoustic_fast' || v === 'ollama_local';
}

const LEGACY_DJ_TEXT_RE = /DJ\s*FISHZZ/gi;
const LEGACY_DJ_SUB_RE = /サカナ・ディージェイ/g;
const LEGACY_SCENE_ID = 'user_preset_1796397985733_1';
const LEGACY_SCENE_NAME = 'Aqua Selection';

const STARTER_OVERLAY_MOOD_BY_ID: Record<string, MoodId> = {
  neon_opening: 'retro',
  sumie: 'zen',
  glitch_tag: 'cyberpunk',
  beat_pop: 'action',
  secret_sky: 'euphoric',
  void_pulse: 'dark'
};

function scrubLegacyText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(LEGACY_DJ_TEXT_RE, 'DJ KAGURA').replace(LEGACY_DJ_SUB_RE, 'TOKYO NIGHT');
}

function normalizeOverlayPreset(
  rawOv: Partial<OverlayPreset> | undefined,
  fallback: OverlayPreset,
  backfillStarterMood: boolean
): OverlayPreset {
  const src = rawOv && typeof rawOv === 'object' ? rawOv : {};
  const rest: Record<string, unknown> = { ...fallback, ...src };
  delete rest.aeOverlayWave;
  const id = typeof src.id === 'string' ? src.id : fallback.id;
  const mood = src.mood ?? (backfillStarterMood ? STARTER_OVERLAY_MOOD_BY_ID[id] : fallback.mood);
  return {
    ...(rest as unknown as OverlayPreset),
    id,
    name: typeof src.name === 'string' ? src.name : fallback.name,
    ...(mood ? { mood } : {}),
    displayMode: src.displayMode === 'logo' ? 'logo' : 'text',
    text: scrubLegacyText(src.text, fallback.text),
    subtext: scrubLegacyText(src.subtext, fallback.subtext),
    textScale:
      typeof src.textScale === 'number' && Number.isFinite(src.textScale)
        ? Math.max(0.35, Math.min(2.5, src.textScale))
        : (fallback.textScale ?? 1),
    logoDataUrl:
      typeof src.logoDataUrl === 'string' && src.logoDataUrl.length > 0 ? src.logoDataUrl : undefined,
    logoScale:
      typeof src.logoScale === 'number' && Number.isFinite(src.logoScale)
        ? Math.max(0.25, Math.min(2.5, src.logoScale))
        : fallback.logoScale
  };
}

function normalizeMotionSpeed(
  rawMotion: Partial<MotionSpeedState> | undefined,
  fallback: MotionSpeedState
): MotionSpeedState {
  return {
    baseSpeed:
      typeof rawMotion?.baseSpeed === 'number' && Number.isFinite(rawMotion.baseSpeed)
        ? Math.max(0.25, Math.min(2.0, rawMotion.baseSpeed))
        : fallback.baseSpeed,
    beatSpeedSync:
      typeof rawMotion?.beatSpeedSync === 'boolean'
        ? rawMotion.beatSpeedSync
        : fallback.beatSpeedSync,
    speedReact:
      typeof rawMotion?.speedReact === 'number' && Number.isFinite(rawMotion.speedReact)
        ? Math.max(0, Math.min(2.0, rawMotion.speedReact))
        : fallback.speedReact
  };
}

function normalizeCssEngineMode(
  v: unknown,
  fallback: CssVisualEngineMode = 'auto'
): CssVisualEngineMode {
  return v === 'auto' || v === 'subtle' || v === 'off' ? v : fallback;
}

export function normalizeLoadedProfile(raw: KaguraUserProfile | null | undefined): KaguraUserProfile | null {
  if (!raw || raw.version !== 1 || typeof raw.stage !== 'object') return null;
  const savedAi = raw.aiConfig as Partial<AiEngineConfig> | undefined;
  const backend = isValidAiBackend(savedAi?.backend) ? savedAi.backend : DEFAULT_AI_CONFIG.backend;

  const rawStage = raw.stage as Partial<StageState> & {
    audioWaveMode?: unknown;
    video?: Partial<MotionSpeedState>;
  };
  const stageRecord: Record<string, unknown> = { ...rawStage };
  delete stageRecord.audioWaveMode;
  delete stageRecord.video;
  const normalizedStageOverlay = normalizeOverlayPreset(rawStage.overlay, DEFAULT_STAGE_STATE.overlay, true);
  const rawAdaptive = rawStage.adaptive;
  const normalizedStage: StageState = {
    ...(stageRecord as unknown as StageState),
    blackout: false,
    blackoutFade: false,
    activeTriggers: [],
    aiOverlayPresetSync: rawStage.aiOverlayPresetSync !== false,
    overlay: normalizedStageOverlay,
    motion: normalizeMotionSpeed(rawStage.motion ?? rawStage.video, DEFAULT_STAGE_STATE.motion),
    cssEngineMode: normalizeCssEngineMode(rawStage.cssEngineMode, DEFAULT_STAGE_STATE.cssEngineMode ?? 'auto'),
    adaptive: {
      ...DEFAULT_STAGE_STATE.adaptive,
      ...(rawAdaptive && typeof rawAdaptive === 'object' ? rawAdaptive : {}),
      currentFps: 60,
      suggestion: undefined
    }
  };

  const rawOverlayPresets = Array.isArray(raw.overlayPresets) ? raw.overlayPresets : STARTER_OVERLAY_PRESETS;
  const normalizedOverlayPresets = rawOverlayPresets.map((item) =>
    normalizeOverlayPreset(item, { ...DEFAULT_STAGE_STATE.overlay, mood: undefined }, true)
  );
  if (!normalizedOverlayPresets.some((p) => p.id === 'void_pulse')) {
    const starterVoid = STARTER_OVERLAY_PRESETS.find((p) => p.id === 'void_pulse');
    if (starterVoid) normalizedOverlayPresets.push({ ...starterVoid });
  }
  const normalizedOvIdx =
    typeof raw.overlayPresetIndex === 'number' &&
    raw.overlayPresetIndex >= 0 &&
    raw.overlayPresetIndex < normalizedOverlayPresets.length
      ? raw.overlayPresetIndex
      : 0;

  let matchedLegacyActiveScene = raw.activeScenePresetId === LEGACY_SCENE_ID;
  const rawScenes = Array.isArray(raw.scenePresets) ? raw.scenePresets : [];
  const normalizedScenes: UserScenePreset[] = [];
  for (const scene of rawScenes) {
    if (!scene || typeof scene !== 'object') continue;
    const isLegacyScene = scene.id === LEGACY_SCENE_ID || scene.name === LEGACY_SCENE_NAME;
    if (isLegacyScene) {
      if (raw.activeScenePresetId === scene.id) matchedLegacyActiveScene = true;
      continue;
    }
    const sceneRecord: Record<string, unknown> = { ...scene };
    const legacyVideoSpeed = sceneRecord.videoSpeed as Partial<MotionSpeedState> | undefined;
    delete sceneRecord.audioWaveMode;
    delete sceneRecord.videoSpeed;
    normalizedScenes.push({
      ...(sceneRecord as unknown as UserScenePreset),
      aiOverlayPresetSync: scene.aiOverlayPresetSync !== false,
      overlay: normalizeOverlayPreset(scene.overlay, normalizedStageOverlay, true),
      motion: normalizeMotionSpeed(scene.motion ?? legacyVideoSpeed, DEFAULT_STAGE_STATE.motion),
      cssEngineMode: normalizeCssEngineMode(scene.cssEngineMode, 'auto')
    });
  }

  const rawBrand = raw.savedOverlayBrand as Partial<OverlayBrandSnapshot> | undefined;
  const brandSource = rawBrand && typeof rawBrand === 'object' ? rawBrand : normalizedStageOverlay;
  const normalizedBrand: OverlayBrandSnapshot = {
    displayMode: brandSource.displayMode === 'logo' ? 'logo' : 'text',
    text: scrubLegacyText(brandSource.text, DEFAULT_STAGE_STATE.overlay.text),
    subtext: scrubLegacyText(brandSource.subtext, DEFAULT_STAGE_STATE.overlay.subtext),
    textScale:
      typeof brandSource.textScale === 'number' && Number.isFinite(brandSource.textScale)
        ? Math.max(0.35, Math.min(2.5, brandSource.textScale))
        : (DEFAULT_STAGE_STATE.overlay.textScale ?? 1),
    logoDataUrl:
      typeof brandSource.logoDataUrl === 'string' && brandSource.logoDataUrl.length > 0
        ? brandSource.logoDataUrl
        : undefined,
    logoScale:
      typeof brandSource.logoScale === 'number' && Number.isFinite(brandSource.logoScale)
        ? Math.max(0.25, Math.min(2.5, brandSource.logoScale))
        : DEFAULT_STAGE_STATE.overlay.logoScale
  };

  return {
    ...raw,
    uiLang: raw.uiLang === 'en' ? 'en' : 'vi',
    stage: normalizedStage,
    overlayPresets: normalizedOverlayPresets,
    overlayPresetIndex: normalizedOvIdx,
    scenePresets: normalizedScenes,
    activeScenePresetId: matchedLegacyActiveScene ? null : (raw.activeScenePresetId ?? null),
    savedOverlayBrand: normalizedBrand,
    aiConfig: {
      ...DEFAULT_AI_CONFIG,
      ...(savedAi ?? {}),
      backend
    }
  };
}

export function readLocalUserProfile(): KaguraUserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KaguraUserProfile;
    return normalizeLoadedProfile(parsed);
  } catch {
    return null;
  }
}

let lastLocalProfileFingerprint = '';
let lastDiskProfileFingerprint = '';

function profileFingerprint(profile: KaguraUserProfile): string {
  return JSON.stringify({ ...profile, updatedAt: 0 });
}

export function writeLocalUserProfile(profile: KaguraUserProfile): void {
  if (typeof window === 'undefined') return;
  try {
    const fp = profileFingerprint(profile);
    if (fp === lastLocalProfileFingerprint && window.localStorage.getItem(USER_PROFILE_STORAGE_KEY) !== null) {
      return;
    }
    window.localStorage.setItem(USER_PROFILE_STORAGE_KEY, JSON.stringify(profile));
    lastLocalProfileFingerprint = fp;
  } catch {
    /* ignore storage quota errors */
  }
}

export function clearLocalUserProfile(): void {
  lastLocalProfileFingerprint = '';
  lastDiskProfileFingerprint = '';
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(USER_PROFILE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export async function loadDiskUserProfile(): Promise<KaguraUserProfile | null> {
  if (!isTauri()) return readLocalUserProfile();
  try {
    const raw = await invoke<KaguraUserProfile | null>('load_user_profile');
    return normalizeLoadedProfile(raw);
  } catch {
    return null;
  }
}

export async function saveDiskUserProfile(profile: KaguraUserProfile): Promise<void> {
  writeLocalUserProfile(profile);
  if (!isTauri()) return;
  try {
    const fp = profileFingerprint(profile);
    if (fp === lastDiskProfileFingerprint) return;
    await invoke<string>('save_user_profile', { profile });
    lastDiskProfileFingerprint = fp;
  } catch {
    /* non-fatal disk write fallback */
  }
}

/* ---------- AI VJ Co-Pilot & Embedded Acoustic Director ---------- */

export const DEFAULT_AI_CONFIG: AiEngineConfig = {
  backend: 'embedded_neural',
  profile: 'melodic',
  ollamaModel: 'llama3.2:latest',
  vramSaver: true,
  autoCoPilot: true
};

let webAiConfig: AiEngineConfig = { ...DEFAULT_AI_CONFIG };
let webCacheHits = 0;
let webTotalInferences = 0;
let webLastLatencyMs = 0.05;
let webCursor = 0;
const webDecisionCache = new Map<string, Omit<AiVjDecision, 'shaderId' | 'generator' | 'latencyMs'>>();

const DROP_POST_FX_MODES: readonly PostFxMode[] = [
  'drop_laser',
  'drop_prism',
  'drop_strobe',
  'drop_warp',
  'kaleidoscope'
];

const DROP_IMPACT_OVERLAYS: readonly OverlayEffectId[] = [
  'drop_supernova',
  'drop_bass_cannon',
  'drop_lightning_storm',
  'drop_laser_cage',
  'drop_seismic_quake',
  'drop_hyper_warp',
  'drop_katana_blitz',
  'drop_vortex_nova',
  'drop_prism_cannon',
  'drop_cyber_overload',
  'drop_phoenix_flare',
  'drop_sonic_boom',
  'drop_atomic_pulse',
  'drop_meteor_shower'
];

const SECTION_OVERLAY_MAP: Record<SongSection, readonly OverlayEffectId[]> = {
  intro: ['secret_sky_float', 'moonlight_glow', 'sakura_drift'],
  verse: ['neon_glow', 'wave_ribbon', 'hologram_tilt_3d', 'beat_bounce'],
  breakdown: ['secret_sky_float', 'moonlight_glow', 'sakura_drift'],
  buildup: ['cyber_glitch_slice', 'glitch_rgb', 'chromatic_pulse'],
  drop: DROP_IMPACT_OVERLAYS,
  chorus: ['spin_3d_y', 'mirror_prism_3d', 'orbit_spin', 'extrude_3d_cube', 'aurora_shimmer', 'neon_glow'],
  outro: ['secret_sky_float', 'moonlight_glow', 'sakura_drift']
};

const SECTION_REASON_VI: Record<SongSection, string> = {
  intro: '[INTRO] Mở đầu êm dịu',
  verse: '[VERSE] Nhịp vừa ổn định',
  breakdown: '[BREAKDOWN] Lắng dịu sâu lắng',
  buildup: '[BUILDUP] Dồn nhịp tích tụ',
  drop: '[DROP BÙNG NỔ] Dồn toàn lực hiệu ứng vào Drop',
  chorus: '[CAO TRÀO] Chuyển cảnh cao trào rực rỡ',
  outro: '[OUTRO] Hạ nhiệt kết bài'
};

const ARC_REASON_VI: Record<EmotionalArc, string> = {
  intro_calm: 'Mở đầu êm dịu',
  warm_rise: 'Dâng nhiệt ấm áp',
  tension: 'Tích tụ cao trào',
  euphoric_release: 'Bung nổ thăng hoa',
  afterglow: 'Dư âm lấp lánh',
  heavy_turn: 'Chuyển hướng Bass tối',
  cooldown: 'Lắng dịu hồi sức'
};

export function inferWebSection(dsp: DspFrame): SongSection {
  if (dsp.songSection) return dsp.songSection;
  if (dsp.dropImpulse > 0.35) return 'drop';
  if (dsp.buildup >= 0.28) return 'buildup';
  if (dsp.energy >= 0.56 && dsp.kick >= 0.32 && (dsp.mid + dsp.presence) * 0.5 >= 0.34) return 'chorus';
  if (dsp.energy < 0.22 && dsp.kick < 0.14) return 'intro';
  if (dsp.kick < 0.12 && dsp.energy < 0.44) return 'breakdown';
  return 'verse';
}

function inferWebArc(dsp: DspFrame, profile: AiGenreProfile, section: SongSection): EmotionalArc {
  if (section === 'drop') {
    const centroid = dsp.spectralCentroid ?? 0.5;
    const lowWeight = (dsp.sub + dsp.kick + dsp.bass) / 3;
    return (profile === 'edm_hard' || centroid < 0.38) && lowWeight > 0.5 ? 'heavy_turn' : 'euphoric_release';
  }
  if (section === 'buildup') return 'tension';
  if (section === 'chorus') return 'euphoric_release';
  if (section === 'breakdown' || section === 'outro') return 'cooldown';
  if (section === 'intro') return 'intro_calm';
  if (dsp.emotionalArc) return dsp.emotionalArc;
  const centroid = dsp.spectralCentroid ?? 0.5;
  const lowWeight = (dsp.sub + dsp.kick + dsp.bass) / 3;
  if (dsp.dropImpulse > 0.35) {
    return (profile === 'edm_hard' || centroid < 0.38) && lowWeight > 0.5 ? 'heavy_turn' : 'euphoric_release';
  }
  if (lowWeight > 0.62 && centroid < 0.37 && profile !== 'ambient') return 'heavy_turn';
  if (dsp.buildup >= 0.32) return 'tension';
  if (dsp.energy >= 0.52) return centroid >= 0.45 ? 'afterglow' : 'warm_rise';
  if (dsp.energy >= 0.28) return 'warm_rise';
  return 'intro_calm';
}

function inferWebMood(dsp: DspFrame, profile: AiGenreProfile, arc: EmotionalArc, section: SongSection): MoodId {
  const c = dsp.spectralCentroid ?? 0.5;
  if (section === 'drop') {
    const sm = dsp.suggestedMood;
    if (sm === 'action' || sm === 'euphoric' || sm === 'dark' || sm === 'cyberpunk') {
      return sm;
    }
    if (arc === 'heavy_turn' || (dsp.sub > 0.7 && c < 0.4)) return 'dark';
    if (profile === 'edm_hard') return dsp.sub > 0.65 && c < 0.44 ? 'dark' : 'action';
    if (profile === 'melodic' && c >= 0.44) return 'euphoric';
    return c >= 0.48 ? 'euphoric' : 'action';
  }
  if (section === 'chorus') {
    // Mood 2.0 Chorus: respect dsp.suggestedMood directly (preserve Dark/Action/Cyberpunk/Retro);
    // only lift Zen -> Euphoric on bright high-energy climax.
    return dsp.suggestedMood === 'zen' || !dsp.suggestedMood ? 'euphoric' : dsp.suggestedMood;
  }
  if (section === 'buildup') {
    return profile === 'ambient' ? 'euphoric' : c > 0.52 ? 'cyberpunk' : 'action';
  }
  if (section === 'breakdown' || section === 'intro' || section === 'outro') {
    return profile === 'edm_hard' && dsp.bass > 0.52 ? 'cyberpunk' : 'zen';
  }
  if (arc === 'heavy_turn') return profile === 'edm_hard' ? 'dark' : 'cyberpunk';
  if (arc === 'euphoric_release') {
    if (profile === 'edm_hard') return dsp.bpm >= 138 ? 'action' : 'cyberpunk';
    return 'euphoric';
  }
  if (arc === 'tension') return profile === 'ambient' ? 'euphoric' : c > 0.55 ? 'cyberpunk' : 'action';
  if (arc === 'intro_calm' || arc === 'cooldown') {
    return profile === 'edm_hard' && dsp.bass > 0.45 ? 'cyberpunk' : 'zen';
  }
  if (profile === 'ambient') return c > 0.54 ? 'euphoric' : 'zen';
  if (profile === 'edm_hard') {
    if (dsp.sub + dsp.bass > 1.05 && c < 0.42) return 'dark';
    return dsp.bpm >= 136 ? 'action' : 'cyberpunk';
  }
  if (dsp.bpm >= 92 && dsp.bpm <= 118 && dsp.mid > 0.42 && dsp.sub < 0.48) return 'retro';
  return dsp.suggestedMood || 'euphoric';
}

export function resolveDropPostFxStyle(postFxMode: PostFxMode, style: DropImpactStyle = 'auto'): PostFxMode {
  if (style === 'laser') return 'drop_laser';
  if (style === 'prism') return 'drop_prism';
  if (style === 'strobe') return 'drop_strobe';
  return DROP_POST_FX_MODES.includes(postFxMode) ? postFxMode : 'drop_warp';
}

function pickPostFxForSection(
  section: SongSection,
  mood: MoodId,
  vramSaver: boolean,
  seed: number,
  centroid = 0.5,
  sub = 0,
  kick = 0,
  profile: AiGenreProfile = 'melodic',
  dropImpactStyle: DropImpactStyle = 'auto'
): PostFxMode {
  let candidate: PostFxMode = 'bloom';
  if (section === 'drop') {
    if (dropImpactStyle !== 'auto') {
      return resolveDropPostFxStyle('drop_warp', dropImpactStyle);
    }
    const heavy = (sub + kick) * 0.5 > 0.72 || profile === 'edm_hard';
    if (mood === 'dark') {
      candidate = (['drop_strobe', 'drop_warp', 'drop_prism'] as const)[seed % 3];
    } else if (mood === 'action') {
      candidate = (['drop_laser', 'drop_strobe', 'drop_warp'] as const)[seed % 3];
    } else if (mood === 'cyberpunk') {
      candidate = (['drop_laser', 'drop_prism', 'drop_warp'] as const)[seed % 3];
    } else if (heavy) {
      candidate = (['drop_laser', 'drop_prism', 'drop_strobe', 'drop_warp'] as const)[seed % 4];
    } else if (vramSaver && seed % 3 === 2) {
      candidate = 'drop_warp';
    } else {
      candidate = (['drop_prism', 'drop_laser', 'drop_warp'] as const)[seed % 3];
    }
  } else if (section === 'chorus') {
    candidate = (mood === 'cyberpunk' || mood === 'dark') && centroid < 0.5 ? 'glitch' : 'bloom';
  } else {
    candidate = mood === 'zen' && vramSaver ? 'clean' : 'bloom';
  }
  return POST_FX_MODES.some((m) => m.id === candidate) ? candidate : 'bloom';
}

function computeSectionDynamics(): { intensity: number; bgBounce: number } {
  // User sliders are strictly manual; AI returns neutral 1.0 markers only.
  return { intensity: 1.0, bgBounce: 1.0 };
}

function pickCuratedShader(mood: MoodId, currentShader: string, vramSaver: boolean, seed: number): string {
  const moodPool = getShadersByMood(mood);
  const basePool = moodPool.length ? moodPool : STARTER_SHADERS;
  const vramPool = vramSaver ? basePool.filter((s) => s.gpuCost !== 'high') : basePool;
  const pool = vramPool.length ? vramPool : basePool;
  const fresh = pool.filter((s) => s.id !== currentShader);
  const target = fresh.length ? fresh : pool;
  return target[Math.abs(seed) % target.length]?.id ?? currentShader;
}

function buildWebAiStatus(): AiModelStatus {
  const activeModel =
    webAiConfig.backend === 'ollama_local'
      ? `${webAiConfig.ollamaModel || 'llama3.2:latest'} (Web Fallback)`
      : webAiConfig.backend === 'embedded_neural'
        ? 'embedded-neural-v1'
        : 'acoustic-10hz';
  return {
    ollamaReachable: false,
    availableModels: ['llama3.2:latest'],
    activeModel,
    cacheHits: webCacheHits,
    totalInferences: webTotalInferences,
    lastLatencyMs: webLastLatencyMs,
    config: { ...webAiConfig }
  };
}

function normalizeDspForIpc(dsp: DspFrame): DspFrame {
  return {
    ...dsp,
    spectralCentroid: Number.isFinite(dsp.spectralCentroid) ? dsp.spectralCentroid : 0.5,
    emotionalArc: dsp.emotionalArc ?? 'intro_calm',
    songSection: dsp.songSection ?? inferWebSection(dsp)
  };
}

/**
 * Zero-latency synchronous Drop burst scene used when a Drop hits while a slow
 * local LLM request is in-flight so the stage explodes on frame 0 without waiting.
 */
export function buildInstantDropDecision(
  dsp: DspFrame,
  currentShader: string,
  profile: AiGenreProfile,
  vramSaver: boolean,
  dropImpactStyle: DropImpactStyle = 'auto'
): AiVjDecision {
  webCursor += 1;
  const arc = inferWebArc(dsp, profile, 'drop');
  const mood = inferWebMood(dsp, profile, arc, 'drop');
  const shaderId = pickCuratedShader(mood, currentShader, vramSaver, webCursor + Math.round(dsp.bpm));
  const palCandidates = MOOD_PALETTE_MAP[mood];
  const rawPal = palCandidates[webCursor % palCandidates.length];
  const paletteInfo = COLOR_PALETTES.find((p) => p.id === rawPal);
  const paletteId = paletteInfo ? paletteInfo.id : 'auto';
  const postFxMode = pickPostFxForSection(
    'drop',
    mood,
    vramSaver,
    webCursor,
    dsp.spectralCentroid ?? 0.5,
    dsp.sub,
    dsp.kick,
    profile,
    dropImpactStyle
  );
  const ovCandidates = SECTION_OVERLAY_MAP.drop;
  const rawOv = ovCandidates[webCursor % ovCandidates.length];
  const ovInfo = OVERLAY_EFFECTS.find((o) => o.id === rawOv);
  const overlayEffect: OverlayEffectId = ovInfo ? ovInfo.id : 'drop_supernova';
  const { intensity, bgBounce } = computeSectionDynamics();
  const palVi = paletteInfo ? paletteInfo.vi : 'Theo cảm xúc';
  return {
    mood,
    shaderId,
    paletteId,
    postFxMode,
    overlayEffect,
    intensity,
    bgBounce,
    arc,
    section: 'drop',
    generator: 'drop-burst-0ms',
    latencyMs: 0.02,
    reasonVi: `${SECTION_REASON_VI.drop} (${Math.round(dsp.bpm)} BPM), phối màu ${palVi}, giữ nguyên thanh kéo`
  };
}

export async function getAiStatus(): Promise<AiModelStatus> {
  if (isTauri()) {
    return invoke<AiModelStatus>('get_ai_status');
  }
  return buildWebAiStatus();
}

export async function setAiConfig(config: AiEngineConfig): Promise<AiModelStatus> {
  if (isTauri()) {
    return invoke<AiModelStatus>('set_ai_config', { config });
  }
  webAiConfig = { ...config };
  return buildWebAiStatus();
}

export async function wakeLocalOllama(): Promise<AiModelStatus> {
  if (isTauri()) {
    return invoke<AiModelStatus>('wake_local_ollama');
  }
  return buildWebAiStatus();
}

export async function requestAiScene(
  dsp: DspFrame,
  currentShader: string,
  dropImpactStyle: DropImpactStyle = 'auto'
): Promise<AiVjDecision> {
  if (isTauri()) {
    const res = await invoke<AiVjDecision>('request_ai_scene', {
      dsp: normalizeDspForIpc(dsp),
      currentShader
    });
    if (res.section === 'drop' && dropImpactStyle !== 'auto') {
      return {
        ...res,
        postFxMode: resolveDropPostFxStyle(res.postFxMode, dropImpactStyle)
      };
    }
    return res;
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  webTotalInferences += 1;
  webCursor += 1;

  const isEmbedded = webAiConfig.backend === 'embedded_neural';
  const profile = webAiConfig.profile;
  const section = inferWebSection(dsp);
  const arc = inferWebArc(dsp, profile, section);
  const mood = inferWebMood(dsp, profile, arc, section);
  const bpmQ = Math.round(dsp.bpm / 8);
  const eQ = Math.round(dsp.energy * 5);
  const cQ = Math.round((dsp.spectralCentroid ?? 0.5) * 4);
  const dQ = section === 'drop' || dsp.dropImpulse > 0.4 ? 1 : 0;
  const cacheKey = `${webAiConfig.backend}:${profile}:${section}:${mood}:${arc}:${bpmQ}:${eQ}:${cQ}:${dQ}:${webAiConfig.vramSaver ? 1 : 0}`;

  const shaderId = pickCuratedShader(mood, currentShader, webAiConfig.vramSaver, webCursor + bpmQ + eQ);
  const cached = webDecisionCache.get(cacheKey);
  if (cached && section !== 'drop') {
    webCacheHits += 1;
    const dtMs = Math.max(0.02, Math.round(((typeof performance !== 'undefined' ? performance.now() : 0) - t0) * 100) / 100);
    webLastLatencyMs = dtMs;
    return {
      ...cached,
      shaderId,
      generator: isEmbedded ? 'embedded-neural-web' : 'acoustic-cache',
      latencyMs: dtMs
    };
  }

  const palCandidates = MOOD_PALETTE_MAP[mood];
  const palSeed = isEmbedded
    ? webCursor + Math.round((dsp.spectralCentroid ?? 0.5) * 10 + dsp.sub * 7)
    : webCursor;
  const rawPal = palCandidates[palSeed % palCandidates.length];
  const paletteInfo = COLOR_PALETTES.find((p) => p.id === rawPal);
  const paletteId = paletteInfo ? paletteInfo.id : 'auto';

  const postFxMode = pickPostFxForSection(
    section,
    mood,
    webAiConfig.vramSaver,
    webCursor,
    dsp.spectralCentroid ?? 0.5,
    dsp.sub,
    dsp.kick,
    profile,
    dropImpactStyle
  );

  const secOverlays = SECTION_OVERLAY_MAP[section] ?? MOOD_OVERLAY_MAP[mood];
  const ovSeed = isEmbedded
    ? webCursor + Math.round(dsp.energy * 8 + dsp.kick * 5)
    : webCursor;
  const rawOv = secOverlays[ovSeed % secOverlays.length];
  const ovInfo = OVERLAY_EFFECTS.find((o) => o.id === rawOv);
  const overlayEffect: OverlayEffectId = ovInfo ? ovInfo.id : 'neon_glow';

  const { intensity, bgBounce } = computeSectionDynamics();

  const profileVi = profile === 'melodic' ? 'Melodic' : profile === 'edm_hard' ? 'EDM/Hard' : 'Ambient';
  const palVi = paletteInfo ? paletteInfo.vi : 'Theo cảm xúc';
  const reasonVi = isEmbedded
    ? `[AI Neural] ${SECTION_REASON_VI[section]}, ${ARC_REASON_VI[arc]} (${Math.round(dsp.bpm)} BPM, ${profileVi}), phối màu ${palVi}, giữ nguyên thanh kéo`
    : `${SECTION_REASON_VI[section]}, ${ARC_REASON_VI[arc]} (${Math.round(dsp.bpm)} BPM, ${profileVi}), phối màu ${palVi}, giữ nguyên thanh kéo`;

  const coreDecision: Omit<AiVjDecision, 'shaderId' | 'generator' | 'latencyMs'> = {
    mood,
    paletteId,
    postFxMode,
    overlayEffect,
    intensity,
    bgBounce,
    arc,
    section,
    reasonVi
  };

  if (webDecisionCache.size >= 64) {
    const oldest = webDecisionCache.keys().next().value;
    if (oldest !== undefined) webDecisionCache.delete(oldest);
  }
  webDecisionCache.set(cacheKey, coreDecision);

  const dtMs = Math.max(0.04, Math.round(((typeof performance !== 'undefined' ? performance.now() : 0) - t0) * 100) / 100);
  webLastLatencyMs = dtMs;

  return {
    ...coreDecision,
    shaderId,
    generator: isEmbedded ? 'embedded-neural-web' : 'acoustic-10hz',
    latencyMs: dtMs
  };
}

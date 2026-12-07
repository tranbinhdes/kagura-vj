// Canonical shared contract for KAGURA VJ. All modules import from here.

export type MoodId = 'zen' | 'cyberpunk' | 'action' | 'euphoric' | 'dark' | 'retro';
export type AudioSourceMode = 'loopback' | 'external' | 'demo' | 'mixset';
export type TransitionType = 'crossfade' | 'hardcut' | 'mangawipe';
export type PostFxMode =
  | 'bloom'
  | 'clean'
  | 'glitch'
  | 'kaleidoscope'
  | 'anime_cel'
  | 'drop_warp'
  | 'drop_laser'
  | 'drop_prism'
  | 'drop_strobe';
export type DropImpactStyle = 'auto' | 'laser' | 'prism' | 'strobe';
export type OverlayGroup = 'neon' | 'kinetic' | 'zen' | 'fx3d' | 'drop';
export type CssVisualEngineMode = 'auto' | 'subtle' | 'off';
export type GpuCost = 'low' | 'med' | 'high';

export type EmotionalArc =
  | 'intro_calm'
  | 'warm_rise'
  | 'tension'
  | 'euphoric_release'
  | 'afterglow'
  | 'heavy_turn'
  | 'cooldown';

export type SongSection =
  | 'intro'
  | 'verse'
  | 'breakdown'
  | 'buildup'
  | 'drop'
  | 'chorus'
  | 'outro';

export type AiGenreProfile = 'melodic' | 'edm_hard' | 'ambient';
export type AiBackendMode = 'embedded_neural' | 'acoustic_fast' | 'ollama_local';

export interface AiEngineConfig {
  backend: AiBackendMode;
  profile: AiGenreProfile;
  ollamaModel: string;
  vramSaver: boolean;
  autoCoPilot: boolean;
}

export interface AiModelStatus {
  ollamaReachable: boolean;
  availableModels: string[];
  activeModel: string;
  cacheHits: number;
  totalInferences: number;
  lastLatencyMs: number;
  config: AiEngineConfig;
}

export interface AiVjDecision {
  mood: MoodId;
  shaderId: string;
  paletteId: string;
  postFxMode: PostFxMode;
  overlayEffect: OverlayEffectId;
  intensity: number;
  bgBounce: number;
  arc: EmotionalArc;
  section?: SongSection;
  generator: string;
  latencyMs: number;
  reasonVi: string;
}

export type CrowdHypeId =
  | 'countdown_drop'
  | 'hands_up'
  | 'jump'
  | 'make_noise'
  | 'whiteout_strobe'
  | 'sakura_burst'
  | 'katana_slash'
  | 'domain_darken'
  | 'speedline_hyper'
  | 'dj_shoutout'
  | 'encore'
  | 'laser_fan_drop'
  | 'shockwave_drop';

export interface DspFrame {
  time: number; // seconds
  bpm: number;
  beatPhase: number; // 0..1
  barPhase: number; // 0..1
  beatCount: number;
  sub: number; // 0..1 band energies
  kick: number;
  bass: number;
  lowMid: number;
  mid: number;
  presence: number;
  air: number;
  energy: number;
  beatPulse: number; // 0..1 decaying impulse on beat
  buildup: number; // 0..1
  dropImpulse: number; // 0..1 decaying impulse on drop
  suggestedMood: MoodId;
  confidence: number; // 0..1
  spectralCentroid?: number; // 0..1
  emotionalArc?: EmotionalArc;
  songSection?: SongSection;
  spectrum64?: number[]; // 64 log-spaced AE spectrum bands (20 Hz..16 kHz)
  peakHold64?: number[]; // 64 peak-hold caps
  speedDrive?: number; // 0..1 smoothed Kick+Buildup drive for AE Timewarp
}

export interface ShaderMeta {
  id: string;
  name: string;
  jpName: string;
  mood: MoodId;
  gpuCost: GpuCost;
  fragmentSource: string; // GLSL ES 3.00 fragment shader body (see Uniform Contract v0.1)
}

export type OverlayDisplayMode = 'text' | 'logo';

export type OverlayEffectId =
  // Neon / Glitch (16)
  | 'neon_glow' | 'glitch_rgb' | 'cyber_flicker' | 'scanline_holo' | 'chromatic_pulse' | 'datamosh_jitter'
  | 'plasma_arc' | 'cyber_barcode' | 'rgb_prism_split' | 'neon_tube_flicker' | 'vhs_tracking_tear'
  | 'pixel_sort_glitch' | 'aurora_shimmer' | 'laser_scan_grid' | 'toxic_acid_glow' | 'binary_matrix'
  // Kinetic / Bounce (16)
  | 'beat_bounce' | 'bass_squash' | 'orbit_spin' | 'wave_ribbon' | 'zoom_punch' | 'marquee_scroll'
  | 'elastic_spring' | 'pendulum_swing' | 'equalizer_columns' | 'spiral_vortex_in' | 'double_vision_shake'
  | 'gravity_slam' | 'turntable_scratch' | 'accordion_stretch' | 'heartbeat_ekg' | 'sonic_ripple_echo'
  // Zen / Calligraphy (14)
  | 'sumie_brush' | 'secret_sky_float' | 'sakura_drift' | 'ink_wash_fade' | 'vertical_tategaki' | 'moonlight_glow'
  | 'kintsugi_gold' | 'torii_crimson_seal' | 'bamboo_wind_sway' | 'water_mirror_reflection'
  | 'firefly_lanterns' | 'origami_fold' | 'starlight_constellation' | 'autumn_momiji_fall'
  // 3D / Explosive (18)
  | 'spin_3d_y' | 'flip_3d_x' | 'extrude_3d_cube' | 'beat_stomp_3d' | 'cyber_glitch_slice'
  | 'vortex_3d_spiral' | 'hologram_tilt_3d' | 'shatter_drop' | 'laser_trace' | 'mirror_prism_3d'
  | 'gyro_rings_3d' | 'crystal_facets_3d' | 'infinity_tunnel_3d' | 'carousel_orbit_3d'
  | 'origami_prism_3d' | 'neon_wireframe_depth' | 'starfield_warp_3d' | 'chrome_bevel_3d'
  // Drop impact (14)
  | 'drop_supernova' | 'drop_bass_cannon' | 'drop_lightning_storm' | 'drop_laser_cage'
  | 'drop_seismic_quake' | 'drop_hyper_warp' | 'drop_katana_blitz' | 'drop_vortex_nova'
  | 'drop_prism_cannon' | 'drop_cyber_overload' | 'drop_phoenix_flare' | 'drop_sonic_boom'
  | 'drop_atomic_pulse' | 'drop_meteor_shower'
  // STMPD RCRDS Mainstage Collection (28)
  | 'stmpd_plus_frame' | 'stmpd_chrome_sweep' | 'stmpd_anamorphic_cut' | 'stmpd_led_dotmatrix'
  | 'stmpd_laser_crosshair' | 'stmpd_signal_tear' | 'stmpd_swiss_stack' | 'stmpd_brutalist_stamp'
  | 'stmpd_horizon_mirror' | 'stmpd_chevron_rush' | 'stmpd_sub_breathe' | 'stmpd_ticker_hud'
  | 'stmpd_minimal_outline' | 'stmpd_glass_refract' | 'stmpd_moire_halo' | 'stmpd_topo_wave'
  | 'stmpd_obsidian_glow' | 'stmpd_monolith_slab' | 'stmpd_tunnel_echo' | 'stmpd_prism_bars'
  | 'stmpd_steel_bevel' | 'stmpd_grid_extrude' | 'stmpd_wireframe_cage' | 'stmpd_stadium_strobe'
  | 'stmpd_shock_ring' | 'stmpd_garrix_burst' | 'stmpd_mainstage_bars' | 'stmpd_apex_impact'
  // Modern 2026 Curated Collection (11 — replacing legacy vertical & dated glitch effects)
  | 'modern_liquid_glass' | 'modern_kinetic_split' | 'modern_velvet_halo' | 'modern_titanium_edge'
  | 'modern_spotlight_sweep' | 'modern_pulse_underline' | 'modern_orbit_halo' | 'modern_mirror_deck'
  | 'modern_prism_frame' | 'modern_sub_shock' | 'modern_studio_clean';

export interface OverlayPreset {
  id: string;
  name: string;
  mood?: MoodId;
  displayMode?: OverlayDisplayMode; // 'text' (default) | 'logo' — mutually exclusive on stage!
  text: string;
  subtext: string;
  textScale?: number; // 0.35..2.5 (1.0 = 100%)
  logoDataUrl?: string;
  logoScale: number; // 0.25..2.5 (1.0 = 100%)
  effect: OverlayEffectId;
  affectedByPostFX: boolean;
  audioReactive: boolean;
  enabled: boolean;
}

export interface OverlayBrandSnapshot {
  displayMode: OverlayDisplayMode;
  text: string;
  subtext: string;
  textScale: number;
  logoDataUrl?: string;
  logoScale: number;
}

export interface MotionSpeedState {
  baseSpeed: number; // 0.25..2.0 (1.0 = 100%)
  beatSpeedSync: boolean; // dynamically speed up & slow down shaders with music (AE Timewarp)
  speedReact: number; // 0..2.0 (strength of musical speed modulation)
}

export interface AdaptiveQualityState {
  mode: 'auto' | 'suggest' | 'manual';
  igpuMode: boolean;
  renderScale: 1 | 0.67 | 0.5;
  targetFps: 60 | 30;
  postFxEnabled: boolean;
  currentFps: number;
  suggestion?: string;
}

export interface ActiveTrigger {
  id: CrowdHypeId;
  startedAt: number; // performance.now() timestamp in ms
}

export interface StageState {
  mood: MoodId;
  moodPinned: boolean;
  autoCycle: boolean; // bar-quantized shader cycling within the current mood
  paletteId: string; // 'auto' (follow mood) or a COLOR_PALETTES id
  hueShift: number; // degrees, -180..180
  postFxMode: PostFxMode;
  shaderId: string;
  transition: TransitionType;
  intensity: number; // 0.2..1.5
  audioSensitivity: number; // 0.2..2.5 (background & post-FX audio sensitivity)
  textSensitivity: number; // 0..2.5 (dedicated text/logo beat-bounce sensitivity)
  bgBounce: number; // 0..2.0 (how strongly background zooms/sways/pulses to the beat)
  bgRelease?: number; // 0.15..1.20s (how slowly the visual punch glides back after each hit)
  aiBgBounce?: boolean; // when true, pure 64-band FFT spectrum analyzer modulates bgBounce
  aiTextBounce?: boolean; // when true, pure 64-band FFT spectrum analyzer modulates Text/Logo bounce
  aiTransition?: boolean; // when true, AI automatically picks crossfade / hardcut / mangawipe per energy
  aiPostFx?: boolean; // when true, AI automatically switches Post-FX on drops/climaxes
  aiAutoHype?: boolean; // when true, AI automatically fires Crowd Hype bursts on drops
  dropImpactStyle?: DropImpactStyle;
  safeStrobe: boolean; // true => <=3Hz, false => <=10Hz
  blackout: boolean;
  blackoutFade: boolean;
  activeTriggers: ActiveTrigger[];
  overlay: OverlayPreset;
  aiOverlayPresetSync: boolean; // sync overlay effect preset when Mood changes (keeps brand text/logo)
  overlayAutoCycle: boolean; // automatically cycle text/logo overlay effects on bar/drop
  overlayCycleScope: 'all' | 'group';
  overlayCycleBars: 4 | 8;
  motion: MotionSpeedState;
  cssEngineMode?: CssVisualEngineMode;
  adaptive: AdaptiveQualityState;
  shoutoutText: string;
}

export interface UserScenePreset {
  id: string;
  name: string;
  builtIn?: boolean;
  mood: MoodId;
  moodPinned: boolean;
  shaderId: string;
  paletteId: string;
  hueShift: number;
  postFxMode: PostFxMode;
  transition: TransitionType;
  intensity: number;
  audioSensitivity: number;
  textSensitivity: number;
  bgBounce: number;
  aiBgBounce: boolean;
  autoCycle: boolean;
  aiOverlayPresetSync: boolean;
  overlayAutoCycle: boolean;
  overlayCycleScope: 'all' | 'group';
  overlayCycleBars: 4 | 8;
  overlay: OverlayPreset;
  motion: MotionSpeedState;
  cssEngineMode?: CssVisualEngineMode;
}

export interface KaguraUserProfile {
  version: 1;
  updatedAt: number;
  stage: StageState;
  overlayPresets: OverlayPreset[];
  overlayPresetIndex: number;
  scenePresets: UserScenePreset[];
  activeScenePresetId: string | null;
  savedOverlayBrand?: OverlayBrandSnapshot;
  aiConfig: AiEngineConfig;
  uiLang?: 'vi' | 'en';
  audioPrefs: {
    mode: AudioSourceMode;
    deviceId: string;
    loopbackDeviceId: string;
    demoAudible: boolean;
  };
}

export interface DisplayInfo {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  primary: boolean;
}

// Message sent over the Control Deck -> Stage Output Tauri IPC / BroadcastChannel.
export type StageMessage =
  | { type: 'frame'; dsp: DspFrame }
  | { type: 'state'; state: StageState }
  | { type: 'blackout'; on: boolean }
  | { type: 'toggle-fullscreen' }
  | { type: 'stage-status'; open: boolean; fullscreen: boolean };

export type RustAudioMode = 'demo' | 'loopback' | 'external';

export interface RustAudioDeviceInfo {
  id: string;
  label: string;
  kind: 'loopback' | 'input';
  isDefault: boolean;
}

export interface AudioEngineStatus {
  running: boolean;
  mode: RustAudioMode | null;
  deviceId: string | null;
  sampleRate: number;
  backend: string;
}

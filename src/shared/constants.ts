import type { CrowdHypeId, MoodId, OverlayEffectId, OverlayGroup, OverlayPreset, PostFxMode, StageState, UserScenePreset } from './types';
export type { OverlayGroup } from './types';

export const APP_VERSION = '2.5.2';

export type RGB = [number, number, number]; // 0..1

export interface MoodInfo {
  id: MoodId;
  key: string; // hotkey 1..6
  en: string;
  vi: string;
  palette: [RGB, RGB, RGB, RGB, RGB]; // Secret Sky-inspired 5-colour palettes
}

const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255
];

export const MOODS: MoodInfo[] = [
  { id: 'zen', key: '1', en: 'Zen / Chill', vi: 'Thư thái',
    palette: [hex('#0b1d3a'), hex('#5aa9e6'), hex('#bfe3ff'), hex('#ffc2d9'), hex('#fff4e6')] },
  { id: 'cyberpunk', key: '2', en: 'Cyberpunk / Neo-Tokyo', vi: 'Neo-Tokyo',
    palette: [hex('#07021a'), hex('#ff2e97'), hex('#00e5ff'), hex('#7a2cff'), hex('#f5f0ff')] },
  { id: 'action', key: '3', en: 'Action / Hype', vi: 'Hành động',
    palette: [hex('#12060a'), hex('#ff3b30'), hex('#ffb300'), hex('#fff7d6'), hex('#ffffff')] },
  { id: 'euphoric', key: '4', en: 'Euphoric / Anime OP', vi: 'Thăng hoa',
    palette: [hex('#2a1b6e'), hex('#6fb7ff'), hex('#ffb3d1'), hex('#ffe9a8'), hex('#ffffff')] },
  { id: 'dark', key: '5', en: 'Dark / Phonk', vi: 'U tối',
    palette: [hex('#050407'), hex('#8c0f1d'), hex('#2b1a3a'), hex('#c9c9d1'), hex('#ff2740')] },
  { id: 'retro', key: '6', en: 'Retro / City Pop 80s', vi: 'City Pop 80s',
    palette: [hex('#1a0b3b'), hex('#ff6ec7'), hex('#ffb86b'), hex('#4df2e0'), hex('#fff1f8')] }
];

export type TriggerKind = 'oneshot' | 'hold' | 'toggle';

export interface CrowdHypeInfo {
  id: CrowdHypeId;
  key: string; // pad hotkey (lowercase)
  en: string;
  jp: string;
  durationMs: number; // 0 for hold/toggle
  kind: TriggerKind;
}

// Pad grid: Q W E R / A S D F / G H J K L
export const CROWD_HYPE_TRIGGERS: CrowdHypeInfo[] = [
  { id: 'countdown_drop', key: 'q', en: '3-2-1 DROP', jp: 'カウントダウン', durationMs: 3200, kind: 'oneshot' },
  { id: 'hands_up', key: 'w', en: 'HANDS UP', jp: '手を上げろ!', durationMs: 3000, kind: 'oneshot' },
  { id: 'jump', key: 'e', en: 'JUMP!', jp: '跳べ!', durationMs: 2500, kind: 'oneshot' },
  { id: 'make_noise', key: 'r', en: 'MAKE SOME NOISE', jp: '声を出せ!', durationMs: 3000, kind: 'oneshot' },
  { id: 'whiteout_strobe', key: 'a', en: 'WHITE-OUT / STROBE', jp: 'ホワイトアウト', durationMs: 0, kind: 'hold' },
  { id: 'sakura_burst', key: 's', en: 'SAKURA BURST', jp: '桜吹雪', durationMs: 4000, kind: 'oneshot' },
  { id: 'katana_slash', key: 'd', en: 'KATANA SLASH', jp: '一閃', durationMs: 900, kind: 'oneshot' },
  { id: 'domain_darken', key: 'f', en: 'DOMAIN EXPANSION', jp: '領域展開', durationMs: 0, kind: 'toggle' },
  { id: 'speedline_hyper', key: 'g', en: 'HYPERDRIVE', jp: '集中線', durationMs: 0, kind: 'hold' },
  { id: 'dj_shoutout', key: 'h', en: 'DJ SHOUTOUT', jp: 'シャウトアウト', durationMs: 4000, kind: 'oneshot' },
  { id: 'encore', key: 'j', en: 'ENCORE', jp: 'アンコール!', durationMs: 0, kind: 'toggle' },
  { id: 'laser_fan_drop', key: 'k', en: 'LASER FAN DROP', jp: 'レーザー砲', durationMs: 3500, kind: 'oneshot' },
  { id: 'shockwave_drop', key: 'l', en: 'SHOCKWAVE DROP', jp: '衝撃波', durationMs: 2800, kind: 'oneshot' }
];

export const STARTER_OVERLAY_PRESETS: OverlayPreset[] = [
  { id: 'neon_opening', name: 'Neon Opening', mood: 'retro', displayMode: 'text', text: 'DJ KAGURA', subtext: 'TOKYO NIGHT', textScale: 1, logoScale: 1, effect: 'neon_glow',
    affectedByPostFX: false, audioReactive: true, enabled: true },
  { id: 'sumie', name: 'Sumi-e Ink', mood: 'zen', displayMode: 'text', text: 'DJ KAGURA', subtext: 'ZEN GARDEN', textScale: 1, logoScale: 1, effect: 'sumie_brush',
    affectedByPostFX: false, audioReactive: true, enabled: true },
  { id: 'glitch_tag', name: 'Glitch Tag', mood: 'cyberpunk', displayMode: 'text', text: 'DJ KAGURA', subtext: 'CYBER DISTRICT', textScale: 1, logoScale: 1, effect: 'glitch_rgb',
    affectedByPostFX: true, audioReactive: true, enabled: true },
  { id: 'beat_pop', name: 'Beat Pop', mood: 'action', displayMode: 'text', text: 'DJ KAGURA', subtext: 'MAX IMPACT', textScale: 1, logoScale: 1, effect: 'beat_stomp_3d',
    affectedByPostFX: false, audioReactive: true, enabled: true },
  { id: 'secret_sky', name: 'Secret Sky Float', mood: 'euphoric', displayMode: 'text', text: 'DJ KAGURA', subtext: 'SECRET SKY', textScale: 1, logoScale: 1, effect: 'secret_sky_float',
    affectedByPostFX: false, audioReactive: true, enabled: true },
  { id: 'void_pulse', name: 'Void Pulse', mood: 'dark', displayMode: 'text', text: 'DJ KAGURA', subtext: 'VOID PULSE', textScale: 1, logoScale: 1, effect: 'chromatic_pulse',
    affectedByPostFX: false, audioReactive: true, enabled: true }
];

export const MOOD_PALETTE_MAP: Record<MoodId, readonly string[]> = {
  zen: ['ukiyoe', 'ghibli', 'stmpd_chrome', 'secret_sky'],
  cyberpunk: ['stmpd_chrome', 'edgerunners', 'stmpd_acid', 'shibuya_rain'],
  action: ['stmpd_crimson', 'hinokami', 'stmpd_acid', 'akira'],
  euphoric: ['stmpd_chrome', 'secret_sky', 'shinkai', 'aurora'],
  dark: ['stmpd_crimson', 'hollow_purple', 'stmpd_chrome', 'eclipse'],
  retro: ['citypop84', 'stmpd_chrome', 'vaporwave', 'kintsugi']
};

export const MOOD_OVERLAY_MAP: Record<MoodId, readonly OverlayEffectId[]> = {
  zen: ['stmpd_minimal_outline', 'stmpd_moire_halo', 'secret_sky_float', 'sumie_brush'],
  cyberpunk: ['stmpd_plus_frame', 'stmpd_chrome_sweep', 'stmpd_laser_crosshair', 'neon_glow'],
  action: ['stmpd_apex_impact', 'stmpd_garrix_burst', 'stmpd_mainstage_bars', 'beat_stomp_3d'],
  euphoric: ['stmpd_anamorphic_cut', 'stmpd_horizon_mirror', 'secret_sky_float', 'wave_ribbon'],
  dark: ['stmpd_monolith_slab', 'stmpd_obsidian_glow', 'stmpd_shock_ring', 'laser_trace'],
  retro: ['stmpd_ticker_hud', 'stmpd_steel_bevel', 'neon_glow', 'extrude_3d_cube']
};

export interface OverlayEffectInfo {
  id: OverlayEffectId;
  group: OverlayGroup;
  en: string;
  vi: string;
  defaultPostFx: boolean;
}

export const OVERLAY_GROUPS: Array<{ id: OverlayGroup; en: string; vi: string }> = [
  { id: 'neon', en: 'Neon / Glitch', vi: 'Neon / Nhiễu' },
  { id: 'kinetic', en: 'Kinetic / Bounce', vi: 'Chuyển động / Nảy' },
  { id: 'zen', en: 'Zen / Calligraphy', vi: 'Thiền / Thư pháp' },
  { id: 'fx3d', en: '3D / Explosive', vi: '3D / Bùng nổ' },
  { id: 'drop', en: 'Drop impact', vi: 'Nổi bật cho Drop' }
];

export const OVERLAY_EFFECTS: OverlayEffectInfo[] = [
  // Neon / Glitch (16)
  { id: 'neon_glow', group: 'neon', en: 'Neon Glow', vi: 'Neon phát sáng', defaultPostFx: false },
  { id: 'glitch_rgb', group: 'neon', en: 'Glitch RGB', vi: 'Nhiễu RGB', defaultPostFx: true },
  { id: 'cyber_flicker', group: 'neon', en: 'Cyber Flicker', vi: 'Chập chờn cyber', defaultPostFx: false },
  { id: 'scanline_holo', group: 'neon', en: 'Scanline Hologram', vi: 'Hologram quét dòng', defaultPostFx: true },
  { id: 'chromatic_pulse', group: 'neon', en: 'Chromatic Pulse', vi: 'Xung sắc sai', defaultPostFx: false },
  { id: 'modern_liquid_glass', group: 'neon', en: 'Liquid Glass', vi: 'Kính lỏng 2026', defaultPostFx: false },
  { id: 'plasma_arc', group: 'neon', en: 'Plasma Arc', vi: 'Hồ quang plasma', defaultPostFx: false },
  { id: 'cyber_barcode', group: 'neon', en: 'Cyber Scan Frame', vi: 'Khung quét cyber', defaultPostFx: false },
  { id: 'rgb_prism_split', group: 'neon', en: 'RGB Prism Split', vi: 'Tách lăng kính RGB', defaultPostFx: true },
  { id: 'neon_tube_flicker', group: 'neon', en: 'Neon Tube Flicker', vi: 'Đèn ống neon', defaultPostFx: false },
  { id: 'modern_kinetic_split', group: 'neon', en: 'Kinetic Split', vi: 'Tách quang học động', defaultPostFx: false },
  { id: 'modern_velvet_halo', group: 'neon', en: 'Velvet Halo', vi: 'Hào quang nhung', defaultPostFx: false },
  { id: 'aurora_shimmer', group: 'neon', en: 'Aurora Shimmer', vi: 'Ánh cực quang', defaultPostFx: false },
  { id: 'laser_scan_grid', group: 'neon', en: 'Laser Scan Grid', vi: 'Lưới quét laser', defaultPostFx: false },
  { id: 'modern_titanium_edge', group: 'neon', en: 'Titanium Edge', vi: 'Ánh kim Titan', defaultPostFx: false },
  { id: 'modern_spotlight_sweep', group: 'neon', en: 'Spotlight Sweep', vi: 'Quét đèn sân khấu', defaultPostFx: false },
  // Kinetic / Bounce (16)
  { id: 'beat_bounce', group: 'kinetic', en: 'Beat Bounce', vi: 'Nảy theo beat', defaultPostFx: false },
  { id: 'bass_squash', group: 'kinetic', en: 'Bass Squash', vi: 'Ép theo bass', defaultPostFx: false },
  { id: 'orbit_spin', group: 'kinetic', en: 'Orbit Spin', vi: 'Xoay quỹ đạo', defaultPostFx: false },
  { id: 'wave_ribbon', group: 'kinetic', en: 'Wave Ribbon', vi: 'Dải sóng', defaultPostFx: false },
  { id: 'zoom_punch', group: 'kinetic', en: 'Zoom Punch', vi: 'Phóng đập', defaultPostFx: false },
  { id: 'modern_pulse_underline', group: 'kinetic', en: 'Pulse Underline', vi: 'Thanh nhịp tối giản', defaultPostFx: false },
  { id: 'elastic_spring', group: 'kinetic', en: 'Elastic Spring', vi: 'Đàn hồi lò xo', defaultPostFx: false },
  { id: 'modern_orbit_halo', group: 'kinetic', en: 'Orbit Halo', vi: 'Vòng quỹ đạo tinh tế', defaultPostFx: false },
  { id: 'equalizer_columns', group: 'kinetic', en: 'Kinetic Wave Pulse', vi: 'Nhịp sóng chữ', defaultPostFx: false },
  { id: 'spiral_vortex_in', group: 'kinetic', en: 'Spiral Vortex In', vi: 'Xoáy tụ tâm', defaultPostFx: false },
  { id: 'modern_mirror_deck', group: 'kinetic', en: 'Mirror Deck', vi: 'Gương sàn sân khấu', defaultPostFx: false },
  { id: 'gravity_slam', group: 'kinetic', en: 'Gravity Slam', vi: 'Rơi dội trọng lực', defaultPostFx: false },
  { id: 'modern_prism_frame', group: 'kinetic', en: 'Prism Frame', vi: 'Khung lăng kính 2026', defaultPostFx: false },
  { id: 'modern_sub_shock', group: 'kinetic', en: 'Sub Shockwave', vi: 'Sóng xung kích Sub', defaultPostFx: false },
  { id: 'heartbeat_ekg', group: 'kinetic', en: 'Heartbeat EKG', vi: 'Nhịp tim EKG', defaultPostFx: false },
  { id: 'sonic_ripple_echo', group: 'kinetic', en: 'Sonic Ripple Echo', vi: 'Vòng sóng âm thanh', defaultPostFx: false },
  // Zen / Calligraphy (14)
  { id: 'sumie_brush', group: 'zen', en: 'Sumi-e Brush', vi: 'Nét cọ mực', defaultPostFx: false },
  { id: 'secret_sky_float', group: 'zen', en: 'Secret Sky Float', vi: 'Lơ lửng Secret Sky', defaultPostFx: false },
  { id: 'sakura_drift', group: 'zen', en: 'Sakura Drift', vi: 'Cánh anh đào trôi', defaultPostFx: false },
  { id: 'ink_wash_fade', group: 'zen', en: 'Ink Wash Fade', vi: 'Loang mực', defaultPostFx: false },
  { id: 'modern_studio_clean', group: 'zen', en: 'Studio Clean', vi: 'Tối giản Studio', defaultPostFx: false },
  { id: 'moonlight_glow', group: 'zen', en: 'Moonlight Glow', vi: 'Ánh trăng', defaultPostFx: false },
  { id: 'kintsugi_gold', group: 'zen', en: 'Kintsugi Gold', vi: 'Vết vàng Kintsugi', defaultPostFx: false },
  { id: 'torii_crimson_seal', group: 'zen', en: 'Torii Crimson Seal', vi: 'Ấn triện cổng Torii', defaultPostFx: false },
  { id: 'bamboo_wind_sway', group: 'zen', en: 'Bamboo Wind Sway', vi: 'Trúc đung đưa gió', defaultPostFx: false },
  { id: 'water_mirror_reflection', group: 'zen', en: 'Water Mirror Reflection', vi: 'Soi bóng mặt nước', defaultPostFx: false },
  { id: 'firefly_lanterns', group: 'zen', en: 'Firefly Lanterns', vi: 'Đom đóm hoa đăng', defaultPostFx: false },
  { id: 'origami_fold', group: 'zen', en: 'Origami Fold', vi: 'Nếp gấp Origami', defaultPostFx: false },
  { id: 'starlight_constellation', group: 'zen', en: 'Starlight Constellation', vi: 'Chòm sao đêm', defaultPostFx: false },
  { id: 'autumn_momiji_fall', group: 'zen', en: 'Autumn Momiji Fall', vi: 'Lá phong thu rơi', defaultPostFx: false },
  // 3D / Explosive (18)
  { id: 'spin_3d_y', group: 'fx3d', en: '3D Spin Y', vi: 'Xoay tròn 3D ngang', defaultPostFx: false },
  { id: 'flip_3d_x', group: 'fx3d', en: '3D Flip X', vi: 'Lật 3D dọc theo nhịp', defaultPostFx: false },
  { id: 'extrude_3d_cube', group: 'fx3d', en: '3D Neon Extrude', vi: 'Chữ khối 3D nổi', defaultPostFx: false },
  { id: 'beat_stomp_3d', group: 'fx3d', en: 'Beat Stomp 3D', vi: 'Đập 3D theo nhịp', defaultPostFx: false },
  { id: 'cyber_glitch_slice', group: 'fx3d', en: 'Cyber Glitch Slice', vi: 'Cắt nhiễu 3D RGB', defaultPostFx: true },
  { id: 'vortex_3d_spiral', group: 'fx3d', en: '3D Vortex Spiral', vi: 'Xoáy 3D hút tâm', defaultPostFx: false },
  { id: 'hologram_tilt_3d', group: 'fx3d', en: '3D Hologram Tilt', vi: 'Nghiêng 3D Hologram', defaultPostFx: true },
  { id: 'shatter_drop', group: 'fx3d', en: 'Drop Shatter', vi: 'Vỡ mảnh khi Drop', defaultPostFx: false },
  { id: 'laser_trace', group: 'fx3d', en: 'Laser Outline Trace', vi: 'Vẽ tia laser', defaultPostFx: false },
  { id: 'mirror_prism_3d', group: 'fx3d', en: '3D Prism Echo', vi: 'Phản chiếu lăng kính 3D', defaultPostFx: false },
  { id: 'gyro_rings_3d', group: 'fx3d', en: '3D Gyro Rings', vi: 'Vòng con quay 3D', defaultPostFx: false },
  { id: 'crystal_facets_3d', group: 'fx3d', en: '3D Crystal Facets', vi: 'Mặt cắt pha lê 3D', defaultPostFx: false },
  { id: 'infinity_tunnel_3d', group: 'fx3d', en: '3D Infinity Tunnel', vi: 'Đường hầm vô cực 3D', defaultPostFx: false },
  { id: 'carousel_orbit_3d', group: 'fx3d', en: '3D Carousel Orbit', vi: 'Vòng xoay 3D', defaultPostFx: false },
  { id: 'origami_prism_3d', group: 'fx3d', en: '3D Origami Prism', vi: 'Lăng trụ Origami 3D', defaultPostFx: false },
  { id: 'neon_wireframe_depth', group: 'fx3d', en: 'Neon Wireframe Depth', vi: 'Khung dây neon 3D', defaultPostFx: false },
  { id: 'starfield_warp_3d', group: 'fx3d', en: '3D Starfield Warp', vi: 'Xuyên không gian sao 3D', defaultPostFx: false },
  { id: 'chrome_bevel_3d', group: 'fx3d', en: '3D Chrome Bevel', vi: 'Viền kim loại chrome 3D', defaultPostFx: false },
  // Drop impact (14)
  { id: 'drop_supernova', group: 'drop', en: 'Drop Supernova', vi: 'Siêu tân tinh Drop', defaultPostFx: false },
  { id: 'drop_bass_cannon', group: 'drop', en: 'Drop Bass Cannon', vi: 'Pháo bass Drop', defaultPostFx: false },
  { id: 'drop_lightning_storm', group: 'drop', en: 'Drop Lightning Storm', vi: 'Bão sét Drop', defaultPostFx: false },
  { id: 'drop_laser_cage', group: 'drop', en: 'Drop Laser Cage', vi: 'Lồng tia laser Drop', defaultPostFx: false },
  { id: 'drop_seismic_quake', group: 'drop', en: 'Drop Seismic Quake', vi: 'Địa chấn Drop', defaultPostFx: false },
  { id: 'drop_hyper_warp', group: 'drop', en: 'Drop Hyper Warp', vi: 'Bước nhảy siêu tốc Drop', defaultPostFx: false },
  { id: 'drop_katana_blitz', group: 'drop', en: 'Drop Katana Blitz', vi: 'Liên hoàn katana Drop', defaultPostFx: false },
  { id: 'drop_vortex_nova', group: 'drop', en: 'Drop Vortex Nova', vi: 'Xoáy bùng nổ Drop', defaultPostFx: false },
  { id: 'drop_prism_cannon', group: 'drop', en: 'Drop Prism Cannon', vi: 'Chùm lăng kính Drop', defaultPostFx: false },
  { id: 'drop_cyber_overload', group: 'drop', en: 'Drop Cyber Overload', vi: 'Quá tải cyber Drop', defaultPostFx: true },
  { id: 'drop_phoenix_flare', group: 'drop', en: 'Drop Phoenix Flare', vi: 'Hào quang phượng hoàng Drop', defaultPostFx: false },
  { id: 'drop_sonic_boom', group: 'drop', en: 'Drop Sonic Boom', vi: 'Sóng xung kích Drop', defaultPostFx: false },
  { id: 'drop_atomic_pulse', group: 'drop', en: 'Drop Atomic Pulse', vi: 'Xung nguyên tử Drop', defaultPostFx: false },
  { id: 'drop_meteor_shower', group: 'drop', en: 'Drop Meteor Shower', vi: 'Mưa sao băng Drop', defaultPostFx: false },
  // STMPD RCRDS Mainstage Collection (28)
  { id: 'stmpd_plus_frame', group: 'neon', en: 'STMPD Plus Frame', vi: 'STMPD Khung dấu cộng', defaultPostFx: false },
  { id: 'stmpd_chrome_sweep', group: 'neon', en: 'STMPD Chrome Sweep', vi: 'STMPD Quét ánh chrome', defaultPostFx: false },
  { id: 'stmpd_anamorphic_cut', group: 'neon', en: 'STMPD Anamorphic Cut', vi: 'STMPD Tia sáng ngang', defaultPostFx: false },
  { id: 'stmpd_led_dotmatrix', group: 'neon', en: 'STMPD LED Matrix', vi: 'STMPD Ma trận chấm LED', defaultPostFx: false },
  { id: 'stmpd_laser_crosshair', group: 'neon', en: 'STMPD Laser Crosshair', vi: 'STMPD Tâm ngắm laser', defaultPostFx: false },
  { id: 'stmpd_signal_tear', group: 'neon', en: 'STMPD Signal Tear', vi: 'STMPD Tín hiệu mảnh', defaultPostFx: false },
  { id: 'stmpd_swiss_stack', group: 'kinetic', en: 'STMPD Swiss Stack', vi: 'STMPD Xếp lớp Swiss', defaultPostFx: false },
  { id: 'stmpd_brutalist_stamp', group: 'kinetic', en: 'STMPD Brutalist Stamp', vi: 'STMPD Con dấu công nghiệp', defaultPostFx: false },
  { id: 'stmpd_horizon_mirror', group: 'kinetic', en: 'STMPD Horizon Mirror', vi: 'STMPD Phản chiếu gương', defaultPostFx: false },
  { id: 'stmpd_chevron_rush', group: 'kinetic', en: 'STMPD Chevron Rush', vi: 'STMPD Mũi tên tốc độ', defaultPostFx: false },
  { id: 'stmpd_sub_breathe', group: 'kinetic', en: 'STMPD Sub Breathe', vi: 'STMPD Nhịp thở Sub', defaultPostFx: false },
  { id: 'stmpd_ticker_hud', group: 'kinetic', en: 'STMPD Telemetry HUD', vi: 'STMPD Khung thông số', defaultPostFx: false },
  { id: 'stmpd_minimal_outline', group: 'zen', en: 'STMPD Minimal Outline', vi: 'STMPD Tối giản sắc nét', defaultPostFx: false },
  { id: 'stmpd_glass_refract', group: 'zen', en: 'STMPD Glass Refract', vi: 'STMPD Khúc xạ kính', defaultPostFx: false },
  { id: 'stmpd_moire_halo', group: 'zen', en: 'STMPD Moire Halo', vi: 'STMPD Vòng quang Moire', defaultPostFx: false },
  { id: 'stmpd_topo_wave', group: 'zen', en: 'STMPD Topo Wave', vi: 'STMPD Sóng địa hình', defaultPostFx: false },
  { id: 'stmpd_obsidian_glow', group: 'zen', en: 'STMPD Obsidian Glow', vi: 'STMPD Tương phản đen tuyền', defaultPostFx: false },
  { id: 'stmpd_monolith_slab', group: 'fx3d', en: 'STMPD Monolith Slab', vi: 'STMPD Khối kiến trúc 3D', defaultPostFx: false },
  { id: 'stmpd_tunnel_echo', group: 'fx3d', en: 'STMPD Tunnel Echo', vi: 'STMPD Dội đường hầm 3D', defaultPostFx: false },
  { id: 'stmpd_prism_bars', group: 'fx3d', en: 'STMPD Prism Bars', vi: 'STMPD Thanh lăng kính', defaultPostFx: false },
  { id: 'stmpd_steel_bevel', group: 'fx3d', en: 'STMPD Steel Bevel', vi: 'STMPD Thép vát cạnh', defaultPostFx: false },
  { id: 'stmpd_grid_extrude', group: 'fx3d', en: 'STMPD Grid Extrude', vi: 'STMPD Lưới chiều sâu', defaultPostFx: false },
  { id: 'stmpd_wireframe_cage', group: 'fx3d', en: 'STMPD Wireframe Cage', vi: 'STMPD Lồng khung dây', defaultPostFx: false },
  { id: 'stmpd_stadium_strobe', group: 'drop', en: 'STMPD Stadium Strobe', vi: 'STMPD Xung sân vận động', defaultPostFx: false },
  { id: 'stmpd_shock_ring', group: 'drop', en: 'STMPD Shock Ring', vi: 'STMPD Sóng xung kích kép', defaultPostFx: false },
  { id: 'stmpd_garrix_burst', group: 'drop', en: 'STMPD Plus Burst', vi: 'STMPD Bùng nổ dấu cộng', defaultPostFx: false },
  { id: 'stmpd_mainstage_bars', group: 'drop', en: 'STMPD Mainstage EQ', vi: 'STMPD Cột phổ sân khấu', defaultPostFx: false },
  { id: 'stmpd_apex_impact', group: 'drop', en: 'STMPD Apex Impact', vi: 'STMPD Đòn đánh trung tâm', defaultPostFx: false }
];

export interface ColorPaletteInfo {
  id: string;
  en: string;
  vi: string;
  palette: [RGB, RGB, RGB, RGB, RGB]; // dark base, primary, secondary, accent, highlight
}

const P = (a: string, b: string, c: string, d: string, e: string): [RGB, RGB, RGB, RGB, RGB] =>
  [hex(a), hex(b), hex(c), hex(d), hex(e)];

// 24 curated Japanese / anime / festival palettes. Order: darkest base first, brightest highlight last.
export const COLOR_PALETTES: ColorPaletteInfo[] = [
  { id: 'secret_sky', en: 'Secret Sky Pastel', vi: 'Bầu trời bí mật', palette: P('#101a3d', '#5aa9ff', '#a58bff', '#ffb3d9', '#fff3d6') },
  { id: 'akira', en: 'Akira Neo-Tokyo', vi: 'Akira Neo-Tokyo', palette: P('#140404', '#e8112d', '#ff6a1a', '#1a1a1a', '#f2f2f2') },
  { id: 'eva01', en: 'Evangelion Unit-01', vi: 'Evangelion Unit-01', palette: P('#0e0a1f', '#6a2cff', '#7dff3a', '#ff7a00', '#e9ffd0') },
  { id: 'edgerunners', en: 'Cyberpunk Edgerunners', vi: 'Edgerunners', palette: P('#06050f', '#00f0ff', '#ff2bd6', '#fcee0a', '#ffffff') },
  { id: 'shinkai', en: 'Makoto Shinkai Sunset', vi: 'Hoàng hôn Shinkai', palette: P('#0b1030', '#3f6cff', '#ff7aa8', '#ffb86b', '#fff1c9') },
  { id: 'hinokami', en: 'Demon Slayer Hinokami', vi: 'Hinokami Kagura', palette: P('#120505', '#c1121f', '#ff6b00', '#ffd23f', '#fff6e0') },
  { id: 'hollow_purple', en: 'Jujutsu Hollow Purple', vi: 'Hollow Purple', palette: P('#07030f', '#7a1fff', '#c04bff', '#3dd6ff', '#f3e8ff') },
  { id: 'chainsaw', en: 'Chainsaw Blood & Chrome', vi: 'Máu & Chrome', palette: P('#0a0a0c', '#b3001b', '#ff3b30', '#c9ced6', '#ffffff') },
  { id: 'ghost_shell', en: 'Ghost in the Shell', vi: 'Ghost in the Shell', palette: P('#02100f', '#00c389', '#19f0c1', '#2b6bff', '#d9fff6') },
  { id: 'citypop84', en: 'City Pop 1984', vi: 'City Pop 1984', palette: P('#1a0b3b', '#ff6ec7', '#ffb86b', '#4df2e0', '#fff1f8') },
  { id: 'momiji', en: 'Kyoto Autumn Momiji', vi: 'Lá phong Kyoto', palette: P('#1a0803', '#b3261e', '#ff7a1a', '#ffc247', '#fff0d0') },
  { id: 'ukiyoe', en: 'Ukiyo-e Indigo', vi: 'Ukiyo-e chàm', palette: P('#07142b', '#1d4e89', '#4f9db9', '#e8dcc0', '#fff6e0') },
  { id: 'sakura_midnight', en: 'Sakura Midnight', vi: 'Anh đào đêm', palette: P('#0a0716', '#4b2a7a', '#ff7eb6', '#ffc2dc', '#fff0f6') },
  { id: 'hyperpop', en: 'Hyperpop Acid', vi: 'Hyperpop Acid', palette: P('#0a0a12', '#c6ff00', '#ff2bd6', '#00e5ff', '#ffffff') },
  { id: 'manga_ink', en: 'Monochrome Manga Ink', vi: 'Mực manga đen trắng', palette: P('#000000', '#303030', '#7a7a7a', '#cfcfcf', '#ffffff') },
  { id: 'shibuya_rain', en: 'Shibuya Rain Hologram', vi: 'Mưa Shibuya', palette: P('#050a18', '#2d7bff', '#9a5bff', '#5af0ff', '#e6f6ff') },
  { id: 'kintsugi', en: 'Gold Foil Kintsugi', vi: 'Vàng Kintsugi', palette: P('#0a0806', '#6b4a12', '#d4a017', '#ffd96b', '#fff8e1') },
  { id: 'aurora', en: 'Arctic Aurora', vi: 'Cực quang', palette: P('#020a14', '#00d38a', '#2fb7ff', '#8a5bff', '#e8fff4') },
  { id: 'eclipse', en: 'Solar Eclipse', vi: 'Nhật thực', palette: P('#000000', '#ff4d00', '#ffae00', '#7a1500', '#fff2cf') },
  { id: 'vaporwave', en: 'Vaporwave Dream', vi: 'Vaporwave', palette: P('#120a2e', '#ff71ce', '#01cdfe', '#b967ff', '#fffb96') },
  { id: 'phonk_devil', en: 'Phonk Devil', vi: 'Phonk Quỷ', palette: P('#050205', '#8c0f1d', '#ff1e3c', '#4a0d5c', '#f0e6e6') },
  { id: 'prism_op', en: 'Prism Rainbow OP', vi: 'Cầu vồng Anime OP', palette: P('#1a1250', '#ff5c8a', '#ffd23f', '#3dd6ff', '#ffffff') },
  { id: 'ghibli', en: 'Studio Ghibli Meadow', vi: 'Đồng cỏ Ghibli', palette: P('#0c2a1c', '#3fae5a', '#8fd6ff', '#ffe27a', '#fffbe8') },
  { id: 'neon_rain', en: 'Neon Tokyo Rain', vi: 'Mưa neon Tokyo', palette: P('#04040c', '#ff2e63', '#08d9d6', '#ff9a00', '#eaeaea') },
  { id: 'stmpd_chrome', en: 'STMPD Liquid Chrome', vi: 'STMPD Chrome Sân khấu', palette: P('#040508', '#1b5cff', '#00e5ff', '#cfd8e8', '#ffffff') },
  { id: 'stmpd_acid', en: 'STMPD Acid Strobe', vi: 'STMPD Acid Công nghiệp', palette: P('#050606', '#a8ff00', '#00f5a0', '#e5ff9e', '#ffffff') },
  { id: 'stmpd_crimson', en: 'STMPD Mainstage Red', vi: 'STMPD Đỏ Mainstage', palette: P('#060304', '#e50914', '#ff5e00', '#ffd2b3', '#ffffff') }
];

export const POST_FX_MODES: Array<{ id: PostFxMode; en: string; vi: string }> = [
  { id: 'bloom', en: 'Neon Bloom', vi: 'Phát sáng neon' },
  { id: 'clean', en: 'Clean', vi: 'Sạch' },
  { id: 'glitch', en: 'Cyber Glitch', vi: 'Nhiễu cyber' },
  { id: 'kaleidoscope', en: 'Kaleidoscope', vi: 'Vạn hoa' },
  { id: 'anime_cel', en: 'Anime Cel', vi: 'Tranh cel anime' },
  { id: 'drop_warp', en: 'Drop Warp', vi: 'Biến dạng Drop' },
  { id: 'drop_laser', en: 'Festival laser', vi: 'Laser sân khấu' },
  { id: 'drop_prism', en: 'Prism shockwave', vi: 'Lăng kính sóng chấn' },
  { id: 'drop_strobe', en: 'Impact split', vi: 'Chớp cắt nhịp' }
];

export const DEFAULT_STAGE_STATE: StageState = {
  mood: 'dark',
  moodPinned: false,
  autoCycle: true,
  paletteId: 'stmpd_chrome',
  hueShift: 0,
  postFxMode: 'bloom',
  shaderId: 'stmpd_dark_01',
  transition: 'crossfade',
  intensity: 1.05,
  audioSensitivity: 0.25,
  textSensitivity: 0.4,
  bgBounce: 0.75,
  bgRelease: 0.55,
  aiBgBounce: true,
  aiTextBounce: true,
  aiTransition: true,
  aiPostFx: true,
  aiAutoHype: true,
  dropImpactStyle: 'auto',
  safeStrobe: true,
  blackout: false,
  blackoutFade: false,
  activeTriggers: [],
  overlay: {
    ...STARTER_OVERLAY_PRESETS[0],
    displayMode: 'text',
    text: 'DJ KAGURA',
    subtext: 'TOKYO NIGHT',
    textScale: 1,
    logoScale: 1,
    enabled: true
  },
  aiOverlayPresetSync: true,
  overlayAutoCycle: true,
  overlayCycleScope: 'all',
  overlayCycleBars: 4,
  motion: {
    baseSpeed: 1.05,
    beatSpeedSync: true,
    speedReact: 1.2
  },
  cssEngineMode: 'auto',
  adaptive: {
    mode: 'suggest',
    igpuMode: false,
    renderScale: 1,
    targetFps: 60,
    postFxEnabled: true,
    currentFps: 60
  },
  shoutoutText: 'SHOUTOUT TO THE CROWD!'
};

export const STARTER_SCENE_PRESETS: UserScenePreset[] = [
  {
    id: 'scene_chill_opening',
    name: 'Chill Opening',
    builtIn: true,
    mood: 'zen',
    moodPinned: false,
    shaderId: 'zen_01',
    paletteId: 'ghibli',
    hueShift: 0,
    postFxMode: 'bloom',
    transition: 'crossfade',
    intensity: 0.85,
    audioSensitivity: 0.95,
    textSensitivity: 0.35,
    bgBounce: 0.35,
    aiBgBounce: false,
    autoCycle: true,
    aiOverlayPresetSync: true,
    overlayAutoCycle: true,
    overlayCycleScope: 'all',
    overlayCycleBars: 8,
    overlay: { ...STARTER_OVERLAY_PRESETS[1] },
    motion: { baseSpeed: 0.9, beatSpeedSync: true, speedReact: 0.85 }
  },
  {
    id: 'scene_melodic_sky',
    name: 'Melodic Sky',
    builtIn: true,
    mood: 'euphoric',
    moodPinned: false,
    shaderId: 'euphoric_01',
    paletteId: 'secret_sky',
    hueShift: 0,
    postFxMode: 'bloom',
    transition: 'crossfade',
    intensity: 0.95,
    audioSensitivity: 1.05,
    textSensitivity: 0.45,
    bgBounce: 0.65,
    aiBgBounce: true,
    autoCycle: true,
    aiOverlayPresetSync: true,
    overlayAutoCycle: true,
    overlayCycleScope: 'all',
    overlayCycleBars: 4,
    overlay: { ...STARTER_OVERLAY_PRESETS[4], effect: 'wave_ribbon' },
    motion: { baseSpeed: 1.0, beatSpeedSync: true, speedReact: 1.0 }
  },
  {
    id: 'scene_cyber_groove',
    name: 'Cyber Groove',
    builtIn: true,
    mood: 'cyberpunk',
    moodPinned: false,
    shaderId: 'stmpd_cyber_01',
    paletteId: 'stmpd_chrome',
    hueShift: 0,
    postFxMode: 'bloom',
    transition: 'crossfade',
    intensity: 1.0,
    audioSensitivity: 1.1,
    textSensitivity: 0.55,
    bgBounce: 0.75,
    aiBgBounce: false,
    autoCycle: true,
    aiOverlayPresetSync: true,
    overlayAutoCycle: true,
    overlayCycleScope: 'all',
    overlayCycleBars: 4,
    overlay: { ...STARTER_OVERLAY_PRESETS[2] },
    motion: { baseSpeed: 1.05, beatSpeedSync: true, speedReact: 1.15 }
  },
  {
    id: 'scene_festival_hype',
    name: 'Festival Hype',
    builtIn: true,
    mood: 'action',
    moodPinned: false,
    shaderId: 'action_02',
    paletteId: 'hinokami',
    hueShift: 0,
    postFxMode: 'bloom',
    transition: 'hardcut',
    intensity: 1.1,
    audioSensitivity: 1.15,
    textSensitivity: 0.65,
    bgBounce: 1.05,
    aiBgBounce: false,
    autoCycle: true,
    aiOverlayPresetSync: true,
    overlayAutoCycle: true,
    overlayCycleScope: 'all',
    overlayCycleBars: 4,
    overlay: { ...STARTER_OVERLAY_PRESETS[3] },
    motion: { baseSpeed: 1.15, beatSpeedSync: true, speedReact: 1.3 }
  },
  {
    id: 'scene_dark_eclipse',
    name: 'Dark Eclipse',
    builtIn: true,
    mood: 'dark',
    moodPinned: false,
    shaderId: 'dark_02',
    paletteId: 'hollow_purple',
    hueShift: 0,
    postFxMode: 'clean',
    transition: 'crossfade',
    intensity: 1.0,
    audioSensitivity: 1.05,
    textSensitivity: 0.5,
    bgBounce: 0.75,
    aiBgBounce: false,
    autoCycle: true,
    aiOverlayPresetSync: true,
    overlayAutoCycle: true,
    overlayCycleScope: 'all',
    overlayCycleBars: 4,
    overlay: { ...STARTER_OVERLAY_PRESETS[5], text: 'DJ KAGURA', subtext: 'DARK ECLIPSE' },
    motion: { baseSpeed: 1.0, beatSpeedSync: true, speedReact: 1.1 }
  }
];

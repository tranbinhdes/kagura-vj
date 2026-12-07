// KAGURA VJ - Full shader catalog (166 GLSL ES 3.00 fragment shaders across 6 moods).
// Aesthetic: Japanese anime + Porter Robinson "Secret Sky" 2020 (pastel skies, neon, sparkle).
import type { MoodId, ShaderMeta } from '../shared/types';
import { SHADERS_PACK_A } from './shaders/packA';
import { SHADERS_PACK_B } from './shaders/packB';
import { SHADERS_ZEN_EXT } from './shaders/packZen';
import { SHADERS_CYBERPUNK_EXT } from './shaders/packCyberpunk';
import { SHADERS_ACTION_EXT } from './shaders/packAction';
import { SHADERS_EUPHORIC_EXT } from './shaders/packEuphoric';
import { SHADERS_DARK_EXT } from './shaders/packDark';
import { SHADERS_RETRO_EXT } from './shaders/packRetro';
import { SHADERS_STMPD_EXT } from './shaders/packStmpd';

export const ALL_SHADERS: ShaderMeta[] = [
  ...SHADERS_PACK_A,
  ...SHADERS_PACK_B,
  ...SHADERS_ZEN_EXT,
  ...SHADERS_CYBERPUNK_EXT,
  ...SHADERS_ACTION_EXT,
  ...SHADERS_EUPHORIC_EXT,
  ...SHADERS_DARK_EXT,
  ...SHADERS_RETRO_EXT,
  ...SHADERS_STMPD_EXT,
];
// Alias kept so existing imports keep working.
export const STARTER_SHADERS: ShaderMeta[] = ALL_SHADERS;

export function getShadersByMood(mood: MoodId): ShaderMeta[] {
  return ALL_SHADERS.filter((s) => s.mood === mood);
}

export function getShaderById(id: string): ShaderMeta | undefined {
  return ALL_SHADERS.find((s) => s.id === id);
}


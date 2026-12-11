export const POKIWAR_AUDIO_SLOTS = [
  'bgm_map', 'bgm_battle', 'sfx_metal', 'sfx_wood', 'sfx_water', 'sfx_fire', 'sfx_earth',
  'sfx_swap', 'sfx_combo', 'sfx_card', 'sfx_evolve_win',
] as const;

export type PokiwarAudioSlot = (typeof POKIWAR_AUDIO_SLOTS)[number];

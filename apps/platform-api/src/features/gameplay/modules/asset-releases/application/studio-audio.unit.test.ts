import { describe, expect, it } from 'vitest';
import { studioSoundSlots } from './studio';

describe('Combat Studio audio choices', () => {
  const asset = (key: string, ...paths: string[]) => ({
    asset_type: 'audio',
    asset_key: key,
    active_manifest: { files: paths.map((path) => ({ path })) },
  });

  it('offers only playable registered SFX, once per slot', () => {
    expect(
      studioSoundSlots([
        asset('sfx_swap', 'sfx_swap.ogg'),
        asset('pokiwar_audio', 'audio/sfx_swap.wav', 'audio/sfx_card.mp3', 'bgm_map.ogg'),
        asset('sfx_combo', 'sfx_combo.txt'),
        asset('sfx_other', 'sfx_other.ogg'),
        asset('wrong_key', 'sfx_earth.wav'),
        { ...asset('sfx_metal', 'sfx_metal.ogg'), asset_type: 'pet' },
      ]),
    ).toEqual(['sfx_swap', 'sfx_card']);
    expect(studioSoundSlots([])).toEqual([]);
  });
});

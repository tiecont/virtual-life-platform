import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DECONSTRUCTOR_SYSTEM_PROMPT,
  deconstructReferenceImage,
} from './reference-deconstructor';
import { POST as deconstructRoutePost } from '../app/api/admin/pet-studio/deconstruct-reference/route';

const ONE_BY_ONE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Reference Deconstructor (SOP v3.3)', () => {
  it('enforces local mode isolation and stays free of pg / DATABASE_URL', async () => {
    const src = await readFile(path.join(__dirname, 'reference-deconstructor.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pg['"]/);
    expect(src).not.toMatch(/DATABASE_URL/);
    expect(DECONSTRUCTOR_SYSTEM_PROMPT).toContain('NEVER name, reference, imitate');
    expect(DECONSTRUCTOR_SYSTEM_PROMPT).toContain('100% ORIGINAL');

    const prevMode = process.env.ADMIN_ASSET_MODE;
    try {
      process.env.ADMIN_ASSET_MODE = 'production';
      const req = new Request('http://localhost/api/admin/pet-studio/deconstruct-reference', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ imageBase64: ONE_BY_ONE_PNG_BASE64 }),
      });
      const res = await deconstructRoutePost(req);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: 'MODE_FORBIDDEN', required_mode: 'local' });
    } finally {
      if (prevMode === undefined) delete process.env.ADMIN_ASSET_MODE;
      else process.env.ADMIN_ASSET_MODE = prevMode;
    }
  });

  it('returns clear configuration error when Vision LLM keys are missing and 400 on invalid image', async () => {
    const missingImg = await deconstructReferenceImage({}, { GEMINI_API_KEY: 'key' });
    expect(missingImg.ok).toBe(false);
    if (!missingImg.ok) {
      expect(missingImg.status).toBe(400);
      expect(missingImg.error).toBe('INVALID_PAYLOAD');
    }

    const noKey = await deconstructReferenceImage(
      { imageBase64: `data:image/png;base64,${ONE_BY_ONE_PNG_BASE64}` },
      {},
    );
    expect(noKey).toMatchObject({
      ok: false,
      status: 503,
      error: 'VISION_LLM_UNCONFIGURED',
      required_env_any_of: ['GEMINI_API_KEY', 'OPENAI_API_KEY'],
    });
  });

  it('parses mocked Gemini & OpenAI JSON responses, sanitizes v3.3 axes, and enforces 25% wing quota', async () => {
    const geminiMockFetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: [
                      '```json',
                      JSON.stringify({
                        element: 'light',
                        tier: 'ancient',
                        material: 'armored_metal',
                        entity_archetype: 'living_relic',
                        motion_rig: 'radiant_emblem',
                        cultural_motif: ['mythic_ancient', 'royal_celestial', 'xuanhuan'],
                        composition_geometry: 'sacred_symmetry',
                        silhouette_anchor: 'winged_majesty',
                        vibe: 'ancient_divine',
                        attack_style: 'ranged',
                        suggested_pet_id: 'light_mandala_dial_ancient',
                        suggested_pet_name: 'Thái Dương Nhật Luân',
                        seed: 'Nhật luân thánh vật cổ đại xoay đồng tâm rực rỡ',
                        analysis_notes: 'Bố cục đối xứng đồng tâm 3 tầng.',
                      }),
                      '```',
                    ].join('\n'),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const geminiRes = await deconstructReferenceImage(
      {
        imageBase64: `data:image/png;base64,${ONE_BY_ONE_PNG_BASE64}`,
        currentWingRatio: 25,
      },
      { GEMINI_API_KEY: 'test-gemini-key' },
      geminiMockFetch,
    );
    expect(geminiRes.ok).toBe(true);
    if (geminiRes.ok) {
      expect(geminiRes.provider).toBe('gemini');
      expect(geminiRes.axes.entity_archetype).toBe('living_relic');
      expect(geminiRes.axes.motion_rig).toBe('radiant_emblem');
      expect(geminiRes.axes.cultural_motif).toEqual(['mythic_ancient', 'royal_celestial']);
      expect(geminiRes.axes.composition_geometry).toBe('sacred_symmetry');
      expect(geminiRes.axes.silhouette_anchor).toBe('orbiting_relics');
    }

    const openaiMockFetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  element: 'dark',
                  tier: 'galaxy',
                  material: 'shadow_cloth',
                  entity_archetype: 'humanoid_avatar',
                  motion_rig: 'floating_hover',
                  cultural_motif: ['gothic_abyss'],
                  composition_geometry: 'spiral_vortex',
                  silhouette_anchor: 'winged_majesty',
                  vibe: 'mischievous_dark',
                  attack_style: 'ranged',
                  suggested_pet_id: 'dark_lantern_weaver',
                  suggested_pet_name: 'Hắc Điệp Lồng Đèn',
                  seed: 'Thực thể lơ lửng quấn dải lụa tối màu điều khiển đèn lồng xoay tròn',
                  analysis_notes: 'Tỷ lệ thanh mảnh, dải lụa xoáy ly tâm.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const openaiRes = await deconstructReferenceImage(
      {
        imageBase64: ONE_BY_ONE_PNG_BASE64,
        mimeType: 'image/png',
        currentWingRatio: 10,
      },
      { OPENAI_API_KEY: 'test-openai-key' },
      openaiMockFetch,
    );
    expect(openaiRes.ok).toBe(true);
    if (openaiRes.ok) {
      expect(openaiRes.provider).toBe('openai');
      expect(openaiRes.axes.silhouette_anchor).toBe('winged_majesty');
      expect(openaiRes.axes.cultural_motif).toEqual(['gothic_abyss']);
    }
  });

  it('extracts orthogonal traits & suggestedNewTraits while enforcing wing quota on back_structure', async () => {
    const traitFetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      element: 'fire',
                      tier: 'mega_s',
                      material: 'mecha',
                      entity_archetype: 'humanoid_avatar',
                      motion_rig: 'floating_hover',
                      cultural_motif: ['cyber_mecha'],
                      composition_geometry: 'asymmetric_dynamic',
                      silhouette_anchor: 'oversized_weapon',
                      vibe: 'fierce_agile',
                      traits: {
                        body_proportion: 'compact_sd_warrior',
                        weapon_system: 'quad_x_cannon_arsenal',
                        back_structure: 'wings_mecha_prism_shards',
                        palette_mode: 'dual_hot_cold_contrast',
                      },
                      suggested_new_traits: [
                        {
                          category: 'weapon_system',
                          id: 'hover_rail_turrets',
                          label: 'Ụ Pháo Ray Nổi',
                          group: 'Đa vũ khí & Giàn pháo',
                          prompt: 'autonomous twin-barrel railgun turrets hovering behind the shoulders',
                        },
                      ],
                      attack_style: 'ranged',
                      suggested_pet_id: 'fire_x_cannon_sd',
                      suggested_pet_name: 'Chiến Binh Tứ Pháo X',
                      seed: 'Chiến binh SD giáp bạc điều khiển giàn 4 trọng pháo xếp chữ X song cực nóng lạnh.',
                      analysis_notes: 'Tỷ lệ SD 3 đầu + 4 pháo chữ X.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const res = await deconstructReferenceImage(
      {
        imageBase64: ONE_BY_ONE_PNG_BASE64,
        mimeType: 'image/png',
        currentWingRatio: 26,
      },
      { GEMINI_API_KEY: 'test-gemini-key' },
      traitFetch,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.axes.traits?.body_proportion).toBe('compact_sd_warrior');
      expect(res.axes.traits?.weapon_system).toBe('quad_x_cannon_arsenal');
      expect(res.axes.traits?.back_structure).toBe('none_clean_silhouette');
      expect(res.suggestedNewTraits).toHaveLength(1);
      expect(res.suggestedNewTraits?.[0]?.id).toBe('hover_rail_turrets');
    }
  });
});

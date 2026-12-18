import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { POKIWAR_AUDIO_SLOTS, type ActiveAssetRecord, type AssetManifestV32, type AssetType } from '@aetheria/asset-manifest-core'
import { CUES, createPetLayerRig } from '@aetheria/pet-layer-rig'
import { AssetManifestResolver } from './manifest-resolver'

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function makeValidRecord(
  assetType: AssetType,
  assetKey: string,
  filePaths: string[],
  options: {
    status?: 'released' | 'disabled'
    payload?: Record<string, unknown>
    versionPatch?: number
  } = {},
): ActiveAssetRecord {
  const digest = sha256Hex(`${assetType}:${assetKey}:${options.versionPatch ?? 0}`)
  const version = `v1.0.${options.versionPatch ?? 0}-${digest.slice(0, 8)}`
  const r2Prefix = `bundles/${assetType}/${assetKey}/${version}/`
  const nowIso = '2026-12-09T10:00:00.000Z'

  const manifest: AssetManifestV32 = {
    manifest_version: '3.3.0',
    asset_type: assetType,
    asset_key: assetKey,
    display_name: assetKey,
    version,
    content_sha256: digest,
    r2_prefix: r2Prefix,
    files: filePaths.map((p) => ({
      path: p,
      r2_key: `${r2Prefix}${p}`,
      sha256: sha256Hex(p),
      size_bytes: 1024,
      mime_type: p.endsWith('.ogg')
        ? 'audio/ogg'
        : p.endsWith('.webp')
          ? 'image/webp'
          : 'image/png',
    })),
    required_capabilities: {
      min_engine_schema: '3.2.0',
      board_ops: [],
      motion_presets: ['grounded_agile'],
      statuses: [],
    },
    asset_dependencies: [],
    qa_report: {
      validated: true,
      ...(assetType === 'pet' ? { sim_matches: 20, sim_crashes: 0 } : {}),
      checked_at: nowIso,
    },
    payload: options.payload ?? {},
    published_at: nowIso,
    published_by: 'unit-test',
  }

  return {
    asset_type: assetType,
    asset_key: assetKey,
    status: options.status ?? 'released',
    active_version: version,
    active_r2_prefix: r2Prefix,
    active_manifest: manifest,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('AssetManifestResolver 3-tier priority & fallback', () => {
  it('prioritizes valid SOP v3.2/v3.3 manifests over creative local and procedural fallback', async () => {
    const fireRecord = makeValidRecord(
      'pet',
      'kuroba_custom_key',
      ['sprite.webp', 'portrait_128.webp', 'back_aura.webp', 'audio/attack_normal.ogg'],
      {
        payload: {
          blueprint: {
            pet: { id: 'fire_hac_viem_dao_01' },
            rendering: { back_aura: { blend_mode: 'additive' } },
          },
          local_urls: {
            'sprite.webp': '/__pokiwar_assets/runtime/pet/kuroba_custom_key/sprite.webp',
            'portrait_128.webp':
              '/__pokiwar_assets/runtime/pet/kuroba_custom_key/portrait_128.webp',
            'back_aura.webp': '/__pokiwar_assets/runtime/pet/kuroba_custom_key/back_aura.webp',
            'audio/attack_normal.ogg':
              '/__pokiwar_assets/runtime/pet/kuroba_custom_key/audio/attack_normal.ogg',
          },
        },
      },
    )

    const disabledRecord = makeValidRecord('pet', 'earth_thach_long_01', ['sprite.webp'], {
      status: 'disabled',
    })

    const arenaRecord = makeValidRecord('arena', 'region_1', ['backdrop.webp'])
    const cardRecord = makeValidRecord('ui', 'prism_geode_quake', ['card.png'])

    const resolver = new AssetManifestResolver({
      catalogManifestUrl: '/api/catalog/manifest',
      devManifestUrl: '/__pokiwar_assets/manifest.json',
      r2PublicBaseUrl: 'https://cdn.example.r2.dev',
      fetchImpl: async (input) => {
        const url = String(input)
        if (url.startsWith('/__pokiwar_assets/manifest.json')) {
          return jsonResponse({
            catalog_version: 2,
            creative_assets: {
              pets: {
                fire_hac_viem_dao_01: { spriteUrl: '/creative/kuroba.png' },
                earth_thach_long_01: { spriteUrl: '/creative/ameton.png' },
              },
              arenas: {
                default: '/creative/arena-default.png',
              },
              cards: {
                obsidian_crescent_rend: '/creative/obsidian_crescent_rend.png',
              },
            },
          })
        }
        if (url.startsWith('/api/catalog/manifest')) {
          return jsonResponse({
            catalog_version: 9,
            unchanged: false,
            assets: [fireRecord, disabledRecord, arenaRecord, cardRecord],
          })
        }
        throw new Error(`Unexpected URL ${url}`)
      },
    })

    const summary = await resolver.load()
    expect(summary.catalogVersion).toBe(9)

    // Tier 1 (manifest) beats creative for fire_hac_viem_dao_01 & resolves sprite + backAura + audio
    const kuroba = resolver.resolvePet('fire_hac_viem_dao_01')
    expect(kuroba.source).toBe('manifest')
    expect(kuroba.spriteUrl).toBe('/__pokiwar_assets/runtime/pet/kuroba_custom_key/sprite.webp?v=1')
    expect(kuroba.portraitUrl).toBe(
      '/__pokiwar_assets/runtime/pet/kuroba_custom_key/portrait_128.webp?v=1',
    )
    expect(kuroba.backAuraUrl).toBe(
      '/__pokiwar_assets/runtime/pet/kuroba_custom_key/back_aura.webp?v=1',
    )
    expect(kuroba.backAuraBlendMode).toBe('add')
    expect(kuroba.audio.attack_normal).toBe(
      '/__pokiwar_assets/runtime/pet/kuroba_custom_key/audio/attack_normal.ogg?v=1',
    )

    // Disabled manifest for earth_thach_long_01 falls back cleanly to Tier 2 (creative local)
    const ameton = resolver.resolvePet('earth_thach_long_01')
    expect(ameton.source).toBe('creative')
    expect(ameton.spriteUrl).toBe('/creative/ameton.png?v=1')

    // Unmapped pet falls back cleanly to Tier 3 (procedural PixiJS)
    const krystagon = resolver.resolvePet('earth_thach_long_02')
    expect(krystagon.source).toBe('procedural')
    expect(krystagon.spriteUrl).toBeUndefined()

    // Arena & card resolve R2 URLs when local_urls not present, else creative/procedural
    const r1Arena = resolver.resolveArena('region_1')
    expect(r1Arena.source).toBe('manifest')
    expect(r1Arena.backdropUrl).toBe(
      `https://cdn.example.r2.dev/${arenaRecord.active_r2_prefix}backdrop.webp?v=1`,
    )
    const fallbackArena = resolver.resolveArena('region_3')
    expect(fallbackArena.source).toBe('creative')
    expect(fallbackArena.backdropUrl).toBe('/creative/arena-default.png?v=1')

    expect(resolver.resolveCard('prism_geode_quake')).toEqual({
      source: 'manifest',
      version: cardRecord.active_version,
      iconUrl: `https://cdn.example.r2.dev/${cardRecord.active_r2_prefix}card.png?v=1`,
    })
    expect(resolver.resolveCard('obsidian_crescent_rend')).toEqual({
      source: 'creative',
      iconUrl: '/creative/obsidian_crescent_rend.png?v=1',
    })
    expect(resolver.resolveCard('geode_cataclysm')).toEqual({ source: 'procedural' })
  })

  it('ignores corrupt manifests, falls back cleanly when endpoints fail, and bumps revision on reload', async () => {
    let publishCount = 0
    const resolver = new AssetManifestResolver({
      catalogManifestUrl: '/api/catalog/manifest',
      devManifestUrl: '/__pokiwar_assets/manifest.json',
      fetchImpl: async (input) => {
        const url = String(input)
        if (url.startsWith('/__pokiwar_assets/manifest.json')) {
          if (publishCount === 0) return new Response('unavailable', { status: 500 })
          return jsonResponse({
            catalog_version: 1,
            local_runtime_assets: [
              makeValidRecord('pet', 'earth_thach_long_02', ['sprite.webp'], {
                payload: {
                  local_urls: {
                    'sprite.webp': '/__pokiwar_assets/runtime/pet/earth_thach_long_02/sprite.webp',
                  },
                },
              }),
            ],
          })
        }
        return jsonResponse({
          catalog_version: 1,
          assets: [
            {
              asset_type: 'pet',
              asset_key: 'bad_pet',
              status: 'released',
              active_version: 'v0.0.1-bad',
              active_r2_prefix: 'bad/',
              active_manifest: { manifest_version: '1.0.0' }, // invalid SOP v3.2 manifest
            },
          ],
        })
      },
    })

    const initial = await resolver.load()
    expect(initial.sourceLabel).toBe('Procedural')
    expect(resolver.resolvePet('bad_pet').source).toBe('procedural')
    expect(resolver.resolvePet('earth_thach_long_02').source).toBe('procedural')

    // Simulate publishing earth_thach_long_02 in Pet Studio and clicking "Tải lại Asset"
    publishCount = 1
    const refreshed = await resolver.reload()
    expect(refreshed.realPetCount).toBe(1)
    const krystagon = resolver.resolvePet('earth_thach_long_02')
    expect(krystagon.source).toBe('manifest')
    expect(krystagon.spriteUrl).toBe('/__pokiwar_assets/runtime/pet/earth_thach_long_02/sprite.webp?v=2')
  })
})

it('reuses the server snapshot only when its catalog version still matches', async () => {
  const ferrokit = makeValidRecord('pet', 'ferrokit', ['sprite.webp'])
  let version = 11
  const resolver = new AssetManifestResolver({
    catalogManifestUrl: '/catalog',
    devManifestUrl: null,
    fetchImpl: async (input) => {
      const since = new URL(String(input), 'http://local.test').searchParams.get('since')
      if (version === 11 && since === '11') return jsonResponse({ catalog_version: 11, unchanged: true, assets: [] })
      return jsonResponse({ catalog_version: version, assets: version === 11 ? [ferrokit] : [] })
    },
  })
  await resolver.load()
  expect(resolver.resolvePet('ferrokit').source).toBe('manifest')
  await resolver.reload()
  expect(resolver.resolvePet('ferrokit').source).toBe('manifest')
  version = 12
  await resolver.reload()
  expect(resolver.resolvePet('ferrokit').source).toBe('procedural')
})

it('resolves declared music and effects without requesting paths for undeclared or unconfigured clips', async () => {
  const arena = makeValidRecord('arena', 'region_1', ['audio/bgm.ogg'], {
    payload: { local_urls: { 'audio/bgm.ogg': '/media/region.ogg' } },
  })
  const pet = makeValidRecord(
    'pet',
    'earth_thach_long_02',
    ['audio/hit_voice.ogg', 'audio/skill_prism_geode_quake.ogg'],
    {
      payload: {
        local_urls: { 'audio/skill_prism_geode_quake.ogg': 'https://assets.example/nova.ogg' },
      },
    },
  )
  const effect = makeValidRecord('audio', 'match', ['match.ogg'], {
    payload: { local_urls: { 'match.ogg': '/media/match.ogg' } },
  })
  const defaultMusic = makeValidRecord('audio', 'bgm', ['bgm.ogg'], {
    payload: { local_urls: { 'bgm.ogg': '/media/default.ogg' } },
  })
  const rejected = makeValidRecord('audio', 'hit', ['hit.ogg'], {
    payload: { local_urls: { 'hit.ogg': 'data:audio/ogg,invalid' } },
  })
  const resolver = new AssetManifestResolver({
    catalogManifestUrl: '/manifest',
    devManifestUrl: null,
    fetchImpl: async () => jsonResponse({ assets: [arena, pet, effect, defaultMusic, rejected] }),
  })
  await resolver.load()
  expect(resolver.resolveMusic('region_1')).toBe('/media/region.ogg?v=1')
  expect(resolver.resolveMusic('region_2')).toBe('/media/default.ogg?v=1')
  expect(resolver.resolveEffect('match')).toBe('/media/match.ogg?v=1')
  expect(resolver.resolveEffect('hit')).toBeUndefined()
  expect(resolver.resolveEffect('swap')).toBeUndefined()
  expect(resolver.resolvePet('earth_thach_long_02').audio.hit_voice).toBeUndefined()
  expect(resolver.resolveSkillAudio('earth_thach_long_02', 'prism_geode_quake')).toBe(
    'https://assets.example/nova.ogg?v=1',
  )
})

it('resolves all shared Pokiwar audio slots from publishable manifests', async () => {
  const assets = POKIWAR_AUDIO_SLOTS.map((slot) => makeValidRecord('audio', slot, [slot + '.ogg'], {
    payload: { local_urls: { [slot + '.ogg']: '/audio/' + slot + '.ogg' } },
  }))
  const resolver = new AssetManifestResolver({
    catalogManifestUrl: '/manifest',
    devManifestUrl: null,
    fetchImpl: async () => jsonResponse({ assets }),
  })
  await resolver.load()
  for (const slot of POKIWAR_AUDIO_SLOTS) {
    expect(resolver.resolveSharedAudio(slot)).toBe('/audio/' + slot + '.ogg?v=1')
  }
  expect(resolver.resolveMusic(undefined, 'map')).toBe('/audio/bgm_map.ogg?v=1')
  expect(resolver.resolveMusic(undefined, 'battle')).toBe('/audio/bgm_battle.ogg?v=1')
  expect(resolver.resolveEffect('attack_normal', 'fire')).toBe('/audio/sfx_fire.ogg?v=1')
  expect(resolver.resolveEffect('swap')).toBe('/audio/sfx_swap.ogg?v=1')
  expect(resolver.resolveEffect('match')).toBe('/audio/sfx_combo.ogg?v=1')
  expect(resolver.resolveEffect('card')).toBe('/audio/sfx_card.ogg?v=1')
})

it('loads a declared layered rig once per revision and treats missing parts or descriptor as fallback', async () => {
  const preset = createPetLayerRig('walker')
  const rig = { ...preset, layers: preset.layers.filter(({ role }) => role === 'body' || role === 'head') }
  const complete = makeValidRecord('pet', 'fire_hac_viem_dao_01', ['pet-rig.json', 'parts/body.png', 'parts/head.png'])
  const incomplete = makeValidRecord('pet', 'earth_thach_long_01', ['pet-rig.json', 'parts/body.png', 'sprite.webp'])
  const legacy = makeValidRecord('pet', 'earth_thach_long_03', ['sprite.webp'])
  const fetched: string[] = []
  const resolver = new AssetManifestResolver({
    devManifestUrl: null,
    catalogManifestUrl: '/catalog',
    r2PublicBaseUrl: 'https://cdn.example.test',
    fetchImpl: async (input) => {
      const url = String(input)
      fetched.push(url)
      return jsonResponse(url.startsWith('/catalog') ? { assets: [complete, incomplete, legacy] } : rig)
    },
  })
  await resolver.load()
  const [first, second] = await Promise.all([
    resolver.resolveLayerRig('fire_hac_viem_dao_01'),
    resolver.resolveLayerRig('fire_hac_viem_dao_01'),
  ])
  expect(first?.rig).toEqual(rig)
  expect(first).toBe(second)
  expect(first?.urls.head).toBe('https://cdn.example.test/' + complete.active_r2_prefix + 'parts/head.png?v=1')
  expect(fetched.filter((url) => url.includes(complete.active_r2_prefix))).toHaveLength(1)
  expect(await resolver.resolveLayerRig('earth_thach_long_01')).toBeUndefined()
  expect(resolver.resolvePet('earth_thach_long_01').spriteUrl).toContain('sprite.webp')
  expect(await resolver.resolveLayerRig('earth_thach_long_03')).toBeUndefined()
  expect(fetched.some((url) => url.includes(legacy.active_r2_prefix))).toBe(false)
  expect(resolver.resolvePet('fire_hac_viem_dao_01').spriteUrl).toBeUndefined()
  await resolver.reload()
  expect((await resolver.resolveLayerRig('fire_hac_viem_dao_01'))?.urls.head).toMatch(/v=2$/)
})

it('resolves vfx bundles, pet runtime metadata (facing/rig/vfx/skillVfx), and pet-bundled card art', async () => {
  const vfxRecord = makeValidRecord(
    'vfx',
    'vfx_hac_viem_02_crescent_rend',
    ['primary.webp', 'impact.png', 'board_rune.webp'],
    {
      payload: {
        runtime_meta: {
          metadata: {
            delivery: 'crescent_rend',
            board_style: 'crescent_brand',
            primary_color: '#FF2A4B',
            secondary_color: '#FF7730',
            backdrop_tint: '#330710',
          },
        },
        local_urls: {
          'primary.webp': '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/primary.webp',
          'impact.png': '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/impact.png',
          'board_rune.webp': '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/board_rune.webp',
        },
      },
    },
  )

  const leftFacingPet = makeValidRecord(
    'pet',
    'fire_hac_viem_dao_02',
    ['sprite.webp', 'cards/obsidian_crescent_rend_art.webp'],
    {
      payload: {
        runtime_meta: {
          pet_id: 'fire_hac_viem_dao_02',
          native_facing: 'left',
          motion_rig: 'grounded_agile',
          vfx_profile: 'vfx_hac_viem_02_crescent_rend',
          skill_vfx: {
            hac_viem_rage_02: 'vfx_hac_viem_02_crescent_rend',
            obsidian_crescent_rend: 'vfx_hac_viem_02_crescent_rend',
          },
        },
        local_urls: {
          'sprite.webp': '/__pokiwar_assets/runtime/pet/fire_hac_viem_dao_02/sprite.webp',
          'cards/obsidian_crescent_rend_art.webp':
            '/__pokiwar_assets/runtime/pet/fire_hac_viem_dao_02/cards/obsidian_crescent_rend_art.webp',
        },
      },
    },
  )

  const blueprintPet = makeValidRecord(
    'pet',
    'earth_thach_long_03',
    ['sprite.png', 'cards/geode_cataclysm_art.png'],
    {
      payload: {
        blueprint: {
          pet: { id: 'earth_thach_long_03', design_axes: { motion_rig: 'grounded_heavy' } },
          rendering: { native_facing: 'right' },
          choreography: { normal_attack: { impact_vfx: 'vfx_thach_long_03_geode_cataclysm' } },
          skill_cards: [{ id: 'geode_cataclysm', vfx_key: 'vfx_thach_long_03_geode_cataclysm' }],
        },
      },
    },
  )

  const standaloneCard = makeValidRecord('ui', 'obsidian_crescent_rend', ['card.webp'])

  const resolver = new AssetManifestResolver({
    devManifestUrl: null,
    catalogManifestUrl: '/catalog',
    r2PublicBaseUrl: 'https://cdn.example.test',
    fetchImpl: async () =>
      jsonResponse({
        catalog_version: 12,
        assets: [vfxRecord, leftFacingPet, blueprintPet, standaloneCard],
      }),
  })
  await resolver.load()

  const vfx = resolver.resolveVfx('vfx_hac_viem_02_crescent_rend')
  expect(vfx.source).toBe('manifest')
  expect(vfx.primaryUrl).toBe(
    '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/primary.webp?v=1',
  )
  expect(vfx.impactUrl).toBe(
    '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/impact.png?v=1',
  )
  expect(vfx.boardRuneUrl).toBe(
    '/__pokiwar_assets/runtime/vfx/vfx_hac_viem_02_crescent_rend/board_rune.webp?v=1',
  )
  expect(vfx.metadata).toEqual({
    delivery: 'crescent_rend',
    board_style: 'crescent_brand',
    primary_color: '#FF2A4B',
    secondary_color: '#FF7730',
    backdrop_tint: '#330710',
  })
  expect(resolver.resolveVfx('unknown_vfx')).toEqual({
    source: 'procedural',
    vfxKey: 'unknown_vfx',
    metadata: {},
  })

  const firePet = resolver.resolvePet('fire_hac_viem_dao_02')
  expect(firePet.nativeFacing).toBe('left')
  expect(firePet.motionRig).toBe('grounded_agile')
  expect(firePet.vfxProfile).toBe('vfx_hac_viem_02_crescent_rend')
  expect(firePet.skillVfx).toEqual({
    hac_viem_rage_02: 'vfx_hac_viem_02_crescent_rend',
    obsidian_crescent_rend: 'vfx_hac_viem_02_crescent_rend',
  })

  const earthPet = resolver.resolvePet('earth_thach_long_03')
  expect(earthPet.nativeFacing).toBe('right')
  expect(earthPet.motionRig).toBe('grounded_heavy')
  expect(earthPet.vfxProfile).toBe('vfx_thach_long_03_geode_cataclysm')
  expect(earthPet.skillVfx).toEqual({ geode_cataclysm: 'vfx_thach_long_03_geode_cataclysm' })

  // Default nativeFacing is 'right' for unknown pets
  expect(resolver.resolvePet('unknown_pet').nativeFacing).toBe('right')

  // Standalone UI card wins over pet-bundled art; pet-bundled cards/*_art.(webp|png) resolves when no UI bundle exists
  expect(resolver.resolveCard('obsidian_crescent_rend', 'fire_hac_viem_dao_02').iconUrl).toBe(
    `https://cdn.example.test/${standaloneCard.active_r2_prefix}card.webp?v=1`,
  )
  expect(resolver.resolveCard('geode_cataclysm', 'earth_thach_long_03')).toEqual({
    source: 'manifest',
    version: blueprintPet.active_version,
    iconUrl: `https://cdn.example.test/${blueprintPet.active_r2_prefix}cards/geode_cataclysm_art.png?v=1`,
  })
})

it('counts usable roster sprites once, ignoring unrelated records, aliases and portraits alone', async () => {
  const resolver = new AssetManifestResolver({
    catalogManifestUrl: null,
    fetchImpl: async () => jsonResponse({
      local_runtime_assets: [
        makeValidRecord('pet', 'fire_test', ['sprite.webp', 'cards/slash_art.webp'], {
          payload: {
            pet_id: 'fire_hac_viem_dao_03',
            runtime_meta: { native_facing: 'left', name: 'Champion' },
            local_urls: { 'cards/slash_art.webp': '/cards/skill.webp' },
          },
        }),
        makeValidRecord('pet', 'unrelated', ['sprite.webp']),
      ],
      creative_assets: { pets: {
        fire_hac_viem_dao_03: { spriteUrl: '/old.webp' },
        water_tidal_spirit_01: { spriteUrl: '/water.webp', facing: 'left' },
        metal_aegis_knight_01: { portraitUrl: '/icon.webp' },
      } },
    }),
  })
  const summary = await resolver.load()
  expect(summary.realPetCount).toBe(2)
  expect(resolver.resolvePet('fire_hac_viem_dao_03')).toMatchObject({
    source: 'manifest', facing: 'left', displayName: 'Champion', skillArt: '/cards/skill.webp?v=1',
  })
  expect(resolver.resolvePet('water_tidal_spirit_01')).toMatchObject({ source: 'creative', facing: 'left' })
})

it('reads the tint and rune from the linked VFX manifest and rejects invalid colors', async () => {
  const pet = makeValidRecord('pet', 'solpyreon', ['sprite.webp'], {
    payload: { runtime_meta: { vfx_profile: 'ember' } },
  })
  const effect = makeValidRecord('vfx', 'ember', ['board_rune.webp', 'primary.webp', 'impact.webp'], {
    payload: {
      local_urls: {
        'board_rune.webp': '/fx/rune.webp',
        'primary.webp': '/fx/primary.webp',
        'impact.webp': '/fx/impact.webp',
      },
      runtime_meta: { metadata: { delivery: 'crescent_rend', backdrop_tint: '#180d3a', primary_color: '#f0xx00' } },
    },
  })
  const resolver = new AssetManifestResolver({
    catalogManifestUrl: null,
    fetchImpl: async () => jsonResponse({ local_runtime_assets: [pet, effect] }),
  })
  await resolver.load()
  for (const override of [undefined, null, ''] as const) {
    const art = resolver.resolvePet('solpyreon', override)
    expect(art.delivery).toBe('crescent_rend')
    expect(art.primaryUrl).toBe('/fx/primary.webp?v=1')
    expect(art.impactUrl).toBe('/fx/impact.webp?v=1')
    expect(art.runeUrl).toBe('/fx/rune.webp?v=1')
    expect(art.backdropTint).toBe(0x180d3a)
    expect(art.accent).toBeUndefined()
  }
})

it('keeps the audition opt-in and selects an elemental hit before the shared one', () => {
  const resolver = new AssetManifestResolver({ initialCreative: {
    reviewAudio: { music: '/theme.mp3', hit_fire: '/fire.wav', hit: '/impact.wav' },
  } })
  expect(resolver.resolveMusic()).toBe('/theme.mp3')
  expect(resolver.resolveEffect('hit', 'fire')).toBe('/fire.wav')
  expect(resolver.resolveEffect('hit', 'earth')).toBe('/impact.wav')
  expect(resolver.resolveEffect('swap')).toBeUndefined()
  expect(new AssetManifestResolver().resolveMusic()).toBeUndefined()
})

it('binds larger Blender performances to the descriptor hash and the exact layer digests', async () => {
  const roles = ['body','head'] as const
  const complete = makeValidRecord('pet', 'pyreclaw', ['pet-rig.json','parts/body.png','parts/head.png'])
  const preset = createPetLayerRig('walker')
  const rig = {
    ...preset, layers: preset.layers.filter(layer => layer.role === 'body' || layer.role === 'head'),
    performance: {
      schema: 'pokiwar-performance/v1', fps:30,
      hashes: { body:sha256Hex('parts/body.png'),head:sha256Hex('parts/head.png') },
      pieces:roles.map(role => ({ role, name:role, vertices:[0,0,4,0,0,4], uv:[0,0,4,0,0,4], triangles:[0,1,2] })),
      clips:Object.fromEntries(CUES.map((key,i) => [key, {
        kind:'body', title:'Động tác '+i, wind:3, release:6, contact:14, gap:190,
        frames:Array.from({length:85},(_,t) => [0,1,0,0,1,1,0,1,0,0,1,t*(i+1),0]),
      }])),
    },
  }
  const raw = JSON.stringify(rig)
  expect(raw.length).toBeGreaterThan(16384)
  const descriptor = complete.active_manifest.files[0]
  descriptor.sha256 = sha256Hex(raw)
  descriptor.size_bytes = new TextEncoder().encode(raw).length
  async function read() {
    const resolver = new AssetManifestResolver({
      devManifestUrl: null, catalogManifestUrl:'/catalog', r2PublicBaseUrl:'https://cdn.example.test',
      fetchImpl: async input => jsonResponse(String(input).startsWith('/catalog') ? {assets:[complete]} : rig),
    })
    await resolver.load()
    return resolver.resolveLayerRig('pyreclaw')
  }
  expect((await read())?.rig.performance?.clips.idle.frames).toHaveLength(85)
  descriptor.sha256 = sha256Hex('wrong')
  expect(await read()).toBeUndefined()
  descriptor.sha256 = sha256Hex(raw)
  complete.active_manifest.files[1].sha256 = sha256Hex('changed art')
  expect(await read()).toBeUndefined()
})

it('requires the approved atlas digest for every animated region of a local sprite', () => {
  const atlasHash = sha256Hex('approved atlas')
  const parts = ['body', 'head'] as const
  const atlasMotion = {
    schema: 'pokiwar-performance/v1' as const, fps: 30,
    hashes: { body: atlasHash, head: atlasHash },
    pieces: parts.map(role => ({ role, name: role, vertices: [0,0,4,0,0,4], uv: [0,0,4,0,0,4], triangles: [0,1,2] })),
    clips: Object.fromEntries(CUES.map((key, i) => [key, {
      title: key, kind: 'body', wind: 0, release: 1, contact: 2, gap: 160,
      frames: [0,1,2,0].map(t => [0,1,0,0,1,t*(i+1),0,1,0,0,1,0,0]),
    }])) as import('@aetheria/pet-layer-rig').Performance['clips'],
  }
  const resolve = () => new AssetManifestResolver({ initialCreative: { pets: {
    sylvathorn: { spriteUrl: '/approved.png', atlasHash, atlasMotion },
  } } }).resolvePet('sylvathorn')
  expect(resolve().atlasMotion).toEqual(atlasMotion)
  atlasMotion.hashes.head = sha256Hex('stale')
  expect(resolve).toThrow(/SHA-256 mismatch: head/)
  atlasMotion.hashes.head = atlasHash
  atlasMotion.pieces[1].uv[0] = -1
  expect(resolve).toThrow(/Invalid motion piece/)
})

it('preserves local_urls when live_assets override local_runtime_assets without VITE_R2_PUBLIC_URL and falls back to /api/catalog/media', async () => {
  const localRec = makeValidRecord('pet', 'earth_thach_long_01', ['sprite.webp', 'portrait_128.webp'], {
    payload: {
      local_urls: {
        'sprite.webp': '/__pokiwar_assets/runtime/pet/earth_thach_long_01/sprite.webp',
        'portrait_128.webp': '/__pokiwar_assets/runtime/pet/earth_thach_long_01/portrait_128.webp',
      },
    },
  })
  const liveRec = makeValidRecord('pet', 'earth_thach_long_01', ['sprite.webp', 'portrait_128.webp'])
  const liveOnlyRec = makeValidRecord('pet', 'water_tidecrest_01', ['sprite.webp', 'portrait_128.webp'])

  const resolver = new AssetManifestResolver({
    catalogManifestUrl: null,
    devManifestUrl: '/__pokiwar_assets/manifest.json',
    r2PublicBaseUrl: '',
    fetchImpl: async () =>
      jsonResponse({
        catalog_version: 12,
        local_runtime_assets: [localRec],
        live_assets: [liveRec, liveOnlyRec],
      }),
  })
  await resolver.load()

  const ameton = resolver.resolvePet('earth_thach_long_01')
  expect(ameton.spriteUrl).toBe('/__pokiwar_assets/runtime/pet/earth_thach_long_01/sprite.webp?v=1')
  expect(ameton.portraitUrl).toBe('/__pokiwar_assets/runtime/pet/earth_thach_long_01/portrait_128.webp?v=1')

  const tidelet = resolver.resolvePet('water_tidecrest_01')
  expect(tidelet.spriteUrl).toBe(`/api/catalog/media/${liveOnlyRec.active_r2_prefix}sprite.webp?v=1`)
  expect(tidelet.portraitUrl).toBe(`/api/catalog/media/${liveOnlyRec.active_r2_prefix}portrait_128.webp?v=1`)
})

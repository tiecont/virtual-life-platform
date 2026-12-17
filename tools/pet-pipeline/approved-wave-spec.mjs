// Canonical SOP v3.3 production specification for the 48 owner-approved Pet concept sets
// (47 evolvable 3-form lines = 141 forms + 1 Rank-S fixed_legendary Tidecrest = 142 playable Pet forms).
// Every display name uses English or Japanese fantasy naming; skill/card copy is Vietnamese.

export const ELEMENT_MAP = {
  Kim: 'metal',
  'Mộc': 'wood',
  'Thủy': 'water',
  'Hỏa': 'fire',
  'Thổ': 'earth',
};

// 47 evolvable 3-form lines (lo-02..lo-08, Ranks A/B/C/D).
// Each entry defines:
// - batch, code, element, slug, names [D1, D2, D3]
// - entity, rigs [D1, D2, D3], motif, geo, material, anchor, vibe, wings, style
// - vfxSlugs [D1, D2, D3], deliveries [D1, D2, D3], vfxMotif, palette [primary, secondary, tint], boardStyle
// - role ('striker' | 'bruiser' | 'bulwark' | 'mystic' | 'agile')
// - skillBase [passiveTitle, rageTitle, cardSName, cardMName]
export const APPROVED_EVOLVABLE_LINES = [
  // ── Lô 02 (7 Rank-B lines) ──
  {
    batch: 'lo-02', code: '1951', element: 'metal', slug: 'heliolynx',
    names: ['Solpup', 'Aurafang', 'Heliolynx'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'flowing_ribbons_tails', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['solar_paw', 'gild_fang', 'helio_tempest'],
    deliveries: ['spark_bite', 'aegis_cleave', 'thunder_matrix'],
    vfxMotif: 'claw_burst', palette: ['#FFD54F', '#FFF6C4', '#1E1A08'], boardStyle: 'gilded_sigil',
    role: 'agile', skillBase: ['Bờm Kim Quang', 'Hoàng Kim Phá Trận', 'Quang Nha Liên Trảm', 'Thái Dương Lôi Sư'],
  },
  {
    batch: 'lo-02', code: '2007', element: 'fire', slug: 'ignisdaemon',
    names: ['Impkid', 'Pyrefiend', 'Ignisdaemon'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_agile', 'floating_hover'],
    motif: ['gothic_abyss'], geo: 'asymmetric_dynamic', material: 'shadow_cloth',
    anchor: 'low_predator_coil', vibe: 'mischievous_dark', wings: false, style: 'ranged',
    vfxSlugs: ['cinder_hex', 'crimson_horn', 'abyss_inferno'],
    deliveries: ['ember_cut', 'crimson_combo', 'dragon_inferno'],
    vfxMotif: 'flame_scythe', palette: ['#FF4D4D', '#FFB36B', '#26080E'], boardStyle: 'abyss_ember',
    role: 'striker', skillBase: ['Hỏa Quỷ Ấn', 'Xích Sừng Bạo Viêm', 'Huyết Hỏa Chú Sát', 'Địa Ngục Ma Viêm'],
  },
  {
    batch: 'lo-02', code: '2330', element: 'metal', slug: 'solvalkyr',
    names: ['Lumina', 'Astracloak', 'Solvalkyr'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan', 'royal_celestial'], geo: 'spiral_vortex', material: 'crystal',
    anchor: 'flowing_ribbons_tails', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['prism_scarf', 'astral_ring', 'valkyr_halo'],
    deliveries: ['silver_slash', 'lance_array', 'sovereign_core'],
    vfxMotif: 'star_lance', palette: ['#FFE066', '#6CE5FF', '#121829'], boardStyle: 'astral_prism',
    role: 'mystic', skillBase: ['Tinh Hồng Phi Bạch', 'Quang Hoàn Xuyên Tâm', 'Thiên La Kim Ấn', 'Thánh Quang Lăng Kính'],
  },
  {
    batch: 'lo-02', code: '2510', element: 'metal', slug: 'selenor',
    names: ['Lunette', 'Crescelia', 'Selenor'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'pure_energy',
    anchor: 'orbiting_relics', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['lunar_chime', 'crescent_arc', 'eclipse_seal'],
    deliveries: ['silver_slash', 'volt_siphon', 'judgement_cross'],
    vfxMotif: 'moon_arc', palette: ['#7CF7E4', '#FFE599', '#0B1D24'], boardStyle: 'lunar_halo',
    role: 'mystic', skillBase: ['Nguyệt Sừng Thanh Huy', 'Hàn Nguyệt Trảm Ảnh', 'Tân Nguyệt Kim Quang', 'Ngân Nguyệt Thiên Luân'],
  },
  {
    batch: 'lo-02', code: '2523', element: 'wood', slug: 'sylvanox',
    names: ['Sprouthorn', 'Verdantus', 'Sylvanox'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['tribal_primal'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'low_predator_coil', vibe: 'playful_bright', wings: false, style: 'melee',
    vfxSlugs: ['leaf_horn', 'jade_charge', 'verdant_antler'],
    deliveries: ['leaf_dart', 'thorn_flurry', 'worldtree_storm'],
    vfxMotif: 'leaf_spear', palette: ['#52E87A', '#FFF199', '#0A2112'], boardStyle: 'emerald_bloom',
    role: 'bruiser', skillBase: ['Kim Giác Mầm Xanh', 'Ngọc Diệp Xung Kích', 'Thanh Mộc Sừng Rừng', 'Thần Lộc Sâm Lâm'],
  },
  {
    batch: 'lo-02', code: '2979', element: 'water', slug: 'cryodrake',
    names: ['Finlet', 'Glaciovex', 'Cryodrake'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_heavy'],
    motif: ['tribal_primal'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'asymmetric_limb', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['aqua_fin', 'ice_xblade', 'cryo_fangs'],
    deliveries: ['frost_paw', 'glacier_rend', 'blizzard_fang'],
    vfxMotif: 'ice_claw', palette: ['#38E4FF', '#B8F6FF', '#071A26'], boardStyle: 'glacial_crest',
    role: 'bruiser', skillBase: ['Băng Kỳ Vây Ngọc', 'Song Băng Giao Trảm', 'Hàn Long Thập Tự', 'Cực Hàn Long Phá'],
  },
  {
    batch: 'lo-02', code: '2997', element: 'wood', slug: 'floracrown',
    names: ['Velvetin', 'Amethorn', 'Floracrown'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'flowing_ribbons_tails', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['petal_crown', 'rose_thorn', 'royal_bloom'],
    deliveries: ['petal_wisp', 'bloom_alchemy', 'canopy_sanctuary'],
    vfxMotif: 'petal_nova', palette: ['#D47EFF', '#7CF59A', '#1B0D24'], boardStyle: 'royal_petal',
    role: 'mystic', skillBase: ['Tử Ngọc Hoa Miện', 'Hương Thảo Toàn Nộ', 'Tử Đằng Hoàng Gia', 'Thánh Hoa Vĩnh Lạc'],
  },

  // ── Lô 03 (8 Rank-B lines) ──
  {
    batch: 'lo-03', code: '0148', element: 'water', slug: 'albatide',
    names: ['Skimlet', 'Crestwind', 'Albatide'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['tribal_primal'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'winged_majesty', vibe: 'fierce_agile', wings: true, style: 'ranged',
    vfxSlugs: ['gale_skim', 'tidal_dive', 'typhoon_wing'],
    deliveries: ['bubble_jet', 'maelstrom_veil', 'abyssal_deluge'],
    vfxMotif: 'tidal_wave', palette: ['#49D9FF', '#FF9F4A', '#091E2D'], boardStyle: 'ocean_gale',
    role: 'agile', skillBase: ['Hải Yến Phá Sóng', 'Bạch Dực Cuồng Triều', 'Phong Ba Hải Dực', 'Hải Vương Bão Táp'],
  },
  {
    batch: 'lo-03', code: '1367', element: 'fire', slug: 'solarcrescent',
    names: ['Pyrelune', 'Embersickle', 'Solarcrescent'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'pure_energy',
    anchor: 'orbiting_relics', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['amber_wisp', 'lunar_flame', 'corona_sickle'],
    deliveries: ['ember_cut', 'crescent_rend', 'solar_cataclysm'],
    vfxMotif: 'moon_arc', palette: ['#FF8C42', '#64E9FF', '#241008'], boardStyle: 'solar_lunar',
    role: 'mystic', skillBase: ['Hỏa Nguyệt Giao Huy', 'Viêm Liềm Trăng Vàng', 'Hổ Phách Hỏa Nguyệt', 'Nhật Nguyệt Phần Thiên'],
  },
  {
    batch: 'lo-03', code: '1446', element: 'water', slug: 'aetherwolf',
    names: ['Wispkit', 'Azurfang', 'Aetherwolf'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'pure_energy',
    anchor: 'flowing_ribbons_tails', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['azure_wisp', 'spirit_fang', 'aether_howl'],
    deliveries: ['bubble_jet', 'glacier_rend', 'abyssal_deluge'],
    vfxMotif: 'claw_burst', palette: ['#58C8FF', '#E8FAFF', '#0A1629'], boardStyle: 'azure_spirit',
    role: 'agile', skillBase: ['Thanh Hỏa Linh Lang', 'Bạch Lang Thủy Kích', 'Lam Viêm Liên Trảo', 'Thương Lang Thủy Phách'],
  },
  {
    batch: 'lo-03', code: '1480', element: 'fire', slug: 'astralhare',
    names: ['Moony', 'Lunahop', 'Astralhare'],
    entity: 'duo_swarm', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'pure_energy',
    anchor: 'orbiting_relics', vibe: 'playful_bright', wings: false, style: 'ranged',
    vfxSlugs: ['star_hop', 'moon_comet', 'celestial_burst'],
    deliveries: ['ember_jab', 'crimson_combo', 'solar_cataclysm'],
    vfxMotif: 'star_orb', palette: ['#FF9E44', '#FFE875', '#241406'], boardStyle: 'starlight_moon',
    role: 'agile', skillBase: ['Tinh Thố Ngự Nguyệt', 'Lưu Tinh Hỏa Vũ', 'Nguyệt Quang Tinh Bộc', 'Thiên Hà Hỏa Thố'],
  },
  {
    batch: 'lo-03', code: '1908', element: 'metal', slug: 'novastriker',
    names: ['Vexlet', 'Starcrest', 'Novastriker'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['cyber_mecha'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'asymmetric_limb', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['star_dash', 'nova_palm', 'quasar_impact'],
    deliveries: ['blade_shift', 'aegis_cleave', 'thunder_matrix'],
    vfxMotif: 'star_lance', palette: ['#57D1FF', '#FF5E6C', '#0E1729'], boardStyle: 'nova_crest',
    role: 'striker', skillBase: ['Vương Miện Chữ V', 'Lam Quang Bộc Phát', 'Tinh Thần Liên Kích', 'Siêu Tân Tinh Phá'],
  },
  {
    batch: 'lo-03', code: '2337', element: 'water', slug: 'tempestlynx',
    names: ['Mistpaw', 'Dusklunge', 'Tempestlynx'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['gothic_abyss'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'low_predator_coil', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['mist_leap', 'dusk_pounce', 'tempest_rend'],
    deliveries: ['frost_paw', 'maelstrom_veil', 'blizzard_fang'],
    vfxMotif: 'claw_burst', palette: ['#6D9EFF', '#C5A3FF', '#0C1126'], boardStyle: 'dusk_ripple',
    role: 'agile', skillBase: ['Vũ Ảnh Tật Phong', 'Tử Lam Đột Kích', 'Huyền Thủy Phá Ảnh', 'Bão Tố Dạ Miêu'],
  },
  {
    batch: 'lo-03', code: '2977', element: 'metal', slug: 'seraphine',
    names: ['Pipwing', 'Halosprite', 'Seraphine'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'pure_energy',
    anchor: 'winged_majesty', vibe: 'ethereal_dreamy', wings: true, style: 'ranged',
    vfxSlugs: ['halo_spark', 'seraph_beam', 'celestial_choir'],
    deliveries: ['silver_slash', 'lance_array', 'sovereign_core'],
    vfxMotif: 'star_orb', palette: ['#FFF1A8', '#7AF5C8', '#141A24'], boardStyle: 'seraph_halo',
    role: 'mystic', skillBase: ['Thiên Dực Thánh Huy', 'Quang Vũ Chấn Nhiếp', 'Thánh Ca Kim Vũ', 'Thiên Sứ Thánh Phán'],
  },
  {
    batch: 'lo-03', code: '3144', element: 'metal', slug: 'draconis',
    names: ['Goldling', 'Aureldrake', 'Draconis'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'winged_majesty', vibe: 'playful_bright', wings: true, style: 'ranged',
    vfxSlugs: ['gild_puff', 'aurel_breath', 'imperial_dragon'],
    deliveries: ['spark_bite', 'volt_siphon', 'judgement_cross'],
    vfxMotif: 'dragon_sigil', palette: ['#FFD659', '#5EFFA8', '#1F1807'], boardStyle: 'imperial_gold',
    role: 'bruiser', skillBase: ['Hoàng Kim Long Lân', 'Kim Long Hô Hấp', 'Thánh Kim Long Vũ', 'Hoàng Đế Kim Long'],
  },

  // ── Lô 04 (7 Rank-A lines) ──
  {
    batch: 'lo-04', code: '0159', element: 'metal', slug: 'celestblade',
    names: ['Silvia', 'Argentia', 'Celestblade'],
    entity: 'humanoid_avatar', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'oversized_weapon', vibe: 'regal_mystic', wings: false, style: 'melee',
    vfxSlugs: ['silver_glint', 'argent_aegis', 'celestial_edge'],
    deliveries: ['blade_shift', 'aegis_cleave', 'judgement_cross'],
    vfxMotif: 'sword_arc', palette: ['#E2EEFF', '#FFD970', '#121826'], boardStyle: 'silver_paladin',
    role: 'striker', skillBase: ['Bạc Giáp Hộ Vệ', 'Ngân Kiếm Trừ Tà', 'Thánh Nữ Ngân Thương', 'Thiên Giới Ngân Kiếm'],
  },
  {
    batch: 'lo-04', code: '0254', element: 'metal', slug: 'kurokaiser',
    names: ['Kurobot', 'Crimedge', 'Kurokaiser'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_heavy'],
    motif: ['cyber_mecha'], geo: 'asymmetric_dynamic', material: 'mecha',
    anchor: 'asymmetric_limb', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['iron_tail', 'crimson_armblade', 'kaiser_overdrive'],
    deliveries: ['spark_bite', 'aegis_cleave', 'thunder_matrix'],
    vfxMotif: 'mecha_blade', palette: ['#FF3B5C', '#CBD5E1', '#18090F'], boardStyle: 'cyber_grid',
    role: 'striker', skillBase: ['Hắc Giáp Cơ Thú', 'Song Đao Xích Thiết', 'Huyết Đao Cơ Giới', 'Hắc Đế Hủy Diệt'],
  },
  {
    batch: 'lo-04', code: '0287', element: 'metal', slug: 'halberdion',
    names: ['Tealpup', 'Lancehound', 'Halberdion'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['royal_celestial', 'cyber_mecha'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'oversized_weapon', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['visor_charge', 'twin_spear', 'halberd_volley'],
    deliveries: ['blade_shift', 'lance_array', 'sovereign_core'],
    vfxMotif: 'star_lance', palette: ['#2DD4BF', '#C084FC', '#081F22'], boardStyle: 'lance_seal',
    role: 'bruiser', skillBase: ['Kỵ Thú Song Thương', 'Tử Ngọc Xuyên Giáp', 'Song Thương Liên Đột', 'Thánh Thương Kỵ Sĩ'],
  },
  {
    batch: 'lo-04', code: '0535', element: 'earth', slug: 'corvobsidian',
    names: ['Cinderbeak', 'Ashwing', 'Corvobsidian'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['gothic_abyss'], geo: 'asymmetric_dynamic', material: 'shadow_cloth',
    anchor: 'winged_majesty', vibe: 'mischievous_dark', wings: true, style: 'ranged',
    vfxSlugs: ['ash_feather', 'obsidian_plume', 'eclipse_raven'],
    deliveries: ['shard_sting', 'venom_crystal', 'obsidian_cataclysm'],
    vfxMotif: 'obsidian_shard', palette: ['#A88BFF', '#E2E8F0', '#120E1D'], boardStyle: 'obsidian_feather',
    role: 'agile', skillBase: ['Hắc Vũ Tro Tàn', 'Hắc Diện Phi Vũ', 'Hắc Nha Thạch Vũ', 'Bóng Tối Hắc Diện'],
  },
  {
    batch: 'lo-04', code: '1841', element: 'earth', slug: 'dreadspire',
    names: ['Nyxclaw', 'Cobaltrex', 'Dreadspire'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_heavy', 'grounded_heavy'],
    motif: ['mythic_ancient'], geo: 'dominant_monolith', material: 'armored_metal',
    anchor: 'asymmetric_limb', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['indigo_fang', 'spine_tremor', 'dread_cataclysm'],
    deliveries: ['crystal_claw', 'crystal_quake', 'geode_cataclysm'],
    vfxMotif: 'geode_spike', palette: ['#4F8CFF', '#93C5FD', '#091229'], boardStyle: 'cobalt_spire',
    role: 'bulwark', skillBase: ['Lam Dạ Long Giáp', 'Trùng Gai Địa Chấn', 'Huyền Lam Thạch Long', 'Thâm Uyên Địa Liệt'],
  },
  {
    batch: 'lo-04', code: '1842', element: 'fire', slug: 'ignisera',
    names: ['Flicker', 'Pyrabelle', 'Ignisera'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'pure_energy',
    anchor: 'flowing_ribbons_tails', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['ember_ribbon', 'violet_flare', 'seraph_pyre'],
    deliveries: ['ember_cut', 'crescent_rend', 'dragon_inferno'],
    vfxMotif: 'flame_scythe', palette: ['#FF5C77', '#FFD166', '#240B14'], boardStyle: 'pyre_ribbon',
    role: 'mystic', skillBase: ['Tử Mục Linh Hỏa', 'Bạch Viêm Phi Lụa', 'Hỏa Linh Phượng Vũ', 'Thánh Hỏa Phần Không'],
  },
  {
    batch: 'lo-04', code: '2015', element: 'metal', slug: 'novawarden',
    names: ['Starpip', 'Astraknight', 'Novawarden'],
    entity: 'humanoid_avatar', rigs: ['floating_hover', 'grounded_agile', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'orbiting_relics', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['star_crest', 'astral_warden', 'supernova_edict'],
    deliveries: ['silver_slash', 'lance_array', 'sovereign_core'],
    vfxMotif: 'star_orb', palette: ['#FFE45E', '#7DD3FC', '#0F172A'], boardStyle: 'star_edict',
    role: 'bulwark', skillBase: ['Tinh Tú Hộ Ấn', 'Hiệp Sĩ Tinh Quang', 'Tinh Thần Hộ Thuẫn', 'Thiên Tinh Pháp Lệnh'],
  },

  // ── Lô 05 (8 Rank-A lines) ──
  {
    batch: 'lo-05', code: '0272', element: 'earth', slug: 'terragard',
    names: ['Pebblet', 'Jadegolem', 'Terragard'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_heavy', 'grounded_heavy'],
    motif: ['tribal_primal'], geo: 'dominant_monolith', material: 'ancient_stone',
    anchor: 'asymmetric_limb', vibe: 'playful_bright', wings: false, style: 'melee',
    vfxSlugs: ['pebble_thump', 'jade_slam', 'terra_fortress'],
    deliveries: ['crystal_claw', 'crystal_quake', 'geode_cataclysm'],
    vfxMotif: 'geode_spike', palette: ['#34D399', '#FBBF24', '#0C1F17'], boardStyle: 'jade_monolith',
    role: 'bulwark', skillBase: ['Bích Thạch Hộ Thân', 'Cự Thạch Nện Đất', 'Ngọc Thổ Chấn Phá', 'Đại Địa Pháo Đài'],
  },
  {
    batch: 'lo-05', code: '0426', element: 'water', slug: 'cryosaphira',
    names: ['Glacia', 'Frostia', 'Cryosaphira'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'oversized_weapon', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['frost_wand', 'glacial_staff', 'saphira_zero'],
    deliveries: ['frost_paw', 'glacier_rend', 'frost_nova'],
    vfxMotif: 'ice_prism', palette: ['#60EFFF', '#E0F7FF', '#081829'], boardStyle: 'frost_mandala',
    role: 'mystic', skillBase: ['Băng Trượng Thánh Giáp', 'Hàn Băng Kết Giới', 'Băng Hậu Tuyết Trượng', 'Tuyệt Đối Linh Độ'],
  },
  {
    batch: 'lo-05', code: '0652', element: 'earth', slug: 'umbrahorn',
    names: ['Amethys', 'Chainwisp', 'Umbrahorn'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['gothic_abyss'], geo: 'spiral_vortex', material: 'shadow_cloth',
    anchor: 'flowing_ribbons_tails', vibe: 'mischievous_dark', wings: false, style: 'ranged',
    vfxSlugs: ['violet_chain', 'shackle_bind', 'umbra_collapse'],
    deliveries: ['shard_sting', 'venom_crystal', 'abyssal_web'],
    vfxMotif: 'obsidian_shard', palette: ['#C084FC', '#F472B6', '#190A24'], boardStyle: 'chain_seal',
    role: 'mystic', skillBase: ['Tử Giác Xiềng Xích', 'Huyền Lụa Trói Hồn', 'U Minh Thạch Xích', 'Hư Không Vĩnh Trói'],
  },
  {
    batch: 'lo-05', code: '0768', element: 'water', slug: 'glaciatitan',
    names: ['Yetikid', 'Frostbrute', 'Glaciatitan'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_heavy', 'grounded_heavy'],
    motif: ['tribal_primal'], geo: 'dominant_monolith', material: 'organic',
    anchor: 'asymmetric_limb', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['snow_smash', 'tundra_crush', 'glacier_avalanche'],
    deliveries: ['frost_paw', 'glacier_rend', 'blizzard_fang'],
    vfxMotif: 'ice_claw', palette: ['#38BDF8', '#FACC15', '#0A1926'], boardStyle: 'tundra_quake',
    role: 'bulwark', skillBase: ['Băng Mao Cự Tý', 'Tuyết Sơn Bạo Kích', 'Hoàng Giác Tuyết Quái', 'Băng Hà Lở Tuyết'],
  },
  {
    batch: 'lo-05', code: '0844', element: 'earth', slug: 'monocrown',
    names: ['Noirbun', 'Ribbonyx', 'Monocrown'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['gothic_abyss'], geo: 'asymmetric_dynamic', material: 'shadow_cloth',
    anchor: 'flowing_ribbons_tails', vibe: 'mischievous_dark', wings: false, style: 'ranged',
    vfxSlugs: ['noir_ribbon', 'crimson_gaze', 'monochrome_rift'],
    deliveries: ['shard_sting', 'venom_crystal', 'obsidian_cataclysm'],
    vfxMotif: 'obsidian_shard', palette: ['#F43F5E', '#E2E8F0', '#140A12'], boardStyle: 'noir_crest',
    role: 'agile', skillBase: ['Hắc Bạch Huyết Mục', 'Song Nhĩ Lụa Ảnh', 'Ám Thạch Dải Ruy Băng', 'Vô Sắc Đoạn Hồn'],
  },
  {
    batch: 'lo-05', code: '1095', element: 'metal', slug: 'aurumguard',
    names: ['Spearkid', 'Gildlance', 'Aurumguard'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_agile', 'grounded_heavy'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'oversized_weapon', vibe: 'regal_mystic', wings: false, style: 'melee',
    vfxSlugs: ['gild_thrust', 'royal_pike', 'aurum_phalanx'],
    deliveries: ['blade_shift', 'lance_array', 'judgement_cross'],
    vfxMotif: 'star_lance', palette: ['#FBBF24', '#F8FAFC', '#1E170A'], boardStyle: 'royal_spear',
    role: 'bulwark', skillBase: ['Kim Giáp Trường Thương', 'Hoàng Kim Đột Phá', 'Thánh Thương Phá Trận', 'Kim Vệ Bất Bại'],
  },
  {
    batch: 'lo-05', code: '1101', element: 'metal', slug: 'ryugetsu',
    names: ['Jadokid', 'Kenseki', 'Ryugetsu'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'asymmetric_limb', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['jade_jab', 'crimson_stance', 'ryugetsu_palm'],
    deliveries: ['blade_shift', 'aegis_cleave', 'thunder_cleave'],
    vfxMotif: 'sword_arc', palette: ['#2DD4BF', '#F43F5E', '#0B1D1B'], boardStyle: 'martial_jade',
    role: 'striker', skillBase: ['Ngọc Võ Tông Sư', 'Xích Phi Quyền Phong', 'Kim Ngọc Lôi Quyền', 'Long Nguyệt Phá Sơn'],
  },
  {
    batch: 'lo-05', code: '1127', element: 'metal', slug: 'astralpegasus',
    names: ['Pegakid', 'Galecorn', 'Astralpegasus'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'winged_majesty', vibe: 'regal_mystic', wings: true, style: 'melee',
    vfxSlugs: ['horn_gleam', 'gale_gallop', 'pegasus_meteor'],
    deliveries: ['silver_slash', 'lance_array', 'sovereign_core'],
    vfxMotif: 'star_lance', palette: ['#7DD3FC', '#FB7185', '#0D172B'], boardStyle: 'celestial_wing',
    role: 'agile', skillBase: ['Thiên Mã Kim Giác', 'Bạch Dực Xuyên Vân', 'Hồng Ngọc Lưu Tinh', 'Thiên Mã Giáng Thế'],
  },

  // ── Lô 06 (6 Rank-A lines) ──
  {
    batch: 'lo-06', code: '1139', element: 'earth', slug: 'monolithox',
    names: ['Boulderkid', 'Cragpaw', 'Monolithox'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_heavy', 'grounded_heavy'],
    motif: ['mythic_ancient'], geo: 'dominant_monolith', material: 'ancient_stone',
    anchor: 'asymmetric_limb', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['crag_swipe', 'seismic_paw', 'monolith_crush'],
    deliveries: ['crystal_claw', 'crystal_quake', 'geode_cataclysm'],
    vfxMotif: 'geode_spike', palette: ['#D97706', '#FDE68A', '#1F1408'], boardStyle: 'ancient_crag',
    role: 'bulwark', skillBase: ['Cự Trảo Bàn Thạch', 'Nham Thạch Chấn Địa', 'Hoàng Sa Bạo Trảo', 'Cự Thạch Thần Thú'],
  },
  {
    batch: 'lo-06', code: '1388', element: 'metal', slug: 'sovereigna',
    names: ['Chibiknight', 'Ribbonpaladin', 'Sovereigna'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_agile', 'floating_hover'],
    motif: ['xuanhuan', 'royal_celestial'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'flowing_ribbons_tails', vibe: 'regal_mystic', wings: false, style: 'melee',
    vfxSlugs: ['wave_mail', 'silk_aegis', 'sovereign_arc'],
    deliveries: ['silver_slash', 'aegis_cleave', 'sovereign_core'],
    vfxMotif: 'sword_arc', palette: ['#60A5FA', '#FDE047', '#0C172B'], boardStyle: 'imperial_silk',
    role: 'bulwark', skillBase: ['Kim Lụa Hộ Tâm', 'Sóng Kim Liên Trảm', 'Hiệp Sĩ Thiên Lụa', 'Hoàng Kim Đế Ấn'],
  },
  {
    batch: 'lo-06', code: '1767', element: 'fire', slug: 'homurao',
    names: ['Blazekit', 'Pyretails', 'Homurao'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'flowing_ribbons_tails', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['ember_tail', 'triple_flare', 'homura_inferno'],
    deliveries: ['ember_jab', 'crescent_rend', 'dragon_inferno'],
    vfxMotif: 'flame_scythe', palette: ['#FF6B35', '#FFF0B3', '#260E06'], boardStyle: 'triple_flame',
    role: 'striker', skillBase: ['Tam Vĩ Liệt Hỏa', 'Bạch Bờm Xích Trảo', 'Tam Tầng Hỏa Vĩ', 'Viêm Vương Phần Thiên'],
  },
  {
    batch: 'lo-06', code: '1809', element: 'earth', slug: 'tempusarcan',
    names: ['Ticklet', 'Chronojest', 'Tempusarcan'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'floating_hover', 'floating_hover'],
    motif: ['gothic_abyss', 'mythic_ancient'], geo: 'sacred_symmetry', material: 'crystal',
    anchor: 'orbiting_relics', vibe: 'mischievous_dark', wings: false, style: 'ranged',
    vfxSlugs: ['clock_card', 'arcana_deal', 'chrono_grand'],
    deliveries: ['shard_sting', 'venom_crystal', 'abyssal_web'],
    vfxMotif: 'clock_rune', palette: ['#F59E0B', '#A78BFA', '#181124'], boardStyle: 'chrono_deck',
    role: 'mystic', skillBase: ['Thời Gian Cổ Ấn', 'Pha Lê Ma Bài', 'Đồng Hồ Định Mệnh', 'Đại Ảo Thuật Thời Không'],
  },
  {
    batch: 'lo-06', code: '1821', element: 'wood', slug: 'verdantron',
    names: ['Sproutbot', 'Viridmech', 'Verdantron'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_heavy', 'grounded_heavy'],
    motif: ['cyber_mecha'], geo: 'dominant_monolith', material: 'mecha',
    anchor: 'asymmetric_limb', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['bio_bolt', 'crystal_claws', 'verdant_reactor'],
    deliveries: ['leaf_dart', 'thorn_flurry', 'worldtree_storm'],
    vfxMotif: 'mecha_blade', palette: ['#22C55E', '#67E8F9', '#071E12'], boardStyle: 'bio_circuit',
    role: 'bulwark', skillBase: ['Lõi Mộc Cơ Giới', 'Pha Lê Mộc Trảo', 'Thảo Cơ Phản Ứng', 'Cự Nhân Mộc Giáp'],
  },
  {
    batch: 'lo-06', code: '2213', element: 'fire', slug: 'crimsonfang',
    names: ['Rubypaw', 'Magmalynx', 'Crimsonfang'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_heavy'],
    motif: ['tribal_primal'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'low_predator_coil', vibe: 'brutal_heavy', wings: false, style: 'melee',
    vfxSlugs: ['ruby_bite', 'magma_pounce', 'crimson_maul'],
    deliveries: ['ember_jab', 'crimson_combo', 'dragon_fist'],
    vfxMotif: 'claw_burst', palette: ['#E11D48', '#FB923C', '#240810'], boardStyle: 'magma_fang',
    role: 'bruiser', skillBase: ['Huyết Lang Dung Nham', 'Hỏa Giác Xung Kích', 'Xích Thú Liệt Trảo', 'Dung Nham Bạo Thú'],
  },

  // ── Lô 07 (9 lines: 6 Rank-C + 3 Rank-A) ──
  {
    batch: 'lo-07', code: '0303', element: 'water', slug: 'cryocrown',
    names: ['Icetot', 'Frostclaw', 'Cryocrown'],
    entity: 'elemental_cosmic', rigs: ['grounded_small', 'grounded_agile', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'spiral_vortex', material: 'crystal',
    anchor: 'asymmetric_limb', vibe: 'regal_mystic', wings: false, style: 'melee',
    vfxSlugs: ['rime_snip', 'ice_gauntlet', 'cryo_vortex'],
    deliveries: ['frost_paw', 'glacier_rend', 'frost_nova'],
    vfxMotif: 'ice_claw', palette: ['#38E4FF', '#E0F2FE', '#071826'], boardStyle: 'ice_crown',
    role: 'striker', skillBase: ['Băng Miện Tinh Thể', 'Hàn Băng Cự Trảo', 'Lốc Xoáy Băng Giá', 'Vương Miện Cực Băng'],
  },
  {
    batch: 'lo-07', code: '0398', element: 'metal', slug: 'rhombarch',
    names: ['Runetot', 'Sigilmage', 'Rhombarch'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'floating_hover', 'floating_hover'],
    motif: ['xuanhuan', 'mythic_ancient'], geo: 'sacred_symmetry', material: 'shadow_cloth',
    anchor: 'orbiting_relics', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['rune_spark', 'tri_rhombus', 'arch_mantra'],
    deliveries: ['silver_slash', 'volt_siphon', 'sovereign_core'],
    vfxMotif: 'diamond_seal', palette: ['#FACC15', '#818CF8', '#14142B'], boardStyle: 'rhombus_seal',
    role: 'mystic', skillBase: ['Tam Ấn Hình Thoi', 'Kim Thêu Pháp Trận', 'Lăng Ấn Xuyên Thấu', 'Đại Pháp Sư Kim Ấn'],
  },
  {
    batch: 'lo-07', code: '0562', element: 'water', slug: 'shirakitsune',
    names: ['Kitfrost', 'Yukigitsune', 'Shirakitsune'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'flowing_ribbons_tails', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['snow_yip', 'fox_blizzard', 'kitsune_frost'],
    deliveries: ['frost_paw', 'maelstrom_veil', 'blizzard_fang'],
    vfxMotif: 'ice_prism', palette: ['#93C5FD', '#FFFFFF', '#0B1629'], boardStyle: 'snow_fox',
    role: 'agile', skillBase: ['Bạch Hồ Tuyết Ảnh', 'Hàn Hồ Vĩ Kích', 'Tuyết Hồ Băng Huyễn', 'Cửu Hàn Bạch Hồ'],
  },
  {
    batch: 'lo-07', code: '0566', element: 'water', slug: 'pelagios',
    names: ['Wavelet', 'Tidescarf', 'Pelagios'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'floating_hover', 'serpentine_coil'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'pure_energy',
    anchor: 'flowing_ribbons_tails', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['ripple_jet', 'crest_surge', 'pelagic_roar'],
    deliveries: ['bubble_jet', 'maelstrom_veil', 'abyssal_deluge'],
    vfxMotif: 'tidal_wave', palette: ['#22D3EE', '#A5F3FC', '#061B24'], boardStyle: 'wave_crest',
    role: 'mystic', skillBase: ['Tam Tầng Thủy Mào', 'Thanh Ba Hải Lụa', 'Triều Dâng Thủy Quyền', 'Hải Vương Nộ Triều'],
  },
  {
    batch: 'lo-07', code: '0606', element: 'water', slug: 'iridescorn',
    names: ['Prispony', 'Skylance', 'Iridescorn'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'floating_hover', 'floating_hover'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'flowing_ribbons_tails', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['prism_trot', 'rainbow_horn', 'iridescent_sky'],
    deliveries: ['bubble_jet', 'maelstrom_veil', 'frost_nova'],
    vfxMotif: 'star_lance', palette: ['#67E8F9', '#F9A8D4', '#0E172A'], boardStyle: 'prism_silk',
    role: 'agile', skillBase: ['Thất Sắc Kỳ Lân', 'Cầu Vồng Thủy Giác', 'Pha Lê Phi Mã', 'Thiên Hồng Hải Lân'],
  },
  {
    batch: 'lo-07', code: '1100', element: 'water', slug: 'nereidia',
    names: ['Coralyn', 'Veilwave', 'Nereidia'],
    entity: 'elemental_cosmic', rigs: ['floating_hover', 'serpentine_coil', 'serpentine_coil'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'pure_energy',
    anchor: 'flowing_ribbons_tails', vibe: 'ethereal_dreamy', wings: false, style: 'ranged',
    vfxSlugs: ['coral_swirl', 'veil_spiral', 'nereid_abyss'],
    deliveries: ['bubble_jet', 'maelstrom_veil', 'abyssal_deluge'],
    vfxMotif: 'tidal_wave', palette: ['#38BDF8', '#6EE7B7', '#061B26'], boardStyle: 'spiral_veil',
    role: 'mystic', skillBase: ['Tam Lớp Thủy Voan', 'Hải Tinh Xoáy Sóng', 'Bích Ba Vương Miện', 'Thủy Thần Hải Xoáy'],
  },
  {
    batch: 'lo-07', code: '2944', element: 'water', slug: 'borealrex',
    names: ['Gildcub', 'Prismmane', 'Borealrex'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'grounded_heavy'],
    motif: ['royal_celestial'], geo: 'asymmetric_dynamic', material: 'crystal',
    anchor: 'flowing_ribbons_tails', vibe: 'regal_mystic', wings: false, style: 'melee',
    vfxSlugs: ['frost_cub', 'gold_mane', 'boreal_prism'],
    deliveries: ['frost_paw', 'glacier_rend', 'blizzard_fang'],
    vfxMotif: 'ice_prism', palette: ['#38BDF8', '#FDE047', '#0A1626'], boardStyle: 'boreal_gold',
    role: 'bruiser', skillBase: ['Kim Giáp Băng Sư', 'Lăng Kính Hàn Bờm', 'Hoàng Kim Băng Nha', 'Cực Bắc Băng Vương'],
  },
  {
    batch: 'lo-07', code: '2990', element: 'fire', slug: 'gokuro',
    names: ['Enzaru', 'Kinkong', 'Gokuro'],
    entity: 'humanoid_avatar', rigs: ['grounded_small', 'grounded_agile', 'grounded_agile'],
    motif: ['xuanhuan'], geo: 'asymmetric_dynamic', material: 'armored_metal',
    anchor: 'oversized_weapon', vibe: 'fierce_agile', wings: false, style: 'melee',
    vfxSlugs: ['cloud_rod', 'golden_staff', 'gokuro_tempest'],
    deliveries: ['ember_jab', 'crimson_combo', 'dragon_fist'],
    vfxMotif: 'flame_scythe', palette: ['#F97316', '#FACC15', '#261006'], boardStyle: 'cloud_staff',
    role: 'striker', skillBase: ['Kim Cô Hỏa Vân', 'Như Ý Bạo Côn', 'Hỏa Hầu Toàn Phong', 'Đấu Chiến Thắng Hỏa'],
  },
  {
    batch: 'lo-07', code: '2999', element: 'metal', slug: 'argentis',
    names: ['Carapip', 'Prismclaw', 'Argentis'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'floating_hover', 'radiant_emblem'],
    motif: ['cyber_mecha'], geo: 'sacred_symmetry', material: 'crystal',
    anchor: 'asymmetric_limb', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['silver_pincer', 'refract_core', 'argent_nova'],
    deliveries: ['spark_bite', 'volt_siphon', 'thunder_matrix'],
    vfxMotif: 'diamond_seal', palette: ['#E2E8F0', '#38D9FF', '#0F172A'], boardStyle: 'crystal_prism',
    role: 'bulwark', skillBase: ['Khúc Xạ Pha Lê', 'Song Kìm Ngân Giáp', 'Lõi Quang Khúc Xạ', 'Bạch Ngân Tinh Thể'],
  },

  // ── Lô 08 (2 evolvable lines: D + C; Rank-S 1756 is fixed_legendary Tidecrest) ──
  {
    batch: 'lo-08', code: '0055', element: 'wood', slug: 'sylvamane',
    names: ['Seedling', 'Fernpaw', 'Sylvamane'],
    entity: 'beast_mythic', rigs: ['floating_hover', 'grounded_agile', 'grounded_heavy'],
    motif: ['tribal_primal'], geo: 'asymmetric_dynamic', material: 'organic',
    anchor: 'flowing_ribbons_tails', vibe: 'playful_bright', wings: false, style: 'melee',
    vfxSlugs: ['seed_flutter', 'fern_strike', 'sylva_roar'],
    deliveries: ['leaf_dart', 'thorn_flurry', 'emerald_howl'],
    vfxMotif: 'leaf_spear', palette: ['#4ADE80', '#BEF264', '#081F0E'], boardStyle: 'fern_grove',
    role: 'bruiser', skillBase: ['Mầm Diệp Sinh Lực', 'Dương Xỉ Bạo Trảo', 'Bờm Lá Cuồng Phong', 'Rừng Già Thức Tỉnh'],
  },
  {
    batch: 'lo-08', code: '2012', element: 'water', slug: 'mitsunami',
    names: ['Frosmi', 'Twinwave', 'Mitsunami'],
    entity: 'beast_mythic', rigs: ['grounded_small', 'grounded_agile', 'serpentine_coil'],
    motif: ['xuanhuan'], geo: 'spiral_vortex', material: 'crystal',
    anchor: 'flowing_ribbons_tails', vibe: 'regal_mystic', wings: false, style: 'ranged',
    vfxSlugs: ['frost_curl', 'twin_tide', 'mitsu_deluge'],
    deliveries: ['bubble_jet', 'maelstrom_veil', 'abyssal_deluge'],
    vfxMotif: 'tidal_wave', palette: ['#38E4FF', '#818CF8', '#081629'], boardStyle: 'triple_wave',
    role: 'mystic', skillBase: ['Tam Vĩ Băng Ba', 'Song Lãng Cuộn Sóng', 'Băng Miện Thủy Hoa', 'Tam Vĩ Đại Hồng Thủy'],
  },
];

// Rank-S fixed_legendary Pet from lo-08/1756 (already authored at assets/intake/pet/tidecrest/blueprint.json).
export const TIDECREST_SPEC = {
  batch: 'lo-08',
  code: '1756',
  id: 'tidecrest',
  name: 'Tidecrest',
  element: 'water',
  tier: 's',
  studio_key: '1756-D3',
  rank: 'S',
  progression_type: 'fixed_legendary',
  form: null,
  fixed_legendary: true,
  evolution_line: 'tidecrest_line',
  evolves_from: null,
  rig_archetype: 'flyer',
  vfx_profile: 'vfx_water_tidecrest_prism_aegis',
  delivery: 'frost_nova',
  vfxMotif: 'ice_prism',
  palette: ['#5CE1FF', '#FFE680', '#071929'],
  boardStyle: 'prism_aegis',
  native_facing: 'right',
  max_hp: 1530,
  atk: 68,
  def: 47,
  speed: 109,
  max_shield: 520,
  passive: {
    id: 'tidecrest_passive',
    name: 'Lưu Ly Băng Dực',
    element: 'water',
    description: 'Bắt đầu mỗi lượt nhận +16 Khiên hộ mệnh từ bốn cánh lưu ly.',
    effect: { type: 'turn_start_shield', amount: 16 },
  },
  rage_skill: {
    id: 'tidecrest_rage',
    name: 'Tinh Tú Lưu Ly Phá',
    element: 'water',
    description: 'Tiêu 100 Nộ phóng luồng băng tinh tú gây 162 sát thương và tăng 19% Công trong 2 lượt.',
    rage_cost: 100,
    ends_turn: true,
    effect: {
      type: 'power_strike',
      base: 162,
      self_status: { kind: 'atk_up', magnitude_pm: 190, remaining_turns: 2 },
      target_status: null,
    },
  },
  ultimate_card: {
    id: 'tide_sanctuary',
    name: 'Lưu Ly Hồi Giáp',
    element: 'water',
    pet_tier: 's',
    description: 'Nhận 55 Khiên và giữ lượt. Hồi 9,5% Khiên tối đa mỗi lượt trong 2 lượt.',
    cost: { mana: 35, rage: 0, elemental_charge: 15 },
    cooldown: 4,
    ends_turn: false,
    effect: {
      type: 'guard_buff',
      shield: 55,
      self_status: { kind: 'shield_regen', magnitude_pm: 95, remaining_turns: 2 },
    },
    owner_pet_id: 'tidecrest',
  },
};

// Role-based stat baselines (strictly monotonic basic < s < mega across all 5 stats).
// Calibrated slightly upward for Wood (faces more Metal counters) and downward for Earth (faces more Water prey).
const ROLE_BASE = {
  striker: {
    basic: { hp: 1185, atk: 62, def: 35, spd: 105, shd: 405 },
    s:     { hp: 1425, atk: 75, def: 43, spd: 111, shd: 475 },
    mega:  { hp: 1710, atk: 89, def: 51, spd: 116, shd: 555 },
  },
  agile: {
    basic: { hp: 1195, atk: 61, def: 36, spd: 108, shd: 415 },
    s:     { hp: 1445, atk: 73, def: 44, spd: 114, shd: 485 },
    mega:  { hp: 1730, atk: 86, def: 52, spd: 119, shd: 570 },
  },
  bruiser: {
    basic: { hp: 1220, atk: 60, def: 38, spd: 101, shd: 430 },
    s:     { hp: 1475, atk: 73, def: 46, spd: 107, shd: 500 },
    mega:  { hp: 1770, atk: 86, def: 54, spd: 112, shd: 585 },
  },
  bulwark: {
    basic: { hp: 1240, atk: 58, def: 39, spd: 98, shd: 445 },
    s:     { hp: 1500, atk: 71, def: 48, spd: 104, shd: 515 },
    mega:  { hp: 1810, atk: 83, def: 56, spd: 110, shd: 600 },
  },
  mystic: {
    basic: { hp: 1205, atk: 60, def: 37, spd: 104, shd: 420 },
    s:     { hp: 1455, atk: 73, def: 45, spd: 110, shd: 490 },
    mega:  { hp: 1745, atk: 87, def: 53, spd: 115, shd: 575 },
  },
};

const PET_STAT_TWEAK = {
  water_cryosaphira_01: { hp: -22, atk: -1, shd: -10 },
};

const ELEMENT_BALANCE_OFFSET = {
  wood:  { hp: +35, atk: +2, def: +1, spd: 0,  shd: +15 },
  fire:  { hp: -35, atk: -2, def: -1, spd: 0,  shd: -15 },
  metal: { hp: +10, atk: +1, def: 0,  spd: 0,  shd: +5 },
  water: { hp: 0,   atk: 0,  def: 0,  spd: 0,  shd: 0 },
  earth: { hp: -10, atk: 0,  def: 0,  spd: 0,  shd: -5 },
};

function makePassive(line, stageIdx, lineIdx) {
  const id = `${line.slug}_passive_0${stageIdx + 1}`;
  const tierLabels = ['Sơ Khởi', 'Thức Tỉnh', 'Tối Thượng'];
  const name = `${line.skillBase[0]} · ${tierLabels[stageIdx]}`;
  const kindSlot = (lineIdx + stageIdx) % 5;
  if (kindSlot === 0) {
    const bonus = [115, 160, 200][stageIdx];
    return {
      id, name, element: line.element,
      description: `Tăng ${Math.round(bonus / 10)}% sát thương đòn Ngũ Hành và kỹ năng của ${line.names[stageIdx]}.`,
      effect: { type: 'elemental_mastery', bonus_pm: bonus },
    };
  }
  if (kindSlot === 1) {
    const amount = [9, 13, 17][stageIdx];
    return {
      id, name, element: line.element,
      description: `Đầu mỗi lượt hồi +${amount} Khiên nguyên tố bảo hộ cho ${line.names[stageIdx]}.`,
      effect: { type: 'turn_start_shield', amount },
    };
  }
  if (kindSlot === 2) {
    const red = [65, 90, 115][stageIdx];
    return {
      id, name, element: line.element,
      description: `Giảm ${(red / 10).toFixed(1)}% sát thương trực tiếp nhận vào.`,
      effect: { type: 'damage_mitigation', reduction_pm: red },
    };
  }
  if (kindSlot === 3) {
    const statusKind = line.element === 'wood' || line.element === 'water' ? 'poison' : 'burn';
    const mag = [18, 22, 26][stageIdx];
    return {
      id, name, element: line.element,
      description: `Đòn Ngũ Hành gây ${statusKind === 'poison' ? 'Trúng Độc' : 'Thiêu Đốt'} ${mag}‰ trong 2 lượt.`,
      effect: {
        type: 'on_elemental_hit_status',
        status: { kind: statusKind, magnitude_pm: mag, remaining_turns: 2 },
      },
    };
  }
  const bonus = [175, 225, 275][stageIdx];
  return {
    id, name, element: line.element,
    description: `Khi HP dưới 45%, tăng ${Math.round(bonus / 10)}% sát thương phản công.`,
    effect: { type: 'low_hp_fury', threshold_pm: 450, bonus_pm: bonus },
  };
}

function makeRageSkill(line, stageIdx, lineIdx) {
  const id = `${line.slug}_rage_0${stageIdx + 1}`;
  const tierTag = ['Sơ Kích', 'Liên Phá', 'Cực Hạn'][stageIdx];
  const name = `${line.skillBase[1]} · ${tierTag}`;
  const pattern = (lineIdx + stageIdx) % 3;

  // Stage 0 (basic): ends_turn: true damage/utility strikes matching baseline basic roster
  if (stageIdx === 0) {
    if (pattern === 0) {
      return {
        id, name, element: line.element,
        description: `Tiêu 100 Nộ tung đòn trọng kích 106 sát thương và tăng 12% Công trong 2 lượt.`,
        rage_cost: 100, ends_turn: true,
        effect: {
          type: 'power_strike', base: 106,
          self_status: { kind: 'atk_up', magnitude_pm: 120, remaining_turns: 2 },
          target_status: null,
        },
      };
    }
    if (pattern === 1) {
      const statusKind = line.element === 'fire' ? 'burn' : line.element === 'wood' ? 'poison' : null;
      return {
        id, name, element: line.element,
        description: `Tiêu 100 Nộ kích nổ năng lượng hệ gây 88 + 10/ngọc Hệ sát thương.`,
        rage_cost: 100, ends_turn: true,
        effect: {
          type: 'board_surge', base: 88, per_elemental: 10,
          target_status: statusKind ? { kind: statusKind, magnitude_pm: 20, remaining_turns: 2 } : null,
        },
      };
    }
    return {
      id, name, element: line.element,
      description: `Tiêu 100 Nộ phóng đòn phản chấn 102 sát thương và hồi 8% Khiên tối đa mỗi lượt trong 2 lượt.`,
      rage_cost: 100, ends_turn: true,
      effect: {
        type: 'power_strike', base: 102,
        self_status: { kind: 'shield_regen', magnitude_pm: 80, remaining_turns: 2 },
        target_status: null,
      },
    };
  }

  // Stage 1 (s) & Stage 2 (mega): free-action (ends_turn: false) gem_transform or guard_buff
  // matching the exact baseline S/Mega tactical tempo so AI activates every rage skill cleanly.
  if (pattern === 0) {
    const fromGem = stageIdx === 1 ? 'mana' : 'shield';
    return {
      id, name, element: line.element,
      description: `Tiêu 100 Nộ chuyển toàn bộ ngọc ${fromGem === 'mana' ? 'Mana' : 'Khiên'} thành ngọc Ngũ Hành, không mất lượt.`,
      rage_cost: 100, ends_turn: false,
      effect: { type: 'gem_transform', from_gem: fromGem, to_gem: 'elemental' },
    };
  }
  if (pattern === 1) {
    const fromGem = stageIdx === 1 ? 'shield' : 'mana';
    const toGem = stageIdx === 1 ? 'elemental' : 'sword';
    return {
      id, name, element: line.element,
      description: `Tiêu 100 Nộ chuyển toàn bộ ngọc ${fromGem === 'mana' ? 'Mana' : 'Khiên'} thành ngọc ${toGem === 'sword' ? 'Kiếm' : 'Ngũ Hành'}, không mất lượt.`,
      rage_cost: 100, ends_turn: false,
      effect: { type: 'gem_transform', from_gem: fromGem, to_gem: toGem },
    };
  }
  const fromGem = stageIdx === 1 ? 'mana' : 'shield';
  return {
    id, name, element: line.element,
    description: `Tiêu 100 Nộ chuyển toàn bộ ngọc ${fromGem === 'mana' ? 'Mana' : 'Khiên'} thành ngọc Kiếm, không mất lượt.`,
    rage_cost: 100, ends_turn: false,
    effect: { type: 'gem_transform', from_gem: fromGem, to_gem: 'sword' },
  };
}

function makeUltimateCard(line, stageIdx, lineIdx) {
  if (stageIdx === 0) return null;
  const petId = `${line.element}_${line.slug}_0${stageIdx + 1}`;
  const vfxSlug = line.vfxSlugs[stageIdx];
  const id = `${petId}_${vfxSlug}`;
  const petTier = stageIdx === 1 ? 's' : 'mega';
  const name = stageIdx === 1 ? line.skillBase[2] : line.skillBase[3];
  if (stageIdx === 1) {
    const mode = lineIdx % 3;
    if (mode === 0) {
      return {
        id, name, element: line.element, pet_tier: petTier,
        description: `Thẻ Ultimate của ${line.names[stageIdx]}: giáng đòn mạnh gây 122 sát thương và tăng 15% Công trong 2 lượt.`,
        cost: { mana: 30, rage: 0, elemental_charge: 10 },
        cooldown: 2, ends_turn: true,
        effect: {
          type: 'power_strike', base: 122,
          self_status: { kind: 'atk_up', magnitude_pm: 150, remaining_turns: 2 },
          target_status: null,
        },
      };
    }
    if (mode === 1) {
      return {
        id, name, element: line.element, pet_tier: petTier,
        description: `Thẻ Ultimate của ${line.names[stageIdx]}: dội sóng nguyên tố gây 94 + 13 sát thương mỗi ngọc Hệ trên bàn.`,
        cost: { mana: 30, rage: 0, elemental_charge: 10 },
        cooldown: 2, ends_turn: true,
        effect: { type: 'board_surge', base: 94, per_elemental: 13, target_status: null },
      };
    }
    return {
      id, name, element: line.element, pet_tier: petTier,
      description: `Thẻ Ultimate của ${line.names[stageIdx]}: công kích 118 sát thương và hồi 8% Khiên tối đa mỗi lượt trong 2 lượt.`,
      cost: { mana: 30, rage: 0, elemental_charge: 10 },
      cooldown: 2, ends_turn: true,
      effect: {
        type: 'power_strike', base: 118,
        self_status: { kind: 'shield_regen', magnitude_pm: 80, remaining_turns: 2 },
        target_status: null,
      },
    };
  }
  const mode = lineIdx % 2;
  if (mode === 0) {
    return {
      id, name, element: line.element, pet_tier: petTier,
      description: `Thẻ Ultimate của ${line.names[stageIdx]}: bùng nổ nguyên tố tối thượng gây 98 + 14 sát thương theo ngọc Hệ.`,
      cost: { mana: 35, rage: 0, elemental_charge: 10 },
      cooldown: 2, ends_turn: true,
      effect: { type: 'board_surge', base: 98, per_elemental: 14, target_status: null },
    };
  }
  const statusKind = line.element === 'fire' ? 'burn' : line.element === 'wood' ? 'poison' : null;
  return {
    id, name, element: line.element, pet_tier: petTier,
    description: `Thẻ Ultimate của ${line.names[stageIdx]}: tuyệt kỹ bạo phát gây 134 sát thương và tăng 15% Công trong 2 lượt.`,
    cost: { mana: 35, rage: 0, elemental_charge: 10 },
    cooldown: 2, ends_turn: true,
    effect: {
      type: 'power_strike', base: 134,
      self_status: { kind: 'atk_up', magnitude_pm: 150, remaining_turns: 2 },
      target_status: statusKind ? { kind: statusKind, magnitude_pm: 24, remaining_turns: 2 } : null,
    },
  };
}

export function buildApprovedWaveEntries() {
  const pets = [];
  const passives = [];
  const rageSkills = [];
  const cards = [];
  const loadouts = [];
  const vfxSpecs = [];
  const petMetaList = [];

  APPROVED_EVOLVABLE_LINES.forEach((line, lineIdx) => {
    const roleStats = ROLE_BASE[line.role];
    const elemOff = ELEMENT_BALANCE_OFFSET[line.element];
    const jitter = (lineIdx % 3) - 1; // -1, 0, +1 small per-line variation

    for (let s = 0; s < 3; s++) {
      const form = s + 1;
      const tier = ['basic', 's', 'mega'][s];
      const bpTier = ['common_1', 'common_2', 'common_3'][s];
      const petId = `${line.element}_${line.slug}_0${form}`;
      const evolvesFrom = s === 0 ? null : `${line.element}_${line.slug}_0${form - 1}`;
      const nextPetId = s < 2 ? `${line.element}_${line.slug}_0${form + 1}` : null;
      const vfxKey = `vfx_${petId}_${line.vfxSlugs[s]}`;
      const base = roleStats[tier];
      const scaleMul = s === 0 ? 1 : s === 1 ? 1.15 : 1.3;

      const tweak = PET_STAT_TWEAK[petId] ?? {};
      const stats = {
        max_hp: Math.round(base.hp + elemOff.hp * scaleMul + jitter * 10 + (tweak.hp ?? 0)),
        atk: Math.round(base.atk + elemOff.atk * scaleMul + jitter + (tweak.atk ?? 0)),
        def: Math.round(base.def + elemOff.def * scaleMul + (tweak.def ?? 0)),
        speed: Math.round(base.spd + elemOff.spd + jitter + (tweak.spd ?? 0)),
        max_shield: Math.round(base.shd + elemOff.shd * scaleMul + jitter * 5 + (tweak.shd ?? 0)),
      };

      const petEntry = {
        id: petId,
        name: line.names[s],
        element: line.element,
        tier,
        evolution_line: `${line.slug}_line`,
        evolves_from: evolvesFrom,
        rig_archetype: line.wings ? 'flyer' : 'walker',
        vfx_profile: vfxKey,
        native_facing: 'right',
        max_hp: stats.max_hp,
        atk: stats.atk,
        def: stats.def,
        speed: stats.speed,
        max_shield: stats.max_shield,
        max_mana: 100,
        max_rage: 100,
        max_elemental_charge: 100,
      };
      pets.push(petEntry);

      const passive = makePassive(line, s, lineIdx);
      const rage = makeRageSkill(line, s, lineIdx);
      const card = makeUltimateCard(line, s, lineIdx);
      passives.push(passive);
      rageSkills.push(rage);
      if (card) cards.push(card);
      loadouts.push({
        pet_id: petId,
        element: line.element,
        passive_id: passive.id,
        rage_skill_id: rage.id,
        ultimate_card_id: card ? card.id : null,
      });

      const runeModes = ['floor', 'caster_target', 'sky_mandala'];
      vfxSpecs.push({
        vfxKey,
        petId,
        petName: line.names[s],
        element: line.element,
        material: line.material,
        delivery: line.deliveries[s],
        motif: line.vfxMotif,
        stage: form,
        primaryColor: line.palette[0],
        secondaryColor: line.palette[1],
        backdropTint: line.palette[2],
        boardStyle: line.boardStyle,
        displayName: `${line.names[s]} — ${line.skillBase[s === 0 ? 1 : s + 1]} VFX`,
        overrides: {
          rune_mode: runeModes[s],
          projectile_count: [1 + (lineIdx % 2), 3 + (lineIdx % 3), 5 + (lineIdx % 4)][s],
          ribbon_count: [2 + (lineIdx % 2), 4 + (lineIdx % 2), 6][s],
          mote_count: [12, 18, 26][s],
          primary_scale: [215 + (lineIdx % 4) * 8, 252 + (lineIdx % 4) * 8, 305 + (lineIdx % 4) * 8][s],
          impact_spin: Number(([0.42, 0.72, 1.02][s] + (lineIdx % 5) * 0.04).toFixed(2)),
          dramatic_dim: Number(([0.22, 0.35, 0.48][s]).toFixed(2)),
        },
      });

      petMetaList.push({
        kind: 'evolvable',
        batch: line.batch,
        code: line.code,
        form,
        petId,
        name: line.names[s],
        element: line.element,
        bpTier,
        catalogTier: tier,
        evolutionLine: `${line.slug}_line`,
        nextPetId,
        rigArchetype: line.wings ? 'flyer' : 'walker',
        motionRig: line.rigs[s],
        entityArchetype: line.entity,
        culturalMotif: line.motif,
        compositionGeometry: line.geo,
        material: line.material,
        silhouetteAnchor: line.anchor,
        vibe: line.vibe,
        hasWings: line.wings,
        attackStyle: line.style,
        scaleRatio: [0.78, 0.90, 1.0][s],
        vfxKey,
        palette: line.palette,
        stats,
        skillCard: card ?? {
          id: rage.id,
          name: rage.name,
          description: rage.description,
          isRageFallback: true,
        },
      });
    }
  });

  // Add Rank-S fixed_legendary Tidecrest (lo-08/1756-D3)
  pets.push({
    id: TIDECREST_SPEC.id,
    name: TIDECREST_SPEC.name,
    element: TIDECREST_SPEC.element,
    tier: TIDECREST_SPEC.tier,
    evolution_line: TIDECREST_SPEC.evolution_line,
    evolves_from: null,
    fixed_legendary: true,
    studio_key: TIDECREST_SPEC.studio_key,
    rank: TIDECREST_SPEC.rank,
    progression_type: TIDECREST_SPEC.progression_type,
    form: null,
    rig_archetype: TIDECREST_SPEC.rig_archetype,
    vfx_profile: TIDECREST_SPEC.vfx_profile,
    native_facing: TIDECREST_SPEC.native_facing,
    max_hp: TIDECREST_SPEC.max_hp,
    atk: TIDECREST_SPEC.atk,
    def: TIDECREST_SPEC.def,
    speed: TIDECREST_SPEC.speed,
    max_shield: TIDECREST_SPEC.max_shield,
    max_mana: 100,
    max_rage: 100,
    max_elemental_charge: 100,
  });
  passives.push(TIDECREST_SPEC.passive);
  rageSkills.push(TIDECREST_SPEC.rage_skill);
  cards.push(TIDECREST_SPEC.ultimate_card);
  loadouts.push({
    pet_id: TIDECREST_SPEC.id,
    element: TIDECREST_SPEC.element,
    passive_id: TIDECREST_SPEC.passive.id,
    rage_skill_id: TIDECREST_SPEC.rage_skill.id,
    ultimate_card_id: TIDECREST_SPEC.ultimate_card.id,
  });
  vfxSpecs.push({
    vfxKey: TIDECREST_SPEC.vfx_profile,
    petId: TIDECREST_SPEC.id,
    petName: TIDECREST_SPEC.name,
    element: TIDECREST_SPEC.element,
    material: 'crystal',
    delivery: TIDECREST_SPEC.delivery,
    motif: TIDECREST_SPEC.vfxMotif,
    stage: 3,
    primaryColor: TIDECREST_SPEC.palette[0],
    secondaryColor: TIDECREST_SPEC.palette[1],
    backdropTint: TIDECREST_SPEC.palette[2],
    boardStyle: TIDECREST_SPEC.boardStyle,
    displayName: 'Tidecrest — Lưu Ly Hồi Giáp VFX',
    overrides: {
      rune_mode: 'vertical_shield',
      projectile_count: 5,
      ribbon_count: 5,
      mote_count: 24,
      primary_scale: 295,
      impact_spin: 0.88,
      dramatic_dim: 0.44,
    },
  });
  petMetaList.push({
    kind: 'fixed_legendary_existing',
    batch: TIDECREST_SPEC.batch,
    code: TIDECREST_SPEC.code,
    form: 3,
    petId: TIDECREST_SPEC.id,
    name: TIDECREST_SPEC.name,
    element: TIDECREST_SPEC.element,
    vfxKey: TIDECREST_SPEC.vfx_profile,
    palette: TIDECREST_SPEC.palette,
    hasWings: true,
  });

  return { pets, passives, rageSkills, cards, loadouts, vfxSpecs, petMetaList };
}

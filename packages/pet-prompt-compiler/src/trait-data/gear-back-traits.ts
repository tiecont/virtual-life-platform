import type { TraitEntry } from '../traits';

export const WEAPON_SYSTEM_TRAITS: TraitEntry[] = [
  // Không vũ khí / Tự nhiên (2)
  {
    id: 'unarmed_arcane',
    label: 'Không Vũ Khí · Thuần Pháp Thuật',
    group: 'Không vũ khí / Tự nhiên',
    prompt:
      'completely unarmed silhouette channeling pure energy, floating sparks, or sacred gestures in bare hands',
    negative: ['no handheld sword', 'no spear', 'no gun', 'no heavy blade'],
    builtin: true,
  },
  {
    id: 'natural_fangs_claws',
    label: 'Nanh Vuốt & Sừng Tự Nhiên',
    group: 'Không vũ khí / Tự nhiên',
    prompt:
      'relying purely on razor-sharp biological claws, fangs, horns, and spiked tail limbs without artificial handheld weapons',
    negative: ['no handheld sword', 'no gun'],
    builtin: true,
  },

  // Cận chiến đơn ngoại cỡ (11)
  {
    id: 'greatblade_back_cross',
    label: 'Đại Kiếm Vắt Chéo Sau Lưng',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'one monumental oversized greatblade slung diagonally behind the back creating an unmistakable oblique X-silhouette across the torso',
    builtin: true,
  },
  {
    id: 'greatblade_forward_cleave',
    label: 'Cự Kiếm Vung Chém Phía Trước',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'oversized wide-profile rune greatsword brandished boldly forward in a dynamic sweeping slash arc',
    builtin: true,
  },
  {
    id: 'polearm_planted_pillar',
    label: 'Trường Thương / Kích Cắm Đất Trụ Lực',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'colossal ornate halberd or dragon-spear planted firmly at an anchor angle beside the wielder like a towering battle banner',
    builtin: true,
  },
  {
    id: 'colossal_scythe',
    label: 'Đại Lưỡi Hái Tử Thần',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'enormous crescent-bladed scythe arcing overhead with crisp geometric bevels and glowing energy edge',
    builtin: true,
  },
  {
    id: 'siege_hammer_mace',
    label: 'Cự Chùy / Búa Chiến Phá Thành',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'massive heavy-headed siege warhammer or flanged battle mace radiating kinetic weight and reactor vents',
    builtin: true,
  },
  {
    id: 'tower_shield_lance',
    label: 'Thuẫn Tháp & Thương Kỵ Sĩ',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt:
      'formidable geometric fortress tower-shield paired with a sharp piercing jousting lance',
    builtin: true,
  },
  {
    id: 'naginata_crescent_glaive',
    label: 'Thanh Long Đao / Trường Đao Bán Nguyệt',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt: 'long sweeping crescent-tipped Eastern dragon glaive / naginata balanced across both hands',
    builtin: true,
  },
  {
    id: 'katana_iaido_sheath',
    label: 'Thái Đao Katana & Vỏ Kiếm Khí (Iaido)',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt: 'sleek razor katana half-drawn from an ornate glowing scabbard crackling with swift wind/lightning energy',
    builtin: true,
  },
  {
    id: 'war_banner_standard',
    label: 'Chiến Kỳ / Cờ Lệnh Hầu Tướng Khổng Lồ',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt: 'tall emblazoned battle standard banner-pole wielded like a conquering lance with fluttering emblem streamers',
    builtin: true,
  },
  {
    id: 'crystal_trident_harpoon',
    label: 'Đinh Ba Hải Thần Khổng Lồ (Trident)',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt: 'majestic three-pronged oceanic/astral trident forged from gleaming crystal and gold filigree',
    builtin: true,
  },
  {
    id: 'colossal_ship_anchor',
    label: 'Mỏ Neo Chiến Hạm Khổng Lồ',
    group: 'Cận chiến đơn ngoại cỡ',
    prompt: 'enormous chained abyssal battleship anchor swung effortlessly over one shoulder like a brutal great-axe',
    builtin: true,
  },

  // Song vũ khí & Bất đối xứng (12)
  {
    id: 'dual_blades_daggers',
    label: 'Song Kiếm / Song Đao Sắc Lẹm',
    group: 'Song vũ khí & Bất đối xứng',
    prompt:
      'wielding matched twin jagged blades or twin reverse-grip plasma daggers positioned in aggressive X-stance angles',
    builtin: true,
  },
  {
    id: 'dual_heavy_cannons',
    label: 'Song Trọng Pháo Gắn Tay / Vai',
    group: 'Song vũ khí & Bất đối xứng',
    prompt:
      'twin heavy oversized mechanical/elemental energy cannons mounted symmetrically beside both forearms or shoulders with glowing muzzles',
    builtin: true,
  },
  {
    id: 'asymmetric_monster_claw',
    label: 'Một Tay Cự Trảo / Càng Quái Thú',
    group: 'Song vũ khí & Bất đối xứng',
    prompt:
      'one colossal oversized serrated monster claw or scythe-arm 2.5x larger than the agile off-hand creating stark left-right asymmetry',
    builtin: true,
  },
  {
    id: 'spectral_energy_limb',
    label: 'Cự Thủ Ma Thuật Bán Trong Suốt',
    group: 'Song vũ khí & Bất đối xứng',
    prompt:
      'one towering hard-edged translucent energy gauntlet or phantom arm projecting out from a rune cuff around the wielder',
    builtin: true,
  },
  {
    id: 'whip_chain_blade',
    label: 'Xích Đao / Roi Kiếm Uốn Lượn',
    group: 'Song vũ khí & Bất đối xứng',
    prompt:
      'segmented razor chain-blade or crystalline energy whip snaking dynamically in sweeping S-curves around the stance',
    builtin: true,
  },
  {
    id: 'twin_flame_chakrams',
    label: 'Song Luân / Vòng Nguyệt Đao (Chakram)',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'twin large bladed elemental ring-chakrams hovering or gripped like spinning sun-moon discs',
    builtin: true,
  },
  {
    id: 'twin_tonfa_breakers',
    label: 'Song Quải / Găng Phản Lực Đấm Xung Kích',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'paired sleek armored jet-tonfas or thruster-knuckles built for blistering close-quarters combos',
    builtin: true,
  },
  {
    id: 'twin_dragon_gauntlets',
    label: 'Song Quyền Đầu Rồng Thiết Giáp',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'two colossal fanged dragon-head siege gauntlets encasing both forearms with glowing maw cores',
    builtin: true,
  },
  {
    id: 'dual_energy_pistols',
    label: 'Song Súng Lục Ma Pháp / Gunfighter',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'twin ornate rune-engraved energy pistols leveled in crisp acrobatic gun-fu angles',
    builtin: true,
  },
  {
    id: 'twin_crescent_moonblades',
    label: 'Song Đao Trăng Khuyết Bắt Chéo',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'paired razor crescent moon-blades curving cleanly outward from the wrists in high-velocity arcs',
    builtin: true,
  },
  {
    id: 'meteor_flail_chain',
    label: 'Lưu Tinh Chùy Xích Sắt Khổng Lồ',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'massive spiked glowing meteor-ball swung outward on a taut heavy chain arc',
    builtin: true,
  },
  {
    id: 'bone_whip_spine',
    label: 'Roi Xương Sống Ma Thú (Bone Whip)',
    group: 'Song vũ khí & Bất đối xứng',
    prompt: 'segmented skeletal vertebra blade-whip coiling wickedly through mid-air',
    builtin: true,
  },

  // Đa vũ khí & Giàn pháo (9)
  {
    id: 'quad_x_cannon_arsenal',
    label: 'Giàn 4 Trọng Pháo Xếp Chữ X (Đa Vũ Khí)',
    group: 'Đa vũ khí & Giàn pháo',
    prompt:
      'four colossal oversized articulated heavy energy cannons/rail-pods mounted behind and around the core figure in a wide diagonal X-formation (2 upper, 2 lower towering 2.5-3.5x larger than the core body), showcasing mismatched dual-energy barrel markings and glowing core vents',
    builtin: true,
  },
  {
    id: 'floating_blade_swarm',
    label: 'Trận Vạn Kiếm Bay Quanh Lưng',
    group: 'Đa vũ khí & Giàn pháo',
    prompt:
      'multi-tiered radial arsenal of sharp floating spirit-swords or elemental daggers fanned behind the figure like a lethal blade halo',
    builtin: true,
  },
  {
    id: 'orbital_funnel_bits',
    label: 'Cụm Drone / Funnel Pháo Bay Quỹ Đạo',
    group: 'Đa vũ khí & Giàn pháo',
    prompt:
      'swarm of sleek autonomous floating magitech drone pods and prism laser turrets hovering in precision formation around the character',
    builtin: true,
  },
  {
    id: 'mixed_floating_armory',
    label: 'Kho Binh Khí Hỗn Hợp (Kiếm–Thương–Pháo–Khiên)',
    group: 'Đa vũ khí & Giàn pháo',
    prompt:
      'asymmetrical floating weapon-rack aura combining varied greatswords, halberds, shields, and cannons levitating at dramatic diagonal angles behind the hero',
    builtin: true,
  },
  {
    id: 'shoulder_missile_pods',
    label: 'Giàn Tên Lửa & Pháo Hạng Nặng Vai Lưng',
    group: 'Đa vũ khí & Giàn pháo',
    prompt: 'opened armored shoulder missile-pod arrays and dorsal artillery batteries bristling with glowing warheads',
    builtin: true,
  },
  {
    id: 'rotary_gatling_cannon',
    label: 'Đại Bác Xoay 6 Nòng (Gatling / Minigun)',
    group: 'Đa vũ khí & Giàn pháo',
    prompt: 'colossal multi-barrel rotary energy gatling cannon strapped cleanly to the arm with glowing ammo belts',
    builtin: true,
  },
  {
    id: 'pile_bunker_drill_arm',
    label: 'Mũi Khoan Xoắn Cơ Khí Khổng Lồ (Spiral Drill)',
    group: 'Đa vũ khí & Giàn pháo',
    prompt: 'giant conical spiral-grooved armored drill-lance encasing the primary arm ready to pierce',
    builtin: true,
  },
  {
    id: 'transforming_gunblade',
    label: 'Kiếm Súng Biến Hình Đa Năng (Gunblade)',
    group: 'Đa vũ khí & Giàn pháo',
    prompt: 'sleek oversized hybrid mechanical gun-blade combining a broad cleavage edge with an illuminated muzzle',
    builtin: true,
  },
  {
    id: 'orbital_laser_ring',
    label: 'Vòng Vệ Tinh Bắn Tia Laser Đa Điểm',
    group: 'Đa vũ khí & Giàn pháo',
    prompt: 'six to eight floating prism-emitter pylons arranged in an aiming ring converging laser energy forward',
    builtin: true,
  },

  // Nhạc cụ & Nghệ thuật Chiến đấu (7)
  {
    id: 'guzheng_zither_strings',
    label: 'Cổ Cầm Lơ Lửng Gảy Sóng Âm (Guzheng)',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'ornate floating Eastern guzheng zither stretched with luminous spirit strings plucking sharp sonic wave blades',
    builtin: true,
  },
  {
    id: 'celestial_pipa_lute',
    label: 'Đàn Tỳ Bà Ngọc Bích Chiến Đấu (Pipa)',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'graceful carved jade-and-gold celestial pipa lute held sideways as glowing musical sigil waves ripple outward',
    builtin: true,
  },
  {
    id: 'jade_spirit_flute',
    label: 'Ngọc Tiêu / Sáo Trúc Triệu Hồn',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'slender luminous jade transverse flute held lightly to the lips sending out curling sonic/spirit ribbons',
    builtin: true,
  },
  {
    id: 'crimson_phantom_violin',
    label: 'Đàn Vĩ Cầm Ma Mị (Arcane Violin)',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'sharp gothic-lacquered violin played with a razor crystal bow trailing glowing crimson musical arcs',
    builtin: true,
  },
  {
    id: 'giant_calligraphy_brush',
    label: 'Đại Bút Lông Vẽ Rồng Thủy Mặc',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'oversized carved wood-and-jade master calligraphy brush dripping bold luminous ink arcs into reality',
    builtin: true,
  },
  {
    id: 'floating_temple_bell',
    label: 'Đại Hồng Chung / Chuông Trấn Hồn Bay',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'enormous rune-carved ancient bronze temple bell suspended mid-air radiating visible shockwave rings',
    builtin: true,
  },
  {
    id: 'war_drum_mallet',
    label: 'Trống Trận Lôi Đình & Dùi Chiến',
    group: 'Nhạc cụ & Nghệ thuật',
    prompt: 'massive emblazoned war-drum framed beside the fighter with twin glowing energy mallets',
    builtin: true,
  },

  // Tầm xa, Pháp khí & Dị bản (13)
  {
    id: 'astral_bow_greatbow',
    label: 'Cự Cung Tinh Tú / Nỏ Năng Lượng',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt:
      'sweeping ornate crescent greatbow with taut glowing light-string and faceted elemental energy arrow poised to loose',
    builtin: true,
  },
  {
    id: 'railgun_sniper_lance',
    label: 'Siêu Pháo Trường Bắn Tỉa (Rail-Cannon)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt:
      'extra-long high-tech split-barrel magitech railgun/launcher braced forward with glowing accelerator coils',
    builtin: true,
  },
  {
    id: 'grimoire_orbs_lantern',
    label: 'Thánh Thư / Đèn Lồng / Châu Ngọc Bay',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt:
      'levitating arcane grimoire, glowing spirit lantern, or orbiting crystal pearls channeled gracefully beside the figure',
    builtin: true,
  },
  {
    id: 'giant_battle_fan',
    label: 'Đại Thiết Phiến / Quạt Lông Thần (Battle Fan)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'huge unfolded ornate metal/feather war fan emblazoned with sun-moon or tornado glyphs',
    builtin: true,
  },
  {
    id: 'crimson_wagasa_parasol',
    label: 'Ô Giấy Dầu / Dù Chiến Ma Mị (Wagasa)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'ornate bladed traditional oil-paper parasol twirled gracefully overhead with hanging bell charms',
    builtin: true,
  },
  {
    id: 'floating_tarot_deck',
    label: 'Bộ Bài Phép Tarot / Lá Bùa Bay Quỹ Đạo',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'arc of crisp glowing arcane tarot cards or sealed talismans fanning deftly around the conjurer’s fingertips',
    builtin: true,
  },
  {
    id: 'giant_relic_scissors',
    label: 'Đại Kéo Cắt Định Mệnh (Giant Scissors)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'oversized twin-bladed ornate metallic destiny shears held menacingly open',
    builtin: true,
  },
  {
    id: 'oversized_celestial_key',
    label: 'Chìa Khóa Thiên Đường Khổng Lồ (Keyblade)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'monumental intricately toothed celestial key-weapon decorated with star-ward wings and chains',
    builtin: true,
  },
  {
    id: 'chrono_hourglass_staff',
    label: 'Trượng Đồng Hồ Cát Thời Gian (Hourglass)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'tall ornate mage scepter crowned with a glowing rotating crystal hourglass filled with starlight sand',
    builtin: true,
  },
  {
    id: 'mirror_prism_shield',
    label: 'Thần Kính Phản Quang Lơ Lửng (Prism Mirror)',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'floating faceted octagonal sacred mirror arrays reflecting dazzling laser beams',
    builtin: true,
  },
  {
    id: 'plasma_beam_halberd',
    label: 'Kích Quang Năng Lượng Siêu Thanh',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'sleek techno-fantasy polearm projecting a blinding curved laser-plasma crescent blade',
    builtin: true,
  },
  {
    id: 'floating_rune_dice',
    label: 'Xúc Xắc Định Mệnh / Khối Lập Phương Lơ Lửng',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'hovering glowing geometric polyhedron dice and Rubik-cube rune relics rotating cleanly beside the hands',
    builtin: true,
  },
  {
    id: 'giant_alchemist_flask',
    label: 'Bình Luyện Kim / Hồ Lô Phong Ấn Khổng Lồ',
    group: 'Tầm xa, Pháp khí & Dị bản',
    prompt: 'ornate oversized glowing gourd-calabash or crystal alchemist phial swirling with volatile elemental brew',
    builtin: true,
  },
];

export const BACK_STRUCTURE_TRAITS: TraitEntry[] = [
  // Tối giản (1)
  {
    id: 'none_clean_silhouette',
    label: 'Trống Sau Lưng · Tôn Dáng Gốc',
    group: 'Tối giản',
    hasWings: false,
    prompt:
      'clean uncluttered back profile keeping complete visual focus on primary anatomy, armor, and held equipment without wings',
    builtin: true,
  },

  // Cánh <= 25% (16)
  {
    id: 'wings_wide_feathered',
    label: 'Cánh Lông Vũ Xòe Rộng Uy Nghi',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'colossal stylized cel-vector feathered wings sweeping wide 3x torso width above and outward with crisp layered plumage silhouettes',
    builtin: true,
  },
  {
    id: 'wings_six_tiered_seraph',
    label: 'Lục Dực 3 Tầng Phân Màu (6 Cánh Hoàng Gia)',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'six-winged multi-tiered seraphic plumes: crisp luminous white upper crown wings arching behind the head, colossal wide-sweeping sapphire-to-navy main wings spanning 3.5x torso width, and sharp dark lower hip wings',
    builtin: true,
  },
  {
    id: 'wings_dragon_bat',
    label: 'Cánh Màng Rồng / Ác Quỷ Gai Sắc',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'broad jagged draconic/demon membrane wings framed by sharp armored wing-spurs and luminous elemental veins',
    builtin: true,
  },
  {
    id: 'wings_mecha_prism_shards',
    label: 'Cánh Cơ Khí / Pha Lê Tách Mảnh Rời',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'colossal multi-tiered cyber-crystal blade-wings built from detached articulated prism-feather modules and clean alloy struts fanning outward',
    builtin: true,
  },
  {
    id: 'wings_mantle_cocoon',
    label: 'Cánh Ôm Cuộn Như Áo Choàng Hoàng Gia',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'sculpted giant wings curving inward around the shoulders and lower body like a regal high-collared cloak-mantle or crescent cocoon',
    builtin: true,
  },
  {
    id: 'wings_asymmetric_broken',
    label: 'Cánh Bất Đối Xứng (1 Toàn Phần – 1 Vỡ Mảnh)',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'dramatic asymmetrical wing silhouette with one monumental full wing balanced against shattered floating crystal/energy wing shards on the opposite side',
    builtin: true,
  },
  {
    id: 'wings_insect_translucent',
    label: 'Cánh Côn Trùng Trong Suốt Ánh Kim',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt:
      'razor-crisp iridescent translucent insectoid wing blades veined with glowing geometric filigree',
    builtin: true,
  },
  {
    id: 'wings_petal_crystal_flora',
    label: 'Cánh Cánh Hoa / Lá Pha Lê Xếp Tầng',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'luminous botanical wings crafted from oversized translucent crystal-flower petals and veined emerald leaf blades',
    builtin: true,
  },
  {
    id: 'wings_talisman_card_fan',
    label: 'Cánh Bùa Chú / Lá Bài Phép Xếp Quạt',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'expansive wing arrays composed cleanly of overlapping glowing arcane cards and sealed scripture ribbons',
    builtin: true,
  },
  {
    id: 'wings_skeletal_bone_dragon',
    label: 'Cánh Xương Rồng / Khung Cánh Hài Cốt',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'chilling gaunt bone-ribbed dragon wings hung with tattered spectral energy webs',
    builtin: true,
  },
  {
    id: 'wings_pure_flame_plasma',
    label: 'Cánh Thuần Năng Lượng Lửa / Sét Sắc Cạnh',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'colossal hard-edged cel-vector wings sculpted completely from flaring plasma fire or jagged lightning crests',
    builtin: true,
  },
  {
    id: 'wings_cosmic_galaxy_nebula',
    label: 'Cánh Ngân Hà Chứa Tinh Vân & Chòm Sao',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'celestial silhouette wings textured inside cleanly with midnight starfields, gold constellations, and glowing moons',
    builtin: true,
  },
  {
    id: 'wings_gundam_vernier_binders',
    label: 'Cánh Phản Lực Gundam / Vernier Binders',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'sharp articulated high-mobility mecha wing binders tipped with glowing cyan beam-plume thrusters',
    builtin: true,
  },
  {
    id: 'wings_twin_thunder_arcs',
    label: 'Cánh Lôi Điện / Sóng Âm Lưỡi Liềm',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'twin swept razor-arc wings radiating crisp concentric lightning fins from shoulder pylons',
    builtin: true,
  },
  {
    id: 'wings_stained_glass_cathedral',
    label: 'Cánh Kính Màu Thánh Đường (Stained Glass)',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'regal gothic wings crafted like leaded cathedral stained-glass mosaic frames gleaming in crisp jewel tones',
    builtin: true,
  },
  {
    id: 'wings_jade_bamboo_blades',
    label: 'Cánh Phi Kiếm / Lá Trúc Xanh Ngọc',
    group: 'Cánh (<= 25%)',
    hasWings: true,
    prompt: 'aerodynamic layered emerald jade-blade wings resembling swift wind-sheared bamboo fronds',
    builtin: true,
  },

  // Lụa, Đuôi & Choàng (Không cánh) (4)
  {
    id: 'ribbons_baroque_scroll',
    label: 'Dải Lụa Uốn Sóng & Hoa Văn Baroque Lớn',
    group: 'Lụa, Đuôi & Choàng',
    hasWings: false,
    prompt:
      'colossal S-curved glossy decorative scrollwork crests and wide flowing two-tone silk ribbons framing the small core figure horizontally without wings',
    builtin: true,
  },
  {
    id: 'multi_tail_fan',
    label: 'Đa Đuôi Xòe Quạt / Đuôi Hồ Ly Khổng Lồ',
    group: 'Lụa, Đuôi & Choàng',
    hasWings: false,
    prompt:
      'lush multi-tiered spirit tails (3 to 9 sweeping armored/flaming tails) fanning cleanly upward and outward behind the figure without wings',
    builtin: true,
  },
  {
    id: 'billowing_war_cape',
    label: 'Áo Choàng Chiến Tung Bay Rách Mép',
    group: 'Lụa, Đuôi & Choàng',
    hasWings: false,
    prompt:
      'dramatic windswept tattered battle cape or high-collared scarf sweeping broadly to the side to anchor a wide heroic silhouette',
    builtin: true,
  },
  {
    id: 'crossed_war_banners_back',
    label: 'Song Cờ Lệnh Tướng Quân Vắt Chéo Sau Lưng',
    group: 'Lụa, Đuôi & Choàng',
    hasWings: false,
    prompt: 'twin tall battle-flag poles crossed heroically behind the armor flying sharp emblem pennants (no wings)',
    builtin: true,
  },

  // Ấn trận, Vòng & Kiến trúc (Không cánh) (11)
  {
    id: 'concentric_mandala_rings',
    label: 'Ấn Trận / Vòng Thiên Cầu Đồng Tâm',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt:
      'crisp levitating geometric rune-rings and celestial astrolabe arcs revolving cleanly behind the back without bird/bat wings',
    builtin: true,
  },
  {
    id: 'hanging_crystal_chains',
    label: 'Dây Xích Tinh Thể & Chuông Sao Treo',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt:
      'ornate floating arches suspending dangling faceted crystal pendants, star-chains, and glowing talisman bells behind the figure',
    builtin: true,
  },
  {
    id: 'floating_monolith_pillars',
    label: 'Cột Đá Cổ / Thánh Bia Lơ Lửng Sau Lưng',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt:
      'heavy rune-carved floating monolith slabs or obsidian obelisk shards arranged in an imposing arch behind the shoulders',
    builtin: true,
  },
  {
    id: 'raijin_thunder_drums',
    label: 'Vòng Trống Lôi Công Sau Lưng (Raijin)',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'iconic floating circular ring of six to eight emblazoned thunder drums arching heroically behind the shoulders (no wings)',
    builtin: true,
  },
  {
    id: 'floating_torii_gate',
    label: 'Cổng Đền Torii / Cổng Không Gian Sau Lưng',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'monumental stylized lacquered spirit-torii shrine arch or portal frame hovering majestically behind the figure',
    builtin: true,
  },
  {
    id: 'giant_crescent_moon_arch',
    label: 'Vầng Trăng Khuyết Khổng Lồ Sau Lưng',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'enormous luminous carved crystal crescent-moon arc framing the character cleanly from behind without wings',
    builtin: true,
  },
  {
    id: 'blooming_sacred_lotus_back',
    label: 'Đài Hoa Sen Thánh Nở Rộ Sau Lưng',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'grand symmetrical backdrop of crisp layered lotus petals blooming behind the shoulders like a celestial mandorla',
    builtin: true,
  },
  {
    id: 'astral_spider_web_halo',
    label: 'Mạng Nhện Ánh Sáng / Tơ Tinh Tú',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'sharp geometric golden/violet spider-web mandala lattice suspended intricately behind the silhouette',
    builtin: true,
  },
  {
    id: 'bagua_compass_array',
    label: 'Bát Quái / La Bàn Phong Thủy Xoay Tròn',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'large glowing Eastern Bagua octagon compass and Yin-Yang celestial dial floating vertically behind the master',
    builtin: true,
  },
  {
    id: 'dimensional_shattered_mirrors',
    label: 'Mảnh Gương Không Gian Vỡ Bay Vòng Cung',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'floating jagged portal mirror shards arranged in a crescent behind the character reflecting glowing astral lines',
    builtin: true,
  },
  {
    id: 'clockwork_giant_gear_halo',
    label: 'Bánh Răng Đồng Hồ Khổng Lồ Sau Lưng',
    group: 'Ấn trận, Vòng & Kiến trúc',
    hasWings: false,
    prompt: 'colossal interlocking brass & obsidian clockwork cogwheels revolving behind the shoulders like a halo',
    builtin: true,
  },

  // Xoáy năng lượng, Vỏ & Cơ khí (Không cánh) (6)
  {
    id: 'elemental_vortex_cyclone',
    label: 'Lốc Xoáy Nguyên Tố Sắc Cạnh Cuộn Đứng',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt:
      'sharp hard-edged rising elemental cyclone/plasma wave framing the silhouette from ground to shoulders without wings',
    builtin: true,
  },
  {
    id: 'twin_dragon_streams',
    label: 'Song Long Năng Lượng Quấn Hai Bên',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt:
      'twin contrasting ribbons of sculpted spirit dragons/elemental flames spiraling symmetrically or diagonally around the core figure',
    builtin: true,
  },
  {
    id: 'mecha_thruster_backpack',
    label: 'Động Cơ Phản Lực & Giá Treo Vũ Khí Sau Lưng',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt:
      'armored dorsal mecha-mount rig with angular booster vents and weapon-arm articulated pylons extending behind the shoulders (no feathered or bird wings)',
    builtin: true,
  },
  {
    id: 'fortress_turtle_shell',
    label: 'Mai Rùa Pháo Đài Đính Pha Lê & Pháo',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt: 'colossal fortified armored carapace shell etched with tectonic runes or crystal spires across the back',
    builtin: true,
  },
  {
    id: 'twin_orbital_astrolabe_arches',
    label: 'Song Cung Thiên Bàn Giao Nhau Quỹ Đạo',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt: 'intersecting tilted celestial gyroscope orbital rings encircling the figure in dynamic diagonal orbits',
    builtin: true,
  },
  {
    id: 'floating_crystalline_crown_ring',
    label: 'Vòng Mảnh Tinh Thể Dựng Quạt Sau Lưng',
    group: 'Xoáy năng lượng & Cơ khí',
    hasWings: false,
    prompt: 'fan of sharp floating faceted crystal spires rising behind the shoulders without organic wing structure',
    builtin: true,
  },
];

export const HEADGEAR_CREST_TRAITS: TraitEntry[] = [
  {
    id: 'none_natural_hair',
    label: 'Tóc / Đầu Tự Nhiên Không Mũ',
    group: 'Tự nhiên',
    prompt: 'swept expressive hair or sleek natural head crest cleanly framed without heavy headgear',
    builtin: true,
  },
  {
    id: 'spiky_flame_mane',
    label: 'Bờm Tóc Gai Sắc / Ngọn Lửa Bùng',
    group: 'Tự nhiên',
    prompt: 'dramatic wild spiky crimson/elemental hair-mane flaring sharply upward like stylized vector flames',
    builtin: true,
  },
  {
    id: 'flowing_twin_tails_ribbon',
    label: 'Tóc Hai Chùm Dài Cài Nơ / Chuông',
    group: 'Tự nhiên',
    prompt: 'extravagant sweeping gravity-defying twin-tails bound with ornate ribbons or spirit bells',
    builtin: true,
  },
  {
    id: 'hime_ponytail_crest',
    label: 'Tóc Đuôi Ngựa Cao Uyển Chuyển',
    group: 'Tự nhiên',
    prompt: 'dynamic high-tied martial ponytail cascading asymmetrically with crisp gold hairpin',
    builtin: true,
  },
  {
    id: 'crescent_demon_horns',
    label: 'Sừng Trăng Khuyết / Sừng Ác Quỷ Lớn',
    group: 'Sừng & Thú',
    prompt: 'oversized glossy curved crescent horns arching symmetrically from the brow/temples',
    builtin: true,
  },
  {
    id: 'dragon_antler_crown',
    label: 'Sừng Rồng Phân Nhánh Uy Nghi',
    group: 'Sừng & Thú',
    prompt: 'branching carved jade/coral dragon antlers crowning the head with glowing tips',
    builtin: true,
  },
  {
    id: 'beast_skull_mask',
    label: 'Mặt Nạ Đầu Lâu Thú / Bờm Hoang Dã',
    group: 'Sừng & Thú',
    prompt: 'sleek tribal bone skull-crest helm worn high on the brow with fierce glowing eyes beneath',
    builtin: true,
  },
  {
    id: 'kitsune_fox_mask_side',
    label: 'Mặt Nạ Hồ Ly Cài Nghiêng Bên Đầu',
    group: 'Sừng & Thú',
    prompt: 'ornate painted spirit fox mask worn jauntily on one temple with dangling red tassels',
    builtin: true,
  },
  {
    id: 'feathered_valkyrie_wings_ear',
    label: 'Cánh Tai Thiên Sứ / Mũ Cánh Valkyrie',
    group: 'Sừng & Thú',
    prompt: 'sleek sculpted silver-gold wing earpieces flaring cleanly upward past both temples',
    builtin: true,
  },
  {
    id: 'cat_wolf_animal_ears',
    label: 'Tai Mèo / Tai Sói Tinh Linh Nhạy Bén',
    group: 'Sừng & Thú',
    prompt: 'alert tufted predator animal ears adorned cleanly with glowing ear-rings or rune clips',
    builtin: true,
  },
  {
    id: 'ram_spiral_horns',
    label: 'Sừng Cừu Xoắn Ốc Cổ Đại',
    group: 'Sừng & Thú',
    prompt: 'heavy sculpted spiral ram/archfiend horns curling framing the cheeks in gold bands',
    builtin: true,
  },
  {
    id: 'cyber_visor_helm',
    label: 'Mũ Giáp Cyber Có Kính Visor Phát Sáng',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'angular futuristic battle helmet with sleek illuminated V-crest fins and glowing optical visor slit',
    builtin: true,
  },
  {
    id: 'shogun_kabuto_crest',
    label: 'Mũ Chiến Tướng Quân (Kabuto Sừng Vàng)',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'ornate armored shogun kabuto helmet crowned with wide sweeping crescent metal crest horns',
    builtin: true,
  },
  {
    id: 'gundam_v_fin_crest',
    label: 'Sừng V-Fin Giáp Sắt Siêu Robot',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'iconic sharp twin metallic V-crest antennae mounted atop a sleek segmented mecha head unit',
    builtin: true,
  },
  {
    id: 'spartan_plume_helm',
    label: 'Mũ Chiến Binh Cổ Đại Có Mào Lông',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'forged fluted steel knight/centurion helm topped by a towering blazing energy crest plume',
    builtin: true,
  },
  {
    id: 'plague_doctor_mask_hat',
    label: 'Mặt Nạ Mỏ Quạ Giả Kim & Mũ Vành',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'menacing brass-rimmed plague alchemist beak mask paired with a sharp brimmed scholar hat',
    builtin: true,
  },
  {
    id: 'diver_submarine_dome',
    label: 'Mũ Kính Thám Hiểm Thâm Hải / Phi Hành Gia',
    group: 'Cơ khí & Chiến giáp',
    prompt: 'faceted high-tech abyssal/astral visor helmet glowing with inner starry HUD reflections',
    builtin: true,
  },
  {
    id: 'celestial_halo_diadem',
    label: 'Vương Miện Thần Thánh / Trâm Ngọc',
    group: 'Hoàng gia & Thần bí',
    prompt: 'refined celestial gold-crystal diadem and sleek starlight hairpins accentuating noble poise',
    builtin: true,
  },
  {
    id: 'floral_crystal_tiara',
    label: 'Hoa Tinh Thể & Ruy-băng Cài Đầu',
    group: 'Hoàng gia & Thần bí',
    prompt: 'ornate luminous faceted crystal blossom and layered satin bow ornamenting one side of the crown',
    builtin: true,
  },
  {
    id: 'jester_witch_hat',
    label: 'Mũ Phù Thủy / Mũ Hề Bất Đối Xứng',
    group: 'Hoàng gia & Thần bí',
    prompt: 'dramatic oversized pointed witch or phantom-jester hat tilted rakishly with dangling star charms',
    builtin: true,
  },
  {
    id: 'floating_rune_crown',
    label: 'Vương Miện Mảnh Ấn Lơ Lửng Rời Đầu',
    group: 'Hoàng gia & Thần bí',
    prompt: 'detached geometric rune-crown shards hovering cleanly a few inches above the head',
    builtin: true,
  },
  {
    id: 'blindfold_mystic_veil',
    label: 'Băng Mắt Thần Bí / Mạng Che Mặt Tinh Tú',
    group: 'Hoàng gia & Thần bí',
    prompt: 'ornate rune-embroidered mystic blindfold or translucent star-veil framing serene diviner features',
    builtin: true,
  },
  {
    id: 'imperial_tassel_mianguan',
    label: 'Mũ Miện Đế Vương Đông Á Có Chuỗi Ngọc Rủ',
    group: 'Hoàng gia & Thần bí',
    prompt: 'regal Eastern imperial mortarboard crown draped cleanly with crystal jade bead curtains',
    builtin: true,
  },
  {
    id: 'bamboo_ronin_kasa',
    label: 'Nón Lá Kiếm Khách / Đấu Lạp Che Nửa Mặt',
    group: 'Hoàng gia & Thần bí',
    prompt: 'wide sculpted cyber-woven ronin hat casting sharp dramatic shadow across the upper eyes',
    builtin: true,
  },
  {
    id: 'pharaoh_nemes_cobra',
    label: 'Vương Miện Pharaoh Rắn Hổ Mang Vàng',
    group: 'Hoàng gia & Thần bí',
    prompt: 'royal stepped lapis-and-gold pharaoh headdress crowned with a reared glowing uraeus cobra',
    builtin: true,
  },
  {
    id: 'burning_ghost_crown',
    label: 'Vương Miện Hỏa Diễm Cháy Bùng Đỉnh Đầu',
    group: 'Hoàng gia & Thần bí',
    prompt: 'living hard-edged crown forged from crackling blue/crimson spirit flames above the brow',
    builtin: true,
  },
  {
    id: 'monocle_tophat_phantom',
    label: 'Mũ Ảo Thuật Gia / Kính Một Mắt Quý Tộc',
    group: 'Hoàng gia & Thần bí',
    prompt: 'sleek asymmetric phantom magician top hat accented with starlight monocle and floating cards',
    builtin: true,
  },
  {
    id: 'nun_wimple_cathedral_veil',
    label: 'Khăn Trùm Nữ Tu Thánh Đường Hoa Văn Vàng',
    group: 'Hoàng gia & Thần bí',
    prompt: 'flowing midnight-and-gold embroidered cathedral veil framing serene noble features',
    builtin: true,
  },
  {
    id: 'lotus_bud_headdress',
    label: 'Đài Hoa Sen / Nụ Hoa Nở Trên Đỉnh Đầu',
    group: 'Thiên nhiên & Khác',
    prompt: 'delicate blooming crystal lotus blossom resting atop braided spirit hair',
    builtin: true,
  },
  {
    id: 'mushroom_spotted_cap',
    label: 'Mũ Nấm Phát Quang Chấm Sao Lớn',
    group: 'Thiên nhiên & Khác',
    prompt: 'wide dramatic umbrella mushroom cap patterned with glowing constellation spots',
    builtin: true,
  },
  {
    id: 'pirate_tricorn_commander',
    label: 'Mũ Thuyền Trưởng Hải Tặc Cổ Đính Lông Vũ',
    group: 'Thiên nhiên & Khác',
    prompt: 'rakish wide-brimmed abyssal corsair captain hat trimmed with gold compass crests and long plume',
    builtin: true,
  },
  {
    id: 'oni_twin_horns_scroll',
    label: 'Mũ Bùa Ngũ Lôi & Sừng Quỷ Oni Đỏ',
    group: 'Thiên nhiên & Khác',
    prompt: 'sharp crimson oni demon horns flanked by fluttering vermilion sealing-paper charms',
    builtin: true,
  },
];

export const OUTFIT_ARMOR_TRAITS: TraitEntry[] = [
  // Sinh vật (5)
  {
    id: 'natural_fur_scales',
    label: 'Lông / Vảy Tự Nhiên & Phù Văn',
    group: 'Sinh vật',
    prompt:
      'sleek natural fur, scales, or chitin ridges accented only by glowing elemental markings without human clothes',
    builtin: true,
  },
  {
    id: 'crystalline_carapace',
    label: 'Vỏ Giáp Tinh Thể Phản Chiếu',
    group: 'Sinh vật',
    prompt:
      'faceted translucent gem-crystal carapace plates interlocked cleanly across shoulders, chest, and limbs',
    builtin: true,
  },
  {
    id: 'elemental_living_flame_body',
    label: 'Thân Thuần Năng Lượng Khắc Dấu Ấn',
    group: 'Sinh vật',
    prompt: 'hard-edged sculpted plasma/water/shadow body segmented by glowing dark-ink rune bands',
    builtin: true,
  },
  {
    id: 'bark_leaf_botanical_coat',
    label: 'Giáp Vỏ Cổ Thụ & Áo Choàng Lá Xanh',
    group: 'Sinh vật',
    prompt: 'carved living ironwood bark plates draped neatly with layered emerald blossom-leaf mantles',
    builtin: true,
  },
  {
    id: 'bone_ribcage_exoskeleton',
    label: 'Khung Xương Sống & Giáp Hài Cốt',
    group: 'Sinh vật',
    prompt: 'stylized ivory bone-plate ribcage armor housing a glowing phantom core inside the chest',
    builtin: true,
  },

  // Chiến giáp & Cyber (9)
  {
    id: 'sleek_mecha_exosuit',
    label: 'Giáp Chiến Cơ Khí Gọn Sắc (Mecha Suit)',
    group: 'Chiến giáp & Cyber',
    prompt:
      'segmented high-contrast futuristic exo-armor with crisp white/metallic bevels, glowing chest reactor, and articulated gauntlets',
    builtin: true,
  },
  {
    id: 'heavy_juggernaut_plate',
    label: 'Trọng Giáp Pháo Đài Siêu Dày',
    group: 'Chiến giáp & Cyber',
    prompt:
      'towering heavy knight/citadel armor with colossal layered pauldrons, chest bulwark, and bolted iron plates',
    builtin: true,
  },
  {
    id: 'cyber_street_tactical',
    label: 'Áo Khoác Techwear & Dây Đai Cyber',
    group: 'Chiến giáp & Cyber',
    prompt:
      'modern fantasy cropped cyber-jacket, asymmetric utility straps, and neon trim over sleek combat leggings',
    builtin: true,
  },
  {
    id: 'shogun_lamellar_armor',
    label: 'Chiến Giáp Võ Sĩ Đạo (Lamellar)',
    group: 'Chiến giáp & Cyber',
    prompt:
      'layered Eastern warrior lamellar plates, spiked tassets, and bold knotted battle cord accents',
    builtin: true,
  },
  {
    id: 'seraph_silver_chestplate',
    label: 'Giáp Ngực Thiên Sứ Bạc-Vàng Tà Xẻ',
    group: 'Chiến giáp & Cyber',
    prompt: 'ornate sculpted silver-and-sapphire paladin cuirass cascading into split long ceremonial battle-skirts',
    builtin: true,
  },
  {
    id: 'steampunk_brass_trenchcoat',
    label: 'Áo Măng Tô Da Đồng & Van Hơi Nước',
    group: 'Chiến giáp & Cyber',
    prompt: 'tailored flared Victorian-fantasy trenchcoat reinforced with brass gear pauldrons and glowing gauge tubes',
    builtin: true,
  },
  {
    id: 'shinobi_assassin_garb',
    label: 'Trang Phục Sát Thủ / Ninja Khăn Quàng Đỏ',
    group: 'Chiến giáp & Cyber',
    prompt: 'sleek form-fitting midnight ninja stealth armor anchored by a billowing razor-tailed crimson scarf',
    builtin: true,
  },
  {
    id: 'valkyrie_bodysuit_greaves',
    label: 'Đồ Chiến Valkyrie Ôm Sát & Giáp Đùi Nhọn',
    group: 'Chiến giáp & Cyber',
    prompt: 'aerodynamic high-tech valkyrie bodysuit accented with winged hip-plates and sharp knee-high mecha greaves',
    builtin: true,
  },
  {
    id: 'gladiator_pauldrons_cloak',
    label: 'Giáp Đấu Sĩ Một Vai & Đai Chiến',
    group: 'Chiến giáp & Cyber',
    prompt: 'asymmetrical single-shoulder spiked champion pauldron with armored gauntlets and strapped war kilt',
    builtin: true,
  },

  // Lễ phục & Huyền huyễn (13)
  {
    id: 'xianxia_flowing_robes',
    label: 'Đạo Bào Tiên Hiệp Tà Rộng Bay',
    group: 'Lễ phục & Huyền huyễn',
    prompt:
      'layered Xianxia martial cultivator tunic with crisp diagonal lapels, jade waist-pendant, and trailing hem tails',
    builtin: true,
  },
  {
    id: 'gothic_couture_gown',
    label: 'Váy Dạ Hội Gothic Hai Tông Màu',
    group: 'Lễ phục & Huyền huyễn',
    prompt:
      'asymmetrical sleeveless high-fashion gothic fantasy dress with sharp petal-cut layered skirt revealing vivid contrasting inner lining',
    builtin: true,
  },
  {
    id: 'royal_paladin_mantle',
    label: 'Áo Choàng Thánh Kỵ Sĩ Hoàng Gia',
    group: 'Lễ phục & Huyền huyễn',
    prompt:
      'regal asymmetric half-cloak mantle clasped over sleek ceremonial breastplate and long thigh-high greaves',
    builtin: true,
  },
  {
    id: 'detached_floating_sleeves',
    label: 'Tay Áo Rời Lơ Lửng (Tiên Linh)',
    group: 'Lễ phục & Huyền huyễn',
    prompt:
      'gravity-defying wide detached sleeves suspended beside slender bare shoulders by glowing star/prism nodes',
    builtin: true,
  },
  {
    id: 'astral_ribbon_shroud',
    label: 'Lụa Tinh Vân Quấn Thân Siêu Thực',
    group: 'Lễ phục & Huyền huyễn',
    prompt:
      'ethereal layered cosmic silk wraps dissolving outward into luminous geometric star-ribbons',
    builtin: true,
  },
  {
    id: 'kimono_furisode_battle',
    label: 'Kimono Tay Rộng Cách Tân (Furisode Chiến)',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'dramatic off-shoulder embroidered silk kimono with long fluttering sleeves and huge obi back bow',
    builtin: true,
  },
  {
    id: 'shrine_miko_hakama',
    label: 'Trang Phục Vu Nữ Đền Thần (Miko)',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'crisp ivory-and-vermilion shrine priestess blouse and pleated hakama trimmed with golden bell cords',
    builtin: true,
  },
  {
    id: 'imperial_emperor_dragon_coat',
    label: 'Long Bào Hoàng Đế Đính Kim Long',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'commanding dark-and-gold imperial dragon coat draped royally over armored shoulders',
    builtin: true,
  },
  {
    id: 'jester_harlequin_suit',
    label: 'Đồ Chú Hề / Ảo Thuật Gia Chia Ô Thoi',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'playfully menacing asymmetrical harlequin diamond-patterned coat with ruffled collar and long pointed tails',
    builtin: true,
  },
  {
    id: 'desert_oracle_drape',
    label: 'Y Phục Tiên Tri Sa Mạc Vàng-Ngọc Lam',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'sculpted lapis-and-gold ceremonial desert mantle with sun-collar and flowing translucent silk sashes',
    builtin: true,
  },
  {
    id: 'corsair_admiral_coat',
    label: 'Áo Khoác Đô Đốc Hải Tặc Khuy Vàng',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'draped abyssal sea-admiral coat hung over the shoulders with glowing anchor epaulets and sashes',
    builtin: true,
  },
  {
    id: 'ballet_swan_tutu',
    label: 'Váy Khiêu Vũ Thiên Nga Cánh Xòe',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'layered crisp feather-shaped crystal ballet tutu skirt flaring cleanly above sleek pointed greaves',
    builtin: true,
  },
  {
    id: 'cathedral_archbishop_vestment',
    label: 'Áo Choàng Đại Giáo Chủ Kính Màu',
    group: 'Lễ phục & Huyền huyễn',
    prompt: 'majestic liturgical mantle patterned with luminous gold geometric sigils and heavy ruby clasps',
    builtin: true,
  },

  // Hoang dã & Nguyên thủy (5)
  {
    id: 'tribal_bone_totem',
    label: 'Trang Phục Bộ Lạc · Xương & Lông Thú',
    group: 'Hoang dã',
    prompt:
      'primal hunter wraps adorned with carved fangs, war-paint chevrons, and braided totem cords',
    builtin: true,
  },
  {
    id: 'fur_trimmed_winter_pelts',
    label: 'Áo Choàng Lông Bạch Lang Phương Bắc',
    group: 'Hoang dã',
    prompt: 'heavy frost-wolf fur mantle draped proudly over jagged ice-steel shoulder plates',
    builtin: true,
  },
  {
    id: 'magma_obsidian_shackles',
    label: 'Xiềng Xích Phong Ấn & Vòng Cổ Đá Nham',
    group: 'Hoang dã',
    prompt: 'broken glowing iron seal-shackles and heavy obsidian chains wrapping wrists and shoulders',
    builtin: true,
  },
  {
    id: 'paper_talisman_bandages',
    label: 'Băng Vải Ấn Chú & Dây Thừng Thiêng',
    group: 'Hoang dã',
    prompt: 'criss-crossed enchanted mummy wraps and thick sacred hemp shimenawa rope knotted across torso',
    builtin: true,
  },
  {
    id: 'coral_pearl_sea_vestment',
    label: 'Y Phục San Hô & Ngọc Trai Đại Dương',
    group: 'Hoang dã',
    prompt: 'translucent ruffled jellyfish-fin sashes woven with iridescent sea-pearls and carved coral armor',
    builtin: true,
  },
];

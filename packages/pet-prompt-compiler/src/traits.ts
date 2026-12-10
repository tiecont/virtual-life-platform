import {
  BODY_PROPORTION_TRAITS,
  COMPANION_SUMMON_TRAITS,
  SPECIES_MOTIF_TRAITS,
} from './trait-data/core-body-traits';
import {
  BACK_STRUCTURE_TRAITS,
  HEADGEAR_CREST_TRAITS,
  OUTFIT_ARMOR_TRAITS,
  WEAPON_SYSTEM_TRAITS,
} from './trait-data/gear-back-traits';
import {
  ELEMENTAL_FX_MOTIF_TRAITS,
  EXPRESSION_TRAIT_LIST,
  PALETTE_MODE_TRAITS,
  POSE_TRAIT_LIST,
  STYLE_SUBTHEME_TRAITS,
} from './trait-data/vfx-style-traits';
import type { SilhouetteAnchor } from './types';

export const TRAIT_CATEGORIES = [
  'body_proportion',
  'species_motif',
  'weapon_system',
  'back_structure',
  'companion_summon',
  'headgear_crest',
  'outfit_armor',
  'elemental_fx_motif',
  'palette_mode',
  'pose_trait',
  'expression_trait',
  'style_subtheme',
] as const;

export type TraitCategory = (typeof TRAIT_CATEGORIES)[number];

export interface TraitEntry {
  id: string;
  label: string;
  group: string;
  prompt: string;
  hasWings?: boolean;
  compactScale?: boolean;
  negative?: string[];
  builtin?: boolean;
}

export interface PetTraitRegistry {
  schema_version: '2.0.0';
  categories: Record<TraitCategory, TraitEntry[]>;
}

export type PetDesignTraitsSelection = Partial<Record<TraitCategory, string>>;

export interface SuggestedNewTrait extends TraitEntry {
  category: TraitCategory;
}

export const TRAIT_CATEGORY_META: Record<
  TraitCategory,
  { label: string; description: string }
> = {
  body_proportion: {
    label: '1. Tỷ lệ & Hình thể',
    description: 'Quyết định tỷ lệ đầu–thân và giải phẫu cốt lõi (SD, nhân hình, thú, rồng, thánh vật).',
  },
  species_motif: {
    label: '2. Huyết thống & Chủng loài',
    description: 'Hồ ly 9 đuôi, Kỳ lân, Rồng Đông/Tây, Bọ ngựa, Cá voi sao, Hoa sen, Đồng hồ cổ...',
  },
  weapon_system: {
    label: '3. Vũ khí & Pháp khí',
    description: 'Đại kiếm, giàn 4 pháo chữ X, vạn phi kiếm, cổ cầm/tỳ bà, bài Tarot, ô dù, mỏ neo...',
  },
  back_structure: {
    label: '4. Khung lưng & Cánh',
    description: 'Lục dực 3 tầng, cánh pha lê, vòng trống Raijin, cổng Torii, bách kiếm, phản lực...',
  },
  companion_summon: {
    label: '5. Thần Hộ Vệ & Thú Cưỡi',
    description: 'Bóng Stand sau lưng, rồng/thú cưỡi, ngai vàng, trăng khuyết, đàn quạ/bướm, rối dây...',
  },
  headgear_crest: {
    label: '6. Đầu, Sừng & Mũ',
    description: 'Bờm lửa, sừng trăng, mặt nạ hồ ly, mũ giáp Cyber, Kabuto, vương miện ấn lơ lửng...',
  },
  outfit_armor: {
    label: '7. Giáp & Trang phục',
    description: 'Exo-suit, trọng giáp, đạo bào, Furisode, váy Gothic, áo choàng Thánh Kỵ Sĩ, vảy tự nhiên...',
  },
  elemental_fx_motif: {
    label: '8. Hiệu ứng Bám Thân',
    description: 'Nét thủy mặc, ma trơi, tinh vân sao, mảnh gương vỡ, hoa anh đào, sét gãy khúc...',
  },
  palette_mode: {
    label: '9. Phối màu Lõi',
    description: 'Đơn hệ hoặc song cực Nóng–Lạnh, Trắng-Lam-Đen Seraph, Thủy mặc ấn đỏ, Men lam...',
  },
  pose_trait: {
    label: '10. Tư thế Hành động',
    description: 'Triệu hồi Stand, khai hỏa X-Arsenal, bay vút cánh, gảy đàn, ngả lưng trên ngai...',
  },
  expression_trait: {
    label: '11. Biểu cảm & Ánh mắt',
    description: 'Mặt nạ Visor sáng, Thiên nhãn thứ 3, mắt hai màu, cười nanh chiến, nhắm mắt bình thản...',
  },
  style_subtheme: {
    label: '12. Chủ đề Thẩm mỹ',
    description: 'Shogun, Hải tặc, Bách Quỷ, Thánh Đường, Đồng hồ Steampunk, Cửa hàng Ảo thuật...',
  },
};

const TRAIT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;

export const DEFAULT_TRAIT_REGISTRY: PetTraitRegistry = {
  schema_version: '2.0.0',
  categories: {
    body_proportion: BODY_PROPORTION_TRAITS,
    species_motif: SPECIES_MOTIF_TRAITS,
    weapon_system: WEAPON_SYSTEM_TRAITS,
    back_structure: BACK_STRUCTURE_TRAITS,
    companion_summon: COMPANION_SUMMON_TRAITS,
    headgear_crest: HEADGEAR_CREST_TRAITS,
    outfit_armor: OUTFIT_ARMOR_TRAITS,
    elemental_fx_motif: ELEMENTAL_FX_MOTIF_TRAITS,
    palette_mode: PALETTE_MODE_TRAITS,
    pose_trait: POSE_TRAIT_LIST,
    expression_trait: EXPRESSION_TRAIT_LIST,
    style_subtheme: STYLE_SUBTHEME_TRAITS,
  },
};

export function validateTraitEntry(
  input: unknown,
): { valid: true; entry: TraitEntry } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Trait entry must be an object'] };
  }
  const raw = input as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const group = typeof raw.group === 'string' && raw.group.trim() ? raw.group.trim() : 'Tùy chỉnh';
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';

  if (!TRAIT_ID_RE.test(id)) {
    errors.push('Trait id must match /^[a-z0-9][a-z0-9_-]{1,63}$/');
  }
  if (!label) {
    errors.push('Trait label is required');
  }
  if (!prompt) {
    errors.push('Trait prompt descriptor is required');
  }
  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const negative = Array.isArray(raw.negative)
    ? raw.negative
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : undefined;

  return {
    valid: true,
    entry: {
      id,
      label,
      group,
      prompt,
      ...(typeof raw.hasWings === 'boolean' ? { hasWings: raw.hasWings } : {}),
      ...(typeof raw.compactScale === 'boolean' ? { compactScale: raw.compactScale } : {}),
      ...(negative && negative.length > 0 ? { negative } : {}),
      ...(typeof raw.builtin === 'boolean' ? { builtin: raw.builtin } : {}),
    },
  };
}

export function mergeTraitRegistry(
  base: PetTraitRegistry,
  custom: Partial<{
    schema_version: string;
    categories: Partial<Record<TraitCategory, unknown[]>>;
  }> | null | undefined,
): PetTraitRegistry {
  const nextCategories = {} as Record<TraitCategory, TraitEntry[]>;
  for (const category of TRAIT_CATEGORIES) {
    const map = new Map<string, TraitEntry>();
    for (const item of base.categories[category] ?? []) {
      map.set(item.id, { ...item, builtin: item.builtin ?? true });
    }
    const rawList = custom?.categories?.[category];
    if (Array.isArray(rawList)) {
      for (const rawItem of rawList) {
        const checked = validateTraitEntry(rawItem);
        if (checked.valid) {
          const existing = map.get(checked.entry.id);
          map.set(checked.entry.id, {
            ...checked.entry,
            builtin: existing?.builtin ?? checked.entry.builtin ?? false,
          });
        }
      }
    }
    nextCategories[category] = Array.from(map.values());
  }
  return {
    schema_version: '2.0.0',
    categories: nextCategories,
  };
}

export function findTrait(
  registry: PetTraitRegistry,
  category: TraitCategory,
  id: string | undefined,
): TraitEntry | null {
  if (!id) return null;
  return registry.categories[category]?.find((item) => item.id === id) ?? null;
}

export function traitHasWings(
  registry: PetTraitRegistry,
  traits: PetDesignTraitsSelection | undefined,
  silhouetteAnchor: SilhouetteAnchor,
): boolean {
  const backTrait = findTrait(registry, 'back_structure', traits?.back_structure);
  if (backTrait && typeof backTrait.hasWings === 'boolean') {
    return backTrait.hasWings;
  }
  return silhouetteAnchor === 'winged_majesty';
}

function pickFrom<T>(items: readonly T[], rng: () => number): T {
  const idx = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[idx] as T;
}

export function randomizeTraitBundle(
  registry: PetTraitRegistry,
  allowWings: boolean,
  rng: () => number = Math.random,
  preferredProportionIds?: readonly string[],
  forceWings?: boolean,
): PetDesignTraitsSelection {
  const propPool = preferredProportionIds?.length
    ? registry.categories.body_proportion.filter((t) => preferredProportionIds.includes(t.id))
    : [];
  const bodyProp = pickFrom(
    propPool.length > 0 ? propPool : registry.categories.body_proportion,
    rng,
  );

  const nonWingBack = registry.categories.back_structure.filter((t) => t.hasWings !== true);
  const wingBack = registry.categories.back_structure.filter((t) => t.hasWings === true);
  const backPool =
    forceWings && allowWings && wingBack.length > 0
      ? wingBack
      : allowWings && forceWings === false
        ? nonWingBack
        : allowWings
          ? registry.categories.back_structure
          : nonWingBack;

  const backStruct = pickFrom(
    backPool.length > 0 ? backPool : registry.categories.back_structure,
    rng,
  );

  const species = pickFrom(registry.categories.species_motif, rng);
  const weapon = pickFrom(registry.categories.weapon_system, rng);
  const summon = pickFrom(registry.categories.companion_summon, rng);
  const headgear = pickFrom(registry.categories.headgear_crest, rng);
  const outfit = pickFrom(registry.categories.outfit_armor, rng);
  const fxMotif = pickFrom(registry.categories.elemental_fx_motif, rng);
  const palette = pickFrom(registry.categories.palette_mode, rng);
  const pose = pickFrom(registry.categories.pose_trait, rng);
  const expr = pickFrom(registry.categories.expression_trait, rng);
  const subtheme = pickFrom(registry.categories.style_subtheme, rng);

  return {
    body_proportion: bodyProp.id,
    species_motif: species.id,
    weapon_system: weapon.id,
    back_structure: backStruct.id,
    companion_summon: summon.id,
    headgear_crest: headgear.id,
    outfit_armor: outfit.id,
    elemental_fx_motif: fxMotif.id,
    palette_mode: palette.id,
    pose_trait: pose.id,
    expression_trait: expr.id,
    style_subtheme: subtheme.id,
  };
}

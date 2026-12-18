import {
  ALL_PET_TIERS,
  COMPOSITION_GEOMETRIES,
  CULTURAL_MOTIFS,
  ENTITY_ARCHETYPES,
  MOTION_RIGS,
  PET_ELEMENTS,
  PET_FORMS,
  PET_RANKS,
  isPetForm,
  normalizePetRank,
  type CompositionGeometry,
  type CulturalMotif,
  type EntityArchetype,
  type MotionRig,
  type PetElement,
  type PetForm,
  type PetRank,
  type PetTier,
} from '@aetheria/asset-manifest-core';
import {
  DEFAULT_TRAIT_REGISTRY,
  DESIGN_MATERIALS,
  SILHOUETTE_ANCHORS,
  TRAIT_CATEGORIES,
  VIBE_TONES,
  findTrait,
  validateTraitEntry,
  type DesignMaterial,
  type PetDesignAxes,
  type PetDesignTraitsSelection,
  type PetTraitRegistry,
  type SilhouetteAnchor,
  type SuggestedNewTrait,
  type TraitCategory,
  type VibeTone,
} from '@aetheria/pet-prompt-compiler';

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function buildDeconstructorSystemPrompt(
  registry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): string {
  const traitSchemaLines = TRAIT_CATEGORIES.map((category) => {
    const ids = registry.categories[category].map((t) => t.id);
    return `    "${category}": one of [${ids.join(', ')}]`;
  });

  return [
    'You are a Senior Fantasy Creature Art Director extracting ABSTRACT DESIGN GRAMMAR for Aetheria: Soulbound (Pokiwar 2D Flash Vector style).',
    'STRICT INTELLECTUAL PROPERTY & ANTI-COPY RULE:',
    '- Analyze ONLY abstract visual architecture: silhouette balance, structural proportions (including compact SD 2.5-3.5 head vs slender 6.5-7 head), weapon rigs (single greatblade, dual cannons, quad X-arsenal, etc.), composition geometry, surface material contrast, color/element temperature, cultural motif grammar, and motion physics.',
    '- NEVER name, reference, imitate, or reproduce any copyrighted character, franchise, IP, exact costume, signature face, or recognizable trademarked weapon from the uploaded image.',
    '- Reimagine and synthesize the extracted grammar into a 100% ORIGINAL Pokiwar monster/spirit concept `seed` compatible with 2D Flash Vector Gradient DNA.',
    'Return strictly a valid JSON object matching this exact schema:',
    '{',
    `  "element": one of [${PET_ELEMENTS.join(', ')}],`,
    `  "rank": one of [${PET_RANKS.join(', ')}],`,
    `  "form": one of [${PET_FORMS.join(', ')}] (all 11 ranks evolve 1 -> 2 -> 3),`,
    `  "tier": same as "rank" (canonical 11-rank id),`,
    `  "material": one of [${DESIGN_MATERIALS.join(', ')}],`,
    `  "entity_archetype": one of [${ENTITY_ARCHETYPES.join(', ')}],`,
    `  "motion_rig": one of [${MOTION_RIGS.join(', ')}],`,
    `  "cultural_motif": array of 1 to 2 unique items from [${CULTURAL_MOTIFS.join(', ')}],`,
    `  "composition_geometry": one of [${COMPOSITION_GEOMETRIES.join(', ')}],`,
    `  "silhouette_anchor": one of [${SILHOUETTE_ANCHORS.join(', ')}],`,
    `  "vibe": one of [${VIBE_TONES.join(', ')}],`,
    '  "traits": {',
    ...traitSchemaLines,
    '  },',
    `  "suggested_new_traits": optional array (max 3) of ONLY genuinely novel abstract archetypes/species/weapon/back/summon/fx traits NOT already covered above, each object: { "category": one of ${TRAIT_CATEGORIES.length} categories, "id": "snake_case_slug", "label": "Short Vietnamese label", "group": "Vietnamese group", "prompt": "concise orthogonal English visual phrase", "hasWings": boolean (optional), "compactScale": boolean (optional) },`,
    '  "attack_style": "melee" | "ranged",',
    '  "suggested_pet_id": lowercase snake_case slug matching ^[a-z0-9][a-z0-9_-]{1,48}$,',
    '  "suggested_pet_name": concise original Vietnamese creature/relic title,',
    '  "seed": concise 1-2 sentence original concept description emphasizing geometry, surface contrast, and asymmetry without mentioning any existing IP,',
    '  "analysis_notes": short bullet summary of extracted proportions, lighting, and motif structure',
    '}',
  ].join('\n');
}

export const DECONSTRUCTOR_SYSTEM_PROMPT = buildDeconstructorSystemPrompt(DEFAULT_TRAIT_REGISTRY);

export interface DeconstructReferenceInput {
  imageBase64?: unknown;
  mimeType?: unknown;
  hint?: unknown;
  currentWingRatio?: unknown;
}

export type DeconstructReferenceResult =
  | {
      ok: true;
      provider: 'gemini' | 'openai';
      model: string;
      axes: PetDesignAxes;
      attackStyle: 'melee' | 'ranged';
      suggestedPetId: string;
      suggestedPetName: string;
      analysisNotes: string;
      ipSafetyNotice: string;
      suggestedNewTraits?: SuggestedNewTrait[];
    }
  | {
      ok: false;
      status: 400 | 502 | 503;
      error: 'INVALID_PAYLOAD' | 'VISION_LLM_UNCONFIGURED' | 'VISION_LLM_FAILED';
      message: string;
      required_env_any_of?: string[];
    };

function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function parseDataUrlOrBase64(
  rawBase64: string,
  explicitMime?: string,
): { base64: string; mimeType: string } | null {
  const trimmed = rawBase64.trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/is.exec(trimmed);
  if (match) {
    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    return { base64: match[2].replace(/\s+/g, ''), mimeType: mime };
  }
  const normalizedMime =
    explicitMime?.toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : (explicitMime?.toLowerCase() ?? 'image/png');
  if (!ALLOWED_IMAGE_MIME.has(normalizedMime)) {
    return null;
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(compact)) {
    return null;
  }
  return { base64: compact, mimeType: normalizedMime };
}

function extractJsonPayload(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const parsed = JSON.parse(candidate) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Vision LLM did not return a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function sanitizeParsedOutput(
  parsed: Record<string, unknown>,
  currentWingRatioRaw: unknown,
  registry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): {
  axes: PetDesignAxes;
  attackStyle: 'melee' | 'ranged';
  suggestedPetId: string;
  suggestedPetName: string;
  analysisNotes: string;
  suggestedNewTraits: SuggestedNewTrait[];
} {
  const element = pickEnum<PetElement>(parsed.element, PET_ELEMENTS, 'light');
  const rawTier = pickEnum<PetTier>(parsed.tier, ALL_PET_TIERS, 'S');
  const rank: PetRank =
    normalizePetRank(parsed.rank) ?? normalizePetRank(rawTier) ?? 'S';
  const form: PetForm = isPetForm(parsed.form)
    ? parsed.form
    : rawTier === 'common_1'
      ? 1
      : rawTier === 'common_2'
        ? 2
        : 3;
  const tier: PetTier = rank;
  const material = pickEnum<DesignMaterial>(parsed.material, DESIGN_MATERIALS, 'crystal');
  const entity_archetype = pickEnum<EntityArchetype>(
    parsed.entity_archetype,
    ENTITY_ARCHETYPES,
    'beast_mythic',
  );
  const motion_rig = pickEnum<MotionRig>(parsed.motion_rig, MOTION_RIGS, 'floating_hover');
  const composition_geometry = pickEnum<CompositionGeometry>(
    parsed.composition_geometry,
    COMPOSITION_GEOMETRIES,
    'asymmetric_dynamic',
  );
  const vibe = pickEnum<VibeTone>(parsed.vibe, VIBE_TONES, 'regal_mystic');

  const rawMotifs = Array.isArray(parsed.cultural_motif)
    ? parsed.cultural_motif
    : typeof parsed.cultural_motif === 'string'
      ? [parsed.cultural_motif]
      : [];
  const validMotifs: CulturalMotif[] = [];
  for (const item of rawMotifs) {
    if (
      typeof item === 'string' &&
      (CULTURAL_MOTIFS as readonly string[]).includes(item) &&
      !validMotifs.includes(item as CulturalMotif)
    ) {
      validMotifs.push(item as CulturalMotif);
    }
    if (validMotifs.length >= 2) break;
  }
  if (validMotifs.length === 0) {
    validMotifs.push('xuanhuan');
  }

  let silhouette_anchor = pickEnum<SilhouetteAnchor>(
    parsed.silhouette_anchor,
    SILHOUETTE_ANCHORS,
    'orbiting_relics',
  );

  const numericWingRatio =
    typeof currentWingRatioRaw === 'number' && Number.isFinite(currentWingRatioRaw)
      ? currentWingRatioRaw
      : 0;
  const effectiveRatioPercent =
    numericWingRatio > 0 && numericWingRatio < 1 ? numericWingRatio * 100 : numericWingRatio;

  let wingNote = '';
  if (silhouette_anchor === 'winged_majesty' && effectiveRatioPercent >= 25) {
    silhouette_anchor = 'orbiting_relics';
    wingNote = ' [Wing Quota >= 25%: tự động chuyển winged_majesty -> orbiting_relics]';
  }

  const traits: PetDesignTraitsSelection = {};
  if (parsed.traits && typeof parsed.traits === 'object' && !Array.isArray(parsed.traits)) {
    const rawTraits = parsed.traits as Record<string, unknown>;
    for (const category of TRAIT_CATEGORIES) {
      const candidate = rawTraits[category];
      if (typeof candidate === 'string') {
        const found = findTrait(registry, category, candidate.trim().toLowerCase());
        if (found) {
          traits[category] = found.id;
        }
      }
    }
  }
  const backTrait = findTrait(registry, 'back_structure', traits.back_structure);
  if (backTrait?.hasWings && effectiveRatioPercent >= 25) {
    traits.back_structure = 'none_clean_silhouette';
    if (!wingNote) {
      wingNote = ' [Wing Quota >= 25%: tự động bỏ cánh trên back_structure]';
    }
  }

  const suggestedNewTraits: SuggestedNewTrait[] = [];
  if (Array.isArray(parsed.suggested_new_traits)) {
    for (const item of parsed.suggested_new_traits.slice(0, 3)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rawItem = item as Record<string, unknown>;
      const cat = typeof rawItem.category === 'string' ? rawItem.category : '';
      if (!(TRAIT_CATEGORIES as readonly string[]).includes(cat)) continue;
      const category = cat as TraitCategory;
      const validated = validateTraitEntry(rawItem);
      if (!validated.valid) continue;
      if (findTrait(registry, category, validated.entry.id)) continue;
      if (validated.entry.hasWings && effectiveRatioPercent >= 25) continue;
      suggestedNewTraits.push({
        ...validated.entry,
        builtin: false,
        category,
      });
    }
  }

  const seed =
    typeof parsed.seed === 'string' && parsed.seed.trim().length > 0
      ? parsed.seed.trim()
      : `Thực thể nguyên bản nhóm ${entity_archetype} với bố cục ${composition_geometry} và chất liệu ${material}.`;

  const rawId =
    typeof parsed.suggested_pet_id === 'string'
      ? parsed.suggested_pet_id.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_')
      : '';
  const suggestedPetId = /^[a-z0-9][a-z0-9_-]{1,63}$/.test(rawId)
    ? rawId
    : `${element}_${entity_archetype}_${tier.toLowerCase()}`;

  const suggestedPetName =
    typeof parsed.suggested_pet_name === 'string' && parsed.suggested_pet_name.trim().length > 0
      ? parsed.suggested_pet_name.trim()
      : `Nguyên Bản ${element.toUpperCase()}`;

  const attackStyle: 'melee' | 'ranged' =
    parsed.attack_style === 'ranged' ? 'ranged' : 'melee';

  const analysisNotes =
    (typeof parsed.analysis_notes === 'string' && parsed.analysis_notes.trim().length > 0
      ? parsed.analysis_notes.trim()
      : `Tỷ lệ ${entity_archetype} (${motion_rig}), bố cục ${composition_geometry}, chất liệu ${material}.`) +
    wingNote;

  return {
    axes: {
      element,
      tier,
      rank,
      form,
      material,
      entity_archetype,
      motion_rig,
      cultural_motif: validMotifs,
      composition_geometry,
      silhouette_anchor,
      vibe,
      ...(Object.keys(traits).length > 0 ? { traits } : {}),
      seed,
    },
    attackStyle,
    suggestedPetId,
    suggestedPetName,
    analysisNotes,
    suggestedNewTraits,
  };
}

export async function deconstructReferenceImage(
  input: DeconstructReferenceInput,
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetchImpl: typeof fetch = fetch,
  traitRegistry: PetTraitRegistry = DEFAULT_TRAIT_REGISTRY,
): Promise<DeconstructReferenceResult> {
  if (typeof input.imageBase64 !== 'string' || input.imageBase64.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_PAYLOAD',
      message: 'Thiếu dữ liệu ảnh tham khảo (imageBase64 là bắt buộc).',
    };
  }

  const decodedImage = parseDataUrlOrBase64(
    input.imageBase64,
    typeof input.mimeType === 'string' ? input.mimeType : undefined,
  );
  if (!decodedImage || !ALLOWED_IMAGE_MIME.has(decodedImage.mimeType)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_PAYLOAD',
      message: 'Ảnh tham khảo phải là PNG, JPEG hoặc WebP mã hóa base64 hợp lệ.',
    };
  }

  const byteLength = Buffer.from(decodedImage.base64, 'base64').byteLength;
  if (byteLength === 0 || byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_PAYLOAD',
      message: 'Kích thước ảnh tham khảo phải > 0 và không vượt quá 10 MB.',
    };
  }

  const geminiKey = env.GEMINI_API_KEY?.trim();
  const openaiKey = env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) {
    return {
      ok: false,
      status: 503,
      error: 'VISION_LLM_UNCONFIGURED',
      message:
        'Chưa cấu hình Vision LLM API key (GEMINI_API_KEY hoặc OPENAI_API_KEY) trong môi trường local để chạy Reference Deconstructor.',
      required_env_any_of: ['GEMINI_API_KEY', 'OPENAI_API_KEY'],
    };
  }

  const hintText =
    typeof input.hint === 'string' && input.hint.trim().length > 0
      ? `Additional Creative Director constraint: ${input.hint.trim()}`
      : 'Synthesize an original Pokiwar creature/relic blueprint honoring abstract structural balance without copying any original IP.';

  const systemPrompt = buildDeconstructorSystemPrompt(traitRegistry);

  try {
    let rawResponseText = '';
    let provider: 'gemini' | 'openai';
    let model: string;

    if (geminiKey) {
      provider = 'gemini';
      model = env.GEMINI_VISION_MODEL?.trim() || 'gemini-2.5-flash';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            {
              role: 'user',
              parts: [
                { text: hintText },
                { inlineData: { mimeType: decodedImage.mimeType, data: decodedImage.base64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        return {
          ok: false,
          status: 502,
          error: 'VISION_LLM_FAILED',
          message: `Gemini Vision API trả lỗi (${res.status}): ${bodyText.slice(0, 240)}`,
        };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawResponseText =
        data.candidates?.[0]?.content?.parts
          ?.map((part) => part.text ?? '')
          .join('')
          .trim() ?? '';
    } else {
      provider = 'openai';
      model = env.OPENAI_VISION_MODEL?.trim() || 'gpt-4o-mini';
      const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: hintText },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${decodedImage.mimeType};base64,${decodedImage.base64}`,
                  },
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        return {
          ok: false,
          status: 502,
          error: 'VISION_LLM_FAILED',
          message: `OpenAI Vision API trả lỗi (${res.status}): ${bodyText.slice(0, 240)}`,
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawResponseText = data.choices?.[0]?.message?.content?.trim() ?? '';
    }

    const parsed = extractJsonPayload(rawResponseText);
    const sanitized = sanitizeParsedOutput(parsed, input.currentWingRatio, traitRegistry);

    return {
      ok: true,
      provider,
      model,
      ...sanitized,
      ipSafetyNotice:
        'Đã bóc tách cấu trúc thiết kế trừu tượng và tái tạo thành seed nguyên bản (không sao chép nhân vật hay IP gốc).',
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: 'VISION_LLM_FAILED',
      message: err instanceof Error ? err.message : 'Vision LLM call failed',
    };
  }
}

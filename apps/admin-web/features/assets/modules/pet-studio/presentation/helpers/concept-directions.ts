import type { MotionRig, PetElement } from '@aetheria/asset-manifest-core';
import type { PetDesignAxes } from '@aetheria/pet-prompt-compiler';
import { studioRankAndForm, studioTier, type PokiwarStudioPet } from './pokiwar-catalog';

interface ConceptDirection {
  id: string;
  title: string;
  idea: string;
  signature: string;
  grounded: string;
  airborne: string;
  expression: string;
  palette: string;
  archetype: PetDesignAxes['entity_archetype'];
  anchor: PetDesignAxes['silhouette_anchor'];
}

const noDirections: readonly ConceptDirection[] = [];
const directionsByElement: Partial<Record<PetElement, readonly ConceptDirection[]>> = {
  metal: [
    {
      id: 'silver-bloom',
      title: 'Mầm thép ôm lõi vàng',
      idea: 'Linh thú Kim bé xíu với hai phiến thép trên đầu hé ra như mầm, ôm một giọt vàng đang sống.',
      signature: 'A tiny alloy spirit with a large rounded triangular head and a little bean-shaped body. Two thick curved steel petals grow from the top of its head and open like a sprout, framing one suspended glowing gold bead in a thumb-sized gap. The curved steel cheek and paw shapes grow directly from the creature.',
      grounded: 'Playful four-paw step, with three stubby paws planted and one rounded front paw lifted a little. Tilt the head up toward the viewer; the two back paws sit close under the compact body.',
      airborne: 'Float low with the head tilted up in curiosity and the tiny hind paws tucked close to the body.',
      expression: 'A bright curious face under a sweeping uneven steel brow. Large oval honey-amber eyes with dark pupils and tiny pinpoint lights, soft rounded cheeks, a little open grin. Show the face as part of the creature, without a mask.',
      palette: 'Ice-silver planes, saturated cornflower-indigo shadows and one honey-gold bead echoed in the eyes. Give the brow and paws small crisp blue-white glints and the cheeks a soft lilac bounce light.',
      archetype: 'beast_mythic',
      anchor: 'asymmetric_limb',
    },
    {
      id: 'split-bell',
      title: 'Chuông bạc vỡ',
      idea: 'Một chiếc chuông nhỏ tự bước đi bằng các mảnh của chính nó.',
      signature: 'One broad inverted bell lip with a deep bite missing on the right side. The chipped hollow mouth defines the entire outline.',
      grounded: 'Stagger three squat metal feet under the bell, body tilted toward the missing notch.',
      airborne: 'Drift sideways with the hollow underside visible. Keep the bell lip as one solid wide arch.',
      expression: 'One narrow sleepy eye engraved just above the bell rim.',
      palette: 'Blue-black steel and bright tin, with a small bronze clapper recessed deep in the shadow.',
      archetype: 'living_relic',
      anchor: 'asymmetric_limb',
    },
    {
      id: 'iron-swallow',
      title: 'Mầm sắt gấp',
      idea: 'Một mảnh sắt biết tự gập mình, như một con vật bằng giấy kim loại.',
      signature: 'One wide angular folded-metal beak over a tapered origami-like back, with an open triangular notch between the beak and body.',
      grounded: 'Balance on two flat tines under the folded body, beak tilted slightly up, back sloping sharply down.',
      airborne: 'Levitate diagonally as one rigid folded shape with the beak held high.',
      expression: 'Alert forward squint, a pair of dark wedge-shaped slits punched in the fold.',
      palette: 'Pale blue steel folds against dark gunmetal, with one thin copper edge on the beak.',
      archetype: 'beast_mythic',
      anchor: 'flowing_ribbons_tails',
    },
  ],
  fire: [
    {
      id: 'ember-quiff',
      title: 'Tàn lửa bồng',
      idea: 'Linh hỏa thấp bé, bờm lửa uốn như vỏ đèn lồng, rướn người vì tò mò.',
      signature: 'A tiny round-cheeked ember creature with a forehead framed by one rounded flame loop, shaped like a curled strip of lantern paper. Leave a small off-center notch below the loop and a clear view of its face. Its little rounded belly and stubby mitten paws are made from warm dark ember.',
      grounded: 'Bouncy forward step on two broad short feet. Keep one heel raised, turn the big head toward the viewer, and hold a round mitten out in curiosity, with the other near its belly.',
      airborne: 'Float playfully with one rounded mitten leading and the glowing loop trailing behind the tilted head.',
      expression: 'An impish, suddenly delighted grin with plump firelit cheeks, large tilted oval copper eyes with a dark pupil and a small white glint, one eyebrow higher than the other.',
      palette: 'A scarlet-to-tangerine glow across the flame loop, warm plum outlines and shadows, and marigold light on the cheeks and tips of the paws. Give the face a warm lively value against the violet-brown body.',
      archetype: 'elemental_cosmic',
      anchor: 'flowing_ribbons_tails',
    },
    {
      id: 'kiln-mouth',
      title: 'Lò gốm biết đi',
      idea: 'Một mầm lửa trốn trong chiếc lò gốm vỡ, thò mặt qua miệng lò.',
      signature: 'A wide terracotta wedge with an enormous triangular opening in the front. The jagged rim is the face and the opening holds a solid inner flame.',
      grounded: 'Rest low on three short ceramic stumps with one missing corner of the shell raised.',
      airborne: 'Hover level like a little furnace with visible empty space below the shell.',
      expression: 'Two tiny surprised slit eyes set high into the ceramic rim.',
      palette: 'Unglazed burnt orange, deep warm purple shadow and a concentrated butter-yellow opening.',
      archetype: 'living_relic',
      anchor: 'low_predator_coil',
    },
    {
      id: 'ember-insect',
      title: 'Ấu hỏa nham',
      idea: 'Một ấu trùng dung nham có vỏ than nứt như một dấu chân lửa.',
      signature: 'A wide charcoal carapace with one diagonal hot fissure opening into a squared lance at the cheek.',
      grounded: 'Plant four wedge feet under the shell, with the head pressing close to the ground and the rear slightly raised.',
      airborne: 'Suspend the low carapace with its diagonal cut tilted toward the viewer and four shell lobes tucked close.',
      expression: 'Two small intent eyes peeking from directly underneath the cheek plate.',
      palette: 'Charcoal planes and coral-red lava with a single creamy yellow fissure.',
      archetype: 'beast_mythic',
      anchor: 'asymmetric_limb',
    },
  ],
  wood: [
    {
      id: 'seed-sail', title: 'Hạt mầm căng buồm',
      idea: 'Hạt mầm chở một chiếc lá lớn như cánh buồm.',
      signature: 'One curled leaf sail rises diagonally from a wedge-shaped seed body; a deep open scoop separates their silhouettes.',
      grounded: 'Counterbalance the tilted sail on two short root fork feet.',
      airborne: 'Float with the curved sail leaned into the wind and the seed body hanging low beneath it.',
      expression: 'A bright sideways grin embedded in the seam of the seed.',
      palette: 'Pale fresh green, dark moss and warm ochre confined to the seed.',
      archetype: 'elemental_cosmic', anchor: 'flowing_ribbons_tails',
    },
    {
      id: 'briar-gate', title: 'Cổng gai non',
      idea: 'Hai nhánh gai sống tự khép vào nhau để che một mầm bé.',
      signature: 'Two broad thorn stems define an uneven pointed arch around a leaf bud.',
      grounded: 'Stay close to the ground on widely spaced triangular root feet.',
      airborne: 'Hover with the lower arch open and the lower thorn tips lifted.',
      expression: 'A quiet half-lidded glance from inside the bud.',
      palette: 'Jade, deep woodland green and a tiny chartreuse accent on the bud.',
      archetype: 'living_relic', anchor: 'orbiting_relics',
    },
    {
      id: 'shelf-mushroom', title: 'Nấm tầng nghiêng',
      idea: 'Linh thú vỏ cây mang một tán nấm mọc lệch.',
      signature: 'One broad scalloped shelf cap juts far past a short stacked bark body.',
      grounded: 'Plant three sturdy log feet under the heavy cap, with the leading foot turned outward.',
      airborne: 'Float with the heavy cap tilted and bark segments drawn into a compact stack.',
      expression: 'A tiny serious brow shape peeking from under the overhang.',
      palette: 'Pistachio green shadows, cream cap and reddish bark in broad matte shapes.',
      archetype: 'beast_mythic', anchor: 'asymmetric_limb',
    },
  ],
  water: [
    {
      id: 'wave-knot', title: 'Nút sóng sống',
      idea: 'Một khúc sóng cuộn giữ hạt ngọc trong khoảng trống.',
      signature: 'A low translucent S of water wrapped around one clear open notch with a small pearl suspended under its tip.',
      grounded: 'Rest the lower curve on the floor with the upper crest leaning forward.',
      airborne: 'Float diagonally with the upper crest breaking forward and the lower curve tucked in.',
      expression: 'One small focused eye inside the curve.',
      palette: 'Dense ocean blue, jade cyan and pearl white limited to the inner break.',
      archetype: 'elemental_cosmic', anchor: 'spectral_vortex',
    },
    {
      id: 'ice-fan', title: 'Quạt băng khuyết',
      idea: 'Một chiếc quạt băng sống khuyết một nan lớn.',
      signature: 'A squat asymmetric fan of three large ice wedges, split by one triangular gap.',
      grounded: 'Brace the fan on two short broad ice skids.',
      airborne: 'Hover with the fan end high and a tiny core held close to its base.',
      expression: 'Two pinched oval eyes set low into the ice base.',
      palette: 'Icy white planes above saturated blue and deep violet shadow.',
      archetype: 'living_relic', anchor: 'asymmetric_limb',
    },
    {
      id: 'traction-shell', title: 'Ốc thủy triều',
      idea: 'Một sinh linh thủy tinh tự cuộn thành vỏ ốc lệch.',
      signature: 'A broad flat-bottomed curl with a squared outer end and one visible inner bubble.',
      grounded: 'Lean the entire curl forward on one broad moving pad.',
      airborne: 'Balance the curl at a pronounced tilt, completely clear of the floor.',
      expression: 'A small amused half-moon eye along the break in the curled shell.',
      palette: 'Teal shell, ultramarine underside and a white bubble as the only bright accent.',
      archetype: 'beast_mythic', anchor: 'low_predator_coil',
    },
  ],
  earth: [
    {
      id: 'walking-arch', title: 'Cầu đá biết bước',
      idea: 'Một vòm đá bước trên hai trụ thấp, giữ mạch sống giữa lòng.',
      signature: 'A short angular stone bridge with an oversized rectangular opening through the middle.',
      grounded: 'Place two wide uneven stone pillars squarely on the ground.',
      airborne: 'Let the two pillars hang above the floor with the whole arch tilted as one piece.',
      expression: 'Two tiny eyes cut into the leading pillar at different heights.',
      palette: 'Warm sandstone, aubergine shadows and amber in a single interior seam.',
      archetype: 'living_relic', anchor: 'orbiting_relics',
    },
    {
      id: 'fault-mole', title: 'Địa linh lệch tầng',
      idea: 'Một vỉa đá cựa mình, đẩy cả sống lưng lên thành góc cạnh.',
      signature: 'Three large terraces step down from a blunt forward ridge to a narrow trailing shard.',
      grounded: 'Distribute the weight across four short flat supports, with the forward ridge nearly touching the floor.',
      airborne: 'Tilt the stacked terraces forward with visible space beneath each low edge.',
      expression: 'A patient horizontal eye slit tucked deep under the forward ridge.',
      palette: 'Matte tan, dark umber and a single ochre fault line.',
      archetype: 'beast_mythic', anchor: 'low_predator_coil',
    },
    {
      id: 'quartz-split', title: 'Thạch anh tách đôi',
      idea: 'Một viên địa tinh tự nứt đôi, như tảng đá đang nở.',
      signature: 'Two unequal crystal wedges split along one tall jagged opening with a smaller stone caught inside.',
      grounded: 'Crouch with the larger wedge braced and the smaller wedge raised, on two bead-like stone feet.',
      airborne: 'Raise the smaller wedge so there is empty space beneath both stone blocks.',
      expression: 'A tiny dot eye paired with a raised angular brow on the smaller wedge.',
      palette: 'Dusty terracotta and dark burgundy, with one amber crystal face.',
      archetype: 'elemental_cosmic', anchor: 'asymmetric_limb',
    },
  ],
};

export function getConceptDirections(element: PetElement): readonly ConceptDirection[] {
  return directionsByElement[element] ?? noDirections;
}

export function applyConceptDirection(
  pet: PokiwarStudioPet,
  direction: ConceptDirection,
  currentRig?: MotionRig,
): Partial<PetDesignAxes> {
  const flying = pet.rig_archetype === 'flyer';
  const motionRig = flying
    ? (currentRig === 'radiant_emblem' ? currentRig : 'floating_hover')
    : (currentRig?.startsWith('grounded_') || currentRig === 'serpentine_coil' ? currentRig : 'grounded_agile');
  const { rank, form } = studioRankAndForm(pet);
  const subject = {
    1: 'A compact Form 1 young elemental creature',
    2: 'A lithe Form 2 awakened elemental champion with a longer silhouette and one dominant landmark',
    3: 'A commanding Form 3 apex elemental guardian with broad, weighty primary shapes',
  }[form];

  return {
    element: pet.element,
    tier: studioTier(pet),
    rank,
    form,
    entity_archetype: direction.archetype,
    motion_rig: motionRig,
    silhouette_anchor: direction.anchor,
    anchor_form: undefined,
    composition_geometry: 'asymmetric_dynamic',
    traits: undefined,
    pose_archetype: undefined,
    expression: undefined,
    seed: `${subject} named ${pet.name}`,
    concept_brief: {
      direction: direction.id,
      motion_rig: motionRig,
      signature: direction.signature,
      pose: flying ? direction.airborne : direction.grounded,
      expression: direction.expression,
      palette: direction.palette,
    },
  };
}

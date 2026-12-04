#!/usr/bin/env node
/**
 * Aetheria: Soulbound — MVP creative catalog compiler.
 *
 * Derives the complete, minimal production prompt library and the
 * requirement-to-asset coverage matrix from canonical sources:
 *   - specs/pet-arena/wave-a-canonical-roster-v1.json  (55 active identities)
 *   - config/gameplay/*.json                           (Skill IDs and kits)
 *   - config/gameplay/candidates/warden-response.json  (Wardens)
 *
 * Usage:
 *   node scripts/creative-catalog.mjs           # write asset.json + coverage
 *   node scripts/creative-catalog.mjs --check   # validate without writing
 *   node scripts/creative-catalog.mjs --report  # print counts only
 *
 * The compiler updates the baseline and preserves owner overrides, media and reviews.
 */
import { saberManualJobs, saberManualReview } from './saber-manual-catalog.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiveRevision, withAssetWrite, writeAtomic } from '../apps/asset-dashboard/library.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const creativeRoot = path.join(root, 'assets/creative');
const coveragePath = path.join(root, 'config/mvp-asset-coverage.json');
const checkLocal = process.argv.includes('--check-local');
const checkOnly = checkLocal || process.argv.includes('--check');
const reportOnly = process.argv.includes('--report');

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const exists = file => existsSync(file);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

const roster = await readJson(path.join(root, 'specs/pet-arena/wave-a-canonical-roster-v1.json'));
const privateStandbys = await readJson(path.join(root, 'specs/pet-arena/private-standby-sources.json'));
const functional = await readJson(path.join(root, 'config/gameplay/arena8-coop-functional-v2.candidate.json'));
const sharedRng = await readJson(path.join(root, 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json'));
const privateDuel = await readJson(path.join(root, 'config/gameplay/private/pet-b-duel.candidate.json'));
const bundlePaths = {
  functional: 'config/gameplay/arena8-coop-functional-v2.candidate.json',
  shared: 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json',
  duel: 'config/gameplay/private/pet-b-duel.candidate.json',
};
const combatPresentationQueue = [];
const skillEvidence = new Map();
for (const [key, bundle] of Object.entries({ functional, shared: sharedRng, duel: privateDuel })) {
  for (const skill of bundle.skills) {
    const versions = skillEvidence.get(skill.id) ?? [];
    versions.push({ source: bundlePaths[key], kind: skill.kind, effect: skill.effect });
    skillEvidence.set(skill.id, versions);
  }
}

const effectVisuals = {
  damage: 'a directed hit with a distinct contact point',
  'chain-damage': 'a segmented arc with sequential contacts on committed targets',
  buff: 'a close protective or empowering ring at the affected actor',
  shield: 'a hollow protective shell around each affected ally',
  heal: 'an inward restorative bloom at the affected ally',
  cleanse: 'a lifting ring that sheds negative-status motes from the ally',
  curse: 'a persistent broken-seal mark on the opponent',
  debuff: 'a fractured downward mark on the opponent',
  'mana-restore': 'a blue inward resource ribbon into the selected ally',
  'rage-transfer': 'an amber resource ribbon from source to the selected ally',
  'damage-over-time': 'a bounded lingering field with separate committed tick accents',
};

function skillCue(id) {
  const versions = skillEvidence.get(id);
  if (!versions?.length) throw new Error('Unknown Skill ' + id);
  const effects = new Map(versions.map(({ effect }) => [effect.kind + '/' + effect.target, effect]));
  return id + ' (' + [...effects.values()].map(effect =>
    effect.kind + ' on ' + effect.target + ': ' + effectVisuals[effect.kind],
  ).join(' or, by selected bundle, ') + ')';
}

// ---------------------------------------------------------------------------
// Canonical vocabulary
// ---------------------------------------------------------------------------

const ELEMENT = {
  fire: { name: 'Fire', palette: ['#4A1410', '#D8332A', '#FF7A3D', '#FFD25E'] },
  water: { name: 'Water', palette: ['#0C2C4A', '#1B72C9', '#40C9E8', '#A8F2DE'] },
  electric: { name: 'Electric', palette: ['#2B2A18', '#C9A227', '#F2C94C', '#9BF6E4'] },
  ghost: { name: 'Ghost', palette: ['#241A3B', '#6C4BD6', '#B9A6F2', '#7FEBD3'] },
  ground: { name: 'Ground', palette: ['#3E2A18', '#C97A3C', '#EBC48A', '#4FC79A'] },
  light: { name: 'Light', palette: ['#5A4726', '#E9CFA0', '#FFF0BE', '#6FD3FF'] },
};

const MAPS = [
  { id: 'cinder-terraces', name: 'Cinder Terraces', element: 'fire', warden: 'Pyrecrown', wardenId: 'fire-pyrecrown' },
  { id: 'tideglass-lagoon', name: 'Tideglass Lagoon', element: 'water', warden: 'Lagoonarch', wardenId: 'water-lagoonarch' },
  { id: 'stormcoil-fields', name: 'Stormcoil Fields', element: 'electric', warden: 'Stormdiadem', wardenId: 'electric-stormdiadem',
    battleSourceSha256: 'c852e6ef5f74b3c029419f2c58f552a258fed279fba9d68a49cd0246c03bc7fd' },
  { id: 'lantern-necropolis', name: 'Lantern Necropolis', element: 'ghost', warden: 'Lanternwake', wardenId: 'ghost-lanternwake',
    battleSourceSha256: 'ddb86f6e0d60ff86df8a6672ca029b32511b49535b986799490bc96b8a24ac0c' },
  { id: 'ochre-labyrinth', name: 'Ochre Labyrinth', element: 'ground', warden: 'Faultwarden', wardenId: 'ground-faultwarden',
    battleSourceSha256: '53eada53fa91368301aa609e4a23dd31ad3846468758ea0cba63aec606fb924b' },
  { id: 'dawn-prism-sanctum', name: 'Dawn Prism Sanctum', element: 'light', warden: 'Dawnarchon', wardenId: 'light-dawnarchon',
    battleSourceSha256: '6b348b69c5377ec1b0c1f8b0cd7733549c953a460e026532153b122e7eb55a02' },
];

const BODY_MOTION = {
  centaur: 'four planted lower hooves with a low-massed pre-strike crouch, torso counter-rotation, foreleg brace and tail counterbalance',
  quadruped: 'four grounded paws, shoulder-led lunge, hind-leg drive and tail counterweight',
  biped: 'two wide feet, hip-led torque, clear arm arcs and a stable tail counterweight',
  humanoid: 'two grounded feet, hip and shoulder counter-rotation, readable arm arcs and cloth follow-through',
  golem: 'heavy planted feet, shoulder-plate lead, visible joint gaps and stone-dust weight shifts',
  amorphous: 'no rigid skeleton: gel compression, crest wobble, elastic recoil and a stable core mass',
  floating: 'weightless hover bob around a fixed vertical anchor, trailing cloth and orbiting wisps with no ground contact',
  plant: 'rooted stance with short weight shifts, frond unfurl and seed-pod recoil',
  aquatic: 'figure-eight hover, fin fan compression, tail propulsion and a readable splash ribbon',
  spectral: 'weightless drift, trailing shroud, a fading lower body with no feet and quiet echo rings',
  serpentine: 'stacked coils that compress and release, head lead, tail follow-through and a stable central mass',
  mechanical: 'articulated joint stops, gear torque, precise recoil and a hard mechanical settle',
  avian: 'talon grip, wing flare, head bob and a short powerful downstroke',
  insectoid: 'multi-limb scuttle, carapace shift, wing blur and angular joint stops',
  hexapod: 'six grounded legs in alternating tripod, low body pitch and a heavy settle',
  radial: 'radial symmetric compression, petal or arm fan release and a stable center',
};

const POWER_CLASS_LABEL = { S: 'presentation Power Class S', A: 'presentation Power Class A', B: 'presentation Power Class B' };

// ---------------------------------------------------------------------------
// Source records and identity descriptors
// ---------------------------------------------------------------------------

const CONTRACT_MARKER = /\n\n(?:CATALOG DIRECTION|PRODUCTION CONTRACT)[\s\S]*$/;
const legacyCache = new Map();

async function loadLegacy(relative) {
  if (legacyCache.has(relative)) return legacyCache.get(relative);
  const file = path.join(creativeRoot, relative, 'asset.json');
  let record = null;
  if (exists(file)) {
    try { record = JSON.parse(await readFile(file, 'utf8')); } catch { record = null; }
  }
  legacyCache.set(relative, record);
  return record;
}

function legacyArt(record) {
  const baseline = record?.baselinePrompt ?? record?.prompt;
  if (!baseline) return null;
  const art = baseline.replace(CONTRACT_MARKER, '').trim();
  if (!art || art.length < 120) return null;
  if (/Production-ready, reviewable, and implementation-aligned\./.test(art)) return null;
  return art;
}

const GALLERY = 'artifacts/private-workspace/mvp-wave1/review-all.html';
const MISSING_IDENTITY = 'blocked-missing-gallery-identity';
const PILOT_BASES = new Map([
  ['water-foamcurl', { plan: 'aquatic', sha256: '73d9663e90c7dd71e3e09180b46776b637c5a10fa11eff76707d2aa626cd00b5' }],
  ['ghost-bellshade', { plan: 'spectral', sha256: 'b34701fac3c6bb8c6623a76c4571160eddc2a32d1b2652854b0c22a87dc4390f' }],
]);

function petGroup(pet) {
  if (pet.sourceCategory === 'dragon_family' || pet.sourceCategory === 'bird_family') return 'families';
  if (PILOT_BASES.has(pet.id)) return 'pilot-rank-b';
  if (pet.sourceCategory === 'standard_gacha') return 'standard-s';
  return 'map-regular';
}

function petFolder(pet) {
  if (pet.sourceCategory === 'standard_gacha') return pet.name.toLowerCase();
  return pet.id;
}

const activePets = roster.pets.filter(pet => pet.rosterState === 'ACTIVE');
const petByCreativeId = new Map(activePets.map(pet => [pet.id, pet]));
const wardens = activePets.filter(p => p.sourceCategory === 'map_legendary');
const icarus = activePets.find(p => p.sourceCategory === 'limited_event_gacha');
const KIT_SLOTS = ['guard', 'skill', 'signature', 'ultimate', 'fireZone'];
const allKits = new Map(functional.pets.map(p => [p.id, p]));

function skillsOf(pets, petId) {
  const kit = pets.get(petId);
  if (!kit) return null;
  return {
    skill: kit.skill,
    signature: kit.signature,
    ultimate: kit.ultimate,
    guard: kit.guard,
  };
}

function skillName(id) {
  const entry = functional.skills.find(skill => skill.id === id)
    ?? sharedRng.skills.find(skill => skill.id === id)
    ?? privateDuel.skills.find(skill => skill.id === id);
  if (!entry) return id;
  const explicit = entry.name ?? entry.displayName;
  if (explicit) return explicit;
  return id
    .replace(/^(pet-v3[01]?-|dragon-|bird-|pet-s-|[a-z]+-[a-z]+-|[a-z]+-)/, '')
    .split('-')
    .map(word => word[0]?.toUpperCase() + word.slice(1))
    .join(' ');
}

function formSkills(petId, formIndex) {
  const source = petId === 'fire-coalwhisk' ? sharedRng : privateDuel;
  const base = allKits.get(petId) ?? {};
  const pet = source.pets?.find(p => p.id === petId);
  const form = pet?.forms?.[formIndex] ?? source.forms?.[petId]?.[formIndex];
  if (!form) return null;
  return {
    id: form.id,
    unlockLevel: form.unlockLevel,
    skill: form.skill ?? pet?.skill ?? base.skill,
    signature: form.signature ?? pet?.signature ?? base.signature,
    ultimate: form.ultimate ?? pet?.ultimate ?? base.ultimate,
    guard: pet?.guard ?? base.guard,
  };
}


// ---------------------------------------------------------------------------
// Requirement registry and job model
// ---------------------------------------------------------------------------

const requirements = [];
const requirementById = new Map();
const jobs = [];
const reuseBindings = [];

function addRequirement({ id, kind, label, source, presentation = 'asset', notes = '', runtime = null }) {
  if (requirementById.has(id)) throw new Error('Duplicate requirement ' + id);
  const requirement = { id, kind, label, source, presentation, assetIds: [], notes, ...(runtime ? { runtime } : {}) };
  requirements.push(requirement);
  requirementById.set(id, requirement);
  return requirement;
}

function bind(requirementId, assetId) {
  const requirement = requirementById.get(requirementId);
  if (!requirement) throw new Error('Unknown requirement ' + requirementId);
  if (!requirement.assetIds.includes(assetId)) requirement.assetIds.push(assetId);
}

const APPROVED_REUSE_HASHES = {
  "pets/limited-s/icarus": "dbeee9e7f68a63d2180fd1294a058444df18647cb9ffe3df89c02c13c5c6cde4",
  "jewels/sword": "f1f86e95f667959610aad7ffe0b95aba6a4fdd10d2899af8a7a90e27d73117f1",
  "jewels/mana": "3eddb9b43fcef17bad0737091042d83cf39bc40f2b4cc43981cee623de75419a",
  "jewels/rage": "64608d73c9a43e6f45b524e9b3d3e5f5d6f1de9ed43882009daa5f7c431e13c5",
  "jewels/heart": "2a0b83aaddc2eb1ddbd257e59d38d7e89993d3d3739c82f9eb4b0277c98606e0",
  "jewels/shield": "78edf6cfca2f0999d503125296de3edd5fa992929abf089af389095e3aaa9c8a",
  "jewels/special": "4e814668de9ee4af773ad2c07b6d90a925e552048f8ff63c26f33148d5303c81",
  "jewels/wood_leaf": "cb68ad28552c72900bbb6910e30f291d4e85d826d32c0cc9d9aedd02c70aa126",
  "jewels/ice_snowflake": "e6e98a48581a7d50bdb1720ec83139a24703e1394a7d97f58b5e517a6fb96d6d",
  "jewels/light_star": "4ca3a7ae5e963284ec3afa76ad0c42b8d625aab4715b389f7cc6945125bfc5f7",
  "reference/combat-composition": "6d833ceb041ba4b078073e546e82091f2c435a2c552998616f9303dc6fb7bd0b",
  "reference/combat-top-hud": "4f02e932d04b26c5cb5b727df5ef08f6e241361ed3be126a4e3ec00a560c1659",
  "reference/combat-multiplayer": "2ae67e7d9858a120a90fda6c7a4d454fc50e97c0c9ba11822ef5481d8a91d7cf",
  "reference/combat-status-icons": "e6da49a25c549abcb0ba18aea097ef6279e5a5b819b5dd2be8373dda6a3f2de3",
  "reference/combat-skill-cards": "c994450260ddb8f131369d216091d461787e7a2dbfca2dfa739a71001f23006f",
  "reference/saber-idle": "30c2c9f201fefb5b2bec814efa73b2059425e2504115545b1d70fd87c5f7a99c",
  "reference/saber-master-frame": "9ebfd99040fb1e8af919bbbaf11f49898f27b97482594810ef6e38e04ad135b0",
  "reference/saber-nomal-attack": "0ae7dcdf53cde4eecc5d0e15291f4c113e766f4ebc28b23fdbb4ea74aa09cba3",
  "reference/saber-skill": "d3eabdbe947985c5aff91cfaf09dde56c6ce6d921b6ff2ee4b9796701bc3609b",
  "reference/saber-ultimate": "0a5301c2143ca7cc34e6be9315724d81c94c5a5e456cfe6cca1df0216a2046f5"
};

function addReuse({ id, path: assetPath, label, requirementIds, provider = 'Existing approved asset', mediaType, sha256, status = 'approved-reuse', notes = '', presentationRole }) {
  const binding = { id, assetPath: exactPath(assetPath), label, mediaType, provider, sha256: sha256 ?? APPROVED_REUSE_HASHES[id] ?? null, notes, status, presentationRole };
  reuseBindings.push(binding);
  for (const requirementId of requirementIds) bind(requirementId, id);
  return binding;
}

const PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };

function addJob(job) {
  if (jobs.some(existing => existing.id === job.id)) throw new Error('Duplicate job ' + job.id);
  if (!job.requirementIds?.length) throw new Error('Job without requirement: ' + job.id);
  const record = {
    id: job.id,
    name: job.name,
    category: job.category,
    mediaType: job.mediaType ?? 'image',
    provider: job.status === MISSING_IDENTITY ? null : job.provider ?? providerFor(job.mediaType ?? 'image'),
    priority: job.priority ?? 'P2',
    status: job.status ?? 'required-generation',
    requirementIds: job.requirementIds,
    dependsOn: [...new Set([...(job.dependsOn ?? []), ...(job.references ?? []).flatMap(ref => ref.assetId ? [ref.assetId] : [])])],
    references: job.references ?? [],
    referenceHandling: job.referenceHandling,
    aspectRatio: job.aspectRatio ?? defaultAspect(job.mediaType ?? 'image'),
    resolution: job.resolution ?? defaultResolution(job.mediaType ?? 'image'),
    duration: job.duration ?? null,
    background: job.background ?? null,
    palette: job.palette ?? [],
    art: job.art,
    outputContract: job.outputContract ?? defaultOutput(job.mediaType ?? 'image', job),
    processing: job.processing ?? defaultProcessing(job.mediaType ?? 'image', job),
    acceptance: job.acceptance ?? [],
    rejection: job.rejection ?? DEFAULT_REJECTION,
    reuseJustification: job.reuseJustification ?? null,
    styleLock: job.styleLock ?? null,
    workflowNotes: job.workflowNotes ?? null,
    ownerDecision: job.ownerDecision ?? null,
    statusNote: job.statusNote ?? null,
    sourceFile: job.sourceFile ?? sourceName(job.id, job.mediaType ?? 'image'),
    destination: job.destination ?? destinationFor(job.id, job.mediaType ?? 'image'),
    notes: job.notes ?? '',
    cells: job.cells,
    presentationRole: job.presentationRole,
    atlasQualification: job.atlasQualification,
    reuseCandidate: job.reuseCandidate,
    saberManual: job.saberManual,
  };
  for (const requirementId of record.requirementIds) bind(requirementId, record.id);
  jobs.push(record);
  return record;
}

function providerFor(mediaType) {
  if (mediaType === 'music') return 'Gemini Music';
  if (mediaType === 'audio') return 'Gemini · standalone original audio export (capability verification required)';
  if (mediaType === 'video') return 'Google Flow';
  return 'Gemini Image';
}

function defaultAspect(mediaType) {
  return mediaType === 'image' ? '16:9' : 'audio/video';
}

function defaultResolution(mediaType) {
  if (mediaType === 'music' || mediaType === 'audio') return '48 kHz 24-bit stereo';
  if (mediaType === 'video') return '1920x1080 24fps';
  return '1920x1080';
}

function destinationFor(id, mediaType) {
  const extension = { image: 'png', audio: 'wav', music: 'wav', video: 'mp4' }[mediaType] ?? 'png';
  return 'assets/creative/' + id + '/image.' + extension;
}

function sourceName(id, mediaType) {
  const extension = { image: 'png', audio: 'wav', music: 'wav', video: 'mp4' }[mediaType] ?? 'png';
  return id.split('/').pop() + '.' + extension;
}

const DEFAULT_REJECTION = 'A wrong identity, a redesign or palette drift from the approved master, missing or misordered action phases, a wrong grid or background, overlapping cell boundaries, baked-in text or UI, watermark, third-party logo, or unreadable silhouettes at the stated runtime size.';

function defaultOutput(mediaType, job) {
  if (mediaType === 'image') {
    return (job.resolution ?? 'image') + ' PNG, sRGB 8-bit, ' + (job.background ?? 'clean background as specified') + ', no text, no watermark.';
  }
  if (mediaType === 'music') {
    return 'Seamless loop, 48 kHz 24-bit stereo WAV, -16 LUFS integrated, -1 dBTP true peak, clean loop point with no click.';
  }
  if (mediaType === 'audio') {
    return 'Isolated one-shot, 48 kHz 24-bit mono WAV unless stated, -6 dBFS peak, no music bed, no ambient tail beyond the stated decay.';
  }
  return 'MP4 H.264, 1920x1080, 24 fps, no burned-in text or logo, no third-party footage; source file retained.';
}

function defaultProcessing(mediaType) {
  if (mediaType === 'music') {
    return 'Trim to the authored loop, verify the loop point, convert to 48 kHz 24-bit, measure LUFS/true peak, name the file exactly as the source filename, and keep the untouched provider master.';
  }
  if (mediaType === 'audio') {
    return 'Remove leading/trailing silence beyond the authored transient, verify the peak and duration, mono-convert only where stated, keep the raw provider file, and document the final sample rate and bit depth.';
  }
  if (mediaType === 'video') {
    return 'Trim to the authored beat, hold the fixed camera, remove any burned-in captions, extract 3 keyframes for review, and keep the provider master. This is previs, not a playable Unity clip.';
  }
  return 'Export at the stated resolution, inspect the full image at 100% and at the runtime size, keep the provider master, and record the accepted file hash.';
}



// ---------------------------------------------------------------------------
// Reference helpers
// ---------------------------------------------------------------------------

function referenceFile(referencePath) {
  return path.join(root, exactPath(referencePath));
}

function exactPath(referencePath) {
  if (referencePath.startsWith('01_REFERENCES/') || /^(0[4-9]|1[0-6])_/.test(referencePath)) {
    return 'artifacts/asset-factory/' + referencePath;
  }
  return referencePath;
}

async function archiveRef(referencePath, label, role, assetId) {
  return { path: exactPath(referencePath), label, role, ...(assetId ? { assetId } : {}) };
}

function masterRef(assetId, label = 'Approved identity master', role = 'Exact identity authority for this dependent asset') {
  return {
    assetId,
    path: 'assets/creative/' + assetId + '/image.png',
    label,
    role,
    library: true,
    ...(assetId === 'ui/main-lobby' ? { alternatePath: 'artifacts/asset-factory/04_UI/ui-lobby/r01-original.png' } : {}),
  };
}

function referenceLine(reference, index) {
  const resolved = reference.path + (reference.assetId ? ' (asset ' + reference.assetId + ')' : '');
  const alternate = reference.alternatePath ? '. If the dashboard lists this dependency as reused, attach ' + reference.alternatePath + ' in place of that PNG.' : '';
  return '  [' + (index + 1) + '] ' + resolved + ' — ' + reference.label + ': ' + reference.role + alternate;
}

// ---------------------------------------------------------------------------
// Character helpers
// ---------------------------------------------------------------------------

function elementOf(pet) {
  return ELEMENT[pet.element] ?? ELEMENT.light;
}

function mapOf(pet) {
  return MAPS.find(map => map.id === pet.mapId) ?? null;
}

function paletteOf(pet) {
  return elementOf(pet).palette;
}

function rankLabel(pet) {
  if (pet.sourceCategory === 'map_legendary') return 'Warden boss, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
  if (pet.sourceCategory === 'limited_event_gacha') return 'Limited S flagship, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
  if (pet.summonRarity === 'Standard S') return 'Standard S collectible, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
  if (pet.sourceCategory === 'dragon_family') return 'S-class Dragon family Pet, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
  if (pet.sourceCategory === 'bird_family') return 'A-class Bird family Pet, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
  return 'Rank ' + pet.catalogRank + ' map Pet, ' + POWER_CLASS_LABEL[pet.presentationPowerClass];
}

function bodyPlanOf(pet) {
  return pet.bodyPlan ?? 'quadruped';
}

function motionOf(pet) {
  return BODY_MOTION[bodyPlanOf(pet)] ?? BODY_MOTION.quadruped;
}

function poseOf(pet) {
  const plan = bodyPlanOf(pet);
  if (plan === 'floating' || plan === 'spectral') return 'a stable neutral hover with the lowest cloth tip 8% above the contact shadow and no ground contact';
  if (plan === 'serpentine') return 'a loose vertical S-coil with the head, chest and tapering tail cleanly separated';
  if (plan === 'amorphous') return 'a stable upright teardrop stance with the base compressed and the crest fully readable';
  if (plan === 'aquatic') return 'a stable neutral hover with fins fanned clear of the torso';
  if (plan === 'avian') return 'a grounded poised stance with talons visible and wings held clear of the body';
  if (plan === 'plant') return 'a rooted neutral stance with fronds and side plates cleanly separated';
  if (plan === 'mechanical') return 'a neutral mechanical A-pose with every joint break visible and no overlapping plates';
  return 'a neutral A-pose with feet at shoulder width, upper limbs 40 degrees clear of the ribs and the tail clear of the legs';
}

// ---------------------------------------------------------------------------
// Pet production jobs
// ---------------------------------------------------------------------------


function identityId(pet) {
  return 'pets/' + petGroup(pet) + '/' + petFolder(pet);
}

function buildIdentity(pet) {
  const id = identityId(pet);
  const requirementIds = ['REQ-PET-' + pet.id];
  if (pet.sourceCategory === 'map_regular') {
    const pilot = PILOT_BASES.get(pet.id);
    if (pilot) {
      addReuse({
        id: 'reference/base-rig-' + pilot.plan,
        path: 'artifacts/private-workspace/mvp-wave1/concepts-v2/base-' + pilot.plan + '.png',
        label: pet.name + ' private pilot · shared ' + pilot.plan + ' morphology',
        requirementIds, mediaType: 'image', sha256: pilot.sha256,
        status: 'historical-reference', presentationRole: 'shared-morphology',
        provider: 'Wave 1 review gallery',
        notes: 'Shared race base retained for the private pilot. Named identity requires a separate owner binding.',
      });
    }
    addJob({
      id, name: pet.name + ' · gallery identity required', category: 'pets', requirementIds,
      priority: pilot || pet.id === 'fire-coalwhisk' ? 'P1' : 'P2',
      status: MISSING_IDENTITY, provider: null,
      statusNote: 'The review gallery has no individual identity entry for ' + pet.name + '.',
      ownerDecision: 'Bind this named Pet to an individual gallery entry before producing its artwork.',
    });
    return { id, descriptor: 'Follow the named gallery master after owner binding' };
  }

  const identityRef = pet.sourceCategory === 'standard_gacha'
    ? '01_REFERENCES/wave1-v2/standard-' + pet.name.toLowerCase() + '.png'
    : '01_REFERENCES/wave1-v3/' + pet.id + '.png';
  addReuse({
    id, path: identityRef, label: pet.name + ' approved identity master', requirementIds,
    mediaType: 'image', sha256: pet.concept?.sha256,
    status: pet.concept?.ownerDecision === 'APPROVED' ? 'approved-reuse' : 'reuse-review',
    notes: 'Existing source-traced individual concept. Confirm identity acceptance once before derivatives. Rights remain a separate gate.',
  });
  return { id, identityRef, descriptor: 'Preserve the exact ' + pet.name + ' face, markings, material placement and ' + bodyPlanOf(pet) + ' silhouette shown in the image.' };
}

function skillBindingLine(skills) {
  const slots = [
    ['top-left', 'Guard', skills.guard],
    ['top-right', 'Skill', skills.skill],
    ['bottom-left', 'Signature', skills.signature],
    ['bottom-right', 'Ultimate', skills.ultimate],
  ];
  return 'Canonical Skill binding — this sheet carries exactly these four Skill IDs in this fixed order: ' +
    slots.map(([position, kind, id]) => position + ' ' + kind + ' ' + id + ' (' + skillName(id) + ') — ' + skillCue(id)).join('; ') +
    '. Paint the named effect of each Skill, not a generic element glyph.';
}

function skillSlotAcceptance(skills) {
  return [
    'Four icons sit in four equal padded quadrants with no divider lines.',
    'Top-left Guard ' + skills.guard + '; top-right Skill ' + skills.skill + '; bottom-left Signature ' + skills.signature + '; bottom-right Ultimate ' + skills.ultimate + '.',
    'Each icon is distinguishable by silhouette at 32 px and contains no text, cooldown number or board jewel.',
    'The icon motifs use the approved identity master materials and the canonical ' + skills.elementName + ' palette.',
  ];
}

async function buildPetDependents(pet, identity) {
  const id = identity.id;
  const element = elementOf(pet);
  const mapLabel = mapNameOf(pet);
  const skills = skillsOf(allKits, pet.id)
    ?? (pet.id === 'water-foamcurl' ? skillsOf(allKits, 'water-foamcurl') : null);
  if (!skills) throw new Error('No published kit for ' + pet.id);
  const kit = { ...skills, elementName: element.name };

  const generatedMaster = !identity.identityRef;
  const dependsOn = [id];
  const identityReference = generatedMaster
    ? masterRef(id, pet.name + ' approved identity master')
    : await archiveRef(identity.identityRef, pet.name + ' approved identity master', 'Exact identity authority; reproduce this individual in every frame', id);

  const group = petGroup(pet);
  const folder = petFolder(pet);
  const base = identity.creativeBase ?? 'pets/' + group + '/' + folder;

  bind('REQ-PET-' + pet.id, id);
  requirementById.get('REQ-PET-' + pet.id).notes =
    'Collection, party portrait and generic Ultimate cut-in use a crop of the approved identity master. Keep its full-body original.';

  // Keep a bespoke idle for the pilot and upper presentation classes.
  if (PILOT_BASES.has(pet.id) || pet.presentationPowerClass === 'S') {
  const idleArt = [
    'Canonical Pet ID ' + pet.id + ', Form ID base. Create a clean 2-by-2 four-frame seamless battle idle loop for ' + pet.name + ', ' + rankLabel(pet) + ' ' + element.name + ' Pet from ' + mapLabel + ' in Aetheria: Soulbound.',
    'Identity lock — attach the approved identity master and reproduce that exact individual in every cell: ' + identity.descriptor + '. This is an animation of the approved master, not a new design or a generic body.',
    'Facing screen-right in three-quarter front view at a fixed battle scale. Frames read left-to-right, top-to-bottom: (1) neutral rest; (2) inhale or lift with the core rising about 2%; (3) peak breath with the crest or tail at its widest; (4) exhale returning to frame 1.',
    'Use ' + motionOf(pet) + '.',
    'Each of the four 512 px cells uses the same body scale, same palette (' + element.palette.join(', ') + ') and the same bottom-centre ground anchor with 8% bottom padding and 6% side padding; no limb, wing, cloth or tail may cross a cell boundary.',
    'Use a uniform chroma-key magenta background (#FF00FF) with no shadows cast onto it, no grid lines, no dividers and no frame numbers. Three-value anime-fantasy rendering, upper-left key light, silhouette readable at 128 px. Negative constraints: no attack, guard, hit or defeat pose, no new costume, no human face, no held weapon, no scenery, no text, no watermark.',
  ].join(' ');

  addJob({
    id: base + '-idle',
    name: pet.name + ' battle idle loop (4 frames)',
    category: 'pets',
    priority: PILOT_BASES.has(pet.id) ? 'P1' : 'P2',
    status: identity.paused ? 'paused-owner-direction' : 'required-generation',
    requirementIds: ['REQ-PET-' + pet.id],
    dependsOn,
    references: [identityReference],
    aspectRatio: '1:1',
    resolution: '1024x1024',
    background: 'uniform chroma-key magenta #FF00FF for alpha extraction',
    palette: [...paletteOf(pet), '#FF00FF'],
    art: idleArt,
    outputContract: '1024x1024 PNG, four 512 px cells, chroma #FF00FF background, straight alpha after extraction, 6 fps seamless loop.',
    processing: 'Slice into four 512 px cells; key #FF00FF at 6–12% tolerance; trim transparent padding uniformly; set pivot 50% width and 92% height; export 512 px source cells and 256 px runtime cells; verify frame 4 to frame 1 continuity.',
    acceptance: [
      'Exactly four equal cells in a 2x2 grid, read left-to-right then top-to-bottom.',
      'All four frames show the same character at the same scale and palette as the approved master.',
      'Frame 4 returns cleanly to frame 1 with no pop in the crest, cloth or tail.',
      'No cell boundary contact, no grid, no cast shadow on the chroma field, no text.',
    ],
    rejection: 'A new design or scale drift, a mixed-action sheet, non-looping frames, chroma spill inside the silhouette, grid lines, cropped limbs, text or watermark.',
    styleLock: 'Luminous Tamer · 2.5D battle animation',
    workflowNotes: 'Only the idle loop lives here. Attacks, guard, skill, signature, ultimate and reactions live in the action atlas.',
  });

  }
  characterClips({
    base, pet, formId: 'base', skills, requirementId: 'REQ-PET-' + pet.id,
    identityReference, description: identity.descriptor,
    priority: PILOT_BASES.has(pet.id) ? 'P1' : 'P2', paused: identity.paused,
  });

  // ---- Skill icons ---------------------------------------------------------
  const skillArt = [
    'Paint four isolated illustrated skill panels for canonical Pet ID ' + pet.id + ', Base form. Use a 2×2 equal-cell grid on #1A1E28 with an 8% edge margin per cell.',
    'Use only the approved master’s costume, anatomy and material motifs. Use restrained upper-left lighting and one strong silhouette per tile.',
    skillBindingLine(skills),
    'When a skill has multiple candidate effects, separate the branches within the same icon by using a common casting motif and a neutral target-independent silhouette. Gameplay target markers come from the committed event.',
    'Keep the tile readable at 32 pixels, with no text, board jewel, divider, baked cost or watermark.',
  ].join(' ');

  addJob({
    id: base + '-skills',
    name: pet.name + ' skill icon sheet (4 canonical Skills)',
    category: 'pets',
    priority: PILOT_BASES.has(pet.id) ? 'P1' : 'P2',
    status: identity.paused ? 'paused-owner-direction' : 'required-generation',
    requirementIds: [
      'REQ-SKILL-' + skills.guard,
      'REQ-SKILL-' + skills.skill,
      'REQ-SKILL-' + skills.signature,
      'REQ-SKILL-' + skills.ultimate,
    ],
    dependsOn,
    references: [identityReference],
    aspectRatio: '1:1',
    resolution: '1024x1024',
    background: 'flat deep charcoal #1A1E28, opaque icon tiles',
    palette: [...paletteOf(pet), '#1A1E28'],
    art: skillArt,
    outputContract: '1024x1024 PNG, four 512 px opaque icon tiles, sRGB, no alpha required, no text or numbers.',
    processing: 'Slice into four 512 px tiles in the fixed order; inspect at 64 px and 32 px; export 512 px and 128 px variants; bind the four files to the canonical Skill IDs in the runtime skill-card data.',
    acceptance: skillSlotAcceptance(kit),
    rejection: 'A generic glyph set, a wrong Skill order, missing Skill identity, text or cooldown numbers, divider lines, board jewels, watermark, or an unreadable silhouette at 32 px.',
    styleLock: 'Luminous Tamer · 32 px skill glyphs',
    workflowNotes: 'The four slots bind to the published kit. The ultimate icon also illustrates the Ultimate cut-in when no dedicated cinematic card exists.',
  });
}


const ATLAS_PILOT = ['pets/pilot-rank-b/water-foamcurl-actions', 'pets/pilot-rank-b/water-foamcurl-casts'];
const ATLAS_REVIEW = 'Review this exact Foamcurl pair at 1280×720 and 1920×1080 in the actual battle camera, with effects disabled first. Check body scale, recognizable silhouettes, clip sequence, frame-4 contact, timing, pivot drift and cropped appendages. Approve the pair at play distance before bulk atlas production.';
const ATLAS_MOTION = {
  aquatic: ['tuck the leading fin and pitch around the rigid body core', 'sweep the fins and tail for short horizontal contact', 'turn the protected flank forward and fold the fins close', 'tip away and scull back with the trailing fins', 'lose lift and settle low with fins slack'],
  spectral: ['contract around the original hovering core', 'lead with the core and trail the shroud a beat later', 'fold the original shroud around the core', 'recoil at the core before the shroud catches up', 'sink low and let the trailing folds hang slack'],
  floating: ['dip the core and allow attachments to lag', 'dart with the core ahead of dangling features', 'pull exposed parts inward around the core', 'bounce once about the fixed hover anchor', 'settle into a low arrested drift'],
  avian: ['load by lowering the head and folding wings', 'open in a short downstroke with beak or crest leading', 'cover the chest with folded wings', 'rebalance with asymmetric wings after recoil', 'lower onto the original talons with drooping wings'],
  serpentine: ['tighten lower coils and raise the head', 'extend the head and front of the coil in order', 'wrap torso with the central coil', 'snap the upper coil back, then damp the tail', 'lower the head across relaxed coils'],
  quadruped: ['compress rear legs and wind the leading shoulder', 'drive from the hindquarters through the leading shoulder', 'brace with planted front paws and lowered chest', 'stagger on the hit side and catch with a planted pair', 'fold supporting legs in sequence and settle'],
  centaur: ['load the rear hooves and counter-rotate the torso', 'drive the original leading limb through a planted lunge', 'spread the front hooves and close the torso guard', 'recoil through the torso before hooves catch the weight', 'fold the legs with a delayed torso settle'],
  biped: ['lower the hips and load the rear foot', 'transfer over the lead foot with the existing limb leading', 'plant wide and close the established guard', 'recoil through the torso and recover over the lead foot', 'settle through the knees and hips'],
  golem: ['drop the heavy torso into its rooted stance', 'drive one load-bearing plate into the contact line', 'close the original plates over the core', 'let the near plate recoil before the remaining mass settles', 'lower the intact mass onto the ground'],
  amorphous: ['compress the base while the crest lags', 'extend the leading edge in a short elastic snap', 'contract the mass inward around the existing core', 'ripple the silhouette across the body', 'settle into a low intact pool'],
  plant: ['load through the roots and flex one frond', 'unfurl the original leading leaf or branch from the stationary base', 'fold the fronds inward around the stem', 'bend from the hit side and return through the rooted anchor', 'let original fronds and stem droop'],
  mechanical: ['latch the original joints against their stops', 'release the leading linkage in one precise acceleration', 'close the existing plates in mechanical order', 'ratchet back across articulated stops', 'lower the supported mass with a hard final stop'],
  insectoid: ['load the rear struts and dip the front shell', 'surge on the original legs with the shell leading', 'close the shell and tuck the vulnerable limbs', 'stagger through opposite limb groups', 'fold the original limbs under the carapace'],
  radial: ['compress the silhouette around the core', 'fan only existing parts forward', 'draw all parts inward', 'send a brief ripple around the edge', 'relax the original radial parts around the lowered core'],
};

function castBlocking(id, body, slot) {
  const effects = skillEvidence.get(id).map(({ effect }) => effect.kind);
  const support = effects.every(kind => ['buff', 'shield', 'heal', 'cleanse', 'mana-restore', 'rage-transfer'].includes(kind));
  if (support) {
    if (effects.includes('heal') || effects.includes('cleanse')) {
      return 'open slowly and focus inward, then ease toward the beneficiary with a calm finish';
    }
    if (effects.includes('shield') || /bulwark|wall|barrier|aegis|bastion/.test(id)) {
      return 'use the established guard, turn the broad protective side forward and widen the support silhouette';
    }
    return body[2] + ', then ease toward the benefiting actor';
  }
  if (/lance|spear|bolt|ray|pierc/.test(id)) return 'compress to a narrow aim pose, then ' + body[1];
  if (/grasp|snare|bind|shackle|curse/.test(id)) return 'hold a tight aim, then close the gesture deliberately at the named target';
  if (/current|tide|wave|surge|storm|whirl/.test(id)) return 'load low and uncoil into one wide sweeping release, with the trailing anatomy finishing last';
  if (/ascendan|descent|fall|crash|slam/.test(id)) return 'open to maximum silhouette high, then snap downward and settle low';
  return body[0] + ', then ' + body[1] + (slot === 'Ultimate' ? ', with a pronounced recovery hold' : '');
}

function characterClips({ base, pet, formId, skills, requirementId, identityReference, description, priority, paused }) {
  const plan = bodyPlanOf(pet);
  const body = ATLAS_MOTION[plan] ?? ATLAS_MOTION[({ humanoid: 'biped', hexapod: 'insectoid' })[plan] ?? 'biped'];
  const castRows = [['Skill', skills.skill], ['Signature', skills.signature], ['Ultimate', skills.ultimate]];
  const groups = [
    ['actions', 'physical and reaction clips', [
      'Normal Attack frames 1–6: standby; ' + body[0] + '; stronger load; ' + body[1] + '; follow through; recover.',
      'Guard ' + skillCue(skills.guard) + ', frames 1–6: ready; ' + body[2] + '; closed hold; open gradually; neutral; empty.',
      'Hit frames 1–6: neutral; contact flinch; ' + body[3] + '; damp rebound; neutral; empty.',
      'Defeat frames 1–6: last stance; lose support; ' + body[4] + '; settle; hold; repeat the exact hold.'],
    ],
    ['casts', 'cast clips', castRows.map(([slot, id]) => slot + ' ' + skillCue(id) + '. Acting: ' + castBlocking(id, body, slot) +
      '. Frames 1–6: standby; start that preparation; strongest anticipation; the specified release; full follow-through; settle.')],
  ];
  for (const [suffix, name, phases] of groups) {
    const rows = phases.length;
    const timing = suffix === 'casts'
      ? 'Use a 12 fps one-shot per row with frame 4 as contact or release. Runtime applies only the committed target and event.'
      : 'Use a 12 fps one-shot per row. Normal attack contacts on frame 4. Guard holds frame 3 and defeat holds frame 6. Skip empty cells. When no dedicated idle exists, hold the first Normal Attack frame and apply a shared restrained breathing or floating loop around the unchanged pivot.';
    const layout = 'Six columns × ' + rows + ' rows in ' + (rows === 4 ? '2304×1536' : '2304×1152') +
      ' pixels. Each cell is 384×384. Read every row left to right as a separate clip. ' + phases.join(' ');
    const id = base + '-' + suffix;
    const pilot = ATLAS_PILOT.includes(id);
    addJob({
      id,
      atlasQualification: { state: pilot ? 'representative-pilot' : 'awaiting-pilot-validation', pilotAssets: ATLAS_PILOT },
      workflowNotes: ATLAS_REVIEW,
      name: pet.name + ' ' + formId + ' ' + name,
      category: 'pets',
      priority,
      status: paused ? 'paused-owner-direction' : pilot ? 'required-generation' : 'blocked-atlas-qualification',
      requirementIds: [requirementId],
      references: [identityReference],
      aspectRatio: rows === 4 ? '3:2' : '2:1',
      resolution: rows === 4 ? '2304x1536' : '2304x1152',
      background: 'straight alpha preferred; otherwise use one flat key color absent from the approved palette',
      palette: paletteOf(pet),
      art: [
        'Draw sprite animation frames for Aetheria: Soulbound Pet ID ' + pet.id + ', Form ID ' + formId + '. Catalog rank ' + pet.catalogRank + ', acquisition rarity ' + pet.summonRarity + ', presentation class ' + pet.presentationPowerClass + '. Reproduce exactly the attached approved form master. ' + description,
        'Use the fixed battle camera, three-quarter front facing right, consistent scale, upper-left light and ' + motionOf(pet) + '. Keep the contact or hover pivot at (50%, 92%) in every cell, with 8% bottom and at least 6% side padding. Keep appendages inside their own cell.',
        layout, timing, ATLAS_REVIEW,
        'Choose the actual leading limb or material edge from the approved individual master. Preserve appendage count and keep contact and recovery distinct in silhouette.',
        'Leave negative space clear. Draw the character and its existing equipment only. Render with straight alpha or choose a single key color absent from the subject. Keep the same key across all cells. No grid lines, frame labels, background, baked VFX or watermark.',
      ].join(' '),
      outputContract: layout + ' Source PNG. Export 256×256 runtime cells for roughly 180–290 displayed pixels at 720p–1080p.',
      processing: 'Retain original. Slice cells, remove the keyed background if needed, preserve edge colors and the pivot without per-frame trimming. Preview the one-shot rows independently against the idle plate. Reduced motion holds each contact or release pose with the same committed event timing.',
      acceptance: ['Exact form silhouette, scale and materials in every frame.', 'Complete ordered clip rows, stable pivot, clear contact and recovery, clean alpha at 720p.'],
      rejection: 'Missing transition poses, sliding pivot, layout drift, mixed clips, clipped anatomy, ghost key fringes or baked effects.',
    });
  }
}

// ---------------------------------------------------------------------------
// Published evolution forms (Coalwhisk, Foamcurl)
// ---------------------------------------------------------------------------

const FORM_PETS = new Set(['fire-coalwhisk', 'water-foamcurl']);
const PUBLISHED_FORM_LABELS = [
  { roman: 'I', label: 'Awakened' },
  { roman: 'II', label: 'Ascendant' },
  { roman: 'III', label: 'Mythic' },
];

async function buildPublishedForms(pet, identity) {
  if (!FORM_PETS.has(pet.id)) return;
  const forms = PUBLISHED_FORM_LABELS;
  const base = identity.id;
  const element = elementOf(pet);
  const skillsByForm = [0, 1, 2].map(index => formSkills(pet.id, index));

  const masterByForm = [identity.id];
  for (let index = 0; index < 3; index += 1) {
    const form = forms[index];
    const id = base + '-form-' + ['i', 'ii', 'iii'][index];
    const requirementId = 'REQ-FORM-' + pet.id + '-form-' + (index + 1);
    const dependsOn = [masterByForm[index]];
    const references = [
      index === 0
        ? masterRef(identity.id, pet.name + ' approved base master', 'Exact base identity; preserve face, anatomy and materials')
        : masterRef(masterByForm[index], pet.name + ' Form ' + forms[index - 1].roman + ' approved master', 'Immediate previous published form; build this form from it'),
    ];

    const art = [
      'Paint a clean 4:3 full-body studio master of ' + pet.name + ' Form ' + form.roman + ' (' + form.label + ', Lv ' + [20, 40, 60][index] + '), the published evolution of the same ' + element.name + ' ' + bodyPlanOf(pet) + ' Pet from ' + mapNameOf(pet) + ' in Aetheria: Soulbound.',
      'Canonical Pet ID ' + pet.id + ', Form ID ' + skillsByForm[index].id + '. Identity lock — attach ' + (index > 0 ? 'the approved immediately previous form master' : 'the approved base master') + ' and preserve this exact individual: ' + identity.descriptor + '. The face, anatomy, appendage count, body plan and colour anchors never change; only the published evolution layers grow.',
      'Use the form design after the owner binds and approves its visual direction.',
      'Show one full-body three-quarter front view in ' + poseOf(pet) + ' on a uniform deep charcoal backdrop (#1A1E28) with one soft grounded contact shadow and generous margin.',
      'Three-value anime-fantasy rendering, upper-left key light, canonical ' + element.name + ' palette (' + element.palette.join(', ') + '), restrained ' + (index === 2 ? '#E9C46A' : 'warm neutral') + ' trim, silhouette readable at 128 px.',
      'Negative constraints: no redesign or new body plan, no extra limbs, no human face, no held weapon, no scenery, no second view, no text, no watermark.',
    ].join(' ');

    addJob({
      id,
      name: pet.name + ' Form ' + form.roman + ' master (' + form.label + ')',
      category: 'pets',
      priority: 'P1',
      requirementIds: [requirementId],
      dependsOn,
      references,
      aspectRatio: '4:3',
      resolution: '1536x1152',
      background: 'uniform deep charcoal #1A1E28 studio backdrop',
      palette: [...paletteOf(pet), '#1A1E28'],
      art,
      outputContract: '1536x1152 PNG, sRGB 8-bit, one full-body view, uniform #1A1E28 backdrop, no text.',
      processing: 'Compare side by side with the previous form master at 100% and 128 px; confirm identity continuity and only the published growth layers; record the accepted sha256.',
      acceptance: [
        'The same individual as the approved base master, with the published form growth and nothing else redesigned.',
        'Form ' + form.roman + ' is distinguishable from the previous form at 128 px by silhouette or material, not only by colour.',
        'Face, appendage count, body plan and canonical palette remain unchanged.',
        'No extra limbs, human face, held weapon, scenery, text or watermark.',
      ],
      rejection: 'A generic accessory mannequin, a redesigned body, an unreferenced new costume, identity drift from the base master, or missing published growth layers.',
      styleLock: 'Luminous Tamer · published evolution form',
      workflowNotes: 'Candidate kit: ' + ['guard', 'skill', 'signature', 'ultimate'].map(slot => skillsByForm[index][slot]).join(', ') + '.',
    });
    masterByForm.push(id);

    const formKit = skillsByForm[index];
    requirementById.get(requirementId).notes = 'Use the exact form master crop for collection. Use the neutral pose from its physical clips as the idle hold, with a shared low-amplitude breathing/float loop. The shared form-change effect swaps to the new art only on the committed transition.';
    const formRef = masterRef(id, pet.name + ' Form ' + form.roman + ' approved master', 'Exact identity and regalia for every frame');
    characterClips({ base: id, pet, formId: formKit.id, skills: formKit, requirementId, identityReference: formRef, description: 'Use the approved form design.', priority: 'P1' });
    const baseKit = skillsOf(allKits, pet.id);
    const changedSlots = ['skill', 'signature', 'ultimate'].filter(slot => formKit[slot] !== baseKit[slot]);
    if (!changedSlots.length) continue;

    const formSkillIds = changedSlots.map(slot => formKit[slot]);
    const skillSheetId = id + '-skills';
    const iconSlots = ['Top-left', 'Top-right', 'Bottom-left', 'Bottom-right'].map((position, slot) =>
      position + ' — ' + (formSkillIds[slot] ? skillCue(formSkillIds[slot]) : 'leave this cell flat #1A1E28') + '.');
    const skillArt = [
      'Create a clean 2-by-2 form-skill icon sheet for Pet ID ' + pet.id + ', Form ID ' + formKit.id + ' in Aetheria: Soulbound, on a flat deep charcoal field (#1A1E28) with generous padding and no divider lines.',
      'Identity lock — attach the approved Form ' + form.roman + ' master and use only its published materials, regalia motif and canonical ' + element.name + ' palette (' + element.palette.join(', ') + ').',
      iconSlots.join(' '),
      'Crisp three-value anime-fantasy icon craft, upper-left lighting, silhouettes readable at 32 px. Negative constraints: no divider lines, no text, no cooldown numbers, no board jewels, no watermark.',
    ].join(' ');

    addJob({
      id: skillSheetId,
      name: pet.name + ' Form ' + form.roman + ' skill icons',
      category: 'pets',
      priority: 'P1',
      requirementIds: [
        'REQ-FORM-' + pet.id + '-form-' + (index + 1),
        ...formSkillIds.map(skillId => 'REQ-SKILL-' + skillId),
      ],
      dependsOn: [id],
      references: [masterRef(id, pet.name + ' Form ' + form.roman + ' approved master', 'Regalia and material authority for the icons')],
      aspectRatio: '1:1',
      resolution: '1024x1024',
      background: 'flat deep charcoal #1A1E28, opaque icon tiles',
      palette: [...paletteOf(pet), '#1A1E28'],
      art: skillArt,
      outputContract: '1024x1024 PNG, four 512 px opaque tiles, sRGB, no alpha required, no text.',
      processing: 'Slice into four 512 px tiles; bind the nonempty cells to the named candidate Skill IDs in reading order; inherit all unchanged art from the base kit; inspect at 64 px and 32 px.',
      acceptance: [
        'Each named form Skill is identifiable by its effect silhouette at 32 px.',
        'Unused cells are empty and the unchanged skills reuse their existing art.',
        'The form regalia materials are visible in every icon.',
        'No text, cooldown number, divider, board jewel or watermark.',
      ],
      rejection: 'A generic elemental glyph set, the base-form palette only, a fourth invented Skill, text or divider lines.',
      styleLock: 'Luminous Tamer · form skill glyphs',
    });
  }
}

function mapNameOf(pet) {
  return mapOf(pet)?.name ?? 'the Aetheria frontier';
}


// ---------------------------------------------------------------------------
// Wardens
// ---------------------------------------------------------------------------

const WARDEN_ATTACKS = {
  'cinder-terraces': {
    phase1: 'caldera forepaw slam with a short ember-vent spray',
    phase2: 'six-vent eruption beam from the chimney-horn crown into the allied line',
    warning1: 'a cracked hexagonal basalt warning ring with six vent ticks',
    warning2: 'a wider double ring with rising molten columns at each vent',
    signature: 'a low molten shockwave arc with obsidian ash shards',
    transform: 'the six chimney vents ignite in sequence as the crown widens',
  },
  'tideglass-lagoon': {
    phase1: 'tidal root sweep that drags a crescent of water across the floor',
    phase2: 'prism tide geyser column that erupts under the allied ranks',
    warning1: 'a coral-veined tide ring with drifting foam ticks',
    warning2: 'a doubled tide ring with a rising water column marker',
    signature: 'a cresting wave arc with pearl shards',
    transform: 'the coral crown opens and the tide rings reverse direction',
  },
  'stormcoil-fields': {
    phase1: 'coil lightning lash that snaps across the floor',
    phase2: 'storm crown discharge that branches into three bolts',
    warning1: 'a copper coil warning ring with charge ticks',
    warning2: 'a three-arc warning sigil with rising static motes',
    signature: 'a forked lightning spear with a thunderclap core',
    transform: 'the coil crown spins up and the field haze ignites',
  },
  'lantern-necropolis': {
    phase1: 'Lantern Strike: a hooked lantern-flame cut',
    phase2: 'Vulnerability Strike: a soul-flame brand that marks the target',
    warning1: 'a lantern-ring warning with pale wisp ticks',
    warning2: 'a broken-ring warning with rising soul flame',
    signature: 'a bell-shaped soul-flame impact with drifting paper charms',
    transform: 'the bell crown splits open and the lanterns invert to cold flame',
  },
  'ochre-labyrinth': {
    phase1: 'terra plate crush with a stepped stone shockwave',
    phase2: 'fault-line collapse across the allied side of the board',
    warning1: 'a stepped terrace warning ring with grit ticks',
    warning2: 'a cracked double ring with falling stone markers',
    signature: 'a column of stacked stone slabs with dust venting',
    transform: 'the labyrinth crest rotates and the strata glow amber',
  },
  'dawn-prism-sanctum': {
    phase1: 'dawn arch ray that sweeps a narrow prism beam',
    phase2: 'prism dawn lance that splits into three refracted rays',
    warning1: 'a prism-arch warning ring with facet ticks',
    warning2: 'a split-arch warning with three ray markers',
    signature: 'a focused dawn prism star with a white-gold core',
    transform: 'the broken dawn arch re-aligns and the halo facets open',
  },
};

async function buildWarden(pet) {
  const map = MAPS.find(entry => entry.wardenId === pet.id);
  if (!map) throw new Error('No map for Warden ' + pet.id);
  const keyArt = '01_REFERENCES/wave1-v2/boss-' + pet.name.toLowerCase() + '.png';
  const base = 'bosses/' + map.id + '-' + pet.name.toLowerCase();
  const attacks = WARDEN_ATTACKS[map.id];
  const boss = sharedRng.bosses.find(entry => entry.mapId === map.id);
  const bossRequirements = [1, 2].map(form => 'REQ-WARDEN-FORM-' + boss.id + '-' + form);
  const phaseIds = boss.formSkills?.map(skill => skill.id) ?? ['committed Phase I attack', 'committed Phase II attack'];
  const bossRules = 'Canonical Boss ID ' + boss.id + '. Phase I ' + phaseIds[0] + ' uses its committed target. Phase II ' + phaseIds[1] +
    ' uses up to ' + boss.phase.attackTargets + ' server-selected targets. Paint one reusable contact per target. Apply status marks only when the committed event applies them. The transformation changes form once and adds no attack.';

  const element = elementOf(pet);

  addReuse({
    id: base + '-key-art',
    path: keyArt,
    label: pet.name + ' retained Warden key art',
    requirementIds: ['REQ-PET-' + pet.id, bossRequirements[0]],
    status: 'reuse-review',
    sha256: pet.concept?.sha256,
    mediaType: 'image',
    notes: 'Existing Warden concept. Confirm the phase-one identity and collection crop before making derivatives.',
  });

  const phaseArt = [
    bossRules,
    'Paint ' + pet.name + '\'s Phase 2 Awakened Warden form facing left in a 4:3 studio composition on deep charcoal (#1A1E28), using the approved key art as the exact anatomical base.',
    'Preserve the exact silhouette, limb count and crown; show the transformation through the published material change: ' + attacks.transform + '.',
    'Keep the glow confined to seams and the core (under 15% of the subject), preserve negative-space gaps, and keep the silhouette crisp at 512 px. Negative constraints: no human face, no held weapon, no environment, no screen-filling storm, no text, no watermark.',
  ].join(' ');

  addJob({
    id: base + '-phase2',
    name: pet.name + ' Phase 2 awakening form',
    category: 'bosses',
    priority: 'P3',
    status: map.id === 'cinder-terraces' ? 'paused-owner-direction' : 'required-generation',
    requirementIds: [bossRequirements[1]],
    references: [await archiveRef(keyArt, pet.name + ' approved key art', 'Exact anatomical base; preserve silhouette, limbs and crown', base + '-key-art')],
    aspectRatio: '4:3',
    resolution: '1536x1152',
    background: 'uniform deep charcoal #1A1E28 studio backdrop',
    palette: [...paletteOf(pet), '#141016', '#F6E7B8', '#1A1E28'],
    art: phaseArt,
    outputContract: '1536x1152 PNG, sRGB 8-bit, one full-body view facing left, uniform #1A1E28 backdrop.',
    processing: 'Compare the silhouette and crown with the key art at 100% and 512 px; confirm the transformation is legible without extra limbs; record the accepted sha256.',
    acceptance: [
      'Same Warden identity, limb count and crown as the approved key art.',
      'The Phase 2 transformation is readable at 512 px through material and crown change, not by a colour wash.',
      'Glow stays subordinate and does not hide the silhouette.',
      'No human face, weapon, environment, text or watermark.',
    ],
    rejection: 'A new species or silhouette, extra limbs, a full-screen effect, an environment plate, text or watermark.',
    styleLock: 'Luminous Tamer · Warden Phase 2',
    workflowNotes: 'Form II identity is presented by this plate plus the combat atlas and telegraph kit.',
    statusNote: map.id === 'cinder-terraces' ? 'Pyrecrown new production is paused by the owner\'s private rank-B pilot direction; this job remains in the Full MVP catalog and is not counted as completed.' : null,
  });

  const poseRows = [
    'Phase I attack: neutral standby, anticipation, ' + attacks.phase1 + ' contact pose, follow-through, recovery, standby.',
    'Phase II attack: neutral standby, charge, ' + attacks.phase2 + ' contact pose, follow-through, recovery, standby.',
    'Transformation: Form I brace, Form I compressed silhouette, Form I peak, Form II reveal, Form II settle, Form II hold.',
    'Defeat: Form II final recoil, falter, collapse, settle, still hold, still hold.',
  ];
  for (const [suffix, rows, bindings] of [
    ['combat-sheet', poseRows.slice(0, 2), bossRequirements],
    ['transition-sheet', poseRows.slice(2), [bossRequirements[1]]],
  ]) {
    const layout = 'Exact 6×2 grid, 3072×1024 source PNG, twelve 512×512 cells. Read each row independently, left to right. ' + rows.join(' ');
    addJob({
      id: base + '-' + suffix,
      name: pet.name + ' ' + (suffix === 'combat-sheet' ? 'phase attack clips' : 'transformation and defeat clips'),
      category: 'bosses',
      priority: 'P3',
      status: map.id === 'cinder-terraces' ? 'paused-owner-direction' : 'required-generation',
      requirementIds: [...bindings, 'REQ-WARDEN-' + map.id, ...(boss.formSkills?.map(skill => 'REQ-BOSS-SKILL-' + skill.id) ?? [])],
      references: [
        await archiveRef(keyArt, pet.name + ' approved key art', 'Phase I identity and materials', base + '-key-art'),
        masterRef(base + '-phase2', pet.name + ' approved Phase II plate', 'Phase II identity and transformation'),
        await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Combat composition', 'Boss size and fixed camera only'),
      ],
      aspectRatio: '3:1',
      resolution: '3072x1024',
      background: 'straight alpha preferred or a single key color absent from both approved forms',
      palette: paletteOf(pet),
      art: [bossRules, 'Draw the exact approved Warden forms, three-quarter front facing left. Fixed scale, feet or hover pivot (50%, 92%), 8% bottom and 6% side clearance. Render character only with no sparks, projectiles, telegraphs or scenery.', layout,
        'Keep the original limbs, crown, face and materials in every frame. No motion blur, grid lines, mixed backgrounds, frame numbers or watermark. Use the first attack pose as a standby hold for its matching phase.',
      ].join(' '),
      outputContract: layout + ' Use straight alpha after keying. Use 10 fps one-shots, hold the last transformation or defeat pose, and preserve the two phase standby poses.',
      processing: 'Retain the provider file. Slice evenly, preserve the pivot and export 384 px runtime cells. Preview each row at 720p. Reduced motion selects standby, contact, reveal or defeat hold with timing driven by the committed event.',
      acceptance: ['Exact phase identities and row order.', 'Distinct contacts, stable pivot and readable final holds.'],
    });
  }
  const telegraphArt = [
    bossRules,
    'Paint an isolated 2-by-2 Boss telegraph and signature VFX sheet for ' + pet.name + ' (' + element.name + ' Warden) on a flat pure black background (#000000) for additive Unity compositing, with wide padding and no divider lines.',
    'Cells read left-to-right, top-to-bottom: (1) Phase I ground warning — ' + attacks.warning1 + '; (2) Phase II ground warning — ' + attacks.warning2 + '; (3) Phase II signature impact — ' + attacks.signature + '; (4) transformation burst — ' + attacks.transform + '.',
    'Use an airy perimeter at each committed target for warnings. Hold as long as the telegraph is active. At contact, play a 120 ms target accent then a 240 ms fade. Anchor transformation on the Boss at the committed phase event, 150 ms gather and 300 ms ring decay. Use additive black textures with no camera flash. Reduced motion uses a static outlined marker and a short opacity fade. Keep all HUD and board values readable.',
    'Crisp hand-painted anime-fantasy shapes, ' + element.name + ' palette with the rare Warden accent. Negative constraints: no Warden body, no characters, no UI text, no exclamation marks, no board jewels, no divider lines, no watermark.',
  ].join(' ');

  addJob({
    id: base + '-telegraph-vfx',
    name: pet.name + ' telegraph and Phase 2 signature VFX',
    category: 'bosses',
    priority: 'P3',
    status: map.id === 'cinder-terraces' ? 'paused-owner-direction' : 'required-generation',
    requirementIds: ['REQ-WARDEN-' + map.id],
    references: [await archiveRef(keyArt, pet.name + ' approved key art', 'Material and palette authority for the effects', base + '-key-art')],
    aspectRatio: '1:1',
    resolution: '1024x1024',
    background: 'pure black #000000 for additive blending, no alpha required',
    palette: [...paletteOf(pet), '#F6E7B8'],
    art: telegraphArt,
    outputContract: '1024x1024 PNG, four 512 px effects on black, additive blend, no alpha channel required.',
    processing: 'Slice four cells; verify black levels at 0; set additive/screen blend; expose duration, origin and target anchors; confirm reduced-motion substitution with a static warning icon.',
    acceptance: [
      'Four independent effects in the documented order.',
      'Phase I and Phase II warnings are distinguishable by shape, not only colour.',
      'Warning effects leave the 8x8 board cells and HP bars legible.',
      'No Warden body, text, board jewels or divider lines.',
    ],
    rejection: 'Baked Warden body, a single generic warning, a colour-only phase distinction, text, UI marks, divider lines or watermark.',
    styleLock: 'Luminous Tamer · Warden telegraph VFX',
  });

  // Collectible Wardens use their Pet kits, independently of Boss phase attacks.
  await buildPetDependents(pet, {
    id: base + '-key-art', identityRef: keyArt, descriptor: 'Preserve the approved ' + pet.name + ' crown, body and appendages.',
    creativeBase: 'pets/wardens/' + pet.id, paused: map.id === 'cinder-terraces',
  });

  const legacyPrevis = await loadLegacy('video/boss-' + pet.name.toLowerCase() + '-phase2-previs');
  const previsArt = legacyArt(legacyPrevis) ?? [
    'Create a ' + (map.id === 'cinder-terraces' ? '6' : '6') + '-second fixed-camera 16:9 motion previs of ' + pet.name + '\'s Phase 2 awakening for Aetheria: Soulbound, using the approved key art and Phase 2 plate as exact references.',
    'Hold one fixed combat-camera composition matching the approved master layout: Warden on the right dais, allied ground anchor clear on the left, board safe area unoccupied. Show the published transformation: ' + attacks.transform + ', then one ' + attacks.phase2 + '.',
    'No camera cut, no zoom, no UI, no text, no subtitle; the clip is a timing and silhouette study, not a playable Unity animation. Negative constraints: no third-party footage, no added character, no screen-filling effect, no watermark.',
  ].join(' ');

  addJob({
    id: 'video/boss-' + pet.name.toLowerCase() + '-phase2-previs',
    name: pet.name + ' Phase 2 awakening previs (Flow)',
    category: 'video',
    mediaType: 'video',
    priority: 'P3',
    status: map.id === 'cinder-terraces' ? 'paused-owner-direction' : 'optional-enhancement',
    requirementIds: ['REQ-WARDEN-' + map.id],
    references: [
      await archiveRef(keyArt, pet.name + ' approved key art', 'Phase I look', base + '-key-art'),
      masterRef(base + '-phase2', pet.name + ' Phase 2 plate', 'Phase II look'),
      await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat composition', 'Fixed-camera layout and safe areas'),
    ],
    dependsOn: [base + '-phase2'],
    aspectRatio: '16:9',
    resolution: '1920x1080 24fps',
    duration: '6 seconds',
    palette: paletteOf(pet),
    art: previsArt,
    outputContract: 'MP4 H.264, 1920x1080, 24 fps, 6 seconds, silent previs, no burned-in text.',
    processing: 'Trim to exactly 6 seconds; extract start, transformation and impact keyframes; keep the untouched provider master; document that this is previs, not a playable clip.',
    acceptance: [
      'Fixed camera matching the approved composition for the whole clip.',
      'One documented transformation and one Phase II attack.',
      'No cut, text, subtitle, third-party footage or added character.',
      'Warden silhouette remains readable at 720p.',
    ],
    rejection: 'Camera cuts, free camera, UI, subtitles, a different arena composition, extra characters or watermark.',
    styleLock: 'Flow · fixed-camera combat previs',
  });
}

async function buildIcarus() {
  const identityRef = '01_REFERENCES/wave1-extra/icarus-s-limited.png';
  addReuse({
    id: 'pets/limited-s/icarus',
    path: identityRef,
    label: 'Icarus approved native identity master',
    requirementIds: ['REQ-PET-' + icarus.id],
    mediaType: 'image',
    notes: 'Owner-approved native Icarus master; H1–H4 gates remain and no new identity generation is authorized.',
  });
  addReuse({
    id: 'pets/limited-s/icarus-animation',
    path: 'apps/unity-client/Assets/Aetheria/ArtStudies/Icarus/Modular/Icarus.prefab',
    sha256: 'c071508494d6f4b2bbc1da374d43bd3aa78d79aa50624dbed3094257a53a338c',
    status: 'historical-reference',
    label: 'Icarus native animation and presentation set',
    requirementIds: ['REQ-PET-' + icarus.id],
    mediaType: 'animation',
    presentationRole: 'historical-native-reference',
    notes: 'Historical native rig and animation reference only. The native prefab is excluded from 2.5D approval and cannot serve as admitted 2.5D artwork.',
  });

  const icarusKit = allKits.get(icarus.id);
  const icarusReferences = [
    await archiveRef(identityRef, 'Icarus retained identity card', 'Identity, face and costume authority', 'pets/limited-s/icarus'),
    await archiveRef('artifacts/character-production/icarus/references/owner-review-v3/detail_crops/04_wings_open_folded.png', 'Native wing reference', 'Feather count, proportion and hinge placement'),
    await archiveRef('artifacts/character-production/icarus/references/phoenix-bow-native.png', 'Native Phoenix Bow reference', 'Bow silhouette and material placement'),
  ];
  const skillArt = 'Create a single 2-by-2 illustrated skill icon sheet for Icarus, the Limited S Fire flagship of Aetheria: Soulbound, on a flat deep charcoal field (#1A1E28) with four equal padded quadrants and no divider lines. Identity lock — attach the approved native Icarus master, wing and Phoenix Bow references and use only their approved materials, feather motifs and Fire palette (#4A1410, #D8332A, #FF7A3D, #FFD25E, #E9C46A). Top-left Guard: a compact wing-and-bow brace. Top-right Ember Lance (' + icarusKit.skill + '): a narrow phoenix-feather fire lance. Bottom-left Ember Solar Flare (' + icarusKit.signature + '): a solar wing arc with a directed impact on the opponent. Bottom-right Ember Phoenix Ascendant (' + icarusKit.ultimate + '): a resolving phoenix burst. Crisp three-value anime-fantasy icon craft, silhouettes readable at 32 px. Negative constraints: no text, no numbers, no divider lines, no board jewels, no redesign of Icarus, no watermark.';
  addJob({
    id: 'pets/limited-s/icarus-skills',
    name: 'Icarus skill icon sheet (4 published Skills)',
    category: 'pets',
    priority: 'P1',
    status: 'blocked-owner-decision',
    requirementIds: ['REQ-SKILL-' + icarusKit.guard, 'REQ-SKILL-' + icarusKit.skill, 'REQ-SKILL-' + icarusKit.signature, 'REQ-SKILL-' + icarusKit.ultimate],
    references: icarusReferences,
    aspectRatio: '1:1',
    resolution: '1024x1024',
    background: 'flat deep charcoal #1A1E28, opaque icon tiles',
    palette: [...ELEMENT.fire.palette, '#E9C46A', '#1A1E28'],
    art: 'Canon Pet ID ' + icarus.id + ', Base form. ' + skillArt + ' ' + skillBindingLine(icarusKit),
    outputContract: '1024x1024 PNG, four 512 px opaque tiles, sRGB, no text.',
    processing: 'Slice four tiles in the fixed order; bind Guard, Ember Lance, Ember Solar Flare and Ember Phoenix Ascendant; inspect at 64 px and 32 px.',
    acceptance: ['The four published Icarus Skills are each identifiable by silhouette at 32 px.', 'The approved Icarus materials and Fire palette are used.', 'No text, numbers, divider lines, board jewels or watermark.'],
    rejection: 'A generic fire glyph set, a different character, text or divider lines.',
    styleLock: 'Luminous Tamer · Limited S skill glyphs',
    workflowNotes: 'Owner H1–H4 gates apply; not counted as completed production while blocked.',
    ownerDecision: 'Approve the Icarus reference set before producing these icons.',
  });

  const cardArt = [
    'Canonical Pet ID ' + icarus.id + ', Base form, Ultimate ' + skillCue(icarusKit.ultimate) + '.',
    'Illustrate a single 16:9 Signature Ultimate cut-in card for Icarus, the Limited S Fire flagship of Aetheria: Soulbound, using the approved native Icarus character, wing and Phoenix Bow references as the exact identity authority.',
    'Identity lock — preserve the approved face, costume layers, wing proportion, feather materials and Phoenix Bow design exactly. Do not redesign, slim, reshape or restyle any part of the character.',
    'Composition: Icarus seen from a low three-quarter hero angle, wings opened behind the shoulders, Phoenix Bow drawn or raised, a controlled white-gold and ember fire halo behind the silhouette. Keep the left third and the lower band quiet for the localised ability title, Pet name and rank badge.',
    'Three-value anime-fantasy key art with the canonical Fire palette (#4A1410, #D8332A, #FF7A3D, #FFD25E) plus restrained S-class #E9C46A gold. The cut-in is an illustrated card, not a full cinematic and not a 3D render.',
    'Negative constraints: no character redesign, no new outfit, no extra limbs, no Western realistic face, no text or logo in the art, no UI frame, no watermark.',
  ].join(' ');

  addJob({
    id: 'pets/limited-s/icarus-signature-card',
    presentationRole: 'runtime-cut-in-art-candidate',
    name: 'Icarus Signature Ultimate cut-in card',
    category: 'pets',
    priority: 'P1',
    status: 'blocked-owner-decision',
    requirementIds: ['REQ-PET-' + icarus.id],
    references: [
      ...icarusReferences,
    ],
    aspectRatio: '16:9',
    resolution: '1920x1080',
    background: 'transparent-cut-in-safe dark ember field behind the character',
    palette: [...ELEMENT.fire.palette, '#E9C46A'],
    art: cardArt,
    outputContract: '1920x1080 PNG, sRGB, card-safe left third and lower band, no baked text or UI frame.',
    processing: 'Overlay the runtime CombatCutIn frame and localised title at 720p and 1080p; confirm the face and bow are unobstructed; record the accepted sha256.',
    acceptance: [
      'The approved Icarus identity is preserved exactly, including wings, costume and Phoenix Bow.',
      'The left third and lower band stay clear for the localised title, name and rank badge.',
      'The card reads as one illustrated moment, not a collage or 3D screenshot.',
      'No text, UI frame, logo or watermark.',
    ],
    rejection: 'A redesigned Icarus, changed anatomy or costume, extra limbs, baked text or frame, a generic fire mage, or watermark.',
    styleLock: 'Luminous Tamer · Limited S Signature Ultimate card',
    workflowNotes: 'Requires owner approval under the existing H1–H4 character gates before it is used in the packaged build.',
    ownerDecision: 'Confirm the approved Icarus reference set and the Signature Ultimate card art under H1–H4.',
    statusNote: 'Icarus stays in the roster. The owner must choose and qualify the 2.5D production route under H1–H4. The native prefab remains a historical reference and provides no art admission.',
  });

  const previsArt = 'Create an 8-second 16:9 fixed-camera Ultimate previs for Icarus in Aetheria: Soulbound, using the approved native Icarus master, wing and Phoenix Bow references as exact identity authority. Show one continuous shot: Icarus draws the bow as a white-gold ember halo gathers behind the wings, releases a single phoenix-shaped fire lance across the board safe area, and holds the follow-through. Keep the approved combat composition: no cut, no zoom, no UI, no text, no extra character, and no redesign of Icarus. Negative constraints: no third-party footage, no photoreal face, no costume change, no screen-filling fire that hides the wings, no watermark.';
  addJob({
    id: 'video/icarus-ultimate-previs',
    presentationRole: 'motion-previs-only',
    name: 'Icarus Ultimate previs (Flow)',
    category: 'video',
    mediaType: 'video',
    priority: 'P1',
    status: 'blocked-owner-decision',
    requirementIds: ['REQ-PET-' + icarus.id],
    references: [
      ...icarusReferences,
      await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat composition', 'Fixed camera and safe areas'),
    ],
    aspectRatio: '16:9',
    resolution: '1920x1080 24fps',
    duration: '8 seconds',
    palette: [...ELEMENT.fire.palette, '#E9C46A'],
    art: previsArt,
    outputContract: 'MP4 H.264, 1920x1080, 24 fps, 8 seconds, silent previs, no burned-in text.',
    processing: 'Trim to 8 seconds; extract charge, release and impact keyframes; keep the provider master; document that previs does not establish a playable animation.',
    acceptance: [
      'One continuous fixed-camera shot with the approved composition.',
      'The approved Icarus design is preserved in every frame.',
      'The phoenix lance crosses the board safe area without hiding the wings or face.',
      'No text, UI, extra character or third-party footage.',
    ],
    rejection: 'Identity drift, camera cuts, extra characters, UI, text, or a redesigned costume.',
    styleLock: 'Flow · fixed-camera Ultimate previs',
    workflowNotes: 'Timing reference for later authored production. A playable intro requires a qualified 2.5D route, authored pose/FX timing, skip, reduced motion and fallback acceptance. Owner H1–H4 apply.',
    ownerDecision: 'Choose the authored sprite or separately qualified pre-rendered 2.5D route. Approve permitted references and previs before any dependent authored Unity intro under H1–H4.',
  });
}


// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------

const MAP_COMPOSITION = 'Use top-left origin on the 1920×1080 composition. Ally ground anchor x18% y91%, opponent ground anchor x86% y90%. Keep the board opening x32–68% y14–73% calm and matte. Keep mirrored top bars clear at x0–36% and x63–100%, y0–18%, plus status rows below to y23%. Preserve the vertical allied portrait rail at x0.5–9% y23–63% and the four card wells at x26–74% y73–98%. Keep landmarks and glare away from the rails, ground anchors and character silhouette.';

const MAP_PLAY_LIGHTING = 'Light both actor landings as the focal areas with a clear key and colored fill. Keep the playable floor and center visibly lit. Use broad, quiet midtone shapes behind the board and dark values selectively in recesses. Preserve distinct value separation around the silhouettes, brighter elemental accents at the edges, and coherent shadows at both foot anchors.';

const CINDER_BATTLE_ART = 'Paint an original 16:9 fixed-camera 2.5D volcanic caldera arena in luminous anime-fantasy style for Aetheria: Soulbound. Use the project overview for approximate landing proportions only, the battle concept for warm directional lighting only, and the combat master for screen-space placement only. Build the left side from broad heat-scarred basalt treads with an apricot-lit landing. Give the opposed six-horn caldera dais at right dark kiln masonry and a clean top plane with warm side light. Between them put a wide, quiet mid-value ash-stone floor. Use a pale smoky apricot sky, warm gold key light, cool slate fill and selective burgundy shadows. Localize saturated orange to embers and firing kilns. The landmarks are basalt terraces, that opposing kiln arch and the distant rocky caldera. Negative constraints: no cherry blossoms or pink foliage, marble palace, white towers, floating islands, pagodas, shrines, characters, baked effects, board, HUD, text or watermark.';

const MAP_ART = {
  'cinder-terraces': {
    backdrop: 'basalt terrace landing and a six-horn caldera dais under a smoky apricot sky',
    selection: 'a wide view of the terraced kiln steps winding toward the smoking caldera gate',
    ambient: 'rising ember motes, thin heat shimmer ribbons, two slow ember sparks and a faint kiln ash drift',
  },
  'tideglass-lagoon': {
    backdrop: 'a glassy tidal lagoon shelf and a coral arch dais under layered teal mist',
    selection: 'a moonlit lagoon causeway with glassy tide shelves and a distant coral arch',
    ambient: 'drifting pearl bubbles, soft tide shimmer, two slow fish-shadow silhouettes and a sea-mist band',
  },
  'stormcoil-fields': {
    backdrop: 'a copper-grass plateau and a coil-spire dais under a low charged storm bank',
    selection: 'a wind-bent copper grassland with a distant coil spire and a dark storm horizon',
    ambient: 'distant sheet-lightning flicker, drifting static motes, bent grass gusts and two slow spark arcs',
  },
  'lantern-necropolis': {
    backdrop: 'a lantern-lit burial colonnade and a bell-shrine dais under violet fog',
    selection: 'a lantern processional avenue disappearing into a bell-shrine necropolis',
    ambient: 'slow lantern wisps, drifting paper charms, a faint soul-flame band and two distant bell echoes',
  },
  'ochre-labyrinth': {
    backdrop: 'a terraced ochre stone maze and a fallen-king dais under dusty amber light',
    selection: 'a stepped ochre labyrinth seen from above with a broken royal gate',
    ambient: 'fine dust motes, sparse falling grit, a low heat-haze band and two slow sand wisps',
  },
  'dawn-prism-sanctum': {
    backdrop: 'a pale prism-stone sanctuary and a broken dawn arch dais under soft morning rays',
    selection: 'a prism-arched dawn sanctuary with a long reflecting floor and a distant broken halo',
    ambient: 'slow prism dust, a soft dawn ray band, two drifting feather-light motes and a gentle gold shimmer',
  },
};

async function buildMaps() {
  for (const map of MAPS) {
    const element = ELEMENT[map.element];
    const base = 'maps/' + map.id;
    const requirementId = 'REQ-MAP-' + map.id;
    const priority = map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? 'P1' : 'P2';
    const mapRef = await archiveRef('01_REFERENCES/map-current/' + map.id + '.png', map.name + ' approved map overview', 'Location identity, material language and palette');
    const masterRefEntry = await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat master', 'Binding screen-space composition');
    const conceptRef = map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon'
      ? await archiveRef('01_REFERENCES/map-concepts/' + map.id + '-battle-concept.webp', map.name + ' battle concept', 'Supporting battle layout and lighting study')
      : null;
    const candidate = map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? null :
      await archiveRef('07_MAPS/map-' + map.id + '-battle/r01-original.png', map.name + ' existing generation', 'Review this candidate first. Preserve the place identity; align to the combat master and resolve board contrast and extraction / rights before reuse.');
    const refs = [mapRef, ...(conceptRef ? [conceptRef] : []), ...(candidate ? [candidate] : []), masterRefEntry];

    for (const kind of ['battle-backdrop', 'foreground-and-ambient']) {
      const id = base + '-' + kind;
      const record = await loadLegacy(id);
      const cinderBattle = map.id === 'cinder-terraces' && kind === 'battle-backdrop';
      let art = cinderBattle ? CINDER_BATTLE_ART : legacyArt(record);
      if (!art) {
        if (kind === 'battle-backdrop') {
          art = 'Paint an original 16:9 fixed side-on 2.5D battle background for ' + map.name + ' in Aetheria: Soulbound: ' + MAP_ART[map.id].backdrop + '. Build one naturally composed arena with an allied stone landing on the lower left, a calm low-contrast board backing across the middle, and a Boss dais with a readable crown arch on the lower right. ' + MAP_COMPOSITION + ' Use the canonical ' + element.name + ' palette (' + element.palette.join(', ') + ') with upper-left key light and crisp anime-fantasy painting. Negative constraints: no characters, no Pets, no Boss, no Match-3 board, no UI, no text, no watermark.';
        } else if (kind === 'selection-key-art') {
          art = 'Paint an original 16:9 location key art for ' + map.name + ' in Aetheria: Soulbound: ' + MAP_ART[map.id].selection + '. Compose a calm establishing vista that reads at 320x180 thumbnail size, with a clear focal landmark at the upper third and a quiet lower third for the runtime stage name and encounter cards. Canonical ' + element.name + ' palette (' + element.palette.join(', ') + '), upper-left key light, three-value anime-fantasy painting. Negative constraints: no characters, no UI, no text, no numbers, no watermark.';
        } else {
          art = 'Create an isolated 16:9 transparent-ready ambient and foreground sprite sheet for ' + map.name + ' in Aetheria: Soulbound: ' + MAP_ART[map.id].ambient + '. Keep every effect fully separated with wide padding on a pure black #000000 field for alpha/additive extraction. Effects are small and non-blocking: nothing may cover the board safe area or the HUD zones. Canonical ' + element.name + ' palette (' + element.palette.join(', ') + '). Negative constraints: no characters, no architecture, no UI, no text, no watermark.';
        }
      }
      if (kind === 'battle-backdrop') {
        art = art.replace(/Composition binding \(normalized 1920x1080\):.*?(?=Negative constraints:)/s, '').trim();
        art += '\n\nCATALOG DIRECTION. ' + MAP_COMPOSITION + ' ' + MAP_PLAY_LIGHTING;
      }
      addJob({
        id,
        name: map.name + ' ' + (kind === 'battle-backdrop' ? 'battle backdrop' : kind === 'selection-key-art' ? 'selection key art' : 'ambient and foreground kit'),
        category: 'maps',
        priority,
        status: kind === 'foreground-and-ambient' ? 'optional-enhancement' : 'required-generation',
        ...(kind === 'battle-backdrop' ? { provider: 'Meshy Image' } : {}),
        requirementIds: kind === 'battle-backdrop' ? [requirementId, 'REQ-MAP-SELECTION-' + map.id] : [requirementId],
        references: refs,
        aspectRatio: '16:9',
        resolution: '1920x1080',
        background: kind === 'foreground-and-ambient' ? 'pure black #000000 for additive/alpha extraction' : 'complete painted background, no transparency',
        palette: [...element.palette, '#1A1E28'],
        art,
        outputContract: kind === 'battle-backdrop'
          ? '1920x1080 PNG, sRGB, complete painted background with no characters or UI, board safe area detail-free.'
          : kind === 'selection-key-art'
            ? '1920x1080 PNG, sRGB, complete vista with a quiet lower third for runtime labels.'
            : '1920x1080 PNG, four separated effects on pure black, additive blend, no alpha required.',
        processing: kind === 'battle-backdrop'
          ? 'Overlay the approved composition guide; inspect both foot anchors, board and HUD at 1920x1080 and in a live 1280x720 encounter. Control competing detail locally behind the board. Verify midtones, silhouette separation and map identity. Record sha256.'
          : 'Inspect at full size and thumbnail; slice the ambient effects into separate textures; verify black levels at 0 for additive; record sha256.',
        acceptance: kind === 'battle-backdrop'
          ? ['Allied landing, board backing and Boss dais are all present in one natural composition.', 'Both actor landing areas are visibly lit and stand apart from the floor.', 'Board safe area is muted, lit, and free of faces, props and lettering.', 'HUD and skill-card zones remain calm and uncluttered.', 'Matches the approved master-combat composition and the map identity.', 'No characters, UI, text or watermark.']
          : kind === 'selection-key-art'
            ? ['The location reads as the correct map at thumbnail size.', 'The lower third is quiet enough for runtime stage labels.', 'No characters, UI, text or watermark.']
            : ['Four separated ambient effects with padding.', 'Nothing overlaps the board safe area or HUD zones.', 'Effects are subtle and loopable.', 'No characters, architecture, UI, text or watermark.'],
        rejection: 'A different arena layout, a detailed or high-contrast board area, characters, UI, text, watermark, or ambient effects that cover HUD/board zones.',
        styleLock: 'Luminous Tamer · ' + map.name + ' environment',
        workflowNotes: 'This plate is the same composition for solo and four-seat combat. The board is a runtime jewel grid, never painted into the plate.',
      });
    }
  }
}


// ---------------------------------------------------------------------------
// UI and brand
// ---------------------------------------------------------------------------

const UI_PALETTE = ['#131822', '#1F2735', '#38BDF8', '#E9C46A', '#FFF0BE', '#40C9E8', '#B9A6F2', '#4FC79A'];
const SCREEN_COMPOSITION = 'Fixed 16:9 composition at 1920x1080 with a 12 px safe margin; all primary controls sit inside the middle 84% and every interactive well is at least 44x44 px at 720p. Do not bake runtime text, numbers, names, currency values, countdowns or localisation.';
const COMPONENT_COMPOSITION = 'Isolated component kit on a uniform deep midnight-slate #131822 field with generous separation, clean alpha-friendly edges and no baked runtime text. Every component must 9-slice cleanly and stay legible at 720p.';

const UI_SCREENS = [
  {
    id: 'ui/coop-boss-lobby',
    name: 'Cooperative Boss lobby',
    requirement: 'REQ-UI-COOP-LOBBY',
    priority: 'P1',
    rewrite: 'Paint a production-ready static 16:9 Cooperative Boss lobby for Aetheria: Soulbound. Left two-thirds: a wide room panel with four equal vertical participant bays, each with an empty portrait well, a name plate well, a mini HP well, a ready badge socket and an explicit empty-seat state; the host bay carries a small gold crown socket. Right third: a composed Boss preview dais with an empty Warden artwork well, a three-bar resource well and a numeric countdown well. Top: a thin mirrored header with a room-code well and a quiet back control. Bottom: two primary plates, ready and leave, with disabled, active and reconnecting states shown as separate small component callouts. Midnight slate #131822/#1F2735, cyan #38BDF8, gold #E9C46A, pearl #FFF0BE. ' + SCREEN_COMPOSITION + ' Negative constraints: no characters, no baked labels, no rates, no prices, no End Turn, no x1/x2, no watermark.',
  },
  {
    id: 'ui/evolution-screen',
    name: 'Evolution screen',
    requirement: 'REQ-UI-EVOLUTION',
    priority: 'P2',
    new: true,
    art: 'Paint a production-ready static 16:9 Pet Evolution screen for Aetheria: Soulbound. Centre-left: a low pedestal holding an empty current-form character well; centre-right: an elevated pedestal holding an empty evolved-form character well, joined by a carved gold chevron. Between them: two empty stat-difference plates (before and after) with clean numeric wells, and a three-pip form ladder for Lv 20 / Lv 40 / Lv 60 with the current pip highlighted in cyan and locked pips in slate. Bottom: an earned EXP and next unlock strip with a view-details action. A committed level milestone reveals the new form without a purchase or separate evolution action. Ceremonial stone and gold, midnight slate #131822/#1F2735, pearl #FFF0BE, cyan #40C9E8. ' + SCREEN_COMPOSITION + ' Negative constraints: no characters, no baked numbers or labels, no prices, no unapproved currencies, no watermark.',
  },
  {
    id: 'ui/summoning-screen',
    name: 'Summoning chamber screen',
    requirement: 'REQ-UI-SUMMONING',
    priority: 'P2',
    new: true,
    art: 'Paint a production-ready static 16:9 Prismatic Summoning screen for Aetheria: Soulbound, limited to the owner-approved recruitment feature. Centre: a tall prismatic sanctuary arch framed in midnight-blue bevels with pearl trim and a wide empty banner-art well that can hold a single featured Pet or the neutral prism sigil. Below the well: a committed recruitment result plate with an empty provenance or encounter label and one continue button. Left edge: map eligibility and ownership status. Right edge: one already-owned state with a quiet disabled prompt. Use the same collection card shell and common buttons. Reserve a generic banner art well for any separately authorized offer. Soft cyan-gold prism light #40C9E8 and #E9C46A over #131822. ' + SCREEN_COMPOSITION + ' Negative constraints: no characters, no rates, no percentages, no prices, no currency numbers, no text, no watermark.',
  },
  {
    id: 'ui/skill-training-screen',
    name: 'Skill training screen',
    requirement: 'REQ-UI-SKILL-TRAINING',
    priority: 'P2',
    rewrite: 'Paint a production-ready static 16:9 Skill Training screen for Aetheria: Soulbound. Left: an empty Pet portrait well with a small form label well and element seal socket. Centre: a horizontal rail of four illustrated skill-card wells in the canonical Guard / Skill / Signature / Ultimate order, each with a level-pip row, a current-level and next-level numeric well, and an empty focus ring for the selected card. Right: a training summary panel with an empty cost tray, a material socket, an insufficient-materials or maximum-level message well, and one confirm plate plus one cancel plate. Bottom: a quiet progression bar with milestone pips. Midnight slate #131822/#1F2735, cyan #38BDF8, gold #E9C46A. ' + SCREEN_COMPOSITION + ' Negative constraints: no characters, no baked skill icons, no numbers, no text, no rates, no watermark.',
  },
  {
    id: 'ui/settings-screen',
    name: 'Settings screen',
    requirement: 'REQ-UI-SETTINGS',
    priority: 'P2',
    rewrite: 'Paint a production-ready static 16:9 Settings screen for Aetheria: Soulbound. Centre: one calm slab with five grouped rows, each with an empty label well and a horizontal slider track with a pearl knob: Music, Ambient, SFX, Voice and UI. Below: an accessibility group with three toggle plates (reduced motion, reduced flash, larger text) and a language row with an empty selector well. Right: a quiet credits and version well. Left: a thin vertical section rail with four icon sockets. Midnight slate #131822/#1F2735, cyan #38BDF8, pearl #FFF0BE, muted gold #E9C46A. ' + SCREEN_COMPOSITION + ' Negative constraints: no baked text, no numbers, no logos, no watermark.',
  },
  {
    id: 'ui/reward-victory-flow',
    name: 'Reward flow panels',
    requirement: 'REQ-UI-REWARD',
    priority: 'P1',
    rewrite: 'Paint a production-ready 16:9 modular reward-flow panel kit for Aetheria: Soulbound on a uniform deep midnight-slate #131822 field, with each panel fully separated for extraction. Panel 1 — Loot tray: a broad beveled tray with four empty square reward sockets, a rarity ribbon socket per socket and a quiet summary shelf. Panel 2 — Progression strip: a Pet EXP bar with level pips, a currency well and a materials well, all empty. Panel 3 — Continue bar: one primary continue plate, one secondary return plate and a small reconnect-state plate. Include a compact error and empty variant for a claimed or expired reward. Warm gold corners #ECC987, cyan inner rims #38BDF8, pearl #FFF0BE. No text, numbers, items or characters. Negative constraints: no text, no numbers, no logos, no watermark.',
  },
  {
    id: 'ui/error-empty-reconnect-states',
    name: 'Error, empty, loading and reconnect states',
    requirement: 'REQ-UI-STATES',
    priority: 'P1',
    rewrite: 'Create a production-ready 2-by-2 modular state-panel sheet for Aetheria: Soulbound on a uniform deep midnight-slate #131822 field with generous padding and no divider lines. Top-left — Offline: a compact panel with a crossed signal glyph, an empty message well and one retry plate. Top-right — Empty: a quiet panel with a small empty pedestal illustration, an empty title well and one primary action plate. Bottom-left — Loading: a centered prism spinner ring with a progress track and an empty tip well. Bottom-right — Reconnect: a torn-link glyph with a numeric countdown well, a retry plate and a secondary leave plate. Every panel is alpha-friendly, 9-slice safe and readable at 720p. Cyan #38BDF8, pearl #FFF0BE, muted gold #E9C46A. Negative constraints: no text, no numbers, no characters, no logos, no watermark.',
  },
  {
    id: 'ui/combat-top-hud',
    name: 'Combat top HUD kit',
    requirement: 'REQ-UI-COMBAT-HUD',
    priority: 'P1',
    new: true,
    art: 'Create a production-ready isolated combat top-HUD component kit for Aetheria: Soulbound, derived from the owner-approved top-HUD sheet, on a uniform deep midnight-slate #131822 field with generous separation. Include: (1) a left ally octagonal portrait frame with a small rank socket; (2) three compact mirrored resource rows — HP green, Mana blue, Rage amber — and one runtime numeric value well per bar; (3) a right Boss portrait frame mirrored; (4) a separate one-row element/status strip with six small circular sockets; (5) a small numeric countdown plate with two digit wells. Keep the angled bevel language, cyan edge light #38BDF8 and gold rank sockets #E9C46A. For each of HP, Mana and Rage, deliver four separately extractable components at exactly the same local bounds and anchor: (1) transparent frame overlay, (2) empty track, (3) uninterrupted full-width fill strip, and (4) monochrome alpha clipping mask matching the track opening. Place them in four labeled-by-position columns, with HP, Mana and Rage as rows. Fix bevel end caps and preserve identical openings. Runtime clips the full-width fill to the current fraction and mirrors the reveal direction on the other side. Use the same geometry on both sides, with localized runtime numeric overlays. Include no prefilled or partially filled examples, percentage divisions, values, or baked labels. ' + COMPONENT_COMPOSITION + ' Negative constraints: no characters, no text, no resource names, no End Turn, no x1/x2, no watermark.',
  },
  {
    id: 'ui/combat-multiplayer-kit',
    name: 'Combat multiplayer portrait rail kit',
    requirement: 'REQ-UI-MULTIPLAYER-HUD',
    priority: 'P1',
    new: true,
    art: 'Create a production-ready isolated multiplayer portrait-rail kit for Aetheria: Soulbound on a uniform deep midnight-slate #131822 field. Four vertical participant bays stacked with generous gaps. Each bay contains an empty square portrait well, a thin mini HP slot, a tiny status-dot row and a seat-number socket. Show five states as separate clearly spaced components: default, active-turn (cyan rim glow), ready (gold badge), defeated (desaturated grayscale), and empty seat (dashed slate socket with a small plus glyph). Keep the 9-slice frame language consistent with the top HUD. Deliver four distinct mini HP components in this order: transparent frame overlay, empty track, continuous full-width fill strip, monochrome alpha clipping mask. Align local bounds, anchors and mask openings across all four. Runtime uses the same mini HP geometry for every seat, clips the fill to the current fraction and overlays the seat state separately. Include no partial fills, percentages or values baked into the strip. ' + COMPONENT_COMPOSITION + ' Negative constraints: no characters, no text, no names, no numbers, no watermark.',
  },
  {
    id: 'ui/combat-status-icons',
    name: 'Combat status icon kit (8 statuses)',
    requirement: 'REQ-UI-STATUS-ICONS',
    priority: 'P1',
    new: true,
    art: 'Create a production-ready 4-by-2 combat status icon sheet for Aetheria: Soulbound on a uniform deep midnight-slate #131822 field, eight equal padded cells, no divider lines. Each icon is a bold silhouette readable at 24 px with a small empty turn-count badge socket at the lower right: (1) attack up, (2) defense up, (3) vulnerability, (4) armor break, (5) curse, (6) damage over time, (7) chill, (8) shield. Use a consistent circular pearl-and-slate frame, cyan #38BDF8 for buffs, vermilion #D8332A for debuffs, jade #4FC79A for restorative, with a dark inner disc so the glyph reads on any card. Negative constraints: no text, no numbers, no tooltips, no characters, no watermark.',
  },
  {
    id: 'ui/combat-skill-cards',
    name: 'Combat skill card kit',
    requirement: 'REQ-UI-SKILL-CARDS',
    priority: 'P1',
    new: true,
    art: 'Create a production-ready isolated illustrated skill-card kit for Aetheria: Soulbound on a uniform deep midnight-slate #131822 field. Four 1:1 card frames in a row: Guard (slate-and-cyan shield crest frame), Skill (blue-steel frame), Signature (violet-gold frame) and Ultimate (gold-and-pearl frame with a small crown socket). Each card has a large empty illustration well, a name plate well, a cost socket and a cooldown pip row. Show default, hover (lifted rim), pressed, disabled (desaturated) and ready-to-cast (active gold glow) as separate compact state callouts. Keep the illustrated-card silhouette from the approved master, with crisp bevels and a readable 320 px thumbnail. ' + COMPONENT_COMPOSITION + ' Negative constraints: no characters, no text, no numbers, no End Turn, no x1/x2, no watermark.',
  },
];

const UI_LEGACY_SCREENS = [
  { id: 'ui/main-lobby', name: 'Main Lobby screen', requirement: 'REQ-UI-MAIN-LOBBY', priority: 'P1' },
  { id: 'ui/adventure-world-map', name: 'Adventure world map', requirement: 'REQ-UI-ADVENTURE', priority: 'P1' },
  { id: 'ui/adventure-encounter-and-stage-cards', name: 'Encounter selection and stage cards', requirement: 'REQ-UI-ENCOUNTER', priority: 'P1' },
  { id: 'ui/collection-and-pet-detail-shell', name: 'Pet collection and detail shell', requirement: 'REQ-UI-COLLECTION', priority: 'P1',
    rewrite: 'Design one static 1920×1080 Collection shell for Aetheria: Soulbound. Top row: back, Collection title well, search, filter by element and ownership, and sort control with visible focus positions. Left 58%: scrollable four-column roster grid, visible selected and keyboard-focused states, empty and locked placeholders, and enough room for localization. Right 42%: persistent detail pane with empty portrait, name, class and element regions; level and current form; runtime stats; a skill summary, evolution and equipment tabs, and enabled or disabled equip/select action. Show one selected Pet using the detail pane and leave reusable portrait and rarity-frame wells unpainted. The runtime keeps selection and scroll position on return, uses the same grid with a wide detail overlay when space is constrained, and shows a clear empty-filter reset action. Reuse common panels, tabs, buttons, tooltips and existing rarity frames. Deliver only the complete shell and its empty layout wells. Use the Midnight Prism palette with quiet backgrounds, 720p legibility and visible 44 px target areas. No duplicate component kit, Pet art, baked text, prices, number values or watermark.' },
  { id: 'ui/inventory-and-equipment-shell', name: 'Inventory and artifact equipment shell', requirement: 'REQ-UI-INVENTORY', priority: 'P1' },
  { id: 'ui/combat-board-frame', name: '8x8 combat board frame', requirement: 'REQ-UI-BOARD', priority: 'P1' },
  { id: 'ui/hud-profile-and-currency-rails', name: 'Profile and currency rails', requirement: 'REQ-UI-PROFILE', priority: 'P1' },
  { id: 'ui/navigation-icon-kit', name: 'Lobby navigation icon kit', requirement: 'REQ-UI-NAV', priority: 'P2' },
  { id: 'ui/pet-rarity-card-frames', name: 'Rarity card frames (B / A / S / Limited S)', requirement: 'REQ-UI-RARITY', priority: 'P1' },
  { id: 'ui/common-panels-tabs-popups', name: 'Common panels, tabs, popups and controls', requirement: 'REQ-UI-COMMON', priority: 'P2' },
  { id: 'ui/combat-reward-and-typography', name: 'Combat reward tray and number typography', requirement: 'REQ-UI-TYPOGRAPHY', priority: 'P1' },
  { id: 'ui/combat-victory-screen', name: 'Combat victory screen', requirement: 'REQ-UI-VICTORY', priority: 'P1' },
  { id: 'ui/combat-defeat-screen', name: 'Combat defeat screen', requirement: 'REQ-UI-DEFEAT', priority: 'P1' },
];

async function buildUi() {
  for (const spec of [...UI_SCREENS, ...UI_LEGACY_SCREENS]) {
    const record = await loadLegacy(spec.id);
    const art = spec.rewrite ?? spec.art ?? legacyArt(record);
    if (!art) throw new Error('Missing UI art for ' + spec.id);
    const references = [
      await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat master', 'Binding combat composition. For menu screens use trim, palette and visual hierarchy only.', 'reference/combat-composition'),
    ];
    if (['ui/combat-top-hud', 'ui/combat-board-frame'].includes(spec.id)) references.push(await archiveRef('01_REFERENCES/owner-saber/combat_top_hud.png', 'Owner-approved top HUD kit', 'Bar geometry, bevels and rank socket language', 'reference/combat-top-hud'));
    if (spec.id === 'ui/combat-multiplayer-kit') references.push(await archiveRef('01_REFERENCES/owner-saber/combat_multiplayer_kit.png', 'Owner-approved multiplayer kit', 'Portrait rail geometry and state language', 'reference/combat-multiplayer'));
    if (spec.id === 'ui/combat-status-icons') references.push(await archiveRef('01_REFERENCES/owner-saber/combat_status_icons.png', 'Owner-approved status icon sheet', 'Icon framing and badge socket', 'reference/combat-status-icons'));
    if (spec.id === 'ui/combat-skill-cards') references.push(await archiveRef('01_REFERENCES/owner-saber/combat_skill_cards.png', 'Owner-approved skill card sheet', 'Card frame and state language', 'reference/combat-skill-cards'));
    const component = ['REQ-UI-BOARD', 'REQ-UI-PROFILE', 'REQ-UI-NAV', 'REQ-UI-RARITY', 'REQ-UI-COMMON', 'REQ-UI-TYPOGRAPHY', 'REQ-UI-COMBAT-HUD', 'REQ-UI-MULTIPLAYER-HUD', 'REQ-UI-STATUS-ICONS', 'REQ-UI-SKILL-CARDS'].includes(spec.requirement);
    if (['REQ-UI-PROFILE', 'REQ-UI-NAV', 'REQ-UI-RARITY', 'REQ-UI-COMMON'].includes(spec.requirement)) {
      references.push(masterRef('ui/main-lobby', 'Approved static lobby screen', 'Spacing and component placement'));
    }
    addJob({
      id: spec.id,
      name: spec.name,
      category: 'ui',
      priority: spec.priority,
      requirementIds: [spec.requirement],
      references,
      aspectRatio: '16:9',
      resolution: spec.id === 'ui/brand/app-icon' ? '1024x1024' : '1920x1080',
      background: 'complete UI field as described, alpha-friendly edges',
      palette: [...UI_PALETTE],
      art: art + '\n\nCATALOG DIRECTION. ' + (component ? ' Make a modular component sheet. Preserve the geometry and relative proportions in the approved screen layout.' : ' Design one complete screen shell, reserving positions for shared components. Reuse the common navigation, dialogs and buttons at runtime. Do not render duplicate kits.'),
      outputContract: ['REQ-UI-COMBAT-HUD', 'REQ-UI-MULTIPLAYER-HUD'].includes(spec.requirement)
        ? '1920x1080 PNG, sRGB. Export separate frame, empty track, full-width fill and clipping mask per applicable resource, with matched bounds and no baked partial values.'
        : '1920x1080 PNG, sRGB, component wells empty, alpha-friendly edges, no baked runtime text or numbers.',
      processing: component ? 'Slice each module with uniform padding and verify 9-slice and 720p legibility. Retain the provider master.' : 'Preview the full screen at 720p with runtime component overlays and localized text. Retain the provider master.',
      acceptance: [
        'The screen or kit matches the approved fixed composition and the documented zones.',
        ...(['REQ-UI-COMBAT-HUD', 'REQ-UI-MULTIPLAYER-HUD'].includes(spec.requirement)
          ? ['At runtime 0%, 50% and 100% preserve fixed frame and track geometry. The correct side reveals each full-width fill inside its own mask.'] : []),
        'Every runtime text, number and icon well is empty and large enough for its runtime content.',
        'No End Turn or x1/x2 control appears in the approved primary visual.',
        'Components read at 720p and slice cleanly.',
        'No characters, baked labels, logos or watermark.',
      ],
      rejection: 'A different composition, baked text or numbers, an End Turn or x1/x2 control, unreadable components at 720p, characters or watermark.',
      styleLock: 'Luminous Tamer · Midnight Prism UI',
      workflowNotes: 'Runtime text, numbers and localisation are composed by Unity on top of these wells.',
    });
  }

  const brand = [
    { id: 'brand/title-logo', name: 'Title wordmark and prism crest', requirement: 'REQ-UI-BRAND-LOGO', priority: 'P1', resolution: '2048x1024' },
    { id: 'brand/title-screen', name: 'Title screen', requirement: 'REQ-UI-TITLE', priority: 'P1', resolution: '1920x1080' },
    { id: 'brand/loading-main-lobby', name: 'Loading backdrop (static Main Lobby)', requirement: 'REQ-UI-LOADING', priority: 'P1', resolution: '1920x1080' },
    { id: 'brand/app-icon', name: 'Launcher app icon', requirement: 'REQ-UI-BRAND-ICON', priority: 'P1', resolution: '1024x1024' },
  ];
  for (const spec of brand) {
    const record = await loadLegacy(spec.id);
    const art = legacyArt(record);
    if (!art) throw new Error('Missing brand art for ' + spec.id);
    addJob({
      id: spec.id,
      name: spec.name,
      category: 'brand',
      priority: spec.priority,
      requirementIds: [spec.requirement],
      references: [],
      aspectRatio: spec.id === 'brand/app-icon' ? '1:1' : spec.id === 'brand/title-logo' ? '2:1' : '16:9',
      resolution: spec.resolution,
      background: 'as described, no baked UI text beyond the wordmark',
      palette: [...UI_PALETTE, '#4A1410', '#D8332A', '#FF7A3D', '#FFD25E'],
      art,
      outputContract: spec.resolution + ' PNG, sRGB, clean edges, no third-party mark or watermark.',
      processing: 'Export the stated resolution plus a 720p preview; verify the wordmark reads at 480 px wide and the icon at 48 px; record sha256.',
      acceptance: [
        'The mark or screen reads at its smallest runtime size.',
        'No third-party logo, no watermark and no unintended text.',
        'Palette and lighting match the Midnight Prism/Elemental direction.',
      ],
      rejection: 'Illegible small-size mark, unintended text, third-party logo or watermark.',
      styleLock: 'Luminous Tamer · brand',
    });
  }
}


// ---------------------------------------------------------------------------
// VFX
// ---------------------------------------------------------------------------

const ELEMENT_VFX = {
  fire: ['inward ember arcs around the caster', 'a forward molten crescent with a left-hand source and right-pointing tip', 'short kiln-ceramic shards erupting from the target contact point', 'a hollow heat-shimmer loop with a warm inner rim'],
  water: ['three pearl droplets spiraling inward', 'a narrow tide ribbon with a clear leading edge', 'a compact outward crescent splash', 'a hollow translucent foam ring that closes around the supported actor'],
  electric: ['a small copper coil drawing static toward its center', 'a horizontal sharp copper-white fork with a directional tip', 'a short radial static fracture at the struck point', 'a rounded continuous coil shell with even glow'],
  ghost: ['cold soul flames and paper wisps drawn toward a small center', 'a narrow pointed spectral bell-tail moving forward', 'an outward bell-shaped violet contact burst', 'a hollow quiet echo ring closing around the supported actor'],
  ground: ['grit gathering over a caster-side low stepped ring', 'a low forward-moving shelf of ochre stone', 'a brief compact ochre chip spray expanding from contact', 'an enclosing stepped dust collar with a clear center'],
  light: ['pearl motes converging into a small prism', 'a thin refracted ray pointing toward the target', 'a sharp compact prism star bursting outward from the target', 'a soft hollow white-gold halo with no contact spikes'],
};
const ELEMENT_VFX_CELLS = [
  { cell: 1, position: 'top-left', id: 'caster-charge', label: 'Anticipation / charge at caster', anchor: 'caster', phase: 'gather inward before release' },
  { cell: 2, position: 'top-right', id: 'directed-release', label: 'Projectile / directed release', anchor: 'caster to committed hostile target', phase: 'travel or direct release after the cast beat' },
  { cell: 3, position: 'bottom-left', id: 'target-impact', label: 'Target impact', anchor: 'committed hostile target', phase: 'brief contact burst, then decay' },
  { cell: 4, position: 'bottom-right', id: 'support-aura', label: 'Support aura / shield / recovery', anchor: 'benefiting actor', phase: 'close around the actor, hold briefly, then fade' },
];
const ULTIMATE_VFX = 'For a hostile Ultimate, gather at the caster with cell 1, release with cell 2 when the authored skill travels or directs a release, and accent committed contact with cell 3. Scale the charge, discrete particles and phase duration for the Ultimate. For a support Ultimate, optionally gather with cell 1 and place cell 4 only on the benefiting actor. A mixed skill chooses the corresponding texture for each committed effect. Use cell 3 for direct normal contacts and keep persistent status indicators in the HUD.';
async function buildVfx() {
  for (const map of MAPS) {
    const element = ELEMENT[map.element];
    const cells = ELEMENT_VFX_CELLS.map((cell, i) => ({ ...cell, visual: ELEMENT_VFX[map.element][i] }));
    const layout = cells.map(cell => `Cell ${cell.cell} (${cell.position}) — ${cell.label}: ${cell.visual}. Anchor: ${cell.anchor}. Action: ${cell.phase}.`).join(' ');
    addJob({
      id: 'vfx/' + map.element + '-combat-kit',
      name: element.name + ' combat VFX kit',
      category: 'vfx',
      priority: 'P1',
      requirementIds: ['REQ-VFX-ELEMENT-' + map.element],
      references: [await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat master', 'Effect scale, contrast and board visibility', 'reference/combat-composition')],
      aspectRatio: '1:1',
      resolution: '1024x1024',
      background: 'pure black #000000 for additive blending, no alpha required',
      palette: element.palette,
      cells,
      art: 'Create a 2-by-2 elemental kit with four individually isolated 512 px cells, padding and a pure black #000000 field. Use the ' + element.name +
        ' palette (' + element.palette.join(', ') + '). ' + layout + ' Treat these as reusable textures for runtime particles and timing. ' + ULTIMATE_VFX +
        ' Keep the board grid, resource values and faces clear. Keep reduced-motion cues static and low-opacity. No characters, UI, jewels, text, dividers, frames, watermark or full-screen flash.',
      outputContract: '1024x1024 PNG, four 512 px effects on black in the stated order, for additive/screen blending. Export each named cell independently.',
      processing: 'Slice by the named cell IDs, verify black level 0, and export 512 px and 256 px. Preview each texture at its stated anchor, then preview the hostile and support sequences with reduced motion.',
      acceptance: ['Named cell order: caster-charge, directed-release, target-impact, support-aura.', 'Only cell 3 represents hostile contact. Cell 4 encloses the benefiting actor.', 'The board and bars remain readable at 720p.'],
      rejection: 'A wrong anchor or mixed cell order, merged effects, a hostile impact in the support cell, baked UI, characters, color in the extraction background or watermark.',
      styleLock: 'Luminous Tamer · elemental combat VFX',
      workflowNotes: ULTIMATE_VFX,
    });
  }

  const boardArt = 'Create a clean 2-by-2 board-state VFX kit for Aetheria: Soulbound on a flat pure black #000000 field with four equal padded cells and no divider lines. (1) Horizontal clear strip: a thin white-gold light band with a bright leading edge and a soft trailing glow, sized to sweep one board row. (2) Vertical clear strip: the same band rotated 90 degrees, identical thickness. (3) Selection rim: a compact rounded-square cyan-white focus ring with a soft inner glow, empty centre for one jewel. (4) Multiplied-jewel glow: a compact warm-gold aura ring around an empty jewel socket, no numeral and no jewel glyph. Keep the effect thickness constant across cells so the runtime can reuse one texture per orientation. Negative constraints: no jewels, no grid, no numbers, no text, no characters, no watermark.';
  addJob({
    id: 'vfx/board-jewel-effects',
    name: 'Board clear, selection and multiplier VFX',
    category: 'vfx',
    priority: 'P1',
    requirementIds: ['REQ-VFX-BOARD'],
    references: [await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat master', 'Board frame and jewel scale')],
    aspectRatio: '1:1',
    resolution: '1024x1024',
    background: 'pure black #000000 for additive blending, no alpha required',
    palette: ['#FFF0BE', '#38BDF8', '#E9C46A', '#000000'],
    art: boardArt + ' Use a 120 ms row or column pass and 180 ms fade, one tile-width ring for selection, and a low-alpha static rim for a multiplied jewel. Anchor to the committed jewel or clear path. Reduced motion skips travel and flashes, using a single soft outline. Do not obscure glyphs at 720p.',
    outputContract: '1024x1024 PNG, four 512 px effects on black, additive blend, no numerals or jewels.',
    processing: 'Slice four effects; verify black at 0; bind horizontal and vertical strips to row and column clears; the multiplier aura must sit behind the runtime number badge, never replace it.',
    acceptance: [
      'Row and column strips share identical thickness and can be rotated from one texture.',
      'The selection rim has an empty centre and a crisp inner edge.',
      'The multiplier aura leaves the runtime numeral readable and does not obscure the jewel symbol.',
      'No jewels, numbers, text, grid or watermark.',
    ],
    rejection: 'A baked jewel, a baked multiplier number, mismatched strip thickness, text or watermark.',
    styleLock: 'Luminous Tamer · board VFX',
    workflowNotes: 'Multiplier numbers, combo text and the 8x8 grid are runtime UI, never baked into this kit.',
  });

  const formArt = 'Create an isolated 2-by-1 form-change transformation VFX kit for Aetheria: Soulbound on a flat pure black #000000 field with two equal padded cells. Cell 1 — gather: a vertical ring of pearl-gold light closing around an empty central silhouette with rising element motes. Cell 2 — release: an expanding prismatic halo burst with a clean radial shock ring and a short outward feather of element sparks. The effect must read over the Cinder Terraces, Tideglass Lagoon and all six map palettes, so keep the core white-gold and let the outer ring carry only a thin element tint. Negative constraints: no character body, no UI, no text, no board jewels, no watermark.';
  addJob({
    id: 'vfx/form-change-burst',
    name: 'Form-change transformation VFX',
    category: 'vfx',
    priority: 'P1',
    requirementIds: ['REQ-VFX-FORM-CHANGE'],
    references: [await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Approved combat master', 'Effect scale against the character anchors')],
    aspectRatio: '2:1',
    resolution: '1024x512',
    background: 'pure black #000000 for additive blending',
    palette: ['#FFF0BE', '#E9C46A', '#40C9E8', '#000000'],
    art: formArt + ' Place at the committed form-change character pivot. Gather upward for 150 ms, reveal the new form at commitment, fade an outward ring in 300 ms. Use a soft static gather rim in reduced motion. Keep board, UI and silhouette clear.',
    outputContract: '1024x512 PNG, two 512 px effects on black, additive blend.',
    processing: 'Slice two effects; bind gather and release; verify the effect centres on the character anchor and never covers the board; reduced motion uses the static gather frame only.',
    acceptance: [
      'Two separated effects: gather and release.',
      'The burst reads over every map palette and does not hide the character silhouette.',
      'No character body, UI, text, board jewels or watermark.',
    ],
    rejection: 'A screen-filling whiteout, a baked character, UI, text or watermark.',
    styleLock: 'Luminous Tamer · evolution VFX',
  });

  const gold = [
    ['vfx/gold-standby-aura-and-ground-circle', 'Sacred Gold standby aura and ground circle', 'REQ-VFX-SABER-BENCHMARK'],
    ['vfx/gold-slash-and-normal-impact', 'Sacred Gold blade glow, trail and impact', 'REQ-VFX-SABER-BENCHMARK'],
    ['vfx/gold-radiant-vortex-and-tornado', 'Sacred Gold radiant vortex and tornado', 'REQ-VFX-SABER-BENCHMARK'],
    ['vfx/gold-ultimate-charge-and-intro', 'Sacred Gold Ultimate intro and charge', 'REQ-VFX-SABER-BENCHMARK'],
    ['vfx/gold-ultimate-beam-and-impact', 'Sacred Gold Ultimate beam, impact and motes', 'REQ-VFX-SABER-BENCHMARK'],
    ['vfx/gold-board-row-col-and-holy-glint', 'Sacred Gold board row/column and holy glint', 'REQ-VFX-SABER-BENCHMARK'],
  ];
  for (const [id, name, requirement] of gold) {
    const record = await loadLegacy(id);
    const art = legacyArt(record);
    if (!art) throw new Error('Missing Saber benchmark art for ' + id);
    addJob({
      id,
      name,
      category: 'vfx',
      priority: 'P0',
      requirementIds: [requirement],
      ...(id === 'vfx/gold-ultimate-beam-and-impact' ? {
        provider: 'Meshy text-to-image', referenceHandling: 'local-review-only',
        dependsOn: ['reference/combat-composition', 'reference/saber-ultimate'],
        statusNote: 'Gửi riêng văn bản cho Meshy. Đối chiếu khung chiến đấu và động tác Ultimate tại máy khi duyệt ảnh.',
      } : {}),
      references: id === 'vfx/gold-ultimate-beam-and-impact' ? [] : [
        await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Owner Saber composition', 'Scale and contrast only', 'reference/combat-composition'),
        await archiveRef('01_REFERENCES/owner-saber/saber-ultimate.png', 'Owner Saber effect reference', 'Sacred charge and beam visual language', 'reference/saber-ultimate'),
      ],
      aspectRatio: '16:9',
      resolution: '1920x1080',
      background: 'flat black #000000 for additive extraction',
      palette: ['#FFF0BE', '#E9C46A', '#FFD25E', '#000000'],
      art,
      outputContract: '1920x1080 PNG, isolated effects on black, additive blend, no characters or UI.',
      processing: 'Keep as an internal benchmark; do not add Saber to the roster or ship Saber-specific gameplay; compare craft and timing against the game effects.',
      acceptance: [
        'The effect matches the approved Saber benchmark silhouette and gold craft.',
        'No character, UI, text or third-party mark is baked into the effect.',
        'The benchmark remains internal and is not bound to a playable roster Skill.',
      ],
      rejection: 'A character or UI baked into the effect, third-party marks, or use as a commercial roster asset.',
      styleLock: 'Sacred Gold benchmark (internal)',
      workflowNotes: 'Saber is not a canonical commercial roster Pet. These assets calibrate the game VFX craft and the Ultimate intro language only.',
    });
  }
}

// ---------------------------------------------------------------------------
// Items and economy
// ---------------------------------------------------------------------------

const ARTIFACTS = [
  ['core-emberglass', 'Core · Emberglass', '01_REFERENCES/items/artifact_core.png'],
  ['core-amberlattice', 'Core · Amberlattice', '01_REFERENCES/items/artifact_core.png'],
  ['core-prismheart', 'Core · Prismheart', '01_REFERENCES/items/artifact_core.png'],
  ['rune-mistquill', 'Rune · Mistquill', '01_REFERENCES/items/artifact_rune.png'],
  ['rune-whisperknot', 'Rune · Whisperknot', '01_REFERENCES/items/artifact_rune.png'],
  ['rune-temporal-seal', 'Rune · Temporal Seal', '01_REFERENCES/items/artifact_rune.png'],
  ['aegis-bastionplate', 'Aegis · Bastionplate', '01_REFERENCES/items/artifact_aegis.png'],
];

async function buildItems() {
  for (const [id, name, ref] of ARTIFACTS) {
    const relative = 'items/' + id;
    const record = await loadLegacy(relative);
    const art = legacyArt(record);
    if (!art) throw new Error('Missing artifact art for ' + relative);
    addJob({
      id: relative,
      name,
      category: 'items',
      priority: 'P2',
      requirementIds: ['REQ-ARTIFACT-' + id],
      references: [await archiveRef(ref, name + ' slot reference', 'Slot silhouette and material family')],
      aspectRatio: '1:1',
      resolution: '1024x1024',
      background: 'isolated icon on a clean alpha-friendly field',
      palette: [...UI_PALETTE],
      art,
      outputContract: '1024x1024 PNG, isolated artifact icon, transparent or clean removable background, no text.',
      processing: 'Key the background if needed, export 512 px and 128 px icons, verify readability at 64 px, and record sha256.',
      acceptance: [
        'The artifact reads by silhouette at 64 px.',
        'The slot identity (Core, Rune, Aegis) is visually distinct.',
        'No text, numerals, watermark or unrelated icon clutter.',
      ],
      rejection: 'Slot ambiguity, text, watermark, or an icon that only reads at large size.',
      styleLock: 'Luminous Tamer · artifact icon',
      workflowNotes: 'Artifacts are data-driven; no bespoke 3D geometry is required.',
    });
  }

  addJob({
    id: 'items/currencies-and-materials-sheet',
    name: 'Four currencies and progression materials',
    category: 'items',
    priority: 'P2',
    requirementIds: [
      'REQ-CURRENCY-COINS',
      'REQ-CURRENCY-ENERGY',
      'REQ-CURRENCY-LUMINOUS-STONE',
      'REQ-CURRENCY-DIAMOND',
      'REQ-MATERIAL-ARTIFACT-UPGRADE',
      'REQ-MATERIAL-SKILL-UPGRADE',
      'REQ-PROGRESSION-EXP',
      'REQ-PROGRESSION-ACHIEVEMENT',
    ],
    references: [
      await archiveRef('01_REFERENCES/items/currency_coin.png', 'Coin reference', 'Icon language'),
      await archiveRef('01_REFERENCES/items/currency_energy.png', 'Energy reference', 'Icon language'),
      await archiveRef('01_REFERENCES/items/currency_luminous_stone.png', 'Luminous Stone reference', 'Icon language and 1:1 Diamond conversion identity'),
      await archiveRef('01_REFERENCES/items/currency_premium_diamond.png', 'Diamond reference', 'Icon language'),
      await archiveRef('01_REFERENCES/items/material_essence.png', 'Material Essence reference', 'Icon language'),

    ],
    aspectRatio: '16:9',
    resolution: '1920x1080',
    background: 'deep charcoal #1A1E28, isolated icons',
    palette: ['#E9C46A', '#40C9E8', '#6FD3FF', '#B9A6F2', '#EBC48A', '#D8332A', '#1A1E28'],
    art: 'Paint eight original economy and progression icons for Aetheria: Soulbound. Landscape 1920×1080, 4 equal columns by 2 equal rows, deep charcoal #1A1E28, 10% inner cell margin, no rules or borders. Top row left to right: stacked gold Coins, teal winged Energy, blue-green Luminous Stone, colourless sharp Diamond. Bottom row: rough amber Artifact upgrade material chips, violet etched Skill upgrade material shard, rising white-green Pet EXP sigil, circular laureled Achievement Points crest. Last two are earned progress markers and carry no spend affordance. No scrolls, tomes, labels, digits, holder panels, gameplay grants or watermark. Use simple distinct silhouettes and retain all four approved currency icon identities.',
    outputContract: '1920x1080 PNG, eight isolated icons with generous charcoal padding, no slot boxes or text.',
    processing: 'Slice eight cells, export 256 px and 64 px, verify at 24 px, and record sha256.',
    acceptance: [
      'Four currencies, two upgrade material balances, and two non-spendable progress markers are readable at 24–32 px.',
      'Diamond and Luminous Stone are visually related but unmistakable.',
      'No text, numbers, grid lines or slot boxes.',
    ],
    rejection: 'Ambiguous currency silhouettes, text, numbers or watermark.',
    styleLock: 'Luminous Tamer · economy icons',
    workflowNotes: 'Display currency, upgrade materials and earned progress as separate quantities; values come from the committed projection.',
  });

  const emblemRecord = await loadLegacy('items/element-emblems-and-rarity-crests');
  addJob({
    id: 'items/element-emblems-and-rarity-crests',
    name: 'Element seals and power-class crests',
    category: 'items',
    priority: 'P2',
    requirementIds: ['REQ-EMBLEM-ELEMENT', 'REQ-EMBLEM-RARITY'],
    references: [
      await archiveRef('01_REFERENCES/items/rarity_b.png', 'Rank B reference', 'Crest silhouette'),
      await archiveRef('01_REFERENCES/items/rarity_a.png', 'Rank A reference', 'Crest silhouette'),
      await archiveRef('01_REFERENCES/items/rarity_s.png', 'Standard S reference', 'Crest silhouette'),
      await archiveRef('01_REFERENCES/items/rarity_limited.png', 'Limited S reference', 'Crest silhouette'),
    ],
    aspectRatio: '16:9',
    resolution: '1920x1080',
    background: 'deep charcoal #1A1E28, isolated emblems',
    palette: ['#D8332A', '#40C9E8', '#F2A93B', '#6C4BD6', '#C97A3C', '#FFF0BE', '#7FE0D0', '#B9A6F2', '#E9C46A', '#1A1E28'],
    art: legacyArt(emblemRecord),
    outputContract: '1920x1080 PNG, ten isolated emblems, no text or letters.',
    processing: 'Slice six element seals and four power-class crests; export 128 px and 48 px; verify shape-only distinction at 24 px; record sha256.',
    acceptance: [
      'All six elements are distinguishable by shape at 24 px, not only by colour.',
      'The four power-class crests escalate visually from B to Limited S.',
      'No letters, numbers, text or watermark.',
    ],
    rejection: 'Colour-only element distinction, illegible crests, letters, numbers or watermark.',
    styleLock: 'Luminous Tamer · emblem craft',
    workflowNotes: 'Presentation power class is a visual badge, not a gameplay stat or acquisition rarity.',
  });
}


// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

const MUSIC_LOOPS = [
  ['audio/title-theme', 'Title theme', 'REQ-MUSIC-TITLE', 'P1'],
  ['audio/main-lobby-theme', 'Static Main Lobby theme', 'REQ-MUSIC-MAIN-LOBBY', 'P1'],
  ['audio/adventure-world-map-theme', 'Adventure world map theme', 'REQ-MUSIC-ADVENTURE', 'P1'],
  ['audio/collection-gallery-theme', 'Collection and field guide theme', 'REQ-MUSIC-COLLECTION', 'P2'],
  ['audio/inventory-progression-theme', 'Inventory and Artifact workshop theme', 'REQ-MUSIC-INVENTORY', 'P2'],
  ['audio/summoning-prism-theme', 'Summoning chamber theme', 'REQ-MUSIC-SUMMONING', 'P2'],
  ['audio/evolution-ascension-cue', 'Evolution ascension cue', 'REQ-MUSIC-EVOLUTION', 'P2'],
];

const MUSIC_MAP_ART = {
  'cinder-terraces': 'a 70 BPM exploration loop in A Phrygian Dominant: dry ceramic-frame percussion, low bowed cello, warm bassoon and a single hammered-kilm bell carrying the rising-fourth call, with no battle escalation and no Warden phase.',
  'tideglass-lagoon': 'a 76 BPM exploration loop in D Lydian: glass marimba, muted harp, breathy flute and soft water-frame percussion carrying the rising-fourth call, calm and unhurried with no battle escalation.',
  'stormcoil-fields': 'an 84 BPM exploration loop in E Aeolian: plucked copper-string koto, low frame drum, airy choir-free pad and occasional distant thunder-frame rolls, with the rising-fourth motif kept sparse.',
  'lantern-necropolis': 'a 68 BPM exploration loop in B minor: bowed glass bells, low wooden flute, soft paper-rustle percussion and a distant unison hum, with the falling-response motif foregrounded and no battle escalation.',
  'ochre-labyrinth': 'a 72 BPM exploration loop in C Dorian: clay ocarina, low stone marimba, dry hand percussion and a warm drone, with the rising-fourth call answered by a short descending phrase.',
  'dawn-prism-sanctum': 'a 78 BPM exploration loop in G major: celesta, glass harp, warm string pad and a soft prism chime, with the rising-fourth call stated once per phrase and left to ring.',
};

async function buildMusic() {
  for (const [id, name, requirement, priority] of MUSIC_LOOPS) {
    const oneShot = id === 'audio/evolution-ascension-cue';
    const record = await loadLegacy(id);
    const art = legacyArt(record);
    if (!art) throw new Error('Missing music art for ' + id);
    addJob({
      id,
      name,
      category: 'audio',
      mediaType: 'music',
      priority,
      requirementIds: [requirement],
      references: [],
      aspectRatio: 'audio',
      resolution: '48 kHz 24-bit stereo',
      duration: oneShot ? '15–25 second one-shot' : '60–90 second seamless loop',
      art,
      outputContract: oneShot ? '15–25 second one-shot, stereo WAV, 48 kHz 24-bit, -16 LUFS integrated and -1 dBTP, clean resolved tail.' : 'Seamless 60–90 s loop, 48 kHz 24-bit stereo WAV, -16 LUFS integrated, -1 dBTP, clean loop point.',
      processing: oneShot ? 'Select the ascension phrase, preserve its resolved tail, and trigger once on the earned form announcement.' : 'Trim to the authored loop, verify the loop point by ear and waveform, measure LUFS/true peak, and keep the untouched provider master.',
      acceptance: [
        'Original instrumental with no vocals, lyrics, chanting or spoken word.',
        oneShot ? 'The motif resolves once and leaves a clean tail.' : 'The Aetheria rising-fourth call is recognisable and the loop returns cleanly to bar one.',
        'No third-party melody, no sound effects, no abrupt cutoff.',
        'Meets the stated loudness and format.',
      ],
      rejection: 'Vocals, a lifted third-party melody, clipping or a hard cut at the edit boundary.',
      styleLock: 'Aetheria shared musical identity',
      workflowNotes: 'Shared motif: a rising fourth call answered by a short falling two-step response. Menu and map loops never include Warden phase escalation.',
    });
  }

  for (const map of MAPS) {
    const id = 'audio/' + map.id + '-score';
    const record = await loadLegacy(id);
    const legacy = legacyArt(record);
    const art = legacy
      ? legacy
        .replace(/build a contrasting B-section simulating Warden Phase 2 intensity with urgent brass stabs and clean loop-ready tail\.?/i, 'keep one continuous exploration/selection groove with no Warden phase escalation and no battle stinger.')
        .replace(/Battle & Warden Suite/i, 'Exploration & Selection Loop')
      : 'Compose an original instrumental exploration and selection loop for ' + map.name + ' in Aetheria: Soulbound: ' + MUSIC_MAP_ART[map.id] + ' Keep the Aetheria rising-fourth call and short falling response recognisable, with clean headroom and a seamless loop point. Negative constraints: no vocals, no lyrics, no chanting, no sound effects, no third-party melody, no abrupt cutoff.';
    addJob({
      id,
      name: map.name + ' exploration and selection loop',
      category: 'audio',
      mediaType: 'music',
      priority: map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? 'P1' : 'P2',
      requirementIds: ['REQ-MUSIC-MAP-' + map.id],
      references: [],
      aspectRatio: 'audio',
      resolution: '48 kHz 24-bit stereo',
      duration: '60–90 second seamless loop',
      art,
      outputContract: 'Seamless 60–90 s loop, 48 kHz 24-bit stereo WAV, -16 LUFS integrated, -1 dBTP.',
      processing: 'Trim and verify the loop; ensure no Warden escalation remains; measure loudness; keep the provider master.',
      acceptance: [
        'A calm exploration/selection loop, not a boss or battle cue.',
        'Map identity is clear through instrumentation and material timbre.',
        'Loop returns cleanly and the shared motif is recognisable.',
        'No vocals, effects, third-party melody or abrupt cutoff.',
      ],
      rejection: 'A duplicate boss theme, a battle escalation, vocals, effects or an unloopable tail.',
      styleLock: 'Aetheria shared musical identity',
      workflowNotes: 'Warden fights use the separate Warden themes; this cue must not duplicate them.',
    });

    const bossId = 'audio/warden-' + map.warden.toLowerCase() + '-theme';
    const bossRecord = await loadLegacy(bossId);
    const bossArt = legacyArt(bossRecord);
    if (!bossArt) throw new Error('Missing Warden theme art for ' + bossId);
    addJob({
      id: bossId,
      name: map.warden + ' Warden boss theme',
      category: 'audio',
      mediaType: 'music',
      priority: map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? 'P1' : 'P2',
      status: map.id === 'cinder-terraces' ? 'paused-owner-direction' : 'required-generation',
      requirementIds: ['REQ-MUSIC-WARDEN-' + map.id],
      references: [],
      aspectRatio: 'audio',
      resolution: '48 kHz 24-bit stereo',
      duration: '60–90 second seamless loop',
      art: bossArt,
      outputContract: 'Seamless 60–90 s loop, 48 kHz 24-bit stereo WAV, -16 LUFS integrated, -1 dBTP.',
      processing: 'Verify the loop point and the Phase 2 intensity lift; measure loudness; keep the provider master.',
      acceptance: [
        'Distinct from the map exploration loop.',
        'One clear Phase 2 intensity lift without a hard edit.',
        'No vocals, effects, third-party melody or abrupt cutoff.',
      ],
      rejection: 'A duplicate map loop, a hard phase edit, vocals, effects or clipping.',
      styleLock: 'Aetheria shared musical identity',
      workflowNotes: 'Boss encounters only. The Phase 2 lift follows the committed transformation, not a client timer.',
    });
  }

  const stings = [
    ['audio/victory-sting', 'Victory sting', 'REQ-MUSIC-VICTORY', 'a 6–8 second bright triumphant instrumental sting in the map key: braced brass, celesta sparkles and ascending strings quoting the rising fourth to a resolved tonic chord, with a clean tail and no loop requirement.'],
    ['audio/defeat-sting', 'Defeat sting', 'REQ-MUSIC-DEFEAT', 'a 6–8 second gentle restorative instrumental sting: solo oboe and warm cello descending through the answer motif to a calm open fifth, quiet and dignified, with a clean tail and no loop requirement.'],
  ];
  for (const [id, name, requirement, brief] of stings) {
    addJob({
      id,
      name,
      category: 'audio',
      mediaType: 'music',
      priority: 'P2',
      requirementIds: [requirement],
      references: [],
      aspectRatio: 'audio',
      resolution: '48 kHz 24-bit stereo',
      duration: '6–8 second one-shot',
      art: 'Compose an original ' + brief + ' Negative constraints: no vocals, no lyrics, no chanting, no sound effects, no third-party melody, no abrupt cutoff, no loop seam.',
      outputContract: 'One-shot 6–8 s, 48 kHz 24-bit stereo WAV, -16 LUFS integrated, -1 dBTP, natural tail.',
      processing: 'Trim the head, keep the natural tail, measure loudness, verify it does not run over the settlement UI, and keep the provider master.',
      acceptance: [
        'One short one-shot cue, not a loop.',
        'Recognisable shared motif and clean tail.',
        'No vocals, effects, third-party melody or clipping.',
      ],
      rejection: 'A loop, vocals, effects, a hard cutoff, or a cue that masks the settlement beat.',
      styleLock: 'Aetheria shared musical identity',
      workflowNotes: 'Separate from the reward SFX; this is the musical response to the committed result.',
    });
  }

  addJob({
    id: 'audio/golden-cinematic-theme',
    status: 'optional-enhancement',
    name: 'Sacred Gold Ultimate cinematic score (internal benchmark)',
    category: 'audio',
    mediaType: 'music',
    priority: 'P3',
    requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
    references: [],
    aspectRatio: 'audio',
    resolution: '48 kHz 24-bit stereo',
    duration: '45–60 second loop',
    art: legacyArt(await loadLegacy('audio/golden-cinematic-theme')),
    outputContract: '45–60 s cinematic loop, 48 kHz 24-bit stereo WAV, -16 LUFS integrated.',
    processing: 'Keep as an internal benchmark; do not ship as a Saber roster theme or a commercial character cue.',
    acceptance: ['Matches the approved Saber cinematic language.', 'No third-party melody or vocal.', 'Remains internal.'],
    rejection: 'A third-party melody, vocals, or use as a commercial roster cue.',
    styleLock: 'Sacred Gold benchmark (internal)',
  });
}

async function buildAmbience() {
  for (const map of MAPS) {
    const id = 'audio/ambience-' + map.id;
    addJob({
      id,
      name: map.name + ' ambience loop',
      category: 'audio',
      mediaType: 'audio',
      priority: map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? 'P1' : 'P2',
      status: 'required-generation',
      requirementIds: ['REQ-AMBIENCE-' + map.id],
      references: [],
      aspectRatio: 'audio',
      resolution: '48 kHz 24-bit stereo',
      duration: '60 second seamless loop',
      art: 'Create an original 60-second seamless ambient soundscape for ' + map.name + ' in Aetheria: Soulbound: ' + MAP_ART[map.id].ambient + ', plus the quiet room tone of the space. No music, no melody, no rhythm, no voices, no footsteps, no combat impacts. Layer three to five continuous beds: a low air tone, a material-specific texture, a sparse intermittent detail and a distant depth tail. Keep peak level at -12 dBFS and leave dynamic headroom for music and SFX. Negative constraints: no musical notes, no vocals, no effects from Earth media, no recognizable third-party ambience, no abrupt loop seam.',
      outputContract: 'Seamless 60 s loop, 48 kHz 24-bit stereo WAV, peak -12 dBFS, no music.',
      processing: 'Verify a click-free loop, 60 s duration and -12 dBFS peak; document the layered sources; keep the provider master.',
      acceptance: [
        'A seamless 60-second ambience with no music, melody or rhythm.',
        'Map identity is audible without masking music or SFX.',
        'No voices, combat impacts or abrupt seam.',
      ],
      rejection: 'Music, melody, vocals, footsteps, combat impacts, a hard loop seam, or a third-party recording.',
      styleLock: 'Aetheria ambience',
    });
  }
}

const UNIVERSAL_SFX = [
  ['skill-cast', 'Skill cast release', 'a compact charged release with an airy whoosh and a tonal core', 'soft 20 ms swell then a 60 ms release transient', '500–700 ms', 'rising air whoosh, tonal core, small sparkle tail', 'smooth 400 ms decay', '-8 dBFS peak'],
  ['ultimate-charge', 'Ultimate charge', 'a rising gathering hum with accelerating sparkle', 'slow 40 ms onset, no hard transient', '1200–1600 ms', 'low rising hum, filtered noise riser, sparse high chimes', 'holds then cuts at the release point', '-10 dBFS peak'],
  ['ultimate-impact', 'Ultimate impact', 'a huge resolved detonation with a clean low sub and debris tail', '0 ms sub hit and crack', '900–1300 ms', 'sub drop, wide crack, debris scatter, short air tail', 'decay to -40 dB by 900 ms', '-3 dBFS peak'],
  ['guard', 'Guard brace and block', 'a compact shield brace with cloth and metal texture', '0 ms cloth snap, 40 ms metal ring', '220–320 ms', 'cloth scrape, metal ring, low hum', 'quick 200 ms decay', '-8 dBFS peak'],
  ['shield', 'Shield apply', 'a soft expanding barrier with a warm hum', 'gentle 30 ms swell', '450–650 ms', 'warm hum, glassy shimmer, soft pressure release', 'smooth 350 ms decay', '-10 dBFS peak'],
  ['heal', 'Healing pulse', 'a gentle restorative bloom with soft water and chime layers', 'soft 20 ms onset', '600–900 ms', 'soft water drop, warm chime, breathy pad', 'gentle 500 ms decay', '-12 dBFS peak'],
  ['defeat', 'Defeat collapse', 'a low descending settle with a soft final thud', 'soft 40 ms onset', '700–1000 ms', 'low descending tone, cloth settle, final soft thud', 'natural 600 ms decay', '-9 dBFS peak'],
];

const DUEL_AUDIO = 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/PrivateDuelAudio/';
const BOARD_AUDIO = [
  ['selection', 'Jewel selection', 'select.wav', 'a single soft glass jewel focus tick',
    '3d9e86003f8ebd1a3f6f3d8af65b6b682562a46d532ccd204dcba21305b950ff'],
  ['swap', 'Jewel swap', 'swap.wav', 'two neighbouring jewels sliding into place',
    '57dce5532c75a3aff1e742c59b3b5b1acb83f700d1b9683643201f2aa420a086'],
  ['invalid-swap', 'Invalid swap', 'defeat.wav', 'a short muted tap as a rejected jewel returns',
    '3ac988f34d53623343c77060c950ee5671684eacd9bb382a32d145e011c44984'],
  ['match-clear', 'Match and clear', 'match.wav', 'a brief bright glass release for a committed jewel clear',
    'bb9f5cc2ac93cd6f810d7642ddb2b825b9b067ffdaedd6197c68135850e9cb5f'],
  ['cascade', 'Cascade', 'cascade.wav', 'a cluster of light crystal taps for a subsequent cascade step',
    '54dd436b826bed6360cc32c059776dc98942bb5abd35b036c8fda075482adef7'],
];

function buildBoardAudio() {
  for (const [slug, name, file, brief, digest] of BOARD_AUDIO) {
    const requirement = 'REQ-SFX-BOARD-' + slug.toUpperCase();
    addRequirement({ id: requirement, kind: 'sfx', label: name, source: 'specs/pet-arena/mvp-creative-catalog.md',
      notes: 'Create and audition a platform-generated original for this interaction.' });
    addReuse({ id: 'existing/board/' + slug, path: DUEL_AUDIO + file, label: name + ' historical Unity clip',
      mediaType: 'audio', provider: 'Kenney CC0 1.0', sha256: digest, status: 'historical-reference',
      requirementIds: [requirement], notes: 'Archived pilot cue. The MVP requires a generated original.' });
    addSfx({ id: 'sfx/board/' + slug, name, requirement, priority: 'P1', brief,
      transient: 'clean immediate onset', duration: '80–320 ms', layers: brief,
      decay: 'short dry tail', peak: '-12 dBFS peak' });
  }
  const requirement = 'REQ-SFX-BOARD-FALL-REFILL';
  addRequirement({ id: requirement, kind: 'sfx', label: 'Jewel fall and refill',
    source: 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/CoopBoardMotion.cs',
    notes: 'Distinct authored clip still needed. Play once per committed drop/refill beat.' });
  addSfx({ id: 'sfx/board/fall-refill', name: 'Board · Jewel fall and refill', requirement, priority: 'P1',
    brief: 'a soft descending bead movement and quiet seated jewel tick once per committed fall/refill batch',
    transient: 'soft onset with a restrained landing tick', duration: '120–220 ms', layers: 'short dry motion, muted glass set-down',
    decay: 'tail below -40 dB by 200 ms', peak: '-12 dBFS peak' });
}

function sfxArt(brief, transient, duration, layers, decay, peak) {
  return 'Create an original isolated sound effect for Aetheria: Soulbound: ' + brief + '. Transient: ' + transient + '. Duration: ' + duration + '. Layers: ' + layers + '. Decay: ' + decay + '. Peak and dynamic range: ' + peak + ', controlled headroom, no clipping. Render mono 48 kHz 24-bit, dry, with no music, no ambience bed and no reverb beyond the stated decay. Negative constraints: no vocals, no dialogue, no melody, no music, no recognizable third-party sound, no gore, no harsh white-noise burst, no DC offset, no clipping.';
}

function addSfx({ id, name, requirement, brief, transient, duration, layers, decay, peak, priority = 'P2' }) {
  addJob({
    id,
    name,
    category: 'sfx',
    mediaType: 'audio',
    provider: 'Gemini or an authorized platform with original audio output',
    priority,
    status: 'required-generation',
    requirementIds: [requirement],
    references: [],
    aspectRatio: 'audio',
    resolution: '48 kHz 24-bit mono',
    duration,
    art: 'Delivery cue ' + requirement + '. Play once on the committed ' + name.split(' · ').at(-1).toLowerCase() +
      ' event or the matching local UI action. The map prefixes select the palette of the cue and do not change the event. ' + sfxArt(brief, transient, duration, layers, decay, peak),
    outputContract: 'Isolated one-shot mono WAV, 48 kHz 24-bit, peak as stated, no music or ambience, clean transient and controlled decay.',
    processing: 'Trim leading silence, verify duration and peak, confirm the transient survives Unity compression, document sample rate and bit depth, keep the provider master.',
    acceptance: [
      'The transient and duration match the brief and read at low game volume.',
      'The stated layers are audible and the decay ends cleanly.',
      'No music, voice, ambience bed, clipping or DC offset.',
    ],
    rejection: 'A musical cue, a voice, an ambience bed, a missed transient, clipping, or an effect that masks the board feedback.',
    styleLock: 'Aetheria combat SFX',
  });
}

async function buildSfx() {
  for (const [slug, name, brief, transient, duration, layers, decay, peak] of UNIVERSAL_SFX) {
    addSfx({
      id: 'sfx/universal/' + slug,
      name: 'Universal · ' + name,
      requirement: 'REQ-SFX-UNIVERSAL-' + slug.toUpperCase().replace(/-/g, '-'),
      brief,
      transient,
      duration,
      layers,
      decay,
      peak,
      priority: 'P1',
    });
  }

  const mapSfx = {
    'cinder-terraces': [
      ['fire-impact', 'Fire impact', 'a dry explosive ember burst against kiln ceramic', '0 ms sharp crack', '240–340 ms', 'ember crack, ceramic debris, low heat thump', 'fast 220 ms decay', '-6 dBFS peak'],
      ['kiln-guard', 'Kiln guard', 'a ceramic shield brace with a short kiln ring', '0 ms ceramic clack', '220–300 ms', 'ceramic clack, warm hum, ash settle', 'quick 200 ms decay', '-8 dBFS peak'],
      ['heat-surge', 'Heat surge', 'a rising hot-air pressure wave', 'soft 30 ms onset', '600–800 ms', 'low pressure swell, airy shimmer, brief crackle', 'smooth 500 ms decay', '-10 dBFS peak'],
    ],
    'tideglass-lagoon': [
      ['water-impact', 'Water impact', 'a clean water splash with a glassy pearl edge', '0 ms splash', '260–360 ms', 'water burst, pearl shimmer, soft low thump', 'fast 240 ms decay', '-6 dBFS peak'],
      ['pearl-shield', 'Pearl shield', 'a round glassy barrier tone with soft pressure', 'gentle 25 ms swell', '400–600 ms', 'glassy chime, rounded hum, soft release', 'smooth 350 ms decay', '-9 dBFS peak'],
      ['tideglass-chime', 'Tideglass chime', 'a thin glass tide-bell with a watery tail', '0 ms glass ping', '500–700 ms', 'glass bell, water shimmer, airy tail', 'natural 450 ms decay', '-10 dBFS peak'],
      ['current-surge', 'Current surge', 'a sweeping directional water rush', 'soft 40 ms onset', '700–900 ms', 'water rush, low pressure, foam edge', 'smooth 600 ms decay', '-8 dBFS peak'],
    ],
    'stormcoil-fields': [
      ['electric-impact', 'Electric impact', 'a sharp crackling discharge with a short sub hit', '0 ms crack', '200–300 ms', 'electric crack, copper ring, short sub', 'fast 180 ms decay', '-5 dBFS peak'],
      ['copper-guard', 'Copper guard', 'a metallic brace with a resonant coil ring', '0 ms metal clack', '220–320 ms', 'metal clack, coil ring, low hum', 'quick 200 ms decay', '-8 dBFS peak'],
      ['coil-discharge', 'Coil discharge', 'a rotating coil charge releasing a bright arc', 'rising 200 ms charge then a hard 0 ms release', '500–700 ms', 'rotating hum, arc snap, static tail', 'decay to -40 dB by 450 ms', '-7 dBFS peak'],
      ['thunder-roll', 'Thunder roll', 'a distant rolling thunder without rain', 'soft 40 ms onset', '1200–1800 ms', 'low rumble, airy tail, sparse crackle', 'long natural decay', '-9 dBFS peak'],
    ],
    'lantern-necropolis': [
      ['ghost-impact', 'Ghost impact', 'a hollow soul-flame hit with a whispery tail', 'soft 15 ms onset', '300–450 ms', 'hollow bell, airy whisper, cold shimmer', 'smooth 350 ms decay', '-9 dBFS peak'],
      ['lantern-guard', 'Lantern guard', 'a paper-and-bell defensive chime', '0 ms paper snap', '260–380 ms', 'paper rustle, small bell, low hum', 'quick 240 ms decay', '-9 dBFS peak'],
      ['bell-toll', 'Bell toll', 'a single distant temple bell with a long decay', '0 ms bell strike', '1800–2400 ms', 'bell fundamental, two overtones, air tail', 'long natural decay', '-10 dBFS peak'],
      ['soul-flame', 'Soul flame', 'a cold flame ignite with a soft rising wisp', 'soft 25 ms onset', '600–800 ms', 'cold flame whoosh, chime shimmer, airy tail', 'smooth 500 ms decay', '-10 dBFS peak'],
    ],
    'ochre-labyrinth': [
      ['stone-impact', 'Stone impact', 'a heavy stone crush with granular grit', '0 ms stone crunch', '260–380 ms', 'stone crunch, grit scatter, low thud', 'fast 240 ms decay', '-6 dBFS peak'],
      ['terracotta-guard', 'Terracotta guard', 'a clay brace with a short hollow ring', '0 ms clay clack', '220–320 ms', 'clay clack, hollow ring, dust settle', 'quick 200 ms decay', '-8 dBFS peak'],
      ['grit-burst', 'Grit burst', 'a short abrasive dust burst', '0 ms abrasive scrape', '240–340 ms', 'sand scrape, small pebbles, airy tail', 'fast 220 ms decay', '-9 dBFS peak'],
      ['fault-rumble', 'Fault rumble', 'a low tectonic rumble without a quake', 'soft 50 ms onset', '1000–1500 ms', 'low rumble, stone creak, dust tail', 'long natural decay', '-8 dBFS peak'],
    ],
    'dawn-prism-sanctum': [
      ['prism-impact', 'Prism impact', 'a bright crystalline hit with a clean refracting ring', '0 ms crystal crack', '260–380 ms', 'crystal crack, bright ring, short shimmer', 'fast 240 ms decay', '-6 dBFS peak'],
      ['light-guard', 'Light guard', 'a warm pearly barrier with a soft bell', 'gentle 20 ms swell', '400–600 ms', 'pearl hum, soft bell, airy release', 'smooth 350 ms decay', '-9 dBFS peak'],
      ['dawn-ray', 'Dawn ray', 'a focused beam release with a warm pressure wave', '0 ms beam onset', '600–800 ms', 'beam tone, warm pressure, sparkle tail', 'smooth 500 ms decay', '-8 dBFS peak'],
    ],
  };
  for (const map of MAPS) {
    for (const [slug, name, brief, transient, duration, layers, decay, peak] of mapSfx[map.id]) {
      addSfx({
        id: 'sfx/' + map.id + '/' + slug,
        name: map.name + ' · ' + name,
        requirement: 'REQ-SFX-MAP-' + map.id + '-' + slug.toUpperCase(),
        brief,
        transient,
        duration,
        layers,
        decay,
        peak,
        priority: map.id === 'cinder-terraces' || map.id === 'tideglass-lagoon' ? 'P1' : 'P2',
      });
    }
  }

  const uiSfx = [
    ['confirm', 'Confirm', 'a soft pearl click with a tiny rising chime', '0 ms click', '90–140 ms', 'pearl click, small chime', 'quick 80 ms decay', '-12 dBFS peak'],
    ['back', 'Back', 'a muted slate click with a short falling tone', '0 ms click', '80–130 ms', 'slate click, short falling tone', 'quick 70 ms decay', '-14 dBFS peak'],
    ['error', 'Error', 'a gentle low double-tone refusal without harshness', '0 ms low tone', '200–300 ms', 'two soft low tones, tiny noise edge', 'natural 180 ms decay', '-12 dBFS peak'],
    ['reward-reveal', 'Reward reveal', 'a bright ascending sparkle burst', '0 ms sparkle onset', '500–700 ms', 'ascending chimes, soft shimmer, air tail', 'smooth 450 ms decay', '-9 dBFS peak'],
    ['level-up', 'Level up', 'a warm rising three-note flourish', '0 ms first note', '700–900 ms', 'three warm chimes, soft pad', 'natural 600 ms decay', '-9 dBFS peak'],
    ['equip', 'Equip artifact', 'a metal-and-cloth equip click', '0 ms metal click', '160–220 ms', 'metal click, cloth settle, small ring', 'quick 140 ms decay', '-10 dBFS peak'],
    ['tab', 'Tab switch', 'a very short paper-and-glass swipe', '0 ms swipe', '70–110 ms', 'paper swipe, glass tick', 'quick 60 ms decay', '-16 dBFS peak'],
    ['notification', 'Notification', 'a small two-note bell ping', '0 ms bell', '220–320 ms', 'small bell, airy tail', 'natural 180 ms decay', '-13 dBFS peak'],
  ];
  for (const [slug, name, brief, transient, duration, layers, decay, peak] of uiSfx) {
    addSfx({
      id: 'sfx/ui/' + slug,
      name: 'UI · ' + name,
      requirement: 'REQ-SFX-UI-' + slug.toUpperCase(),
      brief,
      transient,
      duration,
      layers,
      decay,
      peak,
      priority: 'P2',
    });
  }

  const cinematic = [
    ['signature-cut-in', 'Signature cut-in', 'a short cinematic whoosh with a rising tonal swell and a clean stop on the card', 'soft 20 ms onset', '700–1000 ms', 'air whoosh, tonal swell, pearl sparkle', 'hard stop at the card beat', '-8 dBFS peak'],
    ['form-change', 'Form change', 'a layered transformation surge with a bell and a soft release', 'soft 30 ms onset', '900–1200 ms', 'rising air, bell, warm pressure release', 'smooth 600 ms decay', '-8 dBFS peak'],
    ['warden-transformation', 'Warden transformation', 'a heavy boss transformation with a low groan and a rising chorus-free swell', 'slow 60 ms onset', '1500–2000 ms', 'low stone groan, rising air, single deep bell', 'long natural decay', '-6 dBFS peak'],
    ['evolution-ascension', 'Evolution ascension', 'a bright ascending ascension flourish with a settled final chime', 'soft 20 ms onset', '1200–1600 ms', 'rising chimes, warm pad swell, final bell', 'natural 700 ms decay', '-8 dBFS peak'],
    ['victory-burst', 'Victory burst', 'a short celebratory sparkle burst over the victory sting', '0 ms sparkle', '500–700 ms', 'sparkle burst, soft air, no melody', 'smooth 450 ms decay', '-10 dBFS peak'],
    ['defeat-hold', 'Defeat hold', 'a quiet low settle tone under the defeat screen', 'soft 40 ms onset', '1000–1400 ms', 'low tone, airy pad, no melody', 'long natural decay', '-14 dBFS peak'],
  ];
  for (const [slug, name, brief, transient, duration, layers, decay, peak] of cinematic) {
    addSfx({
      id: 'sfx/cinematic/' + slug,
      name: 'Cinematic · ' + name,
      requirement: 'REQ-SFX-CINEMATIC-' + slug.toUpperCase(),
      brief,
      transient,
      duration,
      layers,
      decay,
      peak,
      priority: 'P2',
    });
  }
}


// ---------------------------------------------------------------------------
// Video (Flow) and R04 jewel reuse
// ---------------------------------------------------------------------------

async function buildVideo() {
  const previs = [
    ['video/gold-ultimate-beam-previs', 'Sacred Gold beam release previs (internal benchmark)', 'REQ-VFX-SABER-BENCHMARK', 'P3'],
    ['video/gold-vortex-and-charge-previs', 'Sacred Gold vortex and charge previs (internal benchmark)', 'REQ-VFX-SABER-BENCHMARK', 'P3'],
    ['video/pilot-foamcurl-duel-action-previs', 'Foamcurl private duel action previs', 'REQ-PET-water-foamcurl', 'P1'],
    ['video/pilot-bellshade-duel-action-previs', 'Bellshade private duel action previs', 'REQ-PET-ghost-bellshade', 'P1'],
  ];
  for (const [id, name, requirement, priority] of previs) {
    const pilotId = requirement.startsWith('REQ-PET-') ? requirement.slice('REQ-PET-'.length) : null;
    const art = pilotId
      ? 'Use the owner-bound named gallery master for this private fixed-camera duel study. Show a short idle, anticipation, contact and recovery at the same battle scale throughout.'
      : legacyArt(await loadLegacy(id));
    if (!art) throw new Error('Missing video art for ' + id);
    const refs = pilotId
      ? [masterRef('pets/pilot-rank-b/' + pilotId, 'Owner-approved named Pet master')]
      : [await archiveRef('01_REFERENCES/owner-saber/master-combat.png', 'Owner Saber benchmark', 'Internal composition and effect benchmark', 'reference/combat-composition')];
    addJob({
      id,
      name,
      category: 'video',
      mediaType: 'video',
      priority,
      status: 'optional-enhancement',
      requirementIds: [requirement],
      references: refs,
      aspectRatio: '16:9',
      resolution: '1920x1080 24fps',
      duration: '6–8 seconds',
      art,
      outputContract: 'MP4 H.264, 1920x1080, 24 fps, silent previs, no burned-in text or third-party footage.',
      processing: 'Trim to the authored beat, keep the fixed camera, extract three keyframes, and keep the provider master. Previs guides timing and staging; it does not establish a playable animation or a gameplay rule.',
      acceptance: [
        'One continuous fixed-camera shot with the approved composition.',
        'The approved character or benchmark identity is preserved in every frame.',
        'No cuts, UI, text, extra character or third-party footage.',
      ],
      rejection: 'Free camera, cuts, identity drift, UI, text, or third-party footage.',
      styleLock: id.includes('gold') ? 'Flow · Sacred Gold benchmark previs' : 'Flow · private duel previs',
      workflowNotes: id.includes('gold') ? 'Saber remains an internal benchmark and is not added to the commercial roster.' : 'Previs for the private rank-B pilot; not a playable skeletal clip.',
    });
  }
}

// The gallery governs visual identity. Move IDs and targets come from the actual bundle.
const tideLance = 'bird-water-tidewren-tide-lance';
const tideLanceAudition = 'existing/sfx/' + tideLance;
const combatColumns = ['anticipation', 'release', 'travel', 'contact', 'hold', 'recovery'];
const combatMaterials = {
  fire: ['ember ribbon, compact hot core, separated sparks', 'airy ignition, sharp crack, short cinder tail'],
  water: ['narrow water ribbon, specular crest and separate splash beads', 'wet flick, liquid contact, sparse droplets'],
  electric: ['branching current with a bright leading point', 'brief electrical buildup, dry snap and fast discharge'],
  ghost: ['translucent wisps and a broken spectral rim', 'hollow onset, low breath of air and fading resonance'],
  ground: ['stone facets with a low dust skirt', 'granular scrape, stone contact and settling grit'],
  light: ['prismatic glints with a pale rim and visible centre', 'bright onset, glass-like contact and fine chime tail'],
};
const slotPhases = {
  guard: 'Close around the protected recipient on application; separate the onset from a held shield.',
  skill: 'Use a short caster lead-in and one legible release.',
  signature: 'Give the release its own silhouette and longer accent than the primary skill.',
  ultimate: 'Separate buildup, release, arrival and dissipating tail; reserve the strongest accent for the confirmed effect.',
  fireZone: 'Tint the board while the committed Fire Zone is active. Place damage accents only at the affected Boss on confirmed ticks.',
};
const saberMoves = [
  {slot: 'normal', label: 'Đánh thường', source: 'reference/saber-nomal-attack', direction: 'Conceal the physical blade; use subtle pale wind pressure, compact contact and clear recovery.'},
  {slot: 'skill', label: 'Kỹ năng', source: 'reference/saber-skill', direction: 'Keep the blade concealed. Use the older poses only for movement; separate white-blue wind compression, release and contact.'},
  {slot: 'ultimate', label: 'Tuyệt kỹ', source: 'reference/saber-ultimate', direction: 'Start concealed, dissipate Invisible Air, reveal the complete weapon, charge and release in distinct beats, then return to concealment.'},
];

const audioProvider = 'Google Flow · Mondo Sónico dry SFX stem (export trial pending)';
const boardEffectCues = [];
const wardenReceiverCues = new Map();
const phaseSound = {
  anticipation: ['an inward gathering swell that stops just before the action', '350–800 ms'],
  release: ['a sharp outward sweep with a clearly audible leading edge', '180–360 ms'],
  contact: ['one compact contact transient with a fast material decay', '140–300 ms'],
  application: ['a soft closing accent on the benefiting recipient', '220–450 ms'],
  recovery: ['only the sparse receding tail after the attack', '350–700 ms'],
};

function singleCue({id, name, phrase, duration, trigger, requirements, priority, scope, paused, audition, references = []}) {
  return addJob({
    id, name, category: 'sfx', mediaType: 'audio', presentationRole: 'pet-combat-single-cue',
    provider: audioProvider, references, requirementIds: requirements, priority, duration, resolution: '48 kHz 24-bit mono',
    status: paused ? 'paused-owner-direction' : 'blocked-provider-capability',
    statusNote: 'The authorized account opened Mondo Sónico with Foley, SFX and Stems controls. Verify the single-stem export, permitted inputs and run cost before production.',
    art: sfxArt(phrase, 'one legible onset', duration, phrase, 'clean decay to silence', '-6 dBFS peak'),
    outputContract: 'One original dry sound in one mono 48 kHz WAV for this phase. Store its untouched provider export, job ID, digest and trim offsets. A multi-phase reel cannot satisfy this record.',
    processing: (audition ? 'Review retained audition ' + audition + ' first. Extract this exact phase only if it separates cleanly, then review the resulting WAV separately. ' : '') +
      'Request only this event on the Mondo Sónico SFX or Foley track and export its individual stem after checking the quoted cost. Qualify the first isolated file before any batch. Use only authorized inputs. Flow video can guide timing; retained footage with clean native sound has its own audition.',
    acceptance: [scope, 'Trigger once: ' + trigger + '. Check the phase in isolation, silence outside its envelope, mute and replay.'],
    rejection: 'A reel containing other phases, a stock sound, local synthesis, dialogue, a music bed or ambience.',
  });
}

function configureAudio(entry, requirements, priority, paused, references) {
  const deliverables = [];
  const saber = entry.petId === 'saber';
  const material = saber ? 'bright steel blade and taut gold wind' : combatMaterials[entry.element][1];
  for (const move of entry.moves) {
    const support = move.target && !['boss', 'enemy', 'enemies'].includes(move.target);
    const phases = move.slot === 'ultimate' ? ['anticipation', 'release', support ? 'application' : 'contact', 'recovery'] :
      move.slot === 'normal' ? ['release', 'contact'] : support ? ['release', 'application'] : ['anticipation', 'release', 'contact'];
    for (const phase of phases) {
      const key = move.skillId?.replace(entry.petId + '-', '') ?? move.slot;
      const row = {slot: move.slot, phase, ...(move.skillId ? {skillId: move.skillId} : {}), status: paused ? 'paused-owner-direction' : 'planned'};
      if (move.auditionId && ['release', 'contact'].includes(phase)) row.auditionId = move.auditionId;
      if (saber || entry.petId === 'bird-water-tidewren') {
        const [shape, duration] = phaseSound[phase];
        const subject = saber ? ({normal: 'a single close steel sword slash', skill: 'a focused blade-light sweep', ultimate: 'a charge of circling wind releasing a directed gold beam'})[move.slot] :
          move.label + ' (' + (move.effect ?? 'normal strike') + ')';
        const cue = singleCue({id: 'sfx/pet-cues/' + entry.petId + '/' + key + '-' + phase, name: entry.name + ' · ' + move.label + ' · ' + phase,
          references: saber ? references.filter(ref => ref.assetId === move.source) : references,
          phrase: subject + ' for ' + entry.name + ', ' + shape + ', ' + material, duration, requirements, priority, paused,
          scope: saber ? 'Audition in the dedicated private Saber timing scene.' : 'Check the accepted actor action and actual receiver in a published-ruleset fight.',
          trigger: saber ? move.label + ' ' + phase + ' marker in the private sheet choreography' :
            move.label + ' ' + phase + ' on the fresh authoritative action or its confirmed effect on ' + (move.target ?? 'opponent'), audition: row.auditionId});
        row.assetId = cue.id;
        row.status = cue.status;
      }
      deliverables.push(row);
    }
  }
  entry.audioDeliverables = deliverables;
}

function buildReceiverAudio() {
  for (const map of MAPS) {
    const boss = sharedRng.bosses.find(item => item.mapId === map.id);
    const pet = activePets.find(item => item.id === map.wardenId);
    const rows = [];
    for (const [phase, trigger, timbre] of [
      ['hp-hit', 'positive committed loss of Warden HP', 'one short body contact'],
      ['shield-hit', 'confirmed shield absorption on this Warden', 'a hollow, deflected contact'],
      ['phase-change', 'first transition into Warden phase two', 'a swelling transformation accent'],
      ['defeat', 'fresh authoritative defeat of this Warden', 'a weighted fall and final fading accent'],
    ]) {
      const cue = singleCue({id: 'sfx/wardens/' + boss.id + '/' + phase, name: map.warden + ' · ' + phase,
        phrase: timbre + ' for ' + map.warden + ', ' + combatMaterials[pet.element][1], duration: phase === 'phase-change' || phase === 'defeat' ? '450–850 ms' : '150–320 ms',
        trigger, scope: 'Review only on the receiving Warden in its own encounter.', requirements: ['REQ-WARDEN-' + map.id], priority: 'P2', paused: pet.id === 'fire-pyrecrown'});
      rows.push({phase, trigger, assetId: cue.id, status: cue.status});
    }
    wardenReceiverCues.set(boss.id, rows);
  }
  for (const [phase, sound] of Object.entries({
    'sword-damage': 'short board-edge metal tick for sword yield', 'heart-heal': 'rounded warm droplet',
    'shield-grant': 'soft glass barrier closure', 'mana-gain': 'a single light liquid plink', 'rage-gain': 'a short low pulse',
    'special-mana': 'two fused bright liquid textures', 'special-rage': 'a textured rising thump',
    'nature-cleanse': 'a dry leaf sweep', 'chill-armed': 'a fine ice-crystal latch',
    'chill-consumed': 'a short brittle ice release', 'astral-upgrade': 'a compact ascending glass shimmer',
  })) {
    const trigger = 'committed jewel feedback ' + phase + (phase === 'astral-upgrade' ? ' on its verified cell' :
      phase === 'chill-consumed' ? ' on shared consumption' : ' on its named seat; the row carries no cell coordinate');
    const cue = singleCue({id: 'sfx/board-effects/' + phase, name: 'Board · ' + phase, phrase: sound + ' from the jewel track',
      duration: '100–320 ms', requirements: ['REQ-VFX-BOARD'], priority: 'P2', trigger, scope: 'Verify against committed JewelFeedback. Keep board yield separate from actual Boss damage.'});
    boardEffectCues.push({phase, trigger, assetId: cue.id, status: cue.status});
  }
}

function combatMediaJobs(entry, dependencies, requirementIds, status, priority) {
  const {petId, name, moves} = entry;
  const [visualMaterial, soundMaterial] = petId === 'saber'
    ? ['gold blade edge, directional wind and compact sacred light', 'blade sweep, concentrated wind and beam crack']
    : combatMaterials[entry.element];
  const sequence = moves.map((move, i) => (i + 1) + '. ' + move.label +
    (move.skillId ? ' [' + move.skillId + ']' : '') + ' — ' + move.direction).join('\n');
  const references = dependencies.map(assetId => {
    const source = reuseBindings.find(row => row.id === assetId);
    if (!source?.sha256) throw Error('Unpinned combat source: ' + assetId);
    return {assetId, path: source.assetPath, sha256: source.sha256, label: source.label, role: 'Local visual comparison only. Keep private source pixels off the provider.'};
  });
  configureAudio(entry, requirementIds, priority, status === 'paused-owner-direction', references);
  const common = {dependsOn: dependencies, requirementIds, status, priority};
  const visual = addJob({
    ...common, ...(petId === 'saber' ? {
      status: 'blocked-owner-decision',
      statusNote: 'Private technical planning record. Follow the manual Saber collection for creative masters, then compose effects from the selected originals.',
    } : {}), id: 'vfx/pets/' + petId, name: name + ' · battle effects by move', category: 'vfx',
    provider: 'Gemini Image', presentationRole: 'pet-combat-vfx', references, referenceHandling: 'local-comparison',
    resolution: '1536x' + (256 * moves.length), aspectRatio: '6:' + moves.length, background: 'straight alpha',
    art: 'Create effects-only sprites for ' + name + '. ' + entry.scope + ' Visual material: ' + visualMaterial + '.\n' + sequence +
      '\nOne row per move in that exact order. Six columns: ' + combatColumns.join(', ') +
      '. Use empty transparent cells when the move has no travel or hold. Keep body animation on the character track.',
    outputContract: 'Straight-alpha PNG master, six 256 px columns. Export individual frames with move, phase, sequence, pivot and attachment in a slice map. Preserve the effect edge with padding.',
    processing: 'Attach anticipation to the caster, travel between committed anchors, hostile impact to the affected Boss or opponent and support to the actual recipient. Keep board cells in their own overlay. Reduce motion to contact or support only.',
    acceptance: [petId === 'saber' ? 'Render in the dedicated private Saber timing scene at 720p; verify blade, target, recovery and reduced motion.' : 'Render the separate phases in an actual battle at 720p. Check both actor positions, visible target, clean recovery and reduced motion.',
      petId === 'saber' ? 'Check target contact against the private scene marker and keep the study outside gameplay.' : 'Enemy contacts require committed damage or shield absorption. Full-screen video and a flattened character plate cannot qualify as runtime VFX.'],
    rejection: 'Merged body, board or HUD artwork, an invented target, a clipped trail, or an opaque cell background.',
  });
  const audio = addJob({
    ...common, id: 'sfx/pets/' + petId, name: name + ' · original battle sounds by move', category: 'sfx',
    mediaType: 'audio', references, provider: 'Planning brief', presentationRole: 'pet-combat-sfx-brief',
    status: status === 'paused-owner-direction' ? status : 'blocked-dependency',
    statusNote: 'Planning brief only. Review each independently identified WAV. A reel cannot approve this kit.',
    duration: 'See individual phase deliveries.',
    art: 'Plan separate original sounds for ' + name + '. ' + entry.scope + ' Sound material: ' + soundMaterial + '.\n' + sequence +
      '\nIndividual deliveries:\n' + entry.audioDeliverables.map(row => [row.slot, row.phase, row.assetId ?? 'planned', row.status].join(' / ')).join('\n'),
    outputContract: 'Tracking parent only. Every move and phase needs its own reviewable WAV, provider receipt and event check.',
    processing: 'Audition the existing named sources first. Require separate phase records before intake. Text-only standalone original audio is the default route.',
    acceptance: ['Evaluate each move and phase separately. The parent stays a planning brief regardless of an uploaded reel.'],
    rejection: 'A multi-phase recording used as evidence for individual phase approvals.',
  });
  entry.production = {vfx: visual.id, sfx: audio.id};
}

function buildCombatPresentation() {
  const saber = {petId: 'saber', name: 'Saber · Hạng S', scope: 'Private owner-sheet study. Reconcile existing gold slash, blade glow, vortex, R02 beam, impact, motes and original Flow vortex sound before commissioning missing phases. No published gameplay kit or damage binding.',
    moves: saberMoves, availability: 'private-study'};
  combatMediaJobs(saber, saberMoves.map(move => move.source), ['REQ-VFX-SABER-BENCHMARK'], 'required-generation', 'P0');
  combatPresentationQueue.push(saber);

  const priorityPets = ['bird-water-tidewren', ...privateStandbys.map(pose => pose.petId).filter(id => id !== 'bird-water-tidewren')];
  function ranked(pet) {
    if (priorityPets.includes(pet.id)) return priorityPets.indexOf(pet.id);
    if (pet.sourceCategory === 'map_regular') return 100;
    return pet === icarus || pet.id === 'fire-pyrecrown' ? 80 : 50;
  }
  for (const pet of [...activePets].sort((a, b) => ranked(a) - ranked(b))) {
    const kit = sharedRng.pets.find(item => item.id === pet.id);
    const moves = [{slot: 'normal', label: 'Normal attack', direction: 'Anchor the ' + pet.name + ' strike to the normal action contact frame; separate release, opponent contact and short recovery.'}];
    for (const slot of KIT_SLOTS.filter(key => kit[key])) {
      const id = kit[slot];
      const ability = sharedRng.skills.find(skill => skill.id === id);
      const {kind, target} = ability.effect;
      const label = ability.displayName ?? ability.name ?? id.replace(pet.id + '-', '').split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
      moves.push({slot, skillId: id, label, effect: kind, target, direction: slotPhases[slot] + ' Show ' + effectVisuals[kind] + ' (' + target + ').',
        ...(id === tideLance ? {auditionId: tideLanceAudition, playVerification: {
          status: 'verified', label: 'Âm Tide Lance · một lần ở phiên bản trận 4 (44bf06bc)',
          sourceRevision: '44bf06bc249133c47f0a9e790c8c6c08021031fc', sha256: 'c856781ffebdab406e9fe685071a92e0d03d4748bd3fd848cb5c8659c7d8f4c0',
        }} : {})});
    }
    const entry = {petId: pet.id, name: pet.name, scope: rankLabel(pet) + ', ' + elementOf(pet).name + ', ' + bodyPlanOf(pet) + '. Base form only.',
      source: bundlePaths.shared, element: pet.element, form: 'base', moves};
    if (FORM_PETS.has(pet.id)) {
      entry.formBindings = [0, 1, 2].map(i => {
        const form = formSkills(pet.id, i);
        return {id: form.id, unlockLevel: form.unlockLevel, source: pet.id === 'fire-coalwhisk' ? bundlePaths.shared : bundlePaths.duel,
          overrides: Object.fromEntries(KIT_SLOTS.filter(slot => form[slot] && form[slot] !== kit[slot]).map(slot => [slot, form[slot]]))};
      });
    }
    const map = MAPS.find(map => map.wardenId === pet.id);
    const identity = map ? 'bosses/' + map.id + '-' + pet.name.toLowerCase() + '-key-art' :
      pet === icarus ? 'pets/limited-s/icarus' : identityId(pet);
    entry.identity = identity;
    if (pet.sourceCategory === 'map_regular') {
      entry.availability = MISSING_IDENTITY;
    } else {
      const paused = pet === icarus || map?.id === 'cinder-terraces';
      entry.availability = paused ? 'paused-owner-direction' : 'named-source-review';
      combatMediaJobs(entry, [identity], ['REQ-PET-' + pet.id], paused ? 'paused-owner-direction' : 'required-generation', ranked(pet) < 50 ? 'P1' : 'P2');
    }
    combatPresentationQueue.push(entry);
  }
}

function addReferenceReuse() {
  addReuse({
    id: 'reference/duel-board-contact-review', label: 'Foamcurl and Bellshade · board at contact and recovery',
    path: '13_PROCESSED/duel-board-yield/r01/fully-clear-before-after.jpg',
    sha256: '1e49cbab01d6b42c195d436f2d82497aa2ce1e8d4d4e65cf618bfc6028330dbb',
    mediaType: 'image', provider: 'Private Aetheria browser capture', status: 'historical-reference',
    requirementIds: ['REQ-SKILL-water-foamcurl-tide-lance'], notes: 'Matched 720p Aetheria play captures. Timing review only.',
  });
  addReuse({id: tideLanceAudition, label: 'Tidewren · Tide Lance · original Flow SFX audition', mediaType: 'audio',
    path: '12_SFX/' + tideLance + '/r01/tidewren-tide-lance.wav', sha256: 'c856781ffebdab406e9fe685071a92e0d03d4748bd3fd848cb5c8659c7d8f4c0',
    requirementIds: ['REQ-PET-bird-water-tidewren', 'REQ-SKILL-' + tideLance], status: 'reuse-review', provider: 'Google Flow · Omni 1.2 Flash',
    notes: 'Private named cue. Original audio at 3.32–5.62 s, 48 kHz stereo PCM, 2.30 s. Release and contact are separate audible events. Review before binding.'});
  addReuse({id: 'reference/' + tideLance + '-flow', label: 'Tidewren · Tide Lance · original provider export', mediaType: 'video',
    path: '12_SFX/' + tideLance + '/r01/provider-original.mp4', sha256: '37199ec24c0de21af3e3160ac5b489bf0fdf9f6a67f11ba4ded5c94572a9b0a7',
    requirementIds: ['REQ-SKILL-' + tideLance], status: 'historical-reference', provider: 'Google Flow · Omni 1.2 Flash',
    notes: 'Source of the named audio audition. The timing slate and generated bird are private reference only.'});
  addReuse({
    id: 'reference/saber-vortex-provider-audio', path: '13_PROCESSED/video-gold-vortex/r01/provider-audio.wav',
    label: 'Saber vortex study · original Flow audio', requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
    provider: 'Google Flow · Golden wind vortex VFX clip', mediaType: 'audio', status: 'reuse-review',
    sha256: 'bdd173063ebd082e1adfb439434cba8d0cc590dec69cf236364ed60f402eca47',
    notes: 'Full stereo PCM extraction from the retained provider video for the private Saber motion reference.',
  });
  for (const pose of privateStandbys) {
    const pet = activePets.find(candidate => candidate.id === pose.petId);
    if (!pet?.concept || pet.concept.sha256 !== pose.sourceSha256) {
      throw Error('Private standby does not match its named identity: ' + pose.petId);
    }
    addReuse({
      id: 'existing/standby/' + pet.id, path: pose.file, sha256: pose.sha256,
      label: pet.name + ' private standby pose', requirementIds: ['REQ-PET-' + pet.id],
      provider: 'Extracted from the named gallery original', mediaType: 'image', status: 'reuse-review',
      presentationRole: 'private-standby', notes: 'Single transparent 384px pose for private battle review. Action and release acceptance remain open.',
    });
  }
  const references = [
    ['combat-composition', 'master-combat.png', 'REQ-UI-ARENA'],
    ['combat-top-hud', 'combat_top_hud.png', 'REQ-UI-COMBAT-HUD'],
    ['combat-multiplayer', 'combat_multiplayer_kit.png', 'REQ-UI-MULTIPLAYER-HUD'],
    ['combat-status-icons', 'combat_status_icons.png', 'REQ-UI-STATUS-ICONS'],
    ['combat-skill-cards', 'combat_skill_cards.png', 'REQ-UI-SKILL-CARDS'],
    ...['saber-idle', 'saber-master-frame', 'saber-nomal-attack', 'saber-skill', 'saber-ultimate']
      .map(name => [name, name + '.png', 'REQ-VFX-SABER-BENCHMARK']),
  ];
  for (const [id, file, requirement] of references) {
    addReuse({ id: 'reference/' + id, path: '01_REFERENCES/owner-saber/' + file, label: file,
      requirementIds: [requirement], mediaType: 'image', notes: 'Owner-supplied binding reference. Reference use only.' });
  }
  for (const [slug, filename, sha256] of [
    ['golden-aura', 'vfx-golden-aura', 'fbca36b8dc46e6f116307f1bdc1c4c564fca25e558bc726b09e17a87e16a0042'],
    ['sword-glow', 'vfx-sword-glow', '289683491a7f469be788d47c76254650f2335958f3fba261e37dd5821071307c'],
  ]) {
    addReuse({
      id: 'reference/saber-' + slug + '-r02', path: '16_REVISIONS/' + filename + '/r02-original.png',
      label: 'Rank S Saber · ' + slug + ' · R02', requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
      provider: 'Retained private art revision', mediaType: 'image', sha256,
      status: 'historical-reference', notes: 'Local playback study. Preserve the original and its visible source mark.',
    });
  }
  addReuse({
    id: 'reference/saber-beam-r01', path: '09_VFX/vfx-ultimate-beam-and-impact/r01-original.png',
    label: 'Rank S Saber · Meshy beam and impact · R01', requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
    provider: 'Meshy nano-banana-pro', mediaType: 'image',
    sha256: '23fdec6d8b26884f4e1a8587088dd4ac128dd42bd011e91000bd72587dfb6050',
    status: 'historical-reference', notes: 'Task 01a23c48-86fd-758b-bc2f-b6a08962d238. Retained private timing study; final margins and resolution require revision.',
  });
  for (const [version, file, label, sha256] of [
    ['source', 'provider-original.png', 'provider master', '687b203640ad36f3cdfc6fac08f21b42ad5a344176b410de0616e468b8517ec4'],
    ['sheet', 'delivery-1920x1080.png', '1920×1080 review sheet', '271c023a2d995a5744cd63ebbb703be73040f2c6e1808ede00324dc85639c6ab'],
    ['beam', 'beam.png', 'beam layer', '5a76dc78466dfd15965df0823edc1d181a79c0749a4a3cb0e8e093b44f3fb25a'],
    ['impact', 'impact.png', 'impact layer', 'c426e23cfe1e246e101c1923f5786f7864051de416189f1d949552af46a7ca02'],
    ['motes', 'motes.png', 'mote layer', 'ffd649dcbda048983e36a5fa45af687617a9cb301e73cae1f3086fe99b93f091'],
  ]) {
    addReuse({
      id: 'reference/saber-release-r02-' + version,
      path: '09_VFX/vfx-ultimate-beam-and-impact/r02/' + file,
      label: 'Rank S Saber · R02 · ' + label, requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
      provider: 'Gemini Images / Hydrogen High', mediaType: 'image', sha256,
      status: 'historical-reference',
      notes: 'Private release timing study. The native sheet and mote region retain the visible provider mark.',
    });
  }
  for (const [extension, provider, mediaType, sha256] of [
    ['kra', 'Krita', 'source-project', '516b2e049af6bcaa4497b33b26a7486ea14084b326ed8a987001ba0faba65fa0'],
    ['blend', 'Blender', 'source-project', '73535edac6a8187f54c5b99be2d38041b9735127abdfd22e330d875f5a5841ca'],
    ['mp4', 'Blender', 'video', 'a70d41e28be724d17712f324a3b69af8753b9d53c38d780668b228e804e6f70d'],
  ]) {
    const filename = 'saber-effects-r02.' + extension;
    addReuse({
      id: 'reference/saber-release-r02-' + extension, path: '09_VFX/vfx-ultimate-beam-and-impact/r02/' + filename,
      label: 'Rank S Saber · ' + filename, requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
      provider, mediaType, sha256, status: 'historical-reference',
      notes: 'Private R02 effects study with retained provider marks. The native editor sources and render were reopened and verified.',
    });
  }
  for (const [id, filename, editor, sha256] of [
    ['saber-beam-layers', 'gold-beam-layers-r01.kra', 'Krita', '2741e4d01fe40fac2fe5ef4605075678baa73477336924ca4842527b77894bef'],
    ['saber-beam-template', 'gold-beam-template-r01.blend', 'Blender', '7fa8e64c66682f60945d6d228e9082d57cddaa8e7ef3b6dd79c14f500a34c005'],
  ]) {
    addReuse({
      id: 'reference/' + id, path: '09_VFX/vfx-ultimate-beam-and-impact/' + filename,
      label: 'Saber · ' + editor + ' · ' + filename, requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
      provider: editor, mediaType: 'source-project', sha256, status: 'historical-reference',
      notes: 'Editable private study made from the retained Meshy R01 original. Download and open locally.',
    });
  }
  const candidates = [
    ['brand/title-logo', '04_UI/brand-logo/r01-original.png', '5f7353d757a9f2b4941e8d38cf3ee36ed653f94a322da72900036ef48458a16a'],
    ['ui/main-lobby', '04_UI/ui-lobby/r01-original.png', '764754605cb2b8b901084c5ce80d56bad4c293e9430f46618f118608e78d789f'],
    ['ui/adventure-world-map', '04_UI/adventure-world-map/r01-original.png', '69f630db78c03b1469646898524f5bfc9439519a2953388949d334b3fbb5f0b4'],
    ['ui/combat-board-frame', '13_PROCESSED/ui-combat-board-frame/r02/preview.png', 'c5103efaa22a83885822232860b2973531c59491d3794c8f0182f58ac39e922d'],
    ['audio/title-theme', '11_MUSIC/music-title/r01-original.mp3', '7d82e7d182b65dcac73b28d2c078053c86f75601fbe76997d6906d8a1868bd2e'],
    ['audio/main-lobby-theme', '11_MUSIC/music-lobby/r01-original.mp3', '95f25b16c4d42cde48800707fae7ef9717ecbe88a0d23c2d3bce187a57094ba0'],
    ['vfx/gold-standby-aura-and-ground-circle', '09_VFX/vfx-golden-aura/r01-original.png', '91b373470d28ce3efe5714e764e14fdae9a87d474d10c1eb3b5bd2424fb35fee'],
    ['vfx/gold-slash-and-normal-impact', '09_VFX/vfx-sword-glow/r01-original.png', '7b516cca299ec8f74d2013d03bbdcbafed79cb2d34839c0c2c428a1266867f5b'],
    ['video/gold-vortex-and-charge-previs', '10_VIDEOS/video-gold-vortex/r01-original.mp4', 'f95d3f3cc7a113e15cabdea4615a2e97fd452cb1fc2b5beb7a6a9721d0c37b78'],
    ...MAPS.slice(2).map(map => ['maps/' + map.id + '-battle-backdrop', '07_MAPS/map-' + map.id + '-battle/r01-original.png', map.battleSourceSha256]),
  ];
  for (const [id, file, sha256] of candidates) {
    const job = jobs.find(entry => entry.id === id);
    if (!job) throw new Error('Missing fallback job ' + id);
    const candidateId = 'existing/' + id;
    addReuse({ id: candidateId, path: file, label: job.name + ' existing candidate', requirementIds: job.requirementIds,
      mediaType: job.mediaType, status: 'reuse-review', sha256,
      provider: 'Retained private factory output',
      notes: id.startsWith('maps/')
        ? 'Full original pinned for the private browser combat background. Source marks and owner review status are retained.'
        : 'Private factory generation awaits owner review. Review against the job contract before spending on a replacement.' });
    job.reuseCandidate = candidateId;
    job.reuseJustification = 'Review existing candidate ' + exactPath(file) + ' first. Generate only if it cannot meet this contract.';
  }
}

const JEWELS = [
  ['REQ-JEWEL-STRIKE', 'Strike (sword)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_sword.png'],
  ['REQ-JEWEL-MANA', 'Mana', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_mana.png'],
  ['REQ-JEWEL-RAGE', 'Rage', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_rage.png'],
  ['REQ-JEWEL-VITALITY', 'Vitality (heart)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_heart.png'],
  ['REQ-JEWEL-AEGIS', 'Aegis (shield)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_shield.png'],
  ['REQ-JEWEL-SOUL', 'Soul (special)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_special.png'],
  ['REQ-JEWEL-NATURE', 'Nature (advanced wood)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_wood_leaf.png'],
  ['REQ-JEWEL-FROST', 'Frost (advanced ice)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_ice_snowflake.png'],
  ['REQ-JEWEL-ASTRAL', 'Astral (advanced light)', 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/WaveD4/Icons/gem_light_star.png'],
];

async function buildJewels() {
  for (const [requirement, name, assetPath] of JEWELS) {
    addReuse({
      id: 'jewels/' + assetPath.split('/').pop().replace('.png', '').replace('gem_', ''),
      path: assetPath,
      label: name + ' approved R04 jewel sprite',
      requirementIds: [requirement],
      mediaType: 'image',
      notes: 'Owner-approved R04 sprite retained byte-for-byte; no new jewel generation.',
    });
  }
  addReuse({ id: 'jewels/r04-runtime-atlas',
    path: 'apps/unity-client/Assets/Aetheria/Features/PetArena/Presentation/Resources/FunctionalTiles/FunctionalGems.png',
    label: 'R04 runtime atlas', requirementIds: ['REQ-JEWEL-R04-SOURCE'],
    mediaType: 'image', sha256: '679fb26a1d43bcabe7071324aa83c43b8101d864c0de6e90e3f29bfe5dfaa162',
    notes: 'Natural row IDs: sword, mana, rage, heart, shield, special. Reserve row IDs: nature, frost, astral.' });
  for (const [id, file, sha256] of [
    ['r04-natural-master', 'provider-master.png', 'a1d1264705632fb709bb6c95032a1676eef8f59dee229d58acd8a768c20a3ad1'],
    ['r04-reserve-master', 'reference-jewels.png', '26fe604af853af4606216d359117dbc022cba4e59ece7a9f8f0dde858057a588'],
  ]) {
    addReuse({ id: 'jewels/' + id, path: 'artifacts/private-workspace/r04-jewels/' + file, label: 'Exact R04 ' + id,
      requirementIds: ['REQ-JEWEL-R04-SOURCE'], mediaType: 'image', sha256,
      notes: 'Owner-approved immutable private source. Restore from approved storage when absent. Use the retained shipped sprite and its ID without any replacement generation.' });
  }

}

// ---------------------------------------------------------------------------
// Runtime-generated presentation (explicitly documented, no asset)
// ---------------------------------------------------------------------------

function addRuntimeRequirements() {
  const runtime = [
    ['REQ-BOARD-TILE-STATES', 'Board selection, invalid swap, clear, fall, refill and recovery', 'Use committed board events and the existing R04 sprites. Apply highlight, alpha, transform and reduced-motion transition on each affected cell. Preserve a visible stationary board during notices.', 'Unity board state machine and pooled overlays'],
    ['REQ-UI-SOLO-HUD', 'Solo combat HUD', 'Compose mirrored resource and status strips, board, allied Pet and one opponent plus illustrated cards. Suppress the cooperative seat rail in solo.', 'Unity assembled combat modules'],
    ['REQ-UI-COOP-HUD', 'Four-seat cooperative combat HUD', 'Compose one opposing Boss, one active Pet, four vertical allied portraits with mini HP, and the shared board. Bind active, reconnecting and defeated states to committed seat state.', 'Unity assembled combat modules'],
    ['REQ-COMBAT-CUT-IN', 'Playable Ultimate and Boss Form Change cut-ins', 'Use approved static character portrait or phase art in the committed-event overlay with reduced motion, retained timing and sigil fallback. An authored playable character intro requires approved 2.5D art and synchronized pose, VFX and sound cues, plus skip, reduced motion, fallback and packaged timing review. Flow remains motion previs. Icarus route approval and H1–H4 precede admission.', 'Unity CombatCutIn'],
    ['REQ-BOARD-MULTIPLIER-BADGES', 'Board multiplier badges (x2–x8)', 'A UI badge above each multiplied jewel, rendered from the committed multiplier value. Numerals are runtime text; they never obscure the jewel symbol or eat pointer input.', 'Unity UI badge over the jewel sprite'],
    ['REQ-COMBAT-COMBO-TEXT', 'Combo and cascade popups', 'Floating combo count and cascade text driven by committed combat events, using the approved combat typography.', 'Unity runtime text with the approved number style'],
    ['REQ-UI-COUNTDOWN', 'Turn countdown numeral', 'Numeric countdown from the committed 15-second deadline, displayed without a resource-name label. The authoritative timer remains server-owned.', 'Unity runtime text bound to the committed deadline'],
    ['REQ-UI-HUD-STATES', 'Active glow and defeated grayscale', 'Active-turn rim glow, defeated grayscale and disabled states applied by a UI shader/material, not by extra art variants.', 'Unity UI shader/material state'],
    ['REQ-UI-STATUS-TOOLTIPS', 'Status tooltips', 'Localised tooltip text for each committed status, shown on hover/focus from the status icon kit.', 'Unity runtime tooltip + localisation table'],
  ];
  for (const [id, label, notes, renderer] of runtime) {
    addRequirement({ id, kind: 'runtime', label, source: 'MVP presentation contract', presentation: 'runtime', notes, runtime: { renderer, notes } });
  }
}


// ---------------------------------------------------------------------------
// Prompt contract
// ---------------------------------------------------------------------------

function composePrompt(job) {
  if (job.saberManual || job.referenceHandling === 'local-review-only') return job.art;
  if (job.status === MISSING_IDENTITY) {
    return [job.statusNote, 'Gallery: ' + GALLERY, job.ownerDecision, 'Shared morphology and prior drafts are insufficient for named identity production.'].join('\n');
  }
  if (job.status === 'reuse-only') {
    return [
      'REUSE CONTRACT', 'Asset ID: ' + job.id, job.art, job.outputContract,
      'Requirements: ' + job.requirementIds.join(', '),
      'Source: ' + job.destination, 'Audition: ' + job.processing,
      'Acceptance criteria:', ...job.acceptance.map(item => '  - ' + item),
      'Reject if: The source digest differs, the cue masks another event, or its timing is unclear.',
      'Priority: ' + job.priority,
    ].join('\n');
  }
  if (job.mediaType === 'audio') {
    return [
      job.art, '', 'PRODUCTION CONTRACT', 'Asset ID: ' + job.id,
      'Requirements: ' + job.requirementIds.join(', '),
      ...(job.references.length ? ['Local comparison only (keep these private sources off the provider):', ...job.references.map(referenceLine)] : []),
      'Production route: ' + job.provider, 'Duration: ' + job.duration,
      'Technical output: ' + job.outputContract, 'Processing: ' + job.processing,
      'Acceptance criteria:', ...job.acceptance.map(item => '  - ' + item),
      'Reject if: ' + job.rejection, 'Delivery: ' + job.destination, 'Priority: ' + job.priority,
    ].join('\n');
  }
  const refs = job.references.length
    ? job.references.map(referenceLine).join('\n')
    : '  none — this job must be generated from the prompt alone.';
  const deps = job.dependsOn.length
    ? job.dependsOn.map(id => '  - ' + id).join('\n')
    : '  none.';
  const acceptance = job.acceptance.map(item => '  - ' + item).join('\n');
  const owner = (job.ownerDecision ? '\nOwner decision required: ' + job.ownerDecision : '') + (job.status === 'paused-owner-direction' ? '\nOwner direction: production remains paused.' : '');
  return [
    job.art.trim(),
    '',
    job.referenceHandling === 'local-comparison' ? 'PRODUCTION CONTRACT — submit the art brief alone. Inspect pinned sources locally; external upload is outside this brief.' : 'PRODUCTION CONTRACT — paste this whole text and attach exactly the listed references in a fresh ' + job.provider + ' conversation.',
    'Asset ID: ' + job.id,
    'Requirements: ' + job.requirementIds.map(id => id + ' (' + requirementById.get(id).label + ')').join('; '),
    'Purpose: ' + job.name + ' — ' + (job.reuseJustification ?? 'required for the Aetheria: Soulbound Full MVP presentation'),
    'Provider / media type: ' + job.provider + ' / ' + job.mediaType,
    ...(job.mediaType === 'music' ? ['Use Gemini Pro Create music, instrumental. Shared original motif: scale degrees 1–4, answered by 3–2–1, a two-beat call and a two-beat answer. Request an identifiable edit point with a clear tail. Download the original MP3. The WAV format, duration and loop are local delivery specifications.'] : []),
    ...(job.mediaType === 'video' ? ['Use Google Flow with the listed stills. This is a private motion study. Keep its unmodified video master; the target resolution and trim below are local delivery specs.'] : []),
    ...(job.status === 'blocked-provider-capability' ? ['Production hold: an authorized route for isolated, clean audio is still unqualified. Do not submit this as a music prompt or use video ambience containing music or voice.'] : []),
    job.referenceHandling === 'local-comparison' ? 'References (local comparison only):' : 'References (attach exactly these, in this order):',
    refs,
    'Required approved dependencies (do not start before these are owner-approved in the dashboard):',
    deps,
    'Aspect ratio: ' + job.aspectRatio + ' · Resolution/duration: ' + (job.duration ? job.resolution + ' · ' + job.duration : job.resolution),
    'Technical output: ' + job.outputContract,
    'Background / alpha: ' + (job.background ?? 'not applicable'),
    'Processing after download: ' + job.processing,
    'Acceptance criteria:',
    acceptance,
    'Reject if: ' + job.rejection,
    'Production disposition: ' + job.status + '. ' + (job.reuseJustification ??
      (job.status === 'optional-enhancement' ? 'The existing runtime route meets the MVP requirement; produce this only if it improves review or readability.' :
        'Produce this deliverable when the listed prerequisites and any owner hold are resolved.')) + owner,
    'Source filename → destination: ' + job.sourceFile + ' → ' + job.destination,
    'Priority: ' + job.priority,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Validation and coverage
// ---------------------------------------------------------------------------

const STATUSES = new Set([MISSING_IDENTITY, 'required-generation', 'approved-reuse', 'optional-enhancement', 'blocked-owner-decision', 'blocked-dependency', 'blocked-provider-capability', 'blocked-atlas-qualification', 'reuse-only', 'paused-owner-direction', 'out-of-scope']);
const CATEGORY_ORDER = ['pets', 'bosses', 'maps', 'ui', 'brand', 'vfx', 'items', 'sfx', 'audio', 'video'];

function validate() {
  const problems = [];
  const jobIds = new Set(jobs.map(job => job.id));
  const reuseIds = new Set(reuseBindings.map(binding => binding.id));
  const destinations = new Map();

  for (const requirement of requirements) {
    const bound = Boolean(requirement.runtime?.renderer) || requirement.assetIds.some(id =>
      reuseIds.has(id) || jobs.some(job => job.id === id && job.status !== 'optional-enhancement'));
    if (!bound) problems.push('Unbound requirement: ' + requirement.id + ' — ' + requirement.label);
  }

  for (const job of jobs) {
    if (job.status === MISSING_IDENTITY) {
      if (job.provider || job.references.length || job.art || !job.ownerDecision) problems.push('Invalid gallery hold: ' + job.id);
    } else {
      if (!job.art || job.art.length < 120) problems.push('Missing art: ' + job.id);
      const prompt = composePrompt(job);
      if (job.status !== 'reuse-only' && prompt.length < 700) problems.push('Prompt too short (' + prompt.length + '): ' + job.id);
      if (prompt.length > 25000) problems.push('Prompt too long (' + prompt.length + '): ' + job.id);
      const routeMarkers = job.status === 'reuse-only' ? ['REUSE CONTRACT', 'Source:', 'Audition:']
        : job.mediaType === 'audio' ? ['PRODUCTION CONTRACT', 'Technical output:', 'Duration:']
        : ['PRODUCTION CONTRACT', job.referenceHandling === 'local-comparison' ? 'References (local comparison only)' : 'References (attach exactly these'];
      if (job.saberManual) {
        const expectedKind = job.mediaType === 'video' ? 'OWNER_VIDEO_GENERATION' : 'OWNER_IMAGE_GENERATION';
        if (job.saberManual.assignment !== expectedKind || !job.saberManual.correction || !job.saberManual.purpose || !job.references.length ||
            !job.outputContract || !job.acceptance.length || /artifacts\/|assets\/creative\/|REQ-VFX-/.test(prompt)) {
          problems.push('Incomplete manual Saber brief or local metadata in provider prompt: ' + job.id);
        }
      } else if (job.referenceHandling === 'local-review-only') {
        if (job.references.length || !job.dependsOn.length || !job.outputContract || !job.acceptance.length) {
          problems.push('Text-only provider brief requires local review dependencies and an output contract: ' + job.id);
        }
      } else {
        for (const marker of [...routeMarkers, 'Asset ID:', 'Acceptance criteria:', 'Reject if:', 'Priority:']) {
          if (!prompt.includes(marker)) problems.push('Prompt missing "' + marker + '": ' + job.id);
        }
      }
    }
    if (!STATUSES.has(job.status)) problems.push('Unknown status ' + job.status + ': ' + job.id);
    if (!job.requirementIds.length) problems.push('No requirement: ' + job.id);
    for (const requirementId of job.requirementIds) {
      if (!requirementById.has(requirementId)) problems.push('Unknown requirement ' + requirementId + ': ' + job.id);
    }
    for (const dependency of job.dependsOn) {
      if (!jobIds.has(dependency) && !reuseIds.has(dependency)) problems.push('Unknown dependency ' + dependency + ': ' + job.id);
    }
    for (const reference of job.references) {
      if (!/^(artifacts|assets)\/[a-zA-Z0-9_./-]+$/.test(reference.path) || reference.path.split('/').some(part => !part || part === '.' || part === '..')) {
        problems.push('Bad reference path ' + reference.path + ': ' + job.id);
      }
      if (reference.assetId && !job.dependsOn.includes(reference.assetId)) problems.push('Unbound reference dependency: ' + job.id);
      if (checkLocal && !reference.library && !exists(referenceFile(reference.path))) problems.push('Missing local input: ' + reference.path);
      if (!reference.label || !reference.role) problems.push('Reference lacks label/role: ' + job.id);
    }
    for (const hex of job.palette) {
      if (!/^#[0-9a-fA-F]{6}$/.test(hex)) problems.push('Bad palette ' + hex + ': ' + job.id);
    }
    if (destinations.has(job.destination)) problems.push('Duplicate destination ' + job.destination + ': ' + job.id + ' and ' + destinations.get(job.destination));
    destinations.set(job.destination, job.id);
    const segments = job.id.split('/');
    if (segments.length < 2 || segments.length > 8 || !segments.every(segment => /^[a-z0-9][a-z0-9_-]{0,63}$/.test(segment))) {
      problems.push('Invalid asset id: ' + job.id);
    }
  }

  const coreCueCount = jobs.filter(job => job.category === 'sfx' &&
    !job.presentationRole?.startsWith('pet-combat-') && !job.id.startsWith('sfx/ui/') && !job.id.startsWith('sfx/cinematic/')).length;
  const baselineJobs = jobs.filter(job => !job.presentationRole?.startsWith('pet-combat-') &&
    (!job.saberManual || job.id === 'video/saber-ultimate-intro-previs'));
  if (baselineJobs.length !== 406 || coreCueCount !== 35) problems.push('Creative catalog or core combat SFX budget changed');
  if (activePets.length !== 55 || wardens.length !== 6 || MAPS.length !== 6) problems.push('Unexpected active roster or map dimensions');
  if (new Set(reuseBindings.map(reuse => reuse.id)).size !== reuseBindings.length) problems.push('Duplicate reuse ID');
  for (const reuse of reuseBindings) {
    if (jobIds.has(reuse.id)) problems.push('Reuse and generation share asset ID ' + reuse.id);
    if (reuse.status === 'approved-reuse' && !/^[a-f0-9]{64}$/.test(reuse.sha256 ?? '')) problems.push('Approved reuse lacks a SHA-256 pin: ' + reuse.id);
  }
  if (ARTIFACTS.map(([id]) => id).sort().join(',') !== functional.artifacts.map(artifact => artifact.id).sort().join(',')) {
    problems.push('Artifact job IDs drifted from the canonical bundle');
  }

  // Cycle detection over job dependencies.
  const visiting = new Set();
  const done = new Set();
  const byId = new Map(jobs.map(job => [job.id, job]));
  function visit(id, trail) {
    if (done.has(id) || !byId.has(id)) return;
    if (visiting.has(id)) {
      problems.push('Dependency cycle: ' + [...trail, id].join(' -> '));
      return;
    }
    visiting.add(id);
    for (const dependency of byId.get(id).dependsOn) visit(dependency, [...trail, id]);
    visiting.delete(id);
    done.add(id);
  }
  for (const job of jobs) visit(job.id, []);

  if (problems.length) {
    console.error('Creative catalog validation failed with ' + problems.length + ' problem(s):');
    for (const problem of problems.slice(0, 80)) console.error(' - ' + problem);
    process.exitCode = 1;
    throw new Error('Catalog invalid');
  }
}

async function validateLocalGallery(coverage) {
  const gallery = referenceFile(GALLERY);
  const html = await readFile(gallery, 'utf8');
  const data = html.match(/\bconst DATA\s*=\s*(\[[^\n]+\]);/);
  if (!data) throw new Error('Review gallery card list unavailable');
  const cards = new Map(JSON.parse(data[1]).map(card => [card.id, card]));
  const sources = coverage.reuse.filter(asset => asset.mediaType === 'image' &&
    (asset.id.startsWith('pets/') || asset.id.startsWith('bosses/') || asset.presentationRole === 'shared-morphology'));
  for (const asset of sources) {
    const shared = asset.presentationRole === 'shared-morphology';
    const petId = asset.requirementIds.find(requirement => requirement.startsWith('REQ-PET-'))?.slice('REQ-PET-'.length);
    const galleryId = shared ? asset.id.slice('reference/'.length) : petId;
    const card = cards.get(galleryId);
    const section = shared ? 'shared_race_base' : petByCreativeId.get(petId)?.sourceCategory;
    if (!card || card.section !== section || !asset.sha256 || asset.sha256 !== card.sha ||
      !/^[a-z0-9_-]+\/[a-z0-9_-]+\.png$/.test(card.src) ||
      sha(await readFile(path.join(path.dirname(gallery), card.src))) !== asset.sha256) {
      throw new Error('Review gallery identity or source digest mismatch: ' + asset.id);
    }
  }
}

function productionOrder() {
  const byId = new Map(jobs.map(job => [job.id, job]));
  const depth = new Map();
  function depthOf(id, seen = new Set()) {
    if (!byId.has(id)) return 0;
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    let value = 0;
    for (const dependency of byId.get(id).dependsOn) value = Math.max(value, depthOf(dependency, seen) + 1);
    depth.set(id, value);
    return value;
  }
  return [...jobs]
    .map(job => ({
      job,
      depth: depthOf(job.id),
      // Owner-priority studies with retained references have no production job to wait for.
      wave: job.priority === 'P0' ? (job.presentationRole === 'pet-combat-vfx' ? 0 : job.presentationRole === 'pet-combat-single-cue' ? 1 : 2)
        : job.presentationRole?.startsWith('pet-combat-') && job.id.includes('/bird-water-tidewren') ? 3 : 4,
      first: job.priority === 'P0' && job.dependsOn.every(id => !byId.has(id)),
    }))
    .sort((a, b) => a.wave - b.wave ||
      (a.wave === 3 && b.wave === 3 ? Number(b.job.id.includes('/tide-lance-')) - Number(a.job.id.includes('/tide-lance-')) : 0) || Number(b.first) - Number(a.first) || a.depth - b.depth
      || (PRIORITY_ORDER[a.job.priority] ?? 9) - (PRIORITY_ORDER[b.job.priority] ?? 9)
      || CATEGORY_ORDER.indexOf(a.job.category) - CATEGORY_ORDER.indexOf(b.job.category)
      || a.job.id.localeCompare(b.job.id))
    .map(({ job, depth: level }, index) => ({ assetId: job.id, order: index + 1, depth: level, priority: job.priority, status: job.status }));
}

function buildCoverage() {
  const order = productionOrder();
  const orderByAsset = new Map(order.map(entry => [entry.assetId, entry]));
  const assets = jobs.map(job => ({
    id: job.id,
    kind: job.status === MISSING_IDENTITY ? 'identity-hold' : job.status === 'reuse-only' ? 'reuse-task' : 'generation',
    path: 'assets/creative/' + job.id,
    name: job.name,
    category: job.category,
    mediaType: job.mediaType,
    provider: job.provider,
    priority: job.priority,
    status: job.status,
    ...(job.reuseCandidate ? { reuseCandidate: job.reuseCandidate } : {}),
    ...(job.cells ? { cells: job.cells } : {}),
    ...(job.atlasQualification ? { atlasQualification: job.atlasQualification } : {}),
    ...(job.presentationRole ? { presentationRole: job.presentationRole } : {}),
    ...(job.referenceHandling ? { referenceHandling: job.referenceHandling } : {}),
    ...(job.saberManual ? { saberManual: job.saberManual, rejection: job.rejection } : {}),
    requirementIds: job.requirementIds,
    dependsOn: job.dependsOn,
    references: job.references.map(reference => ({ ...reference, assetId: reference.assetId ?? null })),
    sourceFile: job.status === MISSING_IDENTITY ? null : job.sourceFile,
    destination: job.status === MISSING_IDENTITY ? null : job.destination,
    order: orderByAsset.get(job.id)?.order ?? null,
    depth: orderByAsset.get(job.id)?.depth ?? null,
  }));
  const reuse = reuseBindings.map(binding => ({
    id: binding.id,
    kind: 'reuse',
    path: binding.assetPath,
    name: binding.label,
    mediaType: binding.mediaType,
    provider: binding.provider,
    status: binding.status,
    requirementIds: requirements.filter(requirement => requirement.assetIds.includes(binding.id)).map(requirement => requirement.id),
    sha256: binding.sha256,
    notes: binding.notes,
    ...(binding.presentationRole ? { presentationRole: binding.presentationRole } : {}),
  }));

  const byCategory = {};
  const byMediaType = {};
  const byStatus = {};
  const byPriority = {};
  for (const job of jobs) {
    byCategory[job.category] = (byCategory[job.category] ?? 0) + 1;
    byMediaType[job.mediaType] = (byMediaType[job.mediaType] ?? 0) + 1;
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1;
    byPriority[job.priority] = (byPriority[job.priority] ?? 0) + 1;
  }

  return {
    schemaVersion: 2,
    product: 'Aetheria: Soulbound',
    scope: 'Full MVP — menu-driven 2.5D match-3 RPG; static Main Lobby; fixed-camera 2.5D combat',
    sources: {
      gallery: GALLERY,
      roster: 'specs/pet-arena/wave-a-canonical-roster-v1.json',
      skills: 'config/gameplay/arena8-coop-functional-v2.candidate.json',
      coalwhiskForms: 'config/gameplay/arena8-coop-shared-rng-v1.candidate.json',
      foamcurlForms: 'config/gameplay/private/pet-b-duel.candidate.json',
      wardens: 'config/gameplay/candidates/warden-response.json',
      composition: 'artifacts/asset-factory/01_REFERENCES/owner-saber/master-combat.png',
      catalog: 'specs/pet-arena/mvp-creative-catalog.md',
    },
    counts: {
      requiredJobs: jobs.filter(job => job.status !== 'optional-enhancement').length,
      catalogJobs: jobs.length,
      generationJobs: jobs.filter(job => job.status !== 'reuse-only' && job.status !== MISSING_IDENTITY).length,
      identityHolds: jobs.filter(job => job.status === MISSING_IDENTITY).length,
      reuseTasks: jobs.filter(job => job.status === 'reuse-only').length,
      coreCombatSfxSlots: 35,
      reuseAssets: reuse.length,
      approvedReuseAssets: reuse.filter(asset => asset.status === 'approved-reuse').length,
      reuseReviewAssets: reuse.filter(asset => asset.status === 'reuse-review').length,
      historicalReferences: reuse.filter(asset => asset.status === 'historical-reference').length,
      requirements: requirements.length,
      unboundRequirements: requirements.filter(requirement => requirement.presentation !== 'runtime' && requirement.assetIds.length === 0).length,
      runtimePresentations: requirements.filter(requirement => requirement.presentation === 'runtime').length,
      blockedJobs: jobs.filter(job => /^blocked-|^paused-/.test(job.status)).length,
      byCategory,
      byCategoryAndMediaType: Object.fromEntries(Object.keys(byCategory).map(category => [category, Object.fromEntries(Object.keys(byMediaType).map(media => [media, jobs.filter(job => job.category === category && job.mediaType === media).length]).filter(([, count]) => count))])),
      byMediaType,
      byStatus,
      byPriority,
    },
    saberManual: saberManualReview,
    combatPresentation: {
      phases: combatColumns,
      layers: {
        caster: 'Anticipation and release follow the actor socket of the actual move.',
        travel: 'Use only for a move with authored travel. Clip or omit for self, ally or instantaneous effects.',
        bossContact: 'Place the move-specific impact at the confirmed opponent; apply one layer per committed target. Support stays at the actual recipient.',
        board: {vfx: 'vfx/board-jewel-effects', sfx: ['sfx/board/selection', 'sfx/board/swap', 'sfx/board/invalid-swap', 'sfx/board/match-clear', 'sfx/board/cascade', 'sfx/board/fall-refill'], effects: boardEffectCues,
          skillEffects: [{skillId: 'pet-v3-fire-icarus-fire-zone', phase: 'hold', status: 'paused-owner-direction',
            vfx: 'vfx/fire-combat-kit', trigger: 'Committed active Fire Zone tints the board as a whole. Damage-over-time is received by the Boss; no jewel is remapped.'}],
          binding: 'Anchor the clear, cascading and refill passes to the affected board cells and their committed step. An actor strike alone never alters the board.'},
      },
      wardens: MAPS.map(map => {
        const boss = sharedRng.bosses.find(entry => entry.mapId === map.id);
        return {bossId: boss.id, receiverCues: wardenReceiverCues.get(boss.id), mapId: map.id, source: bundlePaths.shared, phase2Targets: boss.phase.attackTargets,
          phases: [WARDEN_ATTACKS[map.id].phase1, WARDEN_ATTACKS[map.id].phase2],
          ...(boss.formSkills ? {formSkillIds: boss.formSkills.map(skill => skill.id)} : {}),
          telegraphVfx: 'bosses/' + map.id + '-' + map.warden.toLowerCase() + '-telegraph-vfx',
          binding: 'Draw the telegraph on the threatened seats, then resolve a separate contact only on affected targets. Transform once at the committed phase transition.'};
      }),
      queue: combatPresentationQueue,
    },
    kitBindings: activePets.flatMap(pet => {
      const base = allKits.get(pet.id);
      const shared = sharedRng.pets.find(entry => entry.id === pet.id);
      const kits = [{ formId: 'base', source: bundlePaths.functional, kit: base },
        { formId: 'base', source: bundlePaths.shared, kit: shared }];
      if (FORM_PETS.has(pet.id)) {
        for (const index of [0, 1, 2]) {
          const kit = formSkills(pet.id, index);
          kits.push({ formId: kit.id, source: pet.id === 'fire-coalwhisk' ? bundlePaths.shared : bundlePaths.duel, kit });
        }
      }
      return kits.map(({ formId, source, kit }) => ({ petId: pet.id, formId, source,
        slots: Object.fromEntries(KIT_SLOTS.filter(slot => kit[slot]).map(slot => [slot, kit[slot]])) }));
    }),
    requirements: requirements.map(requirement => ({
      id: requirement.id,
      kind: requirement.kind,
      label: requirement.label,
      source: requirement.source,
      ...(['skill', 'warden-skill'].includes(requirement.kind) ? { effects: requirement.effects ?? skillEvidence.get(requirement.source) } : {}),
      presentation: requirement.presentation,
      assetIds: requirement.assetIds,
      ...(requirement.runtime ? { runtime: requirement.runtime } : {}),
      ...(requirement.notes ? { notes: requirement.notes } : {}),
    })),
    assets,
    reuse,
    productionOrder: order,
    exclusions: [
      { status: 'out-of-scope', ids: roster.pets.filter(pet => pet.rosterState !== 'ACTIVE').map(pet => pet.id), reason: 'Six gated Off-rate S candidates' },
      { status: 'out-of-scope', reason: 'Walkable Plaza, cinematics, day/dusk plates and mandatory rigs or turnarounds' },
    ],
  };
}

// ---------------------------------------------------------------------------
// Emit and prune
// ---------------------------------------------------------------------------

const OBSOLETE_PATTERNS = [
  /^pets\/(families|map-regular|pilot-rank-b|standard-s)\/[a-z0-9-]+-anim-sheet$/,
  /^pets\/pilot-rank-b\/[a-z0-9-]+-battle-standby$/,
  /^pets\/evolution\/[a-z0-9-]+$/,
  /^pets\/map-regular\/water-foamcurl(-[a-z-]+)?$/,
  /^pets\/pilot-rank-b\/fire-coalwhisk-actions$/,
  /^pets\/standard-s\/[a-z]+-card-portrait$/,
  /^pets\/standard-s\/[a-z]+-skill-sheet$/,
  /^ui\/evolution-and-summoning-stage$/,
  /^items\/combat-status-icons-kit$/,
  /^audio\/defeat-dusk-standalone-cue$/,
  /^audio\/victory-and-defeat-stings$/,
  /^bosses\/[a-z0-9-]+-key-art$/,
  /^pets\/families\/(dragon|bird)-[a-z]+-[a-z]+$/,
  /^pets\/race-bases\/[a-z0-9-]+$/,
  /^pets\/pilot-rank-b\/[a-z0-9-]+-skill-sheet$/,
  /^sfx\/[a-z0-9/-]+$/,
  /^pets\/(?:families|map-regular|pilot-rank-b|standard-s)\/[a-z0-9-]+-(portrait|idle)$/,
  /^maps\/[a-z0-9-]+-selection-key-art$/,
  /^ui\/pet-arena-screen$/,
];

async function walkAssetRecords(directory, relative = '') {
  const results = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const next = relative ? relative + '/' + entry.name : entry.name;
    if (exists(path.join(directory, entry.name, 'asset.json'))) results.push(next);
    else results.push(...await walkAssetRecords(path.join(directory, entry.name), next));
  }
  return results;
}

function jobMeta(job) {
  if (job.status === MISSING_IDENTITY) {
    return {
      category: job.category, mediaType: job.mediaType, priority: job.priority, provider: null,
      productionStatus: job.status, requirementIds: job.requirementIds, dependsOn: [], references: [],
      statusNote: job.statusNote, ownerDecision: job.ownerDecision,
    };
  }
  return {
    category: job.category,
    mediaType: job.mediaType,
    priority: job.priority,
    provider: job.provider,
    aspectRatio: job.aspectRatio,
    resolution: job.resolution,
    ...(job.duration ? { duration: job.duration } : {}),
    ...(job.background ? { background: job.background } : {}),
    styleLock: job.styleLock,
    palette: job.palette,
    references: job.references,
    workflowNotes: job.workflowNotes,
    checklist: job.acceptance,
    requirementIds: job.requirementIds,
    requirement: job.requirementIds[0]?.split('-').slice(0, 2).join('-') ?? 'mvp',
    dependsOn: job.dependsOn,
    productionStatus: job.status,
    outputContract: job.outputContract,
    processing: job.processing,
    sourceFile: job.sourceFile,
    destination: job.destination,
    reuseJustification: job.reuseJustification,
    ...(job.ownerDecision ? { ownerDecision: job.ownerDecision } : {}),
    ...(job.statusNote ? { statusNote: job.statusNote } : {}),
    ...(job.reuseCandidate ? { reuseCandidate: job.reuseCandidate } : {}),
    ...(job.cells ? { cells: job.cells } : {}),
    ...(job.atlasQualification ? { atlasQualification: job.atlasQualification } : {}),
    ...(job.presentationRole ? { presentationRole: job.presentationRole } : {}),
    ...(job.referenceHandling ? { referenceHandling: job.referenceHandling } : {}),
    ...(job.saberManual ? { saberManual: job.saberManual, rejection: job.rejection } : {}),
  };
}

async function writeJobs() {
  let changed = 0;
  let created = 0;
  for (const job of jobs) {
    const directory = path.join(creativeRoot, job.id);
    const file = path.join(directory, 'asset.json');
    const baseline = composePrompt(job);
    const meta = jobMeta(job);
    await mkdir(directory, { recursive: true });
    await withAssetWrite(directory, async () => {
      const existing = exists(file) ? await readJson(file) : null;
      const oldBaseline = existing?.baselinePrompt ?? existing?.prompt;
      const override = existing?.baselinePrompt && existing.prompt !== oldBaseline;
      const isChanged = !existing || oldBaseline !== baseline || existing.name !== job.name || JSON.stringify(existing.meta) !== JSON.stringify(meta);
      if (!isChanged) return;

      const record = {
        image: null, uploads: [], sync: null, ownerComments: [], review: { status: 'pending', at: null, note: null },
        ...existing,
        name: job.name,
        prompt: override ? existing.prompt : baseline,
        ...(existing?.baselinePrompt ? { baselinePrompt: baseline } : {}),
        revision: randomUUID(),
        updatedAt: new Date().toISOString(),
        revisionHistory: existing ? [...(existing.revisionHistory ?? []), {
          revision: existing.revision, updatedAt: existing.updatedAt, review: existing.review ?? null,
          promptSha256: sha(existing.prompt), catalogPromptSha256: sha(oldBaseline), mediaSha256: existing.image?.sha256 ?? null,
        }] : [],
        meta,
      };
      await archiveRevision(directory, existing);
      await writeAtomic(file, JSON.stringify(record, null, 2) + '\n');
      if (existing) changed += 1;
      else created += 1;
    });
  }
  return { changed, created };
}

async function pruneObsolete() {
  const removed = [];
  if (!exists(creativeRoot)) return removed;
  const existing = await walkAssetRecords(creativeRoot);
  const keep = new Set(jobs.map(job => job.id));
  for (const relative of existing) {
    if (keep.has(relative)) continue;
    if (!OBSOLETE_PATTERNS.some(pattern => pattern.test(relative))) continue;
    const file = path.join(creativeRoot, relative, 'asset.json');
    const record = await readJson(file);
    const entries = await readdir(path.dirname(file));
    if (entries.length !== 1 || record.image || record.baselinePrompt || record.ownerComments?.length || record.review?.status === 'approved') continue;
    await unlink(file);
    removed.push(relative);
  }
  return removed;
}

function printReport(coverage) {
  const c = coverage.counts;
  console.log('Aetheria creative catalog');
  console.log('  catalog jobs    : ' + c.catalogJobs + ' (' + c.generationJobs + ' generation, ' + c.identityHolds + ' identity holds, ' + c.reuseTasks + ' reuse tasks)');
  console.log('  reuse assets    : ' + c.reuseAssets);
  console.log('  requirements    : ' + c.requirements + ' (' + c.runtimePresentations + ' runtime, ' + c.unboundRequirements + ' unbound)');
  console.log('  blocked/paused  : ' + c.blockedJobs);
  console.log('  by status       : ' + JSON.stringify(c.byStatus));
  console.log('  by category     : ' + JSON.stringify(c.byCategory));
  console.log('  by media type   : ' + JSON.stringify(c.byMediaType));
  console.log('  by priority     : ' + JSON.stringify(c.byPriority));
}

async function main() {
  for (const pet of activePets) {
    const requirement = addRequirement({ id: 'REQ-PET-' + pet.id, kind: 'pet', label: pet.name + ' (' + pet.element + ' ' + (pet.bodyPlan ?? 'pet') + ')', source: pet.id });
    requirement.notes = 'Catalog rank ' + pet.catalogRank + ', summon rarity ' + pet.summonRarity + ', presentation class ' + pet.presentationPowerClass + '.';
  }
  const skillIds = new Set();
  for (const pet of activePets) {
    for (const bundle of [functional, sharedRng]) {
      const kit = bundle.pets.find(entry => entry.id === pet.id);
      if (!kit) throw new Error('No kit for ' + pet.id);
      for (const key of ['skill', 'signature', 'ultimate', 'guard', 'fireZone']) if (kit[key]) skillIds.add(kit[key]);
    }
  }
  for (const petId of ['fire-coalwhisk', 'water-foamcurl']) {
    for (let index = 1; index < 3; index += 1) {
      const form = formSkills(petId, index);
      if (form) for (const key of ['skill', 'signature', 'ultimate', 'guard']) if (form[key]) skillIds.add(form[key]);
    }
  }
  for (const skillId of [...skillIds].sort()) {
    addRequirement({ id: 'REQ-SKILL-' + skillId, kind: 'skill', label: skillName(skillId), source: skillId });
  }
  for (const petId of ['fire-coalwhisk', 'water-foamcurl']) {
    for (let index = 0; index < 3; index += 1) {
      addRequirement({ id: 'REQ-FORM-' + petId + '-form-' + (index + 1), kind: 'form', label: petByCreativeId.get(petId).name + ' Form ' + ['I', 'II', 'III'][index], source: formSkills(petId, index).id });
    }
  }
  for (const map of MAPS) {
    addRequirement({ id: 'REQ-MAP-' + map.id, kind: 'map', label: map.name + ' battle environment', source: map.id });
    const boss = sharedRng.bosses.find(entry => entry.mapId === map.id);
    addRequirement({ id: 'REQ-WARDEN-' + map.id, kind: 'warden', label: map.warden + ' Warden combat presentation', source: boss.id });
    addRequirement({ id: 'REQ-MAP-SELECTION-' + map.id, kind: 'map-selection', label: map.name + ' menu and encounter crop', source: map.id });
    for (const phase of [1, 2]) addRequirement({ id: 'REQ-WARDEN-FORM-' + boss.id + '-' + phase, kind: 'warden-form', label: map.warden + ' Form ' + phase, source: boss.id + ':phase-' + phase });
    for (const skill of boss.formSkills ?? []) {
      const requirement = addRequirement({ id: 'REQ-BOSS-SKILL-' + skill.id, kind: 'warden-skill', label: skill.id, source: skill.id });
      requirement.effects = [{ ...skill, source: bundlePaths.shared }];
    }
  }
  const uiRequirements = [
    ['REQ-UI-MAIN-LOBBY', 'Main Lobby screen'],
    ['REQ-UI-ADVENTURE', 'Adventure world map'],
    ['REQ-UI-ENCOUNTER', 'Encounter selection'],
    ['REQ-UI-ARENA', 'Pet Arena screen'],
    ['REQ-UI-COOP-LOBBY', 'Cooperative Boss lobby'],
    ['REQ-UI-COLLECTION', 'Pet collection and detail'],
    ['REQ-UI-EVOLUTION', 'Evolution screen'],
    ['REQ-UI-SUMMONING', 'Approved recruitment/summoning'],
    ['REQ-UI-SKILL-TRAINING', 'Skill training'],
    ['REQ-UI-INVENTORY', 'Inventory and Artifact equipment'],
    ['REQ-UI-SETTINGS', 'Settings'],
    ['REQ-UI-REWARD', 'Reward flow'],
    ['REQ-UI-VICTORY', 'Victory screen'],
    ['REQ-UI-DEFEAT', 'Defeat screen'],
    ['REQ-UI-STATES', 'Loading, error, empty and reconnect states'],
    ['REQ-UI-COMBAT-HUD', 'Combat top HUD'],
    ['REQ-UI-MULTIPLAYER-HUD', 'Multiplayer portrait rail'],
    ['REQ-UI-STATUS-ICONS', 'Status icons'],
    ['REQ-UI-SKILL-CARDS', 'Illustrated skill cards'],
    ['REQ-UI-BOARD', '8x8 board frame'],
    ['REQ-UI-PROFILE', 'Profile and currency rails'],
    ['REQ-UI-NAV', 'Navigation icons'],
    ['REQ-UI-RARITY', 'Rarity card frames'],
    ['REQ-UI-COMMON', 'Common UI components'],
    ['REQ-UI-TYPOGRAPHY', 'Reward tray and number typography'],
    ['REQ-UI-TITLE', 'Title screen'],
    ['REQ-UI-BRAND-LOGO', 'Title wordmark'],
    ['REQ-UI-LOADING', 'Loading screen'],
    ['REQ-UI-BRAND-ICON', 'Launcher icon'],
  ];
  for (const [id, label] of uiRequirements) addRequirement({ id, kind: 'ui', label, source: 'specs/pet-arena/mvp-creative-catalog.md',
    ...(id === 'REQ-UI-ARENA' ? { presentation: 'runtime', runtime: { renderer: 'Unity assembled combat modules', notes: MAP_COMPOSITION } } : {}) });
  const vfxRequirements = [
    ...MAPS.map(map => ['REQ-VFX-ELEMENT-' + map.element, ELEMENT[map.element].name + ' elemental combat kit']),
    ['REQ-VFX-BOARD', 'Board clear, selection and multiplier VFX'],
    ['REQ-VFX-FORM-CHANGE', 'Form-change transformation VFX'],
    ['REQ-VFX-SABER-BENCHMARK', 'Rank S Saber private motion and Sacred Gold effects'],
  ];
  for (const [id, label] of vfxRequirements) addRequirement({ id, kind: 'vfx', label, source: 'specs/pet-arena/mvp-creative-catalog.md' });
  const itemRequirements = [
    ...ARTIFACTS.map(([id, name]) => ['REQ-ARTIFACT-' + id, name]),
    ['REQ-CURRENCY-COINS', 'Coins'],
    ['REQ-CURRENCY-ENERGY', 'Energy'],
    ['REQ-CURRENCY-LUMINOUS-STONE', 'Luminous Stone'],
    ['REQ-CURRENCY-DIAMOND', 'Diamond'],
    ['REQ-MATERIAL-ARTIFACT-UPGRADE', 'Artifact upgrade materials'],
    ['REQ-MATERIAL-SKILL-UPGRADE', 'Skill upgrade materials'],
    ['REQ-PROGRESSION-EXP', 'Pet experience'],
    ['REQ-PROGRESSION-ACHIEVEMENT', 'Achievement Points'],
    ['REQ-EMBLEM-ELEMENT', 'Element seals'],
    ['REQ-EMBLEM-RARITY', 'Power-class crests'],
  ];
  const economySources = {
    'REQ-MATERIAL-SKILL-UPGRADE': 'apps/platform-api/src/features/coop/modules/skills/application/service.ts',
    'REQ-MATERIAL-ARTIFACT-UPGRADE': 'apps/platform-api/src/features/pets/modules/wave-a-artifacts/application/service.ts',
  };
  for (const [id, label] of itemRequirements) addRequirement({ id, kind: 'item', label,
    source: economySources[id] ?? (id.startsWith('REQ-CURRENCY-') ? 'specs/pet-arena/mvp-wave-a.md' : bundlePaths.functional) });
  for (const [id, label] of JEWELS.map(([id], index) => [id, ['Strike', 'Mana', 'Rage', 'Vitality', 'Aegis', 'Soul', 'Nature', 'Frost', 'Astral'][index] + ' jewel'])) {
    addRequirement({ id, kind: 'jewel', label, source: 'owner-approved R04 sheets' });
  }
  addRequirement({ id: 'REQ-JEWEL-R04-SOURCE', kind: 'jewel', label: 'Approved R04 jewel source sheet', source: 'owner-approved R04 sheets' });
  const musicRequirements = [
    ...MUSIC_LOOPS.map(([, name, id]) => [id, name]),
    ...MAPS.map(map => ['REQ-MUSIC-MAP-' + map.id, map.name + ' exploration loop']),
    ...MAPS.map(map => ['REQ-MUSIC-WARDEN-' + map.id, map.warden + ' Warden theme']),
    ['REQ-MUSIC-VICTORY', 'Victory sting'],
    ['REQ-MUSIC-DEFEAT', 'Defeat sting'],
  ];
  for (const [id, label] of musicRequirements) addRequirement({ id, kind: 'music', label, source: 'specs/pet-arena/mvp-creative-catalog.md' });
  for (const map of MAPS) addRequirement({ id: 'REQ-AMBIENCE-' + map.id, kind: 'ambience', label: map.name + ' ambience', source: map.id });
  for (const [slug, name] of UNIVERSAL_SFX) addRequirement({ id: 'REQ-SFX-UNIVERSAL-' + slug.toUpperCase(), kind: 'sfx', label: 'Universal · ' + name, source: 'specs/pet-arena/mvp-creative-catalog.md' });
  const mapSfxSlugs = {
    'cinder-terraces': ['FIRE-IMPACT', 'KILN-GUARD', 'HEAT-SURGE'],
    'tideglass-lagoon': ['WATER-IMPACT', 'PEARL-SHIELD', 'TIDEGLASS-CHIME', 'CURRENT-SURGE'],
    'stormcoil-fields': ['ELECTRIC-IMPACT', 'COPPER-GUARD', 'COIL-DISCHARGE', 'THUNDER-ROLL'],
    'lantern-necropolis': ['GHOST-IMPACT', 'LANTERN-GUARD', 'BELL-TOLL', 'SOUL-FLAME'],
    'ochre-labyrinth': ['STONE-IMPACT', 'TERRACOTTA-GUARD', 'GRIT-BURST', 'FAULT-RUMBLE'],
    'dawn-prism-sanctum': ['PRISM-IMPACT', 'LIGHT-GUARD', 'DAWN-RAY'],
  };
  for (const map of MAPS) {
    for (const slug of mapSfxSlugs[map.id]) addRequirement({ id: 'REQ-SFX-MAP-' + map.id + '-' + slug, kind: 'sfx', label: map.name + ' · ' + slug.toLowerCase().replace(/-/g, ' '), source: 'specs/pet-arena/mvp-creative-catalog.md' });
  }
  for (const [slug, name] of [['CONFIRM', 'Confirm'], ['BACK', 'Back'], ['ERROR', 'Error'], ['REWARD-REVEAL', 'Reward reveal'], ['LEVEL-UP', 'Level up'], ['EQUIP', 'Equip'], ['TAB', 'Tab'], ['NOTIFICATION', 'Notification']]) {
    addRequirement({ id: 'REQ-SFX-UI-' + slug, kind: 'sfx', label: 'UI · ' + name, source: 'specs/pet-arena/mvp-creative-catalog.md' });
  }
  for (const [slug, name] of [['SIGNATURE-CUT-IN', 'Signature cut-in'], ['FORM-CHANGE', 'Form change'], ['WARDEN-TRANSFORMATION', 'Warden transformation'], ['EVOLUTION-ASCENSION', 'Evolution ascension'], ['VICTORY-BURST', 'Victory burst'], ['DEFEAT-HOLD', 'Defeat hold']]) {
    addRequirement({ id: 'REQ-SFX-CINEMATIC-' + slug, kind: 'sfx', label: 'Cinematic · ' + name, source: 'specs/pet-arena/mvp-creative-catalog.md' });
  }
  addRuntimeRequirements();

  // Build every job.
  for (const pet of activePets) {
    if (pet.sourceCategory === 'map_legendary' || pet.sourceCategory === 'limited_event_gacha') continue;
    const identity = buildIdentity(pet);
    await buildPetDependents(pet, identity);
    await buildPublishedForms(pet, identity);
  }
  for (const warden of wardens) await buildWarden(warden);
  await buildIcarus();
  await buildMaps();
  await buildUi();
  await buildVfx();
  for (const skillId of skillIds) {
    const kit = activePets.find(pet => skillId.startsWith(pet.id + '-') || ['guard', 'skill', 'signature', 'ultimate', 'fireZone'].some(slot => allKits.get(pet.id)?.[slot] === skillId));
    const requirement = requirementById.get('REQ-SKILL-' + skillId);
    if (!kit) throw new Error('No Pet binding for ' + skillId);
    bind(requirement.id, 'vfx/' + kit.element + '-combat-kit');
    requirement.notes = 'Unity maps the committed target and typed effect to elemental textures, shared particles and shader state. ' + skillCue(skillId) +
      '. Use caster-charge at anticipation, directed-release only for authored hostile travel or direction, target-impact on committed hostile contact, and support-aura at the benefiting actor. An Ultimate composes these named cells with runtime particles and authored timings. Persistent effects use status icons. Reduced motion holds a low-opacity static marker.';
  }
  bind('REQ-SKILL-pet-v3-fire-icarus-fire-zone', 'vfx/fire-combat-kit');
  requirementById.get('REQ-SKILL-pet-v3-fire-icarus-fire-zone').notes += ' The Fire Zone board tint is driven by the committed zone state and remaps no jewel.';
  await buildItems();
  await buildJewels();
  await buildMusic();
  await buildAmbience();
  await buildSfx();
  buildBoardAudio();
  await buildVideo();
  for (const job of saberManualJobs) addJob(job);
  addReferenceReuse();
  buildCombatPresentation();
  buildReceiverAudio();
  for (const id of ['ui/combat-top-hud', 'ui/combat-status-icons', 'ui/combat-skill-cards', 'ui/combat-board-frame']) {
    bind('REQ-UI-ARENA', id);
    bind('REQ-UI-SOLO-HUD', id);
    bind('REQ-UI-COOP-HUD', id);
  }
  bind('REQ-UI-COOP-HUD', 'ui/combat-multiplayer-kit');

  validate();
  const coverage = buildCoverage();
  if (reportOnly) {
    printReport(coverage);
    return;
  }
  if (checkOnly) {
    let drift = 0;
    if (!exists(coveragePath)) {
      console.error('Missing ' + path.relative(root, coveragePath));
      process.exitCode = 1;
    } else {
      const actual = await readFile(coveragePath, 'utf8');
      if (actual !== JSON.stringify(coverage, null, 2) + '\n') {
        console.error('Coverage matrix is stale. Run node scripts/creative-catalog.mjs.');
        process.exitCode = 1;
        drift += 1;
      }
    }
    for (const job of jobs) {
      const file = path.join(creativeRoot, job.id, 'asset.json');
      if (!exists(file)) { console.error('Missing asset record: ' + job.id); process.exitCode = 1; drift += 1; continue; }
      const record = JSON.parse(await readFile(file, 'utf8'));
      if ((record.baselinePrompt ?? record.prompt) !== composePrompt(job) || record.name !== job.name || JSON.stringify(record.meta) !== JSON.stringify(jobMeta(job))) {
        console.error('Stale asset record: ' + job.id);
        process.exitCode = 1;
        drift += 1;
      }
    }
    for (const recordId of await walkAssetRecords(creativeRoot)) {
      if (!jobs.some(job => job.id === recordId)) {
        const record = await readJson(path.join(creativeRoot, recordId, 'asset.json'));
        if (record.meta?.requirementIds?.length && !OBSOLETE_PATTERNS.some(pattern => pattern.test(recordId))) {
          console.error('Unexpected catalog job: ' + recordId);
          process.exitCode = 1;
          drift += 1;
        }
      }
    }
    if (checkLocal) {
      await validateLocalGallery(coverage);
      for (const reuse of reuseBindings) {
        const file = referenceFile(reuse.assetPath);
        if (!exists(file)) {
          console.error('Unavailable retained reuse source: ' + reuse.assetPath);
          process.exitCode = 1;
          drift += 1;
        } else if (reuse.sha256 && sha(await readFile(file)) !== reuse.sha256) {
          console.error('Reuse source hash drift: ' + reuse.assetPath);
          process.exitCode = 1;
          drift += 1;
        }
      }
    }
    if (!drift) console.log('Creative catalog is current: ' + jobs.length + ' catalog jobs, ' + reuseBindings.length + ' reuse assets, ' + requirements.length + ' requirements.');
    return;
  }
  const { changed, created } = await writeJobs();
  const removed = await pruneObsolete();
  await writeFile(coveragePath, JSON.stringify(coverage, null, 2) + '\n');
  printReport(coverage);
  console.log('  records         : ' + created + ' created, ' + changed + ' updated, ' + removed.length + ' obsolete removed');
  if (removed.length) console.log('  removed         : ' + removed.slice(0, 20).join(', ') + (removed.length > 20 ? ' …' : ''));
}

main().catch(error => {
  if (!process.exitCode) process.exitCode = 1;
  console.error(error.stack ?? error.message);
});

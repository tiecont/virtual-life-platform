// Owner production brief for the private Saber benchmark. All imagery stays in the existing library.
const root = 'pets/saber-manual/';
const id = slug => root + slug;
const source = (file, label, role, sha256) => ({
  path: 'artifacts/asset-factory/01_REFERENCES/owner-saber/' + file, label, role, ...(sha256 ? {sha256} : {}),
});
const ownerMaster = source('saber-master-frame.png', 'Master của chủ dự án',
  'Định danh gương mặt, tóc, giáp, tỷ lệ và chuôi. Bỏ kiếm lộ và vệt sáng ở bản thường.',
  '9ebfd99040fb1e8af919bbbaf11f49898f27b97482594810ef6e38e04ad135b0');
const old = {
  idle: source('saber-idle.png', 'Sheet đứng cũ', 'Chỉ lấy góc máy, tỷ lệ và trọng tâm. Bỏ kiếm đang lộ.', '30c2c9f201fefb5b2bec814efa73b2059425e2504115545b1d70fd87c5f7a99c'),
  normal: source('saber-nomal-attack.png', 'Sheet đánh thường cũ', 'Chỉ lấy hướng ra đòn và chuyển trọng tâm. Bỏ lưỡi kiếm đang lộ.', '0ae7dcdf53cde4eecc5d0e15291f4c113e766f4ebc28b23fdbb4ea74aa09cba3'),
  skill: source('saber-skill.png', 'Sheet kỹ năng cũ', 'Chỉ lấy hướng vung và đường cổ tay. Bỏ lưỡi kiếm và ánh vàng.', 'd3eabdbe947985c5aff91cfaf09dde56c6ce6d921b6ff2ee4b9796701bc3609b'),
  ultimate: source('saber-ultimate.png', 'Sheet tuyệt kỹ cũ', 'Tham khảo tư thế nâng và phóng. Tuân thủ mốc hiện và ẩn kiếm của prompt mới.', '0a5301c2143ca7cc34e6be9315724d81c94c5a5e456cfe6cca1df0216a2046f5'),
  combat: source('master-combat.png', 'Bố cục trận gốc', 'Chỉ lấy góc, kích thước và khoảng trống giữa hai phe.', '6d833ceb041ba4b078073e546e82091f2c435a2c552998616f9303dc6fb7bd0b'),
};
const generated = (assetId, label, role) => ({assetId, path: 'assets/creative/' + assetId + '/image.png', label, role, library: true});
const standby = generated(id('standby'), 'Standby đã duyệt', 'Chuẩn gương mặt, giáp, góc máy, chiều cao, pivot và cách cầm kiếm ẩn.');
const weapon = generated(id('physical-excalibur'), 'Excalibur tách nền đã duyệt', 'Khớp chính xác cán, hộ thủ và lưỡi trong pha hiện kiếm.');
const windPoses = generated(id('invisible-air-poses'), 'Tư thế Invisible Air đã duyệt', 'Bám chuỗi dồn gió, phóng, hồi thế với lưỡi luôn ẩn.');
const reveal = generated(id('ultimate-reveal'), 'Tư thế mở Ultimate đã duyệt', 'Mốc chuyển từ giấu lưỡi sang hiện Excalibur.');
const finish = generated(id('ultimate-release'), 'Tư thế phóng Ultimate đã duyệt', 'Hướng vung, điểm phóng và mốc trở lại kiếm ẩn.');
const hidden = 'Invisible Air conceals the entire physical blade, including its edge, tip, outline, shadow and reflection. Retain only the established grip and visible hilt. The hands must imply a continuous invisible sword axis. No gold emission, substitute blade or solid wind silhouette.';
const identity = 'Match the supplied owner artwork: the exact face, eyes, blond bun and blue ribbon, blue-and-silver armored costume, fabric cuts, seam placement, body proportions and matte/metal material separation. Use compact, elegant anime-fantasy painting with a soft neutral upper-left key and modest cool fill. Preserve armor shape and color between poses.';
const camera = 'Fixed side-on 2.5D battle view in three-quarter front perspective, standing on the left side of the arena and facing screen right, with no lens or camera-height changes.';
const sprite = 'Character only, straight-alpha transparent PNG. Entire hair, hands, feet, cloth and any allowed weapon fit with at least 10% empty margin at the edges. Set the common ground pivot to 50% of cell width and 88% of cell height, keep identical head scale and horizon, and leave space in the direction of the action. No scenery, floor plane, opponent, target impact, HUD, text, watermark or decorative emblems.';
const stage = {
  A: 'Định danh và vũ khí', B: 'Tư thế đánh thường', C: 'Invisible Air',
  D: 'Ultimate Excalibur', E: 'Texture VFX', F: 'Tham chiếu chuyển động tùy chọn',
};
const purposes = {
  standby: 'Chốt dáng Saber chống chuôi thẳng trước người, mũi kiếm ẩn hướng xuống sàn. Duyệt luồng khí xanh ở bản ghép riêng.',
  'physical-excalibur': 'Tách đúng một thanh kiếm vật lý để căn theo tay ở mốc hiện kiếm.',
  idle: 'Tạo hai điểm đầu và cuối nhịp thở với chân cắm đất.',
  'normal-attack': 'Lấy các mốc chuyển trọng tâm, chạm và hồi của cú chém ngắn.',
  guard: 'Tách khoảnh khắc vào thế khỏi nhịp hứng lực.',
  'hit-reaction': 'Cho thấy hướng trúng đòn rồi lấy lại thăng bằng.',
  defeat: 'Tạo điểm hụt trụ và tư thế bị hạ có thể giữ trên màn hình.',
  'invisible-air-poses': 'Tạo tư thế sạch từ lấy đà qua nén/phóng gió đến hồi thế.',
  'ultimate-reveal': 'Khóa mốc giấu kiếm, tháo gió và hiện hoàn chỉnh Excalibur.',
  'ultimate-release': 'Giao nhịp phóng và theo đà với kiếm hiện trước khi trở lại giấu kiếm.',
  'cut-in': 'Tạo tranh riêng cho khoảnh khắc hiện kiếm, chừa vùng ghép hiệu ứng.',
  'saber-invisible-air-textures': 'Cung cấp lớp gió xoay quanh trục kiếm ẩn khi Saber đứng chờ, cùng các lớp nén, chém và tan.',
  'saber-normal-motion-previs': 'Thử nhịp thân người và điểm chạm của đánh thường.',
  'saber-invisible-air-previs': 'Thử thứ tự dồn, phóng và tan gió qua một take.',
  'saber-ultimate-intro-previs': 'Thử nhịp hiện kiếm, nhấn va chạm và trở lại bố cục chiến đấu.',
};
const jobs = [];
function add({slug, assetId = id(slug), name, phase, refs, direction, aspect = '3:2', resolution = '1536×1024', type = 'image',
  framing = sprite, rules = hidden, identityNote = identity, cameraNote = camera, acceptance, reject, correction}) {
  const clip = type === 'video';
  const mode = clip ? 'Google Flow · Image-to-Video / Frames' : 'Meshy Image · Image-to-Image (MCP)';
  const ordered = refs.map((ref, index) => `Reference ${index + 1}: ${ref.promptRole}.`).join('\n');
  jobs.push({
    id: assetId, name: 'Saber · ' + name, category: clip ? 'video' : phase === 'E' ? 'vfx' : 'pets',
    mediaType: type, provider: mode, priority: 'P1', status: clip ? 'optional-enhancement' : 'required-generation',
    requirementIds: ['REQ-VFX-SABER-BENCHMARK'],
    references: refs.map(reference => {
      const attachment = {...reference};
      delete attachment.promptRole;
      return attachment;
    }), aspectRatio: aspect, resolution,
    background: phase === 'E' ? 'Alpha thẳng hoặc đen tuyệt đối theo prompt' : clip || slug === 'cut-in' ? 'Nền tối trung tính' : 'Nền trong suốt',
    art: [direction, ordered, identityNote, cameraNote, rules, `${aspect} framing. ${framing}`].filter(Boolean).join('\n\n'),
    outputContract: clip ? 'MP4 ngang, một take liên tục, bản xuất gốc để tham chiếu nhịp.' : `Một PNG ${aspect}. Giữ bản xuất gốc và ranh giới từng ô nếu là sheet.`,
    workflowNotes: 'Đính kèm đúng thứ tự. Dùng một cuộc trò chuyện mới, sao chép prompt tiếng Anh rồi lưu bản xuất cùng tên công cụ và ID tác vụ. Duyệt nguồn trước khi làm các bước phụ thuộc.',
    processing: clip ? 'Agent lấy mốc nhịp từ bản gốc và đối chiếu bản dựng trong game.' : 'Agent kiểm tra ở kích thước chơi, giữ bản gốc và tách/pivot khi cần.',
    acceptance, rejection: reject,
    saberManual: {stage: phase, stageName: stage[phase], order: jobs.length + 1, purpose: purposes[slug],
      assignment: clip ? 'OWNER_VIDEO_GENERATION' : 'OWNER_IMAGE_GENERATION', correction},
  });
}
const ref = (entry, promptRole) => ({...entry, promptRole});
const refStandby = ref(standby, 'approved concealed-weapon standby for identity, battle perspective, scale and hand grip');
const refSword = ref(weapon, 'approved isolated physical Excalibur for exact weapon construction during reveal');
const refUltimate = ref(old.ultimate, 'older motion sheet for overhead lift and release silhouette only; ignore its earlier full-blade visibility');
const preserve = 'Keep the approved face, hair, body proportions, costume, camera, scale, pivot and lighting exactly as they are. Edit only the requested region or pose.';
const correctBlade = 'Change only the weapon state: conceal the physical blade, edge, tip, shadow and reflection. Keep the approved hilt, hand grip and invisible striking axis. ' + preserve;
const correctGrip = 'Correct the grip: wrap fingers naturally around the same hilt, align both wrists on its axis and preserve the approved arm silhouette and pivot. ' + preserve;
const correctFrame = 'Restore the supplied three-quarter camera, common ground pivot and full silhouette with 10% clearance. Remove any baked scenery. ' + preserve;
function pose(slug, name, refs, direction, acceptance, correction = correctBlade, options = {}) {
  add({slug, name, phase: 'B', refs: [refStandby, ...refs], direction, acceptance,
    reject: 'Lộ lưỡi kiếm, lệch định danh hoặc pivot, mất nhịp chuyển động, thừa hiệu ứng, cắt tay/chân.', correction, ...options});
}

add({slug: 'standby', name: 'Standby giấu kiếm · master dùng cho chiến đấu', phase: 'A',
  refs: [ref(ownerMaster, 'exact face, hairstyle, body proportions, armor, clothing, hilt and materials; ignore its visible blade and baked gold effects'),
    ref(old.idle, 'battle-facing silhouette, scale and foot cadence only; ignore the visible blade and pink field'),
    ref(old.combat, 'fixed combat angle and actor-to-board scale only; exclude its scenery, HUD and enemy')],
  direction: 'Create one clean full-body concealed-weapon standby master for the supplied Saber artwork. Stand with both feet grounded and the near foot slightly ahead. Rest both hands naturally on the same vertical hilt in front of the torso, with relaxed shoulders and set wrists. Point the implied invisible straight blade down from the crossguard to a point on the floor between and slightly ahead of the feet. Keep the guard and grip visible and leave a clean open area below the guard for a separate cyan wind layer in the review composite. Keep hair and cape at rest and gaze toward the opponent.',
  aspect: '3:4', resolution: '1536×2048', acceptance: ['Khớp gương mặt, tóc, giáp, tỷ lệ và chuôi theo master.', 'Hai chân đặt đất, tay chồng lên chuôi thẳng và hướng mũi kiếm ẩn xuống sàn. Không vẽ cạnh, mũi hay bóng lưỡi kiếm.', 'Bản ghép duyệt thể hiện khí xanh quanh trục kiếm. Master nhân vật và nguồn khí giữ riêng.'],
  reject: 'Lộ hoặc vẽ bóng lưỡi kiếm, đổi giáp/mặt, có hào quang vàng cố định, hoặc mất silhouette.', correction: correctGrip + ' ' + correctBlade});
add({slug: 'physical-excalibur', name: 'Excalibur vật lý tách nền', phase: 'A',
  refs: [ref(ownerMaster, 'existing weapon hilt, guard and blue-gold accents; the character is excluded from the output'), refUltimate],
  direction: 'Extract the existing physical Excalibur design from the supplied owner artwork as one complete isolated sword. Match its guard geometry, grip length, pommel, blade taper, central ridge and point; keep the same element proportions. Present point upper right and hilt lower left in a single clean prop view with a minimal three-quarter face showing the metal planes.',
  aspect: '3:2', resolution: '1536×1024', identityNote: 'No character appears. Preserve the original design, brushed silver blade planes, dark blue grip and restrained warm metal guard.',
  cameraNote: 'Use low-distortion perspective and a neutral upper-left key, with the entire blade measurable from pommel to tip.',
  rules: 'One completely visible physical sword for the Ultimate reveal asset. Use ordinary material highlights, with no magic emission, duplicate outlines or trail.',
  framing: 'Straight-alpha PNG. Center the complete sword and leave at least 12% clear padding around tip and pommel. No hand, scabbard, props, environment, text or watermark.',
  acceptance: ['Đủ từ chuôi tới mũi. Khớp hộ thủ, cán và tỷ lệ lưỡi trong ảnh chủ dự án.', 'Nền trong và tách hoàn toàn khỏi glow.'],
  reject: 'Thêm thanh kiếm thứ hai, đổi thiết kế, sáng vàng che vật liệu hoặc mất mũi kiếm.',
  correction: 'Restore the guard, grip and blade taper from Reference 1. Extend the crop to fit the entire tip and pommel. Preserve the original materials and remove all bloom.'});
pose('idle', 'Idle · hai tư thế thở', [ref(old.idle, 'old neutral stance and cape silhouette; ignore visible blade')],
  'Draw two equally sized cells left to right: (1) relaxed low-ready with gaze forward and rear heel rooted; (2) a small inhale, with the chest lifting, cloth settling outward slightly and the grip and feet still locked. The two poses should loop with minimal interpolation.',
  ['Hai tư thế chuyển êm, chân và tay không trượt.'], correctFrame);
pose('normal-attack', 'Đánh thường · nén, chạm, thu', [ref(old.normal, 'older stance and strike direction only; its exposed steel is superseded')],
  'Draw three equal cells left to right: (1) coil over the rear leg, keep the hilt close and rotate the lead shoulder back; (2) step onto the lead foot and drive a compact rightward cross-cut with wrist and shoulder aligned at the contact line; (3) let the torso follow the arc briefly, lower the elbow and recover toward the original stance. Keep the travel short and the face legible in all cells.',
  ['Nhìn ra nhịp dồn chân, xoay vai, chạm và thu thế. Kiếm ẩn đủ ba ô.'], correctGrip + ' ' + correctBlade);
pose('guard', 'Đỡ đòn · vào thế và hứng lực', [],
  'Draw two equal cells left to right. First brace from low ready by opening the stance and raising the hilt diagonally across the upper chest. Then receive a right-to-left force by compressing knees, shifting weight rearward, holding elbow under wrist and keeping both feet grounded. Leave space to draw the right-side contact independently.',
  ['Phân biệt vào thế với hứng lực. Tay giữ chắc cùng trục kiếm ẩn.']);
pose('hit-reaction', 'Trúng đòn · giật lùi và lấy lại trụ', [],
  'Draw two equal cells left to right. First absorb a hit from screen right: chest and shoulder recoil, head follows a beat later, rear heel catches the body and the protected grip drops close to the hip. Second recover balance with the knee bent and gaze returning to the opponent. Keep this defensive recoil distinct from an outgoing attack.',
  ['Thấy hướng lực và nhịp hồi. Nhân vật giữ nguyên tỷ lệ, không có hiệu ứng đòn đánh.'], correctFrame);
pose('defeat', 'Bị hạ · hụt trụ và giữ dáng cuối', [],
  'Draw two equal cells left to right: a stagger with the front knee giving way and the grip dropping, followed by a composed one-knee defeat hold with hands and face readable and the body supported by the bent rear leg. Keep center of gravity plausible and cloth clear of the face. Keep sufficient lower clearance for the kneel.',
  ['Dáng cuối vững, mặt và tay đọc được, có đủ khoảng trống chân.'], correctFrame);
add({slug: 'invisible-air-poses', phase: 'C', name: 'Invisible Air · sheet tư thế nhân vật',
  refs: [refStandby, ref(old.skill, 'old wrist path and shoulder direction only; ignore gold decoration and exposed blade')],
  direction: 'Make a three-column, two-row grid of five distinct character-only poses, with the last cell empty. Read row-major: ready with the hilt close, compress with a grounded rearward weight shift and tightly aligned wrists, release toward screen right with a lead-foot drive and open chest, follow through with shoulders ahead of the hips, recover to low ready. Leave room in front of the hilt for separately composited white-blue pressure and transparent wind distortion.',
  acceptance: ['Năm mốc khác nhau, ô sáu trống. Lưỡi kiếm luôn ẩn và không có gió dính vào nhân vật.'],
  reject: 'Lộ kiếm, nổ vàng, ảnh VFX dính vào người hoặc tư thế trùng.', correction: correctBlade});
add({slug: 'ultimate-reveal', phase: 'D', name: 'Excalibur · lấy đà, tháo gió, hiện kiếm',
  refs: [refStandby, refSword, refUltimate],
  direction: 'Create a two-by-two character-only sheet. Top left: closed anticipation with hilt low and both knees loaded. Top right: lift the hilt toward upper center as Invisible Air slackens; physical blade still concealed. Bottom left: the first complete reveal, with the exact isolated sword aligned to both wrists, clarity from guard to tip and no light covering the profile. Bottom right: both hands carry the revealed sword above the crown, hips stable, gaze downrange, ready for charge. Maintain one continuous grip and equal root scale.',
  rules: 'Only the bottom two cells show the physical blade. Keep the sword physically aligned, with empty transparent space around it. Air dissipation and charge glints are separate layers.',
  acceptance: ['Hai ô đầu giấu kiếm, hai ô sau hiện đúng một kiếm. Tay và hộ thủ liền mạch.'],
  reject: 'Lộ kiếm sớm, hiện hai kiếm, sai grip hoặc cắt mũi ở tư thế cao.',
  correction: 'Correct only the reveal boundary. Keep the blade fully absent in both top cells. In both lower cells restore the exact complete sword from Reference 2 and align the guard with the existing grip; keep the high blade tip inside the crop. ' + preserve});
add({slug: 'ultimate-release', phase: 'D', name: 'Excalibur · phóng, theo đà, trở về kiếm ẩn',
  refs: [refStandby, refSword, ref(reveal, 'approved two-state reveal and last raised sword pose for continuous body and grip'), refUltimate],
  direction: 'Create a two-by-two character-only sheet. Top left: hold the overhead charge peak with the revealed sword, weight centered. Top right: step firmly right and cut through a strong diagonal release, hand axis pointing at an off-frame opponent. Bottom left: carry torso and sword through the follow-through with the revealed blade still readable. Bottom right: return to the concealed low-ready stance, hips and planted feet aligned to the standby reference. Leave generous rightward clearance. Draw no beam.',
  rules: 'Exactly one physical sword in the first three cells. In the final cell the physical blade, shadow and reflection are fully hidden again. Weapon glow, beam, impact and dust stay on independent tracks.',
  acceptance: ['Mốc phóng rõ, đủ lưỡi ở ba ô đầu. Ô cuối trở lại tư thế và kiếm ẩn của standby.'],
  reject: 'Gắn tia vào tranh nhân vật, sai mốc giấu kiếm, đổi góc máy hoặc cắt kiếm.',
  correction: 'Remove all attached beam and glow. Preserve the approved poses, face and light, keep the physical sword visible in the first three poses and conceal it fully in the final pose.'});
add({slug: 'cut-in', phase: 'D', name: 'Excalibur · tranh cut-in điện ảnh',
  refs: [refStandby, refSword, ref(reveal, 'approved fully revealed pre-charge pose and hand alignment'),
    ref(old.combat, 'screen-space density and room for a return to the fight; do not paint its board or HUD')],
  direction: 'Paint one widescreen private Excalibur Ultimate cut-in composition for the moment immediately after reveal. Frame the character waist-up at a slightly lower three-quarter camera angle with the entire visible sword and both gloves inside the frame; keep the face high-left and the sword diagonal through center. Use focused gold rim light with a dark blue edge falloff and ample negative space.',
  aspect: '16:9', resolution: '1920×1080', cameraNote: 'Cinematic three-quarter view from slightly below eye level, facing screen right, with restrained perspective.',
  rules: 'Show the single physical Excalibur clearly. Keep the atmosphere behind the character and sword; reserve the actual charge, beam and impact for other layers.',
  framing: 'Neutral navy atmosphere only. No battlefield, board, UI, text, enemy, impact, extra weapon or watermark. Leave a safe margin around hair, sword and hands.',
  acceptance: ['Mặt, tay và kiếm rõ; ánh vàng có kiểm soát, chừa vùng cắt.', 'Không lẫn nền trận hoặc điểm va chạm.'],
  reject: 'Cận cảnh cắt kiếm hoặc tay, che mặt bằng glow, costume drift hoặc có HUD.',
  correction: 'Reduce only the gold bloom at the face and gloves. Restore the original blue-and-silver costume and the approved sword, with safe clearance around all three.'});
add({slug: 'saber-invisible-air-textures', assetId: 'vfx/saber-invisible-air-textures', phase: 'E', name: 'Invisible Air · lớp gió trắng xanh',
  refs: [ref(windPoses, 'approved action direction only; exclude character and hilt from the texture')],
  direction: 'Create a 2×2 effects-only texture sheet for Invisible Air. Top left: one thin tapering white-blue ribbon with a faint inner filament and a loose open helical bend. This ribbon will be instanced in front of and behind the invisible weapon axis for a gentle continuous standby spiral. Top right: one hollow pressure ring with a sharp leading lip and soft feathered tail. Bottom left: one narrow rightward crescent slash, visibly airy and thinner at both tips. Bottom right: a handful of separate dissipating condensation motes, fading gently toward the edges.',
  aspect: '1:1', resolution: '1024×1024', identityNote: 'Elegant cool anime-fantasy rendering, pearly white and desaturated cyan with controlled highlights.',
  cameraNote: 'Orthographic texture views. Use a slight fixed three-quarter ellipse only for the ring.',
  rules: 'Create a sense of invisible blade pressure solely through wind and open negative space. No sword, hilt, character, gold, smoke wall or debris silhouette. Distortion mask and evolving vortex will be authored independently.',
  framing: 'Four equal 512-pixel cells with generous gutters, transparent alpha with a soft clean fade, or pure black #000000 for additive blending when alpha is unavailable. No drawn dividers, labels, watermarks or merged cells.',
  acceptance: ['Tách sạch được 4 lớp, tâm vòng thoáng, vệt chém mảnh và gió tan mềm.', 'Dải gió đủ mảnh để quay quanh trục kiếm ẩn ở thế chờ mà vẫn đọc rõ tay và chuôi.'], reject: 'Có hình kiếm, màu vàng, nền xám hoặc dính giữa các ô.',
  correction: 'Replace only the opaque material inside each wind trail with transparent white-blue air pressure. Keep four separate cells, their existing positions and the open center of the ring.'});

function video(slug, name, refs, direction, rules, assetId = 'video/' + slug) {
  add({slug, assetId, name, phase:'F', refs, direction, rules, type:'video', aspect:'16:9', resolution:'1920×1080, 24 fps',
    framing:'One silent uninterrupted timing take, roughly 5–8 seconds starting and ending on a stable pose. Leave full body and weapon clearance. Dark neutral stage, no HUD, board, enemy artwork, captions, logos, trails across the face, or camera shake.',
    acceptance:['Đúng thứ tự nhịp và trạng thái kiếm. Danh tính, tay, tỷ lệ và hướng nhìn ổn định.'],
    reject:'Cắt cảnh sai nhịp, đổi mặt/giáp, lộ kiếm sai giai đoạn, thiếu hồi thế.',
    correction:'Reshoot only the broken motion segment. Match body and hand continuity across the adjacent keyframes and recover to the supplied concealed standby without a hard cut.'});
}
video('saber-normal-motion-previs', 'Flow · nhịp đánh thường', [refStandby, ref(generated(id('normal-attack'), 'Sheet đánh thường đã duyệt', 'Ba mốc nén, chạm, thu.'), 'approved load, contact and recovery keyframes')],
  'Study one short normal strike. Hold neutral, coil over the rear heel, step into one compact screen-right cut, settle the cloth and return to the exact opening pose. Keep the camera locked. A faint white-blue pressure streak reaches peak only on the contact beat.', hidden);
video('saber-invisible-air-previs', 'Flow · nhịp Invisible Air', [refStandby, ref(windPoses, 'approved compressed, released and recovered body poses')],
  'Study the Invisible Air skill. With the camera locked, gather faint white-blue pressure close to the hilt, increase compression without blocking the face, release once toward screen right and allow the air to dissipate as the body returns to low ready.', hidden);
video('saber-ultimate-intro-previs', 'Flow · nhịp Ultimate Excalibur', [refStandby, refSword, ref(reveal, 'approved anticipation, air release and hand-aligned full reveal'), ref(finish, 'approved charge, release, follow-through and final concealed standby')],
  'Study the Ultimate progression. Begin with concealed low-ready. Dissolve Invisible Air before revealing the entire physical sword. Make one shallow camera push at reveal, lift for charge, then return to the fixed battle framing for a decisive screen-right release and compact impact on an empty offset target mark. Dissipate the light, let the actor recover and finish on the opening framing.',
  'The sword is fully hidden before reveal, exactly one complete physical Excalibur is visible from reveal through follow-through, and it is fully hidden after recovery. Keep the body, weapon and golden emission visually distinct.');

export const saberManualJobs = jobs;
export const saberManualReview = {
  reuse: [
    {id:'reference/saber-master-frame', note:'Chuẩn khuôn mặt, tóc, tỷ lệ và giáp. Kiếm lộ và vòng sáng chỉ tham khảo thiết kế Ultimate.'},
    {id:'reference/saber-idle', note:'Sheet cũ dùng góc và pivot. Lưỡi kiếm hiện ngay khi chờ.'},
    {id:'reference/saber-nomal-attack', note:'Giữ nhịp xoay vai và đường tay. Sheet cũ vẽ lưỡi ở các ô đánh thường.'},
    {id:'reference/saber-skill', note:'Giữ đường cổ tay; sheet cũ hiện kiếm và chưa tách nén khí.'},
    {id:'reference/saber-ultimate', note:'Tham khảo nhịp nâng/phóng; sheet cũ hiện kiếm từ đầu và ở cuối.'},
    {id:'reference/combat-composition', note:'Bố cục hai phe, bàn giữa và khoảng trống khi phóng. Không ghép HUD vào khung nhân vật.'},
    {id:'reference/combat-top-hud', note:'Tham khảo HUD để ghép và kiểm kích thước.'},
    {id:'reference/combat-skill-cards', note:'Tham khảo thẻ và vùng trống khi ghép, không dùng làm nguồn hiệu ứng.'},
    {id:'reference/saber-sword-glow-r02', note:'Glow bám lưỡi dùng thử khi đã hiện kiếm. Căn theo chuôi/mũi mới.'},
    {id:'reference/saber-golden-aura-r02', note:'Nguồn dải sáng tụ lực; giữ bản gốc và thử quỹ đạo có tâm thoáng.'},
    {id:'reference/saber-release-r02-beam', note:'Tia R02, dùng làm lớp thân/sáng để thử ghép và tách rìa nếu cần.'},
    {id:'reference/saber-release-r02-impact', note:'Lớp va chạm riêng, gắn đích và kiểm lại cường độ.'},
    {id:'reference/saber-release-r02-motes', note:'Hạt tàn R02 để so kiểu tản. Cần nguồn sạch hoặc hạt runtime trước khi duyệt nếu còn dấu nhà cung cấp.'},
    {id:'reference/saber-release-r02-mp4', note:'Bản render gốc để so nhịp tia và hạt, dùng xem tư liệu.'},
    {id:'reference/saber-release-r02-blend', note:'Template Blender đã có để căn tia/va chạm và render nhịp.'},
    {id:'reference/saber-release-r02-kra', note:'Tệp Krita R02 để kiểm tra từng lớp và biên alpha.'},
  ],
  technical: [
    {assignment:'AGENT_IMAGE_PROCESSING', name:'Tách, căn pivot và kiểm alpha', work:'Sau khi có nguồn duyệt, giữ nguyên master, tách ô theo ID, kiểm viền và căn chung gốc chân. Chuẩn bị sprite và trục chuôi–mũi thành lớp riêng.'},
    {assignment:'AGENT_ANIMATION', name:'Dựng chuyển động và nối lại thế chờ', work:'Nội suy giữa các tư thế đã duyệt. Kiểm chuyển trọng tâm, cổ tay, bàn chân, giữ/trả kiếm ẩn và chuyển động giảm ở đúng nhịp.'},
    {assignment:'AGENT_BLENDER_VFX', name:'Dựng gió, tụ lực và beam riêng lớp', work:'Dùng texture gió và nguồn vàng đã duyệt. Tái dùng mẫu R02, dùng mask hay shader cho méo khí, cho vortex tâm thoáng, tách lõi, thân, rìa, va chạm và tàn dư.'},
    {assignment:'AGENT_RUNTIME_VFX', name:'Gắn VFX vào tay, đường phóng và mục tiêu', work:'Ở thế chờ, neo dải gió trắng xanh vào chuôi và cho xoay trước–sau quanh trục kiếm ẩn. Giữ tay và hộ thủ dễ đọc. Nén gió khi lấy đà, phóng và tan ở điểm chạm, rồi nối vòng nhẹ khi về thế chờ. Tách lớp gió trước lúc hiện kiếm vật lý của Ultimate và nối lại sau khi kiếm được giấu. Giảm chuyển động dùng một lớp gió mờ, ổn định quanh cùng trục. Kiểm khoảng trống HUD, tương phản và đúng mục tiêu.'},
    {assignment:'AGENT_AUDIO', name:'Phụ trách âm riêng của ba đòn', work:'Tách vệt gió nhẹ cho đánh thường, nén/phóng/chạm cho Invisible Air và tụ lực/phóng/trúng/tan cho Excalibur. Chỉ xét tệp gốc từ nền tảng được phép; nghe cùng VFX và nhạc để duyệt.'},
    {assignment:'AGENT_INTEGRATION', name:'Ráp mẫu riêng và đưa chủ dự án duyệt', work:'Sau khi có các master được duyệt, kiểm 720p/1080p, nhịp chạm, góc máy, hồi thế, vũ khí và âm đồng bộ. Quay bản chơi thật. Giữ Saber trong phạm vi benchmark riêng.'},
  ],
};

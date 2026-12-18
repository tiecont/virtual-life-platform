import { attackCadence } from './attack-cadence'
import { Container, Graphics } from 'pixi.js'
import type { ResolvedPetAssets } from '../assets/manifest-resolver'
import type { Playback } from '../combat/timing'
import type { Element, EventOf } from '../combat/wire'
import { animate, type Arena, easeOut } from './arena'
import { H, PET_X, PET_Y, W } from './paint'
import { breath, wingCascade, leafVortex } from './signature-fx'
import { pressure, ribbon } from './performance-fx'
import { drawElementActionChannel } from './vfx'
import { hasCustomDeliveryAttack, paintDeliveryAttack, resolveRankGameFeel } from './delivery-fx'
import { getBespokePetEntry, parseBespokeHex } from '../combat/bespoke-registry'
import type { PetRank } from '../combat/catalog'
import { isCompiledPerformance } from './skinned-pet-mesh'

const clamp = (t: number) => Math.min(1, Math.max(0, t))
export function smooth(t: number) {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}

type Location = { x: number; y: number }

// Sample the actual trajectory at a short delay. Trail length follows velocity
// and stays the same in world coordinates at different render frame rates.
function wake(g: Graphics, path: (t: number) => Location, time: number, color: number, width: number) {
  for (let lane = -1; lane <= 1; lane++) {
    let prev = path(clamp(time))
    for (let i = 1; i <= 15; i++) {
      const lag = i / 15
      const t = time - lag * .44
      if (t <= 0) break
      const at = path(clamp(t))
      const edge = lane * width * Math.sin(lag * Math.PI) * .74
      const next = { x: at.x, y: at.y + edge }
      const strength = (1 - lag) * (1 - smooth((time - 1) / .44))
      if (t < 1) {
        g.moveTo(prev.x, prev.y).lineTo(next.x, next.y)
          .stroke({ color, width: 1 + width * strength, alpha: (lane ? .25 : .52) * strength })
          .moveTo(prev.x, prev.y).lineTo(next.x, next.y)
          .stroke({ color: 0xfff5d7, width: 1 + width * strength * .19, alpha: strength * .91 })
      }
      prev = next
    }
  }
}

type Sample = { time: number; tip: Location; grip: Location }

// Interpolate between successive poses of the actual blade. A time window
// keeps the fade independent of the number of frames delivered by the GPU.
function sweep(g: Graphics, samples: Sample[], now: number, color: number) {
  const life = .31
  while (samples.length && now - samples[0].time > life) samples.shift()
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i]
    const strength = smooth(1 - (now - a.time) / life)
    const inner = (p: Sample) => [
      p.tip.x + (p.grip.x - p.tip.x) * .79 * strength,
      p.tip.y + (p.grip.y - p.tip.y) * .79 * strength,
    ]
    g.poly([a.tip.x, a.tip.y, ...inner(a), ...inner(b), b.tip.x, b.tip.y])
      .fill({ color, alpha: .39 * strength })
      .moveTo(a.tip.x, a.tip.y).lineTo(b.tip.x, b.tip.y)
      .stroke({ color: 0xffebc5, alpha: .95 * strength, width: 1 + 4 * strength })
  }
}

export async function playAttack(
  arena: Arena, event: EventOf<'pet_action_started'>, playback: Playback,
  element: Element, art: ResolvedPetAssets | undefined, onset?:()=>void,
  cinemaStyle?: string,
  rankFeelOptions?: { effectiveRank?: PetRank; allowRankPreviewUltimate?: boolean },
) {
  const beat = playback.settings.pet_action
  const pet = arena.pets[event.actor], rig = arena.rigs[event.actor]
  const home = PET_X[event.actor], target = PET_X[event.target]
  const dir = event.actor === 'player' ? 1 : -1
  const charged = event.action_kind === 'rage_skill' || event.action_kind === 'card_cast'
  const motion = rig.performance
  const continuing = !!playback.chain?.previous && !!motion
  const clip = motion?.select(event.action_kind, continuing)
  const close = clip ? clip.kind === 'dash' : event.action_kind === 'sword_strike' || (event.action_kind === 'card_cast' && element === 'fire')
  const dash = close && home !== target
  const ground = clip ? clip.kind === 'field' : charged && element === 'earth'
  const rhythm = attackCadence(rig.spec,event.action_kind)
  const hue = Number.parseInt(rhythm.tint.slice(1),16)
  const articulated = rig.skeleton
  const samples: Sample[] = []
  const offhand: Sample[] = []
  const unit = motion ? 1000 / motion.data.fps : 0
  const launch = motion && (dash || continuing) ? pet.x : home
  const launchY = continuing ? pet.y : PET_Y
  // The rig has its own windup. The tuner sets a floor, not a second hold.
  const prep = rhythm.load * (clip ? Math.max(clip.wind * unit, beat.windup_ms)
    : beat.windup_ms * (charged ? 1.5 : 1) * (articulated ? 1.45 : 1))
  const flight = rhythm.release * (clip ? (clip.contact - clip.wind) * unit : dash
    ? beat.lunge_ms * (articulated ? charged ? 3.9 : 2.8 : charged ? 3.2 : 1.9)
    : beat.cast_pose_ms * (charged ? 1.93 : 1.22) * (articulated ? 1.55 : 1))
  const split = prep / Math.max(1, prep + flight)
  const gap = clip ? clip.gap : articulated ? articulated.art.tip ? 226 : 158 : 170
  const passThrough = dash && motion?.data.offhand && event.action_kind === 'rage_skill'
  // An authored dash must reach its contact marker regardless of the
  // generic lunge slider. Preserve the gap for the pose's extended limb.
  const range = Math.abs(target - home)
  const distance = passThrough ? range + 56 : Math.max(0, range - gap)
  const travelDistance = clip ? distance : Math.min(distance, beat.lunge_distance_px * 6.5)
  const release = dash ? 0 : clip ? (clip.release - clip.wind) / (clip.contact - clip.wind) : ground ? articulated ? .28 : .16 : articulated ? .45 : 0
  let castOrigin: Location | undefined
  const path = (q: number): Location => {
    if (dash) {
      // Original Pokiwar 2-phase anime flash-step:
      // 0..0.48: explosive quartic burst covering 92% of distance with athletic predator leap arc;
      // 0.48..1.0: planted deceleration into close-range stance while weapon/arm snaps through contact!
      const sprintEnd = motion?.data.offhand ? 0.46 : 0.5
      let approach: number
      let leapArc = 0
      if (q <= sprintEnd) {
        const u = clamp(q / sprintEnd)
        approach = (1 - Math.pow(1 - u, 3.6)) * 0.92
        leapArc = Math.sin(u * Math.PI) * (motion?.data.wingL ? 26 : 18)
      } else {
        const u = clamp((q - sprintEnd) / Math.max(0.01, 1 - sprintEnd))
        approach = 0.92 + 0.08 * smooth(u)
      }
      return {
        x: launch + (home + dir * travelDistance - launch) * approach,
        y: launchY + (PET_Y - launchY) * approach - leapArc,
      }
    }
    if (castOrigin) {
      return {
        x: castOrigin.x + (target - castOrigin.x) * q ** (charged ? 1.45 : 1.13),
        y: castOrigin.y + (PET_Y - 31 - castOrigin.y) * q - (charged ? 48 : 12) * Math.sin(q * Math.PI),
      }
    }
    const t = Math.pow(q, ground ? .91 : 1.28)
    return {
      x: home + dir * 84 + (target - home - dir * 84) * t,
      y: ground ? PET_Y + 48 - 20 * Math.sin(t * Math.PI) : PET_Y - 48 - 52 * Math.sin(t * Math.PI),
    }
  }

  // Preserve hand-authored Blender winged emitter channels (e.g. wingCascade) untouched,
  // 100% data-driven without Pet-ID branching (SOP v3.3 Rule 7).
  const isAuthoredWingChannel = Boolean(
    motion &&
      !isCompiledPerformance(motion.data) &&
      motion.data.emitter &&
      motion.data.wingL &&
      motion.data.wingR &&
      clip?.kind === 'wave',
  )
  const rawBespoke = getBespokePetEntry(rig.spec.id)
  const bespokeEntry =
    rawBespoke && event.action_kind !== 'guard_buff' && !isAuthoredWingChannel
      ? rawBespoke
      : undefined
  const customDelivery =
    hasCustomDeliveryAttack(art?.delivery) ||
    (event.action_kind === 'card_cast' && Boolean(cinemaStyle)) ||
    Boolean(bespokeEntry)
  const back = arena.lighting.addChild(new Container())
  const front = arena.effects.addChild(new Container())
  front.alpha=back.alpha=rhythm.opacity
  const effectiveRank = rankFeelOptions?.effectiveRank ?? rig.spec.effectiveRank ?? rig.spec.rank
  const petForm = rig.spec.form
  const allowRankPreviewUltimate = Boolean(rankFeelOptions?.allowRankPreviewUltimate)
  const rankFeel = resolveRankGameFeel(effectiveRank, petForm)
  const ultVisualSpec =
    event.action_kind === 'card_cast'
      ? (bespokeEntry?.vfx.ultimate ?? (allowRankPreviewUltimate ? bespokeEntry?.rankPreviewUltimate : null))
      : null
  const backdropTint =
    ultVisualSpec?.skyBackdropTint
      ? parseBespokeHex(ultVisualSpec.skyBackdropTint, art?.backdropTint ?? 0x131935)
      : (art?.backdropTint ?? 0x131935)
  const tint = back.addChild(new Graphics().rect(0, 0, W, H).fill(backdropTint))
  const rune = (charged || customDelivery) && arena.effectSprite(art?.runeUrl, back)
  const trail = back.addChild(new Graphics())
  const accents = front.addChild(new Graphics())
  accents.blendMode = 'add'
  trail.blendMode = 'add'
  const skid = dash && !customDelivery && back.addChild(new Graphics())
  if (skid) skid.blendMode = 'add'
  const channel = !customDelivery && motion?.data.emitter && clip?.kind === 'wave'
    && (element === 'water' || Boolean(motion?.data.wingL && motion?.data.wingR))
  const shards = back.addChild(new Graphics())
  if (customDelivery) shards.blendMode = 'add'
  const echoes: { image: Container, birth: number }[] = []
  const deliveryPrimary = customDelivery ? arena.effectSprite(art?.primaryUrl, front) : undefined
  const crest = customDelivery || channel || (motion?.data.offhand && element === 'wood') || motion?.data.claw ? undefined : arena.effectSprite(art?.primaryUrl, front)
  const spikes = ground && !customDelivery ? Array.from({ length: event.action_kind === 'rage_skill' ? 6 : 4 },
    () => arena.effectSprite(art?.primaryUrl, back)) : []
  if (crest) crest.blendMode = ground ? 'normal' : 'screen'
  const startPose = { y: rig.pivot.y, angle: rig.pivot.angle }
  const cleanup = () => {
    front.destroy({ children: true })
    back.destroy({ children: true })
  }

  function paint(wind: number, q: number, decay: number) {
    if (!arena.battleEffects) return
    const time = q + decay * .48
    const emitted = (time - release) / (1 - release)
    if (!dash && !ground && emitted >= 0 && !castOrigin) castOrigin = motion?.edge(arena.world, 'emitter')?.tip ?? articulated?.edge(arena.world)?.tip
    const point = path(clamp(emitted))
    const energy = wind * (1 - smooth(decay))
    const contactBeat = clip ? (clip.release - clip.wind) / (clip.contact - clip.wind) : .63
    if (customDelivery) {
      // Continue sampling live weapon & offhand sockets so melee/blade Pets get
      // true UV-textured blade-wake ribbons locked to their moving rig sockets.
      const life = 0.34
      while (samples.length && time - samples[0].time > life) samples.shift()
      while (offhand.length && time - offhand[0].time > life) offhand.shift()
      if (articulated?.art.tip && !decay && (dash ? q > 0.14 : q > 0.1)) {
        const edge = articulated.edge(arena.world)
        if (edge) samples.push({ ...edge, time })
      }
      if (motion?.data.offhand && !decay && q > 0.04) {
        const left = motion.edge(arena.world, 'offhand')
        if (left) offhand.push({ ...left, time })
      }
      paintDeliveryAttack({
        delivery: art?.delivery,
        bespokeEntry,
        effectiveRank,
        petForm,
        allowRankPreviewUltimate,
        vfxOverrides: art?.vfxOverrides,
        boardStyle: art?.boardStyle,
        cinemaStyle,
        actionKind: event.action_kind,
        world: arena.world,
        back,
        front,
        backGfx: trail,
        frontGfx: accents,
        groundGfx: shards,
        primarySprite: deliveryPrimary,
        runeSprite: rune || undefined,
        primaryTexture: arena.effectTexture(art?.primaryUrl),
        impactTexture: arena.effectTexture(art?.impactUrl),
        runeTexture: arena.effectTexture(art?.runeUrl),
        weaponSamples: samples,
        offhandSamples: offhand,
        motion,
        homeX: home,
        targetX: target,
        dir,
        primary: art?.accent ?? hue,
        secondary: art?.secondaryAccent ?? 0xfff5d7,
        backdropTint,
        wind,
        q,
        decay,
        emitted,
        time,
        echoes,
        tintOverlay: tint,
      })
      return
    }
    tint.alpha = energy * rankFeel.actionDimAlpha(event.action_kind) * (1 - smooth(q) * .17)
    if (rune) {
      rune.position.set(home, PET_Y - 35)
      rune.angle = dir * (wind * 26 + time * 42)
      rune.scale.set((155 + 180 * wind + 58 * time) / rune.texture.width)
      rune.alpha = .64 * energy * (1 - smooth(dash ? q * 1.9 : q))
      rune.blendMode = 'screen'
    }

    trail.clear()
    accents.clear()
    shards.clear()
    if (motion && channel) {
      if (rune) rune.visible = false
      if (charged && motion.data.wingL && motion.data.wingR) {
        wingCascade(shards, accents, motion, arena.world, target, dir, wind, q, decay)
      } else {
        const jaw = motion.edge(arena.world, 'emitter')!.tip
        breath(shards, accents, jaw, target, wind, emitted, decay)
      }
      return
    }
    if (motion && dash && motion.data.claw && q > .48) {
      const tip = motion.edge(arena.world, 'claw')!.tip
      const stroke = smooth((q-.48)/.52)
      for (let i=-1; i<=1; i++) {
        ribbon(accents, tip.x-dir*(78+i*13)*stroke,tip.y-124*stroke,
          dir*82*stroke, (123+i*18)*stroke, -42, 8, 0x84f7ff, (1-decay)*stroke)
      }
    }
    if (motion && dash && motion.data.offhand) {
      if (element === 'wood' && event.action_kind === 'elemental_cast' && q > .38)
        leafVortex(shards, {x: target-dir*40, y: PET_Y-33}, dir, q, decay)
      if (event.action_kind === 'card_cast') {
        if (q > .28 + echoes.length*.13 && echoes.length < 4 && !decay)
          echoes.push({ image: motion.echo(back), birth: time })
        for (const { image, birth } of echoes) image.alpha = .67 * (1-smooth((time-birth)/.7))
        if (element === 'wood') leafVortex(shards, {x:target,y:PET_Y-45}, dir, q, decay)
      }
      if (passThrough && q > .61) {
        const offAccent = element === 'wood' ? 0xf1ffb8 : (art?.secondaryAccent ?? 0xfff5d7)
        for (let i=0; i<3; i++) {
          const t = smooth((q - .61 + decay*.58 - .11*i)/.24)
          const opacity = t * (1-smooth((decay-.09*i)/.77))
          ribbon(accents, target-dir*176, PET_Y-77+55*i, dir*289*t, (89-78*i)*t,
            i===1 ? 14 : -22, 11, i===1 ? offAccent : hue, opacity)
        }
      }
    }
    if (motion && skid && Math.abs(target-launch) > gap + 60) {
      // Keep a short wake after braking. It decays in the wake of the actual
      // root motion, rather than vanishing as soon as velocity reaches zero.
      const end = path(q)
      const behind = path(clamp(q - .45))
      const span = end.x - behind.x
      const strength = clamp(Math.abs(span) / 225) * (1 - decay)
      const level = PET_Y + (motion.art.tip ? 18 : 51)
      ribbon(trail, behind.x, level, span, 5, -18, charged ? 32 : 18, hue, strength)
      ribbon(trail, behind.x, level + 36, span, 10, 13, 7, hue, strength)
      pressure(trail, launch, q * 1.17, hue, motion.art.tip ? 98 : 146)
    }
    if (motion && ground) {
      pressure(trail, home + dir * 64, emitted, hue, charged ? 185 : 110)
      if (event.action_kind === 'card_cast') {
        pressure(trail, target, emitted * 1.1, hue, 194)
      }
    }
    if (motion && castOrigin && emitted > 0 && emitted <= 1 && !ground) {
      const start = path(clamp(emitted - .54))
      const dx = point.x - start.x
      const dy = point.y - start.y
      ribbon(accents, start.x, start.y, dx, dy, -7, charged ? 23 : 9, hue, .82)
      if (charged) {
        for (const sign of [-1, 1]) {
          ribbon(trail, start.x, start.y, dx, dy, sign * 54 * Math.sin(Math.PI * emitted), 12, hue, .84)
        }
      }
    }
    if (skid) {
      skid.clear()
      const runner = path(q)
      const fade = clip
        ? clamp(Math.abs(runner.x - path(clamp(q - .19)).x) / 185) * (1 - decay)
        : smooth(q / .19) * (1 - smooth((q - .55) / .44))
      for (let i = 0; i < 12 && fade > 0; i++) {
        const f = (i * .618 + q * 2) % 1
        const length = (charged ? 395 : 242) * (1 - f)
        const x = runner.x - dir * (31 + f * 106)
        const y = PET_Y + 77 - (i % 3 === 0 ? i * 8 : i * 1.35) - f * f * 9
        const h = (i % 4 + 1) * 1.4
        skid.poly([x,y-h, x-dir*length,y-3, x,y+h])
          .fill({ color: i % 3 ? hue : 0xfff6ce, alpha: fade * (1 - f) * .72 })
      }
    }
    if (charged) {
      // Converge on the caster as weight shifts, then let the particles burn out.
      for (let i = 0; i < 22; i++) {
        const a = i * 2.4 + dir * (wind * .5 + q * 1.4)
        const r = (35 + (1 - wind) * 105 + q * 155) * (1 + (i % 4) * .2)
        trail.circle(home + Math.cos(a) * r, PET_Y - 34 + Math.sin(a) * r, 1 + i % 4)
          .fill({ color: i % 3 ? hue : 0xfff7de, alpha: energy * (1 - q) })
      }
    }
    // Draw at the actual sockets. Sampling the two hands independently
    // preserves the reverse arc of the offhand during the returning cut.
    if (motion && dash && motion.art.tip) {
      const light = Math.min(1, wind * 1.4) * (1 - smooth(decay))
      const left = motion.edge(arena.world, 'offhand')
      if (left && !decay && q > .03) offhand.push({ ...left, time })
      sweep(accents, offhand, time, hue)
      for (const hand of [left, motion.edge(arena.world)]) {
        if (!hand) continue
        const { tip, grip } = hand
        const dx = tip.x - grip.x, dy = tip.y - grip.y
        const offTint = element === 'wood' ? 0xafff67 : (art?.secondaryAccent ?? 0xfff5d7)
        const tint = hand === left ? offTint : hue
        ribbon(accents, grip.x, grip.y, dx, dy, (hand === left ? -1 : 1) * dir * 5,
          charged ? 12 : 7, tint, light * .85)
        const size = (charged ? 12 : 7) * light * (.85 + .15 * Math.sin(12 * time))
        accents.poly([tip.x - size,tip.y, tip.x-2,tip.y-2, tip.x,tip.y-size*1.5,
          tip.x+2,tip.y-2, tip.x+size,tip.y, tip.x+2,tip.y+2, tip.x,tip.y+size*1.5,tip.x-2,tip.y+2])
          .fill({color:0xfffada,alpha:light})
      }
      if (left && charged && !passThrough && q > .68) {
        const f = smooth((q-.68)/.32), fade = f * (1-smooth(decay))
        const x = target - dir * (124 - 80*decay)
        const reverse = event.action_kind === 'card_cast'
        const revTint = element === 'wood' ? 0xcaff73 : (art?.secondaryAccent ?? 0xfff5d7)
        ribbon(accents, x, PET_Y + 64, dir * (185 + decay*88), -195*f, -68, 23, hue, .97*fade)
        if (reverse) ribbon(accents, x, PET_Y - 131, dir * (190 + decay*85), 186*f, 48, 16, revTint, .92*fade)
      }
    }
    if (articulated?.art.tip && (dash ? q > .21 : q > .12)) {
      if (!decay && (dash || q <= release + .08)) {
        const edge = articulated.edge(arena.world)
        if (edge) samples.push({ ...edge, time })
      }
      sweep(trail, samples, time, hue)
      if (dash && q > contactBeat && samples.length && !decay) {
        // Bind highlights to the animated edge, leaving the hand readable.
        const {grip, tip} = samples.at(-1)!
        const light = clamp((q - contactBeat) * 6)
        ribbon(accents, grip.x, grip.y, tip.x - grip.x, tip.y - grip.y, 0, 7, hue, light * .73)
      }
    }
    if (!passThrough && dash && charged && samples.length && q > contactBeat) {
      // The edge throws a thin streak forward as it clears the defender.
      const last = samples[samples.length - 1].tip
      const streak = smooth((q - contactBeat) / Math.max(.01, 1 - contactBeat)) * (1 - smooth(decay))
      const end = last.x + dir * (12 + 114 * decay)
      const y = last.y - 8 * decay
      for (const h of [17, 7, 2]) {
        trail.poly([end - dir * 312, y + 17, end, y - h, end + dir * 87, y - 8, end, y + h])
          .fill({ color: h === 2 ? 0xfff8dc : hue, alpha: streak * (h === 2 ? .94 : .38) })
      }
    }
    if (!dash && emitted > 0 && (!motion || !ground || event.action_kind !== 'card_cast')) wake(trail, path, emitted, hue, charged ? 24 : 13)
    spikes.forEach((spike, i) => {
      if (!spike) return
      const s = (i + 1) / (spikes.length + 1)
      const surge = clip?.kind === 'field' && event.action_kind === 'card_cast'
      const offset = (s - .5) * 2
      const onset = surge ? .15 + (.65 - Math.abs(offset)) * .92 : s * .9
      const age = (emitted - onset) / (surge ? 1.64 : 1.17)
      const rise = easeOut(clamp(age * 3.9))
      const fall = smooth((age - .26) / .74)
      const width = (surge ? 155 + 95 * Math.abs(offset) : 95 + s * (charged ? 186 : 96)) + i % 2 * 32
      const size = width / spike.texture.width
      const x = surge ? target + dir * offset * (193 - 48 * rise) : path(s).x
      spike.position.set(x, PET_Y + 85 - width * .39 * rise + 57 * fall)
      spike.scale.set(dir * size, size * (.35 + .65 * rise))
      spike.angle = dir * (surge ? -offset * 43 : i % 2 ? -13 : 15)
      spike.alpha = rise * (1 - fall)
      if (charged) pressure(trail, x, age * 1.5, hue, width * .5)
    })

    if (!crest) {
      if (ground && element === 'wood' && emitted > 0) {
        // Stagger the tendrils from the ground, curling inward at contact.
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1
          const f = smooth((emitted - Math.floor(i / 2) * .14) / .72)
          const x = target + side * (122 - 13 * i)
          const y = PET_Y + 69
          const top = y - (233 - i * 17) * f
          const end = x - side * 86 * f
          const alpha = f * (1 - smooth(decay))
          for (const width of [12, 3]) {
            trail.moveTo(x, y).bezierCurveTo(x - side * 145 * f, y - 65 * f,
              x + side * 72 * f, top + 46 * f, end, top)
              .stroke({ width, color: width === 3 ? 0xfff8bc : hue, alpha: alpha * (width === 3 ? .83 : .52) })
          }
          accents.poly([end, top, end - side * 29 * f, top - 22 * f, end - side * 7 * f, top - 19 * f])
            .fill({ color: hue, alpha })
        }
        return
      }
      if (!dash && !decay && emitted > 0) drawElementActionChannel(trail, event.element, point.x, point.y, target, PET_Y - 42, emitted, hue)
      return
    }
    const reveal = smooth((clamp(emitted) - (dash ? .62 : ground ? .69 : .05)) / (dash ? .38 : ground ? .31 : .32))
    const size = ((charged ? 240 : 127) + 48 * reveal + 60 * decay) / crest.texture.width
    crest.scale.set(dir * size, size)
    crest.alpha = reveal * (1 - smooth(decay)) * (ground ? .92 : .85)
    if (dash && articulated?.art.tip) {
      const edge = samples.at(-1)
      if (!edge) { crest.alpha = 0; return }
      crest.position.set(edge.tip.x, edge.tip.y)
      crest.scale.set(dir * size * .5, size * .5)
      crest.angle = dir * (-7 + reveal * 12 + 9 * decay)
      crest.alpha *= .6
    } else if (ground) {
      crest.position.set(target, PET_Y + 64 - 103 * reveal - 32 * decay)
      crest.alpha *= .78
    } else if (motion && dash) {
      // Keep the crystal shell visible through the shoulder check.
      crest.position.set(point.x + dir * 74, PET_Y + 40)
      crest.alpha *= .46
    } else {
      const reach = dash ? dir * (69 + 81 * reveal) : 0
      crest.position.set(point.x + reach + dir * 45 * decay, point.y - (dash ? 88 - 48 * reveal : 0) + 22 * decay)
      crest.angle = dir * (dash ? -53 + 68 * reveal + 23 * decay : -84 + time * 124)
    }
  }

  try {
    await animate(playback.ms(prep + flight), t => {
      if (onset && t >= (rhythm.soundAt??0)) {onset();onset=undefined}
      const wind = split ? smooth(t / split) : 1
      const q = split === 1 ? Number(t === 1) : clamp((t - split) / (1 - split))
      if (dash) {
        if (q <= 0) {
          // Beat 1: coiled anticipation pull-back on home magic circle before the flash-step burst
          pet.position.set(launch - dir * 14 * wind, launchY)
        } else {
          pet.position.copyFrom(path(q))
          // Spawn 2 crisp short-lived speed-afterimages during peak dash velocity (ends static PNG sliding!)
          if (motion && arena.battleEffects && q > 0.08 && q < 0.42 && echoes.length < 2) {
            if (echoes.length === 0 || q > 0.23) {
              echoes.push({ image: motion.echo(back), birth: q })
            }
          }
          for (const e of echoes) {
            e.image.alpha = Math.max(0, 0.36 * (1 - smooth((q - e.birth) / 0.34)))
          }
        }
      }
      // The wing stroke, forward surge and recoil are in the animated
      // spine. Keep its takeoff point stable during a linked ranged cast.
      else if (continuing) pet.position.set(launch, launchY)
      else if (articulated || motion) pet.position.set(home, PET_Y)
      else {
        const swing = smooth(q / .62)
        pet.x = home + dir * (-21 * wind + (ground ? 40 : 55) * swing)
        // Take off during anticipation. The feet plant before the first spire.
        const leap = clamp((t - split * .28) / (split * .72 + (1 - split) * .16))
        const rise = ground ? 74 * 4 * leap * (1 - leap) : 28 * swing
        pet.y = PET_Y + 11 * wind - rise
      }
      rig.shadow.y = 36 + PET_Y - pet.y
      rig.shadow.scale.x = (1 - .35 * clamp((PET_Y - pet.y) / 95))
      const cast = clip
        ? (clip.wind * (split ? Math.min(1, t/split) : 1) + (clip.contact-clip.wind)*q) / clip.contact
        : .3 * wind + .7 * (ground ? smooth(q / .41) : articulated && !dash ? smooth(q / .5) : q)
      rig.applyPose(dash ? 'attack' : 'cast', cast)
      rig.pivot.angle += startPose.angle * (1 - wind)
      rig.pivot.y += startPose.y * (1 - wind)
      rig.trackFlightShadow()
      paint(wind, q, 0)
    })
  } catch (error) {
    cleanup()
    throw error
  }
  // The slash, wake and last crystals keep moving through the impact.
  // Their lifetime is independent of the next authoritative event.
  const fade = channel ? (charged ? 455 : 285) : motion?.data.offhand ? (charged ? 405 : 215) : Math.min(prep + flight, playback.settings.impact.vfx_linger_ms * (charged ? 1.17 : .72))
  const tail = animate(playback.ms(fade*rhythm.linger),
    q => paint(1, 1, q)).finally(cleanup)
  return { tail }
}

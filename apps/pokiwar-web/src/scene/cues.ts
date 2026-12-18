import { attackCadence, glide } from './attack-cadence'
import { Container, Graphics } from 'pixi.js'
import { animate, Arena, easeOut } from './arena'
import { coords, elementHue, gems, H, label, PET_X, PET_Y, TILE, W } from './paint'
import { cinderEcho, pressure, ribbon } from './performance-fx'
import { playAttack, smooth } from './attack-motion'
import { drawElementImpact, drawStatusAura, elementGlow, impactShader, ShaderVfx } from './vfx'
import { hasCustomDeliveryAttack, paintDeliveryGuard, paintDeliveryImpact, resolveRankGameFeel } from './delivery-fx'
import { getBespokePetEntry } from '../combat/bespoke-registry'
import { isCompiledPerformance } from './skinned-pet-mesh'
import { wait, type Playback } from '../combat/timing'
import {
  CATALOG_CARDS_BY_ID,
  CATALOG_RAGE_SKILLS_BY_ID,
  getPet,
  getPetUltimateCard,
  isSPlusRank,
  type PetRank,
} from '../combat/catalog'
import { SHAPE_LABELS_VI, ULTIMATE_RULE_LABELS_VI } from '../combat/pet-specs'
import type { BattleEvent, Element, EventOf, Gem, Resource, Side } from '../combat/wire'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import type { CombatAudio } from './audio'
import type { CardCutIn } from '../ui/card-cutin'

const resourceHue = { shield: gems.shield.tone, mana: gems.mana.tone, rage: gems.rage.tone, elemental_charge: gems.elemental.tone }
type Point = { x: number; y: number }
interface CueHud {
  update(event: BattleEvent): void
  tallyPoint(gem: Gem): Point | undefined
  showResource(side: Side, resource: Resource, value: number): boolean
  point(side: Side, resource: Resource): Point
  flash(side: Side, resource: Resource, duration: number): Promise<void>
  showQteCombo?(grade: 'good' | 'perfect', durationMs?: number): void
}
export class Cues {
  private attackElement: Element | null = null
  private charged = false
  private activeCinemaStyle?: string
  private finisherQuake = false
  private readonly skillSounds = new Map<Side, () => void>()
  private attackKind: EventOf<'pet_action_started'>['action_kind'] = 'sword_strike'
  private tail?: Promise<void>
  private rankFeelPreview: PetRank | null = null
  readonly shaders = new ShaderVfx()
  constructor(
    private readonly arena: Arena,
    private readonly hud: CueHud,
    private readonly audio: CombatAudio,
    private readonly cardCutIn: CardCutIn,
    private readonly assetResolver?: AssetManifestResolver,
  ) {}

  setRankFeelPreview(rank: PetRank | null) {
    this.rankFeelPreview = rank
  }

  private resolveEffectiveRank(side: Side): PetRank {
    if (side === 'player' && this.rankFeelPreview) return this.rankFeelPreview
    const spec = this.arena.rigs[side].spec
    return spec.effectiveRank ?? spec.rank
  }

  async play(event: BattleEvent, group: readonly BattleEvent[], p: Playback, _wave?: EventOf<'match_cleared'>) {
    const t = p.settings
    switch (event.type) {
      case 'match_started':
        this.cardCutIn.hide?.()
        for (const stack of Object.values(this.numbers)) {
          for (const text of stack) text.destroy()
          stack.clear()
        }
        this.charged = false
        this.attackElement = null
        this.activeCinemaStyle = undefined
        this.finisherQuake = false
        this.arena.showBoard(true)
        this.arena.replace(event.cells)
        return
      case 'gems_swapped':
      case 'swap_rejected':
        return this.swap(event, p)
      case 'match_cleared':
        this.arena.showBoard(true)
        return this.clear(event, p)
      case 'energy_orbs_launched':
        // Kept in the event stream for replay compatibility. The cluster
        // has already animated on the Pet, so there is no flight barrier.
        return
      case 'resource_updated': {
        this.hud.update(event)
        const resources = new Set<Resource>()
        if (event.delta_shield) resources.add('shield')
        if (event.delta_mana) resources.add('mana')
        if (event.delta_rage) resources.add('rage')
        if (event.delta_elemental) resources.add('elemental_charge')
        // The bars already reflect the commit. Their highlight can finish during windup.
        for (const kind of resources) void this.hud.flash(event.side, kind, p.ms(t.energy_orb.bar_flash_ms))
        return
      }
      case 'card_cut_in_triggered':
      case 'rage_skill_triggered': {
        const card = event.type === 'card_cut_in_triggered'
        const key = card ? event.card_id : event.skill_id
        const cardSpec = card ? CATALOG_CARDS_BY_ID.get(key) : undefined
        const rageSpec = !card ? CATALOG_RAGE_SKILLS_BY_ID.get(key) : undefined
        const spec = cardSpec ?? rageSpec
        const effect = spec?.effect
        const surge = effect?.type === 'board_surge'
        const hasCustomBoardOrRule = Boolean(card && (cardSpec?.board_impact || cardSpec?.ultimate_rule))
        if (card) this.activeCinemaStyle = cardSpec?.cinema_style ?? undefined
        // Rage skills are pure empowered combat attacks (0 board mutation) -> keep board hidden for dramatic combat!
        this.arena.showBoard(card && (hasCustomBoardOrRule || surge || effect?.type === 'gem_transform'))
        const petId = this.arena.rigs[event.actor].spec.id
        const profile = attackCadence(this.arena.rigs[event.actor].spec, card ? 'card_cast' : 'rage_skill')
        const clip = profile.soundSlot
          ? this.assetResolver?.resolveSharedAudio(profile.soundSlot)
          : this.assetResolver?.resolveSkillAudio(petId, key) ?? this.assetResolver?.resolveEffect('card')
        const bespokeSkill = getBespokePetEntry(petId)
        const skillTraj = card
          ? (bespokeSkill?.vfx.ultimate?.trajectory ?? bespokeSkill?.vfx.rage.trajectory)
          : bespokeSkill?.vfx.rage.trajectory
        const playSound = () =>
          void this.audio.playClipOrCue(clip, 'card', t, 1, profile.sound, {
            trajectory: skillTraj,
            element: this.arena.rigs[event.actor].spec.element,
            actionKind: card ? 'card_cast' : 'rage_skill',
          })
        this.skillSounds.delete(event.actor)
        const delayedGuard = profile.soundAt && effect?.type === 'guard_buff'
        if (profile.soundAt && (surge || effect?.type === 'power_strike' || hasCustomBoardOrRule))
          this.skillSounds.set(event.actor, playSound)
        else if (!delayedGuard) playSound()
        const art = this.assetResolver?.resolvePet(petId)
        const carry = !card && p.chain?.previous && this.arena.rigs[event.actor].performance
        this.hud.showQteCombo?.(card ? 'perfect' : 'good', p.ms(card ? 920 : 760))
        this.audio.playUiCue?.(card ? 'qte_perfect' : 'qte_good')
        await Promise.all([
          carry && animate(p.ms(120), q => carry.connect('rage_skill', .58*q)),
          card ? this.cardCutIn.show(event, p, art?.displayName ?? getPet(petId).name, art?.skillArt || art?.spriteUrl)
            : this.hud.flash(event.actor, 'rage', p.ms(120)),
          surge && !hasCustomBoardOrRule && this.resonate(event.actor, p),
          effect?.type === 'guard_buff' && this.guard(event.actor, p, profile, delayedGuard ? playSound : undefined),
        ])
        return
      }
      case 'domain_rule_activated': {
        this.cardCutIn.hide?.()
        this.hud.update(event)
        this.arena.showBoard(true)
        const ruleInfo = ULTIMATE_RULE_LABELS_VI[event.rule_kind]
        const aura = new Graphics()
        aura.blendMode = 'add'
        aura.position.set(PET_X[event.actor], PET_Y - 12)
        this.arena.effects.addChild(aura)
        const ringHue = gems[event.favored_gem]?.tone ?? 0xfacc15
        try {
          await Promise.all([
            this.banner(`✨ ${event.rule_name} · ${ruleInfo?.title ?? 'Quy Luật Riêng'}`, p.ms(620), 114),
            animate(p.ms(460), (q) => {
              aura.clear()
              const r = 38 + 112 * easeOut(q)
              aura.circle(0, 0, r).stroke({ color: ringHue, width: 4 * (1 - q * 0.5), alpha: 0.9 * (1 - q) })
              aura.circle(0, 0, r * 0.65).stroke({ color: 0xfef08a, width: 2.5, alpha: 0.95 * (1 - q) })
            }),
          ])
        } finally {
          aura.destroy()
        }
        return
      }
      case 'domain_rule_progressed': {
        this.hud.update(event)
        const msg = event.stacks >= event.max_stacks
          ? `NỘI NĂNG ĐẦY (${event.stacks}/${event.max_stacks})!`
          : `+${event.gained_stacks} NỘI NĂNG (${event.stacks}/${event.max_stacks})`
        this.floatNumber(event.actor, msg, 0xfde047, p.ms(t.impact.damage_number_pop_ms * 1.4), 28)
        return
      }
      case 'domain_finisher_unleashed': {
        this.cardCutIn.hide?.()
        this.hud.update(event)
        this.activeCinemaStyle = event.cinema_style ?? undefined
        this.finisherQuake = true
        this.arena.showBoard(false)
        this.arena.setDramaticBackdrop(0xf59e0b, 0.82)
        await this.banner(`💥 NỘI NĂNG VIÊN MÃN · ${event.rule_name}!`, p.ms(520), 148)
        return
      }
      case 'passive_triggered':
        this.hud.update(event)
        return
      case 'board_gems_transformed':
        this.arena.showBoard(true)
        return this.transform(event, p)
      case 'board_pattern_resolved':
        this.arena.showBoard(true)
        return this.playBoardPattern(event, p)
      case 'resource_drained':
        return this.drain(event, p)
      case 'pet_action_started':
        return this.windup(event, p)
      case 'damage_impact':
        return this.impact(event, p)
      case 'gems_fell':
        // The reducer pairs moves and new gems in the same group. Let the
        // closing event own the clock so they cannot land on different ticks.
        if (group.some(e => e.type === 'gems_spawned' && e.wave === event.wave)) return
        return this.refill(event.moves, [], p)
      case 'gems_spawned': {
        const fall = group.find(e => e.type === 'gems_fell' && e.wave === event.wave)
        return this.refill(fall?.type === 'gems_fell' ? fall.moves : [], event.spawns, p)
      }
      case 'board_shuffled':
        await this.banner(event.reason === 'deadlock' ? 'Xáo bàn - Hết nước đi' : 'Xáo bàn - Kết thúc chuỗi', p.ms(t.deadlock.banner_ms))
        await animate(p.ms(t.deadlock.shuffle_ms / 2), (q) => { this.arena.pieces.alpha = 1 - q })
        this.arena.replace(event.cells)
        await animate(p.ms(t.deadlock.shuffle_ms / 2), (q) => { this.arena.pieces.alpha = q })
        return
      case 'extra_turn_granted':
        this.cardCutIn.hide?.()
        this.arena.showBoard(true)
        return this.banner('Thêm lượt!', p.ms(t.turn.extra_turn_banner_ms), 115)
      case 'pet_fainted': {
        this.arena.showBoard(false)
        const rig = this.arena.rigs[event.side]
        const faintClip = this.assetResolver?.resolvePet(rig.spec.id).audio.faint
        void this.audio.playClipOrCue(faintClip, 'hit', t)
        await animate(p.ms(t.pet_action.recover_ms + t.impact.vfx_linger_ms), (q) => {
          rig.applyPose('faint', q)
        })
        return
      }
      case 'turn_ended':
        await this.tail
        this.tail = undefined
        this.cardCutIn.hide?.()
        this.charged = false
        this.activeCinemaStyle = undefined
        this.finisherQuake = false
        this.arena.resetPose(event.side)
        this.arena.showBoard(!Object.values(this.arena.rigs).some(rig => rig.state === 'faint'))
        return wait(p.ms(t.turn.handoff_pause_ms))
      case 'status_ticked':
        this.hud.update(event)
        if (event.damage > 0) {
          this.floatNumber(event.target, `-${event.damage}`, 0xff9d79, p.ms(t.impact.damage_number_pop_ms))
        }
        return
      case 'status_applied': {
        this.hud.update(event)
        const aura = new Graphics()
        aura.position.set(PET_X[event.target], PET_Y - 6)
        this.arena.effects.addChild(aura)
        const hue = elementHue[this.arena.rigs[event.target].spec.element]
        const light = this.shaders.during(aura, () => elementGlow(hue), () =>
          animate(p.ms(t.energy_orb.bar_flash_ms * 2), (q) => drawStatusAura(aura, event.kind, q)),
        ).finally(() => aura.destroy())
        if (p.chain) this.overlap.push(light)
        else await light
        return
      }
      case 'match_ended': {
        this.cardCutIn.hide?.()
        this.arena.setDramaticBackdrop(null, 0)
        this.arena.pieces.alpha = 1
        this.hud.update(event)
        if (event.winner) {
          const winnerRig = this.arena.rigs[event.winner]
          const victoryClip =
            this.assetResolver?.resolvePet(winnerRig.spec.id).audio.victory ??
            (event.winner === 'player' ? this.assetResolver?.resolveSharedAudio('sfx_evolve_win') : undefined)
          if (victoryClip) void this.audio.playClipOrCue(victoryClip, 'card', t)
          await animate(p.ms(380), (q) => winnerRig.applyPose('victory', q))
          winnerRig.resetAfterTurn()
        }
        return
      }
      case 'turn_started':
      case 'status_expired':
        this.hud.update(event)
        return
    }
    const exhaustive: never = event
    throw new Error(`Sự kiện diễn hoạt không được hỗ trợ: ${JSON.stringify(exhaustive)}`)
  }

  private async swap(event: EventOf<'gems_swapped' | 'swap_rejected'>, p: Playback) {
    const first = this.arena.cells.get(event.from)
    const second = this.arena.cells.get(event.to)
    if (!first || !second || first === second) return
    const a = coords(event.from), b = coords(event.to)
    const bounce = event.type === 'swap_rejected'
    void this.audio.playClipOrCue(this.assetResolver?.resolveEffect('swap'), 'swap', p.settings)
    const easing = p.settings.swap.easing === 'easeOutCubic' ? easeOut
      : p.settings.swap.easing === 'easeOutQuad' ? (q: number) => 1 - (1 - q) ** 2 : (q: number) => q
    await animate(p.ms(bounce ? p.settings.swap.reject_bounce_ms : p.settings.swap.duration_ms), (q) => {
      const distance = bounce ? 0.23 * Math.sin(Math.PI * q) : easing(q)
      first.position.set(a.x + (b.x - a.x) * distance, a.y + (b.y - a.y) * distance)
      second.position.set(b.x + (a.x - b.x) * distance, b.y + (a.y - b.y) * distance)
    })
    if (bounce) return
    this.arena.cells.set(event.from, second)
    this.arena.cells.set(event.to, first)
  }

  private async clear(event: EventOf<'match_cleared'>, p: Playback) {
    const { match_clear: beat, cascade } = p.settings
    if (event.wave > 1) await wait(p.ms(cascade.pause_between_waves_ms))
    const preview = beat.anticipate_pulse_ms
    void this.audio.playClipOrCue(this.assetResolver?.resolveEffect('match'), 'match', p.settings, event.combo_index)
    if (event.combo_index >= 2) {
      void this.banner(`LIÊN HOÀN ×${event.combo_index}!`, p.ms(beat.match4_banner_ms), 146)
    }
    await Promise.all(event.clusters.map(async (cluster, index) => {
      if (index && beat.stagger_per_cluster_ms) await wait(p.ms(index * beat.stagger_per_cluster_ms))
      const pieces = cluster.cells.flatMap((cell) => this.arena.cells.get(cell) ?? [])
      const color = gems[cluster.gem].tone
      const shape = { line3: '', line4: '4 VIÊN', line5: '5 VIÊN', shape_l: 'HÌNH L', shape_t: 'HÌNH T' }[cluster.shape]
      const anchor = coords(cluster.anchor_cell)
      const banner = shape
        ? this.banner(shape, p.ms(beat.match4_banner_ms), anchor.y, anchor.x)
        : Promise.resolve()
      await animate(p.ms(preview), (q) => {
        for (const piece of pieces) { piece.tint = 0xfff4ea; piece.scale.set(1 + smooth(q) * .11) }
      })
      this.arena.rigs[event.actor].absorption.start(cluster.gem, cluster.cells.length, p.ms(1))
      const ring = new Graphics()
      ring.position.copyFrom(coords(cluster.anchor_cell))
      this.arena.effects.addChild(ring)
      await animate(p.ms(beat.burst_ms), (q) => {
        ring.clear()
        // Let the player see every matched cell before the pieces settle.
        const bloom = easeOut(q)
        for (const piece of pieces) {
          ring.circle(piece.x - anchor.x, piece.y - anchor.y, 12 + bloom * 18)
            .stroke({ color, alpha: .9 * (1 - q), width: 2.5 })
          piece.alpha = 1 - smooth(q)
          piece.scale.set(1.11 - .86 * smooth(q))
        }
        for (let i = 0; i < 9; i++) {
          const angle = i / 9 * Math.PI * 2
          ring.circle(Math.cos(angle) * 30 * q, Math.sin(angle) * 30 * q, 2.5 * (1 - q)).fill(color)
        }
      })
      ring.destroy()
      for (const cell of cluster.cells) { this.arena.cells.get(cell)?.destroy({ children: true }); this.arena.cells.delete(cell) }
      await banner
    }))
  }

  // A defensive Ultimate has no damage_impact. Its own contact marker
  // anchors the shield bloom. Only committed resource events change the HUD.
  private async guard(side: Side, p: Playback, rhythm:ReturnType<typeof attackCadence>, onset?: () => void) {
    const hue = Number.parseInt(rhythm.tint.slice(1),16)
    const rig = this.arena.rigs[side]
    const art = this.assetResolver?.resolvePet(rig.spec.id, rhythm.effect)
    const motion = rig.performance
    const clip = motion?.select('guard_buff')
    if(motion)motion.adjustments=rhythm.joints
    const backGuard = this.arena.lighting.addChild(new Container())
    const frontGuard = this.arena.effects.addChild(new Container())
    const pulse = frontGuard.addChild(new Graphics())
    backGuard.alpha = frontGuard.alpha = rhythm.opacity
    const contact = (motion && clip ? 1000 * clip.contact / motion.data.fps : p.settings.card_cutin.enter_ms) * rhythm.load
    const total = contact + (motion?.recoveryMs ?? p.settings.card_cutin.hold_ms)*rhythm.recover
    try {
      // Raise the shield on the downstroke and leave time for the wings to reopen.
      const lift = (motion?.data.wingL ? contact * .78 : contact)*rhythm.release
      const duration = lift + total - contact
      await animate(p.ms(duration), t => {
        const elapsed = duration * t
        const frame = elapsed < lift ? elapsed * contact / lift : contact + elapsed - lift
        const rise = Math.min(1, frame / contact)
        if (onset && rise >= (rhythm.soundAt ?? 0)) {
          onset()
          onset = undefined
        }
        const fade = Math.max(0, (frame - contact) / (total - contact))
        if (frame <= contact) rig.applyPose('cast', rise)
        else if (motion) motion.returnToStance(fade)
        else rig.releasePose(fade)
        const centre = motion?.data.wingL && motion.joint(this.arena.world, 'body')
        const cx = centre?.x ?? PET_X[side], cy = centre?.y ?? PET_Y - 27
        rig.trackFlightShadow()
        paintDeliveryGuard({
          delivery: art?.delivery,
          back: backGuard,
          front: frontGuard,
          gfx: pulse,
          primaryTexture: this.arena.effectTexture(art?.primaryUrl),
          runeTexture: this.arena.effectTexture(art?.runeUrl),
          cx,
          cy,
          primary: art?.accent ?? hue,
          secondary: art?.secondaryAccent ?? 0xc3faff,
          rise,
          fade,
          t,
        })
      })
    } finally {
      frontGuard.destroy({ children: true })
      backGuard.destroy({ children: true })
      rig.resetAfterTurn()
    }
  }

  private async resonate(side: Side, p: Playback) {
    if (!this.arena.battleEffects) return
    const pieces = Array.from(this.arena.cells, ([cell, piece]) =>
      ({ cell, piece, alpha: piece.alpha, active: piece.label === 'elemental' }))
    const active = pieces.filter(item => item.active)
    const hue = resourceHue.elemental_charge
    const halo = this.arena.effects.addChild(new Graphics())
    const caption = this.arena.effects.addChild(label('Cộng hưởng · ' + active.length + ' ngọc Hệ', 22, hue))
    caption.position.set(W / 2, 112)
    const { card_cutin, energy_orb } = p.settings
    try {
      await animate(p.ms(card_cutin.enter_ms + card_cutin.hold_ms), q => {
        const intensity = Math.min(1, q * 4)
        halo.clear()
        for (const { piece, alpha, active } of pieces) {
          if (!active) piece.alpha = alpha * (1 - .71 * intensity)
          else halo.circle(piece.x, piece.y, 20 + 5 * Math.sin(q * Math.PI))
            .stroke({ width: 3, color: hue, alpha: intensity })
        }
      })
      const target = { x: PET_X[side], y: PET_Y - 40 }
      await Promise.all(active.map(({ cell }) =>
        this.orb(coords(cell), target, hue, p.ms(energy_orb.flight_ms), energy_orb.arc_height_px)))
    } finally {
      for (const { piece, alpha } of pieces) piece.alpha = alpha
      halo.destroy()
      caption.destroy()
    }
  }

  private makeOrb(tint: number) {
    const light = new Graphics().circle(0,0,9).fill({ color: tint, alpha: 0.23 })
      .circle(0,0,4.3).fill(tint).circle(0,0,2).fill(0xffffff)
    this.arena.effects.addChild(light)
    return light
  }

  private moveOrb(light: Container, start: Point, end: Point, q: number, arc: number) {
    const x = start.x + (end.x - start.x) * q, y = start.y + (end.y - start.y) * q
    light.position.set(x, y - 4 * arc * q * (1 - q))
  }

  private async orb(start: Point, end: Point, tint: number, duration: number, arc: number) {
    const light = this.makeOrb(tint)
    try {
      await animate(duration, (q) => this.moveOrb(light, start, end, q, arc))
    } finally {
      light.destroy()
    }
  }

  private async transform(event: EventOf<'board_gems_transformed'>, p: Playback) {
    const beat = p.settings.gem_transform
    await Promise.all(event.changes.map(async ({ cell, to_gem }, i) => {
      if (i) await wait(p.ms(beat.stagger_per_cell_ms * i))
      const previous = this.arena.cells.get(cell)
      await animate(p.ms(beat.wave_ms / 2), (q) => previous?.scale.set(1 - q, 1))
      previous?.destroy({ children: true })
      const piece = this.arena.add(cell, to_gem)
      await animate(p.ms(beat.wave_ms / 2), (q) => piece.scale.set(q, 1))
      piece.alpha = 0.62
      await animate(p.ms(beat.flash_ms), (q) => { piece.alpha = 0.62 + 0.38 * q })
    }))
  }

  private async drain(event: EventOf<'resource_drained'>, p: Playback) {
    const { resource_drain: beat, energy_orb } = p.settings
    const kinds = (['mana', 'rage'] as const).filter((kind) => event[`${kind}_drained`] > 0)
    await Promise.all(kinds.map(async (kind, i) => {
      if (i) await wait(p.ms(beat.stagger_ms * i))
      await this.orb(this.hud.point(event.target, kind), this.hud.point(event.actor, kind), resourceHue[kind],
        p.ms(beat.flight_ms), energy_orb.arc_height_px)
    }))
    this.hud.update(event)
    await Promise.all(kinds.flatMap((kind) =>
      [event.target, event.actor].map((side) => this.hud.flash(side, kind, p.ms(energy_orb.bar_flash_ms)))))
  }

  private async windup(event: EventOf<'pet_action_started'>, p: Playback) {
    const rig = this.arena.rigs[event.actor]
    this.arena.showBoard(false)
    const motion = rig.performance
    const prepare = event.action_kind === 'sword_strike' || event.action_kind === 'elemental_cast'
    if (motion && prepare) {
      const rhythm = attackCadence(rig.spec,event.action_kind)
      await animate(p.ms(p.settings.pet_action.focus_ms * rhythm.focus), q => {
        if (p.chain?.previous) motion.connect(event.action_kind, q)
        else motion.prepare(event.action_kind, q)
      })
    }
    const cue=attackCadence(rig.spec,event.action_kind)
    if(motion)motion.adjustments=cue.joints
    let onset:(()=>void)|undefined
    if (prepare) {
      const clip = cue.soundSlot
        ? this.assetResolver?.resolveSharedAudio(cue.soundSlot)
        : this.assetResolver?.resolvePet(rig.spec.id).audio.attack_normal ??
          this.assetResolver?.resolveEffect('attack_normal', rig.spec.element)
      const bespoke = getBespokePetEntry(rig.spec.id)
      const traj =
        event.action_kind === 'elemental_cast'
          ? bespoke?.vfx.elemental.trajectory
          : bespoke?.vfx.basic.trajectory
      onset = () =>
        void this.audio.playClipOrCue(clip, 'card', p.settings, 1, cue.sound, {
          trajectory: traj,
          element: rig.spec.element,
          actionKind: event.action_kind,
        })
    } else {
      onset = this.skillSounds.get(event.actor)
      this.skillSounds.delete(event.actor)
    }
    this.attackKind = event.action_kind
    this.attackElement = event.element ?? rig.spec.element
    this.charged = event.action_kind === 'rage_skill' || event.action_kind === 'card_cast'
    const effectiveRank = this.resolveEffectiveRank(event.actor)
    const rankFeel = resolveRankGameFeel(effectiveRank, rig.spec.form)
    const allowRankPreviewUltimate =
      event.actor === 'player' && Boolean(this.rankFeelPreview && isSPlusRank(this.rankFeelPreview))
    if (this.charged) {
      const dim = rankFeel.actionDimAlpha(event.action_kind)
      this.arena.pieces.alpha = dim > 0 ? 0.08 : 0.25
      if (dim > 0) {
        this.arena.setDramaticBackdrop(elementHue[this.attackElement], Math.min(0.85, dim * 1.15))
      }
    }
    const artwork = this.assetResolver?.resolvePet(rig.spec.id,attackCadence(rig.spec,event.action_kind).effect)
    const cinemaStyle =
      event.action_kind === 'card_cast'
        ? (this.activeCinemaStyle ?? getPetUltimateCard(rig.spec.id)?.cinema_style ?? undefined)
        : undefined
    const { tail } = await playAttack(this.arena, event, p, this.attackElement, artwork, onset, cinemaStyle, {
      effectiveRank,
      allowRankPreviewUltimate,
    })
    this.tail = tail
  }

  private readonly overlap: Promise<void>[] = []

  private async impact(event: EventOf<'damage_impact'>, p: Playback) {
    const { impact, pet_action } = p.settings
    const rhythm=attackCadence(this.arena.rigs[event.actor].spec,this.attackKind)
    const art = this.assetResolver?.resolvePet(this.arena.rigs[event.actor].spec.id,rhythm.effect)
    const finisher = event.target_hp_after === 0
    const charged = this.charged || finisher
    this.charged = false
    const hue = Number.parseInt(rhythm.tint.slice(1),16)
    const emitter = this.arena.rigs[event.actor].performance
    const passThrough = emitter?.data.offhand && emitter.clip === emitter.data.clips.rage_skill
    const edge = emitter?.clip.kind === 'dash' && !passThrough ? emitter.edge(this.arena.world) : undefined
    const shoulder = emitter?.clip.kind === 'dash' && !edge && !passThrough
    const floorHit = emitter?.clip.kind === 'field'
    const side = event.target === 'player' ? -1 : 1
    const point = {
      x: edge?.tip.x ?? PET_X[event.target] - (shoulder ? side * 53 : 0),
      y: edge?.tip.y ?? PET_Y + (floorHit ? 21 : shoulder ? -4 : -31),
    }
    const hitClip = this.assetResolver?.resolvePet(this.arena.rigs[event.target].spec.id).audio.hit_voice ?? this.assetResolver?.resolveEffect('hit', charged ? this.attackElement ?? undefined : undefined)
    const attackerBespoke = getBespokePetEntry(this.arena.rigs[event.actor].spec.id)
    const impactTraj =
      this.attackKind === 'card_cast'
        ? (attackerBespoke?.vfx.ultimate?.trajectory ?? attackerBespoke?.vfx.rage.trajectory)
        : this.attackKind === 'rage_skill'
          ? attackerBespoke?.vfx.rage.trajectory
          : this.attackKind === 'elemental_cast'
            ? attackerBespoke?.vfx.elemental.trajectory
            : attackerBespoke?.vfx.basic.trajectory
    void this.audio.playClipOrCue(hitClip, 'hit', p.settings, 1, rhythm.sound, {
      trajectory: impactTraj,
      element: this.attackElement ?? this.arena.rigs[event.actor].spec.element,
      actionKind: this.attackKind,
    })
    this.hud.update(event)
    const lifetime = p.ms(impact.damage_number_pop_ms * 1.95)
    if (event.shield_absorbed) {
      const broken = event.target_shield_after === 0
      this.floatNumber(
        event.target,
        broken ? `Phá khiên −${event.shield_absorbed}` : `Khiên −${event.shield_absorbed}`,
        broken ? 0x9ef6ff : 0xffdf9e,
        lifetime,
        broken ? 26 : 25,
      )
    }
    if (event.hp_damage) {
      const baseText =
        event.element_relation === 'advantage'
          ? `−${event.hp_damage} KHẮC HỆ!`
          : event.element_relation === 'disadvantage'
            ? `−${event.hp_damage} Kháng`
            : `−${event.hp_damage}`
      const dmgLabel = event.is_crit ? `BẠO KÍCH! ${baseText}` : baseText
      const dmgColor = event.is_crit
        ? 0xffdf4d
        : event.element_relation === 'advantage'
          ? 0xffcf6b
          : event.element_relation === 'disadvantage'
            ? 0xd6a6a0
            : 0xff7460
      this.floatNumber(event.target, dmgLabel, dmgColor, lifetime, event.is_crit ? 56 : charged ? 53 : 42)
    }
    if (event.lifesteal_heal && event.lifesteal_heal > 0) {
      this.floatNumber(event.actor, `+${event.lifesteal_heal} HP`, 0x4dff9e, lifetime, 34)
    }
    if (event.thorns_damage && event.thorns_damage > 0) {
      this.floatNumber(event.actor, `PHẢN ĐÒN −${event.thorns_damage}`, 0xd88cff, lifetime, 34)
    }
    const flash = new Graphics()
    const recoil = event.target === 'player' ? -1 : 1
    const rays = Array.from({ length: 24 }, (_, i) => {
      const theta = floorHit ? Math.PI * (1.06 + .88 * (i / 24)) : i * 2.4
      return {
        x: Math.cos(theta) + (shoulder ? recoil * .67 : 0),
        y: Math.sin(theta) * (edge ? .56 : 1),
      }
    })
    const echo = edge && charged
    const veil = new Graphics().rect(0, 0, W, H).fill(art?.backdropTint ?? 0x10172f)
    veil.alpha = (charged ? .1 : .04)*(rhythm.flash??1)
    this.arena.lighting.addChild(veil)
    const backFlash = this.arena.lighting.addChild(new Graphics())
    backFlash.blendMode = 'add'
    const next = emitter && !finisher && p.chain?.next ? emitter.data.clips[p.chain.next] : undefined
    const slip = !next && emitter?.clip.kind === 'dash' ? this.arena.lighting.addChild(new Graphics()) : undefined
    if (slip) slip.blendMode = 'add'
    const cinemaStyle =
      this.attackKind === 'card_cast'
        ? (this.activeCinemaStyle ?? getPetUltimateCard(this.arena.rigs[event.actor].spec.id)?.cinema_style ?? undefined)
        : undefined
    const isAuthoredWingChannel = Boolean(
      emitter &&
        !isCompiledPerformance(emitter.data) &&
        emitter.data.emitter &&
        emitter.data.wingL &&
        emitter.data.wingR &&
        emitter.clip.kind === 'wave',
    )
    const rawBespoke = getBespokePetEntry(this.arena.rigs[event.actor].spec.id)
    const bespokeEntry =
      rawBespoke && this.attackKind !== 'guard_buff' && !isAuthoredWingChannel
        ? rawBespoke
        : undefined
    const customImpact =
      hasCustomDeliveryAttack(art?.delivery) ||
      (this.attackKind === 'card_cast' && Boolean(cinemaStyle)) ||
      Boolean(bespokeEntry)
    const impactBack = customImpact ? this.arena.lighting.addChild(new Container()) : undefined
    const burst = customImpact ? undefined : this.arena.effectSprite(art?.impactUrl)
    burst?.position.copyFrom(point)
    if (burst) {
      burst.blendMode = 'screen'
      burst.scale.set((charged ? 138 : 98) / burst.texture.width)
      burst.alpha = .75
    }
    flash.position.copyFrom(point)
    flash.circle(0, 0, 19).fill({ color: 0xffffff, alpha: 0.9 })
    this.arena.effects.addChildAt(flash, 0)
    const impactFront = customImpact ? this.arena.effects.addChildAt(new Container(), 1) : undefined
    try {
      // Keep the contact pose for hit stop, scaled strictly by (effectiveRank, form) game-feel budget.
      const source = this.arena.pets[event.actor]
      const sourceRig = this.arena.rigs[event.actor]
      const effectiveRank = this.resolveEffectiveRank(event.actor)
      const rankFeel = resolveRankGameFeel(effectiveRank, sourceRig.spec.form)
      const allowRankPreviewUltimate =
        event.actor === 'player' && Boolean(this.rankFeelPreview && isSPlusRank(this.rankFeelPreview))
      const baseHoldMs = impact[`hit_stop_${event.hit_stop_tier}_ms`]
      const rankHoldMs =
        this.attackKind === 'card_cast'
          ? Math.max(baseHoldMs, rankFeel.hitstopMs)
          : Math.round(baseHoldMs * (0.65 + (rankFeel.hitstopMs / 80) * 0.45))
      const hold = p.hitStop(rankHoldMs * (finisher ? 1.45 : 1))
      const origin = { x: source.x, y: source.y, angle: sourceRig.pivot.angle, offset: sourceRig.pivot.y }
      const target = this.arena.pets[event.target]
      const targetRig = this.arena.rigs[event.target]
      const targetHome = PET_X[event.target]
      const ultVisual =
        this.attackKind === 'card_cast'
          ? (bespokeEntry?.vfx.ultimate ?? (allowRankPreviewUltimate ? bespokeEntry?.rankPreviewUltimate : null))
          : null
      const bespokeQuake =
        ultVisual?.quakeMul
          ? Math.max(1, ultVisual.quakeMul)
          : 1
      const quakeBoost = (this.finisherQuake ? 1.65 : this.attackKind === 'card_cast' ? 1.25 : 1) * bespokeQuake
      const amplitude = !this.arena.battleEffects
        ? 0
        : rhythm.shake * impact[`shake_px_${event.hit_stop_tier}`] * rankFeel.shakeMul * quakeBoost
      const vfx = rhythm.linger*Math.max(impact.hit_flash_ms, echo ? 450 : 0, impact.vfx_linger_ms * (finisher ? 3.2 : charged ? 1.55 : 1))
      const shaderDuration = Math.min(impact.hit_flash_ms, 130)
      const crossed = Math.abs(origin.x - PET_X[event.actor]) > 100
      const home = PET_X[event.actor]
      // A second melee contact stays inside reach. For a ranged continuation
      // take a curved step out to casting distance without crossing mid-field.
      const bank = next && next.kind === 'wave' && emitter?.data.wingL
      const diving = next?.kind === 'dash' && emitter?.clip.kind === 'wave'
      const spacing = next?.kind === 'dash' ? next.gap + 14 : Math.abs(home-targetHome)*.39
      const settleAt = !next ? home : diving ? origin.x + recoil * 52
        : crossed ? targetHome - recoil * spacing : origin.x + recoil * Math.abs(home-targetHome)*.27
      // The authored recovery already lifts the chest and folds the legs.
      // Keep the turn shallow, then carry the lift into the next wingbeat.
      const settleY = bank ? PET_Y - 18 : diving ? PET_Y - 24 : PET_Y
      const duration = emitter ? emitter.recoveryMs
        : pet_action.recover_ms * (crossed ? charged ? 2.48 : 1.92 : 1.38)
      const fullRecovery = p.ms(duration * rhythm.recover)
      // The victim recoils on its own clock. Resolve the short reaction as
      // the attacker follows through, keeping the next windup at normal speed.
      const reaction = p.ms(targetRig.performance
        ? targetRig.performance.hitMs * (finisher ? 1 : charged ? .86 : .60)
        : impact.screen_shake_ms * 1.52)
      const recovery = next && emitter ? Math.max(fullRecovery * emitter.linkRecovery, reaction - hold) : fullRecovery
      const retreat = (t: number) => glide(t - .085, emitter?.data.claw ? .71 : .65)
      const targetStart = { y: targetRig.pivot.y, angle: targetRig.pivot.angle }
      await Promise.all([
        this.tail,
        ...this.overlap.splice(0),
        this.shaders.during(flash, () => shaderDuration > 0 ? impactShader(event, art?.delivery) : undefined,
          (release) => animate(p.ms(vfx), (q) => {
            const envelope = (1 - smooth(q)) * (charged ? .42 : .15)
            veil.alpha = envelope*(rhythm.flash??1)
            if (burst) {
              burst.alpha = (.75 + .25 * smooth(q * 6)) * (1 - smooth((q - .12) / .88))
              burst.angle = recoil * easeOut(q) * (charged ? 58 : 28)
              const size = charged ? 122 + 201 * easeOut(q) : 86 + 118 * easeOut(q)
              burst.scale.set(size / burst.texture.width)
            }
            const elapsed = q * vfx
            if (elapsed >= shaderDuration) release()
            const flare = Math.max(0, 1 - elapsed / Math.max(1, impact.hit_flash_ms))
            targetRig.setHitFlash(flare)
            if (customImpact) {
              paintDeliveryImpact({
                delivery: art?.delivery,
                bespokeEntry,
                effectiveRank,
                petForm: sourceRig.spec.form,
                allowRankPreviewUltimate,
                vfxOverrides: art?.vfxOverrides,
                cinemaStyle,
                actionKind: this.attackKind,
                flash,
                backFlash,
                frontContainer: impactFront,
                backContainer: impactBack,
                primaryTexture: this.arena.effectTexture(art?.primaryUrl),
                impactTexture: this.arena.effectTexture(art?.impactUrl),
                runeTexture: this.arena.effectTexture(art?.runeUrl),
                targetX: targetHome,
                targetY: PET_Y - 30,
                pointX: point.x,
                pointY: point.y,
                recoil,
                primary: art?.accent ?? hue,
                secondary: art?.secondaryAccent ?? 0xfff5d7,
                q,
                flare,
                charged,
                shieldAbsorbed: event.shield_absorbed,
                hpDamage: event.hp_damage,
                elementRelation: event.element_relation,
              })
            } else if (!burst && !emitter?.data.wingL && !emitter?.data.offhand) {
              drawElementImpact(flash, this.attackElement, q, flare, hue, origin.x - point.x, origin.y - point.y + 6)
            } else {
              flash.clear()
              backFlash.clear()
              if (charged) pressure(backFlash, targetHome, Math.min(1, q * 1.15), art?.accent ?? hue, 190)
              for (let i = 1; flare > 0 && i <= 6; i++) {
                flash.circle(0, 0, (8 + 17 * i) * flare).fill({ color: 0xfff3d7, alpha: .18 * flare })
              }
              if (echo && !emitter?.data.offhand) cinderEcho(flash, elapsed, recoil, hue)
              if (edge && elapsed < 136) {
                ribbon(flash, -recoil * 176, 6, recoil * 322, -28, 14, 13, hue, (1 - elapsed / 136) ** 2)
              }
              if (floorHit || shoulder) pressure(flash, 0, q, hue, charged ? 204 : 110)
              const radius = charged ? 192 : 104
              for (let i = 0; i < rays.length; i++) {
                const r = (41 + radius * easeOut(q)) * (.55 + (i * 31 % 50) / 100)
                const length = (10 + i % 5 * 8) * (1 - q)
                const { x, y } = rays[i]
                const gravity = 105 * q * q
                flash.moveTo(x * r, y * r + gravity).lineTo(x * (r - length), y * (r - length) + gravity)
                  .stroke({ color: i % 3 ? hue : 0xfff4d2, alpha: (1 - q * q), width: 2 + i % 3 })
              }
            }
          })),
        animate(reaction, (q) => {
          // The initial displacement is fast. The feet regain ground gradually.
          const kick = (1 - (1 - Math.min(1, q * 5.5)) ** 3) * (1 - smooth((q - .19) / .67))
          const settle = Math.sin(Math.PI * Math.max(0, (q - .5) * 2)) * .12
          const shake = Math.sin(q * 15) * amplitude * (1 - q) ** 3
          this.arena.shake(amplitude, q)
          this.arena.world.x = recoil * shake * (floorHit ? .22 : .83)
          this.arena.world.y = (floorHit ? .83 : .18) * shake
          target.y = PET_Y - (floorHit ? (charged ? 24 : 11) * kick : 0)
          targetRig.shadow.y = 36 + PET_Y - target.y
          target.x = targetHome + recoil * (kick - settle) * (targetRig.skeleton ? shoulder ? 33 : charged ? 22 : 13 : (charged ? 38 : 21) + amplitude * .7)
          targetRig.applyPose('hit', q)
          targetRig.pivot.angle += targetStart.angle * (1 - smooth(q * 4))
          targetRig.pivot.y += targetStart.y * (1 - smooth(q * 4))
          // The target can breathe again while the attacker is still
          // travelling home. Waiting for both froze short reaction clips.
          if (q === 1) targetRig.resetAfterTurn()
        }),
        animate(hold + recovery, (q) => {
          const elapsed = q * (hold + recovery)
          // Compress motion at contact without pinning every joint for the hold.
          const slow = emitter ? .23 : 0
          const t = recovery ? Math.min(1, (Math.min(elapsed,hold)*slow + Math.max(0,elapsed-hold))/(recovery+slow*hold)) : 1
          if (emitter) emitter.returnToStance(next ? emitter.linkRecovery*t : t)
          const travel = next ? smooth(t) : emitter ? retreat(t) : smooth(t / .87)
          const land = Math.sin(Math.PI * Math.max(0, (t - .8) * 5))
          const arc = 4 * travel * (1 - travel)
          const follow = Math.sin(Math.PI * Math.min(1, t * 3.4))
          const rangedPlanted = !crossed && !next
          source.position.set(
            rangedPlanted
              ? home
              : origin.x + (settleAt - origin.x) * travel + recoil * (crossed || sourceRig.skeleton ? 0 : 6) * follow,
            rangedPlanted
              ? PET_Y
              : origin.y + (settleY - origin.y) * travel - (bank ? 8 * arc : 0) - (crossed || sourceRig.skeleton ? 0 : 9 * arc - 7 * land),
          )
          if (slip && emitter) {
            slip.clear()
            const behind = 1 - retreat(t - .14)
            const start = settleAt + (origin.x - settleAt) * behind
            const dx = source.x - start
            const a = Math.min(1, Math.abs(dx) / 340) * (1 - smooth((t - .65) / .35))
            ribbon(slip, start, PET_Y + 44, dx, 19, 21, edge ? 10 : 16, hue, .64 * a)
            ribbon(slip, start, PET_Y + 79, dx, -4, -8, 4, hue, a)
            pressure(slip, settleAt, (t - .62) / .38, hue, edge ? 66 : 108)
          }
          sourceRig.shadow.y = 36 + PET_Y - source.y
          sourceRig.shadow.scale.x = (1 - Math.max(0, PET_Y - source.y) * .35 / 95)
          sourceRig.trackFlightShadow()
          sourceRig.pivot.angle = origin.angle * (1 - travel) + recoil * (5 * follow - 15 * arc + 3 * land)
          sourceRig.pivot.y = origin.offset * (1 - travel)
          if (sourceRig.skeleton) {
            sourceRig.pivot.angle = 0
            sourceRig.pivot.y = 0
          }
          if (!sourceRig.performance) sourceRig.releasePose(t)
          if (q === 1 && !next) sourceRig.resetAfterTurn()
        }),
      ])
      if (emitter && !finisher && !next) {
        // Both actors are already breathing while the last numbers resolve.
        await wait(p.ms(pet_action.settle_ms * rhythm.settle))
      }
    } finally {
      this.tail = undefined
      if (this.attackKind === 'card_cast') {
        this.finisherQuake = false
        this.activeCinemaStyle = undefined
      }
      this.arena.shake(0, 1)
      this.arena.world.x = this.arena.world.y = 0
      this.arena.rigs[event.target].setHitFlash(0)
      this.arena.setDramaticBackdrop(null, 0)
      this.arena.pieces.alpha = 1
      slip?.destroy()
      backFlash.destroy()
      impactBack?.destroy({ children: true })
      impactFront?.destroy({ children: true })
      veil.destroy()
      burst?.destroy()
      flash.destroy()
    }
  }

  private async refill(
    moves: EventOf<'gems_fell'>['moves'], spawns: EventOf<'gems_spawned'>['spawns'], p: Playback,
  ) {
    const beat = p.settings.board_refill
    const moved = moves.map(move => ({ ...move, piece: this.arena.cells.get(move.from) }))
    for (const { from } of moved) this.arena.cells.delete(from)
    const entries = moved.map(({ from, to, gem, piece }) => {
      const tile = piece ?? this.arena.add(to, gem)
      this.arena.cells.set(to, tile)
      return { tile, start: coords(from).y, dest: coords(to) }
    })
    // New gems enter as a stack above the mask. drop_rows counts from
    // the top edge, so the deepest destination gives the column's offset.
    const depth = Array<number>(8).fill(0)
    for (const { cell, drop_rows } of spawns) depth[cell % 8] = Math.max(depth[cell % 8], drop_rows)
    for (const { cell, gem } of spawns) {
      const dest = coords(cell)
      entries.push({ tile: this.arena.add(cell, gem), start: dest.y - TILE * depth[cell % 8], dest })
    }
    if (!entries.length) return
    await animate(p.ms(beat.fall_ms), q => {
      const progress = q * q
      for (const { tile, start, dest } of entries) tile.position.set(dest.x, start + (dest.y - start) * progress)
    })
    await animate(p.ms(beat.bounce_settle_ms), q => {
      const lift = 5 * Math.sin(q * Math.PI) * (1 - q)
      const squash = Math.sin(q * Math.PI) * (1 - q) * 0.065
      for (const { tile, dest } of entries) {
        tile.y = dest.y - lift
        if (q === 1) tile.scale.set(1, 1)
        else tile.scale.set(1 + squash, 1 - squash)
      }
    })
  }

  private async playBoardPattern(event: EventOf<'board_pattern_resolved'>, p: Playback) {
    this.cardCutIn.hide?.()
    this.arena.showBoard(true)
    const hue = elementHue[this.arena.rigs[event.actor].spec.element]
    const focusHue = gems[event.focus_gem]?.tone ?? hue
    const devours = event.mode !== 'transmute'
    const layer = new Graphics()
    layer.blendMode = 'add'
    this.arena.effects.addChild(layer)
    const anchorPt = coords(event.anchor_cell)
    const pts = event.cells.map((cell) => ({ cell, pt: coords(cell), piece: this.arena.cells.get(cell) }))
    const shapeLabel = SHAPE_LABELS_VI[event.shape] ?? event.shape
    const caption = this.arena.effects.addChild(label(`${shapeLabel} · ${event.cells.length} ngọc`, 22, focusHue))
    caption.position.set(W / 2, 112)
    const dur = p.ms(320)
    try {
      await animate(dur, (q) => {
        layer.clear()
        const fade = Math.sin(Math.PI * Math.min(1, q))
        layer
          .circle(anchorPt.x, anchorPt.y, 18 + 150 * easeOut(q))
          .stroke({ color: hue, width: Math.max(1.5, 6 * (1 - q)), alpha: 0.88 * fade })
        for (let idx = 0; idx < pts.length; idx++) {
          const { pt, piece } = pts[idx]
          const cellGem = event.eaten_gems?.[idx] ?? event.focus_gem
          const cellHue = gems[cellGem]?.tone ?? focusHue
          const half = TILE * (0.45 + 0.08 * Math.sin(q * Math.PI))
          layer
            .roundRect(pt.x - half, pt.y - half, half * 2, half * 2, 10)
            .fill({ color: cellHue, alpha: 0.5 * fade })
            .stroke({ color: 0xffffff, width: 2.2, alpha: 0.92 * fade })
          if (q < 0.72) {
            layer
              .moveTo(anchorPt.x, anchorPt.y)
              .lineTo(pt.x, pt.y)
              .stroke({ color: hue, width: 1.8, alpha: 0.48 * (1 - q) })
          }
          if (devours && piece && !piece.destroyed) {
            const shrink = smooth(Math.max(0, (q - 0.32) / 0.68))
            piece.alpha = 1 - shrink
            piece.scale.set(1.08 - 0.85 * shrink)
          }
        }
      })
      if (devours && pts.length > 0) {
        this.arena.rigs[event.actor].absorption.start(event.focus_gem, pts.length, p.ms(1))
        for (const { cell } of pts) {
          this.arena.cells.get(cell)?.destroy({ children: true })
          this.arena.cells.delete(cell)
        }
        const target = { x: PET_X[event.actor], y: PET_Y - 40 }
        const orbMs = p.ms(Math.min(260, p.settings.energy_orb.flight_ms))
        const arc = p.settings.energy_orb.arc_height_px
        await Promise.all(
          pts.slice(0, 12).map(({ pt }, idx) => {
            const cellGem = event.eaten_gems?.[idx] ?? event.focus_gem
            return this.orb(pt, target, gems[cellGem]?.tone ?? focusHue, orbMs, arc)
          }),
        )
      }
    } finally {
      layer.destroy()
      caption.destroy()
    }
  }

  private async banner(content: string, duration: number, y = 220, x = W / 2) {
    const type = label(content, 22, 0xffe2a8)
    type.position.set(x, y)
    this.arena.effects.addChild(type)
    await animate(duration, (q) => {
      type.alpha = Math.min(1, q * 6, (1 - q) * 6)
      type.y = y - 9 * easeOut(q)
    })
    type.destroy()
  }

  private readonly numbers = {
    player: new Set<ReturnType<typeof label>>(),
    opponent: new Set<ReturnType<typeof label>>(),
  }

  // Popups live outside the blocking combat timeline. New hits lift earlier
  // numbers on the same side, leaving the central board free for input.
  private floatNumber(side: Side, value: string, color: number, duration: number, size = 34) {
    const stack = this.numbers[side]
    const text = label(value, size, color)
    const baseline = PET_Y - 102
    text.position.set(PET_X[side], baseline)
    // Keep later wing rays and contact flashes behind earlier hits.
    this.arena.effects.sortableChildren = true
    text.zIndex = 100
    this.arena.effects.addChild(text)
    stack.add(text)
    for (const [index, older] of [...stack].reverse().entries()) {
      if (index > 4) {
        stack.delete(older)
        older.destroy()
      } else if (index) older.y = Math.min(older.y, baseline - index * 42)
    }
    let raised = 0
    void animate(duration, (q) => {
      if (text.destroyed) return
      const index = [...stack].reverse().indexOf(text)
      // Shield and HP loss can arrive on the very same frame. Reserve a
      // separate row immediately, before the first pop is rendered.
      raised = Math.max(raised, 42 * index)
      text.y = baseline - raised - 21 * easeOut(q)
      const scale = index ? Math.min(1, 33 / size) : 1 + .18 * Math.sin(Math.PI * Math.min(1, q * 5))
      text.scale.set(scale)
      text.alpha = Math.min(1, (1 - q) * 4)
    }).finally(() => {
      if (stack.delete(text)) text.destroy()
    })
  }
}

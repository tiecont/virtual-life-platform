import { Graphics } from 'pixi.js'
import { animate, Arena, easeOut } from './arena'
import { coords, elementHue, gems, label, PET_X, PET_Y, TILE, W } from './paint'
import { drawElementActionChannel, drawElementImpact, drawStatusAura, elementGlow, impactShader, ShaderVfx } from './vfx'
import { wait, type Playback } from '../combat/timing'
import { resourceFlights } from '../combat/resource-flight'
import type { BattleEvent, Element, EventOf, Gem, Resource, Side } from '../combat/wire'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import type { CombatAudio } from './audio'
import type { CardCutIn } from '../ui/card-cutin'

const resourceHue = { shield: 0xf5c679, mana: 0x74dfff, rage: 0xcda2ff, elemental_charge: 0x8ce5af }
type Point = { x: number; y: number }
interface CueHud {
  update(event: BattleEvent): void
  tallyPoint(gem: Gem): Point | undefined
  showResource(side: Side, resource: Resource, value: number): boolean
  point(side: Side, resource: Resource): Point
  flash(side: Side, resource: Resource, duration: number): Promise<void>
}
export class Cues {
  private attackElement: Element | null = null
  readonly shaders = new ShaderVfx()
  constructor(
    private readonly arena: Arena,
    private readonly hud: CueHud,
    private readonly audio: CombatAudio,
    private readonly cardCutIn: CardCutIn,
    private readonly assetResolver?: AssetManifestResolver,
  ) {}

  async play(event: BattleEvent, group: readonly BattleEvent[], p: Playback, wave?: EventOf<'match_cleared'>) {
    const t = p.settings
    switch (event.type) {
      case 'match_started':
        this.arena.replace(event.cells)
        return
      case 'gems_swapped':
      case 'swap_rejected':
        return this.swap(event, p)
      case 'match_cleared':
        return this.clear(event, p)
      case 'energy_orbs_launched':
        // The group's resource commit owns the shared flight clock.
        return
      case 'resource_updated': {
        const incoming = group.filter((cue): cue is EventOf<'energy_orbs_launched'> => cue.type === 'energy_orbs_launched')
        if (incoming.length) {
          await this.collect(incoming, event, p, wave)
          this.hud.update(event)
          return
        }
        this.hud.update(event)
        const resources = new Set<Resource>()
        if (event.delta_shield) resources.add('shield')
        if (event.delta_mana) resources.add('mana')
        if (event.delta_rage) resources.add('rage')
        if (event.delta_elemental) resources.add('elemental_charge')
        await Promise.all([...resources].map((kind) => this.hud.flash(event.side, kind, p.ms(t.energy_orb.bar_flash_ms))))
        return
      }
      case 'card_cut_in_triggered': {
        const petId = this.arena.rigs[event.actor].spec.id
        const clip = this.assetResolver?.resolveSkillAudio(petId, event.card_id) ?? this.assetResolver?.resolveEffect('card')
        void this.audio.playClipOrCue(clip, 'card', t)
        return this.cardCutIn.show(event, p)
      }
      case 'rage_skill_triggered': {
        const petId = this.arena.rigs[event.actor].spec.id
        const clip = this.assetResolver?.resolveSkillAudio(petId, event.skill_id) ?? this.assetResolver?.resolveEffect('card')
        void this.audio.playClipOrCue(clip, 'card', t)
        return this.banner(`Nộ: ${event.skill_name}`, p.ms(t.card_cutin.enter_ms + t.card_cutin.hold_ms))
      }
      case 'passive_triggered':
        this.hud.update(event)
        return
      case 'board_gems_transformed':
        return this.transform(event, p)
      case 'resource_drained':
        return this.drain(event, p)
      case 'pet_action_started':
        return this.windup(event, p)
      case 'damage_impact':
        return this.impact(event, p)
      case 'gems_fell': {
        const moves = event.moves.map((move) => ({ ...move, piece: this.arena.cells.get(move.from) }))
        for (const move of moves) this.arena.cells.delete(move.from)
        return this.refill(moves.map(({ to, from, gem, piece }) => ({
          cell: to, piece: piece ?? this.arena.add(to, gem), rows: Math.floor(to / 8) - Math.floor(from / 8),
        })), p)
      }
      case 'gems_spawned':
        return this.refill(event.spawns.map(({ cell, gem, drop_rows }) => ({
          cell, piece: this.arena.add(cell, gem), rows: drop_rows,
        })), p)
      case 'board_shuffled':
        await this.banner(event.reason === 'deadlock' ? 'Xáo bàn - Hết nước đi' : 'Xáo bàn - Kết thúc chuỗi', p.ms(t.deadlock.banner_ms))
        await animate(p.ms(t.deadlock.shuffle_ms / 2), (q) => { this.arena.pieces.alpha = 1 - q })
        this.arena.replace(event.cells)
        await animate(p.ms(t.deadlock.shuffle_ms / 2), (q) => { this.arena.pieces.alpha = q })
        return
      case 'extra_turn_granted':
        return this.banner('Thêm lượt!', p.ms(t.turn.extra_turn_banner_ms))
      case 'pet_fainted': {
        const rig = this.arena.rigs[event.side]
        const faintClip = this.assetResolver?.resolvePet(rig.spec.id).audio.faint
        void this.audio.playClipOrCue(faintClip, 'hit', t)
        await animate(p.ms(t.pet_action.recover_ms + t.impact.vfx_linger_ms), (q) => {
          rig.applyPose('faint', q)
        })
        return
      }
      case 'turn_ended':
        return wait(p.ms(t.turn.handoff_pause_ms))
      case 'status_ticked':
        this.hud.update(event)
        if (event.damage > 0) {
          await this.floatNumber(PET_X[event.target], PET_Y, `-${event.damage}`, 0xff9d79, p.ms(t.impact.damage_number_pop_ms))
        }
        return
      case 'status_applied': {
        this.hud.update(event)
        const aura = new Graphics()
        aura.position.set(PET_X[event.target], PET_Y - 6)
        this.arena.effects.addChild(aura)
        const hue = elementHue[this.arena.rigs[event.target].spec.element]
        try {
          await this.shaders.during(aura, () => elementGlow(hue), () =>
            animate(p.ms(t.energy_orb.bar_flash_ms * 2), (q) => drawStatusAura(aura, event.kind, q)),
          )
        } finally {
          aura.destroy()
        }
        return
      }
      case 'match_ended': {
        const victoryClip = event.winner && (
          this.assetResolver?.resolvePet(this.arena.rigs[event.winner].spec.id).audio.victory ??
          (event.winner === 'player' ? this.assetResolver?.resolveSharedAudio('sfx_evolve_win') : undefined)
        )
        if (victoryClip) void this.audio.playClipOrCue(victoryClip, 'card', t)
        this.hud.update(event)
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
    const easing = p.settings.swap.easing === 'easeOutCubic' ? easeOut : (q: number) => q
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
    const preview = Math.max(beat.anticipate_pulse_ms, event.wave > 1 ? cascade.pause_between_waves_ms : 0)
    void this.audio.playClipOrCue(this.assetResolver?.resolveEffect('match'), 'match', p.settings, event.combo_index)
    await Promise.all(event.clusters.map(async (cluster, index) => {
      if (index && beat.stagger_per_cluster_ms) await wait(p.ms(index * beat.stagger_per_cluster_ms))
      const pieces = cluster.cells.flatMap((cell) => this.arena.cells.get(cell) ?? [])
      const color = gems[cluster.gem].tone
      const shape = { line3: '', line4: '4 VIÊN', line5: '5 VIÊN', shape_l: 'HÌNH L', shape_t: 'HÌNH T' }[cluster.shape]
      const banner = shape
        ? this.banner(shape, p.ms(Math.min(beat.match4_banner_ms, preview + beat.burst_ms)), 229 + 22 * index)
        : Promise.resolve()
      await animate(p.ms(preview), (q) => {
        for (const piece of pieces) { piece.tint = 0xffeedd; piece.scale.set(1 + q * 0.18) }
      })
      const ring = new Graphics()
      ring.position.copyFrom(coords(cluster.anchor_cell))
      this.arena.effects.addChild(ring)
      await animate(p.ms(beat.burst_ms), (q) => {
        ring.clear().circle(0, 0, 5 + q * 39).stroke({ color, alpha: 1 - q, width: 3 })
        for (let i = 0; i < 9; i++) {
          const angle = i / 9 * Math.PI * 2
          ring.circle(Math.cos(angle) * 30 * q, Math.sin(angle) * 30 * q, 2.5 * (1 - q)).fill(color)
        }
        for (const piece of pieces) { piece.alpha = 1 - q; piece.scale.set(1.18 + q * 0.32) }
      })
      ring.destroy()
      for (const cell of cluster.cells) { this.arena.cells.get(cell)?.destroy(); this.arena.cells.delete(cell) }
      await banner
    }))
  }

  private async collect(
    incoming: readonly EventOf<'energy_orbs_launched'>[],
    commit: EventOf<'resource_updated'>,
    p: Playback,
    wave?: EventOf<'match_cleared'>,
  ) {
    const beat = p.settings.energy_orb
    const flightMs = p.ms(beat.flight_ms)
    const scheduled = resourceFlights(incoming, commit, flightMs, p.ms(beat.stagger_per_orb_ms))
    if (!scheduled.length) return
    const endpoints = new Map<Resource, Point>()
    const gemByCell = new Map(wave?.clusters.flatMap(({ gem, cells }) => cells.map((cell) => [cell, gem] as const)))
    const flights = scheduled.map((flight) => {
      if (!endpoints.has(flight.resource)) {
        endpoints.set(flight.resource, this.hud.point(commit.side, flight.resource))
      }
      const light = this.makeOrb(resourceHue[flight.resource])
      light.visible = false
      const gem = gemByCell.get(flight.cell)
      const start = (gem && this.hud.tallyPoint(gem)) || coords(flight.cell)
      return { ...flight, light, start, end: endpoints.get(flight.resource)! }
    })
    let landed = 0
    let elapsed = 0
    let previousFrame = performance.now()
    try {
      await new Promise<void>((resolve, reject) => {
        const frame = (now: number) => {
          try {
            // Keep each landing beat visible on slow frames. Excess wall time
            // never jumps across the next jewel's landing.
            elapsed = Math.min(flights[landed].land, elapsed + Math.max(0, now - previousFrame))
            previousFrame = now
            while (landed < flights.length && flights[landed].land <= elapsed) {
              const { resource, value, light } = flights[landed++]
              light.visible = false
              if (this.hud.showResource(commit.side, resource, value)) {
                // The flash tails off under the next chip/beat.
                void this.hud.flash(commit.side, resource, p.ms(beat.bar_flash_ms))
              }
            }
            if (landed === flights.length) {
              resolve()
              return
            }
            for (let i = landed; i < flights.length; i++) {
              const { start, end, launch, light } = flights[i]
              if (launch > elapsed) break
              light.visible = true
              this.moveOrb(light, start, end, (elapsed - launch) / flightMs, beat.arc_height_px)
            }
            requestAnimationFrame(frame)
          } catch (error) {
            reject(error)
          }
        }
        frame(previousFrame)
      })
    } finally {
      for (const { light } of flights) light.destroy()
    }
  }

  private makeOrb(tint: number) {
    const light = new Graphics().circle(0,0,9).fill({ color: tint, alpha: 0.23 })
      .circle(0,0,4.3).fill(tint).circle(0,0,2).fill(0xffffff)
    this.arena.effects.addChild(light)
    return light
  }

  private moveOrb(light: Graphics, start: Point, end: Point, q: number, arc: number) {
    const x = start.x + (end.x - start.x) * q, y = start.y + (end.y - start.y) * q
    light.position.set(x, y - 4 * arc * q * (1 - q))
  }

  private async orb(start: Point, end: Point, tint: number, duration: number, arc: number) {
    const light = this.makeOrb(tint)
    await animate(duration, (q) => this.moveOrb(light, start, end, q, arc))
    light.destroy()
  }

  private async transform(event: EventOf<'board_gems_transformed'>, p: Playback) {
    const beat = p.settings.gem_transform
    await Promise.all(event.changes.map(async ({ cell, to_gem }, i) => {
      if (i) await wait(p.ms(beat.stagger_per_cell_ms * i))
      const previous = this.arena.cells.get(cell)
      await animate(p.ms(beat.wave_ms / 2), (q) => previous?.scale.set(1 - q, 1))
      previous?.destroy()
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
    const beat = p.settings.pet_action
    const pet = this.arena.pets[event.actor]
    const rig = this.arena.rigs[event.actor]
    if (event.action_kind === 'sword_strike') {
      const clip = this.assetResolver?.resolvePet(rig.spec.id).audio.attack_normal ??
        this.assetResolver?.resolveEffect('attack_normal', rig.spec.element)
      void this.audio.playClipOrCue(clip, 'card', p.settings)
    }
    const home = PET_X[event.actor]
    const direction = event.actor === 'player' ? 1 : -1
    this.attackElement = event.element
    const hue = event.element ? elementHue[event.element] : 0xffe0b0
    const motion = new Graphics()
    this.arena.effects.addChild(motion)
    try {
      await animate(p.ms(beat.windup_ms), (q) => {
        pet.x = home - direction * 12 * q
        pet.scale.set(1 + q * 0.1, 1 - q * 0.12)
        rig.applyPose(event.action_kind === 'sword_strike' ? 'attack' : 'cast', q * 0.25)
        this.arena.pieces.alpha = 1 - 0.65 * q
        motion.clear().ellipse(pet.x, PET_Y + 43, 22 + q * 19, 7 + q * 4)
          .stroke({ color: hue, width: 2, alpha: q * 0.8 })
      })
      if (event.action_kind === 'sword_strike') {
        await animate(p.ms(beat.lunge_ms), (q) => {
          pet.x = home - direction * 12 + direction * (beat.lunge_distance_px + 12) * easeOut(q)
          pet.y = PET_Y - Math.sin(q * Math.PI) * 19
          pet.scale.set(1.1 - q * 0.1, 0.88 + q * 0.12)
          rig.applyPose('attack', 0.25 + q * 0.75)
          motion.clear().moveTo(home - direction * 33, PET_Y + 21)
            .quadraticCurveTo(pet.x - direction * 43, pet.y - 12, pet.x + direction * 43, pet.y - 8)
            .stroke({ color: hue, width: 6, alpha: Math.sin(q * Math.PI) * 0.75 })
        })
      } else {
        await this.shaders.during(motion, () => elementGlow(hue), () => animate(p.ms(beat.cast_pose_ms), (q) => {
          pet.x = home - direction * 12 * (1 - q)
          pet.y = PET_Y - 22 * easeOut(q)
          pet.scale.set(1, 0.88 + q * 0.25)
          rig.applyPose('cast', 0.25 + q * 0.75)
          const handX = pet.x + direction * 45
          const handY = pet.y - 10
          drawElementActionChannel(motion, event.element, handX, handY, PET_X[event.target], PET_Y - 8, q, hue)
        }))
      }
    } finally {
      motion.destroy()
    }
  }

  private async impact(event: EventOf<'damage_impact'>, p: Playback) {
    const { impact, pet_action } = p.settings
    const hue = this.attackElement ? elementHue[this.attackElement] : 0xffe0b0
    const flash = new Graphics()
    const point = { x: PET_X[event.target], y: PET_Y - 8 }
    flash.position.copyFrom(point)
    flash.circle(0, 0, 19).fill({ color: 0xffffff, alpha: 0.9 })
    this.arena.effects.addChild(flash)
    try {
      this.arena.frozen = true
      const hitClip = this.assetResolver?.resolvePet(this.arena.rigs[event.target].spec.id).audio.hit_voice ?? this.assetResolver?.resolveEffect('hit')
      void this.audio.playClipOrCue(hitClip, 'hit', p.settings)
      this.hud.update(event)
      await wait(p.hitStop(impact[`hit_stop_${event.hit_stop_tier}_ms`]))
      this.arena.frozen = false
      const source = this.arena.pets[event.actor]
      const sourceRig = this.arena.rigs[event.actor]
      const origin = { x: source.x, y: source.y }
      const target = this.arena.pets[event.target]
      const targetRig = this.arena.rigs[event.target]
      const targetHome = PET_X[event.target]
      const recoil = event.target === 'player' ? -1 : 1
      const amplitude = impact[`shake_px_${event.hit_stop_tier}`]
      const vfx = Math.max(impact.hit_flash_ms, impact.vfx_linger_ms)
      const shaderDuration = Math.min(impact.hit_flash_ms, 130)
      await Promise.all([
        this.shaders.during(flash, () => shaderDuration > 0 ? impactShader(event) : undefined,
          (release) => animate(p.ms(vfx), (q) => {
            const elapsed = q * vfx
            if (elapsed >= shaderDuration) release()
            const flare = Math.max(0, 1 - elapsed / Math.max(1, impact.hit_flash_ms))
            drawElementImpact(flash, this.attackElement, q, flare, hue, origin.x - point.x, origin.y - point.y + 6)
          })),
        animate(p.ms(impact.screen_shake_ms), (q) => {
          this.arena.world.x = Math.sin(q * 33) * amplitude * (1 - q)
          target.x = targetHome + recoil * Math.sin(q * Math.PI) * (5 + amplitude * 0.6)
          targetRig.applyPose('hit', q)
        }),
        animate(p.ms(pet_action.recover_ms), (q) => {
          source.position.set(
            origin.x + (PET_X[event.actor] - origin.x) * easeOut(q),
            origin.y + (PET_Y - origin.y) * easeOut(q),
          )
          source.scale.y += (1 - source.scale.y) * q
          this.arena.pieces.alpha = 0.35 + 0.65 * q
        }),
        ...(event.hp_damage ? [this.floatNumber(point.x, point.y - 16, `-${event.hp_damage}`, 0xff8e82, p.ms(impact.damage_number_pop_ms))] : []),
        ...(event.shield_absorbed ? [this.floatNumber(point.x + 38, point.y + 14, `Khiên ${event.shield_absorbed}`, 0xffdf9e, p.ms(impact.damage_number_pop_ms))] : []),
      ])
      sourceRig.resetAfterTurn()
      targetRig.resetAfterTurn()
    } finally {
      this.arena.frozen = false
      flash.destroy()
    }
  }

  private async refill(entries: { cell: number; piece: Graphics; rows: number }[], p: Playback) {
    const beat = p.settings.board_refill
    await Promise.all(entries.map(async ({ cell, piece, rows }) => {
      this.arena.cells.set(cell, piece)
      const dest = coords(cell)
      const y = dest.y - TILE * rows
      const duration = Math.max(beat.fall_min_ms, Math.min(beat.fall_max_ms, beat.fall_per_row_ms * rows))
      await animate(p.ms(duration), (q) => piece.position.set(dest.x, y + (dest.y - y) * q ** 2))
      await animate(p.ms(beat.bounce_settle_ms), (q) => { piece.y = dest.y - 4 * Math.sin(q * Math.PI) })
    }))
  }

  private async banner(content: string, duration: number, y = 220) {
    const type = label(content, 22, 0xffe2a8)
    type.position.set(W / 2, y)
    this.arena.effects.addChild(type)
    await animate(duration, (q) => {
      type.alpha = Math.min(1, q * 6, (1 - q) * 6)
      type.y = y - 9 * easeOut(q)
    })
    type.destroy()
  }

  private async floatNumber(x: number, y: number, value: string, color: number, duration: number) {
    const text = label(value, 26, color)
    text.position.set(x, y)
    this.arena.effects.addChild(text)
    await animate(duration, (q) => {
      text.y = y - 42 * easeOut(q)
      text.scale.set(1 + 0.24 * Math.sin(Math.PI * Math.min(1, q * 3)))
      text.alpha = Math.min(1, (1 - q) * 4)
    })
    text.destroy()
  }
}

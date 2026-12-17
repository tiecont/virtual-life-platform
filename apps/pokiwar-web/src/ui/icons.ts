import type { Gem } from '../combat/wire'

const shield = '<path d="M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z"/>'
const speaker = '<path d="M3 9h4l5-4v14l-5-4H3z"/>'

const icons = {
  collection: '<path d="M5 5 12 2l7 3v14l-7 3-7-3zM8 12l4-5 4 5-4 5zM2 7v10M22 7v10"/>',
  campaign: '<path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17"/>',
  replay: '<path d="M4 11a8 8 0 1 1 1 6M4 4v7h7"/>',
  settings: '<path d="M10 2h4l1 3 3 1 3-1 2 4-3 3 3 3-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 3-3-3-3 2-4 3 1 3-1z"/><circle cx="12" cy="12" r="3"/>',
  brand: '<path d="M12 2 14.8 9.2 22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8z"/>',
  sword: '<path d="m13 14 7-7V4h-3l-7 7Z"/><path class="grip" d="M8 9l7 7m-4-3-5 5m-2-2 4 4"/>',
  shield,
  mana: '<path d="M12 3c4 5 7 8.5 7 12a7 7 0 0 1-14 0c0-3.5 3-7 7-12z"/><path class="shine" d="M8 14a4 4 0 0 0 3.5 4"/>',
  rage: '<path d="M12 2c2 6-4 7-1 10 2 1 4-2 4-5 5 5 6 10 1 14-2 1-6 1-8 0-5-3-4-9-1-12 0 3 1 4 2 4-2-4 3-6 3-11Z"/>',
  elemental: '<path d="M12 2 15.2 8.8 22 12 15.2 15.2 12 22 8.8 15.2 2 12 8.8 8.8ZM12 9 9 12 12 15 15 12Z"/>',
  hp: '<path d="M20.8 6.5a4.9 4.9 0 0 0-6.9 0L12 8.4l-1.9-1.9a4.9 4.9 0 0 0-6.9 6.9l8.8 8.1 8.8-8.1a4.9 4.9 0 0 0 0-6.9z"/>',
  burn: '<path d="M12 2c1 4-1 6 1 8 1 1 3 0 3-3 3 2 4 5 4 8a8 8 0 0 1-16 0c0-4 3-6 4-9 0 3 2 4 2 4s2-3 2-8zM12 21c-2 0-3-1.5-3-3.5 0-1.7 2-3 3-5 1 2 3 3.3 3 5 0 2-1 3.5-3 3.5z"/>',
  poison: '<path d="M12 3a7 7 0 0 0-7 7c0 3 1.6 5 4 6v4h6v-4c2.4-1 4-3 4-6a7 7 0 0 0-7-7zM10 20v-2m4 2v-2"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/>',
  damage_reduction: shield + '<path d="M9 11h6"/>',
  shield_regen: shield + '<path d="M9 11h6m-3-3v6"/>',
  atk_up: '<path d="m9 16 8-8V4h-4l-7 7m-2-1 7 7m-4-3-4 4M20 20V10m-2 2 2-2 2 2"/>',
  def_up: shield + '<path d="M12 15V8m-3 3 3-3 3 3"/>',
  hp_regen: '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="9"/>',
  crit_up: '<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  thorns: '<path d="M4 18 9 6l3 7 3-7 5 12M6 18h12"/>',
  undying: '<path d="M12 3c4 2 7 6 7 11a7 7 0 0 1-14 0c0-5 3-9 7-11zm0 5v8m-3-4h6"/>',
  armor_break: shield + '<path d="M13 7l-3 5h4l-3 5"/>',
  weaken: '<path d="M12 4v14m-4-4 4 4 4-4"/>',
  grievous_wounds: '<path d="M20.8 6.5a4.9 4.9 0 0 0-6.9 0L12 8.4l-1.9-1.9a4.9 4.9 0 0 0-6.9 6.9l8.8 8.1 8.8-8.1a4.9 4.9 0 0 0 0-6.9zM6 6l12 12"/>',
  silence: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6 18.4 18.4"/>',
  siphon: '<path d="M20 5h-7L5 19l6-2 2-5 4 1zM3 4h6M3 4l2 2M3 4l2-2"/>',
  sound_on: speaker + '<path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  sound_off: speaker + '<path d="m16 9 6 6m0-6-6 6"/>',
} as const

// The board, legend and tally share the same HUD marks. A faceted bezel
// keeps the large symbols legible on the immutable R04 atlas at play size.
const inks: Record<Gem, [string, string, string, string, string]> = {
  sword:     ['#ffed92','#ffb632','#bd5f08','#783803','#ffe7a7'],
  shield:    ['#acf988','#39c476','#06775c','#064631','#c5dfed'],
  mana:      ['#75efff','#159eed','#1558b5','#092b73','#67e8ff'],
  rage:      ['#ff9b84','#eb3649','#96162c','#680f21','#ffe488'],
  elemental: ['#ebacff','#a657e0','#5921a5','#39146f','#e2baff'],
}

export function gemBadge(kind: Gem) {
  const [light, mid, dark, ink, tint] = inks[kind]
  const blade = kind === 'sword'
  const mark = icons[kind]
  const bevel = 'M4 0H20L24 4V20L20 24H4L0 20V4Z'
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 24 24">
    <style>.front .grip{stroke:#ffe49c}.shine{fill:none;stroke:none}.front .shine{stroke:white;stroke-width:1.6}</style>
    <defs>
      <linearGradient id="face" x2="25%" y2="100%">
        <stop stop-color="${light}"/><stop offset=".38" stop-color="${mid}"/>
        <stop offset=".90" stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/>
      </linearGradient>
      <linearGradient id="metal" x2="${kind === 'shield' ? '100%' : '40%'}" y2="${kind === 'shield' ? '0%' : '100%'}">
        <stop stop-color="#fff"/><stop offset=".49" stop-color="#fffbea"/>
        <stop offset=".50" stop-color="${tint}"/><stop offset="1" stop-color="#fffefa"/>
      </linearGradient>
    </defs>
    <path d="${bevel}" fill="${dark}"/>
    <path fill="${light}" d="M0 4 4 0H20L17 3H4L1 6V19L0 20Z"/>
    <path fill="${mid}" d="M20 0 24 4V20L21 17V5L18 2Z"/>
    <path fill="${ink}" opacity=".64" d="M0 20 3 17 6 20H18L21 17 24 20 20 24H4Z"/>
    <path fill="url(#face)" stroke="${light}" stroke-width=".45" d="M5 2H19L22 5V18L19 21H5L2 18V5Z"/>
    <path fill="#fff" opacity=".15" d="M2 5 5 2H19L21 4 2 13Z"/>
    <path fill="#fff" opacity=".88" d="M1 5 5 1H12L5.5 1.9Z"/>
    <path fill="${light}" opacity=".68" d="M4 23 6 21H18L20 23Z"/>
    <g fill="url(#metal)" fill-rule="evenodd" stroke-linecap="round" stroke-linejoin="round"
        transform="translate(12 11.6) scale(${blade ? .80 : .81}) translate(-12 -12)">
      <g stroke="${ink}" stroke-width="${blade ? 4 : 2.1}" transform="translate(0 .45)">${mark}</g>
      <g class="front" stroke="${blade ? 'url(#metal)' : '#fffde5'}" stroke-width="${blade ? 2.45 : .42}">${mark}</g>
    </g>
  </svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(body)
}

export type IconName = keyof typeof icons

export function icon(name: IconName): string {
  return `<svg class="ui-icon" data-icon="${name}" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}

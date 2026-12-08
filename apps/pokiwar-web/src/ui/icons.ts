const shield = '<path d="M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z"/>'
const speaker = '<path d="M3 9h4l5-4v14l-5-4H3z"/>'

const icons = {
  brand: '<path d="M12 2 14.8 9.2 22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8z"/>',
  sword: '<path d="m13 14 7-7V4h-3l-7 7M8 9l7 7m-4-3-5 5m-2-2 4 4"/>',
  shield,
  mana: '<path d="M12 3c4 5 7 8.5 7 12a7 7 0 0 1-14 0c0-3.5 3-7 7-12zM8.5 15a3.5 3.5 0 0 0 3.5 3.5"/>',
  rage: '<path d="m13 2-8 12h6l-1 8 9-12h-6z"/>',
  elemental: '<path d="m12 3 9 9-9 9-9-9zm0 5 4 4-4 4-4-4z"/>',
  hp: '<path d="M20.8 6.5a4.9 4.9 0 0 0-6.9 0L12 8.4l-1.9-1.9a4.9 4.9 0 0 0-6.9 6.9l8.8 8.1 8.8-8.1a4.9 4.9 0 0 0 0-6.9z"/>',
  burn: '<path d="M12 2c1 4-1 6 1 8 1 1 3 0 3-3 3 2 4 5 4 8a8 8 0 0 1-16 0c0-4 3-6 4-9 0 3 2 4 2 4s2-3 2-8zM12 21c-2 0-3-1.5-3-3.5 0-1.7 2-3 3-5 1 2 3 3.3 3 5 0 2-1 3.5-3 3.5z"/>',
  poison: '<path d="M12 3a7 7 0 0 0-7 7c0 3 1.6 5 4 6v4h6v-4c2.4-1 4-3 4-6a7 7 0 0 0-7-7zM10 20v-2m4 2v-2"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/>',
  damage_reduction: shield + '<path d="M9 11h6"/>',
  shield_regen: shield + '<path d="M9 11h6m-3-3v6"/>',
  atk_up: '<path d="m9 16 8-8V4h-4l-7 7m-2-1 7 7m-4-3-4 4M20 20V10m-2 2 2-2 2 2"/>',
  def_up: shield + '<path d="M12 15V8m-3 3 3-3 3 3"/>',
  siphon: '<path d="M20 5h-7L5 19l6-2 2-5 4 1zM3 4h6M3 4l2 2M3 4l2-2"/>',
  sound_on: speaker + '<path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  sound_off: speaker + '<path d="m16 9 6 6m0-6-6 6"/>',
} as const

export type IconName = keyof typeof icons

export function icon(name: IconName): string {
  return `<svg class="ui-icon" data-icon="${name}" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}

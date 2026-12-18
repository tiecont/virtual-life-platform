import {bindFrame} from '../studio-config'
import type { AssetManifestResolver } from '../assets/manifest-resolver'
import {
  CATALOG_PETS,
  ELEMENT_LABELS,
  petHasUltimate,
  petLabel,
  getPet,
  getPetPassive,
  getPetRageSkill,
  getPetUltimateCard,
} from '../combat/catalog'
import type { Side } from '../combat/wire'
import { elementHue } from '../scene/paint'
import { skillFace } from './card-cutin'
import { icon } from './icons'

export function petTile(id: string, name: string, url?: string) {
  const pet = getPet(id)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'rank-frame'
  button.dataset.id = id
  button.dataset.rank = pet.rank
  button.dataset.form = String(pet.form)
  bindFrame(button,pet.element)
  button.style.setProperty('--tone', '#' + elementHue[pet.element].toString(16))
  const badge = document.createElement('span')
  badge.className = 'rank-badge'
  badge.dataset.rank = pet.rank
  badge.textContent = petLabel(pet)
  const img = document.createElement('img')
  img.alt = ''
  if (url) img.src = url
  const label = document.createElement('strong')
  label.textContent = name
  button.append(badge, img, label)
  return button
}

export const galleryPets = [...CATALOG_PETS].sort((a,b) =>
  Number(!!b.studio_key) - Number(!!a.studio_key) ||
  Number(!a.form) - Number(!b.form) || a.evolution_line.localeCompare(b.evolution_line) ||
  (a.form ?? 0) - (b.form ?? 0))

export function openCollection(
  dialog: HTMLDialogElement, assets: AssetManifestResolver, initial: Record<Side, string>,
  apply: (choices: Record<Side, string>) => void,
) {
  const choices = { ...initial }
  let side: Side = 'player'
  dialog.innerHTML = `
    <header class="window-head"><h2>Bộ sưu tập Pet</h2>
      <div class="sides"><button data-side="player">Pet của bạn</button><button data-side="opponent">Đối thủ</button></div>
      <form method="dialog"><button aria-label="Đóng">×</button></form></header>
    <div class="book">
      <section class="folio"><div class="filters"><input type="search" placeholder="Tìm Pet…" aria-label="Tìm Pet">
        <select aria-label="Hệ"><option value="">Tất cả hệ</option>
          ${Object.entries(ELEMENT_LABELS).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
        </select><span data-count></span></div>
        <div class="tiles"></div></section>
      <aside class="focus-pet"></aside>
    </div>`
  const grid = dialog.querySelector<HTMLElement>('.tiles')!
  const details = dialog.querySelector<HTMLElement>('.focus-pet')!
  const search = dialog.querySelector('input')!
  const element = dialog.querySelector('select')!
  const sideButtons = dialog.querySelectorAll<HTMLButtonElement>('[data-side]')
  const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')

  function name(id: string) {
    return assets.resolvePet(id).displayName ?? getPet(id).name
  }

  function select(id: string) {
    choices[side] = id
    for (const button of grid.querySelectorAll<HTMLButtonElement>('[data-id]')) {
      const player = button.dataset.id === choices.player
      const opponent = button.dataset.id === choices.opponent
      button.setAttribute('aria-pressed', String(button.dataset.id === id))
      if (player || opponent) button.dataset.slot = player && opponent ? 'Cả hai' : player ? 'Bạn' : 'Đối thủ'
      else delete button.dataset.slot
    }
    const pet = getPet(id)
    const current = assets.resolvePet(id)
    const passive = getPetPassive(id)
    const rage = getPetRageSkill(id)
    const ultimate = getPetUltimateCard(id)
    details.dataset.rank = pet.rank
    details.style.setProperty('--tone', '#' + elementHue[pet.element].toString(16))
    details.innerHTML = `<div class="hero-view"><img alt=""></div>
      <h3></h3><b></b>
      <div class="stat-strip"><span>${icon('hp')} ${pet.max_hp}</span><span>${icon('sword')} ${pet.atk}</span><span>${icon('shield')} ${pet.def}</span></div>
      <div class="skill-faces"></div>
      <button class="confirm">Bắt đầu trận mới</button>`
    details.querySelector('h3')!.textContent = name(id)
    details.querySelector('b')!.textContent = `${ELEMENT_LABELS[pet.element]} · ${petLabel(pet)}`
    const faces = details.querySelector<HTMLElement>('.skill-faces')!
    details.querySelector('.hero-view')!.setAttribute('title', `${passive.description}\nĐầy Nộ tự kích hoạt · ${rage.description}`)
    if (ultimate) {
      faces.append(skillFace(ultimate.id, current.skillArt ?? current.portraitUrl ?? current.spriteUrl))
      const perk = document.createElement('small')
      perk.className = 'perk'
      perk.textContent = ultimate.description
      faces.after(perk)
    } else if (!petHasUltimate(pet.rank)) {
      const lock = document.createElement('small')
      lock.className = 'perk'
      lock.textContent = 'Mở khóa thẻ Ultimate từ Bậc S trở lên'
      faces.after(lock)
    }
    if (current.spriteUrl) details.querySelector('img')!.src = current.spriteUrl
    details.querySelector('button')!.onclick = () => { dialog.close(); apply(choices) }
  }

  function render() {
    for (const button of sideButtons) button.setAttribute('aria-pressed', String(side === button.dataset.side))
    const available = galleryPets.filter(pet => assets.resolvePet(pet.id).spriteUrl)
    const list = (available.length ? available : galleryPets).filter(pet => (!element.value || pet.element === element.value) &&
      normalize(name(pet.id) + ' ' + pet.name).includes(normalize(search.value.trim())))
    dialog.querySelector('[data-count]')!.textContent = list.length + ' Pet'
    grid.replaceChildren()
    for (const pet of list) {
      const button = petTile(pet.id, name(pet.id), assets.resolvePet(pet.id).spriteUrl)
      button.onclick = () => select(pet.id)
      grid.append(button)
    }
    if (!list.length) grid.textContent = 'Không tìm thấy Pet phù hợp.'
    select(choices[side])
  }
  for (const button of sideButtons) button.onclick = () => {
    side = button.dataset.side as Side
    search.value = element.value = ''
    render()
  }
  search.oninput = element.onchange = render
  search.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      dialog.close()
    }
  }
  render()
  dialog.showModal()
}

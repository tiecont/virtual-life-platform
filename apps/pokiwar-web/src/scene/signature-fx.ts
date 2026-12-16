import type { Container, Graphics } from 'pixi.js'
import type { BlenderRig } from './blender-rig'
import { PET_Y } from './paint'
import { ribbon } from './performance-fx'

const unit = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => unit(x) ** 2 * (3 - 2 * unit(x))
type Point = { x: number, y: number }

function prism(g: Graphics, x: number, y: number, dx: number, dy: number, alpha: number) {
  const w = dy * .19, h = -dx * .19
  g.poly([x + dx,y + dy,x+w,y+h,x-dx*.76,y-dy*.76,x-w,y-h])
    .fill({ color: 0x4edbff, alpha })
    .moveTo(x + dx, y + dy).lineTo(x, y).lineTo(x - w, y - h).closePath().fill({ color: 0xedffff, alpha })
}

// Sample a widening, streaming cross-section at the current jaw, including
// recoil. The trailing edge detaches only as the breath leaves the mouth.
export function breath(g: Graphics, light: Graphics, jaw: Point, target: number,
  wind: number, emitted: number, decay: number) {
  const direction = Math.sign(target - jaw.x)
  const dx = target - jaw.x, dy = PET_Y - 33 - jaw.y
  const clock = emitted * 5 + decay * 18
  const head = unit(emitted), tail = ease((decay - .58) / .42)
  const power = wind * (1 - ease((decay - .48) * 2))
  for (let i = 0; i < 14 && power > 0; i++) {
    const a = 2.4 * i + clock * .08
    const t = (i * .387 + (1 - wind) + .06 * clock + 3) % 1
    const r = (1 - t) * 57
    light.moveTo(jaw.x + Math.cos(a)*r,jaw.y + Math.sin(a)*r)
      .lineTo(jaw.x + Math.cos(a)*r*.68, jaw.y + Math.sin(a)*r*.68)
      .stroke({ color: 0xa9f6ff, alpha: power * t, width: 2 })
  }
  if (head <= tail) return
  // A soft staggered front expands past contact, with a narrower core.
  for (let band = 0; band < 11; band++) {
    const top: number[] = [], base: number[] = []
    const fringe = band > 2
    for (let j = 0; j <= 28; j++) {
      const front = head + (.044 * Math.sin(clock*.85 + band*1.7) + .044) * ease(decay * 12)
      const u = tail + (front - tail) * j / 28
      const phase = u * 11 - clock
      const radius = (5 + 49 * u) * (.91 + .13 * Math.sin(phase * 2.1))
      const waviness = Math.sin(phase * (.7 + .037 * band) + band * 2.84) * (fringe ? .89 : .13)
      const y = jaw.y + dy*u + radius * waviness + Math.sin(phase*.54)*u*7
      const width = radius * ([1.18,.66,.26][band] ?? .046) * (decay > .58 ? ease(j / 6) : 1)
        * Math.sqrt(1 - Math.pow(j/28, 9))
      top.push(jaw.x + dx*u, y-width)
      base.unshift(jaw.x + dx*u, y+width)
    }
    const color = [0x236cff,0x48ebff,0xf5fffc][band] ?? 0x8ffaff
    const alpha = (1 - ease((decay - .71)/.29)) * (fringe ? .43 : .49 + .22*band)
    const layer = fringe ? light : g
    layer.poly(top.concat(base)).fill({color,alpha})
  }
  for (let i=0; i<38; i++) {
    const f = (i*.619 + clock*.09) % 1
    const u = head - .22*f*(head - tail)
    const a = i*2.4 + .23*clock
    const size = (9 + 24*(1-f)) * Math.sqrt(u)
    const x = jaw.x + dx*u + direction * Math.cos(a)*33*head
    const y = jaw.y + dy*u + Math.sin(a)*u*(23+39*f)
    const alpha = .18*(1-f)*(1-tail)
    light.ellipse(x,y,size*1.35,size).fill({color:0x6bdcff,alpha})
    light.ellipse(x,y,size*.83,size*.7).fill({color:0xbaffff,alpha})
    if (i%3 === 0) prism(light,x,y,direction*size,Math.sin(a)*size*.75,alpha*2)
  }
  for (let i = 0; i < 36; i++) {
    const u = (i * .618 + clock * .098) % 1
    if (u < tail || u > head) continue
    const y = jaw.y + dy*u + Math.sin(i*2.4 + clock*.23) * (12 + 68*u)
    prism(light, jaw.x + dx*u, y, dx*.024, dy*.036+4*Math.sin(i), .9*u)
  }
}

// Four independent emitters converge over the target, then refract down.
// Stagger the facets visually around the single damage event.
export function wingCascade(g: Graphics, light: Graphics, rig: BlenderRig, world: Container,
  target: number, dir: number, wind: number, q: number, decay: number) {
  const crown = { x: target - dir * 101, y: PET_Y - 237 }
  const aim = ease((q - .12) / .53)
  const power = wind * (1 - ease(decay * 1.8))
  const sockets = ['wingL','wingR','fanL','fanR'] as const
  sockets.forEach((socket, i) => {
    const at = rig.edge(world, socket)
    if (!at) return
    const { tip, grip } = at
    const phase = (q + decay) * 8 + i * Math.PI/2
    const bend = [-88,-40,63,114][i]
    ribbon(light, grip.x, grip.y, tip.x-grip.x, tip.y-grip.y, 0, 9, 0x7eeaff, power)
    const d = (13 + 5 * Math.sin(phase)) * power
    prism(light, tip.x, tip.y, d * 1.6, 0, power)
    prism(light, tip.x, tip.y, 0, d * 1.7, power)
    if (!aim || !power) return
    const points: number[] = []
    for (let j = 0; j <= 24; j++) {
      const u = aim * j / 24
      points.push(tip.x + (crown.x-tip.x)*u,tip.y + (crown.y-tip.y)*u + (bend + 12*Math.sin(phase))*4*u*(1-u))
    }
    for (let k=0; k<5; k++) {
      const n = 2 * Math.floor(24 * ((q*2 + k*.2 + i*.13 + decay*.7) % 1))
      prism(light,points[n],points[n+1],dir*12,4*Math.sin(k+phase),power*.86)
    }
    for (const width of [18,6,2]) light.poly(points, false)
      .stroke({width,color:width === 18 ? 0x1399fe : 0xb5ffff,alpha:power*(width === 18 ? .31 : .76)})
  })
  const fall = ease((q - .65)/.35)
  const fade = 1 - ease((decay - .14)/.81)
  if (!aim || !fade) return
  for (let i = 0; i < 8; i++) {
    const a = i*Math.PI/4+q*.74+decay*.4
    const r = 56 * ease((aim-.7)/.3) * fade
    prism(light,crown.x+Math.cos(a)*r*.72,crown.y+Math.sin(a)*r*.72,Math.cos(a)*r*.68,Math.sin(a)*r*.68,fade)
  }
  if (fall <= 0) return
  for (let i = -3; i <= 3; i++) {
    const t = unit(fall + decay*1.95 - Math.abs(i)*.14)
    const x = crown.x + dir * (108 + i*36) * t
    const y = crown.y + (231 - Math.abs(i)*13) * t
    ribbon(light,crown.x,crown.y,x-crown.x,y-crown.y,0,i ? 9 : 21,0x38cbff,fade)
    if (t > .18) prism(g,x,y,dir*(108 + i*36)*.125,29,fade)
  }
  for (let i=0; i<24 && decay>0; i++) {
    const a = i*2.4, r = (40+i%5*29)*(1-(1-decay)**3)
    prism(g,target+Math.cos(a)*r,PET_Y-33+Math.sin(a)*r + 65*decay**2,Math.cos(a)*16,Math.sin(a)*16,fade)
  }
}

export function leafVortex(g: Graphics, origin: Point, dir: number, q: number, decay: number) {
  for (let i=0; i<26; i++) {
    const t = unit((q-.38)*.93 + decay*.77 - (i%7)*.052)
    const a = i*2.4 + t*4.6, r = 26 + t*130
    const x = origin.x + dir * (r*Math.cos(a) + 38*t)
    const y = origin.y + r*Math.sin(a)*.64 - t*54
    const h = Math.sin(t*Math.PI)*(6+i%4*3)
    const dx = h*Math.sin(a), dy = -h*Math.cos(a)
    g.moveTo(x-dx,y-dy).quadraticCurveTo(x-dy,y+dx,x+dx,y+dy)
      .quadraticCurveTo(x+dy*.48,y-dx*.48,x-dx,y-dy)
      .fill({color:i%3 ? 0x75e343 : 0xffed81,alpha:.86})
  }
}

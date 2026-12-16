import type { Graphics } from 'pixi.js'
import { PET_Y } from './paint'

// An ellipse on the floor reads as a pressure wave from the planted paw.
// Chips land on the same plane at different times, including on the far side.
export function pressure(g: Graphics, x: number, t: number, hue: number, radius: number) {
  if (t <= 0 || t >= 1) return
  const y = PET_Y + 78
  const r = radius * (1 - (1 - t) ** 3)
  const alpha = (1 - t) ** 1.5
  g.ellipse(x, y, r, r * .17).stroke({ color: hue, alpha: .6 * alpha, width: 14 * alpha })
    .ellipse(x, y, r, r * .17).stroke({ color: 0xfff9eb, alpha, width: 2.4 * alpha })
  for (let i = 0; i < 19; i++) {
    const age = t * (1 + i % 4 * .15)
    if (age >= 1) continue
    const a = i * 2.4
    const d = radius * (.08 + (.38 + i % 5 * .11) * age)
    const px = x + Math.cos(a) * d
    const py = y + Math.sin(a) * d * .15 - radius * (.11 + .08 * (i % 5)) * 4 * age * (1 - age)
    const h = (1 - age ** 2) * (2 + i % 6)
    const u = h * Math.cos(a + age * 7), v = h * Math.sin(a + age * 7)
    g.poly([px + u,py + v, px - v * .6,py + u * .6, px - u,py - v, px + .4 * v,py - .4 * u])
      .fill({ color: i % 4 ? hue : 0xfffbe0, alpha: 1 - age ** 3 })
  }
}

// These 25 samples are shared by the three ribbon passes and every pose.
// Pixi retains the final points until render, so only cache the coefficients.
const ribbonShape = Array.from({length: 25}, (_, i) => {
  const t = 1 - Math.abs(1 - i / 12)
  return { t, curve: 4 * t * (1 - t), width: (i < 12 ? -1 : 1) * t * (1 - t) * (2 + 3 * t) }
})

// A tapered curve leaves a luminous core and a wider envelope. The end
// catches up to the tip, so it clears the silhouette before the next beat.
export function ribbon(g: Graphics, x: number, y: number, dx: number, dy: number,
  bend: number, width: number, hue: number, alpha: number) {
  if (alpha <= .001) return
  for (const k of [1.9, .74, .19]) {
    const points = new Array<number>(ribbonShape.length * 2)
    for (let i = 0; i < ribbonShape.length; i++) {
      const point = ribbonShape[i]
      points[2*i] = x + point.t * dx
      points[2*i+1] = y + point.t * dy + bend * point.curve + k * width * point.width
    }
    g.poly(points).fill({color: k < .2 ? 0xfff7d7 : hue, alpha: alpha * (k > 1 ? .18 : k > .2 ? .58 : .96)})
  }
}

// The second glint is an afterimage of the release. It cannot issue combat events.
export function cinderEcho(g: Graphics, elapsed: number, dir: number, hue: number) {
  const t = (elapsed - 219) / 225
  if (t <= 0 || t >= 1) return
  const a = Math.sin(t ** .78 * Math.PI) ** 2
  const d = 255 - t * 120
  ribbon(g, -dir * d, 53 + t * 27, dir * (d + 146), -110, 13 - t * 29, 21, hue, a)
  ribbon(g, -dir * d * .69, -15, dir * (d * .69 + 108), 32, 25 - t * 14, 6, hue, a)
  g.circle(0, 0, 33 + t * 60).stroke({ color: hue, width: 8 * a, alpha: a * .43 })
    .circle(0, 0, 35 + t * 60).stroke({ color: 0xfffaeb, width: 2 * a, alpha: a * .76 })
}

// The runtime never installs this clock. Studio controls its own isolated iframe.
export class PreviewClock {
  private time = performance.now()
  private last = this.time
  rate = 1
  paused = false
  now = () => {
    const wall = performance.now()
    if (!this.paused) this.time += (wall - this.last) * this.rate
    this.last = wall
    return this.time
  }
  step(ms: number) {
    this.now()
    this.paused = true
    this.time += ms
  }
  until(ms: number) {
    const end = this.now() + ms
    return new Promise<void>((resolve) => {
      const tick = () => (this.now() >= end ? resolve() : requestAnimationFrame(tick))
      tick()
    })
  }
}
export let previewClock: PreviewClock | undefined
export function usePreviewClock() {
  return (previewClock = new PreviewClock())
}

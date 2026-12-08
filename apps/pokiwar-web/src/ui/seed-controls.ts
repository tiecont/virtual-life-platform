const MAX_SEED = 0xffff_ffff_ffff_ffffn

function parseSeed(value: string): bigint | undefined {
  const digits = value.trim()
  if (!/^\d+$/.test(digits)) return
  const normalized = digits.replace(/^0+(?=\d)/, '')
  if (normalized.length > 20) return
  const seed = BigInt(normalized)
  if (seed <= MAX_SEED) return seed
}

export function bindSeedControls(
  form: EventTarget,
  input: { value: string },
  newButton: EventTarget,
  startMatch: (seed: bigint) => void,
  showError: (error: Error) => void,
  randomSeed = () => crypto.getRandomValues(new BigUint64Array(1))[0],
) {
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const seed = parseSeed(input.value)
    if (seed === undefined) {
      showError(new Error(`Seed phải là số nguyên từ 0 đến ${MAX_SEED}.`))
      return
    }
    startMatch(seed)
  })
  newButton.addEventListener('click', () => {
    const previous = parseSeed(input.value)
    const candidate = randomSeed()
    const seed = candidate === previous ? (candidate + 1n) & MAX_SEED : candidate
    input.value = String(seed)
    startMatch(seed)
  })
}

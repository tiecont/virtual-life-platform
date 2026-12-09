const SIDE = 8

export function selectBoardCell(
  from: number | undefined,
  to: number,
  select: (cell?: number) => void,
  swap: (from: number, to: number) => void,
) {
  if (from === to) {
    select()
    return
  }
  if (from !== undefined) {
    const rows = Math.abs(Math.floor(from / SIDE) - Math.floor(to / SIDE))
    const columns = Math.abs(from % SIDE - to % SIDE)
    if (rows + columns === 1) {
      swap(from, to)
      return
    }
  }
  select(to)
}

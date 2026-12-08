import { describe, expect, it, vi } from 'vitest'
import { selectBoardCell } from './board-selection'

describe('board selection', () => {
  it('moves the selection directly to a non-adjacent cell without requesting a swap', () => {
    let selected: number | undefined
    const swap = vi.fn()
    const click = (to: number) => selectBoardCell(selected, to, (cell) => { selected = cell }, swap)
    click(0)
    click(18)
    expect(selected).toBe(18)
    expect(swap).not.toHaveBeenCalled()
    click(19)
    expect(swap).toHaveBeenCalledExactlyOnceWith(18, 19)
  })

  it('treats a row boundary and a diagonal as non-adjacent', () => {
    const select = vi.fn()
    const swap = vi.fn()
    selectBoardCell(7, 8, select, swap)
    selectBoardCell(8, 17, select, swap)
    expect(select.mock.calls).toEqual([[8], [17]])
    expect(swap).not.toHaveBeenCalled()
  })

  it('clears a repeated selection and submits a vertically adjacent pair', () => {
    const select = vi.fn()
    const swap = vi.fn()
    selectBoardCell(17, 17, select, swap)
    expect(select).toHaveBeenCalledExactlyOnceWith()
    expect(swap).not.toHaveBeenCalled()
    selectBoardCell(17, 25, select, swap)
    expect(swap).toHaveBeenCalledExactlyOnceWith(17, 25)
  })
})

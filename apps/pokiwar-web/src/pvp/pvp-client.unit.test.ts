import { describe, expect, it, vi } from 'vitest'
import { PvpWebSocketClient, type PvpSocketLike, type ServerWsMessage } from './pvp-client'

class MockSocket implements PvpSocketLike {
  readyState = 0
  sent: string[] = []
  closed = false
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  onclose: ((ev: unknown) => void) | null = null

  open() {
    this.readyState = 1
    this.onopen?.({})
  }

  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) })
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.closed = true
    this.readyState = 3
    this.onclose?.({})
  }
}

describe('PvpWebSocketClient', () => {
  it('queues commands until open, routes typed messages, and reconnects on unexpected close', () => {
    vi.useFakeTimers()
    const sockets: MockSocket[] = []
    const received: ServerWsMessage[] = []
    const statuses: boolean[] = []

    const client = new PvpWebSocketClient(
      {
        onStatusChange: (connected) => statuses.push(connected),
        onMessage: (msg) => received.push(msg),
      },
      () => {
        const s = new MockSocket()
        sockets.push(s)
        return s
      },
    )

    client.connect('ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?token=tok')
    client.joinQueue({ mode: '1v1', roomCode: 'room-a' })
    expect(sockets[0].sent).toEqual([])

    sockets[0].open()
    expect(statuses.at(-1)).toBe(true)
    expect(JSON.parse(sockets[0].sent[0])).toEqual({
      type: 'join_queue',
      mode: '1v1',
      room_code: 'room-a',
      vs_bot: false,
      target_defender_id: null,
    })

    sockets[0].emit({
      type: 'connected',
      player_id: 'p1',
      display_name: 'Alice',
      active_match_id: null,
    })
    expect(received[0]).toMatchObject({ type: 'connected', player_id: 'p1' })

    // Unexpected close triggers reconnect timer.
    sockets[0].readyState = 3
    sockets[0].onclose?.({})
    expect(statuses.at(-1)).toBe(false)

    vi.advanceTimersByTime(650)
    expect(sockets.length).toBe(2)

    client.disconnect()
    expect(sockets[1].closed).toBe(true)
    vi.useRealTimers()
  })

  it('mints a fresh single-use ticket URL on initial connect and every reconnect', async () => {
    vi.useFakeTimers()
    const dialedUrls: string[] = []
    const sockets: MockSocket[] = []
    let counter = 0

    const client = new PvpWebSocketClient(
      { onMessage: () => {} },
      (url) => {
        dialedUrls.push(url)
        const s = new MockSocket()
        sockets.push(s)
        return s
      },
    )

    client.connectWithUrlProvider(async () => {
      counter += 1
      return `ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?ticket=wst_${counter}`
    })

    await Promise.resolve()
    await Promise.resolve()
    expect(dialedUrls).toEqual(['ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?ticket=wst_1'])
    sockets[0].open()

    sockets[0].readyState = 3
    sockets[0].onclose?.({})
    await vi.advanceTimersByTimeAsync(650)
    expect(dialedUrls).toEqual([
      'ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?ticket=wst_1',
      'ws://127.0.0.1:4400/ws/pokiwar/v1/pvp?ticket=wst_2',
    ])

    client.disconnect()
    vi.useRealTimers()
  })
})

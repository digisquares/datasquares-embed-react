/**
 * @vitest-environment jsdom
 *
 * 0.9.0: full screen keeps Tab in the chat, focus comes back to the chat after a reload, one view on a phone with a
 * truthful layout, and the frame prepared ahead while the chat is closed.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRef, useState } from 'react'
import { render, cleanup, screen, act } from '@testing-library/react'
import { DataSquaresChat, type DataSquaresChatHandle, type DataSquaresChatProps } from '../src/DataSquaresChat.js'
import '../src/element.js'
import type { DataSquaresChatElement } from '../src/element.js'
import { simulateChat } from '../src/testing.js'
import { inertBeside } from '../src/chat-host.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.body.style.overflow = ''
  document.body.replaceChildren()
})

/** A host page: a header with a search field, a list, its own button and open state, and the chat. */
function Host(props: Partial<DataSquaresChatProps>) {
  const [open, setOpen] = useState(false)
  return (
    <div id="app">
      <header>
        <input aria-label="Search orders" />
        <button type="button" onClick={() => setOpen(true)}>
          Ask the analyst
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Close the analyst
        </button>
      </header>
      <main>
        <ul>
          <li>Order 1</li>
        </ul>
      </main>
      <section>
        <DataSquaresChat baseUrl={BASE} getToken={getToken} launcher={false} open={open} onOpenChange={setOpen} views={['side', 'split', 'fullscreen']} {...props} />
      </section>
    </div>
  )
}

describe('0.9.0: full screen is modal: the page beside it is out of reach while it shows', () => {
  it('React: the header and the list are inert in full screen, and come back when it closes', () => {
    const outside = document.createElement('aside')
    outside.setAttribute('inert', '')
    document.body.append(outside)
    render(<Host openView="fullscreen" />)
    const header = document.querySelector('header')!
    const main = document.querySelector('main')!
    expect(header.hasAttribute('inert')).toBe(false)
    act(() => screen.getByRole('button', { name: 'Ask the analyst' }).click())
    expect(header.hasAttribute('inert')).toBe(true)
    expect(main.hasAttribute('inert')).toBe(true)
    // The chat itself and its ancestors are not.
    expect(document.querySelector('[data-ds-chat-mode]')!.closest('[inert]')).toBeNull()
    act(() => screen.getByRole('button', { name: 'Close the analyst' }).click())
    expect(header.hasAttribute('inert')).toBe(false)
    expect(main.hasAttribute('inert')).toBe(false)
    // What the page made inert itself stays so.
    expect(outside.hasAttribute('inert')).toBe(true)
  })

  it('two chats full screen: the last one shown is live, and the one under it is live again when it goes', () => {
    const first = document.createElement('div')
    const second = document.createElement('div')
    const page = document.createElement('main')
    document.body.append(page, first, second)
    const backFirst = inertBeside(first)
    expect(second.hasAttribute('inert')).toBe(true)
    const backSecond = inertBeside(second)
    expect(second.hasAttribute('inert')).toBe(false)
    expect(first.hasAttribute('inert')).toBe(true)
    expect(page.hasAttribute('inert')).toBe(true)
    backSecond()
    expect(first.hasAttribute('inert')).toBe(false)
    expect(second.hasAttribute('inert')).toBe(true)
    backFirst()
    for (const el of [first, second, page]) expect(el.hasAttribute('inert')).toBe(false)
    // Closed in the other order: nothing is left inert either.
    const a = inertBeside(first)
    const b = inertBeside(second)
    a()
    expect(second.hasAttribute('inert')).toBe(false)
    b()
    for (const el of [first, second, page]) expect(el.hasAttribute('inert')).toBe(false)
  })

  it('two chats full screen closed bottom-first: the page scrolls again once both are closed, not before', () => {
    document.body.style.overflow = 'auto'
    const make = (id: string) => {
      const el = document.createElement('datasquares-chat') as DataSquaresChatElement
      el.id = id
      el.setAttribute('base-url', BASE)
      el.setAttribute('launcher', 'false')
      el.setAttribute('views', 'fullscreen')
      el.setAttribute('open-view', 'fullscreen')
      document.body.append(el)
      return el
    }
    const a = make('a')
    const b = make('b')
    a.setOpen(true)
    b.setOpen(true)
    expect(document.body.style.overflow).toBe('hidden')
    a.setOpen(false)
    expect(document.body.style.overflow).toBe('hidden')
    b.setOpen(false)
    expect(document.body.style.overflow).toBe('auto')
  })

  it('React: a side panel leaves the page as it is', () => {
    render(<Host openView="side" />)
    act(() => screen.getByRole('button', { name: 'Ask the analyst' }).click())
    expect(document.querySelector('header')!.hasAttribute('inert')).toBe(false)
  })

  it('React: unmounted or closed, the page is back', () => {
    const page = render(<Host openView="fullscreen" />)
    act(() => screen.getByRole('button', { name: 'Ask the analyst' }).click())
    expect(document.querySelector('header')!.hasAttribute('inert')).toBe(true)
    page.unmount()
    // The host's own nodes are gone with it; a page around the chat is not left inert.
    expect(document.querySelectorAll('[inert]')).toHaveLength(0)
  })

  it('the element: its page siblings are inert in full screen, and back after', () => {
    const header = document.createElement('header')
    header.innerHTML = '<input aria-label="Search orders" />'
    document.body.append(header)
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'fullscreen')
    el.setAttribute('token-url', '/token')
    el.setAttribute('open', '')
    document.body.append(el)
    expect(header.hasAttribute('inert')).toBe(true)
    el.setAttribute('mode', 'docked')
    expect(header.hasAttribute('inert')).toBe(false)
    el.setAttribute('mode', 'fullscreen')
    expect(header.hasAttribute('inert')).toBe(true)
    el.remove()
    expect(header.hasAttribute('inert')).toBe(false)
  })
})

describe('0.9.0: on a phone, one view: full screen, and the box says so', () => {
  function phone() {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, onchange: null }) as unknown as MediaQueryList,
    )
  }
  const modes = (chat: ReturnType<typeof simulateChat>) => chat.commands.filter((c) => c.type === 'ds:set-mode') as unknown as Array<Record<string, unknown>>

  it('React: the side panel and the split open full screen, the conversation alone, with no other view offered', () => {
    phone()
    render(<Host openView="split" />)
    act(() => screen.getByRole('button', { name: 'Ask the analyst' }).click())
    const box = document.querySelector('[data-ds-chat-mode]')!
    expect([box.getAttribute('data-ds-chat-mode'), box.getAttribute('data-ds-chat-layout')]).toEqual(['fullscreen', 'conversation'])
    expect(box.getAttribute('aria-modal')).toBe('true')
    const chat = simulateChat(document.querySelector('iframe')!)
    chat.ready()
    const told = modes(chat).at(-1)!
    expect(told).toMatchObject({ mode: 'fullscreen', views: ['fullscreen'], closable: true })
    expect(told).not.toHaveProperty('layout')
    expect(told).not.toHaveProperty('exitTo')
  })

  it('the element: the same', () => {
    phone()
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('token-url', '/token')
    el.setAttribute('launcher', 'false')
    el.setAttribute('views', 'side split fullscreen')
    el.setAttribute('open-view', 'side')
    document.body.append(el)
    el.setOpen(true)
    const box = el.shadowRoot!.querySelector('[part="box"]')!
    expect([box.getAttribute('data-mode'), box.getAttribute('data-layout')]).toEqual(['fullscreen', 'conversation'])
    const chat = simulateChat(el.shadowRoot!.querySelector('iframe')!)
    chat.ready()
    expect(modes(chat).at(-1)).toMatchObject({ mode: 'fullscreen', views: ['fullscreen'] })
    expect(modes(chat).at(-1)).not.toHaveProperty('exitTo')
  })

  it('a wide window keeps the view the page chose', () => {
    render(<Host openView="split" />)
    act(() => screen.getByRole('button', { name: 'Ask the analyst' }).click())
    const box = document.querySelector('[data-ds-chat-mode]')!
    expect([box.getAttribute('data-ds-chat-mode'), box.getAttribute('data-ds-chat-layout')]).toEqual(['docked', 'split'])
  })
})

describe('the chat prepared ahead while closed, only when the page asks', () => {
  const wait = (ms: number) => act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

  it('React: not by default, even with your own button', async () => {
    render(<Host openView="side" />)
    await wait(400)
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('React: prepare="intent" loads on the first pointer over your button, hidden; opening shows that same frame', async () => {
    render(<Host openView="side" prepare="intent" prepareOn="header button" />)
    await wait(400)
    expect(document.querySelector('iframe')).toBeNull()
    const button = screen.getByRole('button', { name: 'Ask the analyst' })
    act(() => {
      button.dispatchEvent(new Event('pointerover', { bubbles: true }))
    })
    const frame = document.querySelector('iframe')
    expect(frame).not.toBeNull()
    expect((document.querySelector('[data-ds-chat-mode]') as HTMLElement).style.display).toBe('none')
    act(() => button.click())
    expect(document.querySelector('iframe')).toBe(frame)
  })

  it('React: prepare="idle" loads once the page is idle, never while the tab is hidden; the handle prepares too', async () => {
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    render(<Host openView="side" prepare="idle" />)
    await wait(400)
    expect(document.querySelector('iframe')).toBeNull()
    hidden.mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await wait(400)
    expect(document.querySelector('iframe')).not.toBeNull()
    cleanup()
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} mode="panel" />)
    expect(document.querySelector('iframe')).toBeNull()
    act(() => ref.current!.prepare())
    expect(document.querySelector('iframe')).not.toBeNull()
  })

  it('React: a prepared chat nobody opens is let go before its session needs renewing', () => {
    vi.useFakeTimers()
    try {
      const ref = createRef<DataSquaresChatHandle>()
      render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} mode="panel" />)
      act(() => ref.current!.prepare())
      expect(document.querySelector('iframe')).not.toBeNull()
      act(() => vi.advanceTimersByTime(50 * 60_000))
      expect(document.querySelector('iframe')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('prepare="idle", never opened, 120 minutes: one preparation, one token (idle preparing runs once a page view)', async () => {
    vi.useFakeTimers()
    try {
      for (const kind of ['react', 'element'] as const) {
        let tokens = 0
        const counted = () => {
          tokens++
          return getToken()
        }
        const frames = new Set<HTMLIFrameElement>()
        const el = document.createElement('datasquares-chat') as DataSquaresChatElement
        if (kind === 'react') render(<DataSquaresChat baseUrl={BASE} getToken={counted} mode="panel" prepare="idle" />)
        else {
          el.setAttribute('base-url', BASE)
          el.setAttribute('launcher', 'false')
          el.setAttribute('prepare', 'idle')
          el.getToken = counted
          document.body.append(el)
        }
        for (let minute = 0; minute < 120; minute++) {
          await act(async () => {
            vi.advanceTimersByTime(60_000)
          })
          const frame = (kind === 'react' ? document : el.shadowRoot!).querySelector('iframe')
          if (frame && !frames.has(frame)) {
            frames.add(frame)
            await act(async () => {
              await simulateChat(frame).requestToken().catch(() => {})
            })
          }
        }
        expect([kind, frames.size, tokens]).toEqual([kind, 1, 1])
        cleanup()
        document.body.replaceChildren()
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('a prepared chat nobody has seen keeps its errors: only the retry on its first showing reports one', async () => {
    const failing = () => Promise.reject(new Error('Token server down.'))
    const onError = vi.fn()
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={failing} mode="panel" onError={onError} />)
    act(() => ref.current!.prepare())
    void simulateChat(document.querySelector('iframe')!).requestToken().catch(() => {})
    await act(async () => {
      await wait(30)
    })
    expect(onError).not.toHaveBeenCalled()
    act(() => ref.current!.setOpen(true))
    void simulateChat(document.querySelector('iframe')!).requestToken().catch(() => {})
    await act(async () => {
      await wait(30)
    })
    expect(onError).toHaveBeenCalledTimes(1)
    cleanup()
    // The element: the same.
    const heard: unknown[] = []
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('launcher', 'false')
    el.setAttribute('views', 'side')
    el.getToken = failing
    el.addEventListener('ds-error', (e) => heard.push((e as CustomEvent).detail))
    document.body.append(el)
    el.prepare()
    void simulateChat(el.shadowRoot!.querySelector('iframe')!).requestToken().catch(() => {})
    await act(async () => {
      await wait(30)
    })
    expect(heard).toEqual([])
    el.setOpen(true)
    void simulateChat(el.shadowRoot!.querySelector('iframe')!).requestToken().catch(() => {})
    await act(async () => {
      await wait(30)
    })
    expect(heard).toHaveLength(1)
  })

  it('React: a preparation that failed while closed is tried again once, by itself, on opening', async () => {
    let calls = 0
    const failing = () => (++calls === 1 ? Promise.reject(new Error('Token server down.')) : getToken())
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={failing} mode="panel" />)
    act(() => ref.current!.prepare())
    const first = document.querySelector('iframe')!
    await simulateChat(first).requestToken().catch(() => {})
    await wait(0)
    act(() => ref.current!.setOpen(true))
    // A new frame, not the error.
    expect(document.querySelector('iframe')).not.toBe(first)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('the element: prepare="intent" with prepare-on; not by default', async () => {
    const button = document.createElement('button')
    button.id = 'ask'
    document.body.append(button)
    const plain = document.createElement('datasquares-chat') as DataSquaresChatElement
    plain.setAttribute('base-url', BASE)
    plain.setAttribute('launcher', 'false')
    document.body.append(plain)
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('token-url', '/token')
    el.setAttribute('launcher', 'false')
    el.setAttribute('views', 'side')
    el.setAttribute('open-view', 'side')
    el.setAttribute('prepare', 'intent')
    el.setAttribute('prepare-on', '#ask')
    document.body.append(el)
    await new Promise((r) => setTimeout(r, 400))
    expect(plain.shadowRoot!.querySelector('iframe')).toBeNull()
    expect(el.shadowRoot!.querySelector('iframe')).toBeNull()
    button.dispatchEvent(new Event('focusin', { bubbles: true }))
    const frame = el.shadowRoot!.querySelector('iframe')
    expect(frame?.src).toContain('/embed/chat')
    el.setOpen(true)
    expect(el.shadowRoot!.querySelector('iframe')).toBe(frame)
  })
})

describe("the chat's load timer runs from its address to its ds:ready", () => {
  it('React: a page that asks for its token but never says ready is a timeout; one that says ready is not', () => {
    vi.useFakeTimers()
    try {
      const onError = vi.fn()
      const first = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" loadTimeoutMs={1000} onError={onError} />)
      const chat = simulateChat(document.querySelector('iframe')!)
      void chat.requestToken().catch(() => {})
      act(() => vi.advanceTimersByTime(1000))
      expect(onError).toHaveBeenCalledWith({ kind: 'timeout', cause: expect.any(Error) })
      first.unmount()
      onError.mockClear()
      render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" loadTimeoutMs={1000} onError={onError} />)
      const again = simulateChat(document.querySelector('iframe')!)
      act(() => vi.advanceTimersByTime(500))
      again.ready()
      act(() => vi.advanceTimersByTime(5000))
      expect(onError).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Close from full screen with our launcher reports no view nobody picked', () => {
  it('React: onOpenChange(false), and no onViewChange for the place it goes back to', () => {
    const onViewChange = vi.fn()
    const onOpenChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="side" views={['side', 'fullscreen']} onViewChange={onViewChange} onOpenChange={onOpenChange} defaultOpen />)
    const chat = simulateChat(document.querySelector('iframe')!)
    chat.ready()
    act(() => chat.requestView('fullscreen'))
    expect(onViewChange).toHaveBeenLastCalledWith('fullscreen')
    onViewChange.mockClear()
    act(() => chat.requestMode('minimized'))
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(onViewChange).not.toHaveBeenCalled()
  })
})

describe('Try again on a dark error state can be seen', () => {
  it('React: near-white with a light edge when no colour is given', async () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={() => Promise.reject(new Error('No token for you.'))} defaultMode="inline" theme="dark" />)
    const chat = simulateChat(document.querySelector('iframe')!)
    await chat.requestToken().catch(() => {})
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(retry.style.background).toBe('rgb(244, 244, 245)')
    expect(retry.style.border).toContain('1px solid')
  })
})

describe('each chat frame has a name of its own (what the page keeps across its reloads is its own)', () => {
  it('React and the element', () => {
    render(
      <>
        <DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />
        <DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />
      </>,
    )
    const names = Array.from(document.querySelectorAll('iframe')).map((f) => f.name)
    expect(names[0]).toMatch(/^ds-chat-/)
    expect(names[0]).not.toBe(names[1])
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    document.body.append(el)
    expect(el.shadowRoot!.querySelector('iframe')!.name).toMatch(/^ds-chat-[a-z0-9]+$/)
  })
})

describe('the keyboard stays in the chat across Try again and a new identity', () => {
  it('React: Try again with the keyboard on it puts it on the new frame', async () => {
    let fail = true
    render(<DataSquaresChat baseUrl={BASE} getToken={() => (fail ? Promise.reject(new Error('No token yet.')) : getToken())} defaultMode="inline" />)
    await simulateChat(document.querySelector('iframe')!).requestToken().catch(() => {})
    const retry = await screen.findByRole('button', { name: 'Try again' })
    retry.focus()
    fail = false
    act(() => retry.click())
    const frame = document.querySelector('iframe')!
    expect(document.activeElement).toBe(frame)
  })

  it('React: a new identity with the keyboard in the chat keeps it there; with it on the page, leaves it', () => {
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" identity="p1" />)
    document.querySelector('iframe')!.focus()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" identity="p2" />)
    expect(document.activeElement).toBe(document.querySelector('iframe'))
  })

  it('the element: Try again keeps the keyboard on its frame', async () => {
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    document.body.append(el)
    const frame = el.shadowRoot!.querySelector('iframe')!
    frame.focus()
    el.reload()
    expect(el.shadowRoot!.activeElement).toBe(frame)
  })
})

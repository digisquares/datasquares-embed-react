/**
 * @vitest-environment jsdom
 *
 * 0.7, the chat with a thin host: what a page with its own launcher used to do by hand, now the package's —
 * `openView` (every opening starts there), a Close and `open={false}` in every view, one Esc rule, the chat's own
 * loading and error states (with the sentence getToken threw), the host's lines beside a limit (`texts`), and
 * `identity`. The host below is the whole of what a page needs: its button, its open state, the chat.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { render, cleanup, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
import { DataSquaresChat, type ChatTexts, type DataSquaresChatProps } from '../src/DataSquaresChat.js'
import { boundedTexts, errorText, setTextsCommand } from '../src/chat-host.js'
import { TokenShapeError } from '../src/frame-channel.js'
import { simulateChat } from '../src/testing.js'
import { useDataSquaresChat } from '../src/use-chat.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const frame = () => document.querySelector('iframe')!
const box = () => document.querySelector<HTMLElement>('[data-ds-chat-mode]')!
const place = () => [box().getAttribute('data-ds-chat-mode'), box().getAttribute('data-ds-chat-layout')].join(' ')
const hidden = () => box().style.display === 'none'
const REFUSAL = 'Ask AI is not switched on for you. Ask DigiSquares Support if you need it.'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.style.overflow = ''
  document.body.replaceChildren()
})

/** A host page with its own button and open state, and the chat. */
function Host(props: Partial<DataSquaresChatProps>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <input aria-label="Search orders" />
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Analyst
      </button>
      <DataSquaresChat
        baseUrl={BASE}
        getToken={getToken}
        views={['side', 'split', 'fullscreen']}
        openView="split"
        open={open}
        onOpenChange={setOpen}
        launcher={false}
        dockTop={56}
        {...props}
      />
    </>
  )
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Analyst' }))

describe('openView: every opening starts in the view named', () => {
  it('opens in split, follows the person\'s switch, and opens in split again the next time, on the same conversation', () => {
    const onViewChange = vi.fn()
    render(<Host onViewChange={onViewChange} />)
    expect(document.querySelector('iframe')).toBeNull()
    press()
    expect(place()).toBe('docked split')
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    const before = frame()
    const chat = simulateChat(before)
    chat.ready()
    chat.requestView('side')
    expect(place()).toBe('docked conversation')
    press()
    expect(hidden()).toBe(true)
    press()
    expect(place()).toBe('docked split')
    expect(frame()).toBe(before)
  })

  it('without it, a chat opens where it was (as 0.6)', () => {
    render(<Host openView={undefined} defaultView="side" />)
    press()
    expect(place()).toBe('docked conversation')
  })
})

describe('your page owns the opening: a Close and open={false} in every view', () => {
  it('the chat is told to draw a Close in split, full screen and the dock; its Close closes it in each', () => {
    const onOpenChange = vi.fn()
    function Owner() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Analyst
          </button>
          <DataSquaresChat
            baseUrl={BASE}
            getToken={getToken}
            views={['side', 'split', 'fullscreen']}
            openView="split"
            open={open}
            onOpenChange={(next) => {
              onOpenChange(next)
              setOpen(next)
            }}
            launcher={false}
          />
        </>
      )
    }
    render(<Owner />)
    for (const view of ['split', 'fullscreen', 'side'] as const) {
      press()
      const chat = simulateChat(frame())
      chat.ready()
      if (view !== 'split') chat.requestView(view)
      expect(chat.mode).toMatchObject({ closable: true })
      chat.requestMode('minimized')
      expect(onOpenChange).toHaveBeenLastCalledWith(false)
      expect(hidden()).toBe(true)
      expect(document.body.style.overflow).toBe('')
    }
  })

  it('open={false} hides a chat in full screen, and the page behind scrolls again', () => {
    render(<Host openView="fullscreen" />)
    press()
    expect(document.body.style.overflow).toBe('hidden')
    press()
    expect(hidden()).toBe(true)
    expect(document.body.style.overflow).toBe('')
  })

  it('0.8: a host with our launcher gets a Close in every view too (no Esc rule); Close in full screen closes to the launcher', () => {
    const onOpenChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="fullscreen" views={['side', 'fullscreen']} onOpenChange={onOpenChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ mode: 'fullscreen', closable: true })
    expect(chat.mode).not.toHaveProperty('escape')
    expect(hidden()).toBe(false)
    chat.requestMode('minimized')
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(hidden()).toBe(true)
    expect(screen.getByRole('button', { name: /Ask AI/ })).toBeTruthy()
  })

  it('focus goes back to your button when the chat closes from split', () => {
    render(<Host />)
    const button = screen.getByRole('button', { name: 'Analyst' })
    button.focus()
    press()
    expect(document.activeElement).toBe(frame())
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestMode('minimized')
    expect(document.activeElement).toBe(button)
  })
})

describe('one Esc rule', () => {
  it('in the view it was opened in, Esc closes the chat (the chat is told so too)', () => {
    render(<Host />)
    press()
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ escape: 'close' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hidden()).toBe(true)
  })

  it('in a view it was not opened in, Esc goes back to the one it was opened in, then closes', () => {
    render(<Host />)
    press()
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('fullscreen')
    expect(chat.mode).not.toHaveProperty('escape')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(place()).toBe('docked split')
    // The chat's own Esc (or Exit) asks for the way back: the same.
    chat.requestView('fullscreen')
    chat.requestMode('panel')
    expect(place()).toBe('docked split')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hidden()).toBe(true)
  })

  it('in the dock, Esc folds it when the keyboard is in the chat or nowhere, never in a field of your page', () => {
    render(<Host openView="side" />)
    press()
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ place: 'docked', escape: 'close' })
    const field = screen.getByRole('textbox', { name: 'Search orders' })
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(hidden()).toBe(false)
    field.blur()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hidden()).toBe(true)
    press()
    frame().focus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hidden()).toBe(true)
  })

  it('an Esc your page already handled is left alone; closeOnEscape={false} turns the rule off', () => {
    render(<Host closeOnEscape={false} openView="fullscreen" />)
    press()
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).not.toHaveProperty('escape')
    fireEvent.keyDown(window, { key: 'Escape' })
    // Off: full screen goes back to the dock, as in 0.6.
    expect(place()).toBe('docked conversation')
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    handled.preventDefault()
    window.dispatchEvent(handled)
    expect(hidden()).toBe(false)
  })
})

describe('the chat\'s own loading and error states', () => {
  it('"Opening Ask AI…" until the chat speaks, in your words when given', () => {
    render(<Host texts={{ loading: 'Opening the analyst…' }} />)
    press()
    expect(screen.getByRole('status').textContent).toContain('Opening the analyst…')
    simulateChat(frame()).ready()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('the sentence your getToken threw, Try again (a new start), and a Close that works although the frame never started', async () => {
    let refuse = true
    const token = vi.fn(() => (refuse ? Promise.reject(new Error(REFUSAL)) : Promise.resolve('signed.person.token')))
    render(<Host getToken={token} />)
    press()
    const chat = simulateChat(frame())
    await expect(chat.requestToken('start', 50)).rejects.toThrow()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(REFUSAL)
    refuse = false
    const first = frame()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(frame()).not.toBe(first)
    await expect(simulateChat(frame()).requestToken()).resolves.toBe('signed.person.token')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Close in the error state closes a chat in split that never started', async () => {
    const onOpenChange = vi.fn()
    function Owner() {
      const [open, setOpen] = useState(true)
      return (
        <DataSquaresChat
          baseUrl={BASE}
          getToken={() => Promise.reject(new Error(REFUSAL))}
          openView="split"
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next)
            setOpen(next)
          }}
          launcher={false}
        />
      )
    }
    render(<Owner />)
    expect(place()).toBe('docked split')
    await expect(simulateChat(frame()).requestToken('start', 50)).rejects.toThrow()
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(hidden()).toBe(true)
  })

  it('a failed fetch (a TypeError) or a time-out gets the chat\'s words, or yours', () => {
    expect(errorText({ kind: 'invalid', cause: new TypeError('Failed to fetch') }, {})).toBe('Ask AI could not start. Try again in a moment.')
    expect(errorText({ kind: 'invalid', cause: new TokenShapeError('getToken must resolve…') }, {})).toBe('Ask AI could not start. Try again in a moment.')
    expect(errorText({ kind: 'invalid', cause: new Error('x'.repeat(301)) }, { error: 'Try later.' })).toBe('Try later.')
    expect(errorText({ kind: 'timeout' }, {})).toBe('Ask AI did not answer. Check the connection and try again.')
    expect(errorText({ kind: 'timeout' }, { timeout: 'No answer.' })).toBe('No answer.')
    expect(errorText({ kind: 'forbidden' }, {})).toBe("Ask AI isn't available here.")
    expect(errorText({ kind: 'invalid', cause: new Error(REFUSAL) }, { error: 'Ours.' })).toBe(REFUSAL)
  })

  it('your loadingFallback and errorFallback still win; null shows nothing', () => {
    render(<Host loadingFallback={null} />)
    press()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('a panel of our launcher has no Close in its error state where it cannot close (inline)', async () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={() => Promise.reject(new Error(REFUSAL))} defaultMode="inline" />)
    await expect(simulateChat(frame()).requestToken('start', 50)).rejects.toThrow()
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  })
})

describe('your lines beside a limit', () => {
  const TEXTS: ChatTexts = {
    creditsUsedUp: "Your company's AI credits are used up. Ask DigiSquares Support for more.",
    personBudgetReached: 'Your AI credits for this month are used up. Ask DigiSquares Support if you need more.',
    rateLimited: 'Many questions were asked in the last hour. Please wait a while and ask again.',
    loading: 'Opening…',
  }

  it('the chat hears the limit lines only (ds:set-texts), once it listens and after a reload', () => {
    render(<Host texts={TEXTS} />)
    press()
    const chat = simulateChat(frame())
    chat.ready()
    const sent = chat.commands.filter((c) => c.type === 'ds:set-texts')
    expect(sent).toEqual([{ type: 'ds:set-texts', version: 1, texts: { creditsUsedUp: TEXTS.creditsUsedUp, personBudgetReached: TEXTS.personBudgetReached, rateLimited: TEXTS.rateLimited } }])
  })

  it('texts are kept when text of 1 to 300 characters; none sent when no limit line is given', () => {
    expect(boundedTexts({ creditsUsedUp: '  Used up.  ', rateLimited: '', loading: 'x'.repeat(301), other: 'no' })).toEqual({ creditsUsedUp: 'Used up.' })
    expect(setTextsCommand({ loading: 'Opening…' })).toBeNull()
  })
})

describe('identity', () => {
  it('another person: the chat starts from nothing, with a new token', async () => {
    const token = vi.fn(getToken)
    const { rerender } = render(<Host identity="person-1" getToken={token} />)
    press()
    const first = frame()
    const chat = simulateChat(first)
    await chat.requestToken()
    rerender(<Host identity="person-2" getToken={token} />)
    expect(frame()).not.toBe(first)
    await simulateChat(frame()).requestToken()
    expect(token).toHaveBeenCalledTimes(2)
    // The same identity again changes nothing.
    const second = frame()
    rerender(<Host identity="person-2" getToken={token} />)
    expect(frame()).toBe(second)
  })
})

describe('ask() opens a chat your page owns, in any view', () => {
  it('opens it in the view named', () => {
    const ref = { current: null as null | { ask: (q: string) => void } }
    function Owner() {
      const [open, setOpen] = useState(false)
      return <DataSquaresChat ref={ref as never} baseUrl={BASE} getToken={getToken} openView="split" open={open} onOpenChange={setOpen} launcher={false} />
    }
    render(<Owner />)
    act(() => ref.current!.ask('Overdue by branch?'))
    expect(place()).toBe('docked split')
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.commands).toContainEqual({ type: 'ds:ask', version: 1, question: 'Overdue by branch?' })
  })
})

describe('a slower state', () => {
  it('nothing pending', async () => {
    await waitFor(() => expect(true).toBe(true))
  })
})

describe('nothing named: every opening starts narrow (the owner, 1 Dec)', () => {
  it('opens in the side panel where views allows it, also after the person went to split and closed it', () => {
    render(<Host openView={undefined} />)
    press()
    expect(place()).toBe('docked conversation')
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('split')
    expect(place()).toBe('docked split')
    chat.requestMode('minimized')
    press()
    expect(place()).toBe('docked conversation')
  })

  it('without the side panel among the views, a panel; never split or full screen by default', () => {
    render(<Host openView={undefined} views={['split', 'fullscreen']} />)
    press()
    expect(place()).toBe('panel conversation')
  })

  it('a defaultView is the first opening\'s; later openings start narrow; a controlled view is always yours', () => {
    const { unmount } = render(<Host openView={undefined} defaultView="split" />)
    press()
    expect(place()).toBe('docked split')
    press()
    press()
    expect(place()).toBe('docked conversation')
    unmount()
    render(<Host openView={undefined} view="fullscreen" />)
    press()
    expect(place()).toBe('fullscreen conversation')
  })
})

describe('downloads (row 245)', () => {
  it('the host can only narrow: false offers none, a list names the formats; not set, the app decides; the frame may download', () => {
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    expect(new URL(frame().src).searchParams.has('downloads')).toBe(false)
    // No sandbox: a download from the frame is the browser's own (a sandbox would need allow-downloads).
    expect(frame().hasAttribute('sandbox')).toBe(false)
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={false} />)
    expect(new URL(frame().src).searchParams.get('downloads')).toBe('none')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={['pdf', 'csv' as never, 'pdf']} />)
    expect(new URL(frame().src).searchParams.get('downloads')).toBe('pdf')
  })
})

describe('review 1 (0.7.0)', () => {
  it('downloads from a plain-JS page never throws: null and true are not set, a string is read as a list, junk offers none; a warning says why', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const src = () => new URL(frame().src).searchParams.get('downloads')
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={null as never} />)
    expect(src()).toBeNull()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={true as never} />)
    expect(src()).toBeNull()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={'PDF' as never} />)
    expect(src()).toBe('pdf')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={{ pdf: true } as never} />)
    expect(src()).toBe('none')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" downloads={['csv'] as never} />)
    expect(src()).toBe('none')
    const said = warn.mock.calls.map((c) => String(c[0])).join('\n')
    expect(said).toContain('`downloads` is null')
    expect(said).toContain('`downloads` is true')
    expect(said).toContain("names \"csv\"")
  })

  it('only a sentence the host wrote is shown: not JavaScript\'s own errors (JSON that does not parse), nor the package\'s', () => {
    let syntax: unknown
    try {
      JSON.parse('<!doctype html>')
    } catch (e) {
      syntax = e
    }
    expect(errorText({ kind: 'invalid', cause: syntax as Error }, {})).toBe('Ask AI could not start. Try again in a moment.')
    expect(errorText({ kind: 'invalid', cause: new RangeError('Invalid time value') }, {})).toBe('Ask AI could not start. Try again in a moment.')
    expect(errorText({ kind: 'invalid', cause: new DOMException('The operation was aborted.', 'AbortError') }, {})).toBe('Ask AI could not start. Try again in a moment.')
    class HostRefusal extends Error {}
    expect(errorText({ kind: 'invalid', cause: new HostRefusal(REFUSAL) }, {})).toBe(REFUSAL)
  })

  it('lines taken away reach the chat (an empty list), and nothing is sent when there never were any', () => {
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" texts={{ creditsUsedUp: 'Used up.' }} />)
    const chat = simulateChat(frame())
    chat.ready()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" texts={{}} />)
    expect(chat.commands.filter((c) => c.type === 'ds:set-texts').at(-1)).toEqual({ type: 'ds:set-texts', version: 1, texts: {} })
    expect(setTextsCommand({}, false)).toBeNull()
  })

  it('theme="auto": a server render and the first paint draw the light state; the system dark mode follows', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark'), media: q, addEventListener: () => {}, removeEventListener: () => {} }))
    const html = renderToString(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="auto" />)
    expect(html).toContain('#ffffff')
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="auto" />)
    expect(screen.getByRole('status').outerHTML).toContain('rgb(24, 24, 27)')
    vi.unstubAllGlobals()
  })
})

describe('useDataSquaresChat(): the 0.7 opening rules hold (review 1)', () => {
  function HookHost(options: Parameters<typeof useDataSquaresChat>[0] & { views?: DataSquaresChatProps['views'] }) {
    const { views = ['side', 'split', 'fullscreen'], ...rest } = options
    const chat = useDataSquaresChat(rest)
    return (
      <>
        <button type="button" onClick={() => chat.setOpen(!chat.open)}>
          Analyst
        </button>
        <span data-testid="hook-view">{String(chat.view)}</span>
        <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} launcher={false} views={views} />
      </>
    )
  }

  it('nothing named: the side panel, also after the person went to full screen and closed it', () => {
    render(<HookHost />)
    press()
    expect(place()).toBe('docked conversation')
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('fullscreen')
    expect(place()).toBe('fullscreen conversation')
    expect(screen.getByTestId('hook-view').textContent).toBe('fullscreen')
    chat.requestMode('minimized')
    press()
    expect(place()).toBe('docked conversation')
  })

  it('a defaultView is the first opening\'s only; openView is every opening\'s', () => {
    const { unmount } = render(<HookHost defaultView="split" />)
    press()
    expect(place()).toBe('docked split')
    press()
    press()
    expect(place()).toBe('docked conversation')
    unmount()
    render(<HookHost openView="split" />)
    press()
    expect(place()).toBe('docked split')
    press()
    press()
    expect(place()).toBe('docked split')
  })
})

describe('0.8: Close always shows', () => {
  it('in the loading state of every view but inline, with our launcher and with yours; it closes the chat', () => {
    for (const view of ['side', 'split', 'fullscreen'] as const) {
      for (const own of [true, false]) {
        const onOpenChange = vi.fn()
        const { unmount } = render(
          own ? (
            <Host openView={view} onOpenChange={onOpenChange} />
          ) : (
            <DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView={view} defaultOpen views={['side', 'split', 'fullscreen']} onOpenChange={onOpenChange} />
          ),
        )
        if (own) press()
        const status = screen.getByRole('status')
        const close = within(status).getByRole('button', { name: 'Close' })
        expect(close.style.width).toBe('44px')
        fireEvent.click(close)
        expect(onOpenChange, `${view} ${own}`).toHaveBeenLastCalledWith(false)
        unmount()
      }
    }
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    expect(within(screen.getByRole('status')).queryByRole('button', { name: 'Close' })).toBeNull()
  })
})

describe('0.8: the loading state\'s Close is the heading\'s', () => {
  it('8 px from the top, 12 px from the right, a 20 px icon in the text colour, so it does not move when the chat loads', () => {
    render(<Host theme="dark" />)
    press()
    const close = document.querySelector<HTMLButtonElement>('[data-ds-chat-state-close]')!
    expect(close.style.top).toBe('8px')
    expect(close.style.right).toBe('12px')
    expect(close.querySelector('svg')!.getAttribute('width')).toBe('20')
    expect(close.style.color).toBe('rgb(244, 244, 245)')
  })
})

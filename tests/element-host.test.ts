/**
 * @vitest-environment jsdom
 *
 * 0.7 on <datasquares-chat>: `launcher="false"` (the page owns the opening), `open-view`, the Close and `open` in every
 * view, one Esc rule (`close-on-escape`), the chat's own loading and error states (the token route's own sentence),
 * `texts` (attribute or property), and `identity`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import '../src/element.js'
import type { DataSquaresChatElement } from '../src/element.js'
import { simulateChat } from '../src/testing.js'

const BASE = 'https://app.datasquares.ai'
const REFUSAL = 'Ask AI is not switched on for you. Ask DigiSquares Support if you need it.'

function chat(attrs: Record<string, string> = {}): DataSquaresChatElement {
  const el = document.createElement('datasquares-chat')
  el.setAttribute('base-url', BASE)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.append(el)
  return el
}
const frameOf = (el: HTMLElement) => el.shadowRoot!.querySelector('iframe')
const boxOf = (el: HTMLElement) => el.shadowRoot!.querySelector<HTMLElement>('[part="box"]')!
const stateOf = (el: HTMLElement) => el.shadowRoot!.querySelector<HTMLElement>('[part="state"]')
const HOST = { launcher: 'false', views: 'side split fullscreen', 'open-view': 'split', 'token-url': '/token' }

afterEach(() => {
  document.body.replaceChildren()
  document.body.style.overflow = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('<datasquares-chat> with the page\'s own launcher', () => {
  it('every opening starts in open-view; open hides it in any view; its Close closes it', () => {
    const el = chat(HOST)
    expect(frameOf(el)).toBeNull()
    el.setOpen(true)
    expect(el.view).toBe('split')
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    // 0.8: split is docked (about twice the side panel's width), with its Close and the dock's Esc.
    expect(sim.mode).toMatchObject({ mode: 'panel', place: 'docked', layout: 'split', closable: true, escape: 'close' })
    sim.requestView('side')
    expect(el.view).toBe('side')
    sim.requestMode('minimized')
    expect(el.open).toBe(false)
    expect(boxOf(el).style.display).toBe('none')
    el.setOpen(true)
    expect(el.view).toBe('split')
    el.open = false
    expect(boxOf(el).style.display).toBe('none')
    expect(document.body.style.overflow).toBe('')
  })

  it('Esc: closes in the view it was opened in; goes back to it from another; in the dock, never from a field of the page', () => {
    const field = document.createElement('input')
    document.body.append(field)
    const el = chat(HOST)
    el.setOpen(true)
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestView('fullscreen')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.view).toBe('split')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.open).toBe(false)
    el.setAttribute('open-view', 'side')
    el.setOpen(true)
    expect(el.view).toBe('side')
    field.focus()
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.open).toBe(true)
    field.blur()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.open).toBe(false)
  })

  it('close-on-escape="false" turns the rule off; 0.8: a page with our launcher gets a Close in every view', () => {
    const el = chat({ ...HOST, 'close-on-escape': 'false' })
    el.setOpen(true)
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.mode).not.toHaveProperty('escape')
    document.body.replaceChildren()
    // 0.8: our launcher gets a Close in every view too (no Esc rule); Close in full screen closes to the launcher.
    const old = chat({ view: 'fullscreen', views: 'side fullscreen' })
    const s2 = simulateChat(frameOf(old)!)
    s2.ready()
    expect(s2.mode).toMatchObject({ mode: 'fullscreen', closable: true })
    expect(s2.mode).not.toHaveProperty('escape')
    s2.requestMode('minimized')
    expect(old.mode).toBe('docked')
    expect(old.open).toBe(false)
  })

  it('the token route\'s own sentence, Try again, and a Close that works although the frame never started', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: REFUSAL }), { status: 403, headers: { 'Content-Type': 'application/json' } })))
    const el = chat(HOST)
    el.setOpen(true)
    expect(stateOf(el)?.getAttribute('data-state')).toBe('loading')
    expect(stateOf(el)?.textContent).toContain('Opening Ask AI…')
    await expect(simulateChat(frameOf(el)!).requestToken('start', 50)).rejects.toThrow()
    await vi.waitFor(() => expect(stateOf(el)?.getAttribute('data-state')).toBe('error'))
    expect(stateOf(el)!.textContent).toContain(REFUSAL)
    const buttons = [...stateOf(el)!.querySelectorAll('button')]
    expect(buttons.some((b) => b.textContent === 'Try again')).toBe(true)
    // 0.8: Close in the state's top right corner.
    const close = buttons.find((b) => b.getAttribute('aria-label') === 'Close')!
    close.click()
    expect(el.open).toBe(false)
  })

  it('a route that answers with an error page shows the chat\'s own words, not the page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })))
    const el = chat({ ...HOST, texts: JSON.stringify({ error: 'The analyst could not start.' }) })
    el.setOpen(true)
    await expect(simulateChat(frameOf(el)!).requestToken('start', 50)).rejects.toThrow()
    await vi.waitFor(() => expect(stateOf(el)?.textContent).toContain('The analyst could not start.'))
  })

  it('texts (attribute or property): the limit lines reach the chat', () => {
    const el = chat({ ...HOST, texts: JSON.stringify({ creditsUsedUp: 'Used up.', loading: 'Opening…' }) })
    el.setOpen(true)
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.commands.filter((c) => c.type === 'ds:set-texts')).toEqual([{ type: 'ds:set-texts', version: 1, texts: { creditsUsedUp: 'Used up.' } }])
    el.texts = { rateLimited: 'Wait a while.' }
    expect(sim.commands.filter((c) => c.type === 'ds:set-texts').at(-1)).toEqual({ type: 'ds:set-texts', version: 1, texts: { rateLimited: 'Wait a while.' } })
  })

  it('identity: another person starts the chat from nothing, with a new token', async () => {
    const getToken = vi.fn(() => Promise.resolve('signed.person.token'))
    const el = chat({ ...HOST, identity: 'person-1' })
    el.getToken = getToken
    el.setOpen(true)
    await simulateChat(frameOf(el)!).requestToken()
    el.setAttribute('identity', 'person-2')
    await simulateChat(frameOf(el)!).requestToken()
    expect(getToken).toHaveBeenCalledTimes(2)
  })
})

describe('<datasquares-chat>: nothing named, every opening starts narrow', () => {
  it('the side panel where views allows it, after split too; else a panel', () => {
    const el = chat({ launcher: 'false', views: 'side split fullscreen' })
    el.setOpen(true)
    expect(el.view).toBe('side')
    el.setView('split')
    el.open = false
    el.setOpen(true)
    expect(el.view).toBe('side')
    document.body.replaceChildren()
    const other = chat({ launcher: 'false', views: 'split fullscreen' })
    other.setOpen(true)
    expect(other.mode).toBe('panel')
  })

  it('a view named at the start is the first opening\'s; open-view="split" is every opening\'s', () => {
    const el = chat({ launcher: 'false', views: 'side split', view: 'split' })
    el.setOpen(true)
    expect(el.view).toBe('split')
    el.open = false
    el.setOpen(true)
    expect(el.view).toBe('side')
    el.open = false
    el.setAttribute('open-view', 'split')
    el.setOpen(true)
    expect(el.view).toBe('split')
  })
})

describe('<datasquares-chat> downloads', () => {
  it('downloads="false" offers none; a list narrows; not set, the app decides', () => {
    const none = chat({ mode: 'inline', downloads: 'false' })
    expect(new URL(frameOf(none)!.src).searchParams.get('downloads')).toBe('none')
    const pdf = chat({ mode: 'inline', downloads: 'pdf' })
    expect(new URL(frameOf(pdf)!.src).searchParams.get('downloads')).toBe('pdf')
    const both = chat({ mode: 'inline', downloads: 'xlsx pdf' })
    expect(new URL(frameOf(both)!.src).searchParams.get('downloads')).toBe('xlsx,pdf')
    const app = chat({ mode: 'inline' })
    expect(new URL(frameOf(app)!.src).searchParams.has('downloads')).toBe(false)
    expect(frameOf(app)!.hasAttribute('sandbox')).toBe(false)
  })
})

describe('<datasquares-chat>: 0.7.0, more cases', () => {
  it('upgraded after its markup was parsed and open from the start, it keeps the mode it names (full screen, the dock)', () => {
    // The README's setup: the markup is parsed first, the element defined after (the browser upgrades it then).
    for (const [mode, expected] of [['fullscreen', 'fullscreen'], ['docked', 'docked']] as const) {
      const tag = `ds-chat-upgrade-${mode}`
      document.body.innerHTML = `<${tag} base-url="${BASE}" launcher="false" mode="${mode}" open></${tag}>`
      const Chat = customElements.get('datasquares-chat')!
      customElements.define(tag, class extends (Chat as unknown as typeof HTMLElement) {})
      const el = document.querySelector(tag) as unknown as DataSquaresChatElement
      expect(el.open).toBe(true)
      expect(el.mode).toBe(expected)
      document.body.replaceChildren()
    }
  })

  it('the token route: only a JSON message on a 4xx is shown; JSON that does not parse, JSON without a token, and a 500\'s text are not', async () => {
    const cases: Array<[Response, string]> = [
      [new Response('{access_token: abc', { status: 200, headers: { 'Content-Type': 'application/json' } }), 'Ask AI could not start. Try again in a moment.'],
      [new Response('{"access_token":"abc"}', { status: 200, headers: { 'Content-Type': 'application/json' } }), 'Ask AI could not start. Try again in a moment.'],
      [new Response('Error: connect ECONNREFUSED 10.0.4.12:5432', { status: 500, headers: { 'Content-Type': 'text/plain' } }), 'Ask AI could not start. Try again in a moment.'],
      [new Response(JSON.stringify({ message: 'connect ECONNREFUSED 10.0.4.12:5432' }), { status: 500, headers: { 'Content-Type': 'application/json' } }), 'Ask AI could not start. Try again in a moment.'],
      [new Response(JSON.stringify({ message: REFUSAL }), { status: 403, headers: { 'Content-Type': 'application/json' } }), REFUSAL],
    ]
    for (const [answer, shown] of cases) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer))
      const el = chat(HOST)
      el.setOpen(true)
      await expect(simulateChat(frameOf(el)!).requestToken('start', 50)).rejects.toThrow()
      await vi.waitFor(() => expect(stateOf(el)?.getAttribute('data-state')).toBe('error'))
      expect(stateOf(el)!.querySelector('p')?.textContent ?? stateOf(el)!.textContent).toContain(shown)
      expect(stateOf(el)!.textContent).not.toMatch(/JSON|ECONNREFUSED|token-url/)
      document.body.replaceChildren()
      vi.unstubAllGlobals()
    }
  })

  it('lines taken away reach the chat (an empty list)', () => {
    const el = chat({ ...HOST, texts: JSON.stringify({ creditsUsedUp: 'Used up.' }) })
    el.setOpen(true)
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    el.texts = {}
    expect(sim.commands.filter((c) => c.type === 'ds:set-texts').at(-1)).toEqual({ type: 'ds:set-texts', version: 1, texts: {} })
  })

  it('downloads: any case, "none" offers none; words it does not know are ignored with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const pdf = chat({ mode: 'inline', downloads: 'PDF' })
    expect(new URL(frameOf(pdf)!.src).searchParams.get('downloads')).toBe('pdf')
    const none = chat({ mode: 'inline', downloads: 'none' })
    expect(new URL(frameOf(none)!.src).searchParams.get('downloads')).toBe('none')
    const odd = chat({ mode: 'inline', downloads: 'true' })
    expect(new URL(frameOf(odd)!.src).searchParams.get('downloads')).toBe('none')
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toContain('"true"')
  })
})

describe('<datasquares-chat>: 0.8 Close always shows', () => {
  it('in the loading and the error states of every view but inline, with our launcher too; it closes the chat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })))
    for (const view of ['side', 'split', 'fullscreen']) {
      for (const own of [true, false]) {
        const el = chat({ views: 'side split fullscreen', 'token-url': '/token', view, ...(own ? { launcher: 'false' } : {}) })
        el.setOpen(true)
        const close = () => stateOf(el)!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')
        expect(stateOf(el)?.getAttribute('data-state')).toBe('loading')
        expect(close(), view + ' loading').toBeTruthy()
        expect(close()!.style.width).toBe('44px')
        await expect(simulateChat(frameOf(el)!).requestToken('start', 50)).rejects.toThrow()
        await vi.waitFor(() => expect(stateOf(el)?.getAttribute('data-state')).toBe('error'))
        close()!.click()
        expect(el.open, view + ' closed').toBe(false)
        document.body.replaceChildren()
      }
    }
    const inline = chat({ mode: 'inline', 'token-url': '/token' })
    expect(stateOf(inline)!.querySelector('button[aria-label="Close"]')).toBeNull()
  })
})

describe('<datasquares-chat> 0.8: Close in full screen with our launcher', () => {
  it('closes to the launcher with no dock drawn on the way: no ds-dock-change, the CSS width never set', () => {
    const el = chat({ view: 'fullscreen', views: 'side split fullscreen', 'dock-width': '460' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    const heard: string[] = []
    for (const name of ['ds-view-change', 'ds-dock-change', 'ds-open-change']) el.addEventListener(name, (e) => heard.push(`${name} ${JSON.stringify((e as CustomEvent).detail)}`))
    const widths: string[] = []
    const watch = new MutationObserver(() => widths.push(document.documentElement.style.getPropertyValue('--ds-chat-dock-width')))
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    sim.requestMode('minimized')
    watch.disconnect()
    expect(el.mode).toBe('docked')
    expect(el.open).toBe(false)
    expect(heard.filter((h) => h.startsWith('ds-dock-change'))).toEqual([])
    // 0.9.0: the place it goes back to is nobody's pick: no view change is reported.
    expect(heard.filter((h) => h.startsWith('ds-view-change'))).toEqual([])
    expect(widths.filter(Boolean)).toEqual([])
    expect(boxOf(el).style.display).toBe('none')
  })

  it('0.9.0: the way back is not a view change the page could cancel: Close closes', () => {
    const el = chat({ view: 'fullscreen', views: 'side split fullscreen' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    const cancel = vi.fn((e: Event) => e.preventDefault())
    el.addEventListener('ds-view-change', cancel)
    sim.requestMode('minimized')
    expect(cancel).not.toHaveBeenCalled()
    expect(el.open).toBe(false)
    expect(boxOf(el).style.display).toBe('none')
  })
})

describe('<datasquares-chat> 0.8: the loading state\'s Close is the heading\'s', () => {
  it('8 px from the top, 12 px from the right, a 20 px icon in the text colour, so it does not move when the chat loads', () => {
    const el = chat({ ...HOST, theme: 'light' })
    el.setOpen(true)
    const close = stateOf(el)!.querySelector<HTMLButtonElement>('[data-state-close]')!
    expect(close.style.top).toBe('8px')
    expect(close.style.right).toBe('12px')
    expect(close.style.width).toBe('44px')
    expect(close.querySelector('svg')!.getAttribute('width')).toBe('20')
    // The text colour (#18181b), not the muted grey.
    expect(close.style.color).toBe('rgb(24, 24, 27)')
  })
})

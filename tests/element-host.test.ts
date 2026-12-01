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
    expect(sim.mode).toMatchObject({ mode: 'fullscreen', layout: 'split', closable: true, escape: 'close' })
    // Opened straight into split: its way back is the dock, which the switch offers (no Exit control needed).
    expect(sim.mode).toMatchObject({ exitPlace: 'docked' })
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

  it('close-on-escape="false" turns the rule off; a page of 0.6 (our launcher) hears nothing new', () => {
    const el = chat({ ...HOST, 'close-on-escape': 'false' })
    el.setOpen(true)
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.mode).not.toHaveProperty('escape')
    document.body.replaceChildren()
    const old = chat({ view: 'split', views: 'side split' })
    const s2 = simulateChat(frameOf(old)!)
    s2.ready()
    expect(s2.mode).not.toHaveProperty('closable')
    expect(s2.mode).not.toHaveProperty('escape')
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
    const [retry, close] = [...stateOf(el)!.querySelectorAll('button')]
    expect(retry!.textContent).toBe('Try again')
    close!.click()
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

describe('<datasquares-chat> downloads (row 245)', () => {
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

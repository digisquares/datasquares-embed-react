/**
 * @vitest-environment jsdom
 *
 * 0.6, <datasquares-chat>'s views: `mode="docked"` with `dock-side`, `dock-width` and `dock-top` (px or a selector it
 * follows), Close and `launcher="false"`, `layout`, `view`, `views`, `setView()`, the person's switch in the chat
 * (`ds-view-change`, cancelable), full screen's way back to the dock, the one frame throughout, and what a chat of 0.5
 * hears when the page uses no 0.6 attribute.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import '../src/element.js'
import type { DataSquaresChatElement } from '../src/element.js'
import { simulateChat } from '../src/testing.js'

const BASE = 'https://app.datasquares.ai'

function chat(attrs: Record<string, string> = {}): DataSquaresChatElement {
  const el = document.createElement('datasquares-chat')
  el.setAttribute('base-url', BASE)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.append(el)
  return el
}
const frameOf = (el: HTMLElement) => el.shadowRoot!.querySelector('iframe')
const boxOf = (el: HTMLElement) => el.shadowRoot!.querySelector<HTMLElement>('[part="box"]')!
const launcherOf = (el: HTMLElement) => el.shadowRoot!.querySelector<HTMLButtonElement>('button.launcher')!
const events = (el: HTMLElement, name: string) => {
  const heard: unknown[] = []
  el.addEventListener(name, (e) => heard.push((e as CustomEvent).detail))
  return heard
}

afterEach(() => {
  document.body.replaceChildren()
  document.body.style.overflow = ''
  vi.restoreAllMocks()
})

describe('<datasquares-chat> docked', () => {
  it('sits on its edge at full height under the bar, at its width, beside the page', () => {
    const el = chat({ mode: 'docked', open: '', 'dock-side': 'left', 'dock-width': '460', 'dock-top': '56' })
    const s = boxOf(el).style
    expect(s.position).toBe('fixed')
    expect(s.left).toBe('0px')
    expect(s.top).toBe('56px')
    expect(s.bottom).toBe('0px')
    expect(s.width).toBe('460px')
    expect(s.pointerEvents).toBe('auto')
    expect(boxOf(el).getAttribute('role')).toBe('complementary')
    expect(boxOf(el).getAttribute('aria-modal')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', closable: true })
  })

  it('dock-top names the bar to sit under, and follows its bottom edge', () => {
    const bar = document.createElement('header')
    bar.className = 'app-bar'
    document.body.append(bar)
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ bottom: 64 } as DOMRect)
    const el = chat({ mode: 'docked', open: '', 'dock-top': '.app-bar' })
    expect(boxOf(el).style.top).toBe('64px')
    expect(boxOf(el).style.right).toBe('0px')
    expect(boxOf(el).style.width).toBe('420px')
  })

  it('Close folds it (ds-open-change) and the launcher shows; launcher="false" shows none, and focus goes back to the page\'s button', () => {
    const el = chat({ mode: 'docked', open: '' })
    const opened = events(el, 'ds-open-change')
    const before = frameOf(el)!
    const sim = simulateChat(before)
    sim.ready()
    sim.requestMode('minimized')
    expect(el.open).toBe(false)
    expect(opened).toEqual([{ open: false }])
    expect(boxOf(el).style.display).toBe('none')
    expect(launcherOf(el).hidden).toBe(false)
    launcherOf(el).click()
    expect(frameOf(el)).toBe(before)

    document.body.replaceChildren()
    const own = document.createElement('button')
    own.textContent = 'Analyst'
    document.body.append(own)
    const quiet = chat({ mode: 'docked', launcher: 'false' })
    expect(launcherOf(quiet).hidden).toBe(true)
    own.focus()
    quiet.setOpen(true)
    const s2 = simulateChat(frameOf(quiet)!)
    s2.ready()
    s2.requestMode('minimized')
    expect(launcherOf(quiet).hidden).toBe(true)
    expect(document.activeElement).toBe(own)
  })

  it('a chat of 0.5 asking for full screen and back (as a panel) returns to the dock', () => {
    const el = chat({ mode: 'docked', open: '' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestMode('fullscreen')
    expect(el.mode).toBe('fullscreen')
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', closable: true })
    sim.requestMode('panel')
    expect(el.mode).toBe('docked')
  })
})

describe('<datasquares-chat> views', () => {
  it('view="side" with views: docked, the views told to the chat; the person picks split and goes back with Esc, one frame', () => {
    const el = chat({ view: 'side', views: 'side fullscreen split', open: '' })
    expect(el.mode).toBe('docked')
    expect(el.view).toBe('side')
    expect(el.views).toEqual(['side', 'fullscreen', 'split'])
    const viewed = events(el, 'ds-view-change')
    const moded = events(el, 'ds-mode-change')
    const laid = events(el, 'ds-layout-change')
    const before = frameOf(el)!
    const sim = simulateChat(before)
    sim.ready()
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', views: ['side', 'fullscreen', 'split'], closable: true })
    sim.requestView('split')
    // 0.8: split is docked, about twice the side panel's width; the page beside it stays usable.
    expect(el.mode).toBe('docked')
    expect(el.layout).toBe('split')
    expect(el.view).toBe('split')
    expect(el.getAttribute('view')).toBe('split')
    expect(viewed).toEqual([{ view: 'split' }])
    expect(moded).toEqual([])
    expect(laid).toEqual([{ layout: 'split' }])
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', layout: 'split', views: ['side', 'fullscreen', 'split'], closable: true })
    expect(document.body.style.overflow).toBe('')
    // Full screen, then Esc: back to the view it came from (the split).
    sim.requestView('fullscreen')
    expect(document.body.style.overflow).toBe('hidden')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.view).toBe('split')
    expect(el.mode).toBe('docked')
    expect(frameOf(el)).toBe(before)
    expect(document.body.style.overflow).toBe('')
  })

  it('opened straight in full screen, it goes back to the dock when the side panel is allowed; a split is docked from the start', () => {
    const el = chat({ view: 'fullscreen', views: 'side fullscreen' })
    expect(el.mode).toBe('fullscreen')
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', views: ['side', 'fullscreen'], closable: true })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.view).toBe('side')
    expect(el.open).toBe(true)
    const split = chat({ view: 'split', views: 'side split', open: '' })
    expect(split.mode).toBe('docked')
    expect(split.layout).toBe('split')
  })

  it('a page that cancels ds-view-change keeps the view; a view not allowed is ignored', () => {
    const el = chat({ view: 'side', views: 'side,fullscreen', open: '' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestView('split')
    expect(el.view).toBe('side')
    el.addEventListener('ds-view-change', (e) => e.preventDefault())
    sim.requestView('fullscreen')
    expect(el.view).toBe('side')
    expect(el.mode).toBe('docked')
  })

  it('setView() and the view property: any of the three; the events said once', () => {
    const el = chat({ mode: 'inline' })
    const viewed = events(el, 'ds-view-change')
    el.setView('split')
    expect(el.mode).toBe('docked')
    expect(el.layout).toBe('split')
    expect(viewed).toEqual([{ view: 'split' }])
    el.setView('side')
    expect(el.mode).toBe('docked')
    expect(el.open).toBe(true)
    expect(boxOf(el).style.display).not.toBe('none')
    el.view = 'fullscreen'
    expect(el.mode).toBe('fullscreen')
    expect(el.layout).toBe('conversation')
  })

  it('layout="split" in a wide inline box tells the chat; an empty views lists none', () => {
    const el = chat({ mode: 'inline', layout: 'split', views: '', height: '720' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'inline', layout: 'split', views: [] })
    expect(el.view).toBe('split')
  })

  it('a hidden launcher is not drawn: its own display rule gives way to [hidden] (it showed in every mode before 0.6)', () => {
    const el = chat({ mode: 'inline' })
    expect(launcherOf(el).hidden).toBe(true)
    expect(el.shadowRoot!.querySelector('style')!.textContent).toContain('.launcher[hidden]{display:none}')
  })

  it('a page with no 0.6 attribute: the chat hears what it heard in 0.5', () => {
    const el = chat({ mode: 'inline' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    expect(sim.commands.filter((c) => c.type === 'ds:set-mode')).toEqual([{ type: 'ds:set-mode', version: 1, mode: 'inline' }])
    expect(el.views).toBeUndefined()
    expect(el.view).toBeNull()
  })
})

describe('<datasquares-chat> 0.6 review round', () => {
  it('view="side" without open stays folded, as mode="docked" does (the React component agrees)', () => {
    const el = chat({ view: 'side', views: 'side fullscreen split' })
    expect(el.mode).toBe('docked')
    expect(el.open).toBe(false)
    expect(launcherOf(el).hidden).toBe(false)
    expect(frameOf(el)).toBeNull()
  })

  it('the view attribute follows a direct change of mode or layout', () => {
    const el = chat({ view: 'side', open: '' })
    el.mode = 'fullscreen'
    expect(el.getAttribute('view')).toBe('fullscreen')
    el.layout = 'split'
    expect(el.getAttribute('view')).toBe('split')
    el.mode = 'inline'
    el.layout = 'conversation'
    expect(el.hasAttribute('view')).toBe(false)
  })

  it('a switch cancelled by a later listener: the listeners before it hear where the chat stayed', () => {
    const el = chat({ view: 'side', views: 'side fullscreen split', open: '' })
    const moded = events(el, 'ds-mode-change')
    el.addEventListener('ds-view-change', (e) => {
      if ((e as CustomEvent).cancelable) e.preventDefault()
    })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestView('fullscreen')
    expect(el.mode).toBe('docked')
    expect(moded).toEqual([{ mode: 'fullscreen' }, { mode: 'docked' }])
  })

  it('a chat asks only for what the page allows', () => {
    const el = chat({ mode: 'inline', views: 'split' })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestMode('docked')
    sim.requestMode('fullscreen')
    expect(el.mode).toBe('inline')
  })

  it('setMode("docked") from split shows the conversation', () => {
    const el = chat({ view: 'split' })
    el.setMode('docked')
    expect(el.mode).toBe('docked')
    expect(el.layout).toBe('conversation')
  })

  it('dock-width takes 460px as 460; the edge line is inside it', () => {
    const el = chat({ mode: 'docked', open: '', 'dock-width': '460px' })
    expect(boxOf(el).style.width).toBe('460px')
    expect(boxOf(el).style.boxSizing).toBe('border-box')
  })

  it('dock-push makes room in the page while the dock is open; ds-dock-change says where it is', () => {
    const main = document.createElement('main')
    main.id = 'page'
    document.body.append(main)
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    const docks = events(el, 'ds-dock-change')
    for (const [k, v] of Object.entries({ 'base-url': BASE, mode: 'docked', open: '', 'dock-width': '460', 'dock-top': '56', 'dock-push': '#page' })) el.setAttribute(k, v)
    document.body.append(el)
    expect(main.style.paddingRight).toBe('460px')
    expect(docks.at(-1)).toEqual({ dock: { side: 'right', width: 460, top: 56 } })
    el.setOpen(false)
    expect(main.style.paddingRight).toBe('')
    expect(docks.at(-1)).toEqual({ dock: null })
  })

  it('focus goes back to the page\'s own button when the dock closes, after full screen and back', () => {
    const own = document.createElement('button')
    document.body.append(own)
    own.focus()
    const el = chat({ mode: 'docked', launcher: 'false', views: 'side fullscreen split' })
    el.setOpen(true)
    el.setView('split')
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    frameOf(el)!.focus()
    sim.requestMode('docked')
    expect(el.mode).toBe('docked')
    sim.requestMode('minimized')
    expect(document.activeElement).toBe(own)
  })

  it('dock-top follows a bar added after the chat', async () => {
    const el = chat({ mode: 'docked', open: '', 'dock-top': '#late-bar' })
    expect(boxOf(el).style.top).toBe('0px')
    const bar = document.createElement('header')
    bar.id = 'late-bar'
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ bottom: 64 } as DOMRect)
    document.body.prepend(bar)
    await vi.waitFor(() => expect(boxOf(el).style.top).toBe('64px'))
  })
})

describe('<datasquares-chat> 0.6 second review round', () => {
  it('a view moved from full screen to side keeps the chat showing; a folded panel moved to side stays folded', () => {
    const el = chat({ view: 'fullscreen', views: 'side fullscreen split' })
    el.setAttribute('view', 'side')
    expect(el.mode).toBe('docked')
    expect(el.open).toBe(true)
    document.body.replaceChildren()
    const folded = chat({ mode: 'panel' })
    folded.setAttribute('view', 'side')
    expect(folded.mode).toBe('docked')
    expect(folded.open).toBe(false)
    // A direct change of mode follows the same rule.
    const shown = chat({ mode: 'fullscreen' })
    shown.mode = 'docked'
    expect(shown.open).toBe(true)
  })

  it('a cancelled switch: every listener that heard it, the canceller\'s own event included, hears where it stayed', () => {
    const el = chat({ view: 'side', views: 'side fullscreen split', open: '' })
    const viewed: unknown[] = []
    el.addEventListener('ds-view-change', (e) => viewed.push((e as CustomEvent).detail))
    el.addEventListener('ds-view-change', (e) => {
      if ((e as CustomEvent).cancelable) e.preventDefault()
    })
    const sim = simulateChat(frameOf(el)!)
    sim.ready()
    sim.requestView('fullscreen')
    expect(viewed).toEqual([{ view: 'fullscreen' }, { view: 'side' }])
  })

  it('ds-dock-change says null when the element leaves with its dock showing', () => {
    const el = chat({ mode: 'docked', open: '' })
    const docks = events(el, 'ds-dock-change')
    el.remove()
    expect(docks.at(-1)).toEqual({ dock: null })
  })

  it('the bar is watched only while the dock shows', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe')
    const el = chat({ mode: 'docked', 'dock-top': '#bar' })
    expect(observe).not.toHaveBeenCalled()
    el.setOpen(true)
    expect(observe).toHaveBeenCalled()
  })

  it('the launcher\'s label and focus ring are white or black on its colour, whichever reads better', () => {
    const light = chat({ 'primary-color': 'ffd400' })
    expect(launcherOf(light).style.color).toBe('rgb(0, 0, 0)')
    const dark = chat({ 'primary-color': '1f5f99' })
    expect(launcherOf(dark).style.color).toBe('rgb(255, 255, 255)')
    expect(dark.shadowRoot!.querySelector('style')!.textContent).toContain('outline:2px solid currentColor')
  })
})

/** A stand-in 2D canvas: the colours a browser paints, as sRGB bytes; a value that is not one leaves fillStyle as it was. */
const PAINTED: Record<string, [number, number, number]> = {
  'oklch(0.95 0.12 100)': [250, 240, 160],
  'color-mix(in srgb, yellow 80%, white)': [255, 255, 102],
  'lab(20 30 -40)': [60, 30, 100],
  'color(display-p3 1 1 0.4)': [255, 255, 110],
  '#000000': [0, 0, 0],
  '#ffffff': [255, 255, 255],
}
function fakeCanvas() {
  let style = '#000000'
  let painted: [number, number, number] = [255, 255, 255]
  const ctx = {
    get fillStyle() {
      return style
    },
    set fillStyle(v: string) {
      if (v in PAINTED) style = v
    },
    fillRect() {
      painted = PAINTED[style]!
    },
    getImageData() {
      return { data: new Uint8ClampedArray([...painted, 255]) }
    },
  }
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never)
}

describe('<datasquares-chat> 0.6 third review round', () => {
  it('reads any CSS colour for the launcher\u2019s label: oklch, lab, color() and color-mix', () => {
    fakeCanvas()
    expect(launcherOf(chat({ 'primary-color': 'oklch(0.95 0.12 100)' })).style.color).toBe('rgb(0, 0, 0)')
    expect(launcherOf(chat({ 'primary-color': 'color-mix(in srgb, yellow 80%, white)' })).style.color).toBe('rgb(0, 0, 0)')
    expect(launcherOf(chat({ 'primary-color': 'color(display-p3 1 1 0.4)' })).style.color).toBe('rgb(0, 0, 0)')
    expect(launcherOf(chat({ 'primary-color': 'lab(20 30 -40)' })).style.color).toBe('rgb(255, 255, 255)')
  })

  it('a chat moved out of full screen by removing the mode, or by a value it does not know, keeps showing', () => {
    const a = chat({ mode: 'fullscreen' })
    a.removeAttribute('mode')
    expect(a.mode).toBe('panel')
    expect(a.open).toBe(true)
    const b = chat({ mode: 'inline' })
    b.setAttribute('mode', 'sideways')
    expect(b.open).toBe(true)
    // A folded panel given a value it does not know stays folded (still a panel).
    const c = chat({ mode: 'panel' })
    c.setAttribute('mode', 'sideways')
    expect(c.open).toBe(false)
  })
})

describe('<datasquares-chat>: 0.8 split is docked, about twice the side panel', () => {
  const setWidth = (w: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w })
    window.dispatchEvent(new Event('resize'))
  }
  afterEach(() => setWidth(1024))

  it('twice dock-width on the same edge under dock-top; split-width is the page\'s own, clamped; it follows the window', () => {
    setWidth(1440)
    const el = chat({ view: 'side', views: 'side split fullscreen', open: '', 'dock-width': '460', 'dock-top': '56', 'dock-side': 'left' })
    expect(boxOf(el).style.width).toBe('460px')
    el.setView('split')
    expect(el.mode).toBe('docked')
    expect(boxOf(el).style.width).toBe('920px')
    expect(boxOf(el).style.left).toBe('0px')
    expect(document.documentElement.style.getPropertyValue('--ds-chat-dock-width')).toBe('920px')
    expect(boxOf(el).style.top).toBe('56px')
    setWidth(1100)
    expect(boxOf(el).style.width).toBe('780px')
    setWidth(1440)
    el.setAttribute('split-width', '1000')
    expect(boxOf(el).style.width).toBe('1000px')
    el.setAttribute('split-width', '1400')
    expect(boxOf(el).style.width).toBe('1080px')
    el.setView('fullscreen')
    expect(boxOf(el).style.inset).toBe('0')
  })
})

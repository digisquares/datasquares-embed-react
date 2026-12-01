/**
 * @vitest-environment jsdom
 *
 * 0.6, <DataSquaresChat>'s views: a docked chat (its edge, width, top under your bar, Close, your own launcher, focus
 * back to your launcher), the split layout, the three named views (`view`, `defaultView`, `views`, `onViewChange`,
 * `setView()`), the person's switch in the chat, full screen's way back to the view it came from, the one frame
 * throughout, and what a chat of 0.5 hears (never more than before unless the host uses a 0.6 feature).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { StrictMode, createRef, useRef } from 'react'
import { render, cleanup, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { DataSquaresChat, type DataSquaresChatHandle } from '../src/DataSquaresChat.js'
import { useDataSquaresChat, type UseDataSquaresChat } from '../src/use-chat.js'
import { CHAT_VIEWS, chatViewOf, chatViewsOf, isEmbedOutMessage, type ChatView } from '../src/protocol.js'
import { SPLIT_FACTOR, dockTopOf, inkOn, layoutForMode, pxOf, requestedPlace, setModeCommand, splitKeeps, splitWidthOf } from '../src/chat-views.js'
import { simulateChat } from '../src/testing.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const frame = () => document.querySelector('iframe')!
const box = () => frame().closest<HTMLElement>('[data-ds-chat-mode]')!
const launcher = () => screen.queryByRole('button', { name: 'Ask AI' })
const ALL: ChatView[] = ['side', 'fullscreen', 'split']

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.body.style.overflow = ''
  document.body.replaceChildren()
})

describe('the views, as data', () => {
  it('each view is a place and a layout; a place and a layout make a view', () => {
    expect(CHAT_VIEWS).toEqual({
      side: { mode: 'docked', layout: 'conversation' },
      fullscreen: { mode: 'fullscreen', layout: 'conversation' },
      split: { mode: 'docked', layout: 'split' },
    })
    expect(chatViewOf('docked', 'conversation')).toBe('side')
    expect(chatViewOf('fullscreen', 'conversation')).toBe('fullscreen')
    expect(chatViewOf('fullscreen', 'split')).toBe('split')
    expect(chatViewOf('docked', 'split')).toBe('split')
    expect(chatViewOf('inline', 'split')).toBe('split')
    expect(chatViewOf('inline', 'conversation')).toBeNull()
    expect(chatViewOf('panel', 'conversation')).toBeNull()
  })

  it('a list of views keeps the known ones, each once, in order', () => {
    expect(chatViewsOf(['split', 'nope', 'side', 'split', 3, 'fullscreen'])).toEqual(['split', 'side', 'fullscreen'])
    expect(chatViewsOf('side')).toEqual([])
  })

  it('tells a chat of 0.5 what it always heard: a dock is a panel; every new field only when it says something', () => {
    const back = { mode: 'panel' as const, layout: 'conversation' as const }
    expect(setModeCommand('panel', 'conversation', back, undefined)).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel' })
    expect(setModeCommand('fullscreen', 'conversation', { mode: 'inline', layout: 'conversation' }, undefined)).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'inline' })
    expect(setModeCommand('docked', 'conversation', back, ALL)).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', views: ALL })
    expect(setModeCommand('fullscreen', 'split', { mode: 'docked', layout: 'conversation' }, ['side', 'split'])).toEqual({
      type: 'ds:set-mode',
      version: 1,
      mode: 'fullscreen',
      exitTo: 'panel',
      exitPlace: 'docked',
      layout: 'split',
      views: ['side', 'split'],
    })
    expect(setModeCommand('inline', 'split', back, [])).toEqual({ type: 'ds:set-mode', version: 1, mode: 'inline', layout: 'split', views: [] })
  })

  it('a chat may ask only for full screen\'s way back: the place and layout it came from; nothing outside full screen', () => {
    const before = { mode: 'docked' as const, layout: 'conversation' as const }
    expect(requestedPlace('docked', 'fullscreen', before)).toBe(before)
    expect(requestedPlace('panel', 'fullscreen', before)).toBe(before)
    expect(requestedPlace('inline', 'fullscreen', before)).toBe(before)
    expect(requestedPlace('docked', 'panel', before)).toBeNull()
    expect(requestedPlace('docked', 'inline', before)).toBeNull()
  })

  it('setMode keeps the layout inline and in full screen; a panel or a dock shows the conversation', () => {
    expect(layoutForMode('docked', 'split')).toBe('conversation')
    expect(layoutForMode('panel', 'split')).toBe('conversation')
    expect(layoutForMode('inline', 'split')).toBe('split')
    expect(layoutForMode('fullscreen', 'split')).toBe('split')
  })

  it('a dock width from an attribute: 460 or 460px', () => {
    expect(pxOf('460')).toBe(460)
    expect(pxOf('460px')).toBe(460)
    expect(pxOf('wide')).toBeNaN()
  })

  it('a dock top from an attribute: px, or the element a selector finds', () => {
    const bar = document.createElement('header')
    bar.id = 'bar'
    document.body.append(bar)
    expect(dockTopOf('56', document)).toBe(56)
    expect(dockTopOf('64px', document)).toBe(64)
    // A selector is looked up each time (a bar added later is found).
    const find = dockTopOf('#bar', document) as () => Element | null
    expect(find()).toBe(bar)
    expect((dockTopOf('#missing', document) as () => Element | null)()).toBeNull()
    expect((dockTopOf('[[', document) as () => Element | null)()).toBeNull()
    expect(dockTopOf(null, document)).toBeNull()
  })

  it('the guard passes a view request of the three views only, and a docked mode request', () => {
    expect(isEmbedOutMessage({ type: 'ds:view-request', version: 1, view: 'split' })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:view-request', version: 1, view: 'docked' })).toBe(false)
    expect(isEmbedOutMessage({ type: 'ds:view-request', version: 1 })).toBe(false)
    expect(isEmbedOutMessage({ type: 'ds:mode-request', version: 1, mode: 'docked' })).toBe(true)
  })
})

describe('a docked chat', () => {
  it('sits on the right edge at full height, 420 px wide by default, beside your page (not modal)', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen />)
    const b = box()
    expect(b.getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(b.style.position).toBe('fixed')
    expect(b.style.right).toBe('0px')
    expect(b.style.top).toBe('0px')
    expect(b.style.bottom).toBe('0px')
    expect(b.style.width).toBe('420px')
    expect(b.style.pointerEvents).toBe('auto')
    expect(b.getAttribute('role')).toBe('complementary')
    expect(b.getAttribute('aria-modal')).toBeNull()
    expect(b.getAttribute('aria-label')).toBe('DataSquares AI chat')
    expect(document.body.style.overflow).toBe('')
  })

  it('takes its edge, its width and a top bar\'s height', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockSide="left" dockWidth={460} dockTop={56} />)
    const b = box()
    expect(b.style.left).toBe('0px')
    expect(b.style.right).toBe('')
    expect(b.style.width).toBe('460px')
    expect(b.style.top).toBe('56px')
  })

  it('sits under the element you name (a selector, the element, or a ref), following its bottom edge', () => {
    const bar = document.createElement('header')
    bar.id = 'topbar'
    document.body.append(bar)
    let bottom = 64
    vi.spyOn(bar, 'getBoundingClientRect').mockImplementation(() => ({ bottom }) as DOMRect)
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockTop="#topbar" />)
    expect(box().style.top).toBe('64px')
    bottom = 0
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockTop={bar} />)
    expect(box().style.top).toBe('0px')
    function WithRef() {
      const ref = useRef<HTMLElement | null>(bar)
      return <DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockTop={ref} />
    }
    cleanup()
    document.body.append(bar)
    bottom = 72
    render(<WithRef />)
    expect(box().style.top).toBe('72px')
  })

  it('the chat\'s Close folds it (onOpenChange false) and our launcher shows; the frame and its conversation stay', () => {
    const onOpenChange = vi.fn()
    const onModeChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen onOpenChange={onOpenChange} onModeChange={onModeChange} />)
    const before = frame()
    const chat = simulateChat(before)
    chat.ready()
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', closable: true })
    chat.requestMode('minimized')
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(onModeChange).not.toHaveBeenCalled()
    expect(box().style.display).toBe('none')
    expect(launcher()).toBeTruthy()
    expect(document.activeElement).toBe(launcher())
    fireEvent.click(launcher()!)
    expect(frame()).toBe(before)
    expect(box().style.display).not.toBe('none')
  })

  it('launcher={false}: none of ours shows; your own button opens it, and focus goes back to it when it closes', () => {
    function Host() {
      const chat = useDataSquaresChat({ defaultMode: 'docked' })
      return (
        <>
          <button type="button" onClick={() => chat.setOpen(!chat.open)}>
            Analyst
          </button>
          <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} launcher={false} />
        </>
      )
    }
    render(<Host />)
    expect(launcher()).toBeNull()
    expect(document.querySelector('iframe')).toBeNull()
    const own = screen.getByRole('button', { name: 'Analyst' })
    own.focus()
    fireEvent.click(own)
    expect(document.activeElement).toBe(frame())
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestMode('minimized')
    expect(launcher()).toBeNull()
    expect(document.activeElement).toBe(own)
  })

  it('ask() opens a folded dock', () => {
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="docked" />)
    expect(document.querySelector('iframe')).toBeNull()
    act(() => ref.current!.ask('Overdue invoices?'))
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.commands).toContainEqual({ type: 'ds:ask', version: 1, question: 'Overdue invoices?' })
  })

  it('a chat of 0.5 (told it is a panel) asks to minimize: the dock closes; its Full screen and Exit come back to the dock', () => {
    const onViewChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="docked" defaultOpen onViewChange={onViewChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestMode('fullscreen')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('fullscreen')
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', closable: true })
    expect(onViewChange).toHaveBeenLastCalledWith('fullscreen')
    chat.requestMode('panel')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(onViewChange).toHaveBeenLastCalledWith('side')
  })
})

describe('the named views', () => {
  it('defaultView opens in that view; views go to the chat, which lists them', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="side" defaultOpen views={ALL} />)
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('conversation')
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', views: ALL, closable: true })
  })

  it('the person picks a view in the chat: the same frame, onViewChange, onModeChange, onLayoutChange; Esc goes back', () => {
    const onViewChange = vi.fn()
    const onModeChange = vi.fn()
    const onLayoutChange = vi.fn()
    render(
      <DataSquaresChat
        baseUrl={BASE}
        getToken={getToken}
        defaultView="side"
        defaultOpen
        views={ALL}
        onViewChange={onViewChange}
        onModeChange={onModeChange}
        onLayoutChange={onLayoutChange}
      />,
    )
    const before = frame()
    const chat = simulateChat(before)
    chat.ready()
    chat.requestView('split')
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    // 0.8: split is a docked panel (the page beside it stays usable): no new place, no modal, the page scrolls.
    expect(onModeChange).not.toHaveBeenCalled()
    expect(onLayoutChange).toHaveBeenLastCalledWith('split')
    expect(frame()).toBe(before)
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
    expect(box().getAttribute('aria-modal')).not.toBe('true')
    expect(document.body.style.overflow).toBe('')
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', layout: 'split', views: ALL, closable: true })
    chat.requestView('fullscreen')
    expect(onViewChange).toHaveBeenLastCalledWith('fullscreen')
    expect(onModeChange).toHaveBeenLastCalledWith('fullscreen')
    expect(onLayoutChange).toHaveBeenLastCalledWith('conversation')
    expect(document.body.style.overflow).toBe('hidden')
    // Full screen goes back to the view it came from: the docked split.
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(frame()).toBe(before)
    expect(document.body.style.overflow).toBe('')
  })

  it('opened straight in full screen, it goes back to the dock when the person may pick the side panel; a split opened straight folds as the side panel does', () => {
    const onViewChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="fullscreen" views={ALL} onViewChange={onViewChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', views: ALL, closable: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onViewChange).toHaveBeenLastCalledWith('side')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    cleanup()
    // 0.8: split is docked: opened straight, it is the dock's, and Esc leaves it as it leaves the side panel (with our launcher, open).
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="split" defaultOpen views={ALL} />)
    const split = simulateChat(frame())
    split.ready()
    expect(split.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', layout: 'split', views: ALL, closable: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
    cleanup()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="fullscreen" views={['fullscreen', 'split']} />)
    const other = simulateChat(frame())
    other.ready()
    expect(other.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', views: ['fullscreen', 'split'], closable: true })
  })

  it('a view the host does not allow is ignored, as is any view when the host lists none', () => {
    const onViewChange = vi.fn()
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="side" defaultOpen views={['side', 'fullscreen']} onViewChange={onViewChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('split')
    expect(onViewChange).not.toHaveBeenCalled()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="side" defaultOpen onViewChange={onViewChange} />)
    chat.requestView('fullscreen')
    expect(onViewChange).not.toHaveBeenCalled()
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
  })

  it('setView() shows any of the three, whether or not the person may pick it', () => {
    const ref = createRef<DataSquaresChatHandle>()
    const onViewChange = vi.fn()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" views={[]} onViewChange={onViewChange} />)
    act(() => ref.current!.setView('split'))
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
    expect(box().style.display).not.toBe('none')
    act(() => ref.current!.setView('side'))
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().style.display).not.toBe('none')
    act(() => ref.current!.setView('nope' as ChatView))
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
  })

  it('a controlled view wins over mode and layout; the person\'s pick is heard, and shown once the host passes it back', () => {
    const onViewChange = vi.fn()
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="side" defaultOpen views={ALL} onViewChange={onViewChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('split')
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="split" defaultOpen views={ALL} onViewChange={onViewChange} />)
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
  })

  it('a wide inline box may be split: the chat hears the layout, and the view is split', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="inline" layout="split" height={720} />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'inline', layout: 'split' })
    expect(box().style.height).toBe('720px')
  })

  it('a host that uses no 0.6 feature sends what 0.5 sent', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.commands.filter((c) => c.type === 'ds:set-mode')).toEqual([{ type: 'ds:set-mode', version: 1, mode: 'inline' }])
  })

  it('the hook holds the view: defaultView, setView, and the person\'s switch', () => {
    let hook: UseDataSquaresChat | null = null
    const onViewChange = vi.fn()
    function Host() {
      const chat = useDataSquaresChat({ defaultView: 'side', defaultOpen: true, onViewChange })
      hook = chat
      return <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} views={ALL} />
    }
    render(<Host />)
    expect(hook!.view).toBe('side')
    expect(hook!.mode).toBe('docked')
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestView('split')
    expect(hook!.view).toBe('split')
    expect(hook!.layout).toBe('split')
    expect(onViewChange).toHaveBeenLastCalledWith('split')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
    act(() => hook!.setView('fullscreen'))
    expect(hook!.view).toBe('fullscreen')
    expect(hook!.layout).toBe('conversation')
    // Full screen goes back to the view it came from (0.8: the docked split).
    chat.requestMode('panel')
    expect(hook!.view).toBe('split')
  })
})

describe('0.6 review round', () => {
  it('a hook or a controlled view that starts in full screen goes back to the dock when the side panel is allowed', () => {
    let hook: UseDataSquaresChat | null = null
    function Host() {
      const chat = useDataSquaresChat({ defaultView: 'fullscreen' })
      hook = chat
      return <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} views={ALL} />
    }
    render(<Host />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ mode: 'fullscreen', exitPlace: 'docked' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(hook!.view).toBe('side')
    cleanup()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="fullscreen" views={ALL} />)
    const other = simulateChat(frame())
    other.ready()
    expect(other.mode).toMatchObject({ mode: 'fullscreen', exitPlace: 'docked' })
  })

  it('a named defaultMode is the way back from a start in full screen', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="fullscreen" defaultMode="inline" views={ALL} />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ mode: 'fullscreen', exitTo: 'inline' })
  })

  it('a view of side opens nothing by itself, as mode="docked" does not (the element agrees)', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="side" views={ALL} />)
    expect(launcher()).toBeTruthy()
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('dockTop follows a bar added after the chat, and a bar that moves without resizing', async () => {
    let bottom = 64
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockTop="#late-bar" />)
    expect(box().style.top).toBe('0px')
    const bar = document.createElement('header')
    bar.id = 'late-bar'
    vi.spyOn(bar, 'getBoundingClientRect').mockImplementation(() => ({ bottom }) as DOMRect)
    document.body.prepend(bar)
    await waitFor(() => expect(box().style.top).toBe('64px'))
    bottom = 96
    await waitFor(() => expect(box().style.top).toBe('96px'), { timeout: 2000 })
  })

  it('dockPush makes room in your page while the dock is open, and gives it back; onDockChange says where it is', () => {
    const main = document.createElement('main')
    main.id = 'page'
    main.style.paddingRight = '8px'
    document.body.append(main)
    const onDockChange = vi.fn()
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open dockWidth={460} dockTop={56} dockPush="#page" onDockChange={onDockChange} />)
    expect(main.style.paddingRight).toBe('460px')
    expect(onDockChange).toHaveBeenLastCalledWith({ side: 'right', width: 460, top: 56 })
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open={false} dockWidth={460} dockTop={56} dockPush="#page" onDockChange={onDockChange} />)
    expect(main.style.paddingRight).toBe('8px')
    expect(onDockChange).toHaveBeenLastCalledWith(null)
  })

  it('the dock is as wide as asked, its edge line inside', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen dockWidth={460} />)
    expect(box().style.width).toBe('460px')
    expect(box().style.boxSizing).toBe('border-box')
  })

  it('focus goes back to your own button when the dock closes, after full screen and back', () => {
    function Host() {
      const c = useDataSquaresChat({ defaultMode: 'docked' })
      return (
        <>
          <button type="button" onClick={() => { c.setOpen(true); c.setView('split') }}>
            Analyst
          </button>
          <DataSquaresChat {...c.bind} baseUrl={BASE} getToken={getToken} launcher={false} views={ALL} />
        </>
      )
    }
    render(<Host />)
    const own = screen.getByRole('button', { name: 'Analyst' })
    own.focus()
    fireEvent.click(own)
    const chat = simulateChat(frame())
    chat.ready()
    frame().focus()
    chat.requestMode('docked')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    chat.requestMode('minimized')
    expect(document.activeElement).toBe(own)
  })

  it('a chat asks only for what the host allows: no dock outside full screen\'s way back, no full screen without it', () => {
    const onModeChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="inline" views={['split']} onModeChange={onModeChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    chat.requestMode('docked')
    chat.requestMode('fullscreen')
    expect(onModeChange).not.toHaveBeenCalled()
  })

  it('setMode(docked) from split shows the conversation in the dock', () => {
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultView="split" defaultOpen />)
    act(() => ref.current!.setMode('docked'))
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().getAttribute('data-ds-chat-layout')).toBe('conversation')
  })

  it('development warnings carry the component\'s name; launcher={false} with nothing to open it is said', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" launcher={false} />)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[DataSquaresChat\] launcher=\{false\}/))
  })
})

describe('0.6 second review round', () => {
  it('a controlled view moved from full screen to side keeps the chat showing; a folded panel moved to side stays folded', () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="fullscreen" views={ALL} onOpenChange={onOpenChange} />)
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="side" views={ALL} onOpenChange={onOpenChange} />)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    expect(box().style.display).not.toBe('none')
    cleanup()
    const folded = vi.fn()
    const again = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="panel" onOpenChange={folded} />)
    again.rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="side" onOpenChange={folded} />)
    expect(folded).not.toHaveBeenCalled()
    expect(launcher()).toBeTruthy()
  })

  it('the hook\'s named defaultMode is the way back from a start in full screen', () => {
    function Host() {
      const chat = useDataSquaresChat({ defaultView: 'fullscreen', defaultMode: 'inline' })
      return <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} views={ALL} />
    }
    render(<Host />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toMatchObject({ mode: 'fullscreen', exitTo: 'inline' })
  })

  it('onDockChange: nothing at mount for a chat that is not docked; null when a chat leaves with its dock showing', () => {
    const onDockChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="inline" onDockChange={onDockChange} />)
    expect(onDockChange).not.toHaveBeenCalled()
    cleanup()
    const { unmount } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen onDockChange={onDockChange} />)
    expect(onDockChange).toHaveBeenLastCalledWith({ side: 'right', width: 420, top: 0 })
    unmount()
    expect(onDockChange).toHaveBeenLastCalledWith(null)
  })

  it('dockPush: looked up again (a target added later), the page\'s own padding change kept, two docks on one element', async () => {
    const onDock = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open dockWidth={400} dockPush="#later" />)
    const later = document.createElement('main')
    later.id = 'later'
    document.body.append(later)
    await waitFor(() => expect(later.style.paddingRight).toBe('400px'))
    // The page sets its own padding while the dock holds it: that stays when the dock closes.
    later.style.paddingRight = '12px'
    onDock.rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open={false} dockWidth={400} dockPush="#later" />)
    expect(later.style.paddingRight).toBe('12px')
    cleanup()
    const page = document.createElement('main')
    page.id = 'shared'
    page.style.paddingRight = '8px'
    document.body.append(page)
    function Two({ a, b }: { a: boolean; b: boolean }) {
      return (
        <>
          <DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open={a} dockWidth={300} dockPush="#shared" />
          <DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open={b} dockWidth={460} dockPush="#shared" />
        </>
      )
    }
    const two = render(<Two a b />)
    expect(page.style.paddingRight).toBe('460px')
    two.rerender(<Two a b={false} />)
    expect(page.style.paddingRight).toBe('300px')
    two.rerender(<Two a={false} b={false} />)
    expect(page.style.paddingRight).toBe('8px')
  })

  it('the bar is watched only while the dock shows', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe')
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open={false} dockTop="#bar" />)
    expect(observe).not.toHaveBeenCalled()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" open dockTop="#bar" />)
    expect(observe).toHaveBeenCalled()
  })

  it('focus leaves the folded chat when the page\'s element it came from is gone', () => {
    const own = document.createElement('button')
    document.body.append(own)
    own.focus()
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} mode="docked" launcher={false} />)
    act(() => ref.current!.setOpen(true))
    const chat = simulateChat(frame())
    chat.ready()
    frame().focus()
    own.remove()
    chat.requestMode('minimized')
    expect(document.activeElement).toBe(document.body)
  })

  it('the launcher\'s label is white or black on its colour, whichever reads better', async () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} primaryColor="ffd400" />)
    await waitFor(() => expect(launcher()!.style.color).toBe('rgb(0, 0, 0)'))
    cleanup()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} primaryColor="1f5f99" />)
    await waitFor(() => expect(launcher()!.style.color).toBe('rgb(255, 255, 255)'))
    expect(inkOn('#111827')).toBe('#ffffff')
    expect(inkOn('#ffffff')).toBe('#000000')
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

describe('0.6 third review round', () => {
  it('reads any CSS colour as painted bytes: oklch, lab, color() and color-mix get the ink that reads', async () => {
    fakeCanvas()
    expect(inkOn('oklch(0.95 0.12 100)')).toBe('#000000')
    expect(inkOn('color-mix(in srgb, yellow 80%, white)')).toBe('#000000')
    expect(inkOn('color(display-p3 1 1 0.4)')).toBe('#000000')
    expect(inkOn('lab(20 30 -40)')).toBe('#ffffff')
    expect(inkOn('not a colour')).toBe('#ffffff')
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} primaryColor="oklch(0.95 0.12 100)" />)
    await waitFor(() => expect(launcher()!.style.color).toBe('rgb(0, 0, 0)'))
  })

  it('StrictMode: a docked chat open at mount is told its dock last, not null', () => {
    const onDockChange = vi.fn()
    render(
      <StrictMode>
        <DataSquaresChat baseUrl={BASE} getToken={getToken} mode="docked" defaultOpen onDockChange={onDockChange} />
      </StrictMode>,
    )
    expect(onDockChange).toHaveBeenLastCalledWith({ side: 'right', width: 420, top: 0 })
  })

  it('a chat moved from full screen to a dock opens in the same update: no folded frame, no launcher drawn on the way', () => {
    const seen = new MutationObserver(() => {})
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="fullscreen" views={ALL} />)
    seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] })
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="side" views={ALL} />)
    const records = seen.takeRecords()
    seen.disconnect()
    const launcherAdded = records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && n.hasAttribute('data-ds-chat-launcher')))
    const hidden = records.some((r) => r.type === 'attributes' && (r.target as HTMLElement).hasAttribute('data-ds-chat-mode') && (r.target as HTMLElement).style.display === 'none')
    expect(launcherAdded).toBe(false)
    expect(hidden).toBe(false)
  })
})

describe('0.8: split is a docked panel about twice the side panel\'s width', () => {
  const setWidth = (w: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w })
    window.dispatchEvent(new Event('resize'))
  }
  afterEach(() => setWidth(1024))

  it('the width: twice the side panel, or the host\'s own; a quarter of the window (at least 320 px) stays the page\'s', () => {
    expect(SPLIT_FACTOR).toBe(2)
    expect(splitKeeps(1440)).toBe(360)
    expect(splitKeeps(1100)).toBe(320)
    expect(splitWidthOf(undefined, 460, 1440)).toBe(920)
    expect(splitWidthOf(undefined, 420, 1440)).toBe(840)
    expect(splitWidthOf(undefined, 460, 1100)).toBe(780)
    expect(splitWidthOf(1000, 460, 1440)).toBe(1000)
    expect(splitWidthOf(1400, 460, 1440)).toBe(1080)
    // Never narrower than the side panel: a narrow window gets the side panel's width (the chat shows the conversation).
    expect(splitWidthOf(undefined, 460, 700)).toBe(460)
    expect(splitWidthOf(-5, 420, 1440)).toBe(840)
  })

  it('SDK-2: a split that cannot show both panes (the frame under 760 px) docks at the side panel\'s width, never wider', () => {
    // 800 and 1024 px windows: a quarter kept leaves less than 761 px, so the dock is the side panel's.
    expect(splitWidthOf(undefined, 460, 800)).toBe(460)
    expect(splitWidthOf(undefined, 460, 1024)).toBe(460)
    expect(splitWidthOf(undefined, 460, 1080)).toBe(460)
    // From 1081 px both panes fit: 761 px (a 760 px frame and the dock's edge).
    expect(splitWidthOf(undefined, 460, 1081)).toBe(761)
    // A split asked narrower than both panes need is as wide as they need, where the window has room.
    expect(splitWidthOf(600, 460, 1536)).toBe(761)
    expect(splitWidthOf(undefined, 360, 1536)).toBe(761)
  })

  it('docked on the side panel\'s edge, under its top, full height; the page made room for and told; resizing keeps the clamp', () => {
    setWidth(1440)
    const onDockChange = vi.fn()
    const main = document.createElement('main')
    main.id = 'page'
    document.body.append(main)
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultView="side" defaultOpen views={ALL} dockWidth={460} dockTop={56} dockSide="left" dockPush="#page" onDockChange={onDockChange} />)
    expect(box().style.width).toBe('460px')
    act(() => ref.current!.setView('split'))
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(box().style.width).toBe('920px')
    expect(box().style.left).toBe('0px')
    expect(box().style.top).toBe('56px')
    expect(box().style.bottom).toBe('0px')
    expect(main.style.paddingLeft).toBe('920px')
    expect(onDockChange).toHaveBeenLastCalledWith({ side: 'left', width: 920, top: 56 })
    // The dock's width as CSS variables on the page's root, for a layout of the page's own.
    expect(document.documentElement.style.getPropertyValue('--ds-chat-dock-width')).toBe('920px')
    expect(document.documentElement.style.getPropertyValue('--ds-chat-dock-side')).toBe('left')
    act(() => setWidth(1100))
    expect(box().style.width).toBe('780px')
    // Full screen is the whole window, as before.
    act(() => ref.current!.setView('fullscreen'))
    expect(box().style.inset).toBe('0')
    expect(document.documentElement.style.getPropertyValue('--ds-chat-dock-width')).toBe('')
    main.remove()
  })

  it('splitWidth sets the host\'s own width, clamped the same way', () => {
    setWidth(1440)
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="split" defaultOpen views={ALL} splitWidth={1000} />)
    expect(box().style.width).toBe('1000px')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} view="split" defaultOpen views={ALL} splitWidth={1400} />)
    expect(box().style.width).toBe('1080px')
  })
})

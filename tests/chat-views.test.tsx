/**
 * @vitest-environment jsdom
 *
 * 0.6, <DataSquaresChat>'s views: a docked chat (its edge, width, top under your bar, Close, your own launcher, focus
 * back to your launcher), the split layout, the three named views (`view`, `defaultView`, `views`, `onViewChange`,
 * `setView()`), the person's switch in the chat, full screen's way back to the view it came from, the one frame
 * throughout, and what a chat of 0.5 hears (never more than before unless the host uses a 0.6 feature).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRef, useRef } from 'react'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import { DataSquaresChat, type DataSquaresChatHandle } from '../src/DataSquaresChat.js'
import { useDataSquaresChat, type UseDataSquaresChat } from '../src/use-chat.js'
import { CHAT_VIEWS, chatViewOf, chatViewsOf, isEmbedOutMessage, type ChatView } from '../src/protocol.js'
import { dockTopOf, requestedPlace, setModeCommand } from '../src/chat-views.js'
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
      split: { mode: 'fullscreen', layout: 'split' },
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

  it('full screen goes back to the place and layout it came from; a 0.5 chat asking for a panel means the dock', () => {
    const before = { mode: 'docked' as const, layout: 'conversation' as const }
    expect(requestedPlace('docked', 'fullscreen', before)).toBe(before)
    expect(requestedPlace('panel', 'fullscreen', before)).toBe(before)
    expect(requestedPlace('inline', 'fullscreen', before)).toEqual({ mode: 'inline', layout: 'conversation' })
  })

  it('a dock top from an attribute: px, or the element a selector finds', () => {
    const bar = document.createElement('header')
    bar.id = 'bar'
    document.body.append(bar)
    expect(dockTopOf('56', document)).toBe(56)
    expect(dockTopOf('64px', document)).toBe(64)
    expect(dockTopOf('#bar', document)).toBe(bar)
    expect(dockTopOf('#missing', document)).toBeNull()
    expect(dockTopOf('[[', document)).toBeNull()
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
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked' })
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
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked' })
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
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', place: 'docked', views: ALL })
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
    expect(onModeChange).toHaveBeenLastCalledWith('fullscreen')
    expect(onLayoutChange).toHaveBeenLastCalledWith('split')
    expect(frame()).toBe(before)
    expect(box().getAttribute('data-ds-chat-layout')).toBe('split')
    expect(box().getAttribute('aria-modal')).toBe('true')
    expect(document.body.style.overflow).toBe('hidden')
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', layout: 'split', views: ALL })
    chat.requestView('fullscreen')
    expect(onViewChange).toHaveBeenLastCalledWith('fullscreen')
    expect(onLayoutChange).toHaveBeenLastCalledWith('conversation')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onViewChange).toHaveBeenLastCalledWith('side')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    expect(frame()).toBe(before)
    expect(document.body.style.overflow).toBe('')
  })

  it('opened straight in split or full screen, it goes back to the dock when the person may pick the side panel', () => {
    const onViewChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="split" views={ALL} onViewChange={onViewChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', exitPlace: 'docked', layout: 'split', views: ALL })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onViewChange).toHaveBeenLastCalledWith('side')
    expect(box().getAttribute('data-ds-chat-mode')).toBe('docked')
    cleanup()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultView="fullscreen" views={['fullscreen', 'split']} />)
    const other = simulateChat(frame())
    other.ready()
    expect(other.mode).toEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', views: ['fullscreen', 'split'] })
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
    expect(box().getAttribute('data-ds-chat-mode')).toBe('fullscreen')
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
    expect(box().getAttribute('data-ds-chat-mode')).toBe('fullscreen')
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
    chat.requestMode('panel')
    expect(hook!.view).toBe('side')
  })
})

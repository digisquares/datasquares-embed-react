/**
 * @vitest-environment jsdom
 *
 * 0.8: a server render of a chat open in the docked split assumes a 1280 px window; hydrating it reads the same
 * value first (so the HTML matches and React keeps it), then the window's own width.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { DataSquaresChat } from '../src/DataSquaresChat.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w })

afterEach(() => {
  setWidth(1024)
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('server render and hydration of a docked split', () => {
  it('the server assumes 1280 px; hydration matches it, then takes the window\'s width', async () => {
    setWidth(1024)
    const chat = <DataSquaresChat baseUrl={BASE} getToken={getToken} launcher={false} open onOpenChange={() => {}} view="split" dockWidth={460} />
    const html = renderToString(chat)
    // 2 × 460 = 920, within 1280 less a quarter kept for the page.
    expect(html).toContain('width:920px')
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.append(container)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const recoverable = vi.fn()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => {
      hydrateRoot(container, chat, { onRecoverableError: recoverable })
    })
    const mismatch = errors.mock.calls.filter((c) => /hydrat|did(n't| not) match/i.test(String(c[0])))
    expect(mismatch).toEqual([])
    expect(recoverable).not.toHaveBeenCalled()
    // A 1024 px window cannot show both panes beside a quarter of the page: the side panel's width.
    expect(container.querySelector<HTMLElement>('[data-ds-chat-mode]')!.style.width).toBe('460px')
  })

  it('theme="host" on a dark page: the server says light, hydration matches it, then the frame takes the dark mode', async () => {
    // The server cannot see the page: it renders light. The page it lands on is dark.
    const chat = <DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="host" />
    const html = renderToString(chat)
    expect(html).toContain('theme=light')
    document.documentElement.classList.add('dark')
    const container = document.createElement('div')
    container.innerHTML = html
    document.body.append(container)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const recoverable = vi.fn()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => {
      hydrateRoot(container, chat, { onRecoverableError: recoverable })
    })
    document.documentElement.classList.remove('dark')
    expect(errors.mock.calls.filter((c) => /hydrat|did(n't| not) match/i.test(String(c[0])))).toEqual([])
    expect(recoverable).not.toHaveBeenCalled()
    expect(new URL(container.querySelector('iframe')!.src).searchParams.get('theme')).toBe('dark')
  })
})

/**
 * @vitest-environment jsdom
 *
 * 0.8: the chat's theme tokens — validated (CSS colour syntax only), one set or one for light and one for
 * dark, laid over the host page's own look with theme="host", which follows the host's dark mode live; the chat hears
 * them (ds:set-theme), and its loading and error states take them.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen, act } from '@testing-library/react'
import { DataSquaresChat } from '../src/DataSquaresChat.js'
import '../src/element.js'
import type { DataSquaresChatElement } from '../src/element.js'
import { SETTLE_CAP_MS, SETTLE_HARD_CAP_MS, colourOfVariable, colourTransitionMs, hostIsDark, hostThemeStart, isCssColour, readHostTheme, themeTokensOf, tokensFor } from '../src/chat-theme.js'
import { simulateChat } from '../src/testing.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const frame = () => document.querySelector('iframe')!
const themes = (chat: ReturnType<typeof simulateChat>) => chat.commands.filter((c) => c.type === 'ds:set-theme') as unknown as Array<{ dark: boolean; tokens: Record<string, unknown> }>

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.documentElement.className = ''
  document.documentElement.removeAttribute('style')
  document.body.removeAttribute('style')
  document.body.replaceChildren()
})

describe('the tokens, validated', () => {
  it('a colour is CSS colour syntax only: hex, a name, or a colour function of numbers', () => {
    for (const ok of ['#fff', '#1f5f99', '#1f5f99cc', 'rebeccapurple', 'rgb(249, 250, 251)', 'rgb(249 250 251 / 50%)', 'hsl(221 83% 53%)', 'oklch(0.62 0.19 259)', 'oklch(62% 0.19 259deg)']) expect(isCssColour(ok), ok).toBe(true)
    for (const bad of ['url(x)', 'var(--x)', 'calc(1px)', 'expression(alert(1))', 'red; background: url(x)', 'rgb(var(--a))', 'inherit', 'currentColor', '', '#12', 'rgb()', 42]) expect(isCssColour(bad), String(bad)).toBe(false)
  })

  it('each valid token is kept and each bad one dropped, with why', () => {
    const problems: string[] = []
    const t = themeTokensOf({ primary: '#1f5f99', surface: 'url(x)', radius: 'medium', shadow: 'huge', font: 'comic', chartColors: ['#111', 'var(--x)', '#222'] }, problems)
    expect(t).toEqual({ primary: '#1f5f99', radius: 'medium', chartColors: ['#111', '#222'] })
    expect(problems.join(' | ')).toMatch(/surface .*shadow .*font/)
    expect(themeTokensOf({ radius: 40 })).toEqual({})
  })

  it('one set, or one for light and one for dark', () => {
    expect(tokensFor({ primary: '#111' }, true)).toEqual({ primary: '#111' })
    expect(tokensFor({ light: { primary: '#111' }, dark: { primary: '#eee' } }, true)).toEqual({ primary: '#eee' })
    expect(tokensFor({ light: { primary: '#111' } }, true)).toEqual({})
  })

  it('a host variable in bare HSL (as shadcn writes it) is a colour', () => {
    expect(colourOfVariable(' 221 83% 53% ')).toBe('hsl(221 83% 53%)')
    expect(colourOfVariable('#1f5f99')).toBe('#1f5f99')
    expect(colourOfVariable('url(x)')).toBeNull()
  })
})

describe('theme="host"', () => {
  it('reads the host page: its background, text colour, font, and brand colour from the variable it names; its dark mode', () => {
    document.body.style.backgroundColor = 'rgb(249, 250, 251)'
    document.body.style.color = 'rgb(17, 24, 39)'
    document.body.style.fontFamily = 'Inter, system-ui, sans-serif'
    document.documentElement.style.setProperty('--brand', '221 83% 53%')
    const look = readHostTheme(document, '--brand')
    expect(look.tokens).toMatchObject({ background: 'rgb(249, 250, 251)', text: 'rgb(17, 24, 39)', font: 'inter', primary: 'hsl(221 83% 53%)' })
    expect(look.dark).toBe(false)
    document.documentElement.classList.add('dark')
    expect(hostIsDark(document)).toBe(true)
    document.documentElement.className = ''
    document.documentElement.dataset.theme = 'dark'
    expect(hostIsDark(document)).toBe(true)
    delete document.documentElement.dataset.theme
  })

  it('an app that keeps its colours on its root div: read where the chat is placed, up to the first background', () => {
    document.documentElement.classList.add('dark')
    const app = document.createElement('div')
    app.id = 'app'
    app.style.backgroundColor = '#0b1220'
    app.style.color = '#e2e8f0'
    const inner = document.createElement('main')
    app.append(inner)
    document.body.append(app)
    const look = readHostTheme(document, undefined, inner)
    expect(look.tokens).toMatchObject({ background: 'rgb(11, 18, 32)' })
    // The text is the colour where the chat sits (inherited from the root div in a browser; set here for the test DOM).
    inner.style.color = '#e2e8f0'
    expect(readHostTheme(document, undefined, inner).tokens.text).toBe('rgb(226, 232, 240)')
    expect(look.dark).toBe(true)
    // A root the host names, by selector, wins over where the chat is placed; one that is not there falls back.
    expect(hostThemeStart(document, '#app', document.body)).toBe(app)
    expect(hostThemeStart(document, '#nothing', inner)).toBe(inner)
    expect(hostThemeStart(document, '[[bad', inner)).toBe(inner)
  })

  it('no background anywhere: neither text nor background is sent (text alone could be black on a dark chat)', () => {
    document.documentElement.classList.add('dark')
    document.body.style.color = 'rgb(0, 0, 0)'
    const look = readHostTheme(document)
    expect(look.tokens.text).toBeUndefined()
    expect(look.tokens.background).toBeUndefined()
  })

  it('a faint text colour is laid over the background it is on, so it is sent as it reads', () => {
    document.body.style.backgroundColor = 'rgb(255, 255, 255)'
    document.body.style.color = 'rgba(31, 41, 55, 0.08)'
    const look = readHostTheme(document)
    // 8 % of a dark grey over white: nearly white, which the chat page then finds unreadable and replaces.
    expect(look.tokens.text).toBe('rgb(237, 238, 239)')
    document.body.style.backgroundColor = 'rgba(0, 0, 0, 0.5)'
    expect(readHostTheme(document).tokens.background).toBe('rgb(128, 128, 128)')
  })

  it('0.9.1: a page that fades its colours is read once the fade ends: one message, with the new colours, not the old', async () => {
    vi.useFakeTimers()
    try {
      const shell = document.createElement('div')
      shell.style.backgroundColor = 'rgb(255, 255, 255)'
      shell.style.color = 'rgb(17, 24, 39)'
      shell.style.transitionProperty = 'color, background-color, border-color'
      shell.style.transitionDuration = '0.3s'
      document.body.append(shell)
      render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="host" hostThemeRoot={shell} />)
      const chat = simulateChat(frame())
      chat.ready()
      const before = themes(chat).length
      // The host turns dark: its class at once, its colours at the end of the fade (the computed value lags).
      await act(async () => {
        document.documentElement.classList.add('dark')
        await Promise.resolve()
      })
      await act(async () => {
        vi.advanceTimersByTime(200)
      })
      expect(themes(chat).length).toBe(before)
      shell.style.backgroundColor = 'rgb(11, 18, 32)'
      shell.style.color = 'rgb(226, 232, 240)'
      await act(async () => {
        await Promise.resolve()
        vi.advanceTimersByTime(400)
      })
      expect(themes(chat).length).toBe(before + 1)
      expect(themes(chat).at(-1)).toMatchObject({ dark: true, tokens: { background: 'rgb(11, 18, 32)', text: 'rgb(226, 232, 240)' } })
      // Its transitionend reads at once, without waiting for the timer.
      await act(async () => {
        document.documentElement.classList.remove('dark')
        await Promise.resolve()
      })
      shell.style.backgroundColor = 'rgb(255, 255, 255)'
      shell.style.color = 'rgb(17, 24, 39)'
      await act(async () => {
        await Promise.resolve()
        const end = new Event('transitionend', { bubbles: true })
        Object.defineProperty(end, 'propertyName', { value: 'background-color' })
        shell.dispatchEvent(end)
        vi.advanceTimersByTime(1)
      })
      expect(themes(chat).length).toBe(before + 2)
      expect(themes(chat).at(-1)).toMatchObject({ dark: false, tokens: { background: 'rgb(255, 255, 255)' } })
    } finally {
      vi.useRealTimers()
    }
  })

  describe('0.9.1: where the browser can say whether a fade still runs', () => {
    let running = false
    const fade = { transitionProperty: 'background-color', playState: 'running' } as unknown as Animation
    const setup = async () => {
      const shell = document.createElement('div')
      shell.style.backgroundColor = 'rgb(255, 255, 255)'
      shell.style.color = 'rgb(17, 24, 39)'
      shell.style.transitionProperty = 'color, background-color'
      shell.style.transitionDuration = '0.3s'
      document.body.append(shell)
      render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="host" hostThemeRoot={shell} />)
      const chat = simulateChat(frame())
      chat.ready()
      return { shell, chat, before: themes(chat).length }
    }
    const toDark = (shell: HTMLElement) => {
      document.documentElement.classList.add('dark')
      shell.style.backgroundColor = 'rgb(11, 18, 32)'
      shell.style.color = 'rgb(226, 232, 240)'
    }
    beforeEach(() => {
      running = false
      ;(Element.prototype as Element & { getAnimations?: () => Animation[] }).getAnimations = () => (running ? [fade] : [])
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
      delete (Element.prototype as { getAnimations?: unknown }).getAnimations
    })

    it('a fade that starts late or outlasts the timer is read on its transitionend, once, with the final colours', async () => {
      const { shell, chat, before } = await setup()
      running = true
      await act(async () => {
        toDark(shell)
        await Promise.resolve()
      })
      await act(async () => {
        vi.advanceTimersByTime(1500)
      })
      expect(themes(chat).length).toBe(before)
      running = false
      await act(async () => {
        const end = new Event('transitionend', { bubbles: true })
        Object.defineProperty(end, 'propertyName', { value: 'background-color' })
        shell.dispatchEvent(end)
        vi.advanceTimersByTime(1)
      })
      expect(themes(chat).length).toBe(before + 1)
      expect(themes(chat).at(-1)).toMatchObject({ dark: true, tokens: { background: 'rgb(11, 18, 32)', text: 'rgb(226, 232, 240)' } })
    })

    it('a fade that never ends is read at the hard cap from the first change', async () => {
      const { shell, chat, before } = await setup()
      running = true
      await act(async () => {
        toDark(shell)
        await Promise.resolve()
      })
      await act(async () => {
        vi.advanceTimersByTime(SETTLE_HARD_CAP_MS - 500)
      })
      expect(themes(chat).length).toBe(before)
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      expect(themes(chat).length).toBe(before + 1)
    })

    it('nothing it reads is fading (a transition declared, none running): read at once', async () => {
      const { shell, chat, before } = await setup()
      await act(async () => {
        toDark(shell)
        await Promise.resolve()
      })
      expect(themes(chat).length).toBe(before + 1)
      expect(themes(chat).at(-1)).toMatchObject({ dark: true, tokens: { background: 'rgb(11, 18, 32)' } })
    })
  })

  it('0.9.1: a fade of colour variables (@property) counts as a fade', () => {
    const el = document.createElement('div')
    document.body.append(el)
    el.style.transitionProperty = '--bg, --fg'
    el.style.transitionDuration = '0.3s'
    expect(colourTransitionMs(window, el)).toBe(300)
  })

  it('0.9.1: the fade is read from the computed transition, capped; a page without one is read at once', () => {
    const el = document.createElement('div')
    document.body.append(el)
    expect(colourTransitionMs(window, el)).toBe(0)
    el.style.transitionProperty = 'opacity, background-color'
    el.style.transitionDuration = '0.1s, 300ms'
    el.style.transitionDelay = '0s, 0.05s'
    expect(colourTransitionMs(window, el)).toBe(350)
    el.style.transitionProperty = 'opacity'
    expect(colourTransitionMs(window, el)).toBe(0)
    expect(SETTLE_CAP_MS).toBe(2000)
  })

  it('React: hostThemeRoot names the element whose look the chat takes', () => {
    const app = document.createElement('div')
    app.id = 'root'
    app.style.backgroundColor = 'rgb(11, 18, 32)'
    app.style.color = 'rgb(226, 232, 240)'
    document.body.append(app)
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="host" hostThemeRoot="#root" />)
    const chat = simulateChat(frame())
    chat.ready()
    expect(themes(chat).at(-1)).toMatchObject({ dark: true, tokens: { background: 'rgb(11, 18, 32)', text: 'rgb(226, 232, 240)' } })
  })

  it('the element: placed inside an app root that paints the background, it reads it there', () => {
    const app = document.createElement('div')
    app.style.backgroundColor = 'rgb(11, 18, 32)'
    app.style.color = 'rgb(226, 232, 240)'
    document.body.append(app)
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    el.setAttribute('theme', 'host')
    app.append(el)
    const sim = simulateChat(el.shadowRoot!.querySelector('iframe')!)
    sim.ready()
    expect(themes(sim).at(-1)).toMatchObject({ dark: true, tokens: { background: 'rgb(11, 18, 32)', text: 'rgb(226, 232, 240)' } })
  })

  it('React: the chat hears the host page\'s look, and its dark mode when the page changes it, without reloading', async () => {
    document.body.style.backgroundColor = 'rgb(249, 250, 251)'
    document.documentElement.style.setProperty('--primary', '#1f5f99')
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="host" themeTokens={{ dark: { surface: '#18181b' } }} />)
    const first = frame()
    expect(new URL(first.src).searchParams.get('theme')).toBe('light')
    const chat = simulateChat(first)
    chat.ready()
    expect(themes(chat).at(-1)).toMatchObject({ dark: false, tokens: { background: 'rgb(249, 250, 251)', primary: '#1f5f99' } })
    await act(async () => {
      document.documentElement.classList.add('dark')
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(themes(chat).at(-1)).toMatchObject({ dark: true, tokens: { surface: '#18181b' } })
    expect(frame()).toBe(first)
  })

  it('React: themeTokens alone are told, and the loading state takes their colours; a bad one is warned about', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" themeTokens={{ background: '#fafafa', text: '#111111', surface: 'url(evil)' }} />)
    expect(screen.getByRole('status').getAttribute('style')).toMatch(/background: rgb\(250, 250, 250\)/)
    const chat = simulateChat(frame())
    chat.ready()
    expect(themes(chat).at(-1)).toEqual({ type: 'ds:set-theme', version: 1, dark: false, tokens: { background: '#fafafa', text: '#111111' } })
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toContain('surface is not a CSS colour')
  })

  it('the element: theme-tokens as JSON, and theme="host" following the page', async () => {
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    el.setAttribute('theme', 'host')
    el.setAttribute('theme-tokens', JSON.stringify({ light: { border: '#e5e7eb' }, dark: { border: '#27272a' } }))
    document.body.style.backgroundColor = 'rgb(249, 250, 251)'
    document.body.append(el)
    const sim = simulateChat(el.shadowRoot!.querySelector('iframe')!)
    sim.ready()
    expect(themes(sim).at(-1)).toMatchObject({ dark: false, tokens: { border: '#e5e7eb', background: 'rgb(249, 250, 251)' } })
    await act(async () => {
      document.documentElement.classList.add('dark')
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(themes(sim).at(-1)).toMatchObject({ dark: true, tokens: { border: '#27272a' } })
  })
})

describe("0.9.0: the loading and error states in the chat's own look", () => {
  afterEach(() => window.localStorage.clear())
  const DARK = { dark: true, background: '#0b1220', text: '#e2e8f0', mutedText: '#94a3b8', primary: '#14b8a6' }

  it('React, no theme: light until the chat says its look, then that look the next time it loads, kept per address', async () => {
    const first = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    expect(screen.getByRole('status').getAttribute('style')).toMatch(/background: rgb\(255, 255, 255\)/)
    simulateChat(frame()).ready({ look: { ...DARK, text: 'url(x)' } })
    first.unmount()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    const style = screen.getByRole('status').getAttribute('style')!
    expect(style).toMatch(/background: rgb\(11, 18, 32\)/)
    // A colour that is not CSS colour syntax is not kept: the dark theme's own text instead.
    expect(style).toMatch(/color: rgb\(244, 244, 245\)/)
    cleanup()
    render(<DataSquaresChat baseUrl="https://other.datasquares.example" getToken={getToken} defaultMode="inline" />)
    expect(screen.getByRole('status').getAttribute('style')).toMatch(/background: rgb\(255, 255, 255\)/)
  })

  it('React: a theme of yours wins over the look the chat said', () => {
    window.localStorage.setItem(`ds-chat-look:${BASE}`, JSON.stringify(DARK))
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" theme="light" />)
    expect(screen.getByRole('status').getAttribute('style')).toMatch(/background: rgb\(255, 255, 255\)/)
  })

  it('the element, no theme: the look the chat said last', () => {
    window.localStorage.setItem(`ds-chat-look:${BASE}`, JSON.stringify(DARK))
    const el = document.createElement('datasquares-chat') as DataSquaresChatElement
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    document.body.append(el)
    const state = el.shadowRoot!.querySelector('[part="state"]') as HTMLElement
    expect(state.style.background).toBe('rgb(11, 18, 32)')
    expect(state.style.color).toBe('rgb(226, 232, 240)')
  })
})

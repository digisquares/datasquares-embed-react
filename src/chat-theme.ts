/**
 * 0.8: the chat's theme tokens, so the chat matches the look of the application it sits in; shared by
 * `<DataSquaresChat>` and `<datasquares-chat>`.
 *
 * A small validated set — primary and its foreground, background (the frame) and surface (panels, the composer, cards),
 * text and muted text, border, radius, shadow, the font (the bundled ones, or `system`) and a chart palette — each
 * optional, falling back to the embed app's look, then the theme's default. A host may give one set, or one for light
 * and one for dark. `theme="host"` reads the host page's own colours and font, and follows its dark mode live.
 *
 * Colours are CSS colour syntax only (hex, a name, or rgb/hsl/hwb/lab/lch/oklab/oklch with numbers): never url(),
 * var(), calc() or an expression. Fonts are the bundled ones: no host font URL.
 */
import { EMBED_PROTOCOL_VERSION } from './protocol.js'
import type { EmbedFont } from './urls.js'
import { over, rgbOf, rgbaOf } from './chat-views.js'

export type ChatRadius = 'none' | 'small' | 'medium' | 'large' | number
export type ChatShadow = 'none' | 'soft' | 'normal'

export interface ChatThemeTokens {
  /** The brand colour: Send and Stop, the person's questions, links, focus. */
  primary?: string
  /** Text on the brand colour (worked out for contrast when not given). */
  primaryForeground?: string
  /** The frame's background. */
  background?: string
  /** Panels, the composer, cards, menus. */
  surface?: string
  text?: string
  mutedText?: string
  border?: string
  /** Corners: a name, or px (0 to 24). */
  radius?: ChatRadius
  shadow?: ChatShadow
  /** A bundled font, or `system` (the device's own). */
  font?: Exclude<EmbedFont, 'default'>
  /** The series colours of the chat's charts (2 to 12). */
  chartColors?: string[]
}

/** One set for both themes, or one for light and one for dark. */
export type ChatThemeSetting = ChatThemeTokens | { light?: ChatThemeTokens; dark?: ChatThemeTokens }

/** 0.8: tell the chat its theme tokens and whether it is dark. A chat page before 0.8 ignores the command. */
export interface SetThemeCommand {
  type: 'ds:set-theme'
  version: typeof EMBED_PROTOCOL_VERSION
  dark: boolean
  tokens: ChatThemeTokens
}

const COLOUR_KEYS = ['primary', 'primaryForeground', 'background', 'surface', 'text', 'mutedText', 'border'] as const
const FONTS: ReadonlySet<string> = new Set(['system', 'inter', 'geist', 'space-grotesk', 'source-serif', 'jetbrains-mono'])
const FUNCTION = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(([^()]*)\)$/i
/** The words a colour function may hold besides numbers: angle units and `none`. */
const FUNCTION_WORDS = /(deg|grad|rad|turn)\b|\b(none|from)\b/gi

/** A CSS colour from untrusted input: hex, a name, or a colour function of numbers only (no url(), var(), calc()). */
export function isCssColour(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const v = value.trim()
  if (!v || v.length > 64) return false
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return true
  if (/^[a-z]{3,24}$/i.test(v)) return !/^(inherit|initial|unset|revert|currentcolor)$/i.test(v)
  const m = FUNCTION.exec(v)
  if (!m) return false
  const inner = m[2]!.replace(FUNCTION_WORDS, '')
  return /^[\d\s.,%/+\-e]*$/i.test(inner) && /\d/.test(inner)
}

/** The tokens of an untrusted value: each valid one kept, the rest dropped (`problems` says which, for a warning). */
export function themeTokensOf(value: unknown, problems: string[] = []): ChatThemeTokens {
  const out: ChatThemeTokens = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  const v = value as Record<string, unknown>
  for (const key of COLOUR_KEYS) {
    if (v[key] === undefined) continue
    if (isCssColour(v[key])) out[key] = (v[key] as string).trim()
    else problems.push(`${key} is not a CSS colour`)
  }
  if (v.radius !== undefined) {
    if (typeof v.radius === 'number' && Number.isFinite(v.radius) && v.radius >= 0 && v.radius <= 24) out.radius = v.radius
    else if (v.radius === 'none' || v.radius === 'small' || v.radius === 'medium' || v.radius === 'large') out.radius = v.radius
    else problems.push('radius is none, small, medium, large or px from 0 to 24')
  }
  if (v.shadow !== undefined) {
    if (v.shadow === 'none' || v.shadow === 'soft' || v.shadow === 'normal') out.shadow = v.shadow
    else problems.push('shadow is none, soft or normal')
  }
  if (v.font !== undefined) {
    if (typeof v.font === 'string' && FONTS.has(v.font)) out.font = v.font as ChatThemeTokens['font']
    else problems.push(`font is one of ${[...FONTS].join(', ')}`)
  }
  if (v.chartColors !== undefined) {
    const list = Array.isArray(v.chartColors) ? v.chartColors.filter(isCssColour).map((c) => c.trim()).slice(0, 12) : []
    if (list.length >= 2) out.chartColors = list
    else problems.push('chartColors is a list of 2 to 12 CSS colours')
  }
  return out
}

/** The set for the theme shown: a light/dark pair's own, else the one set. */
export function tokensFor(setting: unknown, dark: boolean, problems: string[] = []): ChatThemeTokens {
  if (!setting || typeof setting !== 'object') return {}
  const s = setting as { light?: unknown; dark?: unknown }
  if ('light' in s || 'dark' in s) return themeTokensOf(dark ? s.dark : s.light, problems)
  return themeTokensOf(setting, problems)
}

/** A value of a host's CSS variable as a colour: bare HSL components ("221 83% 53%", as shadcn writes them) included. */
export function colourOfVariable(raw: string): string | null {
  const v = raw.trim()
  if (isCssColour(v)) return v
  if (/^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%(\s*\/\s*[\d.]+%?)?$/.test(v)) return `hsl(${v})`
  if (/^[\d.]+%?\s+[-\d.]+\s+[-\d.]+(\s*\/\s*[\d.]+%?)?$/.test(v)) return `oklch(${v})`
  return null
}

/** The elements from `start` up to the page's root: where a host keeps its look (an SPA often on its root div). */
function upFrom(doc: Document, start?: Element | null): Element[] {
  const chain: Element[] = []
  const first = start && start.isConnected && start.ownerDocument === doc ? start : (doc.body ?? doc.documentElement)
  for (let el: Element | null = first; el; el = el.parentElement) chain.push(el)
  if (!chain.includes(doc.documentElement)) chain.push(doc.documentElement)
  return chain
}

/** A `dark` or `light` mark (class, `data-theme`, `data-mode`) on `start` or the nearest of its ancestors; null: none. */
function darkMark(doc: Document, start?: Element | null): boolean | null {
  for (const el of upFrom(doc, start)) {
    const data = (el as HTMLElement).dataset ?? {}
    if (el.classList.contains('dark') || data.theme === 'dark' || data.mode === 'dark') return true
    if (el.classList.contains('light') || data.theme === 'light' || data.mode === 'light') return false
  }
  return null
}

const systemDark = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches

/**
 * Whether the host page shows dark: a `dark` class or `data-theme="dark"` where the chat sits (`start`, its ancestors,
 * the body, the root; the nearest wins), else the system's.
 */
export function hostIsDark(doc: Document, start?: Element | null): boolean {
  return darkMark(doc, start) ?? systemDark()
}

/**
 * Where theme="host" reads the page: the root the host names (an element, or a selector), else the element the chat
 * is placed in, else the body.
 */
export function hostThemeStart(doc: Document, root: string | Element | null | undefined, placedIn: Element | null | undefined): Element | null {
  if (root && typeof root !== 'string') return root.isConnected ? root : null
  if (typeof root === 'string' && root.trim()) {
    try {
      const named = doc.querySelector(root)
      if (named) return named
    } catch {
      // Not a selector: where the chat is placed.
    }
  }
  return placedIn && placedIn.isConnected ? placedIn : null
}

const rgbText = ([r, g, b]: readonly number[]) => `rgb(${r}, ${g}, ${b})`

/** The bundled font a host's font family names, else `system` for a system stack; undefined when neither. */
function fontOf(family: string): ChatThemeTokens['font'] | undefined {
  const f = family.toLowerCase()
  if (f.includes('inter')) return 'inter'
  if (f.includes('geist')) return 'geist'
  if (f.includes('space grotesk')) return 'space-grotesk'
  if (f.includes('source serif')) return 'source-serif'
  if (f.includes('jetbrains mono')) return 'jetbrains-mono'
  if (/system-ui|-apple-system|segoe ui|roboto|helvetica|arial|sans-serif/.test(f)) return 'system'
  return undefined
}

/**
 * `theme="host"`: the host page's own look as tokens, read where the chat sits (`start`: see `hostThemeStart`; else
 * the body) — the background of the nearest element that paints one (an SPA's root div, before the body and the root),
 * the text colour and font there, and the brand colour from the CSS variable it names (default `--primary`). Colours
 * are sent as rgb(), whatever CSS wrote them in (oklch, hsl, a name), with any alpha laid over what is under it; the
 * text is sent only with the background it was read on (none found: neither, and the chat keeps its own). Dark: the
 * nearest `dark`/`light` mark, else the background read, else the system's.
 */
export function readHostTheme(doc: Document, primaryVariable = '--primary', start?: Element | null): { dark: boolean; tokens: ChatThemeTokens } {
  const tokens: ChatThemeTokens = {}
  const view = doc.defaultView
  if (!view) return { dark: false, tokens }
  const chain = upFrom(doc, start)
  const at = view.getComputedStyle(chain[0]!)
  // The layers of background from where the chat sits down to the first opaque one (a canvas is white under them all).
  const layers: Array<[number, number, number, number]> = []
  for (const el of chain) {
    const c = rgbaOf(view.getComputedStyle(el).backgroundColor || 'transparent')
    if (!c || c[3] === 0) continue
    layers.push(c)
    if (c[3] >= 1) break
  }
  let under: [number, number, number] | null = null
  if (layers.length > 0) {
    under = layers.at(-1)![3] >= 1 ? (layers.at(-1)!.slice(0, 3) as [number, number, number]) : over(layers.at(-1)!, [255, 255, 255])
    for (let i = layers.length - 2; i >= 0; i--) under = over(layers[i]!, under)
    tokens.background = rgbText(under)
    const text = at.color ? rgbaOf(at.color) : null
    if (text) tokens.text = rgbText(over(text, under))
  }
  const font = fontOf(at.fontFamily || '')
  if (font) tokens.font = font
  const name = primaryVariable.startsWith('--') ? primaryVariable : `--${primaryVariable}`
  let raw = ''
  for (const el of chain) if (!raw) raw = view.getComputedStyle(el).getPropertyValue(name)
  const primary = colourOfVariable(raw)
  if (primary) tokens.primary = primary
  const lightness = under ? (0.2126 * under[0] + 0.7152 * under[1] + 0.0722 * under[2]) / 255 : null
  return { dark: darkMark(doc, start) ?? (lightness !== null ? lightness < 0.45 : systemDark()), tokens }
}

/**
 * The colour properties a host may fade: a transition of one of these delays the read until it ends. A custom
 * property counts too (a page may fade registered colour variables, `@property --bg`, that its colours are drawn from).
 */
const COLOUR_PROPERTY = /^(all|color|background|background-color|border-color|--.+)$/
/** The longest the timer waits for a fade, where the browser cannot say whether one still runs. */
export const SETTLE_CAP_MS = 2000
/** Where it can say: the longest a fade still running is waited for, from the first change. */
export const SETTLE_HARD_CAP_MS = 10_000

const seconds = (v: string) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? (v.trim().endsWith('ms') ? n : n * 1000) : 0
}

/** How long the colours of `el` take to settle after a change: its longest colour transition, delay included (ms). */
export function colourTransitionMs(view: Window, el: Element): number {
  const cs = view.getComputedStyle(el)
  const props = (cs.transitionProperty || '').split(',').map((p) => p.trim())
  const durations = (cs.transitionDuration || '0s').split(',')
  const delays = (cs.transitionDelay || '0s').split(',')
  let longest = 0
  props.forEach((p, i) => {
    if (!COLOUR_PROPERTY.test(p)) return
    const ms = seconds(durations[i % durations.length]!) + seconds(delays[i % delays.length]!)
    if (ms > longest) longest = ms
  })
  return longest
}

/** Whether a colour transition still runs on one of `els` (null where the browser cannot say). */
function fading(els: Element[]): boolean | null {
  if (!els.every((el) => typeof (el as Element & { getAnimations?: unknown }).getAnimations === 'function')) return null
  return els.some((el) =>
    el.getAnimations().some((a) => {
      const property = (a as Animation & { transitionProperty?: string }).transitionProperty
      return property !== undefined && COLOUR_PROPERTY.test(property) && a.playState === 'running'
    }),
  )
}

/**
 * Follows the host page's look (the classes, data-theme and style of the element the chat reads and of each of its
 * ancestors, and the system's dark mode); returns the stop. 0.9.1: a page that fades its colours (a CSS transition on
 * them, or on colour variables it draws them from) is read once the fade has ended — on its `transitionend`; where the
 * browser cannot say whether a fade still runs, after its longest colour transition (capped at `SETTLE_CAP_MS`); where it
 * can, a fade still running is waited for up to `SETTLE_HARD_CAP_MS` from the first change — not halfway through it:
 * one call of `onChange` per settled change, the host's styles untouched.
 */
export function watchHostTheme(doc: Document, onChange: () => void, start?: Element | null): () => void {
  const chain = upFrom(doc, start)
  if (doc.body && !chain.includes(doc.body)) chain.push(doc.body)
  const view = doc.defaultView
  let timer: ReturnType<typeof setTimeout> | undefined
  let waiting = false
  let since = 0
  const settled = () => {
    clearTimeout(timer)
    timer = undefined
    waiting = false
    onChange()
  }
  // The timer's turn: a fade that began late (the page busy until its next frame) or outlasts the timer is still
  // running: its transitionend reads it, or the hard cap.
  const due = () => {
    if (fading(chain) === true && Date.now() - since < SETTLE_HARD_CAP_MS) timer = setTimeout(due, 100)
    else settled()
  }
  const changed = () => {
    let wait = view ? Math.min(SETTLE_CAP_MS, Math.max(...chain.map((el) => colourTransitionMs(view, el)))) : 0
    // Nothing it reads is fading (a border-only fade, colour entries overridden by a later `all 0s`): read now.
    if (wait > 0 && fading(chain) === false) wait = 0
    if (wait <= 0) {
      if (!waiting) settled()
      return
    }
    // A change during a fade starts the wait again: the read is of where the last change ends.
    if (!waiting) since = Date.now()
    waiting = true
    clearTimeout(timer)
    timer = setTimeout(due, wait + 50)
  }
  const ended = (e: Event) => {
    if (!waiting || !chain.includes(e.target as Element)) return
    const property = (e as TransitionEvent).propertyName
    if (property && !COLOUR_PROPERTY.test(property)) return
    // Another colour still fading (where the browser can say): wait for it, or for the timer.
    if (fading(chain) === true) return
    clearTimeout(timer)
    timer = setTimeout(settled, 0)
  }
  const changes = typeof MutationObserver === 'function' ? new MutationObserver(changed) : null
  const options = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode'] }
  for (const el of chain) changes?.observe(el, options)
  doc.addEventListener('transitionend', ended, true)
  doc.addEventListener('transitioncancel', ended, true)
  const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
  media?.addEventListener?.('change', changed)
  return () => {
    changes?.disconnect()
    clearTimeout(timer)
    doc.removeEventListener('transitionend', ended, true)
    doc.removeEventListener('transitioncancel', ended, true)
    media?.removeEventListener?.('change', changed)
  }
}

/** The host's tokens laid over the page's own (`theme="host"`): the host's set wins where it names a token. */
export function mergeTokens(base: ChatThemeTokens, over: ChatThemeTokens): ChatThemeTokens {
  return { ...base, ...over }
}

export function setThemeCommand(tokens: ChatThemeTokens, dark: boolean): SetThemeCommand {
  return { type: 'ds:set-theme', version: EMBED_PROTOCOL_VERSION, dark, tokens }
}

/** The tokens' text on their surface and background, when both are readable here: a sentence when under 4.5:1 (WCAG AA). */
export function contrastProblem(tokens: ChatThemeTokens): string | null {
  if (!tokens.text) return null
  const text = rgbOf(tokens.text)
  if (!text) return null
  for (const key of ['surface', 'background'] as const) {
    const under = tokens[key] ? rgbOf(tokens[key]!) : null
    if (!under) continue
    const ratio = contrast(text, under)
    if (ratio < 4.5) return `themeTokens: text on ${key} reads at ${ratio.toFixed(2)}:1, under 4.5:1; the chat uses black or white text there instead.`
  }
  return null
}

function lum([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}

/**
 * 0.9.0: the chat's own look, as the chat page says it in `ds:ready` (whether it is dark, and its background,
 * text, quieter text and brand colours). The SDK cannot know the embed app's look before the chat starts, so it keeps
 * the last one the page said, per DataSquares address, in this browser; with no `theme` of yours, the loading and
 * error states take it, and are no longer white over a dark chat. A page before 0.9.0 says none: the states stay light.
 */
export interface FrameLook {
  dark: boolean
  background?: string
  text?: string
  mutedText?: string
  primary?: string
}

/** The look a `ds:ready` carried, read again (colours CSS syntax only); null when it carried none. */
export function frameLookOf(raw: unknown): FrameLook | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (typeof o.dark !== 'boolean') return null
  const look: FrameLook = { dark: o.dark }
  for (const key of ['background', 'text', 'mutedText', 'primary'] as const) if (isCssColour(o[key])) look[key] = (o[key] as string).trim()
  return look
}

const lookKey = (origin: string) => `ds-chat-look:${origin}`

/** The look the chat page last said, for this DataSquares origin (null: none kept, or storage closed to us). */
export function recallFrameLook(origin: string): FrameLook | null {
  try {
    const raw = window.localStorage.getItem(lookKey(origin))
    return raw ? frameLookOf(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

export function rememberFrameLook(origin: string, look: FrameLook): void {
  try {
    window.localStorage.setItem(lookKey(origin), JSON.stringify(look))
  } catch {
    // Storage closed (a private window, a sandbox): the states take the theme's default next time.
  }
}

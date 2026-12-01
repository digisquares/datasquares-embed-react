/**
 * The chat's views (0.6), shared by `<DataSquaresChat>` and `<datasquares-chat>`: what the chat is told of where it sits
 * and how it is laid out, the docked box's place on the page, and where full screen goes back to.
 *
 * A view is a place (`mode`) and a layout. The chat page of 0.5 knows three places; a docked chat is told `panel` (its
 * Minimize then closes the dock) and, beside it, `place: 'docked'` for a chat that knows docks. Every 0.6 field is sent
 * only when it says something, so a 0.5 chat hears exactly what it always heard.
 */
import { EMBED_PROTOCOL_VERSION, type ChatLayout, type ChatMode, type ChatView, type SetModeCommand } from './protocol.js'

/** Where full screen goes back to: the place and the layout it was entered from. */
export interface ChatPlaceBefore {
  mode: Exclude<ChatMode, 'fullscreen'>
  layout: ChatLayout
}

/** The `ds:set-mode` that tells the chat its place, layout, way back from full screen and the views allowed. */
export function setModeCommand(
  mode: ChatMode,
  layout: ChatLayout,
  before: ChatPlaceBefore,
  views: readonly ChatView[] | undefined,
  host: { closable?: boolean; escapeCloses?: boolean } = {},
): SetModeCommand {
  const wire = mode === 'docked' ? 'panel' : mode
  return {
    type: 'ds:set-mode',
    version: EMBED_PROTOCOL_VERSION,
    mode: wire,
    ...(mode === 'fullscreen' ? { exitTo: before.mode === 'docked' ? 'panel' : before.mode } : {}),
    ...(mode === 'docked' ? { place: 'docked' as const } : {}),
    ...(mode === 'fullscreen' && before.mode === 'docked' ? { exitPlace: 'docked' as const } : {}),
    ...(layout === 'split' ? { layout: 'split' as const } : {}),
    ...(views ? { views: [...views] } : {}),
    ...(host.closable && mode !== 'inline' ? { closable: true as const } : {}),
    ...(host.escapeCloses ? { escape: 'close' as const } : {}),
  }
}

/**
 * Where a request from the chat that names a place goes. Only full screen's way back is obeyed: from full screen, any
 * place the chat asks for is the place and layout it was entered from (a 0.5 chat, told `panel` for a dock, asks for
 * `panel`: that is the dock). A chat that is not in full screen has no place to ask for: null (ignored).
 */
export function requestedPlace(_requested: Exclude<ChatMode, 'fullscreen'>, current: ChatMode, before: ChatPlaceBefore): ChatPlaceBefore | null {
  return current === 'fullscreen' ? before : null
}

/** Whether the chat's own Full screen control may be obeyed: always for a host that names no views, else when allowed. */
export function fullScreenAllowed(views: readonly ChatView[] | undefined): boolean {
  return !views || views.includes('fullscreen')
}

/** The layout a host's `setMode()` keeps: a panel or a dock shows the conversation; inline and full screen keep theirs. */
export function layoutForMode(mode: ChatMode, layout: ChatLayout): ChatLayout {
  return mode === 'panel' || mode === 'docked' ? 'conversation' : layout
}

/**
 * 0.8: a docked split is this many times the side panel's width: each pane about one side panel (the conversation
 * keeps the width it is laid out for, and the canvas gets as much), with the divider and the canvas's margin inside.
 */
export const SPLIT_FACTOR = 2

/** 0.8: the host's page a docked split leaves in view: a quarter of the window, never less than 320 px. */
export function splitKeeps(viewport: number): number {
  return Math.max(320, Math.round(viewport * 0.25))
}

/** 0.8: the chat draws its two panes from this frame width (px); narrower, it shows the conversation alone. */
export const SPLIT_MIN_FRAME = 760

/** The narrowest docked split that shows both panes: the frame's minimum and the dock's 1 px edge, inside its width. */
export const SPLIT_MIN_DOCK = SPLIT_MIN_FRAME + 1

/**
 * 0.8: the px a docked split covers: the width asked for (`splitWidth`), else twice the side panel's, and never less
 * than both panes need (761); never more than leaves the host's page a quarter of the window (at least 320 px). A window
 * too narrow for both panes beside that quarter (under about 1080 px) gets the side panel's width: the chat there shows
 * the conversation alone, and its switch says Side panel — never a wider dock that shows one pane.
 */
export function splitWidthOf(asked: number | null | undefined, dockWidth: number, viewport: number): number {
  const want = typeof asked === 'number' && Number.isFinite(asked) && asked > 0 ? asked : Math.round(dockWidth * SPLIT_FACTOR)
  const fits = Math.min(Math.max(want, SPLIT_MIN_DOCK, dockWidth), viewport - splitKeeps(viewport))
  const side = Math.min(dockWidth, viewport)
  return Math.round(fits >= SPLIT_MIN_DOCK ? Math.max(fits, side) : side)
}

/**
 * Where a chat that starts in full screen goes back to: the place you named (`defaultMode`), else the dock when the
 * person may pick the side panel, else a panel.
 */
export function startedFullScreenBack(defaultMode: ChatMode | undefined, views: readonly ChatView[] | undefined): ChatPlaceBefore['mode'] {
  if (defaultMode && defaultMode !== 'fullscreen') return defaultMode
  return views?.includes('side') ? 'docked' : 'panel'
}

/**
 * 0.8: the dock's place as CSS variables on the page's root, for a layout of the page's own (a dock lies over the page
 * unless the page makes room: `dockPush`, or these): `--ds-chat-dock-width` (px, 0 when no dock shows) and
 * `--ds-chat-dock-side` (left or right). The widest dock on the page wins; removed when none shows.
 */
const cssDocks = new Map<object, { side: 'left' | 'right'; width: number }>()
export function setDockVariables(holder: object, dock: { side: 'left' | 'right'; width: number } | null): void {
  if (typeof document === 'undefined') return
  if (dock) cssDocks.set(holder, dock)
  else cssDocks.delete(holder)
  const root = document.documentElement.style
  const widest = [...cssDocks.values()].sort((a, b) => b.width - a.width)[0]
  if (!widest) {
    root.removeProperty('--ds-chat-dock-width')
    root.removeProperty('--ds-chat-dock-side')
    return
  }
  root.setProperty('--ds-chat-dock-width', `${widest.width}px`)
  root.setProperty('--ds-chat-dock-side', widest.side)
}

/** The default dock width, px. */
export const DEFAULT_DOCK_WIDTH = 420

/** A dock's place on the page, as `onDockChange` and `ds-dock-change` tell it: its edge, its drawn width and its top. */
export interface ChatDock {
  side: 'left' | 'right'
  /** The px it covers from its edge (all of the window on a phone). */
  width: number
  /** The px from the window's top it starts at (under your bar). */
  top: number
}

/** What a dock sits under: px, or a function that finds the element now (found again as the page changes). */
export type DockTopSource = number | (() => Element | null) | null

/** A px count from an attribute: `460` or `460px`; NaN otherwise. */
export function pxOf(value: string | null): number {
  if (!value) return Number.NaN
  const t = value.trim()
  return /^\d+(\.\d+)?(px)?$/.test(t) ? Number.parseFloat(t) : Number.NaN
}

/** A finder of the element a CSS selector names (null for one that is not valid). */
export function selectorFinder(selector: string, doc: Document): () => Element | null {
  return () => {
    try {
      return doc.querySelector(selector)
    } catch {
      return null
    }
  }
}

/** A dock `top` from an attribute: a number of px, else a CSS selector of the element to sit under. */
export function dockTopOf(value: string | null, doc: Document): DockTopSource {
  if (!value || !value.trim()) return null
  const px = pxOf(value)
  return Number.isFinite(px) ? px : selectorFinder(value.trim(), doc)
}

/** How often a dock checks where its bar is when nothing announced a change (a bar moved by its neighbours). */
const DOCK_CHECK_MS = 500

/**
 * Follows the bottom edge of the element a dock sits under, and calls `onTop` with the px the dock starts at (0 when
 * there is no such element, or it is above the window), each time it changes. The element is found again whenever the
 * page changes (a bar added after the chat, or replaced), and measured on resize, scroll, its own resize, any change
 * to the page, and every half second (a bar moved by what is above it). A number is told once. Returns the stop.
 */
export function watchDockTop(top: DockTopSource, onTop: (px: number) => void): () => void {
  if (top === null || typeof top === 'number') {
    onTop(Math.max(0, top ?? 0))
    return () => {}
  }
  const find = top
  let el: Element | null = null
  let last = Number.NaN
  let frame = 0
  const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(() => later()) : null
  const measure = () => {
    frame = 0
    const now = find()
    if (now !== el) {
      if (el) seen?.unobserve(el)
      el = now
      if (el) seen?.observe(el)
    }
    const px = el && el.isConnected ? Math.max(0, Math.round(el.getBoundingClientRect().bottom)) : 0
    if (px !== last) {
      last = px
      onTop(px)
    }
  }
  const later = () => {
    if (frame) return
    frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : (setTimeout(measure, 16) as unknown as number)
  }
  measure()
  window.addEventListener('resize', later)
  window.addEventListener('scroll', later, { capture: true, passive: true })
  const changes = typeof MutationObserver === 'function' ? new MutationObserver(later) : null
  changes?.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
  const timer = setInterval(measure, DOCK_CHECK_MS)
  return () => {
    window.removeEventListener('resize', later)
    window.removeEventListener('scroll', later, { capture: true })
    seen?.disconnect()
    changes?.disconnect()
    clearInterval(timer)
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
  }
}

/** The px a dock covers: its width, never more than the window; all of it on a phone. */
export function dockedWidth(width: number, narrow: boolean): number {
  const view = typeof window !== 'undefined' ? window.innerWidth : width
  return narrow ? view : Math.min(width, view || width)
}

type PadKey = 'paddingLeft' | 'paddingRight'

/** The room each element gives docks: its own padding, what was written last, and each dock's width. */
const pushes = new WeakMap<HTMLElement, Partial<Record<PadKey, { original: string; written: string; holders: Map<object, number> }>>>()

/** One dock's hold on an element's padding: the widest dock wins; the element's own padding comes back after the last. */
function holdPadding(el: HTMLElement, key: PadKey, holder: object, width: number): () => void {
  const sides = pushes.get(el) ?? {}
  pushes.set(el, sides)
  let entry = sides[key]
  if (!entry) {
    entry = { original: el.style[key], written: '', holders: new Map() }
    sides[key] = entry
  }
  const e = entry
  const write = () => {
    // The page changed it while a dock held it: that is its own padding now.
    if (e.written && el.style[key] !== e.written) e.original = el.style[key]
    e.written = `${Math.max(...e.holders.values())}px`
    el.style[key] = e.written
  }
  e.holders.set(holder, width)
  write()
  return () => {
    if (!e.holders.delete(holder)) return
    if (e.holders.size > 0) return write()
    // Given back only if it is still what a dock wrote: a change of the page's own stays.
    if (el.style[key] === e.written) el.style[key] = e.original
    delete sides[key]
  }
}

/**
 * Makes room for a dock (`dockPush`): pads the side of the page's element the dock sits on by the dock's width while
 * it shows. The element is looked up again as the page changes; several docks on one element take the widest; the
 * element's own padding comes back after the last, unless the page changed it meanwhile. Returns the stop.
 */
export function pushForDock(find: () => Element | null, side: 'left' | 'right', width: number): () => void {
  const key: PadKey = side === 'left' ? 'paddingLeft' : 'paddingRight'
  const holder = {}
  let el: HTMLElement | null = null
  let release: (() => void) | null = null
  const sync = () => {
    const now = find()
    const next = now instanceof HTMLElement ? now : null
    if (next === el) return
    release?.()
    el = next
    release = el ? holdPadding(el, key, holder, width) : null
  }
  sync()
  const changes = typeof MutationObserver === 'function' ? new MutationObserver(sync) : null
  changes?.observe(document.documentElement, { childList: true, subtree: true })
  return () => {
    changes?.disconnect()
    release?.()
    release = null
    el = null
  }
}

/** An sRGB colour's relative luminance (WCAG 2). */
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * A CSS colour as sRGB bytes, painted by the browser on a 1 × 1 canvas: any CSS colour (oklch, lab, color(), color-mix,
 * a name) comes out as bytes, which a computed style does not give (it keeps oklch as oklch). A colour that is not
 * opaque is read over white. Null where there is no document, or it is not a colour.
 */
export function rgbOf(colour: string): [number, number, number] | null {
  const hex = /^#?([0-9a-f]{6})$/i.exec(colour.trim())
  if (hex) {
    const n = Number.parseInt(hex[1]!, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  if (typeof document === 'undefined') return null
  const painted = paint(colour)
  if (painted !== undefined) return painted
  if (!document.body) return null
  // No canvas (a test's DOM): the computed style, which says rgb() for the colours it knows that way.
  const probe = document.createElement('span')
  probe.style.color = ''
  probe.style.color = colour
  if (!probe.style.color) return null
  probe.style.display = 'none'
  document.body.append(probe)
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color)
  probe.remove()
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/**
 * A CSS colour as sRGB bytes and its alpha (0 to 1): the browser's own reading, painted on a clear 1 × 1 canvas, else
 * a computed style that says rgb() or rgba(). Null where it cannot be read.
 */
export function rgbaOf(colour: string): [number, number, number, number] | null {
  const v = colour.trim()
  if (/^transparent$/i.test(v)) return [0, 0, 0, 0]
  const said = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/i.exec(v)
  if (said) {
    const a = said[4] === undefined ? 1 : Number(said[4]) / (said[5] ? 100 : 1)
    return [Math.round(Number(said[1])), Math.round(Number(said[2])), Math.round(Number(said[3])), Math.max(0, Math.min(1, a))]
  }
  if (typeof document === 'undefined') return null
  const painted = paintClear(v)
  if (painted !== undefined) return painted
  const rgb = rgbOf(v)
  return rgb ? [...rgb, 1] : null
}

/** `rgbaOf` on a clear canvas (no white under it), so the alpha is read; undefined where there is no canvas. */
function paintClear(colour: string): [number, number, number, number] | null | undefined {
  let ctx: CanvasRenderingContext2D | null = null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    return undefined
  }
  if (!ctx) return undefined
  ctx.fillStyle = '#000000'
  ctx.fillStyle = colour
  const first = ctx.fillStyle
  ctx.fillStyle = '#ffffff'
  ctx.fillStyle = colour
  if (first !== ctx.fillStyle) return null
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return [r!, g!, b!, a! / 255]
}

/** A colour with alpha laid over an opaque one: what the eye sees. */
export function over([r, g, b, a]: [number, number, number, number], [ur, ug, ub]: readonly number[]): [number, number, number] {
  const mix = (c: number, u: number) => Math.round(c * a + u! * (1 - a))
  return [mix(r, ur!), mix(g, ug!), mix(b, ub!)]
}

/** The colour painted on a 1 × 1 canvas over white; null for what is not a colour; undefined where there is no canvas. */
function paint(colour: string): [number, number, number] | null | undefined {
  let ctx: CanvasRenderingContext2D | null = null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    return undefined
  }
  if (!ctx) return undefined
  // A value the canvas does not take leaves fillStyle as it was: two different starting colours tell it apart.
  ctx.fillStyle = '#000000'
  ctx.fillStyle = colour
  const first = ctx.fillStyle
  ctx.fillStyle = '#ffffff'
  ctx.fillStyle = colour
  if (first !== ctx.fillStyle) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 1, 1)
  ctx.fillStyle = colour
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r!, g!, b!]
}

/** The launcher's label and focus ring on its colour: white or black, whichever reads better (white where unknown). */
export function inkOn(colour: string): '#ffffff' | '#000000' {
  const rgb = rgbOf(colour)
  if (!rgb) return '#ffffff'
  const l = luminance(rgb)
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000'
}

/** The docked box's style: full height under its top, on its edge, never wider than the window (all of it on a phone). */
export function dockStyle(side: 'left' | 'right', width: number, top: number, narrow: boolean, zIndex: string | number): Record<string, string> {
  const edge = side === 'left' ? 'borderRight' : 'borderLeft'
  return {
    position: 'fixed',
    top: `${top}px`,
    bottom: '0',
    [side]: '0',
    width: narrow ? '100vw' : `${width}px`,
    maxWidth: '100vw',
    // The edge line is inside the width asked for.
    boxSizing: 'border-box',
    zIndex: String(zIndex),
    boxShadow: side === 'left' ? '8px 0 32px rgba(0, 0, 0, 0.12)' : '-8px 0 32px rgba(0, 0, 0, 0.12)',
    [edge]: narrow ? '0' : '1px solid rgba(0, 0, 0, 0.08)',
    overflow: 'hidden',
  }
}

/**
 * 0.9.0: on a phone (640 px or narrower) a side panel, a split and full screen would all fill the screen, so
 * the chat offers one view: full screen, the conversation alone, with no switch and no way "back" to another view
 * (Close closes). The page's own choice of view is kept for when the window widens. Where full screen is not among
 * the views allowed, the dock stays (the whole width), and a split shows the conversation alone. What is shown is
 * what `data-ds-chat-mode` and `data-ds-chat-layout` say.
 */
export function shownView(
  mode: ChatMode,
  layout: ChatLayout,
  views: readonly ChatView[] | undefined,
  narrow: boolean,
): { mode: ChatMode; layout: ChatLayout; views: readonly ChatView[] | undefined; phone: boolean } {
  if (!narrow || mode === 'inline' || mode === 'panel') return { mode, layout, views, phone: false }
  if (fullScreenAllowed(views)) return { mode: 'fullscreen', layout: 'conversation', views: ['fullscreen'], phone: true }
  return { mode, layout: 'conversation', views, phone: false }
}

/** The `ds:set-mode` for a phone's one view: full screen with no way back to another view. */
export function phoneModeCommand(command: SetModeCommand): SetModeCommand {
  const { exitTo: _exitTo, exitPlace: _exitPlace, ...rest } = command as SetModeCommand & { exitTo?: unknown; exitPlace?: unknown }
  return rest as SetModeCommand
}

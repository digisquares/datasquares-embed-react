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
export function setModeCommand(mode: ChatMode, layout: ChatLayout, before: ChatPlaceBefore, views: readonly ChatView[] | undefined): SetModeCommand {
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
  }
}

/**
 * Where a request from the chat goes when it names a place: full screen's way back is the place and layout it was
 * entered from (a 0.5 chat, told `panel` for a dock, asks for `panel`: that is the dock).
 */
export function requestedPlace(requested: Exclude<ChatMode, 'fullscreen'>, current: ChatMode, before: ChatPlaceBefore): ChatPlaceBefore {
  if (current === 'fullscreen' && (requested === before.mode || (requested === 'panel' && before.mode === 'docked'))) return before
  return { mode: requested, layout: 'conversation' }
}

/**
 * Where a chat that starts in full screen goes back to: the place you named first (`defaultMode`, inline or docked),
 * else the dock when the person may pick the side panel, else a panel.
 */
export function startedFullScreenBack(defaultMode: ChatMode | undefined, views: readonly ChatView[] | undefined): ChatPlaceBefore['mode'] {
  if (defaultMode === 'inline' || defaultMode === 'docked') return defaultMode
  return views?.includes('side') ? 'docked' : 'panel'
}

/** The dock's edge and width, and what it sits under. */
export interface DockOptions {
  side: 'left' | 'right'
  width: number
  /** The top bar's height in px, or the element the dock sits under (its bottom edge, followed as the page moves). */
  top: number | Element | null
}

/** The default dock width, px. */
export const DEFAULT_DOCK_WIDTH = 420

/** A dock `top` from an attribute: a number of px, else a CSS selector of the element to sit under. */
export function dockTopOf(value: string | null, doc: Document): number | Element | null {
  if (!value) return null
  const t = value.trim()
  if (/^\d+(\.\d+)?(px)?$/.test(t)) return Number.parseFloat(t)
  try {
    return doc.querySelector(t)
  } catch {
    return null
  }
}

/**
 * Follows the bottom edge of the element a dock sits under (it may scroll away, or grow), and calls `onTop` with the
 * px the dock starts at (0 when the element is gone or above the window). A number is told once. Returns the stop.
 */
export function watchDockTop(top: number | Element | null, onTop: (px: number) => void): () => void {
  if (top === null || typeof top === 'number') {
    onTop(Math.max(0, top ?? 0))
    return () => {}
  }
  const el = top
  let frame = 0
  const measure = () => {
    frame = 0
    const bottom = el.isConnected ? el.getBoundingClientRect().bottom : 0
    onTop(Math.max(0, Math.round(bottom)))
  }
  const later = () => {
    if (frame) return
    frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : (setTimeout(measure, 16) as unknown as number)
  }
  measure()
  window.addEventListener('resize', later)
  window.addEventListener('scroll', later, { capture: true, passive: true })
  const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(later) : null
  seen?.observe(el)
  return () => {
    window.removeEventListener('resize', later)
    window.removeEventListener('scroll', later, { capture: true })
    seen?.disconnect()
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
  }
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
    zIndex: String(zIndex),
    boxShadow: side === 'left' ? '8px 0 32px rgba(0, 0, 0, 0.12)' : '-8px 0 32px rgba(0, 0, 0, 0.12)',
    [edge]: narrow ? '0' : '1px solid rgba(0, 0, 0, 0.08)',
    overflow: 'hidden',
  }
}

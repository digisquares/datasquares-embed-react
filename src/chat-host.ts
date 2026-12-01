/**
 * The chat with a thin host (0.7), shared by `<DataSquaresChat>` and `<datasquares-chat>`: the words the chat shows
 * for your page (its loading and error states, and your line beside a limit), and who opens and closes it.
 *
 * Your page owns the opening when it draws its own launcher and says whether the chat is open (`launcher={false}` with
 * `open` or `onOpenChange`; `launcher="false"` on the element). Then:
 *   - the chat is hidden in any view while it is not open (in 0.6, `open` only folded a panel or a dock);
 *   - its heading has a Close in every view, which closes it (`onOpenChange(false)`);
 *   - Esc closes it in the dock, and in the view it was opened in (`closeOnEscape`, on by default then);
 *   - `openView` names the view every opening starts in.
 */
import type { EmbedError } from './frame-channel.js'
import { TokenShapeError } from './frame-channel.js'
import { EMBED_PROTOCOL_VERSION, type ChatHostTexts, type SetTextsCommand } from './protocol.js'

/**
 * The words the chat shows for your page. The limit lines are shown by the chat beside its own sentence when a limit
 * stops a question; the others are its loading and error states, drawn over the frame until the chat speaks.
 */
export interface ChatTexts extends ChatHostTexts {
  /** While the chat opens (default "Opening Ask AI…"). */
  loading?: string
  /** It could not start, for any reason without words of its own (default "Ask AI could not start. Try again in a moment."). */
  error?: string
  /** It never answered (default "Ask AI did not answer. Check the connection and try again."). */
  timeout?: string
  /** It may not be shown here (a site not allowed, no Ask AI for the person; default "Ask AI isn't available here."). */
  forbidden?: string
  /** The person's session ended and no new token came (default "This chat has ended. Try again to start it again."). */
  expired?: string
  /** The error state's buttons (default "Try again", "Close"). */
  tryAgain?: string
  close?: string
}

/**
 * 0.8: the loading and error states' Close: where the chat's heading draws its own Close once it loads (8 px from the
 * top, 12 px from the right, a 44 px target, a 20 px icon in the text colour), so it does not move or change then.
 */
export const STATE_CLOSE = { top: 8, right: 12, icon: 20 } as const

export const DEFAULT_TEXTS: Required<Omit<ChatTexts, keyof ChatHostTexts>> = {
  loading: 'Opening Ask AI…',
  error: 'Ask AI could not start. Try again in a moment.',
  timeout: 'Ask AI did not answer. Check the connection and try again.',
  forbidden: "Ask AI isn't available here.",
  expired: 'This chat has ended. Try again to start it again.',
  tryAgain: 'Try again',
  close: 'Close',
}

/** The longest line the chat takes from your page (a sentence or two). */
export const MAX_TEXT_CHARS = 300

const LIMIT_KEYS = ['creditsUsedUp', 'personBudgetReached', 'rateLimited'] as const
const TEXT_KEYS = [...LIMIT_KEYS, 'loading', 'error', 'timeout', 'forbidden', 'expired', 'tryAgain', 'close'] as const

/** Your texts, each kept when it is text of 1 to 300 characters (trimmed). */
export function boundedTexts(texts: unknown): ChatTexts {
  const out: ChatTexts = {}
  if (!texts || typeof texts !== 'object') return out
  for (const key of TEXT_KEYS) {
    const v = (texts as Record<string, unknown>)[key]
    if (typeof v === 'string' && v.trim() && v.trim().length <= MAX_TEXT_CHARS) out[key] = v.trim()
  }
  return out
}

/** Texts from an attribute: a JSON object; nothing when it is not one. */
export function textsOf(attribute: string | null): ChatTexts {
  if (!attribute) return {}
  try {
    return boundedTexts(JSON.parse(attribute))
  } catch {
    return {}
  }
}

/** The `ds:set-texts` that tells the chat your limit lines; null when you gave none. */
export function setTextsCommand(texts: ChatTexts, sentBefore = false): SetTextsCommand | null {
  const limits: ChatHostTexts = {}
  for (const key of LIMIT_KEYS) if (texts[key]) limits[key] = texts[key]
  // None now: nothing to say, unless lines were sent before (an empty list takes them away).
  return Object.keys(limits).length > 0 || sentBefore ? { type: 'ds:set-texts', version: EMBED_PROTOCOL_VERSION, texts: limits } : null
}

/** The errors JavaScript and the browser raise themselves: their messages are written for developers, not people. */
function isTechnical(e: Error): boolean {
  return (
    e instanceof TypeError ||
    e instanceof SyntaxError ||
    e instanceof RangeError ||
    e instanceof ReferenceError ||
    e instanceof EvalError ||
    e instanceof URIError ||
    (typeof DOMException !== 'undefined' && e instanceof DOMException) ||
    e.name === 'AbortError'
  )
}

/**
 * What the error state says. A sentence your `getToken` threw is shown as it is (an `Error` with a message of 1 to 300
 * characters: write it for the person; the element's token route's JSON `message` on a 4xx). The errors JavaScript and
 * the browser raise (a failed fetch's "Failed to fetch", JSON that does not parse) and the package's own complaints are
 * not. Else the words for the kind of error, yours when you gave them.
 */
export function errorText(error: EmbedError, texts: ChatTexts): string {
  const cause = error.cause
  if (
    error.kind === 'invalid' &&
    cause instanceof Error &&
    !isTechnical(cause) &&
    !(cause instanceof TokenShapeError) &&
    cause.message.trim() &&
    cause.message.trim().length <= MAX_TEXT_CHARS
  ) {
    return cause.message.trim()
  }
  if (error.kind === 'timeout') return texts.timeout ?? DEFAULT_TEXTS.timeout
  if (error.kind === 'forbidden') return texts.forbidden ?? DEFAULT_TEXTS.forbidden
  if (error.kind === 'expired') return texts.expired ?? DEFAULT_TEXTS.expired
  return texts.error ?? DEFAULT_TEXTS.error
}

/** Whether the keyboard is in the chat's box, or nowhere on your page (so Esc is the chat's, not one of your fields'). */
export function keyboardIsOurs(box: Element | null): boolean {
  const active = document.activeElement
  if (!active || active === document.body || active === document.documentElement) return true
  return box?.contains(active) === true
}

/**
 * 0.9.0: full screen is a modal dialog, so the page under it is out of reach: every part of the page beside the
 * chat (each sibling of the chat and of its ancestors, up to the body) is made `inert` while it shows, so Tab stays in
 * the chat and a screen reader reads only it. Parts the page had made inert itself are left as they were. Returns the
 * way back. Two chats full screen at once: only the last one shown is live, and the one under it is live again when
 * it goes.
 */
export function inertBeside(keep: Element): () => void {
  const top = fullScreens.at(-1)
  if (top) {
    top.undo?.()
    top.undo = null
  }
  const entry: { keep: Element; undo: (() => void) | null } = { keep, undo: inertAround(keep) }
  fullScreens.push(entry)
  return () => {
    const at = fullScreens.indexOf(entry)
    if (at < 0) return
    fullScreens.splice(at, 1)
    entry.undo?.()
    entry.undo = null
    const next = fullScreens.at(-1)
    if (at === fullScreens.length && next && next.keep.isConnected && !next.undo) next.undo = inertAround(next.keep)
  }
}

/**
 * Full screen: the page behind does not scroll. One lock for every chat shown full screen: the page's own overflow is
 * kept when the first locks and given back when the last lets go, in whatever order they close. Returns the release.
 */
export function lockPageScroll(): () => void {
  if (scrollLocks++ === 0) {
    pageOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--scrollLocks === 0) document.body.style.overflow = pageOverflow
  }
}
let scrollLocks = 0
let pageOverflow = ''

/** The full screen chats shown, the last on top. */
const fullScreens: Array<{ keep: Element; undo: (() => void) | null }> = []

function inertAround(keep: Element): () => void {
  const changed: Element[] = []
  let node: Element | null = keep
  while (node && node.parentElement && node !== node.ownerDocument.body) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node || sibling.hasAttribute('inert') || /^(SCRIPT|STYLE|LINK|TEMPLATE|META)$/.test(sibling.tagName)) continue
      sibling.setAttribute('inert', '')
      changed.push(sibling)
    }
    node = node.parentElement
  }
  return () => {
    for (const el of changed) el.removeAttribute('inert')
  }
}

/**
 * 0.9.0: run `fn` once the host page is idle (its own work first), at the latest after `ms`; returns a cancel. Where
 * the browser has no idle callback, after a short delay.
 */
export function whenIdle(fn: () => void, ms = 2000): () => void {
  const w = typeof window !== 'undefined' ? (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }) : null
  if (!w) return () => {}
  if (typeof w.requestIdleCallback === 'function' && typeof w.cancelIdleCallback === 'function') {
    const id = w.requestIdleCallback(fn, { timeout: ms })
    return () => w.cancelIdleCallback!(id)
  }
  const t = setTimeout(fn, 300)
  return () => clearTimeout(t)
}

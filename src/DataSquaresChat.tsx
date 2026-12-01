'use client'
/**
 * <DataSquaresChat> — the DataSquares AI chat in your page: the same chat as DataSquares' own, running in a DataSquares
 * frame, answering from the dashboards and reports each person's signed token names (one of them, or the embed app's
 * menu: all of its dashboards and reports), under their own row rules and the app's AI budgets. A standalone chat (a
 * `chat` token, the app's setting, or `standalone`) is the analyst alone: it answers from the data models the app names.
 *
 * ── Where it sits, switchable at any time ───────────────────────────────
 *   - `inline`: it fills a box of your page (`height`).
 *   - `panel` (the default): a launcher button in a corner opens a floating panel; on a narrow screen the panel is a
 *     sheet from the bottom. The chat's own Minimize folds it back to the launcher.
 *   - `docked` (0.6): a full-height panel on the right or left edge (`dockSide`, `dockWidth`), under your top bar
 *     (`dockTop`: its height, or the element to sit under); your page stays usable beside it. The chat's Close folds
 *     it (`onOpenChange(false)`). `launcher={false}`: your page draws its own launcher, and none of ours shows.
 *   - `fullscreen`: it covers the window; the chat's Exit and Esc go back to where it came from.
 * The frame is the same one in every mode, so a conversation carries on across a switch. In `panel` and `docked` mode
 * the frame loads when the chat first opens, and stays loaded (hidden) while it is folded.
 *
 * ── How it is laid out, and the named views (0.6) ───────────────────────
 * `layout`: the conversation alone, or `split` — the conversation beside the result canvas, where the chat is wide
 * enough (else the conversation alone, until there is room). Three named views pair a place with a layout: `side`
 * (docked), `fullscreen` and `split` (full screen, split). `views` lists those the person may pick in the chat's
 * heading (one switch); `view` / `defaultView`, `onViewChange` and `setView()` are yours.
 *
 * ── Your page owns the opening (0.7) ────────────────────────────────────
 * With your own launcher (`launcher={false}` with `open` or `onOpenChange`), the chat is hidden in any view while it is
 * not open, has a Close in every view, and Esc closes it in the dock and in the view it was opened in
 * (`closeOnEscape`). `openView` names the view every opening starts in. `texts` are your words: the loading and error
 * states the chat draws itself, and your line beside a limit. `identity` changing starts the chat from nothing.
 *
 * `mode`, `layout`, `view` and `open` may be controlled (with `onModeChange` / `onLayoutChange` / `onViewChange` /
 * `onOpenChange`, which hear the person's own switches in the chat), or left to the component (`defaultMode`,
 * `defaultLayout`, `defaultView`, `defaultOpen`). A `view` wins over `mode` and `layout`.
 *
 * ── The same channel as <DataSquaresEmbed> ─────────────────────────────
 * Messages are pinned to this iframe's window and the DataSquares origin of `baseUrl`; commands wait until the chat
 * listens; the person's signed token is handed over when the chat asks (`getToken`, the same server route as the
 * embed's), never in a URL; a chat that never speaks is `timeout` (frame-bridge.ts).
 *
 * ── What the person is looking at ───────────────────────────────────────
 * `context` (or `setContext()`) tells the chat which menu item the person is on, a card, the filters they have on, a
 * short note: each question carries it, and the chat shows it on a chip the person can set aside. With
 * `<DataSquaresEmbed>` beside it, pass its `onItemChange` and `onFilterChange` along. A hint, never access.
 *
 * ── What you hear ───────────────────────────────────────────────────────
 * Each answer (`onAnswer`, with the follow-ups it offers and the charts and tables it showed, as data), each rating (`onFeedback`: helpful or not, why, and the
 * person's note, which only you get), each follow-up or suggestion picked (`onFollowUp`), each conversation change and
 * each limit reached (with what is left and when it comes back, when the chat says), and the organization running low
 * on AI credits (`creditsLow` on an answer).
 */
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react'
import {
  CHAT_CONTEXT_LIMITS,
  CHAT_VIEWS,
  EMBED_PROTOCOL_VERSION,
  MAX_CHAT_QUESTION_CHARS,
  boundedChatCharts,
  boundedChatTables,
  boundedCreditsLow,
  chatLimitExtras,
  chatViewOf,
  chatViewsOf,
  isChatView,
  type ChatChart,
  type ChatContext,
  type ChatCreditsLow,
  type ChatFeedbackReason,
  type ChatLayout,
  type ChatMode,
  type ChatTable,
  type ChatView,
  type EmbedInMessage,
  type EmbedMenuItem,
  type EmbedOutMessage,
} from './protocol.js'
import { buildChatUrl, chatDownloadsOf, chatDownloadsProblem, embedOrigin as originOf, type ChatDownload, type EmbedFont } from './urls.js'
import { DEV, isInsecureRemote, warnOnce } from './dev.js'
import { boundedTexts, errorText, keyboardIsOurs, setTextsCommand, type ChatTexts } from './chat-host.js'
import { ChatState } from './ChatState.js'
import { DEFAULT_LOAD_TIMEOUT_MS, useFrameBridge, type EmbedError, type EmbedStatus } from './frame-bridge.js'
import {
  DEFAULT_DOCK_WIDTH,
  dockStyle,
  dockedWidth,
  fullScreenAllowed,
  inkOn,
  layoutForMode,
  setDockVariables,
  splitWidthOf,
  pushForDock,
  requestedPlace,
  selectorFinder,
  setModeCommand,
  startedFullScreenBack,
  watchDockTop,
  type ChatDock,
  type ChatPlaceBefore,
  type DockTopSource,
} from './chat-views.js'

export type { ChatDock } from './chat-views.js'
export type { ChatTexts } from './chat-host.js'
export type { ChatChart, ChatColumnFormat, ChatContext, ChatCreditsLow, ChatDateGrain, ChatFeedbackReason, ChatLayout, ChatMode, ChatTable, ChatView, ChatVisualSource } from './protocol.js'

/** What a docked chat sits under: the top bar's height in px, a CSS selector of it, the element, or a ref to it. */
export type ChatDockTop = number | string | Element | RefObject<Element | null> | null

/** An element of your page, as a CSS selector, the element, or a ref to it. */
export type ChatPageElement = string | Element | RefObject<Element | null> | null

/** What `onReady` hears: the menu the chat asks about (empty when it asks about one dashboard or report). */
export interface ChatReadyInfo {
  items: EmbedMenuItem[]
}

/** A finished answer, as the chat kept it (`blocked`: it was withheld). */
export interface ChatAnswer {
  question: string
  answer: string
  conversationId: string | null
  blocked: boolean
  /** The follow-up questions it offers. */
  followUps: string[]
  /** Its number in the conversation (0 first), as `onFeedback` names it; null when it was not kept. */
  answerIndex: number | null
  /** The charts it showed, as data (present only when it showed one): drawn from the server's own rows. */
  charts?: ChatChart[]
  /** The tables it showed, as data (present only when it showed one). */
  tables?: ChatTable[]
  /**
   * The person's organization is running low on AI credits: whole credits left and the chat's line (present only then,
   * on each answer while it is low). The chat shows its line once a session, with no figure: the figure is yours to show.
   */
  creditsLow?: ChatCreditsLow
}

/** The person rated an answer. */
/**
 * The person rated an answer. One event each time the rating changes: *not helpful* and then its reason arrive as two
 * events for the same answer, so key them by `conversationId` and `answerIndex` (the latest stands).
 */
export interface ChatFeedback {
  conversationId: string
  answerIndex: number
  rating: 'up' | 'down'
  /** Why it was not helpful (a `down` rating). */
  reason: ChatFeedbackReason | null
  /** What the person typed about it. Only you get it: DataSquares keeps the rating and the reason, never the note. */
  note: string | null
}

/**
 * The person added a chart or a table of an answer to a dashboard of theirs (a chat for people of your own company,
 * where the embed app allows it). The card is made by DataSquares from the query it ran for the answer.
 */
export interface ChatSaved {
  conversationId: string
  answerIndex: number
  /** The chart's or the table's title: the new card's name. */
  title: string
  dashboardId: string
  dashboardName: string
}

/** The person picked a question instead of typing it. */
export interface ChatFollowUp {
  conversationId: string | null
  question: string
  /** `follow-up`: offered under an answer; `suggestion`: one of the questions to start with. */
  source: 'follow-up' | 'suggestion'
}

/** One of the embed app's monthly budgets or hourly limits stopped a question: the person's, or their organization's. */
export interface ChatLimit {
  code: 'EMBED_AI_BUDGET_REACHED' | 'EMBED_AI_RATE_LIMITED'
  scope: 'person' | 'tenant' | null
  message: string
  /** A budget: whole credits left (0 at a stop). Absent on an hourly limit, and from a chat that does not say it. */
  left?: number
  /** A budget whose monthly amount comes back: when (an ISO 8601 instant). Absent when nothing comes back by itself. */
  resetsAt?: string
}

export interface DataSquaresChatProps {
  /** Your DataSquares app URL, e.g. `https://app.datasquares.ai`. */
  baseUrl: string
  /**
   * Returns a short-lived token YOUR server signed for the current person with your embed app's key — the same route
   * as `<DataSquaresEmbed>`'s. Its `content` decides what the chat asks about: one dashboard or report, the app's
   * menu, or the chat alone (`{ type: 'chat' }`: the analyst, over the app's data models). The token's role must be
   * `viewer_ai`, and the app's Ask AI on.
   */
  getToken: () => Promise<string>
  /** Where the chat sits now (controlled; pair with `onModeChange`). */
  mode?: ChatMode
  /** Where the chat sits first, when neither `mode` nor a view says (default `panel`). */
  defaultMode?: ChatMode
  /** The mode changed: the person's own switch in the chat, or `setMode` / `setView`. */
  onModeChange?: (mode: ChatMode) => void
  /** 0.6: how the chat is laid out now (controlled; pair with `onLayoutChange`): the conversation alone, or `split`. */
  layout?: ChatLayout
  /** 0.6: how it is laid out first (default `conversation`). */
  defaultLayout?: ChatLayout
  onLayoutChange?: (layout: ChatLayout) => void
  /** 0.6: the named view shown now (controlled; pair with `onViewChange`). Wins over `mode` and `layout`. */
  view?: ChatView
  /** 0.6: the named view shown first. Wins over `defaultMode` and `defaultLayout`. */
  defaultView?: ChatView
  /**
   * 0.6: the view changed (the person picked one in the chat's switch, went back from full screen, or `setView`): keep
   * it to open the chat the same way next time. Null: neither docked, full screen nor split (an inline box or a panel).
   */
  onViewChange?: (view: ChatView | null) => void
  /**
   * 0.6: the views the person may pick in the chat's heading, in that order (one switch). Not set: no switch, and the
   * chat's own Full screen control as in 0.5. An empty list: no switch and no Full screen control.
   */
  views?: readonly ChatView[]
  /** `panel` and `docked`: whether the chat is open (controlled; pair with `onOpenChange`). */
  open?: boolean
  /** `panel` and `docked`: open it at first (default false: the launcher shows). */
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * 0.6: `panel` and `docked`: show our launcher while the chat is folded (default true). False: draw your own. 0.7: with
   * `open` or `onOpenChange` too, your page owns the opening: the chat is hidden in any view while not open, and has a
   * Close in every view.
   */
  launcher?: boolean
  /**
   * 0.7: the view every opening starts in (`open` going from false to true, `setOpen(true)`, our launcher), and the
   * first one if the chat starts open. In between, the person's switches stand. Without it, a chat opens where it was.
   */
  openView?: ChatView
  /**
   * 0.7: Esc closes the chat: in a panel or the dock, when the keyboard is in the chat or nowhere on your page (never in
   * one of your fields), and in the view it was opened in; in another view over the window, Esc goes back as before.
   * Default: on when your page owns the opening (`launcher={false}` with `open` or `onOpenChange`).
   */
  closeOnEscape?: boolean
  /**
   * 0.7: your words. `creditsUsedUp`, `personBudgetReached` and `rateLimited` are shown by the chat beside its own
   * sentence when a limit stops a question; `loading`, `error`, `timeout`, `forbidden`, `expired`, `tryAgain` and
   * `close` are its loading and error states. 300 characters each.
   */
  texts?: ChatTexts
  /** 0.7: who the chat is for (any text, such as the signed-in person's id): when it changes, the chat starts from nothing with a new token. */
  identity?: string
  /**
   * 0.7: the downloads offered on each chart and table ("Download as Excel", "Download as PDF"), within what the embed app
   * allows — it can only narrow: `false` offers none, `['pdf']` only PDF. Not set: what the app allows (off unless its
   * administrator turned downloads on).
   */
  downloads?: false | readonly ChatDownload[]
  /** 0.6: `docked`: the edge it docks to (default: `position`'s side, else right). */
  dockSide?: 'left' | 'right'
  /** 0.6: `docked`: its width in px (default 420; never more than the window, all of it on a phone). */
  dockWidth?: number
  /**
   * 0.8: the split view's width in px, docked on the same edge (default twice `dockWidth`). It never covers the
   * window: a quarter of it (at least 320 px) stays your page's; never narrower than `dockWidth`.
   */
  splitWidth?: number
  /**
   * 0.6: `docked`: what it sits under, so your top bar stays in reach — the bar's height in px, or the bar itself (a CSS
   * selector, the element, or a ref to it), whose bottom edge it follows. Default: the top of the window.
   */
  dockTop?: ChatDockTop
  /**
   * 0.6: `docked`: the element of your page to make room in (its padding on the dock's side becomes the dock's width
   * while the dock is open, and goes back after; not on a phone, where the dock takes the whole width). Without it the
   * dock sits over the part of your page under it; `onDockChange` says where, for a layout of your own.
   */
  dockPush?: ChatPageElement
  /** 0.6: the dock's place on the page while it shows (`{ side, width, top }`), and null when it does not. */
  onDockChange?: (dock: ChatDock | null) => void
  /** A menu token: `view` keeps the chat on the item the session opens (`item`); default the whole menu. */
  scope?: 'view' | 'menu'
  /** A menu token: the item the session opens (its content id). */
  item?: string
  /**
   * The analyst alone (default false): the chat answers only from the app's data models, never from its dashboards and
   * reports. Only narrows: without it, the app's own setting decides (and a `chat` token is always standalone).
   */
  standalone?: boolean
  /** The chat's heading (default "Ask AI"). */
  title?: string
  /** What the empty chat says. */
  greeting?: string
  /** The question field's placeholder. */
  placeholder?: string
  /** Up to four questions to start with (default: questions about the menu's first items). */
  suggestions?: readonly string[]
  /** One of the person's earlier conversations to open first (its id, from `onConversationChange`). */
  conversation?: string
  /**
   * What the person is looking at in your page (the menu item, a card, their filters, a note); each question carries it.
   * Compared by its contents; null clears it. `setContext()` does the same imperatively.
   */
  context?: ChatContext | null
  /** `light`, `dark`, or `auto` (follows the viewer's system); omit for the embed app's look. */
  theme?: 'light' | 'dark' | 'auto'
  /** Your brand colour: hex without the hash, or any CSS colour. Also the launcher's. */
  primaryColor?: string
  /** Your logo (https), in the chat's heading. The "Powered by DataSquares" credit always shows. */
  logoUrl?: string
  /** `default`, `transparent` (your page shows through), or a colour as hex. */
  background?: string
  font?: EmbedFont
  /** The launcher's words (default "Ask AI"). */
  launcherLabel?: string
  /** Where the launcher and the panel sit (default `bottom-right`). */
  position?: 'bottom-right' | 'bottom-left'
  /** The panel's size in px (default 400 × 600; never more than the window). */
  panelWidth?: number
  panelHeight?: number
  /** `inline` mode: the box's height (default 600). */
  height?: number | string
  /** The stacking order of the launcher, the panel and full screen (default 2147483000). */
  zIndex?: number
  /** How long after the frame loads the chat may stay silent before `onError` hears `timeout` (default 15000; 0: off). */
  loadTimeoutMs?: number
  /** Shown over the frame while the chat loads (0.7: default the chat's own "Opening Ask AI…"; null: nothing). */
  loadingFallback?: ReactNode
  /**
   * Shown over the frame when the chat fails; a function receives the error and `retry`. 0.7: default the chat's own
   * state, with the sentence your getToken threw (an Error's message), Try again and, where it can close, Close; null:
   * nothing.
   */
  errorFallback?: ReactNode | ((error: EmbedError, retry: () => void) => ReactNode)
  /** On the box that holds the frame (every mode). */
  className?: string
  style?: CSSProperties
  /** Accessible name for the iframe (default "DataSquares AI chat"). */
  frameTitle?: string
  /** The chat is ready to answer; with a menu token, the menu it asks about. */
  onReady?: (info: ChatReadyInfo) => void
  /** An answer is finished. */
  onAnswer?: (answer: ChatAnswer) => void
  /** The chat shows another conversation (a new one: null until its first answer). */
  onConversationChange?: (conversationId: string | null) => void
  /** A budget or an hourly limit of the embed app's stopped a question; the chat says so in its own words. */
  onLimitReached?: (limit: ChatLimit) => void
  /** The person rated an answer (helpful or not, why, and their note). */
  onFeedback?: (feedback: ChatFeedback) => void
  /** The person added a chart or a table of an answer to a dashboard of theirs. */
  onSaved?: (saved: ChatSaved) => void
  /** The person picked a follow-up under an answer, or one of the suggestions. */
  onFollowUp?: (pick: ChatFollowUp) => void
  /** The chat could not start (a bad token, a site not allowed, no Ask AI: `forbidden`), never spoke, or getToken failed. */
  onError?: (error: EmbedError) => void
  onStatusChange?: (status: EmbedStatus) => void
}

export interface DataSquaresChatHandle {
  /** Ask a question as if the person had typed it (a folded panel opens). Waits until the chat listens. */
  ask: (question: string) => void
  /** Start a new conversation. */
  newConversation: () => void
  /** Open one of the person's earlier conversations. */
  openConversation: (conversationId: string) => void
  /** Show the chat in another place (inline and full screen keep the layout; a panel or a dock shows the conversation). */
  setMode: (mode: ChatMode) => void
  /** 0.6: show one of the named views (any of the three, whether or not the person may pick it). */
  setView: (view: ChatView) => void
  /** Tell the chat what the person is looking at (null: nothing). Each question carries it until the next. */
  setContext: (context: ChatContext | null) => void
  /** `panel` and `docked`: open or fold the chat. */
  setOpen: (open: boolean) => void
  /** Load the chat again from the start (a new token). */
  reload: () => void
}

/** An element of the page, found when needed: a selector looked up again each time, an element, a ref's element. */
function finderOf(target: Exclude<ChatPageElement, null> ): () => Element | null {
  if (typeof target === 'string') return selectorFinder(target, document)
  if (typeof Element !== 'undefined' && target instanceof Element) return () => target
  return () => (target as RefObject<Element | null>).current ?? null
}

/** The views a host allows, from its prop (undefined: none named). */
const views0 = (list: readonly ChatView[] | undefined) => (list === undefined ? undefined : chatViewsOf(list))

/** A dock's `top` as watchDockTop takes it. */
function dockTarget(top: ChatDockTop | undefined): DockTopSource {
  if (top === undefined || top === null) return null
  if (typeof top === 'number') return Number.isFinite(top) ? top : null
  return finderOf(top)
}

/** Commands of these kinds replace a waiting one of the same kind. */
const LAST_WINS: ReadonlySet<EmbedInMessage['type']> = new Set(['ds:set-mode', 'ds:open-conversation', 'ds:new-conversation', 'ds:set-context', 'ds:set-texts'])
/** What the page needs to draw itself, sent again when it loads itself again (0.8). */
const CHAT_RESEND: ReadonlySet<EmbedInMessage['type']> = new Set(['ds:set-mode', 'ds:set-context', 'ds:set-texts'])

/** A context within the chat's bounds: what is past them is left out (and, in development, said). */
function boundedContext(c: ChatContext | null, warn: (text: string) => void): ChatContext | null {
  if (!c) return null
  const out: ChatContext = {}
  const L = CHAT_CONTEXT_LIMITS
  const text = (key: 'itemId' | 'cardId' | 'note' | 'label', max: number) => {
    const v = c[key]
    if (typeof v !== 'string' || !v.trim()) return
    if (v.length > max) warn(`setContext(): ${key} is at most ${max} characters; it was left out.`)
    else out[key] = v
  }
  text('itemId', L.itemId)
  text('cardId', L.cardId)
  text('note', L.note)
  text('label', L.label)
  if (Array.isArray(c.filters) && c.filters.length > 0) {
    const ok = c.filters.filter((f) => f && typeof f.fieldId === 'string' && f.fieldId && typeof f.operator === 'string' && f.operator)
    if (ok.length < c.filters.length) warn('setContext(): a filter needs a fieldId and an operator; those without were left out.')
    if (ok.length > L.filters) warn(`setContext(): at most ${L.filters} filters; the rest were left out.`)
    if (ok.length > 0) out.filters = ok.slice(0, L.filters)
  }
  return out
}

const NARROW = '(max-width: 640px)'

const onResize = (change: () => void) => {
  window.addEventListener('resize', change)
  return () => window.removeEventListener('resize', change)
}
const SERVER_WIDTH = 1280

/**
 * The window's width, kept as it resizes. A server render assumes 1280, and so does hydrating it (React reads the
 * server's value first, then the window's): the first render matches the server's HTML, then the width corrects itself.
 */
function useViewportWidth(): number {
  return useSyncExternalStore(onResize, () => window.innerWidth, () => SERVER_WIDTH)
}

const narrowQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null)
const onNarrowChange = (change: () => void) => {
  const mql = narrowQuery()
  mql?.addEventListener?.('change', change)
  return () => mql?.removeEventListener?.('change', change)
}

/** Whether the window is phone-narrow (never in a server render and its hydration, nor where there is no matchMedia). */
function useNarrow(): boolean {
  return useSyncExternalStore(onNarrowChange, () => narrowQuery()?.matches ?? false, () => false)
}

const cssColour = (c: string | undefined, fallback: string) => (!c ? fallback : /^[0-9a-f]{3,8}$/i.test(c) ? `#${c}` : c)

function Sparkle() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z" />
    </svg>
  )
}

export const DataSquaresChat = forwardRef<DataSquaresChatHandle, DataSquaresChatProps>(function DataSquaresChat(props, ref) {
  const {
    baseUrl,
    getToken,
    defaultMode = 'panel',
    defaultOpen = false,
    scope,
    item,
    standalone = false,
    title,
    greeting,
    placeholder,
    suggestions,
    conversation,
    theme,
    primaryColor,
    logoUrl,
    background,
    font,
    launcherLabel = 'Ask AI',
    position = 'bottom-right',
    panelWidth = 400,
    panelHeight = 600,
    height = 600,
    zIndex = 2147483000,
    loadTimeoutMs = DEFAULT_LOAD_TIMEOUT_MS,
    loadingFallback,
    errorFallback,
    className,
    style,
    frameTitle = 'DataSquares AI chat',
  } = props
  const warned = useRef(new Set<string>()).current
  const embedOrigin = useMemo(() => originOf(baseUrl), [baseUrl])
  if (typeof getToken !== 'function') throw new Error("DataSquaresChat: pass getToken (each person's signed token, from your server).")
  if (DEV && isInsecureRemote(baseUrl)) {
    warnOnce(warned, 'http', `baseUrl ${embedOrigin} is plain http: tokens would cross the network unencrypted. Use https outside local development.`, 'DataSquaresChat')
  }

  // ── Place, layout and open: the host's when it controls them (a view wins), else the component's ──
  const first = props.defaultView && isChatView(props.defaultView) ? CHAT_VIEWS[props.defaultView] : { mode: defaultMode, layout: props.defaultLayout ?? 'conversation' }
  const [ownMode, setOwnMode] = useState<ChatMode>(first.mode)
  const [ownLayout, setOwnLayout] = useState<ChatLayout>(first.layout)
  const [ownOpen, setOwnOpen] = useState(defaultOpen)
  const preset = props.view && isChatView(props.view) ? CHAT_VIEWS[props.view] : null
  if (DEV && preset && (props.mode !== undefined || props.layout !== undefined)) warnOnce(warned, 'view-mode', '`view` wins over `mode` and `layout`: pass one or the other.', 'DataSquaresChat')
  // 0.7: your page owns the opening when it draws its own launcher and says whether the chat is open.
  const hostOwns = props.launcher === false && (props.open !== undefined || props.onOpenChange !== undefined)
  const rawOpen = props.open ?? ownOpen
  // `openView`: an opening starts there, in the same update as the opening (your view or mode hears it after).
  const openView = props.openView && isChatView(props.openView) ? props.openView : null
  const lastOpen = useRef(false)
  const firstOpening = useRef(true)
  const opening = rawOpen && !lastOpen.current
  const hostMode = preset?.mode ?? props.mode ?? ownMode
  const hostLayout = preset?.layout ?? props.layout ?? ownLayout
  // Where an opening starts: `openView` when you named one. With your own launcher and nothing named (no `openView`, no
  // `view` or `mode` of yours, and no `defaultView` / `defaultMode` for the first opening), the narrowest: the side
  // panel where `views` allows it, else the place `defaultMode` named if it folds, else a panel — never split or full
  // screen by default.
  const narrowest: { mode: ChatMode; layout: ChatLayout } = views0(props.views)?.includes('side')
    ? CHAT_VIEWS.side
    : { mode: props.defaultMode === 'docked' ? 'docked' : 'panel', layout: 'conversation' }
  const namedFirst = firstOpening.current && (props.defaultView !== undefined || props.defaultMode !== undefined)
  const openPreset =
    !opening || hostMode === 'inline'
      ? null
      : openView
        ? CHAT_VIEWS[openView]
        : hostOwns && props.view === undefined && props.mode === undefined && !namedFirst
          ? narrowest
          : null
  const mode = openPreset?.mode ?? hostMode
  const layout = openPreset?.layout ?? hostLayout
  // A chat that shows keeps showing when it moves to a panel or a dock: open in the same update as the move (the
  // last place drawn was not one that folds, and the chat was showing), and the host hears it below.
  const placeBefore = useRef(mode)
  const shownBefore = useRef(true)
  const folding = (m: ChatMode) => m === 'panel' || m === 'docked'
  // 0.8: Close from full screen with our launcher folds back to the place it came from: closed, not kept showing.
  const closing = useRef(false)
  const moving = !closing.current && folding(mode) && !folding(placeBefore.current) && shownBefore.current && !rawOpen
  const open = rawOpen || moving
  const folds = folding(mode)
  const views = props.views === undefined ? undefined : chatViewsOf(props.views)
  const callbacks = useRef(props)
  callbacks.current = props
  const current = useRef({ mode, layout })
  current.current = { mode, layout }
  const change = useCallback((next: { mode: ChatMode; layout: ChatLayout }, from?: { mode: ChatMode; layout: ChatLayout }) => {
    const was = from ?? current.current
    const cb = callbacks.current
    setOwnMode(next.mode)
    setOwnLayout(next.layout)
    if (next.mode !== was.mode) cb.onModeChange?.(next.mode)
    if (next.layout !== was.layout) cb.onLayoutChange?.(next.layout)
    const view = chatViewOf(next.mode, next.layout)
    if (view !== chatViewOf(was.mode, was.layout)) cb.onViewChange?.(view)
  }, [])
  const changeOpen = useCallback((next: boolean) => {
    setOwnOpen(next)
    callbacks.current.onOpenChange?.(next)
  }, [])
  // Full screen's way back: the place and layout it was entered from, whoever switched (the person, or a host
  // controlling `mode`).
  // A chat that starts in full screen (a default view, or a host's controlled mode or view) goes back to the place
  // named, else the dock when the side panel is allowed.
  // 0.7: a place the person saw (a closed chat's place is nowhere to go back to): one that starts closed goes back to
  // the place named, else the dock.
  const [before, setBefore] = useState<ChatPlaceBefore>(() =>
    mode !== 'fullscreen' && (mode === 'inline' || (!folding(mode) && !hostOwns) || open)
      ? { mode: mode as ChatPlaceBefore['mode'], layout }
      : { mode: startedFullScreenBack(props.defaultMode, views), layout: 'conversation' },
  )
  const seen = mode === 'inline' || (!folding(mode) && !hostOwns) || open
  useEffect(() => {
    if (mode !== 'fullscreen' && seen) setBefore((b) => (b.mode === mode && b.layout === layout ? b : { mode, layout }))
  }, [mode, layout, seen])
  const goTo = useCallback(
    (next: { mode: ChatMode; layout: ChatLayout }) => {
      if (next.mode === mode && next.layout === layout) return
      change(next)
    },
    [mode, layout, change],
  )

  // Shown: an inline box always; a panel or a dock while open; any view while open when your page owns the opening.
  const shown = mode === 'inline' || (!folds && !hostOwns) || open

  // A chat that shows (inline or full screen) keeps showing when it moves to a panel or a dock — by the person's switch,
  // setView, or your controlled `view` or `mode`; a folded or closed one stays so.
  useEffect(() => {
    const was = placeBefore.current
    const wasShown = shownBefore.current
    placeBefore.current = mode
    shownBefore.current = shown
    if (closing.current) return
    if (folding(mode) && !folding(was) && wasShown && !rawOpen) changeOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a change of place or of showing only
  }, [mode, shown])
  useEffect(() => {
    closing.current = false
  })

  // An opening: the view it starts in (`openView`), and the view it was opened in (where Esc closes the chat).
  const [openedView, setOpenedView] = useState<ChatView | null>(null)
  useEffect(() => {
    const was = lastOpen.current
    lastOpen.current = rawOpen
    if (!rawOpen || was) return
    setOpenedView(openView ?? chatViewOf(mode, layout))
    firstOpening.current = false
    if (openPreset) change(openPreset, { mode: hostMode, layout: hostLayout })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- at each opening only
  }, [rawOpen])

  // Esc closes the chat: in a panel or the dock (when your page lets it), and in the view it was opened in.
  const closeOnEscape = props.closeOnEscape ?? hostOwns
  const viewNow = chatViewOf(mode, layout)
  const escapeCloses = closeOnEscape && mode !== 'inline' && (folds || (hostOwns && viewNow !== null && viewNow === openedView))
  const canClose = folds || (hostOwns && mode !== 'inline')
  // With your own launcher, full screen's way back is the view it was opened in (a view the person chose), then Close.
  const backToOpened = hostOwns && openedView !== null && openedView !== viewNow ? CHAT_VIEWS[openedView] : null
  const hostRef = useRef({ escapeCloses, canClose, backToOpened })
  hostRef.current = { escapeCloses, canClose, backToOpened }

  // The frame loads when the chat is first shown, and stays.
  const [mounted, setMounted] = useState(shown)
  useEffect(() => {
    if (shown) setMounted(true)
  }, [shown])

  const suggestionsKey = (suggestions ?? []).join('\u0000')
  // From untrusted input (a plain-JS page, a config value): never throws; a value the chat does not know narrows.
  const downloadsNamed = chatDownloadsOf(props.downloads)
  const downloadsKey = downloadsNamed === undefined ? undefined : downloadsNamed === false || downloadsNamed.length === 0 ? 'none' : downloadsNamed.join(',')
  const downloadsProblem = DEV ? chatDownloadsProblem(props.downloads) : null
  if (downloadsProblem) warnOnce(warned, `downloads:${downloadsProblem}`, downloadsProblem, 'DataSquaresChat')
  const src = useMemo(
    () =>
      buildChatUrl({
        baseUrl, theme, primaryColor, logoUrl, background, font, scope, item, standalone, title, greeting, placeholder, suggestions, conversation,
        downloads: downloadsKey === undefined ? undefined : downloadsKey === 'none' ? false : (downloadsKey.split(',') as ChatDownload[]),
      }),
    // `suggestions` by its contents (suggestionsKey), not its identity.
    [baseUrl, theme, primaryColor, logoUrl, background, font, scope, item, standalone, title, greeting, placeholder, suggestionsKey, conversation, downloadsKey],
  )

  const onMessage = (msg: EmbedOutMessage) => {
    const cb = callbacks.current
    switch (msg.type) {
      case 'ds:ready':
        if (msg.contentType === 'chat') cb.onReady?.({ items: msg.items ?? [] })
        break
      case 'ds:chat-answer': {
        // What it showed, only its well-formed entries; the fields only when something is left.
        const charts = boundedChatCharts(msg.charts)
        const tables = boundedChatTables(msg.tables)
        const creditsLow = boundedCreditsLow(msg.creditsLow)
        cb.onAnswer?.({
          question: msg.question,
          answer: msg.answer,
          conversationId: msg.conversationId,
          blocked: msg.blocked,
          followUps: msg.followUps ?? [],
          answerIndex: msg.answerIndex ?? null,
          ...(charts ? { charts } : {}),
          ...(tables ? { tables } : {}),
          ...(creditsLow ? { creditsLow } : {}),
        })
        break
      }
      case 'ds:chat-feedback':
        cb.onFeedback?.({ conversationId: msg.conversationId, answerIndex: msg.answerIndex, rating: msg.rating, reason: msg.reason, note: msg.note })
        break
      case 'ds:chat-saved':
        cb.onSaved?.({ conversationId: msg.conversationId, answerIndex: msg.answerIndex, title: msg.title, dashboardId: msg.dashboardId, dashboardName: msg.dashboardName })
        break
      case 'ds:chat-follow-up':
        cb.onFollowUp?.({ conversationId: msg.conversationId, question: msg.question, source: msg.source })
        break
      case 'ds:conversation-change':
        cb.onConversationChange?.(msg.conversationId)
        break
      case 'ds:chat-limit':
        cb.onLimitReached?.({ code: msg.code, scope: msg.scope, message: msg.message, ...chatLimitExtras(msg) })
        break
      case 'ds:mode-request': {
        const now = current.current
        if (msg.mode === 'minimized') closeRef.current()
        else if (msg.mode === 'fullscreen') {
          // The chat's own Full screen: a host that names views allows it only with `fullscreen` among them.
          if (fullScreenAllowed(viewsRef.current)) goToRef.current({ mode: 'fullscreen', layout: now.layout })
        } else {
          // Only full screen's way back: a chat asks for no other place.
          const back = requestedPlace(msg.mode, now.mode, beforeRef.current)
          if (back) goToRef.current(hostRef.current.backToOpened ?? back)
        }
        break
      }
      case 'ds:view-request':
        // Only a view the host allows: the chat offers no other, and a frame's word is no more than that.
        if (viewsRef.current?.includes(msg.view)) goToRef.current(CHAT_VIEWS[msg.view])
        break
    }
  }
  const goToRef = useRef(goTo)
  goToRef.current = goTo
  const beforeRef = useRef(before)
  /**
   * Close (the chat's own, and the loading and error states'): a panel or a dock folds; with your own launcher, any view
   * closes. 0.8, a Close in every view: with our launcher, full screen closes to the launcher (back to the place it came
   * from, folded); entered from an inline box, it goes back to the box.
   */
  const closeChat = useCallback(() => {
    if (hostRef.current.canClose) return changeOpen(false)
    if (current.current.mode !== 'fullscreen') return
    const back = beforeRef.current
    if (back.mode === 'panel' || back.mode === 'docked') {
      closing.current = true
      goToRef.current(back)
      changeOpen(false)
    } else goToRef.current(back)
  }, [changeOpen])
  const closeRef = useRef(closeChat)
  closeRef.current = closeChat
  beforeRef.current = before
  const viewsRef = useRef(views)
  viewsRef.current = views

  const bridge = useFrameBridge({
    embedOrigin,
    src,
    getToken,
    loadTimeoutMs,
    lastWins: LAST_WINS,
    resend: CHAT_RESEND,
    name: 'DataSquaresChat',
    onMessage,
    onError: props.onError ? (error) => callbacks.current.onError?.(error) : undefined,
    onStatusChange: (next) => callbacks.current.onStatusChange?.(next),
  })
  const { iframeRef, reloadKey, status, lastError, post, onFrameLoad, reload } = bridge

  // The chat draws the controls of the place it is shown in, its layout and the views allowed (a new page in the frame
  // hears it again).
  // 0.8: a Close in every view, whoever draws the launcher (the chat's own Close folds or closes it).
  const setModeKey = JSON.stringify(setModeCommand(mode, layout, before, views, { closable: true, escapeCloses }))
  useEffect(() => {
    post(JSON.parse(setModeKey) as EmbedInMessage)
  }, [post, setModeKey, src, reloadKey])

  // What the person is looking at: the `context` prop by its contents, or the latest setContext(); a new page in the
  // frame hears it again.
  const warnContext = useCallback((text: string) => {
    if (DEV) warnOnce(warned, text, text, 'DataSquaresChat')
  }, [warned])
  const contextRef = useRef<ChatContext | null | undefined>(undefined)
  const contextKey = props.context === undefined ? undefined : JSON.stringify(props.context)
  useEffect(() => {
    if (contextKey === undefined) return
    contextRef.current = boundedContext(props.context ?? null, warnContext)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the prop by its contents (contextKey)
  }, [contextKey, warnContext])
  useEffect(() => {
    if (contextRef.current !== undefined) post({ type: 'ds:set-context', version: EMBED_PROTOCOL_VERSION, context: contextRef.current })
  }, [post, contextKey, src, reloadKey])

  // Your words: the limit lines go to the chat (a new page in the frame hears them again); the states use the rest.
  const textsKey = JSON.stringify(boundedTexts(props.texts))
  const texts = useMemo(() => JSON.parse(textsKey) as ChatTexts, [textsKey])
  const textsSent = useRef(false)
  useEffect(() => {
    const command = setTextsCommand(texts, textsSent.current)
    if (command) {
      post(command)
      textsSent.current = Object.keys(command.texts).length > 0
    }
  }, [post, texts, src, reloadKey])

  // `identity`: another person, or another sign-in: the chat starts from nothing, with a new token.
  const identityRef = useRef(props.identity)
  useEffect(() => {
    if (identityRef.current === props.identity) return
    identityRef.current = props.identity
    reload()
  }, [props.identity, reload])

  // Esc with the keyboard on your page: in full screen it closes the chat (the view it was opened in, your launcher) or
  // goes back; in a panel or the dock it closes it when Esc is the chat's (the keyboard in the chat, or nowhere).
  useEffect(() => {
    if (!shown || mode === 'inline') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (current.current.mode === 'fullscreen') {
        if (hostRef.current.escapeCloses) changeOpen(false)
        else goToRef.current(hostRef.current.backToOpened ?? beforeRef.current)
      } else if (hostRef.current.escapeCloses && keyboardIsOurs(boxRef.current)) changeOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, mode, changeOpen])

  // Full screen: the page behind does not scroll.
  useEffect(() => {
    if (mode !== 'fullscreen' || !shown) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [mode, shown])

  // Focus follows a panel or a dock: into the chat when it opens; back to the launcher when it folds, or (with your own
  // launcher) to the last thing of your page that had focus — however the chat got here (a dock reached from full
  // screen too).
  const launcherRef = useRef<HTMLButtonElement | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const wasOpen = useRef(open)
  const lastOutside = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const t = e.target
      if (t instanceof HTMLElement && t !== document.body && !boxRef.current?.contains(t) && t !== launcherRef.current) lastOutside.current = t
    }
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && !boxRef.current?.contains(active)) lastOutside.current = active
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [])
  useEffect(() => {
    if (!canClose) return
    if (open && !wasOpen.current) iframeRef.current?.focus()
    if (!open && wasOpen.current) {
      if (launcherRef.current) launcherRef.current.focus()
      else if (lastOutside.current?.isConnected) lastOutside.current.focus()
      // Nothing of the page to go back to: out of the folded chat, to the page itself.
      else if (boxRef.current?.contains(document.activeElement)) (document.activeElement as HTMLElement | null)?.blur?.()
    }
    wasOpen.current = open
  }, [canClose, open, iframeRef])

  // A dock sits under your top bar: its height, or its bottom edge followed as the page moves.
  const { dockTop } = props
  const [dockTopPx, setDockTopPx] = useState(() => (typeof dockTop === 'number' && Number.isFinite(dockTop) ? Math.max(0, dockTop) : 0))
  useEffect(() => {
    if (mode !== 'docked' || !open) return
    return watchDockTop(dockTarget(dockTop), setDockTopPx)
  }, [mode, open, dockTop])

  useImperativeHandle(
    ref,
    (): DataSquaresChatHandle => ({
      ask: (question) => {
        const q = question.trim()
        if (!q) return
        if (DEV && q.length > MAX_CHAT_QUESTION_CHARS) {
          warnOnce(warned, 'ask-long', `ask(): a question is at most ${MAX_CHAT_QUESTION_CHARS} characters; the chat ignores a longer one.`, 'DataSquaresChat')
        }
        if (hostRef.current.canClose) changeOpen(true)
        post({ type: 'ds:ask', version: EMBED_PROTOCOL_VERSION, question: q })
      },
      newConversation: () => post({ type: 'ds:new-conversation', version: EMBED_PROTOCOL_VERSION }),
      openConversation: (conversationId) => post({ type: 'ds:open-conversation', version: EMBED_PROTOCOL_VERSION, conversationId }),
      setMode: (next) => goToRef.current({ mode: next, layout: layoutForMode(next, current.current.layout) }),
      setView: (next) => {
        if (isChatView(next)) goToRef.current(CHAT_VIEWS[next])
        else if (DEV) warnOnce(warned, 'set-view', `setView(): the views are side, fullscreen and split (got ${JSON.stringify(next)}).`, 'DataSquaresChat')
      },
      setContext: (next) => {
        contextRef.current = boundedContext(next, warnContext)
        post({ type: 'ds:set-context', version: EMBED_PROTOCOL_VERSION, context: contextRef.current })
      },
      setOpen: (next) => changeOpen(next),
      reload,
    }),
    [post, reload, changeOpen, warned, warnContext],
  )

  const panelId = useId()
  const narrow = useNarrow()
  const viewport = useViewportWidth()
  const dockSide = props.dockSide === 'left' || props.dockSide === 'right' ? props.dockSide : position === 'bottom-left' ? 'left' : 'right'
  const side = mode === 'docked' ? dockSide : position === 'bottom-left' ? 'left' : 'right'
  const shadow = '0 12px 40px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.08)'
  const sideWidthPx = typeof props.dockWidth === 'number' && props.dockWidth > 0 ? props.dockWidth : DEFAULT_DOCK_WIDTH
  // 0.8: the docked split is wider (about twice the side panel), never the whole window.
  const dockWidthPx = layout === 'split' && mode === 'docked' ? splitWidthOf(props.splitWidth, sideWidthPx, viewport) : sideWidthPx
  let box: CSSProperties
  if (mode === 'inline') box = { position: 'relative', width: '100%', height }
  else if (mode === 'fullscreen') box = { position: 'fixed', inset: 0, zIndex }
  else if (mode === 'docked') box = dockStyle(dockSide, dockWidthPx, dockTopPx, narrow, zIndex) as CSSProperties
  else if (narrow) box = { position: 'fixed', left: 0, right: 0, bottom: 0, height: '85vh', zIndex, borderRadius: '16px 16px 0 0', boxShadow: shadow, overflow: 'hidden' }
  else {
    box = {
      position: 'fixed',
      bottom: 20,
      [side]: 20,
      width: panelWidth,
      height: panelHeight,
      maxWidth: 'calc(100vw - 40px)',
      maxHeight: 'calc(100vh - 40px)',
      zIndex,
      borderRadius: 12,
      boxShadow: shadow,
      overflow: 'hidden',
    }
  }
  // A host stylesheet may switch off clicks on fixed boxes (a toast library's common rule matches
  // `div[style*="position: fixed"][style*="z-index"]`); the chat takes its own clicks in every mode.
  box = { ...box, pointerEvents: 'auto' }
  if (!shown) box = { ...box, display: 'none' }

  // The dock's place on the page, for a layout of yours (`onDockChange`), and the room made for it (`dockPush`).
  const docked = mode === 'docked' && open
  const dockKey = docked ? `${dockSide}:${dockedWidth(dockWidthPx, narrow)}:${dockTopPx}` : ''
  const toldDock = useRef('')
  useEffect(() => {
    if (dockKey === toldDock.current) return
    toldDock.current = dockKey
    const [edge, width, top] = dockKey.split(':')
    setDockVariables(toldDock, dockKey ? { side: edge as ChatDock['side'], width: Number(width) } : null)
    callbacks.current.onDockChange?.(dockKey ? { side: edge as ChatDock['side'], width: Number(width), top: Number(top) } : null)
  }, [dockKey])
  useEffect(() => () => setDockVariables(toldDock, null), [])
  useEffect(
    () => () => {
      if (toldDock.current) callbacks.current.onDockChange?.(null)
      // Told again if this was React's trial unmount (StrictMode), whose effects run once more.
      toldDock.current = ''
    },
    [],
  )
  const { dockPush } = props
  useEffect(() => {
    if (!docked || narrow || !dockPush) return
    return pushForDock(finderOf(dockPush), dockSide, dockedWidth(dockWidthPx, false))
  }, [docked, narrow, dockPush, dockSide, dockWidthPx])
  if (DEV && folds && props.launcher === false && props.open === undefined && !defaultOpen) {
    warnOnce(warned, 'no-launcher', 'launcher={false}: no launcher of ours shows; open the chat from your own button (`open` with onOpenChange, or setOpen()).', 'DataSquaresChat')
  }

  // theme 'auto': the system's dark mode, read in the browser after the first paint (a server render draws it light).
  const [systemDark, setSystemDark] = useState(false)
  useEffect(() => {
    if (theme !== 'auto' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemDark(query.matches)
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [theme])

  // The launcher's label on its colour: white or black, whichever reads better (read in the browser: any CSS colour).
  const [launcherInk, setLauncherInk] = useState<'#ffffff' | '#000000'>('#ffffff')
  useEffect(() => setLauncherInk(inkOn(cssColour(primaryColor, '#111827'))), [primaryColor])

  // The loading and error states: yours when given (null: none), else the chat's own.
  const dark = theme === 'dark' || (theme === 'auto' && systemDark)
  const accent = cssColour(primaryColor, '#111827')
  let overlay: ReactNode = null
  if (status === 'loading') {
    overlay = loadingFallback !== undefined ? loadingFallback : <ChatState kind="loading" texts={texts} dark={dark} accent={accent} accentInk={launcherInk} onClose={mode !== 'inline' ? closeChat : undefined} />
  } else if (status === 'error' && lastError) {
    if (errorFallback !== undefined) overlay = typeof errorFallback === 'function' ? errorFallback(lastError, reload) : errorFallback
    else {
      overlay = (
        <ChatState
          kind="error"
          text={errorText(lastError, texts)}
          texts={texts}
          dark={dark}
          accent={accent}
          accentInk={launcherInk}
          onRetry={reload}
          onClose={mode !== 'inline' ? closeChat : undefined}
        />
      )
    }
  }

  const launcher = folds && !open && props.launcher !== false && (
    <button
      ref={launcherRef}
      type="button"
      onClick={() => changeOpen(true)}
      aria-expanded={false}
      aria-controls={panelId}
      data-ds-chat-launcher=""
      style={{
        position: 'fixed',
        bottom: 20,
        [side]: 20,
        zIndex,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 16px',
        minHeight: 44,
        border: 0,
        borderRadius: 999,
        background: cssColour(primaryColor, '#111827'),
        color: launcherInk,
        font: '500 14px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        boxShadow: shadow,
        cursor: 'pointer',
        pointerEvents: 'auto',
      }}
    >
      <Sparkle />
      {launcherLabel}
    </button>
  )

  return (
    <>
      {launcher}
      <div
        ref={boxRef}
        id={panelId}
        className={className}
        style={{ ...box, ...style, ...(shown ? {} : { display: 'none' }) }}
        data-ds-chat-mode={mode}
        data-ds-chat-layout={layout}
        data-ds-embed-status={status}
        aria-busy={status === 'loading'}
        {...(mode === 'docked'
          ? { role: 'complementary', 'aria-label': frameTitle }
          : mode !== 'inline'
            ? { role: 'dialog', 'aria-modal': mode === 'fullscreen', 'aria-label': frameTitle }
            : {})}
      >
        {/* On the render that first shows it, so focus can go into it when a panel or a dock opens. */}
        {(mounted || shown) && (
          <iframe
            key={reloadKey}
            ref={iframeRef}
            src={src}
            title={frameTitle}
            onLoad={onFrameLoad}
            style={{ width: '100%', height: '100%', border: 0, display: 'block', colorScheme: 'normal' }}
            allow="clipboard-write"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {overlay !== null && overlay !== undefined && (
          <div style={{ position: 'absolute', inset: 0 }} data-ds-embed-overlay={status}>
            {overlay}
          </div>
        )}
      </div>
    </>
  )
})

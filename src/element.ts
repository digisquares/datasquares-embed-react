/**
 * `<datasquares-chat>` and `<datasquares-embed>` — the DataSquares AI chat and embed for pages without React: plain
 * custom elements, with no framework and nothing to build. One script defines both:
 *
 *   <script type="module" src="https://unpkg.com/@digisquares/datasquares-react@0.7.0/dist/element.js"></script>
 *   <datasquares-chat base-url="https://app.datasquares.ai" token-url="/analytics-token"></datasquares-chat>
 *
 * The same frames, protocol and rules as `<DataSquaresChat>` and `<DataSquaresEmbed>`: each person's signed token,
 * fetched from your server when the frame asks (`token-url`, or a `getToken` function property), never in an address;
 * messages pinned to the element's own iframe and the DataSquares origin; commands that wait until the frame listens
 * (frame-channel.ts). Attributes configure them, methods drive them, and DOM events (`ds-…`, bubbling, `detail`
 * carrying what the React callbacks get) tell your page what happened.
 *
 * `<datasquares-chat follows="my-embed">` follows a `<datasquares-embed id="my-embed">` on the page: the menu item it
 * shows and the filters the person sets become the chat's context.
 *
 * Importing this module defines the two elements once (a page that already has them keeps its own);
 * `defineDataSquaresElements()` does it on demand. It is safe to import where there is no DOM (a server render): it
 * defines nothing there.
 */
import {
  CHAT_CONTEXT_LIMITS,
  CHAT_VIEWS,
  EMBED_PROTOCOL_VERSION,
  MAX_CHAT_QUESTION_CHARS,
  MAX_EMBED_TOKEN_CHARS,
  boundedChatCharts,
  boundedChatTables,
  boundedCreditsLow,
  chatLimitExtras,
  chatViewOf,
  chatViewsOf,
  isChatView,
  type ChatContext,
  type ChatLayout,
  type ChatMode,
  type ChatView,
  type EmbedFilter,
  type EmbedInMessage,
  type EmbedMenuItem,
  type EmbedOutMessage,
  type EmbedState,
} from './protocol.js'
import { buildChatUrl, buildEmbedUrl, buildSessionEmbedUrl, chatDownloadsOf, chatDownloadsProblem, type AssistantFace, type ChatDownload, embedOrigin, type EmbedFont, type EmbedMenuLayout } from './urls.js'
import { DEFAULT_LOAD_TIMEOUT_MS, FrameChannel, TokenShapeError, type EmbedError, type EmbedStatus } from './frame-channel.js'
import { DEFAULT_TEXTS, STATE_CLOSE, boundedTexts, errorText, inertBeside, keyboardIsOurs, lockPageScroll, whenIdle, setTextsCommand, textsOf, type ChatTexts } from './chat-host.js'
import { contrastProblem, frameLookOf, hostIsDark, hostThemeStart, mergeTokens, readHostTheme, recallFrameLook, rememberFrameLook, setThemeCommand, tokensFor, watchHostTheme, type ChatThemeSetting, type ChatThemeTokens, type FrameLook } from './chat-theme.js'
import {
  DEFAULT_DOCK_WIDTH,
  setDockVariables,
  splitWidthOf,
  dockStyle,
  dockTopOf,
  dockedWidth,
  fullScreenAllowed,
  inkOn,
  layoutForMode,
  pushForDock,
  pxOf,
  requestedPlace,
  selectorFinder,
  setModeCommand,
  phoneModeCommand,
  shownView,
  startedFullScreenBack,
  watchDockTop,
  type ChatPlaceBefore,
} from './chat-views.js'

export type { ChatChart, ChatColumnFormat, ChatContext, ChatCreditsLow, ChatDateGrain, ChatLayout, ChatMode, ChatTable, ChatView, EmbedFilter, EmbedMenuItem, EmbedState } from './protocol.js'
export type { EmbedError, EmbedStatus } from './frame-channel.js'
export type { ChatDock } from './chat-views.js'
export type { ChatTexts } from './chat-host.js'

/** 0.9.0: a prepared chat nobody opened is let go after this, before its session (an hour) needs renewing. */
const PREPARED_LIFE_MS = 50 * 60_000

/** A base to extend where custom elements exist; a stand-in class elsewhere, so importing on a server never throws. */
const ElementBase: typeof HTMLElement = typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement

/** The person's token from your server: `GET token-url` (with cookies), its body the token, as text or `{ "token": "…" }`. */
async function tokenFrom(url: string): Promise<string> {
  const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/plain, application/json' } })
  if (!res.ok) {
    // 0.7: the route's own sentence for the person — a JSON `message` on a 4xx (a refusal your server wrote) — shown
    // by the chat. A 5xx, a plain-text or HTML body, or JSON without one is not: the chat says its own words.
    const body = (await res.text().catch(() => '')).trim()
    const type = res.headers.get('content-type') ?? ''
    let sentence: unknown = null
    if (res.status >= 400 && res.status < 500 && type.includes('json')) {
      try {
        sentence = (JSON.parse(body) as { message?: unknown }).message
      } catch {
        sentence = null
      }
    }
    if (typeof sentence === 'string' && sentence.trim() && sentence.trim().length <= 300) throw new Error(sentence.trim())
    throw new TokenShapeError(`token-url answered ${res.status}`)
  }
  const text = (await res.text()).trim()
  if (text.startsWith('{')) {
    let token: unknown
    try {
      token = (JSON.parse(text) as { token?: unknown }).token
    } catch {
      throw new TokenShapeError('token-url answered JSON that does not parse')
    }
    if (typeof token === 'string') return token
    throw new TokenShapeError('token-url answered JSON without a "token"')
  }
  return text
}

const cssColour = (c: string | null, fallback: string) => (!c ? fallback : /^[0-9a-f]{3,8}$/i.test(c) ? `#${c}` : c)
const cssSize = (v: string | null, fallback: string) => (!v ? fallback : /^\d+(\.\d+)?$/.test(v) ? `${v}px` : v)
const intOf = (v: string | null, fallback: number) => {
  const n = v === null ? NaN : Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** What the frames have in common: the base URL, the token, the channel, the iframe, the events. */
abstract class FrameElement extends ElementBase {
  /**
   * Your function for the person's signed token (instead of `token-url`). Declared, never a class field: a field would
   * wipe a function your page set before the element upgraded (the module script runs after inline scripts).
   */
  declare getToken?: () => Promise<string>
  protected channel: FrameChannel | null = null
  /** Whether its errors are kept for now (the chat: prepared, and not yet seen). */
  protected holdsErrors(): boolean {
    return false
  }
  /** The origin the channel is pinned to: a new `base-url` origin makes a new channel and frame. */
  private channelOrigin: string | null = null
  /** Commands sent before there is a channel (the frame not made yet, or the element not connected): sent once it is. */
  private pending: EmbedInMessage[] = []
  protected iframe: HTMLIFrameElement | null = null
  protected root!: ShadowRoot
  protected src = ''
  protected abstract readonly elementName: string
  protected abstract readonly lastWins: ReadonlySet<EmbedInMessage['type']>
  /** Command kinds sent again when the page in the frame loads itself again (0.8). */
  protected readonly resend: ReadonlySet<EmbedInMessage['type']> = new Set()

  /** `loading`, `ready` or `error`. */
  get status(): EmbedStatus {
    return this.channel?.status ?? 'loading'
  }

  /** The last error, while `status` is `error`. */
  get error(): EmbedError | null {
    return this.channel?.lastError ?? null
  }

  /** 0.9.0: the load timer runs until the frame's ds:ready (the chat); an embed's until its first word. */
  protected get untilReady(): boolean {
    return false
  }
  protected readonly frameName: string = ''

  protected get baseUrl(): string {
    return this.getAttribute('base-url') ?? ''
  }

  protected emit<T>(name: string, detail: T, cancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true, cancelable }))
  }

  /**
   * Properties your page set before the element upgraded sit on the element itself and hide the class's setters: take
   * each off and set it again, so the setter runs (the custom-elements "lazy property" pattern).
   */
  protected upgradeProperties(names: readonly string[]): void {
    for (const name of names) {
      if (!Object.prototype.hasOwnProperty.call(this, name)) continue
      const self = this as unknown as Record<string, unknown>
      const value = self[name]
      delete self[name]
      self[name] = value
    }
  }

  protected tokenSource(): (() => Promise<string>) | undefined {
    if (this.getToken) return () => this.getToken!()
    const url = this.getAttribute('token-url')
    return url ? () => tokenFrom(url) : undefined
  }

  /** The channel, made once per origin; the iframe made on first need. */
  protected ensureFrame(onMessage: (msg: EmbedOutMessage) => void): HTMLIFrameElement | null {
    let origin: string
    try {
      origin = embedOrigin(this.baseUrl)
    } catch (err) {
      console.error(`[${this.elementName}] ${(err as Error).message.replace('DataSquaresEmbed: baseUrl', 'base-url')}`)
      return null
    }
    // A `base-url` on another origin: the channel only hears its own origin, so the frame starts again with a new one.
    if (this.channel && this.channelOrigin !== origin) {
      this.channel.dispose()
      this.channel = null
      this.iframe?.remove()
      this.iframe = null
      this.src = ''
    }
    if (!this.channel) {
      this.channelOrigin = origin
      this.channel = new FrameChannel({
        embedOrigin: origin,
        getToken: () => {
          const source = this.tokenSource()
          if (!source) return Promise.reject(new TokenShapeError('Set token-url, or a getToken function, for the person\'s signed token.'))
          return source()
        },
        loadTimeoutMs: intOf(this.getAttribute('load-timeout'), DEFAULT_LOAD_TIMEOUT_MS),
        untilReady: this.untilReady,
        lastWins: this.lastWins,
        resend: this.resend,
        name: this.elementName,
        onMessage,
        // A prepared chat nobody has seen yet keeps its errors: its first showing tries again once, and only that one says.
        onError: (error) => {
          if (!this.holdsErrors()) this.emit('ds-error', error)
        },
        onStatusChange: (status) => {
          this.emit('ds-status-change', { status })
          this.statusChanged()
        },
      })
      // What was sent before the channel: it waits in the channel's queue until the frame listens.
      const held = this.pending
      this.pending = []
      for (const msg of held) this.channel.post(msg)
    }
    if (!this.iframe) {
      const iframe = document.createElement('iframe')
      iframe.title = this.getAttribute('frame-title') ?? this.defaultFrameTitle()
      iframe.allow = 'clipboard-write'
      iframe.referrerPolicy = 'strict-origin-when-cross-origin'
      iframe.setAttribute('part', 'frame')
      if (this.untilReady) iframe.name = this.frameName
      iframe.style.cssText = 'width:100%;height:100%;border:0;display:block;color-scheme:normal'
      iframe.addEventListener('load', () => this.channel?.frameLoaded())
      this.iframe = iframe
    }
    return this.iframe
  }

  /** Point the iframe at `src`; a new address is a new page in the frame. */
  protected navigate(src: string): void {
    if (!this.iframe || !this.channel) return
    if (src === this.src && this.iframe.isConnected) return
    this.src = src
    this.channel.attach(this.iframe)
    this.iframe.src = src
  }

  /** Load the frame again from the start (a new token). */
  reload(): void {
    if (!this.iframe || !this.channel || !this.src) return
    this.channel.newPage()
    const src = this.src
    this.iframe.src = 'about:blank'
    this.iframe.src = src
  }

  /** Send a command; before there is a channel it is held (only the last of a kind the frame keeps last), and sent then. */
  protected post(msg: EmbedInMessage): void {
    if (this.channel) {
      this.channel.post(msg)
      return
    }
    if (this.lastWins.has(msg.type)) this.pending = this.pending.filter((m) => m.type !== msg.type)
    this.pending.push(msg)
  }

  protected abstract defaultFrameTitle(): string

  /** After each status change (the chat draws its loading and error states). */
  protected statusChanged(): void {}

  disconnectedCallback(): void {
    this.channel?.dispose()
    this.channel = null
    this.channelOrigin = null
    this.iframe = null
    this.src = ''
  }
}

// ─── <datasquares-chat> ─────────────────────────────────────────────────────────────────────────────────────────────

const CHAT_URL_ATTRIBUTES = ['base-url', 'theme', 'primary-color', 'logo-url', 'background', 'font', 'scope', 'item', 'standalone', 'chat-title', 'greeting', 'placeholder', 'suggestions', 'conversation', 'downloads', 'assistant-name', 'assistant-face']
const CHAT_LAST_WINS: ReadonlySet<EmbedInMessage['type']> = new Set(['ds:set-mode', 'ds:open-conversation', 'ds:new-conversation', 'ds:set-context'])
const CHAT_MODES: ReadonlySet<string> = new Set(['inline', 'panel', 'docked', 'fullscreen'])
const SPARKLE =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.6L19.5 10.5 13.9 12.4 12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/></svg>'

/** `suggestions`: a JSON array of questions, or one question a line. */
function suggestionsOf(v: string | null): string[] {
  if (!v) return []
  const t = v.trim()
  if (t.startsWith('[')) {
    try {
      const list = JSON.parse(t) as unknown
      return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : []
    } catch {
      return []
    }
  }
  return t.split('\n').map((s) => s.trim()).filter(Boolean)
}

/** A context within the chat's bounds (it ignores one past them). */
function boundedContext(c: ChatContext | null | undefined): ChatContext | null {
  if (!c || typeof c !== 'object') return null
  const L = CHAT_CONTEXT_LIMITS
  const out: ChatContext = {}
  if (typeof c.itemId === 'string' && c.itemId && c.itemId.length <= L.itemId) out.itemId = c.itemId
  if (typeof c.cardId === 'string' && c.cardId && c.cardId.length <= L.cardId) out.cardId = c.cardId
  if (typeof c.note === 'string' && c.note.trim() && c.note.length <= L.note) out.note = c.note
  if (typeof c.label === 'string' && c.label.trim() && c.label.length <= L.label) out.label = c.label
  const filters = Array.isArray(c.filters) ? c.filters.filter((f) => f && typeof f.fieldId === 'string' && f.fieldId && typeof f.operator === 'string' && f.operator) : []
  if (filters.length > 0) out.filters = filters.slice(0, L.filters)
  return out
}

/** The place full screen was entered from, read from the `mode` attribute it had. */
const placeOf = (m: string | null): ChatPlaceBefore['mode'] => (m === 'inline' || m === 'docked' ? m : 'panel')

/**
 * The DataSquares AI chat. Attributes: `base-url` (required), `token-url`, `mode` (`panel` default, `inline`, `docked`,
 * `fullscreen`), `layout` (`conversation` default, `split`), `view` (`side`, `fullscreen` or `split`: a place and a
 * layout at once), `views` (the views the person may pick in the chat's heading, e.g. `"side fullscreen split"`),
 * `open` (a panel or dock open), `launcher="false"` (your page draws its own launcher), `dock-side` (`right`, `left`),
 * `dock-width` (px, default 420), `dock-top` (px, or a CSS selector of the bar to sit under), `dock-push` (a CSS
 * selector of the element to make room in), `scope`, `item`,
 * `standalone` (the analyst alone), `chat-title`, `greeting`, `placeholder`, `suggestions` (a JSON array, or one a
 * line), `conversation`, `assistant-name`, `assistant-face` (`none`, `sparkle` or a drawn character), `theme`, `primary-color`, `logo-url`, `background`, `font`, `launcher-label`, `position`
 * (`bottom-right`, `bottom-left`), `panel-width`, `panel-height`, `height` (inline), `z-index`, `load-timeout`,
 * `frame-title`, `follows` (a `<datasquares-embed>`'s id). Properties: `getToken`, `context`, `standalone`, `mode`,
 * `layout`, `view`, `views`, `open`, `status`, `error`. Methods: `ask`, `newConversation`, `openConversation`,
 * `setMode`, `setView`, `setOpen`, `setContext`, `reload`. Events: `ds-ready`, `ds-answer`, `ds-feedback`, `ds-saved`,
 * `ds-follow-up`, `ds-conversation-change`, `ds-limit`, `ds-mode-change`, `ds-layout-change` and `ds-view-change`
 * (cancelable when the person switched in the chat: the switch is undone), `ds-dock-change`, `ds-open-change`, `ds-error`,
 * `ds-status-change`.
 */
export class DataSquaresChatElement extends FrameElement {
  protected override get untilReady(): boolean {
    return true
  }
  /** 0.9.0: the chat frame's name, its own across the page's reloads: what the page keeps is this chat's. */
  protected readonly frameName = `ds-chat-${Math.random().toString(36).slice(2, 10)}`
  static observedAttributes = [
    ...CHAT_URL_ATTRIBUTES,
    'mode',
    'layout',
    'view',
    'views',
    'open',
    'launcher',
    'dock-side',
    'dock-width',
    'split-width',
    'dock-top',
    'dock-push',
    'open-view',
    'close-on-escape',
    'texts',
    'theme-tokens',
    'host-primary-variable',
    'host-theme-root',
    'identity',
    'position',
    'panel-width',
    'panel-height',
    'height',
    'z-index',
    'launcher-label',
    'follows',
  ]
  protected readonly elementName = 'datasquares-chat'
  protected readonly lastWins = CHAT_LAST_WINS
  protected readonly resend: ReadonlySet<EmbedInMessage['type']> = new Set(['ds:set-mode', 'ds:set-context', 'ds:set-texts'])
  private box!: HTMLDivElement
  private launcher!: HTMLButtonElement
  /** Full screen's way back: the place and layout it was entered from. */
  private backTo: ChatPlaceBefore = { mode: 'panel', layout: 'conversation' }
  /** The `ds:set-mode` the chat last heard (as text): a new one is sent when it changes, or to a new page. */
  private sentMode = ''
  private wasOpen = false
  /** The last thing of the page that had focus outside the chat: where focus goes when a dock or panel folds. */
  private lastOutside: HTMLElement | null = null
  private readonly onFocusIn = (e: FocusEvent) => {
    const t = e.target
    if (t instanceof HTMLElement && t !== this && t !== document.body) this.lastOutside = t
  }
  /** The room made for the dock (`dock-push`), undone when it closes. */
  private unpush: { key: string; undo: () => void } | null = null
  private dockSent = ''
  /** While a switch sets several attributes: one layout at its end. */
  private applying = false
  private scrollBack: (() => void) | null = null
  private narrow: MediaQueryList | null = null
  private ctx: ChatContext | null | undefined = undefined
  private unfollow: (() => void) | null = null
  private dockTopPx = 0
  private dockWatch: { key: string; stop: () => void } | null = null
  /** The view the chat was last opened in: Esc closes it there. */
  private openedView: ChatView | null = null
  private ownTexts: ChatTexts | null = null
  private sentTexts = ''
  private sentTheme = ''
  /** 0.8 theme="host": the host page's look, followed while the element is on the page. */
  private hostLook: { dark: boolean; tokens: ChatThemeTokens } | null = null
  private hostWatch: (() => void) | null = null
  private hostDarkAtStart: boolean | null = null
  private ownTokens: ChatThemeSetting | null = null
  /** 0.9.0: the chat's look as its page last said it (undefined: not read from storage yet). */
  private frameLook: FrameLook | null | undefined = undefined

  /** With no `theme` attribute, the chat's own look for the loading and error states. */
  private ownLook(): FrameLook | null {
    if (this.getAttribute('theme') !== null) return null
    if (this.frameLook === undefined) {
      try {
        this.frameLook = recallFrameLook(embedOrigin(this.baseUrl))
      } catch {
        this.frameLook = null
      }
    }
    return this.frameLook
  }

  /** 0.8: the chat's theme tokens (one set, or `{ light, dark }`); the `theme-tokens` attribute takes them as JSON. */
  get themeTokens(): ChatThemeSetting | null {
    if (this.ownTokens) return this.ownTokens
    const raw = this.getAttribute('theme-tokens')
    if (!raw) return null
    try {
      return JSON.parse(raw) as ChatThemeSetting
    } catch {
      console.warn('[datasquares-chat] theme-tokens must be JSON; left out.')
      return null
    }
  }
  set themeTokens(next: ChatThemeSetting | null) {
    this.ownTokens = next
    this.draw()
  }

  /** Whether the chat shows dark now: its theme, the system's (auto), or the host page's (host). */
  private themeDark(): boolean {
    const theme = this.getAttribute('theme')
    if (theme === 'dark') return true
    if (theme === 'auto') return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
    if (theme === 'host') return this.hostLook?.dark ?? hostIsDark(this.ownerDocument, hostThemeStart(this.ownerDocument, this.getAttribute('host-theme-root'), this.parentElement))
    return false
  }

  /** The tokens the chat is told: the host page's (theme="host") under the page's own set for the theme shown. */
  private themeTokensNow(): ChatThemeTokens {
    const problems: string[] = []
    const own = tokensFor(this.themeTokens, this.themeDark(), problems)
    for (const p of problems) this.warnTheme(`theme-tokens: ${p}; left out.`)
    const merged = this.hostLook ? mergeTokens(this.hostLook.tokens, own) : own
    const low = contrastProblem(merged)
    if (low) this.warnTheme(low.replace('themeTokens', 'theme-tokens'))
    return merged
  }
  private warnedTheme = new Set<string>()
  private warnTheme(text: string): void {
    if (this.warnedTheme.has(text)) return
    this.warnedTheme.add(text)
    console.warn(`[datasquares-chat] ${text}`)
  }

  /** theme="host": follow the host page's look (started and stopped with the attribute and the element's place). */
  private followHost(): void {
    const on = this.isConnected && this.getAttribute('theme') === 'host'
    if (!on) {
      this.hostWatch?.()
      this.hostWatch = null
      this.hostLook = null
      return
    }
    if (this.hostWatch) return
    // Where the page keeps its look: the root it names (host-theme-root, a selector), else where the chat is placed.
    const start = hostThemeStart(this.ownerDocument, this.getAttribute('host-theme-root'), this.parentElement)
    const look = () => readHostTheme(this.ownerDocument, this.getAttribute('host-primary-variable') ?? undefined, start)
    const read = () => {
      const next = look()
      if (JSON.stringify(next) === JSON.stringify(this.hostLook)) return
      this.hostLook = next
      this.draw()
    }
    this.hostLook = look()
    this.hostWatch = watchHostTheme(this.ownerDocument, read, start)
  }
  /** The chat holds limit lines of the page's. */
  private textsLines = false
  private stateBox: HTMLDivElement | null = null
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !this.shownNow() || this.mode === 'inline') return
    if (this.mode === 'fullscreen') {
      if (this.escapeCloses()) this.open = false
      else this.goTo(this.backToOpened() ?? this.backTo)
    } else if (this.escapeCloses() && keyboardIsOurs(this)) this.open = false
  }
  private readonly onNarrow = () => this.draw()
  /** 0.8: a docked split follows the window's width (its clamp keeps a quarter of the window the page's). */
  private readonly onResize = () => {
    if (this.mode === 'docked' && this.layout === 'split') this.draw()
  }

  /** The px the dock is drawn at: the side panel's (`dock-width`), or 0.8's docked split (`split-width`, clamped). */
  private dockWidthNow(): number {
    const asked = pxOf(this.getAttribute('dock-width'))
    const side = asked > 0 ? asked : DEFAULT_DOCK_WIDTH
    if (this.layout !== 'split') return side
    const split = pxOf(this.getAttribute('split-width'))
    return splitWidthOf(split > 0 ? split : null, side, typeof window !== 'undefined' ? window.innerWidth : 1280)
  }

  constructor() {
    super()
    if (typeof HTMLElement === 'undefined') return
    this.root = this.attachShadow({ mode: 'open' })
    this.root.innerHTML =
      '<style>:host{display:block}:host([hidden]){display:none}.launcher{position:fixed;bottom:20px;display:inline-flex;align-items:center;gap:8px;' +
      'padding:10px 16px;min-height:44px;border:0;border-radius:999px;color:#fff;font:500 14px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 12px 40px rgba(0,0,0,.18),0 2px 8px rgba(0,0,0,.08);cursor:pointer}.launcher:focus-visible{outline:2px solid currentColor;outline-offset:-4px}.launcher[hidden]{display:none}</style>'
    this.launcher = document.createElement('button')
    this.launcher.type = 'button'
    this.launcher.className = 'launcher'
    this.launcher.setAttribute('part', 'launcher')
    this.launcher.setAttribute('aria-expanded', 'false')
    this.launcher.addEventListener('click', () => this.setOpen(true))
    this.box = document.createElement('div')
    this.box.setAttribute('part', 'box')
    this.box.id = 'chat'
    this.launcher.setAttribute('aria-controls', 'chat')
    this.root.append(this.launcher, this.box)
  }

  /** Where the chat sits: `panel` (default), `inline`, `docked`, or `fullscreen`. */
  get mode(): ChatMode {
    const m = this.getAttribute('mode')
    return m && CHAT_MODES.has(m) ? (m as ChatMode) : 'panel'
  }
  set mode(next: ChatMode) {
    this.setAttribute('mode', next)
  }

  /** How the chat is laid out: `conversation` (default) or `split`. */
  get layout(): ChatLayout {
    return this.getAttribute('layout') === 'split' ? 'split' : 'conversation'
  }
  set layout(next: ChatLayout) {
    this.setAttribute('layout', next === 'split' ? 'split' : 'conversation')
  }

  /** The named view shown (`side`, `fullscreen`, `split`), or null (an inline box or a panel). Set: show that view. */
  get view(): ChatView | null {
    return chatViewOf(this.mode, this.layout)
  }
  set view(next: ChatView | null) {
    if (next === null) this.removeAttribute('view')
    else if (isChatView(next)) this.setAttribute('view', next)
  }

  /** The views the person may pick in the chat's heading; undefined: no switch (the chat's own Full screen, as in 0.5). */
  get views(): ChatView[] | undefined {
    const v = this.getAttribute('views')
    return v === null ? undefined : chatViewsOf(v.split(/[\s,]+/).filter(Boolean))
  }
  set views(next: readonly ChatView[] | undefined) {
    if (next === undefined || next === null) this.removeAttribute('views')
    else this.setAttribute('views', chatViewsOf(next).join(' '))
  }

  /** `panel` and `docked`: whether the chat is open. */
  get open(): boolean {
    return this.hasAttribute('open')
  }
  set open(next: boolean) {
    this.toggleAttribute('open', next)
  }

  /** The analyst alone: the chat answers only from the app's data models (`standalone=1`). Only narrows. */
  get standalone(): boolean {
    return this.hasAttribute('standalone')
  }
  set standalone(next: boolean) {
    this.toggleAttribute('standalone', Boolean(next))
  }

  /** 0.7: your words (the limit lines, the loading and error states); the `texts` attribute takes them as JSON. */
  get texts(): ChatTexts {
    return this.ownTexts ?? textsOf(this.getAttribute('texts'))
  }
  set texts(next: ChatTexts) {
    this.ownTexts = boundedTexts(next)
    this.draw()
  }

  /** What the person is looking at; each question carries it (null clears it). */
  get context(): ChatContext | null {
    return this.ctx ?? null
  }
  set context(next: ChatContext | null) {
    this.setContext(next)
  }

  protected defaultFrameTitle(): string {
    return 'DataSquares AI chat'
  }

  connectedCallback(): void {
    this.upgradeProperties(['getToken', 'context', 'mode', 'layout', 'view', 'views', 'open', 'standalone', 'texts'])
    if (typeof window.matchMedia === 'function') {
      this.narrow = window.matchMedia('(max-width: 640px)')
      this.narrow.addEventListener?.('change', this.onNarrow)
    }
    window.addEventListener('keydown', this.onKey)
    window.addEventListener('resize', this.onResize)
    this.followHost()
    this.ownerDocument.addEventListener('focusin', this.onFocusIn)
    const active = this.ownerDocument.activeElement
    if (active instanceof HTMLElement && active !== this && active !== this.ownerDocument.body) this.lastOutside = active
    // A `view` names the place and the layout at once. It opens nothing, as `mode` does not: `open` does.
    const view = this.getAttribute('view')
    if (isChatView(view)) this.applyPlace(CHAT_VIEWS[view], false, false)
    const mode = this.mode
    this.backTo = mode === 'fullscreen' ? { mode: startedFullScreenBack(undefined, this.views), layout: 'conversation' } : { mode, layout: this.layout }
    this.wasOpen = this.open
    if (this.namedPlace === null) {
      const v = this.getAttribute('view')
      const m = this.getAttribute('mode')
      this.namedPlace = isChatView(v) ? CHAT_VIEWS[v].mode : m && CHAT_MODES.has(m) ? m : null
    }
    this.started = true
    // Open from the start: an opening (its view, and where Esc closes it).
    if (this.open) this.opened()
    this.follow()
    this.draw()
  }
  /** connectedCallback has run (attribute changes before it are read there). */
  private started = false

  disconnectedCallback(): void {
    this.narrow?.removeEventListener?.('change', this.onNarrow)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('resize', this.onResize)
    this.hostWatch?.()
    this.hostWatch = null
    this.unfollow?.()
    this.unfollow = null
    this.dockWatch?.stop()
    this.dockWatch = null
    this.pushDock(null)
    this.tellDock(null)
    this.ownerDocument.removeEventListener('focusin', this.onFocusIn)
    this.lockScroll(false)
    this.inertPage(false)
    this.cancelPrepare?.()
    this.cancelPrepare = null
    clearTimeout(this.letGo)
    this.letGo = undefined
    this.started = false
    super.disconnectedCallback()
    this.box?.replaceChildren()
    this.sentMode = ''
    // A frame made after the element moves is a new page: it hears the mode and the context again.
    this.lastSrc = ''
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    // Before connectedCallback (an element upgraded after its markup was parsed hears each attribute first):
    // connectedCallback reads them all, and opens a chat that starts open with the place it names.
    if (!this.isConnected || !this.started || before === after || this.applying) return
    if (name === 'view') {
      if (isChatView(after)) this.goTo(CHAT_VIEWS[after], false)
      return
    }
    if (name === 'mode' && after === 'fullscreen' && before !== 'fullscreen') this.backTo = { mode: placeOf(before), layout: this.layout }
    // A chat that shows keeps showing when it moves to a panel or a dock; a folded one stays folded.
    // By the places in effect: no attribute, or a value it does not know, is a panel.
    const placeIn = (m: string | null) => (m && CHAT_MODES.has(m) ? m : 'panel')
    const folding = (m: string) => m === 'panel' || m === 'docked'
    if (name === 'mode' && folding(placeIn(after)) && !folding(placeIn(before)) && !this.open && (placeIn(before) === 'inline' || !this.hostOwns())) {
      this.applying = true
      this.open = true
      this.applying = false
    }
    if ((name === 'mode' || name === 'layout') && this.hasAttribute('view')) this.syncView()
    if (name === 'follows') this.follow()
    if (name === 'theme' || name === 'host-primary-variable' || name === 'host-theme-root') {
      this.hostWatch?.()
      this.hostWatch = null
      this.followHost()
    }
    if (name === 'identity') {
      // Another person, or another sign-in: the chat starts from nothing, with a new token.
      this.reload()
      return
    }
    if (name === 'open' && after !== null && before === null) this.opened()
    this.draw()
  }

  // ── Commands ──

  /** Ask a question as if the person had typed it (a folded panel or dock opens). Waits until the chat listens. */
  ask(question: string): void {
    const q = String(question ?? '').trim()
    if (!q) return
    if (q.length > MAX_CHAT_QUESTION_CHARS) console.warn(`[datasquares-chat] ask(): a question is at most ${MAX_CHAT_QUESTION_CHARS} characters; the chat ignores a longer one.`)
    if (this.canClose()) this.setOpen(true)
    this.post({ type: 'ds:ask', version: EMBED_PROTOCOL_VERSION, question: q })
  }

  newConversation(): void {
    this.post({ type: 'ds:new-conversation', version: EMBED_PROTOCOL_VERSION })
  }

  openConversation(conversationId: string): void {
    this.post({ type: 'ds:open-conversation', version: EMBED_PROTOCOL_VERSION, conversationId })
  }

  /** Show the chat in another place (inline and full screen keep the layout; a panel or a dock shows the conversation). */
  setMode(next: ChatMode): void {
    if (CHAT_MODES.has(next)) this.goTo({ mode: next, layout: layoutForMode(next, this.layout) }, false)
  }

  /** Show one of the named views: `side`, `fullscreen` or `split` (whether or not the person may pick it). */
  setView(next: ChatView): void {
    if (isChatView(next)) this.goTo(CHAT_VIEWS[next], false)
    else console.warn(`[datasquares-chat] setView(): the views are side, fullscreen and split (got ${JSON.stringify(next)}).`)
  }

  /** `panel` and `docked`: open or fold the chat. */
  setOpen(next: boolean): void {
    if (next === this.open) return
    this.open = next
  }

  /** Tell the chat what the person is looking at (null: nothing). Each question carries it until the next. */
  setContext(next: ChatContext | null): void {
    this.ctx = boundedContext(next)
    this.post({ type: 'ds:set-context', version: EMBED_PROTOCOL_VERSION, context: this.ctx })
  }

  // ── Inside ──

  /**
   * 0.9.0: load the chat ahead while closed. Off by default (it costs a token, a session and the chat's page in every
   * tab that prepares). `prepare="intent"`: on the first pointer over, or focus of, `prepare-on` (a selector of your
   * button); `prepare="idle"` (or `prepare`): once the page is idle; `prepare()` when your page decides. Never while
   * the tab is hidden; a prepared chat never opened is let go before its session needs renewing.
   */
  private prepared = false
  protected override holdsErrors(): boolean {
    return this.preparedUnseen && !this.shownEver
  }
  private shownEver = false
  private preparedUnseen = false
  private cancelPrepare: (() => void) | null = null
  private letGo: ReturnType<typeof setTimeout> | undefined
  /** A prepared chat was let go: idle preparing does not come back in this page view (intent and opening still do). */
  private wasLetGo = false
  private prepareMode(): 'idle' | 'intent' | null {
    const a = this.getAttribute('prepare')
    return a === 'intent' ? 'intent' : a === 'idle' || a === 'true' || a === '' ? 'idle' : null
  }

  /** 0.9.0: load the chat now, while it is closed, so the next opening is instant (not while the tab is hidden). */
  prepare(): void {
    if (this.shownEver || this.prepared || document.visibilityState === 'hidden') return
    this.prepared = true
    this.draw()
  }

  /** Wait for the page's idle time or its button's intent (once), never in a hidden tab. */
  private waitToPrepare(mode: 'idle' | 'intent'): void {
    if (mode === 'idle') {
      if (this.wasLetGo) return
      let cancelIdle = () => {}
      const go = () => {
        if (document.visibilityState === 'hidden') return
        document.removeEventListener('visibilitychange', go)
        cancelIdle = whenIdle(() => this.prepare())
      }
      document.addEventListener('visibilitychange', go)
      go()
      this.cancelPrepare = () => {
        document.removeEventListener('visibilitychange', go)
        cancelIdle()
      }
      return
    }
    const selector = this.getAttribute('prepare-on')
    if (!selector) return
    const onIntent = (e: Event) => {
      let button: Element | null = null
      try {
        button = document.querySelector(selector)
      } catch {
        return
      }
      if (button && e.target instanceof Node && button.contains(e.target)) this.prepare()
    }
    document.addEventListener('pointerover', onIntent, true)
    document.addEventListener('focusin', onIntent, true)
    this.cancelPrepare = () => {
      document.removeEventListener('pointerover', onIntent, true)
      document.removeEventListener('focusin', onIntent, true)
    }
  }

  /** The page owns the opening: it draws its own launcher (`launcher="false"`). */
  private hostOwns(): boolean {
    return this.getAttribute('launcher') === 'false'
  }

  /** It can be closed: a panel or a dock, or any view but inline when the page owns the opening. */
  private canClose(): boolean {
    return this.folds() || (this.hostOwns() && this.mode !== 'inline')
  }

  /** Shown: an inline box always; a panel or a dock while open; any view while open when the page owns the opening. */
  private shownNow(): boolean {
    return this.mode === 'inline' || (!this.folds() && !this.hostOwns()) || this.open
  }

  /** Esc closes it: in a panel or the dock, and in the view it was opened in (`close-on-escape`, on when the page owns the opening). */
  private escapeCloses(): boolean {
    const attr = this.getAttribute('close-on-escape')
    const on = attr === null ? this.hostOwns() : attr !== 'false'
    const view = chatViewOf(this.mode, this.layout)
    return on && this.mode !== 'inline' && (this.folds() || (this.hostOwns() && view !== null && view === this.openedView))
  }

  /** With the page's own launcher, full screen's way back is the view it was opened in (a view the person chose). */
  private backToOpened(): { mode: ChatMode; layout: ChatLayout } | null {
    const now = chatViewOf(this.mode, this.layout)
    return this.hostOwns() && this.openedView !== null && this.openedView !== now ? CHAT_VIEWS[this.openedView] : null
  }

  /** An opening: the view it starts in (`open-view`), and the view it was opened in. */
  private opened(): void {
    const start = this.getAttribute('open-view')
    if (isChatView(start)) this.goTo(CHAT_VIEWS[start], false)
    else if (this.hostOwns() && this.mode !== 'inline' && !(this.firstOpening && this.namedPlace !== null)) {
      // Nothing named (no open-view, and no view or mode of the page's for the first opening): the narrowest — the
      // side panel where views allows it, else the mode the page named if it folds, else a panel.
      this.goTo(this.views?.includes('side') ? CHAT_VIEWS.side : { mode: this.namedPlace === 'docked' ? 'docked' : 'panel', layout: 'conversation' }, false)
    }
    this.firstOpening = false
    // Opened straight into full screen: its way back is the place named, else the dock (the place it was closed in is
    // nowhere the person saw).
    if (this.mode === 'fullscreen') {
      const named = this.namedPlace && this.namedPlace !== 'fullscreen' ? (this.namedPlace as ChatMode) : undefined
      this.backTo = { mode: startedFullScreenBack(named, this.views), layout: 'conversation' }
      this.draw()
    }
    this.openedView = isChatView(start) ? start : chatViewOf(this.mode, this.layout)
  }
  private firstOpening = true
  /** The view or mode the page named at the start (for its first opening). */
  private namedPlace: string | null = null

  private folds(): boolean {
    return this.mode === 'panel' || this.mode === 'docked'
  }

  /**
   * A switch the chat asked for (its events cancelable by the page: a cancelled one is undone), or the page's own. A
   * place that folds opens.
   */
  private goTo(next: { mode: ChatMode; layout: ChatLayout }, fromChat = true): void {
    const was = { mode: this.mode, layout: this.layout }
    if (next.mode === was.mode && next.layout === was.layout) return
    // 0.9.0: Close from full screen goes back to its place quietly: nobody picked that view, so nothing reports it.
    if (this.closing) return this.applyPlace(next, true)
    const view = chatViewOf(next.mode, next.layout)
    const events: Array<[string, unknown]> = []
    if (next.mode !== was.mode) events.push(['ds-mode-change', { mode: next.mode }])
    if (next.layout !== was.layout) events.push(['ds-layout-change', { layout: next.layout }])
    if (view !== chatViewOf(was.mode, was.layout)) events.push(['ds-view-change', { view }])
    if (fromChat) {
      // Each is cancelable; one cancelled undoes the switch, and the listeners that heard the ones before it hear
      // where the chat stayed.
      const heard: string[] = []
      for (const [name, detail] of events) {
        if (!this.emit(name, detail, true)) {
          const stayed: Record<string, unknown> = { 'ds-mode-change': { mode: was.mode }, 'ds-layout-change': { layout: was.layout }, 'ds-view-change': { view: chatViewOf(was.mode, was.layout) } }
          for (const h of [...heard, name]) this.emit(h, stayed[h])
          return
        }
        heard.push(name)
      }
    }
    this.applyPlace(next, true)
    if (!fromChat) for (const [name, detail] of events) this.emit(name, detail)
  }

  /** The `view` attribute, when the page set one, says the view shown (none: removed). */
  private syncView(): void {
    const was = this.applying
    this.applying = true
    try {
      const view = chatViewOf(this.mode, this.layout)
      if (view) this.setAttribute('view', view)
      else this.removeAttribute('view')
    } finally {
      this.applying = was
    }
  }

  /** Set the place and layout attributes (and open a place that folds, on a switch) with one layout at the end. */
  private applyPlace(next: { mode: ChatMode; layout: ChatLayout }, draw: boolean, openFolds = true): void {
    const was = { mode: this.mode, layout: this.layout }
    // A place the person saw; a closed chat goes back to the place named, else the dock.
    if (next.mode === 'fullscreen' && was.mode !== 'fullscreen') {
      this.backTo = this.shownNow() ? { mode: was.mode, layout: was.layout } : { mode: startedFullScreenBack(this.hasAttribute('mode') ? was.mode : undefined, this.views), layout: 'conversation' }
    }
    this.applying = true
    try {
      // A chat that shows keeps showing in a panel or a dock; a folded one stays folded.
      if (openFolds && !this.closing && (next.mode === 'panel' || next.mode === 'docked') && !this.open && was.mode !== 'panel' && was.mode !== 'docked' && (was.mode === 'inline' || !this.hostOwns())) this.open = true
      if (was.mode !== next.mode) this.mode = next.mode
      if (was.layout !== next.layout) this.layout = next.layout
      if (this.hasAttribute('view')) this.syncView()
    } finally {
      this.applying = false
    }
    if (draw) this.draw()
  }

  private chatUrl(): string {
    return buildChatUrl({
      baseUrl: this.baseUrl,
      // 0.8 theme="host": the chat page starts in the host's mode as it is now (later changes are told, not reloaded).
      theme: this.getAttribute('theme') === 'host' ? (this.hostDarkAtStart ??= hostIsDark(this.ownerDocument, hostThemeStart(this.ownerDocument, this.getAttribute('host-theme-root'), this.parentElement))) ? 'dark' : 'light' : (this.getAttribute('theme') ?? undefined),
      primaryColor: this.getAttribute('primary-color') ?? undefined,
      logoUrl: this.getAttribute('logo-url') ?? undefined,
      background: this.getAttribute('background') ?? undefined,
      font: (this.getAttribute('font') as EmbedFont | null) ?? undefined,
      scope: this.getAttribute('scope') === 'view' ? 'view' : this.getAttribute('scope') === 'menu' ? 'menu' : undefined,
      item: this.getAttribute('item') ?? undefined,
      standalone: this.standalone,
      title: this.getAttribute('chat-title') ?? undefined,
      greeting: this.getAttribute('greeting') ?? undefined,
      placeholder: this.getAttribute('placeholder') ?? undefined,
      suggestions: suggestionsOf(this.getAttribute('suggestions')),
      conversation: this.getAttribute('conversation') ?? undefined,
      assistantName: this.getAttribute('assistant-name') ?? undefined,
      assistantFace: (this.getAttribute('assistant-face') as AssistantFace | null) ?? undefined,
      // 0.7: `downloads="none"` (or "false") offers none; `downloads="pdf"` (a list: "xlsx pdf") narrows what the app allows.
      downloads: this.downloadsNamed(),
    })
  }

  /** The `downloads` attribute: none, or the formats named; words the chat does not know are ignored, with a warning. */
  private downloadsNamed(): false | ChatDownload[] | undefined {
    const v = this.getAttribute('downloads')
    if (v === null) return undefined
    const words = v.trim().toLowerCase()
    if (words === 'false' || words === 'none' || words === '') return false
    const list = words.split(/[\s,]+/).filter(Boolean)
    const problem = chatDownloadsProblem(list)
    if (problem && this.warnedDownloads !== v) {
      this.warnedDownloads = v
      console.warn(`[datasquares-chat] ${problem.replace('`downloads` names', 'downloads names')}`)
    }
    return chatDownloadsOf(list) as ChatDownload[]
  }
  private warnedDownloads: string | null = null

  private onMessage = (msg: EmbedOutMessage) => {
    switch (msg.type) {
      case 'ds:ready': {
        const look = frameLookOf(msg.look)
        if (look) {
          this.frameLook = look
          try {
            rememberFrameLook(embedOrigin(this.baseUrl), look)
          } catch {
            // No origin to keep it under: kept for this element only.
          }
        }
        if (msg.contentType === 'chat') this.emit('ds-ready', { items: msg.items ?? [] })
        break
      }
      case 'ds:chat-answer': {
        const charts = boundedChatCharts(msg.charts)
        const tables = boundedChatTables(msg.tables)
        const creditsLow = boundedCreditsLow(msg.creditsLow)
        this.emit('ds-answer', {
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
        this.emit('ds-feedback', { conversationId: msg.conversationId, answerIndex: msg.answerIndex, rating: msg.rating, reason: msg.reason, note: msg.note })
        break
      case 'ds:chat-saved':
        this.emit('ds-saved', { conversationId: msg.conversationId, answerIndex: msg.answerIndex, title: msg.title, dashboardId: msg.dashboardId, dashboardName: msg.dashboardName })
        break
      case 'ds:chat-follow-up':
        this.emit('ds-follow-up', { conversationId: msg.conversationId, question: msg.question, source: msg.source })
        break
      case 'ds:conversation-change':
        this.emit('ds-conversation-change', { conversationId: msg.conversationId })
        break
      case 'ds:chat-limit':
        this.emit('ds-limit', { code: msg.code, scope: msg.scope, message: msg.message, ...chatLimitExtras(msg) })
        break
      case 'ds:mode-request':
        if (msg.mode === 'minimized') this.closeChat()
        else if (msg.mode === 'fullscreen') {
          // The chat's own Full screen: a page that names views allows it only with `fullscreen` among them.
          if (fullScreenAllowed(this.views)) this.goTo({ mode: 'fullscreen', layout: this.layout })
        } else {
          // Only full screen's way back: a chat asks for no other place.
          const back = requestedPlace(msg.mode, this.mode, this.backTo)
          if (back) this.goTo(this.backToOpened() ?? back)
        }
        break
      case 'ds:view-request':
        // Only a view the page allows: the chat offers no other, and a frame's word is no more than that.
        if (this.views?.includes(msg.view)) this.goTo(CHAT_VIEWS[msg.view])
        break
    }
  }

  /** A dock follows the bar it sits under (`dock-top`): watched while docked, with the box's top kept on its edge. */
  private watchDock(on: boolean): void {
    const key = on ? (this.getAttribute('dock-top') ?? '') : null
    if (this.dockWatch && this.dockWatch.key === key) return
    this.dockWatch?.stop()
    this.dockWatch = null
    if (key === null) return
    const stop = watchDockTop(dockTopOf(key, this.ownerDocument), (px) => {
      this.dockTopPx = px
      if (this.mode === 'docked') {
        this.box.style.top = `${px}px`
        if (this.open) this.tellDock({ side: this.dockSideNow(), width: dockedWidth(this.dockWidthNow(), this.narrow?.matches === true), top: px })
      }
    })
    this.dockWatch = { key, stop }
  }

  private dockSideNow(): 'left' | 'right' {
    const a = this.getAttribute('dock-side')
    return a === 'left' || a === 'right' ? a : this.getAttribute('position') === 'bottom-left' ? 'left' : 'right'
  }

  /** Draw the launcher and the box for the mode, load the frame on first show, and tell the chat its mode. */
  private draw(): void {
    if (!this.box) return
    // 0.9.0: what is shown (on a phone, full screen alone) is what the box says and the chat is told.
    const onScreen = shownView(this.mode, this.layout, this.views, this.narrow?.matches === true)
    const mode = onScreen.mode
    const open = this.open
    const folds = this.folds()
    const shown = this.shownNow()
    const z = String(intOf(this.getAttribute('z-index'), 2147483000))
    const dockSide = this.dockSideNow()
    const side = mode === 'docked' ? dockSide : this.getAttribute('position') === 'bottom-left' ? 'left' : 'right'
    const shadow = '0 12px 40px rgba(0, 0, 0, 0.18), 0 2px 8px rgba(0, 0, 0, 0.08)'

    // The launcher: a folded panel's or dock's way in, unless the page draws its own.
    this.launcher.hidden = !(folds && !open && this.getAttribute('launcher') !== 'false')
    const launcherColour = cssColour(this.getAttribute('primary-color'), '#111827')
    this.launcher.style.background = launcherColour
    // Its label and focus ring: white or black on its colour, whichever reads better.
    this.launcher.style.color = inkOn(launcherColour)
    this.launcher.style.zIndex = z
    this.launcher.style.pointerEvents = 'auto'
    this.launcher.style.left = side === 'left' ? '20px' : ''
    this.launcher.style.right = side === 'right' ? '20px' : ''
    this.launcher.innerHTML = SPARKLE
    this.launcher.append(document.createTextNode(this.getAttribute('launcher-label') ?? 'Ask AI'))

    // The box, by mode.
    const narrow = this.narrow?.matches === true
    const dockWidthPx = this.dockWidthNow()
    this.watchDock(mode === 'docked' && open)
    const s = this.box.style
    s.cssText = ''
    if (mode === 'inline') Object.assign(s, { position: 'relative', width: '100%', height: cssSize(this.getAttribute('height'), '600px') })
    else if (mode === 'fullscreen') Object.assign(s, { position: 'fixed', inset: '0', zIndex: z })
    else if (mode === 'docked') Object.assign(s, dockStyle(dockSide, dockWidthPx, this.dockTopPx, narrow, z))
    else if (narrow) Object.assign(s, { position: 'fixed', left: '0', right: '0', bottom: '0', height: '85vh', zIndex: z, borderRadius: '16px 16px 0 0', boxShadow: shadow, overflow: 'hidden' })
    else {
      Object.assign(s, {
        position: 'fixed',
        bottom: '20px',
        [side]: '20px',
        width: `${intOf(this.getAttribute('panel-width'), 400)}px`,
        height: `${intOf(this.getAttribute('panel-height'), 600)}px`,
        maxWidth: 'calc(100vw - 40px)',
        maxHeight: 'calc(100vh - 40px)',
        zIndex: z,
        borderRadius: '12px',
        boxShadow: shadow,
        overflow: 'hidden',
      })
    }
    // A host stylesheet may switch off clicks on fixed boxes (a toast library's common rule matches
    // `div[style*="position: fixed"][style*="z-index"]`); the chat takes its own clicks in every mode.
    s.pointerEvents = 'auto'
    if (!shown) s.display = 'none'
    this.box.setAttribute('data-mode', mode)
    this.box.setAttribute('data-layout', onScreen.layout)
    if (mode === 'inline') {
      this.box.removeAttribute('role')
      this.box.removeAttribute('aria-modal')
      this.box.removeAttribute('aria-label')
    } else {
      this.box.setAttribute('role', mode === 'docked' ? 'complementary' : 'dialog')
      if (mode === 'docked') this.box.removeAttribute('aria-modal')
      else this.box.setAttribute('aria-modal', String(mode === 'fullscreen'))
      this.box.setAttribute('aria-label', this.getAttribute('frame-title') ?? this.defaultFrameTitle())
    }
    this.lockScroll(mode === 'fullscreen' && shown)
    this.inertPage(mode === 'fullscreen' && shown)

    // The frame: loaded when the chat is first shown, and kept. 0.9.0: or ahead, while closed, once the page is idle.
    if (shown || this.prepared) {
      this.cancelPrepare?.()
      this.cancelPrepare = null
      const iframe = this.ensureFrame(this.onMessage)
      if (iframe && !iframe.isConnected) this.box.append(iframe)
      if (iframe) this.navigate(this.chatUrl())
      if (!shown && !this.shownEver && this.letGo === undefined) {
        this.preparedUnseen = true
        // Prepared and never opened: let go before its session needs renewing; the next intent or opening loads again.
        this.letGo = setTimeout(() => {
          this.letGo = undefined
          if (this.shownEver || this.shownNow()) return
          this.prepared = false
          this.wasLetGo = true
          this.iframe?.remove()
          this.iframe = null
          this.src = ''
          this.draw()
        }, PREPARED_LIFE_MS)
      }
      if (shown && !this.shownEver) {
        this.shownEver = true
        clearTimeout(this.letGo)
        this.letGo = undefined
        // A preparation that failed while closed is tried again once, by itself, before any error is shown.
        if (this.preparedUnseen && this.status === 'error') this.reload()
      }
    } else if (this.iframe) this.navigate(this.chatUrl())
    else if (!this.cancelPrepare && !this.shownEver) {
      const mode = this.prepareMode()
      if (mode) this.waitToPrepare(mode)
    }

    // The chat draws the controls of its place, layout and views; a new page hears it (and the context) again, as the
    // channel waits.
    // 0.8: a Close in every view, whoever draws the launcher.
    const modeCommand = setModeCommand(mode, onScreen.layout, this.backTo, onScreen.views, { closable: true, escapeCloses: this.escapeCloses() })
    const command = onScreen.phone ? phoneModeCommand(modeCommand) : modeCommand
    const key = JSON.stringify(command)
    // Lines taken away reach the chat too (an empty list, once lines were sent).
    const texts = setTextsCommand(this.texts, this.textsLines)
    const textsKey = JSON.stringify(texts)
    if (this.iframe && texts && (this.sentTexts !== textsKey || this.src !== this.lastSrc)) {
      this.post(texts)
      this.sentTexts = textsKey
      this.textsLines = Object.keys(texts.texts).length > 0
    }
    // 0.8: the theme tokens (and dark), when there are any, or when the page follows the host.
    const tokens = this.themeTokensNow()
    const themeCommand = setThemeCommand(tokens, this.themeDark())
    const themeKey = JSON.stringify(themeCommand)
    if (this.iframe && (Object.keys(tokens).length > 0 || this.sentTheme || this.getAttribute('theme') === 'host') && (this.sentTheme !== themeKey || this.src !== this.lastSrc)) {
      this.post(themeCommand)
      this.sentTheme = themeKey
    }
    if (this.iframe && (this.sentMode !== key || this.src !== this.lastSrc)) {
      this.post(command)
      if (this.ctx !== undefined && this.src !== this.lastSrc) this.post({ type: 'ds:set-context', version: EMBED_PROTOCOL_VERSION, context: this.ctx })
      this.sentMode = key
      this.lastSrc = this.src
    }

    // Focus follows a panel or a dock: into the chat when it opens; back to the launcher when it folds, or (with the
    // page's own launcher) to the last thing of the page that had focus, however the chat got here.
    if (this.canClose()) {
      if (open && !this.wasOpen) this.iframe?.focus()
      if (!open && this.wasOpen) {
        if (!this.launcher.hidden) this.launcher.focus()
        else if (this.lastOutside?.isConnected) this.lastOutside.focus()
        // Nothing of the page to go back to: out of the folded chat, to the page itself.
        else if (this.ownerDocument.activeElement === this) this.iframe?.blur()
      }
    }
    if (open !== this.wasOpen && this.canClose()) this.emit('ds-open-change', { open })
    this.wasOpen = open
    this.drawState()

    // The dock's place on the page (`ds-dock-change`), and the room made for it (`dock-push`; not on a phone).
    const docked = mode === 'docked' && open
    this.tellDock(docked ? { side: dockSide, width: dockedWidth(dockWidthPx, narrow), top: this.dockTopPx } : null)
    const push = this.getAttribute('dock-push')
    this.pushDock(docked && !narrow && push ? { selector: push, side: dockSide, width: dockedWidth(dockWidthPx, false) } : null)
  }

  private tellDock(dock: { side: 'left' | 'right'; width: number; top: number } | null): void {
    const key = dock ? `${dock.side}:${dock.width}:${dock.top}` : ''
    if (key === this.dockSent) return
    this.dockSent = key
    setDockVariables(this, dock ? { side: dock.side, width: dock.width } : null)
    this.emit('ds-dock-change', { dock })
  }

  private pushDock(to: { selector: string; side: 'left' | 'right'; width: number } | null): void {
    const key = to ? `${to.selector}|${to.side}|${to.width}` : ''
    if ((this.unpush?.key ?? '') === key) return
    this.unpush?.undo()
    this.unpush = to ? { key, undo: pushForDock(selectorFinder(to.selector, this.ownerDocument), to.side, to.width) } : null
  }
  private lastSrc = ''

  reload(): void {
    // 0.9.0: the keyboard in the chat (its Try again, its frame) stays in it: on the frame, which keeps it as it loads.
    const hadFocus = this.shadowRoot?.activeElement != null || document.activeElement === this
    super.reload()
    if (!this.iframe) return
    if (hadFocus) this.iframe.focus()
    const onScreen = shownView(this.mode, this.layout, this.views, this.narrow?.matches === true)
    const modeCommand = setModeCommand(onScreen.mode, onScreen.layout, this.backTo, onScreen.views, { closable: true, escapeCloses: this.escapeCloses() })
    this.post(onScreen.phone ? phoneModeCommand(modeCommand) : modeCommand)
    const texts = setTextsCommand(this.texts, this.textsLines)
    if (texts) this.post(texts)
    if (this.ctx !== undefined) this.post({ type: 'ds:set-context', version: EMBED_PROTOCOL_VERSION, context: this.ctx })
  }

  protected statusChanged(): void {
    this.drawState()
  }

  /** The chat's loading and error states over its frame, until it speaks (0.7). */
  /**
   * Close (the chat's own, and the loading and error states'): a panel or a dock folds; with the page's own launcher, any
   * view closes. 0.8, a Close in every view: with our launcher, full screen closes to the launcher (back to the place it
   * came from, folded); entered from an inline box, it goes back to the box.
   */
  private closeChat(): void {
    if (this.canClose()) {
      this.open = false
      return
    }
    if (this.mode !== 'fullscreen') return
    const back = this.backTo
    if (back.mode !== 'panel' && back.mode !== 'docked') return this.goTo(back)
    // Closed first, then back to its place (folded): the dock it goes back to is never drawn, nor told to the page.
    const wasOpen = this.open
    this.closing = true
    try {
      this.quietly(() => (this.open = false))
      this.goTo(back)
    } finally {
      this.closing = false
    }
    // A page that cancelled the switch: still in full screen, open as it was.
    if (this.mode === 'fullscreen') this.quietly(() => (this.open = wasOpen))
  }
  /** Set attributes without the redraw each would cause. */
  private quietly(set: () => void): void {
    const was = this.applying
    this.applying = true
    try {
      set()
    } finally {
      this.applying = was
    }
  }
  /** While Close takes full screen back to a place that folds: it stays folded. */
  private closing = false

  private drawState(): void {
    if (!this.box) return
    const status = this.iframe ? this.status : null
    const error = this.error
    if (status !== 'loading' && !(status === 'error' && error)) {
      this.stateBox?.remove()
      this.stateBox = null
      return
    }
    const texts = this.texts
    const own = this.ownLook()
    const dark = own ? own.dark : this.themeDark()
    const tokens = this.themeTokensNow()
    const look = { ...tokens, background: tokens.background ?? own?.background, text: tokens.text ?? own?.text, mutedText: tokens.mutedText ?? own?.mutedText }
    const fg = look.text ?? (dark ? '#f4f4f5' : '#18181b')
    const muted = look.mutedText ?? (dark ? '#a1a1aa' : '#52525b')
    const state = this.stateBox ?? document.createElement('div')
    state.setAttribute('part', 'state')
    state.style.cssText =
      `position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;` +
      `background:${look.background ?? (dark ? '#18181b' : '#ffffff')};color:${fg};font:400 14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center`
    state.replaceChildren()
    // 0.8: Close, always in the state's top right corner (44 px), loading or not.
    if (this.mode !== 'inline') {
      const close = document.createElement('button')
      close.type = 'button'
      const label = texts.close ?? DEFAULT_TEXTS.close
      close.setAttribute('aria-label', label)
      close.title = label
      close.setAttribute('data-state-close', '')
      close.style.cssText = `position:absolute;top:${STATE_CLOSE.top}px;right:${STATE_CLOSE.right}px;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:8px;background:transparent;color:${fg};cursor:pointer`
      close.innerHTML = `<svg width="${STATE_CLOSE.icon}" height="${STATE_CLOSE.icon}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`
      close.addEventListener('click', () => this.closeChat())
      state.append(close)
    }
    if (status === 'loading') {
      state.setAttribute('role', 'status')
      state.setAttribute('aria-live', 'polite')
      state.setAttribute('data-state', 'loading')
      const line = document.createElement('span')
      line.style.color = muted
      line.textContent = texts.loading ?? DEFAULT_TEXTS.loading
      state.append(line)
    } else if (error) {
      state.setAttribute('role', 'alert')
      state.removeAttribute('aria-live')
      state.setAttribute('data-state', 'error')
      const line = document.createElement('p')
      line.style.cssText = 'margin:0;max-width:360px'
      line.textContent = errorText(error, texts)
      const row = document.createElement('div')
      row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center'
      const button = (label: string, primary: boolean, onClick: () => void) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        // With no colour of the page's or the chat's, near-white on dark (near-black could not be seen there).
        const accent = cssColour(tokens.primary ?? this.getAttribute('primary-color') ?? own?.primary ?? null, dark ? '#f4f4f5' : '#111827')
        b.style.cssText =
          'min-height:44px;min-width:44px;padding:0 16px;border-radius:8px;font:500 14px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;' +
          (primary ? `border:${dark ? '1px solid rgba(255,255,255,0.35)' : '0'};background:${accent};color:${inkOn(accent)}` : `border:1px solid ${dark ? '#3f3f46' : '#d4d4d8'};background:transparent;color:${fg}`)
        b.addEventListener('click', onClick)
        return b
      }
      row.append(button(texts.tryAgain ?? DEFAULT_TEXTS.tryAgain, true, () => this.reload()))
      state.append(line, row)
    }
    if (!state.isConnected) this.box.append(state)
    this.stateBox = state
  }

  /** 0.9.0: the page beside a full screen chat is inert while it shows. */
  private pageBack: (() => void) | null = null
  private inertPage(on: boolean): void {
    if (on && !this.pageBack) this.pageBack = inertBeside(this)
    else if (!on && this.pageBack) {
      this.pageBack()
      this.pageBack = null
    }
  }

  private lockScroll(on: boolean): void {
    if (on && !this.scrollBack) this.scrollBack = lockPageScroll()
    else if (!on && this.scrollBack) {
      this.scrollBack()
      this.scrollBack = null
    }
  }

  /** `follows`: the embed's item and filters become the chat's context. */
  private follow(): void {
    this.unfollow?.()
    this.unfollow = null
    const id = this.getAttribute('follows')
    if (!id) return
    let itemId: string | undefined
    let filters: EmbedFilter[] = []
    const tell = () => this.setContext({ ...(itemId ? { itemId } : {}), ...(filters.length ? { filters } : {}) })
    const onReady = (e: Event) => {
      const item = (e as CustomEvent<{ item?: EmbedMenuItem | null }>).detail?.item
      if (item) {
        itemId = item.id
        filters = []
        tell()
      }
    }
    const onItem = (e: Event) => {
      itemId = (e as CustomEvent<{ item: EmbedMenuItem }>).detail.item.id
      filters = []
      tell()
    }
    const onFilters = (e: Event) => {
      filters = (e as CustomEvent<{ filters: EmbedFilter[] }>).detail.filters ?? []
      tell()
    }
    // The events bubble to the document, so the embed is heard even when it is added after the chat.
    const doc = this.ownerDocument
    const only = (handler: (e: Event) => void) => (e: Event) => {
      if ((e.target as Element | null)?.id === id) handler(e)
    }
    const handlers: Array<[string, (e: Event) => void]> = [
      ['ds-ready', only(onReady)],
      ['ds-item-change', only(onItem)],
      ['ds-filter-change', only(onFilters)],
    ]
    for (const [name, h] of handlers) doc.addEventListener(name, h)
    this.unfollow = () => {
      for (const [name, h] of handlers) doc.removeEventListener(name, h)
    }
  }
}

// ─── <datasquares-embed> ────────────────────────────────────────────────────────────────────────────────────────────

const EMBED_URL_ATTRIBUTES = ['base-url', 'share-token', 'content-id', 'theme', 'toolbar', 'primary-color', 'logo-url', 'page', 'tabs', 'background', 'font', 'padding', 'item', 'menu', 'params']
const EMBED_LAST_WINS: ReadonlySet<EmbedInMessage['type']> = new Set(['ds:set-params', 'ds:set-page', 'ds:open'])
const STATE_TIMEOUT_MS = 5_000

const boolAttr = (v: string | null): boolean | undefined => (v === null ? undefined : v !== 'false')

/**
 * A DataSquares dashboard, report or presentation — one, or a menu of them. Attributes: `base-url` (required); for each
 * person, `token-url` (or a `getToken` property); for a share link, `share-token` and `content-id`; `theme`, `toolbar`,
 * `primary-color`, `logo-url`, `page`, `tabs`, `background`, `font`, `padding`, `item`, `menu`, `params` (JSON),
 * `height` (default 600), `auto-height` (grow to the content), `load-timeout`, `frame-title`. Methods: `setParams`,
 * `setPage`, `open`, `refresh`, `getState`, `reload`. Events: `ds-ready`, `ds-item-change`, `ds-page-change`,
 * `ds-point-click`, `ds-filter-change`, `ds-resize`, `ds-error`, `ds-status-change`.
 */
export class DataSquaresEmbedElement extends FrameElement {
  static observedAttributes = [...EMBED_URL_ATTRIBUTES, 'height', 'auto-height']
  protected readonly elementName = 'datasquares-embed'
  protected readonly lastWins = EMBED_LAST_WINS
  private box!: HTMLDivElement
  private pendingState = new Map<string, (state: EmbedState) => void>()
  private stateSeq = 0
  private contentHeight: number | null = null

  constructor() {
    super()
    if (typeof HTMLElement === 'undefined') return
    this.root = this.attachShadow({ mode: 'open' })
    this.root.innerHTML = '<style>:host{display:block}:host([hidden]){display:none}</style>'
    this.box = document.createElement('div')
    this.box.setAttribute('part', 'box')
    this.box.style.position = 'relative'
    this.root.append(this.box)
  }

  protected defaultFrameTitle(): string {
    return 'DataSquares embed'
  }

  connectedCallback(): void {
    this.upgradeProperties(['getToken'])
    this.render()
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (this.isConnected && before !== after) this.render()
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.box?.replaceChildren()
    this.pendingState.clear()
  }

  /** Override dashboard parameter values (merged over the address's). */
  setParams(params: Record<string, unknown>): void {
    this.post({ type: 'ds:set-params', version: EMBED_PROTOCOL_VERSION, params })
  }

  /** Show another dashboard page. */
  setPage(pageId: string): void {
    this.post({ type: 'ds:set-page', version: EMBED_PROTOCOL_VERSION, pageId })
  }

  /** A menu token: open another item of the person's menu (an id not in it is ignored). */
  open(itemId: string): void {
    this.post({ type: 'ds:open', version: EMBED_PROTOCOL_VERSION, itemId })
  }

  /** Load the content again (picks up what was published since). */
  refresh(): void {
    this.post({ type: 'ds:refresh', version: EMBED_PROTOCOL_VERSION })
  }

  /** The embed's page and parameter values; rejects after 5 s without an answer. */
  getState(): Promise<EmbedState> {
    const requestId = `s${++this.stateSeq}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingState.delete(requestId)
        reject(new Error('The embed did not answer getState() within 5 s.'))
      }, STATE_TIMEOUT_MS)
      this.pendingState.set(requestId, (state) => {
        clearTimeout(timer)
        resolve(state)
      })
      this.post({ type: 'ds:get-state', version: EMBED_PROTOCOL_VERSION, requestId })
    })
  }

  private embedUrl(): string {
    let params: Record<string, string | number | boolean> | undefined
    const rawParams = this.getAttribute('params')
    if (rawParams) {
      try {
        params = JSON.parse(rawParams) as Record<string, string | number | boolean>
      } catch {
        console.warn('[datasquares-embed] params must be a JSON object.')
      }
    }
    const opts = {
      baseUrl: this.baseUrl,
      theme: this.getAttribute('theme') ?? undefined,
      toolbar: boolAttr(this.getAttribute('toolbar')),
      primaryColor: this.getAttribute('primary-color') ?? undefined,
      logoUrl: this.getAttribute('logo-url') ?? undefined,
      page: this.getAttribute('page') ?? undefined,
      tabs: boolAttr(this.getAttribute('tabs')),
      background: this.getAttribute('background') ?? undefined,
      font: (this.getAttribute('font') as EmbedFont | null) ?? undefined,
      padding: (this.getAttribute('padding') as 'none' | 'compact' | 'normal' | null) ?? undefined,
      item: this.getAttribute('item') ?? undefined,
      menu: (this.getAttribute('menu') as EmbedMenuLayout | null) ?? undefined,
      ...(params ? { params } : {}),
    }
    const shareToken = this.getAttribute('share-token')
    const contentId = this.getAttribute('content-id')
    if (shareToken && contentId) {
      if (shareToken.length > MAX_EMBED_TOKEN_CHARS) console.warn('[datasquares-embed] share-token is too long.')
      return buildEmbedUrl({ ...opts, contentId, token: shareToken })
    }
    return buildSessionEmbedUrl(opts)
  }

  private onMessage = (msg: EmbedOutMessage) => {
    switch (msg.type) {
      case 'ds:ready':
        if (msg.contentType === 'chat') return
        this.emit('ds-ready', { contentType: msg.contentType, pages: msg.pages, item: msg.item ?? null, items: msg.items ?? [] })
        break
      case 'ds:item-change':
        this.emit('ds-item-change', { item: msg.item })
        break
      case 'ds:page-change':
        this.emit('ds-page-change', { pageId: msg.pageId })
        break
      case 'ds:point-click':
        this.emit('ds-point-click', { cardId: msg.cardId, value: msg.value })
        break
      case 'ds:filter-change':
        this.emit('ds-filter-change', { filters: msg.filters })
        break
      case 'ds:resize':
        this.contentHeight = msg.height
        if (this.hasAttribute('auto-height')) this.box.style.height = `${Math.max(0, Math.ceil(msg.height))}px`
        this.emit('ds-resize', { height: msg.height })
        break
      case 'ds:state': {
        const done = msg.requestId ? this.pendingState.get(msg.requestId) : undefined
        if (done && msg.requestId) {
          this.pendingState.delete(msg.requestId)
          done(msg.state)
        }
        break
      }
    }
  }

  private render(): void {
    if (!this.box) return
    const auto = this.hasAttribute('auto-height')
    this.box.style.height = auto && this.contentHeight !== null ? `${Math.ceil(this.contentHeight)}px` : cssSize(this.getAttribute('height'), '600px')
    const iframe = this.ensureFrame(this.onMessage)
    if (!iframe) return
    if (!iframe.isConnected) this.box.append(iframe)
    this.navigate(this.embedUrl())
  }
}

/** Define `<datasquares-chat>` and `<datasquares-embed>` (once: a name already defined keeps its own). */
export function defineDataSquaresElements(registry: CustomElementRegistry | undefined = typeof customElements === 'undefined' ? undefined : customElements): void {
  if (!registry) return
  if (!registry.get('datasquares-chat')) registry.define('datasquares-chat', DataSquaresChatElement)
  if (!registry.get('datasquares-embed')) registry.define('datasquares-embed', DataSquaresEmbedElement)
}

defineDataSquaresElements()

declare global {
  interface HTMLElementTagNameMap {
    'datasquares-chat': DataSquaresChatElement
    'datasquares-embed': DataSquaresEmbedElement
  }
}

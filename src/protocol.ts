/**
 * The ds:* postMessage protocol between a DataSquares embed iframe and the
 * page hosting it — the host's side of the protocol.
 *
 * ⚠ KEEP IN SYNC with the embed page's copy of these types, the embed
 * side. The SDK must be self-contained for external consumers, so the types
 * are duplicated rather than imported; the protocol is deliberately small and
 * versioned to make that survivable. Additive changes only — a breaking change
 * bumps EMBED_PROTOCOL_VERSION on both sides.
 */

export const EMBED_PROTOCOL_VERSION = 1 as const
/** 0.8: the chat's theme tokens (chat-theme.ts). */
import type { SetThemeCommand } from './chat-theme.js'
export type { SetThemeCommand }

/** A filter as the embed reports it (chart clicks, slicers). */
export interface EmbedFilter {
  fieldId: string
  operator: string
  value?: unknown
  values?: unknown[]
  [key: string]: unknown
}

/** What an embed shows: a dashboard, a report, or a presentation (in present mode). */
export type EmbedContentType = 'dashboard' | 'report' | 'presentation'

const CONTENT_TYPES: ReadonlySet<unknown> = new Set<EmbedContentType>(['dashboard', 'report', 'presentation'])

/**
 * An item of a person's menu (a token whose content is `{ type: 'menu' }`): its label in the embed app, else the
 * content's own name, and the section heading it sits under.
 */
export interface EmbedMenuItem {
  id: string
  type: EmbedContentType
  name: string
  section: string | null
}

// ── Embed → host (events the SDK surfaces as callbacks) ─────────────────

export interface EmbedReadyMessage {
  type: 'ds:ready'
  version: typeof EMBED_PROTOCOL_VERSION
  /**
   * `menu` while the embed's gallery shows the person's menu and no item is open yet; `chat` for the AI chat embedded on
   * its own (<DataSquaresChat>), whose `items` are the menu it asks about (none when it asks about one view).
   */
  contentType: EmbedContentType | 'menu' | 'chat'
  /** A dashboard's pages; none for a report, a one-page dashboard or a presentation. */
  pages: Array<{ id: string; name: string }>
  /**
   * The item shown, of a menu; null for an embed of one item (or a gallery with none open). Absent from an embed that
   * predates menus, which the SDK reads as null.
   */
  item?: EmbedMenuItem | null
  /** The person's menu, in order; empty for an embed of one item. Absent from an embed that predates menus (none). */
  items?: EmbedMenuItem[]
  /**
   * 0.9.0, the chat (`contentType: 'chat'`): its look, so the SDK's loading and error states match it the next time
   * (`dark`, and its `background`, `text`, `mutedText` and `primary` colours). Absent from a page before 0.9.0.
   */
  look?: { dark: boolean; background?: string; text?: string; mutedText?: string; primary?: string }
}

/** Another item of the menu is shown: picked in the embed's own menu, or opened by the host. */
export interface EmbedItemChangeMessage {
  type: 'ds:item-change'
  version: typeof EMBED_PROTOCOL_VERSION
  item: EmbedMenuItem
}

export interface EmbedResizeMessage {
  type: 'ds:resize'
  version: typeof EMBED_PROTOCOL_VERSION
  height: number
}

/** `expired`: an embedded person's session ended and the host gave no new signed token (two keys, below). */
export type EmbedErrorKind = 'invalid' | 'forbidden' | 'network' | 'password-required' | 'expired'

export interface EmbedErrorMessage {
  type: 'ds:error'
  version: typeof EMBED_PROTOCOL_VERSION
  kind: EmbedErrorKind
  /**
   * The server's reason, when the embed gives it (`EMBED_TENANT_MISMATCH`, `EMBED_ATTRIBUTES_REFUSED`, …). The guard
   * leaves it unchecked; `boundedErrorCode` keeps a well-formed one.
   */
  code?: string
}

export interface EmbedPageChangeMessage {
  type: 'ds:page-change'
  version: typeof EMBED_PROTOCOL_VERSION
  pageId: string
}

export interface EmbedPointClickMessage {
  type: 'ds:point-click'
  version: typeof EMBED_PROTOCOL_VERSION
  cardId: string
  value: string
}

export interface EmbedFilterChangeMessage {
  type: 'ds:filter-change'
  version: typeof EMBED_PROTOCOL_VERSION
  filters: EmbedFilter[]
}

export interface EmbedState {
  pageId: string | null
  params: Record<string, unknown>
}

export interface EmbedStateMessage {
  type: 'ds:state'
  version: typeof EMBED_PROTOCOL_VERSION
  requestId?: string
  state: EmbedState
}

/**
 * Two keys: the embed asks its host for the person's signed token — when it starts,
 * and again when its session is about to end — and the host answers with a `ds:token` command. The token never rides
 * in a URL.
 */
export interface EmbedTokenRequestMessage {
  type: 'ds:token-request'
  version: typeof EMBED_PROTOCOL_VERSION
  reason: 'start' | 'renew'
}

/** Where an answer's chart or table was read from: a card of the app's content, or a result the analyst queried. */
export type ChatVisualSource = 'card' | 'query'

/** The periods a date column may be grouped by. */
export type ChatDateGrain = 'day' | 'week' | 'month' | 'quarter' | 'year'

/**
 * How the chat wrote a column of an answer's chart or table (in the embed app's locale and currency), beside the raw
 * values: a number or a percentage (a fraction: 0.31 is 31%) with its decimals, an amount in a currency (ISO 4217), or a
 * date by the period it was grouped by (the value is text such as `2026-11-01`).
 */
export type ChatColumnFormat =
  | { kind: 'number' | 'percent'; decimals?: number }
  | { kind: 'currency'; currency: string; decimals?: number }
  | { kind: 'date'; grain?: ChatDateGrain }

/**
 * A chart an answer showed, as data: drawn from the server's own rows, never numbers the model wrote. `labels` are the
 * categories (or dates) along it; each series has one value a label (null: none) and may say how the chat wrote them
 * (`format`); `labelFormat`, how it wrote the labels when they are dates grouped by a period. `item` is the dashboard
 * or report it was read from (a `card` source); `truncated`: there was more than it carries.
 *
 * `labelName` is the column that names the labels. A chart split by a second grouping (one series for each value of
 * it, such as one line for each category) also says that grouping (`seriesName`) and the number every series draws
 * (`valueName`); its series' names are that grouping's values. Read the columns by these names, never by matching a
 * heading's words. `kept: 'latest'`: a time axis that was cut kept its latest points.
 */
export interface ChatChart {
  title: string
  kind: 'bar' | 'line' | 'area' | 'pie'
  labels: string[]
  series: Array<{ name: string; values: Array<number | null>; format?: ChatColumnFormat }>
  labelFormat?: ChatColumnFormat
  labelName?: string
  seriesName?: string
  valueName?: string
  stacked?: boolean
  source?: ChatVisualSource
  item?: { id: string; name: string } | null
  truncated?: boolean
  kept?: 'latest'
}

/**
 * A table an answer showed, as data: its columns and rows, from the server's own rows. `formats`: how the chat wrote
 * each column, in the columns' order (null: as it is), present only when it says one.
 */
export interface ChatTable {
  title: string
  columns: string[]
  rows: Array<Array<string | number | boolean | null>>
  formats?: Array<ChatColumnFormat | null>
  source?: ChatVisualSource
  item?: { id: string; name: string } | null
  truncated?: boolean
}

/**
 * The person's organization is running low on AI credits: whole credits it has left (rounded down) and the chat's own
 * line (which names no figure). Carried by each answer while it is low.
 */
export interface ChatCreditsLow {
  left: number
  message: string
}

/**
 * The chat's answer is finished, as kept (`blocked`: it was withheld), with the follow-up questions it offers and its
 * number in the conversation (null when it was not kept), as a rating names it. `charts` and `tables`: what it showed,
 * present only when it showed something; `creditsLow`, when the person's organization is running low on AI credits. The
 * guard leaves them unchecked; `boundedChatCharts` / `boundedChatTables` / `boundedCreditsLow` keep what is well-formed.
 */
export interface EmbedChatAnswerMessage {
  type: 'ds:chat-answer'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string | null
  question: string
  answer: string
  blocked: boolean
  followUps?: string[]
  answerIndex?: number | null
  charts?: ChatChart[]
  tables?: ChatTable[]
  creditsLow?: ChatCreditsLow
}

/** Why the person said an answer was not helpful. */
export type ChatFeedbackReason = 'wrong_number' | 'wrong_scope' | 'wrong_data' | 'incomplete' | 'not_what_i_asked' | 'too_long' | 'other'

/** The person rated an answer: helpful (`up`) or not (`down`, and why). `note` is what they typed, for you only. */
export interface EmbedChatFeedbackMessage {
  type: 'ds:chat-feedback'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string
  answerIndex: number
  rating: 'up' | 'down'
  reason: ChatFeedbackReason | null
  note: string | null
}

/**
 * The person added a chart or a table of an answer to a dashboard of theirs. Only in a chat for people of your own
 * company, where the embed app allows it; a customer's chat and the standalone analyst never offer it.
 */
export interface EmbedChatSavedMessage {
  type: 'ds:chat-saved'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string
  answerIndex: number
  /** The chart's or the table's title: the new card's name. */
  title: string
  dashboardId: string
  dashboardName: string
}

/** The person picked a question instead of typing it: a follow-up under an answer, or one of the suggestions. */
export interface EmbedChatFollowUpMessage {
  type: 'ds:chat-follow-up'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string | null
  question: string
  source: 'follow-up' | 'suggestion'
}

/** The chat shows another conversation (a new one: null until its first answer). */
export interface EmbedConversationChangeMessage {
  type: 'ds:conversation-change'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string | null
}

/**
 * One of the embed app's monthly budgets or hourly limits stopped a question: the person's, or their organization's. A
 * budget says what is left (`left`: whole credits, 0) and, when a monthly amount will come back, when (`resetsAt`: an
 * ISO 8601 instant). The guard leaves those two unchecked; `chatLimitExtras` keeps them when well-formed.
 */
export interface EmbedChatLimitMessage {
  type: 'ds:chat-limit'
  version: typeof EMBED_PROTOCOL_VERSION
  code: 'EMBED_AI_BUDGET_REACHED' | 'EMBED_AI_RATE_LIMITED'
  scope: 'person' | 'tenant' | null
  message: string
  left?: number
  resetsAt?: string
}

/**
 * Where the chat sits: filling a box of your page, as a floating panel, docked to the right or left edge of the window
 * at full height (0.6), or over the whole window.
 */
export type ChatMode = 'inline' | 'panel' | 'docked' | 'fullscreen'

/**
 * How the chat is laid out (0.6): the conversation alone, or `split` — the conversation on the left and the result
 * canvas on the right (the latest chart or table large; an earlier one when its answer is chosen). Split needs room:
 * where the chat is narrower than about 830 px it shows the conversation alone, and splits again when there is room.
 */
export type ChatLayout = 'conversation' | 'split'

/**
 * The chat's named views (0.6), each a place and a layout: `side` (docked, the conversation), `fullscreen` (over the
 * window, the conversation) and `split` (over the window, the conversation beside the result canvas). The views you
 * allow are what the switch in the chat's heading lists.
 */
export type ChatView = 'side' | 'fullscreen' | 'split'

/** Each view's place and layout. */
export const CHAT_VIEWS: Readonly<Record<ChatView, { mode: ChatMode; layout: ChatLayout }>> = {
  side: { mode: 'docked', layout: 'conversation' },
  fullscreen: { mode: 'fullscreen', layout: 'conversation' },
  // 0.8: split is a docked panel about twice the side panel's width (it covered the window before).
  split: { mode: 'docked', layout: 'split' },
}

const VIEW_NAMES: ReadonlySet<unknown> = new Set<ChatView>(['side', 'fullscreen', 'split'])

/** Whether a value is one of the chat's views. */
export const isChatView = (v: unknown): v is ChatView => VIEW_NAMES.has(v)

/**
 * The view a place and a layout make: the split layout anywhere is `split`; else docked is `side`, full screen
 * `fullscreen`; an inline box or a floating panel with the conversation alone is none of them (null).
 */
export function chatViewOf(mode: ChatMode, layout: ChatLayout): ChatView | null {
  if (layout === 'split') return 'split'
  if (mode === 'docked') return 'side'
  if (mode === 'fullscreen') return 'fullscreen'
  return null
}

/** A list of views, from untrusted data (an attribute, a prop): the known ones, each once, in order. */
export function chatViewsOf(list: unknown): ChatView[] {
  if (!Array.isArray(list)) return []
  const out: ChatView[] = []
  for (const v of list) if (isChatView(v) && !out.includes(v)) out.push(v)
  return out
}

/**
 * The person asked, in the chat's own controls, to show it another way (`minimized`: fold a panel to its launcher, or
 * close a docked chat; `docked` only from a chat that was told it is docked).
 */
export interface EmbedModeRequestMessage {
  type: 'ds:mode-request'
  version: typeof EMBED_PROTOCOL_VERSION
  mode: ChatMode | 'minimized'
}

/** 0.6: the person picked a view in the chat's switch (only the views you allow are offered). */
export interface EmbedViewRequestMessage {
  type: 'ds:view-request'
  version: typeof EMBED_PROTOCOL_VERSION
  view: ChatView
}

export type EmbedOutMessage =
  | EmbedChatFeedbackMessage
  | EmbedChatSavedMessage
  | EmbedChatFollowUpMessage
  | EmbedReadyMessage
  | EmbedChatAnswerMessage
  | EmbedConversationChangeMessage
  | EmbedChatLimitMessage
  | EmbedModeRequestMessage
  | EmbedViewRequestMessage
  | EmbedItemChangeMessage
  | EmbedResizeMessage
  | EmbedErrorMessage
  | EmbedPageChangeMessage
  | EmbedPointClickMessage
  | EmbedFilterChangeMessage
  | EmbedStateMessage
  | EmbedTokenRequestMessage

// ── Host → embed (commands the SDK sends) ───────────────────────────────

export interface SetParamsCommand {
  type: 'ds:set-params'
  version: typeof EMBED_PROTOCOL_VERSION
  params: Record<string, unknown>
}

export interface SetPageCommand {
  type: 'ds:set-page'
  version: typeof EMBED_PROTOCOL_VERSION
  pageId: string
}

export interface RefreshCommand {
  type: 'ds:refresh'
  version: typeof EMBED_PROTOCOL_VERSION
}

export interface GetStateCommand {
  type: 'ds:get-state'
  version: typeof EMBED_PROTOCOL_VERSION
  requestId?: string
}

/** The host's answer to a token request: a short-lived token its server signed for this person. */
export interface TokenCommand {
  type: 'ds:token'
  version: typeof EMBED_PROTOCOL_VERSION
  token: string
}

/** Open another item of the person's menu (an id not in it is ignored by the embed). */
export interface OpenCommand {
  type: 'ds:open'
  version: typeof EMBED_PROTOCOL_VERSION
  itemId: string
}

/** Ask the chat a question, as if the person had typed it (1 to 2,000 characters). */
export interface AskCommand {
  type: 'ds:ask'
  version: typeof EMBED_PROTOCOL_VERSION
  question: string
}

/** Start a new conversation in the chat. */
export interface NewConversationCommand {
  type: 'ds:new-conversation'
  version: typeof EMBED_PROTOCOL_VERSION
}

/** Open one of the person's earlier conversations (one not theirs, or ended, is ignored). */
export interface OpenConversationCommand {
  type: 'ds:open-conversation'
  version: typeof EMBED_PROTOCOL_VERSION
  conversationId: string
}

/**
 * How the host shows the chat now, so it draws the controls that go with it; `exitTo` is full screen's way back.
 *
 * 0.6, additive: `mode` stays one a 0.5 chat page knows (a docked chat is sent as `panel`, whose Minimize closes it);
 * `place: 'docked'` says it is docked, and `exitPlace: 'docked'` that full screen goes back to the dock. `layout:
 * 'split'` asks for the conversation beside the result canvas. `views` lists the views the host allows, in order: the
 * chat then draws one switch of those views in place of its full-screen control (an empty list: no switch). Each is
 * sent only when it says something, so a chat of 0.5 hears what it always heard.
 */
export interface SetModeCommand {
  type: 'ds:set-mode'
  version: typeof EMBED_PROTOCOL_VERSION
  mode: 'inline' | 'panel' | 'fullscreen'
  exitTo?: 'inline' | 'panel'
  place?: 'docked'
  exitPlace?: 'docked'
  layout?: 'split'
  views?: ChatView[]
  /**
   * 0.7, additive: `closable`: your page owns the opening, so the chat draws a Close in every view (it asks
   * `minimized`, which closes it). `escape: 'close'`: Esc in the chat closes it (in the dock, or in the view it was
   * opened in); without it, Esc in full screen goes back as before.
   */
  closable?: true
  escape?: 'close'
}

/** 0.7: your lines, shown by the chat beside its own sentence when a limit stops a question (300 characters each). */
export interface ChatHostTexts {
  /** The organization's AI credits are used up. */
  creditsUsedUp?: string
  /** The person's own monthly AI credits are used up. */
  personBudgetReached?: string
  /** An hourly limit stopped the question. */
  rateLimited?: string
}

/** 0.7: tell the chat your lines for its limits. A chat of 0.6 ignores the command. */
export interface SetTextsCommand {
  type: 'ds:set-texts'
  version: typeof EMBED_PROTOCOL_VERSION
  texts: ChatHostTexts
}

/**
 * What the person is looking at in your page, for the chat: each question carries it until the next. A hint, never
 * access: an item outside the person's menu is ignored, and the filters only narrow what the item's cards show.
 */
export interface ChatContext {
  /** The menu item the person is on: its id, as `onReady`'s items and `<DataSquaresEmbed onItemChange>` give it. */
  itemId?: string
  /** A card (or report block) on it, in focus. */
  cardId?: string
  /** The filters the person has on it, as `<DataSquaresEmbed onFilterChange>` gives them (20 at most). */
  filters?: EmbedFilter[]
  /** A short line about what the person is doing (300 characters at most). */
  note?: string
  /** The chat's name for it, on the chip above the question field (80 at most; default the menu item's name). */
  label?: string
}

/** Tell the chat what the person is looking at (null: nothing). */
export interface SetContextCommand {
  type: 'ds:set-context'
  version: typeof EMBED_PROTOCOL_VERSION
  context: ChatContext | null
}

export type EmbedInMessage =
  | SetContextCommand
  | SetTextsCommand
  | SetThemeCommand
  | SetParamsCommand
  | SetPageCommand
  | RefreshCommand
  | GetStateCommand
  | TokenCommand
  | OpenCommand
  | AskCommand
  | NewConversationCommand
  | OpenConversationCommand
  | SetModeCommand

/** The longest question the chat takes. */
export const MAX_CHAT_QUESTION_CHARS = 2000

/** The longest token the embed accepts in a `ds:token` (it drops a longer or an empty one). */
export const MAX_EMBED_TOKEN_CHARS = 8192

const OUT_TYPES = new Set([
  'ds:ready',
  'ds:item-change',
  'ds:resize',
  'ds:error',
  'ds:page-change',
  'ds:point-click',
  'ds:filter-change',
  'ds:state',
  'ds:token-request',
  'ds:chat-answer',
  'ds:conversation-change',
  'ds:chat-limit',
  'ds:mode-request',
  'ds:view-request',
  'ds:chat-feedback',
  'ds:chat-saved',
  'ds:chat-follow-up',
])

/** The bounds the chat holds a context to (it ignores one past them). */
export const CHAT_CONTEXT_LIMITS = { itemId: 64, cardId: 255, note: 300, label: 80, filters: 20 } as const

const FEEDBACK_REASONS: ReadonlySet<unknown> = new Set(['wrong_number', 'wrong_scope', 'wrong_data', 'incomplete', 'not_what_i_asked', 'too_long', 'other'])

const MODE_REQUESTS: ReadonlySet<unknown> = new Set(['inline', 'panel', 'docked', 'fullscreen', 'minimized'])

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const isPage = (p: unknown): boolean => isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string'

const isMenuItem = (i: unknown): i is EmbedMenuItem =>
  isRecord(i) &&
  typeof i.id === 'string' &&
  CONTENT_TYPES.has(i.type) &&
  typeof i.name === 'string' &&
  (i.section === null || typeof i.section === 'string')

/** The most of an answer's charts and tables the SDK keeps: what is past them is left out, and a chart or table cut short is `truncated`. */
export const CHAT_VISUAL_LIMITS = { charts: 3, tables: 3, labels: 50, columns: 12, rows: 200 } as const

const CHART_KINDS: ReadonlySet<unknown> = new Set(['bar', 'line', 'area', 'pie'])

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Whole and not negative, as credits are counted (a safe integer, so it is exact). */
const isWholeCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

/** The most decimals a format keeps (what every browser's Intl.NumberFormat takes). */
const MAX_FORMAT_DECIMALS = 20

const DATE_GRAINS: ReadonlySet<unknown> = new Set<ChatDateGrain>(['day', 'week', 'month', 'quarter', 'year'])

/**
 * A column format, from untrusted message data: its known fields only, each kept when well-formed (`decimals` a whole
 * number from 0 to 20, a `grain` of the five). A currency format needs a three-letter code (written in capitals); one
 * without, or an unknown `kind`, is no format (undefined).
 */
export function boundedColumnFormat(value: unknown): ChatColumnFormat | undefined {
  if (!isRecord(value)) return undefined
  const decimals = isWholeCount(value.decimals) && value.decimals <= MAX_FORMAT_DECIMALS ? { decimals: value.decimals } : {}
  switch (value.kind) {
    case 'number':
    case 'percent':
      return { kind: value.kind, ...decimals }
    case 'currency':
      if (typeof value.currency !== 'string' || !/^[A-Za-z]{3}$/.test(value.currency)) return undefined
      return { kind: 'currency', currency: value.currency.toUpperCase(), ...decimals }
    case 'date':
      return { kind: 'date', ...(DATE_GRAINS.has(value.grain) ? { grain: value.grain as ChatDateGrain } : {}) }
    default:
      return undefined
  }
}

/** A table's `formats`, one a column (null: none or not well-formed); undefined when not one is left. */
function boundedFormats(value: unknown, columns: number): Array<ChatColumnFormat | null> | undefined {
  if (!Array.isArray(value)) return undefined
  const out = Array.from({ length: columns }, (_, i) => boundedColumnFormat(value[i]) ?? null)
  return out.some((f) => f !== null) ? out : undefined
}

/** The longest running-low line kept (the chat's own is one short sentence). */
const MAX_CREDITS_LOW_MESSAGE_CHARS = 200

/**
 * An answer's `creditsLow`, from untrusted message data: `left` whole credits (0 or more) and a line of 1 to 200
 * characters; undefined when either is not so.
 */
export function boundedCreditsLow(value: unknown): ChatCreditsLow | undefined {
  if (!isRecord(value) || !isWholeCount(value.left)) return undefined
  const message = value.message
  if (typeof message !== 'string' || !message.trim() || message.length > MAX_CREDITS_LOW_MESSAGE_CHARS) return undefined
  return { left: value.left, message }
}

/** An ISO 8601 instant: a date, a time and a zone (`Z` or an offset), as the server writes `toISOString()`. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/

/**
 * A limit's `left` and `resetsAt`, from untrusted message data, each kept only when well-formed: `left` whole credits
 * (0 or more); `resetsAt` an ISO 8601 instant that parses as a date.
 */
export function chatLimitExtras(msg: { left?: unknown; resetsAt?: unknown }): { left?: number; resetsAt?: string } {
  const out: { left?: number; resetsAt?: string } = {}
  if (isWholeCount(msg.left)) out.left = msg.left
  const at = msg.resetsAt
  if (typeof at === 'string' && at.length <= 40 && ISO_INSTANT.test(at) && Number.isFinite(Date.parse(at))) out.resetsAt = at
  return out
}

/** A `ds:error`'s `code`, from untrusted message data: letters, digits and underscores, 1 to 64; undefined otherwise. */
export function boundedErrorCode(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(value) ? value : undefined
}

/** The optional fields a chart and a table share, each kept only when well-formed. */
function visualExtras(v: Record<string, unknown>): Pick<ChatTable, 'source' | 'item'> {
  const out: Pick<ChatTable, 'source' | 'item'> = {}
  if (v.source === 'card' || v.source === 'query') out.source = v.source
  if (v.item === null) out.item = null
  else if (isRecord(v.item) && typeof v.item.id === 'string' && typeof v.item.name === 'string') out.item = { id: v.item.id, name: v.item.name }
  return out
}

/** The longest column name kept (the chat's own are a heading's length). */
const MAX_COLUMN_NAME_CHARS = 255

/** A chart's `labelName`, `seriesName` and `valueName`, each kept when it is text of 1 to 255 characters. */
function chartNames(c: Record<string, unknown>): Pick<ChatChart, 'labelName' | 'seriesName' | 'valueName'> {
  const out: Pick<ChatChart, 'labelName' | 'seriesName' | 'valueName'> = {}
  for (const key of ['labelName', 'seriesName', 'valueName'] as const) {
    const v = c[key]
    if (typeof v === 'string' && v.length > 0 && v.length <= MAX_COLUMN_NAME_CHARS) out[key] = v
  }
  return out
}

function boundedChart(c: unknown): ChatChart | null {
  if (!isRecord(c) || typeof c.title !== 'string' || !CHART_KINDS.has(c.kind)) return null
  if (!Array.isArray(c.labels) || c.labels.length === 0 || !c.labels.every((l) => typeof l === 'string')) return null
  if (!Array.isArray(c.series)) return null
  const labels = (c.labels as string[]).slice(0, CHAT_VISUAL_LIMITS.labels)
  const series: ChatChart['series'] = []
  for (const s of c.series) {
    if (!isRecord(s) || typeof s.name !== 'string' || !Array.isArray(s.values)) continue
    if (!s.values.every((v) => v === null || isFiniteNumber(v))) continue
    const format = boundedColumnFormat(s.format)
    series.push({ name: s.name, values: (s.values as Array<number | null>).slice(0, labels.length), ...(format ? { format } : {}) })
  }
  if (series.length === 0) return null
  const cut = labels.length < c.labels.length
  const labelFormat = boundedColumnFormat(c.labelFormat)
  return {
    title: c.title,
    kind: c.kind as ChatChart['kind'],
    labels,
    series,
    ...(labelFormat ? { labelFormat } : {}),
    ...chartNames(c),
    ...(typeof c.stacked === 'boolean' ? { stacked: c.stacked } : {}),
    ...visualExtras(c),
    ...(cut ? { truncated: true } : typeof c.truncated === 'boolean' ? { truncated: c.truncated } : {}),
    ...(c.kept === 'latest' ? { kept: 'latest' as const } : {}),
  }
}

const isCell = (v: unknown): v is string | number | boolean | null => v === null || typeof v === 'string' || typeof v === 'boolean' || isFiniteNumber(v)

function boundedTable(t: unknown): ChatTable | null {
  if (!isRecord(t) || typeof t.title !== 'string') return null
  if (!Array.isArray(t.columns) || t.columns.length === 0 || !t.columns.every((c) => typeof c === 'string')) return null
  if (!Array.isArray(t.rows)) return null
  const columns = (t.columns as string[]).slice(0, CHAT_VISUAL_LIMITS.columns)
  const rows: ChatTable['rows'] = []
  let cut = columns.length < t.columns.length
  for (const r of t.rows) {
    if (!Array.isArray(r) || !r.every(isCell)) continue
    if (rows.length === CHAT_VISUAL_LIMITS.rows) {
      cut = true
      break
    }
    rows.push(r.slice(0, columns.length))
  }
  const formats = boundedFormats(t.formats, columns.length)
  return {
    title: t.title,
    columns,
    rows,
    ...(formats ? { formats } : {}),
    ...visualExtras(t),
    ...(cut ? { truncated: true } : typeof t.truncated === 'boolean' ? { truncated: t.truncated } : {}),
  }
}

/**
 * An answer's `charts`, from untrusted message data: only the well-formed ones (text where text is expected, a `kind`
 * of the four, values that are numbers or null), 3 at most, each with 50 labels at most; undefined when none is left.
 */
export function boundedChatCharts(value: unknown): ChatChart[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: ChatChart[] = []
  for (const c of value) {
    const chart = boundedChart(c)
    if (chart) out.push(chart)
    if (out.length === CHAT_VISUAL_LIMITS.charts) break
  }
  return out.length > 0 ? out : undefined
}

/**
 * An answer's `tables`, from untrusted message data: only the well-formed ones (text columns, rows of text, numbers,
 * true/false or null), 3 at most, each with 12 columns and 200 rows at most; undefined when none is left.
 */
export function boundedChatTables(value: unknown): ChatTable[] | undefined {
  if (!Array.isArray(value)) return undefined
  const out: ChatTable[] = []
  for (const t of value) {
    const table = boundedTable(t)
    if (table) out.push(table)
    if (out.length === CHAT_VISUAL_LIMITS.tables) break
  }
  return out.length > 0 ? out : undefined
}

/**
 * Structural guard over untrusted postMessage data. The host validates source
 * and origin before this runs, but the shape still gets checked field-by-field:
 * any script inside a compromised embed page could post arbitrary data from
 * the right window at the right origin.
 *
 * A message of another protocol version is refused: a breaking change bumps
 * EMBED_PROTOCOL_VERSION, and an SDK that does not know the new shapes must
 * not read them as the old ones. An error `kind` is any text, though — a kind
 * added later still reaches `onError` rather than vanishing.
 */
export function isEmbedOutMessage(data: unknown): data is EmbedOutMessage {
  if (!isRecord(data)) return false
  const msg = data
  if (msg.version !== EMBED_PROTOCOL_VERSION) return false
  if (typeof msg.type !== 'string' || !OUT_TYPES.has(msg.type)) return false
  switch (msg.type) {
    case 'ds:resize':
      return typeof msg.height === 'number' && Number.isFinite(msg.height) && msg.height >= 0
    case 'ds:ready':
      return (
        (CONTENT_TYPES.has(msg.contentType) || msg.contentType === 'menu' || msg.contentType === 'chat') &&
        Array.isArray(msg.pages) &&
        msg.pages.every(isPage) &&
        (msg.item === undefined || msg.item === null || isMenuItem(msg.item)) &&
        (msg.items === undefined || (Array.isArray(msg.items) && msg.items.every(isMenuItem)))
      )
    case 'ds:item-change':
      return isMenuItem(msg.item)
    case 'ds:error':
      return typeof msg.kind === 'string'
    case 'ds:page-change':
      return typeof msg.pageId === 'string'
    case 'ds:point-click':
      return typeof msg.cardId === 'string' && typeof msg.value === 'string'
    case 'ds:filter-change':
      return Array.isArray(msg.filters) && msg.filters.every(isRecord)
    case 'ds:state':
      return (
        (msg.requestId === undefined || typeof msg.requestId === 'string') &&
        isRecord(msg.state) &&
        (msg.state.pageId === null || typeof msg.state.pageId === 'string') &&
        isRecord(msg.state.params)
      )
    case 'ds:token-request':
      return msg.reason === 'start' || msg.reason === 'renew'
    case 'ds:chat-answer':
      return (
        (msg.conversationId === null || typeof msg.conversationId === 'string') &&
        typeof msg.question === 'string' &&
        typeof msg.answer === 'string' &&
        typeof msg.blocked === 'boolean' &&
        (msg.followUps === undefined || (Array.isArray(msg.followUps) && msg.followUps.every((f) => typeof f === 'string'))) &&
        (msg.answerIndex === undefined || msg.answerIndex === null || (Number.isInteger(msg.answerIndex) && (msg.answerIndex as number) >= 0))
      )
    case 'ds:chat-saved':
      return (
        typeof msg.conversationId === 'string' &&
        Number.isInteger(msg.answerIndex) &&
        (msg.answerIndex as number) >= 0 &&
        typeof msg.title === 'string' &&
        typeof msg.dashboardId === 'string' &&
        msg.dashboardId.length > 0 &&
        typeof msg.dashboardName === 'string'
      )
    case 'ds:chat-feedback':
      return (
        typeof msg.conversationId === 'string' &&
        Number.isInteger(msg.answerIndex) &&
        (msg.answerIndex as number) >= 0 &&
        (msg.rating === 'up' || msg.rating === 'down') &&
        (msg.reason === null || FEEDBACK_REASONS.has(msg.reason)) &&
        (msg.note === null || typeof msg.note === 'string')
      )
    case 'ds:chat-follow-up':
      return (
        (msg.conversationId === null || typeof msg.conversationId === 'string') &&
        typeof msg.question === 'string' &&
        (msg.source === 'follow-up' || msg.source === 'suggestion')
      )
    case 'ds:conversation-change':
      return msg.conversationId === null || typeof msg.conversationId === 'string'
    case 'ds:chat-limit':
      return typeof msg.code === 'string' && (msg.scope === null || msg.scope === 'person' || msg.scope === 'tenant') && typeof msg.message === 'string'
    case 'ds:mode-request':
      return MODE_REQUESTS.has(msg.mode)
    case 'ds:view-request':
      return isChatView(msg.view)
    default:
      return false
  }
}

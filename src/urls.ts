/**
 * The embed's URLs. Kept apart from the component (which is a client module) so a server component or a server route
 * can build an embed URL: a function exported from a `'use client'` module is only a client reference on the server.
 */

/** How the embed draws a person's menu (a token naming the embed app's menu); `none`: your page draws its own. */
export type EmbedMenuLayout = 'sidebar' | 'tabs' | 'dropdown' | 'gallery' | 'none'

/** The fonts the embed bundles, and the viewer's own system font. */
export type EmbedFont = 'default' | 'system' | 'inter' | 'geist' | 'space-grotesk' | 'source-serif' | 'jetbrains-mono'

/** The options both embed URLs carry. Each wins over the embed app's look (Administration → Settings → Embedding). */
export interface EmbedUrlOptions {
  baseUrl: string
  /** `light`, `dark`, or `auto` (follows the viewer's system). */
  theme?: string
  toolbar?: boolean
  primaryColor?: string
  logoUrl?: string
  /** The dashboard page to open on (its id). The embed falls back to the first page when it has no such page. */
  page?: string
  /** Show a dashboard's page tabs (default: the app's look, else shown). */
  tabs?: boolean
  /** `default`, `transparent` (your page shows through), or a colour as hex. */
  background?: string
  font?: EmbedFont
  padding?: 'none' | 'compact' | 'normal'
  /** A menu token: the item to open first (its content id). */
  item?: string
  /** A menu token: how to draw the menu (default: the app's). */
  menu?: EmbedMenuLayout
  params?: Record<string, string | number | boolean>
}

/**
 * The DataSquares origin `baseUrl` names: the one origin the component listens to and posts to. Only http(s) — a
 * mistyped or `javascript:`/`data:` base is refused here, with words, instead of failing somewhere inside `new URL`.
 */
export function embedOrigin(baseUrl: string): string {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new TypeError(`DataSquaresEmbed: baseUrl must be an absolute URL such as https://app.datasquares.ai (got ${JSON.stringify(baseUrl)}).`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new TypeError(`DataSquaresEmbed: baseUrl must be an http(s) URL (got ${url.protocol}).`)
  }
  return url.origin
}

function embedUrl(path: string, opts: EmbedUrlOptions): URL {
  const url = new URL(path, embedOrigin(opts.baseUrl))
  if (opts.theme) url.searchParams.set('theme', opts.theme)
  if (opts.toolbar !== undefined) url.searchParams.set('toolbar', String(opts.toolbar))
  if (opts.primaryColor) url.searchParams.set('primaryColor', opts.primaryColor)
  if (opts.logoUrl) url.searchParams.set('logoUrl', opts.logoUrl)
  if (opts.page) url.searchParams.set('page', opts.page)
  if (opts.tabs !== undefined) url.searchParams.set('tabs', String(opts.tabs))
  if (opts.background) url.searchParams.set('background', opts.background)
  if (opts.font) url.searchParams.set('font', opts.font)
  if (opts.padding) url.searchParams.set('padding', opts.padding)
  if (opts.item) url.searchParams.set('item', opts.item)
  if (opts.menu) url.searchParams.set('menu', opts.menu)
  for (const [key, value] of Object.entries(opts.params ?? {})) {
    url.searchParams.set(`p_${key}`, String(value))
  }
  return url
}

/**
 * The session embed's URL: the options only. The person's signed token is handed over by postMessage when the embed
 * asks for it, never in the URL.
 */
export function buildSessionEmbedUrl(opts: EmbedUrlOptions): string {
  return embedUrl('/embed/session', opts).toString()
}

/** A share link's embed URL: its content id in the path, its token in the query. */
export function buildEmbedUrl(opts: EmbedUrlOptions & { contentId: string; token: string }): string {
  const url = embedUrl(`/embed/${encodeURIComponent(opts.contentId)}`, opts)
  // The token first, as the Share dialog's snippet writes it.
  const query = new URLSearchParams([['token', opts.token], ...url.searchParams])
  url.search = query.toString()
  return url.toString()
}

/** The chat's options (<DataSquaresChat>). Each look option wins over the embed app's look, as on the embed. */
export interface ChatUrlOptions {
  baseUrl: string
  /** `light`, `dark`, or `auto` (follows the viewer's system). */
  theme?: string
  primaryColor?: string
  logoUrl?: string
  /** `default`, `transparent` (your page shows through), or a colour as hex. */
  background?: string
  font?: EmbedFont
  /** A menu token: `view` keeps the chat on the item the session opens (`item`); default the whole menu. */
  scope?: 'view' | 'menu'
  /** A menu token: the item the session opens (its content id). */
  item?: string
  /**
   * The analyst alone (`standalone=1`): the chat answers only from the app's data models. Only narrows: without it the
   * app's own setting decides, and a `chat` token is always standalone.
   */
  standalone?: boolean
  /** The chat's heading (default "Ask AI"). */
  title?: string
  /** What the empty chat says. */
  greeting?: string
  /** The question field's placeholder. */
  placeholder?: string
  /** Up to four questions to start with. */
  suggestions?: readonly string[]
  /** One of the person's earlier conversations to open (its id). */
  conversation?: string
  /** 0.10: the assistant's name over its answers (24 characters at most), in place of the embed app's. */
  assistantName?: string
  /** 0.10: the assistant's face, in place of the embed app's: `none`, the `sparkle`, or one of the drawn characters. */
  assistantFace?: AssistantFace
  /**
   * 0.7: the downloads the chat may offer of a result, within what the embed app allows (it can only narrow): `false`,
   * none; a list of `xlsx` and `pdf`. Not set: what the app allows.
   */
  downloads?: false | readonly ChatDownload[]
}

/** 0.10: the drawn characters an assistant's face may be (each shown with a small sparkle, which marks the AI). */
export const ASSISTANT_CHARACTERS = [
  'owl', 'fox', 'cat', 'bear', 'penguin', 'bee', 'octopus', 'robot', 'sprout', 'cloud', 'sun', 'planet',
] as const
export type AssistantCharacter = (typeof ASSISTANT_CHARACTERS)[number]
/** 0.10: the assistant's face: none, DataSquares' sparkle, or one of the drawn characters. */
export type AssistantFace = 'none' | 'sparkle' | AssistantCharacter

/** A result's download: Excel or PDF. */
export type ChatDownload = 'xlsx' | 'pdf'

/**
 * The downloads named, from untrusted input (a plain-JS page, a config value): never throws. Not set, `null` or `true`:
 * what the app allows. `false`: none. A list (or a string of words, "xlsx pdf"): the known ones, each once, any case;
 * a list naming none of them is none. Anything else is none too: a value the chat cannot read narrows, never widens.
 */
export function chatDownloadsOf(value: unknown): false | ChatDownload[] | undefined {
  if (value === undefined || value === null || value === true) return undefined
  if (value === false) return false
  const list = typeof value === 'string' ? value.split(/[\s,]+/) : Array.isArray(value) ? value : null
  if (!list) return false
  const out: ChatDownload[] = []
  for (const raw of list) {
    const v = typeof raw === 'string' ? raw.trim().toLowerCase() : raw
    if ((v === 'xlsx' || v === 'pdf') && !out.includes(v)) out.push(v)
  }
  return out
}

/** Why a `downloads` value is not what it looks like, for a warning while you build (null: nothing to say). */
export function chatDownloadsProblem(value: unknown): string | null {
  if (value === undefined || value === false) return null
  const fix = "Pass false for none, or a list such as ['pdf']."
  if (value === null || value === true) return `\`downloads\` is ${String(value)}: treated as not set (what the app allows). ${fix}`
  const read = chatDownloadsOf(value) as ChatDownload[]
  if (!Array.isArray(value) && typeof value !== 'string') return `\`downloads\` is not false or a list: no downloads are offered. ${fix}`
  const words = (typeof value === 'string' ? value.split(/[\s,]+/) : value).filter((v) => !(typeof v === 'string' && v.trim() === ''))
  const unknown = words.filter((v) => !(typeof v === 'string' && ['xlsx', 'pdf'].includes(v.trim().toLowerCase())))
  if (unknown.length === 0) return typeof value === 'string' ? `\`downloads\` is a string ("${value}"): read as a list. ${fix}` : null
  return `\`downloads\` names ${unknown.map((v) => JSON.stringify(v)).join(', ')}, which the chat does not know (only 'xlsx' and 'pdf'): ${read.length === 0 ? 'no downloads are offered' : 'ignored'}.`
}

/**
 * The AI chat's URL (`/embed/chat`). Like the session embed's, it carries no token: the person's signed token is handed
 * over by postMessage when the chat asks for it.
 */
export function buildChatUrl(opts: ChatUrlOptions): string {
  const url = new URL('/embed/chat', embedOrigin(opts.baseUrl))
  const set = (key: string, value: string | undefined) => {
    if (value) url.searchParams.set(key, value)
  }
  set('theme', opts.theme)
  set('primaryColor', opts.primaryColor)
  set('logoUrl', opts.logoUrl)
  set('background', opts.background)
  set('font', opts.font)
  set('scope', opts.scope)
  set('item', opts.item)
  if (opts.standalone === true) url.searchParams.set('standalone', '1')
  set('title', opts.title)
  set('greeting', opts.greeting)
  set('placeholder', opts.placeholder)
  for (const s of (opts.suggestions ?? []).slice(0, 4)) if (s.trim()) url.searchParams.append('suggestion', s)
  set('conversation', opts.conversation)
  set('assistant', opts.assistantName?.trim())
  set('face', opts.assistantFace)
  const downloads = chatDownloadsOf(opts.downloads)
  if (downloads !== undefined) url.searchParams.set('downloads', downloads === false || downloads.length === 0 ? 'none' : downloads.join(','))
  return url.toString()
}

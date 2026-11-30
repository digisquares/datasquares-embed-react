'use client'
/**
 * useDataSquaresChat() — the chat's state as React state, and its commands, so your page can drive it from its own
 * buttons:
 *
 *   const chat = useDataSquaresChat({ defaultMode: 'panel' })
 *   <button onClick={() => chat.ask('How did sales do this month?')}>Ask about sales</button>
 *   <DataSquaresChat {...chat.bind} baseUrl="…" getToken={…} />
 *
 * The hook holds the chat's mode and whether its panel is open (`bind` passes them, controlled); the person's own
 * switches in the chat reach it through `bind`'s handlers. Pass your own callbacks to the hook, not to the component
 * after `{...chat.bind}`, where they would replace the hook's.
 *
 * `setContext()` tells the chat what the person is looking at (with `<DataSquaresEmbed>` beside it, from its
 * `onItemChange` and `onFilterChange`).
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react'
import type { ChatAnswer, ChatLimit, ChatReadyInfo, DataSquaresChatHandle, DataSquaresChatProps } from './DataSquaresChat.js'
import type { EmbedError, EmbedStatus } from './frame-bridge.js'
import { CHAT_VIEWS, chatViewOf, type ChatContext, type ChatLayout, type ChatMode, type ChatView, type EmbedMenuItem } from './protocol.js'

type HookCallbacks = Pick<
  DataSquaresChatProps,
  | 'onReady'
  | 'onAnswer'
  | 'onConversationChange'
  | 'onLimitReached'
  | 'onError'
  | 'onStatusChange'
  | 'onModeChange'
  | 'onLayoutChange'
  | 'onViewChange'
  | 'onOpenChange'
  | 'onFeedback'
  | 'onSaved'
  | 'onFollowUp'
>

export interface UseDataSquaresChatOptions extends HookCallbacks {
  /** Where the chat sits first (default `panel`). */
  defaultMode?: ChatMode
  /** 0.6: how it is laid out first (default `conversation`). */
  defaultLayout?: ChatLayout
  /** 0.6: the named view shown first (wins over `defaultMode` and `defaultLayout`): the one the person last picked, say. */
  defaultView?: ChatView
  /** `panel` mode: open the panel at first (default false). */
  defaultOpen?: boolean
}

/** Spread onto `<DataSquaresChat>`: its ref, its mode and open (controlled), and the callbacks the hook reads. */
export type DataSquaresChatBinding = Required<HookCallbacks> & {
  ref: RefObject<DataSquaresChatHandle | null>
  mode: ChatMode
  layout: ChatLayout
  open: boolean
  /** The place you named, when you named one: full screen's way back for a chat that starts there. */
  defaultMode?: ChatMode
}

export interface UseDataSquaresChat {
  bind: DataSquaresChatBinding
  status: EmbedStatus
  /** The last error, while `status` is `error`. */
  error: EmbedError | null
  mode: ChatMode
  /** 0.6: how the chat is laid out. */
  layout: ChatLayout
  /** 0.6: the named view shown (null: an inline box or a panel). */
  view: ChatView | null
  /** `panel` and `docked`: whether the chat is open. */
  open: boolean
  /** With a menu token, the menu the chat asks about (empty for one dashboard or report). */
  items: EmbedMenuItem[]
  /** The conversation shown (null: a new one, until its first answer). */
  conversationId: string | null
  /**
   * The latest finished answer (with the charts and tables it showed, when it showed any, and `creditsLow` while the
   * person's organization is running low on AI credits).
   */
  lastAnswer: ChatAnswer | null
  /**
   * The latest budget or hourly limit that stopped a question, with `left` and `resetsAt` when the chat says them
   * (cleared by the next answer).
   */
  limit: ChatLimit | null
  ask: (question: string) => void
  newConversation: () => void
  openConversation: (conversationId: string) => void
  setMode: (mode: ChatMode) => void
  /** 0.6: show one of the named views. */
  setView: (view: ChatView) => void
  setOpen: (open: boolean) => void
  /** Tell the chat what the person is looking at (null: nothing). */
  setContext: (context: ChatContext | null) => void
  reload: () => void
}

export function useDataSquaresChat(options: UseDataSquaresChatOptions = {}): UseDataSquaresChat {
  const ref = useRef<DataSquaresChatHandle | null>(null)
  const callbacksRef = useRef(options)
  callbacksRef.current = options

  const [status, setStatus] = useState<EmbedStatus>('loading')
  const [error, setError] = useState<EmbedError | null>(null)
  const first = options.defaultView ? CHAT_VIEWS[options.defaultView] : undefined
  const [mode, setModeState] = useState<ChatMode>(first?.mode ?? options.defaultMode ?? 'panel')
  const [layout, setLayoutState] = useState<ChatLayout>(first?.layout ?? options.defaultLayout ?? 'conversation')
  const [open, setOpenState] = useState(options.defaultOpen ?? false)
  const [items, setItems] = useState<EmbedMenuItem[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [lastAnswer, setLastAnswer] = useState<ChatAnswer | null>(null)
  const [limit, setLimit] = useState<ChatLimit | null>(null)

  const handlers = useMemo<Required<HookCallbacks>>(
    () => ({
      onStatusChange: (next) => {
        setStatus(next)
        if (next !== 'error') setError(null)
        callbacksRef.current.onStatusChange?.(next)
      },
      onReady: (info: ChatReadyInfo) => {
        setItems(info.items)
        callbacksRef.current.onReady?.(info)
      },
      onAnswer: (answer) => {
        setLastAnswer(answer)
        setLimit(null)
        callbacksRef.current.onAnswer?.(answer)
      },
      onConversationChange: (id) => {
        setConversationId(id)
        callbacksRef.current.onConversationChange?.(id)
      },
      onLimitReached: (next) => {
        setLimit(next)
        callbacksRef.current.onLimitReached?.(next)
      },
      onError: (err) => {
        setError(err)
        callbacksRef.current.onError?.(err)
      },
      onModeChange: (next) => {
        setModeState(next)
        callbacksRef.current.onModeChange?.(next)
      },
      onLayoutChange: (next) => {
        setLayoutState(next)
        callbacksRef.current.onLayoutChange?.(next)
      },
      onViewChange: (next) => callbacksRef.current.onViewChange?.(next),
      onOpenChange: (next) => {
        setOpenState(next)
        callbacksRef.current.onOpenChange?.(next)
      },
      onFeedback: (feedback) => callbacksRef.current.onFeedback?.(feedback),
      onSaved: (saved) => callbacksRef.current.onSaved?.(saved),
      onFollowUp: (pick) => callbacksRef.current.onFollowUp?.(pick),
    }),
    [],
  )
  const named = options.defaultMode
  const bind = useMemo<DataSquaresChatBinding>(() => ({ ref, mode, layout, open, ...(named ? { defaultMode: named } : {}), ...handlers }), [mode, layout, open, named, handlers])

  const ask = useCallback((question: string) => ref.current?.ask(question), [])
  const newConversation = useCallback(() => ref.current?.newConversation(), [])
  const openConversation = useCallback((id: string) => ref.current?.openConversation(id), [])
  // Through the component when it is mounted (it remembers where full screen goes back to), else here.
  const setMode = useCallback((next: ChatMode) => {
    if (ref.current) ref.current.setMode(next)
    else setModeState(next)
  }, [])
  const setView = useCallback((next: ChatView) => {
    if (ref.current) ref.current.setView(next)
    else if (CHAT_VIEWS[next]) {
      setModeState(CHAT_VIEWS[next].mode)
      setLayoutState(CHAT_VIEWS[next].layout)
    }
  }, [])
  const setOpen = useCallback((next: boolean) => {
    if (ref.current) ref.current.setOpen(next)
    else setOpenState(next)
  }, [])
  const reload = useCallback(() => ref.current?.reload(), [])
  const setContext = useCallback((context: ChatContext | null) => ref.current?.setContext(context), [])

  const view = chatViewOf(mode, layout)
  return { bind, status, error, mode, layout, view, open, items, conversationId, lastAnswer, limit, ask, newConversation, openConversation, setMode, setView, setOpen, setContext, reload }
}

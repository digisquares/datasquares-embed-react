'use client'
/**
 * The host's half of a DataSquares frame, shared by <DataSquaresEmbed> and <DataSquaresChat>: the pinned message
 * channel, the commands that wait until the frame listens, the person's signed token on request, the load timeout,
 * and the status. Internal: not exported from the package.
 *
 *  - Inbound messages are accepted only from THIS iframe's window, at the DataSquares origin of `baseUrl`, in a shape
 *    the protocol's guard accepts. Outbound commands go to that exact origin, never '*'.
 *  - A command posted before the page in the frame has spoken waits, and goes out when it first speaks (its bridge then
 *    listens). Of the kinds in `lastWins`, only the last waits. A new `src` (or `reload`) is a new page: commands wait
 *    again, and the status is `loading` again.
 *  - A frame that loads but never speaks within `loadTimeoutMs` is `timeout`.
 *  - 0.8: the page in the frame may load itself again (after a deploy, a chunk it cannot fetch makes it reload): a
 *    second `ds:ready` on the same page, or a second load of the frame, is a new page. The last command of each kind in
 *    `resend` (what the page must know to draw itself: its place, the host's words, the context) is sent to it again.
 *  - `ds:token-request` is answered with `getToken()`'s token (ds:token), at the exact origin; `ds:error` is an error;
 *    `ds:ready` is `ready`. Every message, these included, then reaches `onMessage`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { EMBED_PROTOCOL_VERSION, MAX_EMBED_TOKEN_CHARS, isEmbedOutMessage, type EmbedInMessage, type EmbedOutMessage } from './protocol.js'
import { DEV } from './dev.js'

import { DEFAULT_LOAD_TIMEOUT_MS, TokenShapeError, embedErrorOf, type EmbedError, type EmbedHostErrorKind, type EmbedStatus } from './frame-channel.js'

export { DEFAULT_LOAD_TIMEOUT_MS }
export type { EmbedError, EmbedHostErrorKind, EmbedStatus }

export interface FrameBridgeOptions {
  /** The DataSquares origin of `baseUrl`: the one origin listened to and posted to. */
  embedOrigin: string
  /** The frame's address: a new one is a new page in the frame. */
  src: string
  getToken?: () => Promise<string>
  loadTimeoutMs: number
  /**
   * 0.9.0, the chat: loadTimeoutMs runs from the frame being pointed at its address to its ds:ready (its token and
   * session included), not from its load event to its first word.
   */
  untilReady?: boolean
  /** Command kinds of which only the last waits for the frame. */
  lastWins: ReadonlySet<EmbedInMessage['type']>
  /** Command kinds whose last one is sent again when the page in the frame loads itself again. */
  resend?: ReadonlySet<EmbedInMessage['type']>
  /** The component's name, for the console in development. */
  name: string
  /** Every message the frame sends, after the bridge's own handling. */
  onMessage: (msg: EmbedOutMessage) => void
  onError?: (error: EmbedError) => void
  onStatusChange?: (status: EmbedStatus) => void
}

export function useFrameBridge(o: FrameBridgeOptions) {
  const { embedOrigin, src, loadTimeoutMs, untilReady = false } = o
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  // Bumped by reload(): a new key is a new iframe, and so a new page in it.
  const [reloadKey, setReloadKey] = useState(0)
  const [status, setStatusState] = useState<EmbedStatus>('loading')
  const [lastError, setLastError] = useState<EmbedError | null>(null)

  // The latest handlers and token source, so the listener binds once per origin, not once per render.
  const opts = useRef(o)
  opts.current = o

  const statusRef = useRef<EmbedStatus>('loading')
  const setStatus = useCallback((next: EmbedStatus, error: EmbedError | null = null) => {
    setLastError(error)
    if (statusRef.current === next) return
    statusRef.current = next
    setStatusState(next)
    opts.current.onStatusChange?.(next)
  }, [])

  /**
   * An error, heard by the host — or, in development and with no onError, by the console. `whileReady: false` leaves a
   * rendered frame `ready`: a renewal's getToken failing does not end a session that is still showing (the embed says
   * `expired` itself if it ends).
   */
  const reportError = useCallback(
    (error: EmbedError, whileReady = true) => {
      if (whileReady || statusRef.current !== 'ready') setStatus('error', error)
      const onError = opts.current.onError
      if (onError) onError(error)
      else if (DEV) console.warn(`[${opts.current.name}] the embed failed: ${error.kind}`, error.cause ?? '')
    },
    [setStatus],
  )

  // Whether the page in the frame has spoken (so its bridge listens), and the commands waiting for it to.
  const liveRef = useRef(false)
  const queueRef = useRef<EmbedInMessage[]>([])
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The last command of each `resend` kind; whether this page said ds:ready, and how often the frame loaded since.
  const keptRef = useRef(new Map<EmbedInMessage['type'], EmbedInMessage>())
  const readySeenRef = useRef(false)
  const loadsRef = useRef(0)

  const send = useCallback(
    (msg: EmbedInMessage) => {
      // Exact target origin: if the iframe was navigated off DataSquares, the command is dropped by the browser
      // instead of delivered to whatever page now occupies the frame.
      iframeRef.current?.contentWindow?.postMessage(msg, embedOrigin)
    },
    [embedOrigin],
  )

  const flush = useCallback(() => {
    const waiting = queueRef.current
    queueRef.current = []
    for (const msg of waiting) send(msg)
  }, [send])

  // A new src (or a reload) is a new page in the frame: it must speak again before commands go out.
  useEffect(() => {
    liveRef.current = false
    readySeenRef.current = false
    loadsRef.current = 0
    setStatus('loading')
    if (untilReady && iframeRef.current) armRef.current()
    return () => {
      clearTimeout(loadTimerRef.current)
      loadTimerRef.current = undefined
    }
  }, [src, embedOrigin, reloadKey, setStatus, untilReady])

  // The frame finished loading: its page now has loadTimeoutMs to speak (the chat: to say it is ready, counted from
  // its address, or from here when its iframe came after it).
  const onFrameLoad = useCallback(() => {
    loadsRef.current += 1
    if (untilReady) {
      armRef.current()
      return
    }
    clearTimeout(loadTimerRef.current)
    if (liveRef.current || loadTimeoutMs <= 0) return
    loadTimerRef.current = setTimeout(() => {
      if (liveRef.current) return
      reportError({
        kind: 'timeout',
        cause: new Error(
          `The DataSquares embed at ${embedOrigin} loaded but did not respond within ${loadTimeoutMs} ms. Check that baseUrl is right, ` +
            "that this page's Content-Security-Policy allows it in frame-src, that this site is on the embed's allowed domains, " +
            'and that no referrerpolicy="no-referrer" hides this page from it.',
        ),
      })
    }, loadTimeoutMs)
  }, [embedOrigin, loadTimeoutMs, reportError, untilReady])
  const armRef = useRef<() => void>(() => {})
  armRef.current = () => {
    if (loadTimeoutMs <= 0 || loadTimerRef.current !== undefined || readySeenRef.current) return
    loadTimerRef.current = setTimeout(() => {
      loadTimerRef.current = undefined
      if (readySeenRef.current) return
      reportError({
        kind: 'timeout',
        cause: new Error(
          `The DataSquares chat at ${embedOrigin} did not say it was ready within ${loadTimeoutMs} ms. Check that baseUrl is right, ` +
            "that this page's Content-Security-Policy allows it in frame-src, that this site is on the embed's allowed domains, " +
            'and that no referrerpolicy="no-referrer" hides this page from it.',
        ),
      })
    }, loadTimeoutMs)
  }
  const disarm = () => {
    clearTimeout(loadTimerRef.current)
    loadTimerRef.current = undefined
  }

  useEffect(() => {
    let disposed = false
    const listener = (event: MessageEvent) => {
      // Source first: pins WHICH window (this exact iframe — two embeds on a page must not cross), then origin pins
      // WHO runs in it, then shape.
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return
      if (event.origin !== embedOrigin) return
      if (!isEmbedOutMessage(event.data)) return

      if (!liveRef.current) {
        liveRef.current = true
        if (!untilReady) disarm()
        flush()
      }

      const msg = event.data
      switch (msg.type) {
        case 'ds:ready':
          // The page loaded itself again (it said ready before, or the frame loaded twice): it knows nothing of the host.
          if (readySeenRef.current || loadsRef.current > 1) for (const kept of keptRef.current.values()) send(kept)
          readySeenRef.current = true
          disarm()
          loadsRef.current = Math.min(loadsRef.current, 1)
          setStatus('ready')
          break
        case 'ds:error':
          disarm()
          reportError(embedErrorOf(msg))
          break
        case 'ds:token-request': {
          const ask = opts.current.getToken
          if (!ask) break
          const target = iframeRef.current.contentWindow
          const fail = (cause: unknown) => {
            if (!disposed) reportError({ kind: 'invalid', cause }, false)
          }
          let asked: Promise<string>
          try {
            asked = Promise.resolve(ask())
          } catch (err) {
            fail(err)
            break
          }
          void asked.then((signed) => {
            // Unmounted, or the frame now holds another origin's listener: the answer goes nowhere.
            if (disposed) return
            if (typeof signed !== 'string' || signed.length === 0 || signed.length > MAX_EMBED_TOKEN_CHARS) {
              fail(new TokenShapeError(`getToken must resolve to a signed token (1 to ${MAX_EMBED_TOKEN_CHARS} characters).`))
              return
            }
            // Exact origin: a frame navigated off DataSquares never receives the person's token.
            target?.postMessage({ type: 'ds:token', version: EMBED_PROTOCOL_VERSION, token: signed }, embedOrigin)
          }, fail)
          break
        }
      }
      opts.current.onMessage(msg)
    }
    window.addEventListener('message', listener)
    return () => {
      disposed = true
      window.removeEventListener('message', listener)
    }
  }, [embedOrigin, flush, reportError, send, setStatus])

  /** Send a command now if the frame listens, else when it first speaks. */
  const post = useCallback(
    (msg: EmbedInMessage) => {
      if (opts.current.resend?.has(msg.type)) keptRef.current.set(msg.type, msg)
      if (liveRef.current) {
        send(msg)
        return
      }
      const waiting = opts.current.lastWins.has(msg.type) ? queueRef.current.filter((m) => m.type !== msg.type) : queueRef.current
      queueRef.current = [...waiting, msg]
    },
    [send],
  )

  /** Drop waiting commands that `keep` refuses (a request that timed out). */
  const dropWaiting = useCallback((keep: (msg: EmbedInMessage) => boolean) => {
    queueRef.current = queueRef.current.filter(keep)
  }, [])

  /** Load the frame again from the start. */
  const reload = useCallback(() => {
    liveRef.current = false
    readySeenRef.current = false
    loadsRef.current = 0
    clearTimeout(loadTimerRef.current)
    loadTimerRef.current = undefined
    setReloadKey((k) => k + 1)
  }, [])

  return { iframeRef, reloadKey, status, lastError, post, dropWaiting, reload, onFrameLoad, reportError }
}

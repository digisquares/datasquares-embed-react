'use client'
/**
 * The chat's own loading and error states (0.7), drawn over its frame until the chat speaks: "Opening Ask AI…", or
 * what went wrong with Try again and, where the chat can be closed, Close (which works although the frame never
 * started). Your `loadingFallback` / `errorFallback` replace them; `null` shows nothing.
 */
import { useEffect, useState } from 'react'
import { DEFAULT_TEXTS, STATE_CLOSE, type ChatTexts } from './chat-host.js'

const FONT = '400 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mql.matches)
  }, [])
  return reduced
}

export interface ChatStateProps {
  kind: 'loading' | 'error'
  /** The error's words (an error state). */
  text?: string
  texts: ChatTexts
  dark: boolean
  /** Try again's colour and its label's (the launcher's). */
  accent: string
  accentInk: string
  onRetry?: () => void
  onClose?: () => void
  /** 0.8: the theme tokens' colours (the frame's background, its text and muted text), so the states match the chat. */
  colours?: { background?: string; text?: string; muted?: string }
}

/** 0.8: Close, always in the state's top right corner (44 px), loading or not, where the heading's Close is (STATE_CLOSE). */
function CornerClose({ label, color, onClose }: { label: string; color: string; onClose: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClose}
      data-ds-chat-state-close=""
      style={{ position: 'absolute', top: STATE_CLOSE.top, right: STATE_CLOSE.right, display: 'grid', placeItems: 'center', width: 44, height: 44, border: 0, borderRadius: 8, background: 'transparent', color, cursor: 'pointer' }}
    >
      <svg width={STATE_CLOSE.icon} height={STATE_CLOSE.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    </button>
  )
}

export function ChatState({ kind, text, texts, dark, accent, accentInk, onRetry, onClose, colours = {} }: ChatStateProps) {
  const reduced = useReducedMotion()
  const fg = colours.text ?? (dark ? '#f4f4f5' : '#18181b')
  const muted = colours.muted ?? (dark ? '#a1a1aa' : '#52525b')
  const box = {
    position: 'absolute' as const,
    inset: 0,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    background: colours.background ?? (dark ? '#18181b' : '#ffffff'),
    color: fg,
    font: FONT,
    textAlign: 'center' as const,
  }
  if (kind === 'loading') {
    return (
      <div style={box} role="status" aria-live="polite" data-ds-chat-state="loading">
        {onClose && <CornerClose label={texts.close ?? DEFAULT_TEXTS.close} color={fg} onClose={onClose} />}
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke={muted} strokeOpacity="0.3" strokeWidth="2.5" />
          <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke={muted} strokeWidth="2.5" strokeLinecap="round">
            {!reduced && <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.9s" repeatCount="indefinite" />}
          </path>
        </svg>
        <span style={{ color: muted }}>{texts.loading ?? DEFAULT_TEXTS.loading}</span>
      </div>
    )
  }
  const button = {
    minHeight: 44,
    minWidth: 44,
    padding: '0 16px',
    borderRadius: 8,
    font: '500 14px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    cursor: 'pointer',
  }
  return (
    <div style={box} role="alert" data-ds-chat-state="error">
      {onClose && <CornerClose label={texts.close ?? DEFAULT_TEXTS.close} color={fg} onClose={onClose} />}
      <p style={{ margin: 0, maxWidth: 360 }}>{text}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        {onRetry && (
          <button type="button" onClick={onRetry} style={{ ...button, border: dark ? '1px solid rgba(255, 255, 255, 0.35)' : 0, background: accent, color: accentInk }}>
            {texts.tryAgain ?? DEFAULT_TEXTS.tryAgain}
          </button>
        )}
      </div>
    </div>
  )
}

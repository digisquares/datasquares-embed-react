/**
 * @vitest-environment jsdom
 *
 * 0.8: the chat page may load itself again (after a deploy, a chunk it cannot fetch makes it reload). The new page knows
 * nothing of the host: it hears its place (with Close), the host's words and the context again, from React and the
 * element alike, so Close, the view switch and Esc come back, and full screen never traps the person.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { useState } from 'react'
import { render, cleanup, fireEvent } from '@testing-library/react'
import { DataSquaresChat, type DataSquaresChatProps } from '../src/DataSquaresChat.js'
import '../src/element.js'
import { simulateChat } from '../src/testing.js'
import type { EmbedInMessage } from '../src/protocol.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const kinds = (list: EmbedInMessage[]) => list.map((c) => c.type).filter((t) => t !== 'ds:token')

afterEach(() => {
  cleanup()
  document.body.style.overflow = ''
  document.body.replaceChildren()
})

function Host(props: Partial<DataSquaresChatProps>) {
  const [open, setOpen] = useState(true)
  return (
    <DataSquaresChat
      baseUrl={BASE}
      getToken={getToken}
      views={['side', 'split', 'fullscreen']}
      view="fullscreen"
      open={open}
      onOpenChange={setOpen}
      launcher={false}
      context={{ itemId: 'orders' }}
      texts={{ creditsUsedUp: 'Ask your administrator for more.' }}
      {...props}
    />
  )
}

describe('<DataSquaresChat>: the page loads itself again', () => {
  it('ready, a reload, ready again: the new page hears set-mode with closable, the context and the words again', () => {
    render(<Host />)
    const sim = simulateChat(document.querySelector('iframe')!)
    sim.ready()
    expect(kinds(sim.commands).sort()).toEqual(['ds:set-context', 'ds:set-mode', 'ds:set-texts'])
    // The page in the frame reloads: what it heard is gone.
    sim.commands.splice(0)
    sim.ready()
    expect(kinds(sim.commands).sort()).toEqual(['ds:set-context', 'ds:set-mode', 'ds:set-texts'])
    expect(sim.mode).toMatchObject({ mode: 'fullscreen', closable: true })
    expect(sim.context).toEqual({ itemId: 'orders' })
  })

  it('a token request before the first ready sends each command once (no repeat at the first ready)', async () => {
    render(<Host />)
    const sim = simulateChat(document.querySelector('iframe')!)
    await sim.requestToken()
    sim.ready()
    expect(kinds(sim.commands).filter((t) => t === 'ds:set-mode')).toHaveLength(1)
  })

  it('a page that reloads before it said ready: the frame loaded twice, so its first ready hears everything again', async () => {
    render(<Host />)
    const frame = document.querySelector('iframe')!
    const sim = simulateChat(frame)
    fireEvent.load(frame)
    await sim.requestToken()
    sim.commands.splice(0)
    fireEvent.load(frame)
    sim.ready()
    expect(sim.mode).toMatchObject({ closable: true })
  })

  it('the latest place is what the new page hears', () => {
    render(<Host view={undefined} defaultView="fullscreen" />)
    const sim = simulateChat(document.querySelector('iframe')!)
    sim.ready()
    sim.requestView('side')
    sim.commands.splice(0)
    sim.ready()
    expect(sim.mode).toMatchObject({ mode: 'panel', place: 'docked', closable: true })
  })
})

describe('<datasquares-chat>: the page loads itself again', () => {
  it('ready, a reload, ready again: set-mode with closable, the context and the words again', () => {
    const el = document.createElement('datasquares-chat')
    el.setAttribute('base-url', BASE)
    el.setAttribute('launcher', 'false')
    el.setAttribute('view', 'fullscreen')
    el.setAttribute('texts', JSON.stringify({ creditsUsedUp: 'Ask your administrator for more.' }))
    el.setAttribute('open', '')
    document.body.append(el)
    ;(el as unknown as { setContext: (c: unknown) => void }).setContext({ itemId: 'orders' })
    const sim = simulateChat(el.shadowRoot!.querySelector('iframe')!)
    sim.ready()
    expect(sim.mode).toMatchObject({ closable: true })
    sim.commands.splice(0)
    sim.ready()
    expect(kinds(sim.commands).sort()).toEqual(['ds:set-context', 'ds:set-mode', 'ds:set-texts'])
    expect(sim.mode).toMatchObject({ mode: 'fullscreen', closable: true })
  })

  it('ready once: each command once', () => {
    const el = document.createElement('datasquares-chat')
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'docked')
    el.setAttribute('open', '')
    document.body.append(el)
    const sim = simulateChat(el.shadowRoot!.querySelector('iframe')!)
    sim.ready()
    expect(kinds(sim.commands)).toEqual(['ds:set-mode'])
  })
})

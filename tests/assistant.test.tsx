/** @vitest-environment jsdom */
/**
 * 0.10: the assistant's name and face, set per page: `assistantName` and `assistantFace` on `DataSquaresChat`, and
 * `assistant-name` and `assistant-face` on `<datasquares-chat>`, carried in the chat's address as `assistant` and `face`
 * (the chat page keeps the embed app's own when it cannot show what it is given).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { ASSISTANT_CHARACTERS, DataSquaresChat, buildChatUrl, type AssistantFace } from '../src/index.js'
import { defineDataSquaresElements } from '../src/element.js'

const BASE = 'https://app.datasquares.test'
const getToken = async () => 'signed.token'

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('the assistant in the chat address', () => {
  it('carries a name and a face, and nothing when they are not set', () => {
    const url = new URL(buildChatUrl({ baseUrl: BASE, assistantName: '  Aura  ', assistantFace: 'owl' }))
    expect(url.searchParams.get('assistant')).toBe('Aura')
    expect(url.searchParams.get('face')).toBe('owl')
    const none = new URL(buildChatUrl({ baseUrl: BASE }))
    expect(none.searchParams.has('assistant')).toBe(false)
    expect(none.searchParams.has('face')).toBe(false)
    expect(new URL(buildChatUrl({ baseUrl: BASE, assistantFace: 'none' })).searchParams.get('face')).toBe('none')
  })

  it('names the twelve drawn characters a face may be', () => {
    expect(ASSISTANT_CHARACTERS).toEqual(['owl', 'fox', 'cat', 'bear', 'penguin', 'bee', 'octopus', 'robot', 'sprout', 'cloud', 'sun', 'planet'])
    const faces: AssistantFace[] = ['none', 'sparkle', ...ASSISTANT_CHARACTERS]
    expect(faces).toHaveLength(14)
  })

  it('DataSquaresChat puts them in its frame, and a change loads the frame again', () => {
    const { container, rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" assistantName="Aura" assistantFace="fox" />)
    const src = () => new URL(container.ownerDocument.querySelector('iframe')!.src)
    expect(src().searchParams.get('assistant')).toBe('Aura')
    expect(src().searchParams.get('face')).toBe('fox')
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" assistantName="Aura" assistantFace="sparkle" />)
    expect(src().searchParams.get('face')).toBe('sparkle')
  })

  it('<datasquares-chat> takes assistant-name and assistant-face', () => {
    defineDataSquaresElements()
    const el = document.createElement('datasquares-chat')
    el.setAttribute('base-url', BASE)
    el.setAttribute('mode', 'inline')
    el.setAttribute('assistant-name', 'Stock helper')
    el.setAttribute('assistant-face', 'bee')
    document.body.appendChild(el)
    const url = new URL(el.shadowRoot!.querySelector('iframe')!.src)
    expect(url.searchParams.get('assistant')).toBe('Stock helper')
    expect(url.searchParams.get('face')).toBe('bee')
  })
})

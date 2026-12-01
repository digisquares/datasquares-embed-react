/**
 * @vitest-environment jsdom
 *
 * The signer runs on a server only: in a page (where there is a document) it refuses, and a bundler building for the
 * browser takes a stand-in that throws, so an embed key never ships in a browser bundle unnoticed.
 */
import { describe, expect, it } from 'vitest'
import pkg from '../package.json'
import { createEmbedTokenHandler, createEmbedTokenMiddleware, signEmbedToken } from '../src/server.js'

const KEY = { clientId: 'dsapp_0123456789abcdef01234567', keyId: '5d0c1a52-2a4c-4e0b-9f53-6f4c3b9a1e01', secret: 'dssk_' + 'k'.repeat(43) }
const SENTENCE = /runs on your server only: never put your embed key in a browser bundle/

describe('the signer in a browser', () => {
  it('signEmbedToken and both route factories refuse where there is a document', async () => {
    await expect(signEmbedToken({ ...KEY, sub: 'person-1', content: { type: 'chat' } })).rejects.toThrow(SENTENCE)
    expect(() => createEmbedTokenHandler({ ...KEY, claims: () => null })).toThrow(SENTENCE)
    expect(() => createEmbedTokenMiddleware({ ...KEY, claims: () => null })).toThrow(SENTENCE)
  })

  it("a browser build takes a stand-in that throws the same sentence as it loads", async () => {
    await expect(import('../src/server-browser.js')).rejects.toThrow(SENTENCE)
    const server = pkg.exports['./server']
    expect(Object.keys(server).at(-3)).toBe('browser')
    expect(server.browser).toBe('./dist/server-browser.js')
    expect(pkg.sideEffects).toContain('./dist/server-browser.js')
  })
})

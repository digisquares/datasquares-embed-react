/**
 * @vitest-environment node
 *
 * `/server` resolves to the signer on every server runtime — Cloudflare Workers (as wrangler builds), Next.js edge
 * routes, Deno, Bun, Node — and to the stand-in that throws only in a build for the browser. Resolved here as Node and
 * bundlers do: the first key of the export's conditions that the build names wins, in the order the package lists them.
 */
import { describe, expect, it } from 'vitest'
import pkg from '../package.json'

type Target = string | { [condition: string]: Target }

function resolve(target: Target, conditions: readonly string[]): string | null {
  if (typeof target === 'string') return target
  for (const [key, next] of Object.entries(target)) {
    if (key !== 'default' && !conditions.includes(key)) continue
    const found = resolve(next, conditions)
    if (found) return found
  }
  return null
}

const server = (pkg.exports as Record<string, Target>)['./server']!
const SIGNER = './dist/server.js'
const STAND_IN = './dist/server-browser.js'

describe('/server under each build', () => {
  it.each([
    ['Cloudflare Workers (wrangler)', ['workerd', 'worker', 'browser', 'import'], SIGNER],
    ['Next.js edge routes', ['edge-light', 'worker', 'browser', 'import'], SIGNER],
    ['Node', ['node', 'import'], SIGNER],
    ['Deno', ['deno', 'import'], SIGNER],
    ['Bun', ['bun', 'node', 'import'], SIGNER],
    ['a browser bundle', ['browser', 'import'], STAND_IN],
    ['a bundler naming no runtime', ['import'], SIGNER],
  ])('%s', (_name, conditions, expected) => {
    expect(resolve(server, conditions)).toBe(expected)
  })
})

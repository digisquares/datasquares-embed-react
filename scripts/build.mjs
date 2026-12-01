/**
 * The package's build: compiled code only (0.8.0). tsc writes dist/ (ESM .js and readable .d.ts, no source maps), then
 * esbuild minifies each .js in place.
 *
 * Each file is minified on its own rather than bundled per entry: the entries (index, element, server, testing) share
 * modules that hold page-wide state (the dock's CSS variables, the element's registration), and one copy of each module
 * keeps that state single where a page imports several entries. The files and their imports stay as tsc wrote them, so
 * the exports map and the .d.ts files beside them are unchanged.
 */
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { transform } from 'esbuild'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const dist = join(root, 'dist')

await rm(dist, { recursive: true, force: true })
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
execFileSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.build.json')], { stdio: 'inherit' })

let before = 0
let after = 0
for (const name of await readdir(dist)) {
  if (name.endsWith('.map')) throw new Error(`build: a source map was written (${name}); the package ships none.`)
  if (!name.endsWith('.js')) continue
  const file = join(dist, name)
  const code = await readFile(file, 'utf8')
  // 'use client' stays the first statement (esbuild keeps a file's directives).
  const out = await transform(code, { loader: 'js', format: 'esm', target: 'es2022', minify: true, legalComments: 'none' })
  await writeFile(file, out.code)
  before += code.length
  after += out.code.length
}
console.log(`build: dist/ minified, ${before} → ${after} characters of JS`)

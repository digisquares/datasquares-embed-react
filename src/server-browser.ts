/**
 * What a bundler building for the browser takes for `@digisquares/datasquares-react/server`: it throws as it loads, and
 * each export throws, so a page that imports the signer fails loudly instead of carrying your embed key. Sign tokens in
 * your server's code.
 */
export const SERVER_ONLY = 'runs on your server only: never put your embed key in a browser bundle'

const refuse = (name: string): never => {
  throw new Error(`${name} ${SERVER_ONLY}.`)
}

export const MAX_MENU_ITEMS = 100
export class EmbedTokenInputError extends TypeError {}
export function signEmbedToken(): Promise<string> {
  return refuse('signEmbedToken')
}
export function createEmbedTokenHandler(): never {
  return refuse('createEmbedTokenHandler')
}
export function createEmbedTokenMiddleware(): never {
  return refuse('createEmbedTokenMiddleware')
}

refuse('@digisquares/datasquares-react/server')

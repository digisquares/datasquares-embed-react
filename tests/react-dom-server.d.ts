// The package has no @types/react-dom: what the tests use of the server renderer.
declare module 'react-dom/server' {
  import type { ReactElement } from 'react'
  export function renderToString(element: ReactElement): string
}

// And of hydration (ssr-hydrate.test.tsx).
declare module 'react-dom/client' {
  import type { ReactElement } from 'react'
  export function hydrateRoot(container: Element, element: ReactElement, options?: { onRecoverableError?: (error: unknown) => void }): { unmount(): void }
}

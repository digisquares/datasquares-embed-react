// The package has no @types/react-dom: what the tests use of the server renderer.
declare module 'react-dom/server' {
  import type { ReactElement } from 'react'
  export function renderToString(element: ReactElement): string
}

# @digisquares/datasquares-react

React SDK for DataSquares in your own app: dashboards, reports and
presentations — one of them, or a menu of them in the embed app's look — with
`<DataSquaresEmbed>`, and the DataSquares AI chat over them with
`<DataSquaresChat>`, or on its own as an AI data analyst over your data models.
Typed events, host-side controls, loading and error
display, hooks, a token route for your server in three lines, and stand-ins for
your tests.

## Install

```sh
npm install @digisquares/datasquares-react
```

Or straight from the repository (builds on install via the `prepare` script):

```sh
npm install github:digisquares/datasquares-react
```

React 18 or 19. The package is ESM; `signEmbedToken` runs on Node 20+, Deno,
Bun and edge runtimes (Web Crypto, no dependencies).

## Two keys: each person, on your site

To show dashboards inside your own product, to your own people, make an embed
app in DataSquares (**Administration → Settings → Embedding**). It has a
client id and a key (a key id and a secret, shown once): the company key. For
each person, **your server** signs a short-lived token with that key: the
person's id. The browser only ever carries that token, and the embed swaps it
for a session bound to your site.

> Signing runs on your server only: never put your embed key in a browser bundle.

```ts
// On YOUR server: an Express route your page calls
import { createEmbedTokenMiddleware } from '@digisquares/datasquares-react/server'

app.get('/analytics-token', requireSignedIn, createEmbedTokenMiddleware({
  clientId: process.env.DS_EMBED_CLIENT_ID!,
  keyId: process.env.DS_EMBED_KEY_ID!,
  secret: process.env.DS_EMBED_SECRET!,            // never sent to a browser
  claims: (req) => req.user && {
    sub: req.user.id,                              // stable, opaque: no email needed
    tenant: req.user.accountId,                    // their customer account
    role: req.user.canAskAi ? 'viewer_ai' : 'viewer',
    attributes: { account: req.user.accountId },   // one per row rule of the app
    content: { type: 'dashboard', id: 'your-dashboard-id' },
  },
}))
```

```ts
// Or a Next.js route handler (also Remix, Hono, Bun, Deno, Workers): app/analytics-token/route.ts
import { createEmbedTokenHandler } from '@digisquares/datasquares-react/server'

export const GET = createEmbedTokenHandler({
  clientId: process.env.DS_EMBED_CLIENT_ID!,
  keyId: process.env.DS_EMBED_KEY_ID!,
  secret: process.env.DS_EMBED_SECRET!,
  claims: async () => {
    const user = await currentUser()               // your own session
    return user && { sub: user.id, tenant: user.accountId, content: { type: 'dashboard', id: 'your-dashboard-id' } }
  },
})
```

Both answer `200` with the token (`Cache-Control: no-store`), `401` when
`claims` returns nothing (no one signed in), and `500` — without the reason —
when signing fails; `onError` (default `console.error`) hears why. To sign by
hand, `signEmbedToken({ clientId, keyId, secret, ...claims })` returns the token.

### Keep the key on your server

- Import `@digisquares/datasquares-react/server` only in server code. In a
  page (where there is a `document`) the signer and both route factories
  throw, and a bundler building for the browser gets a stand-in that throws as
  it loads: "runs on your server only: never put your embed key in a browser
  bundle". Cloudflare Workers, Next.js edge routes, Deno, Bun and Node get the
  signer.
- Never give the secret's variable a public prefix (`VITE_`, `NEXT_PUBLIC_`,
  `REACT_APP_`): those are copied into the browser bundle.
- Never commit it: keep it in your server's secret store or environment.
- If it leaks, make a second key in Administration → Settings → Embedding,
  deploy it, then revoke the old one.

`content` names one dashboard, report or presentation of the app's content, or
the app's **menu**: `{ type: 'menu' }` for all of it, or `{ type: 'menu',
items: [...] }` for some of its items (1 to 100 content ids) for this person —
your premium customers see more, say. Items not on the app's menu are left out
by DataSquares, so taking one off the app never breaks your route. For the AI
chat alone, `content` is `{ type: 'chat' }` ([A standalone AI data
analyst](#a-standalone-ai-data-analyst)).

```tsx
import { useRef } from 'react'
import { DataSquaresEmbed, type DataSquaresEmbedHandle } from '@digisquares/datasquares-react'

function Analytics() {
  const embed = useRef<DataSquaresEmbedHandle>(null)
  return (
    <DataSquaresEmbed
      ref={embed}
      baseUrl="https://app.datasquares.ai"
      getToken={() => fetch('/analytics-token').then((r) => r.text())}
      theme="dark"
      params={{ region: 'west' }}
      onReady={({ pages }) => console.log('pages', pages)}
      onError={({ kind }) => console.warn('embed', kind)}
    />
  )
}
```

The token is HS256, lives ten minutes at most (five by default) and opens one
session: `getToken` is called when the embed starts and again before its
session (an hour) ends. It is handed to the embed by `postMessage` at the
exact DataSquares origin, never in a URL. The embed waits ten seconds for it:
a `getToken` slower than that shows that the view needs a token, or that its
session has ended, until the token arrives, which then starts it.

`signEmbedToken` checks its input the way DataSquares will check the token,
and throws an `EmbedTokenInputError` (its `field` names the input) on your
server — a key id or content id that is not a UUID, an empty `sub`, an
attribute name or value DataSquares refuses — instead of signing a token the
embed can only show it could not start.

- **Internal embedding** (Business): `sub` is the person's DataSquares email or
  SCIM id; everything is then their own: role, row-level security, AI credits.
  They open only what their role, or a share of a dashboard to them, opens in
  DataSquares. An internal token carries no attributes.
- **Customer-facing embedding** (Enterprise): `sub` and `tenant` name an
  embedded person, who is not a seat. The token's attributes must match the
  app's row rules exactly — every rule needs its attribute and an attribute
  without a rule is refused (`__proto__`, `constructor` and `prototype` are no
  attribute names) — and each rule filters its model field to the person's
  value. A customer whose `sub` is a member's email is another person. Views
  are counted per person (an opened dashboard or report for 30 minutes;
  20,000 a month included, then billed per 1,000) and Ask AI,
  when the app offers it to a `viewer_ai`, is
  paid from your company's bought credits, with per-person and per-tenant
  budgets.

A presentation embeds the same way: name it in the token's `content`
(`{ type: 'presentation', id }`, one of the app's content). It shows its
published version in present mode, never the editor, and has no Ask AI.

## A share link

A dashboard's public share link embeds with its token and id, and so does a
presentation's link (made under its **Share** → **Embed**):

```tsx
<DataSquaresEmbed baseUrl="https://app.datasquares.ai" contentId="your-dashboard-id" token={shareToken} />
```

A share token is a credential: anyone holding it sees the view.

The iframe auto-resizes to its content. Turn that off with `autoResize={false}`
and a fixed `height`.

## Next.js and server components

The component is a client component (it ships `'use client'`), so a server
component can render it — but `getToken` is a function, which a server
component cannot pass. Wrap it in a client component of your own:

```tsx
'use client'
import { DataSquaresEmbed } from '@digisquares/datasquares-react'

export function Analytics() {
  return <DataSquaresEmbed baseUrl="https://app.datasquares.ai" getToken={() => fetch('/analytics-token').then((r) => r.text())} />
}
```

`buildEmbedUrl` and `buildSessionEmbedUrl` are plain functions in their own
module and can be called from server code. Sign tokens in a route handler with
`createEmbedTokenHandler` from `@digisquares/datasquares-react/server`
(above).

> Signing runs on your server only: never put your embed key in a browser bundle.

## A menu

A token whose content is `{ type: 'menu' }` opens the embed app's menu: its
dashboards, reports and presentations in the order you set under
**Administration → Settings → Embedding**, each under its section heading and
with its label. The embed draws the menu in the app's layout — a `sidebar`,
`tabs`, a `dropdown`, or a `gallery` of cards shown first — or the `menu` prop's.
Another item opens in the same frame and session, without a new token.

To draw the menu in your own design, pass `menu="none"` and render it from the
hook's `items`:

```tsx
function Analytics() {
  const embed = useDataSquaresEmbed()
  return (
    <div className="flex">
      <MySidebar items={embed.items} current={embed.item?.id} onSelect={embed.open} />
      <DataSquaresEmbed {...embed.bind} baseUrl="https://app.datasquares.ai" getToken={getToken} menu="none" />
    </div>
  )
}
```

Each item is `{ id, type, name, section }`. `item` opens one first; `open(id)`
switches live (an id not in the person's menu is ignored, and in development
the console says so); `onItemChange` hears every switch, from your menu or the
embed's.

## Props

| Prop | Default | |
|---|---|---|
| `baseUrl` | — | Your DataSquares app URL (http or https). The one origin the component talks to. |
| `getToken` | — | Each person's signed token, from your server (two keys). Takes the place of `contentId` and `token`. |
| `contentId`, `token` | — | A share link's content id and token. |
| `item` | the menu's first | A menu token: the item to open first, by content id. Changing it reloads the frame; to switch live, call `open`. |
| `menu` | the app's layout | A menu token: `sidebar`, `tabs`, `dropdown`, `gallery`, or `none` when your page draws the menu. |
| `theme` | the app's look, else `light` | `light`, `dark`, or `auto` (follows the viewer's system). |
| `toolbar` | the app's look, else `true` | Show the embed toolbar. |
| `tabs` | the app's look, else `true` | Show a dashboard's page tabs (hidden, your page can still `setPage`). |
| `primaryColor` | the app's look | Your brand color (hex without `#`, or any CSS color). |
| `logoUrl` | the app's look | Your logo (https), shown beside the small *Powered by DataSquares* credit, which always shows: DataSquares does not offer white-labelling. |
| `background` | the theme's | `transparent` (your page shows through the frame) or a colour as hex. |
| `font` | the app's look | `system` (the viewer's own) or a font the embed bundles: `inter`, `geist`, `space-grotesk`, `source-serif`, `jetbrains-mono`. |
| `padding` | the app's look, else `normal` | Space around the content: `none`, `compact` or `normal`. |
| `page` | first page | The dashboard page to open on, by id. Changing it reloads the frame; to switch live, call `setPage`. |
| `params` | — | Initial parameter values (`p_*` in the URL). An inline object is fine: the frame reloads only when the values change. |
| `autoResize` | `true` | Grow the iframe to its content. |
| `height` | `600` | Initial or fixed height. |
| `loading` | `eager` | `lazy` defers loading until the frame nears the viewport. |
| `loadTimeoutMs` | `15000` | How long after the frame loads the embed may stay silent before `onError` hears `timeout`. `0` turns it off. |
| `loadingFallback` | — | Shown over the frame while it loads. |
| `errorFallback` | — | Shown over the frame when it fails: a node, or `(error, retry) => node`. Never for `password-required` (the embed asks for the password itself). |
| `title` | `DataSquares dashboard` | The iframe's accessible name. |
| `className`, `style` | — | On the iframe. |

The embed app's look (Administration → Settings → Embedding) also sets card
corners, borders and shadows and up to 8 chart colours; each prop above wins
over the app's look for that embed.

With neither fallback set, the component renders the bare iframe. With one, it
wraps the iframe in a `position: relative` div (`data-ds-embed-status` names
the status) and lays the fallback over it.

```tsx
<DataSquaresEmbed
  baseUrl="https://app.datasquares.ai"
  getToken={getToken}
  loadingFallback={<Skeleton />}
  errorFallback={(error, retry) => <EmptyState title="Analytics are unavailable" onRetry={retry} detail={error.kind} />}
/>
```

## Controlling the embed

The `ref` handle sends typed commands over the versioned `ds:*` postMessage
protocol:

```ts
embed.current?.setParams({ region: 'east' })   // wins over the URL's p_* defaults
embed.current?.setPage('page-id')
embed.current?.refresh()                       // re-fetch the content
embed.current?.open('item-id')                 // a menu token: another item of the menu
embed.current?.reload()                        // load the embed again from the start (e.g. after a timeout)
await embed.current?.requestFullscreen()       // from a click: browsers allow full screen only after one
const { pageId, params } = await embed.current!.getState()   // rejects after 5 s (getState(ms) to change)
```

Commands can be sent as soon as the ref is set, e.g. from an effect on mount:
until the page in the frame is listening, they wait, and go out when it first
speaks. Only the last `setParams`, `setPage`, `refresh` and `open` wait — each
replaces the one before. When `src` changes (another dashboard, page, theme or params)
or after `reload()`, the new page is waited for the same way.

## The embed as state: `useDataSquaresEmbed()`

Rather than wiring callbacks and a ref, spread the hook's `bind` onto the
component and render from its state:

```tsx
import { DataSquaresEmbed, useDataSquaresEmbed } from '@digisquares/datasquares-react'

function Analytics() {
  const embed = useDataSquaresEmbed({ onPointClick: ({ value }) => track('drill', value) })
  return (
    <>
      {embed.status === 'ready' && (
        <Tabs value={embed.pageId} onChange={embed.setPage} items={embed.pages} />
      )}
      {embed.filters.length > 0 && <span>{embed.filters.length} filters</span>}
      <DataSquaresEmbed {...embed.bind} baseUrl="https://app.datasquares.ai" getToken={getToken} />
    </>
  )
}
```

It gives `status` (`loading` · `ready` · `error`), `error`, `contentType`,
`items` and `item` (a menu token's), `pages`, `pageId`, `filters`, and the
commands (`setParams`, `setPage`, `refresh`, `open`, `reload`,
`requestFullscreen`, `getState`). Pass your own `onReady`, `onItemChange`,
`onError`, `onPageChange`, `onFilterChange`, `onStatusChange` or `onPointClick`
to the hook, not to the component after `{...embed.bind}`, where they would
replace the hook's.

## Events

| Prop | Fires when |
|---|---|
| `onReady` | the embed authorized and rendered: `contentType` (`dashboard`, `report`, `presentation`, or `menu` while the embed's gallery shows), `pages` (a dashboard's; none for a report or a presentation), and with a menu token `items` (the person's menu) and `item` (the one shown) |
| `onItemChange` | a menu token: another item of the menu is shown (picked in the embed's menu, or opened with `open`) |
| `onError` | it could not render — `invalid`, `forbidden`, `network`, `password-required`, `expired` (a session ended with no new token) — or it never spoke: `timeout`, with a `cause` naming the likely reasons — or your `getToken` failed: then `kind` is `invalid` and `cause` is what it threw (or a `TypeError` for an empty or over-long token). `code`, when the embed gives one, is the server's reason (`EMBED_TENANT_MISMATCH`, `EMBED_ATTRIBUTES_REFUSED`, …), for your logs and support |
| `onStatusChange` | the status changed: `loading` (it starts so), `ready`, `error` |
| `onPageChange` | the visible dashboard page changed |
| `onPointClick` | a chart data point was clicked |
| `onFilterChange` | the cross-filter set changed (chart click, slicer, clear) |

A `getToken` that fails while a session is still showing (a renewal) is heard
by `onError` but leaves the status `ready`: the embed says `expired` itself if
the session then ends.

In development, the component also warns in the console when `getToken` and
`token` are both set, when `baseUrl` is plain http to another machine, and
when the embed fails with no `onError` to hear it. Production builds (where
your bundler sets `NODE_ENV=production`) stay silent.

## The AI chat: `<DataSquaresChat>`

The DataSquares AI chat, in a DataSquares frame: answers stream as they are
written, with progress lines, tables and charts drawn from the cards' own rows,
and each person's earlier conversations. It answers from what the person's
token names, under their row rules: one dashboard or report, or the embed app's
menu — every dashboard and report of the person's menu. Or, standalone, it is an
AI data analyst over the app's data models ([below](#a-standalone-ai-data-analyst)).
It uses the same token
route as `<DataSquaresEmbed>`; the token's `role` must be `viewer_ai`, and the
embed app's Ask AI on (Administration → Settings → Embedding). Questions spend
the app's AI credits, within its monthly budgets and hourly limits.

```tsx
import { DataSquaresChat } from '@digisquares/datasquares-react'

<DataSquaresChat
  baseUrl="https://app.datasquares.ai"
  getToken={() => fetch('/api/datasquares-token').then((r) => r.text())}
  suggestions={['How did sales do this month?', 'Which region is behind?']}
/>
```

It sits four ways, switchable at any time on the same frame (a conversation
carries on across a switch):

| `mode` | |
|---|---|
| `panel` (default) | A launcher button in a corner (`position`, `launcherLabel`, your `primaryColor`) opens a floating panel (`panelWidth` × `panelHeight`); on a phone-narrow window, a sheet from the bottom. The chat's Minimize folds it back. |
| `docked` (0.6) | A full-height panel on the right or left edge of the window (`dockSide`, `dockWidth`, default 420 px), under your top bar (`dockTop`). It sits over the part of your page under it, and the rest stays usable; `dockPush` makes room for it instead, or `onDockChange` tells your own layout where it is. On a phone it takes the whole width under the bar. The chat's Close folds it. |
| `inline` | It fills a box of your page (`height`). |
| `fullscreen` | It covers the window; the chat's Exit and Esc go back to where it came from. |

Pass `mode` and `open` to control them (with `onModeChange` and
`onOpenChange`, which also hear the person's own switches in the chat), or
`defaultMode` and `defaultOpen`. In `panel` and `docked` mode the frame loads
when the chat first opens.

### Views: side panel, full screen, split (0.6)

A view is where the chat sits and how it is laid out. The chat lays itself out
two ways (`layout`): the conversation alone, or `split`, the conversation on the
left and the **result canvas** on the right, as in DataSquares' own Split view:
the latest chart or table large, an earlier one when its card in the
conversation is chosen, shown as its chart or as its numbers. Split needs room:
where the chat is narrower than 760 px it shows the conversation alone, and
splits again when there is room. Three named views pair a place with a layout:

| `view` | Where | How |
|---|---|---|
| `side` | `docked` | the conversation |
| `split` | `docked`, about twice the side panel's width (0.8) | the conversation beside the result canvas |
| `fullscreen` | `fullscreen` | the conversation beside the result canvas (0.8: always, where there is room) |

0.8: split is docked on the side panel's edge, under its top, at twice
`dockWidth` (or `splitWidth`), at least 761 px (both panes); it never covers
the window: a quarter of it, at least 320 px, stays your page's. In a window
too narrow for both panes beside that quarter (under about 1080 px), split
opens at the side panel's width and shows the conversation alone; the chat's
switch then says Side panel, and Split says it needs a wider window. The view
is still `split` for your page. A dock lies over your page unless you make
room for it: `dockPush`, or the `--ds-chat-dock-width` and
`--ds-chat-dock-side` variables the chat sets on your page's root while a dock
shows.

If your content element is itself the scroller (a `<main>` with
`overflow: auto`), point `dockPush` at a wrapper around it and let the chat
pad the wrapper, not the scroller: your page's own scrollbar then sits beside
the chat instead of under it. For example `dockPush="[data-ask-ai-room]"` on a
`<div data-ask-ai-room>` around `<main>`. And where your page needs more room
beside the split (a wide side menu), `splitWidth` sets a narrower split.

`views` lists the views the person may pick: the chat's heading then has one
switch with those views (and no other Full screen control). On a phone the
switch leaves `split` out. Pass `view` (controlled, with `onViewChange`) or
`defaultView`, and keep what `onViewChange` hears to open the chat the same way
next time. `setView()` shows any of the three, whether or not the person may
pick it, except while your page owns the opening (0.7, below) and the chat is
closed: then it only changes the view, and the chat shows it when it opens. Full screen's Exit and Esc go back to the view it came from (a chat
that starts in full screen goes back to the side panel when `views` has it).

### Your own launcher: the chat with a thin host (0.7)

Most pages draw their own way in (a button in their top bar) and say whether the
chat is open. Pass `launcher={false}` with `open` and `onOpenChange` and the
chat does the rest:

```tsx
function Analyst() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button aria-expanded={open} onClick={() => setOpen((o) => !o)}>Ask the analyst</button>
      <DataSquaresChat
        baseUrl="https://app.datasquares.ai"
        getToken={getToken}
        open={open}
        onOpenChange={setOpen}
        launcher={false}
        views={['side', 'split', 'fullscreen']}
        openView="split"            // every opening starts here; without it, the side panel
        dockTop="#app-bar"
        dockWidth={460}
        texts={{
          creditsUsedUp: "Your company's AI credits are used up. Ask Support for more.",
          personBudgetReached: 'Your AI credits for this month are used up.',
          rateLimited: 'Many questions were asked in the last hour. Please wait a while.',
        }}
        identity={user.id}          // another person signs in: the chat starts from nothing
      />
    </>
  )
}
```

- **Where each opening starts.** `openView` names the view every opening starts
  in (your button, `setOpen(true)`, `ask()`). With nothing named, an opening
  starts narrow: the side panel where `views` allows it, else a panel — never
  split or full screen by default. `defaultView` (and `defaultMode`) is the
  first opening's; a controlled `view` or `mode` is always yours. In between,
  the person's switches stand.
- **Close and `open` in every view.** The chat is hidden in any view while
  `open` is false, and its heading has a Close in every view (split and full
  screen too), which calls `onOpenChange(false)`. Focus goes back to your
  button.
- **One Esc rule** (`closeOnEscape`, on when your page owns the opening). In
  the view the chat was opened in, Esc closes it; in another view over the
  window, Esc goes back to the view it was opened in. In the dock, Esc closes
  it when the keyboard is in the chat or nowhere on your page — never in one of
  your fields. An Esc your page already handled (`preventDefault`) is left
  alone.
- **Loading and error states.** The chat draws its own: "Opening Ask AI…", then,
  if it cannot start, the sentence your `getToken` threw (an `Error`'s message
  of up to 300 characters: write it for the person; a `TypeError`, such as a
  failed fetch, is not shown), else its own words, with **Try again** and a
  **Close** that works although the chat never started. `texts` changes the
  words (`loading`, `error`, `timeout`, `forbidden`, `expired`, `tryAgain`,
  `close`); `loadingFallback` and `errorFallback` replace the states, and
  `null` shows none.
- **Your words on a limit.** `texts.creditsUsedUp`, `texts.personBudgetReached`
  and `texts.rateLimited` are shown by the chat itself under its own sentence
  when the organization's credits, the person's monthly credits or the hourly
  limit stop a question. No notice of your own is needed (`onLimitReached`
  still fires).
- **`identity`.** Any text (the signed-in person's id): when it changes, the
  chat starts from nothing with a new token. No React `key` needed.

What stays yours: your button and where it sits, who is offered the chat, your
token route, the greeting and the suggested questions.

| Prop | |
|---|---|
| `views` | The views the person may pick in the chat's heading, in order. Not set: no switch, and the chat's own Full screen control as in 0.5. `[]`: neither. |
| `view`, `defaultView`, `onViewChange` | The view shown (controlled), the first one, and each change (`null`: an inline box or a panel). A `view` wins over `mode` and `layout`. |
| `layout`, `defaultLayout`, `onLayoutChange` | `conversation` (default) or `split`, for a place of your own (a wide inline box: `mode="inline" layout="split"`). |
| `splitWidth` | 0.8: the docked split's width in px (default twice `dockWidth`; at least 761, what both panes need); a quarter of the window, at least 320 px, stays your page's, and a window too narrow for that gets the side panel's width. |
| `dockSide`, `dockWidth`, `dockTop` | A dock's edge (default `position`'s side, else right), its width in px (default 420), and what it sits under: your top bar's height in px, or the bar itself (a CSS selector, the element, or a ref), whose bottom edge it follows as the page moves (a selector is looked up again, so a bar added after the chat is found). |
| `dockPush` | An element of your page (a CSS selector, the element, or a ref) whose padding on the dock's side becomes the dock's width while the dock is open, and goes back after, so nothing of your page sits under it. Not on a phone, where the dock takes the whole width. |
| `onDockChange` | The dock's place while it shows, `{ side, width, top }`, and `null` when it does not: for a layout of your own instead of `dockPush`. |
| `launcher` | `false`: none of our launchers shows for a folded panel or dock; open it from your own button (`open`, `setOpen()`). Focus goes back to your button when it folds. With `open` or `onOpenChange` too, your page owns the opening (above). |
| `openView` | 0.7: the view every opening starts in. |
| `closeOnEscape` | 0.7: Esc closes the chat in the dock and in the view it was opened in (default: on when your page owns the opening). |
| `texts` | 0.7: your words: the limit lines, and the loading and error states. |
| `identity` | 0.7: when it changes, the chat starts from nothing with a new token. |
| `downloads` | 0.7: `false`, or the formats offered (`['xlsx', 'pdf']`), narrowing what the embed app allows (its switch **Let people download the chat's results (Excel and PDF)**, off by default). It never widens it. |

Customers' apps see no SQL and no Save to dashboard on the canvas; a chat for
people of your own company offers *Add to dashboard* there where the embed app
allows it, as it does under each answer. A chat page that predates 0.6 ignores
the new fields: a dock shows as a panel would (its Minimize closes the dock),
and there is no switch.

| Prop | |
|---|---|
| `scope` | A menu token: `view` keeps the chat on the item the session opens (`item`); default the whole menu. |
| `standalone` | The analyst alone (default `false`): the chat answers only from the app's data models ([below](#a-standalone-ai-data-analyst)). |
| `title`, `greeting`, `placeholder` | The chat's heading (default "Ask AI"), what it says before the first question, the question field's placeholder. |
| `suggestions` | Up to four questions to start with (default: questions about the menu's first items). |
| `conversation` | One of the person's earlier conversations to open first (its id, from `onConversationChange`). |
| `assistantName`, `assistantFace` | 0.10: the assistant's name (24 characters at most) and face over its answers, on the empty chat and in the question box, in place of the embed app's: `'none'`, `'sparkle'` or one of the drawn characters (`ASSISTANT_CHARACTERS`: owl, fox, cat, bear, penguin, bee, octopus, robot, sprout, cloud, sun, planet). Every face but the sparkle carries a small sparkle, which marks the AI. A name or face the chat cannot show leaves the app's. |
| `context` | What the person is looking at in your page; each question carries it (below). |
| `theme`, `primaryColor`, `logoUrl`, `background`, `font` | The look, as on the embed; each wins over the app's. The *Powered by DataSquares* credit always shows. |
| `loadTimeoutMs`, `loadingFallback`, `errorFallback`, `frameTitle`, `zIndex` | As on the embed. |

| Event | Fires when |
|---|---|
| `onReady` | the chat can answer; with a menu token, `items` is the menu it asks about |
| `onAnswer` | an answer is finished: `{ question, answer, conversationId, blocked, followUps, answerIndex, charts?, tables?, creditsLow? }` (`blocked`: it was withheld; `followUps`: the questions it offers next; `answerIndex`: its number in the conversation; `charts` and `tables`: what it showed, as data, [below](#what-an-answer-showed-charts-and-tables); `creditsLow`: the person's organization is running low on AI credits, [below](#ai-credits-running-low-and-used-up)) |
| `onFeedback` | the person rated an answer: `{ conversationId, answerIndex, rating, reason, note }` (`rating`: `up` or `down`; `reason` for a `down`; `note`: what they typed, which only you get) |
| `onSaved` | the person added a chart or a table of an answer to a dashboard of theirs: `{ conversationId, answerIndex, title, dashboardId, dashboardName }`. Only in a chat for people of your own company, where the embed app allows it; a customer's chat and the standalone analyst never offer it |
| `onFollowUp` | the person picked a question instead of typing it: `{ conversationId, question, source }` (`source`: `follow-up` under an answer, or `suggestion`) |
| `onConversationChange` | another conversation shows (a new one: `null` until its first answer) |
| `onLimitReached` | a monthly budget or an hourly limit stopped a question: `{ code, scope, message, left?, resetsAt? }` (`scope`: `person` or `tenant`; `left`: whole credits left, 0; `resetsAt`: when a monthly amount comes back, [below](#ai-credits-running-low-and-used-up)); the chat says so in its own words |
| `onError` | it could not start (`forbidden` includes a token without Ask AI), never spoke (`timeout`), or `getToken` failed; `code`, when the chat gives one, is the server's reason |
| `onStatusChange`, `onModeChange`, `onOpenChange` | the status, the mode, the panel or dock opened or folded (the chat's Minimize or Close) |
| `onViewChange`, `onLayoutChange` | the view, the layout ([above](#views-side-panel-full-screen-split-06)) |

```tsx
const chat = useRef<DataSquaresChatHandle>(null)
chat.current?.ask('Why did margin drop?')   // a folded panel opens; waits until the chat listens
chat.current?.newConversation()
chat.current?.openConversation(id)
chat.current?.setMode('fullscreen')
chat.current?.setView('split')
chat.current?.setOpen(false)
chat.current?.setContext({ itemId, filters })
chat.current?.reload()
```

### What the person is looking at: `context`

Tell the chat which menu item the person is on, a card in focus, the filters
they have on, or a short note, and each question carries it: "why did this
drop?" is about what they see. The chat shows it on a chip above the question
field, which the person can set aside until you send a new one. It is a hint,
never access: an item outside the person's menu is ignored, and the filters
only narrow the rows the item's cards show them.

| Field | |
|---|---|
| `itemId` | The menu item the person is on: its id, as `onReady`'s `items` and `<DataSquaresEmbed onItemChange>` give it. |
| `cardId` | A card (or report block) on it, in focus. |
| `filters` | The filters they have on it, as `<DataSquaresEmbed onFilterChange>` gives them (20 at most). |
| `note` | A short line about what they are doing (300 characters at most). |
| `label` | The chip's name for it (80 at most; default the menu item's name). |

With the dashboard embed beside the chat, pass its events along:

```tsx
const [context, setContext] = useState<ChatContext | null>(null)

<DataSquaresEmbed
  baseUrl={BASE}
  getToken={getToken}
  onItemChange={(item) => setContext({ itemId: item.id })}
  onFilterChange={(filters) => setContext((c) => ({ ...c, filters }))}
/>
<DataSquaresChat baseUrl={BASE} getToken={getToken} context={context} />
```

`context` is compared by its contents, so a new object with the same fields
sends nothing. `setContext()` on the handle (or the hook) does the same
imperatively; `null` clears it.

### Follow-ups and ratings

Under the latest answer the chat offers up to three follow-up questions, made
from what the answer read (no extra AI call). Each answer kept in the person's
conversation can be rated helpful or not, with a reason; the person may add a
note. DataSquares keeps the rating and the reason (they appear, counted, on
Administration → Usage); the note goes to `onFeedback` only, so you can send it
to your own support or product tools. `onFeedback` fires each time a rating
changes (*not helpful*, then its reason, are two calls for the same answer):
key what you keep by `conversationId` and `answerIndex`, and let the latest
stand.

`useDataSquaresChat()` holds whether the chat is open, follows its place, and
gives `status`, `error`, `mode`, `open`, `items`, `conversationId`,
`lastAnswer`, `limit` and the commands; spread its `bind` on the component.
0.7: `bind` passes your `defaultMode`, `defaultLayout` and `defaultView` as the
first opening's, not as a place of yours, so the opening rules above hold with
the hook too (nothing named: the side panel where `views` allows it), and
`openView` among its options names the view every opening starts in:

```tsx
const chat = useDataSquaresChat({ defaultMode: 'panel' })
<button onClick={() => chat.ask('How did sales do this month?')}>Ask about sales</button>
<DataSquaresChat {...chat.bind} baseUrl="https://app.datasquares.ai" getToken={getToken} />
```

In your tests, `simulateChat(iframe)` from `/testing` speaks as the chat:
`ready({ items })`, `answer(…)` (with `charts`, `tables` and `creditsLow` if
you pass them), `feedback(…)`, `followUp(…)`, `conversationChange(id)`,
`limit(…)` (with `left` and `resetsAt` if you pass them), `requestMode(mode)`,
`error(kind, { code })`, `requestToken()`, and `commands` and
`context` (the latest one sent) to assert on. In `panel` mode, open the panel
first: the frame mounts then.

### A standalone AI data analyst

The chat can stand on its own, with no dashboard beside it: people ask
questions of your data and it answers from the data models the embed app
names, never from the app's dashboards and reports. It names no dashboard and
offers nothing about dashboards or reports.

There are two ways to get it:

- In DataSquares, switch off **Include this app's dashboards and reports in the
  chat** on the embed app. Every chat of the app is then standalone.
- Or ask for it from your page: `standalone` on `<DataSquaresChat>`, or the
  `standalone` attribute on `<datasquares-chat>`. It only narrows: without it,
  the app's own setting decides.

```tsx
<DataSquaresChat baseUrl="https://app.datasquares.ai" getToken={getToken} standalone defaultMode="inline" />
```

When the page has no dashboard at all, sign a token for the chat alone:
`content: { type: 'chat' }`, with nothing beside its type, and the role
`viewer_ai`. A `chat` token is always standalone. `signEmbedToken` refuses an
`id` or `items` beside it, and any other role. `<DataSquaresEmbed>` has
nothing to show with it.

> Signing runs on your server only: never put your embed key in a browser bundle.

```ts
const token = await signEmbedToken({
  clientId: process.env.DS_EMBED_CLIENT_ID!,
  keyId: process.env.DS_EMBED_KEY_ID!,
  secret: process.env.DS_EMBED_SECRET!,
  sub: user.id,
  tenant: user.accountId,
  role: 'viewer_ai',
  attributes: { account: user.accountId },   // one per row rule of the app
  content: { type: 'chat' },
})
```

The app's administrator names the data models the chat may query
(**Administration → Settings → Embedding →** the app **→ What the AI chat answers
from**). If the app names none, a standalone chat says Ask AI isn't available
and `onError` hears `forbidden`. Each person gets only their own rows: the
app's row rules are added to every query, and people of your own company
(internal embedding) read with their own access. The AI writes no SQL for your
customers.

### What an answer showed: `charts` and `tables`

When an answer shows a chart or a table, `onAnswer` (and `ds-answer`'s
`detail`) carries it as data, so your page can keep it, send it on, or draw it
in its own look. Charts and tables are drawn from the server's own rows, never
numbers the model wrote. Each field is there only when the answer showed
something.

```tsx
<DataSquaresChat
  baseUrl="https://app.datasquares.ai"
  getToken={getToken}
  onAnswer={({ charts, tables }) => {
    for (const chart of charts ?? []) {
      // { title, kind: 'bar' | 'line' | 'area' | 'pie', labels: ['North', 'South'],
      //   series: [{ name: 'Revenue', values: [120, 95], format?: { kind: 'currency', currency: 'INR', decimals: 2 } }],
      //   labelFormat?, labelName?, seriesName?, valueName?, stacked?, source?, item?, truncated?, kept? }
      console.log(chart.title, chart.labels, chart.series)
    }
    for (const table of tables ?? []) {
      // { title, columns: ['Customer', 'Orders'], rows: [['Acme', 12]],
      //   formats?: [null, { kind: 'number', decimals: 0 }], source?, item?, truncated? }
      console.log(table.title, table.columns, table.rows.length)
    }
  }}
/>
```

`source` says where it was read from: `card` (a card of the app's content,
which `item` names) or `query` (a result the analyst queried). The SDK keeps
only well-formed entries, at most 3 charts and 3 tables, 50 labels a chart, 12
columns and 200 rows a table (`CHAT_VISUAL_LIMITS`); one cut short is
`truncated`. The types are `ChatChart` and `ChatTable`.

The values stay raw numbers; the formats say how the chat wrote them, in the
embed app's locale and currency, so your page can write them the same way
(`ChatColumnFormat`):

| Format | |
|---|---|
| `{ kind: 'number', decimals? }` | A number. |
| `{ kind: 'percent', decimals? }` | A percentage, as a fraction: `0.31` is 31% (what `Intl.NumberFormat`'s `style: 'percent'` takes). |
| `{ kind: 'currency', currency, decimals? }` | An amount in `currency` (ISO 4217, e.g. `INR`). |
| `{ kind: 'date', grain? }` | A date grouped by `day`, `week`, `month`, `quarter` or `year`; the value is text such as `2026-11-01`. |

A chart's series each may carry `format`; `labelFormat` is there when its
labels are dates grouped by a period.

From 0.5.2 a chart says which columns it draws. `labelName` is the column
that names its labels. A chart split by a second grouping (one line or bar
group for each value of it, such as *revenue by month and category*: one line
for each category) also carries `seriesName`, that grouping (`Category`), and
`valueName`, the number every series draws (`Revenue`); each series' `name`
is one of the grouping's values (`Electronics`), and when there are more than
eight, the rest may be summed as one series named `All others (N)`. Read the
columns by these names: a heading is written in the person's words and may
change (`Revenue`, `Average order value`), so never match a column by its
heading's words. `kept: 'latest'` says a time axis that was cut kept its
latest points. A table's `formats` has one entry a
column, in the columns' order (`null`: as it is), and is there only when it
names one. The SDK keeps only well-formed formats (a known `kind`, `decimals`
a whole number from 0 to 20, a three-letter currency) and keeps the chart or
table without the ones that are not.

### AI credits: running low, and used up

When the person's organization is running low on AI credits, each answer
carries `creditsLow: { left, message }`: `left` is the whole credits it has
left (rounded down), `message` the chat's own line. The chat shows that line
once a session, with no figure: the figure is yours to show, beside your own
way to buy more. When a budget stops a question, `onLimitReached` carries
`left` (0) and, when a monthly amount will come back, `resetsAt`, an ISO 8601
instant (the start of the next budget month, in the embed app's time zone).
With no `resetsAt` (only given credits, now used up), nothing comes back by
itself. `useDataSquaresChat()` keeps both: `lastAnswer.creditsLow`, and `limit`
(cleared by the next answer).

```tsx
function AskAI() {
  const chat = useDataSquaresChat({ defaultMode: 'panel' })
  const low = chat.lastAnswer?.creditsLow
  const stop = chat.limit
  // In the viewer's own locale and time zone.
  const backOn = stop?.resetsAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(stop.resetsAt)) : null

  return (
    <>
      {stop?.scope === 'tenant' ? (
        <p>
          {backOn ? `Ask AI is back on ${backOn}.` : 'Your AI credits are used up.'} <a href="/billing/ai-credits">Buy AI credits</a>
        </p>
      ) : low ? (
        <p>
          {low.left.toLocaleString()} AI {low.left === 1 ? 'credit' : 'credits'} left <a href="/billing/ai-credits">Buy more</a>
        </p>
      ) : null}
      <DataSquaresChat {...chat.bind} baseUrl="https://app.datasquares.ai" getToken={getToken} />
    </>
  )
}
```

`resetsAt` is an instant: a viewer west of the embed app's time zone sees the
evening before (add `timeStyle: 'short'` to say the hour too).

These fields come from DataSquares as released on 29–30 November 2026: `left`
and `resetsAt` on a limit, `creditsLow` and the formats on an answer. An
earlier DataSquares sends none of them, and each is then absent: the events
are as in 0.5.0. A `code` on an error is read whenever DataSquares gives one.

## Without React: `<datasquares-chat>` and `<datasquares-embed>`

The same chat and embed as plain custom elements, for any page: no framework,
nothing to build. One script defines both:

```html
<script type="module" src="https://unpkg.com/@digisquares/datasquares-react@0.7.0/dist/element.js"></script>

<datasquares-embed id="board" base-url="https://app.datasquares.ai" token-url="/analytics-token" menu="tabs"></datasquares-embed>

<datasquares-chat
  base-url="https://app.datasquares.ai"
  token-url="/analytics-token"
  follows="board"
  suggestions='["How did sales do this month?", "Which region is behind?"]'
></datasquares-chat>
```

Or from npm in a bundled app: `import '@digisquares/datasquares-react/element'`
(React is not needed for it: it is an optional peer).

`token-url` is your server's token route (the same one the React components'
`getToken` calls): the element fetches it, with the page's cookies, when the
frame asks for the person's token, and reads the body as the token (text, or
`{ "token": "…" }`). Or set a function: `el.getToken = () => …`. The token never
goes in an address.

**`<datasquares-chat>`**

| Attribute | |
|---|---|
| `base-url` | Your DataSquares app URL (required). |
| `token-url` | Your token route (or the `getToken` property). |
| `mode`, `open` | `panel` (default), `inline`, `docked` or `fullscreen`; `open` opens a panel or a dock. The element updates them when the person switches in the chat. |
| `view`, `views`, `layout` | The view shown (`side`, `fullscreen`, `split`), the views the person may pick (`views="side fullscreen split"`; empty: none), and `conversation` or `split` for a place of your own. |
| `split-width` | 0.8: the docked split's width in px (as `splitWidth`). |
| `dock-side`, `dock-width`, `dock-top` | A dock's edge, width (`460` or `460px`), and what it sits under: px, or a CSS selector of your top bar (`dock-top="#app-bar"`). |
| `dock-push` | A CSS selector of the element to make room in while the dock is open (as `dockPush`). |
| `launcher` | `launcher="false"`: your page draws its own launcher, and owns the opening: hidden in any view while not `open`, a Close in every view, the Esc rule (0.7). |
| `downloads` | 0.7: `downloads="none"`, or the formats offered (`downloads="pdf"`, `downloads="xlsx pdf"` or `"xlsx,pdf"`), as the React prop. |
| `open-view`, `close-on-escape`, `texts`, `identity` | 0.7: as the React props (`texts` as JSON, or the `texts` property; `close-on-escape="false"` turns the Esc rule off). A token route that refuses with a 4xx and a JSON `message` (1 to 300 characters): the chat shows it; any other answer (a 5xx, plain text, HTML, JSON that does not parse or has no `token`) gets the chat's own words. |
| `follows` | The id of a `<datasquares-embed>` on the page: the menu item it shows and the filters the person sets become the chat's context. |
| `chat-title`, `greeting`, `placeholder` | The chat's heading, what it says first, the question field's placeholder (`title` is HTML's own tooltip attribute, so the heading is `chat-title`). |
| `suggestions` | A JSON array of questions, or one question a line (up to four). |
| `scope`, `item`, `conversation` | As the React props. |
| `assistant-name`, `assistant-face` | 0.10: as `assistantName` and `assistantFace`. |
| `standalone` | Present: the analyst alone, as the React prop (also a `standalone` property). |
| `theme`, `primary-color`, `logo-url`, `background`, `font` | The look. |
| `launcher-label`, `position`, `panel-width`, `panel-height`, `height`, `z-index`, `load-timeout`, `frame-title` | As the React props. |

Methods: `ask(question)`, `newConversation()`, `openConversation(id)`,
`setMode(mode)`, `setView(view)`, `setOpen(open)`, `setContext(context)` (or set the `context`
property), `reload()`. Properties: `status`, `error`.

Events (each a bubbling `CustomEvent` whose `detail` is what the React callback
gets): `ds-ready`, `ds-answer`, `ds-feedback`, `ds-saved`, `ds-follow-up`,
`ds-conversation-change`, `ds-limit`, `ds-mode-change`, `ds-view-change`,
`ds-layout-change`, `ds-dock-change`, `ds-open-change`,
`ds-error`, `ds-status-change`. `ds-answer`'s `detail` carries `charts` and
`tables` (with their formats) when the answer showed any, and `creditsLow`
while the organization is running low on AI credits; `ds-limit`'s carries
`left` and `resetsAt`, and `ds-error`'s `code`, when the chat gives them
([above](#ai-credits-running-low-and-used-up)). A `ds-mode-change` the person
started in the chat is cancelable: `preventDefault()` keeps the mode you chose
(so are `ds-view-change` and `ds-layout-change`).

```html
<datasquares-chat
  base-url="https://app.datasquares.ai"
  token-url="/analytics-token"
  view="side"
  views="side fullscreen split"
  dock-top="#app-bar"
  dock-width="460"
  launcher="false"
></datasquares-chat>
<script type="module">
  const chat = document.querySelector('datasquares-chat')
  document.querySelector('#ask').addEventListener('click', () => chat.setOpen(!chat.open))
  chat.addEventListener('ds-view-change', (e) => e.detail.view && localStorage.setItem('analyst-view', e.detail.view))
</script>
```

```js
const chat = document.querySelector('datasquares-chat')
const credits = document.querySelector('#ai-credits-left')
chat.addEventListener('ds-feedback', (e) => sendToSupport(e.detail))
chat.addEventListener('ds-answer', (e) => {
  const low = e.detail.creditsLow
  credits.hidden = !low
  if (low) credits.textContent = `${low.left.toLocaleString()} AI credits left`
})
chat.addEventListener('ds-limit', (e) => {
  const { resetsAt } = e.detail
  if (resetsAt) {
    credits.hidden = false
    credits.textContent = `Ask AI is back on ${new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(resetsAt))}`
  }
})
chat.ask('Why did margin drop?')
```

**`<datasquares-embed>`**

| Attribute | |
|---|---|
| `base-url` | Your DataSquares app URL (required). |
| `token-url` | Each person's embed: your token route (or the `getToken` property). |
| `share-token`, `content-id` | A share link's embed instead. |
| `theme`, `toolbar`, `primary-color`, `logo-url`, `page`, `tabs`, `background`, `font`, `padding`, `item`, `menu` | As the React props. |
| `params` | Parameter values, as a JSON object. |
| `height`, `auto-height` | The frame's height (default 600), or grow to the content. |
| `load-timeout`, `frame-title` | As the React props. |

Methods: `setParams(params)`, `setPage(id)`, `open(itemId)`, `refresh()`,
`getState()` (a promise), `reload()`. Events: `ds-ready`, `ds-item-change`,
`ds-page-change`, `ds-point-click`, `ds-filter-change`, `ds-resize`, `ds-error`,
`ds-status-change`.

Both draw in a shadow root: style the launcher, the box and the frame from your
page with `::part(launcher)`, `::part(box)` and `::part(frame)`.

## Troubleshooting: `timeout`

The frame loaded but the embed never spoke. In order of likelihood:

1. **`baseUrl` is wrong**: it must be your DataSquares app URL, e.g.
   `https://app.datasquares.ai`.
2. **Your page's Content-Security-Policy** keeps DataSquares out of frames:
   add its origin to `frame-src` (or `child-src`).
3. **Your site is not on the embed's allowed domains** (Sharing → Embed →
   Embed settings, or the embed app's sites).
4. **A `referrerpolicy="no-referrer"`** on the page hides your site from the
   embed, which then stays silent by design.

## Testing your integration

`@digisquares/datasquares-react/testing` stands in for the embed in your
own tests (Vitest or Jest, jsdom or happy-dom): it records the commands your
page sends, and speaks as the embed from the right window and origin, so your
callbacks run as they would against DataSquares, with no network.

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { simulateEmbed } from '@digisquares/datasquares-react/testing'

it('shows the pages and switches on click', async () => {
  render(<Analytics />)
  const embed = simulateEmbed(screen.getByTitle('DataSquares dashboard'), { state: { pageId: 'p1', params: {} } })
  embed.ready({ pages: [{ id: 'p1', name: 'Overview' }, { id: 'p2', name: 'Sales' }] })
  await userEvent.click(screen.getByText('Sales'))
  expect(embed.commands).toContainEqual({ type: 'ds:set-page', version: 1, pageId: 'p2' })
  await expect(embed.requestToken()).resolves.toBeTruthy()   // your getToken answered
})
```

It has `ready` (`ready({ items, item })` speaks as a menu), `itemChange`,
`resize`, `error` (`error(kind, { code })`), `pageChange`, `pointClick`, `filterChange`, `requestToken`,
`setState` and `send`, and `commands` and `tokens` to assert on. After `reload()` (a new iframe), call `simulateEmbed` again. Never import it
in application code: it replaces the frame's window.

### Your application's look: theme tokens (0.8)

```tsx
<DataSquaresChat
  getToken={getToken}
  theme="host"                      // your page's background, text, font, brand colour and dark mode
  themeTokens={{ light: { surface: '#ffffff', border: '#e5e7eb', radius: 'medium' }, dark: { surface: '#111827' } }}
/>
```

| Token | |
|---|---|
| `primary`, `primaryForeground` | Send and Stop, the person's questions, focus (the foreground is worked out when not given) |
| `background`, `surface` | The frame; panels, the composer, cards, menus |
| `text`, `mutedText`, `border` | Text, quieter text, lines |
| `radius` | `none`, `small`, `medium`, `large`, or px (0 to 24) |
| `shadow` | `none`, `soft`, `normal` |
| `font` | `system` or a bundled font (no font URLs) |
| `chartColors` | 2 to 12 series colours |

Colours are CSS colour syntax only (no `url()`, `var()` or `calc()`), in any
of its forms (hex, `rgb()`, `hsl()`, `oklch()`, a name, with or without
alpha). Every pair the chat draws is held to 4.5:1 — text on the background
and on the surface, quieter text, text on the brand colour — measured against
your token, else the chat's own colour there; one that would not read is drawn
black or white instead. Menus and tooltips take the tokens too.

`theme="host"` reads your page where the chat is placed: the background of the
nearest element that paints one (an app that keeps its colours on its root
`<div>` included), the text colour and font there, and the nearest `dark` /
`light` mark. Name the element yourself with `hostThemeRoot` (`#root`, or the
element; `host-theme-root` on `<datasquares-chat>`). Colours are sent as
`rgb()`, a faint one laid over what is under it; a text colour is sent only with
the background it was read on.

When your page changes its look, the chat reads it again once the change has
settled: where the element it reads fades its colours (a CSS `transition` on
`color`, `background-color` or the colour variables they come from), at the
end of that fade (its `transitionend`, waited for up to 10 seconds; where the
browser cannot say whether a fade still runs, after its longest colour
transition, at most 2 seconds), with one theme message for the change. Better still, name an element whose
colours do not animate (`hostThemeRoot="body"`, say, when only your shell
fades): the chat then follows your page at once.

Each token falls back to the embed app's look (Administration: its primary,
surface, text, quieter text and line colours, drawn in the mode they suit).
With no `theme`, the chat's loading and error states take the look the chat
last said in this browser (0.9.0, `ds:ready`'s `look`), so a dark app does not
open on white; the first opening in a browser is light. Pass `theme` to fix it
from the first opening.

### Opening at once (0.9.0)

The chat loads on its first opening unless you ask it to prepare, while
closed, so opening shows it at once. Preparing costs, in every tab that does
it, one `getToken` call, one embed session and the chat's page (measured on a
development server: about 330 requests and about 40 MB of memory), whether or
not the chat is opened, so prepare on intent:

```tsx
<DataSquaresChat launcher={false} open={open} onOpenChange={setOpen}
  prepare="intent" prepareOn="#ask-ai" ... />
```

`prepare="intent"` (`prepare-on` on the element) prepares on the first pointer
over, or focus of, your button; `chat.prepare()` when your page decides;
`prepare="idle"` once the page is idle, in every page view. Never in a hidden
tab; a chat nobody opens is let go after 50 minutes (idle preparing runs once
a page view, so it is not prepared again until intent, `prepare()` or
opening); a failed preparation is tried again once on opening, and its error
is told only if that fails too. The load timer runs to the chat's `ds:ready`.
A prepared chat belongs to its mounted component: one that is unmounted and
mounted again (a route change in a single-page app) prepares again, so mount
the chat once, above your routes, and pass it `context` as the page changes.

Preparing takes a few seconds (about 4 against a local server). A person who
presses your button sooner than that after first reaching it still waits for
the rest. To start earlier, point `prepareOn` at something they reach before
the button: the bar or menu that holds it, or the part of your page they look
at first (a selector, an element or a ref); or call `chat.prepare()` when your
page knows they are heading for it.

### On a phone, and in full screen (0.9.0)

At 640 px or narrower, a docked or full screen chat shows full screen with
Close only (no view switch); `data-ds-chat-mode` and `data-ds-chat-layout` say
what shows. While full screen shows, the rest of your page is `inert`, so Tab
stays in the chat.

## Upgrading from 0.7

Split is now docked beside your page at about twice the side panel's width,
not over the whole window; Full screen shows the conversation beside its
charts and tables. A page that made room for the side panel with `dockPush`
gets room for the split too. Every view has a Close: with our launcher, Close
in full screen closes the chat to the launcher. When the chat page reloads
itself (after a deploy), 0.8 tells it its place, your `texts` and the context
again; 0.7 does not, and the chat page keeps the place it was told for the
frame's session instead. The package ships compiled code only: no `src` and
no source maps; the entry points are as they were. Nothing else changes; a page on 0.7 keeps
working with the new chat page (its split still covers the window, and its
full screen shows the split layout).

## Upgrading from 0.6

A page that uses our launcher sees one change: the chat draws its own loading
and error states (pass `loadingFallback={null}` and `errorFallback={null}` to
keep none). A page with its own launcher (`launcher={false}` with `open` or
`onOpenChange`) now has the chat hidden in any view while `open` is false, so a
`setView('split')` while closed waits for the opening; drop the code that reset
the view on each opening (`openView`), the Esc listener for the dock (built in),
the limit notice (`texts`) and the React `key` per person (`identity`). A chat
page that predates 0.7 ignores the new fields: no Close in split or full
screen, Esc there goes back, and no line of yours beside a limit.

With `useDataSquaresChat()`, `bind` no longer holds the chat's place as a
controlled `mode` and `layout`: a page that read `chat.bind.mode` reads
`chat.mode`, which still follows the chat. Pass `openView` to the hook to start
every opening in one view.

## Upgrading from 0.5

Nothing to change: a page that uses no 0.6 prop or attribute sends the chat what
0.5 sent. `ChatMode` now has a fourth value, `docked`: a `switch` over it in your
TypeScript that names every mode needs a case for it. A chat page that predates
0.6 shows a dock as a panel (its Minimize closes the dock) and no view switch.

## Upgrading from 0.3

The package has a new name: `@digisquares/datasquares-react` (it was
`@digisquares/datasquares-embed-react`, which stays at 0.3 and is deprecated).
Swap the name in `package.json` and in your imports, including `/server`:

```sh
npm uninstall @digisquares/datasquares-embed-react
npm install @digisquares/datasquares-react
```

Nothing else to change. New: menus (`content: { type: 'menu' }` in the token,
`item`, `menu`, `open()`, `onItemChange`, the hook's `items` and `item`), the
look props (`theme="auto"`, `tabs`, `background`, `font`, `padding`), `page`,
`loadTimeoutMs`, `loadingFallback`, `errorFallback`, `onStatusChange`,
`reload()`, `requestFullscreen()`, `useDataSquaresEmbed()`,
`createEmbedTokenHandler`, `createEmbedTokenMiddleware` and the `/testing`
entry. What behaves differently:

- `onError` can hear `timeout` (an embed that never spoke within 15 s of
  loading). Its type is now `EmbedHostErrorKind`, the embed's kinds and
  `timeout`; a `switch` over `kind` that must be exhaustive needs that case.
- With no `onError`, a failure is written to the console in development.
- `onReady` also hears `item` and `items` (null and empty for a token naming
  one item); a test asserting its exact argument needs them.

## Upgrading from 0.2

Nothing to change. What behaves differently:

- Commands sent before the embed listens now wait and are delivered, where
  they used to be dropped by the browser.
- `onError` may carry `cause` (your `getToken` failed).
- `signEmbedToken` throws `EmbedTokenInputError` for input DataSquares would
  refuse, which it used to sign.
- Messages of another protocol version, and ones whose pages, filters or
  state are malformed, are ignored.

## Upgrading from 0.1

`createEmbedToken` is gone: the per-viewer tokens it minted (`POST /api/embed-tokens`)
were never redeemed by DataSquares and that endpoint is retired. Make an embed
app and sign each person's token with `signEmbedToken` (above).

## Domain restriction

Workspaces can restrict which sites may embed their content (Share dialog →
allowed embed domains). The embed identifies its host by the frame's ancestor
origin and the DataSquares API refuses hosts not on the list. Two consequences
for the host page:

- Don't set `referrerpolicy="no-referrer"` around the embed — an unidentifiable
  host is **refused** when a restriction is configured. The component pins
  `strict-origin-when-cross-origin` on its iframe, which sends the origin and
  nothing more.
- The restriction controls where content can be *rendered*. The share token is
  still the credential — treat it like one. An embedded person's session is
  bound to the one site it was opened on.

## Security model

- Events are accepted only from the embed's own iframe **and** the DataSquares
  origin derived from `baseUrl`; two embeds on one page cannot cross, and no
  other frame can speak as the embed.
- Commands are posted to that exact origin, never `'*'` — if the frame is
  navigated elsewhere, commands are dropped by the browser, not delivered.
- Message payloads are structurally validated before any handler runs,
  including the protocol version and the pages, filters and state inside them.
- `baseUrl` must be http(s): a `javascript:` or `data:` base is refused.
- A token request is answered only for this iframe at the DataSquares origin,
  and the signed token is posted to that exact origin.

# Changelog

## 0.10.0

### Added

- **The assistant's name and face, per page.** `assistantName` and
  `assistantFace` on `DataSquaresChat` (`assistant-name` and `assistant-face`
  on `<datasquares-chat>`) name the chat's assistant and give it a face, in
  place of the ones set on the embed app's look: `'none'`, `'sparkle'` or one
  of the twelve drawn characters (`ASSISTANT_CHARACTERS`, typed as
  `AssistantFace`). Every face but the sparkle carries a small sparkle, which
  marks the AI. They travel in the chat's address as `assistant` and `face`;
  a name the chat cannot show (over 24 characters, or with no letter or
  digit) or a face it does not know leaves the app's. A change loads the
  chat again.

## 0.9.1

### Fixed

- **`theme="host"` on a page that fades its colours.** A page whose colours
  change with a CSS transition (`transition-property: color, background-color;
  transition-duration: 0.3s`, Tailwind's `transition-colors duration-300`) was
  read halfway through: the chat got the new dark mode with colours from the
  start of the fade, one step behind. The chat now reads again once the fade
  has ended, on its `transitionend`: a fade that starts late (your page busy
  after the change) or runs long is waited for, up to 10 seconds from the
  change. Where the browser cannot say whether a fade still runs, it reads
  after the longest colour transition, delay included, at most 2 seconds. A
  fade of colour variables (`@property --bg`) counts too; a page whose colours
  do not fade, borders aside, is read at once. One theme message per change,
  no reload; your page's styles are never touched. Naming an element whose
  colours do not animate (`hostThemeRoot`) follows your page at once.

### Docs

- With `prepare="intent"`, a person who presses within the few seconds
  preparing takes still waits for the rest; point `prepareOn` at something
  reached earlier, or call `prepare()`.

## 0.9.0

Minor, not a patch: on a phone every docked or full screen view now shows as
full screen, a default a host can see.

### Changed

- **Opening at once, when you ask for it** (`prepare`, off by default). The
  chat can load while it is closed, so opening shows it at once (about 1.4 s
  to about 0.1 s against a local server). Preparing costs, in every tab that
  prepares, whether the chat is opened or not: one call of your `getToken`
  (or `token-url`), one embed session (the sessions route allows about 40 a
  minute from one address, so an office behind one address shares that), and
  the chat's page (measured on a development server: about 330 requests and
  about 40 MB of memory). So:
  - `prepare="intent"` with `prepareOn` (`prepare-on`, a selector of your
    button): prepares on the first pointer over, or focus of, your button.
    Recommended for a page with its own Ask AI button.
  - `chat.prepare()` (the handle, or the element's method): when your page
    decides.
  - `prepare="idle"` (or `prepare`): once your page is idle, in every page view.
  Never while the tab is hidden. A prepared chat nobody opens is let go after
  50 minutes, before its session would renew (no hourly `getToken` in a tab
  nobody uses); the next intent, `prepare()` or opening loads it again, but not
  idle time: idle preparing runs once a page view. A preparation that failed
  while closed is tried again once, by itself, when the chat opens, and its
  error is told (`onError`, `ds-error`) only if that try fails too. A
  chat session counts no view. A prepared chat is not shared across remounts
  or tabs: a page that unmounts and mounts the chat again (a route change in a
  single-page app) prepares again, so keep the chat mounted above your routes.
- **The load timer** (`loadTimeoutMs`, `load-timeout`) runs from the frame
  being pointed at its address to the chat's `ds:ready`, its token and session
  included (it ran from the frame's load event to its first message).
- **Close from full screen with our launcher** goes back to its place without
  reporting it: no `onViewChange` / `ds-view-change` for a view nobody picked
  (the element's way back is no longer a cancelable event).
- **Try again on a dark error state** is near-white with a light edge when no
  colour is given (it was near-black, and could not be seen).
- **The keyboard stays in the chat** across Try again and a new `identity`:
  on the new frame when it was in the chat before.
- Each chat frame has a `name` of its own, so what the chat page keeps across
  its own reloads is that chat's, not shared by two chats in a tab.
- **The loading and error states in the chat's own look.** With no
  `theme`, they take the look the chat last said in this browser (kept per
  DataSquares address), not always light: a dark app no longer opens on white.
  The first opening in a browser stays light; `theme` or `themeTokens` still win.
- **On a phone, one view.** At 640 px or narrower a docked or full screen chat
  shows as full screen, the conversation alone: the chat is told
  `views: ['fullscreen']` with no way back, so it offers Close and no view
  switch. `data-ds-chat-mode` / `data-ds-chat-layout` (the element's
  `data-mode` / `data-layout`) say what shows. Your `view` and
  `onViewChange` are unchanged; your view comes back when the window widens.
  Where `views` leaves out `fullscreen`, the dock stays (the whole width) and
  a split says `conversation`.
- **Full screen keeps the keyboard.** While it shows, the page beside it is
  `inert` (each sibling of the chat and of its ancestors up to the body; what
  your page made inert itself is left alone), so Tab stays in the chat. It
  comes back when the chat closes, leaves full screen or unmounts.
- **`theme="host"` reads your page where the chat is placed**: the
  background of the nearest element that paints one (an app that keeps its
  colours on its root `<div>`, not on the body, no longer gets black text on
  a dark chat), the text colour and font there, and the nearest `dark` /
  `light` mark (else the background read, else the system's). Colours are sent
  as `rgb()` whatever your CSS wrote them in, a faint one laid over what is
  under it; a text colour is sent only with the background it was read on.
- **Readable in every colour syntax.** The chat holds every pair it draws to
  4.5:1 — text on the background and the surface, quieter text, text on the
  brand colour — for tokens in `oklch()`, `hsl()`, a name or with alpha too
  (only hex and `rgb()` were checked), measured against the token or else the
  chat's own colour there. Menus (Download) and tooltips take the tokens.
- **The signer runs on your server only.** `signEmbedToken`,
  `createEmbedTokenHandler` and `createEmbedTokenMiddleware` throw where
  there is a `document`, and `/server` has a `browser` export condition: a
  bundler building for the browser gets a stand-in that throws as it loads.
  Server runtimes are named first (`workerd`, `worker`, `edge-light`, `deno`,
  `bun`, `node`), so Cloudflare Workers and Next.js edge routes get the signer.
  Server rendering is unaffected.
- **Two chats full screen at once**: only the last one shown is live (the
  other was left inert with the page); the one under it is live again when it
  closes, and the page scrolls again once both are closed, in either order.
- **A server render with `theme="host"`** says light, and so does its
  hydration (they matched only on a light page); then the frame takes your
  page's mode.

### Added

- `hostThemeRoot` (`host-theme-root`): the element of your page whose look
  `theme="host"` takes (an element, or a selector such as `#root`).

- Protocol (additive): `ds:ready` from the chat carries `look` (`dark`, and
  its `background`, `text`, `mutedText` and `primary` colours). `simulateChat`'s
  `ready({ look })` sends it. A chat page before 0.9.0 sends none.

## 0.8.0

### Changed

- **Split is a docked panel at about double the side panel's width.** The
  `split` view is `mode="docked"` with `layout="split"` (it covered the
  window before): on the side panel's edge (`dockSide`), under its top
  (`dockTop`), full height below it, the page usable beside it. Its width is
  twice `dockWidth` (840 px at the default 420), or your own `splitWidth`
  (`split-width` on the element); it never covers the window: a quarter of
  it, at least 320 px, stays your page's, and it is never narrower than the
  side panel. It is at least 761 px, what both panes need (a 760 px frame and
  the dock's edge). A window too narrow for that beside its quarter (under
  about 1080 px) gets the side panel's width: the chat shows the conversation
  alone, its switch says Side panel, and Split says it needs a wider window.
  The view stays `split` (`onViewChange`, `ds-view-change`). `dockPush` makes
  room for it as for the side panel. Esc in a docked split closes it as in the
  side panel.
- **Full screen always shows the conversation beside its charts and tables**
  where the window has room for both (the chat page draws it so; on a phone,
  the conversation alone). `layout` stays `conversation` for it.
- **A Close in every view, whoever draws the launcher.** The chat is told
  `closable` in every place but inline: a panel shows Close where it showed
  Minimize, and with our launcher full screen has a Close that closes the chat
  to the launcher (`onOpenChange(false)`), back in the place it came from,
  without drawing that place on the way (no `ds-dock-change` for it). The
  loading and error states have a Close in their top right corner (44 px),
  where the chat's heading draws its own once it loads, at the same size and
  strength, so it does not move.
- **The package ships compiled code only (no source or source maps).** `dist`
  holds minified ESM, one file per module as before, beside readable `.d.ts`
  type declarations; `src` is no longer in the package. The entry points
  (`.`, `./element`, `./server`, `./testing`) are unchanged.
- The source repository is now github.com/digisquares/datasquares-react.

### Fixed

- **A chat page that loads itself again hears the host again.** After a
  deploy, the chat page may reload itself (a part of it it can no longer
  fetch). The new page heard nothing of the host, so it showed no Close, no
  view switch and no Esc, and full screen kept the person over your page. Now
  a second `ds:ready` from the same frame (or a second load of it) is a new
  page: it hears its place, your `texts` and the context again. The chat page
  also keeps the place it was told for the frame's session, so hosts on 0.7
  and earlier keep their Close across such a reload.
- A server render of a chat open in the docked split assumes a 1280 px
  window, and hydrating it reads the same first: the HTML matches, then the
  width follows the window.

### Added

- **Theme tokens** (`themeTokens`, `theme-tokens` as JSON or the property):
  `primary`, `primaryForeground`, `background`, `surface`, `text`, `mutedText`,
  `border`, `radius`, `shadow`, `font` and `chartColors`, one set or
  `{ light, dark }`; each falls back to the embed app's look. Colours are CSS
  colour syntax only; a bad value is left out with a warning while you build.
  The loading and error states take them. New protocol command
  `ds:set-theme` (a chat page before 0.8 ignores it).
- `theme="host"`: the chat reads your page's background, text colour, font
  and brand colour (`hostPrimaryVariable`, `host-primary-variable`; default
  `--primary`) and follows its dark mode live, without reopening.
- `splitWidth` (`split-width`): the docked split's width in px, clamped as
  above.
- `--ds-chat-dock-width` and `--ds-chat-dock-side` on the page's root while a
  dock (the side panel or the split) shows, for a layout of your own.

## 0.7.0

### Added

- The chat with a thin host: what a page with its own launcher did by hand.
  Your page owns the opening when it passes `launcher={false}` with `open` or
  `onOpenChange` (`launcher="false"` on the element).
  - `openView` (`open-view`): every opening starts in that view. With nothing
    named, an opening starts narrow: the side panel where `views` allows it,
    else a panel; never split or full screen by default. `defaultView` and
    `defaultMode` are the first opening's; a controlled `view` or `mode`
    stays yours.
  - A Close in every view (split and full screen too), calling
    `onOpenChange(false)`; `open={false}` hides the chat in any view.
  - One Esc rule (`closeOnEscape`, `close-on-escape`; on when your page owns
    the opening): in the view the chat was opened in, Esc closes it; in another
    view over the window it goes back to the opened view; in the dock it closes
    it when the keyboard is in the chat or nowhere, never in a field of your
    page. An Esc your page already handled is left alone.
- The chat's own loading and error states, over its frame until it speaks:
  "Opening Ask AI…"; the sentence your `getToken` threw (an `Error`'s message,
  1 to 300 characters; JavaScript's and the browser's own errors, such as a
  `TypeError` from a failed fetch or a `SyntaxError` from JSON that does not
  parse, and the package's own complaints are not shown) or the element's token
  route refused with (a 4xx with a JSON `message`; a 5xx, plain text, HTML, or
  JSON without a `token` is not shown), else the chat's words for the kind of
  error; **Try again**, and a **Close** that works
  although the chat never started. `loadingFallback` / `errorFallback` still
  replace them; `null` shows none.
- `texts` (the element's `texts` attribute as JSON, or property): your words
  for the loading and error states, and `creditsUsedUp`,
  `personBudgetReached` and `rateLimited`, which the chat shows under its own
  sentence when a limit stops a question.
- `identity`: when it changes, the chat starts from nothing with a new token.
- `downloads` (`downloads` on the element): narrows the chat's downloads.
  Where the embed app allows them (its administrator's **Let people download
  the chat's results (Excel and PDF)**, off by default), each chart and table
  has a **Download** with Excel and PDF; `downloads={false}` (`"none"`)
  offers none in your page, `downloads={['pdf']}` (`"pdf"`) only the formats
  named. It can never widen what the app allows. From a plain-JS page, `null`
  or `true` count as not set, a string is read as a list ("xlsx pdf"), any
  other value offers none, and a value it does not know is warned about while
  you build; nothing throws. Sent in the chat's address
  (`downloads=none` or `downloads=xlsx,pdf`); a chat page that predates it
  ignores it. **View all rows** (all a result's rows, a page at a time) is not
  a download and is not changed by it.
- Protocol (additive, version 1): `ds:set-mode` may carry `closable: true`
  and `escape: 'close'`; the new command `ds:set-texts` carries your limit
  lines. A chat page that predates 0.7 ignores both.

### Changed

- **Breaking for the hook:** `useDataSquaresChat()`'s `bind` no longer passes a
  controlled `mode` and `layout`: it passes your `defaultMode`,
  `defaultLayout` and `defaultView` as the first opening's, so the opening
  rules hold with the hook (nothing named: the side panel where `views`
  allows it; `defaultView` for the first opening only). New option:
  `openView`. `chat.mode`, `chat.layout` and `chat.view` still follow the
  chat.
- **Breaking for a page that opens with `setView()`:** with your own launcher
  (`launcher={false}` with `open` or `onOpenChange`), `setView()` while the
  chat is closed only changes the view; open it with `open` or `setOpen()`.
- Your limit lines taken away (`texts` without them) reach the chat: it stops
  showing the old line.
- `theme="auto"`: the loading and error states take the system's dark mode
  after the first paint, so a server-rendered page matches.
- `<datasquares-chat ... mode="fullscreen" open>` defined after its markup was
  parsed keeps the mode it names on its first opening.
- With your own launcher, the chat is hidden in any view while `open` is false
  (it was hidden only as a panel or a dock); `setView('split')` while closed
  waits for the opening. `ask()` opens such a chat in any view.
- Every chat shows its own loading and error states unless you pass
  `loadingFallback` / `errorFallback` (0.6 showed none by default).
- Full screen's way back for a chat that starts closed is the place named, else
  the dock (a closed chat's place is nowhere to go back to).

## 0.6.0

### Added

- The chat's views. A view is where the chat sits and how it is laid out:
  - `mode="docked"`: a full-height panel on the right or left edge of the
    window (`dockSide`, `dockWidth`, default 420 px), under your top bar
    (`dockTop`: its height in px, or the bar itself, a CSS selector, the element
    or a ref, whose bottom edge it follows, found again as the page changes),
    over the part of your page under it; `dockPush` makes room for it in an
    element of your page (looked up again as the page changes; several docks
    take the widest; your own padding comes back after, unless you changed it
    meanwhile), and `onDockChange` (`ds-dock-change`) says where it is for a
    layout of your own, and null when it stops showing (folded, moved, or the
    chat gone); its bar is watched only while it shows;
    the whole width under the bar on a phone. The chat's Close folds it
    (`onOpenChange(false)`).
  - `layout="split"`: the conversation on the left and the result canvas on the
    right (the latest chart or table large, an earlier one when its card is
    chosen, shown as its chart or its numbers). Where the chat is narrower than
    about 830 px it shows the conversation alone, and splits again when there
    is room.
  - Three named views: `side` (docked), `fullscreen`, `split` (full screen,
    split). `views` lists those the person may pick in one switch in the
    chat's heading; `view` / `defaultView`, `onViewChange` and `setView()`
    are yours. `layout` / `defaultLayout` / `onLayoutChange` for a place of
    your own (a wide inline box).
  - `launcher={false}`: none of our launchers shows for a folded panel or dock;
    your page opens it from its own button, and focus goes back there when it
    folds.
- `<datasquares-chat>`: the same as attributes (`mode="docked"`, `layout`,
  `view`, `views`, `dock-side`, `dock-width`, `dock-top`, `launcher="false"`),
  properties (`layout`, `view`, `views`), a method (`setView`) and events
  (`ds-view-change`, `ds-layout-change`; cancelable when the person switched in
  the chat).
- The hook keeps `layout` and `view`, takes `defaultLayout` and `defaultView`,
  and has `setView()`. `simulateChat()` has `requestView()` and `mode` (the
  latest place, layout and views the chat was told).
- Protocol (additive, version 1): `ds:set-mode` may carry `place: 'docked'`,
  `exitPlace: 'docked'`, `layout: 'split'` and `views`, each only when it says
  something; a dock is told `mode: 'panel'`, so a chat page that predates 0.6
  draws a Minimize that closes it. The chat sends `ds:view-request` for a view
  the person picked (heard only for a view in `views`), and `ds:mode-request`
  may ask for `docked` (full screen's way back).

### Changed

- `ChatMode` has a fourth value, `docked`.
- Full screen goes back to the place and the layout it was entered from; a chat
  that starts in full screen (a default view, a controlled view or mode, or the
  hook's) goes back to the `defaultMode` you name, else the side panel when
  `views` has it.
- A chat may ask only for full screen's way back, and for full screen only when
  `views` is not set or has `fullscreen`. A request for `panel` or `inline` from
  a chat that is not in full screen is no longer obeyed (no DataSquares chat
  page sends one).
- `setMode('panel')` and `setMode('docked')` show the conversation; inline and
  full screen keep the layout.
- A chat that shows (inline or full screen) keeps showing when it moves to a
  panel or a dock, by the person's switch, `setView`, a controlled `view` or
  `mode`, or the element's attributes; a folded one stays folded. A view of
  `side` at the start opens nothing by itself: `open` opens it. The component
  and the element follow the same rule.
- With your own launcher, focus goes back to the last thing of your page that
  had focus when the chat folds, however it got there.
- On `<datasquares-chat>`, a switch cancelled by a later listener is followed by
  the events that say where the chat stayed; the `view` attribute follows a
  direct change of `mode` or `layout`; `dock-width` takes `460px`.
- Development warnings carry the component's name; `launcher={false}` with
  nothing to open the chat is said.
- The dock is as wide as asked (its edge line inside). The frame is drawn on
  the render that first shows a panel or a dock, so focus
  goes into the chat as it opens.

### Fixed

- `<datasquares-chat>`'s launcher had its own display rule, which beat the
  `hidden` attribute: it showed in every mode, over an inline or full-screen
  chat and over an open panel.
- The launcher's label (and the element's focus ring) is white or black on its
  colour, whichever reads better; it was white on any colour, 1.1:1 on a light
  brand colour. The colour is read as the browser paints it, so any CSS colour
  counts (oklch, lab, `color()`, `color-mix()`, a name).

## 0.5.2

### Added

- A chart's columns by name: `onAnswer` (and `ds-answer`, and the hook's
  `lastAnswer`) keeps a chart's `labelName` (the column that names its
  labels) and, for a chart split by a second grouping (one series for each of
  its values), `seriesName` (that grouping) and `valueName` (the number every
  series draws). Read the columns by these names rather than by a heading's
  words: headings are written in the person's words. README: An answer's charts
  and tables.
- `kept: 'latest'` on a chart whose time axis was cut and kept its latest
  points.

Each is optional and checked field by field: a name that is not text of 1 to
255 characters, or a `kept` other than `'latest'`, is left out and the rest of
the chart arrives. Version 0.5.1 left these fields out.

### Fixed

- The chat takes its own clicks in every mode (its box and the panel's
  launcher set `pointer-events: auto`). A host stylesheet rule that switches
  off clicks on fixed boxes, such as a toast library's
  `div[style*="position: fixed"][style*="z-index"]`, left a full-screen or
  panel chat drawn but unable to take a click.

## 0.5.1

### Added

- What is left, and when it comes back: `onLimitReached` (and `ds-limit`'s
  `detail`, and the hook's `limit`) carries `left` (whole credits left, 0 at a
  stop) and, when a monthly amount will come back, `resetsAt` (an ISO 8601
  instant), when the chat says them. README: AI credits: running low, and used
  up.
- Credits running low: `onAnswer` (and `ds-answer`, and the hook's
  `lastAnswer`) carries `creditsLow: { left, message }` on each answer while
  the person's organization is running low on AI credits (`ChatCreditsLow`).
  The chat shows its own line once a session, with no figure; the figure is
  yours to show beside your own way to buy more.
- An answer's formats: a chart's series may carry `format` and the chart
  `labelFormat`; a table may carry `formats`, one a column (`null`: as it is).
  Each says how the chat wrote the values (a number, a percentage as a
  fraction, an amount in a currency, a date by its period:
  `ChatColumnFormat`, `ChatDateGrain`); the values stay raw.
- An error's reason: `onError` (both components, the hooks' `error`, and
  `ds-error` on both elements) carries `code` (`EMBED_TENANT_MISMATCH`,
  `EMBED_ATTRIBUTES_REFUSED`, …) when DataSquares gives one.
- `/testing`: `limit({ left, resetsAt })`, `answer({ creditsLow })` and
  `error(kind, { code })` on the stand-ins.

Every new field is optional and checked field by field: one that is not
well-formed is left out and the rest of the event arrives. DataSquares sends
them from 29–30 November 2026; with an earlier DataSquares the events are as in
0.5.0. Protocol: still version 1.

## 0.5.0

### Added

- A standalone AI data analyst: the chat on its own, answering only from the
  data models the embed app names, never from its dashboards and reports.
  `standalone` on `<DataSquaresChat>` (and `buildChatUrl()`), or the
  `standalone` attribute and property on `<datasquares-chat>`, asks for it
  (`standalone=1` in the chat's address). It only narrows: without it, the
  embed app's own setting decides. An app with no data models says Ask AI
  isn't available (`onError` hears `forbidden`). README: A standalone AI data
  analyst.
- A token for the chat alone: `signEmbedToken` takes `content: { type: 'chat' }`
  (nothing beside its type) with `role: 'viewer_ai'`, and refuses an `id` or
  `items` beside it, or another role, with an `EmbedTokenInputError`. Such a
  session has no dashboard behind it and is always standalone;
  `<DataSquaresEmbed>` has nothing to show with it. `EmbedTokenContent` is the
  content's type.
- What an answer showed, as data: `onAnswer` (and `ds-answer`'s `detail`, and
  the hook's `lastAnswer`) carries `charts` and `tables` when the answer showed
  any (`ChatChart`, `ChatTable`, `ChatVisualSource`), drawn from the server's
  own rows. Only well-formed entries are kept, within `CHAT_VISUAL_LIMITS` (3
  charts and 3 tables; 50 labels a chart; 12 columns and 200 rows a table; what
  is cut short is `truncated`). Protocol: `ds:chat-answer` may carry `charts`
  and `tables`; still version 1. `/testing`: `answer({ charts, tables })`.
- A chart or a table added to a dashboard: in a chat for people of your own
  company, where the embed app allows it, a person can add what an answer drew
  to a dashboard they may edit. `onSaved` (and `ds-saved`) hears it:
  `{ conversationId, answerIndex, title, dashboardId, dashboardName }`
  (`ChatSaved`). Protocol: `ds:chat-saved`. A customer's chat and the
  standalone analyst never offer it.

## 0.4.0

### Renamed

- The package is now `@digisquares/datasquares-react`. Versions up to 0.3.0
  were published as `@digisquares/datasquares-embed-react`, which is
  deprecated. Swap the name in `package.json` and in your imports; nothing
  else changes.

### Added

- `<DataSquaresChat>`: the DataSquares AI chat in a DataSquares frame, over what
  the person's token names (one dashboard or report, or the embed app's menu;
  `scope="view"` keeps a menu token's chat on one item), on the same token route
  as the embed. Three modes on one frame, switchable live: `panel` (default: a
  launcher and a floating panel, a bottom sheet on a phone), `inline`,
  `fullscreen` (Exit and Esc go back), controlled (`mode`, `open`) or not
  (`defaultMode`, `defaultOpen`). Props: `title`, `greeting`, `placeholder`,
  `suggestions`, `conversation`, the look, `position`, `launcherLabel`,
  `panelWidth`, `panelHeight`, `height`, `zIndex`, the fallbacks and the
  timeout. Events: `onReady`, `onAnswer`, `onConversationChange`,
  `onLimitReached`, `onError`, `onStatusChange`, `onModeChange`,
  `onOpenChange`. Handle: `ask`, `newConversation`, `openConversation`,
  `setMode`, `setOpen`, `reload`. `useDataSquaresChat()`, `buildChatUrl()`,
  and `simulateChat()` on `/testing`. README: The AI chat.
- Protocol: `ds:chat-answer`, `ds:conversation-change`, `ds:chat-limit`,
  `ds:mode-request` from the chat; `ds:ask`, `ds:new-conversation`,
  `ds:open-conversation`, `ds:set-mode` to it; `ds:ready`'s `contentType` may
  be `chat` (the dashboard embed ignores it).
- The chat in context: `context` (and `setContext()` on the handle and the
  hook) tells the chat what the person is looking at — the menu item, a card,
  their filters, a note, the chip's name (`ChatContext`, `CHAT_CONTEXT_LIMITS`;
  what is past the bounds is left out, with a warning in development).
  `onFeedback` hears each rating (`up`/`down`, the reason, the person's note,
  which only you get) and `onFollowUp` each follow-up or suggestion picked;
  `onAnswer` adds `followUps` and `answerIndex`. Protocol: `ds:set-context` to
  the chat; `ds:chat-feedback`, `ds:chat-follow-up` from it. `/testing`:
  `feedback()`, `followUp()`, `context`. README: What the person is looking
  at; Follow-ups and ratings.
- `<datasquares-chat>` and `<datasquares-embed>`: the chat and the embed as
  framework-free custom elements, for pages without React —
  `@digisquares/datasquares-react/element`, or one script tag from a CDN. The
  person's token from `token-url` (or a `getToken` property); attributes for
  every option, the same commands as methods, `ds-…` DOM events, `follows` (the
  chat takes a `<datasquares-embed>`'s item and filters as its context), and
  `::part()` styling. React becomes an optional peer dependency. README: Without
  React.
- Menus: a token whose content is `{ type: 'menu' }` (or `{ type: 'menu',
  items }`, 1 to 100 content ids, for some of them) opens the embed app's menu.
  The embed draws it in the app's layout or the `menu` prop's (`sidebar`,
  `tabs`, `dropdown`, `gallery`), or the host draws its own (`menu="none"`)
  from `onReady`'s `items` / the hook's `items` and `item`. `item` opens one
  first; `open(id)` switches in the same frame and session; `onItemChange`
  hears every switch. `signEmbedToken` checks a menu's items. `/testing`:
  `ready({ items, item })` and `itemChange()`. README: A menu.
- The look: `theme="auto"` (the viewer's system), `tabs`, `background`
  (including `transparent`), `font`, `padding`; each wins over the embed app's
  look (Administration → Settings → Embedding).
- `page` prop: the dashboard page to open on (`?page=` on both embed URLs).
- `loadTimeoutMs` (default 15 s, counted from the frame's load): an embed that
  never speaks — wrong `baseUrl`, a host Content-Security-Policy that blocks the
  frame, a site not on the allowed domains, a `no-referrer` policy — is now an
  `onError` with kind `timeout` and a `cause` naming those reasons, where the
  host used to hear nothing. README: Troubleshooting.
- `onStatusChange` and a status (`loading` · `ready` · `error`).
- `loadingFallback` and `errorFallback` (a node, or `(error, retry) => node`),
  laid over the frame; never over the embed's own password prompt. With
  neither, the bare iframe renders as before.
- `reload()` (a new frame, a new token) and `requestFullscreen()` on the handle.
- `useDataSquaresEmbed()`: `status`, `error`, `contentType`, `pages`,
  `pageId`, `filters` and the commands, with `bind` to spread on the component.
- `createEmbedTokenHandler` (Fetch: Next.js route handlers, Remix, Hono, Bun,
  Deno, Workers) and `createEmbedTokenMiddleware` (Node, Express) on `/server`:
  a token route from a `claims(request)` function — 200 with `no-store`, 401
  when no one is signed in, 500 without the reason when signing fails.
- `@digisquares/datasquares-react/testing`: `simulateEmbed()`, a
  stand-in embed for the host's own tests.
- Development warnings: `getToken` with `token`/`contentId`, `baseUrl` over
  plain http to another machine, a failure with no `onError`.

### Changed

- `onError`'s `kind` is `EmbedHostErrorKind` (the embed's kinds and `timeout`).
- `onReady` hears `item` and `items` besides `contentType` and `pages`, and
  `contentType` may be `menu` (the embed's gallery, no item open yet).
- A `getToken` failure during a renewal is heard by `onError` but leaves a
  showing embed `ready`.
- `logoUrl` is no longer called white-label: the Powered by DataSquares credit
  always shows.

## 0.3.0

### Fixed

- Commands sent before the embed listens (`setParams`, `setPage`, `refresh`,
  `getState` called from an effect on mount, or right after `src` changed)
  were posted to a frame that was still loading and dropped by the browser.
  They now wait until the page in the frame first speaks, and go out then; only
  the last `setParams`, `setPage` and `refresh` wait.
- `<DataSquaresEmbed>` failed in Next.js server components: the component now
  ships `'use client'`. The URL builders moved to their own module so server
  code can still call them.
- `signEmbedToken` signed input DataSquares refuses (a key or content id that is
  not a UUID, an empty or over-long `sub`, a bad attribute name, an empty list,
  `NaN`), which surfaced only as an embed that could not start. It now throws
  `EmbedTokenInputError` on your server, naming the `field`.
- A `getToken` failure was reported as a bare `invalid`, the same as the embed's
  own. `onError` now carries `cause`. A `getToken` that throws synchronously is
  caught, and an empty or over-long (> 8192) token is refused before posting.
- A token resolved after unmount was still posted to the old frame, and its
  failure reported to an unmounted host.
- The message guard ignored `version`, and did not check the pages in
  `ds:ready`, the filters in `ds:filter-change` or the state in `ds:state`.
- An inline `params` object no longer rebuilds the frame URL each render.
- Published sourcemaps pointed at `src/`, which was not in the package; `src/`
  now ships.

### Added

- `loading` prop (`eager` | `lazy`).
- `embedOrigin(baseUrl)`, and a clear error for a `baseUrl` that is not an
  absolute http(s) URL.
- Exported every protocol message type, `MAX_EMBED_TOKEN_CHARS`, `EmbedError`,
  `EmbedUrlOptions`, and (from `/server`) `EmbedTokenInputError`.
- A `default` export condition (so `require()` works on Node 22+), and
  `./package.json` in `exports`.
- `typecheck` and `prepublishOnly` scripts; `engines.node >= 20`.

## 0.2.1

- An embedded presentation is ready as a presentation (`contentType:
  'presentation'`).

## 0.2.0

- Two keys: `getToken` on the component and `signEmbedToken` on the server.
  `createEmbedToken` was removed.

## 0.1.0

- `<DataSquaresEmbed>`, typed events, host-side controls.

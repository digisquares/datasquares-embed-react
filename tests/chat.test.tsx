/**
 * @vitest-environment jsdom
 *
 * <DataSquaresChat>: the AI chat in a DataSquares frame — its URL, the three modes on one frame (a conversation carries
 * across a switch), the panel's launcher and the chat's own Minimize / Full screen / Exit, Esc, the person's token on
 * request, the events, the commands waiting until the chat listens, the hook, the guard over the chat's messages, and
 * the /testing stand-in. Phase 2: what the person is looking at (`context`, setContext), ratings and follow-ups heard.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRef } from 'react'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import { DataSquaresChat, type DataSquaresChatHandle } from '../src/DataSquaresChat.js'
import { useDataSquaresChat, type UseDataSquaresChat } from '../src/use-chat.js'
import { buildChatUrl } from '../src/urls.js'
import { isEmbedOutMessage, type ChatChart, type ChatTable, type EmbedMenuItem } from '../src/protocol.js'
import { simulateChat } from '../src/testing.js'

const BASE = 'https://app.datasquares.ai'
const getToken = () => Promise.resolve('signed.person.token')
const ITEMS: EmbedMenuItem[] = [{ id: 'a0000000-0000-4000-8000-000000000001', type: 'dashboard', name: 'Overview', section: null }]
const frame = () => document.querySelector('iframe')!
const launcher = () => screen.queryByRole('button', { name: 'Ask AI' })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.style.overflow = ''
})

describe('the chat URL', () => {
  it('carries the look, what it asks about and its words, and never a token', () => {
    const url = new URL(
      buildChatUrl({
        baseUrl: `${BASE}/some/path`,
        theme: 'auto',
        primaryColor: '0a7cff',
        font: 'inter',
        scope: 'view',
        item: ITEMS[0]!.id,
        title: 'Acme assistant',
        greeting: 'Hello',
        placeholder: 'Type here',
        suggestions: ['One', ' ', 'Two', 'Three', 'Four', 'Five'],
        conversation: 'c-1',
      }),
    )
    expect(url.origin + url.pathname).toBe(`${BASE}/embed/chat`)
    expect(url.searchParams.getAll('suggestion')).toEqual(['One', 'Two', 'Three'])
    expect(Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'suggestion'))).toEqual({
      theme: 'auto',
      primaryColor: '0a7cff',
      font: 'inter',
      scope: 'view',
      item: ITEMS[0]!.id,
      title: 'Acme assistant',
      greeting: 'Hello',
      placeholder: 'Type here',
      conversation: 'c-1',
    })
    expect(url.search).not.toMatch(/token/)
  })

  it('0.5: standalone=1 only when standalone is true', () => {
    expect(new URL(buildChatUrl({ baseUrl: BASE, standalone: true })).searchParams.get('standalone')).toBe('1')
    expect(new URL(buildChatUrl({ baseUrl: BASE, standalone: false })).searchParams.has('standalone')).toBe(false)
    expect(new URL(buildChatUrl({ baseUrl: BASE })).searchParams.has('standalone')).toBe(false)
  })
})

describe('0.5: a standalone AI data analyst', () => {
  const CHART = { title: 'Revenue by region', kind: 'bar' as const, labels: ['North', 'South'], series: [{ name: 'Revenue', values: [120, null] }], source: 'query' as const, item: null }
  const TABLE = { title: 'Top customers', columns: ['Customer', 'Orders', 'Active'], rows: [['Acme', 12, true], ['Globex', 7, null]], source: 'card' as const, item: { id: 'd1', name: 'Sales' } }

  it('standalone puts standalone=1 in the frame\'s address; turning it on loads the frame again', () => {
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    expect(new URL(frame().src).searchParams.has('standalone')).toBe(false)
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" standalone />)
    expect(new URL(frame().src).searchParams.get('standalone')).toBe('1')
    const chat = simulateChat(frame())
    chat.ready()
    expect(chat.commands).toContainEqual({ type: 'ds:set-mode', version: 1, mode: 'inline' })
  })

  it('onAnswer hears the charts and tables an answer showed, and the hook keeps them', () => {
    const onAnswer = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onAnswer={onAnswer} />)
    const chat = simulateChat(frame())
    chat.answer({ question: 'Revenue by region?', answer: 'North leads.', conversationId: 'c-1', charts: [CHART], tables: [TABLE] })
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ charts: [CHART], tables: [TABLE] }))
    chat.answer({ question: 'Thanks', answer: 'You are welcome.', conversationId: 'c-1' })
    const plain = onAnswer.mock.calls[1]![0]
    expect('charts' in plain || 'tables' in plain).toBe(false)
  })

  it('keeps only well-formed charts and tables, within their bounds, and drops a field with none left', () => {
    const onAnswer = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onAnswer={onAnswer} />)
    const chat = simulateChat(frame())
    const base = { type: 'ds:chat-answer', version: 1, conversationId: null, question: 'q', answer: 'a', blocked: false }
    chat.send({
      ...base,
      charts: [
        { ...CHART, kind: 'radar' },
        { ...CHART, labels: [1, 2] },
        { ...CHART, series: [{ name: 'x', values: ['12'] }] },
        CHART,
        { ...CHART, title: 'Long', labels: Array.from({ length: 60 }, (_, i) => `d${i}`), series: [{ name: 's', values: Array.from({ length: 60 }, (_, i) => i) }] },
        CHART,
        CHART,
      ],
      tables: 'not a list',
    })
    const got = onAnswer.mock.calls[0]![0]
    expect(got.charts).toHaveLength(3)
    expect(got.charts[0]).toEqual(CHART)
    expect(got.charts[1].labels).toHaveLength(50)
    expect(got.charts[1].series[0].values).toHaveLength(50)
    expect(got.charts[1].truncated).toBe(true)
    expect('tables' in got).toBe(false)

    chat.send({
      ...base,
      charts: [{ title: 'Only bad', kind: 'pie', labels: [], series: [] }],
      tables: [
        { ...TABLE, columns: Array.from({ length: 14 }, (_, i) => `c${i}`), rows: [...Array.from({ length: 210 }, (_, i) => [i]), ['ok'], [{ bad: true }]] },
        { title: 'No columns', columns: [], rows: [] },
      ],
    })
    const next = onAnswer.mock.calls[1]![0]
    expect('charts' in next).toBe(false)
    expect(next.tables).toHaveLength(1)
    expect(next.tables[0].columns).toHaveLength(12)
    expect(next.tables[0].rows).toHaveLength(200)
    expect(next.tables[0].truncated).toBe(true)
  })
})

describe('0.5.1: what is left, credits running low, the formats, an error\'s code', () => {
  const LIMIT = { type: 'ds:chat-limit', version: 1, code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.' }
  const ANSWER = { type: 'ds:chat-answer', version: 1, conversationId: 'c-1', question: 'q', answer: 'a', blocked: false }
  const LOW = { left: 480, message: "Your organization's AI credits are running low." }
  const RESETS = '2026-11-30T18:30:00.000Z'

  function mount(props: Partial<Parameters<typeof DataSquaresChat>[0]> = {}) {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" {...props} />)
    return simulateChat(frame())
  }

  it('onLimitReached hears left and resetsAt; a frame without them is heard as before', () => {
    const onLimitReached = vi.fn()
    const chat = mount({ onLimitReached })
    chat.limit({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.', left: 0, resetsAt: RESETS })
    expect(onLimitReached).toHaveBeenLastCalledWith({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.', left: 0, resetsAt: RESETS })
    chat.limit({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Used up.', left: 0 })
    expect(onLimitReached).toHaveBeenLastCalledWith({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Used up.', left: 0 })
    chat.send(LIMIT)
    const plain = onLimitReached.mock.lastCall![0]
    expect(plain).toEqual({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.' })
    expect('left' in plain || 'resetsAt' in plain).toBe(false)
  })

  it('a malformed left or resetsAt is dropped, field by field, and the limit still arrives', () => {
    const onLimitReached = vi.fn()
    const chat = mount({ onLimitReached })
    const bad: Array<[unknown, unknown]> = [
      [-1, 'tomorrow'],
      [1.5, '2026-13-45T00:00:00Z'],
      ['3', 42],
      [Number.POSITIVE_INFINITY, '2026-12-01'],
      [Number.NaN, '2026-12-01T00:00:00'],
      [null, `${RESETS}${' '.repeat(50)}`],
    ]
    for (const [left, resetsAt] of bad) chat.send({ ...LIMIT, left, resetsAt })
    expect(onLimitReached).toHaveBeenCalledTimes(bad.length)
    for (const [got] of onLimitReached.mock.calls) expect(got).toEqual({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.' })
    chat.send({ ...LIMIT, left: 'none', resetsAt: '2026-12-01T00:00:00+05:30' })
    expect(onLimitReached).toHaveBeenLastCalledWith({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.', resetsAt: '2026-12-01T00:00:00+05:30' })
    chat.send({ ...LIMIT, left: 7, resetsAt: {} })
    expect(onLimitReached).toHaveBeenLastCalledWith({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'tenant', message: 'Paused until 1 December.', left: 7 })
  })

  it('onAnswer hears creditsLow; a malformed one is dropped and the answer still arrives, charts and all', () => {
    const onAnswer = vi.fn()
    const chat = mount({ onAnswer })
    chat.answer({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1', creditsLow: LOW })
    expect(onAnswer).toHaveBeenLastCalledWith({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1', blocked: false, followUps: [], answerIndex: null, creditsLow: LOW })
    const chart = { title: 'Revenue', kind: 'bar', labels: ['North'], series: [{ name: 'Revenue', values: [120] }] }
    const bad = [
      { left: -1, message: LOW.message },
      { left: 2.5, message: LOW.message },
      { left: '480', message: LOW.message },
      { left: 480, message: '' },
      { left: 480, message: '   ' },
      { left: 480, message: 'x'.repeat(201) },
      { left: 480 },
      'low',
      [480, LOW.message],
      null,
    ]
    for (const creditsLow of bad) chat.send({ ...ANSWER, charts: [chart], creditsLow })
    const heard = onAnswer.mock.calls.slice(1).map((c) => c[0])
    expect(heard).toHaveLength(bad.length)
    for (const got of heard) {
      expect(got).toEqual({ question: 'q', answer: 'a', conversationId: 'c-1', blocked: false, followUps: [], answerIndex: null, charts: [chart] })
      expect('creditsLow' in got).toBe(false)
    }
  })

  it('keeps an answer\'s chart and table formats, each well-formed one, aligned with what is kept', () => {
    const onAnswer = vi.fn()
    const chat = mount({ onAnswer })
    const chart: ChatChart = {
      title: 'Revenue by month',
      kind: 'line',
      labels: ['2026-09-01', '2026-10-01'],
      labelFormat: { kind: 'date', grain: 'month' },
      series: [
        { name: 'Revenue', values: [1200.5, 1300], format: { kind: 'currency', currency: 'INR', decimals: 2 } },
        { name: 'Margin', values: [0.31, 0.29], format: { kind: 'percent', decimals: 1 } },
        { name: 'Orders', values: [12, 14], format: { kind: 'number', decimals: 0 } },
      ],
    }
    const table: ChatTable = {
      title: 'Top customers',
      columns: ['Customer', 'Revenue', 'Since'],
      rows: [['Acme', 1200, '2024-01-01']],
      formats: [null, { kind: 'currency', currency: 'EUR' }, { kind: 'date', grain: 'day' }],
    }
    chat.answer({ question: 'q', answer: 'a', charts: [chart], tables: [table] })
    const got = onAnswer.mock.lastCall![0]
    expect(got.charts).toEqual([chart])
    expect(got.tables).toEqual([table])
  })

  it('keeps a split chart\'s column names and a time axis that kept its latest points; drops a malformed one', () => {
    const onAnswer = vi.fn()
    const chat = mount({ onAnswer })
    const chart: ChatChart = {
      title: 'Revenue by month and category',
      kind: 'line',
      labels: ['2026-09-01', '2026-10-01'],
      labelFormat: { kind: 'date', grain: 'month' },
      labelName: 'Order date (month)',
      seriesName: 'Category',
      valueName: 'Revenue',
      series: [
        { name: 'Electronics', values: [1200, 1300], format: { kind: 'currency', currency: 'INR' } },
        { name: 'All others (5)', values: [400, 380], format: { kind: 'currency', currency: 'INR' } },
      ],
      truncated: true,
      kept: 'latest',
    }
    chat.answer({ question: 'q', answer: 'a', charts: [chart] })
    expect(onAnswer.mock.lastCall![0].charts).toEqual([chart])
    chat.send({ ...ANSWER, charts: [{ ...chart, labelName: 42, seriesName: '', valueName: 'x'.repeat(256), kept: 'first' }] })
    const got = onAnswer.mock.lastCall![0].charts[0]
    expect(got).not.toHaveProperty('labelName')
    expect(got).not.toHaveProperty('seriesName')
    expect(got).not.toHaveProperty('valueName')
    expect(got).not.toHaveProperty('kept')
    expect(got.series).toEqual(chart.series)
  })

  it('drops a malformed format field by field, and the chart or table still arrives', () => {
    const onAnswer = vi.fn()
    const chat = mount({ onAnswer })
    const series = (format: unknown) => ({ name: 's', values: [1], format })
    chat.send({
      ...ANSWER,
      charts: [
        {
          title: 'Odd formats',
          kind: 'bar',
          labels: ['a'],
          labelFormat: { kind: 'date', grain: 'fortnight' },
          series: [
            series({ kind: 'number', decimals: 99 }),
            series({ kind: 'percent', decimals: -1 }),
            series({ kind: 'currency', decimals: 2 }),
            series({ kind: 'currency', currency: 'rupees' }),
            series({ kind: 'currency', currency: 'usd', decimals: 1.5, symbol: '<b>$</b>' }),
            series({ kind: 'colour' }),
            series('currency'),
          ],
        },
        { title: 'Bad label format', kind: 'pie', labels: ['a'], labelFormat: 'month', series: [{ name: 's', values: [1] }] },
      ],
      tables: [
        // Shorter than its columns, an unknown and a broken entry: one a column, null where none is well-formed.
        { title: 'Short', columns: ['A', 'B', 'C'], rows: [], formats: [{ kind: 'number' }, { kind: 'nope' }] },
        // Longer than the 12 columns kept: cut with them.
        { title: 'Wide', columns: Array.from({ length: 14 }, (_, i) => `c${i}`), rows: [], formats: Array.from({ length: 14 }, () => ({ kind: 'number', decimals: 2 })) },
        { title: 'None good', columns: ['A'], rows: [], formats: [{ kind: 'x' }] },
      ],
    })
    const got = onAnswer.mock.lastCall![0]
    expect(got.charts[0]).toEqual({
      title: 'Odd formats',
      kind: 'bar',
      labels: ['a'],
      labelFormat: { kind: 'date' },
      series: [
        series({ kind: 'number' }),
        series({ kind: 'percent' }),
        { name: 's', values: [1] },
        { name: 's', values: [1] },
        series({ kind: 'currency', currency: 'USD' }),
        { name: 's', values: [1] },
        { name: 's', values: [1] },
      ],
    })
    expect(got.charts[1]).toEqual({ title: 'Bad label format', kind: 'pie', labels: ['a'], series: [{ name: 's', values: [1] }] })
    expect(got.tables[0].formats).toEqual([{ kind: 'number' }, null, null])
    expect(got.tables[1].formats).toHaveLength(12)
    expect(got.tables[1].truncated).toBe(true)
    expect('formats' in got.tables[2]).toBe(false)
    chat.send({ ...ANSWER, tables: [{ title: 'Not a list', columns: ['A'], rows: [], formats: { 0: { kind: 'number' } } }] })
    expect(onAnswer.mock.lastCall![0].tables).toEqual([{ title: 'Not a list', columns: ['A'], rows: [] }])
  })

  it('the hook keeps them: limit with left and resetsAt, lastAnswer with creditsLow, error with its code', () => {
    const seen: { chat?: UseDataSquaresChat } = {}
    function Probe() {
      const chat = useDataSquaresChat({ defaultMode: 'inline' })
      seen.chat = chat
      return <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} />
    }
    render(<Probe />)
    const chat = simulateChat(frame())
    chat.limit({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'person', message: 'Paused.', left: 0, resetsAt: RESETS })
    expect(seen.chat!.limit).toEqual({ code: 'EMBED_AI_BUDGET_REACHED', scope: 'person', message: 'Paused.', left: 0, resetsAt: RESETS })
    chat.answer({ question: 'q', answer: 'a', creditsLow: LOW })
    expect(seen.chat!.limit).toBeNull()
    expect(seen.chat!.lastAnswer?.creditsLow).toEqual(LOW)
    chat.error('forbidden', { code: 'EMBED_TENANT_MISMATCH' })
    expect(seen.chat!.error).toEqual({ kind: 'forbidden', code: 'EMBED_TENANT_MISMATCH' })
  })

  it('onError hears the code when the chat gives one; a malformed one is dropped; none is as before', () => {
    const onError = vi.fn()
    const chat = mount({ onError })
    chat.error('forbidden', { code: 'EMBED_ATTRIBUTES_REFUSED' })
    expect(onError).toHaveBeenLastCalledWith({ kind: 'forbidden', code: 'EMBED_ATTRIBUTES_REFUSED' })
    for (const code of [42, '', 'x'.repeat(65), '<img src=x>', 'EMBED TENANT', null, { a: 1 }]) {
      chat.send({ type: 'ds:error', version: 1, kind: 'invalid', code })
      const got = onError.mock.lastCall![0]
      expect(got).toEqual({ kind: 'invalid' })
      expect('code' in got).toBe(false)
    }
    chat.error('network')
    expect(onError.mock.lastCall![0]).toEqual({ kind: 'network' })
    expect('code' in onError.mock.lastCall![0]).toBe(false)
  })

  it('the guard passes a message whose new fields are malformed (they are dropped later, not the message)', () => {
    expect(isEmbedOutMessage({ ...LIMIT, left: 'x', resetsAt: 5 })).toBe(true)
    expect(isEmbedOutMessage({ ...ANSWER, creditsLow: 'low' })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:error', version: 1, kind: 'forbidden', code: 7 })).toBe(true)
  })
})

describe('a panel (the default)', () => {
  it('shows a launcher; the frame loads when the panel first opens, then the chat hears its mode', async () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} />)
    expect(launcher()).toBeTruthy()
    expect(document.querySelector('iframe')).toBeNull()
    fireEvent.click(launcher()!)
    expect(launcher()).toBeNull()
    const chat = simulateChat(frame())
    expect(chat.commands).toEqual([])
    await expect(chat.requestToken()).resolves.toBe('signed.person.token')
    expect(chat.commands).toContainEqual({ type: 'ds:set-mode', version: 1, mode: 'panel', closable: true })
    expect(frame().closest('[data-ds-chat-mode]')!.getAttribute('data-ds-chat-mode')).toBe('panel')
    expect(frame().closest('[role="dialog"]')).toBeTruthy()
  })

  it('the chat\'s Minimize folds it to the launcher, keeping the frame (and its conversation)', () => {
    const onOpenChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultOpen onOpenChange={onOpenChange} />)
    const before = frame()
    const chat = simulateChat(before)
    chat.ready()
    chat.requestMode('minimized')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(launcher()).toBeTruthy()
    expect((before.closest('[data-ds-chat-mode]') as HTMLElement).style.display).toBe('none')
    fireEvent.click(launcher()!)
    expect(frame()).toBe(before)
  })

  it('ask() opens a folded panel, and the question waits until the chat listens', () => {
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} />)
    act(() => ref.current!.ask('  How did sales do?  '))
    expect(launcher()).toBeNull()
    const chat = simulateChat(frame())
    expect(chat.commands).toEqual([])
    chat.ready()
    expect(chat.commands).toContainEqual({ type: 'ds:ask', version: 1, question: 'How did sales do?' })
  })

  it('sits at the bottom left when asked, in your colour', () => {
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} position="bottom-left" primaryColor="0a7cff" launcherLabel="Help" />)
    const button = screen.getByRole('button', { name: 'Help' })
    expect(button.style.left).toBe('20px')
    expect(button.style.background).toBe('rgb(10, 124, 255)')
  })
})

describe('the three modes on one frame', () => {
  it('full screen from a panel and back: the same frame, Esc, and the page behind does not scroll meanwhile', () => {
    const onModeChange = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultOpen onModeChange={onModeChange} />)
    const before = frame()
    const chat = simulateChat(before)
    chat.ready()
    chat.requestMode('fullscreen')
    expect(onModeChange).toHaveBeenLastCalledWith('fullscreen')
    expect(frame()).toBe(before)
    expect(chat.commands).toContainEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'panel', closable: true })
    expect(document.body.style.overflow).toBe('hidden')
    const box = before.closest('[data-ds-chat-mode]') as HTMLElement
    expect(box.style.position).toBe('fixed')
    expect(box.getAttribute('aria-modal')).toBe('true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onModeChange).toHaveBeenLastCalledWith('panel')
    expect(frame()).toBe(before)
    expect(document.body.style.overflow).toBe('')
  })

  it('inline fills its box from the start; full screen goes back to inline', () => {
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" height={480} />)
    const box = frame().closest('[data-ds-chat-mode]') as HTMLElement
    expect(box.style.height).toBe('480px')
    expect(box.getAttribute('role')).toBeNull()
    expect(launcher()).toBeNull()
    const chat = simulateChat(frame())
    chat.ready()
    act(() => ref.current!.setMode('fullscreen'))
    expect(chat.commands).toContainEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'inline', closable: true })
    chat.requestMode('inline')
    expect(frame().closest('[data-ds-chat-mode]')!.getAttribute('data-ds-chat-mode')).toBe('inline')
  })

  it('a host controlling mode itself: full screen entered from inline goes back to inline (review)', () => {
    const onModeChange = vi.fn()
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="inline" onModeChange={onModeChange} />)
    const chat = simulateChat(frame())
    chat.ready()
    rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="fullscreen" onModeChange={onModeChange} />)
    expect(chat.commands).toContainEqual({ type: 'ds:set-mode', version: 1, mode: 'fullscreen', exitTo: 'inline', closable: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onModeChange).toHaveBeenLastCalledWith('inline')
  })

  it('takes its own clicks in every mode, under a host rule that switches off fixed boxes (a toast library\'s)', () => {
    const { rerender } = render(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode="panel" />)
    expect(launcher()!.style.pointerEvents).toBe('auto')
    for (const mode of ['inline', 'fullscreen'] as const) {
      rerender(<DataSquaresChat baseUrl={BASE} getToken={getToken} mode={mode} />)
      const box = frame().closest<HTMLElement>('[data-ds-chat-mode]')!
      expect(box.style.pointerEvents).toBe('auto')
    }
  })
})

describe('what the person is looking at', () => {
  const FILTERS = [{ fieldId: 'orders.region', operator: 'eq', value: 'West' }]

  it('the context prop reaches the chat once it listens, again when its contents change, and after a reload', async () => {
    const ref = createRef<DataSquaresChatHandle>()
    const { rerender } = render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" context={{ itemId: ITEMS[0]!.id, filters: FILTERS }} />)
    const chat = simulateChat(frame())
    expect(chat.commands.filter((c) => c.type === 'ds:set-context')).toEqual([])
    await chat.requestToken()
    expect(chat.context).toEqual({ itemId: ITEMS[0]!.id, filters: FILTERS })
    const before = chat.commands.filter((c) => c.type === 'ds:set-context').length
    // The same contents in a new object: nothing new is sent.
    rerender(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" context={{ itemId: ITEMS[0]!.id, filters: [...FILTERS] }} />)
    expect(chat.commands.filter((c) => c.type === 'ds:set-context')).toHaveLength(before)
    rerender(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" context={{ note: 'Invoices page', label: 'Invoices' }} />)
    expect(chat.context).toEqual({ note: 'Invoices page', label: 'Invoices' })
    act(() => ref.current!.reload())
    const again = simulateChat(frame())
    await again.requestToken()
    expect(again.context).toEqual({ note: 'Invoices page', label: 'Invoices' })
  })

  it('setContext() tells it imperatively; what is past the chat\'s bounds is left out; null clears it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ref = createRef<DataSquaresChatHandle>()
    render(<DataSquaresChat ref={ref} baseUrl={BASE} getToken={getToken} defaultMode="inline" />)
    const chat = simulateChat(frame())
    await chat.requestToken()
    act(() => ref.current!.setContext({ itemId: 'x'.repeat(65), cardId: 'c1', note: 'n', filters: [...FILTERS, { fieldId: '', operator: 'eq' }] }))
    expect(chat.context).toEqual({ cardId: 'c1', note: 'n', filters: FILTERS })
    expect(warn).toHaveBeenCalled()
    act(() => ref.current!.setContext(null))
    expect(chat.context).toBeNull()
  })
})

describe('the chat\'s events', () => {
  it('0.5: hears a chart or a table added to a dashboard', () => {
    const onSaved = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onSaved={onSaved} />)
    const chat = simulateChat(frame())
    chat.saved({ conversationId: 'c-1', answerIndex: 2, title: 'Revenue by region', dashboardId: 'd-1', dashboardName: 'Sales overview' })
    expect(onSaved).toHaveBeenCalledWith({ conversationId: 'c-1', answerIndex: 2, title: 'Revenue by region', dashboardId: 'd-1', dashboardName: 'Sales overview' })
  })

  it('phase 2: a rating, a follow-up or suggestion picked, and the follow-ups an answer offers', () => {
    const onFeedback = vi.fn()
    const onFollowUp = vi.fn()
    const onAnswer = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onFeedback={onFeedback} onFollowUp={onFollowUp} onAnswer={onAnswer} />)
    const chat = simulateChat(frame())
    chat.answer({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1', followUps: ['Show it as a chart.'], answerIndex: 2 })
    expect(onAnswer).toHaveBeenCalledWith({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1', blocked: false, followUps: ['Show it as a chart.'], answerIndex: 2 })
    chat.feedback({ conversationId: 'c-1', answerIndex: 2, rating: 'down', reason: 'wrong_number', note: 'South leads' })
    expect(onFeedback).toHaveBeenCalledWith({ conversationId: 'c-1', answerIndex: 2, rating: 'down', reason: 'wrong_number', note: 'South leads' })
    chat.followUp({ question: 'Show it as a chart.', conversationId: 'c-1' })
    chat.followUp({ question: 'What stands out?', source: 'suggestion' })
    expect(onFollowUp.mock.calls.map((c) => c[0])).toEqual([
      { conversationId: 'c-1', question: 'Show it as a chart.', source: 'follow-up' },
      { conversationId: null, question: 'What stands out?', source: 'suggestion' },
    ])
  })

  it('ready with the menu it asks about, each answer, the conversation, and a limit', () => {
    const onReady = vi.fn()
    const onAnswer = vi.fn()
    const onConversationChange = vi.fn()
    const onLimitReached = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onReady={onReady} onAnswer={onAnswer} onConversationChange={onConversationChange} onLimitReached={onLimitReached} />)
    const chat = simulateChat(frame())
    chat.ready({ items: ITEMS })
    expect(onReady).toHaveBeenCalledWith({ items: ITEMS })
    chat.conversationChange('c-1')
    expect(onConversationChange).toHaveBeenCalledWith('c-1')
    chat.answer({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1' })
    expect(onAnswer).toHaveBeenCalledWith({ question: 'Who leads?', answer: 'North.', conversationId: 'c-1', blocked: false, followUps: [], answerIndex: null })
    chat.limit({ code: 'EMBED_AI_RATE_LIMITED', scope: 'tenant', message: 'Later.' })
    expect(onLimitReached).toHaveBeenCalledWith({ code: 'EMBED_AI_RATE_LIMITED', scope: 'tenant', message: 'Later.' })
  })

  it('a chat that cannot start is an error, with your fallback over the frame', () => {
    const onError = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" onError={onError} errorFallback={(e) => <p>Chat failed: {e.kind}</p>} />)
    simulateChat(frame()).error('forbidden')
    expect(onError).toHaveBeenCalledWith({ kind: 'forbidden' })
    expect(screen.getByText('Chat failed: forbidden')).toBeTruthy()
  })

  it('a chat that never speaks is a timeout', () => {
    vi.useFakeTimers()
    const onError = vi.fn()
    render(<DataSquaresChat baseUrl={BASE} getToken={getToken} defaultMode="inline" loadTimeoutMs={1000} onError={onError} />)
    fireEvent.load(frame())
    act(() => vi.advanceTimersByTime(1001))
    expect(onError.mock.calls[0]![0]).toMatchObject({ kind: 'timeout' })
  })
})

function Host() {
  const chat = useDataSquaresChat({ defaultMode: 'inline' })
  return (
    <>
      <button onClick={() => chat.ask('Asked from my page')}>Ask from the page</button>
      <button onClick={() => chat.setMode('fullscreen')}>Big</button>
      <button onClick={() => chat.setContext({ itemId: 'd1', label: 'Overview' })}>Context</button>
      <p data-testid="state">{[chat.status, chat.mode, chat.conversationId ?? 'none', chat.lastAnswer?.answer ?? '-', String(chat.items.length)].join('|')}</p>
      <DataSquaresChat {...chat.bind} baseUrl={BASE} getToken={getToken} />
    </>
  )
}

describe('useDataSquaresChat()', () => {
  it('drives the chat from your page and reads its state', () => {
    render(<Host />)
    const chat = simulateChat(frame())
    expect(screen.getByTestId('state').textContent).toBe('loading|inline|none|-|0')
    chat.ready({ items: ITEMS })
    fireEvent.click(screen.getByText('Ask from the page'))
    expect(chat.commands).toContainEqual({ type: 'ds:ask', version: 1, question: 'Asked from my page' })
    chat.conversationChange('c-9')
    chat.answer({ question: 'Asked from my page', answer: 'Here it is.', conversationId: 'c-9' })
    expect(screen.getByTestId('state').textContent).toBe('ready|inline|c-9|Here it is.|1')
    fireEvent.click(screen.getByText('Big'))
    expect(screen.getByTestId('state').textContent).toBe('ready|fullscreen|c-9|Here it is.|1')
    chat.requestMode('inline')
    expect(screen.getByTestId('state').textContent).toBe('ready|inline|c-9|Here it is.|1')
    fireEvent.click(screen.getByText('Context'))
    expect(chat.context).toEqual({ itemId: 'd1', label: 'Overview' })
  })
})

describe('the guard over the chat\'s messages', () => {
  it('passes the chat\'s shapes and refuses others', () => {
    expect(isEmbedOutMessage({ type: 'ds:ready', version: 1, contentType: 'chat', pages: [], item: null, items: ITEMS })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:chat-answer', version: 1, conversationId: null, question: 'q', answer: 'a', blocked: false })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:conversation-change', version: 1, conversationId: 'c' })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:chat-limit', version: 1, code: 'EMBED_AI_BUDGET_REACHED', scope: 'person', message: 'm' })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:mode-request', version: 1, mode: 'minimized' })).toBe(true)
    expect(isEmbedOutMessage({ type: 'ds:chat-answer', version: 1, conversationId: 3, question: 'q', answer: 'a', blocked: false })).toBe(false)
    expect(isEmbedOutMessage({ type: 'ds:chat-answer', version: 1, conversationId: null, question: 'q', answer: 'a' })).toBe(false)
    expect(isEmbedOutMessage({ type: 'ds:chat-limit', version: 1, code: 'X', scope: 'everyone', message: 'm' })).toBe(false)
    expect(isEmbedOutMessage({ type: 'ds:mode-request', version: 1, mode: 'huge' })).toBe(false)
  })

  it('0.5: passes a chart added to a dashboard, and refuses its wrong shapes', () => {
    const saved = { type: 'ds:chat-saved', version: 1, conversationId: 'c', answerIndex: 0, title: 'Revenue by region', dashboardId: 'd-1', dashboardName: 'Sales' }
    expect(isEmbedOutMessage(saved)).toBe(true)
    expect(isEmbedOutMessage({ ...saved, answerIndex: -1 })).toBe(false)
    expect(isEmbedOutMessage({ ...saved, dashboardId: '' })).toBe(false)
    expect(isEmbedOutMessage({ ...saved, dashboardName: 7 })).toBe(false)
    expect(isEmbedOutMessage({ ...saved, title: undefined })).toBe(false)
  })

  it('phase 2: passes ratings, picks and an answer\'s follow-ups, and refuses their wrong shapes', () => {
    const feedback = { type: 'ds:chat-feedback', version: 1, conversationId: 'c', answerIndex: 0, rating: 'up', reason: null, note: null }
    expect(isEmbedOutMessage(feedback)).toBe(true)
    expect(isEmbedOutMessage({ ...feedback, rating: 'meh' })).toBe(false)
    expect(isEmbedOutMessage({ ...feedback, answerIndex: -1 })).toBe(false)
    expect(isEmbedOutMessage({ ...feedback, reason: 'bored' })).toBe(false)
    const pick = { type: 'ds:chat-follow-up', version: 1, conversationId: null, question: 'q', source: 'suggestion' }
    expect(isEmbedOutMessage(pick)).toBe(true)
    expect(isEmbedOutMessage({ ...pick, source: 'typed' })).toBe(false)
    const answer = { type: 'ds:chat-answer', version: 1, conversationId: null, question: 'q', answer: 'a', blocked: false }
    expect(isEmbedOutMessage({ ...answer, followUps: ['x'], answerIndex: 1 })).toBe(true)
    expect(isEmbedOutMessage({ ...answer, followUps: [1] })).toBe(false)
    expect(isEmbedOutMessage({ ...answer, answerIndex: 1.5 })).toBe(false)
  })

  it('the dashboard embed takes no chat ready as its own', async () => {
    const { DataSquaresEmbed } = await import('../src/DataSquaresEmbed.js')
    const onReady = vi.fn()
    render(<DataSquaresEmbed baseUrl={BASE} getToken={getToken} onReady={onReady} />)
    simulateChat(frame()).ready()
    expect(onReady).not.toHaveBeenCalled()
  })
})

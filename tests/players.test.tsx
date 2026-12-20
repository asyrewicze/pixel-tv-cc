import { expect, test } from 'claude-code/testing'

import { frame } from '../hooks/font'
import { fitLabel, floorAlt, floorSvg, modelTag, pickCharacter, playerNote, taskIdsIn } from '../hooks/players'

const PANE = {
  plugin: 'pixel-tv',
  component: 'Pane',
  requestId: 'pixel-tv',
  props: {
    title: 'Usage TV',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 38 },
    view: {},
  },
} as const

const DONE = { answer: 'done', durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer', category: null, explanation: null, text: 'done' }

const engine = (on: any, running: string[] = [], now = () => Date.parse('2029-12-31T20:00:00Z'), listed?: string) => {
  on('command.register', () => ({ value: { command: 'tv' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.every', () => ({ value: {} }))
  on('clock.now', () => ({ value: now() }))
  on('ui.log', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 1000, window: 200000, percent: 1 }, rateLimits: [] } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('agent.list', () => ({
    value: running.map(id => ({ id, description: `agent ${id}`, type: 'Explore', status: 'running', kind: 'local_agent', ...(listed ? { model: listed } : {}) })),
  }))
  on('agent.spawn', () => ({ model: 'haiku', agentId: 'a1' }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('tool.call', (_: unknown, e: any) => ({
    result: e.tool === 'Bash' && e.run_in_background ? { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'shell-7' } : {},
  }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.text }))
  on('session.append', (_: unknown, e: any, next: any) => next(e))
}

const notice = (id: string, agentId?: string) => ({
  message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n</task-notification>` }] },
  door: 'delivery',
  origin: { kind: 'task-notification' },
  uuid: `row-${id}`,
  ...(agentId ? { agentId } : {}),
})

const tvAlt = async ($: any) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const alt = String((await ui.find({ type: 'Svg' }))?.props?.alt)
  await ui.unmount()
  return alt
}

test('a subagent sits down when it starts and gets up when its turn ends', async ($, on) => {
  engine(on, ['a1'])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await tvAlt($)).toContain('Nobody is playing.')

  await $.agent.spawn({ prompt: 'look around', description: 'Find theme files', subagentType: 'Explore' } as any)
  expect(await tvAlt($)).toContain('Playing: P2 Find theme files (HAIKU).') // the model agent.spawn answered

  await $.turn.complete({ ...DONE, agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test('a background shell sits down and its task notification gets it up', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'Start the dev server', run_in_background: true })
  await $.tool.call({ tool: 'Bash', command: 'ls' }) // a foreground one doesn't sit
  expect(await tvAlt($)).toContain('Playing: P2 Start the dev server (SHELL).')

  await $.prompt.submit({
    text: '<task-notification><task-id>shell-7</task-id><status>completed</status></task-notification>',
    origin: { kind: 'task-notification' },
  } as any)
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test('the terminal TV lists the players', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'npm test -- --watch', run_in_background: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /PLAYERS/ }))?.text).toContain('P2 npm test -- (SHELL)')
  await ui.unmount()
})

test('labels fit the pixel font and their seat', () => {
  expect(fitLabel('Find theme files', 30)).toBe('FIND THEME FILES')
  expect(fitLabel('Investigate the flaky auth tests', 12)).toBe('INVESTIGAT..')
  expect(fitLabel('émoji ✨ name', 20)).toBe('MOJI NAME')
})

test('each newcomer gets a character nobody at the table has', () => {
  const p = (character: string) => ({ id: character, label: '', kind: 'agent' as const, character, since: 0 })
  expect(pickCharacter([])).toBe('penguin')
  expect(pickCharacter([p('penguin')])).toBe('knight')
  expect(pickCharacter([p('knight')])).toBe('penguin')
})

test('task notifications name their task ids', () => {
  expect(taskIdsIn('<task-notification>\n<task-id>b123</task-id>\n<status>killed</status>')).toEqual(['b123'])
  expect(taskIdsIn('nothing here')).toEqual([])
})

test('past three players the floor shows how many wait', () => {
  const four = ['penguin', 'knight', 'plumber', 'dragon'].map((c, i) => ({ id: `${i}`, label: `job ${i}`, kind: 'agent' as const, character: c, since: 0 }))
  const { svg, css } = floorSvg(four)
  expect(css).toContain('.mash{')
  // the dragon (4th) is waiting, so its colors aren't needed
  expect(css).not.toContain('.dg{')
  expect(svg.length).toBeGreaterThan(0)
})

test("a subagent's background shell gets up when its notification reaches the subagent", async ($, on) => {
  engine(on, ['a1'])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 55', description: 'Wait 55 seconds', run_in_background: true, agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('P2 Wait 55 seconds')

  await $.session.append(notice('shell-7', 'a1') as any)
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test("a subagent's shell leaves with the subagent when no notification comes", async ($, on) => {
  const running = ['a1']
  let now = Date.parse('2029-12-31T20:00:00Z')
  engine(on, running, () => now)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 55', run_in_background: true, agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('P2 sleep 55')

  // the subagent is gone a minute later; the next tidy takes its shell too
  running.length = 0
  now += 60_000
  await $.turn.complete({ ...DONE, agentId: 'a1' } as any)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true }) // a reload tidies at start
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test('/tv clear empties the floor', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', run_in_background: true })
  const cleared = await $.command.run({ command: 'tv', args: 'clear' } as any)
  expect(cleared.text).toContain('Cleared 1 player')
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test('a shell missing from the in-flight list when a turn stops gets up', async ($, on) => {
  let now = Date.parse('2029-12-31T20:00:00Z')
  engine(on, [], () => now)
  on('classic.Stop', () => ({}))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'sleep 55', description: 'Sleep for 55 seconds', run_in_background: true })
  now += 10_000

  // still in flight, or the engine didn't say: it stays
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: 'shell-7', type: 'shell', status: 'running', description: '' }] })
  await $.classic.Stop({ stop_hook_active: false })
  expect(await tvAlt($)).toContain('P2 Sleep for 55 seconds')

  // gone from the list: it gets up even though its notification never came
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [] })
  expect(await tvAlt($)).toContain('Nobody is playing.')
})

test('the floor is a titled window like the chart and the quest log', () => {
  expect(floorSvg([]).svg).toContain(frame(320, 82, 'RUNNING AGENTS'))
})

test('model ids and aliases read as a short tag', () => {
  expect(modelTag('claude-haiku-5-5')).toBe('HAIKU 5.5')
  expect(modelTag('claude-opus-5-5[1m]')).toBe('OPUS 5.5')
  expect(modelTag('us.anthropic.claude-sonnet-5-5-v1:0')).toBe('SONNET 5.5')
  expect(modelTag('claude-3-5-sonnet-20241022')).toBe('SONNET 3.5')
  expect(modelTag('haiku')).toBe('HAIKU')
  expect(modelTag(undefined)).toBe('')
})

test("an agent's model sits beside its P tag", () => {
  const p = (id: string, character: string, model?: string) => ({ id, label: id, kind: 'agent' as const, character, since: 0, model })
  const withModel = floorSvg([p('a', 'penguin', 'claude-haiku-5-5')]).svg
  const without = floorSvg([p('a', 'penguin')]).svg
  expect(withModel).toContain('fill="#7cb8b8"') // the model's tag
  expect(without).not.toContain('fill="#7cb8b8"')
})

test('a shell is tagged SHELL, so its missing model does not look like a bug', () => {
  const shell = { id: 's', label: 'job', kind: 'shell' as const, character: 'penguin', since: 0 }
  expect(playerNote(shell)).toBe('SHELL')
  expect(playerNote({ kind: 'agent' })).toBe('') // an agent whose model isn't known yet
  expect(playerNote({ kind: 'task' })).toBe('')
  expect(floorSvg([shell]).svg).toContain('fill="#7cb8b8"')
  expect(floorAlt([shell])).toBe('Playing: P2 job (SHELL).')
})

test("an agent seated by its first turn still gets its model when the spawn answers", async ($, on) => {
  engine(on, ['a1'])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // the subagent's first turn can start before agent.spawn resolves: it sits down without a model
  await $.turn.start({ turnId: 't1', agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('Playing: P2 agent a1.')

  await $.agent.spawn({ prompt: 'look around', description: 'Find theme files', subagentType: 'Explore' } as any)
  expect(await tvAlt($)).toContain('Playing: P2 agent a1 (HAIKU).')
})

test('an agent woken for another turn sits back down with its model', async ($, on) => {
  engine(on, ['a1'], undefined, 'claude-haiku-5-5')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'look around', description: 'Find theme files', subagentType: 'Explore' } as any)
  await $.turn.complete({ ...DONE, agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('Nobody is playing.')

  // its resume is answered before its turn starts, so only turn.start seats it
  await $.agent.spawn({ prompt: 'and again', description: 'Find theme files', subagentType: 'Explore', resume: { agentId: 'a1' } } as any)
  await $.turn.start({ turnId: 't2', agentId: 'a1' } as any)
  expect(await tvAlt($)).toContain('Playing: P2 agent a1 (HAIKU 5.5).')
})

test('players are numbered from P2, since P1 is the person', () => {
  const p = (id: string, character: string) => ({ id, label: id, kind: 'agent' as const, character, since: 0 })
  expect(floorAlt([p('a', 'penguin'), p('b', 'knight')])).toBe('Playing: P2 a, P3 b.')
})

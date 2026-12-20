import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit, ThemeSetArgs, ThemeSound } from 'claude-code'

import type { LogEntry, Player, Reading, Sample } from '../types'
import { chartAlt, chartSvg, CHART_H } from './chart'
import { makeColors } from './make-colors.js'
import { drawsThemes, GAP, layoutFor, opensUnasked } from './layout'
import { firstWords, MAX_PLAYERS, modelTag, pickCharacter, playerTag, taskIdsIn } from './players'
import { describe, heard, logAlt, logHeight, logSvg } from './questlog'
import { SCENE } from './scene'
import { tvAlt, tvSvg } from './tv'

const PANE = 'pixel-tv'
const reading = atom({ plugin: 'pixel-tv', key: 'reading' } as const, {}, { shape: 'reading-1' })
const tick = atom({ plugin: 'pixel-tv', key: 'tick' } as const, 0)
const samples = atom({ plugin: 'pixel-tv', key: 'samples' } as const, [], { shape: 'samples-1' })
const log = atom({ plugin: 'pixel-tv', key: 'log' } as const, [], { shape: 'log-1' })
const players = atom({ plugin: 'pixel-tv', key: 'players' } as const, [], { shape: 'players-1' })

// Agents whose turn ended before their spawn hook seated them, so it doesn't.
const finished = new Set<string>()
// The background shells seated now, so the row watcher skips rows when there are none.
const seatedShells = new Set<string>()

// The 5-hour samples outlive the session ($.store), since the window spans sessions.
const STORE_KEY = 'samples-5h-v1'
// 'off' once the person runs /pixel-theme off, kept across sessions; anything else is on.
const THEME_KEY = 'theme-mode-v1'
const MAX_LOG = 80

const addSample = (list: readonly Sample[], r: Reading, now: number): Sample[] => {
  if (!r.five) return [...list]
  const kept = list.filter(s => s.t > now - 5.5 * 3600_000 && (!r.five!.resetsAt || !s.reset || s.reset === r.five!.resetsAt))
  const last = kept.at(-1)
  if (last && last.p === r.five.percent && now - last.t < 10 * 60_000) return kept
  return [...kept, { t: now, p: r.five.percent, reset: r.five.resetsAt }].slice(-400)
}

let seq = 0
const entry = (text: string, kind: LogEntry['kind'], at: number, status?: LogEntry['status']): LogEntry => ({
  id: `${at}-${seq++}`,
  at,
  text,
  kind,
  ...(status ? { status } : {}),
})

const toReading = (rateLimits: readonly SessionRateLimit[], context: SessionContextUsage): Reading => {
  const pick = (kind: string) => {
    const w = rateLimits.find(one => one.kind === kind)
    return w ? { percent: w.percentUsed, resetsAt: w.resetsAt } : undefined
  }
  return {
    five: pick('five_hour'),
    seven: pick('seven_day'),
    ctx: { percent: context.percent, tokens: context.tokens, window: context.window },
  }
}

// ---- the look ----------------------------------------------------------

const { theme, problems } = makeColors({
  label: '8-Bit Console',
  roles: { accent: '#0058f8', danger: '#e40058', success: '#00a844', warning: '#f8b800', pro: '#6844fc' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#dcdcdc',
        'surface-1': '#e6e6e6',
        'surface-2': '#f2f2f2',
        'surface-3': '#f2f2f2',
        'text-primary': '#101010',
        'text-secondary': '#2c2c2c',
        'text-muted': '#484848',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#0c0c1c',
        'surface-1': '#14142a',
        'surface-2': '#1a1a34',
        'surface-3': '#20203a',
        'text-primary': '#fcfcfc',
        'text-secondary': '#c8c8e0',
        'text-muted': '#a4a4c4',
      },
    },
  },
})

const hardShadow = { x: 4, y: 4, blur: 0, color: '#000000' } as const

const LOOK: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: 'pixel-night', glass: { blur: 0, tint: '#000000', opacity: 0.25 } },
  style: {
    Text: { fontFamily: ['mono'], fontSize: 14, lineHeight: 22 },
    Heading: { fontFamily: ['mono'], fontWeight: 'bold', color: '#f8b800', letterSpacing: 1 },
    UserMessage: {
      color: '#fcfcfc',
      backgroundColor: '#00505a',
      borderColor: '#fcfcfc',
      borderWidth: 3,
      radius: 0,
      padding: 14,
      shadow: hardShadow,
    },
    AssistantMessage: {
      color: '#fcfcfc',
      backgroundColor: '#000000',
      borderColor: '#fcfcfc',
      borderWidth: 4,
      radius: 0,
      padding: 18,
      shadow: hardShadow,
    },
    ToolUse: { color: '#fcfcfc', fontFamily: ['mono'], backgroundColor: '#0040b8', borderColor: '#000000', borderWidth: 2, radius: 0, paddingX: 8 },
  },
}

const sq = (notes: string[], step: number, release: number, gain = 0.22) =>
  ({ layers: [{ wave: 'square', notes, step, release, gain, filter: { type: 'lowpass', hz: 3200 } }] }) as const

// Short 8-bit cues for each moment; no background ambience.
const SOUND: ThemeSound = {
  cues: {
    send: sq(['C5', 'E5', 'G5'], 0.05, 0.08),
    tool: { layers: [{ wave: 'triangle', notes: ['A5'], release: 0.05, gain: 0.12 }] },
    ask: sq(['G5', 'C6'], 0.1, 0.15, 0.18),
    error: sq(['E4', 'C4', 'A3'], 0.12, 0.2),
    compact: { layers: [{ wave: 'triangle', notes: ['C6'], glide: -24, release: 0.6, gain: 0.22 }] },
    click: { layers: [{ wave: 'square', notes: ['C5', 'D5', 'E5', 'G5', 'A5', 'C6'], release: 0.1, gain: 0.16 }] },
    done: {
      layers: [
        sq(['G5', 'C6', 'E6', 'G6'], 0.07, 0.3).layers[0],
        { wave: 'triangle', notes: ['C4', 'G4'], step: 0.14, release: 0.3, gain: 0.18 },
      ],
    },
  },
}

// ---- the mod -----------------------------------------------------------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) $.ui.log(`pixel-tv: ${unpainted}`)

    // The look, unless the person turned it off with /pixel-theme off.
    if (!(await isThemeOff($))) await applyLook($)

    // Bring back the 5-hour samples earlier sessions saw.
    const stored = await $.store.get(STORE_KEY)
    if (Array.isArray(stored)) {
      const valid = stored.filter(
        (s): s is Sample => typeof s === 'object' && s !== null && typeof s.t === 'number' && typeof s.p === 'number',
      )
      await update($, samples, list => (list.length > 0 ? list : valid))
    }

    const usage = await $.session.usage()
    await record($, toReading(usage.rateLimits, usage.context))

    if ((await read($, log)).length === 0) {
      const startAt = await $.clock.now()
      await update($, log, list => [...list, entry('* NEW GAME *  PRESS START', 'info', startAt)])
    }

    await $.command.register({ name: 'tv', description: 'Turn on the 8-bit usage TV; /tv clear empties the floor', argumentHint: '[clear]' })
    await $.command.register({ name: 'pixel-theme', description: 'Turn the 8-bit theme on or off: /pixel-theme on | off' })
    // Open the pane unasked only where it's a sidebar: the desktop app docks it
    // beside the chat. A desktop session can start before its surface attaches
    // (surface null), so only a known terminal or the mobile app, which don't
    // dock it, wait for /tv instead.
    if (opensUnasked(e.surface)) void $.ui.open({ id: PANE, title: 'Usage TV' })

    // Recount the "resets in" lines once a minute.
    $.clock.every(60_000, async () => {
      await update($, tick, n => n + 1)
      await tidyPlayers($)
    })
    await tidyPlayers($)

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await record($, toReading(e.rateLimits, e.context))
    return next(e)
  })

  // A session can start before a display attaches, and some builds don't draw a
  // theme set before then, so set it again when a desktop or mobile display joins.
  on('session.attach', async ($, e, next) => {
    if (drawsThemes(e.surface) && !(await isThemeOff($))) await applyLook($)
    return next(e)
  })

  // ---- the players on the floor ----

  // A subagent, teammate or workflow agent sits down when it starts...
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    const id = started.deny === undefined ? (started.agentId ?? e.resume?.agentId) : undefined
    if (id !== undefined && !finished.has(id)) {
      await seat($, { id, kind: 'agent', label: e.name || e.description || e.subagentType, model: started.model })
    }
    return started
  }).catch(($, e, next) => next(e)) // the floor never blocks a spawn

  // ...or when a resting one wakes for another turn.
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) {
      const id = e.agentId
      finished.delete(id)
      try {
        const seated = (await read($, players)).some(p => p.id === id)
        if (!seated) {
          const info = (await $.agent.list()).find(one => one.id === id)
          if (info) await seat($, { id, kind: 'agent', label: info.name || info.description || info.type, model: info.model })
        }
      } catch {
        // decoration
      }
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A background shell sits down once it's running in the background.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    // read loosely: the Bash result's typing depends on which tool types are laid
    const out = ran.deny === undefined ? (ran.result as { backgroundTaskId?: unknown } | undefined) : undefined
    const taskId = typeof out?.backgroundTaskId === 'string' ? out.backgroundTaskId : undefined
    if (taskId) {
      await seat($, { id: taskId, kind: 'shell', label: e.description || firstWords(e.command, 3), ...(e.agentId ? { owner: e.agentId } : {}) })
    }
    return ran
  }).catch(($, e, next) => next(e))

  // A shell's end is told by a notification row naming its <task-id>, in the
  // main conversation or, for a subagent's shell, in that subagent's: watch
  // every row while a shell is seated.
  on('session.append', async ($, e, next) => {
    if (seatedShells.size > 0) {
      const ours = taskIdsIn(rowText(e.message)).filter(id => seatedShells.has(id))
      if (ours.length > 0) await unseat($, ours)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Stopping a task gets it up.
  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const ran = await next(e)
    const id = e.task_id ?? e.shell_id
    if (id && ran.deny === undefined && ran.isError !== true) await unseat($, [id])
    return ran
  }).catch(($, e, next) => next(e))

  // Whenever a turn stops, the engine lists the background work still in flight:
  // a seated shell missing from that list has ended, whatever became of its notice.
  on('classic.Stop', async ($, e, next) => {
    await dropEndedShells($, e.background_tasks)
    return next(e)
  }).catch(($, e, next) => next(e))
  on('classic.SubagentStop', async ($, e, next) => {
    await dropEndedShells($, e.background_tasks)
    return next(e)
  }).catch(($, e, next) => next(e))

  // ---- the quest log ----

  on('prompt.submit', async ($, e, next) => {
    const now = await $.clock.now()
    // The floor: a task's notification says it ended; a scheduled task or /loop
    // firing sits down for the turn it starts.
    if (e.origin?.kind === 'task-notification') await unseat($, taskIdsIn(e.text))
    if (e.origin?.kind === 'scheduled-trigger') await seat($, { id: `task-${now}`, kind: 'task', label: firstWords(e.text) || 'SCHEDULED' })
    const line = e.command ? { text: `P1: /${e.command.name ?? ''}`.trim(), kind: 'player' as const } : heard(e.text, e.origin)
    await push($, entry(line.text, line.kind, now))
    return next(e)
  }).catch(($, e, next) => next(e)) // the log never blocks a prompt

  on('tool.call', async ($, e, next) => {
    let id: string | undefined
    try {
      const now = await $.clock.now()
      const item = entry(`> ${describe(e.tool, e as unknown as Record<string, unknown>)}`, 'tool', now, 'run')
      id = item.id
      await push($, item)
    } catch {
      id = undefined
    }
    const ran = await next(e)
    if (id !== undefined) {
      const status: LogEntry['status'] = ran.deny !== undefined || ran.isError === true ? 'fail' : 'ok'
      try {
        await update($, log, list => list.map(one => (one.id === id ? { ...one, status } : one)))
      } catch {
        // ignore
      }
    }
    return ran
  }).catch(($, e, next) => next(e)) // the log never blocks a tool

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      // a subagent's turn, not the main quest: it gets up from the floor
      finished.add(e.agentId)
      await unseat($, [e.agentId])
      return next(e)
    }
    // the main turn ended: a scheduled task it ran for gets up
    await update($, players, list => list.filter(p => p.kind !== 'task')).catch(() => undefined)
    const now = await $.clock.now()
    const list = await read($, log)
    const lastPlayer = list.map(one => one.kind).lastIndexOf('player')
    const moves = list.slice(lastPlayer + 1).filter(one => one.kind === 'tool').length
    const tally = moves > 0 ? ` ${moves} MOVE${moves === 1 ? '' : 'S'}` : ''
    const line =
      e.isAborted || e.reason === 'aborted' ? '* PAUSED *' :
      e.reason === 'error' ? '* GAME OVER: AN ERROR *' :
      `* QUEST COMPLETE!${tally} *`
    await push($, entry(line, e.reason === 'error' ? 'info' : 'done', now))
    return next(e)
  })

  on('command.run', { command: 'pixel-theme' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === '') {
      return { text: `Pixel theme is ${(await isThemeOff($)) ? 'off' : 'on'}. Use /pixel-theme on or /pixel-theme off.` }
    }
    if (arg !== 'on' && arg !== 'off') return { text: 'Use /pixel-theme on or /pixel-theme off.' }
    await $.store.set(THEME_KEY, arg)
    if (arg === 'off') {
      try {
        await $.theme.clear()
      } catch (error) {
        $.ui.log(`pixel-tv: ${String(error)}`)
      }
      return { text: 'Pixel theme off: the app is back to its default look. The usage pane stays; close it from its tab. /pixel-theme on brings the theme back.' }
    }
    // Always set it, even if it was already on: it doubles as a way to bring the
    // look back if the app dropped it.
    await applyLook($)
    return { text: 'Pixel theme on.' }
  })

  on('command.run', { command: 'tv' }, async ($, e) => {
    if (e.args.trim().toLowerCase() === 'clear') {
      const list = await read($, players)
      await unseat($, list.map(p => p.id))
      return { text: list.length === 0 ? 'Nobody was on the floor.' : `Cleared ${list.length} player${list.length === 1 ? '' : 's'} from the floor.` }
    }
    await $.ui.open({ id: PANE, title: 'Usage TV' })
    return { text: 'Usage TV switched on.' }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source={SCENE} alt="A pixel night sky over a castle, a city and hills" isInteractive />
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const r = await read($, reading)
    const seated = await read($, players)
    await read($, tick)
    const now = await $.clock.now()

    if (e.surface === 'desktop' || e.surface === 'mobile' || e.surface === 'vscode') {
      const { Box, Svg } = $.ui.resolve(e)
      // Three drawings drawn as images (no isInteractive): an image swaps in place,
      // where a framed drawing reloads and blanks for a moment. The TV and chart
      // read the time to the minute, so a log update leaves their sources unchanged
      // and the app doesn't redraw them at all.
      const minute = Math.floor(now / 60_000) * 60_000
      if (e.props.placement === 'widget') {
        return (
          <Box flexDirection="column" alignItems="center">
            <Svg source={tvSvg(r, minute, seated)} alt={tvAlt(r, seated)} width={200} height={195} />
          </Box>
        )
      }
      // Fit the pane's height: the quest log fills what's left, then drops off,
      // then the chart, then the TV shrinks, so there's never a scroll bar.
      const fit = layoutFor(e.props.scroll.bodyRows, CHART_H)
      const s = await read($, samples)
      const entries = await read($, log)
      const chart = fit.showChart ? topGap(chartSvg(s, r.five?.resetsAt, minute), CHART_H, GAP) : undefined
      const quest = fit.logLines > 0 ? topGap(logSvg(entries, fit.logLines, now), logHeight(fit.logLines), GAP) : undefined
      return (
        <Box flexDirection="column" alignItems="center">
          <Svg source={tvSvg(r, minute, seated)} alt={tvAlt(r, seated)} width={fit.tvW} height={fit.tvH} />
          {chart && <Svg source={chart.source} alt={chartAlt(s, r.five?.resetsAt, minute)} width={320} height={chart.height} />}
          {quest && <Svg source={quest.source} alt={logAlt(entries)} width={320} height={quest.height} />}
        </Box>
      )
    }

    // Terminal: a text TV.
    const { Box, Text } = $.ui.resolve(e)
    const bar = (p?: number) => {
      if (p === undefined) return '[----------]  --'
      const n = Math.round(Math.min(100, p) / 10)
      return `[${'█'.repeat(n)}${'·'.repeat(10 - n)}] ${String(Math.round(p)).padStart(3)}%`
    }
    const color = (p?: number) => (p === undefined ? 'gray' : p >= 80 ? 'red' : p >= 50 ? 'yellow' : 'green')
    return (
      <Box flexDirection="column" borderStyle="round" borderColor="yellow" paddingX={1}>
        <Text color="yellow" bold>
          ▶ PLAYER 1 STATUS
        </Text>
        <Text color={color(r.five?.percent)}>5HR  {bar(r.five?.percent)}</Text>
        <Text color={color(r.seven?.percent)}>7DAY {bar(r.seven?.percent)}</Text>
        <Text color={color(r.ctx?.percent)}>CTX  {bar(r.ctx?.percent)}</Text>
        {seated.length > 0 && <Text color="yellow">PLAYERS {seated.map((p, i) => `${playerTag(i)} ${p.label}${p.model ? ` (${modelTag(p.model)})` : ''}`).join(' · ').slice(0, 60)}</Text>}
        {(await read($, log)).slice(-6).map(one => (
          <Text dimColor={one.kind === 'tool'} color={one.status === 'fail' ? 'red' : one.kind === 'done' ? 'yellow' : undefined}>
            {one.text.slice(0, 60)}
            {one.status === 'ok' ? ' ✓' : one.status === 'fail' ? ' ✗' : one.status === 'run' ? ' …' : ''}
          </Text>
        ))}
      </Box>
    )
  })
}

/** Add a line to the quest log; it's decoration, so it never gets in the way. */
async function push($: EngineInterface, item: LogEntry) {
  try {
    await update($, log, list => [...list, item].slice(-MAX_LOG))
  } catch {
    // ignore
  }
}

/** Seat a player on the floor, once; it's decoration, so it never gets in the way. */
async function seat($: EngineInterface, p: Pick<Player, 'id' | 'kind' | 'label' | 'owner' | 'model'>) {
  if (p.kind === 'shell') seatedShells.add(p.id)
  try {
    const now = await $.clock.now()
    await update($, players, list => {
      const at = list.findIndex(one => one.id === p.id)
      if (at >= 0) {
        // A subagent's first turn can seat it before agent.spawn resolves with
        // its model: keep the seat and add the model it was missing.
        const seated = list[at]!
        return p.model && !seated.model ? list.map((one, i) => (i === at ? { ...one, model: p.model } : one)) : list
      }
      return [...list, { ...p, label: p.label.replace(/\s+/g, ' ').trim().slice(0, 80), character: pickCharacter(list), since: now }].slice(-MAX_PLAYERS)
    })
  } catch {
    // ignore
  }
}

/** Get these players up off the floor. */
async function unseat($: EngineInterface, ids: readonly string[]) {
  if (ids.length === 0) return
  for (const id of ids) seatedShells.delete(id)
  try {
    await update($, players, list => list.filter(one => !ids.includes(one.id)))
  } catch {
    // ignore
  }
}

const SHELL_MAX_MS = 6 * 3600_000 // a shell whose end we never heard of leaves after this
const SHELL_SETTLE_MS = 5_000 // a shell this new may not be in the engine's in-flight list yet

/**
 * Drop players whose work is over though no event said so: an agent the
 * session no longer runs, a shell seated longer than SHELL_MAX_MS.
 */
// `inFlight` is undefined when the engine didn't say, and then nothing moves.
async function dropEndedShells($: EngineInterface, inFlight: { id: string }[] | undefined) {
  if (inFlight === undefined || seatedShells.size === 0) return
  try {
    const live = new Set(inFlight.map(t => t.id))
    const now = await $.clock.now()
    const ended = (await read($, players))
      .filter(p => p.kind === 'shell' && now - p.since > SHELL_SETTLE_MS && !live.has(p.id))
      .map(p => p.id)
    if (ended.length > 0) await unseat($, ended)
  } catch {
    // ignore
  }
}

async function tidyPlayers($: EngineInterface) {
  try {
    const list = await read($, players)
    // after a reload the module starts over; the floor's shells are in state
    seatedShells.clear()
    for (const p of list) if (p.kind === 'shell') seatedShells.add(p.id)
    if (list.length === 0) return
    const now = await $.clock.now()
    const running = new Set(
      (await $.agent.list()).filter(a => a.status === 'pending' || a.status === 'running' || a.status === 'waiting').map(a => a.id),
    )
    const settled = (p: Player) => now - p.since > 10_000
    const gone = list
      .filter(
        p =>
          (p.kind === 'agent' && settled(p) && !running.has(p.id)) ||
          // a subagent's shell leaves with the subagent, whose own notification may never reach main
          (p.kind === 'shell' && p.owner !== undefined && settled(p) && !running.has(p.owner)) ||
          (p.kind === 'shell' && now - p.since > SHELL_MAX_MS),
      )
      .map(p => p.id)
    await unseat($, gone)
  } catch {
    // ignore
  }
}

/** The text of a conversation row: its text blocks, and an attachment's data. */
function rowText(message: { content: readonly unknown[]; data?: unknown }) {
  let text = ''
  for (const block of message.content) {
    if (typeof block === 'object' && block !== null && 'text' in block && typeof block.text === 'string') text += block.text
  }
  if (message.data !== undefined) {
    try {
      text += JSON.stringify(message.data).slice(0, 50_000)
    } catch {
      // not serializable: nothing to read
    }
  }
  return text
}

/** Store a reading, add a 5-hour sample, and save the samples for later sessions. */
async function record($: EngineInterface, r: Reading) {
  await update($, reading, () => r)
  if (!r.five) return
  const now = await $.clock.now()
  const next = await update($, samples, list => addSample(list, r, now))
  try {
    await $.store.set(STORE_KEY, next)
  } catch {
    // keeping history is a nicety
  }
}

/** Stacks whole SVG documents into one, top to bottom, `gap` apart. */
function stack(parts: { svg: string; h: number }[], gap: number) {
  let y = 0
  let inner = ''
  for (const part of parts) {
    inner += part.svg.replace('<svg ', `<svg x="0" y="${y}" `)
    y += part.h + gap
  }
  const height = y - gap
  return {
    height,
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 ${height}" width="320" height="${height}">${inner}</svg>`,
  }
}

/** One SVG document with `gap` units of empty space above it, for spacing in a column. */
function topGap(svg: string, h: number, gap: number) {
  return stack([{ svg: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="1"></svg>', h: gap - 1 }, { svg, h }], 1)
}

/**
 * Sets the pixel look. Newer builds take style and sound; fall back step by step on
 * older ones. When nothing attached draws themes (a terminal, say), the reason
 * goes to the log rather than failing silently.
 */
async function applyLook($: EngineInterface) {
  for (const look of [{ ...LOOK, sound: SOUND }, LOOK, { colors: LOOK.colors, backdrop: LOOK.backdrop }]) {
    try {
      const result = await $.theme.set(look)
      // No request id means it will never draw (not just: not yet, until a display attaches).
      if (!result.isDrawn && result.requestId === undefined) $.ui.log(`pixel-tv: the theme isn't drawn here: ${result.reason}`)
      return
    } catch (error) {
      $.ui.log(`pixel-tv: ${String(error)}`)
    }
  }
}

/** Whether the person turned the theme off with /pixel-theme off. */
async function isThemeOff($: EngineInterface) {
  return (await $.store.get(THEME_KEY)) === 'off'
}

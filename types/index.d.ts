export type Meter = { percent: number; resetsAt?: string }
export type Reading = {
  five?: Meter
  seven?: Meter
  ctx?: { percent?: number; tokens?: number; window: number }
}

/** One reading of the 5-hour window: when, how full, and its reset time. */
export type Sample = { t: number; p: number; reset?: string }

export type LogEntry = {
  id: string
  at: number
  text: string
  kind: 'player' | 'tool' | 'done' | 'info'
  status?: 'run' | 'ok' | 'fail'
}

/** A subagent, background shell or scheduled task, seated in front of the TV while it runs. */
export type Player = {
  /** the agent's id, the shell's background task id, or the scheduled turn's own */
  id: string
  label: string
  kind: 'agent' | 'shell' | 'task'
  /** which seated character plays it (characters.ts SEATED) */
  character: string
  since: number
  /** for a shell a subagent started: that agent's id, so the shell leaves with it */
  owner?: string
  /** for an agent: the model it runs on, as `agent.spawn` answered it (an id or an alias) */
  model?: string
}

declare module 'claude-code' {
  interface PluginState {
    'pixel-tv': {
      reading: Shaped<Reading>
      tick: number
      samples: Shaped<Sample[]>
      log: Shaped<LogEntry[]>
      players: Shaped<Player[]>
    }
  }
}

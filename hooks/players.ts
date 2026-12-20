// The players on the floor in front of the TV: one seated character for each
// subagent, background shell or scheduled task at work, its name on a tag.

import type { Player } from '../types'
import { SEATED, seatedArt } from './characters'
import { clean, frame, textEl } from './font'

/** Seats drawn; anyone past them waits, counted as "+N". */
export const SEATS = 3
/** Most players kept at once (the oldest leave first past this). */
export const MAX_PLAYERS = 12

const ORDER = ['penguin', 'knight', 'plumber', 'dragon', 'monster']

/** The tag of the player in seat `i` (from 0): P1 is the person, so the floor starts at P2. */
export const playerTag = (i: number) => `P${i + 2}`

/** The character a newcomer plays: the first nobody at the table has, in a fixed order. */
export const pickCharacter = (list: readonly Player[]) => {
  const taken = new Set(list.map(p => p.character))
  return ORDER.find(id => !taken.has(id)) ?? ORDER[list.length % ORDER.length]!
}

/** A label the pixel font can draw, cut to `max` characters. */
export const fitLabel = (text: string, max: number) => {
  const t = clean(text).replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  return `${t.slice(0, Math.max(1, max - 2)).trimEnd()}..`
}

/** First few words of a text, for a label. */
export const firstWords = (text: string, n = 4) => text.trim().split(/\s+/).slice(0, n).join(' ')

/**
 * A model id or alias as a short tag the pixel font can draw: `claude-haiku-5-5`
 * and `us.anthropic.claude-haiku-5-5-v1:0` read `HAIKU 5.5`, `opus[1m]` reads `OPUS`.
 */
export const modelTag = (model: string | undefined) => {
  if (!model) return ''
  const m = model
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '') // [1m] and the like
    .replace(/^.*[/.]anthropic\./, '') // a cloud provider's prefix
    .replace(/^anthropic\./, '')
    .replace(/^claude-/, '')
    .replace(/[@:].*$/, '')
    .replace(/-v\d+$/, '')
    .replace(/-\d{8}$/, '') // a date stamp
  const named = /^([a-z]+)(?:-(\d+))?(?:-(\d+))?/.exec(m) // haiku-5-5
  const older = /^(\d+)(?:-(\d+))?-([a-z]+)/.exec(m) // 3-5-sonnet
  const [family, major, minor] = named ? [named[1], named[2], named[3]] : older ? [older[3], older[1], older[2]] : [m, undefined, undefined]
  const version = major ? (minor ? `${major}.${minor}` : major) : ''
  return clean(`${family} ${version}`).replace(/\s+/g, ' ').trim()
}

/** What a player is, beside its P tag: SHELL for a background shell, else the model it runs on. */
export const playerNote = (p: Pick<Player, 'kind' | 'model'>) => (p.kind === 'shell' ? 'SHELL' : modelTag(p.model))

/** A player in words, for the alt text and the terminal: `P2 Find theme files (HAIKU 5.5)`. */
export const playerWords = (p: Player, i: number) => {
  const note = playerNote(p)
  return `${playerTag(i)} ${p.label}${note ? ` (${note})` : ''}`
}

/** Every background task id a task notification names (`<task-id>` tags). */
export const taskIdsIn = (text: string) => [...text.matchAll(/<task-id>\s*([^<\s]+)\s*<\/task-id>/g)].map(m => m[1]!)

const FLOOR_TOP = 230
const FLOOR_BOTTOM = 312 // the TV drawing's foot, so the chart's gap below matches the others
const FLOOR_TITLE = 'RUNNING AGENTS'
const SIT = 288 // where a seated character's base rests
const LABEL_Y = 292
const LEFT = 0 // the window's edges: the full width, like the chart and the quest log
const RIGHT = 320
const IN_L = LEFT + 12 // what sits inside its inner border
const IN_R = RIGHT - 12

const pad = (cx: number, y: number, cls: string) => {
  const x = Math.round(cx - 8)
  return (
    `<g${cls ? ` class="${cls}"` : ''}>` +
    `<rect x="${x}" y="${y}" width="16" height="8" fill="#202020"/>` +
    `<rect x="${x + 1}" y="${y + 1}" width="14" height="6" fill="#bcbcbc"/>` +
    `<rect x="${x + 2}" y="${y + 3}" width="4" height="2" fill="#202020"/><rect x="${x + 3}" y="${y + 2}" width="2" height="4" fill="#202020"/>` +
    `<rect x="${x + 10}" y="${y + 3}" width="2" height="2" fill="#a80020"/><rect x="${x + 13}" y="${y + 3}" width="2" height="2" fill="#a80020"/>` +
    `</g>`
  )
}

/** Width of a pixel-font text at size `s`. */
const textW = (t: string, s: number) => Math.max(0, t.length * 4 * s - s)

/**
 * The floor in front of the TV: a titled window with up to three seated players, each
 * mashing a controller (one CSS animation each, on the TV's two-second beat),
 * or three idle controllers when nobody is playing. Returns the SVG and the
 * CSS it needs.
 */
export const floorSvg = (players: readonly Player[]) => {
  // the same dialog window as the burn-rate chart and the quest log
  let svg = `<g transform="translate(${LEFT} ${FLOOR_TOP})">${frame(RIGHT - LEFT, FLOOR_BOTTOM - FLOOR_TOP, FLOOR_TITLE)}</g>`
  let css = ''

  if (players.length === 0) {
    const w = (IN_R - IN_L) / SEATS
    for (let i = 0; i < SEATS; i++) svg += pad(IN_L + w * (i + 0.5), SIT - 6, '')
    const msg = 'WAITING FOR PLAYERS'
    svg += textEl(msg, Math.round(160 - textW(msg, 1.5) / 2), LABEL_Y, '#a4a4c4', 1.5)
    return { svg, css }
  }

  const shown = players.slice(0, SEATS)
  const extra = players.length - shown.length
  const right = extra > 0 ? IN_R - 26 : IN_R
  const seatW = (right - IN_L) / shown.length
  const maxChars = Math.min(24, Math.floor((seatW - 4) / 6))
  const used = new Set<string>()

  shown.forEach((p, i) => {
    const c = SEATED.find(one => one.id === p.character) ?? SEATED[0]!
    const cx = IN_L + seatW * (i + 0.5)
    const w = Math.max(...c.rows.map(r => r.length)) * c.s
    const h = c.rows.length * c.s
    const x = Math.round(cx - w / 2)
    const y = Math.round(SIT - h)
    if (!used.has(c.id)) {
      css += c.css
      used.add(c.id)
    }
    svg += `<g transform="translate(${x} ${y})">${seatedArt(c)}</g>`
    svg += pad(cx, SIT - 10, `mash${i % 2 ? ' mash2' : ''}`)
    // the tag above the head: P2 and on, then an agent's model or SHELL
    const tag = playerTag(i)
    const note = fitLabel(playerNote(p), maxChars - tag.length - 1)
    const head = note ? `${tag} ${note}` : tag
    const hx = Math.round(cx - textW(head, 1.5) / 2)
    svg += textEl(tag, hx, y - 10, '#f8b800', 1.5)
    if (note) svg += textEl(note, hx + (tag.length + 1) * 6, y - 10, '#7cb8b8', 1.5)
    const label = fitLabel(p.label, maxChars) || p.kind.toUpperCase()
    svg += textEl(label, Math.round(cx - textW(label, 1.5) / 2), LABEL_Y, '#fcfcfc', 1.5)
  })

  if (extra > 0) {
    const more = `+${extra}`
    svg += textEl(more, Math.round(IN_R - 13 - textW(more, 2) / 2), 264, '#f8b800', 2)
  }

  css += '.mash{animation:mash 2s steps(1) infinite}.mash2{animation-delay:-1s}@keyframes mash{50%{transform:translateY(-2px)}}'
  return { svg, css }
}

/** Words for the floor, for the TV's alt text. */
export const floorAlt = (players: readonly Player[]) =>
  players.length === 0
    ? 'Nobody is playing.'
    : `Playing: ${players.map(playerWords).join(', ')}.`

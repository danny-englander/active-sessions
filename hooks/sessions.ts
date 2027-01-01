import type { ActiveSessionsGroup, ActiveSessionsRow } from '../types'

export const GROUPS: readonly ActiveSessionsGroup[] = ['Needs input', 'Working', 'Idle']

const ENDED = ['done', 'failed', 'stopped']
const MINUTE = 60_000

/** What `claude agents --json` prints for one session, as far as the pane reads it. */
type Session = {
  sessionId?: unknown
  id?: unknown
  pid?: unknown
  name?: unknown
  cwd?: unknown
  startedAt?: unknown
  status?: unknown
  state?: unknown
}

export const groupOf = ({ status, state }: Session): ActiveSessionsGroup => {
  if (status === 'waiting' || state === 'blocked') return 'Needs input'
  if (status === 'busy' || state === 'working') return 'Working'

  return 'Idle'
}

/** The last two folders of a path, the home folder written as `~`. */
export const shortFolder = (cwd: string, home: string | undefined): string => {
  const parts = cwd.split(/[\\/]/).filter(Boolean)
  const homeParts = (home ?? '').split(/[\\/]/).filter(Boolean)
  const isInHome = homeParts.length > 0 && homeParts.every((part, i) => part === parts[i])
  const shown = isInHome ? ['~', ...parts.slice(homeParts.length)] : parts

  return shown.slice(-2).join('/') || '/'
}

/** How long a session has been open, as drawn and as spoken. */
export const openFor = (ms: number): { open: string; spokenOpen: string } => {
  const minutes = Math.max(0, Math.floor(ms / MINUTE))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes / 60) % 24
  const units: [number, string][] =
    days > 0
      ? [[days, 'day'], [hours, 'hour']]
      : [[hours, 'hour'], [minutes % 60, 'minute']]
  const shown = units.filter(([count]) => count > 0)
  if (shown.length === 0) return { open: 'open <1m', spokenOpen: 'open less than a minute' }

  return {
    open: `open ${shown.map(([count, unit]) => `${count}${unit[0]}`).join(' ')}`,
    spokenOpen: `open ${shown.map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`).join(' ')}`,
  }
}

/**
 * Gives each folder a number no other open folder has. One that had a number keeps it, so
 * colors stay put as sessions come and go; new ones take the lowest free, in the order given.
 */
export const giveHues = (folders: readonly string[], held: ReadonlyMap<string, number>): Map<string, number> => {
  const hues = new Map([...held].filter(([folder]) => folders.includes(folder)))
  for (const folder of folders) {
    if (hues.has(folder)) continue
    const taken = new Set(hues.values())
    let hue = 0
    while (taken.has(hue)) hue += 1
    hues.set(folder, hue)
  }

  return hues
}

/** The numbers given so far, kept between refreshes. */
let hues = new Map<string, number>()

/** Reads the command's output into rows, in the order the pane draws them. Throws when it is not a list. */
export const toRows = (json: string, now: number, home: string | undefined): ActiveSessionsRow[] => {
  let listed: unknown
  try {
    listed = JSON.parse(json)
  } catch {
    throw new Error('`claude agents --json` printed something that is not JSON.')
  }
  if (!Array.isArray(listed)) throw new Error('`claude agents --json` did not print a list of sessions.')

  const sessions = (listed as Session[])
    .filter(session => !ENDED.includes(String(session.state)) && !ENDED.includes(String(session.status)))
    .map((session, index) => {
      const startedAt = new Date(session.startedAt as number | string).getTime()
      const hasStart = session.startedAt != null && !Number.isNaN(startedAt)
      const name = typeof session.name === 'string' ? session.name.replace(/\s+/g, ' ').trim() : ''

      return {
        startedAt: hasStart ? startedAt : 0,
        row: {
          id: String(session.sessionId ?? session.id ?? session.pid ?? index),
          ...(typeof session.pid === 'number' && { pid: session.pid }),
          name: name || 'Untitled session',
          folder: typeof session.cwd === 'string' ? shortFolder(session.cwd, home) : 'unknown folder',
          group: groupOf(session),
          ...(hasStart
            ? openFor(now - startedAt)
            : { open: 'start unknown', spokenOpen: 'start time unknown' }),
        },
      }
    })

  const oldestFirst = [...sessions].sort((a, b) => a.startedAt - b.startedAt)
  hues = giveHues(oldestFirst.map(({ row }) => row.folder).filter(folder => folder !== '~'), hues)

  return sessions
    .sort(
      (a, b) =>
        GROUPS.indexOf(a.row.group) - GROUPS.indexOf(b.row.group) || b.startedAt - a.startedAt,
    )
    .map(({ row }) => {
      const hue = hues.get(row.folder)

      return hue === undefined ? row : { ...row, hue }
    })
}

/** What a terminal session's row says where the others can be opened. */
export const IN_TERMINAL = 'in a terminal'

/** A row's accessible name. */
export const labelOf = (row: ActiveSessionsRow, saysTerminal: boolean): string =>
  [row.name, row.folder, row.group, ...(saysTerminal ? [IN_TERMINAL] : []), row.spokenOpen].join(', ')

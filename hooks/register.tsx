import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register, Timer } from 'claude-code'

import type { ActiveSessionsGroup, ActiveSessionsView } from '../types'
import { isInTerminal, openInDesktop } from './open'
import { GROUPS, IN_TERMINAL, labelOf, toRows } from './sessions'

const ID = 'active-sessions'
const TITLE = 'Active sessions'
const REFRESH_MS = 3000
// Theme colors, so they follow the person's theme. Each group has a shape and a heading
// of its own too, so nothing is told by color alone.
const LOOKS: Record<ActiveSessionsGroup, { mark: string; color: Color; heading?: Color }> = {
  'Needs input': { mark: '▲', color: 'warning', heading: 'warning' },
  Working: { mark: '●', color: 'suggestion', heading: 'suggestion' },
  Idle: { mark: '○', color: 'inactive' },
}
// One for each open project, cyan and magenta first. Theme colors again: a fixed color
// that reads well on a dark background is too faint on a light one. Yellow is left to
// "Needs input". Past the last, they start over in italics.
const FOLDER_COLORS: readonly Color[] = [
  'planMode', 'bashBorder', 'merged', 'claude', 'ide', 'success', 'error', 'remember',
]
const folderLook = (hue: number | undefined) =>
  hue === undefined
    ? { dimColor: true }
    : {
        color: FOLDER_COLORS[hue % FOLDER_COLORS.length],
        italic: Math.floor(hue / FOLDER_COLORS.length) % 2 === 1,
      }
const view = atom(
  { plugin: 'active-sessions', key: 'view' } as const,
  { kind: 'loading' },
  { shape: 'view-4' },
)

let timer: Timer | undefined
let isRefreshing = false

const load = async ($: EngineInterface): Promise<ActiveSessionsView> => {
  try {
    const ran = await $.process.run(['claude', 'agents', '--json'], { timeoutMs: 15_000 })
    if (ran.exitCode !== 0) {
      const said = ran.stderr.trim() || ran.stdout.trim()

      return { kind: 'error', message: said || `\`claude agents --json\` exited with code ${ran.exitCode}.` }
    }
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))

    const rows = await Promise.all(
      toRows(ran.stdout, await $.clock.now(), home).map(async row =>
        (await isInTerminal($, row)) ? { ...row, isInTerminal: true as const } : row,
      ),
    )

    return { kind: 'ready', rows }
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) }
  }
}

const isOpen = async ($: EngineInterface) => (await $.ui.panes()).some(pane => pane.id === ID)

const stop = () => {
  timer?.cancel()
  timer = undefined
}

const refresh = async ($: EngineInterface) => {
  if (isRefreshing) return
  isRefreshing = true
  try {
    // A pane can go without `ui.close` reaching this hook, as when its drawing fails.
    if (!(await isOpen($))) return stop()
    const next = await load($)
    // Written only when something on screen changes, so an unchanged list is not drawn again.
    if (JSON.stringify(next) !== JSON.stringify(await read($, view))) await update($, view, () => next)
  } finally {
    isRefreshing = false
  }
}

const start = ($: EngineInterface) => {
  stop()
  timer = $.clock.every(REFRESH_MS, () => void refresh($))
  void refresh($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: ID,
      description: 'Open or close the Active sessions pane',
    })
    // After a reload the pane is still up but its timer is gone.
    if (await isOpen($)) start($)

    return next(e)
  })

  on('command.run', { command: 'active-sessions' }, async $ => {
    const pane = (await $.ui.panes()).find(({ id }) => id === ID)
    if (pane?.isPlaced) {
      await $.ui.close({ id: ID })

      return { text: 'Active sessions pane closed.' }
    }
    const opened = await $.ui.open({ id: ID, title: TITLE, focus: true })
    start($)

    if (opened.isPlaced) return { text: 'Active sessions pane opened.' }
    // The app can attach just after the command runs. The pane is open by then, and is
    // drawn as soon as the app attaches, so this is a short wait and not a failure.
    if (opened.reason.startsWith('no-surface')) {
      return { text: 'Active sessions pane opened. It appears once the app connects to this session.' }
    }

    return { text: `The Active sessions pane can't be shown yet: ${opened.reason}` }
  })

  on('ui.close', { id: ID }, async ($, e, next) => {
    const closed = await next(e)
    if (!(await isOpen($))) stop()

    return closed
  })

  on('ui.render', { component: 'Pane', requestId: ID }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const shown = await read($, view)

    if (shown.kind === 'loading') return <Text dimColor>Loading sessions…</Text>

    if (shown.kind === 'error') {
      return (
        <Box flexDirection="column" gap={1}>
          <Text color="error" weight="semibold">Error: couldn't list your sessions</Text>
          <Text>{shown.message}</Text>
          <Text dimColor>Trying again every 3 seconds.</Text>
        </Box>
      )
    }

    const groups = GROUPS.map(name => ({
      name,
      rows: shown.rows.filter(row => row.group === name),
    })).filter(({ rows }) => rows.length > 0)

    if (groups.length === 0) return <Text>No active sessions.</Text>

    // Desktop's minimized form: too small for rows, and clicks may not reach it.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          {groups.map(({ name, rows }) => (
            <Text color={LOOKS[name].heading}>{name}: {String(rows.length)}</Text>
          ))}
        </Box>
      )
    }

    // A terminal screen reader reads what is drawn, so there the row is drawn as its label.
    const isSpoken = e.surface === 'terminal' && (await $.session.info()).isScreenReader === true

    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>Choose a session to {e.surface === 'desktop' ? 'open it' : 'copy its name'}.</Text>
        {groups.map(({ name, rows }) => (
          <Box flexDirection="column">
            <Text color={LOOKS[name].heading} weight="semibold">{name} ({String(rows.length)})</Text>
            {rows.map(row => {
              // Only the Desktop app opens sessions, so only there does it matter which it can't.
              const saysTerminal = e.surface === 'desktop' && row.isInTerminal === true
              const label = labelOf(row, saysTerminal)
              const press = async ({ surface }: { surface: typeof e.surface }) => {
                if (surface === 'desktop') {
                  if (row.id === (await $.session.id())) return $.ui.toast(`You're already in "${row.name}"`)
                  if (await openInDesktop($, row)) return
                }
                const copied = await $.ui.copy({ text: row.name, surface })
                if (surface === 'desktop' && row.isInTerminal) {
                  return $.ui.toast(
                    `"${row.name}" is running in a terminal. ` +
                      (copied.isCopied ? 'Name copied.' : `Couldn't copy its name (${copied.reason}).`),
                  )
                }
                const why = surface === 'desktop' ? `Couldn't open "${row.name}" here. ` : ''
                $.ui.toast(
                  why +
                    (copied.isCopied
                      ? `Copied "${row.name}"`
                      : `Couldn't copy "${row.name}" (${copied.reason})`),
                )
              }

              return isSpoken ? (
                <Button key={row.id} plain label={label} onPress={press} />
              ) : (
                <Button key={row.id} plain label={label} onPress={press}>
                  <Box width="100%">
                    <Box width={2} flexShrink={0}>
                      <Text color={LOOKS[name].color}>{LOOKS[name].mark}</Text>
                    </Box>
                    <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
                      <Box justifyContent="space-between" columnGap={2}>
                        <Box flexShrink={1}>
                          <Text wrap="truncate">{row.name}</Text>
                        </Box>
                        <Box flexShrink={0}>
                          <Text tabular>{row.open}</Text>
                        </Box>
                      </Box>
                      <Box justifyContent="space-between" columnGap={2}>
                        <Box flexShrink={1}>
                          <Text {...folderLook(row.hue)} wrap="truncate-start">{row.folder}</Text>
                        </Box>
                        {saysTerminal && (
                          <Box flexShrink={0}>
                            <Text dimColor>{IN_TERMINAL}</Text>
                          </Box>
                        )}
                      </Box>
                    </Box>
                  </Box>
                </Button>
              )
            })}
          </Box>
        ))}
      </Box>
    )
  })
}

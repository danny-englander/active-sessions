import type { On, RenderPropsOf } from 'claude-code'
import { mock } from 'claude-code/testing'

export const ID = 'active-sessions'
export const NOW = Date.UTC(2027, 0, 10, 12)
const MINUTE = 60_000
export const ago = (days: number, hours = 0, minutes = 0) =>
  NOW - ((days * 24 + hours) * 60 + minutes) * MINUTE

/** One session in every state the pane treats differently, in no useful order. */
export const SESSIONS = [
  { pid: 101, sessionId: 'idle-old', name: 'Write the docs', cwd: '/Users/sam/Projects/site/docs', startedAt: ago(9, 19), status: 'idle' },
  { pid: 102, sessionId: 'busy', name: 'Fix the build', cwd: '/Users/sam/Projects/api', startedAt: ago(0, 2, 5), status: 'busy' },
  { pid: 103, sessionId: 'done', name: 'Already done', cwd: '/Users/sam', startedAt: ago(0, 1), state: 'done' },
  { pid: 104, sessionId: 'blocked', name: 'Pick a color', cwd: '/Users/sam/Projects', startedAt: ago(1, 1), state: 'blocked', status: 'idle' },
  { pid: 105, sessionId: 'failed', name: 'Broke', cwd: '/Users/sam', startedAt: ago(0, 1), state: 'failed' },
  { pid: 106, sessionId: 'idle-new', name: 'Plan a trip', cwd: '/Users/sam', startedAt: ago(0, 0, 3), status: 'idle' },
  { pid: 107, sessionId: 'waiting', name: 'Approve the deploy', cwd: '/srv/www/shop', startedAt: ago(0, 0, 30), status: 'waiting' },
  { pid: 108, sessionId: 'stopped', name: 'Halted', cwd: '/Users/sam', startedAt: ago(0, 1), state: 'stopped' },
  { pid: 109, sessionId: 'working', name: 'Run the evals', cwd: '/Users/sam/Projects/evals', startedAt: ago(0, 1), state: 'working' },
]

export const LABELS = [
  'Approve the deploy, www/shop, Needs input, open 30 minutes',
  'Pick a color, ~/Projects, Needs input, open 1 day 1 hour',
  'Run the evals, Projects/evals, Working, open 1 hour',
  'Fix the build, Projects/api, Working, open 2 hours 5 minutes',
  'Plan a trip, ~, Idle, open 3 minutes',
  'Write the docs, site/docs, Idle, open 9 days 19 hours',
]

type Ran = { exitCode?: number; stdout?: string; stderr?: string } | { deny: string }

/** Stands for the engine beneath the mod: its panes, its clock, and the `claude` command. */
export const engine = (on: On, options: { isScreenReader?: boolean } = {}) => {
  const fake = {
    clock: mock.clock(on, { now: NOW }),
    isOpen: false,
    runs: [] as (readonly string[])[],
    copied: [] as string[],
    toasts: [] as string[],
    opens: [] as { focus?: true }[],
    /** Why an opened pane waits undrawn; undefined when it is drawn at once. */
    waitsFor: undefined as string | undefined,
    /** The sessions started in a terminal, by process; the rest were started in the Desktop app. */
    terminalPids: [] as number[],
    /** Session records read. */
    reads: [] as string[],
    stateWrites: 0,
    /** Links handed to the system to open. */
    opened: [] as (readonly string[])[],
    /** What the Desktop app's own list holds: every session here but "Fix the build", which runs in a terminal. */
    desktop: (): { text: string; isError?: boolean } => ({
      text: JSON.stringify(
        SESSIONS.filter(({ sessionId }) => sessionId !== 'busy').map(({ pid, sessionId }) => ({
          pid,
          link: `claude://claude.ai/epitaxy/local_${sessionId}`,
        })),
      ),
    }),
    command: (): Ran | Promise<Ran> => ({ stdout: JSON.stringify(SESSIONS) }),
  }
  mock.env(on, { HOME: '/Users/sam' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: ID } }))
  on('session.info', () => ({
    value: { transcriptPath: '', platform: 'macos', isScreenReader: options.isScreenReader ?? false },
  }))
  on('session.id', () => ({ value: 'working' }))
  on('mcp.call', (_, e) => {
    if (e.server !== 'ccd_session_mgmt' || e.tool !== 'list_sessions') return { deny: 'no such tool' }
    const { text, isError = false } = fake.desktop()

    return { value: { content: [{ type: 'text', text }], isError } }
  })
  on('fs.read', (_, e) => {
    fake.reads.push(e.path)
    const pid = Number(/^\/Users\/sam\/\.claude\/sessions\/(\d+)\.json$/.exec(e.path)?.[1])
    const session = SESSIONS.find(one => one.pid === pid)
    if (session === undefined) return { deny: 'no such file' }
    const entrypoint = fake.terminalPids.includes(pid) ? 'cli' : 'claude-desktop'

    return { value: JSON.stringify({ pid, sessionId: session.sessionId, entrypoint }) }
  })
  on('ui.panes', () => ({
    value: fake.isOpen
      ? [{ id: ID, title: 'Active sessions', isShown: fake.waitsFor === undefined, isFocused: fake.waitsFor === undefined, isPlaced: fake.waitsFor === undefined }]
      : [],
  }))
  on('state.set', (_, e, next) => {
    fake.stateWrites += 1

    return next(e)
  })
  on('ui.open', (_, e) => {
    fake.isOpen = true
    fake.opens.push(e)

    return {
      value: fake.waitsFor === undefined ? { isPlaced: true } : { isPlaced: false, reason: fake.waitsFor },
    }
  })
  on('ui.close', () => {
    fake.isOpen = false

    return { value: undefined }
  })
  on('process.run', async (_, e) => {
    if (e.argv[0] === 'claude') fake.runs.push(e.argv)
    else fake.opened.push(e.argv)
    const ran = e.argv[0] === 'claude' ? await fake.command() : {}
    // What a command that cannot start looks like to the mod: the call rejects.
    if ('deny' in ran) return ran

    return {
      value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...ran },
    }
  })
  on('ui.copy', (_, e) => {
    fake.copied.push(e.text)

    return { value: { isCopied: true } }
  })
  on('ui.toast', (_, e) => {
    fake.toasts.push(e.text)

    return { value: undefined }
  })

  return fake
}

export const pane = (props: Partial<RenderPropsOf['Pane']> = {}) => ({
  plugin: ID,
  component: 'Pane' as const,
  requestId: ID,
  props: {
    title: 'Active sessions',
    isFocused: true,
    bodyColumns: 40,
    placement: 'dock' as const,
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
    ...props,
  },
})

export const COMMAND = {
  command: ID,
  args: '',
  origin: { kind: 'composer' as const },
  presentation: { isFullscreen: true, columns: 160 },
}

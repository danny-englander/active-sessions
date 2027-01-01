import { expect, test } from 'claude-code/testing'
import type { Plugin } from 'claude-code/testing'

import { giveHues, openFor, shortFolder } from '../hooks/sessions'
import { ago, COMMAND, engine, LABELS, pane } from './kit'

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('the command opens the pane, then closes it', async ($, on) => {
  const fake = engine(on)
  await $.session.start(START)
  expect(fake.isOpen).toBe(false)

  expect((await $.command.run(COMMAND)).text).toBe('Active sessions pane opened.')
  expect(fake.isOpen).toBe(true)

  expect((await $.command.run(COMMAND)).text).toBe('Active sessions pane closed.')
  expect(fake.isOpen).toBe(false)
  await fake.clock.settle()
})

test('a pane opened before the app attaches is not reported as a failure', async ($, on) => {
  const fake = engine(on)
  fake.waitsFor = 'no-surface: no surface is attached ($.session.surfaces() is empty)'
  expect((await $.command.run(COMMAND)).text).toBe(
    'Active sessions pane opened. It appears once the app connects to this session.',
  )
  await fake.clock.settle()
  expect(fake.runs).toHaveLength(1)

  // The app attaches: the pane goes on refreshing, and the command closes it.
  fake.waitsFor = undefined
  await fake.clock.advance(3000)
  expect(fake.runs).toHaveLength(2)
  expect((await $.command.run(COMMAND)).text).toBe('Active sessions pane closed.')
})

test('a pane waiting for another reason says why', async ($, on) => {
  const fake = engine(on)
  fake.waitsFor = 'the terminal is too narrow'
  expect((await $.command.run(COMMAND)).text).toBe(
    "The Active sessions pane can't be shown yet: the terminal is too narrow",
  )
  await fake.clock.settle()
})

test('it runs `claude agents --json` every 3 seconds, only while the pane is open', async ($, on) => {
  const fake = engine(on)
  await $.session.start(START)
  await fake.clock.advance(9000)
  expect(fake.runs).toHaveLength(0)

  await $.command.run(COMMAND)
  await fake.clock.settle()
  expect(fake.runs).toEqual([['claude', 'agents', '--json']])
  await fake.clock.advance(2999)
  expect(fake.runs).toHaveLength(1)
  await fake.clock.advance(1)
  expect(fake.runs).toHaveLength(2)
  await fake.clock.advance(3000)
  expect(fake.runs).toHaveLength(3)

  await $.command.run(COMMAND)
  await fake.clock.advance(30_000)
  expect(fake.runs).toHaveLength(3)
})

// Its register runs away from this file, so it reads nothing from it.
// Stands for a close the command did not make, as the pane's own close button is.
const closer: Plugin = {
  name: 'closer',
  register: on => {
    on('command.run', { command: 'close-it' }, async $ => {
      await $.ui.close({ id: 'active-sessions' })

      return {}
    })
  },
}

test('a close from outside the command stops the refresh', { plugins: [closer] }, async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  await $.command.run({ ...COMMAND, command: 'close-it' })
  expect(fake.isOpen).toBe(false)
  await fake.clock.advance(30_000)
  expect(fake.runs).toHaveLength(1)
})

test('a pane that went away without a close stops the refresh', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  fake.isOpen = false
  await fake.clock.advance(30_000)
  expect(fake.runs).toHaveLength(1)
})

test('a pane still open after a reload goes on refreshing', async ($, on) => {
  const fake = engine(on)
  fake.isOpen = true
  await $.session.start(START)
  await fake.clock.advance(3000)
  expect(fake.runs).toHaveLength(2)
})

test('a slow command is not started twice', async ($, on) => {
  const fake = engine(on)
  let finish = () => {}
  fake.command = () =>
    new Promise(resolve => {
      finish = () => resolve({ stdout: '[]' })
    })
  await $.command.run(COMMAND)
  await fake.clock.advance(9000)
  expect(fake.runs).toHaveLength(1)

  finish()
  await fake.clock.settle()
  await fake.clock.advance(3000)
  expect(fake.runs).toHaveLength(2)
  finish()
  await fake.clock.settle()
})

test('sessions are grouped, ordered and filtered', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const rows = await ui.findAll({ type: 'Button' })
  expect(rows.map(row => row.props.label)).toEqual(LABELS)
  const headings = (await ui.findAll({ type: 'Text', text: /\(\d+\)$/ })).map(({ text }) => text)
  expect(headings).toEqual(['Needs input (2)', 'Working (2)', 'Idle (2)'])
  expect(await ui.find({ type: 'Text', text: 'open 9d 19h' })).toBeDefined()
  await ui.unmount()
})

test('a list that changes is drawn again', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  fake.command = () => ({ stdout: '[]' })
  await fake.clock.advance(3000)
  expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: 'No active sessions.' })).toBeDefined()
  await ui.unmount()
})

const FAILURES = [
  ['a non-zero exit', () => ({ exitCode: 1, stderr: 'not signed in' }), /not signed in/],
  ['a silent non-zero exit', () => ({ exitCode: 7 }), /exited with code 7/],
  ['a command that cannot start', () => ({ deny: 'claude: not found' }), /not found/],
  ['output that is not JSON', () => ({ stdout: 'oops' }), /not JSON/],
  ['JSON that is not a list', () => ({ stdout: '{}' }), /did not print a list/],
] as const

for (const [what, command, message] of FAILURES) {
  test(`${what} shows an error, then the list once it works again`, async ($, on) => {
    const fake = engine(on)
    const works = fake.command
    fake.command = command
    await $.command.run(COMMAND)
    await fake.clock.settle()

    const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: message })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /No active sessions/ })).toBeUndefined()

    fake.command = works
    await fake.clock.advance(3000)
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(LABELS.length)
    await ui.unmount()
  })
}

test('in Desktop, pressing a row opens that session', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Choose a session to open it.' })).toBeDefined()
  await ui.press({ key: 'idle-old' })
  expect(fake.opened).toEqual([['open', 'claude://claude.ai/epitaxy/local_idle-old']])
  expect(fake.copied).toEqual([])
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test('in Desktop, pressing the session you are in says so', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'working' })
  expect(fake.opened).toEqual([])
  expect(fake.toasts).toEqual(['You\'re already in "Run the evals"'])
  await ui.unmount()
})

const CANNOT_OPEN = [
  ['is not in the app', undefined],
  ['has a link of another kind', () => ({ text: '[{"pid":102,"link":"https://example.com"}]' })],
  ['cannot be looked up', () => ({ text: 'Result saved to a file' })],
  ['is refused by the app', () => ({ text: 'no', isError: true })],
] as const

for (const [what, desktop] of CANNOT_OPEN) {
  test(`in Desktop, a session that ${what} has its name copied instead`, async ($, on) => {
    const fake = engine(on)
    if (desktop) fake.desktop = desktop
    await $.command.run(COMMAND)
    await fake.clock.settle()

    const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
    await ui.press({ key: 'busy' })
    expect(fake.opened).toEqual([])
    expect(fake.copied).toEqual(['Fix the build'])
    expect(fake.toasts).toEqual(['Couldn\'t open "Fix the build" here. Copied "Fix the build"'])
    await ui.unmount()
  })
}

test('in Desktop, a terminal session is marked, and pressing it says where it is', async ($, on) => {
  const fake = engine(on)
  fake.terminalPids = [102]
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const marked = (await ui.findAll({ type: 'Button' })).filter(row => row.text.includes('in a terminal'))
  expect(marked.map(row => row.props.label)).toEqual([
    'Fix the build, Projects/api, Working, in a terminal, open 2 hours 5 minutes',
  ])
  await ui.press({ key: 'busy' })
  expect(fake.opened).toEqual([])
  expect(fake.copied).toEqual(['Fix the build'])
  expect(fake.toasts).toEqual(['"Fix the build" is running in a terminal. Name copied.'])
  await ui.unmount()
})

test('in the terminal, terminal sessions are not marked', async ($, on) => {
  const fake = engine(on)
  fake.terminalPids = [102]
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'terminal' })
  expect((await ui.findAll({ type: 'Button' })).map(row => row.props.label)).toEqual(LABELS)
  expect(await ui.find({ type: 'Text', text: 'in a terminal' })).toBeUndefined()
  await ui.unmount()
})

test("each session's record is read once, not on every refresh", async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()
  expect(fake.reads).toHaveLength(LABELS.length)
  await fake.clock.advance(9000)
  expect(fake.reads).toHaveLength(LABELS.length)
})

test('in the terminal, pressing a row copies the session name and says so', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: 'Choose a session to copy its name.' })).toBeDefined()
  await ui.press({ key: 'idle-old' })
  expect(fake.opened).toEqual([])
  expect(fake.copied).toEqual(['Write the docs'])
  expect(fake.toasts).toEqual(['Copied "Write the docs"'])
  await ui.unmount()
})

test('the minimized Desktop widget shows how many are in each group', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane({ placement: 'widget' }), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Needs input: 2' })).toBeDefined()
  expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
  await ui.unmount()
})

test('folders keep their last two parts, with home as ~', () => {
  const home = '/Users/sam'
  expect(shortFolder('/Users/sam', home)).toBe('~')
  expect(shortFolder('/Users/sam/Projects', home)).toBe('~/Projects')
  expect(shortFolder('/Users/sam/Projects/site/docs', home)).toBe('site/docs')
  expect(shortFolder('/Users/samantha/work', home)).toBe('samantha/work')
  expect(shortFolder('/', home)).toBe('/')
  expect(shortFolder('C:\\Users\\sam\\code', 'C:\\Users\\sam')).toBe('~/code')
  expect(shortFolder('/srv/app', undefined)).toBe('srv/app')
})

test('times use the two largest units', () => {
  const at = (...age: [number, number, number]) => openFor(ago(0) - ago(...age)).open
  expect(at(9, 19, 59)).toBe('open 9d 19h')
  expect(at(9, 0, 5)).toBe('open 9d')
  expect(at(0, 3, 5)).toBe('open 3h 5m')
  expect(at(0, 0, 0)).toBe('open <1m')
})

test('each open project keeps its own color as others come and go', () => {
  const first = giveHues(['a', 'b', 'a', 'c'], new Map())
  expect([...first]).toEqual([['a', 0], ['b', 1], ['c', 2]])

  // `a` closed and `d` opened: `b` and `c` stay as they were, and `d` takes the free color.
  const second = giveHues(['b', 'c', 'd'], first)
  expect(second.get('b')).toBe(1)
  expect(second.get('c')).toBe(2)
  expect(second.get('d')).toBe(0)
})

test('the home folder is not a project, so it takes no color', async ($, on) => {
  const fake = engine(on)
  await $.command.run(COMMAND)
  await fake.clock.settle()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  // The whole text, since `~/Projects` has a `~` in it too.
  const texts = await ui.findAll({ type: 'Text' })
  const home = texts.find(({ children }) => children.join('') === '~')
  expect(home).toBeDefined()
  expect(home?.props.color).toBeUndefined()
  expect(home?.props.dimColor).toBe(true)
  const project = await ui.find({ type: 'Text', text: 'site/docs' })
  expect(project?.props.color).toBe('planMode')
  await ui.unmount()
})

import { expect, test } from 'claude-code/testing'

import { COMMAND, engine, LABELS, NOW, pane, SESSIONS } from '../kit'

type Element = { type: string; props: Record<string, unknown>; children: unknown[] }

/** Every element of a drawing, in reading order. */
const elements = (node: unknown): Element[] => {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (node === null || typeof node !== 'object') return []
  const { type, props = {}, children = [] } = node as Partial<Element>

  return [{ type: String(type), props, children }, ...elements(children)]
}

/** What holds on every surface the pane is drawn on. */
export const checks = (surface: 'terminal' | 'desktop') => {
  test(`${surface}: every row is named by its session, folder, group and time`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    const rows = await ui.findAll({ type: 'Button' })
    expect(rows.map(row => row.props.label)).toEqual(LABELS)
    await ui.unmount()
  })

  test(`${surface}: every row can be reached and pressed from the keyboard`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    // A Button is the element each surface puts in its Tab order; nothing else here takes a press.
    const rows = await ui.findAll({ type: 'Button' })
    expect(rows).toHaveLength(LABELS.length)
    for (const row of rows) {
      const before = fake.opened.length + fake.toasts.length
      await ui.press({ key: row.key ?? '' })
      // Each press does one thing a person can notice: a session opens, or a toast says what happened.
      expect(fake.opened.length + fake.toasts.length).toBe(before + 1)
    }

    // No single-key shortcuts to set off by accident (WCAG 2.1.4).
    expect(rows.filter(row => row.props.hotkey !== undefined)).toHaveLength(0)
    await ui.unmount()
  })

  test(`${surface}: opening from the command asks for keyboard focus`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    expect(fake.opens.map(({ focus }) => focus)).toEqual([true])
    await fake.clock.settle()
  })

  test(`${surface}: a refresh keeps each row's identity, so focus stays on it`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })
    const keys = async () => (await ui.findAll({ type: 'Button' })).map(row => row.key)
    const before = await keys()
    expect(new Set(before).size).toBe(LABELS.length)

    // The same sessions, one of them now in another group.
    fake.command = () => ({
      stdout: JSON.stringify(
        SESSIONS.map(one => (one.sessionId === 'busy' ? { ...one, status: 'idle' } : one)),
      ),
    })
    await fake.clock.advance(3000)
    const after = await keys()
    expect([...after].sort()).toEqual([...before].sort())
    expect((await ui.find({ key: 'busy' }))?.props.label).toBe(
      'Fix the build, Projects/api, Idle, open 2 hours 5 minutes',
    )
    await ui.unmount()
  })

  test(`${surface}: an unchanged list is not drawn again`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const before = fake.stateWrites
    expect(before).toBeGreaterThan(0)
    await fake.clock.advance(9000)
    expect(fake.stateWrites).toBe(before)
  })

  test(`${surface}: groups have headings in words, in reading order`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    const order = elements(await ui.drawn())
      .map(({ type, props, children }) => {
        if (type === 'Button') return props.label
        const text = children.join('')

        return type === 'Text' && /\(\d+\)$/.test(text) ? text : undefined
      })
      .filter(line => line !== undefined)
    expect(order).toEqual([
      'Needs input (2)', LABELS[0], LABELS[1],
      'Working (2)', LABELS[2], LABELS[3],
      'Idle (2)', LABELS[4], LABELS[5],
    ])
    await ui.unmount()
  })

  test(`${surface}: each group has its own shape as well as its own color`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    const marks = new Map<string, Set<string>>()
    const colors = new Map<string, Set<unknown>>()
    for (const row of await ui.findAll({ type: 'Button' })) {
      const group = String(row.props.label).split(', ')[2] ?? ''
      const mark = elements(row.children).find(
        ({ type, props }) => type === 'Text' && props.color !== undefined,
      )
      marks.set(group, (marks.get(group) ?? new Set()).add(mark?.children.join('') ?? ''))
      colors.set(group, (colors.get(group) ?? new Set()).add(mark?.props.color))
    }
    // One shape and one color in each group, and none shared between groups.
    for (const seen of [marks, colors]) {
      const all = [...seen.values()].map(values => [...values])
      expect(all.map(values => values.length)).toEqual([1, 1, 1])
      expect(new Set(all.flat()).size).toBe(3)
      expect(all.flat().every(Boolean)).toBe(true)
    }
    // The mark is drawn, and never part of what is read out.
    for (const row of await ui.findAll({ type: 'Button' })) expect(row.props.label).not.toMatch(/[▲●○]/)
    await ui.unmount()
  })

  test(`${surface}: each project has its own folder color, and the folder is always written out`, async ($, on) => {
    const fake = engine(on)
    const folders = Array.from({ length: 10 }, (_, i) => `/Users/sam/Projects/p${i}`)
    fake.command = () => ({
      stdout: JSON.stringify(
        [...folders, ...folders].map((cwd, i) => ({ sessionId: `s${i}`, name: `Session ${i}`, cwd, startedAt: NOW - i, status: 'idle' })),
      ),
    })
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    const looks = new Map<string, Set<string>>()
    for (const { children, props } of await ui.findAll({ type: 'Button' })) {
      const folder = String(props.label).split(', ')[1] ?? ''
      const text = elements(children).find(one => one.type === 'Text' && one.children.join('') === folder)
      expect(text).toBeDefined()
      // Never the color that means "Needs input".
      expect(text?.props.color).not.toBe('warning')
      looks.set(folder, (looks.get(folder) ?? new Set()).add(`${text?.props.color} ${text?.props.italic}`))
    }
    expect(looks.size).toBe(folders.length)
    const all = [...looks.values()].map(seen => [...seen])
    expect(all.every(seen => seen.length === 1)).toBe(true)
    expect(new Set(all.flat()).size).toBe(folders.length)
    await ui.unmount()
  })

  test(`${surface}: an error says it is one in words, not only in color`, async ($, on) => {
    const fake = engine(on)
    fake.command = () => ({ exitCode: 1, stderr: 'not signed in' })
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    expect(await ui.find({ type: 'Text', text: /^Error: / })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'not signed in' })).toBeDefined()
    await ui.unmount()
  })

  test(`${surface}: nothing shows only under the pointer or out of reading order`, async ($, on) => {
    const fake = engine(on)
    await $.command.run(COMMAND)
    await fake.clock.settle()
    const ui = await $.ui.mount({ ...pane(), surface })

    const drawn = elements(await ui.drawn())
    expect(drawn.length).toBeGreaterThan(LABELS.length)
    for (const { props } of drawn) {
      const { hover, position, display, flexDirection } = props
      expect(hover).toBeUndefined()
      expect(position).not.toBe('absolute')
      expect(display).not.toBe('none')
      expect(String(flexDirection)).not.toMatch(/reverse/)
    }
    await ui.unmount()
  })
}

import { expect, test } from 'claude-code/testing'

import { COMMAND, engine, LABELS, pane } from '../kit'
import { checks } from './checks'

checks('desktop')

test('desktop: each row draws its name, folder and time, and its label covers them', async ($, on) => {
  const fake = engine(on, { isScreenReader: true })
  await $.command.run(COMMAND)
  await fake.clock.settle()
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  // Desktop makes the label the button's accessible name, so the drawing keeps its short form.
  const rows = await ui.findAll({ type: 'Button' })
  expect(rows).toHaveLength(LABELS.length)
  for (const row of rows) {
    const [name, folder] = String(row.props.label).split(', ')
    expect(row.text).toContain(name)
    expect(row.text).toContain(folder)
    expect(row.text).toMatch(/open \d+[dhm]/)
  }
  await ui.unmount()
})

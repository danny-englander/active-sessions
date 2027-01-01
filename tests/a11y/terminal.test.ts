import { expect, test } from 'claude-code/testing'

import { COMMAND, engine, LABELS, pane } from '../kit'
import { checks } from './checks'

checks('terminal')

test('terminal: in screen reader mode each row is drawn as its full label', async ($, on) => {
  const fake = engine(on, { isScreenReader: true })
  await $.command.run(COMMAND)
  await fake.clock.settle()
  const ui = await $.ui.mount({ ...pane(), surface: 'terminal' })

  // A terminal screen reader reads the characters on screen, so the label has to be those characters.
  const rows = await ui.findAll({ type: 'Button' })
  expect(rows.map(row => row.text)).toEqual(LABELS)
  for (const row of rows) expect(row.children).toHaveLength(0)
  await ui.unmount()
})

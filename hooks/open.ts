import type { EngineInterface } from 'claude-code'

import type { ActiveSessionsRow } from '../types'

/** What the Desktop app's `list_sessions` tool says of one session, as far as opening it needs. */
type Listed = { pid?: unknown; link?: unknown }

/** The command that hands a link to the system, which passes `claude://` ones to the Desktop app. */
const OPENERS: Record<string, readonly string[]> = {
  macos: ['open'],
  windows: ['rundll32', 'url.dll,FileProtocolHandler'],
  linux: ['xdg-open'],
}

/**
 * Opens a row's session in the Desktop app, in place of the one on screen.
 * Resolves false when the app doesn't hold that session, as for one in a terminal, or can't be asked.
 * A `function`, since the engine follows `$` into another file only through one.
 */
export async function openInDesktop($: EngineInterface, row: ActiveSessionsRow): Promise<boolean> {
  const { platform = 'unknown' } = await $.session.info()
  const opener = OPENERS[platform]
  if (row.pid === undefined || opener === undefined) return false
  try {
    const listed = await $.mcp.call('ccd_session_mgmt', 'list_sessions', { limit: 100 })
    if (listed.isError) return false
    const text = listed.content.map(block => ('text' in block ? String(block.text) : '')).join('')
    const link = (JSON.parse(text) as Listed[]).find(({ pid }) => pid === row.pid)?.link
    if (typeof link !== 'string' || !link.startsWith('claude://')) return false

    return (await $.process.run([...opener, link], { timeoutMs: 10_000 })).exitCode === 0
  } catch {
    return false
  }
}

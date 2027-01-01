export type ActiveSessionsGroup = 'Needs input' | 'Working' | 'Idle'

/** One session as the pane draws it. */
export type ActiveSessionsRow = {
  id: string
  /** The session's process, which is how the Desktop app's own list names it too. */
  pid?: number
  name: string
  /** Whether it was started in a terminal, so the Desktop app can't open it. */
  isInTerminal?: true
  folder: string
  group: ActiveSessionsGroup
  /** Which color the folder is drawn in: its own among the projects open now. None for the home folder. */
  hue?: number
  /** As drawn: "open 9d 19h". */
  open: string
  /** As a screen reader says it: "open 9 days 19 hours". */
  spokenOpen: string
}

export type ActiveSessionsView =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; rows: ActiveSessionsRow[] }

declare module 'claude-code' {
  interface PluginState {
    'active-sessions': { view: Shaped<ActiveSessionsView> }
  }
}

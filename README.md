# Active sessions

[![Plugin validate](../../actions/workflows/validate.yml/badge.svg)](../../actions/workflows/validate.yml)
[![Plugin tests](../../actions/workflows/test.yml/badge.svg)](../../actions/workflows/test.yml)
[![Accessibility (terminal)](../../actions/workflows/a11y-terminal.yml/badge.svg)](../../actions/workflows/a11y-terminal.yml)
[![Accessibility (Desktop)](../../actions/workflows/a11y-desktop.yml/badge.svg)](../../actions/workflows/a11y-desktop.yml)

A [Claude Code](https://claude.com/claude-code) mod that lists your active sessions in a pane beside the transcript, in the terminal and in the Desktop app.

<img src="docs/active-sessions.png" width="600" alt="The Active sessions pane in the Desktop app. One session is under Working and 15 are under Idle. The marks and headings are colored from your theme. Each open project's folder has a color of its own, so sessions in the same project are easy to spot. Each row shows the session's name, its folder and how long it has been open, such as open 14h 55m.">

Sessions are in three groups:

| Group | Mark | What is in it |
| --- | --- | --- |
| Needs input | ▲ | Sessions waiting for an answer or an approval from you |
| Working | ● | Sessions in the middle of a turn |
| Idle | ○ | Every other session that hasn't ended |

Each row shows the session's name, the last two folders of its path and how long it has been open. The most recently started session is first in each group. The list refreshes every 3 seconds while the pane is open.

## Install

Choose one of these. Each installs the same mod.

**From your shell**, such as Terminal or iTerm, before you start Claude Code:

```bash
claude plugin install active-sessions --marketplace danny-englander/claude-mod-active-code-sessions
```

**From inside Claude Code**, if you already have a `claude` session open in a terminal. Type this at the Claude Code prompt, not at your shell prompt:

```text
/plugin install active-sessions --marketplace danny-englander/claude-mod-active-code-sessions
```

**From the Desktop app:**

1. Select **+** next to the prompt box, then **Plugins**.
2. Select **Add marketplace** and enter `danny-englander/claude-mod-active-code-sessions`.
3. Select **Add plugin**.

Then start a new session and run `/active-sessions` in it to open the pane.

### Install from a local copy

To install from a clone instead, such as to change the mod for yourself, run these in your shell:

```bash
git clone https://github.com/danny-englander/claude-mod-active-code-sessions.git
claude plugin install active-sessions --marketplace ./claude-mod-active-code-sessions
```

Claude Code reads the mod from that folder, so keep the folder where it is. After you change or pull the code, run `/reload-plugins` in a terminal session, or start a new session.

To remove the mod, run `claude plugin uninstall active-sessions` in your shell.

### Requirements

The mod runs `claude agents --json`, so the `claude` command has to be on your `PATH`. If it isn't, or the command fails, the pane shows the error.

## Use

- Run `/active-sessions` to open the pane. Run it again to close it.
- In the Desktop app, press a row to open that session. Sessions running in a terminal are marked "in a terminal". The app can't open those, or any other session it doesn't have, so pressing one copies its name instead.
- In the terminal, press a row to copy that session's name.
- Minimize the pane in the Desktop app to see only how many sessions are in each group.

**Tip:** in the Desktop app, keep the list one click away. Run `/active-sessions` in a session you plan to keep, then pin that session in the sidebar. It stays at the top, so you can go back to it whenever you want to get to your other active sessions.

## Accessibility

- **Keyboard:** opening the pane moves the keyboard to it when the prompt is empty. Tab moves between rows, Enter presses the row and Esc returns to the prompt. In the terminal, Ctrl+X then Tab also moves to the pane.
- **Screen readers:** each row's label gives its name, folder, group and time, such as "Fix the build, Projects/api, Working, open 2 hours 5 minutes". In the Desktop app, the label of a session running in a terminal says so too. In the terminal's screen reader mode, rows are drawn as that full label.
- **Refreshing:** the pane is redrawn only when something in it changes, and focus stays on the same session when its row moves.

The accessibility tests check what the mod hands to each app: labels, reading order, focusable rows and text alternatives to color. They don't check how the terminal or the Desktop app then draws it.

## Develop

Use the Node version in `.nvmrc`. To try the mod from a clone for one session, without installing it:

```bash
claude --plugin-dir .
```

To run the checks that CI runs:

```bash
claude plugin validate . --strict
claude plugin test .
scripts/test-only.sh tests/a11y/terminal.test.ts
scripts/test-only.sh tests/a11y/desktop.test.ts
```

## License

[MIT](LICENSE)

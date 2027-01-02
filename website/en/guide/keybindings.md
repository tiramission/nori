# Keyboard Shortcuts

Nori ships 23 default keybindings stored in `config.json` under `keybindings`. All of them are customizable and can be edited visually in **Settings → 快捷键 (Shortcuts)** or directly as JSON in `shortcuts-json-input`. Restarting or reloading config applies new bindings immediately.

## Default bindings

| Action ID | Default key | Function |
| --- | --- | --- |
| `newTab` | `Ctrl+Shift+T` | Open a new tab with the default profile |
| `closePane` | `Ctrl+Shift+W` | Close the focused pane (confirm if active child) |
| `closeTab` | `Ctrl+Shift+F4` | Close the active tab |
| `splitRight` | `Ctrl+Shift+D` | Split the focused pane horizontally (new pane on the right) |
| `splitDown` | `Alt+Shift+D` | Split the focused pane vertically (new pane below) |
| `commandPalette` | `Ctrl+Shift+P` | Open the command palette |
| `search` | `Ctrl+F` | Open scrollback search |
| `copy` | `Ctrl+Shift+C` | Copy current selection to clipboard |
| `paste` | `Ctrl+Shift+V` | Paste from clipboard (with multi-line guard) |
| `nextTab` | `Ctrl+Tab` | Switch to next tab |
| `prevTab` | `Ctrl+Shift+Tab` | Switch to previous tab |
| `focusLeft` | `Alt+Left` | Move focus to the pane on the left |
| `focusRight` | `Alt+Right` | Move focus to the pane on the right |
| `focusUp` | `Alt+Up` | Move focus to the pane above |
| `focusDown` | `Alt+Down` | Move focus to the pane below |
| `settings` | `Ctrl+Alt+S` | Open the Settings center |
| `zoomIn` | `Ctrl+=` | Increase font size |
| `zoomOut` | `Ctrl+-` | Decrease font size |
| `zoomReset` | `Ctrl+0` | Reset font size to default (14) |
| `toggleFullscreen` | `Alt+Enter` | Toggle window fullscreen (`Esc` or the top-right button exits while fullscreen) |
| `previousPrompt` | `Ctrl+Shift+Up` | Jump to previous OSC 133 prompt |
| `nextPrompt` | `Ctrl+Shift+Down` | Jump to next OSC 133 prompt |
| `toggleSidebar` | `Ctrl+Shift+B` | Toggle the workspace sidebar (main window terminal view, width ≥ 860px) |

> Besides shortcuts, click the font size, theme, material and "More" controls on the right side of the bottom status bar for quick menus; the PowerShell prompt integration lives in Settings → Shell Profiles, is off by default and never modifies `$PROFILE` (see [Shell & prompt integration](./shell-integration.html)).

## Inside the terminal

When the terminal pane has focus, Nori consumes keys directly in Rust and forwards them to the PTY using VT/ANSI encoding:

- **Printing characters & IME input:** delivered through text input callbacks and encoded using the session's wire encoding (UTF-8 on ConPTY; UTF-8 / GBK / auto on pipe fallback).
- **Special keys:** `Enter` (`\r`), `Backspace` (`0x7F`), `Tab` (`\t`), `Shift+Tab` (`ESC[Z`), `Esc` (`ESC`), arrow keys (`ESC[A` / `ESC O A` when Application Cursor Keys mode is active), `Home`/`End`, `PageUp`/`PageDown`, `Insert`, `Delete`, and `F1`–`F12`.
- **Modifier chords:** `Ctrl+<letter>` maps to ASCII control codes (`Ctrl+A` → `0x01` … `Ctrl+Z` → `0x1A`), `Ctrl+Space` → `0x00` (NUL), `Alt+<key>` prepends `ESC` (`0x1B`) for Meta bindings in shells.
- **Ctrl+C:** with Smart `Ctrl+C` enabled and no selection, `Ctrl+C` sends `\x03` (`^C`) through `writeKey`. On pipe fallback transport, Nori also terminates foreground child processes directly so `ping` or long-running scripts stop immediately without corrupting the next command line.

## Customizing keybindings

Format in `config.json`:

```json
{
  "keybindings": {
    "newTab": "ctrl+shift+t",
    "closePane": "ctrl+shift+w",
    "commandPalette": "ctrl+k",
    "focusLeft": "alt+h",
    "focusRight": "alt+l"
  }
}
```

Modifier names are case-insensitive: `ctrl`, `alt`, `shift`, `meta` (`win`/`cmd` is not recommended on Windows because the OS reserves most Win-key chords). Key names follow standard lowercase names such as `a`–`z`, `0`–`9`, `f1`–`f12`, `tab`, `space`, `equal`, `minus`, `0` (for `zoomReset`). To restore all defaults, click **恢复默认配置 (Reset to defaults)** in **Settings → Shortcuts** or remove `keybindings` from `config.json`.

If two actions share the same binding, the action listed first in Nori's binding resolution order wins. Shortcuts work regardless of keyboard layout because they are matched by canonical key positions/characters (e.g. `Ctrl+C` works on non-US layouts too).

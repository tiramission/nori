export interface LeafNode {
  type: "leaf";
  paneId: string;
  sessionId: number;
  profileId: string;
  cwd?: string;
}

export interface SplitBranch {
  type: "split";
  id: string;
  dir: "row" | "column";
  ratio: number;
  first: TreeNode;
  second: TreeNode;
}

export type TreeNode = LeafNode | SplitBranch;

export interface Profile {
  id: string;
  name: string;
  command: string;
  args: string[];
  cwd: string | null;
  env: Record<string, string>;
  encoding: string;
  icon: string;
}

export interface AppConfig {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  theme: string;
  cursorStyle: string;
  cursorBlink: boolean;
  profiles: Profile[];
  defaultProfileId: string;
  scrollbackLines: number;
  confirmCloseActive: boolean;
  pasteConfirmMultiline: boolean;
  bracketedPaste: boolean;
  smartCtrlC: boolean;
  smartCtrlV: boolean;
  restoreSession: boolean;
  welcomeDismissed: boolean;
  autoCheckUpdates: boolean;
  updateChannel: string;
  updateMirrorUrl: string;
  /** Legacy compatibility field; NSH 0.12 has no numeric whole-window alpha. */
  windowOpacity: number;
  /** Window background material: "solid" (default), "mica" or "mica-alt". */
  windowBackdrop: string;
  /** Opacity (0–1) of the theme terminal background layered over window material; default 0.5. */
  materialOverlayOpacity?: number;
  /** OSC 52 clipboard write policy: "allow" (default) or "deny". */
  clipboardWrite?: string;
  keybindings: Record<string, string>;
  maxWindows?: number;
  workspaceTemplates?: WorkspaceTemplate[];
  quakeEnabled?: boolean;
  quakeHotkey?: string;
  quakeHeightPercent?: number;
  quakeFullWidth?: boolean;
  quakeHideOnBlur?: boolean;
  /** Master window: show the workspace + remote-hosts sidebar (default true; narrow auto-hides). */
  sidebarVisible?: boolean;
  /** SSH host book (Phase 1: system OpenSSH client). Never stores passwords/keys. */
  sshHosts?: SshHost[];
  /** Opt-in PowerShell OSC 133 prompt integration (default off; never edits $PROFILE). */
  shellIntegration?: boolean;
}

export interface SshHost {
  id: string;
  name: string;
  host: string;
  user: string;
  port: number;
  identityFile: string;
  sshConfigAlias: string;
  group: string;
  note: string;
}

export interface SshState {
  available: boolean;
  sshExe: string;
  sshDir: string;
  configPath: string;
  configExists: boolean;
  knownHostsExists?: boolean;
  publicKeys: string[];
}

export interface ThemeDiagnostic {
  file: string;
  level: "warning" | "error";
  message: string;
}

export interface ThemeState {
  dir: string;
  builtinIds: string[];
  themes: Palette[];
  diagnostics: ThemeDiagnostic[];
}

export interface ExportBufferInfo {
  path: string;
  lines: number;
  bytes: number;
}

export interface TemplateTab {
  profileId: string;
  cwd?: string | null;
  panes: number;
  direction: "row" | "column";
}

export interface WorkspaceTemplate {
  id: string;
  name: string;
  tabs: TemplateTab[];
}

export type WindowBackdropChoice = "solid" | "mica" | "mica-alt";

export interface TerminalColors {
  background: string;
  foreground: string;
  cursor: string;
  cursorText: string;
  selection: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
}

export interface UiColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  elevated: string;
  hover: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  danger: string;
  warning: string;
  success: string;
}

export interface Palette {
  id: string;
  name: string;
  appearance: string;
  terminal: TerminalColors;
  ui: UiColors;
}

export interface ConfigState {
  config: AppConfig;
  warning: string | null;
  paths: {
    configFile: string;
    sessionFile: string;
    dataDir: string;
    logsDir: string;
    installedDataDir: string;
  };
  portable: boolean;
  msix: boolean;
  version: string;
  systemDark: boolean;
  /** Windows 11 build 22621+ where NSH's system window backdrops are available. */
  backdropSupported: boolean;
}

export interface MetaInfo {
  exists: boolean;
  id?: number;
  title?: string;
  cwd?: string;
  running: boolean;
  exitCode: number;
  cols?: number;
  rows?: number;
  hasChild?: boolean;
  bracketedPaste?: boolean;
  mouseMode?: boolean;
  cursorVisible?: boolean;
  cursorShape?: string;
  cursorCol?: number;
  cursorRow?: number;
  scrollOffset?: number;
  scrollbackLen?: number;
  usingAlt?: boolean;
  outputBytes?: number;
  lastExitCode?: number | null;
  synchronizedOutput?: boolean;
  encoding?: string;
  transport?: string;
  profileId?: string;
  profileName?: string;
}

export interface UpdateInfo {
  status: string;
  currentVersion: string;
  latestVersion: string | null;
  notes: string;
  progress: number;
  error: string | null;
  channel: string;
  manual?: boolean;
}

export interface TabModel {
  key: string;
  title: string;
  customTitle?: string;
  profileId: string;
  tree: TreeNode;
  activePaneId: string;
  cwd: string;
}

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  shortcut?: string;
  group: string;
}

export function collectLeaves(node: TreeNode | null | undefined): LeafNode[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  return [...collectLeaves(node.first), ...collectLeaves(node.second)];
}

export function findLeaf(node: TreeNode, paneId: string): LeafNode | null {
  if (node.type === "leaf") return node.paneId === paneId ? node : null;
  return findLeaf(node.first, paneId) ?? findLeaf(node.second, paneId);
}

export function shortCwd(cwd: string | undefined): string {
  if (!cwd) return "~";
  const norm = cwd.replace(/\//g, "\\").replace(/\\+$/, "");
  if (/^[A-Za-z]:$/.test(norm)) return norm + "\\";
  const parts = norm.split("\\").filter(Boolean);
  if (parts.length === 0) return norm || "~";
  const last = parts[parts.length - 1];
  if (/^[A-Za-z]:$/.test(last)) return last + "\\";
  return last || norm;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Chinese-first display label for a session transport kind reported by Rust. */
export function transportLabel(kind: string | undefined): string {
  if (!kind) return "—";
  if (kind === "conpty") return "ConPTY";
  if (kind === "pipe-fallback") return "管道后备";
  return kind;
}

/** Human-readable encoding label for status bar / metadata display. */
export function encodingLabel(enc: string | undefined): string {
  const k = (enc || "utf8").toLowerCase();
  if (k === "utf8" || k === "utf-8") return "UTF-8";
  if (k === "gbk") return "GBK";
  if (k === "auto") return "自动";
  return enc || "UTF-8";
}

/** Canonicalizes user-typed profile encoding input; returns null when unsupported. */
export function normalizeEncodingInput(input: string): "utf8" | "gbk" | "auto" | null {
  const k = input.trim().toLowerCase();
  if (!k) return "utf8";
  if (k === "utf8" || k === "utf-8" || k === "65001") return "utf8";
  if (k === "gbk" || k === "gb2312" || k === "cp936" || k === "936") return "gbk";
  if (k === "auto") return "auto";
  return null;
}

/** Splits a command-line argument string, honoring single/double quotes (basic Windows rules). */
export function splitArgs(input: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: '"' | "'" | null = null;
  let hasToken = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && i + 1 < input.length && (input[i + 1] === '"' || input[i + 1] === "\\")) {
        cur += input[++i];
      } else {
        cur += ch;
      }
      hasToken = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        out.push(cur);
        cur = "";
        hasToken = false;
      }
    } else {
      cur += ch;
      hasToken = true;
    }
  }
  if (hasToken) out.push(cur);
  return out;
}

/** Converts an NSH KeyEvent into a canonical keymap string like `ctrl+shift+p` ("" if pure modifier). */
export function canonicalKeystroke(e: {
  key: string;
  code: string;
  modifiers: { control: boolean; shift: boolean; alt: boolean; platform: boolean };
}): string {
  const m = e.modifiers;
  const raw = e.key;
  if (raw === "Control" || raw === "Shift" || raw === "Alt" || raw === "Meta") return "";
  let base = raw.toLowerCase();
  const namedMap: Record<string, string> = {
    arrowup: "up",
    arrowdown: "down",
    arrowleft: "left",
    arrowright: "right",
    esc: "escape",
    " ": "space",
    "=": "equal",
    "+": "plus",
    "-": "minus",
    ",": "comma",
  };
  base = namedMap[base] ?? base;
  if (e.code === "Equal") base = "=";
  if (e.code === "Minus") base = "-";
  const parts: string[] = [];
  if (m.control) parts.push("ctrl");
  if (m.alt) parts.push("alt");
  if (m.shift) parts.push("shift");
  if (m.platform) parts.push("mod");
  parts.push(base);
  return normalizeKeystrokeString(parts.join("+"));
}

/** Normalizes keystroke notation (modifier order, aliases `=`/`equal`, `-`/`minus`, `arrow*`/`dir`) for comparison. */
export function normalizeKeystrokeString(s: string): string {
  const tokens = s
    .toLowerCase()
    .replace(/arrow/g, "")
    .split("+")
    .map((x) => x.trim())
    .filter(Boolean);
  const mods = new Set<string>();
  let key = "";
  for (const t of tokens) {
    if (t === "ctrl" || t === "control" || t === "mod" || t === "cmdorctrl") mods.add("ctrl");
    else if (t === "shift") mods.add("shift");
    else if (t === "alt" || t === "option") mods.add("alt");
    else if (t === "meta" || t === "win" || t === "cmd" || t === "command") mods.add("meta");
    else key = t;
  }
  if (key === "=" || key === "plus") key = "equal";
  if (key === "-" || key === "_") key = "minus";
  if (key === "esc") key = "escape";
  if (key === "") key = "space";
  const out: string[] = [];
  if (mods.has("ctrl")) out.push("ctrl");
  if (mods.has("alt")) out.push("alt");
  if (mods.has("shift")) out.push("shift");
  if (mods.has("meta")) out.push("meta");
  out.push(key);
  return out.join("+");
}

/** Pretty Windows-style shortcut label (`ctrl+shift+p` -> `Ctrl+Shift+P`). */
export function shortcutLabel(ks: string | undefined): string {
  if (!ks) return "";
  return ks
    .split("+")
    .map((p) => {
      const map: Record<string, string> = {
        ctrl: "Ctrl",
        shift: "Shift",
        alt: "Alt",
        mod: "Ctrl",
        tab: "Tab",
        enter: "Enter",
        escape: "Esc",
        space: "Space",
        up: "↑",
        down: "↓",
        left: "←",
        right: "→",
        equal: "=",
        minus: "-",
      };
      return map[p] ?? (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1));
    })
    .join("+");
}

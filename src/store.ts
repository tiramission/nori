import { Clipboard, colorScheme, computed, setColorScheme, signal } from "nsh";
import { Application, GlobalShortcut, Tray, Window, currentWindow, displays, focusedWindow } from "nsh/desktop";
import type { Signal } from "nsh";
import type { WindowMode, WindowRef } from "nsh/desktop";
import { Term } from "nori-native";
import type {
  AppConfig,
  CommandItem,
  ConfigState,
  ExportBufferInfo,
  LeafNode,
  MetaInfo,
  Palette,
  Profile,
  SshHost,
  SshState,
  TabModel,
  TemplateTab,
  ThemeDiagnostic,
  ThemeState,
  TreeNode,
  UpdateInfo,
  WindowBackdropChoice,
  WorkspaceTemplate,
} from "./types";
import { canonicalKeystroke, clamp, collectLeaves, findLeaf, normalizeKeystrokeString, shortCwd } from "./types";

function safeParse<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function fallbackProfile(): Profile {
  return {
    id: "cmd",
    name: "Command Prompt",
    command: "cmd.exe",
    args: [],
    cwd: null,
    env: {},
    encoding: "auto",
    icon: "cmd",
  };
}

/** Mirrors `default_keybindings()` in ext/nori-native/src/config.rs (used for fallback + reset). */
export const DEFAULT_KEYBINDINGS: Record<string, string> = {
  newTab: "ctrl+shift+t",
  closePane: "ctrl+shift+w",
  closeTab: "ctrl+shift+f4",
  splitRight: "ctrl+shift+d",
  splitDown: "alt+shift+d",
  commandPalette: "ctrl+shift+p",
  search: "ctrl+f",
  copy: "ctrl+shift+c",
  paste: "ctrl+shift+v",
  nextTab: "ctrl+tab",
  prevTab: "ctrl+shift+tab",
  focusLeft: "alt+left",
  focusRight: "alt+right",
  focusUp: "alt+up",
  focusDown: "alt+down",
  settings: "ctrl+alt+s",
  zoomIn: "ctrl+equal",
  zoomOut: "ctrl+minus",
  zoomReset: "ctrl+0",
  toggleFullscreen: "alt+enter",
  toggleSidebar: "ctrl+shift+b",
  previousPrompt: "ctrl+shift+up",
  nextPrompt: "ctrl+shift+down",
};

function loadInitialConfig(): ConfigState {
  try {
    return JSON.parse(Term.loadConfigStateJson()) as ConfigState;
  } catch {
    const fb: AppConfig = {
      fontFamily: "Cascadia Mono, JetBrains Mono, Consolas, Microsoft YaHei, Segoe UI Emoji, monospace",
      fontSize: 14,
      lineHeight: 1.25,
      theme: "system",
      cursorStyle: "block",
      cursorBlink: true,
      profiles: [fallbackProfile()],
      defaultProfileId: "cmd",
      scrollbackLines: 10000,
      confirmCloseActive: true,
      pasteConfirmMultiline: true,
      bracketedPaste: true,
      smartCtrlC: true,
      smartCtrlV: true,
      restoreSession: true,
      welcomeDismissed: false,
      autoCheckUpdates: true,
      updateChannel: "stable",
      updateMirrorUrl: "",
      windowOpacity: 1.0,
      windowBackdrop: "solid",
      materialOverlayOpacity: 0.5,
      clipboardWrite: "allow",
      keybindings: { ...DEFAULT_KEYBINDINGS },
      maxWindows: 8,
      workspaceTemplates: [],
      quakeEnabled: false,
      quakeHotkey: "Ctrl+`",
      quakeHeightPercent: 45,
      quakeFullWidth: true,
      quakeHideOnBlur: true,
      sidebarVisible: true,
      sshHosts: [],
      shellIntegration: false,
    };
    return {
      config: fb,
      warning: null,
      paths: { configFile: "", sessionFile: "", dataDir: "", logsDir: "", installedDataDir: "" },
      portable: false,
      msix: false,
      version: "0.4.4",
      systemDark: true,
      backdropSupported: true,
    };
  }
}

const initialCs = loadInitialConfig();
export const configState = signal<ConfigState>(initialCs);
export const config = computed(() => configState().config);
export const appVersion = initialCs.version || "0.4.4";

const BUILTIN_THEME_IDS = [
  "nori-aurora",
  "nori-paper",
  "tokyo-night",
  "dracula",
  "catppuccin-mocha",
  "solarized-dark",
  "solarized-light",
  "github-light",
];

function loadInitialThemeState(): ThemeState {
  const fromThemes = safeParse<ThemeState | null>(Term.themesStateJson(), null);
  if (fromThemes && Array.isArray(fromThemes.themes) && fromThemes.themes.length > 0) {
    return {
      dir: fromThemes.dir || "",
      builtinIds: Array.isArray(fromThemes.builtinIds) ? fromThemes.builtinIds : BUILTIN_THEME_IDS,
      themes: fromThemes.themes,
      diagnostics: Array.isArray(fromThemes.diagnostics) ? fromThemes.diagnostics : [],
    };
  }
  return {
    dir: "",
    builtinIds: BUILTIN_THEME_IDS,
    themes: safeParse<Palette[]>(Term.palettesJson(), []),
    diagnostics: [],
  };
}

/** Live theme registry: bundled themes + hot-loaded `themes/*.json` and diagnostics. */
export const themeState = signal<ThemeState>(loadInitialThemeState());
export const themeDiagnostics = computed<ThemeDiagnostic[]>(() => themeState().diagnostics ?? []);

/** All palettes (bundled first, then custom themes). Reactive so theme hot reload re-renders the UI. */
export function allPalettes(): Palette[] {
  const list = themeState().themes ?? [];
  if (list.length > 0) return list;
  const fallback = safeParse<Palette[]>(Term.palettesJson(), []);
  if (fallback.length > 0) themeState.set({ ...themeState(), themes: fallback });
  return fallback;
}

export function paletteById(id: string): Palette | undefined {
  return allPalettes().find((p) => p.id === id);
}

export const palette = computed<Palette>(() => {
  const th = config().theme;
  const list = allPalettes();
  if (!th || th === "system") {
    return (
      list.find((p) => p.id === (colorScheme() === "light" ? "nori-paper" : "nori-aurora")) ||
      list[0]
    );
  }
  return list.find((p) => p.id === th) || list[0];
});

export const ui = computed(() => palette().ui);
export const termColors = computed(() => palette().terminal);

/** Normalize the persisted window backdrop setting to one of the supported choices. */
export function normalizeWindowBackdrop(value: unknown): WindowBackdropChoice {
  const s = String(value ?? "").trim().toLowerCase();
  if (s === "mica") return "mica";
  if (s === "mica-alt" || s === "mica_alt" || s === "micaalt") return "mica-alt";
  return "solid";
}

export const windowBackdropChoice = computed<WindowBackdropChoice>(() =>
  normalizeWindowBackdrop(config().windowBackdrop)
);
export const backdropSupported = computed(() => configState().backdropSupported !== false);

export type WindowBackdropAttr = "none" | "window" | "sidebar";

function targetWindowBackdropAttr(cs: ConfigState): WindowBackdropAttr {
  if (cs.backdropSupported === false) return "none";
  const choice = normalizeWindowBackdrop(cs.config.windowBackdrop);
  if (choice === "mica-alt") return "sidebar";
  if (choice === "mica") return "window";
  return "none";
}

const initialBackdropAttr = targetWindowBackdropAttr(initialCs);
/** NSH `<Window backdrop>` attribute currently applied to the native window. */
export const windowBackdropAttr = signal<WindowBackdropAttr>(initialBackdropAttr);
/** True while translucent material surfaces are shown. */
export const materialActive = signal<boolean>(initialBackdropAttr !== "none");
/** Opacity (0–1) of the theme terminal background layered over the material; default 0.5. */
export const materialOverlayOpacity = computed<number>(() => {
  const n = Number(config().materialOverlayOpacity);
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0.5;
});
let backdropTransitionTimer: ReturnType<typeof setTimeout> | undefined;

/** Push the current backdrop attribute to every open native window, so
 * windows opened imperatively (Quake, secondary windows) and the main window
 * always follow material settings immediately. */
function applyNativeBackdrop(attr: WindowBackdropAttr): void {
  for (const w of windowRefs.values()) {
    try { w.set({ backdrop: attr }); } catch { /* window closed */ }
  }
}

function setWindowBackdropAttr(attr: WindowBackdropAttr): void {
  if (windowBackdropAttr() === attr) return;
  windowBackdropAttr.set(attr);
  applyNativeBackdrop(attr);
}

/**
 * Apply a material change in two steps so the window never flashes:
 * - solid → material: attach the DWM backdrop while surfaces are still opaque,
 *   then make surfaces translucent after the host has painted the backdrop.
 * - material → solid: repaint opaque surfaces first, then remove the backdrop.
 * NSH clears a composed window to opaque as soon as its backdrop drops to none,
 * so updating both in the same tick shows one unstyled/black frame.
 */
function applyWindowBackdropTarget(target: WindowBackdropAttr): void {
  if (backdropTransitionTimer) {
    clearTimeout(backdropTransitionTimer);
    backdropTransitionTimer = undefined;
  }
  if (target !== "none") {
    if (windowBackdropAttr() !== target) setWindowBackdropAttr(target);
    if (!materialActive()) {
      backdropTransitionTimer = setTimeout(() => {
        backdropTransitionTimer = undefined;
        materialActive.set(true);
      }, 60);
    }
    return;
  }
  const wasMaterial = materialActive();
  if (wasMaterial) materialActive.set(false);
  if (windowBackdropAttr() !== "none") {
    if (wasMaterial) {
      backdropTransitionTimer = setTimeout(() => {
        backdropTransitionTimer = undefined;
        setWindowBackdropAttr("none");
      }, 60);
    } else {
      setWindowBackdropAttr("none");
    }
  }
}

/** Stage the window backdrop after configState changed (safe to call at any time). */
export function syncWindowBackdrop(cs: ConfigState = configState()): void {
  applyWindowBackdropTarget(targetWindowBackdropAttr(cs));
}

export interface Workspace {
  id: string;
  tabs: Signal<TabModel[]>;
  activeTabKey: Signal<string>;
  viewMode: Signal<"terminal" | "settings" | "about">;
  commandOpen: Signal<boolean>;
  commandQuery: Signal<string>;
  searchOpen: Signal<boolean>;
  searchQuery: Signal<string>;
  searchCase: Signal<boolean>;
  searchInfo: Signal<{ count: number; activeIndex: number }>;
  toastMessage: Signal<string>;
  toastTone: Signal<ToastTone>;
  confirmClose: Signal<{ kind: "pane" | "tab" | "window" | "template"; tabKey: string; paneId?: string; windowId?: string; templateId?: string } | null>;
  pasteGuard: Signal<{ sessionId: number; lines: number; preview: string } | null>;
  imeState: Signal<{ paneId: string; text: string } | null>;
  focusNonce: Signal<number>;
  settingsTab: Signal<string>;
  windowFocused: Signal<boolean>;
  windowFullScreen: Signal<boolean>;
  linkConfirm: Signal<{ url: string } | null>;
  winWidth: Signal<number>;
  winHeight: Signal<number>;
  winMode: Signal<WindowMode>;
}

export type ToastTone = "info" | "success" | "warning" | "error";

const workspaces = new Map<string, Workspace>();
const windowRefs = new Map<string, WindowRef>();
let activeWindowId = "main";
let nextWindowNum = 2;
let windowFactory: ((id: string) => unknown) | null = null;
let savedWindowsToReopen: Array<{ id: string; activeTabKey?: string; tabs?: Array<{ profileId?: string; cwd?: string; tree?: TreeNode; key?: string; activePaneId?: string }> }> = [];
let suppressRestoreWindows = false;

function newWorkspace(id: string): Workspace {
  return {
    id,
    tabs: signal<TabModel[]>([]),
    activeTabKey: signal<string>(""),
    viewMode: signal<"terminal" | "settings" | "about">("terminal"),
    commandOpen: signal<boolean>(false),
    commandQuery: signal<string>(""),
    searchOpen: signal<boolean>(false),
    searchQuery: signal<string>(""),
    searchCase: signal<boolean>(false),
    searchInfo: signal<{ count: number; activeIndex: number }>({ count: 0, activeIndex: 0 }),
    toastMessage: signal<string>(""),
    toastTone: signal<ToastTone>("info"),
    confirmClose: signal<{ kind: "pane" | "tab" | "window" | "template"; tabKey: string; paneId?: string; windowId?: string; templateId?: string } | null>(null),
    pasteGuard: signal<{ sessionId: number; lines: number; preview: string } | null>(null),
    imeState: signal<{ paneId: string; text: string } | null>(null),
    focusNonce: signal<number>(0),
    settingsTab: signal<string>("appearance"),
    windowFocused: signal<boolean>(true),
    windowFullScreen: signal<boolean>(false),
    linkConfirm: signal<{ url: string } | null>(null),
    winWidth: signal<number>(1240),
    winHeight: signal<number>(780),
    winMode: signal<WindowMode>("normal"),
  };
}

function ensureWorkspace(id: string): Workspace {
  let w = workspaces.get(id);
  if (!w) {
    w = newWorkspace(id);
    workspaces.set(id, w);
  }
  return w;
}

/** The window whose store state a read/write addresses: the rendering window first, then the active/focused window. */
export function resolveWorkspaceId(): string {
  try {
    const w = currentWindow();
    if (w && w.id && workspaces.has(w.id)) return w.id;
  } catch { /* event handler / timer: fall through */ }
  if (workspaces.has(activeWindowId)) return activeWindowId;
  try {
    const f = focusedWindow();
    if (f && f.id && workspaces.has(f.id)) return f.id;
  } catch { /* no focused window */ }
  if (workspaces.has("main")) return "main";
  let first = "";
  for (const k of workspaces.keys()) { if (!first) first = k; }
  return first || "main";
}

export function currentStoreWindowId(): string {
  return resolveWorkspaceId();
}

export function setActiveWindowId(id: string): void {
  if (workspaces.has(id)) activeWindowId = id;
}

export function workspaceIds(): string[] {
  return Array.from(workspaces.keys()).filter((id) => id !== "quake");
}

/** All workspaces including the utility quake dropdown (internal iteration). */
export function allWorkspaceIds(): string[] {
  return Array.from(workspaces.keys());
}

export function withWindow<T>(id: string, fn: () => T): T {
  const prev = activeWindowId;
  if (workspaces.has(id)) activeWindowId = id;
  try {
    return fn();
  } finally {
    activeWindowId = prev;
  }
}

function ws(): Workspace {
  return workspaces.get(resolveWorkspaceId()) ?? ensureWorkspace("main");
}

function boundSignal<T>(pick: (w: Workspace) => Signal<T>): Signal<T> {
  const fn = (() => pick(ws())()) as Signal<T>;
  fn.set = (value: T) => pick(ws()).set(value);
  fn.update = (update: (value: T) => T) => pick(ws()).update(update);
  return fn;
}

export const tabs = boundSignal<TabModel[]>((w) => w.tabs);
export const activeTabKey = boundSignal<string>((w) => w.activeTabKey);
export const viewMode = boundSignal<"terminal" | "settings" | "about">((w) => w.viewMode);
export const commandOpen = boundSignal<boolean>((w) => w.commandOpen);
export const commandQuery = boundSignal<string>((w) => w.commandQuery);
export const searchOpen = boundSignal<boolean>((w) => w.searchOpen);
export const searchQuery = boundSignal<string>((w) => w.searchQuery);
export const searchCase = boundSignal<boolean>((w) => w.searchCase);
export const searchInfo = boundSignal<{ count: number; activeIndex: number }>((w) => w.searchInfo);
export const toastMessage = boundSignal<string>((w) => w.toastMessage);
export const toastTone = boundSignal<ToastTone>((w) => w.toastTone);
export const confirmClose = boundSignal<{ kind: "pane" | "tab" | "window" | "template"; tabKey: string; paneId?: string; windowId?: string; templateId?: string } | null>((w) => w.confirmClose);
export const pasteGuard = boundSignal<{ sessionId: number; lines: number; preview: string } | null>((w) => w.pasteGuard);
export const imeState = boundSignal<{ paneId: string; text: string } | null>((w) => w.imeState);
export const focusNonce = boundSignal<number>((w) => w.focusNonce);
export const settingsTab = boundSignal<string>((w) => w.settingsTab);
export const windowFocused = boundSignal<boolean>((w) => w.windowFocused);
export const windowFullScreen = boundSignal<boolean>((w) => w.windowFullScreen);
export const linkConfirm = boundSignal<{ url: string } | null>((w) => w.linkConfirm);
export const winWidth = boundSignal<number>((w) => w.winWidth);
export const winHeight = boundSignal<number>((w) => w.winHeight);
export const winMode = boundSignal<WindowMode>((w) => w.winMode);

export const metas = signal<Record<number, MetaInfo>>({});
export const updateState = signal<UpdateInfo>({
  status: "idle",
  currentVersion: appVersion,
  latestVersion: null,
  notes: "",
  progress: 0,
  error: null,
  channel: "portable",
});
export const explorerMenu = signal<boolean>(false);
export const configNotice = signal<string>("");
/** Quick-connect dialog visibility (SSH Phase 1). */
export const sshQuickConnectOpen = signal<boolean>(false);

/** Quake-style dropdown window state (opt-in, default off). */
export const quakeVisible = signal<boolean>(false);
/** Timestamp of the last automatic hide-on-blur, used to disambiguate the Settings button click. */
let quakeAutoHiddenAt = 0;
export const quakeStatus = signal<"off" | "registering" | "registered" | "failed" | "unsupported">("off");
export const quakeStatusDetail = signal<string>("");
let quakeHotkeyActive = "";
let quakeGeneration = 0;

function quakeWorkArea(): { x: number; y: number; width: number; height: number } {
  let vb: { origin?: { x: number; y: number }; size?: { width: number; height: number } } | undefined;
  try {
    const f = focusedWindow();
    const d = f?.state()?.display ?? displays()[0];
    vb = d?.visibleBounds;
  } catch { /* fall back to primary display */ }
  if (!vb) {
    try { vb = displays()[0]?.visibleBounds; } catch { /* no display info */ }
  }
  const x = vb?.origin?.x ?? 0;
  const y = vb?.origin?.y ?? 0;
  const width = vb?.size?.width ?? 1280;
  const height = vb?.size?.height ?? 720;
  return { x, y, width, height };
}

export function quakeTargetBounds(): { x: number; y: number; width: number; height: number } {
  const area = quakeWorkArea();
  const cfg = config();
  const pct = clamp(Number(cfg.quakeHeightPercent ?? 45), 25, 90);
  const h = Math.max(220, Math.round(area.height * pct / 100));
  const full = cfg.quakeFullWidth !== false;
  const w = full ? area.width : Math.round(area.width * 0.7);
  const x = area.x + Math.round((area.width - w) / 2);
  return { x, y: area.y, width: w, height: Math.min(h, area.height) };
}

function ensureQuakeWindow(): WindowRef | null {
  const existing = windowRefs.get("quake");
  if (existing) return existing;
  if (!windowFactory) return null;
  ensureWorkspace("quake");
  const w = workspaces.get("quake")!;
  if (w.tabs().length === 0) {
    withWindow("quake", () => {
      const t = makeTab(config().defaultProfileId, undefined);
      if (t) {
        tabs.set([t]);
        activeTabKey.set(t.key);
      }
    });
  }
  const area = quakeWorkArea();
  const b = quakeTargetBounds();
  try {
    const ref = Window.open((windowFactory as (id: string) => never)("quake"), {
      id: "quake",
      kind: "panel",
      title: "Nori Quake",
      titleBar: { style: "hidden", height: 0, controls: "app" },
      frame: "none",
      closeOnPress: false,
      closeOnBlur: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      taskbar: false,
      activate: true,
      // NSH only creates the DWM composition surface when the window opens:
      // `panel` windows are not composed by default, so a Quake created while
      // the material setting is "solid" could never show a backdrop added later.
      // Always opt into composition; the opaque root View covers it in solid mode.
      transparent: true,
      defaultPosition: { x: b.x, y: b.y },
      defaultSize: { width: b.width, height: b.height },
      backdrop: windowBackdropAttr(),
    } as never);
    registerWindowRef("quake", ref);
    return ref;
  } catch (err) {
    quakeStatusDetail.set(String(err));
    return null;
  }
}

export function positionQuakeWindow(): void {
  const w = windowRefs.get("quake");
  if (!w) return;
  const b = quakeTargetBounds();
  try {
    w.setBounds({ origin: { x: b.x, y: b.y }, size: { width: b.width, height: b.height } });
  } catch { /* window closed */ }
}

export function showQuakeWindow(): void {
  quakeAutoHiddenAt = 0;
  const w = ensureQuakeWindow();
  if (!w) return;
  positionQuakeWindow();
  try {
    w.show();
    w.focus();
    quakeVisible.set(true);
    withWindow("quake", () => {
      viewMode.set("terminal");
      focusNonce.update((n) => n + 1);
    });
  } catch { /* ignore */ }
}

export function hideQuakeWindow(reason: "user" | "blur" = "user"): void {
  quakeAutoHiddenAt = reason === "blur" ? Date.now() : 0;
  const w = windowRefs.get("quake");
  quakeVisible.set(false);
  if (!w) return;
  try { w.hide(); } catch { /* ignore */ }
}

/**
 * Settings → "收起 Quake 窗口 / 测试呼出 Quake 窗口" button.
 *
 * Clicking the button in the main window moves focus away from Quake before
 * onPress runs. With quakeHideOnBlur on (the default), that focus change has
 * already auto-hidden the panel, so a plain visibility toggle would read
 * "hidden" and show it again — the click meant to collapse Quake looked like
 * it did nothing. If the panel was auto-hidden by this very click, consume
 * that event and stay hidden; the next click opens Quake as expected.
 */
export function toggleQuakeFromSettings(): void {
  const w = windowRefs.get("quake");
  let visible = quakeVisible();
  try {
    const st = w?.state();
    if (st) visible = st.visible;
  } catch { /* use tracked visibility */ }
  if (visible) {
    hideQuakeWindow();
    return;
  }
  if (quakeAutoHiddenAt && Date.now() - quakeAutoHiddenAt < 1200) {
    quakeAutoHiddenAt = 0;
    return;
  }
  showQuakeWindow();
}

export function toggleQuakeWindow(): void {
  const w = windowRefs.get("quake");
  if (!w) {
    showQuakeWindow();
    return;
  }
  try {
    // Use visibility only: clicking the Settings test button (or any other
    // window) moves focus away from the Quake panel, so requiring focus here
    // made a visible Quake window impossible to dismiss from Settings.
    const st = w.state();
    const visible = st ? st.visible : quakeVisible();
    if (visible) hideQuakeWindow();
    else showQuakeWindow();
  } catch {
    if (quakeVisible()) hideQuakeWindow();
    else showQuakeWindow();
  }
}

/** Close and reset the Quake panel after every shell in it exited (typing `exit`). */
function closeQuakeAfterExit(): void {
  quakeAutoHiddenAt = 0;
  quakeVisible.set(false);
  const w = windowRefs.get("quake");
  windowRefs.delete("quake");
  const ws = workspaces.get("quake");
  if (ws) {
    for (const t of ws.tabs()) {
      for (const l of collectLeaves(t.tree)) {
        try { Term.closeSession(l.sessionId); } catch { /* already gone */ }
      }
    }
    workspaces.delete("quake");
  }
  if (w) {
    try { w.close(); } catch { /* already closed */ }
  }
}

/** (Re)register the global Quake hotkey from config. Called from an effect in App. */
export function syncQuakeShortcut(): void {
  const cfg = config();
  const enabled = !!cfg.quakeEnabled;
  const combo = (cfg.quakeHotkey || "Ctrl+`").trim();
  const gen = ++quakeGeneration;
  if (!enabled) {
    if (quakeHotkeyActive) {
      try { GlobalShortcut.unregister(quakeHotkeyActive); } catch { /* ignore */ }
      quakeHotkeyActive = "";
    }
    quakeStatus.set("off");
    quakeStatusDetail.set("");
    hideQuakeWindow();
    const w = windowRefs.get("quake");
    if (w) {
      try { w.close(); } catch { /* ignore */ }
    }
    windowRefs.delete("quake");
    workspaces.delete("quake");
    return;
  }
  const register = async () => {
    if (quakeHotkeyActive === combo && quakeStatus() === "registered") return;
    if (quakeHotkeyActive) {
      try { GlobalShortcut.unregister(quakeHotkeyActive); } catch { /* ignore */ }
      quakeHotkeyActive = "";
    }
    quakeStatus.set("registering");
    quakeStatusDetail.set(combo);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ok = await Promise.race<boolean>([
        GlobalShortcut.register(combo, () => toggleQuakeWindow()),
        new Promise<boolean>((_, reject) => {
          timer = setTimeout(() => reject(new Error("快捷键注册超时（2.5 秒）")), 2500);
        }),
      ]);
      if (timer) clearTimeout(timer);
      if (gen !== quakeGeneration) {
        try { GlobalShortcut.unregister(combo); } catch { /* stale */ }
        return;
      }
      if (ok) {
        quakeHotkeyActive = combo;
        quakeStatus.set("registered");
        quakeStatusDetail.set(combo);
      } else {
        quakeStatus.set("failed");
        quakeStatusDetail.set(`快捷键 ${combo} 不可用或已被其他程序占用`);
      }
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (gen === quakeGeneration) {
        quakeStatus.set("failed");
        quakeStatusDetail.set(String(err));
        try { GlobalShortcut.unregister(combo); } catch { /* ignore */ }
      }
    }
  };
  void register();
}

let nextTabNum = 1;
let nextPaneNum = 1;
let booted = false;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let lastPersistMs = 0;

export function showToast(msg: string, tone: ToastTone = "info"): void {
  const winId = resolveWorkspaceId();
  withWindow(winId, () => {
    toastMessage.set(msg);
    toastTone.set(tone);
  });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = undefined;
    withWindow(winId, () => {
      toastMessage.set("");
      toastTone.set("info");
    });
  }, 3200);
}

export function activeTab(): TabModel | undefined {
  const k = activeTabKey();
  return tabs().find((t) => t.key === k) ?? tabs()[0];
}

export function activeSessionId(): number | null {
  const t = activeTab();
  if (!t) return null;
  const leaf = findLeaf(t.tree, t.activePaneId) ?? collectLeaves(t.tree)[0];
  return leaf ? leaf.sessionId : null;
}

export function activePaneLeaf(): LeafNode | null {
  const t = activeTab();
  if (!t) return null;
  return findLeaf(t.tree, t.activePaneId) ?? collectLeaves(t.tree)[0] ?? null;
}

export function defaultProfile(): Profile {
  const c = config();
  const list = c.profiles && c.profiles.length > 0 ? c.profiles : [fallbackProfile()];
  return list.find((p) => p.id === c.defaultProfileId) ?? list[0];
}

export function profileFor(id: string | undefined): Profile {
  const list = config().profiles ?? [];
  return list.find((p) => p.id === id) ?? defaultProfile();
}

// ---- SSH host book (Phase 1: system OpenSSH client) ----

export function sshHosts(): SshHost[] {
  return config().sshHosts ?? [];
}

const transientSshHosts = new Map<string, SshHost>();

export function sshHostById(id: string): SshHost | undefined {
  return sshHosts().find((h) => h.id === id) ?? transientSshHosts.get(id);
}

export function isSshProfileId(id: string | undefined): boolean {
  return typeof id === "string" && id.startsWith("ssh:");
}

export function sshHostLabel(profileId: string | undefined): string {
  if (!isSshProfileId(profileId)) return "";
  const id = (profileId as string).slice(4);
  const h = sshHostById(id);
  if (!h) return id || "SSH";
  return h.name || h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host) || id;
}

export function sshStateSnapshot(): SshState {
  return safeParse<SshState>(Term.sshStateJson(), {
    available: false,
    sshExe: "",
    sshDir: "",
    configPath: "",
    configExists: false,
    publicKeys: [],
  });
}

export interface LaunchSpec {
  profile: Profile;
  /** Argument passed to `Term.createSession` / `splitTreeSplit`: profile id for local, JSON profile for SSH. */
  launchArg: string;
  /** Profile id stored in the leaf/tab (`ssh:<hostId>` for SSH, otherwise the local profile id). */
  leafProfileId: string;
  isSsh: boolean;
  sshHost?: SshHost;
}

/**
 * Resolve a UI profile id into a launch spec. `ssh:<hostId>` builds an ephemeral Profile from the
 * SSH host book via the native layer (argv array for ssh.exe, never a shell string); a missing
 * host or unavailable OpenSSH client falls back to the default local shell with a toast.
 */
export function resolveLaunchProfile(profileId: string | undefined, notify = true): LaunchSpec {
  const fallbackSpec = (): LaunchSpec => {
    const p = profileId ? profileFor(profileId) : defaultProfile();
    return { profile: p, launchArg: p.id, leafProfileId: p.id, isSsh: false };
  };
  if (!isSshProfileId(profileId)) return fallbackSpec();
  const id = (profileId as string).slice(4);
  const host = sshHostById(id);
  if (!host) {
    if (notify) showToast(`未找到 SSH 主机「${id}」，已回退到默认 Shell`, "warning");
    return fallbackSpec();
  }
  try {
    const raw = Term.sshProfileJson(JSON.stringify(host));
    const prof = safeParse<Profile | null>(raw, null);
    if (prof && prof.id && Array.isArray(prof.args)) {
      return {
        profile: prof,
        launchArg: JSON.stringify(prof),
        leafProfileId: `ssh:${host.id}`,
        isSsh: true,
        sshHost: host,
      };
    }
    if (notify) showToast("SSH 配置无效，已回退到默认 Shell", "error");
  } catch (err) {
    if (notify) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg || "无法启动 SSH 连接，已回退到默认 Shell", "error");
    }
  }
  return fallbackSpec();
}

export function persistWorkspace(force = false): void {
  if (!config().restoreSession && !force) return;
  const now = Date.now();
  if (!force && now - lastPersistMs < 350) return;
  lastPersistMs = now;
  try {
    const ids = workspaceIds().filter((id) => id === "main" || (workspaces.get(id)?.tabs().length ?? 0) > 0);
    const payload = {
      version: 2,
      windows: ids.map((id) => {
        const w = ensureWorkspace(id);
        return {
          id,
          activeTabKey: w.activeTabKey(),
          tabs: w.tabs().map((t) => ({
            key: t.key,
            profileId: t.profileId,
            title: t.title,
            cwd: t.cwd,
            tree: t.tree,
            activePaneId: t.activePaneId,
          })),
        };
      }),
    };
    Term.saveSession(JSON.stringify(payload));
  } catch {
    // Non-fatal: session restore is best-effort.
  }
}

function makeTreeForSession(paneId: string, sessionId: number, profile: Profile, cwd: string): TreeNode {
  return { type: "leaf", paneId, sessionId, profileId: profile.id, cwd };
}

function makeTab(profileId: string | undefined, cwd: string | undefined): TabModel | null {
  const launch = resolveLaunchProfile(profileId);
  const prof = launch.profile;
  const launchCwd = launch.isSsh
    ? (cwd ?? "").trim()
    : (cwd ?? "").trim() || Term.initialLaunchCwd() || prof.cwd || "";
  let sid = 0;
  try {
    sid = Term.createSession(100, 28, launch.launchArg, launchCwd, prof.encoding || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`无法启动 Shell「${prof.name}」：${msg}`, "error");
    return null;
  }
  const paneId = `p${nextPaneNum++}`;
  const tabKey = `t${nextTabNum++}`;
  const meta = safeParse<MetaInfo>(Term.metaJson(sid), { exists: true, running: true, exitCode: 0 });
  const effectiveCwd = meta.cwd || launchCwd;
  const tree: TreeNode = {
    type: "leaf",
    paneId,
    sessionId: sid,
    profileId: launch.leafProfileId,
    cwd: launch.isSsh ? effectiveCwd || undefined : effectiveCwd,
  };
  return {
    key: tabKey,
    title: launch.isSsh
      ? sshHostLabel(launch.leafProfileId)
      : effectiveCwd ? shortCwd(effectiveCwd) : prof.name,
    profileId: launch.leafProfileId,
    tree,
    activePaneId: paneId,
    cwd: effectiveCwd,
  };
}

export function newTab(profileId?: string, cwd?: string): TabModel | null {
  const t = makeTab(profileId, cwd);
  if (!t) return null;
  if (searchOpen()) closeSearchBar();
  cancelPasteGuardIfNotSession(collectLeaves(t.tree)[0]?.sessionId ?? null);
  tabs.update((list) => [...list, t]);
  activeTabKey.set(t.key);
  viewMode.set("terminal");
  commandOpen.set(false);
  focusNonce.update((n) => n + 1);
  persistWorkspace();
  return t;
}

export function reorderTab(fromKey: string, toKey: string): boolean {
  return reorderTabAt(fromKey, toKey, "before");
}

/** Move `fromKey` next to `targetKey` at the given edge (native drag-drop insertion line). */
export function reorderTabAt(fromKey: string, targetKey: string, side: "before" | "after"): boolean {
  if (fromKey === targetKey) return false;
  const list = tabs();
  if (!list.some((t) => t.key === fromKey) || !list.some((t) => t.key === targetKey)) return false;
  const next = list.slice();
  const fromIndex = next.findIndex((t) => t.key === fromKey);
  const [moved] = next.splice(fromIndex, 1);
  let insertAt = next.findIndex((t) => t.key === targetKey);
  if (insertAt < 0) return false;
  if (side === "after") insertAt += 1;
  next.splice(insertAt, 0, moved);
  if (next.every((t, i) => t.key === list[i].key)) return false;
  tabs.set(next);
  persistWorkspace(true);
  return true;
}

/** Move the active tab one slot left/right (keyboard-accessible reorder equivalent to dragging). */
export function moveActiveTab(delta: -1 | 1): boolean {
  const list = tabs();
  const key = activeTabKey();
  const index = list.findIndex((t) => t.key === key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= list.length) return false;
  return reorderTab(key, list[target].key);
}

export function newWindow(profileId?: string, cwd?: string): string | null {
  return openWindow({ profileId, cwd });
}

export function moveTabToNewWindow(tabKey?: string, fromWinId?: string): string | null {
  const source = fromWinId ?? resolveWorkspaceId();
  const sourceWorkspace = workspaces.get(source);
  const sourceTabs = sourceWorkspace ? sourceWorkspace.tabs() : tabs();
  const activeKey = sourceWorkspace ? sourceWorkspace.activeTabKey() : activeTabKey();
  const tab = tabKey ? sourceTabs.find((t) => t.key === tabKey) : sourceTabs.find((t) => t.key === activeKey);
  if (!tab) return null;
  if (workspaceIds().length >= windowQuota()) {
    showToast(`最多同时打开 ${windowQuota()} 个窗口`, "warning");
    return null;
  }
  return openWindow({ tabKey: tab.key, fromWindowId: source });
}

export function selectTab(tabKey: string): void {
  const next = tabs().find((t) => t.key === tabKey);
  if (!next) return;
  if (searchOpen()) closeSearchBar();
  cancelPasteGuardIfNotSession(findLeaf(next.tree, next.activePaneId)?.sessionId ?? null);
  activeTabKey.set(tabKey);
  viewMode.set("terminal");
  commandOpen.set(false);
  focusNonce.update((n) => n + 1);
  persistWorkspace();
}

export function stepTab(delta: number): void {
  const list = tabs();
  if (list.length < 2) return;
  const curKey = activeTabKey();
  const idx = list.findIndex((t) => t.key === curKey);
  const nextIdx = ((idx < 0 ? 0 : idx) + delta + list.length) % list.length;
  selectTab(list[nextIdx].key);
}

export function updateTabTreeSilent(tabKey: string, tree: TreeNode): void {
  const leaves = collectLeaves(tree);
  if (leaves.length === 0) return;
  tabs.update((list) =>
    list.map((t) => {
      if (t.key !== tabKey) return t;
      const fp = leaves.some((l) => l.paneId === t.activePaneId) ? t.activePaneId : leaves[0].paneId;
      return { ...t, tree, activePaneId: fp };
    })
  );
}

export function updateTabTree(tabKey: string, tree: TreeNode, focusPaneId?: string): void {
  const leaves = collectLeaves(tree);
  tabs.update((list) =>
    list.map((t) => {
      if (t.key !== tabKey) return t;
      const fp = focusPaneId && leaves.some((l) => l.paneId === focusPaneId)
        ? focusPaneId
        : t.activePaneId && leaves.some((l) => l.paneId === t.activePaneId)
          ? t.activePaneId
          : leaves[0]?.paneId ?? t.activePaneId;
      const profId = leaves.find((l) => l.paneId === fp)?.profileId ?? t.profileId;
      return { ...t, tree, activePaneId: fp, profileId: profId };
    })
  );
  focusNonce.update((n) => n + 1);
  persistWorkspace(true);
}

export function refreshMetas(): void {
  const ids: number[] = [];
  for (const w of workspaces.values()) {
    for (const t of w.tabs()) {
      for (const l of collectLeaves(t.tree)) ids.push(l.sessionId);
    }
  }
  const next: Record<number, MetaInfo> = {};
  for (const id of ids) {
    next[id] = safeParse<MetaInfo>(Term.metaJson(id), { exists: false, running: false, exitCode: -1 });
  }
  metas.set(next);
  // Quake is a transient drop-down: once its shell exits (`exit`, Ctrl+D or a
  // crash), close the panel and drop the workspace so the next hotkey press
  // starts a clean shell instead of showing the exited overlay.
  const quakeWs = workspaces.get("quake");
  if (quakeWs) {
    const leaves = quakeWs.tabs().flatMap((t) => collectLeaves(t.tree));
    if (leaves.length > 0 && leaves.every((l) => next[l.sessionId]?.exists && !next[l.sessionId]?.running)) {
      closeQuakeAfterExit();
    }
  }
}

export function splitPane(dir: "row" | "column", profileId?: string, cwdOverride?: string): void {
  const tab = activeTab();
  if (!tab) {
    newTab(profileId);
    return;
  }
  const curLeaf = findLeaf(tab.tree, tab.activePaneId) ?? collectLeaves(tab.tree)[0];
  const launch = resolveLaunchProfile(profileId ?? curLeaf?.profileId);
  const prof = launch.profile;
  const curMeta = curLeaf ? safeParse<MetaInfo>(Term.metaJson(curLeaf.sessionId), null as unknown as MetaInfo) : null;
  const cwd = launch.isSsh
    ? (cwdOverride ?? "").trim()
    : (cwdOverride ?? "").trim() || curMeta?.cwd || curLeaf?.cwd || tab.cwd || "";
  let sid = 0;
  try {
    sid = Term.createSession(80, 24, launch.launchArg, cwd, prof.encoding || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`分屏启动 Shell「${prof.name}」失败：${msg}`, "error");
    return;
  }
  const newTreeJson = Term.splitTreeSplit(JSON.stringify(tab.tree), curLeaf?.paneId ?? "", dir, launch.leafProfileId, sid, cwd);
  const parsed = safeParse<TreeNode | null>(newTreeJson, null);
  if (!parsed || (parsed as { error?: string }).error || !parsed.type) {
    Term.closeSession(sid);
    showToast("分屏失败：" + newTreeJson, "error");
    return;
  }
  const newTree = parsed as TreeNode;
  const oldIds = new Set(collectLeaves(tab.tree).map((l) => l.paneId));
  const added = collectLeaves(newTree).find((l) => !oldIds.has(l.paneId));
  cancelPasteGuardIfNotSession(sid);
  updateTabTree(tab.key, newTree, added?.paneId ?? curLeaf?.paneId);
  refreshMetas();
}

export function closeSessionWithGuard(sessionId: number): void {
  Term.closeSession(sessionId);
}

export function closePaneNow(tabKey: string, paneId: string): void {
  const tab = tabs().find((t) => t.key === tabKey);
  if (!tab) return;
  const target = findLeaf(tab.tree, paneId);
  if (target) {
    const g = pasteGuard();
    if (g && g.sessionId === target.sessionId) cancelPendingPaste();
  }
  const res = safeParse<{ tree: string; focusPaneId: string | null; removed: boolean }>(
    Term.splitTreeClose(JSON.stringify(tab.tree), paneId),
    { tree: "", focusPaneId: null, removed: false }
  );
  if (target) Term.closeSession(target.sessionId);

  if (!res.removed || !res.tree) {
    closeTabNow(tabKey);
    return;
  }
  const nextTree = safeParse<TreeNode | null>(res.tree, null);
  if (!nextTree || nextTree.type === undefined) {
    closeTabNow(tabKey);
    return;
  }
  const remaining = collectLeaves(nextTree);
  if (remaining.length === 0) {
    closeTabNow(tabKey);
    return;
  }
  updateTabTree(tabKey, nextTree, res.focusPaneId ?? remaining[0].paneId);
  refreshMetas();
}

export function closeTabNow(tabKey: string): void {
  const list = tabs();
  const idx = list.findIndex((t) => t.key === tabKey);
  const tab = idx >= 0 ? list[idx] : null;
  if (!tab) return;
  const ids = collectLeaves(tab.tree).map((l) => l.sessionId);
  if (ids.length > 0) Term.closeSessions(ids.join(","));
  const rest = list.filter((t) => t.key !== tabKey);
  if (rest.length === 0) {
    tabs.set([]);
    const fresh = makeTab(config().defaultProfileId, undefined);
    if (fresh) {
      tabs.set([fresh]);
      activeTabKey.set(fresh.key);
    } else {
      activeTabKey.set("");
    }
  } else {
    tabs.set(rest);
    if (activeTabKey() === tabKey) {
      // Prefer the tab that slid into the closed slot; fall back to the previous one at the end.
      activeTabKey.set(rest[Math.min(idx, rest.length - 1)].key);
    }
  }
  if (searchOpen()) closeSearchBar();
  const active = activeTab();
  cancelPasteGuardIfNotSession(active ? findLeaf(active.tree, active.activePaneId)?.sessionId ?? null : null);
  focusNonce.update((n) => n + 1);
  refreshMetas();
  persistWorkspace(true);
}

function tabNeedsConfirm(tab: TabModel): boolean {
  if (!config().confirmCloseActive) return false;
  for (const l of collectLeaves(tab.tree)) {
    const m = metas()[l.sessionId] ?? safeParse<MetaInfo>(Term.metaJson(l.sessionId), null as unknown as MetaInfo);
    if (m && m.running && m.hasChild) return true;
  }
  return false;
}

function paneNeedsConfirm(sessionId: number): boolean {
  if (!config().confirmCloseActive) return false;
  const m = metas()[sessionId] ?? safeParse<MetaInfo>(Term.metaJson(sessionId), null as unknown as MetaInfo);
  return !!(m && m.running && m.hasChild);
}

export function requestClosePane(tabKey?: string, paneId?: string): void {
  const tab = tabKey ? tabs().find((t) => t.key === tabKey) : activeTab();
  if (!tab) return;
  const pid = paneId ?? tab.activePaneId;
  const leaf = findLeaf(tab.tree, pid);
  if (!leaf) return;
  const leaves = collectLeaves(tab.tree);
  if (leaves.length === 1) {
    requestCloseTab(tab.key);
    return;
  }
  if (paneNeedsConfirm(leaf.sessionId)) {
    confirmClose.set({ kind: "pane", tabKey: tab.key, paneId: pid });
    return;
  }
  closePaneNow(tab.key, pid);
}

export function requestCloseTab(tabKey?: string): void {
  const tab = tabKey ? tabs().find((t) => t.key === tabKey) : activeTab();
  if (!tab) return;
  if (tabNeedsConfirm(tab)) {
    confirmClose.set({ kind: "tab", tabKey: tab.key });
    return;
  }
  closeTabNow(tab.key);
}

export function acceptCloseConfirm(): void {
  const req = confirmClose();
  confirmClose.set(null);
  if (!req) return;
  if (req.kind === "pane" && req.paneId) closePaneNow(req.tabKey, req.paneId);
  else if (req.kind === "tab") closeTabNow(req.tabKey);
  else if (req.kind === "window") closeWindowCleanly(req.windowId);
  else if (req.kind === "template" && req.templateId) launchWorkspaceTemplate(req.templateId, true);
}

export function saveCurrentAsTemplate(name: string): WorkspaceTemplate | null {
  const nm = name.trim();
  if (!nm) {
    showToast("模板名称不能为空", "error");
    return null;
  }
  const list = tabs();
  if (list.length === 0) {
    showToast("当前窗口没有可保存的标签页", "error");
    return null;
  }
  const tplTabs: TemplateTab[] = list.slice(0, 16).map((t) => {
    const leaves = collectLeaves(t.tree);
    const firstProf = leaves[0]?.profileId || t.profileId;
    return {
      profileId: firstProf,
      cwd: t.cwd || null,
      panes: clamp(leaves.length, 1, 16),
      direction: t.tree.type === "split" ? t.tree.dir : "row",
    };
  });
  const existing = config().workspaceTemplates || [];
  if (existing.length >= 32) {
    showToast("最多保存 32 个工作区模板", "warning");
    return null;
  }
  const tpl: WorkspaceTemplate = {
    id: `wt-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
    name: nm.slice(0, 64),
    tabs: tplTabs,
  };
  if (!savePatch({ workspaceTemplates: [...existing, tpl] })) return null;
  showToast(`已保存工作区模板「${tpl.name}」`, "success");
  return tpl;
}

export function updateWorkspaceTemplate(id: string, name: string): boolean {
  const existing = config().workspaceTemplates || [];
  const nm = name.trim();
  if (!nm) {
    showToast("模板名称不能为空", "error");
    return false;
  }
  const next = existing.map((t) => (t.id === id ? { ...t, name: nm.slice(0, 64) } : t));
  return savePatch({ workspaceTemplates: next });
}

export function deleteWorkspaceTemplate(id: string): boolean {
  const existing = config().workspaceTemplates || [];
  return savePatch({ workspaceTemplates: existing.filter((t) => t.id !== id) });
}

export function launchWorkspaceTemplate(templateId: string, confirmed = false): boolean {
  const tpl = (config().workspaceTemplates || []).find((t) => t.id === templateId);
  if (!tpl) {
    showToast("找不到该工作区模板", "error");
    return false;
  }
  const winId = resolveWorkspaceId();
  return withWindow(winId, () => {
    if (!confirmed) {
      const all = metas();
      let busy = false;
      for (const t of tabs()) {
        for (const l of collectLeaves(t.tree)) {
          const m = all[l.sessionId];
          if (m && m.running && m.hasChild) busy = true;
        }
      }
      if (busy && config().confirmCloseActive) {
        confirmClose.set({ kind: "template", tabKey: activeTabKey(), windowId: winId, templateId });
        return false;
      }
    }
    const created: number[] = [];
    const built: TabModel[] = [];
    try {
      for (const tt of tpl.tabs.slice(0, 16)) {
        const launch = resolveLaunchProfile(tt.profileId || undefined);
        const prof = launch.profile;
        const cwd = launch.isSsh
          ? (tt.cwd ?? "").trim()
          : (tt.cwd ?? "").trim() || Term.initialLaunchCwd() || prof.cwd || "";
        const panes = clamp(Math.round(tt.panes || 1), 1, 16);
        const dir: "row" | "column" = tt.direction === "column" ? "column" : "row";
        const sid = Term.createSession(100, 28, launch.launchArg, cwd, prof.encoding || "");
        created.push(sid);
        const paneId = `p${nextPaneNum++}`;
        let tree: TreeNode = { type: "leaf", paneId, sessionId: sid, profileId: launch.leafProfileId, cwd };
        let splitTarget = paneId;
        let currentTree: TreeNode = tree;
        for (let i = 1; i < panes; i++) {
          const nsid = Term.createSession(80, 24, launch.launchArg, cwd, prof.encoding || "");
          created.push(nsid);
          const oldIds = new Set(collectLeaves(currentTree).map((l) => l.paneId));
          const json = Term.splitTreeSplit(JSON.stringify(currentTree), splitTarget, dir, launch.leafProfileId, nsid, cwd);
          const parsed = safeParse<TreeNode | null>(json, null);
          if (!parsed || (parsed as { error?: string }).error || !parsed.type) {
            throw new Error(json || "split failed");
          }
          const added = collectLeaves(parsed).find((l) => !oldIds.has(l.paneId));
          if (!added) throw new Error("split produced no new pane");
          currentTree = parsed;
          splitTarget = added.paneId;
        }
        tree = currentTree;
        const firstLeaf = collectLeaves(tree)[0];
        built.push({
          key: `t${nextTabNum++}`,
          title: launch.isSsh ? sshHostLabel(launch.leafProfileId) : cwd ? shortCwd(cwd) : prof.name,
          profileId: launch.leafProfileId,
          tree,
          activePaneId: firstLeaf?.paneId ?? paneId,
          cwd,
        });
      }
    } catch (err) {
      for (const sid of created) {
        try { Term.closeSession(sid); } catch { /* already closed */ }
      }
      showToast(`启动模板「${tpl.name}」失败：${String(err)}`, "error");
      return false;
    }
    if (built.length === 0) {
      showToast("该模板没有可启动的标签页", "error");
      return false;
    }
    const oldIds: number[] = [];
    for (const t of tabs()) {
      for (const l of collectLeaves(t.tree)) oldIds.push(l.sessionId);
    }
    if (oldIds.length > 0) {
      try { Term.closeSessions(oldIds.join(",")); } catch { /* best effort */ }
    }
    tabs.set(built);
    activeTabKey.set(built[0].key);
    viewMode.set("terminal");
    commandOpen.set(false);
    if (searchOpen()) closeSearchBar();
    confirmClose.set(null);
    focusNonce.update((n) => n + 1);
    refreshMetas();
    persistWorkspace(true);
    showToast(`已启动工作区模板「${tpl.name}」`, "success");
    return true;
  });
}

/**
 * Ask to close a window, routing through the running-task confirmation.
 * Closing the main window hides it to the tray instead of terminating the
 * process: sessions, secondary windows and the Quake hotkey stay alive, and
 * only the tray's "退出 Nori" (or another explicit quit) ends the app.
 */
export function requestWindowClose(windowId?: string): void {
  const target = windowId ?? resolveWorkspaceId();
  if (target === "main") {
    if (updateState().status === "applying") {
      closeWindowCleanly("main");
      return;
    }
    hideMainWindowToTray();
    return;
  }
  return withWindow(target, () => {
    if (updateState().status === "applying") {
      closeWindowCleanly(target);
      return;
    }
    if (confirmClose()) return;
    let busy = false;
    const allMetas = metas();
    for (const t of tabs()) {
      for (const l of collectLeaves(t.tree)) {
        const m = allMetas[l.sessionId];
        if (m && m.running && m.hasChild) busy = true;
      }
    }
    if (busy && config().confirmCloseActive) {
      confirmClose.set({ kind: "window", tabKey: activeTabKey(), windowId: target });
    } else {
      closeWindowCleanly(target);
    }
  });
}

export function focusPane(tabKey: string, paneId: string): void {
  const tab = tabs().find((t) => t.key === tabKey);
  const leaf = tab ? findLeaf(tab.tree, paneId) : null;
  if (leaf) cancelPasteGuardIfNotSession(leaf.sessionId);
  tabs.update((list) => list.map((t) => (t.key === tabKey ? { ...t, activePaneId: paneId } : t)));
  activeTabKey.set(tabKey);
  viewMode.set("terminal");
  focusNonce.update((n) => n + 1);
}

export function focusDirection(direction: "left" | "right" | "up" | "down"): void {
  const tab = activeTab();
  if (!tab) return;
  const next = Term.splitTreeNeighbor(JSON.stringify(tab.tree), tab.activePaneId, direction);
  const nextLeaf = next ? findLeaf(tab.tree, next) : null;
  if (next && nextLeaf) {
    cancelPasteGuardIfNotSession(nextLeaf.sessionId);
    tabs.update((list) => list.map((t) => (t.key === tab.key ? { ...t, activePaneId: next } : t)));
    focusNonce.update((n) => n + 1);
  }
}

export function restartPane(sessionId: number): void {
  try {
    Term.restartSession(sessionId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`重启 Shell 失败：${msg}`, "error");
    return;
  }
  refreshMetas();
  focusNonce.update((n) => n + 1);
}

function applyConfigState(nextCs: ConfigState): void {
  configState.set(nextCs);
  configNotice.set(nextCs.warning || "");
  syncWindowBackdrop(nextCs);
}

function applyThemeColorScheme(theme: string): void {
  if (theme === "system") {
    setColorScheme("system");
  } else {
    const p = paletteById(theme);
    setColorScheme(p && p.appearance === "light" ? "light" : "dark");
  }
}

export function isBuiltinTheme(id: string): boolean {
  return (themeState().builtinIds ?? []).includes(id);
}

let lastThemesFingerprint = (() => {
  try {
    return Term.themesFingerprint();
  } catch {
    return "";
  }
})();

/** Re-scan `themes/*.json`, update the reactive registry and reset an invalid active theme. */
export function refreshThemeRegistry(notify = false): { themeReset: boolean; themes: Palette[] } {
  const raw = Term.reloadThemesJson();
  const res = safeParse<Partial<ThemeState> & { ok?: boolean; themeReset?: boolean; theme?: string }>(raw, {});
  try {
    lastThemesFingerprint = Term.themesFingerprint();
  } catch {
    // ignore
  }
  const prevCount = allPalettes().length;
  const next: ThemeState = {
    dir: res.dir || themeState().dir,
    builtinIds: Array.isArray(res.builtinIds) ? res.builtinIds : themeState().builtinIds,
    themes: Array.isArray(res.themes) ? res.themes : safeParse<Palette[]>(Term.palettesJson(), []),
    diagnostics: Array.isArray(res.diagnostics) ? res.diagnostics : [],
  };
  themeState.set(next);
  let themeReset = false;
  if (res.themeReset) {
    themeReset = true;
    try {
      const nextCs = JSON.parse(Term.loadConfigStateJson()) as ConfigState;
      applyConfigState(nextCs);
      applyThemeColorScheme(nextCs.config.theme);
    } catch {
      // keep previous config
    }
  } else {
    applyThemeColorScheme(config().theme);
  }
  if (notify) {
    if (themeReset) {
      showToast("当前自定义主题已被移除或无效，已恢复为跟随系统", "warning");
    } else if (next.themes.length !== prevCount || next.diagnostics.length > 0) {
      showToast("已重新加载自定义主题", "success");
    } else {
      showToast("主题已热加载", "success");
    }
  }
  return { themeReset, themes: next.themes };
}

/** Cheap polling hook for hot-reloading `themes/*.json`; returns true when the registry changed. */
export function pollThemesHotReload(): boolean {
  try {
    const fp = Term.themesFingerprint();
    if (!fp || fp === lastThemesFingerprint) return false;
    refreshThemeRegistry(true);
    return true;
  } catch {
    return false;
  }
}

export function openThemesDirectory(): void {
  try {
    Term.openThemesDir();
  } catch (err) {
    showToast("打开主题目录失败: " + String(err), "error");
  }
}

export function exportThemeTemplate(): void {
  try {
    const path = Term.exportThemeTemplate();
    const next = safeParse<ThemeState | null>(Term.themesStateJson(), null);
    if (next && Array.isArray(next.themes)) {
      themeState.set({
        dir: next.dir || themeState().dir,
        builtinIds: next.builtinIds || themeState().builtinIds,
        themes: next.themes,
        diagnostics: next.diagnostics || [],
      });
      lastThemesFingerprint = Term.themesFingerprint();
    }
    showToast("已导出主题模板: " + shortCwd(path), "success");
  } catch (err) {
    showToast("导出主题模板失败: " + String(err), "error");
  }
}

export function toggleSidebar(): void {
  savePatch({ sidebarVisible: config().sidebarVisible === false });
}

export function openSshQuickConnect(): void {
  sshQuickConnectOpen.set(true);
}

export function closeSshQuickConnect(): void {
  sshQuickConnectOpen.set(false);
}

/** Quick-connect: launch an SSH tab for the given host record (or save a quick host first). */
export function connectSshHost(host: SshHost): void {
  sshQuickConnectOpen.set(false);
  if (!sshStateSnapshot().available) {
    showToast("未找到系统 OpenSSH 客户端 ssh.exe，请先启用「OpenSSH 客户端」可选功能", "error");
    return;
  }
  if (!sshHosts().some((h) => h.id === host.id)) {
    transientSshHosts.set(host.id, host);
  }
  newTab("ssh:" + host.id);
}

/** Save or update one SSH host in config, returning the sanitized host persisted by Rust. */
export function saveSshHost(host: SshHost): SshHost | null {
  const res = safeParse<{ ok: boolean; host?: SshHost; error?: string }>(
    Term.sanitizeSshHostJson(JSON.stringify(host)),
    { ok: false, error: "无效响应" }
  );
  if (!res.ok || !res.host) {
    showToast(res.error || "SSH 主机配置无效", "error");
    return null;
  }
  const clean = res.host;
  const list = sshHosts().slice();
  const idx = list.findIndex((h) => h.id === clean.id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  if (!savePatch({ sshHosts: list })) return null;
  return clean;
}

export function deleteSshHost(id: string): boolean {
  return savePatch({ sshHosts: sshHosts().filter((h) => h.id !== id) });
}

export function openSshDirectory(): void {
  try {
    Term.openSshDir();
  } catch (err) {
    showToast("打开 .ssh 目录失败: " + String(err), "error");
  }
}

export function copySshPublicKey(): void {
  try {
    const text = (Term.sshPublicKeyText() || "").trim();
    if (!text) {
      showToast("未找到 SSH 公钥（~/.ssh/id_ed25519.pub 等）", "warning");
      return;
    }
    Clipboard.writeText(text);
    showToast("已复制 SSH 公钥", "success");
  } catch (err) {
    showToast("复制公钥失败: " + String(err), "error");
  }
}

export function savePatch(patch: Record<string, unknown>): boolean {
  try {
    const raw = Term.saveConfig(JSON.stringify(patch));
    const res = safeParse<{ ok: boolean; error?: string }>(raw, { ok: false, error: "无效响应" });
    if (!res.ok) {
      showToast(res.error || "保存设置失败", "error");
      return false;
    }
    const nextCs = JSON.parse(Term.loadConfigStateJson()) as ConfigState;
    applyConfigState(nextCs);
    applyThemeColorScheme(nextCs.config.theme);
    return true;
  } catch (err) {
    showToast("保存设置异常: " + String(err), "error");
    return false;
  }
}

export function reloadConfigDisk(): void {
  const raw = Term.reloadConfigFromDisk();
  const res = safeParse<{ ok: boolean }>(raw, { ok: false });
  if (res.ok) {
    const nextCs = JSON.parse(Term.loadConfigStateJson()) as ConfigState;
    applyConfigState(nextCs);
    applyThemeColorScheme(nextCs.config.theme);
    showToast(
      nextCs.warning ? "配置已重载，但原文件无效，已恢复默认配置" : "已从磁盘重新加载配置",
      nextCs.warning ? "warning" : "success"
    );
  } else {
    showToast("配置重载失败", "error");
  }
}

export function resetConfigDefaults(): void {
  Term.resetConfig();
  const nextCs = JSON.parse(Term.loadConfigStateJson()) as ConfigState;
  applyConfigState(nextCs);
  applyThemeColorScheme(nextCs.config.theme);
  showToast("已恢复默认设置", "success");
}

export function applySearch(sid?: number | null): void {
  const target = sid ?? activeSessionId();
  if (target === null || target === undefined) return;
  const raw = Term.searchSet(target, searchQuery(), searchCase());
  const info = safeParse<{ count: number; activeIndex: number }>(raw, { count: 0, activeIndex: 0 });
  searchInfo.set(info);
}

export function stepSearch(delta: number): void {
  const target = activeSessionId();
  if (target === null || target === undefined || !searchQuery()) return;
  const raw = Term.searchStep(target, delta);
  searchInfo.set(safeParse<{ count: number; activeIndex: number }>(raw, searchInfo()));
}

export function openSearchBar(): void {
  viewMode.set("terminal");
  searchOpen.set(true);
  const sid = activeSessionId();
  if (sid !== null) {
    const sel = Term.selectionText(sid);
    if (sel && !sel.includes("\n") && sel.length <= 80) {
      searchQuery.set(sel);
      applySearch(sid);
    } else if (searchQuery()) {
      // Re-apply the last query so reopening the bar restores highlights and an accurate count.
      applySearch(sid);
    } else {
      searchInfo.set({ count: 0, activeIndex: 0 });
    }
  }
}

export function closeSearchBar(): void {
  searchOpen.set(false);
  const list = collectLeaves(activeTab()?.tree);
  for (const l of list) Term.searchClear(l.sessionId);
  focusNonce.update((n) => n + 1);
}

/** Cancels a pending multi-line paste confirmation when keyboard focus moves to another session. */
function cancelPasteGuardIfNotSession(sessionId: number | null): void {
  const g = pasteGuard();
  if (!g || g.sessionId === sessionId) return;
  cancelPendingPaste();
  showToast("已切换终端，未确认的多行粘贴已取消", "warning");
}

export function copySelection(sid?: number | null): boolean {
  const target = sid ?? activeSessionId();
  if (target === null || target === undefined) return false;
  const txt = Term.selectionText(target);
  if (!txt) return false;
  Clipboard.writeText(txt);
  Term.clearSelection(target);
  showToast("已复制到剪贴板", "success");
  return true;
}

export async function pasteClipboard(targetId?: number | null): Promise<void> {
  const target = targetId ?? activeSessionId();
  if (target === null || target === undefined) return;
  let text = "";
  try {
    text = String(await Clipboard.readText());
  } catch {
    text = "";
  }
  if (!text) {
    showToast("剪贴板为空", "warning");
    return;
  }
  pasteTextToSession(target, text);
}

export function pasteTextToSession(sessionId: number, text: string): void {
  try {
    // A new paste supersedes any pending confirmation so clipboard content is never left buffered twice.
    if (pasteGuard()) cancelPendingPaste();
    const res = safeParse<{ status: string; lines?: number; preview?: string; error?: string }>(
      Term.paste(sessionId, text, false),
      { status: "error" }
    );
    if (res.status === "confirm") {
      pasteGuard.set({ sessionId, lines: res.lines ?? 2, preview: res.preview ?? "" });
    } else if (res.status === "error") {
      showToast(res.error || "粘贴失败", "error");
    } else {
      pasteGuard.set(null);
    }
  } catch (err) {
    showToast("粘贴异常: " + String(err), "error");
  }
}

export function confirmPendingPaste(): void {
  const p = pasteGuard();
  pasteGuard.set(null);
  if (!p) return;
  const res = Term.paste(p.sessionId, "", true);
  if (res.includes('"error"')) showToast("粘贴确认失败", "error");
  focusNonce.update((n) => n + 1);
}

export function cancelPendingPaste(): void {
  const p = pasteGuard();
  pasteGuard.set(null);
  if (p) {
    try {
      Term.cancelPaste(p.sessionId);
    } catch {
      // best-effort cleanup
    }
  }
}

export function cancelAllPendingPastes(): void {
  pasteGuard.set(null);
  try {
    const ids = JSON.parse(Term.sessionIdsJson()) as number[];
    for (const id of ids) {
      try {
        Term.cancelPaste(Number(id));
      } catch {
        // ignore individual cleanup failures
      }
    }
  } catch {
    // ignore
  }
}

export function setImeComposition(paneId: string | null, text: string): void {
  imeState.set(paneId && text ? { paneId, text } : null);
}

export function exportCurrentBuffer(sessionId?: number): void {
  const sid = sessionId ?? activeSessionId();
  if (sid === null || sid === undefined) return;
  try {
    let path = "";
    let lines = 0;
    let bytes = 0;
    try {
      const raw = Term.exportBufferInfo(sid, "");
      const info = safeParse<ExportBufferInfo | null>(raw, null);
      if (info && typeof info.path === "string" && info.path) {
        path = info.path;
        lines = Number(info.lines) || 0;
        bytes = Number(info.bytes) || 0;
      }
    } catch {
      // Older native builds or mocked bridges: fall back to the legacy path-only export.
    }
    if (!path) {
      path = Term.exportBuffer(sid, "");
    }
    const sizeLabel = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
    showToast(
      lines > 0 || bytes > 0
        ? `回滚已导出: ${shortCwd(path)} · ${lines} 行 / ${sizeLabel}`
        : "回滚已导出: " + shortCwd(path),
      "success"
    );
  } catch (err) {
    showToast("导出失败: " + String(err), "error");
  }
}

export function toggleExplorerMenu(): void {
  if (Term.isMsix()) {
    showToast("MSIX 包已通过应用清单提供 Windows 11 右键菜单，无需注册表开关", "info");
    return;
  }
  if (configState().portable) {
    showToast("便携模式下不写入注册表（保持纯绿色）", "warning");
    return;
  }
  const next = !explorerMenu();
  try {
    Term.setExplorerMenu(next);
    explorerMenu.set(Term.explorerMenuEnabled());
    showToast(explorerMenu() ? "已开启资源管理器右键菜单（HKCU）" : "已关闭资源管理器右键菜单", "success");
  } catch (err) {
    showToast("设置右键菜单失败: " + String(err), "error");
  }
}

export function toggleFullscreen(): void {
  try {
    const w = WindowGetRef();
    if (w) {
      const st = w.state();
      const next = st?.mode === "fullScreen" ? "normal" : "fullScreen";
      w.setMode(next);
    }
  } catch {
    // Ignore on hosts where window mode is managed externally.
  }
}

let registeredMainWindow: WindowRef | null = null;
let testWindowCloseHook: (() => void) | null = null;
let testWindowHideHook: (() => void) | null = null;
let testWindowCloseCalls = 0;
let testWindowHideCalls = 0;

/** Remember the main window handle so global close actions work outside render context. */
export function registerMainWindow(w: WindowRef | null): void {
  registeredMainWindow = w;
  registerWindowRef("main", w);
  if (w && restorePending) {
    setTimeout(() => {
      try { restoreSecondaryWindows(); } catch { /* keep main window usable */ }
    }, 80);
  }
}

/** Test-only hook: lets headless tests assert window-close/hide requests without killing the app. */
export function installTestWindowCloseHook(): void {
  testWindowCloseHook = () => {
    testWindowCloseCalls += 1;
  };
  testWindowHideHook = () => {
    testWindowHideCalls += 1;
  };
}

export function testWindowCloseCount(): number {
  return testWindowCloseCalls;
}

export function testWindowHideCount(): number {
  return testWindowHideCalls;
}

function WindowGetRef(id?: string) {
  const target = id ?? resolveWorkspaceId();
  const known = windowRefs.get(target);
  if (known) return known;
  if (target === "main" && registeredMainWindow) return registeredMainWindow;
  try {
    const w = currentWindow();
    if (w && (!id || w.id === id)) return w;
  } catch { /* outside render / closed */ }
  return null;
}

export function closeWindowCleanly(windowId?: string): void {
  const target = windowId ?? resolveWorkspaceId();
  if (target !== "main") {
    closeWorkspaceWindow(target);
    return;
  }
  // Closing the main window closes every sibling window and the whole app.
  for (const id of workspaceIds()) {
    if (id === "main") continue;
    const w = workspaces.get(id);
    if (w) {
      for (const t of w.tabs()) {
        for (const l of collectLeaves(t.tree)) {
          try { Term.closeSession(l.sessionId); } catch { /* already gone */ }
        }
      }
    }
    windowRefs.get(id)?.close();
    windowRefs.delete(id);
    workspaces.delete(id);
  }
  // Explicit quit (tray "退出 Nori", forced update exit): tear down every window/session.
  Term.closeAllSessions();
  if (testWindowCloseHook) {
    testWindowCloseHook();
    return;
  }
  windowRefs.delete("main");
  const w = WindowGetRef("main");
  if (w) w.close();
  // quitMode is "explicit" so hiding/closing windows keeps the tray app alive;
  // this path ends the process on purpose.
  try { Application.quit(); } catch { /* nothing left to close */ }
}

export function checkUpdatesManual(): void {
  viewMode.set("about");
  Term.checkUpdates(true);
  setTimeout(() => refreshUpdateState(), 250);
  setTimeout(() => refreshUpdateState(), 1200);
}

export function applyUpdateNow(): void {
  Term.applyUpdate();
  refreshUpdateState();
}

export function refreshUpdateState(): void {
  try {
    updateState.set(JSON.parse(Term.updateStateJson()) as UpdateInfo);
  } catch {
    // Ignore transient parse errors.
  }
}

export function validateKeybindings(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "快捷键 JSON 必须是对象";
  }
  const allowed = new Set(Object.keys(KEYBINDING_LABELS));
  const mods = new Set(["ctrl", "control", "alt", "shift", "win", "meta", "cmd", "mod", "option", "command"]);
  const seen = new Map<string, string>();
  for (const [action, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!allowed.has(action)) {
      return `未知的快捷键动作 "${action}"，可用动作：${Object.keys(KEYBINDING_LABELS).join("、")}`;
    }
    if (typeof raw !== "string") {
      return `快捷键 "${action}" 的值必须是字符串`;
    }
    const ks = raw.trim();
    if (!ks) continue; // 留空表示停用该快捷键
    const parts = ks.split("+").map((p) => p.trim());
    const last = parts[parts.length - 1] || "";
    const keyOk = /^[A-Za-z0-9]+$/.test(last) || last === "=" || last === "-" || last === "esc";
    const modsOk = parts.slice(0, -1).every((p) => mods.has(p.toLowerCase()));
    if (!keyOk || !modsOk) {
      return `快捷键 "${action}" 的格式无效："${raw}"（示例：ctrl+shift+t，留空可停用）`;
    }
    const norm = normalizeKeystrokeString(ks);
    const dup = seen.get(norm);
    if (dup) {
      return `快捷键冲突："${shortcutDisplay(ks)}" 同时绑定到「${KEYBINDING_LABELS[dup]}」与「${KEYBINDING_LABELS[action]}」`;
    }
    seen.set(norm, action);
  }
  return null;
}

export function saveShortcutsDraft(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const err = validateKeybindings(parsed);
    if (err) {
      showToast(err, "error");
      return false;
    }
    const normalized: Record<string, string> = {};
    for (const action of Object.keys(KEYBINDING_LABELS)) {
      const raw = parsed[action];
      if (typeof raw === "string") normalized[action] = raw.trim();
    }
    // Preserve any extra keys? Unknown keys are rejected above; passing all known actions keeps
    // the Rust deep-merge deterministic and lets an empty string disable a binding.
    const ok = savePatch({ keybindings: normalized });
    if (ok) {
      showToast("快捷键配置已保存并生效", "success");
    }
    return ok;
  } catch (err) {
    showToast("快捷键 JSON 解析失败: " + String(err), "error");
    return false;
  }
}

export function formatShortcutEvent(e: { key: string; code: string; modifiers: { control: boolean; alt: boolean; shift: boolean; platform: boolean } }): string {
  const ks = canonicalKeystroke(e);
  return ks;
}

export function isAppShortcutEvent(e: {
  key: string;
  code: string;
  modifiers: { control: boolean; alt: boolean; shift: boolean; platform: boolean; altGraph?: boolean };
}): boolean {
  if (e.modifiers.altGraph && !e.modifiers.control) return false;
  const ks = normalizeKeystrokeString(canonicalKeystroke(e));
  if (!ks || ks.endsWith("+control") || ks.endsWith("+shift") || ks.endsWith("+alt")) return false;
  const kb = config().keybindings || {};
  for (const k of Object.keys(kb)) {
    const target = kb[k];
    if (target && normalizeKeystrokeString(target) === ks) return true;
  }
  return false;
}

export const KEYBINDING_LABELS: Record<string, string> = {
  newTab: "新建标签页",
  closePane: "关闭当前分屏面板",
  closeTab: "关闭当前标签页",
  splitRight: "向右分屏",
  splitDown: "向下分屏",
  commandPalette: "打开命令面板",
  search: "搜索回滚缓冲",
  copy: "复制选中内容",
  paste: "从剪贴板粘贴",
  nextTab: "切换到下一个标签",
  prevTab: "切换到上一个标签",
  focusLeft: "焦点移到左侧分屏",
  focusRight: "焦点移到右侧分屏",
  focusUp: "焦点移到上方分屏",
  focusDown: "焦点移到下方分屏",
  settings: "打开设置中心",
  zoomIn: "增大字号",
  zoomOut: "减小字号",
  zoomReset: "恢复默认字号",
  toggleFullscreen: "切换全屏模式",
  toggleSidebar: "切换工作区侧栏",
  previousPrompt: "跳转到上一个提示符",
  nextPrompt: "跳转到下一个提示符",
};

export function commandItems(): CommandItem[] {
  const kb = config().keybindings || {};
  const items: CommandItem[] = [
    { id: "new-tab", title: "新建标签页（默认 Shell）", subtitle: "使用默认配置打开新标签", keywords: "new tab shell 新建 标签", shortcut: shortcutDisplay(kb.newTab), group: "标签与分屏" },
    { id: "split-right", title: "向右分屏", subtitle: "在当前标签右侧打开新 Shell（row split）", keywords: "split right horizontal 分屏 左右", shortcut: shortcutDisplay(kb.splitRight), group: "标签与分屏" },
    { id: "split-down", title: "向下分屏", subtitle: "在当前标签下方打开新 Shell（column split）", keywords: "split down vertical 分屏 上下", shortcut: shortcutDisplay(kb.splitDown), group: "标签与分屏" },
    { id: "close-pane", title: "关闭当前分屏面板", subtitle: "关闭焦点所在终端面板", keywords: "close pane 关闭 分屏", shortcut: shortcutDisplay(kb.closePane), group: "标签与分屏" },
    { id: "close-tab", title: "关闭当前标签页", subtitle: "关闭标签及其所有分屏会话", keywords: "close tab 关闭 标签", shortcut: shortcutDisplay(kb.closeTab), group: "标签与分屏" },
    { id: "new-window", title: "新建窗口", subtitle: "打开一个独立工作区的新 Nori 窗口", keywords: "new window 新窗口 窗口", group: "窗口与工作区" },
    { id: "move-tab-new-window", title: "将当前标签页移到新窗口", subtitle: "保留终端会话并把标签脱离为独立窗口", keywords: "tear out move tab window 脱离 新窗口 标签", group: "窗口与工作区" },
    { id: "open-templates-settings", title: "管理工作区模板", subtitle: "在设置中保存当前布局为模板或删除模板", keywords: "template workspace 模板 工作区 布局", group: "窗口与工作区" },
    { id: "next-tab", title: "下一个标签页", subtitle: "循环切换到下一个标签", keywords: "next tab 标签 切换", shortcut: shortcutDisplay(kb.nextTab), group: "标签与分屏" },
    { id: "prev-tab", title: "上一个标签页", subtitle: "循环切换到上一个标签", keywords: "previous tab 标签 切换", shortcut: shortcutDisplay(kb.prevTab), group: "标签与分屏" },
    { id: "move-tab-left", title: "标签页左移一位", subtitle: "把当前标签页向左移动（拖拽排序的键盘等价动作）", keywords: "move tab left reorder 标签 排序 左移", group: "标签与分屏" },
    { id: "move-tab-right", title: "标签页右移一位", subtitle: "把当前标签页向右移动（拖拽排序的键盘等价动作）", keywords: "move tab right reorder 标签 排序 右移", group: "标签与分屏" },
    { id: "search", title: "搜索回滚缓冲区", subtitle: "高亮匹配内容并支持上一个/下一个跳转", keywords: "search find 查找 搜索", shortcut: shortcutDisplay(kb.search), group: "终端" },
    { id: "prev-prompt", title: "跳转到上一个提示符", subtitle: "按 OSC 133 提示符标记向前跳转", keywords: "prompt previous jump 提示符 上一个", shortcut: shortcutDisplay(kb.previousPrompt), group: "终端" },
    { id: "next-prompt", title: "跳转到下一个提示符", subtitle: "按 OSC 133 提示符标记向后跳转", keywords: "prompt next jump 提示符 下一个", shortcut: shortcutDisplay(kb.nextPrompt), group: "终端" },
    { id: "export-buffer", title: "导出当前回滚缓冲区", subtitle: "将终端历史文本保存为 .txt 文件（含行数与大小提示）", keywords: "export save buffer snapshot scrollback txt log 导出 快照 回滚", group: "终端" },
    { id: "restart-shell", title: "重启当前 Shell 进程", subtitle: "在原工作目录重新拉起当前会话", keywords: "restart reload shell 重启", group: "终端" },
    { id: "copy", title: "复制选中内容", subtitle: "将终端选区写入系统剪贴板", keywords: "copy clipboard 复制", shortcut: shortcutDisplay(kb.copy), group: "终端" },
    { id: "paste", title: "粘贴剪贴板内容", subtitle: "智能处理换行与多行确认", keywords: "paste clipboard 粘贴", shortcut: shortcutDisplay(kb.paste), group: "终端" },
    { id: "settings", title: "打开设置中心", subtitle: "字体、主题、Shell、快捷键与集成设置", keywords: "settings preferences 设置", shortcut: shortcutDisplay(kb.settings), group: "应用" },
    { id: "about", title: "打开关于与更新", subtitle: "查看版本、许可、诊断信息与检查更新", keywords: "about update version 关于 更新", group: "应用" },
    { id: "back-terminal", title: "返回终端工作区", subtitle: "切换到终端界面", keywords: "terminal back 终端", group: "应用" },
    { id: "check-updates", title: "检查更新", subtitle: "从 Release 签名清单检查新版本", keywords: "update check upgrade 检查更新", group: "应用" },
    { id: "theme:system", title: "配色主题：跟随系统", subtitle: "根据 Windows 浅色/深色设置自动切换 Nori 主题", keywords: "theme system auto 主题 跟随系统", group: "主题" },
    { id: "welcome-toggle", title: "显示/隐藏欢迎提示条", subtitle: "切换非阻断式快速上手指引", keywords: "welcome help 欢迎 提示", group: "应用" },
    { id: "zoom-in", title: "增大字号", subtitle: "放大终端字体（快捷键可在设置中调整）", keywords: "zoom in font bigger 字号 放大", shortcut: shortcutDisplay(kb.zoomIn), group: "外观" },
    { id: "zoom-out", title: "减小字号", subtitle: "缩小终端字体", keywords: "zoom out font smaller 字号 缩小", shortcut: shortcutDisplay(kb.zoomOut), group: "外观" },
    { id: "zoom-reset", title: "恢复默认字号", subtitle: "将字体大小重置为 14", keywords: "zoom reset font 字号 重置", shortcut: shortcutDisplay(kb.zoomReset), group: "外观" },
    { id: "toggle-fullscreen", title: "切换全屏模式", subtitle: "进入或退出 Windows 原生全屏", keywords: "fullscreen full screen 全屏", shortcut: shortcutDisplay(kb.toggleFullscreen), group: "视图" },
    { id: "toggle-sidebar", title: "切换工作区侧栏", subtitle: "显示或隐藏标签/分屏树与远程主机侧栏", keywords: "sidebar panel workspace 侧栏 导航 标签 分屏", shortcut: shortcutDisplay(kb.toggleSidebar), group: "视图" },
    { id: "ssh-quick-connect", title: "SSH 快速连接", subtitle: "输入 user@host[:port] 并通过系统 OpenSSH 一键连接", keywords: "ssh remote connect quick 远程 连接 主机", group: "SSH 远程" },
    { id: "ssh-manage-hosts", title: "管理 SSH 主机", subtitle: "在设置中添加主机、导入 ~/.ssh/config 或查看公钥", keywords: "ssh hosts config settings 远程 主机 管理 导入", group: "SSH 远程" },
  ];
  if (!Term.isMsix()) {
    items.push({ id: "explorer-menu-toggle", title: "切换资源管理器右键菜单", subtitle: "在 HKCU 下注册或移除“在此处打开 Nori”（便携模式不可用）", keywords: "context menu explorer 右键 资源管理器", group: "系统" });
  }
  for (const p of allPalettes()) {
    items.push({
      id: `theme:${p.id}`,
      title: `配色主题：${p.name}`,
      subtitle: `${p.appearance === "light" ? "浅色主题" : "深色主题"} · ${p.terminal.green} / ${p.terminal.blue} 色板预览`,
      keywords: `theme color palette ${p.id} ${p.name} 主题 配色`,
      group: "主题",
    });
  }
  for (const p of config().profiles ?? []) {
    items.push({
      id: `new-tab-profile:${p.id}`,
      title: `新建标签：${p.name}`,
      subtitle: p.command,
      keywords: `profile shell ${p.id} ${p.name} ${p.command} 标签`,
      group: "配置文件",
    });
  }
  for (const tpl of config().workspaceTemplates ?? []) {
    const paneCount = (tpl.tabs || []).reduce((n, t) => n + clamp(Math.round(t.panes || 1), 1, 16), 0);
    items.push({
      id: `template:${tpl.id}`,
      title: `启动模板：${tpl.name}`,
      subtitle: `${tpl.tabs.length} 个标签 · ${paneCount} 个窗格`,
      keywords: `workspace template 模板 ${tpl.name} ${tpl.id}`,
      group: "工作区模板",
    });
  }
  for (const h of sshHosts()) {
    const label = h.name || h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host);
    const target = h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host);
    items.push({
      id: `ssh-host:${h.id}`,
      title: `SSH 连接：${label}`,
      subtitle: `${target}${h.sshConfigAlias ? " · ~/.ssh/config" : h.port && h.port !== 22 ? `:${h.port}` : ""}${h.group ? ` · ${h.group}` : ""}`,
      keywords: `ssh remote connect ${h.id} ${h.name} ${h.host} ${h.user} ${h.sshConfigAlias} ${h.group} 远程 主机 连接`,
      group: "SSH 远程",
    });
  }
  return items;
}

export function shortcutDisplay(ks: string | undefined): string {
  if (!ks) return "";
  return ks
    .split("+")
    .map((s) => {
      const l = s.trim().toLowerCase();
      if (l === "ctrl") return "Ctrl";
      if (l === "shift") return "Shift";
      if (l === "alt") return "Alt";
      if (l === "tab") return "Tab";
      if (l === "escape") return "Esc";
      if (l === "enter") return "Enter";
      if (l === "space") return "Space";
      if (l === "=" || l === "equal" || l === "plus") return "=";
      if (l === "minus") return "-";
      if (l.startsWith("f") && l.length <= 3) return l.toUpperCase();
      return l.length === 1 ? l.toUpperCase() : l.charAt(0).toUpperCase() + l.slice(1);
    })
    .join("+");
}

function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  const t = target.toLowerCase();
  if (t.includes(q)) return 100 - t.indexOf(q);
  // Subsequence match
  let qi = 0;
  let score = 40;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      score += 1;
    }
  }
  return qi === q.length ? score : 0;
}

export function filteredCommands(query: string): CommandItem[] {
  const list = commandItems();
  const q = query.trim();
  if (!q) return list;
  return list
    .map((it) => ({
      it,
      score: Math.max(fuzzyScore(q, it.title), fuzzyScore(q, it.keywords) * 0.8, fuzzyScore(q, it.id) * 0.9),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.it);
}

export function runCommand(id: string): void {
  commandOpen.set(false);
  commandQuery.set("");
  if (id.startsWith("theme:")) {
    const themeId = id.slice("theme:".length);
    const known = themeId === "system" || allPalettes().some((p) => p.id === themeId);
    if (!known) {
      showToast(`未知的配色主题：${themeId}`, "error");
      return;
    }
    if (savePatch({ theme: themeId })) {
      const name = themeId === "system" ? "跟随系统" : paletteById(themeId)?.name || themeId;
      showToast(`配色主题已切换为 ${name}`, "success");
    }
    return;
  }
  if (id.startsWith("new-tab-profile:")) {
    newTab(id.slice("new-tab-profile:".length));
    return;
  }
  if (id.startsWith("ssh-host:")) {
    newTab("ssh:" + id.slice("ssh-host:".length));
    return;
  }
  if (id === "ssh-quick-connect") {
    openSshQuickConnect();
    return;
  }
  if (id === "ssh-manage-hosts") {
    openSettings("ssh");
    return;
  }
  if (id.startsWith("template:")) {
    launchWorkspaceTemplate(id.slice("template:".length));
    return;
  }
  const kb = config().keybindings || {};
  switch (id) {
    case "new-tab":
      newTab();
      break;
    case "split-right":
      splitPane("row");
      break;
    case "split-down":
      splitPane("column");
      break;
    case "close-pane":
      requestClosePane();
      break;
    case "close-tab":
      requestCloseTab();
      break;
    case "new-window":
      newWindow();
      break;
    case "move-tab-new-window":
      moveTabToNewWindow();
      break;
    case "open-templates-settings":
      openSettings("workspaces");
      break;
    case "next-tab":
      stepTab(1);
      break;
    case "prev-tab":
      stepTab(-1);
      break;
    case "move-tab-left":
      moveActiveTab(-1);
      break;
    case "move-tab-right":
      moveActiveTab(1);
      break;
    case "search":
      openSearchBar();
      break;
    case "prev-prompt":
      jumpPrompt(-1);
      break;
    case "next-prompt":
      jumpPrompt(1);
      break;
    case "export-buffer":
      exportCurrentBuffer();
      break;
    case "restart-shell": {
      const sid = activeSessionId();
      if (sid !== null) restartPane(sid);
      break;
    }
    case "copy":
      copySelection();
      break;
    case "paste":
      void pasteClipboard();
      break;
    case "settings":
      viewMode.set("settings");
      break;
    case "about":
      viewMode.set("about");
      refreshUpdateState();
      break;
    case "back-terminal":
      viewMode.set("terminal");
      focusNonce.update((n) => n + 1);
      break;
    case "check-updates":
      checkUpdatesManual();
      break;
    case "welcome-toggle":
      savePatch({ welcomeDismissed: !config().welcomeDismissed });
      break;
    case "explorer-menu-toggle":
      toggleExplorerMenu();
      break;
    case "zoom-in":
      zoomFont(1);
      break;
    case "zoom-out":
      zoomFont(-1);
      break;
    case "zoom-reset":
      savePatch({ fontSize: 14 });
      break;
    case "toggle-fullscreen":
      toggleFullscreen();
      break;
    case "toggle-sidebar":
      toggleSidebar();
      break;
    default:
      if (kb[id]) {
        // Support dispatch by keybinding action name
        const mapped: Record<string, string> = {
          newTab: "new-tab",
          closePane: "close-pane",
          closeTab: "close-tab",
          splitRight: "split-right",
          splitDown: "split-down",
          commandPalette: "command-palette",
          search: "search",
          copy: "copy",
          paste: "paste",
          nextTab: "next-tab",
          prevTab: "prev-tab",
          settings: "settings",
          zoomIn: "zoom-in",
          zoomOut: "zoom-out",
          zoomReset: "zoom-reset",
          toggleFullscreen: "toggle-fullscreen",
          toggleSidebar: "toggle-sidebar",
        };
        if (mapped[id]) runCommand(mapped[id]);
      }
      break;
  }
  if (id === "command-palette") openCommandPalette();
}

export function cancelCloseConfirm(): void {
  confirmClose.set(null);
}

/** Jumps the active terminal viewport to the previous/next OSC 133 prompt marker. */
export function jumpPrompt(direction: number): void {
  if (viewMode() !== "terminal" || commandOpen() || confirmClose() || linkConfirm()) return;
  const sid = activeSessionId();
  if (sid === null) return;
  try {
    const result = Term.jumpPrompt(sid, direction);
    if (result >= 0) {
      refreshMetas();
    }
  } catch {
    // Session closed or bridge unavailable.
  }
}

export function requestOpenLink(url: string): void {
  const clean = (url || "").trim();
  if (!clean) return;
  linkConfirm.set({ url: clean });
}

export function cancelLinkConfirm(): void {
  linkConfirm.set(null);
}

export function acceptLinkConfirm(): void {
  const req = linkConfirm();
  linkConfirm.set(null);
  if (!req) return;
  try {
    Term.openExternalUrl(req.url);
  } catch (err) {
    showToast("无法打开链接：" + String(err), "error");
  }
}

export function openSettings(tab?: string): void {
  if (tab) settingsTab.set(tab);
  viewMode.set("settings");
}

export function closeSettings(): void {
  viewMode.set("terminal");
  focusNonce.update((n) => n + 1);
}

export function openAbout(): void {
  viewMode.set("about");
  refreshUpdateState();
}

export function closeAbout(): void {
  viewMode.set("terminal");
  focusNonce.update((n) => n + 1);
}

/** Bring the main Nori window to front (tray click, reopen, second launch). */
export function focusMainWindow(): void {
  const w = windowRefs.get("main") ?? registeredMainWindow ?? WindowGetRef("main");
  if (!w) return;
  try {
    w.show();
    w.focus();
  } catch { /* window closed */ }
}

/** Hide the main window to the tray while keeping Nori and its Quake hotkey alive. */
export function hideMainWindowToTray(): void {
  if (testWindowHideHook) {
    testWindowHideHook();
    return;
  }
  const w = windowRefs.get("main") ?? registeredMainWindow ?? WindowGetRef("main");
  if (!w) return;
  try {
    w.hide();
  } catch { /* window closed */ }
}

/** Tray: open Settings in the main window. */
export function openSettingsFromTray(): void {
  focusMainWindow();
  if (workspaces.has("main")) {
    withWindow("main", () => openSettings());
  } else {
    try { openSettings(); } catch { /* no active workspace */ }
  }
}

/** Tray: quit Nori explicitly, cleaning up every session, sibling and Quake window. */
export function quitNori(): void {
  try { Tray.set(null); } catch { /* tray unavailable */ }
  quakeVisible.set(false);
  const qw = windowRefs.get("quake");
  windowRefs.delete("quake");
  if (qw) {
    try { qw.close(); } catch { /* already closed */ }
  }
  workspaces.delete("quake");
  closeWindowCleanly("main");
  if (!testWindowCloseHook) {
    try { Application.quit(); } catch { /* fallback: last window closed quits */ }
  }
}

export function dispatchAction(action: string): void {
  switch (action) {
    case "newTab": newTab(); break;
    case "closePane": requestClosePane(); break;
    case "closeTab": requestCloseTab(); break;
    case "splitRight": splitPane("row"); break;
    case "splitDown": splitPane("column"); break;
    case "commandPalette": openCommandPalette(); break;
    case "search": openSearchBar(); break;
    case "copy": copySelection(); break;
    case "paste": void pasteClipboard(); break;
    case "nextTab": stepTab(1); break;
    case "prevTab": stepTab(-1); break;
    case "focusLeft": focusDirection("left"); break;
    case "focusRight": focusDirection("right"); break;
    case "focusUp": focusDirection("up"); break;
    case "focusDown": focusDirection("down"); break;
    case "settings": openSettings(); break;
    case "zoomIn": zoomFont(1); break;
    case "zoomOut": zoomFont(-1); break;
    case "zoomReset": savePatch({ fontSize: 14 }); break;
    case "toggleFullscreen": toggleFullscreen(); break;
    case "toggleSidebar": toggleSidebar(); break;
    case "previousPrompt": jumpPrompt(-1); break;
    case "nextPrompt": jumpPrompt(1); break;
    default: break;
  }
}

export function openCommandPalette(): void {
  commandQuery.set("");
  commandOpen.set(true);
}

export function zoomFont(delta: number): void {
  const cur = config().fontSize || 14;
  const next = clamp(Math.round((cur + delta) * 10) / 10, 8, 48);
  savePatch({ fontSize: next });
}

export function updateCursorStyle(style: string): void {
  savePatch({ cursorStyle: style });
}

function maxNumericSuffix(keys: string[], prefix: string): number {
  let max = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const k of keys) {
    const m = re.exec(k);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) max = Math.max(max, n);
    }
  }
  return max;
}

interface SavedTabV1 {
  profileId?: string;
  cwd?: string;
  tree?: TreeNode;
  key?: string;
  activePaneId?: string;
}
interface SavedWindowV2 {
  id?: string;
  activeTabKey?: string;
  tabs?: SavedTabV1[];
}

const savedSecondaryWindows = new Map<string, SavedWindowV2>();

function restoreWindowPayload(win: SavedWindowV2, targetId: string): boolean {
  const savedTabs = Array.isArray(win.tabs) ? win.tabs.slice(0, 32) : [];
  if (savedTabs.length === 0) return false;
  ensureWorkspace(targetId);
  return withWindow(targetId, () => {
    const savedTabKeys: string[] = [];
    const savedPaneIds: string[] = [];
    for (const st of savedTabs) {
      if (st && typeof st.key === "string") savedTabKeys.push(st.key);
      try {
        for (const l of collectLeaves(st?.tree)) {
          if (typeof l.paneId === "string") savedPaneIds.push(l.paneId);
        }
      } catch {
        // ignore malformed subtree during pre-scan; it is skipped during rebuild
      }
    }
    nextTabNum = Math.max(nextTabNum, maxNumericSuffix(savedTabKeys, "t") + 1);
    nextPaneNum = Math.max(nextPaneNum, maxNumericSuffix(savedPaneIds, "p") + 1);

    const rebuilt: TabModel[] = [];
    const seenTabKeys = new Set<string>();
    const seenPaneIds = new Set<string>();
    for (const st of savedTabs) {
      if (!st || typeof st !== "object") continue;
      const created: number[] = [];
      try {
        const tree = st.tree;
        const leaves = collectLeaves(tree);
        if (!tree || leaves.length === 0 || leaves.length > 16) continue;
        const prof = st.profileId ? profileFor(st.profileId) : defaultProfile();
        const remapped: TreeNode = remapTreeSessions(tree, prof, created, seenPaneIds);
        const remappedLeaves = collectLeaves(remapped);
        if (remappedLeaves.length === 0) continue;
        const firstLeaf = remappedLeaves[0];
        let key = typeof st.key === "string" ? st.key.trim() : "";
        if (!key || seenTabKeys.has(key)) key = `t${nextTabNum++}`;
        if (seenTabKeys.has(key)) key = `t${nextTabNum++}`;
        const meta = safeParse<MetaInfo>(Term.metaJson(firstLeaf.sessionId), { exists: true, running: true, exitCode: 0 });
        const tabProfileId = isSshProfileId(st.profileId)
          ? remappedLeaves.some((l) => l.profileId === st.profileId)
            ? (st.profileId as string)
            : firstLeaf.profileId
          : prof.id;
        seenTabKeys.add(key);
        rebuilt.push({
          key,
          title: isSshProfileId(tabProfileId)
            ? sshHostLabel(tabProfileId)
            : st.cwd ? shortCwd(st.cwd) : shortCwd(meta.cwd || ""),
          profileId: tabProfileId,
          tree: remapped,
          activePaneId: st.activePaneId && findLeaf(remapped, st.activePaneId) ? st.activePaneId : firstLeaf.paneId,
          cwd: st.cwd || meta.cwd || "",
        });
      } catch {
        for (const sid of created) {
          try {
            Term.closeSession(sid);
          } catch {
            // best-effort cleanup of the skipped tab's partial sessions
          }
        }
      }
    }
    if (rebuilt.length === 0) return false;
    tabs.set(rebuilt);
    const activeKeys = new Set(rebuilt.map((t) => t.key));
    activeTabKey.set(win.activeTabKey && activeKeys.has(win.activeTabKey) ? win.activeTabKey : rebuilt[0].key);
    return true;
  });
}

/**
 * Restore saved workspace. Version 2 holds per-window entries (`windows[]`); version 1 is the
 * legacy single-window payload and restores into the main window. Secondary windows are stored
 * in `savedSecondaryWindows` and reopened after the main window is ready.
 */
export function restoreWorkspaceFromSaved(raw: string, targetId = "main"): boolean {
  const saved = safeParse<{ version?: number; windows?: SavedWindowV2[] } & SavedWindowV2>(raw, {});
  if (targetId === "main") savedSecondaryWindows.clear();
  if (saved.version === 2 && Array.isArray(saved.windows)) {
    const wins = saved.windows.filter((w) => w && typeof w.id === "string") as SavedWindowV2[];
    if (targetId === "main") {
      for (const w of wins) {
        if (w.id && w.id !== "main" && Array.isArray(w.tabs) && w.tabs.length > 0) {
          savedSecondaryWindows.set(w.id, w);
        }
      }
      restorePending = savedSecondaryWindows.size > 0;
    }
    const win = wins.find((w) => w.id === targetId) ?? (targetId === "main" ? wins[0] : undefined);
    if (!win) return false;
    return restoreWindowPayload(win, targetId);
  }
  if (targetId !== "main") return false;
  return restoreWindowPayload(saved, targetId);
}

export function registerWindowFactory(factory: (id: string) => unknown): void {
  windowFactory = factory;
}

export function registerWindowRef(id: string, w: WindowRef | null): void {
  if (w) {
    windowRefs.set(id, w);
    try { w.set({ backdrop: windowBackdropAttr() }); } catch { /* window not ready or test stub */ }
  } else {
    windowRefs.delete(id);
  }
}

export function windowRefFor(id: string): WindowRef | null {
  return windowRefs.get(id) ?? null;
}

export function windowQuota(): number {
  const n = Number((config() as unknown as { maxWindows?: number }).maxWindows ?? 8);
  return clamp(Number.isFinite(n) ? Math.round(n) : 8, 2, 12);
}

export function openWindow(opts?: { id?: string; profileId?: string; cwd?: string; tabKey?: string; fromWindowId?: string; restore?: boolean }): string | null {
  let targetId = opts?.id ?? "";
  if (targetId && workspaces.has(targetId)) {
    windowRefs.get(targetId)?.focus();
    return targetId;
  }
  if (workspaceIds().length >= windowQuota()) {
    showToast(`最多同时打开 ${windowQuota()} 个窗口`, "warning");
    return null;
  }
  if (!targetId) {
    do { targetId = `w${nextWindowNum++}`; } while (workspaces.has(targetId));
  } else {
    const n = maxNumericSuffix([targetId], "w");
    if (n > 0) nextWindowNum = Math.max(nextWindowNum, n + 1);
  }
  ensureWorkspace(targetId);
  let restored = false;
  let movedBack: { fromId: string; tab: ReturnType<typeof tabs>[number]; index: number } | null = null;
  if (opts?.restore) {
    const saved = savedSecondaryWindows.get(targetId);
    if (saved) {
      restored = restoreWindowPayload(saved, targetId);
      savedSecondaryWindows.delete(targetId);
    }
  }
  if (!restored && opts?.tabKey) {
    const fromId = opts.fromWindowId ?? resolveWorkspaceId();
    const from = workspaces.get(fromId);
    const tab = from ? from.tabs().find((t) => t.key === opts.tabKey) : undefined;
    if (!from || !tab) {
      workspaces.delete(targetId);
      return null;
    }
    const prevTabs = from.tabs();
    const movedIndex = prevTabs.findIndex((t) => t.key === tab.key);
    from.tabs.set(prevTabs.filter((t) => t.key !== tab.key));
    if (from.activeTabKey() === tab.key) {
      from.activeTabKey.set(from.tabs()[0]?.key ?? "");
    }
    movedBack = { fromId: fromId, tab, index: Math.max(0, movedIndex) };
    const w = ensureWorkspace(targetId);
    w.tabs.set([tab]);
    w.activeTabKey.set(tab.key);
    cancelPasteGuardIfNotSession(findLeaf(tab.tree, tab.activePaneId)?.sessionId ?? null);
  } else if (!restored) {
    withWindow(targetId, () => {
      const t = makeTab(opts?.profileId, opts?.cwd);
      if (t) {
        tabs.set([t]);
        activeTabKey.set(t.key);
      }
    });
    withWindow(targetId, () => refreshMetas());
  }
  if (windowFactory) {
    try {
      const ref = Window.open((windowFactory as (id: string) => never)(targetId), {
        id: targetId,
        title: "Nori",
        titleBar: { style: "hidden", height: 40, controls: "app" },
        closeOnPress: false,
        minSize: { width: 480, height: 340 },
        defaultSize: { width: 1080, height: 700 },
        defaultPosition: "center",
        backdrop: windowBackdropAttr(),
      } as never);
      registerWindowRef(targetId, ref);
    } catch (err) {
      const w = workspaces.get(targetId);
      if (w) {
        for (const t of w.tabs()) {
          for (const l of collectLeaves(t.tree)) {
            try { Term.closeSession(l.sessionId); } catch { /* already gone */ }
          }
        }
      }
      workspaces.delete(targetId);
      if (movedBack) {
        const from = workspaces.get(movedBack.fromId);
        if (from) {
          const cur = from.tabs();
          const at = Math.min(movedBack.index, cur.length);
          from.tabs.set([...cur.slice(0, at), movedBack.tab, ...cur.slice(at)]);
          if (!from.activeTabKey()) from.activeTabKey.set(movedBack.tab.key);
        }
      }
      showToast(`无法打开新窗口：${String(err)}`, "error");
      persistWorkspace(true);
      return null;
    }
  }
  refreshMetas();
  persistWorkspace(true);
  return targetId;
}

/** Test-only: create an isolated secondary workspace without asking the OS for a real window. */
export function createDetachedWorkspaceForTest(id: string, sourceWinId: string, tabKey: string): boolean {
  const from = workspaces.get(sourceWinId);
  const tab = from?.tabs().find((t) => t.key === tabKey);
  if (!from || !tab) return false;
  ensureWorkspace(id);
  from.tabs.set(from.tabs().filter((t) => t.key !== tabKey));
  if (from.activeTabKey() === tabKey) from.activeTabKey.set(from.tabs()[0]?.key ?? "");
  const w = ensureWorkspace(id);
  w.tabs.set([tab]);
  w.activeTabKey.set(tab.key);
  refreshMetas();
  persistWorkspace(true);
  return true;
}

let restorePending = false;
export function restoreSecondaryWindows(): void {
  if (!restorePending || !windowFactory) return;
  restorePending = false;
  for (const id of Array.from(savedSecondaryWindows.keys())) {
    if (workspaceIds().length >= windowQuota()) break;
    try {
      openWindow({ id, restore: true });
    } catch {
      savedSecondaryWindows.delete(id);
    }
  }
}

export function closeWorkspaceWindow(id: string): void {
  if (id === "main") return;
  const w = workspaces.get(id);
  if (w) {
    for (const t of w.tabs()) {
      for (const l of collectLeaves(t.tree)) {
        try { Term.closeSession(l.sessionId); } catch { /* already gone */ }
      }
    }
  }
  windowRefs.get(id)?.close();
  windowRefs.delete(id);
  workspaces.delete(id);
  if (activeWindowId === id) activeWindowId = "main";
  refreshMetas();
  persistWorkspace(true);
}

/** Called by close buttons/OS close requests on a window. */
export function requestCloseThisWindow(id?: string): void {
  const target = id ?? resolveWorkspaceId();
  // During an MSIX self-update Windows' deployment service force-closes windows. Never let the
  // busy-shell confirmation or multi-window cleanup deadlock that shutdown: exit immediately.
  if (updateState().status === "applying") {
    closeWindowCleanly(target);
    return;
  }
  if (target === "main") {
    requestWindowClose();
    return;
  }
  closeWorkspaceWindow(target);
}

/** Test-only hook: simulates a cold start restore with fresh id counters. */
export function resetWorkspaceSequencesForTest(): void {
  nextTabNum = 1;
  nextPaneNum = 1;
}

export function initStoreOnce(): void {
  if (booted) return;
  booted = true;
  applyConfigState(initialCs);
  if (initialCs.warning) {
    showToast("配置文件格式无效，已备份原文件并恢复默认设置", "warning");
  }
  try {
    explorerMenu.set(!configState().portable && !Term.isMsix() && Term.explorerMenuEnabled());
  } catch {
    explorerMenu.set(false);
  }

  // Restore workspace (tabs + split trees + working directories) if enabled and saved.
  let restored = false;
  if (initialCs.config.restoreSession) {
    try {
      restored = restoreWorkspaceFromSaved(Term.loadSession());
    } catch {
      // Fall through to default single tab.
    }
  }
  if (!restored) {
    const first = makeTab(initialCs.config.defaultProfileId, Term.initialLaunchCwd());
    if (first) {
      tabs.set([first]);
      activeTabKey.set(first.key);
    } else {
      tabs.set([]);
      activeTabKey.set("");
    }
  }

  refreshMetas();
  refreshUpdateState();

  // Periodic light metadata/status refresh (1 s). Terminal canvas uses its own 120 Hz redraw signature.
  setInterval(() => {
    refreshMetas();
    if (viewMode() === "about" || commandOpen() === false) {
      const st = updateState().status;
      if (st !== "idle" && st !== "upToDate") refreshUpdateState();
    }
    for (const id of workspaceIds()) {
      withWindow(id, () => {
        const t = activeTab();
        if (!t) return;
        const leaf = findLeaf(t.tree, t.activePaneId);
        if (!leaf) return;
        const m = metas()[leaf.sessionId];
        if (m && m.cwd) {
          if (isSshProfileId(t.profileId)) {
            const label = sshHostLabel(t.profileId);
            tabs.update((list) => list.map((x) => (x.key === t.key ? { ...x, cwd: m.cwd!, title: label } : x)));
          } else {
            const short = shortCwd(m.cwd);
            tabs.update((list) => list.map((x) => (x.key === t.key ? { ...x, cwd: m.cwd!, title: m.title || short } : x)));
          }
        }
      });
    }
  }, 1000);

  // Theme hot reload: poll the user themes directory fingerprint at a low cost.
  setInterval(() => {
    pollThemesHotReload();
  }, 1800);

  // Background silent update check once after startup (only when enabled and online allowed).
  if (initialCs.config.autoCheckUpdates) {
    setTimeout(() => {
      try {
        Term.checkUpdates(false);
      } catch {
        // Offline / sandbox — ignore silently.
      }
    }, 2500);
  }
}

function remapTreeSessions(node: TreeNode, fallbackProf: Profile, created: number[], seenPaneIds: Set<string>): TreeNode {
  if (node.type === "leaf") {
    const launch = node.profileId
      ? resolveLaunchProfile(node.profileId)
      : { profile: fallbackProf, launchArg: fallbackProf.id, leafProfileId: fallbackProf.id, isSsh: false };
    const prof = launch.profile;
    const cwd = launch.isSsh ? (node.cwd || "") : (node.cwd || prof.cwd || "");
    const sid = Term.createSession(100, 28, launch.launchArg, cwd, prof.encoding || "");
    created.push(sid);
    let paneId = typeof node.paneId === "string" ? node.paneId.trim() : "";
    if (!paneId || seenPaneIds.has(paneId)) paneId = `p${nextPaneNum++}`;
    seenPaneIds.add(paneId);
    return { ...node, paneId, sessionId: sid, profileId: launch.leafProfileId, cwd };
  }
  return {
    ...node,
    first: remapTreeSessions(node.first, fallbackProf, created, seenPaneIds),
    second: remapTreeSessions(node.second, fallbackProf, created, seenPaneIds),
  };
}

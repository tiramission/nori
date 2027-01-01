import { Clipboard, colorScheme, computed, setColorScheme, signal } from "nsh";
import { currentWindow } from "nsh/desktop";
import type { WindowRef } from "nsh/desktop";
import { Term } from "nori-native";
import type {
  AppConfig,
  CommandItem,
  ConfigState,
  LeafNode,
  MetaInfo,
  Palette,
  Profile,
  TabModel,
  TreeNode,
  UpdateInfo,
  WindowBackdropChoice,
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
      clipboardWrite: "allow",
      keybindings: { ...DEFAULT_KEYBINDINGS },
    };
    return {
      config: fb,
      warning: null,
      paths: { configFile: "", sessionFile: "", dataDir: "", logsDir: "", installedDataDir: "" },
      portable: false,
      msix: false,
      version: "0.1.11",
      systemDark: true,
      backdropSupported: true,
    };
  }
}

const initialCs = loadInitialConfig();
export const configState = signal<ConfigState>(initialCs);
export const config = computed(() => configState().config);
export const appVersion = initialCs.version || "0.1.11";

let allPalettesCache: Palette[] | null = null;
export function allPalettes(): Palette[] {
  if (!allPalettesCache) {
    allPalettesCache = safeParse<Palette[]>(Term.palettesJson(), []);
  }
  return allPalettesCache;
}

export function paletteById(id: string): Palette | undefined {
  return allPalettes().find((p) => p.id === id);
}

export const palette = computed<Palette>(() => {
  const th = config().theme;
  if (!th || th === "system") {
    return (
      paletteById(colorScheme() === "light" ? "nori-paper" : "nori-aurora") ||
      allPalettes()[0]
    );
  }
  return paletteById(th) || allPalettes()[0];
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
let backdropTransitionTimer: ReturnType<typeof setTimeout> | undefined;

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
    if (windowBackdropAttr() !== target) windowBackdropAttr.set(target);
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
        windowBackdropAttr.set("none");
      }, 60);
    } else {
      windowBackdropAttr.set("none");
    }
  }
}

/** Stage the window backdrop after configState changed (safe to call at any time). */
export function syncWindowBackdrop(cs: ConfigState = configState()): void {
  applyWindowBackdropTarget(targetWindowBackdropAttr(cs));
}

export const tabs = signal<TabModel[]>([]);
export const activeTabKey = signal<string>("");
export const viewMode = signal<"terminal" | "settings" | "about">("terminal");
export const commandOpen = signal<boolean>(false);
export const commandQuery = signal<string>("");
export const searchOpen = signal<boolean>(false);
export const searchQuery = signal<string>("");
export const searchCase = signal<boolean>(false);
export const searchInfo = signal<{ count: number; activeIndex: number }>({ count: 0, activeIndex: 0 });
export const toastMessage = signal<string>("");
export type ToastTone = "info" | "success" | "warning" | "error";
export const toastTone = signal<ToastTone>("info");
export const confirmClose = signal<{ kind: "pane" | "tab" | "window"; tabKey: string; paneId?: string } | null>(null);
export const pasteGuard = signal<{ sessionId: number; lines: number; preview: string } | null>(null);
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
export const imeState = signal<{ paneId: string; text: string } | null>(null);
export const focusNonce = signal<number>(0);
export const configNotice = signal<string>("");
export const settingsTab = signal<string>("appearance");
/** Whether the main window currently has OS keyboard focus (drives DEC 1004 reports). */
export const windowFocused = signal<boolean>(true);
/** Whether the main window is in fullscreen mode. */
export const windowFullScreen = signal<boolean>(false);
/** Pending external link confirmation (OSC 8 hyperlinks only open after explicit consent). */
export const linkConfirm = signal<{ url: string } | null>(null);

let nextTabNum = 1;
let nextPaneNum = 1;
let booted = false;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let lastPersistMs = 0;

export function showToast(msg: string, tone: ToastTone = "info"): void {
  toastMessage.set(msg);
  toastTone.set(tone);
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.set("");
    toastTone.set("info");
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

export function persistWorkspace(force = false): void {
  if (!config().restoreSession && !force) return;
  const now = Date.now();
  if (!force && now - lastPersistMs < 350) return;
  lastPersistMs = now;
  try {
    const payload = {
      version: 1,
      activeTabKey: activeTabKey(),
      tabs: tabs().map((t) => ({
        key: t.key,
        profileId: t.profileId,
        title: t.title,
        cwd: t.cwd,
        tree: t.tree,
        activePaneId: t.activePaneId,
      })),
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
  const prof = profileId ? profileFor(profileId) : defaultProfile();
  const launchCwd = (cwd ?? "").trim() || Term.initialLaunchCwd() || prof.cwd || "";
  let sid = 0;
  try {
    sid = Term.createSession(100, 28, prof.id, launchCwd, prof.encoding || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`无法启动 Shell「${prof.name}」：${msg}`, "error");
    return null;
  }
  const paneId = `p${nextPaneNum++}`;
  const tabKey = `t${nextTabNum++}`;
  const meta = safeParse<MetaInfo>(Term.metaJson(sid), { exists: true, running: true, exitCode: 0 });
  const tree = makeTreeForSession(paneId, sid, prof, meta.cwd || launchCwd);
  return {
    key: tabKey,
    title: meta.cwd || launchCwd ? shortCwd(meta.cwd || launchCwd) : prof.name,
    profileId: prof.id,
    tree,
    activePaneId: paneId,
    cwd: meta.cwd || launchCwd,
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
  for (const t of tabs()) {
    for (const l of collectLeaves(t.tree)) ids.push(l.sessionId);
  }
  const next: Record<number, MetaInfo> = {};
  for (const id of ids) {
    next[id] = safeParse<MetaInfo>(Term.metaJson(id), { exists: false, running: false, exitCode: -1 });
  }
  metas.set(next);
}

export function splitPane(dir: "row" | "column", profileId?: string, cwdOverride?: string): void {
  const tab = activeTab();
  if (!tab) {
    newTab(profileId);
    return;
  }
  const curLeaf = findLeaf(tab.tree, tab.activePaneId) ?? collectLeaves(tab.tree)[0];
  const prof = profileId ? profileFor(profileId) : profileFor(curLeaf?.profileId);
  const curMeta = curLeaf ? safeParse<MetaInfo>(Term.metaJson(curLeaf.sessionId), null as unknown as MetaInfo) : null;
  const cwd = (cwdOverride ?? "").trim() || curMeta?.cwd || curLeaf?.cwd || tab.cwd || "";
  let sid = 0;
  try {
    sid = Term.createSession(80, 24, prof.id, cwd, prof.encoding || "");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`分屏启动 Shell「${prof.name}」失败：${msg}`, "error");
    return;
  }
  const newTreeJson = Term.splitTreeSplit(JSON.stringify(tab.tree), curLeaf?.paneId ?? "", dir, prof.id, sid, cwd);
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
  else if (req.kind === "window") closeWindowCleanly();
}

/** Ask to close the whole window, routing through the running-task confirmation. */
export function requestWindowClose(): void {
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
    confirmClose.set({ kind: "window", tabKey: activeTabKey() });
  } else {
    closeWindowCleanly();
  }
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

export function exportCurrentBuffer(): void {
  const sid = activeSessionId();
  if (sid === null) return;
  try {
    const path = Term.exportBuffer(sid, "");
    showToast("回滚已导出: " + shortCwd(path), "success");
  } catch (err) {
    showToast("导出失败: " + String(err), "error");
  }
}

export function toggleExplorerMenu(): void {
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
let testWindowCloseCalls = 0;

/** Remember the main window handle so global close actions work outside render context. */
export function registerMainWindow(w: WindowRef | null): void {
  registeredMainWindow = w;
}

/** Test-only hook: lets headless tests assert window-close requests without killing the app. */
export function installTestWindowCloseHook(): void {
  testWindowCloseHook = () => {
    testWindowCloseCalls += 1;
  };
}

export function testWindowCloseCount(): number {
  return testWindowCloseCalls;
}

function WindowGetRef() {
  if (registeredMainWindow) return registeredMainWindow;
  try {
    return currentWindow();
  } catch {
    return null;
  }
}

export function closeWindowCleanly(): void {
  Term.closeAllSessions();
  if (testWindowCloseHook) {
    testWindowCloseHook();
    return;
  }
  const w = WindowGetRef();
  if (w) w.close();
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
    { id: "next-tab", title: "下一个标签页", subtitle: "循环切换到下一个标签", keywords: "next tab 标签 切换", shortcut: shortcutDisplay(kb.nextTab), group: "标签与分屏" },
    { id: "prev-tab", title: "上一个标签页", subtitle: "循环切换到上一个标签", keywords: "previous tab 标签 切换", shortcut: shortcutDisplay(kb.prevTab), group: "标签与分屏" },
    { id: "search", title: "搜索回滚缓冲区", subtitle: "高亮匹配内容并支持上一个/下一个跳转", keywords: "search find 查找 搜索", shortcut: shortcutDisplay(kb.search), group: "终端" },
    { id: "prev-prompt", title: "跳转到上一个提示符", subtitle: "按 OSC 133 提示符标记向前跳转", keywords: "prompt previous jump 提示符 上一个", shortcut: shortcutDisplay(kb.previousPrompt), group: "终端" },
    { id: "next-prompt", title: "跳转到下一个提示符", subtitle: "按 OSC 133 提示符标记向后跳转", keywords: "prompt next jump 提示符 下一个", shortcut: shortcutDisplay(kb.nextPrompt), group: "终端" },
    { id: "export-buffer", title: "导出当前回滚缓冲区", subtitle: "将终端历史文本保存为 .txt 文件", keywords: "export save buffer txt log 导出", group: "终端" },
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
    { id: "explorer-menu-toggle", title: "切换资源管理器右键菜单", subtitle: "在 HKCU 下注册或移除“在此处打开 Nori”（便携模式不可用）", keywords: "context menu explorer 右键 资源管理器", group: "系统" },
  ];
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
      if (l === "equal") return "=";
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
    case "next-tab":
      stepTab(1);
      break;
    case "prev-tab":
      stepTab(-1);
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

/**
 * Rebuilds the saved workspace (tabs + split trees). Each saved tab is restored independently:
 * a malformed or unspawnable tab is skipped and its partial sessions closed, without discarding
 * the remaining tabs. Tab keys and pane ids are made unique and the id counters are advanced
 * past every restored id so new tabs/panes never collide with restored ones.
 */
export function restoreWorkspaceFromSaved(raw: string): boolean {
  const saved = safeParse<{ tabs?: Array<{ profileId?: string; cwd?: string; tree?: TreeNode; key?: string; activePaneId?: string }>; activeTabKey?: string }>(raw, {});
  const savedTabs = Array.isArray(saved.tabs) ? saved.tabs.slice(0, 32) : [];
  if (savedTabs.length === 0) return false;

  // Pre-scan every saved id before generating anything so `tN`/`pN` counters stay above them.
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
      seenTabKeys.add(key);
      rebuilt.push({
        key,
        title: st.cwd ? shortCwd(st.cwd) : shortCwd(meta.cwd || ""),
        profileId: prof.id,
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
  activeTabKey.set(saved.activeTabKey && activeKeys.has(saved.activeTabKey) ? saved.activeTabKey : rebuilt[0].key);
  return true;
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
    explorerMenu.set(!configState().portable && Term.explorerMenuEnabled());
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
    const t = activeTab();
    if (t) {
      const leaf = findLeaf(t.tree, t.activePaneId);
      if (leaf) {
        const m = metas()[leaf.sessionId];
        if (m && m.cwd) {
          const short = shortCwd(m.cwd);
          tabs.update((list) => list.map((x) => (x.key === t.key ? { ...x, cwd: m.cwd!, title: m.title || short } : x)));
        }
      }
    }
  }, 1000);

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
    const prof = node.profileId ? profileFor(node.profileId) : fallbackProf;
    const cwd = node.cwd || prof.cwd || "";
    const sid = Term.createSession(100, 28, prof.id, cwd, prof.encoding || "");
    created.push(sid);
    let paneId = typeof node.paneId === "string" ? node.paneId.trim() : "";
    if (!paneId || seenPaneIds.has(paneId)) paneId = `p${nextPaneNum++}`;
    seenPaneIds.add(paneId);
    return { ...node, paneId, sessionId: sid, profileId: prof.id, cwd };
  }
  return {
    ...node,
    first: remapTreeSessions(node.first, fallbackProf, created, seenPaneIds),
    second: remapTreeSessions(node.second, fallbackProf, created, seenPaneIds),
  };
}

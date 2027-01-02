import { host } from "nsh";
import { homedir } from "os";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "fs/promises";
import { Term } from "nori-native";
import {
  acceptCloseConfirm,
  cancelCloseConfirm,
  cancelAllPendingPastes,
  setImeComposition,
  activeTabKey,
  activeSessionId,
  applySearch,
  backdropSupported,
  closeSearchBar,
  commandOpen,
  commandQuery,
  config,
  configNotice,
  materialActive,
  materialOverlayOpacity,
  termColors,
  windowBackdropAttr,
  confirmClose,
  confirmPendingPaste,
  dispatchAction,
  focusPane,
  metas,
  newTab,
  openCommandPalette,
  pasteGuard,
  pasteTextToSession,
  refreshMetas,
  reloadConfigDisk,
  resetConfigDefaults,
  requestClosePane,
  requestCloseTab,
  requestWindowClose,
  installTestWindowCloseHook,
  testWindowCloseCount,
  testWindowHideCount,
  quitNori,
  toggleQuakeFromSettings,
  restartPane,
  runCommand,
  savePatch,
  searchCase,
  searchInfo,
  searchOpen,
  searchQuery,
  selectTab,
  splitPane,
  stepSearch,
  tabs,
  updateState,
  viewMode,
  closePaneNow,
  closeTabNow,
  restoreWorkspaceFromSaved,
  restoreSecondaryWindows,
  resetWorkspaceSequencesForTest,
  validateKeybindings,
  withWindow,
  workspaceIds,
  resolveWorkspaceId,
  openWindow,
  closeWorkspaceWindow,
  createDetachedWorkspaceForTest,
  newWindow,
  moveTabToNewWindow,
  reorderTab,
  saveCurrentAsTemplate,
  launchWorkspaceTemplate,
  deleteWorkspaceTemplate,
  windowQuota,
  quakeVisible,
  quakeStatus,
  quakeStatusDetail,
  quakeTargetBounds,
  toggleQuakeWindow,
  showQuakeWindow,
  hideQuakeWindow,
  positionQuakeWindow,
  windowRefFor,
  themeState,
  refreshThemeRegistry,
  pollThemesHotReload,
  sshStateSnapshot,
  sshHosts,
  saveSshHost,
  deleteSshHost,
  winWidth,
  exportCurrentBuffer,
} from "./store";
import { normalizeEncodingInput, splitArgs } from "./types";

interface BridgeMsg {
  id?: string;
  action?: string;
  args?: Record<string, unknown>;
}

let installed = false;

function snapshot() {
  refreshMetas();
  const wins = workspaceIds().map((id) =>
    withWindow(id, () => ({
      id,
      activeTabKey: activeTabKey(),
      activeSessionId: activeSessionId(),
      tabs: tabs(),
      viewMode: viewMode(),
      confirmClose: confirmClose(),
    }))
  );
  return {
    ok: true,
    windowId: resolveWorkspaceId(),
    windows: wins,
    version: Term.appVersion(),
    build: Term.buildNumber(),
    portable: Term.isPortable(),
    msix: Term.isMsix(),
    dataDir: Term.dataDir(),
    logsDir: Term.logsDir(),
    activeTabKey: activeTabKey(),
    activeSessionId: activeSessionId(),
    tabs: tabs(),
    metas: metas(),
    config: config(),
    configNotice: configNotice(),
    viewMode: viewMode(),
    searchOpen: searchOpen(),
    searchQuery: searchQuery(),
    searchInfo: searchInfo(),
    commandOpen: commandOpen(),
    commandQuery: commandQuery(),
    pasteGuard: pasteGuard(),
    confirmClose: confirmClose(),
    updateState: updateState(),
    windowCloseCalls: testWindowCloseCount(),
    windowHideCalls: testWindowHideCount(),
    engine: Term.nativeEngineInfo(),
    transport: Term.transportInfoJson(),
    themeState: themeState(),
    sshState: sshStateSnapshot(),
    sshHosts: sshHosts(),
    sidebarVisible: config().sidebarVisible !== false,
    backdropSupported: backdropSupported(),
    winWidth: winWidth(),
  };
}

function handle(msg: BridgeMsg): unknown {
  const a = msg.action ?? "";
  const p = msg.args ?? {};
  const scopedWin = p.windowId !== undefined && p.windowId !== null ? String(p.windowId) : "";
  if (scopedWin) {
    const rest: Record<string, unknown> = {};
    for (const k of Object.keys(p)) if (k !== "windowId") rest[k] = p[k];
    return withWindow(scopedWin, () => handle({ id: msg.id, action: a, args: rest }));
  }
  const num = (k: string, def = 0) => (p[k] !== undefined && p[k] !== null ? Number(p[k]) : def);
  const str = (k: string, def = "") => (p[k] !== undefined && p[k] !== null ? String(p[k]) : def);

  switch (a) {
    case "state":
    case "ping":
      return snapshot();
    case "bufferText": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      return { sessionId: sid, text: Term.bufferText(sid) };
    }
    case "prompts": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      return { sessionId: sid, ...JSON.parse(Term.promptsJson(sid)) };
    }
    case "shellIntegrationInfo":
      return JSON.parse(Term.shellIntegrationInfoJson());
    case "selection": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      return { sessionId: sid, text: Term.selectionText(sid), has: Term.hasSelection(sid), metrics: Term.cellMetricsJson() };
    }
    case "clearSelection": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      Term.clearSelection(sid);
      return { sessionId: sid, has: Term.hasSelection(sid) };
    }
    case "write": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      const ok = Term.writeInput(sid, str("text"));
      return { written: ok, sessionId: sid };
    }
    case "exec": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      const ok = Term.writeInput(sid, str("text") + "\r");
      return { written: ok, sessionId: sid };
    }
    case "paste":
      pasteTextToSession(num("sessionId", activeSessionId() ?? 0), str("text"));
      return snapshot();
    case "confirmPaste":
      confirmPendingPaste();
      return snapshot();
    case "cancelPaste":
      cancelAllPendingPastes();
      setImeComposition(null, "");
      return snapshot();
    case "imeComposition":
      setImeComposition(p.paneId ? str("paneId") : null, str("text"));
      return snapshot();
    case "runCommand":
      runCommand(str("id"));
      return snapshot();
    case "action":
      dispatchAction(str("name"));
      return snapshot();
    case "newTab": {
      const t = newTab(p.profileId ? str("profileId") : undefined, p.cwd ? str("cwd") : undefined);
      if (!t) throw new Error("newTab failed");
      return { tabKey: t.key, sessionId: (t.tree as { sessionId?: number }).sessionId ?? null, snapshot: snapshot() };
    }
    case "split":
      splitPane(str("dir", "row") === "column" ? "column" : "row", p.profileId ? str("profileId") : undefined);
      return snapshot();
    case "selectTab":
      selectTab(str("key"));
      return snapshot();
    case "focusPane":
      focusPane(str("tabKey"), str("paneId"));
      return snapshot();
    case "closePane":
      closePaneNow(str("tabKey"), str("paneId"));
      return snapshot();
    case "closeTab":
      closeTabNow(str("tabKey"));
      return snapshot();
    case "requestClosePane":
      requestClosePane(p.tabKey ? str("tabKey") : undefined, p.paneId ? str("paneId") : undefined);
      return snapshot();
    case "requestCloseTab":
      requestCloseTab(p.tabKey ? str("tabKey") : undefined);
      return snapshot();
    case "cancelClose":
      cancelCloseConfirm();
      return snapshot();
    case "acceptClose": {
      acceptCloseConfirm();
      return snapshot();
    }
    case "installCloseHook": {
      installTestWindowCloseHook();
      return { windowCloseCalls: testWindowCloseCount(), windowHideCalls: testWindowHideCount() };
    }
    case "requestWindowClose": {
      requestWindowClose();
      return snapshot();
    }
    case "quitNori": {
      quitNori();
      return snapshot();
    }
    case "setConfig": {
      const patch = (p.patch ?? {}) as Record<string, unknown>;
      const ok = savePatch(patch);
      return {
        ok,
        config: config(),
        saved: JSON.parse(Term.loadConfigStateJson()).config,
        material: {
          active: materialActive(),
          backdrop: windowBackdropAttr(),
          overlayOpacity: materialOverlayOpacity(),
          terminalBg: termColors().background,
        },
      };
    }
    case "saveFullConfig": {
      Term.saveConfig(str("json"));
      reloadConfigDisk();
      return { config: config() };
    }
    case "rawConfigState":
      return JSON.parse(Term.loadConfigStateJson());
    case "materialState":
      return {
        active: materialActive(),
        backdrop: windowBackdropAttr(),
        overlayOpacity: materialOverlayOpacity(),
        terminalBg: termColors().background,
      };
    case "reloadConfig":
      reloadConfigDisk();
      return { config: config(), configNotice: configNotice() };
    case "writeRawConfigFile": {
      const st = JSON.parse(Term.loadConfigStateJson()) as { paths?: { configFile?: string } };
      const cfgPath = st.paths?.configFile || "";
      if (!cfgPath) throw new Error("config path unavailable");
      Term.bridgeFileWrite(cfgPath, str("text"));
      return { path: cfgPath };
    }
    case "resetConfig":
      resetConfigDefaults();
      return { config: config() };
    case "restart":
      restartPane(num("sessionId"));
      return snapshot();
    case "exitSession": {
      const sid = num("sessionId");
      Term.writeInput(sid, "exit\r");
      return { sessionId: sid };
    }
    case "search":
      searchQuery.set(str("query"));
      if (p.caseSensitive !== undefined) searchCase.set(Boolean(p.caseSensitive));
      searchOpen.set(true);
      applySearch(num("sessionId", activeSessionId() ?? 0) || undefined);
      return { searchInfo: searchInfo(), query: searchQuery() };
    case "stepSearch":
      stepSearch(num("delta", 1));
      return { searchInfo: searchInfo() };
    case "closeSearch":
      closeSearchBar();
      return snapshot();
    case "setViewMode":
      viewMode.set(str("mode", "terminal") as "terminal" | "settings" | "about");
      return snapshot();
    case "openPalette":
      openCommandPalette();
      return snapshot();
    case "closePalette":
      commandOpen.set(false);
      commandQuery.set("");
      return snapshot();
    case "setPaletteQuery":
      commandQuery.set(str("query"));
      return snapshot();
    case "imePositions":
      return { positions: Term.imePositionsJson() };
    case "imePosition": {
      const okPos = Term.setImeCursorPos(num("x", 120), num("y", 200), num("w", 8.4), num("h", 18));
      return { positioned: okPos, positions: Term.imePositionsJson() };
    }
    case "exportBuffer": {
      const sid = num("sessionId", activeSessionId() ?? 0);
      try {
        const info = JSON.parse(Term.exportBufferInfo(sid, str("destPath"))) as { path?: string; lines?: number; bytes?: number };
        if (info && typeof info.path === "string") {
          return { path: info.path, lines: info.lines ?? 0, bytes: info.bytes ?? 0 };
        }
      } catch {
        // fall back to path-only export
      }
      const path = Term.exportBuffer(sid, str("destPath"));
      return { path, lines: 0, bytes: 0 };
    }
    case "exportCurrentBuffer": {
      exportCurrentBuffer(p.sessionId !== undefined ? num("sessionId") : undefined);
      return snapshot();
    }
    case "themesState":
      return { themeState: themeState() };
    case "reloadThemes":
      return { result: refreshThemeRegistry(false), themeState: themeState(), config: config() };
    case "pollThemes":
      return { changed: pollThemesHotReload(), themeState: themeState(), config: config() };
    case "sshState":
      return { sshState: sshStateSnapshot(), sshHosts: sshHosts() };
    case "saveSshHost": {
      const host = saveSshHost((p.host ?? {}) as never);
      return { host, sshHosts: sshHosts(), config: config() };
    }
    case "deleteSshHost": {
      const ok = deleteSshHost(str("id"));
      return { ok, sshHosts: sshHosts() };
    }
    case "parseSshTarget": {
      const raw = Term.parseSshTargetJson(str("input"));
      return { result: JSON.parse(raw) };
    }
    case "sshConfigHosts": {
      try {
        return { hosts: JSON.parse(Term.sshConfigHostsJson()) };
      } catch (err) {
        return { hosts: [], error: err instanceof Error ? err.message : String(err) };
      }
    }
    case "sshProfile": {
      try {
        return { profile: JSON.parse(Term.sshProfileJson(str("hostJson"))) };
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
    }
    case "fileWrite":
      return { ok: Term.bridgeFileWrite(str("path"), str("content")) };
    case "fileDelete":
      return { ok: Term.bridgeFileDelete(str("path")) };
    case "fileRead":
      return { text: Term.bridgeFileRead(str("path")) };
    case "setExplorerMenu":
      Term.setExplorerMenu(Boolean(p.enabled));
      return { enabled: Term.explorerMenuEnabled() };
    case "closeAllSessions":
      Term.closeAllSessions();
      return { closed: true };
    case "restoreSavedWorkspace": {
      const raw = p.raw !== undefined ? str("raw") : Term.loadSession();
      Term.closeAllSessions();
      let ok = false;
      withWindow("main", () => {
        tabs.set([]);
        activeTabKey.set("");
        resetWorkspaceSequencesForTest();
        ok = restoreWorkspaceFromSaved(raw);
        if (!ok) {
          tabs.set([]);
          activeTabKey.set("");
        }
      });
      return { ok, snapshot: snapshot() };
    }
    case "restoreSecondary": {
      restoreSecondaryWindows();
      return { windows: workspaceIds(), snapshot: snapshot() };
    }
    case "openWindow": {
      const id = openWindow({
        id: p.id ? str("id") : undefined,
        profileId: p.profileId ? str("profileId") : undefined,
        cwd: p.cwd ? str("cwd") : undefined,
      });
      return { windowId: id, quota: windowQuota(), windows: workspaceIds(), snapshot: snapshot() };
    }
    case "newWindow": {
      const id = newWindow(p.profileId ? str("profileId") : undefined, p.cwd ? str("cwd") : undefined);
      return { windowId: id, windows: workspaceIds(), snapshot: snapshot() };
    }
    case "closeWindow": {
      const id = str("id");
      if (id && id !== "main") closeWorkspaceWindow(id);
      return { windows: workspaceIds(), snapshot: snapshot() };
    }
    case "createDetachedWorkspace": {
      const ok = createDetachedWorkspaceForTest(str("id", "w99"), str("sourceWinId", "main"), str("tabKey"));
      return { ok, windows: workspaceIds(), snapshot: snapshot() };
    }
    case "moveTabToNewWindow": {
      const source = p.windowId ? str("windowId") : resolveWorkspaceId();
      const id = withWindow(source, () => moveTabToNewWindow(p.tabKey ? str("tabKey") : undefined, source));
      return { windowId: id, windows: workspaceIds(), snapshot: snapshot() };
    }
    case "reorderTab": {
      const ok = reorderTab(str("from"), str("to"));
      return { ok, tabs: tabs().map((t) => t.key), snapshot: snapshot() };
    }
    case "saveTemplate": {
      const tpl = saveCurrentAsTemplate(str("name"));
      return { template: tpl, templates: config().workspaceTemplates || [], snapshot: snapshot() };
    }
    case "launchTemplate": {
      const ok = launchWorkspaceTemplate(str("id"), Boolean(p.confirmed));
      return { ok, tabs: tabs().map((t) => t.key), confirmClose: confirmClose(), snapshot: snapshot() };
    }
    case "deleteTemplate": {
      const ok = deleteWorkspaceTemplate(str("id"));
      return { ok, templates: config().workspaceTemplates || [] };
    }
    case "toggleQuake":
      toggleQuakeWindow();
      return { visible: quakeVisible(), status: quakeStatus(), detail: quakeStatusDetail(), bounds: quakeTargetBounds(), windows: workspaceIds() };
    case "toggleQuakeFromSettings":
      toggleQuakeFromSettings();
      return { visible: quakeVisible(), status: quakeStatus(), detail: quakeStatusDetail(), bounds: quakeTargetBounds(), windows: workspaceIds() };
    case "showQuake":
      showQuakeWindow();
      return { visible: quakeVisible(), status: quakeStatus(), detail: quakeStatusDetail(), bounds: quakeTargetBounds(), windows: workspaceIds() };
    case "hideQuake":
      hideQuakeWindow();
      return { visible: quakeVisible(), status: quakeStatus(), detail: quakeStatusDetail() };
    case "quakeState":
      return { visible: quakeVisible(), status: quakeStatus(), detail: quakeStatusDetail(), bounds: quakeTargetBounds(), windows: workspaceIds() };
    case "focusWindow": {
      const ref = windowRefFor(str("id", "main"));
      if (ref) { ref.show(); ref.focus(); }
      return { focused: str("id", "main") };
    }
    case "positionQuake":
      positionQuakeWindow();
      return { bounds: quakeTargetBounds() };
    case "parseArgs":
      return { args: splitArgs(str("text")) };
    case "normalizeEncoding":
      return { encoding: normalizeEncodingInput(str("text")) };
    case "validateKeybindings":
      return { error: validateKeybindings(p.map ?? null) };
    default:
      throw new Error(`Unknown nori-test action: ${a}`);
  }
}

const FILE_BRIDGE_DIR = `${homedir().replace(/\\/g, "/")}/.nori-test-bridge`;

function startFileBridge(): void {
  let polling = false;
  const poll = async (): Promise<void> => {
    if (polling) return;
    polling = true;
    try {
      const names = await readdir(FILE_BRIDGE_DIR).catch(() => [] as string[]);
      for (const name of names) {
        const m = /^req-([A-Za-z0-9_-]+)\.json$/.exec(name);
        if (!m) continue;
        const id = m[1];
        const reqPath = `${FILE_BRIDGE_DIR}/${name}`;
        let raw = "";
        try {
          raw = await readFile(reqPath, "utf8");
        } catch {
          continue;
        }
        await unlink(reqPath).catch(() => {});
        let reply: Record<string, unknown>;
        try {
          const msg = JSON.parse(raw) as BridgeMsg;
          const data = handle(msg);
          reply = { id, ok: true, data };
        } catch (err) {
          reply = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
        }
        const tmpPath = `${FILE_BRIDGE_DIR}/res-${id}.tmp`;
        try {
          await writeFile(tmpPath, JSON.stringify(reply));
          await rename(tmpPath, `${FILE_BRIDGE_DIR}/res-${id}.json`);
        } catch {
          // ignore transient write failure
        }
      }
    } finally {
      polling = false;
    }
  };
  void mkdir(FILE_BRIDGE_DIR, { recursive: true }).catch(() => {});
  setInterval(() => {
    void poll();
  }, 25);
}

export function installTestBridge(): void {
  if (installed) return;
  installed = true;
  startFileBridge();
  try {
    if (!host.available()) return;
    host.on("nori-test", (raw: unknown) => {
      const msg = (raw && typeof raw === "object" ? raw : {}) as BridgeMsg;
      const id = msg.id ?? String(Date.now());
      try {
        const data = handle(msg);
        void host.call("nori-test-result", { id, ok: true, data }, { timeout: 15000 }).catch(() => {});
      } catch (err) {
        void host
          .call(
            "nori-test-result",
            { id, ok: false, error: err instanceof Error ? err.message : String(err) },
            { timeout: 15000 }
          )
          .catch(() => {});
      }
    });
    void host.call("nori-bridge-ready", { ok: true, version: Term.appVersion() }, { timeout: 5000 }).catch(() => {});
  } catch {
    // Host event bridge is only available under the headless test host.
  }
}

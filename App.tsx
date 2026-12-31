import {
  Clipboard,
  ErrorBoundary,
  Image,
  effect,
  keymap,
  mount,
  signal,
  Text,
  View,
} from "nsh";
import type { ViewRef } from "nsh";
import type { WindowRef } from "nsh/desktop";
import { Menu, Window, currentWindow } from "nsh/desktop";
import { Term } from "nori-native";
import iconSvg from "./assets/icon.svg";
import {
  activeSessionId,
  activeTab,
  activeTabKey,
  appVersion,
  closeWindowCleanly,
  closeSearchBar,
  commandOpen,
  config,
  confirmClose,
  requestCloseTab,
  dispatchAction,
  focusNonce,
  initStoreOnce,
  metas,
  newTab,
  openAbout,
  openCommandPalette,
  openSettings,
  palette,
  searchOpen,
  selectTab,
  splitPane,
  tabs,
  termColors,
  ui,
  updateState,
  viewMode,
} from "./src/store";
import { SplitTreeView } from "./src/SplitTreeView";
import { SettingsView } from "./src/SettingsView";
import { AboutView } from "./src/AboutView";
import {
  CloseConfirmDialog,
  CommandPalette,
  PasteGuardBanner,
  SearchBar,
  ToastBanner,
  WelcomeBanner,
} from "./src/Overlays";
import { installTestBridge } from "./src/testBridge";
import { collectLeaves, encodingLabel, shortCwd, transportLabel } from "./src/types";

let savedWindowRef: WindowRef | null = null;

function getWindow(): WindowRef | null {
  if (savedWindowRef) return savedWindowRef;
  try {
    return currentWindow();
  } catch {
    return null;
  }
}

function closeAppWindowNow(): void {
  closeWindowCleanly();
}

function requestWindowClose(): void {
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
    closeAppWindowNow();
  }
}

const winWidth = signal(1240);

function normalizeKeymapStroke(ks: string): string {
  const parts = ks.toLowerCase().split("+");
  const last = parts[parts.length - 1];
  if (last === "=" || last === "+") parts[parts.length - 1] = "equal";
  else if (last === "-") parts[parts.length - 1] = "minus";
  return parts.join("+");
}

function TabPill(props: { tabKey: string }) {
  let suppressUntil = 0;
  const tab = () => tabs().find((t) => t.key === props.tabKey);
  const isActive = () => activeTabKey() === props.tabKey && viewMode() === "terminal";

  const label = () => {
    const t = tab();
    if (!t) return "";
    // Prefer concise cwd leaf name; fall back to profile / title.
    if (t.cwd) return shortCwd(t.cwd);
    return t.title || "Shell";
  };

  return (
    <View
      testID={`tab-${props.tabKey}`}
      onPress={() => {
        if (Date.now() < suppressUntil) return;
        selectTab(props.tabKey);
      }}
      onContextMenu={(e) => {
        void Menu.popup(
          [
            { label: "新建标签页", onSelect: () => newTab() },
            { label: "向右分屏", onSelect: () => splitPane("row") },
            { label: "向下分屏", onSelect: () => splitPane("column") },
            { type: "separator" },
            { label: "关闭标签页", onSelect: () => requestCloseTab(props.tabKey) },
          ],
          e.pagePosition
        );
      }}
      hoverStyle={{ backgroundColor: ui().surfaceAlt }}
      style={{
        height: 30,
        minWidth: winWidth() < 560 || tabs().length > 4 ? 52 : 84,
        maxWidth: winWidth() < 800 ? 145 : 215,
        flexShrink: 1,
        flexGrow: 0,
        marginRight: 3,
        borderRadius: 6,
        paddingLeft: 10,
        paddingRight: 4,
        backgroundColor: isActive() ? ui().bg : "transparent",
        borderWidth: 1,
        borderColor: isActive() ? ui().border : "transparent",
        flexDirection: "row",
        alignItems: "center",
        cursor: "pointer",
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: isActive() ? ui().accent : ui().textMuted,
          marginRight: 6,
          flexShrink: 0,
        }}
      />
      <Text
        style={{ numberOfLines: 1, 
          fontSize: 12,
          fontWeight: isActive() ? "600" : "400",
          color: isActive() ? ui().text : ui().textSecondary,
          flexShrink: 1,
          flex: 1,
        }}
      >
        {label()}
      </Text>
      <View
        testID={`tab-close-${props.tabKey}`}
        onPress={() => {
          suppressUntil = Date.now() + 250;
          requestCloseTab(props.tabKey);
        }}
        hoverStyle={{ backgroundColor: ui().hover }}
        style={{
          width: 20,
          height: 20,
          borderRadius: 4,
          alignItems: "center",
          justifyContent: "center",
          marginLeft: 4,
          flexShrink: 0,
          cursor: "pointer",
        }}
      >
        <Text style={{ fontSize: 12, color: ui().textMuted }}>×</Text>
      </View>
    </View>
  );
}

function TabWorkspace(props: { tabKey: string }) {
  return (
    <View
      testID={`tab-workspace-${props.tabKey}`}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: activeTabKey() === props.tabKey && viewMode() === "terminal" ? "flex" : "none",
        minWidth: 0,
        minHeight: 0,
      }}
    >
      <SplitTreeView tabKey={props.tabKey} isActiveTab={activeTabKey() === props.tabKey} />
    </View>
  );
}

function ToolbarButton(props: {
  label: string;
  testId: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <View
      testID={props.testId}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: ui().hover }}
      style={{
        height: 28,
        minWidth: 30,
        paddingHorizontal: 8,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.active ? ui().accentSoft : "transparent",
        marginRight: 2,
        flexShrink: 0,
        cursor: "pointer",
      }}
    >
      <Text style={{ fontSize: 11, color: props.active ? ui().accent : ui().textSecondary, fontWeight: "600" }}>
        {props.label}
      </Text>
    </View>
  );
}

function TitleBar() {
  const openProfileMenu = (pagePos: { x: number; y: number }) => {
    const items = (config().profiles || []).map((p) => ({
      label: `${p.name}${config().defaultProfileId === p.id ? "（默认）" : ""}`,
      onSelect: () => {
        newTab(p.id);
      },
    }));
    void Menu.popup(items, pagePos);
  };

  return (
    <View
      style={{
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: ui().surface,
        borderBottomWidth: 1,
        borderBottomColor: ui().border,
        paddingLeft: 10,
        flexShrink: 0,
      }}
    >
      <View
        desktop={{ windowDrag: true }}
        style={{ flexDirection: "row", alignItems: "center", marginRight: 10, flexShrink: 0, height: "100%" }}
      >
        <Image src={iconSvg} style={{ width: 20, height: 20, flexShrink: 0 }} />
        {winWidth() >= 540 ? (
          <Text style={{ fontSize: 13, fontWeight: "700", color: ui().text, marginLeft: 6 }}>Nori</Text>
        ) : null}
      </View>

      <View
        desktop={{ windowDrag: true }}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", height: "100%", overflow: "hidden" }}
      >
        <Each of={tabs()} key={(t) => t.key}>
          {(item) => <TabPill tabKey={item().key} />}
        </Each>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 4, flexShrink: 0 }}>
        <View
          testID="new-tab-btn"
          onPress={() => newTab()}
          hoverStyle={{ backgroundColor: ui().hover }}
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <Text style={{ fontSize: 16, color: ui().textSecondary, lineHeight: 18 }}>+</Text>
        </View>
        {winWidth() >= 700 ? (
          <View
            testID="new-tab-menu-btn"
            onPress={(e) => openProfileMenu(e.pagePosition)}
            hoverStyle={{ backgroundColor: ui().hover }}
            style={{
              width: 20,
              height: 28,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              marginRight: 3,
              flexShrink: 0,
            }}
          >
            <Text style={{ fontSize: 10, color: ui().textMuted }}>▾</Text>
          </View>
        ) : null}

        {winWidth() >= 860 ? <ToolbarButton
          testId="toolbar-split"
          label="分屏"
          onPress={() => splitPane("row")}
        /> : null}
        <ToolbarButton
          testId="toolbar-palette"
          label=">_"
          onPress={() => openCommandPalette()}
          active={commandOpen()}
        />
        <ToolbarButton
          testId="toolbar-search"
          label="搜索"
          onPress={() => dispatchAction("search")}
          active={searchOpen()}
        />
        <ToolbarButton
          testId="toolbar-settings"
          label="设置"
          onPress={() => openSettings()}
          active={viewMode() === "settings"}
        />
        {winWidth() >= 660 ? (
          <ToolbarButton
            testId="toolbar-about"
            label="关于"
            onPress={() => openAbout()}
            active={viewMode() === "about"}
          />
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 6, flexShrink: 0 }}>
          <View
            testID="win-min"
            onPress={() => {
              try { getWindow()?.minimize(); } catch { /* ignore */ }
            }}
            hoverStyle={{ backgroundColor: ui().hover }}
            style={{ width: 34, height: 32, alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <Text style={{ fontSize: 13, color: ui().textSecondary }}>─</Text>
          </View>
          <View
            testID="win-max"
            onPress={() => {
              const w = getWindow();
              if (!w) return;
              const st = w.state();
              w.setMode(st?.mode === "maximized" ? "normal" : "maximized");
            }}
            hoverStyle={{ backgroundColor: ui().hover }}
            style={{ width: 34, height: 32, alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <Text style={{ fontSize: 11, color: ui().textSecondary }}>□</Text>
          </View>
          <View
            testID="win-close"
            onPress={() => requestWindowClose()}
            hoverStyle={{ backgroundColor: ui().danger }}
            style={{ width: 36, height: 32, alignItems: "center", justifyContent: "center", cursor: "pointer", borderRadius: 4, flexShrink: 0 }}
          >
            <Text style={{ fontSize: 14, color: ui().textSecondary }}>×</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function StatusBar() {
  const sid = () => activeSessionId();
  const meta = () => {
    const id = sid();
    return id !== null ? metas()[id] : undefined;
  };

  return (
    <View
      testID="status-bar"
      style={{
        height: 25,
        backgroundColor: ui().surface,
        borderTopWidth: 1,
        borderTopColor: ui().border,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, overflow: "hidden" }}>
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: meta()?.running !== false ? ui().success : ui().textMuted,
            marginRight: 7,
            flexShrink: 0,
          }}
        />
        <Text style={{ numberOfLines: 1,  fontSize: 11, color: ui().textSecondary, flexShrink: 1 }}>
          {meta()?.profileName || meta()?.profileId || activeTab()?.profileId || "Shell"}
          {meta()?.cwd ? ` · ${winWidth() < 780 ? shortCwd(meta()!.cwd) : meta()!.cwd}` : ""}
        </Text>
        <Text
          testID="status-transport"
          style={{ fontSize: 10, color: ui().textMuted, marginLeft: 12, flexShrink: 0 }}
        >
          {transportLabel(meta()?.transport)}
        </Text>
        <Text style={{ fontSize: 10, color: ui().textMuted, marginLeft: 10, flexShrink: 0 }}>
          {encodingLabel(meta()?.encoding)}
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, marginLeft: 12 }}>
        {updateState().status === "available" ? (
          <View
            testID="update-badge"
            onPress={() => openAbout()}
            style={{
              backgroundColor: ui().accentSoft,
              borderRadius: 4,
              paddingHorizontal: 7,
              paddingVertical: 2,
              marginRight: 10,
              cursor: "pointer",
            }}
          >
            <Text style={{ fontSize: 10, color: ui().accent, fontWeight: "600" }}>
              {`更新 v${updateState().latestVersion}`}
            </Text>
          </View>
        ) : null}
        <Text testID="status-cols-rows" style={{ fontSize: 10, color: ui().textMuted, marginRight: 10 }}>
          {meta()?.cols && meta()?.rows ? `${meta()!.cols}×${meta()!.rows}` : "—"}
        </Text>
        <Text testID="status-font-size" style={{ fontSize: 10, color: ui().textMuted, marginRight: 10 }}>
          {`${config().fontSize}px`}
        </Text>
        {winWidth() >= 900 ? (
          <Text style={{ fontSize: 10, color: ui().textMuted, marginRight: 10 }}>{palette().name}</Text>
        ) : null}
        <Text style={{ fontSize: 10, color: ui().textMuted }}>{`v${appVersion}`}</Text>
      </View>
    </View>
  );
}

function NoSessionState() {
  return (
    <View
      testID="no-session-state"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <View
        style={{
          width: 460,
          maxWidth: "92%",
          backgroundColor: ui().surface,
          borderWidth: 1,
          borderColor: ui().border,
          borderRadius: 12,
          padding: 22,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "700", color: ui().text }}>没有可用的终端会话</Text>
        <Text style={{ fontSize: 12, color: ui().textSecondary, marginTop: 8, lineHeight: 19 }}>
          默认 Shell 可能未安装，或「设置 → Shell 配置」中的命令路径无效。请检查配置后重试，或在设置中切换默认 Shell。
        </Text>
        <View style={{ flexDirection: "row", marginTop: 16 }}>
          <View
            testID="no-session-newtab"
            onPress={() => newTab()}
            style={{
              backgroundColor: ui().accent,
              borderRadius: 6,
              paddingHorizontal: 14,
              paddingVertical: 8,
              marginRight: 8,
              cursor: "pointer",
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: ui().accentText }}>新建标签页</Text>
          </View>
          <View
            testID="no-session-settings"
            onPress={() => openSettings("profiles")}
            style={{
              backgroundColor: ui().surfaceAlt,
              borderWidth: 1,
              borderColor: ui().border,
              borderRadius: 6,
              paddingHorizontal: 14,
              paddingVertical: 8,
              cursor: "pointer",
            }}
          >
            <Text style={{ fontSize: 12, color: ui().text }}>打开 Shell 设置</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function MainShell() {
  // Reactive global keyboard shortcuts driven by persisted keybindings config.
  effect(() => {
    const kb = config().keybindings || {};
    const cleanups: Array<() => void> = [];
    const bindSafe = (ks: string | undefined, fn: () => void, when: "always" | "notEditing") => {
      if (!ks || !ks.trim()) return;
      const norm = normalizeKeymapStroke(ks);
      try {
        keymap.label(norm);
        cleanups.push(keymap.bind(norm, fn, { when, repeat: false }));
      } catch {
        try {
          cleanups.push(keymap.bind(ks, fn, { when, repeat: false }));
        } catch {
          // Ignore reserved keys (F11, Alt+F4, Ctrl+Q) or unsupported syntax.
        }
      }
    };

    // The terminal's hidden input takes text focus; app shortcuts must still fire there.
    // In settings/about views or over an input overlay, text fields keep their keys.
    const terminalWhen: "always" | "notEditing" =
      viewMode() === "terminal" && !commandOpen() && !searchOpen() && !confirmClose() ? "always" : "notEditing";
    for (const action of Object.keys(kb)) {
      bindSafe(kb[action], () => dispatchAction(action), terminalWhen);
    }

    // Dedicated Escape handling for non-text views.
    cleanups.push(
      keymap.bind(
        "escape",
        () => {
          if (commandOpen()) {
            commandOpen.set(false);
            return;
          }
          if (searchOpen()) {
            closeSearchBar();
            return;
          }
          if (confirmClose()) {
            confirmClose.set(null);
            return;
          }
          if (viewMode() !== "terminal") {
            viewMode.set("terminal");
            focusNonce.update((n) => n + 1);
          }
        },
        { when: "notEditing" }
      )
    );

    return () => {
      for (const u of cleanups) {
        try { u(); } catch { /* already removed */ }
      }
    };
  });

  // Poll OSC 52 clipboard updates emitted by terminal applications.
  effect(() => {
    const t = setInterval(() => {
      for (const tab of tabs()) {
        for (const l of collectLeaves(tab.tree)) {
          try {
            const txt = Term.pollClipboard(l.sessionId);
            if (txt) Clipboard.writeText(txt);
          } catch {
            // Ignore sessions already closed.
          }
        }
      }
    }, 600);
    return () => clearInterval(t);
  });

  return (
    <View
      testID="app-root"
      onLayout={(e) => {
        if (e.bounds.size.width > 0 && Math.abs(e.bounds.size.width - winWidth()) >= 1) {
          winWidth.set(e.bounds.size.width);
        }
      }}
      style={{
        flex: 1,
        backgroundColor: ui().bg,
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <TitleBar />

      <View style={{ flex: 1, minWidth: 0, minHeight: 0, position: "relative", backgroundColor: termColors().background }}>
        <Each of={tabs()} key={(t) => t.key}>
          {(item) => <TabWorkspace tabKey={item().key} />}
        </Each>

        {tabs().length === 0 && viewMode() === "terminal" ? <NoSessionState /> : null}

        {viewMode() === "settings" ? <SettingsView /> : null}
        {viewMode() === "about" ? <AboutView /> : null}

        <WelcomeBanner />
        <SearchBar />
        <PasteGuardBanner />
      </View>

      <StatusBar />

      <CommandPalette />
      <CloseConfirmDialog onConfirmWindowClose={closeAppWindowNow} />
      <ToastBanner />
    </View>
  );
}

function ErrorFallback(props: { err: unknown; reset: () => void }) {
  const msg = props.err instanceof Error ? `${props.err.name}: ${props.err.message}` : String(props.err);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#141A22",
        padding: 32,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          width: 520,
          maxWidth: "94%",
          backgroundColor: "#1E2834",
          borderRadius: 12,
          borderWidth: 1,
          borderColor: "#334155",
          padding: 24,
        }}
      >
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#F1F5F9" }}>Nori 界面遇到了内部错误</Text>
        <Text style={{ fontSize: 12, color: "#94A3B8", marginTop: 8, lineHeight: 1.6 }}>
          后台终端会话仍在运行。你可以重试恢复界面，或复制诊断信息反馈问题。
        </Text>
        <View
          style={{
            backgroundColor: "#0F1620",
            borderRadius: 6,
            padding: 10,
            marginTop: 12,
          }}
        >
          <Text style={{ numberOfLines: 4,  fontSize: 12, color: "#F87171", fontFamily: "Consolas, monospace" }}>
            {msg}
          </Text>
        </View>
        <View style={{ flexDirection: "row", marginTop: 16 }}>
          <View
            testID="error-retry-btn"
            onPress={() => props.reset()}
            style={{ backgroundColor: "#38BDF8", borderRadius: 6, paddingHorizontal: 14, paddingVertical: 8, marginRight: 10, cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#0B1220" }}>重试界面</Text>
          </View>
          <View
            testID="error-restart-btn"
            onPress={() => {
              Term.closeAllSessions();
              try { currentWindow()?.close(); } catch { /* ignore */ }
            }}
            style={{ backgroundColor: "#334155", borderRadius: 6, paddingHorizontal: 14, paddingVertical: 8, marginRight: 10, cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, color: "#F8FAFC" }}>重启终端</Text>
          </View>
          <View
            testID="error-copy-diag-btn"
            onPress={() => {
              Clipboard.writeText(Term.diagnosticsJson() + "\nUI Error: " + msg);
            }}
            style={{ backgroundColor: "#334155", borderRadius: 6, paddingHorizontal: 14, paddingVertical: 8, cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, color: "#F8FAFC" }}>复制诊断信息</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

initStoreOnce();
installTestBridge();

// Apply saved theme appearance on boot.
import { setColorScheme } from "nsh";
{
  const th = config().theme;
  if (th && th !== "system") {
    const p = palette();
    setColorScheme(p && p.appearance === "light" ? "light" : "dark");
  }
}

mount(() => (
  <Window
    id="main"
    title="Nori"
    open={true}
    ref={(w: WindowRef) => { savedWindowRef = w; }}
    onClosePress={() => requestWindowClose()}
  >
    <ErrorBoundary fallback={(err: unknown, reset: () => void) => <ErrorFallback err={err} reset={reset} />}>
      <MainShell />
    </ErrorBoundary>
  </Window>
));


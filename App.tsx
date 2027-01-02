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
import { Button } from "nsh/base";
import type { ViewRef } from "nsh";
import type { WindowMode, WindowRef } from "nsh/desktop";
import { Application, Window, currentWindow } from "nsh/desktop";
import { homedir } from "os";
import { Term } from "nori-native";
import iconSvg from "./assets/icon.svg";
import {
  activeSessionId,
  activeTab,
  activeTabKey,
  appVersion,
  closeSearchBar,
  commandOpen,
  config,
  confirmClose,
  linkConfirm,
  cancelLinkConfirm,
  windowFocused,
  windowFullScreen,
  requestCloseTab,
  requestWindowClose,
  registerMainWindow,
  dispatchAction,
  focusNonce,
  initStoreOnce,
  materialActive,
  materialOverlayOpacity,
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
  windowBackdropAttr,
  windowBackdropChoice,
  winWidth,
  winHeight,
  winMode,
  setActiveWindowId,
  registerWindowFactory,
  registerWindowRef,
  withWindow,
  requestCloseThisWindow,
  newWindow,
  moveTabToNewWindow,
  reorderTabAt,
  syncQuakeShortcut,
  hideQuakeWindow,
  resolveWorkspaceId,
  isSshProfileId,
  sshHostById,
  sshHostLabel,
  toggleSidebar,
} from "./src/store";
import { activePopupMenu, closePopupMenu, openPopupMenu } from "./src/menu";
import { PopupMenuHost } from "./src/PopupMenu";
import { SplitTreeView } from "./src/SplitTreeView";
import { Sidebar } from "./src/Sidebar";
import { SettingsView } from "./src/SettingsView";
import { AboutView } from "./src/AboutView";
import {
  CloseConfirmDialog,
  CommandPalette,
  LinkConfirmDialog,
  PasteGuardBanner,
  SearchBar,
  SshQuickConnectDialog,
  ToastBanner,
  WelcomeBanner,
} from "./src/Overlays";
import { installTestBridge } from "./src/testBridge";
import { collectLeaves, encodingLabel, shortCwd, transportLabel } from "./src/types";
import { Badge, Btn, contrastText, materialColor, tip, ToolButton, withAlpha } from "./src/ui";
import { Icon } from "./src/Icon";
import type { IconName } from "./src/Icon";
import { installTray } from "./src/tray";

let savedWindowRef: WindowRef | null = null;

function getWindow(): WindowRef | null {
  if (savedWindowRef) return savedWindowRef;
  try {
    return currentWindow();
  } catch {
    return null;
  }
}

function normalizeKeymapStroke(ks: string): string {
  const parts = ks.toLowerCase().trim().split("+").map((part) => part.trim());
  const last = parts[parts.length - 1];
  // NSH's keymap names the "=" key "plus" (with or without Shift) and the "-" key "minus".
  // Config keeps accepting historical/alias spellings ("ctrl+equal", "ctrl+=", "ctrl+plus").
  if (last === "=" || last === "+" || last === "equal" || last === "plus") parts[parts.length - 1] = "plus";
  else if (last === "-" || last === "minus") parts[parts.length - 1] = "minus";
  else if (last === "esc") parts[parts.length - 1] = "escape";
  return parts.join("+");
}

function isHomePath(cwd: string | undefined): boolean {
  if (!cwd) return false;
  const norm = (s: string) => s.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  try {
    return norm(cwd) === norm(homedir());
  } catch {
    return false;
  }
}

type TabDragPayload = { kind: "tab"; key: string };

function isTabDrag(v: unknown): v is TabDragPayload {
  return !!v && typeof v === "object" && (v as any).kind === "tab" && typeof (v as any).key === "string";
}

function TabPill(props: {
  tabKey: string;
  dragging?: () => string | null;
  onDragStart?: (k: string) => void;
  onDragEnd?: () => void;
  onDropTab?: (fromKey: string, targetKey: string, side: "before" | "after") => void;
}) {
  const tab = () => tabs().find((t) => t.key === props.tabKey);
  const isActive = () => activeTabKey() === props.tabKey && viewMode() === "terminal";
  const isDragging = () => props.dragging?.() === props.tabKey;
  const dropSide = signal<"before" | "after" | null>(null);

  const label = () => {
    const t = tab();
    if (!t) return "";
    if (isSshProfileId(t.profileId)) return sshHostLabel(t.profileId);
    // At the home directory every tab would otherwise read as the username; use the
    // profile name there, and the concise cwd leaf elsewhere.
    if (t.cwd && isHomePath(t.cwd)) {
      const prof = (config().profiles || []).find((p) => p.id === t.profileId);
      return prof?.name || t.title || shortCwd(t.cwd);
    }
    if (t.cwd) return shortCwd(t.cwd);
    return t.title || "Shell";
  };

  const fullLabel = () => {
    const t = tab();
    if (!t) return label();
    if (isSshProfileId(t.profileId)) {
      const host = sshHostById(t.profileId.slice(4));
      const target = host
        ? host.sshConfigAlias || (host.user ? `${host.user}@${host.host}` : host.host)
        : "";
      return `${label()} · SSH${target ? ` · ${target}` : ""}`;
    }
    const prof = (config().profiles || []).find((p) => p.id === t.profileId);
    return `${prof?.name || t.title || "Shell"}${t.cwd ? ` · ${t.cwd}` : ""}`;
  };

  const tabIcon = (): IconName => {
    const t = tab();
    if (t && isSshProfileId(t.profileId)) return "server";
    const p = t ? (config().profiles || []).find((pr) => pr.id === t.profileId) : undefined;
    if (!p) return "terminal";
    const hay = `${p.icon || ""} ${p.command || ""}`.toLowerCase();
    if (hay.includes("ssh") || hay.includes("server")) return "server";
    if (hay.includes("powershell") || hay.includes("pwsh")) return "square-terminal";
    if (hay.includes("cmd")) return "terminal";
    return "terminal";
  };

  return (
    <View
      testID={`tab-pill-${props.tabKey}`}
      dragValue={{ kind: "tab", key: props.tabKey }}
      canDrop={(v) => isTabDrag(v) && v.key !== props.tabKey}
      onDragOver={(e) => {
        if (!isTabDrag(e.value) || e.value.key === props.tabKey) return;
        dropSide.set(e.x < e.width / 2 ? "before" : "after");
      }}
      onDragLeave={() => dropSide.set(null)}
      onDrop={(e) => {
        const side = dropSide() ?? (e.x < e.width / 2 ? "before" : "after");
        dropSide.set(null);
        props.onDragEnd?.();
        if (isTabDrag(e.value) && e.value.key !== props.tabKey) {
          props.onDropTab?.(e.value.key, props.tabKey, side);
        }
      }}
      onPressDown={() => props.onDragStart?.(props.tabKey)}
      onMouseUp={() => {
        dropSide.set(null);
        props.onDragEnd?.();
      }}
      onPressUp={() => {
        dropSide.set(null);
        props.onDragEnd?.();
      }}
      onContextMenu={(e) => {
        openPopupMenu({ kind: "tab", x: e.pagePosition.x, y: e.pagePosition.y, tabKey: props.tabKey });
      }}
      style={{
        position: "relative",
        height: 30,
        minWidth: winWidth() < 560 || tabs().length > 4 ? 56 : 88,
        maxWidth: winWidth() < 800 ? 145 : 215,
        flexShrink: 1,
        flexGrow: 0,
        marginRight: 3,
        borderRadius: 6,
        paddingLeft: 2,
        paddingRight: 2,
        backgroundColor: isActive() ? materialColor(ui().bg, 0.58) : "transparent",
        borderWidth: isDragging() ? 2 : 1,
        borderColor: isDragging() ? ui().accent : isActive() ? ui().border : "transparent",
        opacity: isDragging() ? 0.72 : 1,
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      {isDragging() || dropSide() !== null ? (
        <View
          testID="tab-drop-indicator"
          style={{
            position: "absolute",
            ...(dropSide() === "after" ? { right: -3 } : { left: -3 }),
            top: 4,
            bottom: 4,
            width: 2,
            borderRadius: 1,
            backgroundColor: ui().accent,
          }}
        />
      ) : null}
      <Button
        testID={`tab-${props.tabKey}`}
        role="tab"
        selected={isActive()}
        accessibilityLabel={fullLabel()}
        onPress={() => selectTab(props.tabKey)}
        hoverStyle={{ backgroundColor: isActive() ? "transparent" : materialColor(ui().surfaceAlt, 0.55) }}
        activeStyle={{ opacity: 0.82 }}
        focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
        style={{
          flex: 1,
          minWidth: 0,
          alignSelf: "stretch",
          borderRadius: 5,
          paddingLeft: 8,
          paddingRight: 2,
          flexDirection: "row",
          alignItems: "center",
          cursor: "pointer",
        }}
      >
        <Icon name={tabIcon()} size={13} color={isActive() ? ui().accent : ui().textMuted} style={{ marginRight: 6 }} />
        <Text
          style={{
            numberOfLines: 1,
            fontSize: 12,
            fontWeight: isActive() ? "600" : "400",
            color: isActive() ? ui().text : ui().textSecondary,
            flexShrink: 1,
          }}
        >
          {label()}
        </Text>
      </Button>
      <Button
        testID={`tab-close-${props.tabKey}`}
        accessibilityLabel="关闭标签页"
        onPress={() => requestCloseTab(props.tabKey)}
        hoverStyle={{ backgroundColor: ui().hover }}
        activeStyle={{ opacity: 0.7 }}
        focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
        style={{
          width: 22,
          height: 22,
          borderRadius: 4,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          cursor: "pointer",
        }}
      >
        <Icon name="x" size={12} color={isActive() ? ui().textSecondary : ui().textMuted} />
      </Button>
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

function WindowButton(props: {
  testId: string;
  kind: "min" | "max" | "restore" | "close";
  control: "minimize" | "maximize" | "close";
  tooltip: string;
}) {
  const hovered = signal(false);
  const fg = () => {
    if (props.kind === "close") return hovered() ? contrastText(ui().danger) : ui().textSecondary;
    return hovered() ? ui().text : ui().textSecondary;
  };
  const bg = () => {
    if (hovered()) return props.kind === "close" ? ui().danger : ui().hover;
    return "transparent";
  };
  return (
    <Button
      testID={props.testId}
      desktop={{ windowControl: props.control }}
      tooltip={tip(props.tooltip)}
      accessibilityLabel={props.tooltip}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      hoverStyle={{ backgroundColor: props.kind === "close" ? ui().danger : ui().hover }}
      activeStyle={{ opacity: 0.72 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        width: props.kind === "close" ? 38 : 34,
        height: 30,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg(),
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <Icon
        name={props.kind === "min" ? "minus" : props.kind === "max" ? "square" : props.kind === "restore" ? "copy" : "x"}
        size={props.kind === "close" ? 13 : props.kind === "min" ? 14 : 11}
        color={fg()}
      />
    </Button>
  );
}

function TitleBar(props: { winId?: string }) {
  let newTabAnchor: ViewRef | null = null;
  const draggingTab = signal<string | null>(null);
  const endTabDrag = () => {
    if (draggingTab()) draggingTab.set(null);
  };

  const openProfileMenu = () => {
    if (newTabAnchor) {
      newTabAnchor
        .measure()
        .then((m) => {
          if (m) {
            openPopupMenu({
              kind: "profile",
              x: m.pagePosition.x,
              y: m.pagePosition.y + m.bounds.size.height + 6,
            });
          }
        })
        .catch(() => {});
    } else {
      openPopupMenu({ kind: "profile", x: 180, y: 44 });
    }
  };

  return (
    <View
      style={{
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: materialColor(ui().surface, 0.78),
        borderBottomWidth: 1,
        borderBottomColor: ui().border,
        paddingLeft: 10,
        flexShrink: 0,
      }}
    >
      <View
        desktop={{ windowDrag: true }}
        style={{ flexDirection: "row", alignItems: "center", marginRight: 8, flexShrink: 0, height: "100%" }}
      >
        <Image src={iconSvg} style={{ width: 20, height: 20, flexShrink: 0 }} />
        {winWidth() >= 540 ? (
          <Text style={{ fontSize: 13, fontWeight: "700", color: ui().text, marginLeft: 6, marginRight: 10 }}>Nori</Text>
        ) : null}
        {winWidth() >= 540 ? (
          <View style={{ width: 1, height: 16, backgroundColor: ui().border, flexShrink: 0 }} />
        ) : null}
      </View>

      <View
        testID="tab-strip"
        desktop={{ windowDrag: true }}
        onMouseUp={() => endTabDrag()}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", height: "100%", overflow: "hidden" }}
      >
        <Each of={tabs()} key={(t) => t.key}>
          {(item) => (
            <TabPill
              tabKey={item().key}
              dragging={draggingTab}
              onDragStart={(k) => draggingTab.set(k)}
              onDragEnd={endTabDrag}
              onDropTab={(from, target, side) => reorderTabAt(from, target, side)}
            />
          )}
        </Each>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 6, flexShrink: 0 }}>
        <View
          ref={(r: ViewRef | null) => { newTabAnchor = r; }}
          style={{
            height: 30,
            flexDirection: "row",
            alignItems: "center",
            borderRadius: 8,
            borderWidth: 1,
            borderColor: ui().border,
            backgroundColor: ui().surfaceAlt,
            overflow: "hidden",
            marginRight: 4,
            flexShrink: 0,
          }}
        >
          <Button
            testID="new-tab-btn"
            accessibilityLabel="新建标签页"
            onPress={() => newTab()}
            hoverStyle={{ backgroundColor: ui().hover }}
            activeStyle={{ opacity: 0.78 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
            style={{
              height: 28,
              paddingLeft: 9,
              paddingRight: 9,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Icon name="plus" size={14} color={ui().textSecondary} />
            {winWidth() >= 620 ? (
              <Text style={{ fontSize: 12, fontWeight: "600", color: ui().text, marginLeft: 4 }}>新建</Text>
            ) : null}
          </Button>
          {winWidth() >= 700 ? (
            <View style={{ width: 1, height: 16, backgroundColor: ui().border, flexShrink: 0 }} />
          ) : null}
          {winWidth() >= 700 ? (
            <Button
              testID="new-tab-menu-btn"
              accessibilityLabel="选择 Shell 配置新建标签页"
              onPress={() => openProfileMenu()}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.78 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
              style={{
                width: 26,
                height: 28,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: activePopupMenu()?.kind === "profile" ? ui().accentSoft : "transparent",
                cursor: "pointer",
              }}
            >
              <Icon
                name={activePopupMenu()?.kind === "profile" ? "chevron-up" : "chevron-down"}
                size={13}
                color={activePopupMenu()?.kind === "profile" ? ui().accent : ui().textSecondary}
              />
            </Button>
          ) : null}
        </View>

        {winWidth() >= 860 ? (
          <ToolButton
            testId="toolbar-sidebar"
            icon="panel-left"
            label="侧栏"
            hideLabel={winWidth() < 1080}
            tooltip="显示/隐藏工作区侧栏（Ctrl+Shift+B）"
            onPress={() => toggleSidebar()}
            active={config().sidebarVisible !== false}
          />
        ) : null}
        {winWidth() >= 780 ? (
          <ToolButton
            testId="toolbar-split"
            icon="columns-2"
            label="分屏"
            hideLabel={winWidth() < 1080}
            tooltip="向右分屏"
            onPress={() => splitPane("row")}
          />
        ) : null}
        <ToolButton
          testId="toolbar-palette"
          icon="command"
          label="命令"
          hideLabel={winWidth() < 1080}
          tooltip="打开命令面板"
          onPress={() => openCommandPalette()}
          active={commandOpen()}
        />
        <ToolButton
          testId="toolbar-search"
          icon="search"
          label="搜索"
          hideLabel={winWidth() < 1080}
          tooltip="在当前终端中搜索"
          onPress={() => dispatchAction("search")}
          active={searchOpen()}
        />
        <ToolButton
          testId="toolbar-settings"
          icon="settings"
          label="设置"
          hideLabel={winWidth() < 1080}
          tooltip="打开设置"
          onPress={() => openSettings()}
          active={viewMode() === "settings"}
        />
        {winWidth() >= 660 ? (
          <ToolButton
            testId="toolbar-about"
            icon="info"
            label="关于"
            hideLabel={winWidth() < 1080}
            tooltip="关于 Nori 与软件更新"
            onPress={() => openAbout()}
            active={viewMode() === "about"}
          />
        ) : null}

        <View style={{ width: 1, height: 16, backgroundColor: ui().border, marginLeft: 6, marginRight: 6, flexShrink: 0 }} />
        <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0 }}>
          <WindowButton
            testId="win-min"
            kind="min"
            control="minimize"
            tooltip="最小化"
          />
          <WindowButton
            testId="win-max"
            kind={winMode() === "maximized" ? "restore" : "max"}
            control="maximize"
            tooltip={winMode() === "maximized" ? "还原" : "最大化"}
          />
          <WindowButton
            testId="win-close"
            kind="close"
            control="close"
            tooltip="关闭"
          />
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
  const sep = () => <View style={{ width: 1, height: 10, backgroundColor: ui().border, marginHorizontal: 10, flexShrink: 0 }} />;

  let fontAnchor: ViewRef | null = null;
  let themeAnchor: ViewRef | null = null;
  let materialAnchor: ViewRef | null = null;
  let moreAnchor: ViewRef | null = null;

  const openStatusMenu = (
    kind: "status-font" | "status-theme" | "status-material" | "status-more",
    anchor: ViewRef | null,
    fallbackX: number,
  ) => {
    if (anchor) {
      anchor
        .measure()
        .then((m) => {
          if (m) {
            openPopupMenu({ kind, x: m.pagePosition.x, y: m.pagePosition.y });
          }
        })
        .catch(() => {});
    } else {
      openPopupMenu({ kind, x: Math.max(8, winWidth() - fallbackX), y: Math.max(8, winHeight() - 34) });
    }
  };

  const materialLabel = () => {
    const c = windowBackdropChoice();
    if (c === "mica-alt") return "Mica Alt";
    if (c === "mica") return "Mica";
    return "实色";
  };
  const materialSummary = () => {
    const name = materialLabel();
    if (name === "实色") return name;
    return `${name} ${Math.round(materialOverlayOpacity() * 100)}%`;
  };

  const statusActionStyle = (): Record<string, any> => ({
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    cursor: "pointer",
  });
  const statusHover = () => ({ backgroundColor: withAlpha(ui().accent, 0.14) });
  const statusFocus = () => ({
    outlineWidth: 2,
    outlineColor: withAlpha(ui().accent, 0.6),
    outlineOffset: -1,
  });

  return (
    <View
      testID="status-bar"
      style={{
        height: 26,
        backgroundColor: materialColor(ui().surface, 0.78),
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
        <Text style={{ numberOfLines: 1, fontSize: 11, color: ui().textSecondary, flexShrink: 1 }}>
          {meta()?.profileName || meta()?.profileId || activeTab()?.profileId || "Shell"}
          {meta()?.cwd ? ` · ${winWidth() < 780 ? (isHomePath(meta()!.cwd) ? "~" : shortCwd(meta()!.cwd)) : meta()!.cwd}` : ""}
        </Text>
        {sep()}
        <Text
          testID="status-transport"
          style={{ fontSize: 11, color: ui().textMuted, flexShrink: 0 }}
        >
          {transportLabel(meta()?.transport)}
        </Text>
        {sep()}
        <Text style={{ fontSize: 11, color: ui().textMuted, flexShrink: 0 }}>
          {encodingLabel(meta()?.encoding)}
        </Text>
        {meta()?.lastExitCode !== null && meta()?.lastExitCode !== undefined ? (
          <>
            {sep()}
            <Text
              testID="status-exit-code"
              style={{
                fontSize: 11,
                color: meta()!.lastExitCode !== 0 ? ui().warning : ui().textMuted,
                flexShrink: 0,
                fontWeight: meta()!.lastExitCode !== 0 ? "600" : "400",
              }}
            >
              {`退出码 ${meta()!.lastExitCode}`}
            </Text>
          </>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, marginLeft: 12 }}>
        {updateState().status === "available" ? (
          <Button
            testID="update-badge"
            accessibilityLabel={`查看可用更新 v${updateState().latestVersion}`}
            onPress={() => openAbout()}
            hoverStyle={{ backgroundColor: withAlpha(ui().accent, 0.22) }}
            activeStyle={{ opacity: 0.82 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.6), outlineOffset: 1 }}
            style={{
              height: 20,
              backgroundColor: ui().accentSoft,
              borderRadius: 5,
              paddingHorizontal: 8,
              marginRight: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Icon name="download" size={11} color={ui().accent} />
            <Text style={{ fontSize: 10, color: ui().accent, fontWeight: "600", numberOfLines: 1, marginLeft: 5 }}>
              {`更新 v${updateState().latestVersion}`}
            </Text>
          </Button>
        ) : null}
        <Text testID="status-cols-rows" style={{ fontSize: 11, color: ui().textMuted, marginRight: 8 }}>
          {meta()?.cols && meta()?.rows ? `${meta()!.cols}×${meta()!.rows}` : "—"}
        </Text>
        <View ref={(r: ViewRef | null) => { fontAnchor = r; }} style={{ flexShrink: 0, marginRight: 2 }}>
          <Button
            testID="status-font-size"
            accessibilityLabel={`字号 ${config().fontSize}px，点击快速调整`}
            tooltip={tip("字号：点击快速放大、缩小或重置", "top")}
            onPress={() => openStatusMenu("status-font", fontAnchor, 230)}
            hoverStyle={statusHover()}
            activeStyle={{ opacity: 0.8 }}
            focusVisibleStyle={statusFocus()}
            style={statusActionStyle()}
          >
            <Icon name="type" size={11} color={ui().textMuted} />
            <Text testID="status-font-size-label" style={{ fontSize: 11, color: ui().textMuted, marginLeft: 4, numberOfLines: 1 }}>
              {`${config().fontSize}px`}
            </Text>
          </Button>
        </View>
        <View ref={(r: ViewRef | null) => { themeAnchor = r; }} style={{ flexShrink: 0, marginRight: 2 }}>
          <Button
            testID="status-theme"
            accessibilityLabel={`配色主题：${palette().name}，点击切换`}
            tooltip={tip(`配色主题：${palette().name}`, "top")}
            onPress={() => openStatusMenu("status-theme", themeAnchor, 200)}
            hoverStyle={statusHover()}
            activeStyle={{ opacity: 0.8 }}
            focusVisibleStyle={statusFocus()}
            style={statusActionStyle()}
          >
            <Icon name="palette" size={12} color={palette().ui.accent} />
            {winWidth() >= 900 ? (
              <Text style={{ fontSize: 11, color: ui().textMuted, marginLeft: 4, numberOfLines: 1 }}>
                {palette().name}
              </Text>
            ) : null}
          </Button>
        </View>
        <View ref={(r: ViewRef | null) => { materialAnchor = r; }} style={{ flexShrink: 0, marginRight: 2 }}>
          <Button
            testID="status-material"
            accessibilityLabel={`窗口背景材质：${materialSummary()}，点击切换`}
            tooltip={tip(`窗口背景材质：${materialSummary()}`, "top")}
            onPress={() => openStatusMenu("status-material", materialAnchor, 170)}
            hoverStyle={statusHover()}
            activeStyle={{ opacity: 0.8 }}
            focusVisibleStyle={statusFocus()}
            style={statusActionStyle()}
          >
            <Icon name="monitor" size={12} color={ui().textMuted} />
            {winWidth() >= 1000 ? (
              <Text style={{ fontSize: 11, color: ui().textMuted, marginLeft: 4, numberOfLines: 1 }}>
                {materialSummary()}
              </Text>
            ) : null}
          </Button>
        </View>
        <View ref={(r: ViewRef | null) => { moreAnchor = r; }} style={{ flexShrink: 0, marginRight: 8 }}>
          <Button
            testID="status-more"
            accessibilityLabel="状态栏快捷操作，点击打开菜单"
            tooltip={tip("更多快捷操作", "top")}
            onPress={() => openStatusMenu("status-more", moreAnchor, 140)}
            hoverStyle={statusHover()}
            activeStyle={{ opacity: 0.8 }}
            focusVisibleStyle={statusFocus()}
            style={{ ...statusActionStyle(), paddingHorizontal: 4 }}
          >
            <Icon name="ellipsis" size={13} color={ui().textMuted} />
          </Button>
        </View>
        <Text style={{ fontSize: 11, color: ui().textMuted }}>{`v${appVersion}`}</Text>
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
          width: 500,
          maxWidth: "92%",
          backgroundColor: ui().surface,
          borderWidth: 1,
          borderColor: ui().border,
          borderRadius: 14,
          padding: 24,
          boxShadow: "0 16px 44px -18px rgba(0,0,0,0.45)",
        }}
      >
        <Badge label="未启动会话" tone="warning" style={{ alignSelf: "flex-start", marginBottom: 10 }} />
        <Text style={{ fontSize: 17, fontWeight: "700", color: ui().text }}>没有可用的终端会话</Text>
        <Text style={{ fontSize: 12, color: ui().textSecondary, marginTop: 8, lineHeight: 20 }}>
          默认 Shell 可能未安装，或「设置 → Shell 配置」中的命令路径无效。请检查配置后重试，或在设置中切换默认 Shell。
        </Text>
        <View style={{ flexDirection: "row", marginTop: 18 }}>
          <Btn testId="no-session-newtab" icon="plus" label="新建标签页" variant="primary" onPress={() => newTab()} />
          <View style={{ width: 8 }} />
          <Btn testId="no-session-settings" icon="settings-2" label="打开 Shell 设置" onPress={() => openSettings("profiles")} />
        </View>
      </View>
    </View>
  );
}

function MainShell(props: { winId?: string } = {}) {
  const winId = props.winId ?? "main";
  // Reactive global keyboard shortcuts driven by persisted keybindings config.
  // Bound once from the main window; the handler resolves the focused/active window at dispatch time.
  effect(() => {
    if (winId !== "main") return;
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
      viewMode() === "terminal" && !commandOpen() && !searchOpen() && !confirmClose() && !linkConfirm() ? "always" : "notEditing";
    for (const action of Object.keys(kb)) {
      bindSafe(kb[action], () => dispatchAction(action), terminalWhen);
    }

    // Dedicated Escape handling for non-text views.
    cleanups.push(
      keymap.bind(
        "escape",
        () => {
          if (activePopupMenu()) {
            closePopupMenu();
            return;
          }
          if (commandOpen()) {
            commandOpen.set(false);
            return;
          }
          if (searchOpen()) {
            closeSearchBar();
            return;
          }
          if (linkConfirm()) {
            cancelLinkConfirm();
            return;
          }
          if (confirmClose()) {
            confirmClose.set(null);
            return;
          }
          if (windowFullScreen()) {
            dispatchAction("toggleFullscreen");
            return;
          }
          if (resolveWorkspaceId() === "quake") {
            hideQuakeWindow();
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

  // Register/refresh the optional Quake dropdown global hotkey once.
  // Read the reactive config fields synchronously so this effect tracks config changes;
  // the actual register/unregister writes signals, so defer it out of the effect body.
  effect(() => {
    if (winId !== "main") return;
    const cfg = config();
    void cfg.quakeEnabled;
    void cfg.quakeHotkey;
    queueMicrotask(() => syncQuakeShortcut());
  });

  // System tray menu + single-instance lifecycle, installed once by the main window.
  effect(() => {
    if (winId !== "main") return;
    return installTray();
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
      windows={winId === "quake" && materialActive() ? { backdrop: { material: "blur" } } : undefined}
      onMouseEnter={() => setActiveWindowId(winId)}
      onPressDown={() => setActiveWindowId(winId)}
      onLayout={(e) => {
        withWindow(winId, () => {
          let changed = false;
          if (e.bounds.size.width > 0 && Math.abs(e.bounds.size.width - winWidth()) >= 1) {
            winWidth.set(e.bounds.size.width);
            changed = true;
          }
          if (e.bounds.size.height > 0 && Math.abs(e.bounds.size.height - winHeight()) >= 1) {
            winHeight.set(e.bounds.size.height);
            changed = true;
          }
          if (changed && activePopupMenu()) closePopupMenu();
        });
      }}
      style={{
        flex: 1,
        backgroundColor: materialActive() ? "transparent" : ui().bg,
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {winMode() !== "fullScreen" && winId !== "quake" ? <TitleBar winId={winId} /> : null}

      <View
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          flexDirection: "row",
          position: "relative",
          backgroundColor: materialActive() ? "transparent" : termColors().background,
        }}
      >
        {winId === "main" && viewMode() === "terminal" && config().sidebarVisible !== false && winWidth() >= 860 ? (
          <Sidebar />
        ) : null}
        <View
          testID="main-content"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            position: "relative",
            backgroundColor: materialActive() ? "transparent" : termColors().background,
          }}
        >
          <Each of={tabs()} key={(t) => t.key}>
            {(item) => <TabWorkspace tabKey={item().key} />}
          </Each>

          {tabs().length === 0 && viewMode() === "terminal" ? <NoSessionState /> : null}

          {viewMode() === "settings" ? <SettingsView /> : null}
          {viewMode() === "about" ? <AboutView /> : null}

          <WelcomeBanner />
          <SearchBar />
          <PasteGuardBanner />

          {winMode() === "fullScreen" ? (
            <Button
              testID="fullscreen-exit-btn"
              tooltip={tip("退出全屏（Esc）")}
              accessibilityLabel="退出全屏"
              onPress={() => dispatchAction("toggleFullscreen")}
              hoverStyle={{ backgroundColor: ui().elevated, borderColor: ui().accent }}
              activeStyle={{ opacity: 0.8 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: 1 }}
              style={{
                position: "absolute",
                top: 10,
                right: 12,
                height: 28,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 8,
                paddingRight: 10,
                borderRadius: 7,
                backgroundColor: materialColor(ui().surface, 0.84),
                borderWidth: 1,
                borderColor: ui().border,
                cursor: "pointer",
                zIndex: 60,
                boxShadow: "0 8px 22px -10px rgba(0,0,0,0.5)",
              }}
            >
              <Icon name="minimize-2" size={13} color={ui().text} style={{ marginRight: 5 }} />
              <Text style={{ fontSize: 11, color: ui().text, fontWeight: "600" }}>退出全屏</Text>
            </Button>
          ) : null}
        </View>
      </View>

      {winMode() !== "fullScreen" && winId !== "quake" ? <StatusBar /> : null}

      <CommandPalette />
      <PopupMenuHost boundsWidth={winWidth()} boundsHeight={winHeight()} />
      <CloseConfirmDialog />
      <LinkConfirmDialog />
      <SshQuickConnectDialog />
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
        <View style={{ flexDirection: "row", marginTop: 18 }}>
          <Button
            testID="error-retry-btn"
            onPress={() => props.reset()}
            hoverStyle={{ backgroundColor: "#4CC9FF" }}
            activeStyle={{ opacity: 0.85 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: "#38BDF8", outlineOffset: 2 }}
            style={{ height: 32, backgroundColor: "#38BDF8", borderRadius: 7, paddingHorizontal: 14, marginRight: 8, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#0B1220" }}>重试界面</Text>
          </Button>
          <Button
            testID="error-restart-btn"
            onPress={() => {
              Term.closeAllSessions();
              try { currentWindow()?.close(); } catch { /* ignore */ }
            }}
            hoverStyle={{ backgroundColor: "#3F4D63" }}
            activeStyle={{ opacity: 0.85 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: "#94A3B8", outlineOffset: 2 }}
            style={{ height: 32, backgroundColor: "#334155", borderRadius: 7, paddingHorizontal: 14, marginRight: 8, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#F8FAFC" }}>重启终端</Text>
          </Button>
          <Button
            testID="error-copy-diag-btn"
            onPress={() => {
              Clipboard.writeText(Term.diagnosticsJson() + "\nUI Error: " + msg);
            }}
            hoverStyle={{ backgroundColor: "#3F4D63" }}
            activeStyle={{ opacity: 0.85 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: "#94A3B8", outlineOffset: 2 }}
            style={{ height: 32, backgroundColor: "#334155", borderRadius: 7, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#F8FAFC" }}>复制诊断信息</Text>
          </Button>
        </View>
      </View>
    </View>
  );
}

initStoreOnce();
installTestBridge();

// Apply saved theme appearance on boot.
import { setColorScheme } from "nsh";
// Closing the main window hides Nori to the tray; only an explicit quit
// (tray "退出 Nori", forced update exit) ends the process.
try { Application.setQuitMode("explicit"); } catch { /* non-desktop host */ }
{
  const th = config().theme;
  if (th && th !== "system") {
    const p = palette();
    setColorScheme(p && p.appearance === "light" ? "light" : "dark");
  }
}

registerWindowFactory((winId: string) => () => <WindowContent winId={winId} />);

function WindowContent(props: { winId: string }) {
  const winId = props.winId;
  // Register this window's ref and lifecycle listeners once, while its component renders.
  try {
    const w = currentWindow();
    if (w) {
      registerWindowRef(winId, w);
      setActiveWindowId(winId);
      w.on("closePress", () => {
        if (winId === "quake") hideQuakeWindow();
        else requestWindowClose(winId);
      });
      w.on("focusChange", (e) => {
        if (e.focused) setActiveWindowId(winId);
        withWindow(winId, () => windowFocused.set(!!e.focused));
        if (winId === "quake" && !e.focused && config().quakeHideOnBlur) {
          try { if (w.state()?.visible) hideQuakeWindow("blur"); } catch { /* ignore */ }
        }
      });
      w.on("modeChange", (e) => {
        withWindow(winId, () => {
          winMode.set(e.mode);
          windowFullScreen.set(e.mode === "fullScreen");
        });
      });
    }
  } catch { /* outside desktop or before the window shows */ }
  return (
    <ErrorBoundary fallback={(err: unknown, reset: () => void) => <ErrorFallback err={err} reset={reset} />}>
      <MainShell winId={winId} />
    </ErrorBoundary>
  );
}

mount(() => (
  <Window
    id="main"
    title="Nori"
    open={true}
    closeOnPress={false}
    ref={(w: WindowRef) => {
      savedWindowRef = w;
      registerMainWindow(w);
      try {
        const mode = w.state()?.mode;
        if (mode) {
          winMode.set(mode);
          windowFullScreen.set(mode === "fullScreen");
        }
      } catch { /* state not ready yet; onModeChange will report it */ }
    }}
    onModeChange={(e) => {
      winMode.set(e.mode);
      windowFullScreen.set(e.mode === "fullScreen");
    }}
    onFocusChange={(e) => {
      if (e.focused) setActiveWindowId("main");
      windowFocused.set(!!e.focused);
    }}
    onClosePress={() => requestWindowClose("main")}
    backdrop={windowBackdropAttr()}
  >
    <ErrorBoundary fallback={(err: unknown, reset: () => void) => <ErrorFallback err={err} reset={reset} />}>
      <MainShell winId="main" />
    </ErrorBoundary>
  </Window>
));


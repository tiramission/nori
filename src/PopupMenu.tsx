import { effect, keymap, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Term } from "nori-native";
import { activePopupMenu, closePopupMenu, openPopupMenu } from "./menu";
import type { PopupMenuState } from "./menu";
import { Icon, profileVisual } from "./Icon";
import type { IconName } from "./Icon";
import {
  allPalettes,
  backdropSupported,
  config,
  copySelection,
  exportCurrentBuffer,
  focusPane,
  isSshProfileId,
  materialOverlayOpacity,
  newTab,
  newWindow,
  moveTabToNewWindow,
  openSettings,
  openSshQuickConnect,
  palette,
  pasteClipboard,
  requestClosePane,
  requestCloseTab,
  restartPane,
  runCommand,
  savePatch,
  shortcutDisplay,
  showToast,
  splitPane,
  sshHosts,
  tabs,
  ui as uiSig,
  windowBackdropChoice,
  zoomFont,
} from "./store";
import { collectLeaves } from "./types";
import { monoFont, withAlpha } from "./ui";

const U = () => uiSig();

type Tone = "accent" | "warning" | "success" | "muted" | "danger";

type MenuEntry =
  | { kind: "heading"; key: string; label: string }
  | { kind: "separator"; key: string }
  | {
      kind: "item";
      key: string;
      testId: string;
      label: string;
      icon: IconName;
      tone?: Tone;
      description?: string;
      hint?: string;
      badge?: string;
      danger?: boolean;
      disabled?: boolean;
      /** Keep the menu open after selection (used by repeated status-bar actions such as font zoom). */
      keepOpen?: boolean;
      onSelect: () => void;
    };

function profileTone(p: { icon?: string; command?: string }): Tone {
  const hay = `${p.icon || ""} ${p.command || ""}`.toLowerCase();
  if (hay.includes("powershell") || hay.includes("pwsh")) return "accent";
  if (hay.includes("cmd")) return "warning";
  if (hay.includes("wsl") || hay.includes("bash") || hay.includes("ubuntu")) return "success";
  return "muted";
}

function toneColor(tone: Tone | undefined): string {
  switch (tone) {
    case "accent":
      return U().accent;
    case "warning":
      return U().warning;
    case "success":
      return U().success;
    case "danger":
      return U().danger;
    default:
      return U().textSecondary;
  }
}

function menuEntries(menu: PopupMenuState): MenuEntry[] {
  const kb = config().keybindings || {};
  const ks = (v: string | undefined, fallback: string) => shortcutDisplay(v || fallback);

  if (menu.kind === "profile") {
    const profiles = config().profiles || [];
    const entries: MenuEntry[] = [{ kind: "heading", key: "heading", label: "新建标签页 · 选择 Shell" }];
    for (const p of profiles) {
      const vis = profileVisual(p);
      const cmd = [p.command, ...(p.args || [])].join(" ").trim();
      entries.push({
        kind: "item",
        key: `profile-${p.id}`,
        testId: `menu-profile-${p.id}`,
        label: p.name,
        icon: vis.icon,
        tone: profileTone(p),
        description: cmd || p.command,
        badge: config().defaultProfileId === p.id ? "默认" : undefined,
        onSelect: () => newTab(p.id),
      });
    }
    const hosts = sshHosts();
    if (hosts.length > 0) {
      entries.push({ kind: "separator", key: "sep-ssh" });
      entries.push({ kind: "heading", key: "heading-ssh", label: "SSH 远程主机" });
      for (const h of hosts) {
        const label = h.name || h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host);
        const target = h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host);
        entries.push({
          kind: "item",
          key: `ssh-${h.id}`,
          testId: `menu-profile-ssh-${h.id}`,
          label,
          icon: "server",
          tone: "accent",
          description: `${target}${h.group ? ` · ${h.group}` : ""}`,
          onSelect: () => newTab("ssh:" + h.id),
        });
      }
    }
    entries.push({
      kind: "item",
      key: "ssh-quick",
      testId: "menu-ssh-quick",
      label: "SSH 快速连接…",
      icon: "server",
      description: "输入 user@host[:port] 或 ~/.ssh/config 别名",
      onSelect: () => openSshQuickConnect(),
    });
    entries.push({ kind: "separator", key: "sep-manage" });
    entries.push({
      kind: "item",
      key: "manage-profiles",
      testId: "menu-manage-profiles",
      label: "管理 Shell 配置…",
      icon: "settings-2",
      onSelect: () => openSettings("profiles"),
    });
    entries.push({
      kind: "item",
      key: "manage-ssh",
      testId: "menu-manage-ssh",
      label: "管理 SSH 主机…",
      icon: "key",
      onSelect: () => openSettings("ssh"),
    });
    return entries;
  }

  if (menu.kind === "tab") {
    return [
      {
        kind: "item",
        key: "tab-new",
        testId: "menu-tab-new",
        label: "新建标签页",
        icon: "plus",
        hint: ks(kb.newTab, "ctrl+shift+t"),
        onSelect: () => newTab(),
      },
      {
        kind: "item",
        key: "tab-split-right",
        testId: "menu-tab-split-right",
        label: "向右分屏",
        icon: "columns-2",
        hint: ks(kb.splitRight, "ctrl+shift+d"),
        onSelect: () => splitPane("row"),
      },
      {
        kind: "item",
        key: "tab-split-down",
        testId: "menu-tab-split-down",
        label: "向下分屏",
        icon: "rows-2",
        hint: ks(kb.splitDown, "alt+shift+d"),
        onSelect: () => splitPane("column"),
      },
      { kind: "separator", key: "tab-sep" },
      {
        kind: "item",
        key: "tab-new-window",
        testId: "menu-tab-new-window",
        label: "在新窗口打开",
        icon: "external-link",
        onSelect: () => moveTabToNewWindow(menu.tabKey),
      },
      {
        kind: "item",
        key: "new-window",
        testId: "menu-new-window",
        label: "新建窗口",
        icon: "copy",
        onSelect: () => newWindow(),
      },
      {
        kind: "item",
        key: "tab-close",
        testId: "menu-tab-close",
        label: "关闭标签页",
        icon: "x",
        hint: ks(kb.closeTab, "ctrl+shift+f4"),
        danger: true,
        onSelect: () => requestCloseTab(menu.tabKey),
      },
    ];
  }

  if (menu.kind === "status-font") {
    const cur = config().fontSize || 14;
    return [
      { kind: "heading", key: "status-font-heading", label: `字号 · 当前 ${cur}px` },
      {
        kind: "item",
        key: "status-font-inc",
        testId: "menu-status-font-inc",
        label: "放大字号",
        icon: "zoom-in",
        hint: ks(kb.zoomIn, "ctrl+equal"),
        disabled: cur >= 48,
        keepOpen: true,
        onSelect: () => zoomFont(1),
      },
      {
        kind: "item",
        key: "status-font-dec",
        testId: "menu-status-font-dec",
        label: "缩小字号",
        icon: "zoom-out",
        hint: ks(kb.zoomOut, "ctrl+minus"),
        disabled: cur <= 8,
        keepOpen: true,
        onSelect: () => zoomFont(-1),
      },
      {
        kind: "item",
        key: "status-font-reset",
        testId: "menu-status-font-reset",
        label: "重置为 14px",
        icon: "undo-2",
        hint: ks(kb.zoomReset, "ctrl+0"),
        disabled: cur === 14,
        keepOpen: true,
        onSelect: () => zoomFont(14 - cur),
      },
      { kind: "separator", key: "status-font-sep" },
      {
        kind: "item",
        key: "status-font-settings",
        testId: "menu-status-font-settings",
        label: "在外观设置中调整…",
        icon: "settings-2",
        onSelect: () => openSettings("appearance"),
      },
    ];
  }

  if (menu.kind === "status-theme") {
    const currentTheme = config().theme || "system";
    const entries: MenuEntry[] = [
      { kind: "heading", key: "status-theme-heading", label: `配色主题 · ${palette().name}` },
      {
        kind: "item",
        key: "status-theme-system",
        testId: "menu-status-theme-system",
        label: "跟随系统",
        icon: "monitor",
        description: "根据 Windows 浅色/深色设置自动切换",
        badge: currentTheme === "system" ? "当前" : undefined,
        onSelect: () => runCommand("theme:system"),
      },
    ];
    for (const p of allPalettes()) {
      entries.push({
        kind: "item",
        key: `status-theme-${p.id}`,
        testId: `menu-status-theme-${p.id}`,
        label: p.name,
        icon: "palette",
        tone: p.appearance === "light" ? "warning" : "accent",
        description: `${p.appearance === "light" ? "浅色主题" : "深色主题"} · ${p.terminal.green} / ${p.terminal.blue}`,
        badge: currentTheme === p.id ? "当前" : undefined,
        onSelect: () => runCommand(`theme:${p.id}`),
      });
    }
    return entries;
  }

  if (menu.kind === "status-material") {
    const current = windowBackdropChoice();
    const supported = backdropSupported();
    const materialLabel = current === "mica-alt" ? "Mica Alt" : current === "mica" ? "Mica" : "实色";
    const entries: MenuEntry[] = [
      { kind: "heading", key: "status-material-heading", label: `窗口背景材质 · ${materialLabel}` },
      ...(
        [
          { id: "solid" as const, label: "实色", desc: "不透明实色背景" },
          { id: "mica" as const, label: "Mica", desc: "桌面壁纸云母材质" },
          { id: "mica-alt" as const, label: "Mica Alt", desc: "标签页层次云母材质" },
        ]
      ).map((opt): MenuEntry => ({
        kind: "item",
        key: `status-material-${opt.id}`,
        testId: `menu-status-material-${opt.id}`,
        label: opt.label,
        icon: "monitor",
        description: supported ? opt.desc : `${opt.desc} · 需要 Windows 11 22H1+`,
        badge: current === opt.id ? "当前" : undefined,
        disabled: opt.id !== "solid" && !supported,
        onSelect: () => {
          if (savePatch({ windowBackdrop: opt.id })) {
            showToast(`窗口背景材质已切换为 ${opt.label}`, "success");
          }
        },
      })),
      { kind: "separator", key: "status-material-sep" },
      { kind: "heading", key: "status-material-overlay-heading", label: "终端背景遮罩" },
    ];
    const overlayDisabled = current === "solid" || !supported;
    for (const pct of [0, 25, 50, 75, 100]) {
      const value = pct / 100;
      const active = Math.abs(materialOverlayOpacity() - value) < 0.005;
      entries.push({
        kind: "item",
        key: `status-overlay-${pct}`,
        testId: `menu-status-overlay-${pct}`,
        label: pct === 0 ? "0% · 纯材质" : pct === 50 ? "50% · 默认" : pct === 100 ? "100% · 实色终端" : `${pct}%`,
        icon: "sliders-horizontal",
        badge: active ? "当前" : undefined,
        disabled: overlayDisabled,
        onSelect: () => {
          if (overlayDisabled) return;
          if (savePatch({ materialOverlayOpacity: value })) {
            showToast(`终端背景遮罩已设为 ${pct}%`, "success");
          }
        },
      });
    }
    return entries;
  }

  if (menu.kind === "status-more") {
    return [
      { kind: "heading", key: "status-more-heading", label: "快捷操作" },
      {
        kind: "item",
        key: "status-more-palette",
        testId: "menu-status-more-palette",
        label: "打开命令面板…",
        icon: "command",
        hint: ks(kb.commandPalette, "ctrl+shift+p"),
        onSelect: () => runCommand("command-palette"),
      },
      {
        kind: "item",
        key: "status-more-appearance",
        testId: "menu-status-more-appearance",
        label: "外观与字体设置…",
        icon: "palette",
        onSelect: () => openSettings("appearance"),
      },
      {
        kind: "item",
        key: "status-more-shell",
        testId: "menu-status-more-shell",
        label: "Shell 配置…",
        icon: "terminal",
        onSelect: () => openSettings("profiles"),
      },
      {
        kind: "item",
        key: "status-more-behavior",
        testId: "menu-status-more-behavior",
        label: "终端行为设置…",
        icon: "sliders-horizontal",
        onSelect: () => openSettings("behavior"),
      },
      {
        kind: "item",
        key: "status-more-keybindings",
        testId: "menu-status-more-keybindings",
        label: "快捷键设置…",
        icon: "keyboard",
        onSelect: () => openSettings("keybindings"),
      },
    ];
  }

  const sid = menu.sessionId;
  const sshSession = (() => {
    for (const t of tabs()) {
      for (const l of collectLeaves(t.tree)) {
        if (l.sessionId === sid) return isSshProfileId(l.profileId);
      }
    }
    return false;
  })();
  const hasSelection = (() => {
    try {
      return Term.hasSelection(sid);
    } catch {
      return false;
    }
  })();
  return [
    {
      kind: "item",
      key: "term-copy",
      testId: "menu-terminal-copy",
      label: "复制",
      icon: "copy",
      hint: ks(kb.copy, "ctrl+shift+c"),
      disabled: !hasSelection,
      onSelect: () => copySelection(sid),
    },
    {
      kind: "item",
      key: "term-paste",
      testId: "menu-terminal-paste",
      label: "粘贴",
      icon: "clipboard-paste",
      hint: ks(kb.paste, "ctrl+shift+v"),
      onSelect: () => void pasteClipboard(sid),
    },
    {
      kind: "item",
      key: "term-select-all",
      testId: "menu-terminal-select-all",
      label: "全选",
      icon: "text-select",
      onSelect: () => Term.selectAll(sid),
    },
    {
      kind: "item",
      key: "term-scroll-bottom",
      testId: "menu-terminal-bottom",
      label: "回到底部",
      icon: "arrow-down-to-line",
      onSelect: () => Term.scrollLines(sid, -1000000),
    },
    { kind: "separator", key: "term-sep-1" },
    {
      kind: "item",
      key: "term-split-right",
      testId: "menu-terminal-split-right",
      label: "向右分屏",
      icon: "columns-2",
      hint: ks(kb.splitRight, "ctrl+shift+d"),
      onSelect: () => {
        focusPane(menu.tabKey, menu.paneId);
        splitPane("row");
      },
    },
    {
      kind: "item",
      key: "term-split-down",
      testId: "menu-terminal-split-down",
      label: "向下分屏",
      icon: "rows-2",
      hint: ks(kb.splitDown, "alt+shift+d"),
      onSelect: () => {
        focusPane(menu.tabKey, menu.paneId);
        splitPane("column");
      },
    },
    { kind: "separator", key: "term-sep-2" },
    {
      kind: "item",
      key: "term-search",
      testId: "menu-terminal-search",
      label: "搜索回滚…",
      icon: "search",
      hint: ks(kb.search, "ctrl+f"),
      onSelect: () => runCommand("search"),
    },
    {
      kind: "item",
      key: "term-export",
      testId: "menu-terminal-export",
      label: "导出回滚快照",
      icon: "save",
      onSelect: () => exportCurrentBuffer(sid),
    },
    {
      kind: "item",
      key: "term-restart",
      testId: "menu-terminal-restart",
      label: sshSession ? "重新连接 SSH" : "重启 Shell",
      icon: "rotate-cw",
      onSelect: () => restartPane(sid),
    },
    {
      kind: "item",
      key: "term-close",
      testId: "menu-terminal-close-pane",
      label: "关闭面板",
      icon: "x",
      hint: ks(kb.closePane, "ctrl+shift+w"),
      danger: true,
      onSelect: () => requestClosePane(menu.tabKey, menu.paneId),
    },
    { kind: "separator", key: "term-sep-3" },
    {
      kind: "item",
      key: "term-settings",
      testId: "menu-terminal-settings",
      label: "打开设置",
      icon: "settings",
      hint: ks(kb.settings, "ctrl+alt+s"),
      onSelect: () => openSettings(),
    },
  ];
}

function isEnabled(entry: MenuEntry | undefined): boolean {
  return !!entry && entry.kind === "item" && !entry.disabled;
}

export function PopupMenuHost(props: { boundsWidth: number; boundsHeight: number }) {
  const focusIndex = signal(-1);

  const menu = () => activePopupMenu();
  const entries = (): MenuEntry[] => {
    const m = menu();
    return m ? menuEntries(m) : [];
  };
  const enabledIndices = (): number[] => {
    const out: number[] = [];
    entries().forEach((e, i) => {
      if (isEnabled(e)) out.push(i);
    });
    return out;
  };
  const moveFocus = (delta: number) => {
    const list = enabledIndices();
    if (list.length === 0) return;
    const cur = list.indexOf(focusIndex());
    const nextPos = cur < 0 ? (delta > 0 ? 0 : list.length - 1) : (cur + delta + list.length) % list.length;
    focusIndex.set(list[nextPos]);
  };
  const activateFocused = () => {
    const e = entries()[focusIndex()];
    if (e && isEnabled(e) && e.kind === "item") {
      if (!e.keepOpen) closePopupMenu();
      e.onSelect();
    }
  };

  effect(() => {
    const m = menu();
    if (!m) return;
    // Only the presence of a menu should (re)bind these keys. Reading the entry list
    // synchronously here would also subscribe to tabs/config signals, so background
    // updates (title/CWD polling, sidebar state) would re-run this effect and reset the
    // highlight to the first row while the user is navigating.
    const resetTimer = setTimeout(() => {
      const list = enabledIndices();
      focusIndex.set(list[0] ?? -1);
    }, 0);
    const c1 = keymap.bind("escape", () => closePopupMenu(), { when: "always", overFocused: true });
    const c2 = keymap.bind("up", () => moveFocus(-1), { when: "always", overFocused: true });
    const c3 = keymap.bind("down", () => moveFocus(1), { when: "always", overFocused: true });
    const c4 = keymap.bind("enter", () => activateFocused(), { when: "always", overFocused: true });
    return () => {
      clearTimeout(resetTimer);
      c1();
      c2();
      c3();
      c4();
    };
  });

  const isProfile = () => menu()?.kind === "profile";
  const width = () => (isProfile() ? 312 : 254);
  const estimateHeight = () =>
    entries().reduce((sum, e) => {
      if (e.kind === "heading") return sum + 28;
      if (e.kind === "separator") return sum + 9;
      return sum + (e.description ? 42 : 32) + 2;
    }, 14);
  const left = () => {
    const m = menu();
    if (!m) return 0;
    return Math.max(8, Math.min(m.x, Math.max(8, props.boundsWidth - width() - 8)));
  };
  const top = () => {
    const m = menu();
    if (!m) return 0;
    return Math.max(8, Math.min(m.y, Math.max(8, props.boundsHeight - estimateHeight() - 8)));
  };

  return (
    <>
      {menu() ? (
        <View
          testID="popup-menu-backdrop"
          onPress={() => closePopupMenu()}
          onContextMenu={() => closePopupMenu()}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 780,
          }}
        >
          <View
            testID="popup-menu"
            role="menu"
            onPress={() => {}}
            style={{
              position: "absolute",
              left: left(),
              top: top(),
              width: width(),
              paddingVertical: 6,
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 10,
              boxShadow: "0 20px 52px -12px rgba(0,0,0,0.62), 0 2px 8px rgba(0,0,0,0.22)",
            }}
          >
            <Each of={entries()} key={(e) => e.key}>
              {(item) => {
                const kind = item().kind;
                if (kind === "heading") {
                  const heading = () => item() as Extract<MenuEntry, { kind: "heading" }>;
                  return (
                    <View style={{ paddingHorizontal: 14, paddingTop: 5, paddingBottom: 5 }}>
                      <Text style={{ fontSize: 10, fontWeight: "600", color: U().textMuted }}>{heading().label}</Text>
                    </View>
                  );
                }
                if (kind === "separator") {
                  return (
                    <View style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
                      <View style={{ height: 1, backgroundColor: U().border }} />
                    </View>
                  );
                }
                // Keep the entry behind a getter: keyed rows stay mounted while the menu's
                // entries recompute (e.g. status-bar font zoom), so labels, disabled state
                // and callbacks must read the latest item instead of a mount-time snapshot.
                const e = () => item() as Extract<MenuEntry, { kind: "item" }>;
                const rowIndex = () => entries().findIndex((x) => x.key === e().key);
                const hovered = () => focusIndex() === rowIndex() && rowIndex() >= 0;
                const highlightBg = () =>
                  e().danger ? withAlpha(U().danger, 0.13) : withAlpha(U().accent, 0.11);
                const iconTint = () => {
                  const cur = e();
                  if (cur.disabled) return U().textMuted;
                  if (hovered()) return cur.danger ? U().danger : cur.tone ? toneColor(cur.tone) : U().accent;
                  return toneColor(cur.danger ? "danger" : cur.tone);
                };
                return (
                  <Button
                    testID={e().testId}
                    role="menuitem"
                    disabled={!!e().disabled}
                    accessibilityLabel={e().label}
                    onMouseEnter={() => {
                      if (!e().disabled) focusIndex.set(rowIndex());
                    }}
                    onPress={() => {
                      const cur = e();
                      if (cur.disabled) return;
                      if (!cur.keepOpen) closePopupMenu();
                      cur.onSelect();
                    }}
                    // Keep hoverStyle on the same highlight as the focused row: NSH paints hoverStyle
                    // over inline styles, so a transparent hoverStyle used to mask the row highlight
                    // until the pointer left the item.
                    hoverStyle={{ backgroundColor: hovered() ? highlightBg() : "transparent" }}
                    activeStyle={{ backgroundColor: e().danger ? withAlpha(U().danger, 0.16) : U().hover }}
                    focusVisibleStyle={{
                      outlineWidth: 2,
                      outlineColor: withAlpha(U().accent, 0.65),
                      outlineOffset: -2,
                    }}
                    style={{
                      height: e().description ? 42 : 32,
                      marginHorizontal: 5,
                      paddingHorizontal: 8,
                      borderRadius: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      backgroundColor: hovered() ? highlightBg() : "transparent",
                      cursor: e().disabled ? "default" : "pointer",
                    }}
                  >
                    <View
                      style={{
                        width: 26,
                        height: 24,
                        marginRight: 6,
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        opacity: e().disabled ? 0.45 : 1,
                      }}
                    >
                      <Icon name={e().icon} size={15} color={iconTint()} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "500",
                          numberOfLines: 1,
                          color: e().disabled
                            ? U().textMuted
                            : e().danger
                              ? hovered()
                                ? U().danger
                                : U().text
                              : U().text,
                          opacity: e().disabled ? 0.55 : 1,
                        }}
                      >
                        {e().label}
                      </Text>
                      {e().description ? (
                        <Text
                          style={{
                            fontSize: 10,
                            fontFamily: monoFont,
                            color: U().textMuted,
                            numberOfLines: 1,
                            marginTop: 1,
                          }}
                        >
                          {e().description}
                        </Text>
                      ) : null}
                    </View>
                    {e().badge ? (
                      <View
                        style={{
                          height: 18,
                          paddingHorizontal: 6,
                          borderRadius: 4,
                          backgroundColor: U().accentSoft,
                          alignItems: "center",
                          justifyContent: "center",
                          marginLeft: 6,
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ fontSize: 9.5, fontWeight: "700", color: U().accent }}>{e().badge}</Text>
                      </View>
                    ) : null}
                    {e().hint ? (
                      <Text
                        style={{
                          fontSize: 10,
                          fontFamily: monoFont,
                          color: U().textMuted,
                          marginLeft: 10,
                          flexShrink: 0,
                        }}
                      >
                        {e().hint}
                      </Text>
                    ) : null}
                  </Button>
                );
              }}
            </Each>
          </View>
        </View>
      ) : null}
    </>
  );
}

export { openPopupMenu };

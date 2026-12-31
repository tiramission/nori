import { effect, keymap, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Term } from "nori-native";
import { activePopupMenu, closePopupMenu, openPopupMenu } from "./menu";
import type { PopupMenuState } from "./menu";
import {
  config,
  copySelection,
  focusPane,
  newTab,
  openSettings,
  pasteClipboard,
  requestClosePane,
  requestCloseTab,
  restartPane,
  runCommand,
  shortcutDisplay,
  splitPane,
  ui as uiSig,
} from "./store";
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
      icon?: string;
      tone?: Tone;
      description?: string;
      hint?: string;
      badge?: string;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    };

function profileGlyph(icon: string | undefined): { glyph: string; tone: Tone } {
  switch ((icon || "").toLowerCase()) {
    case "powershell":
      return { glyph: "PS", tone: "accent" };
    case "cmd":
      return { glyph: ">_", tone: "warning" };
    case "wsl":
      return { glyph: "W", tone: "success" };
    default:
      return { glyph: ">_", tone: "muted" };
  }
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
      const meta = profileGlyph(p.icon);
      const cmd = [p.command, ...(p.args || [])].join(" ").trim();
      entries.push({
        kind: "item",
        key: `profile-${p.id}`,
        testId: `menu-profile-${p.id}`,
        label: p.name,
        icon: meta.glyph,
        tone: meta.tone,
        description: cmd || p.command,
        badge: config().defaultProfileId === p.id ? "默认" : undefined,
        onSelect: () => newTab(p.id),
      });
    }
    entries.push({ kind: "separator", key: "sep-manage" });
    entries.push({
      kind: "item",
      key: "manage-profiles",
      testId: "menu-manage-profiles",
      label: "管理 Shell 配置…",
      icon: "设",
      onSelect: () => openSettings("profiles"),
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
        icon: "＋",
        hint: ks(kb.newTab, "ctrl+shift+t"),
        onSelect: () => newTab(),
      },
      {
        kind: "item",
        key: "tab-split-right",
        testId: "menu-tab-split-right",
        label: "向右分屏",
        icon: "右",
        hint: ks(kb.splitRight, "ctrl+shift+d"),
        onSelect: () => splitPane("row"),
      },
      {
        kind: "item",
        key: "tab-split-down",
        testId: "menu-tab-split-down",
        label: "向下分屏",
        icon: "下",
        hint: ks(kb.splitDown, "alt+shift+d"),
        onSelect: () => splitPane("column"),
      },
      { kind: "separator", key: "tab-sep" },
      {
        kind: "item",
        key: "tab-close",
        testId: "menu-tab-close",
        label: "关闭标签页",
        icon: "×",
        hint: ks(kb.closeTab, "ctrl+shift+f4"),
        danger: true,
        onSelect: () => requestCloseTab(menu.tabKey),
      },
    ];
  }

  const sid = menu.sessionId;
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
      icon: "复",
      hint: ks(kb.copy, "ctrl+shift+c"),
      disabled: !hasSelection,
      onSelect: () => copySelection(sid),
    },
    {
      kind: "item",
      key: "term-paste",
      testId: "menu-terminal-paste",
      label: "粘贴",
      icon: "粘",
      hint: ks(kb.paste, "ctrl+shift+v"),
      onSelect: () => void pasteClipboard(sid),
    },
    {
      kind: "item",
      key: "term-select-all",
      testId: "menu-terminal-select-all",
      label: "全选",
      icon: "全",
      onSelect: () => Term.selectAll(sid),
    },
    {
      kind: "item",
      key: "term-scroll-bottom",
      testId: "menu-terminal-bottom",
      label: "回到底部",
      icon: "底",
      onSelect: () => Term.scrollLines(sid, -1000000),
    },
    { kind: "separator", key: "term-sep-1" },
    {
      kind: "item",
      key: "term-split-right",
      testId: "menu-terminal-split-right",
      label: "向右分屏",
      icon: "右",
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
      icon: "下",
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
      icon: "搜",
      hint: ks(kb.search, "ctrl+f"),
      onSelect: () => runCommand("search"),
    },
    {
      kind: "item",
      key: "term-restart",
      testId: "menu-terminal-restart",
      label: "重启 Shell",
      icon: "重",
      onSelect: () => restartPane(sid),
    },
    {
      kind: "item",
      key: "term-close",
      testId: "menu-terminal-close-pane",
      label: "关闭面板",
      icon: "关",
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
      icon: "设",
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
      closePopupMenu();
      e.onSelect();
    }
  };

  effect(() => {
    const m = menu();
    if (!m) return;
    const list = enabledIndices();
    const resetTimer = setTimeout(() => focusIndex.set(list[0] ?? -1), 0);
    const c1 = keymap.bind("escape", () => closePopupMenu(), { when: "always" });
    const c2 = keymap.bind("up", () => moveFocus(-1), { when: "always" });
    const c3 = keymap.bind("down", () => moveFocus(1), { when: "always" });
    const c4 = keymap.bind("enter", () => activateFocused(), { when: "always" });
    return () => {
      clearTimeout(resetTimer);
      c1();
      c2();
      c3();
      c4();
    };
  });

  const isProfile = () => menu()?.kind === "profile";
  const width = () => (isProfile() ? 316 : 258);
  const estimateHeight = () =>
    entries().reduce((sum, e) => {
      if (e.kind === "heading") return sum + 30;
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
                const e = item();
                if (e.kind === "heading") {
                  return (
                    <View style={{ paddingHorizontal: 14, paddingTop: 5, paddingBottom: 5 }}>
                      <Text style={{ fontSize: 10, fontWeight: "600", color: U().textMuted }}>{e.label}</Text>
                    </View>
                  );
                }
                if (e.kind === "separator") {
                  return (
                    <View style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
                      <View style={{ height: 1, backgroundColor: U().border }} />
                    </View>
                  );
                }
                const rowIndex = () => entries().findIndex((x) => x.key === e.key);
                const hovered = () => focusIndex() === rowIndex() && rowIndex() >= 0;
                return (
                  <Button
                    testID={e.testId}
                    role="menuitem"
                    disabled={!!e.disabled}
                    accessibilityLabel={e.label}
                    onMouseEnter={() => {
                      if (!e.disabled) focusIndex.set(rowIndex());
                    }}
                    onPress={() => {
                      if (e.disabled) return;
                      closePopupMenu();
                      e.onSelect();
                    }}
                    hoverStyle={{ backgroundColor: "transparent" }}
                    activeStyle={{ backgroundColor: e.danger ? withAlpha(U().danger, 0.16) : U().hover }}
                    focusVisibleStyle={{
                      outlineWidth: 2,
                      outlineColor: withAlpha(U().accent, 0.65),
                      outlineOffset: -2,
                    }}
                    style={{
                      height: e.description ? 42 : 32,
                      marginHorizontal: 5,
                      paddingHorizontal: 9,
                      borderRadius: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      backgroundColor: hovered()
                        ? e.danger
                          ? withAlpha(U().danger, 0.13)
                          : withAlpha(U().accent, 0.12)
                        : "transparent",
                      cursor: e.disabled ? "default" : "pointer",
                    }}
                  >
                    {e.icon !== undefined ? (
                      <View
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 5,
                          marginRight: 9,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: withAlpha(toneColor(e.danger ? "danger" : e.tone), e.disabled ? 0.07 : 0.14),
                          flexShrink: 0,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 9.5,
                            fontWeight: "700",
                            fontFamily: monoFont,
                            color: toneColor(e.danger ? "danger" : e.tone),
                            opacity: e.disabled ? 0.45 : 1,
                          }}
                        >
                          {e.icon}
                        </Text>
                      </View>
                    ) : null}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "500",
                          numberOfLines: 1,
                          color: e.disabled
                            ? U().textMuted
                            : e.danger
                              ? hovered()
                                ? U().danger
                                : U().text
                              : U().text,
                          opacity: e.disabled ? 0.55 : 1,
                        }}
                      >
                        {e.label}
                      </Text>
                      {e.description ? (
                        <Text
                          style={{
                            fontSize: 10,
                            fontFamily: monoFont,
                            color: U().textMuted,
                            numberOfLines: 1,
                            marginTop: 1,
                          }}
                        >
                          {e.description}
                        </Text>
                      ) : null}
                    </View>
                    {e.badge ? (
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
                        <Text style={{ fontSize: 9.5, fontWeight: "700", color: U().accent }}>{e.badge}</Text>
                      </View>
                    ) : null}
                    {e.hint ? (
                      <Text
                        style={{
                          fontSize: 10,
                          fontFamily: monoFont,
                          color: U().textMuted,
                          marginLeft: 10,
                          flexShrink: 0,
                        }}
                      >
                        {e.hint}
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

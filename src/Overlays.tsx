import { effect, keymap, signal, Text, View, Scroll } from "nsh";
import type { ScrollRef } from "nsh";
import { Button, Input } from "nsh/base";
import { Term } from "nori-native";
import {
  acceptCloseConfirm,
  acceptLinkConfirm,
  cancelLinkConfirm,
  linkConfirm,
  cancelPendingPaste,
  closeSearchBar,
  closeSshQuickConnect,
  commandOpen,
  config,
  confirmPendingPaste,
  commandQuery,
  connectSshHost,
  confirmClose,
  filteredCommands,
  focusNonce,
  metas,
  pasteGuard,
  runCommand,
  savePatch,
  saveSshHost,
  searchCase,
  searchInfo,
  searchOpen,
  searchQuery,
  sshQuickConnectOpen,
  sshStateSnapshot,
  stepSearch,
  applySearch,
  shortcutDisplay,
  toastMessage,
  toastTone,
  viewMode,
  ui as uiSig,
} from "./store";
import type { SshHost } from "./types";
import { Badge, Btn, Kbd, tip, withAlpha } from "./ui";
import { Icon, commandIcon } from "./Icon";
import type { IconName } from "./Icon";

const U = () => uiSig();
const PALETTE_LIMIT = 40;
const PALETTE_ITEM_HEIGHT = 56;

function triggerSelectedCommand(index: number): void {
  const list = filteredCommands(commandQuery());
  if (list.length === 0) return;
  const idx = Math.max(0, Math.min(index, list.length - 1));
  runCommand(list[idx].id);
}

function closePalette(): void {
  commandOpen.set(false);
  commandQuery.set("");
  focusNonce.update((n) => n + 1);
}

export function CommandPalette() {
  const selectedIndex = signal(0);
  let paletteScroll: ScrollRef | null = null;

  const moveSelection = (delta: number) => {
    const len = Math.min(PALETTE_LIMIT, filteredCommands(commandQuery()).length);
    if (len <= 0) return;
    const next = (selectedIndex() + delta + len) % len;
    selectedIndex.set(next);
    if (paletteScroll) {
      paletteScroll.scrollTo({
        y: Math.max(0, next * PALETTE_ITEM_HEIGHT - PALETTE_ITEM_HEIGHT * 3),
        animated: false,
      });
    }
  };

  effect(() => {
    if (!commandOpen()) return;
    // Every open starts from the first result, regardless of the previous session's selection.
    const resetTimer = setTimeout(() => {
      selectedIndex.set(0);
      if (paletteScroll) paletteScroll.scrollTo({ y: 0, animated: false });
    }, 0);
    const c1 = keymap.bind("escape", () => closePalette(), { when: "always" });
    const c2 = keymap.bind("up", () => moveSelection(-1), { when: "always" });
    const c3 = keymap.bind("down", () => moveSelection(1), { when: "always" });
    return () => {
      clearTimeout(resetTimer);
      c1();
      c2();
      c3();
    };
  });

  const resultCount = () => filteredCommands(commandQuery()).length;

  return (
    <>
      {commandOpen() ? (
        <View
          testID="command-palette-backdrop"
          onPress={() => closePalette()}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(3,7,15,0.52)",
            zIndex: 700,
            alignItems: "center",
            paddingTop: 64,
          }}
        >
          <View
            onPress={() => {}}
            style={{
              width: 640,
              maxWidth: "94%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 14,
              overflow: "hidden",
              boxShadow: "0 28px 72px -18px rgba(0,0,0,0.7)",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 14,
                paddingVertical: 11,
                borderBottomWidth: 1,
                borderBottomColor: U().border,
              }}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: U().accentSoft,
                  marginRight: 10,
                  flexShrink: 0,
                }}
              >
                <Icon name="command" size={15} color={U().accent} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input
                  testID="command-input"
                  autoFocus={true}
                  placeholder="输入命令、主题或 Shell 配置名称…"
                  value={commandQuery()}
                  onChange={(e) => {
                    commandQuery.set(e.value);
                    selectedIndex.set(0);
                    if (paletteScroll) paletteScroll.scrollTo({ y: 0, animated: false });
                  }}
                  onSubmit={() => triggerSelectedCommand(selectedIndex())}
                  style={{
                    width: "100%",
                    fontSize: 14,
                    color: U().text,
                    backgroundColor: "transparent",
                  }}
                />
              </View>
              <Text style={{ fontSize: 11, color: U().textMuted, marginLeft: 10, flexShrink: 0 }}>
                {`${resultCount()} 项`}
              </Text>
            </View>

            <Scroll ref={(r: ScrollRef | null) => { paletteScroll = r; }} style={{ maxHeight: 392 }}>
              <View style={{ paddingVertical: 6 }}>
                {filteredCommands(commandQuery()).length === 0 ? (
                  <View style={{ paddingHorizontal: 24, paddingVertical: 28, alignItems: "center" }}>
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        backgroundColor: U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: U().border,
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: 10,
                      }}
                    >
                      <Icon name="search" size={19} color={U().textMuted} />
                    </View>
                    <Text testID="command-empty" style={{ fontSize: 13, fontWeight: "600", color: U().text }}>
                      没有匹配的命令
                    </Text>
                    <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 4 }}>
                      换一个关键词，或按 Esc 关闭后重试
                    </Text>
                  </View>
                ) : (
                  filteredCommands(commandQuery())
                    .slice(0, PALETTE_LIMIT)
                    .map((it, idx) => {
                      const sel = idx === selectedIndex();
                      return (
                        <Button
                          testID={`command-item-${it.id}`}
                          role="option"
                          selected={sel}
                          accessibilityLabel={`${it.group}：${it.title}`}
                          onPress={() => runCommand(it.id)}
                          onMouseMove={() => {
                            if (selectedIndex() !== idx) selectedIndex.set(idx);
                          }}
                          hoverStyle={{ backgroundColor: sel ? U().accentSoft : U().hover }}
                          activeStyle={{ opacity: 0.86 }}
                          focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: -2 }}
                          style={{
                            height: PALETTE_ITEM_HEIGHT,
                            paddingHorizontal: 12,
                            marginHorizontal: 6,
                            marginVertical: 1,
                            borderRadius: 7,
                            backgroundColor: sel ? U().accentSoft : "transparent",
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            cursor: "pointer",
                          }}
                        >
                          <View
                            style={{
                              width: 28,
                              height: 28,
                              marginRight: 10,
                              borderRadius: 6,
                              alignItems: "center",
                              justifyContent: "center",
                              backgroundColor: sel ? withAlpha(U().accent, 0.16) : U().surfaceAlt,
                              borderWidth: 1,
                              borderColor: sel ? withAlpha(U().accent, 0.3) : U().border,
                              flexShrink: 0,
                            }}
                          >
                            <Icon name={commandIcon(it.id)} size={14} color={sel ? U().accent : U().textSecondary} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0, paddingRight: 10, flexDirection: "column" }}>
                            <Text
                              style={{
                                numberOfLines: 1,
                                fontSize: 13,
                                fontWeight: sel ? "600" : "400",
                                color: sel ? U().text : U().textSecondary,
                              }}
                            >
                              {it.title}
                            </Text>
                            <Text
                              style={{
                                numberOfLines: 1,
                                fontSize: 11,
                                color: U().textMuted,
                                marginTop: 3,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: "600", color: sel ? U().accent : U().textSecondary }}>
                                {it.group}
                              </Text>
                              {` · ${it.subtitle}`}
                            </Text>
                          </View>
                          {it.shortcut ? <Kbd label={it.shortcut} /> : null}
                        </Button>
                      );
                    })
                )}
              </View>
            </Scroll>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderTopWidth: 1,
                borderTopColor: U().border,
                backgroundColor: U().surface,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Kbd icon="arrow-up" />
                <View style={{ width: 3 }} />
                <Kbd icon="arrow-down" />
                <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5, marginRight: 12 }}>选择</Text>
                <Kbd label="Enter" />
                <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5, marginRight: 12 }}>执行</Text>
                <Kbd label="Esc" />
                <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5 }}>关闭</Text>
              </View>
              <Text style={{ fontSize: 10, color: U().textMuted }}>命令面板</Text>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

export function SearchBar() {
  effect(() => {
    if (!searchOpen() || commandOpen()) return;
    const c1 = keymap.bind("escape", () => {
      closeSearchBar();
    }, { when: "always" });
    const c2 = keymap.bind("enter", () => {
      stepSearch(1);
    }, { when: "always" });
    const c3 = keymap.bind("shift+enter", () => {
      stepSearch(-1);
    }, { when: "always" });
    return () => {
      c1();
      c2();
      c3();
    };
  });

  const countLabel = () => {
    if (searchInfo().count > 0) return `${searchInfo().activeIndex + 1}/${searchInfo().count}`;
    return searchQuery() ? "0/0" : "—";
  };
  const countColor = () => {
    if (searchQuery() && searchInfo().count === 0) return U().danger;
    if (searchInfo().count > 0) return U().textSecondary;
    return U().textMuted;
  };

  return (
    <>
      {searchOpen() && !commandOpen() ? (
        <View
          testID="search-bar"
          style={{
            position: "absolute",
            top: 10,
            right: 18,
            width: 460,
            maxWidth: "94%",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().border,
            borderRadius: 10,
            padding: 6,
            paddingLeft: 8,
            flexDirection: "row",
            alignItems: "center",
            zIndex: 500,
            boxShadow: "0 14px 36px -12px rgba(0,0,0,0.5)",
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 80,
              backgroundColor: U().surfaceAlt,
              borderRadius: 6,
              paddingHorizontal: 9,
              borderWidth: 1,
              borderColor: U().border,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Icon name="search" size={13} color={U().textMuted} style={{ marginRight: 6 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="search-input"
                autoFocus={true}
                placeholder="在回滚缓冲中搜索…"
                value={searchQuery()}
                onChange={(e) => {
                  searchQuery.set(e.value);
                  applySearch();
                }}
                onSubmit={() => stepSearch(1)}
                style={{ fontSize: 12, color: U().text, paddingVertical: 6 }}
              />
            </View>
          </View>
          <Text
            testID="search-count"
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: countColor(),
              width: 46,
              textAlign: "right",
              marginLeft: 6,
              marginRight: 4,
              flexShrink: 0,
            }}
          >
            {countLabel()}
          </Text>
          <Button
            testID="search-case"
            accessibilityLabel="区分大小写"
            tooltip={tip("区分大小写（Aa）", "bottom")}
            onPress={() => {
              searchCase.update((v) => !v);
              applySearch();
            }}
            hoverStyle={{ backgroundColor: searchCase() ? U().accentSoft : U().hover }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
            style={{
              width: 28,
              height: 26,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: searchCase() ? U().accentSoft : "transparent",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Icon name="case-sensitive" size={15} color={searchCase() ? U().accent : U().textSecondary} />
          </Button>
          <Button
            testID="search-prev"
            accessibilityLabel="上一个匹配（Shift+Enter）"
            tooltip={tip("上一个匹配（Shift+Enter）", "bottom")}
            onPress={() => stepSearch(-1)}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
            style={{ width: 26, height: 26, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <Icon name="arrow-up" size={13} color={U().textSecondary} />
          </Button>
          <Button
            testID="search-next"
            accessibilityLabel="下一个匹配（Enter）"
            tooltip={tip("下一个匹配（Enter）", "bottom")}
            onPress={() => stepSearch(1)}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
            style={{ width: 26, height: 26, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <Icon name="arrow-down" size={13} color={U().textSecondary} />
          </Button>
          <View style={{ width: 1, height: 16, backgroundColor: U().border, marginHorizontal: 3, flexShrink: 0 }} />
          <Button
            testID="search-close"
            accessibilityLabel="关闭搜索（Esc）"
            tooltip={tip("关闭搜索（Esc）", "bottom")}
            onPress={() => closeSearchBar()}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.72 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
            style={{ width: 26, height: 26, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <Icon name="x" size={14} color={U().textSecondary} />
          </Button>
        </View>
      ) : null}
    </>
  );
}

export function PasteGuardBanner() {
  // Make Escape cancel a pending paste regardless of where keyboard focus sits.
  effect(() => {
    if (!pasteGuard() || commandOpen() || searchOpen() || confirmClose()) return;
    const c = keymap.bind("escape", () => cancelPendingPaste(), { when: "always" });
    return () => c();
  });

  const targetName = () => {
    const g = pasteGuard();
    if (!g) return "";
    const m = metas()[g.sessionId];
    return m?.profileName || m?.profileId || "当前终端";
  };

  return (
    <>
      {pasteGuard() ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 38,
            alignItems: "center",
            zIndex: 600,
          }}
        >
          <View
            testID="paste-guard-banner"
            style={{
              width: 680,
              maxWidth: "90%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: withAlpha(U().warning, 0.55),
              borderRadius: 12,
              padding: 16,
              boxShadow: "0 22px 56px -16px rgba(0,0,0,0.62)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  backgroundColor: withAlpha(U().warning, 0.16),
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 8,
                  flexShrink: 0,
                }}
              >
                <Icon name="shield-check" size={14} color={U().warning} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: "700", color: U().text, flex: 1, numberOfLines: 1 }}>
                检测到多行粘贴
              </Text>
              <Badge label={`共 ${pasteGuard()?.lines ?? 0} 行`} tone="warning" />
              <Badge label={`目标：${targetName()}`} style={{ marginLeft: 6 }} />
            </View>
            <Text style={{ fontSize: 11, color: U().textSecondary, lineHeight: 18 }}>
              为防止误执行多行命令（粘贴注入保护），内容仅在你点击确认后才会送入终端。
            </Text>
            <View
              style={{
                backgroundColor: U().surfaceAlt,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 8,
                marginTop: 10,
                borderWidth: 1,
                borderColor: U().border,
              }}
            >
              <Text style={{ fontSize: 10, color: U().textMuted, marginBottom: 4 }}>内容预览（最多 3 行）</Text>
              <Text
                style={{
                  numberOfLines: 3,
                  fontSize: 11,
                  lineHeight: 17,
                  color: U().text,
                  fontFamily: "Consolas, 'Cascadia Mono', monospace",
                }}
              >
                {pasteGuard()?.preview ?? ""}
              </Text>
            </View>
            <View style={{ flexDirection: "row", marginTop: 12, alignItems: "center" }}>
              <Kbd label="Esc" />
              <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5 }}>取消</Text>
              <View style={{ flex: 1 }} />
              <Btn testId="paste-confirm-cancel" label="取消" onPress={() => cancelPendingPaste()} />
              <View style={{ width: 8 }} />
              <Btn
                testId="paste-confirm-ok"
                label="确认粘贴"
                variant="primary"
                onPress={() => {
                  confirmPendingPaste();
                }}
              />
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

export function CloseConfirmDialog() {
  const confirmNow = () => {
    const req = confirmClose();
    if (!req) return;
    acceptCloseConfirm();
  };

  // While the modal is open it owns Escape/Enter even when the terminal hidden input has focus.
  effect(() => {
    if (!confirmClose()) return;
    const c1 = keymap.bind("escape", () => confirmClose.set(null), { when: "always" });
    const c2 = keymap.bind("enter", () => confirmNow(), { when: "always" });
    return () => {
      c1();
      c2();
    };
  });

  return (
    <>
      {confirmClose() ? (
        <View
          testID="close-confirm-backdrop"
          onPress={() => confirmClose.set(null)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(3,7,15,0.52)",
            zIndex: 650,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            testID="close-confirm-modal"
            onPress={() => {}}
            role="alertdialog"
            style={{
              width: 440,
              maxWidth: "92%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 28px 72px -18px rgba(0,0,0,0.7)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: withAlpha(U().danger, 0.15),
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 10,
                  flexShrink: 0,
                }}
              >
                <Icon name="triangle-alert" size={15} color={U().danger} />
              </View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: U().text, flex: 1 }}>
                {confirmClose()?.kind === "window"
                  ? "退出 Nori 并终止运行中的任务？"
                  : confirmClose()?.kind === "template"
                    ? "用工作区模板替换当前布局并终止运行中的任务？"
                    : "关闭正在运行前台进程的终端？"}
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 20 }}>
              当前仍有前台子进程（如编译、脚本或服务）正在运行，直接关闭会终止这些进程及其子进程。
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 22 }}>
              <Kbd label="Esc" />
              <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5, marginRight: 10 }}>取消</Text>
              <Kbd label="Enter" />
              <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 5 }}>确认</Text>
              <View style={{ flex: 1 }} />
              <Btn testId="close-confirm-cancel" label="取消" onPress={() => confirmClose.set(null)} />
              <View style={{ width: 8 }} />
              <Btn testId="close-confirm-ok" label={confirmClose()?.kind === "template" ? "仍然启动" : "仍然关闭"} variant="danger" onPress={() => confirmNow()} />
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

function WelcomeKey(props: { ks: string | undefined; fallback: string; label: string }) {
  const stroke = () => shortcutDisplay(props.ks || props.fallback);
  return (
    <View style={{ width: "50%", flexDirection: "row", alignItems: "center", marginBottom: 8, paddingRight: 4 }}>
      <Kbd label={stroke()} />
      <Text style={{ fontSize: 11, color: U().textSecondary, marginLeft: 7, numberOfLines: 1 }}>{props.label}</Text>
    </View>
  );
}

export function WelcomeBanner() {
  const kb = () => config().keybindings || {};
  return (
    <>
      {viewModeTerminalAndNotDismissed() ? (
        <View
          testID="welcome-card"
          style={{
            position: "absolute",
            top: 12,
            right: 14,
            width: 332,
            maxWidth: "88%",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().border,
            borderRadius: 12,
            padding: 14,
            zIndex: 300,
            boxShadow: "0 18px 44px -16px rgba(0,0,0,0.55)",
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: U().text }}>欢迎使用 Nori</Text>
            <Btn
              testId="welcome-dismiss-btn"
              label="知道了"
              variant="ghost"
              small
              style={{ height: 24, paddingHorizontal: 7 }}
              onPress={() => savePatch({ welcomeDismissed: true })}
            />
          </View>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 4, lineHeight: 17 }}>
            所有核心功能即刻可用。试试这些高效操作：
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
            <WelcomeKey ks={kb().newTab} fallback="ctrl+shift+t" label="新建标签" />
            <WelcomeKey ks={kb().splitRight} fallback="ctrl+shift+d" label="向右分屏" />
            <WelcomeKey ks={kb().commandPalette} fallback="ctrl+shift+p" label="命令面板" />
            <WelcomeKey ks={kb().search} fallback="ctrl+f" label="搜索回滚" />
          </View>
          <Text style={{ fontSize: 10, color: U().textMuted, marginTop: 2 }}>
            在终端中开始输入，本提示会自动收起。
          </Text>
        </View>
      ) : null}
    </>
  );
}

function viewModeTerminalAndNotDismissed(): boolean {
  // Read viewMode reactively; welcome hides while settings/about open.
  return !config().welcomeDismissed && viewMode() === "terminal";
}

export function ToastBanner() {
  const toastIcon = (): IconName => {
    switch (toastTone()) {
      case "success":
        return "circle-check";
      case "warning":
        return "triangle-alert";
      case "error":
        return "circle-x";
      default:
        return "info";
    }
  };
  const toneColor = () => {
    switch (toastTone()) {
      case "success":
        return U().success;
      case "warning":
        return U().warning;
      case "error":
        return U().danger;
      default:
        return U().accent;
    }
  };
  return (
    <>
      {toastMessage() ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 36,
            alignItems: "center",
            zIndex: 800,
            pointerEvents: "none",
          }}
        >
          <View
            testID="toast-banner"
            role="status"
            style={{
              pointerEvents: "none",
              maxWidth: "84%",
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: withAlpha(toneColor(), 0.55),
              borderRadius: 9,
              paddingHorizontal: 14,
              paddingVertical: 9,
              boxShadow: "0 16px 40px -14px rgba(0,0,0,0.6)",
            }}
          >
            <Icon name={toastIcon()} size={14} color={toneColor()} style={{ marginRight: 8 }} />
            <Text style={{ fontSize: 12, color: U().text, numberOfLines: 2 }}>{toastMessage()}</Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

/** Explicit consent dialog for opening OSC 8 hyperlinks in the system browser. */
export function LinkConfirmDialog() {
  effect(() => {
    if (!linkConfirm()) return;
    const c1 = keymap.bind("escape", () => cancelLinkConfirm(), { when: "always" });
    return () => {
      c1();
    };
  });

  return (
    <>
      {linkConfirm() ? (
        <View
          testID="link-confirm-backdrop"
          onPress={() => cancelLinkConfirm()}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(3,7,15,0.52)",
            zIndex: 660,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            testID="link-confirm-modal"
            onPress={() => {}}
            role="alertdialog"
            style={{
              width: 460,
              maxWidth: "92%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 14,
              padding: 24,
              boxShadow: "0 28px 72px -18px rgba(0,0,0,0.7)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: withAlpha(U().accent, 0.16),
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 10,
                  flexShrink: 0,
                }}
              >
                <Icon name="external-link" size={15} color={U().accent} />
              </View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: U().text, flex: 1 }}>
                在浏览器中打开外部链接？
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 18 }}>
              该链接来自终端输出，仅支持 http / https / mailto 协议。请确认链接来源可信后再打开。
            </Text>
            <View
              style={{
                marginTop: 12,
                marginBottom: 16,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 8,
                backgroundColor: withAlpha(U().bg, 0.7),
                borderWidth: 1,
                borderColor: U().border,
              }}
            >
              <Text
                testID="link-confirm-url"
                style={{ fontSize: 12, color: U().text, fontFamily: "Consolas, monospace", numberOfLines: 4 }}
              >
                {linkConfirm()?.url || ""}
              </Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center" }}>
              <Btn
                testId="link-confirm-cancel"
                label="取消"
                small
                onPress={() => cancelLinkConfirm()}
              />
              <View style={{ width: 8 }} />
              <Btn
                testId="link-confirm-open"
                label="打开链接"
                icon="external-link"
                variant="primary"
                small
                onPress={() => acceptLinkConfirm()}
              />
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

/** SSH quick connect: parse `[ssh://]user@host[:port]`, then connect directly or save + connect. */
export function SshQuickConnectDialog() {
  const target = signal("");
  const error = signal("");
  const hint = signal("");

  effect(() => {
    if (!sshQuickConnectOpen()) return;
    const c1 = keymap.bind("escape", () => closeSshQuickConnect(), { when: "always" });
    return () => {
      c1();
    };
  });

  const buildHost = (save: boolean): SshHost | null => {
    const input = target().trim();
    const parsed = JSON.parse(Term.parseSshTargetJson(input)) as {
      ok: boolean;
      host?: string;
      user?: string;
      port?: number;
      error?: string;
    };
    if (!parsed.ok || !parsed.host) {
      error.set(parsed.error || "SSH 目标格式无效");
      return null;
    }
    const user = parsed.user || "";
    const host = parsed.host;
    const port = parsed.port && parsed.port > 0 ? parsed.port : 22;
    const stamp = Date.now().toString(36).slice(-5);
    const raw: SshHost = {
      id: save ? `quick-${host}-${stamp}` : `quick-${stamp}`,
      name: user ? `${user}@${host}` : host,
      host,
      user,
      port,
      identityFile: "",
      sshConfigAlias: "",
      group: save ? "快速连接" : "",
      note: "",
    };
    const sanitized = JSON.parse(Term.sanitizeSshHostJson(JSON.stringify(raw))) as {
      ok: boolean;
      host?: SshHost;
      error?: string;
    };
    if (!sanitized.ok || !sanitized.host) {
      error.set(sanitized.error || "SSH 主机配置无效");
      return null;
    }
    return sanitized.host;
  };

  const connect = (save: boolean) => {
    error.set("");
    if (!sshStateSnapshot().available) {
      error.set("未找到系统 OpenSSH 客户端 ssh.exe，请启用 Windows 可选功能「OpenSSH 客户端」或加入 PATH");
      return;
    }
    const host = buildHost(save);
    if (!host) return;
    if (save) {
      const saved = saveSshHost(host);
      if (!saved) return;
      connectSshHost(saved);
    } else {
      connectSshHost(host);
    }
    target.set("");
    hint.set("");
  };

  return (
    <>
      {sshQuickConnectOpen() ? (
        <View
          testID="ssh-quick-backdrop"
          onPress={() => closeSshQuickConnect()}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(3,7,15,0.52)",
            zIndex: 670,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            testID="ssh-quick-modal"
            onPress={() => {}}
            role="dialog"
            style={{
              width: 480,
              maxWidth: "92%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 14,
              padding: 22,
              boxShadow: "0 28px 72px -18px rgba(0,0,0,0.7)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: withAlpha(U().accent, 0.16),
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 10,
                  flexShrink: 0,
                }}
              >
                <Icon name="server" size={15} color={U().accent} />
              </View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: U().text, flex: 1 }}>
                SSH 快速连接
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 18, marginBottom: 10 }}>
              使用系统 OpenSSH 客户端连接，认证与主机指纹校验由 ssh.exe 完成；Nori 不保存密码或私钥。
            </Text>
            <Input
              testID="ssh-quick-input"
              value={target()}
              onChange={(e) => {
                target.set(e.value);
                error.set("");
              }}
              onSubmit={() => connect(false)}
              placeholder="user@example.com:22  或  ~/.ssh/config 别名"
              style={{
                width: "100%",
                height: 34,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: error() ? U().danger : U().border,
                backgroundColor: withAlpha(U().bg, 0.75),
                color: U().text,
                paddingLeft: 10,
                paddingRight: 10,
                fontSize: 12,
                fontFamily: "Consolas, monospace",
              }}
            />
            {error() ? (
              <Text testID="ssh-quick-error" style={{ fontSize: 11, color: U().danger, marginTop: 8, lineHeight: 16 }}>
                {error()}
              </Text>
            ) : hint() ? (
              <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 8, lineHeight: 16 }}>{hint()}</Text>
            ) : (
              <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 8, lineHeight: 16 }}>
                支持 [ssh://]user@host[:port] 与 [IPv6]:port；也可直接输入 ~/.ssh/config 中已配置的 Host 别名。
              </Text>
            )}
            <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 16 }}>
              <Btn testId="ssh-quick-cancel" label="取消" small onPress={() => closeSshQuickConnect()} />
              <View style={{ width: 8 }} />
              <Btn
                testId="ssh-quick-save"
                label="保存并连接"
                icon="save"
                small
                onPress={() => connect(true)}
              />
              <View style={{ width: 8 }} />
              <Btn
                testId="ssh-quick-connect"
                label="连接"
                icon="terminal"
                variant="primary"
                small
                onPress={() => connect(false)}
              />
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

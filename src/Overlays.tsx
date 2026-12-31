import { effect, keymap, signal, Text, View, Scroll } from "nsh";
import { Input } from "nsh/base";
import {
  acceptCloseConfirm,
  cancelPendingPaste,
  closeSearchBar,
  commandOpen,
  confirmPendingPaste,
  commandQuery,
  config,
  confirmClose,
  filteredCommands,
  focusNonce,
  metas,
  pasteGuard,
  runCommand,
  savePatch,
  searchCase,
  searchInfo,
  searchOpen,
  searchQuery,
  stepSearch,
  applySearch,
  shortcutDisplay,
  toastMessage,
  viewMode,
  ui as uiSig,
} from "./store";

const U = () => uiSig();
const PALETTE_LIMIT = 40;

function welcomeLine(entries: Array<[string | undefined, string]>): string {
  return entries
    .filter(([ks]) => !!(ks && ks.trim()))
    .map(([ks, label]) => `${shortcutDisplay(ks)}  ${label}`)
    .join(" · ");
}

function triggerSelectedCommand(index: number): void {
  const list = filteredCommands(commandQuery());
  if (list.length === 0) return;
  const idx = Math.max(0, Math.min(index, list.length - 1));
  runCommand(list[idx].id);
}

export function CommandPalette() {
  const selectedIndex = signal(0);

  effect(() => {
    if (!commandOpen()) return;
    const c1 = keymap.bind("escape", () => {
      commandOpen.set(false);
      commandQuery.set("");
      focusNonce.update((n) => n + 1);
    }, { when: "always" });
    const c2 = keymap.bind("up", () => {
      const len = Math.min(PALETTE_LIMIT, filteredCommands(commandQuery()).length);
      if (len > 0) selectedIndex.update((i) => (i - 1 + len) % len);
    }, { when: "always" });
    const c3 = keymap.bind("down", () => {
      const len = Math.min(PALETTE_LIMIT, filteredCommands(commandQuery()).length);
      if (len > 0) selectedIndex.update((i) => (i + 1) % len);
    }, { when: "always" });
    return () => {
      c1();
      c2();
      c3();
    };
  });

  return (
    <>
      {commandOpen() ? (
        <View
          testID="command-palette-backdrop"
          onPress={() => {
            commandOpen.set(false);
            commandQuery.set("");
            focusNonce.update((n) => n + 1);
          }}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.42)",
            zIndex: 700,
            alignItems: "center",
            paddingTop: 68,
          }}
        >
          <View
            onPress={() => {}}
            style={{
              width: 620,
              maxWidth: "94%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: U().border,
              }}
            >
              <Text style={{ fontSize: 13, color: U().accent, marginRight: 10, fontWeight: "700" }}>›</Text>
              <View style={{ flex: 1 }}>
                <Input
                  testID="command-input"
                  autoFocus={true}
                  placeholder="输入命令、主题或 Shell 配置名称…"
                  value={commandQuery()}
                  onChange={(e) => {
                    commandQuery.set(e.value);
                    selectedIndex.set(0);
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
              <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 8 }}>ESC 关闭</Text>
            </View>

            <Scroll style={{ maxHeight: 390 }}>
              <View style={{ paddingVertical: 6 }}>
                {filteredCommands(commandQuery()).length === 0 ? (
                  <View style={{ padding: 20, alignItems: "center" }}>
                    <Text testID="command-empty" style={{ fontSize: 12, color: U().textMuted }}>
                      没有匹配的命令
                    </Text>
                  </View>
                ) : (
                  filteredCommands(commandQuery())
                    .slice(0, PALETTE_LIMIT)
                    .map((it, idx) => {
                      const sel = idx === selectedIndex();
                      return (
                        <View
                          testID={`command-item-${it.id}`}
                          onPress={() => {
                            runCommand(it.id);
                          }}
                          onMouseMove={() => {
                            if (selectedIndex() !== idx) selectedIndex.set(idx);
                          }}
                          style={{
                            paddingHorizontal: 16,
                            paddingVertical: 9,
                            marginHorizontal: 6,
                            marginVertical: 1,
                            borderRadius: 6,
                            backgroundColor: sel ? U().accentSoft : "transparent",
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            cursor: "pointer",
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                            <Text
                              style={{ numberOfLines: 1, 
                                fontSize: 13,
                                fontWeight: sel ? "600" : "400",
                                color: sel ? U().text : U().textSecondary,
                              }}
                            >
                              {it.title}
                            </Text>
                            <Text style={{ numberOfLines: 1,  fontSize: 11, color: U().textMuted, marginTop: 2 }}>
                              {`${it.group} · ${it.subtitle}`}
                            </Text>
                          </View>
                          {it.shortcut ? (
                            <Text style={{ fontSize: 11, color: U().textMuted, flexShrink: 0 }}>
                              {it.shortcut}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })
                )}
              </View>
            </Scroll>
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

  return (
    <>
      {searchOpen() && !commandOpen() ? (
        <View
          testID="search-bar"
          style={{
            position: "absolute",
            top: 10,
            right: 18,
            width: 430,
            maxWidth: "92%",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().border,
            borderRadius: 8,
            padding: 8,
            flexDirection: "row",
            alignItems: "center",
            zIndex: 500,
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 80,
              backgroundColor: U().surfaceAlt,
              borderRadius: 5,
              paddingHorizontal: 8,
            }}
          >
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
          <Text
            testID="search-count"
            style={{ fontSize: 11, color: U().textSecondary, marginHorizontal: 8, flexShrink: 0 }}
          >
            {searchInfo().count > 0
              ? `${searchInfo().activeIndex + 1}/${searchInfo().count}`
              : searchQuery()
                ? "0/0"
                : "—"}
          </Text>
          <View
            testID="search-case"
            onPress={() => {
              searchCase.update((v) => !v);
              applySearch();
            }}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 5,
              borderRadius: 4,
              backgroundColor: searchCase() ? U().accentSoft : "transparent",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Text style={{ fontSize: 11, color: searchCase() ? U().accent : U().textMuted }}>Aa</Text>
          </View>
          <View
            testID="search-prev"
            onPress={() => stepSearch(-1)}
            style={{ paddingHorizontal: 7, paddingVertical: 4, cursor: "pointer", flexShrink: 0 }}
          >
            <Text style={{ fontSize: 12, color: U().textSecondary }}>↑</Text>
          </View>
          <View
            testID="search-next"
            onPress={() => stepSearch(1)}
            style={{ paddingHorizontal: 7, paddingVertical: 4, cursor: "pointer", flexShrink: 0 }}
          >
            <Text style={{ fontSize: 12, color: U().textSecondary }}>↓</Text>
          </View>
          <View
            testID="search-close"
            onPress={() => closeSearchBar()}
            style={{ paddingHorizontal: 7, paddingVertical: 4, cursor: "pointer", flexShrink: 0 }}
          >
            <Text style={{ fontSize: 13, color: U().textMuted }}>×</Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

export function PasteGuardBanner() {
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
          testID="paste-guard-banner"
          style={{
            position: "absolute",
            bottom: 38,
            alignSelf: "center",
            left: "10%",
            width: "80%",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().warning,
            borderRadius: 10,
            padding: 14,
            zIndex: 600,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: U().text }}>
            {`检测到多行粘贴（共 ${pasteGuard()?.lines ?? 0} 行，目标：${targetName()}），确认发送吗？`}
          </Text>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 6 }}>
            为防止误执行多行命令（粘贴注入保护），内容仅在你点击确认后才会送入终端。
          </Text>
          <View
            style={{
              backgroundColor: U().surfaceAlt,
              borderRadius: 5,
              padding: 8,
              marginTop: 8,
            }}
          >
            <Text style={{ numberOfLines: 3,  fontSize: 11, color: U().text, fontFamily: "Consolas, monospace" }}>
              {pasteGuard()?.preview ?? ""}
            </Text>
          </View>
          <View style={{ flexDirection: "row", marginTop: 10, justifyContent: "flex-end" }}>
            <View
              testID="paste-confirm-cancel"
              onPress={() => cancelPendingPaste()}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: U().border,
                marginRight: 8,
                cursor: "pointer",
              }}
            >
              <Text style={{ fontSize: 12, color: U().textSecondary }}>取消</Text>
            </View>
            <View
              testID="paste-confirm-ok"
              onPress={() => {
                confirmPendingPaste();
              }}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 6,
                backgroundColor: U().accent,
                cursor: "pointer",
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: U().accentText }}>确认粘贴</Text>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

export function CloseConfirmDialog(props: { onConfirmWindowClose: () => void }) {
  const confirmNow = () => {
    const req = confirmClose();
    if (!req) return;
    if (req.kind === "window") {
      confirmClose.set(null);
      props.onConfirmWindowClose();
    } else {
      acceptCloseConfirm();
    }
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
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.42)",
            zIndex: 650,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            testID="close-confirm-modal"
            style={{
              width: 430,
              maxWidth: "92%",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 12,
              padding: 22,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: U().text }}>
              {confirmClose()?.kind === "window"
                ? "退出 Nori 并终止运行中的任务？"
                : "关闭正在运行前台进程的终端？"}
            </Text>
            <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 10, lineHeight: 19 }}>
              当前仍有前台子进程（如编译、脚本或服务）正在运行，直接关闭会终止这些进程及其子进程。
            </Text>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 20 }}>
              <View
                testID="close-confirm-cancel"
                onPress={() => confirmClose.set(null)}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: U().border,
                  marginRight: 10,
                  cursor: "pointer",
                }}
              >
                <Text style={{ fontSize: 12, color: U().text }}>取消</Text>
              </View>
              <View
                testID="close-confirm-ok"
                onPress={() => confirmNow()}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 6,
                  backgroundColor: U().danger,
                  cursor: "pointer",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#FFFFFF" }}>仍然关闭</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

export function WelcomeBanner() {
  return (
    <>
      {viewModeTerminalAndNotDismissed() ? (
        <View
          testID="welcome-card"
          style={{
            position: "absolute",
            top: 12,
            right: 16,
            width: 310,
            maxWidth: "46%",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().border,
            borderRadius: 10,
            padding: 14,
            zIndex: 300,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: U().text }}>欢迎使用 Nori</Text>
            <View
              testID="welcome-dismiss-btn"
              onPress={() => savePatch({ welcomeDismissed: true })}
              style={{ paddingHorizontal: 8, paddingVertical: 3, cursor: "pointer" }}
            >
              <Text style={{ fontSize: 12, color: U().accent, fontWeight: "600" }}>知道了</Text>
            </View>
          </View>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 6, lineHeight: 17 }}>
            所有核心功能即刻可用。试试这些高效操作：
          </Text>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 6 }}>
            {welcomeLine([
              [config().keybindings?.newTab, "新建标签"],
              [config().keybindings?.splitRight, "左右分屏"],
            ]) || "Ctrl+Shift+T  新建标签 · Ctrl+Shift+D  左右分屏"}
          </Text>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 3 }}>
            {welcomeLine([
              [config().keybindings?.commandPalette, "命令面板"],
              [config().keybindings?.search, "搜索回滚"],
            ]) || "Ctrl+Shift+P  命令面板 · Ctrl+F  搜索回滚"}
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
  return (
    <>
      {toastMessage() ? (
        <View
          testID="toast-banner"
          style={{
            position: "absolute",
            bottom: 34,
            alignSelf: "center",
            backgroundColor: U().elevated,
            borderWidth: 1,
            borderColor: U().accent,
            borderRadius: 8,
            paddingHorizontal: 16,
            paddingVertical: 9,
            zIndex: 800,
          }}
        >
          <Text style={{ fontSize: 12, color: U().text }}>{toastMessage()}</Text>
        </View>
      ) : null}
    </>
  );
}


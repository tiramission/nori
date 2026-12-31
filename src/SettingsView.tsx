import { computed, signal, Text, View, Scroll, Clipboard } from "nsh";
import type { JSX } from "nsh";
import { Input } from "nsh/base";
import { Term } from "nori-native";
import type { AppConfig, Profile } from "./types";
import { clamp, normalizeEncodingInput, splitArgs } from "./types";
import {
  DEFAULT_KEYBINDINGS,
  KEYBINDING_LABELS,
  appVersion,
  config,
  configNotice,
  explorerMenu,
  savePatch,
  reloadConfigDisk,
  resetConfigDefaults,
  saveShortcutsDraft,
  validateKeybindings,
  checkUpdatesManual,
  showToast,
  toggleExplorerMenu,
  ui as uiSig,
  allPalettes,
  settingsTab,
  shortcutDisplay,
  closeSettings,
} from "./store";

const U = () => uiSig();

type TabId = "appearance" | "profiles" | "behavior" | "keybindings" | "system";

const TABS: { id: TabId; label: string }[] = [
  { id: "appearance", label: "外观与字体" },
  { id: "profiles", label: "Shell 配置" },
  { id: "behavior", label: "终端行为" },
  { id: "keybindings", label: "快捷键" },
  { id: "system", label: "系统与更新" },
];

function ToggleRow(props: {
  label: string;
  desc: string;
  value: boolean;
  testId: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 11,
        borderBottomWidth: 1,
        borderBottomColor: U().border,
      }}
    >
      <View style={{ flex: 1, paddingRight: 16, minWidth: 0 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>{props.label}</Text>
        <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 3 }}>{props.desc}</Text>
      </View>
      <View
        testID={props.testId}
        onPress={() => {
          if (!props.disabled) props.onToggle();
        }}
        style={{
          width: 40,
          height: 22,
          borderRadius: 11,
          backgroundColor: props.disabled ? U().border : props.value ? U().accent : U().border,
          justifyContent: "center",
          paddingHorizontal: 3,
          flexDirection: props.value ? "row-reverse" : "row",
          cursor: props.disabled ? "default" : "pointer",
          flexShrink: 0,
        }}
      >
        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: U().surface }} />
      </View>
    </View>
  );
}

function SectionCard(props: { title: string; subtitle?: string; children?: JSX.Element }) {
  return (
    <View
      style={{
        backgroundColor: U().surface,
        borderWidth: 1,
        borderColor: U().border,
        borderRadius: 10,
        padding: 18,
        marginBottom: 16,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: "700", color: U().text }}>{props.title}</Text>
      {props.subtitle ? (
        <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 4, marginBottom: 8 }}>
          {props.subtitle}
        </Text>
      ) : (
        <View style={{ height: 8 }} />
      )}
      {props.children}
    </View>
  );
}

function SmallButton(props: {
  label: string;
  testId?: string;
  primary?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <View
      testID={props.testId}
      onPress={props.onPress}
      hoverStyle={{ opacity: 0.85 }}
      style={{
        backgroundColor: props.primary ? U().accent : props.danger ? U().danger : U().surfaceAlt,
        borderWidth: props.primary || props.danger ? 0 : 1,
        borderColor: U().border,
        borderRadius: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        cursor: "pointer",
        marginRight: 8,
        marginBottom: 4,
        flexShrink: 0,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "600",
          color: props.primary ? U().accentText : props.danger ? "#FFFFFF" : U().text,
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

export function SettingsView() {
  const fontFamilyDraft = signal(config().fontFamily);
  const fontSizeDraft = signal(String(config().fontSize));
  const lineHeightDraft = signal(String(config().lineHeight));
  const scrollbackDraft = signal(String(config().scrollbackLines));
  const opacityInfo = signal("100%（当前 NSH 0.12 原生 Win32 宿主不支持窗口级透明）");
  void opacityInfo;

  const newProfName = signal("");
  const newProfCommand = signal("");
  const newProfArgs = signal("");
  const newProfCwd = signal("");
  const newProfEncoding = signal("utf8");

  const shortcutsDraft = signal(JSON.stringify(config().keybindings || {}, null, 2));
  const shortcutsError = signal("");

  // Re-sync drafts after operations that replace the whole config (reset/reload), so the
  // visible inputs never show stale values that a later "apply" would write back.
  const syncDraftsFromConfig = () => {
    const c = config();
    fontFamilyDraft.set(c.fontFamily);
    fontSizeDraft.set(String(c.fontSize));
    lineHeightDraft.set(String(c.lineHeight));
    scrollbackDraft.set(String(c.scrollbackLines));
    shortcutsDraft.set(JSON.stringify(c.keybindings || {}, null, 2));
    shortcutsError.set("");
  };

  const tabsRow = () => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 16 }}>
      {TABS.map((t) => {
        const active = settingsTab() === t.id;
        return (
          <View
            testID={`settings-tab-${t.id}`}
            onPress={() => settingsTab.set(t.id)}
            hoverStyle={{ opacity: 0.9 }}
            style={{
              backgroundColor: active ? U().accentSoft : U().surface,
              borderColor: active ? U().accent : U().border,
              borderWidth: 1,
              borderRadius: 7,
              paddingHorizontal: 13,
              paddingVertical: 7,
              marginRight: 8,
              marginBottom: 8,
              cursor: "pointer",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: active ? U().accent : U().textSecondary,
              }}
            >
              {t.label}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const applyDisplay = () => {
    const fs = clamp(Number(fontSizeDraft()) || 14, 8, 48);
    const lh = clamp(Number(lineHeightDraft()) || 1.25, 1, 2.2);
    const ff = fontFamilyDraft().trim() || "Cascadia Mono, Consolas, Microsoft YaHei";
    fontSizeDraft.set(String(fs));
    lineHeightDraft.set(String(lh));
    fontFamilyDraft.set(ff);
    if (savePatch({ fontFamily: ff, fontSize: fs, lineHeight: lh })) {
      showToast(`字体与排版已生效（${fs}px / 行距 ${lh}）`);
    }
  };

  return (
    <View testID="settings-view" style={{ flex: 1, backgroundColor: U().bg, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 1032, flex: 1 }}>
      <View
        style={{
          paddingHorizontal: 26,
          paddingTop: 22,
          paddingBottom: 6,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View>
          <Text style={{ fontSize: 22, fontWeight: "700", color: U().text }}>设置</Text>
          <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 4 }}>
            所有修改即时生效并自动写入本地 JSON 配置
          </Text>
        </View>
        <SmallButton
          label="返回终端"
          testId="settings-back-btn"
          primary={true}
          onPress={() => closeSettings()}
        />
      </View>

      {configNotice() ? (
        <View
          testID="config-notice"
          style={{
            marginHorizontal: 26,
            marginTop: 8,
            backgroundColor: U().accentSoft,
            borderLeftWidth: 3,
            borderLeftColor: U().warning,
            padding: 10,
            borderRadius: 4,
          }}
        >
          <Text style={{ fontSize: 12, color: U().text }}>{configNotice()}</Text>
        </View>
      ) : null}

    <View style={{ paddingHorizontal: 26, paddingTop: 14 }}>{tabsRow()}</View>

      <Scroll style={{ flex: 1, width: "100%" }}>
        <View style={{ paddingHorizontal: 26, paddingBottom: 40 }}>
          {settingsTab() === "appearance" ? (
            <>
              <SectionCard title="配色主题" subtitle="支持跟随系统深浅色，或固定选择任一内置主题（点击立即生效）">
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
                  <View
                    testID="theme-item-system"
                    onPress={() => savePatch({ theme: "system" })}
                    style={{
                      width: 176,
                      borderWidth: 2,
                      borderColor: config().theme === "system" ? U().accent : U().border,
                      borderRadius: 8,
                      padding: 10,
                      marginRight: 10,
                      marginBottom: 10,
                      backgroundColor: U().surfaceAlt,
                      cursor: "pointer",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>跟随系统</Text>
                    <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 4 }}>自动切换浅 / 深色</Text>
                  </View>
                  {allPalettes().map((p) => {
                    const active = config().theme === p.id;
                    return (
                      <View
                        testID={`theme-item-${p.id}`}
                        onPress={() => savePatch({ theme: p.id })}
                        style={{
                          width: 176,
                          borderWidth: 2,
                          borderColor: active ? U().accent : p.terminal.background,
                          outlineColor: active ? U().accent : U().border,
                          outlineWidth: 1,
                          borderRadius: 8,
                          padding: 10,
                          marginRight: 10,
                          marginBottom: 10,
                          backgroundColor: p.terminal.background,
                          cursor: "pointer",
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: "700", color: p.terminal.foreground }}>
                          {p.name}
                        </Text>
                        <View style={{ flexDirection: "row", marginTop: 8 }}>
                          {[p.terminal.red, p.terminal.green, p.terminal.blue, p.terminal.magenta, p.terminal.cyan].map(
                            (col) => (
                              <View
                                style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: col, marginRight: 4 }}
                              />
                            )
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </SectionCard>

              <SectionCard title="字体与排版">
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", marginRight: 24 }}>
                    <Text style={{ fontSize: 12, color: U().textSecondary, width: 62 }}>字号</Text>
                    <Input
                      testID="setting-font-size"
                      value={fontSizeDraft()}
                      onChange={(e) => fontSizeDraft.set(e.value)}
                      style={{
                        width: 68,
                        backgroundColor: U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: U().border,
                        borderRadius: 5,
                        color: U().text,
                        fontSize: 13,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                      }}
                    />
                    <SmallButton label="−" testId="font-dec-btn" onPress={() => {
                      const v = Math.max(8, (Number(fontSizeDraft()) || 14) - 1);
                      fontSizeDraft.set(String(v));
                      applyDisplay();
                    }} />
                    <SmallButton label="+" testId="font-inc-btn" onPress={() => {
                      const v = Math.min(48, (Number(fontSizeDraft()) || 14) + 1);
                      fontSizeDraft.set(String(v));
                      applyDisplay();
                    }} />
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", marginRight: 24 }}>
                    <Text style={{ fontSize: 12, color: U().textSecondary, width: 48 }}>行距</Text>
                    <Input
                      testID="setting-line-height"
                      value={lineHeightDraft()}
                      onChange={(e) => lineHeightDraft.set(e.value)}
                      style={{
                        width: 68,
                        backgroundColor: U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: U().border,
                        borderRadius: 5,
                        color: U().text,
                        fontSize: 13,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                      }}
                    />
                  </View>
                </View>
                <Text style={{ fontSize: 11, color: U().textMuted, marginBottom: 10 }}>
                  字号范围 8–48 px（默认 14），行距范围 1.0–2.2（默认 1.25）；超出范围会自动收敛到边界值。
                </Text>

                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
                  <Text style={{ fontSize: 12, color: U().textSecondary, width: 62 }}>字体</Text>
                  <View style={{ width: 360, maxWidth: "80%", marginRight: 8 }}>
                    <Input
                      testID="setting-font-family"
                      value={fontFamilyDraft()}
                      onChange={(e) => fontFamilyDraft.set(e.value)}
                      placeholder="Cascadia Mono, Consolas, Microsoft YaHei"
                      style={{
                        backgroundColor: U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: U().border,
                        borderRadius: 5,
                        color: U().text,
                        fontSize: 12,
                        paddingHorizontal: 8,
                        paddingVertical: 7,
                      }}
                    />
                  </View>
                  <SmallButton label="应用排版" testId="apply-display-btn" primary={true} onPress={applyDisplay} />
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
                  {["Cascadia Mono", "Consolas", "JetBrains Mono", "Microsoft YaHei"].map((f) => (
                    <SmallButton
                      label={f}
                      testId={`font-preset-${f.split(" ")[0].toLowerCase()}`}
                      onPress={() => {
                        const stack = [f];
                        if (!/microsoft yahei/i.test(f)) stack.push("Microsoft YaHei");
                        stack.push("monospace");
                        const next = stack.join(", ");
                        fontFamilyDraft.set(next);
                        fontSizeDraft.set(fontSizeDraft() || "14");
                        applyDisplay();
                      }}
                    />
                  ))}
                </View>
              </SectionCard>

              <SectionCard title="光标">
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
                  {([
                    ["block", "方块"],
                    ["bar", "竖线"],
                    ["underline", "下划线"],
                  ] as const).map(([id, label]) => (
                    <View
                      testID={`cursor-${id}`}
                      onPress={() => savePatch({ cursorStyle: id })}
                      style={{
                        backgroundColor: config().cursorStyle === id ? U().accentSoft : U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: config().cursorStyle === id ? U().accent : U().border,
                        borderRadius: 6,
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        marginRight: 8,
                        cursor: "pointer",
                      }}
                    >
                      <Text style={{ fontSize: 12, color: config().cursorStyle === id ? U().accent : U().text }}>
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>
                <ToggleRow
                  label="光标闪烁"
                  desc="控制终端光标的闪烁动画"
                  value={config().cursorBlink}
                  testId="toggle-cursor-blink"
                  onToggle={() => savePatch({ cursorBlink: !config().cursorBlink })}
                />
              </SectionCard>
            </>
          ) : null}

          {settingsTab() === "profiles" ? (
            <>
              <SectionCard
                title="Shell 配置文件 (Profiles)"
                subtitle="默认探测 PowerShell 7 (pwsh)、Windows PowerShell、cmd.exe 及 WSL 发行版。encoding 支持 utf8 / gbk / auto。"
              >
                {config().profiles.map((p) => {
                  const isDefault = config().defaultProfileId === p.id;
                  return (
                    <View
                      testID={`profile-row-${p.id}`}
                      style={{
                        backgroundColor: U().surfaceAlt,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: isDefault ? U().accent : U().border,
                        padding: 12,
                        marginBottom: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                        <View style={{ flexDirection: "row", alignItems: "center" }}>
                          <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>{p.name}</Text>
                          {isDefault ? (
                            <Text style={{ fontSize: 11, color: U().accent, marginLeft: 8 }}>默认</Text>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: "row", marginTop: 4 }}>
                          <SmallButton
                            label="设为默认"
                            testId={`profile-default-${p.id}`}
                            primary={!isDefault}
                            onPress={() => {
                              if (savePatch({ defaultProfileId: p.id })) {
                                showToast(`默认 Shell 已切换为 ${p.name}`);
                              }
                            }}
                          />
                          <SmallButton
                            label={`编码: ${p.encoding || "utf8"}`}
                            testId={`profile-encoding-${p.id}`}
                            onPress={() => {
                              const next = p.encoding === "utf8" ? "gbk" : p.encoding === "gbk" ? "auto" : "utf8";
                              const updated = config().profiles.map((x) =>
                                x.id === p.id ? { ...x, encoding: next } : x
                              );
                              savePatch({ profiles: updated });
                            }}
                          />
                          <SmallButton
                            label="删除"
                            testId={`profile-del-${p.id}`}
                            danger={true}
                            onPress={() => {
                              if (config().profiles.length <= 1) {
                                showToast("至少保留一个 Shell 配置");
                                return;
                              }
                              const updated = config().profiles.filter((x) => x.id !== p.id);
                              const patch: Partial<AppConfig> = { profiles: updated };
                              if (config().defaultProfileId === p.id) patch.defaultProfileId = updated[0].id;
                              savePatch(patch);
                            }}
                          />
                        </View>
                      </View>
                      <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 8, fontFamily: "Consolas, monospace" }}>
                        {`${p.command} ${(p.args || []).join(" ")}`}
                      </Text>
                      {p.cwd ? (
                        <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3 }}>{`启动目录: ${p.cwd}`}</Text>
                      ) : null}
                    </View>
                  );
                })}

                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: U().text, marginBottom: 8 }}>添加自定义配置</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                    {[
                      { ph: "名称（如 Git Bash）", s: newProfName, id: "profile-new-name" },
                      { ph: "命令路径（如 C:\\Program Files\\Git\\bin\\bash.exe）", s: newProfCommand, id: "profile-new-command" },
                      { ph: "启动参数（空格分隔，支持引号，可留空）", s: newProfArgs, id: "profile-new-args" },
                      { ph: "启动目录（可留空）", s: newProfCwd, id: "profile-new-cwd" },
                      { ph: "编码（utf8 / gbk / auto）", s: newProfEncoding, id: "profile-new-encoding" },
                    ].map((f) => (
                      <View style={{ width: 280, maxWidth: "100%", marginRight: 8, marginBottom: 8 }}>
                        <Input
                          testID={f.id}
                          placeholder={f.ph}
                          value={f.s()}
                          onChange={(e) => f.s.set(e.value)}
                          style={{
                            backgroundColor: U().surfaceAlt,
                            borderWidth: 1,
                            borderColor: U().border,
                            borderRadius: 5,
                            color: U().text,
                            fontSize: 12,
                            paddingHorizontal: 8,
                            paddingVertical: 7,
                          }}
                        />
                      </View>
                    ))}
                  </View>
                  <SmallButton
                    label="添加配置"
                    testId="profile-add-btn"
                    primary={true}
                    onPress={() => {
                      if (!newProfName().trim() || !newProfCommand().trim()) {
                        showToast("请填写配置名称和命令路径");
                        return;
                      }
                      const enc = normalizeEncodingInput(newProfEncoding());
                      if (!enc) {
                        showToast("编码仅支持 utf8、gbk 或 auto（也接受 utf-8 / gb2312 等别名）");
                        return;
                      }
                      const slug = newProfName().trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
                      const id = "custom-" + (slug || "shell") + "-" + Date.now().toString(36).slice(-4);
                      const p: Profile = {
                        id,
                        name: newProfName().trim(),
                        command: newProfCommand().trim(),
                        args: splitArgs(newProfArgs()),
                        cwd: newProfCwd().trim(),
                        env: {},
                        encoding: enc,
                        icon: "shell",
                      };
                      if (!savePatch({ profiles: [...config().profiles, p] })) return;
                      newProfName.set("");
                      newProfCommand.set("");
                      newProfArgs.set("");
                      newProfCwd.set("");
                      newProfEncoding.set("utf8");
                      showToast(`已添加 Shell 配置：${p.name}`);
                    }}
                  />
                </View>
              </SectionCard>
            </>
          ) : null}

          {settingsTab() === "behavior" ? (
            <SectionCard title="终端与剪贴板行为">
              <ToggleRow
                label="多行粘贴安全确认"
                desc="粘贴包含换行的文本时先显示确认条，防止误执行多行命令"
                value={config().pasteConfirmMultiline}
                testId="toggle-paste-confirm"
                onToggle={() => savePatch({ pasteConfirmMultiline: !config().pasteConfirmMultiline })}
              />
              <ToggleRow
                label="Bracketed Paste"
                desc="支持 TUI / readline 时包裹粘贴内容，避免逐行自动执行"
                value={config().bracketedPaste}
                testId="toggle-bracketed-paste"
                onToggle={() => savePatch({ bracketedPaste: !config().bracketedPaste })}
              />
              <ToggleRow
                label="智能 Ctrl+C"
                desc="有选区时复制到剪贴板；无选区时发送 ^C 中断信号"
                value={config().smartCtrlC}
                testId="toggle-smart-cc"
                onToggle={() => savePatch({ smartCtrlC: !config().smartCtrlC })}
              />
              <ToggleRow
                label="智能 Ctrl+V"
                desc="允许 Ctrl+V 粘贴剪贴板内容（Shift+Insert 始终可粘贴）"
                value={config().smartCtrlV}
                testId="toggle-smart-cv"
                onToggle={() => savePatch({ smartCtrlV: !config().smartCtrlV })}
              />
              <ToggleRow
                label="关闭活跃进程前确认"
                desc="当终端内仍有前台子进程时，关闭标签或面板前弹出二次确认"
                value={config().confirmCloseActive}
                testId="toggle-confirm-close"
                onToggle={() => savePatch({ confirmCloseActive: !config().confirmCloseActive })}
              />
              <ToggleRow
                label="会话与工作区恢复"
                desc="退出时保存打开的标签、分屏布局与工作目录，下次启动恢复"
                value={config().restoreSession}
                testId="toggle-restore"
                onToggle={() => savePatch({ restoreSession: !config().restoreSession })}
              />
              <View style={{ marginTop: 16, flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                <View style={{ marginRight: 16, marginBottom: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>回滚缓冲区行数</Text>
                </View>
                <View style={{ width: 120, marginRight: 8 }}>
                  <Input
                    testID="setting-scrollback"
                    value={scrollbackDraft()}
                    onChange={(e) => scrollbackDraft.set(e.value)}
                    style={{
                      backgroundColor: U().surfaceAlt,
                      borderWidth: 1,
                      borderColor: U().border,
                      borderRadius: 5,
                      color: U().text,
                      fontSize: 13,
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                    }}
                  />
                </View>
                <SmallButton
                  label="保存行数"
                  testId="apply-scrollback-btn"
                  primary={true}
                  onPress={() => {
                    const n = clamp(Math.round(Number(scrollbackDraft()) || 10000), 100, 200000);
                    scrollbackDraft.set(String(n));
                    if (savePatch({ scrollbackLines: n })) {
                      showToast(`回滚缓冲区已设置为 ${n} 行（当前及新建会话生效）`);
                    }
                  }}
                />
              </View>
              <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 2 }}>
                范围 100–200000 行（默认 10000），保存后立即应用到当前所有会话与之后新建的会话。
              </Text>
            </SectionCard>
          ) : null}

          {settingsTab() === "keybindings" ? (
            <SectionCard
              title="键盘快捷键"
              subtitle="查看内置动作快捷键；可在下方编辑 JSON 覆盖映射（键名形如 ctrl+shift+p，值留空字符串可停用该快捷键；保存前会校验未知动作与冲突）"
            >
              {Object.keys(KEYBINDING_LABELS).map((action) => (
                <View
                  testID={`kb-row-${action}`}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingVertical: 7,
                    borderBottomWidth: 1,
                    borderBottomColor: U().border,
                  }}
                >
                  <Text style={{ fontSize: 12, color: U().text, flex: 1, paddingRight: 10 }}>
                    {KEYBINDING_LABELS[action]}
                  </Text>
                  <View
                    style={{
                      backgroundColor: U().surfaceAlt,
                      borderWidth: 1,
                      borderColor: U().border,
                      borderRadius: 4,
                      paddingHorizontal: 9,
                      paddingVertical: 3,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: U().accent, fontFamily: "Consolas, monospace" }}>
                      {shortcutDisplay(config().keybindings?.[action]) || "未绑定"}
                    </Text>
                  </View>
                </View>
              ))}
              <Text style={{ fontSize: 12, fontWeight: "600", color: U().text, marginTop: 16, marginBottom: 8 }}>
                自定义快捷键 JSON
              </Text>
              <Input
                testID="shortcuts-json-input"
                multiline={true}
                value={shortcutsDraft()}
                onChange={(e) => shortcutsDraft.set(e.value)}
                style={{
                  width: "100%",
                  height: 180,
                  backgroundColor: U().surfaceAlt,
                  borderWidth: 1,
                  borderColor: U().border,
                  borderRadius: 6,
                  color: U().text,
                  fontSize: 12,
                  fontFamily: "Consolas, monospace",
                  padding: 10,
                }}
              />
              {shortcutsError() ? (
                <Text testID="shortcuts-error" style={{ fontSize: 12, color: U().danger, marginTop: 6 }}>{shortcutsError()}</Text>
              ) : null}
              <View style={{ flexDirection: "row", marginTop: 10, flexWrap: "wrap" }}>
                <SmallButton
                  label="保存快捷键"
                  testId="shortcuts-save-btn"
                  primary={true}
                  onPress={() => {
                    let parsed: Record<string, string>;
                    try {
                      parsed = JSON.parse(shortcutsDraft()) as Record<string, string>;
                    } catch (err) {
                      shortcutsError.set(`JSON 格式错误：${err instanceof Error ? err.message : String(err)}`);
                      return;
                    }
                    const err = validateKeybindings(parsed);
                    if (err) {
                      shortcutsError.set(err);
                      return;
                    }
                    const ok = saveShortcutsDraft(JSON.stringify(parsed));
                    if (ok) {
                      shortcutsError.set("");
                      shortcutsDraft.set(JSON.stringify(config().keybindings || {}, null, 2));
                    } else {
                      shortcutsError.set("保存失败，请查看顶部提示后重试");
                    }
                  }}
                />
                <SmallButton
                  label="恢复默认快捷键"
                  testId="shortcuts-reset-btn"
                  onPress={() => {
                    shortcutsDraft.set(JSON.stringify(DEFAULT_KEYBINDINGS, null, 2));
                    if (saveShortcutsDraft(JSON.stringify(DEFAULT_KEYBINDINGS))) {
                      shortcutsError.set("");
                      showToast("快捷键已恢复默认");
                    }
                  }}
                />
              </View>
            </SectionCard>
          ) : null}

          {settingsTab() === "system" ? (
            <>
              <SectionCard title="自动更新与分发形态">
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                  <View style={{ backgroundColor: U().surfaceAlt, borderRadius: 6, padding: 10, marginRight: 8, marginBottom: 6 }}>
                    <Text style={{ fontSize: 11, color: U().textSecondary }}>分发模式</Text>
                    <Text testID="dist-mode-text" style={{ fontSize: 13, fontWeight: "600", color: U().text, marginTop: 3 }}>
                      {Term.isMsix() ? "MSIX 包安装" : Term.isPortable() ? "绿色便携版 (portable.flag)" : "标准安装版 (Inno)"}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: U().surfaceAlt, borderRadius: 6, padding: 10, marginRight: 8, marginBottom: 6 }}>
                    <Text style={{ fontSize: 11, color: U().textSecondary }}>当前版本</Text>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: U().text, marginTop: 3 }}>{`v${appVersion}`}</Text>
                  </View>
                </View>
                <ToggleRow
                  label="启动后自动检查更新"
                  desc="仅从官方 GitHub Releases 与官网镜像读取签名更新清单（latest.json）"
                  value={config().autoCheckUpdates}
                  testId="toggle-auto-update"
                  onToggle={() => savePatch({ autoCheckUpdates: !config().autoCheckUpdates })}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
                  <SmallButton
                    label="立即检查更新"
                    testId="setting-check-updates"
                    primary={true}
                    onPress={() => {
                      showToast("正在检查更新…");
                      checkUpdatesManual();
                    }}
                  />
                  <SmallButton
                    label="重置为默认设置"
                    testId="reset-config-btn"
                    onPress={() => {
                      resetConfigDefaults();
                      syncDraftsFromConfig();
                    }}
                  />
                </View>
              </SectionCard>

              <SectionCard title="Windows 集成" subtitle="绿色便携模式绝不修改注册表；安装版默认可配置资源管理器右键菜单">
                <ToggleRow
                  label="资源管理器右键“在此处打开 Nori”"
                  desc={Term.isPortable() ? "便携模式下固定关闭（不写入 HKCU）" : "写入 HKCU\\Software\\Classes\\Directory\\shell\\Nori（无需管理员）"}
                  value={explorerMenu()}
                  testId="toggle-explorer-menu"
                  disabled={Term.isPortable()}
                  onToggle={() => toggleExplorerMenu()}
                />
              </SectionCard>

              <SectionCard title="数据目录与配置文件">
                <Text testID="config-path-text" style={{ fontSize: 12, color: U().textSecondary }}>
                  {`配置与数据目录: ${Term.dataDir()}`}
                </Text>
                <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 6 }}>
                  {`日志目录: ${Term.logsDir()}`}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
                  <SmallButton
                    label="编辑 config.json（外部编辑器）"
                    testId="open-config-file-btn"
                    onPress={() => {
                      try {
                        Term.openConfigFile();
                      } catch (e) {
                        showToast(`无法打开配置文件：${String(e)}`);
                      }
                    }}
                  />
                  <SmallButton
                    label="从磁盘重新加载配置"
                    testId="reload-config-btn"
                    onPress={() => {
                      reloadConfigDisk();
                      syncDraftsFromConfig();
                    }}
                  />
                  <SmallButton
                    label="复制诊断信息"
                    testId="settings-copy-diag-btn"
                    onPress={() => {
                      Clipboard.writeText(Term.diagnosticsJson());
                      showToast("诊断信息已复制到剪贴板");
                    }}
                  />
                </View>
              </SectionCard>

              <SectionCard title="窗口不透明度">
                <Text style={{ fontSize: 12, color: U().textSecondary }}>
                  当前 NSH 0.12.0 原生 Win32 宿主不提供逐像素分层窗口透明度接口，Nori 固定使用实色表面（不透明度 100%）以保证文字清晰度。
                </Text>
              </SectionCard>
            </>
          ) : null}
        </View>
      </Scroll>
      </View>
    </View>
  );
}

void computed;

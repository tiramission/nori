import { signal, Text, View, Scroll, Clipboard } from "nsh";
import type { JSX } from "nsh";
import { Button, Input } from "nsh/base";
import { Term } from "nori-native";
import type { AppConfig, Profile, SshHost } from "./types";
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
  backdropSupported,
  materialActive,
  materialOverlayOpacity,
  windowBackdropChoice,
  newWindow,
  moveTabToNewWindow,
  saveCurrentAsTemplate,
  launchWorkspaceTemplate,
  deleteWorkspaceTemplate,
  updateWorkspaceTemplate,
  quakeStatus,
  quakeStatusDetail,
  quakeVisible,
  toggleQuakeFromSettings,
  themeState,
  themeDiagnostics,
  refreshThemeRegistry,
  openThemesDirectory,
  exportThemeTemplate,
  isBuiltinTheme,
  sshHosts,
  sshStateSnapshot,
  openSshQuickConnect,
  saveSshHost,
  deleteSshHost,
  openSshDirectory,
  copySshPublicKey,
  connectSshHost,
  newTab,
} from "./store";
import { Btn, IconBtn, contrastText, monoFont, ToggleSwitch, withAlpha } from "./ui";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { FontPicker, buildFontStack, primaryFontFamily } from "./FontPicker";

const U = () => uiSig();

type TabId = "appearance" | "profiles" | "ssh" | "behavior" | "keybindings" | "workspaces" | "system";

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: "appearance", label: "外观与字体", icon: "palette" },
  { id: "profiles", label: "Shell 配置", icon: "terminal" },
  { id: "ssh", label: "SSH 主机", icon: "server" },
  { id: "behavior", label: "终端行为", icon: "sliders-horizontal" },
  { id: "keybindings", label: "快捷键", icon: "keyboard" },
  { id: "workspaces", label: "窗口与工作区", icon: "columns-2" },
  { id: "system", label: "系统与更新", icon: "settings-2" },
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
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: U().border,
      }}
    >
      <View style={{ flex: 1, paddingRight: 18, minWidth: 0 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>{props.label}</Text>
        <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 3, lineHeight: 18 }}>{props.desc}</Text>
      </View>
      <ToggleSwitch
        testId={props.testId}
        value={props.value}
        disabled={props.disabled}
        label={props.label}
        onChange={() => props.onToggle()}
      />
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
        borderRadius: 12,
        padding: 20,
        marginBottom: 18,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: "700", color: U().text }}>{props.title}</Text>
      {props.subtitle ? (
        <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 4, marginBottom: 10, lineHeight: 19 }}>
          {props.subtitle}
        </Text>
      ) : (
        <View style={{ height: 10 }} />
      )}
      {props.children}
    </View>
  );
}

interface ShellIntegrationProfileInfo {
  id: string;
  name: string;
  eligible: boolean;
  extraArgs: string[];
  extraArgsText: string;
  reason?: string;
}

interface ShellIntegrationInfo {
  enabled: boolean;
  scriptPath: string;
  command: string;
  profiles: ShellIntegrationProfileInfo[];
  profileFilesTouched: boolean;
}

function shellIntegrationInfo(): ShellIntegrationInfo | null {
  try {
    return JSON.parse(Term.shellIntegrationInfoJson()) as ShellIntegrationInfo;
  } catch {
    return null;
  }
}

function ShellIntegrationSection() {
  const info = () => shellIntegrationInfo();
  const enabled = () => config().shellIntegration === true;
  const psProfiles = () => info()?.profiles || [];
  return (
    <SectionCard
      title="Shell 提示符集成（PowerShell）"
      subtitle="显式开启后，仅对 Nori 新发起的本地 PowerShell 会话追加启动参数并加载 Nori 自有集成脚本，用于提示符跳转与退出码标记。不会读取或修改你的 PowerShell 启动脚本，也不会写入注册表。"
    >
      <ToggleRow
        label="启用 PowerShell 提示符集成（OSC 133）"
        desc="默认关闭。开启后只影响 Nori 发起的 PowerShell 7 / Windows PowerShell 会话，新开标签或重启 Shell 时生效；关闭后恢复标准启动参数。"
        value={enabled()}
        testId="toggle-shell-integration"
        onToggle={() => {
          const next = !enabled();
          if (savePatch({ shellIntegration: next })) {
            showToast(
              next ? "已启用 PowerShell 提示符集成（对新会话生效）" : "已关闭 PowerShell 提示符集成（新会话恢复标准启动）",
              "success",
            );
          }
        }}
      />
      <View
        testID="shell-integration-info"
        style={{
          marginTop: 12,
          backgroundColor: U().surfaceAlt,
          borderWidth: 1,
          borderColor: U().border,
          borderRadius: 10,
          padding: 14,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>当前状态</Text>
          <View
            testID="shell-integration-status"
            style={{
              marginLeft: 8,
              height: 20,
              paddingHorizontal: 8,
              borderRadius: 5,
              backgroundColor: enabled() ? withAlpha(U().success, 0.16) : U().hover,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: "600", color: enabled() ? U().success : U().textSecondary }}>
              {enabled() ? "已启用 · 仅新会话生效" : "已关闭 · 默认"}
            </Text>
          </View>
        </View>
        {enabled() ? (
          <>
            {psProfiles().length === 0 ? (
              <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 19 }}>
                当前 Shell 配置中没有 PowerShell 7 / Windows PowerShell 配置，不会注入任何启动参数。
              </Text>
            ) : (
              psProfiles().map((p) => (
                <View testID={`shell-integration-profile-${p.id}`} style={{ marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>{p.name}</Text>
                  {p.eligible ? (
                    <Text
                      style={{ fontSize: 11, color: U().textSecondary, fontFamily: monoFont, marginTop: 3, lineHeight: 17 }}
                    >
                      {`追加参数：${p.extraArgsText}`}
                    </Text>
                  ) : (
                    <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3, lineHeight: 17 }}>
                      {p.reason || "已有自定义启动命令，已跳过注入"}
                    </Text>
                  )}
                </View>
              ))
            )}
          </>
        ) : (
          <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 19 }}>
            未启用：不会向任何 Shell 追加启动参数，也不会创建或加载集成脚本。已有会话中如检测到 OSC 133 标记仍会正常识别。
          </Text>
        )}
        <View style={{ height: 1, backgroundColor: U().border, marginVertical: 10 }} />
        <Text style={{ fontSize: 11, color: U().textMuted }}>Nori 自有集成脚本位置</Text>
        <Text
          testID="shell-integration-script-path"
          style={{ fontSize: 11, color: U().textSecondary, fontFamily: monoFont, marginTop: 3, lineHeight: 17 }}
        >
          {info()?.scriptPath || ""}
        </Text>
        <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 10, lineHeight: 17 }}>
          不会修改：$PROFILE、Microsoft.PowerShell_profile.ps1 或注册表 AutoRun。集成脚本只位于 Nori 数据目录中；关闭开关后新会话不再加载它。
        </Text>
      </View>
    </SectionCard>
  );
}

function SmallButton(props: {
  label: string;
  icon?: IconName;
  testId?: string;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  tooltip?: string;
  style?: Record<string, any>;
  onPress: () => void;
}) {
  return (
    <Btn
      label={props.label}
      icon={props.icon}
      testId={props.testId}
      variant={props.primary ? "primary" : props.danger ? "dangerGhost" : "secondary"}
      small
      disabled={props.disabled}
      tooltip={props.tooltip}
      onPress={props.onPress}
      style={{ marginRight: 8, marginBottom: 4, ...(props.style || {}) }}
    />
  );
}

function ChoiceChip(props: { label: string; testId: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Button
      testID={props.testId}
      role="radio"
      selected={props.selected}
      disabled={props.disabled}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: props.disabled ? undefined : (props.selected ? U().accentSoft : U().hover) }}
      activeStyle={{ opacity: props.disabled ? 1 : 0.84 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
      style={{
        height: 32,
        paddingHorizontal: 14,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: props.selected ? U().accent : U().border,
        backgroundColor: props.selected ? U().accentSoft : U().surfaceAlt,
        opacity: props.disabled ? 0.45 : 1,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 8,
        marginBottom: 4,
        cursor: props.disabled ? "default" : "pointer",
        flexShrink: 0,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: props.selected ? "600" : "400", color: props.selected ? U().accent : U().text }}>
        {props.label}
      </Text>
    </Button>
  );
}

function defaultSshDraft(): SshHost {
  return {
    id: "",
    name: "",
    host: "",
    user: "",
    port: 22,
    identityFile: "",
    sshConfigAlias: "",
    group: "",
    note: "",
  };
}

function sshInputStyle() {
  return {
    backgroundColor: U().surfaceAlt,
    borderWidth: 1,
    borderColor: U().border,
    borderRadius: 6,
    color: U().text,
    fontSize: 12,
    paddingHorizontal: 9,
    paddingVertical: 6,
  };
}

function SshField(props: { label: string; hint?: string; children?: JSX.Element; width?: number }) {
  return (
    <View style={{ width: props.width ?? 220, marginRight: 12, marginBottom: 10 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: U().textSecondary, marginBottom: 4 }}>{props.label}</Text>
      {props.children}
      {props.hint ? <Text style={{ fontSize: 10, color: U().textMuted, marginTop: 3 }}>{props.hint}</Text> : null}
    </View>
  );
}

function SshSettingsPanel() {
  const draft = signal<SshHost>(defaultSshDraft());
  const editing = signal(false);
  const search = signal("");
  const message = signal("");
  const info = () => sshStateSnapshot();

  const setField = <K extends keyof SshHost>(key: K, value: SshHost[K]) => {
    draft.update((d) => ({ ...d, [key]: value }));
  };
  const resetDraft = () => {
    draft.set(defaultSshDraft());
    editing.set(false);
    message.set("");
  };
  const beginEdit = (h: SshHost) => {
    draft.set({ ...h });
    editing.set(true);
    message.set("");
  };

  const submit = () => {
    const d = draft();
    if (!d.host.trim() && !d.sshConfigAlias.trim()) {
      message.set("请填写主机地址，或填写 ~/.ssh/config 中的 Host 别名");
      return;
    }
    const hostPort = Number(d.port);
    const raw: SshHost = {
      ...d,
      id: d.id.trim() || `new-${Date.now().toString(36)}`,
      port: Number.isFinite(hostPort) ? Math.round(hostPort) : 22,
    };
    const saved = saveSshHost(raw);
    if (!saved) {
      message.set("保存失败，请检查主机名/用户名是否包含空白或非法字符");
      return;
    }
    const wasEditing = editing();
    message.set("");
    resetDraft();
    showToast(wasEditing ? "已更新 SSH 主机" : "已添加 SSH 主机", "success");
  };

  const importConfig = () => {
    try {
      const raw = Term.sshConfigHostsJson();
      const list = JSON.parse(raw) as SshHost[];
      if (!Array.isArray(list)) throw new Error("无效的导入结果");
      const existingAliases = new Set(sshHosts().map((h) => (h.sshConfigAlias || "").toLowerCase()).filter(Boolean));
      const fresh = list.filter((h) => h.sshConfigAlias && !existingAliases.has(h.sshConfigAlias.toLowerCase()));
      if (fresh.length === 0) {
        showToast(list.length === 0 ? "~/.ssh/config 中没有可导入的 Host（会跳过通配符与 Match 块）" : "所有 Host 都已导入，无需重复添加", "info");
        return;
      }
      if (savePatch({ sshHosts: [...sshHosts(), ...fresh] })) {
        showToast(`已从 ~/.ssh/config 导入 ${fresh.length} 个主机（跳过 ${list.length - fresh.length} 个已存在）`, "success");
      }
    } catch (err) {
      showToast("导入 ~/.ssh/config 失败: " + String(err), "warning");
    }
  };

  const filteredHosts = () => {
    const q = search().trim().toLowerCase();
    const all = sshHosts();
    if (!q) return all;
    return all.filter((h) =>
      [h.name, h.host, h.user, h.sshConfigAlias, h.group, h.note].join(" ").toLowerCase().includes(q)
    );
  };

  const hostLabel = (h: SshHost) => h.name || h.sshConfigAlias || (h.user ? `${h.user}@${h.host}` : h.host) || h.id;
  const hostTarget = (h: SshHost) => {
    if (h.sshConfigAlias) return `${h.sshConfigAlias} · ~/.ssh/config`;
    const u = h.user ? `${h.user}@` : "";
    const p = h.port && h.port !== 22 ? `:${h.port}` : "";
    return `${u}${h.host}${p}`;
  };

  return (
    <>
      <SectionCard
        title="SSH 主机管理"
        subtitle="Phase 1：通过 Windows 自带 OpenSSH 客户端（ssh.exe）建立会话，认证、主机指纹校验、2FA、ProxyJump 与 ~/.ssh/config 均由 OpenSSH 原生处理。Nori 只保存主机记录与启动参数，不保存密码、口令或私钥。"
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
          <SmallButton label="SSH 快速连接" icon="server" testId="ssh-quick-open" primary onPress={() => openSshQuickConnect()} />
          <SmallButton label="从 ~/.ssh/config 导入" icon="download" testId="ssh-import-config" onPress={importConfig} />
          <SmallButton label="打开 .ssh 目录" icon="folder-open" testId="ssh-open-dir" onPress={() => openSshDirectory()} />
          <SmallButton label="复制公钥" icon="copy" testId="ssh-copy-public-key" onPress={() => copySshPublicKey()} />
          <SmallButton label="新增主机" icon="plus" testId="ssh-add-host" onPress={() => resetDraft()} />
        </View>
        <View
          testID="ssh-status-card"
          style={{
            padding: 10,
            borderRadius: 8,
            backgroundColor: withAlpha(info().available ? U().success : U().warning, 0.08),
            borderWidth: 1,
            borderColor: withAlpha(info().available ? U().success : U().warning, 0.3),
            marginBottom: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Icon
              name={info().available ? "circle-check" : "triangle-alert"}
              size={14}
              color={info().available ? U().success : U().warning}
              style={{ marginRight: 6 }}
            />
            <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>
              {info().available ? "已检测到系统 OpenSSH 客户端" : "未检测到 ssh.exe"}
            </Text>
          </View>
          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 4, lineHeight: 17, fontFamily: monoFont, numberOfLines: 2 }}>
            {info().available
              ? info().sshExe
              : "请在「设置 → 系统 → 可选功能」中启用「OpenSSH 客户端」，或把 ssh.exe 所在目录加入 PATH 后重试。"}
          </Text>
          <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3, lineHeight: 17, numberOfLines: 1 }}>
            SSH 目录：{info().sshDir || "~/.ssh"} · 配置文件{info().configExists ? "已就绪" : "不存在"} · 公钥 {info().publicKeys.length} 个
            {info().publicKeys.length > 0 ? `（${info().publicKeys.slice(0, 3).join("、")}${info().publicKeys.length > 3 ? "…" : ""}）` : ""}
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
          <Input
            testID="ssh-host-search"
            value={search()}
            onChange={(e) => search.set(e.value)}
            placeholder="搜索主机名称、地址、用户、分组或备注"
            style={{ ...sshInputStyle(), width: 360, maxWidth: "100%" }}
          />
          <Text style={{ fontSize: 11, color: U().textMuted, marginLeft: 10 }}>
            {filteredHosts().length} / {sshHosts().length} 台主机
          </Text>
        </View>

        {filteredHosts().length === 0 ? (
          <View style={{ padding: 16, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: U().border, marginBottom: 12 }}>
            <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 18 }}>
              {sshHosts().length === 0
                ? "还没有 SSH 主机。点击「新增主机」手动添加，或用「从 ~/.ssh/config 导入」一次性导入现有 Host 别名，也可以直接快速连接。"
                : "没有匹配当前搜索条件的主机。"}
            </Text>
          </View>
        ) : (
          <View style={{ marginBottom: 8 }}>
            {filteredHosts().map((h) => (
              <View
                testID={`ssh-host-row-${h.id}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 9,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: U().border,
                  backgroundColor: U().surfaceAlt,
                  marginBottom: 6,
                }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: withAlpha(U().accent, 0.14),
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 10,
                    flexShrink: 0,
                  }}
                >
                  <Icon name="server" size={14} color={U().accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: U().text, numberOfLines: 1 }}>{hostLabel(h)}</Text>
                    {h.group ? (
                      <Text style={{ fontSize: 10, color: U().textMuted, marginLeft: 8 }}>{h.group}</Text>
                    ) : null}
                    {h.sshConfigAlias ? (
                      <Text style={{ fontSize: 10, color: U().accent, marginLeft: 8 }}>~/.ssh/config</Text>
                    ) : null}
                  </View>
                  <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 2, numberOfLines: 1, fontFamily: monoFont }}>
                    {hostTarget(h)}{h.identityFile ? ` · 密钥 ${h.identityFile}` : ""}
                  </Text>
                  {h.note ? (
                    <Text style={{ fontSize: 10, color: U().textMuted, marginTop: 2, numberOfLines: 1 }}>{h.note}</Text>
                  ) : null}
                </View>
                <SmallButton label="连接" icon="server" testId={`ssh-connect-${h.id}`} primary onPress={() => connectSshHost(h)} style={{ marginRight: 4, marginBottom: 0 }} />
                <SmallButton label="编辑" icon="pencil" testId={`ssh-edit-${h.id}`} onPress={() => beginEdit(h)} style={{ marginRight: 4, marginBottom: 0 }} />
                <SmallButton
                  label="删除"
                  icon="trash-2"
                  danger
                  testId={`ssh-delete-${h.id}`}
                  onPress={() => {
                    if (deleteSshHost(h.id)) {
                      if (draft().id === h.id) resetDraft();
                      showToast(`已删除 SSH 主机 ${hostLabel(h)}`, "success");
                    }
                  }}
                  style={{ marginRight: 0, marginBottom: 0 }}
                />
              </View>
            ))}
          </View>
        )}
      </SectionCard>

      <SectionCard
        title={editing() ? "编辑 SSH 主机" : "新增 SSH 主机"}
        subtitle="直连模式使用 ssh.exe [-p 端口] [-i 私钥] [user@]host；若填写 SSH 配置别名，则以 ssh <别名> 启动并完全沿用 ~/.ssh/config 中的 HostName / User / Port / ProxyJump 等设置。"
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          <SshField label="显示名称" width={220}>
            <Input
              testID="ssh-form-name"
              value={draft().name}
              onChange={(e) => setField("name", e.value)}
              placeholder="例如：生产跳板机（留空自动生成）"
              style={{ ...sshInputStyle(), width: 220 }}
            />
          </SshField>
          <SshField label="SSH 配置别名（可选）" hint="填写后忽略右侧直连地址，直接 ssh <别名>" width={220}>
            <Input
              testID="ssh-form-alias"
              value={draft().sshConfigAlias}
              onChange={(e) => setField("sshConfigAlias", e.value)}
              placeholder="~/.ssh/config 中的 Host，如 prod-bastion"
              style={{ ...sshInputStyle(), width: 220 }}
            />
          </SshField>
          <SshField label="主机地址 / IP" width={240}>
            <Input
              testID="ssh-form-host"
              value={draft().host}
              onChange={(e) => setField("host", e.value)}
              placeholder="example.com 或 10.0.0.12（直连必填）"
              style={{ ...sshInputStyle(), width: 240 }}
            />
          </SshField>
          <SshField label="用户名" width={180}>
            <Input
              testID="ssh-form-user"
              value={draft().user}
              onChange={(e) => setField("user", e.value)}
              placeholder="alice"
              style={{ ...sshInputStyle(), width: 180 }}
            />
          </SshField>
          <SshField label="端口" width={110}>
            <Input
              testID="ssh-form-port"
              value={String(draft().port ?? 22)}
              onChange={(e) => setField("port", Number(e.value.replace(/[^0-9]/g, "")) || 22)}
              placeholder="22"
              style={{ ...sshInputStyle(), width: 110 }}
            />
          </SshField>
          <SshField label="私钥文件（可选）" hint="支持 ~/ 展开；留空由 ssh.exe 使用默认密钥与 ssh-agent" width={340}>
            <Input
              testID="ssh-form-identity"
              value={draft().identityFile}
              onChange={(e) => setField("identityFile", e.value)}
              placeholder="~/.ssh/id_ed25519"
              style={{ ...sshInputStyle(), width: 340 }}
            />
          </SshField>
          <SshField label="分组（可选）" width={180}>
            <Input
              testID="ssh-form-group"
              value={draft().group}
              onChange={(e) => setField("group", e.value)}
              placeholder="例如：生产 / 测试"
              style={{ ...sshInputStyle(), width: 180 }}
            />
          </SshField>
          <SshField label="备注（可选）" width={340}>
            <Input
              testID="ssh-form-note"
              value={draft().note}
              onChange={(e) => setField("note", e.value)}
              placeholder="用途说明，会显示在侧栏悬浮提示中"
              style={{ ...sshInputStyle(), width: 340 }}
            />
          </SshField>
        </View>
        {message() ? (
          <Text testID="ssh-form-error" style={{ fontSize: 11, color: U().danger, marginBottom: 8 }}>{message()}</Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
          <SmallButton
            label={editing() ? "保存修改" : "添加主机"}
            icon="check"
            testId="ssh-form-save"
            primary
            onPress={submit}
          />
          {editing() ? (
            <SmallButton label="取消编辑" icon="x" testId="ssh-form-cancel" onPress={resetDraft} />
          ) : null}
        </View>
      </SectionCard>
    </>
  );
}

export function SettingsView() {
  const fontFamilyDraft = signal(config().fontFamily);
  const showCustomFont = signal(false);
  const fontSizeDraft = signal(String(config().fontSize));
  const lineHeightDraft = signal(String(config().lineHeight));
  const scrollbackDraft = signal(String(config().scrollbackLines));

  const newProfName = signal("");
  const newProfCommand = signal("");
  const newProfArgs = signal("");
  const newProfCwd = signal("");
  const newProfEncoding = signal("utf8");

  const shortcutsDraft = signal(JSON.stringify(config().keybindings || {}, null, 2));
  const shortcutsError = signal("");
  const maxWinDraft = signal(String(config().maxWindows ?? 8));
  const templateName = signal("");
  const renameTplId = signal("");
  const renameTplName = signal("");
  const quakeHotkeyDraft = signal(config().quakeHotkey || "Ctrl+`");
  const quakeHeightDraft = signal(String(config().quakeHeightPercent ?? 45));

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
    maxWinDraft.set(String(c.maxWindows ?? 8));
    quakeHotkeyDraft.set(c.quakeHotkey || "Ctrl+`");
    quakeHeightDraft.set(String(c.quakeHeightPercent ?? 45));
  };

  const tabsRow = () => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 16 }}>
      {TABS.map((t) => {
        const active = settingsTab() === t.id;
        return (
          <Button
            testID={`settings-tab-${t.id}`}
            role="tab"
            selected={active}
            accessibilityLabel={t.label}
            onPress={() => settingsTab.set(t.id)}
            hoverStyle={{ backgroundColor: active ? U().accentSoft : U().hover }}
            activeStyle={{ opacity: 0.85 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.55), outlineOffset: 1 }}
            style={{
              height: 32,
              backgroundColor: active ? U().accentSoft : U().surface,
              borderColor: active ? U().accent : U().border,
              borderWidth: 1,
              borderRadius: 7,
              paddingHorizontal: 12,
              marginRight: 8,
              marginBottom: 8,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Icon name={t.icon} size={13} color={active ? U().accent : U().textSecondary} />
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: active ? U().accent : U().textSecondary,
                marginLeft: 6,
              }}
            >
              {t.label}
            </Text>
          </Button>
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
      showToast(`字体与排版已生效（${fs}px / 行距 ${lh}）`, "success");
    }
  };

  const setProfileEncoding = (prof: Profile, enc: string) => {
    const updated = config().profiles.map((x) => (x.id === prof.id ? { ...x, encoding: enc } : x));
    savePatch({ profiles: updated });
  };

  const inputStyle = () => ({
    backgroundColor: U().surfaceAlt,
    borderWidth: 1,
    borderColor: U().border,
    borderRadius: 6,
    color: U().text,
    fontSize: 12,
    paddingHorizontal: 9,
    paddingVertical: 6,
  });

  return (
    <View testID="settings-view" style={{ flex: 1, backgroundColor: materialActive() ? "transparent" : U().bg, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 1032, flex: 1 }}>
        <View
          style={{
            paddingHorizontal: 26,
            paddingTop: 22,
            paddingBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 24, fontWeight: "700", color: U().text }}>设置</Text>
            <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 4 }}>
              所有修改即时生效并自动写入本地 JSON 配置
            </Text>
          </View>
          <Btn label="返回终端" icon="arrow-left" testId="settings-back-btn" variant="primary" onPress={() => closeSettings()} />
        </View>

        {configNotice() ? (
          <View
            testID="config-notice"
            style={{
              marginHorizontal: 26,
              marginTop: 8,
              backgroundColor: withAlpha(U().warning, 0.12),
              borderWidth: 1,
              borderColor: withAlpha(U().warning, 0.4),
              borderLeftWidth: 3,
              borderLeftColor: U().warning,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 8,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Icon name="triangle-alert" size={14} color={U().warning} />
            <View style={{ width: 8, flexShrink: 0 }} />
            <Text style={{ fontSize: 12, color: U().text, flex: 1, lineHeight: 18 }}>{configNotice()}</Text>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: 26, paddingTop: 14 }}>{tabsRow()}</View>

        <Scroll style={{ flex: 1, width: "100%" }}>
          <View style={{ paddingHorizontal: 26, paddingBottom: 44 }}>
            {settingsTab() === "appearance" ? (
              <>
                <SectionCard title="配色主题" subtitle="点击立即生效；支持跟随系统深浅色，内置主题均通过 WCAG AA 文字对比度校验">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 6 }}>
                    <Button
                      testID="theme-item-system"
                      role="radio"
                      selected={config().theme === "system"}
                      accessibilityLabel="跟随系统主题"
                      onPress={() => savePatch({ theme: "system" })}
                      hoverStyle={{ borderColor: U().accent }}
                      activeStyle={{ opacity: 0.88 }}
                      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
                      style={{
                        width: 176,
                        height: 92,
                        borderWidth: config().theme === "system" ? 2 : 1,
                        borderColor: config().theme === "system" ? U().accent : U().border,
                        borderRadius: 10,
                        padding: 11,
                        marginRight: 10,
                        marginBottom: 10,
                        backgroundColor: U().surfaceAlt,
                        cursor: "pointer",
                        flexDirection: "column",
                        justifyContent: "space-between",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>跟随系统</Text>
                        {config().theme === "system" ? (
                          <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: U().accent, alignItems: "center", justifyContent: "center" }}>
                            <Icon name="check" size={11} color={contrastText(U().accent)} />
                          </View>
                        ) : null}
                      </View>
                      <View>
                        <View style={{ flexDirection: "row", marginBottom: 6 }}>
                          <View style={{ width: 30, height: 14, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, backgroundColor: "#F3F6FA", borderWidth: 1, borderColor: "#D7E0EA" }} />
                          <View style={{ width: 30, height: 14, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: "#0B1020", borderWidth: 1, borderColor: "#233048" }} />
                        </View>
                        <Text style={{ fontSize: 10, color: U().textSecondary }}>自动切换浅色 / 深色界面</Text>
                      </View>
                    </Button>
                    {allPalettes().map((p) => {
                      const active = config().theme === p.id;
                      const ink = contrastText(p.terminal.background);
                      return (
                        <Button
                          testID={`theme-item-${p.id}`}
                          role="radio"
                          selected={active}
                          accessibilityLabel={`${p.name} 主题`}
                          onPress={() => savePatch({ theme: p.id })}
                          hoverStyle={{ borderColor: U().accent }}
                          activeStyle={{ opacity: 0.88 }}
                          focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
                          style={{
                            width: 176,
                            height: 92,
                            borderWidth: active ? 2 : 1,
                            borderColor: active ? U().accent : withAlpha(ink, 0.24),
                            borderRadius: 10,
                            padding: 11,
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: p.terminal.background,
                            cursor: "pointer",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                            <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 }}>
                              <Text style={{ fontSize: 12, fontWeight: "700", color: ink, numberOfLines: 1, flexShrink: 1 }}>
                                {p.name}
                              </Text>
                              {!isBuiltinTheme(p.id) ? (
                                <View
                                  testID={`theme-custom-badge-${p.id}`}
                                  style={{
                                    marginLeft: 5,
                                    paddingLeft: 4,
                                    paddingRight: 4,
                                    height: 15,
                                    borderRadius: 4,
                                    backgroundColor: withAlpha(ink, 0.14),
                                    alignItems: "center",
                                    justifyContent: "center",
                                    flexShrink: 0,
                                  }}
                                >
                                  <Text style={{ fontSize: 9, fontWeight: "600", color: ink }}>自定义</Text>
                                </View>
                              ) : null}
                            </View>
                            {active ? (
                              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: p.terminal.cyan, alignItems: "center", justifyContent: "center", marginLeft: 4 }}>
                                <Icon name="check" size={11} color={contrastText(p.terminal.cyan)} />
                              </View>
                            ) : null}
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                            {[p.terminal.red, p.terminal.green, p.terminal.blue, p.terminal.magenta, p.terminal.cyan].map(
                              (col, i) => (
                                <View
                                  style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: col, marginRight: 5, borderWidth: 1, borderColor: withAlpha("#000000", 0.15) }}
                                />
                              )
                            )}
                            <View style={{ flex: 1 }} />
                            <Text style={{ fontSize: 10, fontWeight: "600", color: withAlpha(ink, 0.72) }}>{p.appearance === "light" ? "浅色" : "深色"}</Text>
                          </View>
                        </Button>
                      );
                    })}
                  </View>

                  <View
                    testID="custom-themes-tools"
                    style={{
                      marginTop: 12,
                      paddingTop: 14,
                      borderTopWidth: 1,
                      borderTopColor: U().border,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>自定义主题（热加载）</Text>
                    <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 4, lineHeight: 18 }}>
                      将主题 JSON 文件放入下方目录即可自动热加载（约 1.5–2 秒内生效，无需重启）。内置 8 套主题为只读；自定义主题 id 使用小写字母、数字、- 或 _，不能覆盖内置 id。可先导出模板再修改配色。
                    </Text>
                    <Text
                      testID="themes-dir-path"
                      style={{ fontSize: 11, color: U().textMuted, marginTop: 4, fontFamily: monoFont, numberOfLines: 1 }}
                    >
                      主题目录：{themeState().dir || "（数据目录下 themes）"}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
                      <SmallButton label="打开主题目录" icon="folder-open" testId="theme-open-dir" onPress={() => openThemesDirectory()} />
                      <SmallButton label="重新加载主题" icon="refresh-cw" testId="theme-reload-btn" onPress={() => refreshThemeRegistry(true)} />
                      <SmallButton label="导出当前主题模板" icon="save" testId="theme-export-template" onPress={() => exportThemeTemplate()} />
                    </View>
                    {themeDiagnostics().length > 0 ? (
                      <View testID="theme-diagnostics" style={{ marginTop: 8 }}>
                        {themeDiagnostics().map((d) => (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "flex-start",
                              paddingVertical: 5,
                              paddingHorizontal: 8,
                              borderRadius: 6,
                              marginBottom: 4,
                              backgroundColor: withAlpha(d.level === "error" ? U().danger : U().warning, 0.1),
                              borderWidth: 1,
                              borderColor: withAlpha(d.level === "error" ? U().danger : U().warning, 0.32),
                            }}
                          >
                            <Icon
                              name={d.level === "error" ? "circle-x" : "triangle-alert"}
                              size={13}
                              color={d.level === "error" ? U().danger : U().warning}
                              style={{ marginTop: 1, marginRight: 6 }}
                            />
                            <Text style={{ fontSize: 11, color: U().text, flex: 1, lineHeight: 16 }}>
                              {d.file}{d.file ? "：" : ""}{d.message}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={{ fontSize: 11, color: U().success, marginTop: 8 }}>
                        未发现主题文件错误。修改 themes 目录中的 JSON 后会自动刷新。
                      </Text>
                    )}
                  </View>
                </SectionCard>

                <SectionCard
                  title="窗口背景材质"
                  subtitle="通过 Windows 11 系统背景材质（Mica / Mica Alt）把桌面壁纸透出到整个窗口，Quake 面板使用系统背景模糊；可在下方为终端叠加主题背景色遮罩以提升可读性。切换平滑生效并写入 config.json"
                >
                  <View testID="window-backdrop-options" style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 4 }}>
                    {[
                      { id: "solid" as const, label: "实色", desc: "默认 · 不透明实色" },
                      { id: "mica" as const, label: "Mica", desc: "桌面壁纸云母材质 · 着色更轻" },
                      { id: "mica-alt" as const, label: "Mica Alt", desc: "标签页层次云母材质 · 着色更强" },
                    ].map((opt) => {
                      const active = windowBackdropChoice() === opt.id;
                      const disabled = opt.id !== "solid" && !backdropSupported();
                      const tinted = opt.id !== "solid";
                      const previewBg = tinted
                        ? withAlpha(U().bg, 0.72)
                        : U().bg;
                      const previewImage = tinted
                        ? `linear-gradient(135deg, ${withAlpha(U().accent, opt.id === "mica" ? 0.55 : 0.78)}, ${withAlpha(U().success, 0.30)} 55%, ${withAlpha(U().warning, 0.30)})`
                        : undefined;
                      return (
                        <Button
                          testID={`window-backdrop-${opt.id}`}
                          role="radio"
                          selected={active}
                          disabled={disabled}
                          accessibilityLabel={`窗口背景材质：${opt.label}`}
                          onPress={() => {
                            if (disabled) return;
                            if (savePatch({ windowBackdrop: opt.id })) {
                              showToast(`窗口背景材质已切换为 ${opt.label}`, "success");
                            }
                          }}
                          hoverStyle={{ borderColor: disabled ? U().border : U().accent }}
                          activeStyle={{ opacity: disabled ? 1 : 0.88 }}
                          focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
                          style={{
                            width: 208,
                            height: 92,
                            borderWidth: active ? 2 : 1,
                            borderColor: active ? U().accent : U().border,
                            borderRadius: 10,
                            padding: 11,
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: U().surfaceAlt,
                            opacity: disabled ? 0.45 : 1,
                            cursor: disabled ? "default" : "pointer",
                            flexDirection: "row",
                            alignItems: "center",
                          }}
                        >
                          <View
                            style={{
                              width: 62,
                              height: 48,
                              borderRadius: 7,
                              borderWidth: 1,
                              borderColor: withAlpha(U().text, 0.18),
                              overflow: "hidden",
                              marginRight: 11,
                              flexShrink: 0,
                              backgroundColor: previewBg,
                              backgroundImage: previewImage,
                            }}
                          >
                            <View style={{ height: 9, backgroundColor: withAlpha(U().surface, 0.80), borderBottomWidth: 1, borderBottomColor: withAlpha(U().border, 0.8) }} />
                            <View style={{ flex: 1, flexDirection: "row", padding: 4 }}>
                              <View style={{ flex: 1, borderRadius: 3, marginRight: 3, backgroundColor: opt.id === "solid" ? U().surface : withAlpha(U().surface, 0.82) }} />
                              <View style={{ flex: 1, borderRadius: 3, backgroundColor: opt.id === "solid" ? U().elevated : withAlpha(U().elevated, 0.76) }} />
                            </View>
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>{opt.label}</Text>
                              {active ? (
                                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: U().accent, alignItems: "center", justifyContent: "center" }}>
                                  <Icon name="check" size={11} color={contrastText(U().accent)} />
                                </View>
                              ) : null}
                            </View>
                            <Text style={{ fontSize: 10, color: U().textSecondary, marginTop: 5, lineHeight: 15 }}>{opt.desc}</Text>
                          </View>
                        </Button>
                      );
                    })}
                  </View>
                  {(() => {
                    const overlayDisabled = windowBackdropChoice() === "solid" || !backdropSupported();
                    return (
                      <View testID="material-overlay-options" style={{ marginTop: 4, marginBottom: 4 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                          <Text style={{ fontSize: 12, color: U().textSecondary, width: 96 }}>终端背景遮罩</Text>
                          {[0, 25, 50, 75, 100].map((pct) => {
                            const value = pct / 100;
                            const active = Math.abs(materialOverlayOpacity() - value) < 0.005;
                            return (
                              <ChoiceChip
                                label={pct === 0 ? "0% 纯材质" : pct === 100 ? "100% 实色" : `${pct}%`}
                                testId={`material-overlay-${pct}`}
                                selected={active}
                                disabled={overlayDisabled}
                                onPress={() => {
                                  if (overlayDisabled) return;
                                  if (savePatch({ materialOverlayOpacity: value })) {
                                    showToast(`终端背景遮罩已设为 ${pct}%`, "success");
                                  }
                                }}
                              />
                            );
                          })}
                        </View>
                        <Text style={{ fontSize: 11, color: U().textMuted, lineHeight: 17, marginTop: 2 }}>
                          {overlayDisabled
                            ? "当前为实色或系统不支持材质，遮罩仅在 Mica / Mica Alt 下生效。"
                            : `材质激活时在终端正文叠加当前主题的终端背景色（当前 ${Math.round(materialOverlayOpacity() * 100)}%）；数值越高文字越清晰、材质透出越少，0% 为纯材质，100% 等同实色终端背景。`}
                        </Text>
                      </View>
                    );
                  })()}
                  <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 2 }}>
                    <Icon name={backdropSupported() ? "monitor" : "triangle-alert"} size={13} color={backdropSupported() ? U().textMuted : U().warning} style={{ marginTop: 2, marginRight: 6 }} />
                    <Text style={{ fontSize: 11, color: backdropSupported() ? U().textMuted : U().warning, flex: 1, lineHeight: 17 }}>
                      {backdropSupported()
                        ? "需要 Windows 11 build 22621 及以上；材质覆盖标题栏、标签栏、状态栏、窗格标题、终端正文与设置页背景，卡片、菜单与弹窗保持实色以确保可读性。"
                        : "当前系统不支持 Windows 11 系统背景材质（需要 build 22621+），已自动回退为实色表面。"}
                    </Text>
                  </View>
                </SectionCard>

                <SectionCard
                  title="字体与排版"
                  subtitle="从本机已安装字体中挑选（DirectWrite 实时枚举），自动补全 CJK 回退字体；选择后立即应用到所有终端窗格。"
                >
                  {/* Row 1: font size (- / input / +) + line height + apply button */}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginRight: 22, marginBottom: 8 }}>
                      <Text style={{ fontSize: 12, color: U().textSecondary, width: 56 }}>字号</Text>
                      <Input
                        testID="setting-font-size"
                        value={fontSizeDraft()}
                        onChange={(e) => fontSizeDraft.set(e.value)}
                        onSubmit={applyDisplay}
                        style={{ ...inputStyle(), width: 64, marginRight: 6, textAlign: "center" }}
                      />
                      <IconBtn
                        icon="minus"
                        testId="font-dec-btn"
                        box={30}
                        size={14}
                        tooltip="减小字号"
                        accessibilityLabel="减小字号"
                        onPress={() => {
                          const v = Math.max(8, (Number(fontSizeDraft()) || 14) - 1);
                          fontSizeDraft.set(String(v));
                          applyDisplay();
                        }}
                      />
                      <View style={{ width: 4, flexShrink: 0 }} />
                      <IconBtn
                        icon="plus"
                        testId="font-inc-btn"
                        box={30}
                        size={14}
                        tooltip="增大字号"
                        accessibilityLabel="增大字号"
                        onPress={() => {
                          const v = Math.min(48, (Number(fontSizeDraft()) || 14) + 1);
                          fontSizeDraft.set(String(v));
                          applyDisplay();
                        }}
                      />
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", marginRight: 16, marginBottom: 8 }}>
                      <Text style={{ fontSize: 12, color: U().textSecondary, width: 40 }}>行距</Text>
                      <Input
                        testID="setting-line-height"
                        value={lineHeightDraft()}
                        onChange={(e) => lineHeightDraft.set(e.value)}
                        onSubmit={applyDisplay}
                        style={{ ...inputStyle(), width: 64, textAlign: "center" }}
                      />
                    </View>
                    <View style={{ marginBottom: 8 }}>
                      <SmallButton label="应用排版" icon="check" testId="apply-display-btn" primary={true} onPress={applyDisplay} style={{ marginRight: 0 }} />
                    </View>
                  </View>
                  <Text style={{ fontSize: 11, color: U().textMuted, marginBottom: 14, lineHeight: 17 }}>
                    字号范围 8–48 px（默认 14），行距范围 1.0–2.2（默认 1.25）；超出范围会自动收敛到边界值。
                  </Text>

                  {/* Row 2: searchable installed-font picker */}
                  <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 10, flexWrap: "wrap" }}>
                    <Text style={{ fontSize: 12, color: U().textSecondary, width: 64, marginTop: 16 }}>字体</Text>
                    <View style={{ flex: 1, minWidth: 240, marginBottom: 4 }}>
                      <FontPicker
                        value={fontFamilyDraft()}
                        onChange={(stack) => {
                          fontFamilyDraft.set(stack);
                          if (savePatch({ fontFamily: stack })) {
                            showToast(`终端字体已切换为 ${primaryFontFamily(stack)}`, "success");
                          }
                        }}
                      />
                    </View>
                  </View>

                  {/* Live sample rendered with the actual draft font family & size */}
                  <View
                    testID="font-preview-sample"
                    style={{
                      marginLeft: 64,
                      marginBottom: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderRadius: 8,
                      backgroundColor: U().surfaceAlt,
                      borderWidth: 1,
                      borderColor: U().border,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fontFamilyDraft(),
                        fontSize: clamp(Number(fontSizeDraft()) || 14, 8, 28),
                        color: U().text,
                        numberOfLines: 1,
                      }}
                    >
                      Aa 0123 {"{} =>"} 中文终端 ABC
                    </Text>
                    <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 5, numberOfLines: 1 }}>
                      {`字体栈：${fontFamilyDraft()}`}
                    </Text>
                  </View>

                  {/* Common monospace presets (labeled buttons, not text icons) */}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginLeft: 64, marginBottom: 6 }}>
                    <Text style={{ fontSize: 11, color: U().textMuted, marginRight: 8, marginBottom: 4 }}>常用预设</Text>
                    {[
                      { name: "Cascadia Mono", icon: "terminal" as const },
                      { name: "Consolas", icon: "terminal" as const },
                      { name: "JetBrains Mono", icon: "code" as const },
                      { name: "Microsoft YaHei", icon: "type" as const },
                    ].map((p) => (
                      <SmallButton
                        label={p.name}
                        icon={p.icon}
                        testId={`font-preset-${p.name.split(" ")[0].toLowerCase()}`}
                        onPress={() => {
                          const next = buildFontStack(p.name);
                          fontFamilyDraft.set(next);
                          applyDisplay();
                        }}
                      />
                    ))}
                  </View>

                  {/* Advanced manual font-stack escape hatch (kept collapsible for clean default layout) */}
                  <View style={{ marginLeft: 64, marginTop: 4 }}>
                    <Button
                      testID="font-custom-toggle"
                      onPress={() => showCustomFont.set(!showCustomFont())}
                      hoverStyle={{ backgroundColor: U().hover }}
                      activeStyle={{ opacity: 0.85 }}
                      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.6), outlineOffset: 1 }}
                      style={{
                        height: 30,
                        flexDirection: "row",
                        alignItems: "center",
                        paddingHorizontal: 8,
                        borderRadius: 6,
                        alignSelf: "flex-start",
                        cursor: "pointer",
                      }}
                    >
                      <Icon name={showCustomFont() ? "chevron-up" : "chevron-down"} size={13} color={U().textSecondary} />
                      <Text style={{ fontSize: 11, fontWeight: "600", color: U().textSecondary, marginLeft: 6 }}>
                        {showCustomFont() ? "收起手动字体栈" : "手动输入字体栈（高级）"}
                      </Text>
                    </Button>
                    {showCustomFont() ? (
                      <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
                        <Input
                          testID="setting-font-family"
                          value={fontFamilyDraft()}
                          onChange={(e) => fontFamilyDraft.set(e.value)}
                          onSubmit={applyDisplay}
                          placeholder="Cascadia Mono, Consolas, Microsoft YaHei"
                          style={{ ...inputStyle(), width: 420, maxWidth: "100%", marginRight: 8, marginBottom: 4 }}
                        />
                        <SmallButton label="应用字体栈" icon="check" testId="font-custom-apply" onPress={applyDisplay} />
                      </View>
                    ) : null}
                  </View>
                </SectionCard>

                <SectionCard title="光标">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
                    {([
                      ["block", "方块"],
                      ["bar", "竖线"],
                      ["underline", "下划线"],
                    ] as const).map(([id, label]) => (
                      <ChoiceChip
                        label={label}
                        testId={`cursor-${id}`}
                        selected={config().cursorStyle === id}
                        onPress={() => savePatch({ cursorStyle: id })}
                      />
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
                <ShellIntegrationSection />
                <SectionCard
                  title="Shell 配置"
                  subtitle="默认探测 PowerShell 7 (pwsh)、Windows PowerShell、cmd.exe 及 WSL 发行版。编码支持 UTF-8、GBK 与自动识别。"
                >
                  {config().profiles.map((p) => {
                    const isDefault = config().defaultProfileId === p.id;
                    const enc = (p.encoding || "utf8").toLowerCase();
                    return (
                      <View
                        testID={`profile-row-${p.id}`}
                        style={{
                          backgroundColor: U().surfaceAlt,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: isDefault ? withAlpha(U().accent, 0.55) : U().border,
                          padding: 14,
                          marginBottom: 10,
                          flexDirection: "row",
                          alignItems: "flex-start",
                          flexWrap: "wrap",
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 220, paddingRight: 12 }}>
                          <View style={{ flexDirection: "row", alignItems: "center" }}>
                            <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>{p.name}</Text>
                            {isDefault ? (
                              <View
                                style={{
                                  marginLeft: 8,
                                  height: 18,
                                  paddingHorizontal: 6,
                                  borderRadius: 4,
                                  backgroundColor: U().accentSoft,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: "600", color: U().accent }}>默认</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 6, fontFamily: monoFont, numberOfLines: 1 }}>
                            {`${p.command} ${(p.args || []).join(" ")}`.trim()}
                          </Text>
                          {p.cwd ? (
                            <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3, numberOfLines: 1 }}>{`启动目录：${p.cwd}`}</Text>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginTop: 2 }}>
                          {!isDefault ? (
                            <SmallButton
                              label="设为默认"
                              icon="check"
                              testId={`profile-default-${p.id}`}
                              onPress={() => {
                                if (savePatch({ defaultProfileId: p.id })) {
                                  showToast(`默认 Shell 已切换为 ${p.name}`, "success");
                                }
                              }}
                            />
                          ) : null}
                          <View
                            testID={`profile-encoding-${p.id}`}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              backgroundColor: U().surface,
                              borderWidth: 1,
                              borderColor: U().border,
                              borderRadius: 7,
                              padding: 2,
                              marginRight: 8,
                              marginBottom: 4,
                            }}
                          >
                            {([
                              ["utf8", "UTF-8"],
                              ["gbk", "GBK"],
                              ["auto", "自动"],
                            ] as const).map(([id, label]) => {
                              const on = enc === id || (id === "utf8" && enc === "utf-8");
                              return (
                                <Button
                                  testID={`profile-encoding-${p.id}-${id}`}
                                  role="radio"
                                  selected={on}
                                  accessibilityLabel={`${p.name} 编码 ${label}`}
                                  onPress={() => setProfileEncoding(p, id)}
                                  hoverStyle={{ backgroundColor: on ? U().accentSoft : U().hover }}
                                  activeStyle={{ opacity: 0.82 }}
                                  focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.55), outlineOffset: -1 }}
                                  style={{
                                    height: 24,
                                    paddingHorizontal: 7,
                                    borderRadius: 5,
                                    backgroundColor: on ? U().accentSoft : "transparent",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                  }}
                                >
                                  <Text style={{ fontSize: 10, fontWeight: "600", color: on ? U().accent : U().textSecondary }}>
                                    {label}
                                  </Text>
                                </Button>
                              );
                            })}
                          </View>
                          <SmallButton
                            label="删除"
                            icon="trash-2"
                            testId={`profile-del-${p.id}`}
                            danger={true}
                            onPress={() => {
                              if (config().profiles.length <= 1) {
                                showToast("至少保留一个 Shell 配置", "warning");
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
                    );
                  })}

                  <View
                    style={{
                      marginTop: 10,
                      backgroundColor: U().surfaceAlt,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: U().border,
                      padding: 14,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: U().text, marginBottom: 10 }}>添加自定义配置</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                      {[
                        { ph: "名称（如 Git Bash）", s: newProfName, id: "profile-new-name" },
                        { ph: "命令路径（如 C:\\Program Files\\Git\\bin\\bash.exe）", s: newProfCommand, id: "profile-new-command" },
                        { ph: "启动参数（空格分隔，支持引号，可留空）", s: newProfArgs, id: "profile-new-args" },
                        { ph: "启动目录（可留空）", s: newProfCwd, id: "profile-new-cwd" },
                        { ph: "编码（utf8 / gbk / auto）", s: newProfEncoding, id: "profile-new-encoding" },
                      ].map((f) => (
                        <View style={{ width: 288, maxWidth: "100%", marginRight: 8, marginBottom: 8 }}>
                          <Input
                            testID={f.id}
                            placeholder={f.ph}
                            value={f.s()}
                            onChange={(e) => f.s.set(e.value)}
                            style={inputStyle()}
                          />
                        </View>
                      ))}
                    </View>
                    <SmallButton
                      label="添加配置"
                      icon="plus"
                      testId="profile-add-btn"
                      primary={true}
                      onPress={() => {
                        if (!newProfName().trim() || !newProfCommand().trim()) {
                          showToast("请填写配置名称和命令路径", "warning");
                          return;
                        }
                        const enc = normalizeEncodingInput(newProfEncoding());
                        if (!enc) {
                          showToast("编码仅支持 utf8、gbk 或 auto（也接受 utf-8 / gb2312 等别名）", "warning");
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
                        showToast(`已添加 Shell 配置：${p.name}`, "success");
                      }}
                    />
                  </View>
                </SectionCard>
              </>
            ) : null}

            {settingsTab() === "ssh" ? <SshSettingsPanel /> : null}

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
                  label="允许 OSC 52 写入剪贴板"
                  desc="允许终端程序（如 tmux、SSH 远端）请求写入系统剪贴板；关闭后将忽略这类请求"
                  value={config().clipboardWrite !== "deny"}
                  testId="toggle-clipboard-write"
                  onToggle={() =>
                    savePatch({ clipboardWrite: config().clipboardWrite === "deny" ? "allow" : "deny" })
                  }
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
                  <Text style={{ fontSize: 13, fontWeight: "600", color: U().text, marginRight: 16, marginBottom: 6 }}>
                    回滚缓冲区行数
                  </Text>
                  <View style={{ width: 120, marginRight: 8, marginBottom: 4 }}>
                    <Input
                      testID="setting-scrollback"
                      value={scrollbackDraft()}
                      onChange={(e) => scrollbackDraft.set(e.value)}
                      style={{ ...inputStyle(), fontSize: 13, textAlign: "center" }}
                    />
                  </View>
                  <SmallButton
                    label="保存行数"
                    icon="save"
                    testId="apply-scrollback-btn"
                    primary={true}
                    onPress={() => {
                      const n = clamp(Math.round(Number(scrollbackDraft()) || 10000), 100, 200000);
                      scrollbackDraft.set(String(n));
                      if (savePatch({ scrollbackLines: n })) {
                        showToast(`回滚缓冲区已设置为 ${n} 行（当前及新建会话生效）`, "success");
                      }
                    }}
                  />
                </View>
                <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 2, lineHeight: 17 }}>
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
                      paddingVertical: 8,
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
                        borderRadius: 5,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: U().accent, fontFamily: monoFont }}>
                        {shortcutDisplay(config().keybindings?.[action]) || "未绑定"}
                      </Text>
                    </View>
                  </View>
                ))}
                <Text style={{ fontSize: 12, fontWeight: "600", color: U().text, marginTop: 18, marginBottom: 8 }}>
                  自定义快捷键 JSON
                </Text>
                <Input
                  testID="shortcuts-json-input"
                  multiline={true}
                  value={shortcutsDraft()}
                  onChange={(e) => shortcutsDraft.set(e.value)}
                  style={{
                    width: "100%",
                    height: 190,
                    backgroundColor: U().surfaceAlt,
                    borderWidth: 1,
                    borderColor: U().border,
                    borderRadius: 8,
                    color: U().text,
                    fontSize: 12,
                    fontFamily: monoFont,
                    padding: 10,
                  }}
                />
                {shortcutsError() ? (
                  <View
                    style={{
                      backgroundColor: withAlpha(U().danger, 0.12),
                      borderRadius: 6,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      marginTop: 8,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    <Icon name="circle-x" size={14} color={U().danger} />
                    <View style={{ width: 7, flexShrink: 0 }} />
                    <Text testID="shortcuts-error" style={{ fontSize: 12, color: U().danger, lineHeight: 18, flex: 1 }}>
                      {shortcutsError()}
                    </Text>
                  </View>
                ) : null}
                <View style={{ flexDirection: "row", marginTop: 10, flexWrap: "wrap" }}>
                  <SmallButton
                    label="保存快捷键"
                    icon="save"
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
                    icon="undo-2"
                    testId="shortcuts-reset-btn"
                    onPress={() => {
                      shortcutsDraft.set(JSON.stringify(DEFAULT_KEYBINDINGS, null, 2));
                      if (saveShortcutsDraft(JSON.stringify(DEFAULT_KEYBINDINGS))) {
                        shortcutsError.set("");
                        showToast("快捷键已恢复默认", "success");
                      }
                    }}
                  />
                </View>
              </SectionCard>
            ) : null}

            {settingsTab() === "workspaces" ? (
              <>
                <SectionCard title="多窗口" subtitle="每个 Nori 窗口拥有独立的标签页、分屏树、当前标签与视图；窗口数量达到上限时会提示。">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
                    <Text style={{ fontSize: 12, color: U().textSecondary, marginRight: 8 }}>最大窗口数（含主窗口，2–12）</Text>
                    <Input
                      testID="setting-max-windows"
                      value={maxWinDraft()}
                      onChange={(e) => maxWinDraft.set(e.value)}
                      style={{ ...inputStyle(), width: 64, textAlign: "center", marginRight: 8 }}
                    />
                    <SmallButton
                      label="应用上限"
                      icon="check"
                      testId="apply-max-windows"
                      onPress={() => {
                        const n = clamp(Math.round(Number(maxWinDraft()) || 8), 2, 12);
                        if (savePatch({ maxWindows: n })) {
                          maxWinDraft.set(String(n));
                          showToast(`已设置最大窗口数为 ${n}`, "success");
                        }
                      }}
                    />
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                    <SmallButton label="新建窗口" icon="copy" testId="settings-new-window" primary={true} onPress={() => newWindow()} />
                    <SmallButton
                      label="将当前标签移到新窗口"
                      icon="external-link"
                      testId="settings-move-tab-window"
                      onPress={() => {
                        const id = moveTabToNewWindow();
                        if (id) showToast(`已在新窗口 ${id} 打开标签`, "success");
                      }}
                    />
                  </View>
                </SectionCard>

                <SectionCard title="工作区模板" subtitle="保存当前窗口的标签页与分屏布局，可一键重建；每模板最多 16 个标签、每标签最多 16 个窗格。">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                    <Input
                      testID="template-name-input"
                      value={templateName()}
                      onChange={(e) => templateName.set(e.value)}
                      placeholder="模板名称，例如：前端开发"
                      style={{ ...inputStyle(), width: 320, maxWidth: "100%", marginRight: 8, marginBottom: 4 }}
                    />
                    <SmallButton
                      label="保存当前布局为模板"
                      icon="plus"
                      testId="template-save-btn"
                      primary={true}
                      onPress={() => {
                        const tpl = saveCurrentAsTemplate(templateName());
                        if (tpl) templateName.set("");
                      }}
                    />
                  </View>
                  {(config().workspaceTemplates || []).length === 0 ? (
                    <Text style={{ fontSize: 12, color: U().textMuted, lineHeight: 18 }}>
                      还没有模板。先把当前窗口整理成需要的标签与分屏，然后在上方输入名称并保存。
                    </Text>
                  ) : (
                    (config().workspaceTemplates || []).map((tpl) => {
                      const panes = tpl.tabs.reduce((n, t) => n + clamp(Math.round(t.panes || 1), 1, 16), 0);
                      const renaming = () => renameTplId() === tpl.id;
                      return (
                        <View
                          testID={`template-row-${tpl.id}`}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            flexWrap: "wrap",
                            paddingVertical: 10,
                            borderBottomWidth: 1,
                            borderBottomColor: U().border,
                          }}
                        >
                          {renaming() ? (
                            <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 260, marginRight: 8 }}>
                              <Input
                                testID={`template-rename-input-${tpl.id}`}
                                value={renameTplName()}
                                onChange={(e) => renameTplName.set(e.value)}
                                style={{ ...inputStyle(), width: 220, marginRight: 6 }}
                              />
                              <SmallButton
                                label="保存名称"
                                icon="check"
                                testId={`template-rename-save-${tpl.id}`}
                                onPress={() => {
                                  if (updateWorkspaceTemplate(tpl.id, renameTplName())) {
                                    renameTplId.set("");
                                    showToast("模板已重命名", "success");
                                  }
                                }}
                              />
                            </View>
                          ) : (
                            <View style={{ flex: 1, minWidth: 200, paddingRight: 12 }}>
                              <Text style={{ fontSize: 13, fontWeight: "600", color: U().text }}>{tpl.name}</Text>
                              <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3 }}>
                                {`${tpl.tabs.length} 个标签 · ${panes} 个窗格`}
                              </Text>
                            </View>
                          )}
                          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
                            <SmallButton
                              label="启动"
                              icon="external-link"
                              testId={`template-launch-${tpl.id}`}
                              primary={true}
                              onPress={() => launchWorkspaceTemplate(tpl.id)}
                            />
                            <SmallButton
                              label="重命名"
                              icon="pencil"
                              testId={`template-rename-${tpl.id}`}
                              onPress={() => {
                                renameTplId.set(tpl.id);
                                renameTplName.set(tpl.name);
                              }}
                            />
                            <SmallButton
                              label="删除"
                              icon="trash-2"
                              testId={`template-delete-${tpl.id}`}
                              onPress={() => {
                                if (deleteWorkspaceTemplate(tpl.id)) showToast(`已删除模板「${tpl.name}」`, "success");
                              }}
                            />
                          </View>
                        </View>
                      );
                    })
                  )}
                </SectionCard>

                <SectionCard title="Quake 下拉终端" subtitle="默认关闭。开启后通过系统级快捷键从屏幕顶部呼出/收起无边框终端窗口，再次触发或 Esc 收起。">
                  <ToggleRow
                    label="启用 Quake 下拉终端"
                    desc="在系统任意应用中注册全局快捷键；与其他程序冲突时会在下方显示失败原因"
                    value={!!config().quakeEnabled}
                    testId="toggle-quake-enabled"
                    onToggle={() => savePatch({ quakeEnabled: !config().quakeEnabled })}
                  />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 10, marginBottom: 8 }}>
                    <Text style={{ fontSize: 12, color: U().textSecondary, marginRight: 8 }}>全局快捷键</Text>
                    <Input
                      testID="setting-quake-hotkey"
                      value={quakeHotkeyDraft()}
                      onChange={(e) => quakeHotkeyDraft.set(e.value)}
                      placeholder="Ctrl+`"
                      style={{ ...inputStyle(), width: 180, marginRight: 8 }}
                    />
                    <Text style={{ fontSize: 12, color: U().textSecondary, marginRight: 8, marginLeft: 8 }}>高度（工作区 25%–90%）</Text>
                    <Input
                      testID="setting-quake-height"
                      value={quakeHeightDraft()}
                      onChange={(e) => quakeHeightDraft.set(e.value)}
                      style={{ ...inputStyle(), width: 64, textAlign: "center", marginRight: 8 }}
                    />
                    <SmallButton
                      label="应用快捷键与尺寸"
                      icon="check"
                      testId="apply-quake-settings"
                      onPress={() => {
                        const h = clamp(Math.round(Number(quakeHeightDraft()) || 45), 25, 90);
                        const hotkey = quakeHotkeyDraft().trim() || "Ctrl+`";
                        if (savePatch({ quakeHotkey: hotkey, quakeHeightPercent: h })) {
                          quakeHeightDraft.set(String(h));
                          quakeHotkeyDraft.set(hotkey);
                          showToast("已应用 Quake 快捷键与尺寸设置", "success");
                        }
                      }}
                    />
                  </View>
                  <ToggleRow
                    label="铺满显示器宽度"
                    desc="关闭后下拉窗口宽度为工作区的 70%，居中显示"
                    value={config().quakeFullWidth !== false}
                    testId="toggle-quake-full-width"
                    onToggle={() => savePatch({ quakeFullWidth: !(config().quakeFullWidth !== false) })}
                  />
                  <ToggleRow
                    label="失去焦点时自动收起"
                    desc="点击其他应用或窗口时隐藏下拉终端，终端会话保持运行"
                    value={config().quakeHideOnBlur !== false}
                    testId="toggle-quake-hide-on-blur"
                    onToggle={() => savePatch({ quakeHideOnBlur: !(config().quakeHideOnBlur !== false) })}
                  />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
                    <View
                      testID="quake-status"
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 6,
                        marginRight: 10,
                        backgroundColor: quakeStatus() === "registered" ? withAlpha(U().success, 0.16) : quakeStatus() === "failed" ? withAlpha(U().danger, 0.16) : U().surfaceAlt,
                        borderWidth: 1,
                        borderColor: quakeStatus() === "registered" ? withAlpha(U().success, 0.45) : quakeStatus() === "failed" ? withAlpha(U().danger, 0.45) : U().border,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: quakeStatus() === "registered" ? U().success : quakeStatus() === "failed" ? U().danger : U().textSecondary }}>
                        {quakeStatus() === "registered"
                          ? `已注册：${quakeStatusDetail()}`
                          : quakeStatus() === "failed"
                            ? `注册失败：${quakeStatusDetail()}`
                            : quakeStatus() === "registering"
                              ? `正在注册：${quakeStatusDetail()}`
                              : "未启用"}
                      </Text>
                    </View>
                    <SmallButton
                      label={quakeVisible() ? "收起 Quake 窗口" : "测试呼出 Quake 窗口"}
                      icon="chevron-down"
                      testId="quake-toggle-test"
                      disabled={!config().quakeEnabled}
                      onPress={() => toggleQuakeFromSettings()}
                    />
                  </View>
                  <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 8, lineHeight: 17 }}>
                    默认快捷键 Ctrl+` 可能与输入法或系统快捷键冲突；可改为 Ctrl+Alt+Q 等组合。全局快捷键的真实触发需在桌面上手工验收，静默自动化测试只能验证配置、窗口定位与显隐逻辑。
                  </Text>
                </SectionCard>
              </>
            ) : null}

            {settingsTab() === "system" ? (
              <>
                <SectionCard title="自动更新与分发形态">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                    <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginRight: 8, marginBottom: 6 }}>
                      <Text style={{ fontSize: 11, color: U().textMuted }}>分发模式</Text>
                      <Text testID="dist-mode-text" style={{ fontSize: 13, fontWeight: "600", color: U().text, marginTop: 3 }}>
                        {Term.isMsix() ? "MSIX 包安装" : Term.isPortable() ? "绿色便携版 (portable.flag)" : "标准安装版 (Inno)"}
                      </Text>
                    </View>
                    <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginRight: 8, marginBottom: 6 }}>
                      <Text style={{ fontSize: 11, color: U().textMuted }}>当前版本</Text>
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
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 14 }}>
                    <SmallButton
                      label="立即检查更新"
                      icon="refresh-cw"
                      testId="setting-check-updates"
                      primary={true}
                      onPress={() => {
                        showToast("正在检查更新…");
                        checkUpdatesManual();
                      }}
                    />
                    <SmallButton
                      label="重置为默认设置"
                      icon="rotate-cw"
                      testId="reset-config-btn"
                      onPress={() => {
                        resetConfigDefaults();
                        syncDraftsFromConfig();
                      }}
                    />
                  </View>
                </SectionCard>

                <SectionCard title="Windows 集成" subtitle={Term.isMsix() ? "MSIX 包通过应用清单提供 Windows 11 新式文件夹右键菜单，不写入注册表" : "绿色便携模式绝不修改注册表；安装版默认可配置资源管理器右键菜单"}>
                  <ToggleRow
                    label="资源管理器右键“在此处打开 Nori”"
                    desc={Term.isMsix() ? "已随 MSIX 包提供（右键文件夹或文件夹空白处）" : Term.isPortable() ? "便携模式下固定关闭（不写入 HKCU）" : "写入 HKCU\\Software\\Classes\\Directory\\shell\\Nori（无需管理员）"}
                    value={Term.isMsix() ? true : explorerMenu()}
                    testId="toggle-explorer-menu"
                    disabled={Term.isMsix() || Term.isPortable()}
                    onToggle={() => toggleExplorerMenu()}
                  />
                </SectionCard>

                <SectionCard title="数据目录与配置文件">
                  <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 }}>
                    <Text style={{ fontSize: 11, color: U().textMuted }}>配置与数据目录</Text>
                    <Text testID="config-path-text" style={{ fontSize: 12, color: U().textSecondary, marginTop: 3, fontFamily: monoFont, numberOfLines: 1 }}>
                      {Term.dataDir()}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 }}>
                    <Text style={{ fontSize: 11, color: U().textMuted }}>日志目录</Text>
                    <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 3, fontFamily: monoFont, numberOfLines: 1 }}>
                      {Term.logsDir()}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
                    <SmallButton
                      label="编辑 config.json（外部编辑器）"
                      icon="pencil"
                      testId="open-config-file-btn"
                      onPress={() => {
                        try {
                          Term.openConfigFile();
                        } catch (e) {
                          showToast(`无法打开配置文件：${String(e)}`, "error");
                        }
                      }}
                    />
                    <SmallButton
                      label="从磁盘重新加载配置"
                      icon="rotate-cw"
                      testId="reload-config-btn"
                      onPress={() => {
                        reloadConfigDisk();
                        syncDraftsFromConfig();
                      }}
                    />
                    <SmallButton
                      label="复制诊断信息"
                      icon="copy"
                      testId="settings-copy-diag-btn"
                      onPress={() => {
                        Clipboard.writeText(Term.diagnosticsJson());
                        showToast("诊断信息已复制到剪贴板", "success");
                      }}
                    />
                  </View>
                </SectionCard>

              </>
            ) : null}
          </View>
        </Scroll>
      </View>
    </View>
  );
}

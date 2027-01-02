import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { homedir } from "os";
import type { LeafNode, SshHost, TabModel } from "./types";
import { collectLeaves, shortCwd } from "./types";
import {
  activeTabKey,
  config,
  focusPane,
  isSshProfileId,
  metas,
  newTab,
  openSettings,
  openSshQuickConnect,
  selectTab,
  sshHosts,
  sshHostById,
  sshHostLabel,
  sshStateSnapshot,
  tabs,
  toggleSidebar,
  ui,
} from "./store";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { materialColor, tip, withAlpha } from "./ui";

interface LeafRow {
  leaf: LeafNode;
  tab: TabModel;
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

function tabLeaves(tab: TabModel): LeafRow[] {
  const leaves = collectLeaves(tab.tree);
  if (leaves.length <= 1) return [];
  return leaves.map((leaf) => ({ leaf, tab }));
}

function firstLeaf(tab: TabModel): LeafNode | undefined {
  return collectLeaves(tab.tree)[0];
}

function tabLiveCwd(tab: TabModel): string {
  const leaf = firstLeaf(tab);
  const m = leaf ? metas()[leaf.sessionId] : undefined;
  return (m && m.cwd) || tab.cwd || "";
}

function tabIconName(tab: TabModel): IconName {
  if (isSshProfileId(tab.profileId)) return "server";
  const prof = (config().profiles || []).find((p) => p.id === tab.profileId);
  const hay = `${prof?.icon || ""} ${prof?.command || ""}`.toLowerCase();
  if (hay.includes("ssh") || hay.includes("server")) return "server";
  if (hay.includes("powershell") || hay.includes("pwsh")) return "square-terminal";
  return "terminal";
}

function tabLabel(tab: TabModel): string {
  if (isSshProfileId(tab.profileId)) return sshHostLabel(tab.profileId);
  const cwd = tabLiveCwd(tab);
  if (cwd && !isHomePath(cwd)) return shortCwd(cwd);
  const prof = (config().profiles || []).find((p) => p.id === tab.profileId);
  return prof?.name || tab.title || shortCwd(cwd) || "Shell";
}

function hostTarget(h: SshHost): string {
  if (h.sshConfigAlias) return `${h.sshConfigAlias} · ~/.ssh/config`;
  const user = h.user ? `${h.user}@` : "";
  const port = h.port && h.port !== 22 ? `:${h.port}` : "";
  return `${user}${h.host}${port}`;
}

function sshTabTarget(tab: TabModel): string {
  const host = sshHostById(tab.profileId.slice(4));
  return host ? hostTarget(host) : "SSH";
}

function paneLabel(row: LeafRow): string {
  const m = metas()[row.leaf.sessionId];
  if (isSshProfileId(row.leaf.profileId)) return sshHostLabel(row.leaf.profileId);
  const cwd = (m && m.cwd) || row.leaf.cwd || row.tab.cwd || "";
  if (cwd && !isHomePath(cwd)) return shortCwd(cwd);
  return (m && m.title) || row.tab.title || shortCwd(cwd) || "Shell";
}

function paneTooltip(row: LeafRow): string {
  const m = metas()[row.leaf.sessionId];
  if (isSshProfileId(row.leaf.profileId)) {
    return `聚焦窗格 ${sshHostLabel(row.leaf.profileId)} · ${sshTabTarget(row.tab)}`;
  }
  const detail = (m && m.cwd) || row.leaf.cwd || row.tab.cwd || "";
  return detail ? `聚焦窗格 ${paneLabel(row)} · ${detail}` : `聚焦窗格 ${paneLabel(row)}`;
}

function paneRunning(row: LeafRow): boolean {
  const m = metas()[row.leaf.sessionId];
  return !!(m && m.exists && m.running);
}

interface HostGroup {
  group: string;
  hosts: SshHost[];
}

function groupedHosts(): HostGroup[] {
  const map = new Map<string, SshHost[]>();
  for (const h of sshHosts()) {
    const g = (h.group || "").trim() || "未分组";
    const list = map.get(g);
    if (list) list.push(h);
    else map.set(g, [h]);
  }
  return Array.from(map.entries()).map(([group, hosts]) => ({ group, hosts }));
}

function SidebarTabRow(props: { tab: TabModel }) {
  const active = () => activeTabKey() === props.tab.key;
  const ssh = () => isSshProfileId(props.tab.profileId);
  const tooltip = () => {
    if (ssh()) return `切换到标签 ${tabLabel(props.tab)} · ${sshTabTarget(props.tab)}`;
    const cwd = tabLiveCwd(props.tab);
    return cwd ? `切换到标签 ${tabLabel(props.tab)} · ${cwd}` : `切换到标签 ${tabLabel(props.tab)}`;
  };
  return (
    <Button
      testID={`sidebar-tab-${props.tab.key}`}
      accessibilityLabel={`切换到标签 ${tabLabel(props.tab)}`}
      tooltip={tip(tooltip())}
      onPress={() => selectTab(props.tab.key)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 32,
        borderRadius: 6,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: active() ? materialColor(ui().accentSoft, 0.78) : "transparent",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <Icon
        name={tabIconName(props.tab)}
        size={13}
        color={active() ? ui().accent : ui().textMuted}
        style={{ marginRight: 7 }}
      />
      <Text
        style={{
          flex: 1,
          numberOfLines: 1,
          fontSize: 12,
          fontWeight: active() ? "600" : "500",
          color: active() ? ui().text : ui().textSecondary,
        }}
      >
        {tabLabel(props.tab)}
      </Text>
    </Button>
  );
}

function SidebarPaneRow(props: { leaf: LeafNode; tab: TabModel }) {
  const row = (): LeafRow => ({ leaf: props.leaf, tab: props.tab });
  const active = () => activeTabKey() === props.tab.key && props.tab.activePaneId === props.leaf.paneId;
  const running = () => paneRunning(row());
  return (
    <Button
      testID={`sidebar-pane-${props.leaf.paneId}`}
      accessibilityLabel={`聚焦窗格 ${paneLabel(row())}`}
      tooltip={tip(paneTooltip(row()))}
      onPress={() => focusPane(props.tab.key, props.leaf.paneId)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 26,
        borderRadius: 5,
        marginLeft: 18,
        marginTop: 1,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: active() ? materialColor(ui().accentSoft, 0.42) : "transparent",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 5,
          height: 5,
          borderRadius: 2.5,
          marginRight: 7,
          backgroundColor: running() ? ui().success : ui().textMuted,
          opacity: running() ? 1 : 0.55,
          flexShrink: 0,
        }}
      />
      <Text
        style={{
          flex: 1,
          numberOfLines: 1,
          fontSize: 11,
          fontWeight: active() ? "600" : "400",
          color: active() ? ui().text : ui().textSecondary,
        }}
      >
        {paneLabel(row())}
      </Text>
    </Button>
  );
}

function SidebarHostRow(props: { host: SshHost }) {
  const label = () => props.host.name || props.host.sshConfigAlias || (props.host.user ? `${props.host.user}@${props.host.host}` : props.host.host);
  const tooltip = () => {
    const target = hostTarget(props.host);
    return props.host.note ? `${props.host.note} · ${target}` : `连接到 ${target}`;
  };
  return (
    <Button
      testID={`sidebar-ssh-${props.host.id}`}
      accessibilityLabel={`连接 SSH 主机 ${label()}`}
      tooltip={tip(tooltip())}
      onPress={() => newTab("ssh:" + props.host.id)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 30,
        borderRadius: 6,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <Icon name="server" size={13} color={ui().textMuted} style={{ marginRight: 7 }} />
      <Text style={{ flex: 1, numberOfLines: 1, fontSize: 12, fontWeight: "500", color: ui().textSecondary }}>
        {label()}
      </Text>
    </Button>
  );
}

export function Sidebar() {
  const sshAvailable = () => sshStateSnapshot().available;
  const groups = () => groupedHosts();
  return (
    <View
      testID="sidebar"
      style={{
        width: 208,
        flexShrink: 0,
        alignSelf: "stretch",
        flexDirection: "column",
        backgroundColor: materialColor(ui().surface, 0.82),
        borderRightWidth: 1,
        borderRightColor: ui().border,
        paddingTop: 4,
        paddingBottom: 8,
        paddingLeft: 6,
        paddingRight: 6,
        minHeight: 0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", height: 26, marginBottom: 2 }}>
        <Button
          testID="sidebar-close"
          accessibilityLabel="隐藏侧栏"
          tooltip={tip("隐藏侧栏（Ctrl+Shift+B）")}
          onPress={() => toggleSidebar()}
          hoverStyle={{ backgroundColor: ui().hover }}
          activeStyle={{ opacity: 0.8 }}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
          style={{ width: 24, height: 24, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
        >
          <Icon name="panel-left" size={13} color={ui().textMuted} />
        </Button>
      </View>

      <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
        {tabs().length === 0 ? (
          <Text style={{ fontSize: 11, color: ui().textMuted, paddingLeft: 6, paddingTop: 4 }}>
            暂无终端会话
          </Text>
        ) : null}
        <Each of={tabs()} key={(t) => t.key}>
          {(item) => (
            <View style={{ flexDirection: "column", flexShrink: 0 }}>
              <SidebarTabRow tab={item()} />
              <Each of={tabLeaves(item())} key={(r) => r.leaf.paneId}>
                {(row) => <SidebarPaneRow leaf={row().leaf} tab={item()} />}
              </Each>
            </View>
          )}
        </Each>

        <View style={{ height: 1, backgroundColor: ui().border, marginTop: 8, marginBottom: 6, flexShrink: 0 }} />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 6, paddingRight: 0, marginBottom: 2 }}>
          <Text style={{ fontSize: 10, fontWeight: "600", color: ui().textMuted, letterSpacing: 0.4 }}>远程主机</Text>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Button
              testID="sidebar-ssh-quick"
              accessibilityLabel="SSH 快速连接"
              tooltip={tip("SSH 快速连接")}
              onPress={() => openSshQuickConnect()}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.8 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
              style={{ width: 22, height: 22, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <Icon name="plus" size={12} color={ui().textSecondary} />
            </Button>
            <Button
              testID="sidebar-ssh-manage"
              accessibilityLabel="管理 SSH 主机"
              tooltip={tip("管理 SSH 主机")}
              onPress={() => openSettings("ssh")}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.8 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
              style={{ width: 22, height: 22, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <Icon name="settings" size={12} color={ui().textMuted} />
            </Button>
          </View>
        </View>

        {!sshAvailable() ? (
          <Text style={{ fontSize: 10, color: ui().warning, paddingLeft: 6, paddingRight: 4, lineHeight: 15, marginBottom: 2 }}>
            未检测到 OpenSSH（ssh.exe）
          </Text>
        ) : null}

        {sshHosts().length === 0 ? (
          <View style={{ paddingLeft: 6, paddingRight: 4, paddingTop: 2 }}>
            <Text style={{ fontSize: 11, color: ui().textMuted, lineHeight: 16 }}>
              未配置 SSH 主机
            </Text>
            <Button
              testID="sidebar-ssh-empty-add"
              onPress={() => openSettings("ssh")}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.82 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
              style={{
                marginTop: 4,
                height: 26,
                alignSelf: "flex-start",
                paddingLeft: 4,
                paddingRight: 8,
                borderRadius: 5,
                flexDirection: "row",
                alignItems: "center",
                cursor: "pointer",
              }}
            >
              <Icon name="plus" size={12} color={ui().textSecondary} style={{ marginRight: 4 }} />
              <Text style={{ fontSize: 11, color: ui().textSecondary, fontWeight: "500" }}>添加主机</Text>
            </Button>
          </View>
        ) : (
          <Each of={groups()} key={(g) => g.group}>
            {(grp) => (
              <View style={{ flexDirection: "column", flexShrink: 0 }}>
                {groups().length > 1 ? (
                  <Text style={{ fontSize: 10, color: ui().textMuted, paddingLeft: 6, marginTop: 4, marginBottom: 1 }}>
                    {grp().group}
                  </Text>
                ) : null}
                <Each of={grp().hosts} key={(h) => h.id}>
                  {(host) => <SidebarHostRow host={host()} />}
                </Each>
              </View>
            )}
          </Each>
        )}
      </View>
    </View>
  );
}

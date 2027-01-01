import { Text, View } from "nsh";
import { Button } from "nsh/base";
import type { LeafNode, SshHost, TabModel, TreeNode } from "./types";
import { collectLeaves, shortCwd } from "./types";
import {
  activeTabKey,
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
import { materialColor, tip, withAlpha } from "./ui";

interface LeafRow {
  leaf: LeafNode;
  tab: TabModel;
  /** 1 for the first-level leaf of a multi-pane tab; 0 for single-pane tabs. */
  indent: number;
}

function tabLeaves(tab: TabModel): LeafRow[] {
  const leaves = collectLeaves(tab.tree);
  if (leaves.length <= 1) return [];
  return leaves.map((leaf) => ({ leaf, tab, indent: 1 }));
}

function paneTitle(row: LeafRow): string {
  const m = metas()[row.leaf.sessionId];
  if (isSshProfileId(row.leaf.profileId)) return sshHostLabel(row.leaf.profileId);
  if (m && m.title) return m.title;
  const cwd = (m && m.cwd) || row.leaf.cwd || row.tab.cwd;
  return cwd ? shortCwd(cwd) : row.tab.title || "Shell";
}

function paneSubtitle(row: LeafRow): string {
  const m = metas()[row.leaf.sessionId];
  if (isSshProfileId(row.leaf.profileId)) {
    const host = sshHostLabel(row.leaf.profileId);
    if (m && m.cwd) return `${host} · ${m.cwd}`;
    return "SSH";
  }
  const cwd = (m && m.cwd) || row.leaf.cwd || "";
  if (cwd) return shortCwd(cwd);
  return m && m.exists && !m.running ? "已退出" : "";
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

function hostTarget(h: SshHost): string {
  if (h.sshConfigAlias) return `${h.sshConfigAlias} · ~/.ssh/config`;
  const user = h.user ? `${h.user}@` : "";
  const port = h.port && h.port !== 22 ? `:${h.port}` : "";
  return `${user}${h.host}${port}`;
}

function SidebarTabRow(props: { tab: TabModel }) {
  const active = () => activeTabKey() === props.tab.key;
  const ssh = () => isSshProfileId(props.tab.profileId);
  const label = () => {
    if (ssh()) return sshHostLabel(props.tab.profileId);
    return props.tab.title || shortCwd(props.tab.cwd) || "Shell";
  };
  const subtitle = () => {
    if (ssh()) {
      const host = sshHostById(props.tab.profileId.slice(4));
      return host ? hostTarget(host) : "SSH";
    }
    // Prefer the live working directory reported by the shell when present.
    const leaf = collectLeaves(props.tab.tree)[0];
    const m = leaf ? metas()[leaf.sessionId] : undefined;
    const cwd = (m && m.cwd) || props.tab.cwd || "";
    return cwd ? shortCwd(cwd) : "";
  };
  return (
    <Button
      testID={`sidebar-tab-${props.tab.key}`}
      accessibilityLabel={`切换到标签 ${label()}`}
      onPress={() => selectTab(props.tab.key)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 46,
        borderRadius: 7,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: active() ? materialColor(ui().accentSoft, 0.82) : "transparent",
        borderWidth: 1,
        borderColor: active() ? withAlpha(ui().accent, 0.36) : "transparent",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 3,
          height: 20,
          borderRadius: 2,
          marginRight: 7,
          backgroundColor: active() ? ui().accent : "transparent",
          flexShrink: 0,
        }}
      />
      <Icon name={ssh() ? "server" : "terminal"} size={14} color={active() ? ui().accent : ui().textMuted} style={{ marginRight: 7 }} />
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column" }}>
        <Text
          style={{
            numberOfLines: 1,
            fontSize: 12,
            fontWeight: active() ? "600" : "500",
            color: active() ? ui().text : ui().textSecondary,
          }}
        >
          {label()}
        </Text>
        {subtitle() ? (
          <Text style={{ numberOfLines: 1, fontSize: 10, color: ui().textMuted, marginTop: 1 }}>
            {subtitle()}
          </Text>
        ) : null}
      </View>
    </Button>
  );
}

function SidebarPaneRow(props: { leaf: LeafNode; tab: TabModel }) {
  const row = (): LeafRow => ({ leaf: props.leaf, tab: props.tab, indent: 1 });
  const active = () => activeTabKey() === props.tab.key && props.tab.activePaneId === props.leaf.paneId;
  const ssh = () => isSshProfileId(props.leaf.profileId);
  const running = () => paneRunning(row());
  return (
    <Button
      testID={`sidebar-pane-${props.leaf.paneId}`}
      accessibilityLabel={`聚焦窗格 ${paneTitle(row())}`}
      onPress={() => focusPane(props.tab.key, props.leaf.paneId)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 30,
        borderRadius: 6,
        marginLeft: 18,
        marginTop: 1,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: active() ? materialColor(ui().surfaceAlt, 0.82) : "transparent",
        borderWidth: 1,
        borderColor: active() ? ui().border : "transparent",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          marginRight: 7,
          backgroundColor: running() ? ui().success : ui().textMuted,
          opacity: running() ? 1 : 0.6,
          flexShrink: 0,
        }}
      />
      <Icon name={ssh() ? "server" : "terminal"} size={12} color={active() ? ui().accent : ui().textMuted} style={{ marginRight: 6 }} />
      <Text
        style={{
          numberOfLines: 1,
          flex: 1,
          fontSize: 11,
          fontWeight: active() ? "600" : "400",
          color: active() ? ui().text : ui().textSecondary,
        }}
      >
        {paneTitle(row())}
      </Text>
      {paneSubtitle(row()) && !ssh() ? (
        <Text style={{ numberOfLines: 1, fontSize: 10, color: ui().textMuted, marginLeft: 6, maxWidth: 76 }}>
          {paneSubtitle(row())}
        </Text>
      ) : null}
    </Button>
  );
}

function SidebarHostRow(props: { host: SshHost }) {
  const label = () => props.host.name || props.host.sshConfigAlias || (props.host.user ? `${props.host.user}@${props.host.host}` : props.host.host);
  return (
    <Button
      testID={`sidebar-ssh-${props.host.id}`}
      accessibilityLabel={`连接 SSH 主机 ${label()}`}
      tooltip={tip(props.host.note || `连接到 ${hostTarget(props.host)}`)}
      onPress={() => newTab("ssh:" + props.host.id)}
      hoverStyle={{ backgroundColor: materialColor(ui().hover, 0.72) }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -2 }}
      style={{
        height: 42,
        borderRadius: 7,
        paddingLeft: 8,
        paddingRight: 8,
        flexDirection: "row",
        alignItems: "center",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <Icon name="server" size={14} color={ui().accent} style={{ marginRight: 8 }} />
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column" }}>
        <Text style={{ numberOfLines: 1, fontSize: 12, fontWeight: "500", color: ui().text }}>{label()}</Text>
        <Text style={{ numberOfLines: 1, fontSize: 10, color: ui().textMuted, marginTop: 1 }}>{hostTarget(props.host)}</Text>
      </View>
    </Button>
  );
}

function SectionTitle(props: { title: string; actionLabel?: string; actionTestId?: string; onAction?: () => void; actionIcon?: "plus" | "settings" }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 6, paddingRight: 4, marginBottom: 4, marginTop: 2 }}>
      <Text style={{ fontSize: 10, fontWeight: "700", color: ui().textMuted, letterSpacing: 0.6 }}>{props.title}</Text>
      {props.actionLabel && props.onAction ? (
        <Button
          testID={props.actionTestId}
          accessibilityLabel={props.actionLabel}
          tooltip={tip(props.actionLabel)}
          onPress={props.onAction}
          hoverStyle={{ backgroundColor: ui().hover }}
          activeStyle={{ opacity: 0.8 }}
          focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
          style={{
            height: 22,
            paddingLeft: 6,
            paddingRight: 6,
            borderRadius: 5,
            flexDirection: "row",
            alignItems: "center",
            cursor: "pointer",
          }}
        >
          <Icon name={props.actionIcon || "plus"} size={12} color={ui().textSecondary} />
        </Button>
      ) : null}
    </View>
  );
}

export function Sidebar() {
  const sshAvailable = () => sshStateSnapshot().available;
  return (
    <View
      testID="sidebar"
      style={{
        width: 232,
        flexShrink: 0,
        alignSelf: "stretch",
        flexDirection: "column",
        backgroundColor: materialColor(ui().surface, 0.82),
        borderRightWidth: 1,
        borderRightColor: ui().border,
        paddingTop: 8,
        paddingBottom: 8,
        paddingLeft: 8,
        paddingRight: 8,
        minHeight: 0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 6, paddingRight: 2, marginBottom: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: "700", color: ui().textSecondary }}>工作区</Text>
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
        <SectionTitle title="标签与分屏" />
        {tabs().length === 0 ? (
          <Text style={{ fontSize: 11, color: ui().textMuted, paddingLeft: 6, paddingTop: 4, paddingBottom: 8 }}>
            当前窗口没有终端会话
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

        <View style={{ height: 1, backgroundColor: ui().border, marginTop: 10, marginBottom: 10, flexShrink: 0 }} />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 6, paddingRight: 2, marginBottom: 4 }}>
          <Text style={{ fontSize: 10, fontWeight: "700", color: ui().textMuted, letterSpacing: 0.6 }}>远程主机</Text>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Button
              testID="sidebar-ssh-quick"
              accessibilityLabel="SSH 快速连接"
              tooltip={tip("SSH 快速连接")}
              onPress={() => openSshQuickConnect()}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.8 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
              style={{ width: 24, height: 22, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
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
              style={{ width: 24, height: 22, borderRadius: 5, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            >
              <Icon name="settings" size={12} color={ui().textMuted} />
            </Button>
          </View>
        </View>

        {!sshAvailable() ? (
          <Text style={{ fontSize: 10, color: ui().warning, paddingLeft: 6, paddingRight: 4, lineHeight: 15, marginBottom: 4 }}>
            未检测到系统 OpenSSH（ssh.exe），启用「OpenSSH 客户端」后可用
          </Text>
        ) : null}

        {sshHosts().length === 0 ? (
          <View style={{ paddingLeft: 6, paddingRight: 4, paddingTop: 4 }}>
            <Text style={{ fontSize: 11, color: ui().textMuted, lineHeight: 17 }}>
              还没有保存 SSH 主机。可快速连接，或导入 ~/.ssh/config。
            </Text>
            <Button
              testID="sidebar-ssh-empty-add"
              onPress={() => openSettings("ssh")}
              hoverStyle={{ backgroundColor: ui().hover }}
              activeStyle={{ opacity: 0.82 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.65), outlineOffset: -1 }}
              style={{
                marginTop: 8,
                height: 26,
                alignSelf: "flex-start",
                paddingLeft: 9,
                paddingRight: 9,
                borderRadius: 6,
                flexDirection: "row",
                alignItems: "center",
                borderWidth: 1,
                borderColor: ui().border,
                backgroundColor: materialColor(ui().surfaceAlt, 0.8),
                cursor: "pointer",
              }}
            >
              <Icon name="server" size={12} color={ui().textSecondary} style={{ marginRight: 5 }} />
              <Text style={{ fontSize: 11, color: ui().text, fontWeight: "500" }}>添加主机</Text>
            </Button>
          </View>
        ) : (
          <Each of={groupedHosts()} key={(g) => g.group}>
            {(grp) => (
              <View style={{ flexDirection: "column", flexShrink: 0 }}>
                <Text style={{ fontSize: 10, color: ui().textMuted, paddingLeft: 6, marginTop: 5, marginBottom: 2 }}>
                  {grp().group} · {grp().hosts.length}
                </Text>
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

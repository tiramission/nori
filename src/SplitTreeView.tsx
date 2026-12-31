import { View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Term } from "nori-native";
import type { TreeNode } from "./types";
import { clamp } from "./types";
import { tabs, persistWorkspace, updateTabTreeSilent } from "./store";
import { PaneView } from "./PaneView";

function treeOfTab(tabKey: string): TreeNode | null {
  const t = tabs().find((x) => x.key === tabKey);
  return t ? t.tree : null;
}

function activePaneOf(tabKey: string): string {
  return tabs().find((x) => x.key === tabKey)?.activePaneId ?? "";
}

export function SplitTreeView(props: { tabKey: string; isActiveTab: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, position: "relative" }}>
      <If when={treeOfTab(props.tabKey) !== null}>
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => treeOfTab(props.tabKey)!}
          isActiveTab={props.isActiveTab}
        />
      </If>
    </View>
  );
}

function NodeSlot(props: { tabKey: string; getNode: () => TreeNode; isActiveTab: boolean }) {
  const isLeaf = () => props.getNode().type === "leaf";
  return (
    <If
      when={isLeaf()}
      else={
        <SplitBranchNode
          tabKey={props.tabKey}
          getNode={() => props.getNode() as Extract<TreeNode, { type: "split" }>}
          isActiveTab={props.isActiveTab}
        />
      }
    >
      <LeafNodeSlot
        tabKey={props.tabKey}
        getNode={() => props.getNode() as Extract<TreeNode, { type: "leaf" }>}
        isActiveTab={props.isActiveTab}
      />
    </If>
  );
}

function LeafNodeSlot(props: {
  tabKey: string;
  getNode: () => Extract<TreeNode, { type: "leaf" }>;
  isActiveTab: boolean;
}) {
  return (
    <View style={{ flex: 1, width: "100%", height: "100%", minWidth: 0, minHeight: 0, padding: 4 }}>
      <PaneView
        tabKey={props.tabKey}
        pane={props.getNode()}
        isFocused={activePaneOf(props.tabKey) === props.getNode().paneId}
        isActiveTab={props.isActiveTab}
      />
    </View>
  );
}

/**
 * Split branch backed by NSH's native ResizablePanelGroup: its handle band claims
 * pointer touches on start (unlike plain View touch handlers, which never win mouse
 * capture) and drags panels frame-by-frame in core. Both panels receive proportional
 * `size` weights summing to 1000 so any container size yields the exact saved ratio.
 */
function SplitBranchNode(props: {
  tabKey: string;
  getNode: () => Extract<TreeNode, { type: "split" }>;
  isActiveTab: boolean;
}) {
  const isRow = () => props.getNode().dir === "row";
  const ratio = () => clamp(props.getNode().ratio, 0.15, 0.85);

  const applyRatio = (nextRatioRaw: number) => {
    const nextRatio = clamp(nextRatioRaw, 0.15, 0.85);
    const tab = tabs().find((t) => t.key === props.tabKey);
    if (!tab || !tab.tree || typeof tab.tree !== "object") return;
    try {
      const currentNode = JSON.parse(JSON.stringify(props.getNode())) as Extract<TreeNode, { type: "split" }>;
      if (!currentNode || currentNode.type !== "split") return;
      const changed = Math.abs((currentNode.ratio || 0.5) - nextRatio) > 0.0005;
      if (changed) {
        const nextJson = Term.splitTreeRatio(JSON.stringify(tab.tree), currentNode.id, nextRatio);
        const parsed = JSON.parse(nextJson) as TreeNode;
        if (parsed && parsed.type) updateTabTreeSilent(props.tabKey, parsed);
      }
      persistWorkspace(true);
    } catch {
      // Ignore transient parse/write errors during rapid drag reporting.
    }
  };

  return (
    <ResizablePanelGroup
      axis={isRow() ? "horizontal" : "vertical"}
      handleAccessibilityLabel={`拖动调整分屏 ${props.getNode().id}`}
      handleClass="bg-border group-hover:bg-accent group-active:bg-accent group-focus-visible:bg-accent"
      handleThumbClass="h-5 w-[3px] rounded-full bg-accent opacity-0 group-hover:opacity-80 group-active:opacity-100 transition"
      onResize={(e) => {
        const s = e.sizes;
        if (!s || s.length < 2) return;
        const sum = s[0] + s[1];
        if (!(sum > 0)) return;
        applyRatio(s[0] / sum);
      }}
      style={{ flex: 1, width: "100%", height: "100%", minWidth: 0, minHeight: 0 }}
    >
      <ResizablePanel size={ratio() * 1000} minSize={56}>
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => props.getNode().first}
          isActiveTab={props.isActiveTab}
        />
      </ResizablePanel>
      <ResizablePanel size={(1 - ratio()) * 1000} minSize={56}>
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => props.getNode().second}
          isActiveTab={props.isActiveTab}
        />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

import { View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Term } from "nori-native";
import type { TreeNode } from "./types";
import { clamp } from "./types";
import { tabs, persistWorkspace, updateTabTreeSilent } from "./store";
import { PaneView } from "./PaneView";

type LeafTreeNode = Extract<TreeNode, { type: "leaf" }>;
type SplitTreeNode = Extract<TreeNode, { type: "split" }>;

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
          getNode={() => treeOfTab(props.tabKey)}
          isActiveTab={props.isActiveTab}
        />
      </If>
    </View>
  );
}

interface NodeSlotProps {
  tabKey: string;
  getNode: () => TreeNode | null;
  isActiveTab: boolean;
}

function asLeaf(node: TreeNode | null): LeafTreeNode | null {
  return node && node.type === "leaf" ? node : null;
}

function asSplit(node: TreeNode | null): SplitTreeNode | null {
  return node && node.type === "split" ? node : null;
}

function NodeSlot(props: NodeSlotProps) {
  const isLeaf = () => props.getNode()?.type === "leaf";
  return (
    <If when={props.getNode() !== null}>
      <If
        when={isLeaf()}
        else={
          <SplitBranchNode
            tabKey={props.tabKey}
            getNode={() => asSplit(props.getNode())}
            isActiveTab={props.isActiveTab}
          />
        }
      >
        <LeafNodeSlot
          tabKey={props.tabKey}
          getNode={() => asLeaf(props.getNode())}
          isActiveTab={props.isActiveTab}
        />
      </If>
    </If>
  );
}

function LeafNodeSlot(props: {
  tabKey: string;
  getNode: () => LeafTreeNode | null;
  isActiveTab: boolean;
}) {
  // Keep the last live leaf for transient layout/callback reads while the tab is being
  // moved to another window; the node itself is already gone from this window's tree.
  let lastLeaf = asLeaf(props.getNode());
  const leaf = (): LeafTreeNode | null => {
    const n = props.getNode();
    if (n) lastLeaf = n;
    return lastLeaf;
  };
  return (
    <View style={{ flex: 1, width: "100%", height: "100%", minWidth: 0, minHeight: 0, padding: 4 }}>
      <PaneView
        tabKey={props.tabKey}
        pane={leaf() as LeafTreeNode}
        isFocused={activePaneOf(props.tabKey) === (leaf()?.paneId ?? "\u0000")}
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
  getNode: () => SplitTreeNode | null;
  isActiveTab: boolean;
}) {
  const isRow = () => props.getNode()?.dir === "row";
  const ratio = () => clamp(props.getNode()?.ratio ?? 0.5, 0.15, 0.85);

  const applyRatio = (nextRatioRaw: number) => {
    const nextRatio = clamp(nextRatioRaw, 0.15, 0.85);
    const tab = tabs().find((t) => t.key === props.tabKey);
    const currentNode = props.getNode();
    if (!tab || !tab.tree || !currentNode || currentNode.type !== "split") return;
    try {
      if (Math.abs((currentNode.ratio || 0.5) - nextRatio) > 0.0005) {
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
      handleAccessibilityLabel={`拖动调整分屏 ${props.getNode()?.id ?? ""}`}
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
          getNode={() => props.getNode()?.first ?? null}
          isActiveTab={props.isActiveTab}
        />
      </ResizablePanel>
      <ResizablePanel size={(1 - ratio()) * 1000} minSize={56}>
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => props.getNode()?.second ?? null}
          isActiveTab={props.isActiveTab}
        />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

import { signal, View } from "nsh";
import { Term } from "nori-native";
import type { TreeNode } from "./types";
import { clamp } from "./types";
import { tabs, ui as uiSig, persistWorkspace, updateTabTreeSilent } from "./store";
import { PaneView } from "./PaneView";

const U = () => uiSig();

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

function LeafNodeSlot(props: { tabKey: string; getNode: () => Extract<TreeNode, { type: "leaf" }>; isActiveTab: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 3 }}>
      <PaneView
        tabKey={props.tabKey}
        pane={props.getNode()}
        isFocused={activePaneOf(props.tabKey) === props.getNode().paneId}
        isActiveTab={props.isActiveTab}
      />
    </View>
  );
}

function SplitBranchNode(props: {
  tabKey: string;
  getNode: () => Extract<TreeNode, { type: "split" }>;
  isActiveTab: boolean;
}) {
  const dims = { w: 1000, h: 700 };
  const dragState = { active: false, startX: 0, startY: 0, startRatio: 0.5 };
  const dragging = signal<boolean>(false);

  const isRow = () => props.getNode().dir === "row";

  const applyDrag = (pageX: number, pageY: number) => {
    const r = isRow();
    const totalPx = Math.max(80, (r ? dims.w : dims.h) - 7);
    const delta = r ? pageX - dragState.startX : pageY - dragState.startY;
    const nextRatio = clamp(dragState.startRatio + delta / totalPx, 0.15, 0.85);
    const tab = tabs().find((t) => t.key === props.tabKey);
    if (!tab) return;
    try {
      const nextJson = Term.splitTreeRatio(JSON.stringify(tab.tree), props.getNode().id, nextRatio);
      const parsed = JSON.parse(nextJson) as TreeNode;
      if (parsed && parsed.type) updateTabTreeSilent(props.tabKey, parsed);
    } catch {
      // Ignore transient drag parse failures.
    }
  };

  const endDrag = () => {
    if (dragState.active) {
      dragState.active = false;
      dragging.set(false);
      persistWorkspace(true);
    }
  };

  return (
    <View
      onLayout={(e) => {
        dims.w = Math.max(80, e.bounds.size.width);
        dims.h = Math.max(80, e.bounds.size.height);
      }}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        flexDirection: isRow() ? "row" : "column",
      }}
    >
      <View
        style={{
          flex: props.getNode().ratio,
          flexBasis: 0,
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => props.getNode().first}
          isActiveTab={props.isActiveTab}
        />
      </View>

      <View
        testID={`split-divider-${props.getNode().id}`}
        onTouchStart={(e) => {
          dragState.startX = e.pageX;
          dragState.startY = e.pageY;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          dragState.active = true;
          dragState.startX = e.pageX;
          dragState.startY = e.pageY;
          dragState.startRatio = props.getNode().ratio;
          dragging.set(true);
        }}
        onResponderMove={(e) => {
          if (dragState.active) applyDrag(e.pageX, e.pageY);
        }}
        onResponderRelease={endDrag}
        onResponderEnd={endDrag}
        onResponderTerminate={() => {
          dragState.active = false;
          dragging.set(false);
        }}
        onPressUp={endDrag}
        hoverStyle={{ backgroundColor: U().accentSoft }}
        style={{
          width: isRow() ? 7 : "100%",
          height: isRow() ? "100%" : 7,
          flexShrink: 0,
          backgroundColor: dragging() ? U().accentSoft : U().bg,
          cursor: isRow() ? "ew-resize" : "ns-resize",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: isRow() ? 2 : 30,
            height: isRow() ? 30 : 2,
            borderRadius: 1,
            backgroundColor: dragging() ? U().accent : U().border,
          }}
        />
      </View>

      <View
        style={{
          flex: 1 - props.getNode().ratio,
          flexBasis: 0,
          minWidth: 0,
          minHeight: 0,
        }}
      >
        <NodeSlot
          tabKey={props.tabKey}
          getNode={() => props.getNode().second}
          isActiveTab={props.isActiveTab}
        />
      </View>
    </View>
  );
}

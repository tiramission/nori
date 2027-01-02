import { effect, signal, Text, View } from "nsh";
import type { GestureResponderEvent, KeyEvent, MouseEvent, PressEvent, ViewRef, WheelEvent } from "nsh";
import { Button } from "nsh/base";
import { homedir } from "os";
import { Term, TerminalSurface } from "nori-native";
import type { LeafNode, MetaInfo } from "./types";
import { clamp } from "./types";
import { Btn, materialColor, tip, withAlpha } from "./ui";
import { Icon } from "./Icon";
import { openPopupMenu } from "./menu";
import {
  activeTab,
  closePaneNow,
  commandOpen,
  confirmClose,
  config,
  copySelection,
  focusDirection,
  focusNonce,
  focusPane,
  imeState,
  cancelPendingPaste,
  pasteGuard,
  setImeComposition,
  isAppShortcutEvent,
  linkConfirm,
  requestOpenLink,
  toggleFullscreen,
  windowFocused,
  windowFullScreen,
  materialActive,
  materialOverlayOpacity,
  metas,
  pasteClipboard,
  profileFor,
  refreshMetas,
  requestClosePane,
  resolveWorkspaceId,
  restartPane,
  runCommand,
  searchOpen,
  shortcutDisplay,
  splitPane,
  termColors as termColorsSig,
  ui as uiSig,
  viewMode,
} from "./store";

const U = () => uiSig();
const C = () => termColorsSig();

// Breathing room around the Direct2D text canvas inside each pane; mouse and IME coordinates
// are translated by the same offsets so selection, reports and candidate anchoring stay aligned.
const TERM_PAD_L = 12;
const TERM_PAD_R = 4;
const TERM_PAD_T = 10;
const TERM_PAD_B = 8;
const TERM_SCROLLBAR_W = 8;

// NSH delivers named keys in DOM spelling ("ArrowUp", "PageDown", "Enter"); keep both the DOM
// names and the legacy short aliases so navigation keys always reach the PTY encoder.
const SPECIAL_KEYS = new Set([
  "enter", "backspace", "tab", "escape",
  "arrowup", "arrowdown", "arrowleft", "arrowright",
  "up", "down", "left", "right", "home", "end", "pageup", "pagedown", "delete", "insert",
  "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12",
]);

const CAPTURE_KEYS: string[] = (() => {
  const keys = [
    "enter", "shift+enter", "backspace", "shift+backspace", "tab", "shift+tab", "escape",
    "up", "down", "left", "right", "shift+up", "shift+down", "shift+left", "shift+right",
    "home", "end", "pageup", "pagedown", "delete", "insert",
    "ctrl+space", "alt+enter", "ctrl+up", "ctrl+down", "ctrl+shift+up", "ctrl+shift+down",
  ];
  for (let i = 1; i <= 12; i++) keys.push(`f${i}`);
  for (let c = 97; c <= 122; c++) {
    keys.push(`ctrl+${String.fromCharCode(c)}`);
  }
  return keys;
})();

export interface PaneProps {
  tabKey: string;
  pane: LeafNode;
  isFocused: boolean;
  isActiveTab: boolean;
}

export function PaneView(props: PaneProps) {
  const sid = props.pane.sessionId;
  const paneId = props.pane.paneId;

  const localFocus = signal<boolean>(props.isFocused);
  const hoverLink = signal<{ row: number; col: number; url: string; x: number; y: number } | null>(null);
  let lastFocusReported: boolean | null = null;
  const compText = (): string => {
    const st = imeState();
    return st && st.paneId === paneId ? st.text : "";
  };
  const boundsRect = { x: 0, y: 0, w: 0, h: 0 };
  let lastCols = 0;
  let lastRows = 0;
  let draggingSelect = false;
  let dragMoved = false;
  let touchDragging = false;
  let pageOrigin = { x: 0, y: 0 };
  let rootRef: ViewRef | null = null;
  let innerRef: ViewRef | null = null;
  let imeTimer: ReturnType<typeof setTimeout> | undefined;

  const cellSize = (): { cw: number; lh: number } => {
    const fs = config().fontSize || 14;
    const lhMult = config().lineHeight || 1.35;
    // Mirrors compute_metrics() on the native canvas: rows depend only on this formula, so
    // resize immediately after a zoom even before the canvas has repainted new metrics.
    const expectedLh = clamp(Math.round(fs * lhMult), 4, 200);
    try {
      const m = JSON.parse(Term.cellMetricsJson()) as { cellWidth: number; lineHeight: number };
      if (m.cellWidth > 2 && m.lineHeight > 4 && Math.abs(m.lineHeight - expectedLh) <= 0.01) {
        return { cw: m.cellWidth, lh: expectedLh };
      }
    } catch {
      // Fall back to approximate cell size before first canvas measurement.
    }
    return { cw: fs * 0.6, lh: expectedLh };
  };

  const fitGrid = (w: number, h: number) => {
    boundsRect.w = w;
    boundsRect.h = h;
    const usableW = w - TERM_PAD_L - TERM_PAD_R;
    const usableH = h - TERM_PAD_T - TERM_PAD_B;
    if (usableW < 40 || usableH < 20) return;
    const { cw, lh } = cellSize();
    const cols = clamp(Math.floor((usableW - TERM_SCROLLBAR_W) / cw), 2, 500);
    const rows = clamp(Math.floor(usableH / lh), 1, 500);
    if (cols !== lastCols || rows !== lastRows) {
      lastCols = cols;
      lastRows = rows;
      Term.resize(sid, cols, rows);
    }
  };

  const readMeta = (): MetaInfo => {
    const cached = metas()[sid];
    if (cached) return cached;
    try {
      return JSON.parse(Term.metaJson(sid)) as MetaInfo;
    } catch {
      return { exists: true, running: true, exitCode: 0, cols: 80, rows: 24, cursorCol: 0, cursorRow: 0 };
    }
  };

  const isImeOwner = (): boolean =>
    props.isFocused &&
    props.isActiveTab &&
    viewMode() === "terminal" &&
    !commandOpen() &&
    !searchOpen() &&
    !confirmClose() &&
    !linkConfirm();

  const updateImePosition = () => {
    if (!innerRef) return;
    if (!isImeOwner()) return;
    innerRef.measure().then((m) => {
      if (!m) return;
      if (!isImeOwner()) return;
      const meta = readMeta();
      const { cw, lh } = cellSize();
      const col = Math.min(meta.cols ?? 100, Math.max(0, meta.cursorCol ?? 0));
      const row = Math.min(meta.rows ?? 24, Math.max(0, meta.cursorRow ?? 0));
      // innerRef is the padded terminal host; its page origin is the border-box origin, so the
      // first cell sits one terminal padding inside it. NSH reports root-view layout points;
      // the native side converts them to physical client pixels for the foreground window's DPI.
      const cx = m.pagePosition.x + TERM_PAD_L + col * cw;
      const cy = m.pagePosition.y + TERM_PAD_T + row * lh;
      Term.setImeCursorPos(cx, cy, cw, lh);
    }).catch(() => {});
  };

  const scheduleImeUpdate = () => {
    if (imeTimer) clearTimeout(imeTimer);
    imeTimer = setTimeout(() => updateImePosition(), 35);
  };

  // React to focus changes and explicit focus requests from store actions.
  effect(() => {
    const f = focusNonce();
    void f;
    const shouldFocus =
      props.isFocused &&
      props.isActiveTab &&
      viewMode() === "terminal" &&
      !commandOpen() &&
      !searchOpen() &&
      !confirmClose() &&
      !linkConfirm() &&
      windowFocused();
    // Defer signal write outside the synchronous effect pass (NSH reactive graph rule).
    const t = setTimeout(() => {
      localFocus.set(shouldFocus);
      if (shouldFocus) {
        (innerRef ?? rootRef)?.focus();
        scheduleImeUpdate();
      }
      if (lastFocusReported !== shouldFocus) {
        lastFocusReported = shouldFocus;
        try {
          Term.setSessionFocus(sid, shouldFocus);
        } catch {
          // Session closed or bridge unavailable.
        }
      }
    }, shouldFocus ? 10 : 0);
    return () => clearTimeout(t);
  });

  // Keep IME candidate anchor following cursor as it moves in the focused pane.
  effect(() => {
    if (!props.isFocused || !props.isActiveTab) return;
    const m = metas()[sid];
    if (m) {
      void m.cursorCol;
      void m.cursorRow;
      scheduleImeUpdate();
    }
  });

  // Re-anchor and re-fit when font metrics, fullscreen/mode or layout changes move the cell grid.
  // Changing font size/lineHeight does not resize the outer host, so onLayout alone would keep
  // the old row count and leave blank space at the bottom (or clip rows) after zooming.
  effect(() => {
    void config().fontSize;
    void config().lineHeight;
    void config().fontFamily;
    void windowFullScreen();
    const refit = () => {
      fitGrid(boundsRect.w, boundsRect.h);
      refreshPageOrigin();
      if (props.isFocused && props.isActiveTab) scheduleImeUpdate();
    };
    if (props.isFocused && props.isActiveTab) scheduleImeUpdate();
    // Run once immediately for exact row math, then again after the canvas repaints fresh
    // measured cell metrics (cell width depends on the active font).
    const t0 = setTimeout(refit, 0);
    const t1 = setTimeout(refit, 80);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
    };
  });

  // Re-fit after initial font metrics settle.
  setTimeout(() => {
    fitGrid(boundsRect.w, boundsRect.h);
    refreshPageOrigin();
  }, 350);

  const focusAndSync = () => {
    localFocus.set(true);
    focusPane(props.tabKey, paneId);
    setTimeout(() => (innerRef ?? rootRef)?.focus(), 0);
  };

  // NSH delivers pointer drags both as onMouseMove(pressedButton="left") and as raw mouse-type
  // touch responder events. Touch locations are relative to the hit child (canvas), so keep the
  // host view's page origin from layout measurement and translate page coordinates with it.
  const refreshPageOrigin = () => {
    if (!innerRef) return;
    innerRef.measure().then((m) => {
      if (m) pageOrigin = { x: m.pagePosition.x, y: m.pagePosition.y };
    }).catch(() => {});
  };

  const touchToLocal = (e: { pageX: number; pageY: number; locationX: number; locationY: number }) => {
    if (pageOrigin.x !== 0 || pageOrigin.y !== 0) {
      return { x: e.pageX - pageOrigin.x, y: e.pageY - pageOrigin.y };
    }
    return { x: e.locationX, y: e.locationY };
  };

  const finishSelection = () => {
    if (!draggingSelect) return;
    draggingSelect = false;
    dragMoved = false;
    Term.selectionEnd(sid);
  };

  const posToCell = (x: number, y: number) => {
    const { cw, lh } = cellSize();
    const m = readMeta();
    const col = clamp(Math.floor((x - TERM_PAD_L) / cw), 0, Math.max(0, (m.cols ?? 80) - 1));
    const rowOnScreen = clamp(Math.floor((y - TERM_PAD_T) / lh), 0, Math.max(0, (m.rows ?? 24) - 1));
    const sb = m.scrollbackLen ?? 0;
    const off = m.scrollOffset ?? 0;
    const firstAbsLine = Math.max(0, sb - off);
    return { col, line: Math.max(0, firstAbsLine + rowOnScreen), screenRow: rowOnScreen };
  };

  const handleKeyDown = (e: KeyEvent) => {
    if (!props.isActiveTab) return;
    // Modal close/link confirmations own the keyboard; never leak modal key presses to the shell.
    if (confirmClose() || linkConfirm()) return;
    localFocus.set(true);
    if (e.isComposing || compText()) return;
    const lk0 = e.key.toLowerCase();
    if (windowFullScreen() && lk0 === "escape" && !commandOpen() && !searchOpen()) {
      // Esc exits immersive fullscreen so the terminal stays usable without hidden window chrome.
      toggleFullscreen();
      return;
    }
    const m = e.modifiers;
    const ctrl = m.control && !m.altGraph;
    const alt = m.alt || m.altGraph;
    const shift = m.shift;
    const lk = e.key.toLowerCase();
    const exitedMeta = metas()[sid];
    if (exitedMeta && exitedMeta.exists && !exitedMeta.running && lk === "enter" && !ctrl && !alt) {
      // Matches the exited placeholder copy: Enter restarts the shell.
      restartPane(sid);
      return;
    }

    // Smart Ctrl+C / Ctrl+V
    if (ctrl && !alt && lk === "c") {
      if (config().smartCtrlC && Term.hasSelection(sid)) {
        copySelection(sid);
        return;
      }
      Term.writeKey(sid, "c", e.code, true, false, shift, false);
      return;
    }
    if (ctrl && !alt && lk === "v" && config().smartCtrlV) {
      void pasteClipboard(sid);
      return;
    }
    if (lk === "escape" && pasteGuard()) {
      cancelPendingPaste();
      return;
    }
    if (lk === "escape" && Term.hasSelection(sid)) {
      Term.clearSelection(sid);
      return;
    }

    if (isAppShortcutEvent(e)) return;

    const specialName = e.key.toLowerCase();
    if (SPECIAL_KEYS.has(specialName) || e.key === " ") {
      Term.writeKey(sid, e.key === " " ? "space" : e.key, e.code, ctrl, alt, shift, m.platform);
      return;
    }
    if (ctrl || alt) {
      if (e.key.length === 1 || e.code.startsWith("Key")) {
        Term.writeKey(sid, e.key, e.code, ctrl, alt, shift, m.platform);
      }
    }
  };

  const handleWheel = (e: WheelEvent) => {
    if (!props.isActiveTab) return;
    const { col, screenRow } = posToCell(e.position.x, e.position.y);
    const lines = e.deltaMode === "lines"
      ? Math.max(1, Math.round(Math.abs(e.delta.y) || 1))
      : Math.max(1, Math.round(Math.abs(e.delta.y) / 24));
    const goingUp = e.delta.y < 0;
    if (Term.mouseReportingEnabled(sid) && !e.modifiers.shift) {
      const btn = goingUp ? 64 : 65;
      for (let i = 0; i < Math.min(10, lines); i++) {
        Term.mouseReport(sid, btn, col, screenRow, false, false, e.modifiers.control, e.modifiers.alt, e.modifiers.shift, goingUp ? 1 : -1);
      }
      return;
    }
    Term.scrollLines(sid, goingUp ? lines * 3 : -lines * 3);
  };

  const linkAtCell = (screenRow: number, col: number): string => {
    try {
      const raw = Term.linkAtViewJson(sid, screenRow, col);
      const parsed = JSON.parse(raw) as { url?: string };
      return typeof parsed.url === "string" ? parsed.url : "";
    } catch {
      return "";
    }
  };

  const updateHoverLink = (screenRow: number, col: number, x: number, y: number) => {
    const url = linkAtCell(screenRow, col);
    const cur = hoverLink();
    if (!url) {
      if (cur) hoverLink.set(null);
      return;
    }
    if (!cur || cur.row !== screenRow || cur.col !== col || cur.url !== url || Math.abs(cur.x - x) > 1 || Math.abs(cur.y - y) > 1) {
      hoverLink.set({ row: screenRow, col, url, x, y });
    }
  };

  const handlePressDown = (e: PressEvent) => {
    focusAndSync();
    const m = e.modifiers;
    const { col, line, screenRow } = posToCell(e.position.x, e.position.y);
    // Ctrl+Click on an OSC 8 hyperlink asks for confirmation instead of reaching the TUI or selection.
    if (m.control && !m.alt && !m.shift) {
      const url = linkAtCell(screenRow, col);
      if (url) {
        hoverLink.set(null);
        requestOpenLink(url);
        return;
      }
    }
    if (Term.mouseReportingEnabled(sid) && !m.shift) {
      if (e.clickCount === 1) {
        Term.mouseReport(sid, 0, col, screenRow, false, false, m.control, m.alt, m.shift, 0);
      }
      return;
    }
    if (e.clickCount >= 2) {
      Term.selectWord(sid, line, col);
      draggingSelect = false;
      dragMoved = false;
      touchDragging = false;
      return;
    }
    if (m.shift && Term.hasSelection(sid)) {
      Term.selectionUpdate(sid, line, col);
      Term.selectionEnd(sid);
      draggingSelect = false;
      dragMoved = false;
      return;
    }
    Term.selectionBegin(sid, line, col, m.alt);
    draggingSelect = true;
    dragMoved = false;
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!props.isActiveTab) return;
    // A release outside this view is not reported as onMouseUp: seeing the view again without a
    // pressed button means the drag ended, so finalize the selection instead of extending it.
    if (draggingSelect && e.pressedButton !== "left") {
      finishSelection();
      return;
    }
    const { col, line, screenRow } = posToCell(e.position.x, e.position.y);
    if (!draggingSelect && e.pressedButton !== "left") {
      updateHoverLink(screenRow, col, e.position.x, e.position.y);
    } else {
      hoverLink.set(null);
    }
    if (draggingSelect || e.pressedButton === "left") {
      if (Term.mouseReportingEnabled(sid) && !e.modifiers.shift) {
        Term.mouseReport(sid, 32, col, screenRow, false, true, e.modifiers.control, e.modifiers.alt, e.modifiers.shift, 0);
      } else if (draggingSelect) {
        dragMoved = true;
        Term.selectionUpdate(sid, line, col);
      }
      return;
    }
    if (Term.mouseReportingEnabled(sid)) {
      Term.mouseReport(sid, 35, col, screenRow, false, true, e.modifiers.control, e.modifiers.alt, e.modifiers.shift, 0);
    }
  };

  const handleMouseUp = (e: MouseEvent) => {
    if (Term.mouseReportingEnabled(sid) && !e.modifiers.shift) {
      const { col, screenRow } = posToCell(e.position.x, e.position.y);
      Term.mouseReport(sid, 0, col, screenRow, true, false, e.modifiers.control, e.modifiers.alt, e.modifiers.shift, 0);
    }
    touchDragging = false;
    finishSelection();
  };

  const handleTouchStart = (e: { pointerType: string }) => {
    if (!props.isActiveTab || e.pointerType !== "mouse") return;
    touchDragging = true;
    dragMoved = false;
  };

  const handleTouchMove = (e: GestureResponderEvent) => {
    if (!props.isActiveTab || e.pointerType !== "mouse" || !touchDragging) return;
    if (!draggingSelect) return;
    if (Term.mouseReportingEnabled(sid) && !e.modifiers.shift) return;
    const p = touchToLocal(e);
    const { line, col } = posToCell(p.x, p.y);
    dragMoved = true;
    Term.selectionUpdate(sid, line, col);
  };

  const handleTouchEnd = (e: { pointerType: string }) => {
    if (e.pointerType !== "mouse") return;
    touchDragging = false;
    finishSelection();
  };

  const openContextMenu = (pagePos: { x: number; y: number }) => {
    focusPane(props.tabKey, paneId);
    openPopupMenu({
      kind: "terminal",
      x: pagePos.x,
      y: pagePos.y,
      tabKey: props.tabKey,
      paneId,
      sessionId: sid,
    });
  };

  let paneMenuRef: ViewRef | null = null;

  return (
    <View
      ref={(r: ViewRef | null) => { rootRef = r; }}
      testID={`pane-${paneId}`}
      focusable={true}
      captureKeys={CAPTURE_KEYS}
      onFocus={() => {
        localFocus.set(true);
        focusPane(props.tabKey, paneId);
        scheduleImeUpdate();
      }}
      onBlur={() => localFocus.set(false)}
      style={{
        flex: 1,
        flexDirection: "column",
        backgroundColor: materialActive() ? "transparent" : C().background,
        borderWidth: 1,
        borderColor: props.isFocused ? U().accent : U().border,
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      {/* Compact pane title bar */}
      <View
        style={{
          height: 30,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          // The Quake panel floats over other windows and uses a see-through
          // native backdrop. Keep its header opaque: a translucent header let
          // the main window's hovered close button show through as a second,
          // misaligned X (issue #47). The terminal body below carries the blur.
          backgroundColor: resolveWorkspaceId() === "quake"
            ? U().surfaceAlt
            : materialColor(props.isFocused ? U().surfaceAlt : U().surface, props.isFocused ? 0.78 : 0.72),
          paddingLeft: 10,
          paddingRight: 5,
          borderBottomWidth: 1,
          borderBottomColor: U().border,
          flexShrink: 0,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 }}>
          <Icon name="square-terminal" size={13} color={props.isFocused ? U().accent : U().textMuted} style={{ marginRight: 6 }} />
          <Text
            style={{
              numberOfLines: 1,
              fontSize: 12,
              fontWeight: props.isFocused ? "600" : "400",
              color: props.isFocused ? U().text : U().textSecondary,
              flexShrink: 1,
            }}
          >
            {paneTitleText(sid, props.pane.profileId)}
          </Text>
          {metas()[sid]?.transport === "pipe-fallback" ? (
            <View
              style={{
                height: 17,
                paddingHorizontal: 5,
                borderRadius: 4,
                backgroundColor: withAlpha(U().warning, 0.14),
                marginLeft: 8,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Text style={{ fontSize: 10, color: U().warning }}>管道后备</Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, marginLeft: 6 }}>
          <Button
            testID={`pane-split-right-${paneId}`}
            accessibilityLabel="向右分屏"
            tooltip={tip("向右分屏")}
            onPress={() => { focusPane(props.tabKey, paneId); splitPane("row"); }}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.7 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.65), outlineOffset: -1 }}
            style={{
              width: 24,
              height: 24,
              marginRight: 1,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Icon name="columns-2" size={12} color={U().textSecondary} />
          </Button>
          <Button
            testID={`pane-split-down-${paneId}`}
            accessibilityLabel="向下分屏"
            tooltip={tip("向下分屏")}
            onPress={() => { focusPane(props.tabKey, paneId); splitPane("column"); }}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.7 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.65), outlineOffset: -1 }}
            style={{
              width: 24,
              height: 24,
              marginRight: 1,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Icon name="rows-2" size={12} color={U().textSecondary} />
          </Button>
          <Button
            ref={(r: ViewRef | null) => { paneMenuRef = r; }}
            testID={`pane-menu-${paneId}`}
            accessibilityLabel="打开面板菜单"
            tooltip={tip("面板菜单（也可右键终端）")}
            onPress={() => {
              if (paneMenuRef) {
                paneMenuRef
                  .measure()
                  .then((m) => {
                    if (m) {
                      openPopupMenu({
                        kind: "terminal",
                        x: m.pagePosition.x - 190,
                        y: m.pagePosition.y + m.bounds.size.height + 4,
                        tabKey: props.tabKey,
                        paneId,
                        sessionId: sid,
                      });
                    }
                  })
                  .catch(() => {});
              }
            }}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.7 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.65), outlineOffset: -1 }}
            style={{
              width: 24,
              height: 24,
              marginRight: 2,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Icon name="ellipsis" size={14} color={U().textSecondary} />
          </Button>
          <Button
            testID={`pane-close-${paneId}`}
            accessibilityLabel="关闭面板"
            tooltip={tip("关闭面板")}
            onPress={() => {
              focusPane(props.tabKey, paneId);
              requestClosePane(props.tabKey, paneId);
            }}
            hoverStyle={{ backgroundColor: U().hover }}
            activeStyle={{ opacity: 0.7 }}
            focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(U().accent, 0.65), outlineOffset: -1 }}
            style={{
              width: 24,
              height: 24,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Icon name="x" size={13} color={U().textSecondary} />
          </Button>
        </View>
      </View>

      {/* Interactive terminal canvas + input host */}
      <View
        ref={(r: ViewRef | null) => { innerRef = r; }}
        testID={`term-input-${paneId}`}
        focusable={true}
        onFocus={() => {
          localFocus.set(true);
          focusPane(props.tabKey, paneId);
          scheduleImeUpdate();
        }}
        onBlur={() => {
          localFocus.set(false);
          hoverLink.set(null);
        }}
        style={{
          flex: 1,
          position: "relative",
          // Material mode keeps the window backdrop visible, but layers the
          // theme's terminal background over it at the user-configured opacity
          // so text stays readable on busy wallpapers (0% = pure material).
          backgroundColor: materialActive()
            ? (materialOverlayOpacity() > 0 ? withAlpha(C().background, materialOverlayOpacity()) : "transparent")
            : C().background,
          overflow: "hidden",
          paddingLeft: TERM_PAD_L,
          paddingRight: TERM_PAD_R,
          paddingTop: TERM_PAD_T,
          paddingBottom: TERM_PAD_B,
        }}
        onLayout={(e) => {
          fitGrid(e.bounds.size.width, e.bounds.size.height);
          refreshPageOrigin();
          if (props.isFocused && props.isActiveTab) scheduleImeUpdate();
        }}
        onKeyDown={handleKeyDown}
        onTextInput={(e) => {
          if (!props.isActiveTab) return;
          if (e.text) {
            Term.writeInput(sid, e.text);
            setImeComposition(null, "");
            scheduleImeUpdate();
          }
        }}
        onCompositionChange={(e) => {
          setImeComposition(paneId, e.composing ? e.text : "");
          scheduleImeUpdate();
        }}
        onPressDown={handlePressDown}
        onPressUp={() => {
          // A drag past the press slop ends the press early while the selection continues until
          // the real button release (onMouseUp / onTouchEnd). Only a click without movement
          // finalizes here.
          if (draggingSelect && !dragMoved) finishSelection();
        }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
        onContextMenu={(e) => openContextMenu(e.pagePosition)}
        onMouseLeave={() => hoverLink.set(null)}
      >
        <TerminalSurface
          sessionId={sid}
          fontSize={config().fontSize}
          lineHeight={config().lineHeight}
          fontFamily={config().fontFamily}
          cursorBlink={config().cursorBlink}
          focused={localFocus() && props.isFocused && windowFocused() && !linkConfirm()}
          transparentBackground={materialActive()}
          hoverLink={hoverLink() ? `${hoverLink()!.row}:${hoverLink()!.col}` : ""}
          style={{ width: "100%", height: "100%" }}
        />

        {hoverLink() && !linkConfirm() ? (
          <View
            testID={`link-tooltip-${paneId}`}
            style={{
              position: "absolute",
              left: Math.max(6, Math.min(hoverLink()!.x + 12, Math.max(6, boundsRect.w - 360))),
              top: Math.max(6, Math.min(hoverLink()!.y + 18, Math.max(6, boundsRect.h - 56))),
              maxWidth: 344,
              minWidth: 120,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: U().elevated,
              borderWidth: 1,
              borderColor: withAlpha(U().accent, 0.55),
              borderRadius: 7,
              paddingHorizontal: 9,
              paddingVertical: 6,
              boxShadow: "0 10px 28px -10px rgba(0,0,0,0.55)",
              pointerEvents: "none",
              zIndex: 40,
            }}
          >
            <Icon name="external-link" size={12} color={U().accent} style={{ marginRight: 6, flexShrink: 0 }} />
            <View style={{ flexShrink: 1 }}>
              <Text style={{ numberOfLines: 1, fontSize: 11, color: U().text }}>{hoverLink()!.url}</Text>
              <Text style={{ fontSize: 10, color: U().textMuted, marginTop: 2 }}>Ctrl+单击打开链接</Text>
            </View>
          </View>
        ) : null}

        {compText() && props.isActiveTab ? (
          <View
            testID={`ime-preview-${paneId}`}
            style={{
              position: "absolute",
              left: 20,
              bottom: 18,
              backgroundColor: U().elevated,
              borderColor: withAlpha(U().accent, 0.62),
              borderWidth: 1,
              borderRadius: 7,
              paddingLeft: 10,
              paddingRight: 11,
              paddingTop: 5,
              paddingBottom: 5,
              flexDirection: "row",
              alignItems: "center",
              boxShadow: "0 10px 28px -10px rgba(0,0,0,0.55)",
            }}
          >
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: U().accent, marginRight: 7 }} />
            <Text style={{ fontSize: 10, color: U().accent, marginRight: 8, fontWeight: "600" }}>IME 输入中</Text>
            <Text style={{ fontSize: 14, color: U().text }}>{compText()}</Text>
          </View>
        ) : null}

        {metas()[sid] && metas()[sid].exists && !metas()[sid].running ? (
          <View
            testID={`pane-exited-${paneId}`}
            focusable={true}
            onPressDown={() => {
              focusAndSync();
            }}
            onKeyDown={handleKeyDown}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: withAlpha(C().background, 0.82),
            }}
          >
            <View
              style={{
                width: 420,
                maxWidth: "88%",
                backgroundColor: U().surface,
                borderWidth: 1,
                borderColor: U().border,
                borderRadius: 12,
                padding: 20,
                boxShadow: "0 20px 52px -16px rgba(0,0,0,0.6)",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: withAlpha(U().warning, 0.16),
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 9,
                    flexShrink: 0,
                  }}
                >
                  <Icon name="power" size={13} color={U().warning} />
                </View>
                <Text style={{ fontSize: 15, fontWeight: "700", color: U().text, flex: 1 }}>进程已退出</Text>
                <View
                  style={{
                    height: 20,
                    paddingHorizontal: 7,
                    borderRadius: 5,
                    backgroundColor: withAlpha(U().warning, 0.16),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "600", color: U().warning }}>
                    {`退出码 ${metas()[sid].exitCode}`}
                  </Text>
                </View>
              </View>
              <Text style={{ fontSize: 12, color: U().textSecondary, lineHeight: 19 }}>
                {`Shell 已结束。按 Enter 重启，或使用 ${shortcutDisplay(config().keybindings?.closePane || "ctrl+shift+w")} 关闭当前面板。`}
              </Text>
              <View style={{ flexDirection: "row", marginTop: 16, alignItems: "center" }}>
                <Btn
                  testId={`pane-restart-${paneId}`}
                  label="重启 Shell"
                  icon="rotate-cw"
                  variant="primary"
                  small
                  onPress={() => restartPane(sid)}
                />
                <View style={{ width: 8 }} />
                <Btn
                  label="关闭面板"
                  icon="x"
                  small
                  onPress={() => closePaneNow(props.tabKey, paneId)}
                />
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function paneTitleText(sid: number, profileId: string): string {
  const m = metas()[sid];
  let profileName = "";
  try {
    profileName = profileId ? profileFor(profileId).name : "";
  } catch {
    profileName = profileId;
  }
  const base = m?.profileName || profileName || "Shell";
  const cwd = m?.cwd || "";
  if (!cwd) return base;
  // At the user's home directory, the profile name is the most useful title.
  const norm = cwd.replace(/\//g, "\\").replace(/\\+$/, "");
  const home = homedir().replace(/\//g, "\\").replace(/\\+$/, "");
  if (norm.toLowerCase() === home.toLowerCase()) return base;
  const parts = norm.split("\\").filter(Boolean);
  const short = parts.length > 0 ? parts[parts.length - 1] : norm;
  return `${base} · ${short}`;
}

void activeTab;
void focusDirection;
void refreshMetas;

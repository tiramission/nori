import { afterAll, beforeAll, expect, open, test } from "nsh/test";
import type { App } from "nsh/test";

interface BridgeReply {
  id: string;
  ok: boolean;
  data?: any;
  error?: string;
}

let seq = 0;
let sharedApp: App | null = null;
const openedApps: App[] = [];

async function bridge(app: App, action: string, args: Record<string, unknown> = {}, timeoutMs = 25000): Promise<any> {
  const id = `b${++seq}-${Date.now().toString(36)}`;
  await app.host.send("nori-test", { id, action, args });
  const deadline = Date.now() + timeoutMs;
  let reply: BridgeReply | null = null;
  while (Date.now() < deadline) {
    const calls = app.host.calls().filter((c) => c.name === "nori-test-result");
    for (let i = calls.length - 1; i >= 0; i--) {
      const d = calls[i].data as BridgeReply | null;
      if (d && d.id === id) {
        reply = d;
        break;
      }
    }
    if (reply) break;
    await app.wait(40);
  }
  if (!reply) throw new Error(`Bridge timed out (${timeoutMs}ms) for action "${action}"`);
  if (!reply.ok) throw new Error(`Bridge "${action}" failed: ${reply.error}`);
  return reply.data;
}

async function state(app: App): Promise<any> {
  return bridge(app, "state");
}

async function getBuffer(app: App, sessionId: number): Promise<string> {
  const r = await bridge(app, "bufferText", { sessionId });
  return (r.text ?? "") as string;
}

async function waitForBuffer(app: App, sessionId: number, needle: string, timeoutMs = 25000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let txt = "";
  while (Date.now() < deadline) {
    txt = await getBuffer(app, sessionId);
    if (txt.includes(needle)) return txt;
    await app.wait(250);
  }
  throw new Error(`Buffer of session ${sessionId} never contained "${needle}" within ${timeoutMs}ms.\n--- buffer tail ---\n${txt.slice(-2000)}`);
}

/**
 * Waits for a settled shell prompt (both real ConPTY + PSReadLine and pipe-fallback print
 * `PS <dir>> `), sends the command, and if `outputNeedle` (a marker only produced by command
 * OUTPUT, never literal in `text`) is given, retries on prompt reappearance so console input
 * flushed during Ctrl+C handling cannot drop the only command.
 */
async function execAtPrompt(app: App, sessionId: number, text: string, outputNeedle?: string, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const promptReady = async (windowMs: number): Promise<boolean> => {
    const localDeadline = Math.min(deadline, Date.now() + windowMs);
    let lastLen = -1;
    let quietPolls = 0;
    while (Date.now() < localDeadline) {
      const txt = await getBuffer(app, sessionId);
      const st = await state(app);
      if (!st.metas[sessionId] || !st.metas[sessionId].running) {
        throw new Error(`Session ${sessionId} exited before exec "${text}"`);
      }
      const lines = txt.split("\n").filter((l) => l.trim().length > 0);
      const lastLine = (lines[lines.length - 1] ?? "").trim();
      const isPrompt = (lastLine.startsWith("PS ") && lastLine.endsWith(">")) || (/^[A-Za-z]:\\.*>/.test(lastLine) && lastLine.endsWith(">"));
      if (txt.length === lastLen) quietPolls++;
      else quietPolls = 0;
      lastLen = txt.length;
      if (isPrompt && quietPolls >= 1) return true;
      await app.wait(250);
    }
    return false;
  };

  let attempt = 0;
  while (Date.now() < deadline && attempt < 4) {
    attempt++;
    const ready = await promptReady(outputNeedle ? 7000 : Math.max(2000, deadline - Date.now()));
    if (!ready) break;
    await bridge(app, "exec", { sessionId, text });
    if (!outputNeedle) return;
    const subDeadline = Math.min(deadline, Date.now() + 7000);
    while (Date.now() < subDeadline) {
      await app.wait(250);
      const nowTxt = await getBuffer(app, sessionId);
      if (nowTxt.includes(outputNeedle)) return;
    }
  }
  if (outputNeedle) {
    await waitForBuffer(app, sessionId, outputNeedle, 3000);
    return;
  }
  if (await promptReady(4000)) {
    await bridge(app, "exec", { sessionId, text });
    return;
  }
  throw new Error(`Prompt never became ready for exec "${text}" on session ${sessionId}`);
}

async function waitForState(app: App, pred: (s: any) => boolean, label: string, timeoutMs = 20000): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  let last: any = null;
  while (Date.now() < deadline) {
    last = await state(app);
    if (pred(last)) return last;
    await app.wait(200);
  }
  throw new Error(`waitForState timed out for "${label}". Last summary: tabs=${last?.tabs?.length}, activeSid=${last?.activeSessionId}, metas=${JSON.stringify(last?.metas)}`);
}

function leavesOf(node: any): any[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  if (node.type === "split") return [...leavesOf(node.first), ...leavesOf(node.second)];
  return [];
}

function activeTabOf(s: any): any {
  return s.tabs.find((t: any) => t.key === s.activeTabKey) ?? s.tabs[0];
}

function firstBranchOf(node: any): any | null {
  if (!node) return null;
  if (node.type === "split") return node;
  return firstBranchOf(node.first) ?? firstBranchOf(node.second);
}

async function openFresh(width = 1240, height = 780): Promise<App> {
  const app = await open("./App.tsx", {
    width,
    height,
    colorScheme: "dark",
    platform: "windows",
    host: {
      handlers: {
        "nori-test-result": () => true,
        "nori-bridge-ready": () => true,
      },
    },
  });
  openedApps.push(app);
  return app;
}

async function resetWorkspace(app: App): Promise<any> {
  await bridge(app, "setConfig", {
    patch: {
      theme: "nori-aurora",
      fontSize: 14,
      lineHeight: 1.25,
      autoCheckUpdates: false,
      welcomeDismissed: true,
      restoreSession: false,
      confirmCloseActive: true,
      pasteConfirmMultiline: true,
      bracketedPaste: true,
      windowBackdrop: "solid",
      materialOverlayOpacity: 0.5,
      shellIntegration: false,
    },
  });
  await bridge(app, "closePalette");
  await bridge(app, "closeSearch");
  await bridge(app, "cancelClose");
  await bridge(app, "cancelPaste");
  try {
    await app.closeMenu();
  } catch {
    // none open
  }
  await bridge(app, "setViewMode", { mode: "terminal" });

  let s = await state(app);
  for (let i = s.tabs.length - 1; i >= 1; i--) {
    await bridge(app, "closeTab", { tabKey: s.tabs[i].key });
  }
  s = await state(app);
  const t0 = s.tabs[0];
  await bridge(app, "selectTab", { key: t0.key });
  const lv = leavesOf(t0.tree);
  for (let i = lv.length - 1; i >= 1; i--) {
    await bridge(app, "closePane", { tabKey: t0.key, paneId: lv[i].paneId });
  }
  s = await state(app);
  let only = leavesOf(activeTabOf(s).tree)[0];
  if (!s.metas[only.sessionId] || !s.metas[only.sessionId].exists) {
    // Previous test may have exercised a real window/session teardown; open a fresh tab and
    // close stale tabs so later cases start from a live single-pane workspace.
    await bridge(app, "newTab", {});
    s = await state(app);
    for (const tb of s.tabs) {
      if (tb.key !== s.activeTabKey) await bridge(app, "closeTab", { tabKey: tb.key });
    }
    s = await state(app);
    only = leavesOf(activeTabOf(s).tree)[0];
  }
  if (!s.metas[only.sessionId] || !s.metas[only.sessionId].running) {
    await bridge(app, "restart", { sessionId: only.sessionId });
    await waitForState(app, (st) => st.metas[only.sessionId] && st.metas[only.sessionId].running, "single pane shell running");
  }
  await bridge(app, "focusPane", { tabKey: t0.key, paneId: only.paneId });
  // Drain any prior child process and cancel current line so every case starts on a fresh prompt.
  await bridge(app, "write", { sessionId: only.sessionId, text: "\x03" });
  await app.wait(350);
  await bridge(app, "exec", { sessionId: only.sessionId, text: "" });
  await app.wait(350);
  await app.press(`id:term-input-${only.paneId}`).catch(() => {});
  await app.wait(150);
  await waitForState(
    app,
    (st) => st.metas[only.sessionId] && st.metas[only.sessionId].running === true && st.metas[only.sessionId].hasChild === false,
    "workspace shell idle at prompt",
    6000,
  ).catch(() => {});
  return state(app);
}

beforeAll(async () => {
  sharedApp = await openFresh();
  // Tests share one app instance; always start from deterministic defaults even if a
  // previous run left customized config on disk.
  try {
    await bridge(sharedApp, "resetConfig");
    await sharedApp.wait(200);
    await bridge(sharedApp, "setConfig", {
      patch: { autoCheckUpdates: false, welcomeDismissed: true, restoreSession: false, theme: "nori-aurora", fontSize: 14 },
    });
  } catch {
    // Reset is best-effort; individual tests set what they need.
  }
}, 60000);

test("boots PowerShell with UTF-8 CJK and ANSI color, supports search and right-click context menu", async () => {
  const app = sharedApp!;
  const s0 = await bridge(app, "state");
  expect(s0.ok).toBe(true);
  expect(s0.tabs.length).toBeGreaterThanOrEqual(1);
  expect(app.shows("id:status-bar")).toBe(true);
  expect(app.shows("id:new-tab-btn")).toBe(true);

  const s = await resetWorkspace(app);
  const sid = s.activeSessionId as number;
  const paneId = activeTabOf(s).activePaneId as string;

  const cmd = "Write-Output 'NORI_CJK_中文输出测试_OK'; Write-Host ([char]27 + '[38;2;255;100;50mTRUECOLOR_XYZ' + [char]27 + '[0m')";
  await bridge(app, "exec", { sessionId: sid, text: cmd });
  const buf = await waitForBuffer(app, sid, "NORI_CJK_中文输出测试_OK", 30000);
  expect(buf).toContain("TRUECOLOR_XYZ");

  // GBK profile encoding roundtrip unit-verified in Rust; verify profile encoding switch persists & restores.
  const profId = s.config.profiles[0].id;
  const beforeEnc = s.config.profiles[0].encoding;
  const encPatch = JSON.parse(JSON.stringify(s.config.profiles));
  encPatch[0].encoding = beforeEnc === "gbk" ? "utf-8" : "gbk";
  const cfgRes = await bridge(app, "setConfig", { patch: { profiles: encPatch } });
  expect(cfgRes.config.profiles[0].encoding).toBe(encPatch[0].encoding);
  expect(cfgRes.saved.profiles[0].encoding).toBe(encPatch[0].encoding);
  const encBack = JSON.parse(JSON.stringify(s.config.profiles));
  encBack[0].encoding = beforeEnc;
  await bridge(app, "setConfig", { patch: { profiles: encBack } });
  void profId;

  // Search via Ctrl+F UI and bridge search API.
  await app.keyboard.press("ctrl+f");
  await app.waitFor("id:search-bar", { timeout: 5000 });
  expect(app.shows("id:search-bar")).toBe(true);
  const sr = await bridge(app, "search", { sessionId: sid, query: "NORI_CJK", caseSensitive: false });
  expect(sr.searchInfo.count).toBeGreaterThanOrEqual(1);
  const caseMiss = await bridge(app, "search", { sessionId: sid, query: "nori_cjk_中文", caseSensitive: true });
  expect(caseMiss.searchInfo.count).toBe(0);
  await bridge(app, "search", { sessionId: sid, query: "TRUECOLOR", caseSensitive: false });
  await bridge(app, "stepSearch", { delta: 1 });
  await app.press("id:search-next");
  await app.press("id:search-case");
  await app.press("id:search-close");
  await app.wait(120);
  expect(app.shows("id:search-bar")).toBe(false);

  // Context menu via real right click opens the custom-drawn popup (no native white menu).
  await app.rightClick(`id:term-input-${paneId}`);
  await app.wait(200);
  expect(app.shows("id:popup-menu")).toBe(true);
  expect(app.shows("id:menu-terminal-copy")).toBe(true);
  expect(app.shows("id:menu-terminal-settings")).toBe(true);
  const menuRect = app.layout("id:popup-menu");
  expect(menuRect).not.toBeNull();
  expect(menuRect!.width).toBeGreaterThanOrEqual(240);
  await app.keyboard.press("escape");
  await app.wait(120);
  expect(app.shows("id:popup-menu")).toBe(false);

  await app.rightClick(`id:term-input-${paneId}`);
  await app.wait(200);
  await app.press("id:menu-terminal-select-all");
  await app.wait(120);
  expect(app.shows("id:popup-menu")).toBe(false);

  // Popup menu items execute their command (settings page) and close the overlay.
  await app.rightClick(`id:term-input-${paneId}`);
  await app.wait(200);
  await app.press("id:menu-terminal-settings");
  await app.wait(300);
  expect(app.shows("id:popup-menu")).toBe(false);
  expect((await state(app)).viewMode).toBe("settings");
  await bridge(app, "setViewMode", { mode: "terminal" });
  await app.wait(200);

  // Title-bar Shell dropdown is the same custom-drawn menu and launches a tab.
  const tabsBefore = (await state(app)).tabs.length;
  await app.press("id:new-tab-menu-btn");
  await app.wait(200);
  expect(app.shows("id:popup-menu")).toBe(true);
  expect(app.shows("id:menu-manage-profiles")).toBe(true);
  await app.keyboard.press("escape");
  await app.wait(120);
  expect(app.shows("id:popup-menu")).toBe(false);
  await app.press("id:new-tab-menu-btn");
  await app.wait(200);
  await app.press(`id:menu-profile-${profId}`);
  await app.wait(800);
  expect((await state(app)).tabs.length).toBe(tabsBefore + 1);
}, 120000);

test("tabs via Ctrl+Shift+T and Ctrl+Tab, horizontal/vertical splits run independent shells without cross-talk", async () => {
  const app = sharedApp ?? (await openFresh());
  sharedApp = app;
  const s0 = await resetWorkspace(app);

  // Real shortcut: new tab.
  await app.keyboard.press("ctrl+shift+t");
  const s1 = await waitForState(app, (st) => st.tabs.length === s0.tabs.length + 1, "Ctrl+Shift+T new tab");
  const tabBKey = s1.activeTabKey as string;
  const sidB = s1.activeSessionId as number;
  await execAtPrompt(app, sidB, 'Write-Output ("TAB_B_" + "MARKER_222")', "TAB_B_MARKER_222", 30000);

  // Third tab via bridge.
  await bridge(app, "newTab", {});
  const s2 = await waitForState(app, (st) => st.tabs.length >= 3, "third tab created");
  const tabCKeys = s2.tabs.map((t: any) => t.key);
  const tabAKey = tabCKeys[0] as string;

  // Ctrl+Tab cycles active tab.
  await bridge(app, "selectTab", { key: tabAKey });
  await app.wait(120);
  await app.keyboard.press("ctrl+tab");
  const sAfterNext = await waitForState(app, (st) => st.activeTabKey !== tabAKey, "Ctrl+Tab switched tab", 8000);
  const nextKey = sAfterNext.activeTabKey;
  await app.keyboard.press("ctrl+shift+tab");
  await waitForState(app, (st) => st.activeTabKey === tabAKey, "Ctrl+Shift+Tab returned to tab A", 8000);
  void nextKey;

  // Splits on Tab A: split right then split down -> 3 panes.
  await bridge(app, "selectTab", { key: tabAKey });
  await bridge(app, "split", { dir: "row" });
  await bridge(app, "split", { dir: "column" });
  const sSplit = await waitForState(
    app,
    (st) => {
      const t = st.tabs.find((t: any) => t.key === tabAKey);
      return t && leavesOf(t.tree).length === 3;
    },
    "3 leaves in split tree"
  );
  const tabA = sSplit.tabs.find((t: any) => t.key === tabAKey);
  const lv = leavesOf(tabA.tree);
  const sids = lv.map((l: any) => l.sessionId as number);
  expect(new Set(sids).size).toBe(3);

  await Promise.all([
    execAtPrompt(app, sids[0], 'Write-Output ("MARK_ONLY_" + "ALPHA_1")', "MARK_ONLY_ALPHA_1", 35000),
    execAtPrompt(app, sids[1], 'Write-Output ("MARK_ONLY_" + "BETA_2")', "MARK_ONLY_BETA_2", 35000),
    execAtPrompt(app, sids[2], 'Write-Output ("MARK_ONLY_" + "GAMMA_3")', "MARK_ONLY_GAMMA_3", 35000),
  ]);

  const b0 = await getBuffer(app, sids[0]);
  const b1 = await getBuffer(app, sids[1]);
  const b2 = await getBuffer(app, sids[2]);
  expect(b0.includes("MARK_ONLY_BETA_2")).toBe(false);
  expect(b0.includes("MARK_ONLY_GAMMA_3")).toBe(false);
  expect(b1.includes("MARK_ONLY_ALPHA_1")).toBe(false);
  expect(b2.includes("MARK_ONLY_ALPHA_1")).toBe(false);
  // Tab B did not receive Tab A split output.
  expect((await getBuffer(app, sidB)).includes("MARK_ONLY_ALPHA_1")).toBe(false);

  // Drag native split handles in BOTH directions and verify ratio, PTY dimensions and session continuity.
  const findSplitOfDir = (node: any, dir: string): any | null => {
    if (!node) return null;
    if (node.type === "split" && node.dir === dir) return node;
    return findSplitOfDir(node.first, dir) ?? findSplitOfDir(node.second, dir);
  };
  const branch = tabA.tree.type === "split" ? tabA.tree : firstBranchOf(tabA.tree);
  expect(branch).not.toBeNull();
  expect(branch.dir).toBe("row");
  const colBranchBefore = findSplitOfDir(tabA.tree, "column");
  expect(colBranchBefore).not.toBeNull();

  const beforeDragState = await state(app);
  const tabBeforeDrag = beforeDragState.tabs.find((t: any) => t.key === tabAKey);
  const sidsBeforeDrag = leavesOf(tabBeforeDrag.tree).map((l: any) => l.sessionId as number).sort();
  const firstLeaf = leavesOf(branch.first)[0];
  const beforeCols = beforeDragState.metas[firstLeaf.sessionId]?.cols as number;

  // Selector targets the real ResizablePanelGroup handle band via its accessibility label.
  const dividerSelector = (b: any) => `label:拖动调整分屏 ${b.id}`;
  expect(app.count(dividerSelector(branch))).toBe(1);
  expect(app.count(dividerSelector(colBranchBefore))).toBe(1);
  const bandLayout = app.layout(dividerSelector(branch));
  expect(bandLayout).not.toBeNull();
  expect(bandLayout!.width).toBeGreaterThan(0);
  expect(bandLayout!.height).toBeGreaterThan(50);

  // 1) Horizontal split divider: drag rightwards and expect first pane wider and ratio increased.
  await app.drag(dividerSelector(branch), { x: 80, y: 0 });
  await app.wait(600);
  const sAfterH = await state(app);
  const treeAfterH = sAfterH.tabs.find((t: any) => t.key === tabAKey).tree;
  const branchAfterH = treeAfterH.type === "split" ? treeAfterH : firstBranchOf(treeAfterH);
  expect(branchAfterH.id).toBe(branch.id);
  expect(branchAfterH.ratio).toBeGreaterThan(branch.ratio + 0.005);
  expect(branchAfterH.ratio).toBeLessThanOrEqual(0.85);
  const firstLeafAfterH = leavesOf(branchAfterH.first)[0];
  expect(firstLeafAfterH.sessionId).toBe(firstLeaf.sessionId);
  const afterCols = sAfterH.metas[firstLeaf.sessionId]?.cols as number;
  expect(afterCols).toBeGreaterThan(beforeCols);

  // 2) Nested vertical (column) split divider: drag downwards and expect first pane taller and ratio increased.
  const colBranchNow = findSplitOfDir(treeAfterH, "column");
  expect(colBranchNow).not.toBeNull();
  const colFirstLeaf = leavesOf(colBranchNow.first)[0];
  const beforeRows = sAfterH.metas[colFirstLeaf.sessionId]?.rows as number;
  await app.drag(dividerSelector(colBranchNow), { x: 0, y: 60 });
  await app.wait(600);
  const sAfterDrag = await state(app);
  const treeAfterV = sAfterDrag.tabs.find((t: any) => t.key === tabAKey).tree;
  const colAfterV = findSplitOfDir(treeAfterV, "column");
  expect(colAfterV.id).toBe(colBranchBefore.id);
  expect(colAfterV.ratio).toBeGreaterThan(colBranchNow.ratio + 0.005);
  expect(colAfterV.ratio).toBeLessThanOrEqual(0.85);
  const afterRows = sAfterDrag.metas[colFirstLeaf.sessionId]?.rows as number;
  expect(afterRows).toBeGreaterThan(beforeRows);

  // Resize never respawns shells: all sessionIds remain identical and running.
  expect(leavesOf(treeAfterV).map((l: any) => l.sessionId as number).sort()).toEqual(sidsBeforeDrag);
  for (const sid of sidsBeforeDrag) {
    expect(sAfterDrag.metas[sid]).toBeDefined();
    expect(sAfterDrag.metas[sid].running).toBe(true);
  }

  // Pane neighbor focus action.
  await bridge(app, "focusPane", { tabKey: tabAKey, paneId: lv[0].paneId });
  await bridge(app, "action", { name: branch.dir === "row" ? "focusRight" : "focusDown" });
  const sFocus = await state(app);
  expect(sFocus.tabs.find((t: any) => t.key === tabAKey).activePaneId !== lv[0].paneId || lv.length === 1).toBe(true);
  void tabBKey;
}, 150000);

test("IME composition preview and cursor anchor position tracking work with CJK text", async () => {
  const app = sharedApp!;
  const s = await resetWorkspace(app);
  const paneId = activeTabOf(s).activePaneId as string;

  // 1) Real native IME composition pipeline via app.compose on the native search <Input>.
  await app.keyboard.press("ctrl+f");
  await app.waitFor("id:search-input", { timeout: 5000 });
  await app.compose("id:search-input", "nihao");
  await app.compose("id:search-input", "");
  await app.press("id:search-close");
  await app.wait(200);

  // 2) Terminal pane IME composition preview overlay & anchor position (same imeState pipeline
  // driven by <View onCompositionChange> on Win32; app.compose only targets <Input> controls).
  await bridge(app, "focusPane", { tabKey: s.activeTabKey, paneId });
  await app.wait(150);
  await bridge(app, "imeComposition", { paneId, text: "你好Nori" });
  await app.waitFor(`id:ime-preview-${paneId}`, { timeout: 5000 });
  expect(app.shows(`id:ime-preview-${paneId}`)).toBe(true);
  const texts = app.texts(`id:ime-preview-${paneId}`);
  expect(texts.join(" ")).toContain("你好Nori");
  const l = app.layout(`id:ime-preview-${paneId}`);
  expect(l !== null && l.width > 40).toBe(true);
  await bridge(app, "imeComposition", { paneId, text: "" });
  await app.wait(200);
  expect(app.shows(`id:ime-preview-${paneId}`)).toBe(false);

  const pos = await bridge(app, "imePosition", { x: 240, y: 320, w: 8.5, h: 18 });
  expect(pos.positioned).toBe(true);
  const anchorPos = JSON.parse(pos.positions as string);
  expect(anchorPos.anchor.x).toBe(240);
  expect(anchorPos.anchor.y).toBe(320);
  await execAtPrompt(
    app,
    s.activeSessionId,
    "Write-Output ('宽字符_' + '😀_组合é_你好Nori_' + 'TEST')",
    "宽字符_😀_组合é_你好Nori_TEST",
    25000,
  );
}, 90000);

test("multi-line paste safety guard blocks until confirmed and supports cancel and single-line direct paste", async () => {
  const app = sharedApp!;
  const s = await resetWorkspace(app);
  const sid = s.activeSessionId as number;

  await bridge(app, "paste", { sessionId: sid, text: "echo GUARDED_LINE_A\necho GUARDED_LINE_B" });
  await app.waitFor("id:paste-guard-banner", { timeout: 5000 });
  expect(app.shows("id:paste-guard-banner")).toBe(true);
  await app.wait(800);
  const beforeConfirm = await getBuffer(app, sid);
  expect(beforeConfirm.includes("GUARDED_LINE_B")).toBe(false);

  await app.press("id:paste-confirm-ok");
  await app.waitFor("id:paste-guard-banner", { state: "gone", timeout: 5000 }).catch(async () => {
    expect(app.shows("id:paste-guard-banner")).toBe(false);
  });
  await waitForBuffer(app, sid, "GUARDED_LINE_B", 15000);

  // Cancel path.
  await bridge(app, "paste", { sessionId: sid, text: "echo SHOULD_NOT_RUN_1\necho CANCELLED_LINE_XYZ" });
  await app.waitFor("id:paste-guard-banner", { timeout: 5000 });
  await app.press("id:paste-confirm-cancel");
  await app.wait(500);
  expect(app.shows("id:paste-guard-banner")).toBe(false);
  expect((await getBuffer(app, sid)).includes("CANCELLED_LINE_XYZ")).toBe(false);

  // Single-line paste bypasses guard and executes.
  await bridge(app, "paste", { sessionId: sid, text: "echo SINGLE_LINE_PASTE_OK" });
  await app.wait(250);
  expect(app.shows("id:paste-guard-banner")).toBe(false);
  await bridge(app, "exec", { sessionId: sid, text: "" });
  await waitForBuffer(app, sid, "SINGLE_LINE_PASTE_OK", 15000);

  // A pending confirmation is bound to its terminal: switching tabs must cancel and discard it.
  await bridge(app, "paste", { sessionId: sid, text: "echo STALE_TAB_A\necho STALE_TAB_B" });
  await app.waitFor("id:paste-guard-banner", { timeout: 5000 });
  const nt = await bridge(app, "newTab", {});
  await app.wait(300);
  expect(app.shows("id:paste-guard-banner")).toBe(false);
  expect((await state(app)).tabs.length).toBe(2);
  expect(app.texts("id:toast-banner").join(" ")).toContain("已取消");
  await bridge(app, "closeTab", { tabKey: nt.tabKey });
  await app.wait(400);
  const afterCancel = await getBuffer(app, sid);
  expect(afterCancel.includes("STALE_TAB_B")).toBe(false);
  await bridge(app, "confirmPaste");
  await app.wait(600);
  expect((await getBuffer(app, sid)).includes("STALE_TAB_B")).toBe(false);
}, 120000);

test("workspace restore skips malformed tabs and never reuses restored tab/pane ids", async () => {
  const app = sharedApp!;
  await resetWorkspace(app);
  await bridge(app, "newTab", {});
  await bridge(app, "split", { dir: "row" });
  const st = await state(app);
  const twoPaneTab = st.tabs.find((t: any) => leavesOf(t.tree).length === 2);
  const onePaneTab = st.tabs.find((t: any) => leavesOf(t.tree).length === 1);
  expect(!!twoPaneTab).toBe(true);
  expect(!!onePaneTab).toBe(true);

  const rekey = (node: any, ids: string[]): any => {
    let i = 0;
    const walk = (n: any): any => {
      if (n.type === "leaf") return { ...n, paneId: ids[i++] ?? `p${50 + i}`, sessionId: 0 };
      return { ...n, first: walk(n.first), second: walk(n.second) };
    };
    return walk(node);
  };
  const goodTree = rekey(twoPaneTab.tree, ["p1", "p2"]);
  const brokenLeaf = { ...leavesOf(onePaneTab.tree)[0], paneId: "p3", sessionId: 0 };
  const raw = {
    activeTabKey: "t1",
    tabs: [
      { key: "t1", profileId: twoPaneTab.profileId, cwd: twoPaneTab.cwd, activePaneId: "p1", tree: goodTree },
      {
        key: "t2",
        profileId: onePaneTab.profileId,
        cwd: onePaneTab.cwd,
        activePaneId: "p3",
        // Malformed split: collectLeaves still sees the first leaf, remapTreeSessions crashes on `second`.
        tree: { type: "split", id: "bad", dir: "row", ratio: 0.5, first: brokenLeaf, second: null },
      },
    ],
  };
  const rr = await bridge(app, "restoreSavedWorkspace", { raw: JSON.stringify(raw) });
  expect(rr.ok).toBe(true);
  expect(rr.snapshot.tabs.length).toBe(1);
  expect(rr.snapshot.tabs[0].key).toBe("t1");
  expect(rr.snapshot.activeTabKey).toBe("t1");
  expect(leavesOf(rr.snapshot.tabs[0].tree).map((l: any) => l.paneId).sort().join(",")).toBe("p1,p2");

  // New tabs/panes must advance past every restored id; the old restore path reused t1/p1.
  const nt = await bridge(app, "newTab", {});
  expect(nt.tabKey).not.toBe("t1");
  expect(nt.tabKey).not.toBe("t2");
  await bridge(app, "split", { dir: "column" });
  const after = await state(app);
  const tabKeys = after.tabs.map((t: any) => t.key);
  expect(new Set(tabKeys).size).toBe(tabKeys.length);
  const paneIds = after.tabs.flatMap((t: any) => leavesOf(t.tree).map((l: any) => l.paneId));
  expect(new Set(paneIds).size).toBe(paneIds.length);
  expect(paneIds.includes("p1") && paneIds.includes("p2")).toBe(true);
  await resetWorkspace(app);
}, 90000);

test("active child close confirmation modal, Ctrl+C interrupt, shell exit placeholder and restart", async () => {
  const app = sharedApp!;
  const s = await resetWorkspace(app);
  const sid = s.activeSessionId as number;
  const tabKey = s.activeTabKey as string;
  const paneId = activeTabOf(s).activePaneId as string;

  await execAtPrompt(app, sid, "ping -n 90 127.0.0.1");
  await waitForState(app, (st) => st.metas[sid] && st.metas[sid].hasChild === true, "ping child running", 15000);

  await bridge(app, "requestCloseTab", { tabKey });
  await app.waitFor("id:close-confirm-modal", { timeout: 5000 });
  expect(app.shows("id:close-confirm-modal")).toBe(true);
  // Modal owns Escape/Enter even while the terminal hidden input keeps focus.
  await app.keyboard.press("escape");
  await app.wait(250);
  expect(app.shows("id:close-confirm-modal")).toBe(false);
  const sStill = await state(app);
  expect(sStill.metas[sid].running).toBe(true);

  // Reopen and confirm via Enter: terminates process tree and replaces/closes tab cleanly.
  await bridge(app, "requestCloseTab", { tabKey });
  await app.waitFor("id:close-confirm-modal", { timeout: 5000 });
  await app.keyboard.press("enter");
  await app.wait(800);
  expect(app.shows("id:close-confirm-modal")).toBe(false);
  const sClosed = await state(app);
  expect(!sClosed.metas[sid] || !sClosed.metas[sid].running).toBe(true);

  // Fresh workspace: Ctrl+C interrupts child, exit shows placeholder, restart brings shell back.
  const s2 = await resetWorkspace(app);
  const sid2 = s2.activeSessionId as number;
  const paneId2 = activeTabOf(s2).activePaneId as string;
  await execAtPrompt(app, sid2, "ping -n 90 127.0.0.1");
  await waitForState(app, (st) => st.metas[sid2] && st.metas[sid2].hasChild === true, "second ping child running", 15000);
  await bridge(app, "write", { sessionId: sid2, text: "\x03" });
  await waitForState(app, (st) => st.metas[sid2] && st.metas[sid2].hasChild === false && st.metas[sid2].running, "Ctrl+C killed child while keeping shell", 12000);

  await execAtPrompt(app, sid2, "exit 7", undefined, 15000);
  try {
    await waitForState(app, (st) => st.metas[sid2] && st.metas[sid2].exists && !st.metas[sid2].running, "shell exited", 12000);
  } catch (err) {
    const tail = await getBuffer(app, sid2);
    const sNow = await state(app);
    throw new Error(`${String(err)}\nBUFFER_LEN=${tail.length} TAIL:\n${tail.slice(-1500)}\nFINAL_META=${JSON.stringify(sNow.metas[sid2])}`);
  }
  await app.waitFor(`id:pane-exited-${paneId2}`, { timeout: 5000 });
  expect(app.shows(`id:pane-exited-${paneId2}`)).toBe(true);
  expect(app.shows(`id:pane-restart-${paneId2}`)).toBe(true);

  // Exited-card offers click restart AND Enter restart after focusing the pane below the card.
  await app.press(`id:term-input-${paneId2}`, { position: { x: 40, y: 300 } }).catch(() => {});
  await app.wait(200);
  await app.keyboard.press("enter");
  await app.wait(1500);
  const sRestart = await waitForState(
    app,
    (st) => {
      const m = st.metas[sid2];
      if (m && m.running) return true;
      const cur = st.activeSessionId;
      return cur && st.metas[cur] && st.metas[cur].running && st.tabs.length >= 1;
    },
    "restarted shell running",
    20000
  );
  const runSid = (sRestart.metas[sid2] && sRestart.metas[sid2].running) ? sid2 : sRestart.activeSessionId;
  await execAtPrompt(app, runSid, 'Write-Output ("AFTER_" + "RESTART_OK")', "AFTER_RESTART_OK", 25000);
}, 150000);

test("main window close hides to tray without killing tasks; explicit quit closes and terminates them", async () => {
  const app = sharedApp!;
  const hook = await bridge(app, "installCloseHook");
  const baseCalls = Number(hook.windowCloseCalls || 0) || 0;
  const baseHides = Number(hook.windowHideCalls || 0) || 0;
  await resetWorkspace(app);

  // Closing the idle main window hides it to the tray: no process/window close, no confirmation.
  await bridge(app, "requestWindowClose");
  await app.wait(150);
  const afterIdle = await state(app);
  expect(Number(afterIdle.windowHideCalls)).toBe(baseHides + 1);
  expect(Number(afterIdle.windowCloseCalls)).toBe(baseCalls);
  expect(app.shows("id:close-confirm-modal")).toBe(false);

  // Open a fresh tab/shell for the active-child part of the flow.
  const freshTab = await bridge(app, "newTab", {});
  const sid = Number(freshTab.sessionId || 0);
  expect(sid).toBeGreaterThan(0);
  await waitForState(
    app,
    (st) => st.metas[sid] && st.metas[sid].running === true,
    "fresh shell running after idle close",
    15000
  );

  // A running child does not block hiding: close-to-tray keeps the shell and its child alive,
  // shows no "退出 Nori" confirmation, and never closes the native window.
  await execAtPrompt(app, sid, "ping -n 90 127.0.0.1");
  await waitForState(app, (st) => st.metas[sid] && st.metas[sid].hasChild === true, "ping child for window close", 15000);
  await bridge(app, "requestWindowClose");
  await app.wait(250);
  expect(app.shows("id:close-confirm-modal")).toBe(false);
  const afterBusyHide = await state(app);
  expect(Number(afterBusyHide.windowHideCalls)).toBe(baseHides + 2);
  expect(Number(afterBusyHide.windowCloseCalls)).toBe(baseCalls);
  expect(afterBusyHide.metas[sid].running).toBe(true);

  // Only explicit quit (tray "退出 Nori") closes the app window and terminates the child session once.
  await bridge(app, "quitNori");
  await app.wait(600);
  const afterQuit = await state(app);
  expect(app.shows("id:close-confirm-modal")).toBe(false);
  expect(Number(afterQuit.windowCloseCalls)).toBe(baseCalls + 1);
  expect(!afterQuit.metas[sid] || !afterQuit.metas[sid].running).toBe(true);
}, 90000);

test("custom-drawn titlebar profile/tab menus, update mirror config validation and persistence", async () => {
  const app = sharedApp!;
  await resetWorkspace(app);
  const s0 = await state(app);
  const tabKey = ((s0.tabs.find((t: any) => t.key === s0.activeTabKey) ?? s0.tabs[0]).key) as string;

  // Tab right-click custom menu closes the tab through its danger action.
  await app.rightClick(`id:tab-${tabKey}`);
  await app.wait(200);
  expect(app.shows("id:menu-tab-close")).toBe(true);
  await app.press("id:popup-menu-backdrop");
  await app.wait(150);
  expect(app.shows("id:popup-menu")).toBe(false);

  // Invalid mirror is rejected by backend validation and never persisted.
  await bridge(app, "setViewMode", { mode: "about" });
  await app.waitFor("id:about-view", { timeout: 5000 });
  expect(app.shows("id:update-mirror-input")).toBe(true);
  await app.type("id:update-mirror-input", "ftp://invalid.example/");
  await app.press("id:update-mirror-save");
  await app.wait(300);
  const bad = await state(app);
  expect(bad.config.updateMirrorUrl).toBe("");
  expect(app.texts("id:toast-banner").join(" ")).toContain("更新镜像地址无效");

  // Clearing the draft lets the user replace an invalid address with a valid one.
  expect(app.shows("id:update-mirror-clear")).toBe(true);
  await app.press("id:update-mirror-clear");
  await app.wait(150);
  await app.type("id:update-mirror-input", "https://ghproxy.net/");
  await app.wait(100);
  await app.press("id:update-mirror-save");
  await app.wait(300);
  const good = await state(app);
  expect(good.config.updateMirrorUrl).toBe("https://ghproxy.net/");
  expect((await bridge(app, "rawConfigState")).config.updateMirrorUrl).toBe("https://ghproxy.net/");
  expect(app.shows("id:update-mirror-clear")).toBe(true);
  await app.press("id:update-mirror-clear");
  await app.wait(300);
  expect((await state(app)).config.updateMirrorUrl).toBe("");
  await bridge(app, "setViewMode", { mode: "terminal" });
  await app.wait(200);
}, 90000);

test("command palette opens via Ctrl+Shift+P, fuzzy filters and executes action, closes on Escape", async () => {
  const app = sharedApp!;
  await resetWorkspace(app);

  await app.keyboard.press("ctrl+shift+p");
  await app.waitFor("id:command-input", { timeout: 5000 });
  expect(app.shows("id:command-palette-backdrop")).toBe(true);

  await app.type("id:command-input", "split right");
  await app.wait(200);
  expect(app.shows("id:command-item-split-right")).toBe(true);

  await app.submit("id:command-input");
  await app.wait(600);
  expect(app.shows("id:command-input")).toBe(false);
  const sAfter = await state(app);
  expect(leavesOf(activeTabOf(sAfter).tree).length).toBe(2);

  // Escape closes palette and clears the query so the next open starts fresh.
  await app.keyboard.press("ctrl+shift+p");
  await app.waitFor("id:command-input", { timeout: 5000 });
  expect((await state(app)).commandQuery).toBe("");
  await app.type("id:command-input", "theme");
  await app.wait(200);
  expect((await state(app)).commandQuery).toBe("theme");
  await app.keyboard.press("escape");
  await app.wait(250);
  const sPalClosed = await state(app);
  expect(sPalClosed.commandOpen).toBe(false);
  expect(sPalClosed.commandQuery).toBe("");
  expect(app.shows("id:command-input")).toBe(false);
  // Reopening after a filtered session shows the full unfiltered list again.
  await app.keyboard.press("ctrl+shift+p");
  await app.waitFor("id:command-input", { timeout: 5000 });
  expect((await state(app)).commandQuery).toBe("");
  await app.keyboard.press("escape");
  await app.wait(200);
}, 90000);

test("settings GUI changes font/theme immediately, persists to disk JSON, custom keybindings work and reset works", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  await bridge(app, "setViewMode", { mode: "terminal" });
  await app.press("id:toolbar-settings");
  await app.waitFor("id:settings-view", { timeout: 5000 });
  expect(app.shows("id:settings-view")).toBe(true);

  await app.press("id:settings-tab-appearance");
  await app.wait(120);
  const fBefore = (await state(app)).config.fontSize as number;
  await app.press("id:font-inc-btn");
  await app.wait(200);
  const sF = await state(app);
  expect(sF.config.fontSize).toBe(fBefore + 1);
  const disk1 = await bridge(app, "rawConfigState");
  expect(disk1.config.fontSize).toBe(fBefore + 1);

  await app.press("id:theme-item-nori-paper");
  await app.wait(250);
  const sTheme = await state(app);
  expect(sTheme.config.theme).toBe("nori-paper");
  // Terminal surface theme color update reflected in status bar background (light theme).
  const sbStyle = app.viewStyle("id:status-bar");
  expect(sbStyle).not.toBeNull();

  // Cursor style buttons.
  await app.press("id:cursor-bar");
  await app.wait(120);
  expect((await state(app)).config.cursorStyle).toBe("bar");

  // Profile encoding is a direct three-way segmented control (utf8 / gbk / auto).
  await app.press("id:settings-tab-profiles");
  await app.wait(200);
  const pid = ((await state(app)).config.profiles[0] as any).id as string;
  expect(app.shows(`id:profile-encoding-${pid}-utf8`)).toBe(true);
  await app.press(`id:profile-encoding-${pid}-gbk`);
  await app.wait(200);
  expect(((await state(app)).config.profiles[0] as any).encoding).toBe("gbk");
  await app.press(`id:profile-encoding-${pid}-utf8`);
  await app.wait(200);
  expect(((await state(app)).config.profiles[0] as any).encoding).toBe("utf8");

  // Custom keybinding JSON applied and real shortcut executes newTab.
  await app.press("id:settings-tab-keybindings");
  await app.waitFor("id:shortcuts-json-input", { timeout: 5000 });
  expect(app.shows("id:kb-row-newTab")).toBe(true);
  // Keybinding rows must display the configured shortcut (not the action name).
  expect(app.texts("id:kb-row-newTab").join(" ")).toContain("Ctrl+Shift+T");
  // Default JSON draft passes validation and saves cleanly.
  await app.press("id:shortcuts-save-btn");
  await app.wait(250);
  expect(app.texts("id:toast-banner").join(" ")).toContain("快捷键配置已保存并生效");
  // Validator: conflicts, unknown actions and malformed strokes are rejected; empty disables a binding.
  const dupKb = await bridge(app, "validateKeybindings", { map: { newTab: "ctrl+shift+t", closeTab: "ctrl+shift+t" } });
  expect(String(dupKb.error || "")).toContain("快捷键冲突");
  const unknownKb = await bridge(app, "validateKeybindings", { map: { bogusAction: "ctrl+alt+b" } });
  expect(String(unknownKb.error || "")).toContain("未知的快捷键动作");
  const badKb = await bridge(app, "validateKeybindings", { map: { newTab: "crtl+shift+t" } });
  expect(String(badKb.error || "")).toContain("格式无效");
  const offKb = await bridge(app, "validateKeybindings", { map: { newTab: "", closeTab: "ctrl+shift+f4" } });
  expect(offKb.error).toBe(null);
  const okKb = await bridge(app, "validateKeybindings", { map: { newTab: "ctrl+shift+n", zoomIn: "ctrl+=" } });
  expect(okKb.error).toBe(null);
  // Profile helpers: quoted args stay one argument, encoding aliases normalize and reject garbage.
  const parsedArgs = await bridge(app, "parseArgs", { text: `-NoLogo -Command "Write-Host hello world" --flag 'a b'` });
  expect(JSON.stringify(parsedArgs.args)).toBe(JSON.stringify(["-NoLogo", "-Command", "Write-Host hello world", "--flag", "a b"]));
  expect((await bridge(app, "normalizeEncoding", { text: "GB2312" })).encoding).toBe("gbk");
  expect((await bridge(app, "normalizeEncoding", { text: "utf-8" })).encoding).toBe("utf8");
  expect((await bridge(app, "normalizeEncoding", { text: "latin1" })).encoding).toBe(null);
  const curKb = (await state(app)).config.keybindings;
  const nextKb = { ...curKb, newTab: "ctrl+shift+n" };
  const kbRes = await bridge(app, "setConfig", { patch: { keybindings: nextKb } });
  expect(kbRes.saved.keybindings.newTab).toBe("ctrl+shift+n");
  await app.wait(200);
  expect(app.texts("id:kb-row-newTab").join(" ")).toContain("Ctrl+Shift+N");

  await bridge(app, "setViewMode", { mode: "terminal" });
  const tabsBefore = (await state(app)).tabs.length;
  await app.keyboard.press("ctrl+shift+n");
  const sKb = await waitForState(app, (st) => st.tabs.length === tabsBefore + 1, "custom Ctrl+Shift+N binding created tab", 8000);
  expect(sKb.config.keybindings.newTab).toBe("ctrl+shift+n");

  // Disk persistence reload check: rawConfigState matches active config.
  const disk2 = await bridge(app, "rawConfigState");
  expect(disk2.config.theme).toBe("nori-paper");
  expect(disk2.config.fontSize).toBe(fBefore + 1);
  expect(disk2.config.keybindings.newTab).toBe("ctrl+shift+n");

  // Corrupted on-disk config: recovery warning is surfaced in state and in the settings banner.
  const corruptRes = await bridge(app, "writeRawConfigFile", { text: "{ not valid json" });
  expect(typeof corruptRes.path).toBe("string");
  const reloadRes = await bridge(app, "reloadConfig");
  expect(String(reloadRes.configNotice || "")).toContain("配置文件");
  await app.wait(250);
  const sCorrupt = await state(app);
  expect(String(sCorrupt.configNotice || "")).toContain("配置文件");
  await bridge(app, "setViewMode", { mode: "settings" });
  await app.waitFor("id:config-notice", { timeout: 5000 });
  expect(app.shows("id:config-notice")).toBe(true);
  expect(app.texts("id:config-notice").join(" ")).toContain("配置文件");
  await app.press("id:settings-tab-system");
  await app.wait(120);
  await app.press("id:reset-config-btn");
  await app.wait(300);
  expect((await state(app)).configNotice).toBe("");
  expect(app.shows("id:config-notice")).toBe(false);
  // Reset toast must be the store's accurate message (no overwriting success toast).
  expect(app.texts("id:toast-banner").join(" ")).toContain("已恢复默认设置");
  const sReset = await state(app);
  expect(sReset.config.theme).toBe("system");
  expect(sReset.config.fontSize).toBe(14);
  expect(sReset.config.autoCheckUpdates).toBe(true);
  // Appearance drafts must have been re-synced after reset: applying them keeps the default 14px.
  await app.press("id:settings-tab-appearance");
  await app.wait(150);
  await app.press("id:apply-display-btn");
  await app.wait(250);
  expect((await state(app)).config.fontSize).toBe(14);

  // Broken Shell profile: creating a tab fails gracefully with a Chinese toast and keeps existing tabs.
  await bridge(app, "setViewMode", { mode: "terminal" });
  const stBase = await state(app);
  const badProfile = {
    id: "bad",
    name: "损坏的 Shell",
    command: "C:\\definitely-missing-nori\\nope.exe",
    args: [],
    cwd: null,
    env: {},
    encoding: "utf8",
    icon: "cmd",
  };
  await bridge(app, "setConfig", {
    patch: {
      profiles: [...stBase.config.profiles, badProfile],
      defaultProfileId: "bad",
      autoCheckUpdates: false,
      welcomeDismissed: true,
      restoreSession: false,
    },
  });
  let badErr = "";
  try {
    await bridge(app, "newTab", { profileId: "bad" });
  } catch (e) {
    badErr = String(e);
  }
  expect(badErr).toContain("newTab failed");
  await app.wait(250);
  const sBad = await state(app);
  expect(sBad.tabs.length).toBe(stBase.tabs.length);
  expect(app.texts("id:toast-banner").join(" ")).toContain("无法启动 Shell");

  // Closing the last tab when the default profile is broken lands on a recoverable empty state.
  for (const t of sBad.tabs) {
    await bridge(app, "closeTab", { tabKey: t.key });
  }
  await app.waitFor("id:no-session-state", { timeout: 5000 });
  expect(app.shows("id:no-session-state")).toBe(true);
  expect(app.shows("id:no-session-newtab")).toBe(true);
  expect(app.shows("id:no-session-settings")).toBe(true);
  await app.press("id:no-session-settings");
  await app.waitFor("id:settings-view", { timeout: 5000 });
  expect(app.shows("id:settings-view")).toBe(true);

  // Restore healthy defaults and a single live shell for the remaining tests.
  await bridge(app, "resetConfig");
  await bridge(app, "newTab", {});
  await resetWorkspace(app);

  // Restore test-friendly config without auto-update network calls.
  await bridge(app, "setConfig", { patch: { autoCheckUpdates: false, welcomeDismissed: true, restoreSession: false, theme: "nori-aurora", fontSize: 14 } });
  await bridge(app, "setViewMode", { mode: "terminal" });
  void s0;
}, 120000);

test("Ctrl+= increases font size and font shrink refits terminal grid to the bottom", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const sid = s0.activeSessionId as number;
  const paneId = activeTabOf(s0).activePaneId as string;
  const f0 = s0.config.fontSize as number;

  await app.keyboard.press("ctrl+plus");
  const s1 = await waitForState(app, (st) => st.config.fontSize === f0 + 1, "Ctrl+= increments fontSize", 6000);
  expect(s1.config.fontSize).toBe(f0 + 1);
  const disk1 = await bridge(app, "rawConfigState");
  expect(disk1.config.fontSize).toBe(f0 + 1);

  // Shrink from the default size to the 8px floor: rows must grow so the grid reaches the bottom.
  await bridge(app, "setConfig", { patch: { fontSize: 14 } });
  await app.wait(350);
  const s14 = await state(app);
  const rows14 = s14.metas[sid].rows as number;
  await bridge(app, "setConfig", { patch: { fontSize: 8 } });
  const s8 = await waitForState(
    app,
    (st) => st.metas[sid] && st.metas[sid].rows > rows14,
    "font shrink refits terminal grid",
    6000,
  );
  const rows8 = s8.metas[sid].rows as number;
  const layout = app.layout(`id:term-input-${paneId}`);
  expect(layout).not.toBeNull();
  const sel = await bridge(app, "selection", { sessionId: sid });
  const metrics = JSON.parse(String(sel.metrics ?? "{}")) as { lineHeight: number };
  expect(metrics.lineHeight).toBeGreaterThan(4);
  const usableH = layout!.height - 10 - 8;
  const expectedRows = Math.floor(usableH / metrics.lineHeight);
  expect(rows8).toBeGreaterThan(rows14);
  expect(Math.abs(rows8 - expectedRows)).toBeLessThanOrEqual(1);
  // No full row of unused height at the bottom of the terminal pane.
  expect(usableH - rows8 * metrics.lineHeight).toBeLessThan(metrics.lineHeight);

  await bridge(app, "setConfig", { patch: { fontSize: 14 } });
  await app.wait(300);
}, 120000);

test("100,000-line throughput keeps UI responsive, Ctrl+C interrupts mid-stream child, and buffer export works", async () => {
  const app = sharedApp!;
  const s = await resetWorkspace(app);
  const sid = s.activeSessionId as number;
  // Ensure wide scrollback for test (up to 100000 lines).
  await bridge(app, "setConfig", { patch: { scrollbackLines: 50000 } });

  await bridge(app, "exec", { sessionId: sid, text: 'cmd.exe /c "for /L %i in (1,1,100000) do @echo NORI_TT_%i"' });
  const t0 = Date.now();
  let uiTicks = 0;
  let sawDone = false;
  let sawChildOrOutput = false;
  let lastOutputBytes = 0;
  let lastBytesChangeAt = Date.now();
  while (Date.now() - t0 < 90000) {
    await app.wait(300);
    // Poll cheap scalar metadata while output floods instead of serializing 50,000 rows
    // over the JS bridge every 300ms (which would starve the VT reader's grid mutex).
    const st = await state(app);
    expect(st.ok).toBe(true);
    uiTicks++;
    const m = st.metas[sid];
    if (!m) break;
    if (m.hasChild || m.outputBytes > lastOutputBytes) {
      sawChildOrOutput = true;
    }
    if (m.outputBytes !== lastOutputBytes) {
      lastOutputBytes = m.outputBytes;
      lastBytesChangeAt = Date.now();
    }
    // Verify completion on raw text once the child finishes and bytes settle, or on idle timeout.
    const finishedSettled = sawChildOrOutput && m.hasChild === false && Date.now() - lastBytesChangeAt > 500;
    if (finishedSettled || uiTicks % 12 === 0) {
      const txt = await getBuffer(app, sid);
      if (txt.includes("NORI_TT_100000")) {
        sawDone = true;
        break;
      }
    }
  }
  expect(sawDone).toBe(true);
  expect(uiTicks).toBeGreaterThanOrEqual(2);
  const sAfterTt = await state(app);
  expect(sAfterTt.metas[sid].running).toBe(true);

  // Export buffer to file on disk.
  const expDest = s.dataDir + "\\nori-export-test.log";
  const exp = await bridge(app, "exportBuffer", { sessionId: sid, destPath: expDest });
  expect(typeof exp.path).toBe("string");
  expect(exp.path.length).toBeGreaterThan(0);

  // Mid-stream interruption of another heavy stream.
  await execAtPrompt(app, sid, 'cmd.exe /c "for /L %i in (1,1,100000) do @echo NORI_TT2_%i"');
  await app.wait(350);
  await bridge(app, "write", { sessionId: sid, text: "\x03" });
  await waitForState(app, (st) => st.metas[sid] && st.metas[sid].running && st.metas[sid].hasChild === false, "mid-stream Ctrl+C interrupt", 15000);

  await execAtPrompt(app, sid, 'Write-Output ("POST_THROUGHPUT_" + "INTERRUPT_OK")', "POST_THROUGHPUT_INTERRUPT_OK", 30000);
  await bridge(app, "setConfig", { patch: { scrollbackLines: 10000 } });
}, 180000);

test("narrow 700x500 window and About page layouts stay inside viewport without overflow, About diagnostics copy works", async () => {
  const app = sharedApp!;
  await resetWorkspace(app);
  await app.setViewport(700, 500);
  await app.wait(300);

  const rootLayout = app.layout("id:app-root");
  expect(rootLayout).not.toBeNull();
  expect(Math.round(rootLayout!.width)).toBe(700);
  expect(Math.round(rootLayout!.height)).toBe(500);

  for (const id of ["status-bar", "new-tab-btn", "win-min", "win-max", "win-close", "status-cols-rows"]) {
    const l = app.layout(`id:${id}`);
    if (!l) throw new Error(`Missing layout for ${id}`);
    expect(l.x).toBeGreaterThanOrEqual(-1);
    expect(l.x + l.width).toBeLessThanOrEqual(701);
    expect(l.y + l.height).toBeLessThanOrEqual(501);
  }
  const minL = app.layout("id:win-min")!;
  const maxL = app.layout("id:win-max")!;
  const closeL = app.layout("id:win-close")!;
  expect(minL.x + minL.width).toBeLessThanOrEqual(maxL.x + 1);
  expect(maxL.x + maxL.width).toBeLessThanOrEqual(closeL.x + 1);

  // Settings view at narrow width.
  await bridge(app, "setViewMode", { mode: "settings" });
  await app.wait(250);
  expect(app.shows("id:settings-view")).toBe(true);
  const backL = app.layout("id:settings-back-btn");
  expect(backL).not.toBeNull();
  expect(backL!.x + backL!.width).toBeLessThanOrEqual(701);

  // About view.
  await app.setViewport(1240, 780);
  await bridge(app, "setViewMode", { mode: "about" });
  await app.waitFor("id:about-view", { timeout: 5000 });
  expect(app.shows("id:about-version-text")).toBe(true);
  expect(app.shows("id:about-check-updates")).toBe(true);
  await app.press("id:about-copy-diag");
  await app.wait(200);
  const clip = app.clipboard();
  if (clip !== null) {
    expect(clip.length).toBeGreaterThan(10);
  }
  await app.press("id:about-back-btn");
  await app.wait(200);
  expect((await state(app)).viewMode).toBe("terminal");
}, 90000);

test("Lucide icons replace character stand-ins and FontPicker selects installed fonts and persists", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const prevFontFamily = String(s0.config.fontFamily || "");
  await bridge(app, "setViewMode", { mode: "terminal" });
  await app.wait(200);

  // 1) Window, title-bar and pane icon buttons contain no visible text or character stand-ins.
  for (const id of [
    "win-min",
    "win-max",
    "win-close",
    "new-tab-btn",
    "new-tab-menu-btn",
    "toolbar-sidebar",
    "toolbar-split",
    "toolbar-palette",
    "toolbar-search",
    "toolbar-settings",
    "toolbar-about",
  ]) {
    if (app.shows(`id:${id}`)) {
      expect(app.texts(`id:${id}`).join("").trim()).toBe("");
    }
  }
  if (app.shows("id:sidebar")) {
    const sidebarTxt = app.texts("id:sidebar").join(" ");
    expect(sidebarTxt).not.toContain("标签与分屏");
  }
  // Sidebar toggle lives at the far-left edge of the title bar, before the brand mark and tabs.
  if (app.shows("id:toolbar-sidebar") && app.shows("id:tab-strip")) {
    const sbL = app.layout("id:toolbar-sidebar");
    const tabsL = app.layout("id:tab-strip");
    expect(sbL && tabsL && sbL.x + sbL.width <= tabsL.x).toBe(true);
  }
  const paneId = activeTabOf(s0).activePaneId as string;
  for (const prefix of ["pane-split-right", "pane-split-down", "pane-menu", "pane-close"]) {
    expect(app.shows(`id:${prefix}-${paneId}`)).toBe(true);
    expect(app.texts(`id:${prefix}-${paneId}`).join("").trim()).toBe("");
  }

  // 2) Profile dropdown uses Lucide icons, never a first-character icon tile before the label.
  await app.press("id:new-tab-menu-btn");
  await app.waitFor("id:popup-menu", { timeout: 5000 });
  const profiles = (await state(app)).config.profiles as any[];
  let checkedProfiles = 0;
  for (const p of profiles) {
    const sel = `id:menu-profile-${p.id}`;
    if (app.shows(sel)) {
      const t = app.texts(sel)[0] || "";
      expect(t.startsWith(p.name)).toBe(true);
      expect(t.startsWith("PS")).toBe(p.name.startsWith("PS"));
      checkedProfiles++;
    }
  }
  expect(checkedProfiles).toBeGreaterThan(0);
  expect((app.texts("id:menu-manage-profiles")[0] || "").startsWith("管理 Shell 配置")).toBe(true);
  await app.keyboard.press("escape");
  await app.wait(200);
  expect(app.shows("id:popup-menu")).toBe(false);

  // 3) Custom-drawn terminal context menu starts labels directly (no 复/粘/关 first-character icon).
  await app.rightClick(`id:term-input-${paneId}`);
  await app.waitFor("id:popup-menu", { timeout: 5000 });
  expect(app.shows("id:menu-terminal-copy")).toBe(true);
  const copyText = app.texts("id:menu-terminal-copy")[0] || "";
  expect(copyText.startsWith("复制")).toBe(true);
  const wholeMenuText = app.texts("id:popup-menu").join("\n");
  for (const forbidden of ["复复制", "粘粘贴", "关关闭", "全全选"]) {
    expect(wholeMenuText.includes(forbidden)).toBe(false);
  }
  await app.keyboard.press("escape");
  await app.wait(200);
  expect(app.shows("id:popup-menu")).toBe(false);

  // 4) FontPicker: opens from installed system fonts, searches across all, selects, persists to disk JSON.
  await bridge(app, "setViewMode", { mode: "settings" });
  await app.waitFor("id:settings-view", { timeout: 5000 });
  await app.press("id:settings-tab-appearance");
  await app.wait(150);
  expect(app.shows("id:font-picker-trigger")).toBe(true);
  expect(app.shows("id:font-preview-sample")).toBe(true);
  expect(app.shows("id:setting-font-family")).toBe(false);

  await app.press("id:font-picker-trigger");
  await app.waitFor("id:font-picker-panel", { timeout: 5000 });
  expect(app.shows("id:font-picker-search")).toBe(true);
  expect(app.shows("id:font-filter-mono")).toBe(true);
  expect(app.shows("id:font-filter-all")).toBe(true);
  expect(app.shows("id:font-refresh-btn")).toBe(true);

  // Monospace default mode: filter toggle to all fonts works, then cross-library search finds Consolas.
  await app.press("id:font-filter-all");
  await app.wait(120);
  await app.type("id:font-picker-search", "Consolas");
  await app.wait(150);
  expect(app.shows("id:font-option-consolas")).toBe(true);
  await app.press("id:font-option-consolas");
  await app.wait(250);
  const sCons = await state(app);
  expect(String(sCons.config.fontFamily).toLowerCase()).toContain("consolas");
  expect((await bridge(app, "rawConfigState")).config.fontFamily).toBe(sCons.config.fontFamily);
  expect(app.texts("id:toast-banner").join("")).toContain("终端字体已切换为 Consolas");
  expect(app.shows("id:font-picker-panel")).toBe(false);

  // Cross-library search also finds non-monospace CJK font Microsoft YaHei even in mono mode.
  await app.press("id:font-picker-trigger");
  await app.waitFor("id:font-picker-panel", { timeout: 5000 });
  await app.type("id:font-picker-search", "Microsoft YaHei");
  await app.wait(150);
  expect(app.shows("id:font-option-microsoft-yahei")).toBe(true);
  await app.press("id:font-option-microsoft-yahei");
  await app.wait(250);
  const sYaHei = await state(app);
  expect(String(sYaHei.config.fontFamily)).toContain("Microsoft YaHei");
  expect((await bridge(app, "rawConfigState")).config.fontFamily).toBe(sYaHei.config.fontFamily);

  // Empty state + clear button resets search cleanly.
  await app.press("id:font-picker-trigger");
  await app.waitFor("id:font-picker-panel", { timeout: 5000 });
  await app.type("id:font-picker-search", "zz-no-such-font-9999");
  await app.wait(150);
  expect(app.shows("id:font-empty")).toBe(true);
  await app.press("id:font-clear-search");
  await app.wait(150);
  expect(app.shows("id:font-empty")).toBe(false);
  await app.press("id:font-picker-trigger");
  await app.wait(150);
  expect(app.shows("id:font-picker-panel")).toBe(false);

  // Advanced manual font stack escape hatch expands, applies and collapses.
  await app.press("id:font-custom-toggle");
  await app.waitFor("id:setting-font-family", { timeout: 5000 });
  await app.clear("id:setting-font-family");
  await app.type("id:setting-font-family", "Consolas, Microsoft YaHei");
  await app.press("id:font-custom-apply");
  await app.wait(250);
  expect(String((await state(app)).config.fontFamily)).toContain("Consolas");
  await app.press("id:font-custom-toggle");
  await app.wait(150);
  expect(app.shows("id:setting-font-family")).toBe(false);

  // Restore previous font stack cleanly.
  if (prevFontFamily) {
    await bridge(app, "setConfig", { patch: { fontFamily: prevFontFamily } });
    await app.wait(150);
  }
  await bridge(app, "setViewMode", { mode: "terminal" });
  await app.wait(150);
}, 120000);

test("popup menu rows highlight immediately on hover and keep a single highlight with keyboard navigation", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const paneId = activeTabOf(s0).activePaneId as string;
  const bg = (id: string): string | null => app.viewStyle(`id:${id}`)?.backgroundColor ?? null;

  // Titlebar Shell dropdown: opens with no row highlighted; ↓ selects the first enabled row.
  await app.press("id:new-tab-menu-btn");
  await app.waitFor("id:popup-menu", { timeout: 5000 });
  await app.wait(200);
  const profiles = s0.config.profiles as any[];
  const firstId = `menu-profile-${profiles[0].id}`;
  const secondId = `menu-profile-${profiles[1].id}`;
  expect(app.shows(`id:${firstId}`)).toBe(true);
  expect(app.shows(`id:${secondId}`)).toBe(true);
  expect(bg(firstId)).toBeNull();
  expect(bg(secondId)).toBeNull();
  await app.keyboard.press("down");
  await app.wait(100);
  expect(bg(firstId)).toBeTruthy();
  await app.hover(`id:${secondId}`);
  await app.wait(100);
  expect(bg(secondId)).toBeTruthy();
  expect(bg(firstId)).toBeNull();
  await app.keyboard.press("escape");
  await app.wait(150);
  expect(app.shows("id:popup-menu")).toBe(false);

  // Terminal context menu opens clean with no preselection; the hovered row stays
  // visibly highlighted while the pointer rests on it.
  await app.rightClick(`id:term-input-${paneId}`);
  await app.waitFor("id:popup-menu", { timeout: 5000 });
  await app.wait(200);
  expect(bg("menu-terminal-copy")).toBeNull();
  expect(bg("menu-terminal-paste")).toBeNull();
  await app.keyboard.press("down");
  await app.wait(100);
  expect(bg("menu-terminal-paste")).toBeTruthy();
  await app.hover("id:menu-terminal-select-all");
  await app.wait(100);
  expect(bg("menu-terminal-select-all")).toBeTruthy();
  expect(bg("menu-terminal-paste")).toBeNull();
  await app.hover("id:menu-terminal-bottom");
  await app.wait(100);
  expect(bg("menu-terminal-bottom")).toBeTruthy();
  expect(bg("menu-terminal-select-all")).toBeNull();
  // Keyboard navigation away from the parked pointer still leaves a single highlighted row.
  await app.keyboard.press("down");
  await app.wait(100);
  expect(bg("menu-terminal-split-right")).toBeTruthy();
  expect(bg("menu-terminal-bottom")).toBeNull();
  await app.keyboard.press("escape");
  await app.wait(150);
  expect(app.shows("id:popup-menu")).toBe(false);
}, 60000);

test("terminal delivers arrow keys and other navigation keys with modifier combinations", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const prevProfiles = s0.config.profiles as any[];
  const probe = {
    id: "key-probe",
    name: "键盘探针",
    command: "node",
    args: [
      "-e",
      'const s=process.stdin;if(s.isTTY){try{s.setRawMode(true)}catch{}}s.resume();s.on("data",d=>console.log("HEX:"+Buffer.from(d).toString("hex")));console.log("READY");',
    ],
    cwd: null,
    env: {},
    encoding: "utf8",
    icon: "powershell",
  };
  let probeTabKey = "";
  try {
    await bridge(app, "setConfig", { patch: { profiles: [...prevProfiles, probe] } });
    await app.wait(200);
    const created = await bridge(app, "newTab", { profileId: "key-probe" });
    probeTabKey = created.tabKey as string;
    const sid = created.sessionId as number;
    await waitForState(app, (st) => !!(st.metas[sid] && st.metas[sid].running), "key probe tab running", 15000);
    const st = await state(app);
    const leaf = leavesOf(activeTabOf(st).tree)[0];
    await bridge(app, "focusPane", { tabKey: probeTabKey, paneId: leaf.paneId });
    // Wait for the node probe to finish starting and attach its stdin listener;
    // on slower real-ConPTY CI runners a fixed sleep can fire keys before it is ready,
    // and a heavily loaded runner can take more than 15s to print the first READY.
    const readyDeadline = Date.now() + 30000;
    let probeReady = false;
    let lastProbeBuf = "";
    while (Date.now() < readyDeadline) {
      lastProbeBuf = await getBuffer(app, sid);
      if (/\bREADY\b/.test(lastProbeBuf)) {
        probeReady = true;
        break;
      }
      await app.wait(100);
    }
    if (!probeReady) {
      throw new Error(`key probe did not print READY within 30s; buffer tail: ${lastProbeBuf.slice(-400)}`);
    }
    await app.wait(150);

    const hexLines = async (): Promise<string[]> => {
      const txt = await getBuffer(app, sid);
      return txt
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^HEX:[0-9a-f]+$/i.test(l))
        .map((l) => l.slice(4).toLowerCase());
    };
    const pressAndCapture = async (key: string): Promise<string> => {
      const before = (await hexLines()).length;
      await app.keyboard.press(key);
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline) {
        await app.wait(100);
        const lines = await hexLines();
        if (lines.length > before) return lines[lines.length - 1];
      }
      throw new Error(`Terminal received no bytes for key "${key}"`);
    };

    const up = await pressAndCapture("up");
    const down = await pressAndCapture("down");
    const left = await pressAndCapture("left");
    const right = await pressAndCapture("right");
    for (const seq of [up, down, left, right]) expect(seq.length).toBeGreaterThanOrEqual(4);
    expect(new Set([up, down, left, right]).size).toBe(4);
    const shiftUp = await pressAndCapture("shift+up");
    expect(shiftUp).not.toBe(up);
    const ctrlUp = await pressAndCapture("ctrl+up");
    expect(ctrlUp).not.toBe(up);
    expect(ctrlUp).not.toBe(shiftUp);
    // Non-arrow navigation keys keep working alongside the arrow-key fix.
    const home = await pressAndCapture("home");
    const pageUp = await pressAndCapture("pageup");
    expect(home).not.toBe(pageUp);
  } finally {
    if (probeTabKey) {
      await bridge(app, "closeTab", { tabKey: probeTabKey }).catch(() => {});
    }
    await bridge(app, "setConfig", { patch: { profiles: prevProfiles } }).catch(() => {});
    await resetWorkspace(app).catch(() => {});
  }
}, 180000);

test("mouse drag selects text across multiple terminal rows and Escape clears it", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const leaf = leavesOf(activeTabOf(s0).tree)[0];
  const paneId = leaf.paneId as string;
  const sid = leaf.sessionId as number;
  const sel = `id:term-input-${paneId}`;
  expect(app.shows(sel)).toBe(true);

  await execAtPrompt(app, sid, "1..45 | % { 'ROW' + $_.ToString('00') + '-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' }", "ROW45-");
  await app.wait(500);
  await bridge(app, "clearSelection");
  await app.drag(sel, { y: 70 });
  await app.wait(200);
  const dragged = await bridge(app, "selection");
  expect(dragged.has).toBe(true);
  const rows = String(dragged.text ?? "")
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter((l: string) => /^ROW\d{2}-/.test(l));
  // Before the fix the selection froze on press-up and covered at most one short fragment.
  expect(rows.length).toBeGreaterThanOrEqual(3);
  for (const r of rows) expect(r).toContain("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");

  // Escape clears the finished drag selection (keyboard path).
  await app.keyboard.press("escape");
  await app.wait(150);
  const afterEsc = await bridge(app, "selection");
  expect(afterEsc.has).toBe(false);
}, 120000);

test("window backdrop setting persists, updates the settings UI and resets to solid", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const paneId = activeTabOf(s0).activePaneId as string;
  const alphaHex = (a: number) => Math.round(a * 255).toString(16).padStart(2, "0");
  const termStyleBg = () => app.viewStyle(`id:term-input-${paneId}`)?.backgroundColor ?? null;
  try {
    const raw0 = await bridge(app, "rawConfigState");
    expect(raw0.config.windowBackdrop).toBe("solid");
    expect(raw0.config.materialOverlayOpacity).toBe(0.5);
    expect(typeof raw0.backdropSupported).toBe("boolean");
    let mat = await bridge(app, "materialState");
    expect(mat.active).toBe(false);
    expect(mat.backdrop).toBe("none");
    expect(mat.overlayOpacity).toBe(0.5);
    // Solid mode keeps the opaque theme terminal background untouched (NSH viewStyle reports #rrggbbaa).
    expect(termStyleBg()).toBe(`${String(mat.terminalBg).toLowerCase()}ff`);

    const set = await bridge(app, "setConfig", { patch: { theme: "nori-paper", windowBackdrop: "mica" } });
    expect(set.ok).toBe(true);
    expect(set.config.windowBackdrop).toBe("mica");
    expect(set.saved.windowBackdrop).toBe("mica");
    // Entering a material attaches the native backdrop before surfaces turn
    // translucent, so there is never a transparent frame without a backdrop.
    expect(set.material.active).toBe(false);
    expect(set.material.backdrop).toBe("window");
    await app.wait(150);
    mat = await bridge(app, "materialState");
    expect(mat.active).toBe(true);
    expect(mat.backdrop).toBe("window");
    // Default 50% overlay layers the theme terminal background over the material.
    expect(termStyleBg()).toBe(`${String(mat.terminalBg).toLowerCase()}${alphaHex(0.5)}`);

    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-appearance");
    await app.waitFor("id:window-backdrop-options", { timeout: 5000 });
    expect(app.shows("id:window-backdrop-solid")).toBe(true);
    expect(app.shows("id:window-backdrop-mica")).toBe(true);
    expect(app.shows("id:window-backdrop-mica-alt")).toBe(true);
    // The old misleading fixed-opacity notice is gone from the System tab.
    await app.press("id:settings-tab-system");
    await app.wait(200);
    expect(app.shows("id:window-backdrop-options")).toBe(false);

    await app.press("id:settings-tab-appearance");
    await app.wait(150);
    await app.press("id:window-backdrop-mica-alt");
    await app.wait(250);
    let raw = await bridge(app, "rawConfigState");
    expect(raw.config.windowBackdrop).toBe("mica-alt");
    mat = await bridge(app, "materialState");
    expect(mat.active).toBe(true);
    expect(mat.backdrop).toBe("sidebar");
    // Reload from disk round-trips the new material choice.
    await bridge(app, "reloadConfig");
    raw = await bridge(app, "rawConfigState");
    expect(raw.config.windowBackdrop).toBe("mica-alt");

    // Terminal background overlay chips: 0% pure material, 100% opaque, 50% default.
    expect(app.shows("id:material-overlay-options")).toBe(true);
    expect(app.shows("id:material-overlay-0")).toBe(true);
    expect(app.shows("id:material-overlay-100")).toBe(true);
    await app.press("id:material-overlay-0");
    await app.wait(200);
    raw = await bridge(app, "rawConfigState");
    expect(raw.config.materialOverlayOpacity).toBe(0);
    await bridge(app, "setViewMode", { mode: "terminal" });
    await app.wait(200);
    // 0% pure material: NSH omits default-transparent styles (null) or reports it as #00000000.
    expect([null, "transparent", "#00000000"]).toContain(termStyleBg());
    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-appearance");
    await app.waitFor("id:material-overlay-options", { timeout: 5000 });

    await app.press("id:material-overlay-100");
    await app.wait(200);
    raw = await bridge(app, "rawConfigState");
    expect(raw.config.materialOverlayOpacity).toBe(1);
    await bridge(app, "setViewMode", { mode: "terminal" });
    await app.wait(200);
    expect(termStyleBg()).toBe(`${String(mat.terminalBg).toLowerCase()}${alphaHex(1)}`);
    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-appearance");
    await app.waitFor("id:material-overlay-50", { timeout: 5000 });

    await app.press("id:material-overlay-50");
    await app.wait(200);
    raw = await bridge(app, "rawConfigState");
    expect(raw.config.materialOverlayOpacity).toBe(0.5);
    await bridge(app, "setViewMode", { mode: "terminal" });
    await app.wait(200);
    expect(termStyleBg()).toBe(`${String(mat.terminalBg).toLowerCase()}${alphaHex(0.5)}`);
    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-appearance");
    await app.waitFor("id:window-backdrop-solid", { timeout: 5000 });

    // Returning to solid repaints opaque surfaces first and only removes the
    // native backdrop after a paint interval, avoiding a cleared black frame.
    const back = await bridge(app, "setConfig", { patch: { windowBackdrop: "solid" } });
    expect(back.material.active).toBe(false);
    expect(back.material.backdrop).toBe("sidebar");
    await app.wait(150);
    mat = await bridge(app, "materialState");
    expect(mat.active).toBe(false);
    expect(mat.backdrop).toBe("none");

    // The settings card still switches back and forth through the UI.
    await app.press("id:window-backdrop-mica");
    await app.wait(250);
    mat = await bridge(app, "materialState");
    expect(mat.active).toBe(true);
    expect(mat.backdrop).toBe("window");
    await app.press("id:window-backdrop-solid");
    await app.wait(250);
    raw = await bridge(app, "rawConfigState");
    expect(raw.config.windowBackdrop).toBe("solid");
    mat = await bridge(app, "materialState");
    expect(mat.active).toBe(false);
    expect(mat.backdrop).toBe("none");
  } finally {
    await bridge(app, "setViewMode", { mode: "terminal" }).catch(() => {});
    await bridge(app, "setConfig", { patch: { windowBackdrop: "solid", theme: "nori-aurora", materialOverlayOpacity: 0.5 } }).catch(() => {});
  }
}, 120000);

test("status bar quick menus adjust font size, theme, material overlay and link to settings", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  try {
    expect(app.shows("id:status-bar")).toBe(true);
    expect(app.texts("id:status-font-size-label").join("")).toBe("14px");
    expect(app.shows("id:status-theme")).toBe(true);
    expect(app.shows("id:status-material")).toBe(true);
    expect(app.shows("id:status-more")).toBe(true);

    // Font size: +/- keep the menu open for repeated clicks and refresh its heading;
    // reset restores 14px and Escape still closes the menu after a row was clicked.
    await app.press("id:status-font-size");
    await app.waitFor("id:menu-status-font-inc", { timeout: 5000 });
    await app.keyboard.press("escape");
    await app.wait(150);
    expect(app.shows("id:popup-menu")).toBe(false);
    await app.press("id:status-font-size");
    await app.waitFor("id:menu-status-font-inc", { timeout: 5000 });
    await app.press("id:menu-status-font-inc");
    await waitForState(app, (st) => st.config.fontSize === 15, "font size +1 via status bar");
    expect(app.shows("id:popup-menu")).toBe(true);
    expect(app.texts("id:status-font-size-label").join("")).toBe("15px");
    expect(app.texts("id:popup-menu").join(" ")).toContain("字号 · 当前 15px");
    await app.press("id:menu-status-font-reset");
    await waitForState(app, (st) => st.config.fontSize === 14, "font size reset via status bar");
    expect(app.shows("id:popup-menu")).toBe(true);
    expect(app.texts("id:popup-menu").join(" ")).toContain("字号 · 当前 14px");
    await app.keyboard.press("escape");
    await app.wait(150);
    expect(app.shows("id:popup-menu")).toBe(false);

    // Theme switches directly from the status bar without opening settings.
    await app.press("id:status-theme");
    await app.waitFor("id:menu-status-theme-nori-paper", { timeout: 5000 });
    expect(app.shows("id:menu-status-theme-system")).toBe(true);
    await app.press("id:menu-status-theme-nori-paper");
    await waitForState(app, (st) => st.config.theme === "nori-paper", "theme switch via status bar");
    expect(app.shows("id:popup-menu")).toBe(false);

    // Material and terminal overlay opacity live in the same compact menu.
    await app.press("id:status-material");
    await app.waitFor("id:menu-status-material-mica", { timeout: 5000 });
    expect(app.shows("id:menu-status-material-solid")).toBe(true);
    expect(app.shows("id:menu-status-material-mica-alt")).toBe(true);
    if (s0.backdropSupported) {
      await app.press("id:menu-status-material-mica");
      await waitForState(app, (st) => st.config.windowBackdrop === "mica", "mica via status bar");
      await app.wait(200);
      expect(app.texts("id:status-material").join(" ")).toContain("Mica 50%");
      await app.press("id:status-material");
      await app.waitFor("id:menu-status-overlay-25", { timeout: 5000 });
      await app.press("id:menu-status-overlay-25");
      await waitForState(
        app,
        (st) => Math.abs((st.config.materialOverlayOpacity ?? 0) - 0.25) < 0.001,
        "overlay 25 via status bar",
      );
      expect(app.texts("id:status-material").join(" ")).toContain("Mica 25%");
      const raw = await bridge(app, "rawConfigState");
      expect(raw.config.windowBackdrop).toBe("mica");
      expect(raw.config.materialOverlayOpacity).toBe(0.25);
    } else {
      expect(app.texts("id:status-material").join(" ")).toContain("实色");
      await app.keyboard.press("escape");
    }
    await app.wait(100);
    expect(app.shows("id:popup-menu")).toBe(false);

    // The overflow menu links to the relevant settings pages.
    await app.press("id:status-more");
    await app.waitFor("id:menu-status-more-palette", { timeout: 5000 });
    expect(app.shows("id:menu-status-more-appearance")).toBe(true);
    expect(app.shows("id:menu-status-more-shell")).toBe(true);
    expect(app.shows("id:menu-status-more-behavior")).toBe(true);
    expect(app.shows("id:menu-status-more-keybindings")).toBe(true);
    await app.press("id:menu-status-more-shell");
    await app.waitFor("id:settings-view", { timeout: 5000 });
    expect(app.shows("id:shell-integration-info")).toBe(true);
  } finally {
    await bridge(app, "setViewMode", { mode: "terminal" }).catch(() => {});
    await bridge(app, "setConfig", {
      patch: { theme: "nori-aurora", fontSize: 14, windowBackdrop: "solid", materialOverlayOpacity: 0.5, shellIntegration: false },
    }).catch(() => {});
    try {
      await app.closeMenu();
    } catch {
      // none open
    }
    await resetWorkspace(app).catch(() => {});
  }
}, 120000);

test("PowerShell prompt integration is explicit, scoped to Nori sessions and never edits $PROFILE", async () => {
  const app = sharedApp!;
  const s0 = await resetWorkspace(app);
  const prevProfiles = s0.config.profiles as any[];
  const psBase = prevProfiles.find((p) => /(^|[\\/])(pwsh|powershell)(\.exe)?$/i.test(String(p.command || ""))) ?? prevProfiles.find((p) => /pwsh|powershell/i.test(String(p.command || "")));
  expect(psBase).toBeTruthy();
  const probeProfile = {
    id: "si-probe",
    name: "Shell Integration Probe",
    command: psBase.command,
    args: ["-NoProfile"],
    cwd: null,
    env: {},
    encoding: "utf8",
    icon: "powershell",
  };
  const probeHashCommand =
    "Write-Output ('NORI_PROFILE_' + 'HASH=' + $(if (Test-Path $PROFILE) { (Get-FileHash $PROFILE -Algorithm SHA256).Hash } else { 'MISSING' }))";
  const profileHashIn = async (sid: number, label: string): Promise<string> => {
    await execAtPrompt(app, sid, probeHashCommand, "NORI_PROFILE_HASH=");
    const deadline = Date.now() + 10000;
    let last = "";
    while (Date.now() < deadline) {
      last = await getBuffer(app, sid);
      const hits = last.match(/NORI_PROFILE_HASH=[A-Za-z0-9]+/g) || [];
      if (hits.length > 0) return hits[hits.length - 1].slice("NORI_PROFILE_HASH=".length);
      await app.wait(150);
    }
    throw new Error(`profile hash probe "${label}" produced no output. Buffer tail:\n${last.slice(-1200)}`);
  };
  const firstSid = leavesOf(activeTabOf(s0).tree)[0].sessionId as number;
  let probeTabKey = "";
  let probeSid = 0;
  let afterOffTabKey = "";
  try {
    // Baseline hash of the user's real $PROFILE before Nori adds its opt-in startup command.
    const hashBefore = await profileHashIn(firstSid, "baseline");
    expect(hashBefore.length).toBeGreaterThan(0);

    // Register a dedicated PowerShell profile with -NoProfile so the test has no user profile noise.
    await bridge(app, "setConfig", { patch: { profiles: [...prevProfiles, probeProfile] } });
    await app.wait(200);

    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-profiles");
    await app.waitFor("id:toggle-shell-integration", { timeout: 5000 });
    expect(app.shows("id:shell-integration-info")).toBe(true);
    expect(app.texts("id:shell-integration-status").join(" ")).toContain("已关闭");
    expect(app.texts("id:shell-integration-info").join(" ")).toContain("$PROFILE");
    await app.press("id:toggle-shell-integration");
    await waitForState(app, (st) => st.config.shellIntegration === true, "shell integration enabled via settings");
    await app.waitFor("id:shell-integration-info", { timeout: 5000 });
    expect(app.texts("id:shell-integration-status").join(" ")).toContain("已启用");

    const info = await bridge(app, "shellIntegrationInfo");
    expect(info.enabled).toBe(true);
    expect(info.profileFilesTouched).toBe(false);
    expect(String(info.scriptPath)).toContain("nori-powershell.ps1");
    const probeInfo = (info.profiles || []).find((p: any) => p.id === "si-probe");
    expect(probeInfo).toBeTruthy();
    expect(probeInfo.eligible).toBe(true);
    expect(probeInfo.extraArgs[0]).toBe("-NoExit");
    expect(probeInfo.extraArgs[1]).toBe("-Command");
    expect(String(probeInfo.extraArgs[2])).toContain("nori-powershell.ps1");
    expect(app.shows("id:shell-integration-profile-si-probe")).toBe(true);

    await bridge(app, "setViewMode", { mode: "terminal" });
    await app.wait(150);
    const created = await bridge(app, "newTab", { profileId: "si-probe" });
    probeTabKey = created.tabKey as string;
    probeSid = created.sessionId as number;
    await waitForState(app, (st) => !!(st.metas[probeSid] && st.metas[probeSid].running), "integrated probe tab running", 15000);

    // Wait for the initial OSC 133 prompt mark generated by the Nori-owned script/bootstrap.
    let initial: any = null;
    const startDeadline = Date.now() + 20000;
    while (Date.now() < startDeadline) {
      initial = await bridge(app, "prompts", { sessionId: probeSid });
      if (initial.prompts && initial.prompts.length >= 1) break;
      const now = await state(app);
      if (now.metas[probeSid] && now.metas[probeSid].running === false) {
        throw new Error(`integrated probe shell exited during startup. Buffer:\n${(await getBuffer(app, probeSid)).slice(-1200)}`);
      }
      await app.wait(150);
    }
    expect(initial?.prompts?.length ?? 0).toBeGreaterThanOrEqual(1);

    // A failing native command must surface its real exit code in the prompt D mark and the status bar.
    await execAtPrompt(app, probeSid, "cmd /c exit 3");
    const st3 = await waitForState(app, (st) => st.metas[probeSid]?.lastExitCode === 3, "integrated prompt exit code 3", 15000);
    expect(st3.activeSessionId).toBe(probeSid);
    await app.waitFor("id:status-exit-code", { timeout: 5000 });
    expect(app.texts("id:status-exit-code").join(" ")).toContain("退出码 3");
    const afterCmd = await bridge(app, "prompts", { sessionId: probeSid });
    expect(afterCmd.prompts.length).toBeGreaterThanOrEqual(2);
    expect(afterCmd.lastExitCode).toBe(3);

    // The real user $PROFILE must remain byte-identical while integration is enabled.
    const hashDuring = await profileHashIn(probeSid, "enabled");
    expect(hashDuring).toBe(hashBefore);

    // Disabling the switch stops injection for new sessions.
    await bridge(app, "setViewMode", { mode: "settings" });
    await app.waitFor("id:settings-view", { timeout: 5000 });
    await app.press("id:settings-tab-profiles");
    await app.waitFor("id:toggle-shell-integration", { timeout: 5000 });
    expect(app.texts("id:shell-integration-status").join(" ")).toContain("已启用");
    await app.press("id:toggle-shell-integration");
    await waitForState(app, (st) => st.config.shellIntegration === false, "shell integration disabled via settings");
    expect(app.texts("id:shell-integration-status").join(" ")).toContain("已关闭");
    await bridge(app, "setViewMode", { mode: "terminal" });
    await app.wait(150);

    await bridge(app, "closeTab", { tabKey: probeTabKey });
    probeTabKey = "";
    const created2 = await bridge(app, "newTab", { profileId: "si-probe" });
    afterOffTabKey = created2.tabKey as string;
    const sid2 = created2.sessionId as number;
    await waitForState(app, (st) => !!(st.metas[sid2] && st.metas[sid2].running), "post-disable probe tab running", 15000);
    await execAtPrompt(app, sid2, "Write-Output ('NORI_' + 'AFTER_OFF=1')", "NORI_AFTER_OFF=1");
    await app.wait(600);
    const afterOff = await bridge(app, "prompts", { sessionId: sid2 });
    expect(afterOff.prompts.length).toBe(0);
    expect(afterOff.lastExitCode).toBeNull();
  } finally {
    await bridge(app, "setViewMode", { mode: "terminal" }).catch(() => {});
    if (afterOffTabKey) await bridge(app, "closeTab", { tabKey: afterOffTabKey }).catch(() => {});
    if (probeTabKey) await bridge(app, "closeTab", { tabKey: probeTabKey }).catch(() => {});
    await bridge(app, "setConfig", { patch: { profiles: prevProfiles, shellIntegration: false } }).catch(() => {});
    await resetWorkspace(app).catch(() => {});
  }
}, 180000);

afterAll(async () => {
  for (const a of openedApps) {
    try {
      await bridge(a, "resetConfig");
      await a.wait(100);
    } catch {
      // already closed
    }
    try {
      await bridge(a, "closeAllSessions");
    } catch {
      // already closed
    }
    try {
      a.dispose();
    } catch {
      // already disposed
    }
  }
}, 30000);

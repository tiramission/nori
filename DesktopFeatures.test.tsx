import { afterAll, beforeAll, expect, open, test } from "nsh/test";
import type { App } from "nsh/test";
import { homedir } from "os";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "fs/promises";

/**
 * Real Windows desktop-target verification for #10/#11/#15 (multi-window, tab
 * tear-out and Quake dropdown panel). Run explicitly with:
 *   nsh test DesktopFeatures.test.tsx --target windows --headless --reporter default
 * Uses the file bridge because host events are unavailable on desktop targets.
 */

interface BridgeReply { id: string; ok: boolean; data?: any; error?: string; }
let seq = 0;
let app: App | null = null;
const BRIDGE_DIR = `${homedir().replace(/\\/g, "/")}/.nori-test-bridge`;

async function bridge(action: string, args: Record<string, unknown> = {}, timeoutMs = 30000): Promise<any> {
  const id = `d${++seq}-${Date.now().toString(36)}`;
  await mkdir(BRIDGE_DIR, { recursive: true });
  const tmpPath = `${BRIDGE_DIR}/req-${id}.tmp`;
  const reqPath = `${BRIDGE_DIR}/req-${id}.json`;
  await writeFile(tmpPath, JSON.stringify({ id, action, args }));
  await rename(tmpPath, reqPath);
  const resPath = `${BRIDGE_DIR}/res-${id}.json`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let raw = "";
    try { raw = await readFile(resPath, "utf8"); } catch { raw = ""; }
    if (raw) {
      await unlink(resPath).catch(() => {});
      const d = JSON.parse(raw) as BridgeReply;
      if (d.id === id) {
        if (!d.ok) throw new Error(`Bridge ${action} failed: ${d.error}`);
        return d.data;
      }
    }
    await new Promise((r) => setTimeout(r, 45));
  }
  throw new Error(`Bridge ${action} timed out`);
}

function leaves(node: any): any[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  if (node.type === "split") return [...leaves(node.first), ...leaves(node.second)];
  return [];
}

beforeAll(async () => {
  await mkdir(BRIDGE_DIR, { recursive: true });
  for (const n of await readdir(BRIDGE_DIR).catch(() => [] as string[])) {
    if (/^(req|res)-d/.test(n) || /^(req|res|claim)-/.test(n)) await unlink(`${BRIDGE_DIR}/${n}`).catch(() => {});
  }
  app = await open("./App.tsx");
  await bridge("cancelClose");
  await bridge("resetConfig").catch(() => {});
  await bridge("setConfig", { patch: { autoCheckUpdates: false, welcomeDismissed: true, restoreSession: false, confirmCloseActive: false, maxWindows: 8, quakeEnabled: false, workspaceTemplates: [] } });
  const st: any = await bridge("quakeState");
  for (const id of st.windows || []) {
    if (id !== "main") await bridge("closeWindow", { id }).catch(() => {});
  }
  await app.wait(400);
}, 120000);

afterAll(async () => {
  if (app) {
    try {
      await bridge("setConfig", { patch: { quakeEnabled: false, restoreSession: false } });
    } catch { /* ignore */ }
    try {
      const st: any = await bridge("quakeState");
      for (const id of st.windows || []) {
        if (id !== "main") await bridge("closeWindow", { id }).catch(() => {});
      }
    } catch { /* ignore */ }
    try { await bridge("closeAllSessions"); } catch { /* ignore */ }
    try { await bridge("resetConfig"); } catch { /* ignore */ }
    try { app.dispose(); } catch { /* ignore */ }
  }
}, 30000);

test("real native secondary window opens, isolates a tab, and moves tabs across workspaces", async () => {
  const a = app!;
  // Normalize main workspace to one tab with two tabs for tear-out.
  let s: any = await bridge("state", { windowId: "main" });
  for (let i = s.tabs.length - 1; i >= 1; i--) await bridge("closeTab", { tabKey: s.tabs[i].key, windowId: "main" });
  await bridge("newTab", { windowId: "main" });
  s = await bridge("state", { windowId: "main" });
  expect(s.tabs.length).toBe(2);
  const mainTabKey = s.tabs[0].key as string;
  const movedTabKey = s.tabs[1].key as string;

  // Real pointer drag reorder in the tab strip: drag the second tab onto the left half of
  // the first tab and expect reorder on drop (native drag-value destination + insertion line).
  const firstRect = a.layout(`id:tab-pill-${mainTabKey}`);
  const secondRect = a.layout(`id:tab-pill-${movedTabKey}`);
  expect(firstRect).not.toBeNull();
  expect(secondRect).not.toBeNull();
  const dragDx = Math.round(firstRect!.x + 8 - (secondRect!.x + secondRect!.width / 2));
  await a.drag(`id:tab-pill-${movedTabKey}`, { x: dragDx, y: 0 });
  await a.wait(400);
  const reordered: any = await bridge("state", { windowId: "main" });
  expect(reordered.tabs[0].key).toBe(movedTabKey);
  expect(reordered.tabs[1].key).toBe(mainTabKey);

  const created: any = await bridge("newWindow", {});
  expect(created.windowId).toBeTruthy();
  const w1 = created.windowId as string;
  await a.wait(800);
  expect(a.windowIds()).toContain(w1);
  const w1State = a.window(w1).state();
  expect(w1State).not.toBeNull();
  expect(w1State!.visible).toBe(true);
  const w1Snap: any = await bridge("state", { windowId: w1 });
  expect(w1Snap.tabs.length).toBe(1);
  expect(w1Snap.tabs[0].profileId).toBeTruthy();

  // Move a tab from main to a brand-new native window.
  const moved: any = await bridge("moveTabToNewWindow", { tabKey: movedTabKey, windowId: "main" });
  expect(moved.windowId).toBeTruthy();
  const w2 = moved.windowId as string;
  await a.wait(700);
  expect(a.windowIds()).toContain(w2);
  const mainAfter: any = await bridge("state", { windowId: "main" });
  expect(mainAfter.tabs.length).toBe(1);
  expect(mainAfter.tabs[0].key).toBe(mainTabKey);
  const w2Snap: any = await bridge("state", { windowId: w2 });
  expect(w2Snap.tabs.length).toBe(1);
  expect(w2Snap.tabs[0].key).toBe(movedTabKey);
  expect(leaves(w2Snap.tabs[0].tree).length).toBe(1);

  // Close secondaries via the same path as their close buttons; main remains untouched.
  await bridge("closeWindow", { id: w2 });
  await bridge("closeWindow", { id: w1 });
  await a.wait(500);
  expect(a.windowIds()).not.toContain(w1);
  expect(a.windowIds()).not.toContain(w2);
  const mainStill: any = await bridge("state", { windowId: "main" });
  expect(mainStill.tabs.length).toBe(1);
}, 120000);

test("quake panel opens as a top-anchored borderless window, toggles visibility and stays out of normal workspaces", async () => {
  const a = app!;
  await bridge("setConfig", { patch: { quakeEnabled: true, quakeHotkey: "Ctrl+Alt+Q", quakeHeightPercent: 45, quakeFullWidth: true, quakeHideOnBlur: false } });
  let enabled: any = await bridge("quakeState");
  for (let i = 0; i < 16 && (enabled.status === "off" || enabled.status === "registering"); i++) {
    await a.wait(250);
    enabled = await bridge("quakeState");
  }
  if (enabled.status !== "registered") throw new Error(`quake shortcut status=${enabled.status} detail=${enabled.detail}`);
  expect(enabled.detail).toBe("Ctrl+Alt+Q");
  const info: any = await bridge("quakeState");
  const target = info.bounds as { x: number; y: number; width: number; height: number };
  expect(target.height).toBeGreaterThanOrEqual(220);

  const shown: any = await bridge("showQuake", {});
  await a.wait(800);
  expect(shown.visible).toBe(true);
  expect(a.windowIds()).toContain("quake");
  const qs = a.window("quake").state();
  expect(qs).not.toBeNull();
  expect(qs!.visible).toBe(true);
  // Top edge flush with the display work area; width/height track the configured dropdown size.
  const bound = qs!.bounds;
  expect(Math.abs(bound.origin.y - target.y)).toBeLessThanOrEqual(12);
  expect(Math.abs(bound.origin.x - target.x)).toBeLessThanOrEqual(12);
  expect(Math.abs(bound.size.width - target.width)).toBeLessThanOrEqual(24);
  expect(Math.abs(bound.size.height - target.height)).toBeLessThanOrEqual(24);
  const quakeSnap: any = await bridge("state", { windowId: "quake" });
  expect(quakeSnap.tabs.length).toBeGreaterThanOrEqual(1);
  // Normal workspace listing never exposes the quake panel.
  const st: any = await bridge("state");
  expect(st.windows.map((w: any) => w.id)).not.toContain("quake");

  // Regression: focusing another window (e.g. clicking the Settings test
  // button) leaves Quake visible but unfocused; toggling must still dismiss it.
  await bridge("focusWindow", { id: "main" });
  await a.wait(300);
  const qsUnfocused = a.window("quake").state();
  expect(qsUnfocused?.visible).toBe(true);
  expect(qsUnfocused?.focused).toBe(false);
  const hiddenByToggle: any = await bridge("toggleQuake", {});
  await a.wait(400);
  expect(hiddenByToggle.visible).toBe(false);
  const qsAfterToggle = a.window("quake").state();
  expect(!qsAfterToggle || qsAfterToggle.visible === false).toBe(true);

  const shown2: any = await bridge("toggleQuake", {});
  await a.wait(600);
  expect(shown2.visible).toBe(true);
  await bridge("toggleQuake", {});
  await a.wait(400);

  // Regression (#46): with hide-on-blur enabled (the default), clicking the Settings
  // button blurs Quake and auto-hides it before onPress runs. That auto-hide belongs to
  // the "收起 Quake 窗口" click, so the Settings action must keep it hidden instead of
  // toggling it back on; the next click summons it again.
  await bridge("setConfig", { patch: { quakeHideOnBlur: true } });
  const shownRace: any = await bridge("showQuake", {});
  await a.wait(600);
  expect(shownRace.visible).toBe(true);
  await bridge("focusWindow", { id: "main" });
  await a.wait(300);
  expect(a.window("quake").state()?.visible).toBe(false);
  const afterCollapse: any = await bridge("toggleQuakeFromSettings", {});
  await a.wait(350);
  expect(afterCollapse.visible).toBe(false);
  expect(a.window("quake").state()?.visible).toBe(false);
  const afterReopen: any = await bridge("toggleQuakeFromSettings", {});
  await a.wait(600);
  expect(afterReopen.visible).toBe(true);
  expect(a.window("quake").state()?.visible).toBe(true);
  await bridge("toggleQuake", {});
  await a.wait(400);
  await bridge("setConfig", { patch: { quakeHideOnBlur: false } });

  // Typing `exit` in the Quake shell closes the panel and resets its workspace;
  // the next invocation opens a fresh shell.
  const shown3: any = await bridge("showQuake", {});
  await a.wait(600);
  expect(shown3.visible).toBe(true);
  await bridge("exec", { windowId: "quake", text: "exit" });
  for (let i = 0; i < 25; i++) {
    await a.wait(200);
    if (!a.windowIds().includes("quake")) break;
  }
  expect(a.windowIds()).not.toContain("quake");
  const afterExit: any = await bridge("quakeState");
  expect(afterExit.visible).toBe(false);
  const fresh: any = await bridge("showQuake", {});
  await a.wait(600);
  expect(fresh.visible).toBe(true);
  expect(a.windowIds()).toContain("quake");
  const freshSnap: any = await bridge("state", { windowId: "quake" });
  expect(freshSnap.tabs.length).toBeGreaterThanOrEqual(1);

  await bridge("setConfig", { patch: { quakeEnabled: false } });
  await a.wait(500);
  expect(a.windowIds()).not.toContain("quake");
  const off: any = await bridge("quakeState");
  expect(off.status).toBe("off");
  expect(off.visible).toBe(false);
}, 120000);

test("v2 saved session restores secondary native windows; closing one keeps the other's session alive", async () => {
  const a = app!;
  const st0: any = await bridge("state");
  const profId = st0.config.profiles[0].id as string;
  const leaf = (paneId: string, cwd: string) => ({
    type: "leaf",
    paneId,
    sessionId: 0,
    profileId: profId,
    cwd,
  });
  const raw = JSON.stringify({
    version: 2,
    windows: [
      {
        id: "main",
        activeTabKey: "t101",
        tabs: [
          {
            key: "t101",
            profileId: profId,
            title: "main",
            cwd: "C:\\Windows",
            tree: leaf("p101", "C:\\Windows"),
            activePaneId: "p101",
          },
        ],
      },
      {
        id: "w9",
        activeTabKey: "t102",
        tabs: [
          {
            key: "t102",
            profileId: profId,
            title: "split",
            cwd: "C:\\Windows",
            tree: {
              type: "split",
              id: "s1",
              dir: "row",
              ratio: 0.5,
              first: leaf("p102", "C:\\Windows"),
              second: leaf("p103", "C:\\Windows"),
            },
            activePaneId: "p102",
          },
        ],
      },
    ],
  });
  const restored = await bridge("restoreSavedWorkspace", { raw });
  expect(restored.ok).toBe(true);
  await bridge("restoreSecondary", {});
  await a.wait(1000);
  expect(a.windowIds()).toContain("w9");
  const mainSnap: any = await bridge("state", { windowId: "main" });
  expect(mainSnap.tabs.length).toBe(1);
  expect(mainSnap.tabs[0].key).toBe("t101");
  const w9Snap: any = await bridge("state", { windowId: "w9" });
  expect(w9Snap.tabs.length).toBe(1);
  expect(leaves(w9Snap.tabs[0].tree).length).toBe(2);
  const w9Sessions = leaves(w9Snap.tabs[0].tree).map((l: any) => l.sessionId);
  expect(w9Sessions[0]).not.toBe(w9Sessions[1]);

  // Closing the secondary window releases only its shells; the main window's session remains alive.
  const mainSid = mainSnap.tabs[0].tree.sessionId as number;
  await bridge("closeWindow", { id: "w9" });
  await a.wait(500);
  expect(a.windowIds()).not.toContain("w9");
  const after: any = await bridge("state");
  expect(after.metas[mainSid]?.exists).toBe(true);
  expect(after.metas[w9Sessions[0]]?.exists ?? false).toBe(false);
  expect(after.metas[w9Sessions[1]]?.exists ?? false).toBe(false);
}, 120000);

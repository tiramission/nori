import { afterAll, beforeAll, expect, open, test } from "nsh/test";
import type { App } from "nsh/test";

interface BridgeReply { id: string; ok: boolean; data?: any; error?: string; }
let seq = 0;
let app: App | null = null;

async function bridge(a: App, action: string, args: Record<string, unknown> = {}, timeoutMs = 20000): Promise<any> {
  const id = `w${++seq}-${Date.now().toString(36)}`;
  await a.host.send("nori-test", { id, action, args });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const calls = a.host.calls().filter((c) => c.name === "nori-test-result");
    for (let i = calls.length - 1; i >= 0; i--) {
      const d = calls[i].data as BridgeReply | null;
      if (d && d.id === id) {
        if (!d.ok) throw new Error(`Bridge "${action}" failed: ${d.error}`);
        return d.data;
      }
    }
    await a.wait(40);
  }
  throw new Error(`Bridge timed out for ${action}`);
}

function leaves(node: any): any[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  if (node.type === "split") return [...leaves(node.first), ...leaves(node.second)];
  return [];
}

beforeAll(async () => {
  app = await open("./App.tsx", {
    width: 1200,
    height: 760,
    colorScheme: "dark",
    platform: "windows",
    host: { handlers: { "nori-test-result": () => true, "nori-bridge-ready": () => true } },
  });
  await bridge(app!, "resetConfig").catch(() => {});
  await bridge(app!, "cancelClose");
  await bridge(app!, "setConfig", { patch: { autoCheckUpdates: false, welcomeDismissed: true, restoreSession: false, confirmCloseActive: false, maxWindows: 8, quakeEnabled: false, workspaceTemplates: [] } });
  // Close anything restored from an earlier run so the test starts with a single main workspace.
  const states: any = await bridge(app!, "quakeState");
  for (const id of states.windows || []) {
    if (id !== "main") await bridge(app!, "closeWindow", { id }).catch(() => {});
  }
  await app!.wait(200);
}, 90000);

afterAll(async () => {
  if (app) {
    try {
      const states: any = await bridge(app!, "quakeState");
      for (const id of states.windows || []) {
        if (id !== "main") await bridge(app!, "closeWindow", { id }).catch(() => {});
      }
    } catch { /* ignore */ }
    try {
      await bridge(app!, "resetConfig");
      await bridge(app!, "closeAllSessions");
    } catch { /* ignore */ }
    try { app.dispose(); } catch { /* already disposed */ }
  }
}, 30000);

test("workspace tabs reorder, detached workspaces keep isolated tabs, quota blocks overflow and templates relaunch", async () => {
  let s: any = await bridge(app!, "state", { windowId: "main" });
  for (let i = s.tabs.length - 1; i >= 1; i--) await bridge(app!, "closeTab", { tabKey: s.tabs[i].key, windowId: "main" });
  s = await bridge(app!, "state", { windowId: "main" });
  const mainTabKey = s.tabs[0].key as string;
  const mainSid = s.activeSessionId as number;

  // Second tab in main, then reorder it ahead of the first.
  await bridge(app!, "newTab", { windowId: "main" });
  s = await bridge(app!, "state", { windowId: "main" });
  expect(s.tabs.length).toBe(2);
  const secondKey = s.tabs[1].key as string;
  const reordered = await bridge(app!, "reorderTab", { from: secondKey, to: mainTabKey });
  expect(reordered.ok).toBe(true);
  expect(reordered.tabs[0]).toBe(secondKey);
  expect(reordered.tabs[1]).toBe(mainTabKey);

  // Detach one tab into a separate workspace: both sides keep independent tabs and sessions.
  const detached = await bridge(app!, "createDetachedWorkspace", { id: "w1", sourceWinId: "main", tabKey: secondKey });
  expect(detached.ok).toBe(true);
  expect(detached.windows).toContain("main");
  expect(detached.windows).toContain("w1");
  const w1s: any = await bridge(app!, "state", { windowId: "w1" });
  expect(w1s.tabs.length).toBe(1);
  expect(w1s.tabs[0].key).toBe(secondKey);
  expect(w1s.activeSessionId).not.toBe(mainSid);
  const mainAfter: any = await bridge(app!, "state", { windowId: "main" });
  expect(mainAfter.tabs.length).toBe(1);
  expect(mainAfter.tabs[0].key).toBe(mainTabKey);

  // Quota: cap at 2 workspaces (main + w1); opening another is blocked.
  await bridge(app!, "setConfig", { patch: { maxWindows: 2 } });
  const blocked = await bridge(app!, "newWindow", {});
  expect(blocked.windowId).toBeNull();
  await bridge(app!, "closeWindow", { id: "w1" });
  await bridge(app!, "setConfig", { patch: { maxWindows: 8 } });

  // Save the current main layout as a template and relaunch it, replacing tabs with fresh sessions.
  const saved = await bridge(app!, "saveTemplate", { name: "自动化模板", windowId: "main" });
  expect(saved.template).toBeTruthy();
  expect(saved.template.name).toBe("自动化模板");
  expect(saved.templates.length).toBe(1);
  const tplId = saved.template.id as string;
  expect(saved.template.tabs.length).toBeGreaterThanOrEqual(1);
  expect(saved.template.tabs[0].panes).toBeGreaterThanOrEqual(1);
  const launched = await bridge(app!, "launchTemplate", { id: tplId, confirmed: true, windowId: "main" });
  expect(launched.ok).toBe(true);
  expect(launched.tabs.length).toBe(saved.template.tabs.length);
  const afterLaunch: any = await bridge(app!, "state", { windowId: "main" });
  const activeLeaves = leaves(afterLaunch.tabs.find((t: any) => t.key === afterLaunch.activeTabKey)?.tree);
  expect(activeLeaves.length).toBeGreaterThanOrEqual(1);
  expect(activeLeaves[0].sessionId).not.toBe(mainSid);

  const deleted = await bridge(app!, "deleteTemplate", { id: tplId });
  expect(deleted.ok).toBe(true);
  expect(deleted.templates.length).toBe(0);
}, 120000);

test("quake layout bounds follow config and shortcut state reports registered or explicit failure", async () => {
  const info: any = await bridge(app!, "quakeState");
  expect(info.status).toBe("off");
  const full = info.bounds;
  expect(full.y).toBeGreaterThanOrEqual(0);
  expect(full.height).toBeGreaterThanOrEqual(220);
  expect(full.width).toBeGreaterThan(0);

  await bridge(app!, "setConfig", { patch: { quakeFullWidth: false, quakeHeightPercent: 40 } });
  const narrow: any = await bridge(app!, "quakeState");
  expect(narrow.bounds.width).toBeLessThan(full.width);
  expect(narrow.bounds.x).toBeGreaterThan(full.x);
  expect(narrow.bounds.height).toBeLessThanOrEqual(full.height);

  // Clamp check: 99% is sanitized to 90% max.
  await bridge(app!, "setConfig", { patch: { quakeFullWidth: true, quakeHeightPercent: 99, quakeHotkey: "Ctrl+Alt+Q" } });
  const snap: any = await bridge(app!, "state", { windowId: "main" });
  const cfg = snap.config;
  expect(cfg.quakeHeightPercent).toBe(90);
  expect(cfg.quakeHotkey).toBe("Ctrl+Alt+Q");
  await bridge(app!, "setConfig", { patch: { quakeHeightPercent: 45, quakeHotkey: "Ctrl+`" } });

  await bridge(app!, "setConfig", { patch: { quakeEnabled: true } });
  let enabled: any = await bridge(app!, "quakeState");
  for (let i = 0; i < 16 && (enabled.status === "off" || enabled.status === "registering"); i++) {
    await app!.wait(250);
    enabled = await bridge(app!, "quakeState");
  }
  if (enabled.status === "failed") {
    expect(String(enabled.detail).length).toBeGreaterThan(0);
  } else {
    expect(enabled.status).toBe("registered");
    expect(enabled.detail).toBe("Ctrl+`");
  }
  await bridge(app!, "setConfig", { patch: { quakeEnabled: false } });
  await app!.wait(300);
  const disabled: any = await bridge(app!, "quakeState");
  expect(disabled.status).toBe("off");
  expect(disabled.visible).toBe(false);
}, 120000);

test("IME candidate anchor follows the focused pane across split layouts and respects terminal padding", async () => {
  // Reset main to a single tab, then split it into two side-by-side panes.
  let s: any = await bridge(app!, "state", { windowId: "main" });
  for (let i = s.tabs.length - 1; i >= 1; i--) await bridge(app!, "closeTab", { tabKey: s.tabs[i].key, windowId: "main" });
  let tab: any = (await bridge(app!, "state", { windowId: "main" })).tabs[0];
  if (leaves(tab.tree).length === 1) {
    await bridge(app!, "split", { dir: "row", windowId: "main" });
    await app!.wait(500);
  }
  s = await bridge(app!, "state", { windowId: "main" });
  tab = s.tabs.find((t: any) => t.key === s.activeTabKey);
  const lv = leaves(tab.tree);
  expect(lv.length).toBeGreaterThanOrEqual(2);
  const paneA = lv[0].paneId as string;
  const paneB = lv[1].paneId as string;

  const readAnchor = async (paneId: string, layoutX: number, layoutY: number, layoutW: number) => {
    const r: any = await bridge(app!, "imePositions");
    const pos = JSON.parse(r.positions);
    expect(pos.anchor).toBeTruthy();
    const a = pos.anchor as { x: number; y: number; w: number; h: number };
    // First cell is one terminal padding inside the host (12 px left / 10 px top).
    expect(a.x).toBeGreaterThanOrEqual(layoutX + 12 - 0.75);
    expect(a.x).toBeLessThan(layoutX + layoutW);
    expect(a.y).toBeGreaterThanOrEqual(layoutY + 10 - 0.75);
    expect(a.w).toBeGreaterThan(4);
    expect(a.h).toBeGreaterThan(8);
    void paneId;
    return a;
  };

  await bridge(app!, "focusPane", { tabKey: tab.key, paneId: paneA });
  await app!.wait(650);
  const layoutA = app!.layout(`id:term-input-${paneA}`);
  expect(layoutA).not.toBeNull();
  const a1 = await readAnchor(paneA, layoutA!.x, layoutA!.y, layoutA!.width);

  await bridge(app!, "focusPane", { tabKey: tab.key, paneId: paneB });
  await app!.wait(650);
  const layoutB = app!.layout(`id:term-input-${paneB}`);
  expect(layoutB).not.toBeNull();
  const a2 = await readAnchor(paneB, layoutB!.x, layoutB!.y, layoutB!.width);
  expect(layoutB!.x).toBeGreaterThan(layoutA!.x + 50);
  expect(a2.x).toBeGreaterThan(a1.x + 50);

  // Focusing the first pane again moves the anchor back left.
  await bridge(app!, "focusPane", { tabKey: tab.key, paneId: paneA });
  await app!.wait(650);
  const a3 = await readAnchor(paneA, layoutA!.x, layoutA!.y, layoutA!.width);
  expect(a3.x).toBeLessThan(a2.x - 50);
}, 120000);

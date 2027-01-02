import { afterAll, beforeAll, expect, open, test } from "nsh/test";
import type { App } from "nsh/test";
import { homedir } from "os";
import { mkdir, readFile, readdir, rename, unlink, writeFile } from "fs/promises";

/**
 * Real Windows Native host offscreen screenshot & TUI verification suite.
 *
 * Run explicitly (NOT part of CI's default App.test.tsx run):
 *   nsh test NativeShot.test.tsx --target windows --headless --reporter default
 *
 * Produces genuine Direct2D/DirectWrite-rendered PNGs from the native Win32
 * development host into docs/screenshots/ (no AI-generated imagery, no foreground
 * focus stealing, no SendKeys/SendInput).
 */

interface BridgeReply {
  id: string;
  ok: boolean;
  data?: any;
  error?: string;
}

let seq = 0;
let app: App | null = null;
let previousProfiles: any[] = [];
let previousSshHosts: any[] = [];
let previousShellIntegration = false;
const SHOT_DIR = "C:\\dev\\nori\\docs\\screenshots";
const BRIDGE_DIR = `${homedir().replace(/\\/g, "/")}/.nori-test-bridge`;
const FIX_DIR = "C:\\dev\\nori\\tests\\fixtures";
const SHOT_CWD = "C:\\dev\\nori";

async function bridge(_a: App, action: string, args: Record<string, unknown> = {}, timeoutMs = 25000): Promise<any> {
  const id = `s${++seq}-${Date.now().toString(36)}`;
  await mkdir(BRIDGE_DIR, { recursive: true });
  const tmpPath = `${BRIDGE_DIR}/req-${id}.tmp`;
  const reqPath = `${BRIDGE_DIR}/req-${id}.json`;
  await writeFile(tmpPath, JSON.stringify({ id, action, args }));
  await rename(tmpPath, reqPath);
  const resPath = `${BRIDGE_DIR}/res-${id}.json`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let raw = "";
    try {
      raw = await readFile(resPath, "utf8");
    } catch {
      raw = "";
    }
    if (raw) {
      await unlink(resPath).catch(() => {});
      const d = JSON.parse(raw) as BridgeReply;
      if (d.id === id) {
        if (!d.ok) throw new Error(`Bridge ${action} failed: ${d.error}`);
        return d.data;
      }
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Bridge ${action} timed out`);
}

const state = (a: App) => bridge(a, "state");
const getBuffer = async (a: App, sid: number) => ((await bridge(a, "bufferText", { sessionId: sid })).text ?? "") as string;

async function waitForBuffer(a: App, sid: number, needle: string, timeoutMs = 25000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let txt = "";
  while (Date.now() < deadline) {
    txt = await getBuffer(a, sid);
    if (txt.includes(needle)) return txt;
    await a.wait(200);
  }
  throw new Error(`Timed out waiting for buffer text "${needle}". Tail:\n${txt.slice(-1200)}`);
}

async function waitForState(a: App, pred: (s: any) => boolean, label: string, timeoutMs = 20000): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  let last: any = null;
  while (Date.now() < deadline) {
    last = await state(a);
    if (pred(last)) return last;
    await a.wait(150);
  }
  throw new Error(`Timed out waiting state: ${label}`);
}

async function execWait(a: App, sid: number, cmd: string, marker: string, timeoutMs = 20000): Promise<void> {
  await bridge(a, "exec", { sessionId: sid, text: cmd });
  await waitForBuffer(a, sid, marker, timeoutMs);
  await a.wait(350);
}

function leavesOf(node: any): any[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  if (node.type === "split") return [...leavesOf(node.first), ...leavesOf(node.second)];
  return [];
}

function activeTab(s: any): any {
  return s.tabs.find((t: any) => t.key === s.activeTabKey) ?? s.tabs[0];
}

async function reduceToSingleTab(a: App): Promise<any> {
  await bridge(a, "closePalette");
  await bridge(a, "closeSearch");
  await bridge(a, "cancelPaste");
  await bridge(a, "cancelClose");
  await bridge(a, "setViewMode", { mode: "terminal" });
  let s = await state(a);
  for (let i = s.tabs.length - 1; i >= 1; i--) {
    await bridge(a, "closeTab", { tabKey: s.tabs[i].key });
  }
  s = await state(a);
  const t0 = s.tabs[0];
  await bridge(a, "selectTab", { key: t0.key });
  const lv = leavesOf(t0.tree);
  for (let i = lv.length - 1; i >= 1; i--) {
    await bridge(a, "closePane", { tabKey: t0.key, paneId: lv[i].paneId });
  }
  s = await state(a);
  const only = leavesOf(activeTab(s).tree)[0];
  if (!s.metas[only.sessionId] || !s.metas[only.sessionId].running) {
    await bridge(a, "restart", { sessionId: only.sessionId });
    await waitForState(a, (st) => st.metas[only.sessionId] && st.metas[only.sessionId].running, "restart single");
  }
  await bridge(a, "focusPane", { tabKey: t0.key, paneId: only.paneId });
  await a.press(`id:term-input-${only.paneId}`).catch(() => {});
  // On PipeFallback, ETX strips down to a pipe interrupt and never submits ReadLine();
  // send CR so any partial prompt line is cleanly committed and a fresh prompt appears.
  await bridge(a, "write", { sessionId: only.sessionId, text: "\r" });
  await a.wait(500);
  await bridge(a, "exec", { sessionId: only.sessionId, text: "" });
  await a.wait(400);
  s = await state(a);
  const curCwd = String(s.metas[only.sessionId]?.cwd || "").toLowerCase();
  if (curCwd !== SHOT_CWD.toLowerCase()) {
    // The initial session is spawned before beforeAll patches profile.cwd, so move
    // it into the repo explicitly for clean, username-free screenshots.
    await execWait(a, only.sessionId, `Set-Location '${SHOT_CWD}'`, "PS C:\\dev\\nori>", 15000);
    await a.wait(400);
    s = await state(a);
  }
  return s;
}

async function shot(a: App, fileName: string): Promise<void> {
  // Allow canvas reactive closure, D2D command replay and viewport present to settle.
  await a.wait(500);
  const full = `${SHOT_DIR}\\${fileName}`;
  const png = await a.screenshot(full);
  expect(png.length).toBeGreaterThan(5000);
  await a.wait(120);
}

beforeAll(async () => {
  await mkdir(BRIDGE_DIR, { recursive: true });
  const names = await readdir(BRIDGE_DIR).catch(() => [] as string[]);
  for (const n of names) {
    if (/^(req|res|claim)-/.test(n)) await unlink(`${BRIDGE_DIR}/${n}`).catch(() => {});
  }
  app = await open("./App.tsx");
  await app.setViewport(1240, 780);
  await app.setColorScheme("dark");
  const initial = await state(app);
  previousProfiles = initial.config?.profiles ?? [];
  previousSshHosts = initial.config?.sshHosts ?? [];
  previousShellIntegration = initial.config?.shellIntegration === true;
  // Screenshot workspace: local shells start in the repo, and the sidebar shows a
  // small, realistic remote-host book (cleaned up in afterAll).
  const shotProfiles = previousProfiles.map((p: any) => ({ ...p, cwd: SHOT_CWD }));
  const shotHosts = [
    {
      id: "staging-web",
      name: "staging-web",
      host: "10.0.1.21",
      user: "deploy",
      port: 22,
      identityFile: "",
      sshConfigAlias: "staging-web",
      group: "工作环境",
      note: "",
    },
    {
      id: "build-runner",
      name: "build-runner",
      host: "build.internal",
      user: "ci",
      port: 2222,
      identityFile: "",
      sshConfigAlias: "",
      group: "工作环境",
      note: "",
    },
  ];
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
      cursorBlink: true,
      sidebarVisible: true,
      windowBackdrop: "solid",
      materialOverlayOpacity: 0.5,
      shellIntegration: false,
      profiles: shotProfiles,
      sshHosts: shotHosts,
    },
  });
  await app.wait(400);
}, 120000);

afterAll(async () => {
  if (app) {
    try {
      await bridge(app, "setConfig", {
        patch: {
          shellIntegration: previousShellIntegration,
          profiles: previousProfiles,
          sshHosts: previousSshHosts,
          windowBackdrop: "solid",
          materialOverlayOpacity: 0.5,
          sidebarVisible: true,
        },
      });
    } catch {
      // ignore
    }
    try {
      await bridge(app, "closeAllSessions");
    } catch {
      // ignore
    }
    try {
      app.dispose();
    } catch {
      // ignore
    }
  }
}, 30000);

test("shot 01: hero dark theme with PowerShell CJK, git status and colored output", async () => {
  const a = app!;
  const s = await reduceToSingleTab(a);
  const sid = s.activeSessionId as number;

  await execWait(
    a,
    sid,
    `& '${FIX_DIR}\\shot-hero.ps1'`,
    "No type errors in .",
    25000
  );
  await a.press(`id:term-input-${(await state(a)).tabs[0].tree.paneId}`).catch(() => {});
  await a.wait(800);
  await shot(a, "01-hero-dark.png");
}, 90000);

test("shot 02: three tabs plus 2x2 horizontal/vertical splits with divider drag resize", async () => {
  const a = app!;
  await reduceToSingleTab(a);
  let s = await state(a);
  const tab1Key = s.activeTabKey;

  await bridge(a, "split", { dir: "row" });
  s = await state(a);
  const leafAfterFirstSplit = leavesOf(activeTab(s).tree)[0];
  await bridge(a, "focusPane", { tabKey: tab1Key, paneId: leafAfterFirstSplit.paneId });
  await bridge(a, "split", { dir: "column" });
  s = await state(a);
  const rightSideLeaves = leavesOf(activeTab(s).tree).slice(2);
  const rightLeaf = rightSideLeaves[0] ?? leavesOf(activeTab(s).tree)[2];
  await bridge(a, "focusPane", { tabKey: tab1Key, paneId: rightLeaf.paneId });
  await bridge(a, "split", { dir: "column" });
  s = await state(a);
  const lv = leavesOf(activeTab(s).tree);
  expect(lv.length).toBe(4);

  // Open 2 extra tabs so tab bar has 3 tabs.
  await bridge(a, "newTab", {});
  await a.wait(600);
  await bridge(a, "newTab", {});
  await a.wait(600);
  s = await state(a);
  let extraPane = 5;
  for (const t of s.tabs) {
    if (t.key !== tab1Key) {
      const leaf = leavesOf(t.tree)[0];
      await bridge(a, "exec", {
        sessionId: leaf.sessionId,
        text: `& '${FIX_DIR}\\shot-splits.ps1' -Pane ${extraPane}`,
      });
      extraPane++;
    }
  }
  await a.wait(1200);

  s = await state(a);
  await bridge(a, "selectTab", { key: tab1Key });
  s = await state(a);
  const leaves = leavesOf(activeTab(s).tree);
  const cmds = [1, 2, 3, 4].map((n) => `& '${FIX_DIR}\\shot-splits.ps1' -Pane ${n}`);
  for (let i = 0; i < 4; i++) {
    await bridge(a, "exec", { sessionId: leaves[i].sessionId, text: cmds[i] });
  }
  await a.wait(2200);

  // Verify divider drag changes PTY cols and persists split ratio.
  const rootBranch = activeTab(await state(a)).tree;
  const branch = rootBranch.type === "split" ? rootBranch : null;
  expect(branch).not.toBeNull();
  const beforeCols = (await state(a)).metas[leaves[0].sessionId].cols as number;
  await a.drag(`label:拖动调整分屏 ${branch.id}`, { x: 60, y: 0 });
  await a.wait(700);
  const afterDrag = await state(a);
  const afterTree = afterDrag.tabs.find((t: any) => t.key === tab1Key).tree;
  const afterBranch = afterTree.type === "split" ? afterTree : null;
  expect(afterBranch).not.toBeNull();
  expect(afterBranch.ratio).toBeGreaterThan(branch.ratio + 0.005);
  expect(afterBranch.ratio).toBeLessThanOrEqual(0.85);
  const afterCols = afterDrag.metas[leaves[0].sessionId].cols as number;
  expect(afterCols).toBeGreaterThan(beforeCols);
  expect(afterDrag.metas[leaves[0].sessionId].running).toBe(true);

  // Live cwd updates stay consistent between the title-bar tab and sidebar rows.
  const tabLabels = afterDrag.tabs.map((t: any) => a.texts(`id:tab-pill-${t.key}`).join(""));
  expect(tabLabels).toContain("src");
  expect(tabLabels).toContain("tests");

  // Focus first pane for active border and screenshot.
  await bridge(a, "focusPane", { tabKey: tab1Key, paneId: leaves[0].paneId });
  await a.press(`id:term-input-${leaves[0].paneId}`).catch(() => {});
  await a.wait(600);
  await shot(a, "02-splits-tabs.png");
}, 120000);

test("shot 03: full-screen ANSI TUI alternate screen, key navigation, restore main screen", async () => {
  const a = app!;
  const s = await reduceToSingleTab(a);
  const prevProfiles = s.config.profiles ?? [];
  const prevDefault = s.config.defaultProfileId;
  await bridge(a, "setConfig", {
    patch: {
      profiles: [
        ...prevProfiles,
        {
          id: "nori-tui-demo",
          name: "Nori TUI Demo",
          command: "powershell.exe",
          args: ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:\\dev\\nori\\tests\\fixtures\\nori-tui-demo.ps1"],
          cwd: "C:\\dev\\nori\\ext\\nori-native",
          env: {},
          encoding: "utf8",
          icon: "terminal",
        },
      ],
      defaultProfileId: prevDefault,
    },
  });
  const nt = await bridge(a, "newTab", { profileId: "nori-tui-demo" });
  const tuiTab = nt.snapshot.tabs.find((t: any) => t.key === nt.tabKey);
  const tuiLeaf = leavesOf(tuiTab.tree)[0];
  const sid = tuiLeaf.sessionId as number;

  await waitForBuffer(a, sid, "文件浏览", 25000);
  await waitForState(a, (st) => st.metas[sid] && st.metas[sid].usingAlt === true, "entered alternate screen", 10000);
  await a.wait(500);
  await bridge(a, "write", { sessionId: sid, text: "j" });
  await waitForBuffer(a, sid, "2 / 5", 8000);
  await bridge(a, "write", { sessionId: sid, text: "j" });
  await waitForBuffer(a, sid, "3 / 5", 8000);
  await a.wait(500);
  await shot(a, "03-tui-alt-screen.png");

  await bridge(a, "write", { sessionId: sid, text: "q" });
  await waitForState(a, (st) => st.metas[sid] && st.metas[sid].usingAlt === false, "leave alternate screen", 12000);
  await waitForBuffer(a, sid, "主屏幕已恢复", 12000);
  await a.wait(400);

  await bridge(a, "closeTab", { tabKey: nt.tabKey });
  await bridge(a, "setConfig", { patch: { profiles: prevProfiles, defaultProfileId: prevDefault } });
  await a.wait(300);
}, 90000);

test("shot 04/05/06: CJK + IME preview, multi-line paste guard, scrollback search", async () => {
  const a = app!;
  let s = await reduceToSingleTab(a);
  let sid = s.activeSessionId as number;

  // 04: CJK mixed + typed prompt + IME composition preview badge.
  await execWait(a, sid, `& '${FIX_DIR}\\shot-cjk.ps1'`, "输入法与中文排版");
  await a.wait(400);
  // Type partial command at prompt (without Enter) for a live cursor position and local echo.
  await bridge(a, "write", { sessionId: sid, text: "Write-Output \"你好，Nori — 中文输入与光标锚点 🚀\"" });
  await a.wait(600);
  s = await state(a);
  const paneId = s.tabs[0].tree.paneId;
  const bounds = await a.layout(`id:term-input-${paneId}`);
  const m = s.metas[sid];
  const cellW = 8.4;
  const cellH = 18;
  const ax = Math.round((bounds?.x ?? 0) + 14 + (m?.cursorCol ?? 10) * cellW);
  const ay = Math.round((bounds?.y ?? 0) + 8 + (m?.cursorRow ?? 2) * cellH);
  await bridge(a, "imePosition", { x: ax, y: ay, w: cellW, h: cellH });
  await bridge(a, "imeComposition", { paneId, text: "zhongwen" });
  await a.waitFor(`id:ime-preview-${paneId}`, { timeout: 5000 });
  await a.wait(500);
  await shot(a, "04-cjk-input.png");
  await bridge(a, "imeComposition", { paneId, text: "" });
  // Commit partial prompt line with CR (pipe ReadLine ignores ETX line-edit semantics).
  await bridge(a, "write", { sessionId: sid, text: "\r" });
  await a.wait(800);

  // 05: Multi-line paste guard (and verify confirm path executes).
  await bridge(a, "exec", { sessionId: sid, text: `& '${FIX_DIR}\\shot-paste.ps1'` });
  await a.wait(1000);
  const pasteText = "$files = 'App.tsx', 'src/ui.tsx', 'src/Sidebar.tsx'\r\n$files | ForEach-Object { Write-Output \"  已检查 $_\" }\r\nWrite-Output '工作区检查完成'";
  await bridge(a, "paste", { sessionId: sid, text: pasteText });
  await a.waitFor("id:paste-guard-banner", { timeout: 5000 });
  await a.wait(500);
  const beforeConfirmBuf = await getBuffer(a, sid);
  expect(beforeConfirmBuf.includes("工作区检查完成\r")).toBe(false);
  await shot(a, "05-paste-confirm.png");
  await bridge(a, "confirmPaste");
  await waitForBuffer(a, sid, "工作区检查完成", 10000);
  await a.wait(500);

  // 06: Scrollback search highlight & navigation.
  await execWait(a, sid, `& '${FIX_DIR}\\shot-logs.ps1'`, "health check ok", 20000);
  const sr = await bridge(a, "search", { query: "WARN", sessionId: sid, caseSensitive: true });
  expect(sr.searchInfo.count).toBeGreaterThan(5);
  await bridge(a, "stepSearch", { delta: 2 });
  await a.wait(700);
  await shot(a, "06-search.png");
  await bridge(a, "closeSearch");
  await a.wait(300);
}, 120000);

test("shot 07/08/09/10/11: palette, light settings, about, narrow 700x500, exit & restart", async () => {
  const a = app!;
  const s07 = await reduceToSingleTab(a);
  const sid07 = s07.activeSessionId as number;
  await execWait(a, sid07, `& '${FIX_DIR}\\shot-hero.ps1'`, "No type errors in .", 25000);

  // 07: Command palette.
  await bridge(a, "openPalette");
  await bridge(a, "setPaletteQuery", { query: "分屏" });
  await a.wait(500);
  await shot(a, "07-command-palette.png");
  await bridge(a, "closePalette");
  await a.wait(200);

  // 08: Light theme settings.
  await bridge(a, "setConfig", { patch: { theme: "nori-paper" } });
  await bridge(a, "setViewMode", { mode: "settings" });
  await a.wait(800);
  await shot(a, "08-settings-light.png");
  await bridge(a, "setViewMode", { mode: "terminal" });
  await bridge(a, "setConfig", { patch: { theme: "nori-aurora" } });
  await a.wait(300);

  // 09: About & update.
  await bridge(a, "setViewMode", { mode: "about" });
  await a.waitFor("id:about-view", { timeout: 5000 });
  await a.wait(600);
  await shot(a, "09-about-update.png");
  await bridge(a, "setViewMode", { mode: "terminal" });
  await a.wait(300);

  // 10: Narrow 700x500 viewport with two tabs and clean colored prompt.
  const s10 = await reduceToSingleTab(a);
  const sid10 = s10.activeSessionId as number;
  const nt10 = await bridge(a, "newTab", {});
  await a.wait(700);
  const tab10 = nt10.snapshot.tabs.find((t: any) => t.key === nt10.tabKey);
  const leaf10 = leavesOf(tab10.tree)[0];
  await bridge(a, "exec", {
    sessionId: leaf10.sessionId,
    text: `& '${FIX_DIR}\\shot-splits.ps1' -Pane 5`,
  });
  await a.wait(1000);
  await bridge(a, "selectTab", { key: s10.activeTabKey });
  // Resize viewport FIRST and wait for grid/PTY reflow to settle before printing content.
  await a.setViewport(700, 500);
  await a.wait(900);
  await execWait(a, sid10, `& '${FIX_DIR}\\shot-narrow.ps1'`, "快捷键速查", 20000);
  await a.wait(800);
  const sb = await a.layout("id:status-bar");
  const nt = await a.layout("id:new-tab-btn");
  if (sb) {
    expect(sb.x + sb.width).toBeLessThanOrEqual(701);
    expect(sb.y + sb.height).toBeLessThanOrEqual(501);
  }
  if (nt) {
    expect(nt.x + nt.width).toBeLessThanOrEqual(701);
  }
  await shot(a, "10-narrow-700x500.png");
  await a.setViewport(1240, 780);
  await a.wait(500);

  // 11: Shell exit placeholder and restart.
  const s11 = await state(a);
  const tMain = s11.tabs.find((t: any) => t.key === s10.activeTabKey) ?? s11.tabs[0];
  await bridge(a, "selectTab", { key: tMain.key });
  const leaf11 = leavesOf(tMain.tree)[0];
  await bridge(a, "focusPane", { tabKey: tMain.key, paneId: leaf11.paneId });
  // Clear main screen and place fresh prompt below the exit placeholder card region.
  await bridge(a, "exec", { sessionId: leaf11.sessionId, text: "Write-Output ([char]27 + '[2J' + [char]27 + '[H' + ([string][char]10 * 10))" });
  await a.wait(900);
  await bridge(a, "exitSession", { sessionId: leaf11.sessionId });  await waitForState(a, (st) => st.metas[leaf11.sessionId] && st.metas[leaf11.sessionId].running === false, "shell exited", 15000);
  await a.waitFor(`id:pane-exited-${leaf11.paneId}`, { timeout: 5000 });
  await a.wait(500);
  await shot(a, "11-exited-restart.png");

  await bridge(a, "restart", { sessionId: leaf11.sessionId });
  await waitForState(a, (st) => st.metas[leaf11.sessionId] && st.metas[leaf11.sessionId].running === true, "shell restarted", 15000);
  await a.wait(1200);
  await bridge(a, "exec", { sessionId: leaf11.sessionId, text: "Write-Host 'SHELL_RESTART_VERIFIED_OK' -ForegroundColor Green" });
  await waitForBuffer(a, leaf11.sessionId, "SHELL_RESTART_VERIFIED_OK", 12000);
}, 150000);

test("shot 12: FontPicker expanded over installed system fonts on light settings", async () => {
  const a = app!;
  await reduceToSingleTab(a);
  await bridge(a, "setConfig", {
    patch: {
      theme: "nori-paper",
      fontSize: 14,
      lineHeight: 1.25,
      fontFamily: "Consolas, Cascadia Mono, Microsoft YaHei, monospace",
    },
  });
  await bridge(a, "setViewMode", { mode: "settings" });
  await a.waitFor("id:settings-view", { timeout: 5000 });
  await a.press("id:settings-tab-appearance");
  await a.wait(300);

  await a.press("id:font-picker-trigger");
  await a.waitFor("id:font-picker-panel", { timeout: 5000 });
  // Center the expanded font picker comfortably inside the settings viewport.
  for (let i = 0; i < 6; i++) {
    const panelL = a.layout("id:font-picker-panel");
    const top = panelL?.y ?? 0;
    const bottom = (panelL?.y ?? 0) + (panelL?.height ?? 0);
    if (top >= 135 && bottom <= 725) break;
    if (bottom > 725) {
      await a.wheel("id:settings-view", { y: Math.min(220, bottom - 700) });
    } else if (top < 135) {
      await a.wheel("id:settings-view", { y: -Math.min(220, 135 - top) });
    }
    await a.wait(200);
  }
  await a.wait(300);
  expect(a.shows("id:font-picker-panel")).toBe(true);
  expect(a.shows("id:font-picker-search")).toBe(true);
  const pl = a.layout("id:font-picker-panel");
  expect(pl).not.toBeNull();
  expect(pl!.y + pl!.height).toBeLessThanOrEqual(735);
  await shot(a, "12-font-picker.png");

  await a.press("id:font-picker-trigger");
  await a.wait(150);
  await bridge(a, "setViewMode", { mode: "terminal" });
  await bridge(a, "setConfig", { patch: { theme: "nori-aurora" } });
  await a.wait(200);
}, 90000);

test("shot 13: status bar quick theme menu over the terminal workspace", async () => {
  const a = app!;
  const s = await reduceToSingleTab(a);
  const sid = s.activeSessionId as number;
  await execWait(a, sid, `& '${FIX_DIR}\\shot-hero.ps1'`, "No type errors in .", 25000);
  await a.press(`id:term-input-${(await state(a)).tabs[0].tree.paneId}`).catch(() => {});
  await a.wait(900);
  expect(a.shows("id:status-theme")).toBe(true);
  await a.press("id:status-theme");
  await a.waitFor("id:menu-status-theme-nori-paper", { timeout: 5000 });
  await a.wait(300);
  await shot(a, "13-status-quick-menu.png");
  await a.keyboard.press("escape");
  await a.wait(250);
  expect(a.shows("id:popup-menu")).toBe(false);
}, 90000);

test("shot 14: opt-in PowerShell prompt integration settings card", async () => {
  const a = app!;
  await reduceToSingleTab(a);
  await bridge(a, "setConfig", { patch: { theme: "nori-aurora", shellIntegration: true } });
  await bridge(a, "setViewMode", { mode: "settings" });
  await a.waitFor("id:settings-view", { timeout: 5000 });
  await a.press("id:settings-tab-profiles");
  await a.waitFor("id:toggle-shell-integration", { timeout: 5000 });
  await a.waitFor("id:shell-integration-info", { timeout: 5000 });
  await a.wait(500);
  const info = await bridge(a, "shellIntegrationInfo");
  expect(info.enabled).toBe(true);
  expect(info.profileFilesTouched).toBe(false);
  await shot(a, "14-shell-integration.png");
  await bridge(a, "setConfig", { patch: { shellIntegration: false } });
  await bridge(a, "setViewMode", { mode: "terminal" });
  await a.wait(300);
}, 90000);

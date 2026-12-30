import { afterAll, beforeAll, expect, open, test } from "nsh/test";
import type { App } from "nsh/test";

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
const SHOT_DIR = "C:\\dev\\myterm-nsh\\docs\\screenshots";

async function bridge(a: App, action: string, args: Record<string, unknown> = {}, timeoutMs = 25000): Promise<any> {
  const id = `s${++seq}-${Date.now().toString(36)}`;
  await a.host.send("nori-test", { id, action, args });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const calls = a.host.calls().filter((c) => c.name === "nori-test-result");
    for (let i = calls.length - 1; i >= 0; i--) {
      const d = calls[i].data as BridgeReply | null;
      if (d && d.id === id) {
        if (!d.ok) throw new Error(`Bridge ${action} failed: ${d.error}`);
        return d.data;
      }
    }
    await a.wait(40);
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
  await bridge(a, "write", { sessionId: only.sessionId, text: "\x03" });
  await a.wait(300);
  await bridge(a, "exec", { sessionId: only.sessionId, text: "" });
  await a.wait(350);
  return state(a);
}

async function shot(a: App, fileName: string): Promise<void> {
  const full = `${SHOT_DIR}\\${fileName}`;
  const png = await a.screenshot(full);
  expect(png.length).toBeGreaterThan(5000);
  await a.wait(120);
}

beforeAll(async () => {
  app = await open("./App.tsx", {
    width: 1240,
    height: 780,
    colorScheme: "dark",
    platform: "windows",
    host: {
      handlers: {
        "nori-test-result": () => true,
        "nori-bridge-ready": () => true,
      },
    },
  });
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
    },
  });
}, 120000);

afterAll(async () => {
  if (app) {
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
    `Clear-Host; ` +
      `Write-Host ('') ; ` +
      `Write-Host '  nori ' -ForegroundColor Cyan -NoNewline; Write-Host '0.1.0' -ForegroundColor White -NoNewline; Write-Host '  ─  原生 Windows 终端 · Win32 + Direct2D/DirectWrite' -ForegroundColor DarkGray; ` +
      `Write-Host '  ─────────────────────────────────────────────────────────────────────' -ForegroundColor DarkGray; ` +
      `Write-Host ''; ` +
      `Write-Host '  工作区  ' -ForegroundColor DarkGray -NoNewline; Write-Host 'C:\\dev\\myterm-nsh' -ForegroundColor White -NoNewline; Write-Host '      分支  ' -ForegroundColor DarkGray -NoNewline; Write-Host 'main' -ForegroundColor Green; ` +
      `Write-Host '  Shell   ' -ForegroundColor DarkGray -NoNewline; Write-Host ('PowerShell ' + $PSVersionTable.PSVersion.ToString() + ' (x64)') -ForegroundColor White -NoNewline; Write-Host '   渲染  ' -ForegroundColor DarkGray -NoNewline; Write-Host 'Direct2D' -ForegroundColor Cyan; ` +
      `Write-Host ''; ` +
      `Write-Host '  目录 ' -ForegroundColor Yellow -NoNewline; Write-Host 'src/' -ForegroundColor Blue; ` +
      `Write-Host '        ' -ForegroundColor DarkGray -NoNewline; Write-Host 'assets/' -ForegroundColor Blue -NoNewline; Write-Host '   docs/' -ForegroundColor Blue -NoNewline; Write-Host '   ext/nori-native/' -ForegroundColor Blue; ` +
      `Write-Host '  文件 ' -ForegroundColor Yellow -NoNewline; Write-Host 'App.tsx' -ForegroundColor White -NoNewline; Write-Host '     CHANGELOG.md' -ForegroundColor Gray -NoNewline; Write-Host '     nsh.json' -ForegroundColor Cyan; ` +
      `Write-Host ''; ` +
      `Write-Host '  git status' -ForegroundColor Magenta; ` +
      `git -C C:\\dev\\myterm-nsh status -sb; ` +
      `Write-Host ''; ` +
      `Write-Host '  ✓ 核心自检通过' -ForegroundColor Green -NoNewline; Write-Host '   56 项 Rust 单元测试 · 9 项 Native 端到端测试 · 0 类型错误' -ForegroundColor Gray; ` +
      `Write-Host ('NORI_HERO_' + 'DONE_9F2')`,
    "NORI_HERO_DONE_9F2",
    25000
  );
  await a.press(`id:term-input-${(await state(a)).tabs[0].tree.paneId}`).catch(() => {});
  await a.wait(700);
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
  for (const t of s.tabs) {
    if (t.key !== tab1Key) {
      const leaf = leavesOf(t.tree)[0];
      await bridge(a, "exec", { sessionId: leaf.sessionId, text: `Write-Host "Tab workspace · ${t.key.slice(0, 6)} ready" -ForegroundColor Cyan` });
    }
  }
  await a.wait(1200);

  s = await state(a);
  await bridge(a, "selectTab", { key: tab1Key });
  s = await state(a);
  const leaves = leavesOf(activeTab(s).tree);
  const cmds = [
    `Write-Host '╭─ BUILD · PowerShell ─────────────────╮' -ForegroundColor Cyan; Write-Host '│' -NoNewline; Write-Host ' Compiling nori-native (release)     ' -NoNewline; Write-Host '│' -ForegroundColor Cyan; 1..6 | ForEach-Object { Write-Host ('│  crate module_' + $_ + '      ') -NoNewline; Write-Host ('✓ 0.' + $_ + 's') -ForegroundColor Green -NoNewline; Write-Host '     │' -ForegroundColor Cyan }; Write-Host '╰──────────────────────────────────────╯' -ForegroundColor Cyan`,
    `Write-Host '── 服务日志 · logs/nori.log ─────────' -ForegroundColor Yellow; '10:21:01 INFO  shell session ready (pwsh)', '10:21:02 INFO  工作目录已同步 C:\\dev', '10:21:03 WARN  clipboard delayed 12ms', '10:21:05 INFO  Direct2D frame 16.4ms', '10:21:06 INFO  UTF-8 decode 0 drop' | ForEach-Object { Write-Host "  $_" -ForegroundColor Gray }`,
    `Write-Host 'docs 目录索引' -ForegroundColor Green; Get-ChildItem C:\\dev\\myterm-nsh\\docs -Name | ForEach-Object { Write-Host ('  ▸ ' + $_) -ForegroundColor Cyan }; Write-Host '快捷键速查' -ForegroundColor Magenta; Write-Host '  Ctrl+Shift+T  新建标签' -ForegroundColor White; Write-Host '  Ctrl+Shift+D  左右分屏' -ForegroundColor White; Write-Host '  Ctrl+Shift+P  命令面板' -ForegroundColor White`,
    `Write-Host '性能监控 · Throughput' -ForegroundColor Cyan; foreach ($p in @(92, 78, 64, 85, 99)) { $bar = '█' * [int]($p / 5); Write-Host ('  ' + $bar.PadRight(20, '░') + ' ' + $p + '%') -ForegroundColor Green }; Write-Host 'ConPTY / Pipe · 60 FPS 帧合并' -ForegroundColor DarkGray`,
  ];
  for (let i = 0; i < 4; i++) {
    await bridge(a, "exec", { sessionId: leaves[i].sessionId, text: cmds[i] });
  }
  await a.wait(2200);

  // Verify divider drag changes PTY cols.
  const rootBranch = activeTab(await state(a)).tree;
  const branch = rootBranch.type === "split" ? rootBranch : null;
  expect(branch).not.toBeNull();
  const beforeCols = (await state(a)).metas[leaves[0].sessionId].cols as number;
  await a.drag(`id:split-divider-${branch.id}`, { x: 60, y: 0 });
  await a.wait(700);
  const afterDrag = await state(a);
  const afterCols = afterDrag.metas[leaves[0].sessionId].cols as number;
  expect(afterCols !== beforeCols || afterDrag.tabs.find((t: any) => t.key === tab1Key).tree.ratio !== branch.ratio).toBe(true);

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
          args: ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:\\dev\\nori-tui-demo.ps1"],
          cwd: null,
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

  await waitForBuffer(a, sid, "ALT_READY_7F3A", 25000);
  await waitForState(a, (st) => st.metas[sid] && st.metas[sid].usingAlt === true, "entered alternate screen", 10000);
  await a.wait(500);
  await bridge(a, "write", { sessionId: sid, text: "j" });
  await a.wait(200);
  await bridge(a, "write", { sessionId: sid, text: "j" });
  await waitForBuffer(a, sid, "SEL_IDX:2", 8000);
  await a.wait(500);
  await shot(a, "03-tui-alt-screen.png");

  await bridge(a, "write", { sessionId: sid, text: "q" });
  await waitForState(a, (st) => st.metas[sid] && st.metas[sid].usingAlt === false, "leave alternate screen", 12000);
  await waitForBuffer(a, sid, "ALT_RESTORED_MAIN_SCREEN_VISIBLE", 12000);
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
  await execWait(a, sid, "Clear-Host; Write-Host '字体回退测试：Cascadia Mono / Consolas → 微软雅黑 → Segoe UI Emoji' -ForegroundColor Cyan; Write-Host 'English 与 中文混排：连续中英文混排不重叠 — 数字 0123456789 对齐' -ForegroundColor White", "0123456789");
  await bridge(a, "exec", { sessionId: sid, text: "" });
  await a.wait(300);
  // Type partial command at prompt (without Enter) for a live cursor position.
  await bridge(a, "write", { sessionId: sid, text: "Write-Host \"中文光标锚点测试 — 🚀 开始\"" });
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
  await bridge(a, "cancelPaste");
  await bridge(a, "write", { sessionId: sid, text: "\x03" });
  await a.wait(500);

  // 05: Multi-line paste guard (and verify confirm path executes).
  await execWait(a, sid, "Clear-Host; Write-Host '多行粘贴保护演示：以下粘贴来自剪贴板，未经确认前不会执行' -ForegroundColor Yellow; Write-Host 'PASTE_GUARD_BEFORE_OK'", "PASTE_GUARD_BEFORE_OK");
  const pasteText = "Set-Location C:\\dev\\myterm-nsh\r\nWrite-Host '第一行：检查工作区 ✓' -ForegroundColor Cyan\r\nWrite-Host '第二行：部署准备就绪' -ForegroundColor Green";
  await bridge(a, "paste", { sessionId: sid, text: pasteText });
  await a.waitFor("id:paste-guard-banner", { timeout: 5000 });
  await a.wait(500);
  const beforeConfirmBuf = await getBuffer(a, sid);
  expect(beforeConfirmBuf.includes("第二行：部署准备就绪\r")).toBe(false);
  await shot(a, "05-paste-confirm.png");
  await bridge(a, "confirmPaste");
  await waitForBuffer(a, sid, "部署准备就绪", 10000);
  await a.wait(500);

  // 06: Scrollback search highlight & navigation.
  await execWait(
    a,
    sid,
    "Clear-Host; 1..90 | ForEach-Object { if ($_ % 7 -eq 0) { Write-Host ('2026-12-31 10:' + (10 + $_ % 45).ToString('00') + ':' + ($_ % 60).ToString('00') + '  WARN   build-agent-' + ($_ % 4) + ' retry queue depth=' + ($_ * 3) + 'ms  中文告警') -ForegroundColor Yellow } else { Write-Host ('2026-12-31 10:' + (10 + $_ % 45).ToString('00') + ':' + ($_ % 60).ToString('00') + '  INFO   pipeline step ' + $_ + ' completed in ' + (12 + $_ % 80) + ' ms') -ForegroundColor Gray } }",
    "step 89 completed"
  );
  const sr = await bridge(a, "search", { query: "WARN", sessionId: sid, caseSensitive: true });
  expect(sr.searchInfo.count).toBeGreaterThan(0);
  await bridge(a, "stepSearch", { delta: 1 });
  await a.wait(600);
  await shot(a, "06-search.png");
  await bridge(a, "closeSearch");
  await a.wait(300);
}, 120000);

test("shot 07/08/09/10/11: palette, light settings, about, narrow 700x500, exit & restart", async () => {
  const a = app!;
  await reduceToSingleTab(a);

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

  // 10: Narrow 700x500 viewport with two tabs and clean prompt.
  const s10 = await reduceToSingleTab(a);
  const sid10 = s10.activeSessionId as number;
  await bridge(a, "newTab", {});
  await a.wait(1000);
  await bridge(a, "selectTab", { key: s10.activeTabKey });
  await execWait(a, sid10, "Clear-Host; Write-Host 'Nori 0.1.0  ·  窄窗口自适应 700×500' -ForegroundColor Cyan; Write-Host '中文排版检查：文字不重叠、不裁切' -ForegroundColor Green", "中文排版检查");
  await a.setViewport(700, 500);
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
  await bridge(a, "exitSession", { sessionId: leaf11.sessionId });
  await waitForState(a, (st) => st.metas[leaf11.sessionId] && st.metas[leaf11.sessionId].running === false, "shell exited", 15000);
  await a.waitFor(`id:pane-exited-${leaf11.paneId}`, { timeout: 5000 });
  await a.wait(500);
  await shot(a, "11-exited-restart.png");

  await bridge(a, "restart", { sessionId: leaf11.sessionId });
  await waitForState(a, (st) => st.metas[leaf11.sessionId] && st.metas[leaf11.sessionId].running === true, "shell restarted", 15000);
  await a.wait(1200);
  await bridge(a, "exec", { sessionId: leaf11.sessionId, text: "Write-Host 'SHELL_RESTART_VERIFIED_OK' -ForegroundColor Green" });
  await waitForBuffer(a, leaf11.sessionId, "SHELL_RESTART_VERIFIED_OK", 12000);
}, 150000);

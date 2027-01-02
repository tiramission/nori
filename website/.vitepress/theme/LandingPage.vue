<script setup lang="ts">
import { computed, ref } from 'vue';
import { useData, withBase } from 'vitepress';

declare const __NORI_VERSION__: string;
const version = __NORI_VERSION__;
const { lang } = useData();
const isZh = computed(() => (lang.value || '').startsWith('zh'));

const downloadBase = 'https://github.com/tiramission/nori/releases/latest/download';
const repoUrl = 'https://github.com/tiramission/nori';
const releaseUrl = `${repoUrl}/releases/latest`;
const gettingStartedUrl = computed(() =>
  withBase(isZh.value ? '/guide/getting-started.html' : '/en/guide/getting-started.html'),
);
const shellDocsUrl = computed(() =>
  withBase(isZh.value ? '/guide/shell-integration.html' : '/en/guide/shell-integration.html'),
);

const heroFacts = computed(() =>
  isZh.value
    ? ['Windows 10/11 x64', '免管理员安装', 'MIT 开源', '零遥测']
    : ['Windows 10/11 x64', 'No admin required', 'MIT licensed', 'Zero telemetry'],
);

const heroStats = computed(() =>
  isZh.value
    ? [
        { value: 'Direct2D', label: 'Win32 原生渲染' },
        { value: 'ConPTY', label: '管道自动后备' },
        { value: 'Mica + 遮罩', label: '可读的窗口材质' },
        { value: 'Ed25519', label: '签名校验与自更新' },
      ]
    : [
        { value: 'Direct2D', label: 'Native Win32 rendering' },
        { value: 'ConPTY', label: 'with automatic pipe fallback' },
        { value: 'Mica + overlay', label: 'Readable window material' },
        { value: 'Ed25519', label: 'Signed manifests & self-update' },
      ],
);

const shots = computed(() => {
  const zh = isZh.value;
  return [
    {
      key: 'workspace',
      file: '02-splits-tabs.png',
      nav: zh ? '工作区与分屏' : 'Workspace & splits',
      eyebrow: zh ? '工作区' : 'Workspace',
      label: zh ? '工作区与分屏' : 'Workspace & splits',
      title: zh ? '侧栏导航、多标签与 2×2 分屏' : 'Sidebar navigation, tabs and a 2×2 split',
      caption: zh
        ? '可折叠侧栏列出每个标签、分屏窗格与远程主机；标签页和分屏各自运行独立 Shell，分隔条拖拽即调整比例并同步 PTY 网格。'
        : 'A collapsible sidebar lists every tab, split pane and remote host. Tabs and splits run independent shells, and dividers resize both the layout and PTY grid live.',
      points: zh
        ? ['工作区侧栏 · Ctrl+Shift+B', '多标签 + 横纵分屏树', '会话恢复保留布局与 SSH 语义']
        : ['Sidebar shortcut: Ctrl+Shift+B', 'Tabs + horizontal/vertical split tree', 'Session restore keeps layout and SSH semantics'],
      alt: zh ? 'Nori 工作区：侧栏、三个标签页与 2×2 分屏' : 'Nori workspace with sidebar, three tabs and a 2×2 split',
    },
    {
      key: 'status',
      file: '13-status-quick-menu.png',
      nav: zh ? '状态栏速调' : 'Status bar controls',
      eyebrow: zh ? 'v0.4 新增' : 'New in v0.4',
      label: zh ? '状态栏速调' : 'Status bar controls',
      title: zh ? '不离开键盘，也不离开终端' : 'Tune the terminal without leaving it',
      caption: zh
        ? '点击状态栏右侧的字号、主题、材质与更多按钮即可弹出快捷菜单：字号加减菜单保持展开，连续调整即时生效并写入 config.json；材质菜单同时提供 Mica / Mica Alt 与终端背景遮罩。'
        : 'Click font size, theme, material or more on the right side of the status bar to open a quick menu. Font controls stay open for repeated clicks and persist to config.json; the material menu also exposes Mica / Mica Alt and the terminal overlay.',
      points: zh
        ? ['字号 · 主题 · 材质 / 遮罩 · 更多', '连续点击不关闭菜单', '与设置页、config.json 实时同步']
        : ['Font · theme · material/overlay · more', 'Menus stay open for repeated clicks', 'Synced live with Settings and config.json'],
      alt: zh ? 'Nori 状态栏主题快捷菜单' : 'Nori status bar quick theme menu',
    },
    {
      key: 'shell',
      file: '14-shell-integration.png',
      nav: zh ? 'PowerShell 集成' : 'PowerShell integration',
      eyebrow: zh ? 'v0.4 新增' : 'New in v0.4',
      label: zh ? 'PowerShell 集成' : 'PowerShell integration',
      title: zh ? '提示符集成，显式开启' : 'Prompt integration, explicitly opt-in',
      caption: zh
        ? '默认关闭。在「设置 → Shell 配置」显式开启后，仅为 Nori 新发起的本地 PowerShell 会话追加启动参数并加载 Nori 自有脚本，提供 OSC 133 提示符与退出码标记。绝不读取或修改你的 $PROFILE、Microsoft.PowerShell_profile.ps1 或注册表 AutoRun。'
        : 'Off by default. Enabled explicitly in Settings → Shell, it adds startup arguments only to new local PowerShell sessions started by Nori and loads a Nori-owned script for OSC 133 prompt and exit-code marks. It never reads or edits $PROFILE, Microsoft.PowerShell_profile.ps1 or the registry AutoRun key.',
      points: zh
        ? ['默认关闭，一键开关', '仅影响 Nori 新发起的会话', '追加参数与脚本路径完全可见']
        : ['Off by default, one-click toggle', 'Only new sessions started by Nori', 'Visible arguments and script path'],
      alt: zh ? 'Nori 设置页的 PowerShell 提示符集成卡片' : 'PowerShell prompt integration card in Nori Settings',
    },
    {
      key: 'appearance',
      file: '08-settings-light.png',
      nav: zh ? '主题与材质' : 'Themes & material',
      eyebrow: zh ? '外观' : 'Appearance',
      label: zh ? '主题与材质' : 'Themes & material',
      title: zh ? '八款配色，材质叠出可读性' : 'Eight themes, material with readable contrast',
      caption: zh
        ? '8 款通过 WCAG AA 文字对比度校验的内置主题与跟随系统；Windows 11 上把 Mica / Mica Alt 壁纸材质带入标题栏、状态栏与终端正文，并按 0–100% 叠加终端背景遮罩。自定义主题 JSON 放入 themes/ 目录即可热加载。'
        : 'Eight WCAG AA-checked built-in themes plus system mode. On Windows 11, Mica / Mica Alt flows through title bar, status bar and terminal body, with a 0–100% terminal background overlay. Drop custom theme JSON into themes/ for hot reload.',
      points: zh
        ? ['8 款内置主题 + 跟随系统', 'Mica / Mica Alt + 0–100% 遮罩', 'themes/ 目录自定义主题热加载']
        : ['8 built-in themes + system mode', 'Mica / Mica Alt + 0–100% overlay', 'Hot-reloaded custom themes in themes/'],
      alt: zh ? 'Nori 浅色设置页与主题卡片' : 'Nori light settings page with theme cards',
    },
    {
      key: 'palette',
      file: '07-command-palette.png',
      nav: zh ? '命令面板' : 'Command palette',
      eyebrow: zh ? '效率' : 'Flow',
      label: zh ? '命令面板' : 'Command palette',
      title: zh ? '所有动作，一处模糊搜索' : 'Every action, one fuzzy search',
      caption: zh
        ? 'Ctrl+Shift+P 打开命令面板并模糊搜索全部动作：分屏、侧栏、主题、SSH 主机、导出回滚、字号与设置；方向键选择、Enter 执行，每组动作都标注快捷键。'
        : 'Ctrl+Shift+P opens a fuzzy command palette for every action: splits, sidebar, themes, SSH hosts, scrollback export, zoom and settings, with keyboard hints on every row.',
      points: zh
        ? ['Ctrl+Shift+P 随时呼出', '分组、描述与快捷键提示', '全部快捷键可自定义']
        : ['Ctrl+Shift+P anywhere', 'Groups, descriptions and key hints', 'Every binding is customizable'],
      alt: zh ? 'Nori 命令面板搜索分屏动作' : 'Nori command palette searching for split actions',
    },
    {
      key: 'safety',
      file: '05-paste-confirm.png',
      nav: zh ? '粘贴与安全' : 'Paste guard',
      eyebrow: zh ? '安全' : 'Safety',
      label: zh ? '粘贴与安全' : 'Paste guard',
      title: zh ? '多行粘贴，先看清再执行' : 'Multi-line paste asks before running',
      caption: zh
        ? '剪贴板含换行时先展示内联确认条与真实换行预览，确认后才送入 Shell，防止剪贴板注入悄悄执行命令；同时支持 bracketed paste 并过滤伪造的结束标记。'
        : 'When the clipboard contains line breaks, an inline preview shows the exact lines and asks first, preventing clipboard injection. Bracketed paste is supported with forged end-marker filtering.',
      points: zh
        ? ['多行内容默认先预览后确认', '保留真实换行与目标 Shell', 'Esc 取消，不向终端泄露按键']
        : ['Preview then confirm by default', 'Real line breaks and target shell', 'Esc cancels without leaking keys'],
      alt: zh ? 'Nori 多行粘贴确认条' : 'Nori multi-line paste confirmation banner',
    },
  ];
});

const activeShot = ref('workspace');
const currentShot = computed(() => shots.value.find((s) => s.key === activeShot.value) || shots.value[0]);
const shotTabRefs: Record<string, HTMLButtonElement | null> = {};
function setShotTabRef(key: string, el: any): void {
  shotTabRefs[key] = el instanceof HTMLButtonElement ? el : null;
}
function selectShotByOffset(delta: number): void {
  const list = shots.value;
  const idx = Math.max(0, list.findIndex((s) => s.key === activeShot.value));
  const next = list[(idx + delta + list.length) % list.length];
  activeShot.value = next.key;
  shotTabRefs[next.key]?.focus();
}

const features = computed(() => {
  const zh = isZh.value;
  return [
    {
      tag: zh ? '渲染' : 'Rendering',
      title: zh ? '原生渲染，不做网页终端' : 'Native rendering, not a web view',
      body: zh
        ? '没有 Chromium 套壳，也没有逐格跨 JS 桥通信。Rust 终端核心在 Direct2D / DirectWrite 上按脏行合批绘制文本、背景、光标与矢量框线，60fps 帧预算内完成刷新。'
        : 'No Chromium wrapper and no per-cell JS bridge. The Rust core batches dirty rows through Direct2D / DirectWrite for text, backgrounds, cursor and vector box-drawing at a 60fps frame budget.',
    },
    {
      tag: zh ? '中文' : 'CJK',
      title: zh ? '懂中文 Windows 的终端' : 'Built for Chinese Windows',
      body: zh
        ? 'ConPTY 走原生 UTF-8；传统 cmd / GBK 场景按 Profile 或 Auto 滑窗自动回退。CJK 宽字符按 2 格对齐，emoji 正确回退，内置 DirectWrite 本机字体选择器与 IME 光标锚点。'
        : 'ConPTY stays UTF-8; legacy cmd/GBK output falls back per profile or via Auto scoring. CJK width-2 cells stay aligned, emoji fall back cleanly, with a DirectWrite font picker and IME cursor anchoring.',
    },
    {
      tag: zh ? '远程' : 'Remote',
      title: zh ? '工作区侧栏与 SSH 主机簿' : 'Workspace sidebar & SSH host book',
      body: zh
        ? '主窗口左侧可折叠侧栏集中列出标签、分屏与远程主机。Nori 调用系统 OpenSSH，支持 ~/.ssh/config 静态主机导入、快速连接与一键 SSH 标签/分屏，不保存密码或私钥。'
        : 'A collapsible sidebar gathers tabs, splits and remote hosts. Nori drives the system OpenSSH client with static ~/.ssh/config import, quick connect and one-click SSH tabs/splits — never storing passwords or private keys.',
    },
    {
      tag: zh ? '材质' : 'Material',
      title: zh ? '系统材质，也要保证可读' : 'System backdrop, kept readable',
      body: zh
        ? '主窗口与次级窗口使用 Win11 窗口级 Mica / Mica Alt，Quake 无边框面板使用视图级模糊；终端正文按 0–100% 叠加当前主题背景遮罩，壁纸再花也能读清文字。'
        : 'Main and secondary windows use window-level Mica / Mica Alt; the borderless Quake panel uses view-level blur. The terminal body layers a 0–100% theme background overlay so busy wallpapers never hurt readability.',
    },
    {
      tag: zh ? '边界' : 'Boundaries',
      title: zh ? '不隐式改你的环境' : 'No implicit changes to your setup',
      body: zh
        ? 'v0.4 的 PowerShell 提示符集成默认关闭，只在显式开启后影响 Nori 发起的本地 PowerShell 会话，绝不读写 $PROFILE 或注册表 AutoRun；多行粘贴也默认先预览再确认。'
        : 'v0.4 PowerShell prompt integration is off by default and only affects local PowerShell sessions launched by Nori when enabled — never reading or writing $PROFILE or registry AutoRun. Multi-line paste previews first.',
    },
    {
      tag: zh ? '更新' : 'Updates',
      title: zh ? '签名自更新，零遥测' : 'Signed updates, zero telemetry',
      body: zh
        ? '分离式 Ed25519 签名清单与逐资产 SHA-256 校验，支持自定义 GitHub 镜像回退；便携版更新保留 data/ 目录，失败自动回滚。MIT 开源，不收集统计、崩溃或设备指纹。'
        : 'Detached Ed25519-signed manifests and per-asset SHA-256 checks, custom GitHub mirror fallback, portable updates that preserve data/ and roll back on failure. MIT licensed with no analytics, crash uploads or fingerprints.',
    },
  ];
});

const keyGroups = computed(() => {
  const zh = isZh.value;
  return [
    {
      title: zh ? '标签与分屏' : 'Tabs & panes',
      items: [
        { k: 'Ctrl+Shift+T', d: zh ? '新建标签页' : 'New tab' },
        { k: 'Ctrl+Shift+D', d: zh ? '向右水平分屏' : 'Split right' },
        { k: 'Alt+Shift+D', d: zh ? '向下垂直分屏' : 'Split down' },
        { k: 'Ctrl+Shift+B', d: zh ? '切换工作区侧栏' : 'Toggle sidebar' },
        { k: 'Alt+方向键', d: zh ? '在分屏间移动焦点' : 'Move pane focus' },
      ],
    },
    {
      title: zh ? '终端与效率' : 'Terminal & flow',
      items: [
        { k: 'Ctrl+Shift+P', d: zh ? '打开命令面板' : 'Command palette' },
        { k: 'Ctrl+F', d: zh ? '搜索回滚缓冲区' : 'Search scrollback' },
        { k: 'Ctrl+Shift+V', d: zh ? '粘贴（多行保护）' : 'Paste (guarded)' },
        { k: 'Ctrl+Tab', d: zh ? '切换到下一个标签' : 'Next tab' },
        { k: 'Ctrl+Shift+↑ / ↓', d: zh ? '上 / 下一个提示符' : 'Previous / next prompt' },
      ],
    },
    {
      title: zh ? '外观与视图' : 'Look & view',
      items: [
        { k: 'Ctrl+=', d: zh ? '放大字号' : 'Zoom in' },
        { k: 'Ctrl+-', d: zh ? '缩小字号' : 'Zoom out' },
        { k: 'Ctrl+0', d: zh ? '重置为 14px' : 'Reset to 14px' },
        { k: 'Alt+Enter', d: zh ? '切换全屏' : 'Toggle fullscreen' },
        { k: zh ? '状态栏' : 'Status bar', d: zh ? '点击即调字号、主题与材质' : 'Click for font, theme and material' },
      ],
    },
  ];
});
</script>

<template>
  <div class="nori-home">
    <section class="nori-hero" aria-labelledby="nori-hero-title">
      <div class="nori-hero-inner">
        <div class="nori-hero-top">
          <span class="nori-eyebrow">
            <span class="nori-eyebrow-dot" aria-hidden="true"></span>
            {{ isZh ? `Nori v${version} · 开源 Windows 原生终端` : `Nori v${version} · Open-source native Windows terminal` }}
          </span>
          <h1 id="nori-hero-title" class="nori-hero-title">
            <span>{{ isZh ? '原生 Windows 终端' : 'The native Windows terminal' }}</span>
            <span class="nori-hero-accent">{{ isZh ? '把细节做到顺手' : 'that sweats the details' }}</span>
          </h1>
          <p class="nori-hero-lead">
            {{ isZh
              ? '基于 NSH 0.12 原生 Win32 + Direct2D / DirectWrite 渲染，搭配 TSX 工作台与 Rust ConPTY 核心。v0.4 带来状态栏快捷设置，以及显式开启、不改 $PROFILE 的 PowerShell 提示符集成。'
              : 'Built on NSH 0.12 native Win32 + Direct2D / DirectWrite rendering with a TSX workbench and Rust ConPTY core. v0.4 adds status-bar quick controls and opt-in PowerShell prompt integration that never touches $PROFILE.' }}
          </p>
          <div class="nori-hero-actions">
            <a class="nori-btn primary" :href="`${downloadBase}/Nori-setup.exe`">
              <svg class="nori-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ isZh ? '下载 Windows 安装版' : 'Download for Windows' }}
            </a>
            <a class="nori-btn secondary" :href="`${downloadBase}/Nori-portable.zip`">
              <svg class="nori-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
              {{ isZh ? '绿色便携版' : 'Portable ZIP' }}
            </a>
            <a class="nori-btn ghost" :href="gettingStartedUrl">
              {{ isZh ? '阅读快速开始' : 'Read the docs' }}
              <svg class="nori-btn-icon arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </a>
          </div>
          <ul class="nori-hero-facts" :aria-label="isZh ? '产品要点' : 'Product highlights'">
            <li v-for="item in heroFacts" :key="item">
              <svg class="nori-fact-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              {{ item }}
            </li>
          </ul>
        </div>

        <figure class="nori-hero-stage">
          <div class="nori-stage-glow" aria-hidden="true"></div>
          <div class="nori-stage-frame">
            <img
              :src="withBase('/screenshots/01-hero-dark.png')"
              :alt="isZh ? 'Nori v0.4.1 深色主界面实机截图，含工作区侧栏与状态栏快捷按钮' : 'Nori v0.4.1 dark workspace screenshot with sidebar and status-bar quick controls'"
              width="1240"
              height="780"
              fetchpriority="high"
            />
          </div>
          <figcaption class="nori-stage-caption">
            <span class="nori-caption-dot" aria-hidden="true"></span>
            {{ isZh ? `Windows 11 实机截图 · Nori v${version} · Win32 + Direct2D / DirectWrite` : `Captured on Windows 11 · Nori v${version} · Win32 + Direct2D / DirectWrite` }}
          </figcaption>
        </figure>

        <dl class="nori-stats">
          <div v-for="item in heroStats" :key="item.value" class="nori-stat">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value }}</dd>
          </div>
        </dl>
      </div>
    </section>

    <div class="nori-landing">
      <section class="nori-section nori-showcase" aria-labelledby="nori-shots-title">
        <header class="nori-section-head">
          <span class="nori-kicker">01 · {{ isZh ? '实机画面' : 'REAL SCREENS' }}</span>
          <h2 id="nori-shots-title">{{ isZh ? '每一张，都是真实运行的 Nori' : 'Every frame is Nori, actually running' }}</h2>
          <p class="nori-sub">
            {{ isZh
              ? '以下画面全部来自 Windows 11 上真实的 Win32 + Direct2D / DirectWrite 窗口，随 v0.4.1 重新生成，没有示意图，也没有合成贴图。'
              : 'Every image below is captured from the real Win32 + Direct2D / DirectWrite window on Windows 11, regenerated for v0.4.1 — no mockups, no composited screenshots.' }}
          </p>
        </header>

        <div class="nori-showcase-layout">
          <div
            class="nori-shot-rail"
            role="tablist"
            :aria-label="isZh ? '产品截图分类' : 'Product screenshot categories'"
            aria-orientation="vertical"
          >
            <button
              v-for="(s, index) in shots"
              :key="s.key"
              :ref="(el) => setShotTabRef(s.key, el)"
              :id="'nori-shot-tab-' + s.key"
              :title="s.nav"
              type="button"
              role="tab"
              class="nori-shot-tab"
              :class="{ active: activeShot === s.key }"
              :aria-selected="activeShot === s.key ? 'true' : 'false'"
              aria-controls="nori-shot-panel"
              :tabindex="activeShot === s.key ? 0 : -1"
              @click="activeShot = s.key"
              @keydown.left.prevent="selectShotByOffset(-1)"
              @keydown.up.prevent="selectShotByOffset(-1)"
              @keydown.right.prevent="selectShotByOffset(1)"
              @keydown.down.prevent="selectShotByOffset(1)"
              @keydown.home.prevent="activeShot = shots[0].key"
              @keydown.end.prevent="activeShot = shots[shots.length - 1].key"
            >
              <span class="nori-shot-tab-num">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="nori-shot-tab-label">{{ s.nav }}</span>
              <span class="nori-shot-tab-arrow" aria-hidden="true">→</span>
            </button>
          </div>

          <div class="nori-shot-view">
            <div
              id="nori-shot-panel"
              class="nori-shot-frame"
              role="tabpanel"
              :aria-labelledby="'nori-shot-tab-' + currentShot.key"
            >
              <img
                :key="currentShot.file"
                :src="withBase('/screenshots/' + currentShot.file)"
                :alt="currentShot.alt"
                decoding="async"
                width="1240"
                height="780"
              />
            </div>
            <div class="nori-shot-info" aria-live="polite">
              <div class="nori-shot-info-copy">
                <span class="nori-shot-eyebrow">{{ currentShot.eyebrow }}</span>
                <h3>{{ currentShot.title }}</h3>
                <p>{{ currentShot.caption }}</p>
              </div>
              <ul class="nori-shot-points">
                <li v-for="point in currentShot.points" :key="point">{{ point }}</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section class="nori-section nori-features" aria-labelledby="nori-pillars-title">
        <header class="nori-section-head">
          <span class="nori-kicker">02 · {{ isZh ? '设计原则' : 'DESIGN PRINCIPLES' }}</span>
          <h2 id="nori-pillars-title">{{ isZh ? '为日常主力使用而设计' : 'Built to be your daily driver' }}</h2>
          <p class="nori-sub">
            {{ isZh
              ? '不追逐参数表上的热闹，只把每天都会碰到的细节做扎实：渲染、中文、远程、材质、边界与更新。'
              : 'No spec-sheet theatre — just the details you touch every day: rendering, Chinese input, remote access, material, boundaries and updates.' }}
          </p>
        </header>
        <div class="nori-feature-grid">
          <article v-for="(f, index) in features" :key="f.title" class="nori-feature">
            <div class="nori-feature-meta">
              <span class="nori-feature-num">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="nori-feature-tag">{{ f.tag }}</span>
            </div>
            <h3>{{ f.title }}</h3>
            <p>{{ f.body }}</p>
          </article>
        </div>
      </section>

      <section class="nori-section nori-download" aria-labelledby="nori-dl-title">
        <header class="nori-section-head">
          <span class="nori-kicker">03 · {{ isZh ? '下载' : 'DOWNLOAD' }}</span>
          <h2 id="nori-dl-title">{{ isZh ? `下载 Nori ${version}` : `Download Nori ${version}` }}</h2>
          <p class="nori-sub">
            {{ isZh
              ? 'Windows 10 (1809+) / Windows 11 x64 · 三种分发形态 · 免管理员安装可选 · 绿色包解压即用'
              : 'Windows 10 (1809+) / Windows 11 x64 · Three distribution formats · Per-user install needs no admin · Unzip-and-run portable' }}
          </p>
        </header>

        <div class="nori-dl-shelf">
          <div class="nori-dl-primary">
            <div class="nori-dl-primary-head">
              <span class="nori-dl-tag">{{ isZh ? '推荐 · 大多数用户' : 'Recommended' }}</span>
              <span class="nori-dl-ext">.exe · Inno Setup · {{ isZh ? '免管理员' : 'No admin' }}</span>
            </div>
            <h3>{{ isZh ? 'Windows 安装版' : 'Windows installer' }}</h3>
            <p class="nori-dl-desc">
              {{ isZh
                ? '默认安装到 %LOCALAPPDATA%\\Programs\\Nori（不需要 UAC），创建开始菜单项，写入资源管理器右键菜单，并支持原位置静默升级。'
                : 'Installs per-user to %LOCALAPPDATA%\\Programs\\Nori (no UAC), adds Start Menu and Explorer context-menu entries, and supports silent in-place upgrades.' }}
            </p>
            <a class="nori-dl-main-btn" :href="`${downloadBase}/Nori-setup.exe`">
              {{ isZh ? '下载 Nori-setup.exe' : 'Download Nori-setup.exe' }}
              <svg class="nori-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </a>
            <div class="nori-dl-links">
              <a :href="`${downloadBase}/Nori-${version}-setup.exe`" :title="`Nori-${version}-setup.exe`">{{ isZh ? '版本化安装包' : 'Versioned EXE' }}</a>
              <a :href="`${downloadBase}/SHA256SUMS.txt`">SHA256SUMS.txt</a>
            </div>
          </div>

          <div class="nori-dl-options">
            <div class="nori-dl-option">
              <div class="nori-dl-option-main">
                <span class="nori-dl-option-name">{{ isZh ? '绿色便携版' : 'Portable' }}</span>
                <span class="nori-dl-option-ext">.zip · {{ isZh ? '含 portable.flag 与 data\\ 目录' : 'Includes portable.flag and data\\' }}</span>
                <p class="nori-dl-desc">
                  {{ isZh
                    ? '解压后双击 Nori.exe 即可运行。配置、日志与会话全部留在同级 data\\ 目录，不写 %APPDATA%，也不要求管理员权限。'
                    : 'Unzip and run Nori.exe. Config, logs and sessions stay in the sibling data\\ folder — nothing is written to %APPDATA% and no admin rights are needed.' }}
                </p>
                <div class="nori-dl-links">
                  <a :href="`${downloadBase}/Nori-${version}-windows-x86_64.zip`" :title="`Nori-${version}-windows-x86_64.zip`">{{ isZh ? '版本化压缩包' : 'Versioned ZIP' }}</a>
                  <a :href="`${downloadBase}/SHA256SUMS.txt`">SHA256</a>
                </div>
              </div>
              <a class="nori-dl-option-btn" :href="`${downloadBase}/Nori-portable.zip`">
                {{ isZh ? '下载便携版' : 'Download ZIP' }}
              </a>
            </div>

            <div class="nori-dl-option">
              <div class="nori-dl-option-main">
                <span class="nori-dl-option-name">MSIX</span>
                <span class="nori-dl-option-ext">.msix · {{ isZh ? '自签名侧载 · 需先信任 Nori.cer' : 'Self-signed sideload · trust Nori.cer first' }}</span>
                <p class="nori-dl-desc">
                  {{ isZh
                    ? '标准 Windows MSIX 包，由开源项目自签名证书签名；仅导入当前用户受信任人（TrustedPeople），切勿导入根证书颁发机构。'
                    : 'Standard MSIX package signed with the project self-signed certificate. Import Nori.cer into CurrentUser TrustedPeople only — never into Root.' }}
                </p>
                <div class="nori-dl-links">
                  <a :href="`${downloadBase}/Nori.cer`">{{ isZh ? '证书 Nori.cer' : 'Certificate Nori.cer' }}</a>
                  <a :href="`${downloadBase}/Nori-${version}-windows-x86_64.msix`" :title="`Nori-${version}-windows-x86_64.msix`">{{ isZh ? '版本化包' : 'Versioned MSIX' }}</a>
                  <a :href="`${downloadBase}/SHA256SUMS.txt`">SHA256</a>
                </div>
              </div>
              <a class="nori-dl-option-btn" :href="`${downloadBase}/Nori.msix`">
                {{ isZh ? '下载 MSIX' : 'Download MSIX' }}
              </a>
            </div>
          </div>
        </div>

        <details class="nori-dl-note">
          <summary>{{ isZh ? '关于 SmartScreen 与 MSIX 自签名证书（安装前请读）' : 'About SmartScreen and the self-signed MSIX certificate (read before installing)' }}</summary>
          <p>
            {{ isZh
              ? 'Nori 未购买商业 EV/OV 代码签名证书。安装包或便携版首次运行可能看到「Windows 已保护你的电脑」，可核对 SHA256 后点击「更多信息 → 仍要运行」。MSIX 的 Nori.cer 只能导入当前用户证书库的 TrustedPeople（受信任人），切勿导入根证书颁发机构（Root）。所有发布资产均附带 SHA256 与 Ed25519 签名清单，可离线核验。'
              : 'Nori does not buy commercial EV/OV code-signing certificates. Windows SmartScreen may show “Windows protected your PC” on first launch — verify SHA-256, then choose “More info → Run anyway”. Import Nori.cer only into CurrentUser TrustedPeople, never into Root Certification Authorities. Every asset ships with SHA-256 hashes and an Ed25519-signed update manifest for offline verification.' }}
          </p>
        </details>
      </section>

      <section class="nori-section nori-shortcuts" aria-labelledby="nori-keys-title">
        <header class="nori-section-head">
          <span class="nori-kicker">04 · {{ isZh ? '键盘' : 'KEYBOARD' }}</span>
          <h2 id="nori-keys-title">{{ isZh ? '顺手好用的默认快捷键' : 'Shortcuts that feel natural' }}</h2>
          <p class="nori-sub">
            {{ isZh
              ? '全部快捷键都可以在设置中心或 config.json 的 keybindings 中重新绑定；字号、主题和材质还能直接点状态栏调整。'
              : 'Every shortcut can be rebound in Settings or config.json keybindings. Font size, theme and material can also be adjusted directly from the status bar.' }}
          </p>
        </header>
        <div class="nori-key-grid">
          <div v-for="group in keyGroups" :key="group.title" class="nori-key-group">
            <h3>{{ group.title }}</h3>
            <ul>
              <li v-for="item in group.items" :key="item.k">
                <kbd>{{ item.k }}</kbd>
                <span>{{ item.d }}</span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>

    <section class="nori-cta-band" aria-labelledby="nori-cta-title">
      <div class="nori-cta-inner">
        <div class="nori-cta-copy">
          <span class="nori-kicker">05 · {{ isZh ? '开始使用' : 'GET STARTED' }}</span>
          <h2 id="nori-cta-title">{{ isZh ? '三分钟，把 Nori 用起来。' : 'Up and running in three minutes.' }}</h2>
          <p>
            {{ isZh
              ? '阅读快速开始与功能指南，了解状态栏快捷设置、PowerShell 提示符集成（显式开启）和自定义主题；或直接前往 GitHub Releases 查看全部版本与校验文件。'
              : 'Read the Quick Start and feature guide for status-bar controls, opt-in PowerShell integration and custom themes — or jump straight to GitHub Releases for every version and checksum.' }}
          </p>
        </div>
        <div class="nori-cta-actions">
          <a class="nori-cta-btn primary" :href="gettingStartedUrl">{{ isZh ? '阅读快速开始' : 'Read the Quick Start' }}</a>
          <a class="nori-cta-btn secondary" :href="releaseUrl">GitHub Releases (v{{ version }})</a>
          <a class="nori-cta-btn text" :href="shellDocsUrl">{{ isZh ? 'Shell 集成文档' : 'Shell integration docs' }} →</a>
        </div>
      </div>
    </section>
  </div>
</template>

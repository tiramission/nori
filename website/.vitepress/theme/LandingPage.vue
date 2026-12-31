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

const heroFacts = computed(() =>
  isZh.value
    ? ['Windows 10/11 x64', '免管理员安装', 'MIT 开源', '零遥测']
    : ['Windows 10/11 x64', 'No admin required', 'MIT licensed', 'Zero telemetry'],
);

const shots = computed(() => [
  {
    key: 'hero',
    file: '01-hero-dark.png',
    label: isZh.value ? '主界面 · 深色' : 'Dark workspace',
    caption: isZh.value
      ? '默认拉取 PowerShell 7，真彩色 ANSI 与中文混排由 Rust 网格解析并经 Direct2D/DirectWrite 原生绘制。'
      : 'PowerShell 7 out of the box: truecolor ANSI and Chinese output parsed into a Rust screen grid and painted natively.',
  },
  {
    key: 'splits',
    file: '02-splits-tabs.png',
    label: isZh.value ? '多标签与分屏' : 'Tabs & splits',
    caption: isZh.value
      ? '多标签、水平/垂直分屏与独立 Shell 会话互不串流，分隔条可拖拽调整比例。'
      : 'Multiple tabs and horizontal/vertical splits with independent shells and draggable ratios.',
  },
  {
    key: 'palette',
    file: '07-command-palette.png',
    label: isZh.value ? '命令面板' : 'Command palette',
    caption: isZh.value
      ? 'Ctrl+Shift+P 模糊搜索所有动作：分屏、切主题、导出缓冲、修改配置一步到位。'
      : 'Ctrl+Shift+P fuzzy-searches every action: split, switch theme, export buffer, or tweak settings.',
  },
  {
    key: 'light',
    file: '08-settings-light.png',
    label: isZh.value ? '浅色与设置' : 'Light & settings',
    caption: isZh.value
      ? '八款通过 WCAG AA 文字对比度校验的主题与设置中心；全界面统一使用 Lucide 矢量图标，不使用字符代替图标。'
      : 'Eight WCAG AA-checked themes and a settings center using Lucide vector icons throughout instead of text glyphs.',
  },
  {
    key: 'font',
    file: '12-font-picker.png',
    label: isZh.value ? '字体选择器' : 'Font picker',
    caption: isZh.value
      ? 'DirectWrite 实时枚举本机全部已安装字体，支持等宽筛选、关键字搜索与真实样张预览，选中即补全 CJK 回退并即时生效。'
      : 'Enumerates installed fonts via DirectWrite with monospace filtering, search, live samples, and automatic CJK fallback.',
  },
  {
    key: 'paste',
    file: '05-paste-confirm.png',
    label: isZh.value ? '多行粘贴保护' : 'Paste guard',
    caption: isZh.value
      ? '多行粘贴默认先预览后确认，防止剪贴板注入攻击悄悄执行未审查命令。'
      : 'Multi-line pastes preview first and ask before running, preventing clipboard injection.',
  },
  {
    key: 'narrow',
    file: '10-narrow-700x500.png',
    label: isZh.value ? '窄窗口自适应' : 'Narrow window',
    caption: isZh.value
      ? '700×500 紧凑尺寸下命令栏、状态栏与终端画面依然完整对齐、不溢出。'
      : 'At a compact 700×500 the command bar, status bar and grid stay aligned without clipping.',
  },
]);

const activeShot = ref('hero');
const currentShot = computed(() => shots.value.find((s) => s.key === activeShot.value) || shots.value[0]);
const shotTabRefs: Record<string, HTMLButtonElement | null> = {};
function selectShotByOffset(delta: number): void {
  const list = shots.value;
  const idx = Math.max(0, list.findIndex((s) => s.key === activeShot.value));
  const next = list[(idx + delta + list.length) % list.length];
  activeShot.value = next.key;
  shotTabRefs[next.key]?.focus();
}

const keys = computed(() =>
  isZh.value
    ? [
        { k: 'Ctrl+Shift+T', d: '新建标签页' },
        { k: 'Ctrl+Shift+W', d: '关闭当前分屏面板' },
        { k: 'Ctrl+Shift+D', d: '向右水平分屏' },
        { k: 'Alt+Shift+D', d: '向下垂直分屏' },
        { k: 'Ctrl+Shift+P', d: '打开命令面板' },
        { k: 'Ctrl+F', d: '搜索回滚缓冲区' },
        { k: 'Ctrl+Shift+V', d: '粘贴（多行保护）' },
        { k: 'Ctrl+Tab', d: '切换到下一个标签' },
        { k: 'Alt+方向键', d: '在分屏面板间移动焦点' },
        { k: 'Ctrl+Shift+C', d: '复制选中内容' },
        { k: 'Alt+Enter', d: '切换全屏模式' },
        { k: 'Ctrl+Equal / Minus', d: '放大 / 缩小字号' },
      ]
    : [
        { k: 'Ctrl+Shift+T', d: 'New tab' },
        { k: 'Ctrl+Shift+W', d: 'Close active pane' },
        { k: 'Ctrl+Shift+D', d: 'Split right' },
        { k: 'Alt+Shift+D', d: 'Split down' },
        { k: 'Ctrl+Shift+P', d: 'Command palette' },
        { k: 'Ctrl+F', d: 'Search scrollback' },
        { k: 'Ctrl+Shift+V', d: 'Paste (guarded)' },
        { k: 'Ctrl+Tab', d: 'Next tab' },
        { k: 'Alt+Arrows', d: 'Move pane focus' },
        { k: 'Ctrl+Shift+C', d: 'Copy selection' },
        { k: 'Alt+Enter', d: 'Toggle fullscreen' },
        { k: 'Ctrl+= / -', d: 'Zoom font size' },
      ],
);
</script>

<template>
  <div class="nori-home">
    <section class="nori-hero" aria-labelledby="nori-hero-title">
      <div class="nori-hero-inner">
        <div class="nori-hero-copy">
          <span class="nori-hero-badge">
            <span class="nori-hero-dot" aria-hidden="true"></span>
            {{ isZh ? `v${version} · 开源 Windows 原生终端` : `v${version} · Open-source native Windows terminal` }}
          </span>
          <h1 id="nori-hero-title" class="nori-hero-title">
            <span>{{ isZh ? '原生 Windows 终端' : 'Native Windows terminal' }}</span>
            <span class="nori-hero-accent">{{ isZh ? '按产品级标准打造' : 'built like a real product' }}</span>
          </h1>
          <p class="nori-hero-lead">
            {{ isZh
              ? '基于 NSH 0.12 原生 Win32 + Direct2D/DirectWrite 渲染，搭配 TSX 工作台与 Rust ConPTY 核心：绿色便携、多标签分屏、中文编码友好，并支持 Ed25519 签名自更新。'
              : 'NSH 0.12 native Win32 + Direct2D/DirectWrite rendering, a TSX workbench and a Rust ConPTY core — portable mode, tabs & splits, Chinese-friendly encoding and Ed25519-signed self-updates.' }}
          </p>
          <div class="nori-hero-actions">
            <a class="nori-hero-btn primary" :href="`${downloadBase}/Nori-setup.exe`">
              <svg class="nori-hero-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ isZh ? '下载 Windows 安装版' : 'Download for Windows' }}
            </a>
            <a class="nori-hero-btn secondary" :href="`${downloadBase}/Nori-portable.zip`">
              <svg class="nori-hero-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
              {{ isZh ? '绿色便携版 (.zip)' : 'Portable (.zip)' }}
            </a>
            <a class="nori-hero-btn ghost" :href="withBase(isZh ? '/guide/getting-started.html' : '/en/guide/getting-started.html')">
              {{ isZh ? '阅读中文文档' : 'Read the docs' }}
              <svg class="nori-hero-btn-icon arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </a>
          </div>
          <ul class="nori-hero-meta" :aria-label="isZh ? '产品要点' : 'Product highlights'">
            <li v-for="item in heroFacts" :key="item">
              <svg class="nori-hero-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              {{ item }}
            </li>
          </ul>
        </div>
        <div class="nori-hero-visual">
          <figure class="nori-hero-figure">
            <div class="nori-hero-shot">
              <img
                :src="withBase('/screenshots/01-hero-dark.png')"
                :alt="isZh ? 'Nori 深色主界面实机截图' : 'Nori dark workspace screenshot'"
                width="1860"
                height="1170"
                fetchpriority="high"
              />
            </div>
            <figcaption class="nori-hero-caption">
              <span class="nori-hero-caption-dot" aria-hidden="true"></span>
              {{ isZh ? `Windows 11 实机截图 · Nori v${version}` : `Captured on Windows 11 · Nori v${version}` }}
            </figcaption>
          </figure>
        </div>
      </div>
    </section>

  <div class="nori-landing">
    <section class="nori-section" aria-labelledby="nori-dl-title">
      <h2 id="nori-dl-title">{{ isZh ? `下载 Nori ${version}` : `Download Nori ${version}` }}</h2>
      <p class="nori-sub">
        {{ isZh
          ? 'Windows 10 (1809+) / Windows 11 x64 · 免管理员安装可选 · 绿色包解压即用'
          : 'Windows 10 (1809+) / Windows 11 x64 · Per-user install (no admin required) · Unzip-and-run portable' }}
      </p>

      <div class="nori-dl-grid">
        <div class="nori-dl-card primary">
          <span class="nori-dl-tag">{{ isZh ? '推荐 · 大多数用户' : 'Recommended' }}</span>
          <div class="nori-dl-title">{{ isZh ? '安装版 (Setup)' : 'Installer (Setup)' }}</div>
          <div class="nori-dl-ext">.exe · Inno Setup</div>
          <p class="nori-dl-desc">
            {{ isZh
              ? '默认安装到 %LOCALAPPDATA%\\Programs\\Nori（无需 UAC），创建开始菜单项，写入资源管理器右键菜单与原生原地升级。'
              : 'Installs per-user to %LOCALAPPDATA%\\Programs\\Nori (no UAC), adds Start Menu and Explorer context menu entries, and supports silent in-place upgrades.' }}
          </p>
          <div class="nori-dl-footer">
            <a class="nori-dl-btn" :href="`${downloadBase}/Nori-setup.exe`">{{ isZh ? '下载 Nori-setup.exe' : 'Download Nori-setup.exe' }}</a>
            <div class="nori-dl-links">
              <a class="nori-dl-link" :href="`${downloadBase}/Nori-${version}-setup.exe`" :title="`Nori-${version}-setup.exe`">{{ isZh ? '版本化安装包' : 'Versioned EXE' }}</a>
              <a class="nori-dl-link" :href="`${downloadBase}/SHA256SUMS.txt`">SHA256</a>
            </div>
          </div>
        </div>

        <div class="nori-dl-card">
          <span class="nori-dl-tag">{{ isZh ? '零残留 · 自带数据目录' : 'Portable' }}</span>
          <div class="nori-dl-title">{{ isZh ? '绿色便携版 (ZIP)' : 'Portable (.zip)' }}</div>
          <div class="nori-dl-ext">.zip · {{ isZh ? '含 portable.flag' : 'Includes portable.flag' }}</div>
          <p class="nori-dl-desc">
            {{ isZh
              ? '解压后双击 Nori.exe 即可运行。同级 portable.flag 让配置、日志、会话全部保存在同级 data\\ 目录，不写 %APPDATA%。'
              : 'Unzip and run Nori.exe. The sibling portable.flag stores all config, logs and sessions in the sibling data\\ folder — never in %APPDATA%.' }}
          </p>
          <div class="nori-dl-footer">
            <a class="nori-dl-btn" :href="`${downloadBase}/Nori-portable.zip`">{{ isZh ? '下载 Nori-portable.zip' : 'Download Nori-portable.zip' }}</a>
            <div class="nori-dl-links">
              <a class="nori-dl-link" :href="`${downloadBase}/Nori-${version}-windows-x86_64.zip`" :title="`Nori-${version}-windows-x86_64.zip`">{{ isZh ? '版本化压缩包' : `Versioned ZIP` }}</a>
              <a class="nori-dl-link" :href="`${downloadBase}/SHA256SUMS.txt`">SHA256</a>
            </div>
          </div>
        </div>

        <div class="nori-dl-card">
          <span class="nori-dl-tag">MSIX</span>
          <div class="nori-dl-title">MSIX {{ isZh ? '应用包' : 'Package' }}</div>
          <div class="nori-dl-ext">.msix · {{ isZh ? '自签名侧载' : 'Self-signed sideload' }}</div>
          <p class="nori-dl-desc">
            {{ isZh
              ? '标准 Windows MSIX 包，由开源项目自签名证书签名（未购买商业 EV/OV 证书）。需先手动信任附带的 Nori.cer 后安装。'
              : 'Standard MSIX package signed with the project self-signed certificate (no commercial EV/OV cert). Trust Nori.cer manually first.' }}
          </p>
          <div class="nori-dl-footer">
            <a class="nori-dl-btn" :href="`${downloadBase}/Nori.msix`">{{ isZh ? '下载 Nori.msix' : 'Download Nori.msix' }}</a>
            <div class="nori-dl-links">
              <a class="nori-dl-link" :href="`${downloadBase}/Nori.cer`">{{ isZh ? '证书 Nori.cer' : 'Cert .cer' }}</a>
              <a class="nori-dl-link" :href="`${downloadBase}/Nori-${version}-windows-x86_64.msix`" :title="`Nori-${version}-windows-x86_64.msix`">{{ isZh ? '版本化包' : 'Versioned' }}</a>
              <a class="nori-dl-link" :href="`${downloadBase}/SHA256SUMS.txt`">SHA256</a>
            </div>
          </div>
        </div>
      </div>

      <div class="nori-msix-note">
        <strong>{{ isZh ? '诚实安全说明（SmartScreen 与 MSIX 证书）：' : 'Honest security note (SmartScreen & MSIX certificate):' }}</strong>
        {{ isZh
          ? 'Nori 未购买商业 EV/OV 代码签名证书，Windows SmartScreen 首次运行可能提示「Windows 已保护你的电脑」，点击「更多信息 → 仍要运行」即可；MSIX 证书仅放在用户证书库的 TrustedPeople（受信任人），切勿导入根证书颁发机构（Root）。所有发布包均附带 SHA256 与 Ed25519 签名清单供离线核验。'
          : 'Nori does not purchase commercial EV/OV code-signing certificates. Windows SmartScreen may show “Windows protected your PC”; click “More info → Run anyway”. Only import Nori.cer into TrustedPeople — never into Root Certification Authorities. Every release ships SHA256 hashes and an Ed25519-signed update manifest.' }}
      </div>
    </section>

    <section class="nori-section" aria-labelledby="nori-shots-title">
      <h2 id="nori-shots-title">{{ isZh ? '真实原生画面（非示意图）' : 'Real native screenshots (not mockups)' }}</h2>
      <p class="nori-sub">
        {{ isZh
          ? '以下截图全部来自 Nori 在 Windows 11 上的真实 Win32 + Direct2D/DirectWrite 运行窗口实拍。'
          : 'Every image below is captured from Nori’s real Win32 + Direct2D/DirectWrite window running on Windows 11.' }}
      </p>

      <div class="nori-shot-tabs" role="tablist" :aria-label="isZh ? '产品截图分类' : 'Product screenshot categories'">
        <button
          v-for="s in shots"
          :key="s.key"
          :ref="(el) => { shotTabRefs[s.key] = el as HTMLButtonElement | null }"
          :id="'nori-shot-tab-' + s.key"
          type="button"
          role="tab"
          class="nori-shot-tab"
          :class="{ active: activeShot === s.key }"
          :aria-selected="activeShot === s.key ? 'true' : 'false'"
          aria-controls="nori-shot-panel"
          :tabindex="activeShot === s.key ? 0 : -1"
          @click="activeShot = s.key"
          @keydown.left.prevent="selectShotByOffset(-1)"
          @keydown.right.prevent="selectShotByOffset(1)"
          @keydown.home.prevent="activeShot = shots[0].key"
          @keydown.end.prevent="activeShot = shots[shots.length - 1].key"
        >{{ s.label }}</button>
      </div>

      <div
        id="nori-shot-panel"
        class="nori-shot-frame"
        role="tabpanel"
        :aria-labelledby="'nori-shot-tab-' + currentShot.key"
      >
        <img :key="currentShot.file" :src="withBase('/screenshots/' + currentShot.file)" :alt="`${currentShot.label} — ${currentShot.caption}`" loading="lazy" />
      </div>
      <p class="nori-shot-caption">{{ currentShot.caption }}</p>
    </section>

    <section class="nori-section" aria-labelledby="nori-pillars-title">
      <h2 id="nori-pillars-title">{{ isZh ? '为日常主力使用而设计' : 'Built to be your daily driver' }}</h2>
      <div class="nori-pillars">
        <div class="nori-pillar">
          <h3>{{ isZh ? '原生渲染，不做网页终端' : 'Native rendering, not a web view' }}</h3>
          <p>{{ isZh
            ? '没有浏览器标签页套壳，也没有 Canvas 网页字符逐个过 JS 桥。Rust nshm 原生组件直接在 Direct2D/DirectWrite 上按行缓存布局绘制文本、背景色与光标，60fps 帧预算合并刷新。'
            : 'No browser tab wrapper and no per-cell JS bridge. A Rust nshm native view draws cells, backgrounds and the cursor straight through Direct2D/DirectWrite with batched 60fps dirty-row snapshots.' }}</p>
        </div>
        <div class="nori-pillar">
          <h3>{{ isZh ? '懂中文 Windows 的终端' : 'Built for Chinese Windows' }}</h3>
          <p>{{ isZh
            ? 'ConPTY 按原生 UTF-8 契约处理，传统 cmd / GBK 场景自动或按 Profile 回退；CJK 宽字符（宽度 2）、emoji 与字体回退清晰，内置 DirectWrite 本机字体选择器与等宽筛选。'
            : 'ConPTY streams follow the native UTF-8 contract while legacy GBK/CP936 pipe scenarios get auto or per-profile fallback. CJK width-2 cells stay aligned, with a DirectWrite font picker and monospace filter.' }}</p>
        </div>
        <div class="nori-pillar">
          <h3>{{ isZh ? '断连容错与管道后备' : 'Resilient PTY & pipe fallback' }}</h3>
          <p>{{ isZh
            ? '标准路径走 Windows ConPTY；在虚拟化或精简内核导致 CreatePseudoConsole 异常时，自动后备到独立管道会话，Shell 退出后原地提示一键重启，绝不闪退白屏。'
            : 'Uses Windows ConPTY by default and falls back automatically to isolated pipe sessions on kernels where CreatePseudoConsole fails. Exited shells show an in-place restart card.' }}</p>
        </div>
        <div class="nori-pillar">
          <h3>{{ isZh ? '抗注入剪贴板与智能键位' : 'Safe clipboard & smart keys' }}</h3>
          <p>{{ isZh
            ? '多行粘贴默认弹出内联确认条，支持 bracketed paste 与注入序列过滤（防伪造 ESC[201~ 结束标记）。Ctrl+C 无选中时发中断、有选中时复制，符合终端直觉。'
            : 'Multi-line pastes ask for confirmation inline, with bracketed paste and escape-marker stripping. Ctrl+C copies when a selection exists and interrupts otherwise.' }}</p>
        </div>
        <div class="nori-pillar">
          <h3>{{ isZh ? '签名自更新，可验证可回滚' : 'Signed updates with rollback' }}</h3>
          <p>{{ isZh
            ? '分离式 Ed25519 签名 latest.json 与逐资产 SHA256/签名双重校验，支持配置 GitHub 镜像站前缀并在主源失败时自动回退镜像。便携版替换保留 data\\ 目录，失败自动恢复旧版本。'
            : 'Detached Ed25519-signed latest.json plus per-asset SHA256 checks, configurable GitHub mirror prefixes with automatic fallback. Portable updates preserve data\\ and roll back on failure.' }}</p>
        </div>
        <div class="nori-pillar">
          <h3>{{ isZh ? '零遥测，完全开源' : 'Zero telemetry, fully open source' }}</h3>
          <p>{{ isZh
            ? '不收集任何使用统计、崩溃上传或设备指纹。唯一的网络请求是你开启时的更新检查（且可在设置中彻底关闭）。MIT 许可，欢迎审阅与贡献。'
            : 'No usage analytics, crash uploads, or device fingerprints. The only network request is update checking (when enabled). MIT licensed.' }}</p>
        </div>
      </div>
    </section>

    <section class="nori-section" aria-labelledby="nori-keys-title">
      <h2 id="nori-keys-title">{{ isZh ? '精选快捷键速查' : 'Keyboard shortcuts at a glance' }}</h2>
      <p class="nori-sub">
        {{ isZh ? '全部快捷键可在设置中心或 config.json 的 keybindings 字段自定义。' : 'Every binding can be customized in Settings or config.json under keybindings.' }}
      </p>
      <div class="nori-kbd-grid">
        <div v-for="item in keys" :key="item.k" class="nori-kbd-item">
          <kbd>{{ item.k }}</kbd>
          <span>{{ item.d }}</span>
        </div>
      </div>
    </section>

    <section class="nori-section" style="text-align:center;padding-bottom:64px">
      <h2>{{ isZh ? '开始使用 Nori' : 'Get started with Nori' }}</h2>
      <p class="nori-sub">
        {{ isZh ? '三分钟跑起来，或用 PowerShell $PROFILE 接入 OSC 7 与提示符集成。' : 'Up and running in three minutes — wire up OSC 7 and prompt integration in your PowerShell $PROFILE.' }}
      </p>
      <div class="nori-cta-row">
        <a class="nori-cta nori-cta-primary" :href="withBase(isZh ? '/guide/getting-started.html' : '/en/guide/getting-started.html')">
          {{ isZh ? '阅读快速开始文档' : 'Read the Quick Start' }}
        </a>
        <a class="nori-cta nori-cta-secondary" :href="releaseUrl">
          GitHub Releases (v{{ version }})
        </a>
      </div>
    </section>
  </div>
  </div>
</template>

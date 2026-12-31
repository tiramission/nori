# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.7** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.7`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–029。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚），`ureq` 显式挂载 Windows SChannel TLS 连接器，`updateMirrorUrl` 配置与镜像改写/多源回退，DirectWrite 本机字体枚举 `installed_fonts_json()` 与 `font_install` 桥接导出。0.1.7 无 Rust 产品逻辑改动（仅版本号同步），方向键编码沿用 `keys.rs::encode_key` 对 `arrowup`/`arrowdown`/`arrowleft`/`arrowright` 的既有支持。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.5 引入自绘浮层菜单、窗口三键矢量绘制与关闭流程、终端内边距、关于页 GitHub 镜像源配置；0.1.6 完成 Lucide 图标系统、分屏原生拖拽手柄、本机字体选择器、元素型 Tooltip 与 Toast 点击穿透；0.1.7 修复浮层菜单悬停高亮（`PopupMenu` 的 `hoverStyle` 与内联背景统一由单一响应式高亮函数驱动，鼠标与键盘始终唯一高亮）与终端 DOM 拼写方向键（`ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`）投递，并以自绘两栏 Hero 重做官网首页标题区（移除重复的 VitePress 默认 `hero`/`features`，全宽容器不再产生横向溢出）。

## 本地验证（0.1.7）

- `nsh check --format json`：**`ok: true, errors: 0, warnings: 0`**，退出码 0。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test`（`ext/nori-native`）：**62 passed，0 failed，1 ignored**（退出码 0）。
- `nsh test App.test.tsx --reporter default`：**15 passed，0 failed**（3m 18s，本机走 pipe-fallback）。本轮新增两个回归用例：
  - 浮层菜单悬停高亮：标题栏 Shell 下拉与终端右键菜单中，鼠标悬停选项后该行立即高亮、旧行熄灭；键盘 ↓ 导航在指针仍停留时也只保留唯一键盘目标高亮；Esc 正常关闭；
  - 方向键投递：临时 raw stdin node 探针 profile 实测 `↑`/`↓`/`←`/`→`、`Shift+↑`、`Ctrl+↑`、`Home`、`PageUp` 均产生非空且互不相同的转义序列（`1b5b41`/`1b5b42`/`1b5b44`/`1b5b43`、`1b5b313b3241`、`1b5b313b3541`、`1b5b48`、`1b5b357e`）。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**6 tests passed，0 failed**（1m 58s），重新生成 12 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`）。人工检查 01/09/10/12：首屏显示 `Nori 0.1.7`、自检文案 `62 项 Rust 单元测试 · 15 项 Native 端到端测试`，关于页显示 `版本 0.1.7 · build 1` 与 `nori-native 0.1.7`，窄窗口显示 `Nori 0.1.7`，FontPicker 正常。官网 7 张截图与 `og-image.png` 已同步并 SHA-256 逐一比对字节一致：`01-hero-dark.png` / `og-image.png` `b3744adeb4d4166d9b23791580e5bc41e49706b21bba952db77ab32ebfe792be`，`02-splits-tabs.png` `142f17aa76f1eb2b83aa7d63fd14e3a6dbbde5d7010a95cd9dcf825da194c341`，`05-paste-confirm.png` `34784fb69ce2b1b05e5da8699570d767dd3badfdf7e4a110c256639241b51b2d`，`07-command-palette.png` `edee3404b8ea0aa7f8ca2bebc20215b3762d685c81e25105339cc68af23593c3`，`08-settings-light.png` `6ddf55c9c4eb2dde1ca8b1c7f0002b758184c5311d38a3677e3426a97f48cab6`，`10-narrow-700x500.png` `cc2f70c5a8a69014392b217c1a08b033c50b01c3ab4f5b994fa30a71cfe723ea`，`12-font-picker.png` `e17a68bd600d514cc61760706f4e8b73b1baef0752d2b584215e1f98affd778b`。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md` 均以中文为主，`*.en.md` 为英文次要版；新增 ADR-029 记录菜单高亮单一数据源、DOM 键名分发与官网 Hero 自绘/断点/全宽方案；`node scripts/make-release-notes.mjs --version=0.1.7 --tag=v0.1.7` 生成中文优先 Release Notes（7,149 字符 / UTF-8 9,983 字节，脚本日志括号内数字为 JS 字符串长度而非字节数），输出 `release-notes-0.1.7.md`。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、972 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页含「下载 Nori 0.1.7」，英文首页含「Download Nori 0.1.7」。
- 官网无头 Edge CDP 几何像素验收（`C:\dev\nori-local-verification-evidence\verify-website-layout-0.1.7.mjs`，全程 `--headless=new` 后台运行、测后清理 profile 与进程）：**`WEBSITE_LAYOUT_CHECKS=537 FAILED=0`**。覆盖中英文 × 9 个视口宽度（1440/1280/1240/1239/1200/1024/960/640/390），保留真实滚动条：整页无横向溢出（`docScrollW == clientWidth`）、自绘 Hero 全宽铺满、无重复默认 hero/features、唯一 h1、Hero 实机截图真实加载、三个行动按钮统一 46px 高且 ≥1240px 与标题左缘对齐同一水平线、≤1239px 单列居中且 640px 以上按钮不折行、≤640px 纵向等宽满列、四条事实同一行、下载卡 `>1024px` 三列主按钮/次级链接严格水平对齐、`≤1024px` 单列无 2+1 落单、7 个截图页签点击后真实图片加载成功。已人工检查 1440px 中英文浅/深色 Hero、1024px 单列、390px 移动端与下载卡截图。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.7 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.7-setup.exe` | 12,436,689 | `096683240bf042a9ffc8806fe3636e5d8e72c7678f7d53c5c503182c31a88f5e` |
  | `Nori-0.1.7-windows-x86_64.zip` | 14,606,073 | `ea27ccce4d46ae821ef85a4d633294db04233cbcd5b8b88e7d7fc4c1cfff37ff` |
  | `Nori-0.1.7-windows-x86_64.msix` | 33,772,160 | `8e8f6e17c3a9c5e2c3cffa0189d200dc45ba3cd41ba84beb3db8b2da8861d2d5` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.7`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.7`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.7.0`，存在 `Nori.exe` 与清单引用的图标资源（共 83 项图像资源）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。测试后复查 HKCU 卸载项、开始菜单 `Nori` 文件夹、桌面 `Nori.lnk` 与 `Nori` 进程均为 0 残留。
- `scripts/test-update-e2e.ps1 -Version010 0.1.6 -Version011 0.1.7`：**`TOTAL=5 FAILED=0`（5/5 场景通过，退出码 0）**（脚本内场景槽位名沿用历史命名 `portable-0.1.0-to-0.1.1` 等，实际参与测试的二进制版本为 `0.1.6` 与 `0.1.7`）：正向 `0.1.6 → 0.1.7` 更新并完整保留 `portable.flag` 与 `data/` 且旧进程退出；篡改 zip 被 SHA-256 拒绝（旧进程存活、exe 未变）；伪造 Ed25519 签名被拒绝并提示所有更新源失败（旧进程存活、exe 未变）；模拟复制失败自动回滚恢复 `0.1.6` 且数据保留；主源 404 回退镜像成功更新到 `0.1.7`。

## 推送与发布验收

0.1.7 的提交 SHA、annotated tag `v0.1.7` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 10 个线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.7.md` 与 `online-v0.1.7-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 `v0.1.0`–`v0.1.6` tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口不透明度固定 100%：NSH 0.12.0 Win32 宿主不支持整窗 Alpha 透明度配置，设置页如实说明而不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。
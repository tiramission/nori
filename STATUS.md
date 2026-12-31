# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.6** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.6`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–027。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚），`ureq` 显式挂载 Windows SChannel TLS 连接器，`updateMirrorUrl` 配置与镜像改写/多源回退。0.1.6 新增基于 **DirectWrite** 的本机已安装字体枚举 `installed_fonts_json()` 及 `font_install` 桥接导出（支持等宽启发式过滤、去重与稳定排序，无需新增外部依赖）。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.5 引入自绘浮层菜单、窗口三键矢量绘制与关闭流程、终端内边距、关于页 GitHub 镜像源配置；0.1.6 完成图标系统升级（`assets/icons/lucide/` 78 枚官方 Lucide SVG + `src/Icon.tsx`，全界面字符/首字图标清零）、分屏原生拖拽手柄修复（移除 0×0 塌缩自定义 `renderHandle`）、本机字体选择器 `src/FontPicker.tsx`、元素型 Tooltip（`src/ui.tsx` `tip()`）与 Toast 点击穿透（`pointerEvents: "none"`）。

## 本地验证（0.1.6）

- `nsh check --format json`：**`errors: 0, warnings: 0`**，退出码 0；`nsh build` 通过（79 项资源：78 枚 Lucide SVG + 应用图标）。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test`（`ext/nori-native`）：**62 passed，0 failed，1 ignored**（共 63 项；含图标/配置/调色板 WCAG AA 对比度守卫、VT/解码/分屏/更新 TLS 与镜像测试）；手动执行 `cargo test live_https_fetch_uses_system_tls_backend -- --ignored` **通过**（系统 SChannel TLS 成功拉取 Pages `latest.json`）。
- `nsh test App.test.tsx --headless --reporter default`：**13 passed，0 failed**（2m 58s，本机走 pipe-fallback）。本轮新增/强化覆盖：
  - 分屏拖拽：横向与纵向分屏原生手柄 `label:拖动调整分屏 …` 各唯一匹配、矩形非零，`app.drag` 实际拖拽后分屏比例与网格列/行数按方向增大，所有会话 `sessionId` 与 `running` 保持不变（不重启 Shell）；
  - 图标与菜单：命令面板/右键菜单/下拉菜单/窗口三键/工具栏按钮内部无字符图标 `<Text>` 节点（Lucide `<Image>` 渲染），菜单项不以内容首字充当提示图标；
  - 本机字体选择器：DirectWrite 枚举（本机等宽 13 个 / 全部 79 个）、等宽与全部筛选、搜索（搜索时跨全部字体匹配）、键盘上下选择与回车应用、清空搜索、字体样张预览、手填高级模式折叠切换与配置持久化；
  - 元素型 Tooltip 无 NSH 类型警告；底部 Toast 不拦截其覆盖位置的指针点击；既有窗口关闭流、右键菜单、镜像配置校验与持久化、会话恢复、粘贴保护、命令面板、10 万行吞吐与窄窗口/关于布局保持通过。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**6 tests passed，0 failed**（1m 43s），重新生成 12 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png` + 新增 `12-font-picker.png`）。人工逐张检查 01/02/05/07/08/09/10/12：Lucide SVG 在深色/浅色主题下 `tintColor` 着色与边缘清晰、无黑块或空图，窗口三键 `minus`/`square`（最大化 `copy` 双方框）/`x`、分屏分隔条干净、FontPicker 选中 Consolas 蓝色高亮与勾选图标、各行按真实字体渲染 `Aa 12 中文` 样张、关于页 `版本 0.1.6 · build 1`、首屏自检文案 `62 项 Rust 单元测试 · 13 项 Native 端到端测试`。官网 7 张截图（新增 `12-font-picker.png` 截图页签）与 `og-image.png` 已同步并通过 SHA-256 与本地截图逐一比对（`01-hero-dark.png` / `og-image.png` SHA-256 `e66fad1a1a779d2179732383a97e339426f50a6a8c83a132d350fc7afd25afed`）。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md` 均以中文为主，`*.en.md` 为英文次要版；新增 ADR-027 记录 Lucide 图标库、原生分屏手柄、DirectWrite 字体枚举与字体选择器、Tooltip/Toast 与官网栅格对齐决策；`node scripts/make-release-notes.mjs --version=0.1.6 --tag=v0.1.6` 生成中文优先 Release Notes（10,050 字符 / UTF-8 14,258 字节，脚本日志括号内的数字为 JS 字符串长度而非字节数），输出 `release-notes-0.1.6.md`。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、970 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页 `<html lang="zh-CN">`、标题「Nori — Windows 原生终端」、含「下载 Nori 0.1.6」，英文首页 `lang="en-US"`、标题「Nori — Native Windows Terminal」、含「Download Nori 0.1.6」。
- 官网无头 Edge CDP 几何像素验收（`C:\dev\nori-local-verification-evidence\verify-website-layout-0.1.6.mjs`，全程 `--headless=new` 后台运行、测后清理 profile 与进程）：**`WEBSITE_LAYOUT_CHECKS=291 FAILED=0`**。覆盖中英文 × 10 个视口宽度（1440/1200/1025/1024/960/920/901/900/640/390）：Hero 按钮等高（46px）且与标题左缘对齐；下载卡 `>1024px` 三列同高、`≤1024px` 单列无 2+1 落单，三个主按钮与次级链接行严格水平对齐，链接行不溢出卡片，整页无横向滚动；7 个截图页签点击后真实图片加载完成且选中态正确；`og-image.png` 可达。已人工检查 1440px 中英文下载卡/Hero 截图与 390px 移动端截图。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.6 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.6-setup.exe` | 12,440,917 | `e7e0df1f3ea50123dfda02fa2d425b5c5454665d92dbc20c0993224927899196` |
  | `Nori-0.1.6-windows-x86_64.zip` | 14,606,865 | `91f68a54d0e38f296c0c3146604f6e31c1b16b966d969c3dc39962f99021119b` |
  | `Nori-0.1.6-windows-x86_64.msix` | 33,772,019 | `8bbed86ed5ec91ca4f1d0182bbbc2526653d2c30448c88f7dd0d1d3a5cb115ab` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.6`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.6`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.6.0`，存在 `Nori.exe` 与清单引用的图标资源（`Assets/` 下 3 个 PNG Logo 齐全，包内另含 78 枚图标 SVG 等资源）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。测试后复查 HKCU 卸载项、开始菜单 `Nori` 文件夹、桌面 `Nori.lnk` 与 `Nori` 进程均为 0 残留。
- `scripts/test-update-e2e.ps1 -Version010 0.1.5 -Version011 0.1.6`：**`TOTAL=5 FAILED=0`（5/5 场景通过，退出码 0）**（脚本内场景槽位名沿用历史命名 `portable-0.1.0-to-0.1.1` 等，实际参与测试的二进制版本为 `0.1.5` 与 `0.1.6`）：正向 `0.1.5 → 0.1.6` 更新并完整保留 `portable.flag` 与 `data/` 且旧进程退出；篡改 zip 被 SHA-256 拒绝（旧进程存活、exe 未变）；伪造 Ed25519 签名被拒绝并提示主源与镜像均失败（旧进程存活、exe 未变）；模拟复制失败自动回滚恢复 `0.1.5` 且数据保留；主源 404 回退镜像成功更新到 `0.1.6`。

## 推送与发布验收

0.1.6 的提交 SHA、annotated tag `v0.1.6` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 10 个线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.6.md` 与 `online-v0.1.6-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 `v0.1.0`–`v0.1.5` tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口不透明度固定 100%：NSH 0.12.0 Win32 宿主不支持整窗 Alpha 透明度配置，设置页如实说明而不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.5** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.5`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–026。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚）。所有面向用户的 Rust 错误与损坏配置警告均为中文。0.1.5 为 `ureq` 显式挂载系统原生 TLS 连接器（Windows SChannel），新增 `updateMirrorUrl` 配置与镜像改写/多源回退（`parse_update_mirror`、`validate_update_mirror_setting`、`build_manifest_urls`、`build_asset_urls`），并新增镜像单测与真实 HTTPS 回归测试。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.5 新增统一自绘浮层菜单 `src/menu.ts` + `src/PopupMenu.tsx`（Shell 下拉、标签右键、终端右键），标题栏窗口三键改为矢量自绘并修复关闭流程（空闲直接关窗、有前台子进程时窗口级确认），终端内容增加内边距并同步网格/鼠标/IME 坐标，关于页新增 GitHub 镜像源配置、保存/清空/恢复官方源。

## 本地验证（0.1.5）

- `nsh check`：**0 error，0 warning**（`✓ Checked nori-native`、`✓ No type errors in .`）。
- `cargo fmt --all -- --check`：通过。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning。
- `cargo test`（`ext/nori-native`）：**59 passed，0 failed，1 ignored**（含镜像改写/校验单测 `update_mirror_settings_rewrite_manifest_and_assets_safely`、调色板 WCAG AA 对比度守卫与既有 VT/解码/分屏/更新测试）；手动执行 `cargo test live_https_fetch_uses_system_tls_backend -- --ignored` **通过**（系统 TLS 成功拉取 Pages `latest.json`）。
- `nsh test App.test.tsx --headless --reporter default`：**12 passed，0 failed**（2m17s，本机走 pipe-fallback）。新增覆盖窗口关闭流（空闲直接通过测试钩子、有前台子进程进入确认框、Esc 取消不误关、Enter 确认终止会话后关窗并计数一次）、自绘终端右键菜单（显示/按 Esc 关闭/禁止项不误触/菜单项打开设置）、标题栏 Shell 下拉与配置菜单、标签页右键菜单、关于页镜像配置拒绝非法 `ftp://` 并显示错误提示、合法前缀保存持久化到配置与磁盘、清空/恢复官方源；既有会话恢复、关闭确认键盘隔离、粘贴保护、设置校验/持久化、命令面板、10 万行吞吐与窄窗口/关于布局保持通过。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**5 tests passed，0 failed**（58.8s），重新生成 11 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`），人工检查 01/02/04/08/09/10：版本 `v0.1.5`、统一 `+ 新建 ▾` 按钮组与矢量窗口三键、终端四周留白且分屏网格/状态栏正确、关于页 GitHub 镜像源卡片与输入框、首屏自检计数 `59 项 Rust 单元测试 · 12 项 Native 端到端测试`。官网 6 张截图与 `og-image.png` 已同步并通过 SHA-256 与本地截图逐一比对（`01-hero-dark.png` / `og-image.png` SHA-256 `3af42460a23fccbd224eefc636f9eaff8f35da38a11fe6caf69a03f817dc50ff`）。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 均以中文为主，`*.en.md` 为英文次要版；新增 ADR-026 记录自绘菜单/窗口按钮/关闭流程/终端留白/更新 TLS 与镜像设计；`node scripts/make-release-notes.mjs --version=0.1.5 --tag=v0.1.5` 生成中文优先 Release Notes（含下载表、SmartScreen 与 MSIX 证书说明、自更新与镜像说明、`English summary` 折叠摘要），输出 `release-notes-0.1.5.md`（8686 字节）。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、966 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页 `<html lang="zh-CN">`、标题「Nori — Windows 原生终端」、含「下载 Nori 0.1.5」，英文首页 `lang="en-US"`、标题「Nori — Native Windows Terminal」、含「Download Nori 0.1.5」。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.5 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.5-setup.exe` | 12,243,553 | `771132a8f48bd464800134c68c8765490c7b6f01ed0a1aeda22c596234674261` |
  | `Nori-0.1.5-windows-x86_64.zip` | 14,278,273 | `1755a629079486207cc5dc196ef5c887ffd1cd11acc19e2c028107fa66466359` |
  | `Nori-0.1.5-windows-x86_64.msix` | 32,899,367 | `51271e469dfb231a7b88f16dc368e8b652709758fe19c3d6b8aedd5b6d90c7a9` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.5`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.5`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.5.0`，存在 `Nori.exe` 与清单引用的图标资源（包内实际 3 个 PNG 图标）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。
- `scripts/test-update-e2e.ps1 -Version010 0.1.4 -Version011 0.1.5`：**5/5 场景通过**（0.1.4 → 0.1.5 正向上新并完整保留 `portable.flag` 与 `data/`；篡改 zip 被 SHA-256 拒绝；伪造 Ed25519 签名被拒绝并提示所有更新源失败；模拟复制失败自动回滚恢复旧版与数据；主源 404 回退镜像成功更新到 0.1.5）。

## 推送与发布验收

- **提交与标签**：功能提交 `9a662c546c5f8e5c0925050ce0c30f8d101181b3`（`release: Nori 0.1.5 自绘菜单与窗口按钮、终端留白、更新 HTTPS 与镜像配置、关闭流程修复`）与文档计数修正 `712e137fa9b526ed0fb0f346bd1141a1249dced4` 已推送 `origin main`；annotated tag `v0.1.5`（tag 对象 `abc4be11c56898b21190b9c7e020dc2ca8dfb48d`）指向 `712e137`，已推送；`v0.1.0`–`v0.1.4` 的 tag 与 Release 均未改动。
- **CI / Pages**：main CI（run `52915279979`，head `712e137`）**success**，云端 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 通过真实 ConPTY 测试与 12 个 `App.test.tsx`；main 触发的 Pages（run `52915209342`）**success**。
- **正式 Release**：Release workflow（run `52917358396`，head `712e137`）**success**；[v0.1.5](https://github.com/tiramission/nori/releases/tag/v0.1.5) 为正式版（非草稿、非预发布），**10 个资产齐全**：`Nori-0.1.5-setup.exe`（12,288,669 B，`29456aa1…57c2`）、`Nori-0.1.5-windows-x86_64.zip`（14,320,053 B，`ce9a0773…b852`）、`Nori-0.1.5-windows-x86_64.msix`（32,994,753 B，`7e723684…876d`）、三个固定别名 `Nori-setup.exe` / `Nori-portable.zip` / `Nori.msix`、`Nori.cer`（969 B，`7f2c25a1…08f1`）、`latest.json`（5,222 B，`6da0a11d…288d`）、`latest.json.sig`（88 B，`b768900a…02ab`）、`SHA256SUMS.txt`（765 B，`9712d27c…d2d3`，9 条逐项一致）。Release 正文与 `make-release-notes.mjs` 生成的中文优先模板逐字一致（8,685 字符）。
- **Pages 与线上验收**：Release 触发的 Pages（run `52919580948`，head `712e137`）**success**；线上验收 **85/85 PASS**（`online-v0.1.5-all-verifications.json`、`online-verify-0.1.5.log`）：主源与 Pages 镜像 `latest.json(.sig)` 逐字节一致，Ed25519 清单签名与逐资产签名有效且拒绝篡改，下载资产 SHA-256/大小与 GitHub Release API digest 一致，MSIX 身份 `io.github.tiramission.nori` / `CN=Nori` / `0.1.5.0` 与 `Nori.cer` 指纹匹配；官网 24 页、中英文各 10 篇指南、6 张截图（与本地 Direct2D 截图逐字节一致）与 `og-image.png` 均可达。详细证据见仓库外 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.5.md`。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口不透明度固定 100%：NSH 0.12.0 Win32 宿主不支持整窗 Alpha 透明度配置，设置页如实说明而不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

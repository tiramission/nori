# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.4** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.4`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–025。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚）。所有面向用户的 Rust 错误与损坏配置警告均为中文。0.1.4 按 WCAG AA 重新校准 8 套主题 UI 配色并新增逐主题对比度单测与粘贴预览格式化，修复关于页重复显示 Win32 错误码。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.4 新增统一设计系统原语 `src/ui.tsx`（按钮/图标按钮/标题栏动作/徽标/键帽/开关/对比度工具），重构标题栏与工具栏中文动作名、状态栏、命令面板、搜索栏、粘贴确认条、关闭确认框、设置页主题网格与编码分段控件、关于页诊断信息块，并保持既有安全与可靠性语义。

## 本地验证（0.1.4）

- `nsh check`：**0 error，0 warning**（`✓ Checked nori-native`、`✓ No type errors in .`）。
- `cargo fmt --all -- --check`：通过。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning。
- `cargo test`（`ext/nori-native`）：**58 passed，0 failed**（含调色板 WCAG AA 对比度单测 `every_palette_ui_meets_wcag_aa_text_contrast`、粘贴预览断言与既有 VT/解码/分屏/更新测试）。
- `nsh test App.test.tsx --headless --reporter default`：**10 passed，0 failed**（2m15s，本机走 pipe-fallback）。新增覆盖命令面板关闭清空查询并重开为空、设置页 Shell 配置编码分段控件切换 `gbk` → `utf8`；既有会话恢复、关闭确认键盘隔离、粘贴保护、设置校验/持久化、关于布局与 10 万行吞吐用例保持通过。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**5 tests passed，0 failed**（1m21s），重新生成 11 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `11-exited-restart.png`），人工检查 01/07/08/09/10：版本 `v0.1.4`、主题卡 5+4 均衡布局、窄窗口状态栏 `~`、关于页诊断无重复错误码、首屏自检计数 `58 项 Rust 单元测试 · 10 项 Native 端到端测试`。官网 6 张截图与 `og-image.png` 已同步并通过 SHA-256 与本地截图逐一比对。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 均以中文为主，`*.en.md` 为英文次要版；根目录与 `docs/` 下 59 个本地 Markdown 相对链接全部存在；`node scripts/make-release-notes.mjs --version=0.1.4 --tag=v0.1.4` 生成中文优先 Release Notes（含下载表、SmartScreen 与 MSIX 证书说明、自更新与校验说明、`English summary` 折叠摘要），输出 `release-notes-0.1.4.md`。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、962 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页 `<html lang="zh-CN">`、标题「Nori — Windows 原生终端」、含「下载 Nori 0.1.4」，英文首页 `lang="en-US"`、标题「Nori — Native Windows Terminal」、含「Download Nori 0.1.4」，`og:locale` 为 `zh_CN` / `en_US` 且互相声明 alternate。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.4 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.4-setup.exe` | 12,237,171 | `fe9d4aa466806504c14eb15daf7cc254db169ebec9fff71d2d2bb6cd18c11a8e` |
  | `Nori-0.1.4-windows-x86_64.zip` | 14,256,372 | `abb9e6389dec983e4dc12e6ac83a4f997b21e14d599d4ccaa08bf3111e6b2e9a` |
  | `Nori-0.1.4-windows-x86_64.msix` | 32,829,174 | `95373aa170be82cd8ca092a1b9153b09da12b7e23ec6e4957f88ae1a35460150` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.4`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.4`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.4.0`、存在 `Nori.exe` 与 5 个图像资产；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。
- `scripts/test-update-e2e.ps1 -Version010 0.1.3 -Version011 0.1.4`：**5/5 场景通过**（0.1.3 → 0.1.4 正向上新并完整保留 `portable.flag` 与 `data/`；篡改 zip 被 SHA-256 拒绝；伪造 Ed25519 签名被拒绝；模拟复制失败自动回滚恢复旧版与数据；主源失败回退镜像成功）。

## 推送与发布验收

_待 main 分支推送、CI、正式 Release、Pages 与线上验收完成后更新。_

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口不透明度固定 100%：NSH 0.12.0 Win32 宿主不支持整窗 Alpha 透明度配置，设置页如实说明而不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

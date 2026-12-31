# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.10** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.10`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–033。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚），`ureq` 显式挂载 Windows SChannel TLS 连接器，`updateMirrorUrl` 配置与镜像改写/多源回退，DirectWrite 本机字体枚举 `installed_fonts_json()` 与 `font_install` 桥接导出。0.1.10 修复 MSIX 自更新 `file:///` URI 编码：`path_to_file_uri()` 在编码前剥离 `fs::canonicalize()` 返回的 `\\?\` verbatim 前缀（`\\?\C:\...` → `file:///C:/...`，`\\?\UNC\...` → `file://server/share/...`），新增真实 `canonicalize()` 回归；`TerminalSurfaceProps` 新增 `transparent_background` 属性，材质激活时跳过整幅默认背景实色填充，让系统材质透出到终端正文；配置 `windowBackdrop`（`solid` / `mica` / `mica-alt`）与 `backdropSupported` 保持不变。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.10 将窗口背景材质全局化：材质覆盖标题栏、标签栏、状态栏、窗格标题、终端正文（`PaneView` 的 `term-input` 宿主与原生画布透明）及设置/关于页背景，设置卡片、菜单、命令面板与弹窗保持实色；`store.ts` 将 `materialActive` / `windowBackdropAttr` 改为受控 signal，由 `syncWindowBackdrop()` 两阶段切换（进入材质先挂 backdrop 再透明化表面；切回实色先重绘不透明表面再移除 backdrop，间隔 60ms；快速切换会取消旧定时器并按最新目标重排），消除切回实色时的背景闪烁。新增 ADR-032（MSIX URI 修复）与 ADR-033（材质全局化与防闪烁切换）。

## 本地验证（0.1.10）

- `nsh check`：**通过，0 error、0 warning**（退出码 0）。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test`（`ext/nori-native`）：**67 passed，0 failed，1 ignored**（退出码 0）。`updater::tests::msix_file_uri_encodes_local_paths` 扩充 `\\?\` / `\\?\UNC\` / 小写盘符与空格、`#` 用例，新增 `canonicalized_windows_path_produces_valid_file_uri` 真实调用 `fs::canonicalize()` 断言生成合法 `file:///` URI。
- `nsh test App.test.tsx --headless --reporter default`：**17 passed，0 failed**（3m 10s，本机走 pipe-fallback）。`window backdrop setting persists, updates the settings UI and resets to solid` 新增两阶段切换断言（通过 `materialState` 测试桥动作）：进入 Mica 时返回快照为 `active=false / backdrop="window"`，150ms 后变为 `active=true / backdrop="window"`；Mica Alt 为 `active=true / backdrop="sidebar"`；切回实色时快照为 `active=false / backdrop="sidebar"`，150ms 后为 `active=false / backdrop="none"`；并用设置页卡片再次完成 Mica → 实色 的 UI 往返。
- `nsh test NativeShot.test.tsx --target windows --headless`：**6 tests passed，0 failed**（1m 48s），重新生成 12 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`）。人工检查 01/08：首屏显示 `Nori 0.1.10`、自检文案 `67 项 Rust 单元测试 · 17 项 Native 端到端测试`，状态栏显示 `v0.1.10`；浅色设置页显示更新后的窗口背景材质说明（材质覆盖至终端正文，卡片、菜单与弹窗保持实色）。
- 官网 7 张截图与 `og-image.png` 已同步并 SHA-256 逐一比对字节一致：`01-hero-dark.png` / `og-image.png` `dff67d6d1122a1eda6f1cd6fed48390cb081307e5a9635e48cc63c597f74f2f3`，`02-splits-tabs.png` `9281ad75cc05675f5b9475f8607c1fdeb6ce24931359ad113574de72c9ebbf8b`，`05-paste-confirm.png` `e3c662826b24b4535ecd144a2aa6f9f66acc5e9843270d9da062298d9531e670`，`07-command-palette.png` `38b8666e53c2daff3ca8a9d4b4ed1ec07aa005e15447b6b88e616550ec5b21c1`，`08-settings-light.png` `c8d624d7e46d9032412941bc347e8d2c0f1dd9e8b447141e82dc37532a342cd7`，`10-narrow-700x500.png` `2baa2063b7b341d3d3a8c4a9c3dd27582b7f1f17a0cf9d0ca56260ac0375e42b`，`12-font-picker.png` `0dec4e676e9a96eddcf48677b1a99f8c5c3af106250ffb57718afbe71f15684e`。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md` 均以中文为主，`*.en.md` 为英文次要版；0.1.10 新增 ADR-032（MSIX `file:///` URI verbatim 路径修复）与 ADR-033（窗口材质全局化到终端正文与切换防闪烁），同步 README、ARCHITECTURE、CHANGELOG 及官网中英文指南（安装、特性、FAQ、配置参考、开发、路线图）；`node scripts/make-release-notes.mjs --version=0.1.10 --tag=v0.1.10` 生成中文优先 Release Notes，输出 `dist/release-notes.md`，已拷贝证据目录 `release-notes-0.1.10.md`（8,802 字节）。
- 官网构建与离线链接检查：`npm run build` 通过（9.13s）；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、978 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页含“下载 Nori 0.1.10”，英文首页含“Download Nori 0.1.10”。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.10 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.10-setup.exe` | 12,455,025 | `3401205858e539321f679f49459574f421ab88d06ad473a6e7bd63b8a405336f` |
  | `Nori-0.1.10-windows-x86_64.zip` | 14,621,015 | `e98ee0c91cae5d8a117dafebe4a25fb34011b62e689994cc105af8e3ad94cb93` |
  | `Nori-0.1.10-windows-x86_64.msix` | 33,815,108 | `9a3c7c14a7beeb1b4c09b1e3bb32e06ebc43c2788ef9d3f483058ab0fa2a3393` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.10`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.10`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.10.0`，存在 `Nori.exe` 与清单引用的图标资源（共 83 项图像资源）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。测试后复查 HKCU 卸载项、开始菜单 `Nori` 文件夹、桌面 `Nori.lnk` 与 `Nori` 进程均为 0 残留。
- `scripts/test-update-e2e.ps1 -WorkDir C:\dev\nori-update-e2e -Version010 0.1.9 -Version011 0.1.10`：**`TOTAL=5 FAILED=0`（5/5 场景通过，退出码 0）**（脚本内场景槽位名沿用历史命名 `portable-0.1.0-to-0.1.1` 等，实际参与测试的二进制版本为 `0.1.9` 与 `0.1.10`）：正向 `0.1.9 → 0.1.10` 更新并完整保留 `portable.flag` 与 `data/` 且旧进程退出；篡改 zip 被 SHA-256 拒绝（旧进程存活、exe 未变）；伪造 Ed25519 签名被拒绝并提示所有更新源失败（旧进程存活、exe 未变）；模拟复制失败自动回滚恢复 `0.1.9` 且数据保留；主源 404 回退镜像成功更新到 `0.1.10`。结果 JSON 已拷入证据目录 `v0110-update-e2e-results.json`。
- MSIX 自更新与配置路径边界：遵循本机约束不导入证书、不执行 `Add-AppxPackage`，因此 MSIX 渠道的真实“安装 → 应用内自更新 → 自动重启”未能本机实机执行；由 Windows 官方非商店 MSIX 自更新部署 API 契约、Rust 单测（`file:///` URI 编码与真实 `canonicalize()` 回归）、三包结构及清单签名校验覆盖。`0.1.9` 的 URI 缺陷位于其自身更新器内，MSIX 0.1.9 用户需手动安装一次 0.1.10，之后应用内自更新恢复。窗口背景材质真实视觉透出效果取决于 Windows 11 22621+ 与用户桌面壁纸，本机截图与端到端测试运行在实色默认配置下；材质全局透明渲染、两阶段切换顺序、设置项交互与 `backdrop` 属性映射由 17 项 `App.test.tsx` 用例（含 `materialState` 断言）及 Rust 归一化/系统阈值单测覆盖。

## 推送与发布验收

0.1.10 的提交 SHA、annotated tag `v0.1.10` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 10 个线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.10.md` 与 `online-v0.1.10-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 `v0.1.0`–`v0.1.9` tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- MSIX 0.1.9 自更新缺陷：0.1.9 在自更新时把 `fs::canonicalize()` 返回的 `\\?\` 扩展长度路径编码成非法的 `file://%3F/...`，导致下载与校验通过后仍报 `HRESULT 0x80070057`。缺陷位于 0.1.9 更新器自身，MSIX 0.1.9 用户必须手动安装一次 0.1.10（setup 或 MSIX）后才能恢复应用内自更新；Inno 安装版与便携版不受影响。
- 窗口背景材质：NSH 0.12.0 的 Win32 宿主不提供整窗数值 Alpha（0–100% 不透明度）接口，`WS_EX_LAYERED` 仅内部用于 click-through overlay 且 alpha 固定 255；Nori 不采用未公开的 `WS_EX_LAYERED` hack。可用的系统级能力是创建期 `transparent` 与可运行时切换的 `backdrop`（Win11 build 22621+ 映射 DWM Mica / Mica Alt / Acrylic）；0.1.10 在设置页提供“窗口背景材质”三选（实色 / Mica / Mica Alt），旧系统自动回退实色。材质全局生效于包括终端正文在内的整个窗口，设置卡片、菜单、命令面板与弹窗保持实色；切换采用两阶段过渡避免闪烁。配置里的 `windowOpacity` 仅为兼容旧 `config.json` 保留，不再控制窗口透明度，也不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

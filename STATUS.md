# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.9** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.9`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–031。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚），`ureq` 显式挂载 Windows SChannel TLS 连接器，`updateMirrorUrl` 配置与镜像改写/多源回退，DirectWrite 本机字体枚举 `installed_fonts_json()` 与 `font_install` 桥接导出。0.1.9 在配置中新增 `windowBackdrop`（`solid` / `mica` / `mica-alt`，默认 `solid`，非法值回退 `solid`，旧 `windowOpacity` 字段仅兼容保留），`sys.rs` 增加 `windows_build_number()` 与 `window_backdrop_supported()`（Windows 11 build 22621 阈值），`load_config_state_json` 返回 `backdropSupported`。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.9 落实“窗口背景材质”设置项：设置页外观标签提供实色 / Mica / Mica Alt 三张可选卡片（不支持的系统自动禁用非实色选项并提示回退），`Window` 通过 NSH `backdrop` 属性应用 `window` / `sidebar` 系统材质，材质模式下标题栏、状态栏、标签与窗格标题采用半透明表面，终端正文、卡片与弹窗保持实色对比；根容器、设置页、关于页与工作区在材质模式下透明；系统页删除原无效“窗口不透明度”静态项。同步修正 ADR-013 并新增 ADR-031，纠正“NSH 0.12.0 无窗口透明度能力”的旧表述。

## 本地验证（0.1.9）

- `nsh check`：**通过，0 error、0 warning**（退出码 0）。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test`（`ext/nori-native`）：**66 passed，0 failed，1 ignored**（退出码 0）。0.1.9 新增 `config::tests::window_backdrop_defaults_sanitizes_and_keeps_legacy_opacity_field` 与 `sys::tests::windows_backdrop_support_follows_22621_build_threshold`。
- `nsh test App.test.tsx --reporter default`：**17 passed，0 failed**（3m 38s，本机走 pipe-fallback）。本轮新增回归用例 `window backdrop setting persists, updates the settings UI and resets to solid`：默认 `solid`、`backdropSupported` 为布尔值、写入 `mica` 持久化、设置页展示三张材质卡、切到系统标签后不展示该选项、点击 Mica Alt 写盘并在重载后保持、点击实色复位。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**6 tests passed，0 failed**，重新生成 12 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`）。人工检查 01/08：首屏显示 `Nori 0.1.9`、自检文案 `66 项 Rust 单元测试 · 17 项 Native 端到端测试`，状态栏显示 `v0.1.9`；浅色设置页显示新的“窗口背景材质”卡片（实色 / Mica / Mica Alt 三卡、选中勾标与说明行）。官网 7 张截图与 `og-image.png` 已同步并 SHA-256 逐一比对字节一致：`01-hero-dark.png` / `og-image.png` `c37181f05c91f6a291b1a82708f716d73cf4f559eb07e2a31636dd2207f70dc3`，`02-splits-tabs.png` `2e5ff43844d2b03a6778d5b273a8799c315d1fd3ce49569d01951eb2df210277`，`05-paste-confirm.png` `e186e782147cf86195928e4b0830d8cbcb09d2281025715f763e361c00e7df45`，`07-command-palette.png` `f05efa7581c9bcd3b50a6dbab37e49df5b6d4805f278f1785778df21e5663d41`，`08-settings-light.png` `4bf2bcd88d5e93c6cb45ace3ae34acde38c65b1276f833902e5d6db9f37dd6bb`，`10-narrow-700x500.png` `3aca2e21f4ff3f416121d55ad69760d68e2987df0b583567300f696ffd25bb7c`，`12-font-picker.png` `e611cc7b56cf75505056c9b683581c06064e049959280f8cfe710213fa843df7`。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md` 均以中文为主，`*.en.md` 为英文次要版；0.1.9 更新 ADR-013（修正版）与新增 ADR-031（窗口背景材质与 NSH backdrop 接入），同步 README、ARCHITECTURE、CHANGELOG 及官网中英文指南；`node scripts/make-release-notes.mjs --version=0.1.9 --tag=v0.1.9` 生成中文优先 Release Notes，输出 `dist/release-notes.md`。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、976 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页含“下载 Nori 0.1.9”，英文首页含“Download Nori 0.1.9”。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.9 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.9-setup.exe` | 12,446,641 | `8a640a7f2da0c001597618aabf0efe00072b77e12f0ba903c06201b29214bda2` |
  | `Nori-0.1.9-windows-x86_64.zip` | 14,619,396 | `680b217307b92e79fa3a256092d355e459cbd43d38d5c84b9a0fce6ee350ab98` |
  | `Nori-0.1.9-windows-x86_64.msix` | 33,812,826 | `01090f3829dd731729589fd7302a6b6500edf3a0647fe9b974bf653449aad426` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.9`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.9`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.9.0`，存在 `Nori.exe` 与清单引用的图标资源（共 83 项图像资源）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。测试后复查 HKCU 卸载项、开始菜单 `Nori` 文件夹、桌面 `Nori.lnk` 与 `Nori` 进程均为 0 残留。
- `scripts/test-update-e2e.ps1 -Version010 0.1.8 -Version011 0.1.9`：**`TOTAL=5 FAILED=0`（5/5 场景通过，退出码 0）**（脚本内场景槽位名沿用历史命名 `portable-0.1.0-to-0.1.1` 等，实际参与测试的二进制版本为 `0.1.8` 与 `0.1.9`）：正向 `0.1.8 → 0.1.9` 更新并完整保留 `portable.flag` 与 `data/` 且旧进程退出；篡改 zip 被 SHA-256 拒绝（旧进程存活、exe 未变）；伪造 Ed25519 签名被拒绝并提示所有更新源失败（旧进程存活、exe 未变）；模拟复制失败自动回滚恢复 `0.1.8` 且数据保留；主源 404 回退镜像成功更新到 `0.1.9`。
- MSIX 自更新与配置路径边界：遵循本机约束不导入证书、不执行 `Add-AppxPackage`，因此 MSIX 渠道的真实“安装 → 应用内自更新 → 自动重启”与 MSIX 进程内记事本打开 `config.json` 未能在本机端到端执行；由 Windows 官方非商店 MSIX 自更新部署 API 契约、Rust 单测（物理路径映射/便携优先/`file:///` URI 编码）与三包结构及清单签名校验覆盖。窗口背景材质真实视觉透出效果取决于 Windows 11 22621+ 与用户桌面壁纸，本机截图与端到端测试运行在实色默认配置下，材质配置持久化、设置项交互与 `backdrop` 属性映射由 17 项 `App.test.tsx` 用例及 Rust 归一化/系统阈值单测覆盖。

## 推送与发布验收

0.1.9 的提交 SHA、annotated tag `v0.1.9` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 10 个线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.9.md` 与 `online-v0.1.9-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 `v0.1.0`–`v0.1.8` tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口背景材质：NSH 0.12.0 的 Win32 宿主不提供整窗数值 Alpha（0–100% 不透明度）接口，`WS_EX_LAYERED` 仅内部用于 click-through overlay 且 alpha 固定 255；Nori 不采用未公开的 `WS_EX_LAYERED` hack。可用的系统级能力是创建期 `transparent` 与可运行时切换的 `backdrop`（Win11 build 22621+ 映射 DWM Mica / Mica Alt / Acrylic）；0.1.9 在设置页提供“窗口背景材质”三选（实色 / Mica / Mica Alt），旧系统自动回退实色，终端正文始终保持实色高对比。配置里的 `windowOpacity` 仅为兼容旧 `config.json` 保留，不再控制窗口透明度，也不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

# Nori 项目状态

最近更新：2026-12-31

本文件记录 **Nori 0.1.8** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑

- [x] **阶段 0 — 基础、品牌、架构与原生探针**：独立品牌 Nori（极光提示符图标 `assets/icon.svg`），`nsh.json` 应用 ID `io.github.tiramission.nori`（`0.1.8`，build `1`），Native-only Win32 + Direct2D 配置，最小化 capabilities，`docs/ARCHITECTURE.md` 与 `docs/DECISIONS.md` 中 ADR-001–030。
- [x] **阶段 1 — Rust 终端核心（`ext/nori-native`）**：ConPTY + 管道回退传输、VT/ANSI 解析器、屏幕网格与 5 万行回滚、CJK 宽字符与组合字符、UTF-8/GBK/auto 流式解码、键鼠编码、分屏树状态机、配置持久化与 `portable.flag`、结构化日志、Ed25519 清单 + 逐资产 SHA-256 签名的自更新（便携版/Inno/MSIX 分渠道与便携回滚），`ureq` 显式挂载 Windows SChannel TLS 连接器，`updateMirrorUrl` 配置与镜像改写/多源回退，DirectWrite 本机字体枚举 `installed_fonts_json()` 与 `font_install` 桥接导出。0.1.8 修复 MSIX 自更新（进程内 `PackageManager::AddPackageByUriAsync` + `ForceTargetAppShutdown`/`ForceAppShutdown`，部署前 `RegisterApplicationRestart`，失败写回 `error` 状态，`path_to_file_uri` 百分号编码含单测）与 MSIX 配置物理路径（`GetCurrentPackageFamilyName` → `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`，`resolve_with_msix` 含单测）。
- [x] **阶段 2 — TSX 工作台外壳**：标题栏、标签栏、分屏渲染与分隔条拖拽、终端面板、命令面板、搜索栏、多行粘贴确认条、关闭确认框、设置中心、关于与更新页、欢迎卡、会话恢复与错误兜底。0.1.5 引入自绘浮层菜单、窗口三键矢量绘制与关闭流程、终端内边距、关于页 GitHub 镜像源配置；0.1.6 完成 Lucide 图标系统、分屏原生拖拽手柄、本机字体选择器、元素型 Tooltip 与 Toast 点击穿透；0.1.7 修复浮层菜单悬停高亮与终端 DOM 拼写方向键投递并重做官网首页 Hero；0.1.8 修复终端鼠标拖拽选区冻结（`PaneView` 新增 `dragMoved`/`touchDragging`/`pageOrigin` 与统一 `finishSelection()`，`onPressUp` 仅收尾无位移点击，真实释放由 `onMouseUp`/`onTouchEnd`/`onTouchCancel` 收尾），并更新关于页更新状态文案。

## 本地验证（0.1.8）

- `nsh check`：**通过，0 error、0 warning**（退出码 0）。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test`（`ext/nori-native`）：**64 passed，0 failed，1 ignored**（退出码 0）。0.1.8 新增 `paths::tests::msix_mode_resolves_physical_localcache_paths` 与 `updater::tests::msix_file_uri_encodes_local_paths`。
- `nsh test App.test.tsx --reporter default`：**16 passed，0 failed**（3m 6s，本机走 pipe-fallback）。本轮新增回归用例：
  - 终端跨行拖拽选区：PowerShell 输出 45 行 `ROWxx-ABC…` 后从终端面板真实拖拽，校验选区包含至少 3 行完整的 36 字符行内容（修复前拖拽会被 press-up 提前冻结），随后按 `Escape` 清空选区。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**6 tests passed，0 failed**，重新生成 12 张真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`）。人工检查 01/09：首屏显示 `Nori 0.1.8`、自检文案 `64 项 Rust 单元测试 · 16 项 Native 端到端测试`，关于页显示 `版本 0.1.8 · build 1` 与 `nori-native 0.1.8 (NSH 0.12.0 native win32 Direct2D/DirectWrite)`，状态栏显示 `v0.1.8`。官网 7 张截图与 `og-image.png` 已同步并 SHA-256 逐一比对字节一致：`01-hero-dark.png` / `og-image.png` `fec92739e85921bcbd595f07261af6ffb96f3a1866fff04e849f096e2209f976`，`02-splits-tabs.png` `ae9fde79fbe0056dc2ef0deb2e17204c275d489a54b13e33c002ddf74d7ec9c8`，`05-paste-confirm.png` `113349d8d1b51edfdac34aa92e8d26d1d1fca0d9e4b12b5ab9eec023c8b13e65`，`07-command-palette.png` `57fd3836a9f7e1644c96c848872b11f9098dffe718ffdbe23fed53684b73005c`，`08-settings-light.png` `ce9d6c9abf92cd61622da95864f1590c9a6efc43b5fa87cdef4568da0541c8fe`，`10-narrow-700x500.png` `5c51c905f1999eaa26aa68a1934c2dd7b49e10716124d4097cd8196dc3427a49`，`12-font-picker.png` `27a3624df21644eee793965aa8962d7974e805655ee45d5fabd04ef421940521`。
- 中文优先文档与 Release 模板：`README.md`、`STATUS.md`、`docs/ARCHITECTURE.md`、`docs/DECISIONS.md`、`CHANGELOG.md` 均以中文为主，`*.en.md` 为英文次要版；新增 ADR-030 记录选区状态机与坐标统一、MSIX 进程内自更新与物理 `LocalCache` 路径方案；`node scripts/make-release-notes.mjs --version=0.1.8 --tag=v0.1.8` 生成中文优先 Release Notes（9,658 字符 / UTF-8 12,925 字节），输出 `dist/release-notes.md`。
- 官网构建与离线链接检查：`npm run build` 通过；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、974 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过；中文首页含「下载 Nori 0.1.8」，英文首页含「Download Nori 0.1.8」。
- 本机三包构建（`scripts/build-windows.ps1 -Version 0.1.8 -Build 1`）成功，本地产出 SHA-256（CI 重新构建哈希会不同）：

  | 文件 | 字节数 | SHA-256 |
  | --- | ---: | --- |
  | `Nori-0.1.8-setup.exe` | 12,447,812 | `c217a56bb2603f2aba37c1b178a03ce5eae1fd2de11b36218e0bf82440dc8233` |
  | `Nori-0.1.8-windows-x86_64.zip` | 14,614,034 | `2c79a572f39ad492fbcc66a889b173083b530bdf24858275532dc61cec958ac8` |
  | `Nori-0.1.8-windows-x86_64.msix` | 33,795,820 | `1916b8de4ba64a9230f80c71a8a3ac9511f34d8428b165002a98e70bc2b71596` |
  | `Nori.cer` | 969 | `7f2c25a14e2def57e5af435c461bfacecd84005c6f94c2e67e2bbcb6c1a508f1` |

- `scripts/verify-local-packages.ps1 -Version 0.1.8`：**`PACKAGE_CHECKS=6 FAILED=0`**，退出码 0。
  1. Inno `/VERYSILENT` 免 UAC 每用户安装：开始菜单、HKCU 右键菜单、可选桌面快捷方式均符合预期；
  2. 标准模式（`portable=False`）：配置位于漫游 `Nori`、日志位于本地 `Nori\logs`、版本 `0.1.8`；
  3. `/VERYSILENT` 卸载干净：程序、开始菜单、卸载项与 HKCU 右键菜单均移除；
  4. 绿色便携包（`portable.flag`）：`dataDir` 严格为 `<exe-dir>\data`，零 `%APPDATA%` 写入，退出后残留进程 0；
  5. MSIX 解包：`Name=io.github.tiramission.nori`、`Publisher=CN=Nori`、`Version=0.1.8.0`，存在 `Nori.exe` 与清单引用的图标资源（共 83 项图像资源）；
  6. MSIX 自签名校验：`Get-AuthenticodeSignature` 指纹匹配 `496C979AA52EFE7804B83E9EDCFF459978F77774`（`CN=Nori`）；`signtool` 仅报自签名根不受信任（预期）；**未向任何 Windows 信任存储导入证书，未在本机执行 `Add-AppxPackage`**。测试后复查 HKCU 卸载项、开始菜单 `Nori` 文件夹、桌面 `Nori.lnk` 与 `Nori` 进程均为 0 残留。
- `scripts/test-update-e2e.ps1 -Version010 0.1.7 -Version011 0.1.8`：**`TOTAL=5 FAILED=0`（5/5 场景通过，退出码 0）**（脚本内场景槽位名沿用历史命名 `portable-0.1.0-to-0.1.1` 等，实际参与测试的二进制版本为 `0.1.7` 与 `0.1.8`）：正向 `0.1.7 → 0.1.8` 更新并完整保留 `portable.flag` 与 `data/` 且旧进程退出；篡改 zip 被 SHA-256 拒绝（旧进程存活、exe 未变）；伪造 Ed25519 签名被拒绝并提示所有更新源失败（旧进程存活、exe 未变）；模拟复制失败自动回滚恢复 `0.1.7` 且数据保留；主源 404 回退镜像成功更新到 `0.1.8`。
- MSIX 自更新与配置路径边界：遵循本机约束不导入证书、不执行 `Add-AppxPackage`，因此 MSIX 渠道的真实“安装 → 应用内自更新 → 自动重启”与 MSIX 进程内记事本打开 `config.json` 未能在本机端到端执行；由 Windows 官方非商店 MSIX 自更新部署 API 契约、Rust 单测（物理路径映射/便携优先/`file:///` URI 编码）与三包结构及清单签名校验覆盖。

## 推送与发布验收

0.1.8 的提交 SHA、annotated tag `v0.1.8` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 10 个线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.1.8.md` 与 `online-v0.1.8-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 `v0.1.0`–`v0.1.7` tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- 窗口不透明度固定 100%：NSH 0.12.0 Win32 宿主不支持整窗 Alpha 透明度配置，设置页如实说明而不提供无效滑块。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`（行式 PowerShell、cooked prompt 回显、受限的 PSReadLine 快捷键与依赖控制台句柄的 Win32 TUI）。健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证真实 ConPTY 测试与 `App.test.tsx`。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

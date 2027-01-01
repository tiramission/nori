# Nori 项目状态

最近更新：2027-01-01

本文件记录 **Nori 0.2.0** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑：v0.2.0 终端兼容性与输入质量（已发布）

- 通过 GitHub Issue、Milestone、分支与 PR 推进：#3–#9、#2、#25 与发布 issue #30；跟踪 issue 为 #18（`v0.2.0` milestone）。
- **P0 终端协议与输入质量**：OSC 133 语义提示符与退出码/提示符跳转（#3）；OSC 8 超链接悬停提示与 `Ctrl+单击` 确认打开（#4）；DEC 1004 焦点上报与 DEC 2026 同步输出（#5）；`boxdraw.rs` 框线/块元素矢量几何绘制（#6）；Auto 编码 512 字节滑窗评分（#7）；NSH `windowControl` 窗口按钮、Windows 11 Snap Layouts、全屏隐藏标题栏/状态栏与退出按钮（#8）；OSC 52 剪贴板写入策略与设置开关（#9）。决策见 ADR-035。
- **文档与流程**：引入 issue/PR 管理流程（#2）；中英文 CHANGELOG、README、ADR-035、官网安装/特性/FAQ/配置/开发/路线图指南同步。
- **CI 流水线（#25）**：拆分并行 `windows-nsh-check` 与 `windows-nsh-test`，保留必需检查上下文；`changes` 改用 `dorny/paths-filter@v4`，Rust 工具链改用 `dtolnay/rust-toolchain@stable`，缓存 key 使用 `hashFiles`；新增 `.github/actions/normalize-source-mtimes` 统一归一化受跟踪源文件 mtime；NSH check/test/runner 缓存升级为 v3（保留 v2/v1 回退），`release-cache.yml` 触发路径覆盖 `ext/nori-native/**`、`nsh.json`、`nsh.lock`、`.github/actions/**`。精确命中缓存的 CI 约 4m54s，`nsh check` 的 Rust `cargo check` 冷编译与单个 `App.test.tsx` 测试套件是剩余主要耗时。决策见 ADR-036。

## 本地验证（0.2.0）

- `nsh check`：通过（0 error、0 warning，退出码 0）；`nsh build`：通过（退出码 0）。
- `cargo fmt --all -- --check`：通过（退出码 0）。
- `cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings`：通过，0 warning（退出码 0）。
- `cargo test --manifest-path ext/nori-native/Cargo.toml --lib`：**86 passed / 0 failed / 1 ignored**（退出码 0）。
- `nsh test App.test.tsx --headless --reporter default`：**17 passed / 0 failed**（4m 23s，本机 pipe-fallback；功能分支验证记录，PR CI 在 `windows-latest` 真实 ConPTY 下再次验证）。
- `nsh test NativeShot.test.tsx --target windows --headless --reporter default`：**6 tests passed / 0 failed**（首次 4m 22s，含重建开发宿主 2m 50s；更新自检计数后复跑 1m 17s），重新生成 12 张带 `Nori 0.2.0`、`86 项 Rust 单元测试 · 17 项 Native 端到端测试` 自检文案的真实 Direct2D 截图（`docs/screenshots/01-hero-dark.png` … `12-font-picker.png`）；其中 `10`/`11`/`12` 在独立 fresh app 进程按目标初始视口生成（规避 NSH headless `setViewport` 后 DOM/surface 呈现不刷新的限制）。
- 官网 7 张截图与 `og-image.png` 已同步并逐一 SHA-256 比对字节一致：`01-hero-dark.png` / `og-image.png` `9222259b5eba4d84021fed1db43bfd49ec2a67fe491149c6b54c8239b401487c`，`02-splits-tabs.png` `ed9a5c7671d0db74f63f4bddeee0bc5801203ccd5fa0beda39dbdb053aa824ec`，`05-paste-confirm.png` `f2669b64199ec0e2a5f07d255ea017dbb1f6cf35abe0ea2496a3224064982906`，`07-command-palette.png` `b359672b63d0136bcd7fe8995a25cf42ea96582ca03151c5973909addf0a4ec8`，`08-settings-light.png` `16e9c40d3c55a1d315ac9db98e79f3177f0c0d14c3e84dbf792f966cf5a401c8`，`10-narrow-700x500.png` `E0AD9EA54995D7EE5BC0E3CF43A8A1F35D1CE77A19204054E3774BD4E637D97B`，`12-font-picker.png` `4AF16660E4D97ABFA3A86EB3518397C2F9C5166ED4C4FDD761D4FBE80FFB9375`。
- 官网构建与离线链接检查：`npm run build` 通过（12.09s）；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、986 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过。
- `node scripts/make-release-notes.mjs --version=0.2.0 --tag=v0.2.0`：生成中文优先 Release Notes（英文摘要折叠在 `<details>` 中），输出 `dist/release-notes.md`。
- 版本号在本次发布 PR 统一更新：`nsh.json`、`ext/nori-native/Cargo.toml`、`ext/nori-native/Cargo.lock`、`nsh.lock`、`website/package.json`、`src/store.ts` 与截图 fixture 均为 `0.2.0`。
- 手工检查项（清单见 ADR-035，受本机 headless 环境限制未能自动驱动）：Windows 11 真机悬停最大化按钮确认 Snap Layouts 弹层、全屏下 `Esc` / 右上角按钮退出、OSC 8 超链接确认框与危险协议拒绝。Snap Layouts 平台控件映射、全屏隐藏/恢复与按钮行为由自动化测试覆盖。

## 推送与发布验收

0.2.0 的提交 SHA、annotated tag `v0.2.0` 指向、main CI（含云端真实 ConPTY）/ Release / Pages 工作流 run ID、正式 Release 全部线上资产哈希、`latest.json(.sig)` 主源与 Pages 镜像同步比对以及完整线上自动验收逐项结果，在发布后完整记录于仓库外证据文件 `C:\dev\nori-local-verification-evidence\VERIFICATION-0.2.0.md` 与 `online-v0.2.0-all-verifications.json`。不在打 tag 后向 `main` 追加文档提交，以保证 `main`、tag 目标与通过 CI 的提交严格为同一提交。历史 tag 与 Release 不做任何改动。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明在 `CurrentUser\TrustedPeople` 导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- MSIX 0.1.9 自更新缺陷：`0.1.9` 在自更新时把 `fs::canonicalize()` 返回的 `\\?\` 扩展长度路径编码成非法的 `file://%3F/...`，导致下载与校验通过后仍报 `HRESULT 0x80070057`；`0.1.11` 已修复。若仍在使用 MSIX 0.1.9，请手动安装一次 `0.2.0`（安装包或 MSIX）后再使用应用内自更新。
- 窗口背景材质：NSH 0.12.0 的 Win32 宿主不提供整窗数值 Alpha（0–100% 不透明度）接口；可用的系统级能力是创建期 `transparent` 与可运行时切换的 `backdrop`（Win11 build 22621+ 映射 DWM Mica / Mica Alt / Acrylic）。Nori 在设置页提供“窗口背景材质”三选（实色 / Mica / Mica Alt），旧系统自动回退实色；材质全局生效于包括终端正文在内的整个窗口，设置卡片、菜单、命令面板与弹窗保持实色；切换采用两阶段过渡避免闪烁。`windowOpacity` 仅为兼容旧 `config.json` 保留。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），因此本地 CLI 测试走 `pipe-fallback`；健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证。截图 `04-cjk-input.png` 展示内置 IME 组合预览条与光标锚定（由测试桥程序化生成，未驱动全局输入法）。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

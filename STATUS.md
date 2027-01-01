# Nori 项目状态

最近更新：2027-01-01

本文件记录 **Nori 0.2.x** 的里程碑进展与可复核的验收证据（仓库 `tiramission/nori`，App ID `io.github.tiramission.nori`，官网 `https://tiramission.github.io/nori/`，简体中文优先、英文位于 `/nori/en/`，本地开发路径 `C:\dev\nori`）。

> 中文为主版本；英文次要版见 [STATUS.en.md](STATUS.en.md)。

## 里程碑：v0.2.1 多窗口与工作区（已发布）

- 通过 GitHub Issue、分支与 PR 推进：#10–#13，跟踪 issue #19，PR #33（已 squash 合并）；发布 tag `v0.2.1`，Release 已发布。
- **#10 多窗口与 session v2**：`src/store.ts` 改为按窗口隔离的 `Workspace`，session v2 自动迁移 v1 shell session；窗口配额 `maxWindows`（默认 8，范围 2–12，可在「设置 → 窗口与工作区」调整）；`nsh.json` 声明 `capabilities.windows { kinds: ["normal", "panel"], max: 12 }`。
- **#11 标签拖拽、移出与配额**：标签原生拖拽排序、拖到标签栏外移出为新窗口、跨窗口移动、关闭确认遵循配额；原生 DnD 与 `tab-drop-indicator` 反馈。
- **#12 工作区模板**：命名工作区模板（`workspaceTemplates`），可保存当前布局并按模板新建工作区；配置经 Rust `sanitize()` 校验。
- **#13 MSIX 真实自更新 E2E**：`ext/nori-native/src/updater.rs` 增加有界轮询部署等待（150ms，`NORI_UPDATE_APPLY_TIMEOUT_MS` 默认 120s，钳制 5–600s）与 `e2e-update.json` 文件钩子；新增 `scripts/test-msix-update-e2e.ps1` 与 `.github/workflows/msix-update-e2e.yml`，在 tag 推送或手动触发时于 `windows-latest` 管理员 runner 上执行「安装旧 MSIX → 应用内自更新 → 自动重启」，并覆盖无效 MSIX 必须上报错误而非卡在 applying 的负例；结果作为 artifact 上传。决策见 ADR-037。

## 里程碑：v0.2.2 IME 与 Quake 下拉终端（已发布）

- 通过 GitHub Issue、分支与 PR 推进：#14–#15，跟踪 issue #20，PR #34（已 squash 合并）；发布 tag `v0.2.2`。
- **#14 IME 候选框锚点**：仅当前标签页焦点窗格计算并上报 IME 光标锚点，焦点切换、光标行列、字体/字号/行高、全屏与 `onLayout` 变化均重新测量，锚点计入终端内边距与单元格尺寸；Rust 原生层按 `GetForegroundWindow()` 匹配当前进程 PID 的顶层窗口，用 `GetDpiForWindow` + `scale_ime_rect` 换算物理像素后调用 `ImmSetCompositionWindow` / `ImmSetCandidateWindow`；`imePositionsJson` 返回 `found/hwnd/himcOk/anchor` 诊断字段。支持边界与手工验收清单见 `docs/IME.md`。
- **#15 Quake 下拉终端（默认关闭）**：设置 → 窗口与工作区提供开关（`quakeEnabled`）、全局热键（`quakeHotkey`，默认 Ctrl+反引号）、高度比例（`quakeHeightPercent`，默认 45，25–90）、铺满宽度（`quakeFullWidth`）、失焦自动隐藏（`quakeHideOnBlur`），显示全局热键注册状态徽标与测试按钮；通过 NSH `Window.open` 创建 `kind: "panel"` 无边框面板，按聚焦窗口所在显示器 `visibleBounds` 定位（满宽贴顶或 70% 宽居中），不占普通工作区与 `maxWindows` 配额；`GlobalShortcut` 状态机覆盖 `off / registering / registered / failed / unsupported`，带 2.5s 注册超时与清理。决策见 ADR-038。

## 里程碑：v0.2.3 条件项调研（Sixel/Kitty 与连字）

- 通过 GitHub Issue 与 PR 推进：#16、#17，跟踪 issue #21；ADRs 见 ADR-039。
- **#16 Sixel / Kitty 图形（后移 0.3.x）**：审查 NSH 0.12.0 源码确认 `Painter::draw_image/draw_image_part` 只接受 URI，`CanvasImage { uri }` 无像素缓冲或纹理句柄；Windows 后端通过异步解码位图并 `DrawBitmap`，没有同步 RGBA 上传或可失效纹理接口；`vt.rs` 对 DCS/APC 载荷直接丢弃，网格没有图像占位模型。以每帧重编码 PNG/data URI 模拟在延迟、内存、滚动裁剪与 DPI 同步上不可接受。证据与 0.3.x 前置条件见 `docs/spike/16-sixel-kitty-painter-texture.md`。
- **#17 连字与固定字符网格（0.2.x 不启用，后移 0.3.x）**：`scripts/spike/ligature-probe.tsx` 在真实 Canvas 实测 Consolas / Cascadia Code / Cascadia Mono（14px）：单格 7.7px，`==` 15.4、`===` 23.1、`->` 15.4、`==>` 23.1、`!=` 15.4、`&&` 15.4、`:::` 23.1，所有样本宽度比 1.0000；NSH Canvas 字体 API 无 `font-feature-settings` / `liga` / `calt` 开关，`surface.rs` 固定按 `start * cell_w` 定位 run，光标/选区/搜索/IME 全部基于格坐标。测量数据、备选方案与 0.3.x 前置条件见 `docs/spike/17-ligatures-grid-alignment.md`。
- **不交付半成品**：不修改 VT 解析器与终端绘制路径，不新增受限实验开关。

## 本地验证（0.2.1–0.2.3）

- Rust（`ext/nori-native`）：`cargo test --lib` **89 passed / 0 failed / 1 ignored**；`cargo fmt --all -- --check` 通过；`cargo clippy --all-targets -- -D warnings` 通过（0 warning）。
- `nsh check --format json`：`ok=true`、`errors=0`、`warnings=0`。
- `nsh test App.test.tsx --headless`：**17 passed**；`WorkspaceFeatures.test.tsx`：**3 passed**；`DesktopFeatures.test.tsx --target windows --headless`：**3 passed**（次级窗口/跨窗口移标签、Quake 面板、v2 多窗口恢复与关闭隔离）。
- 探针 `scripts/spike/ligature-probe.test.tsx`：在真实 Windows target 通过并输出实测 JSON（约 3m7s）。
- 截图：`NativeShot.test.tsx --target windows --headless` 结果见下方发布验收记录；官网截图与 `og-image.png` 同步后做 SHA-256 比对。
- 官网：`npm --prefix website run build` 通过（8.47s）；`node scripts/check-links.mjs` 通过 — **24 个 HTML 页面、992 个 href/src 属性（553 个内部目标）**，canonical/hreflang/资源/锚点与版本一致性全部通过。
- 版本号在发布 PR 统一更新为 `0.2.3`：`nsh.json`、`ext/nori-native/Cargo.toml`、`ext/nori-native/Cargo.lock`、`nsh.lock`、`website/package.json`、`website/package-lock.json`、`src/store.ts`、`scripts/verify-local-packages.ps1` 与截图 fixtures。

## CI 与发布验收

- PR CI：#33（v0.2.1，run 53106506607）与 #34（v0.2.2，run 53107482139）全部检查通过（`windows-rust`、`windows-nsh-check`、`windows-nsh-test` 与聚合 `windows-nsh`）。
- Release：tag `v0.2.1` 触发的 Release 工作流（run 53107187644）成功，`gh release view v0.2.1` 确认已发布且 10 个资产齐全（`latest.json`、`latest.json.sig`、`Nori-0.2.1-setup.exe`、`Nori-0.2.1-windows-x86_64.msix`、`Nori-0.2.1-windows-x86_64.zip`、`Nori-portable.zip`、`Nori-setup.exe`、`Nori.cer`、`Nori.msix`、`SHA256SUMS.txt`）；tag `v0.2.2` 的 Release 工作流（run 53108140840）同样成功，`gh release view v0.2.2` 确认已发布且 10 个资产齐全。历史 tag 与 Release 不做任何改写。
- **MSIX 真实 E2E 边界（如实披露）**：`scripts/test-msix-update-e2e.ps1` 需要管理员会话（Windows App Installer 只信任 `LocalMachine\TrustedPeople` 中的证书，脚本会显式检查管理员权限、仅导入临时测试证书并在 finally 中清理）；本机非管理员会话无法完成真实 `Add-AppxPackage` 信任步骤（本地尝试只留下 `0x800B0109` 失败记录，不作为通过证据）。真实 E2E 由 tag 触发的 `msix-update-e2e.yml` 在 `windows-latest` 管理员 runner 上执行并上传结果 artifact；发布说明如实标注本机未完成真实安装验收。
- 手工验收边界沿用 0.2.2：真实微软拼音 `WM_IME_COMPOSITION` 与候选框视觉位置、多显示器与真实键盘热键冲突、失焦隐藏桌面交互无法由无人值守自动化替代人工点击，清单见 `docs/IME.md` 与 ADR-038，不声称已自动验证。

## 已知限制（如实记录）

- 未购买商业 EV/OV 代码签名证书：Inno 安装包与绿色便携 `.exe` 首次运行可能出现 Windows SmartScreen 提示；MSIX 侧载需用户自行按说明导入随附 `Nori.cer`。Nori 自身绝不修改证书信任库。
- MSIX 0.1.9 自更新缺陷：`0.1.9` 在自更新时把 `fs::canonicalize()` 返回的 `\\?\` 扩展长度路径编码成非法的 `file://%3F/...`，导致下载与校验通过后仍报 `HRESULT 0x80070057`；`0.1.11` 已修复。若仍在使用 MSIX 0.1.9，请手动安装一次新版本后再使用应用内自更新。
- 窗口背景材质：NSH 0.12.0 的 Win32 宿主不提供整窗数值 Alpha（0–100% 不透明度）接口；可用的系统级能力是创建期 `transparent` 与可运行时切换的 `backdrop`（Win11 build 22621+ 映射 DWM Mica / Mica Alt / Acrylic）。材质全局生效于包括终端正文在内的整个窗口，设置卡片、菜单、命令面板与弹窗保持实色；切换采用两阶段过渡避免闪烁。`windowOpacity` 仅为兼容旧 `config.json` 保留。
- 本机开发环境的 `condrv` 不可用（`CreatePseudoConsole` 返回 `0x80070006`），本地 CLI 测试走 `pipe-fallback`；健康的 Windows 默认使用真实 ConPTY，并由云端 CI 在 `windows-latest` 以 `NORI_REQUIRE_REAL_CONPTY=1` 验证。
- 旧 `/nori/zh/` 书签会跳转到 `/nori/`；旧 `/nori/zh/guide/*.html` 深层链接不做逐页重定向（见 ADR-023）。

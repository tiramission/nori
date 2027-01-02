# 为 Nori 做贡献

> 中文为主版本；英文版见 [CONTRIBUTING.en.md](CONTRIBUTING.en.md)。

感谢你关注 Nori！Nori 是一个独立的开源 Windows 原生终端，构建在 **NSH 0.12.0（仅 Native Win32 + Direct2D/DirectWrite）** 之上，采用 **TSX** 工作台外壳与 **Rust `nshm` 核心**（`ext/nori-native`）。

## 基本原则

1. **仅 Native 后端**：保持 NSH Native 后端（Windows 上 `nsh dev` / `nsh run` / `nsh test`，`nsh package --target windows`）。**不要**添加或使用 `gpui`、`tui`、`web` 目标，不要使用 React/React-DOM API（`useState`、`useEffect`）或逐单元格 DOM 树。TSX 使用 NSH signals（`signal`、`computed`、`effect`、`mount`），`<View>` 内文本必须包在 `<Text>` 中；`Button` 等基础控件从 `"nsh/base"` 导入；列表渲染用 `<Each>`，不要写 React 风格的 `key=`。
2. **依赖干净**：所有依赖必须来自 crates.io、公开 Git 源、NSH 官方发布产物或本仓库源码。绝不提交私有预编译 `.lib`/`.dll`、`*.secret`、`*.pfx`、`*.cer` 或本机绝对路径。
3. **性能边界**：绝不跨 JS 桥传递逐字符/逐单元格状态。ConPTY I/O、VT 解析、网格/回滚与帧生成属于 Rust。
4. **零 UAC、不动全局设置**：只做每用户安装（`HKCU`、`%LOCALAPPDATA%\Programs\Nori`）；脚本或产品代码绝不修改机器 PATH 或系统受信任根证书库。
5. **中文优先**：面向用户的界面文案、错误提示、文档与 Release Notes 以中文为主；新增或修改的文档先更新中文主版本，再同步对应 `*.en.md` 英文次要版本，保持链接与版本号一致。

## 本地环境（Windows）

- Windows 10 (1809+) 或 Windows 11 x64。
- Rust 稳定版 MSVC 工具链（`stable-x86_64-pc-windows-msvc`），含 `rustfmt` 与 `clippy`。
- Visual Studio 2022 Build Tools（MSVC + Windows 10/11 SDK，提供 `makeappx.exe` 与 `signtool.exe`）。
- NSH CLI **0.12.0**（`7b4d3a7`）并安装 `windows-linker` 组件（CI 辅助脚本：`scripts/install-nsh.ps1`，仅供干净 runner/VM 使用；已有 NSH 的机器不要覆盖安装）。
- Inno Setup 6（可选，构建安装版时需要 `ISCC.exe`）。
- Node.js 22+（用于 `scripts/*.mjs` 与 `website/`）。
- 可通过 `LIBCLANG_PATH` 找到 `libclang.dll`（部分 Rust `-sys` crate 需要）。

## 短路径与构建纪律

NSH 会把原生 Rust runner 编译到较深的 `target\debug\build\...` 目录。请把仓库放在较短根路径（如 `C:\dev\nori`，CI 用 `C:\mt`）以避免 Windows 32,767 字符命令行上限。

同一工作副本中**绝不并发运行多个 `cargo` / `nsh` 构建**——它们会在目标目录锁上串行，看起来像卡死。仅做 Rust 工作时可使用 `ext/nori-native` 独立的 Cargo 目标目录。

## 常用命令

在仓库根目录（PowerShell 7）运行：

```powershell
# 快速纯 Rust 循环（VT、编码、网格、配置、路径、更新器、分屏树、键盘、调色板）
$env:APPDATA = "C:\dev\nori-cargo-test-appdata"   # 可选隔离
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml -- --check

# 类型检查与原生构建
$env:NSH_RUSTC_CACHE = "0"   # 避免 Windows 上过长的 -L 包装路径
nsh check
nsh build

# 无头 UI + PTY 集成测试（不要加 --target windows）
$env:APPDATA = "C:\dev\nori-test-appdata"
nsh test App.test.tsx --headless --reporter default

# 重新生成 14 张真实 Direct2D 截图
nsh test NativeShot.test.tsx --target windows --headless --reporter default

# 严格 ConPTY 单测冒烟（回退到管道即失败）
$env:NORI_REQUIRE_REAL_CONPTY = "1"
cargo test --manifest-path ext/nori-native/Cargo.toml --lib conpty_
```

## 打包与发布脚本

- `scripts/build-windows.ps1 -Version 0.1.4 -Build 1 -OutDir dist/windows [-PfxPath ... -CerPath ... -MsixPassword ...]`：构建绿色 `.zip`（含 `portable.flag`）、定制 Inno `.iss` + `setup.exe`、MSIX 与 `SHA256SUMS.txt`。
- `scripts/new-dev-cert.ps1`：生成本地自签名 MSIX 代码签名证书（保存在仓库外；绝不导入受信任根）。
- `scripts/make-manifest.mjs`：使用 Node 内置 `crypto` 以 Ed25519 签名 `latest.json` 并写 `latest.json.sig`。
- `scripts/make-release-notes.mjs`：从 `CHANGELOG.md` 与 `CHANGELOG.en.md` 生成中文优先的 Release Notes（英文摘要折叠在 `<details>` 中）。
- `scripts/test-update-e2e.ps1`：在 `http://127.0.0.1` 上运行 5 个本地自更新场景（成功升级并保留 `data/`、篡改 zip 拒绝、伪造签名拒绝、模拟复制失败回滚、主源失败回退镜像）。
- `scripts/verify-local-packages.ps1`：验证本地三包（便携隔离、Inno 静默安装/卸载与注册表清理、MSIX 身份）。
- `website/`：中文优先 VitePress 官网与首页（在 `website/` 内 `npm run build`，回到根目录运行 `node scripts/check-links.mjs`）。
- `scripts/check-links.mjs`：离线检查页面、canonical/hreflang、版本一致性、资产与死链，构建官网后必须通过。

## Issue 与 PR 管理（0.2.x 起）

从 0.2.x 开始，所有功能、修复、调研和发布准备都先用 issue 跟踪，再由分支与 Pull Request 合入 `main`，不直接向 `main` 推送功能提交。

- **里程碑**：`v0.2.0`（终端兼容性与输入质量）、`v0.2.1`（工作区、多窗口与更新验证）、`v0.2.2`（输入细节与 Quake）、`v0.2.3`（Sixel/Kitty 与连字条件项）、`v0.2.4`（Quake 与全局材质修复、托盘单实例、更新说明 Markdown）、`v0.2.5`（圆角框线字符中心线修复）、`v0.2.6`（Quake 收起竞态/标题栏/托盘 PNG/视图级背景模糊/关闭到托盘）、`v0.2.7`（Quake 始终合成修复材质永久失效 + 终端背景遮罩）、`v0.3.0`（主题热加载 + 工作区侧栏 + 回滚快照导出 + 系统 OpenSSH Phase 1）、`v0.3.1`（`Ctrl+=` 字号缩放与字号变化后网格重排修复）、`v0.4.0`（状态栏快捷设置 + 显式 PowerShell 提示符集成 + 官网重设计与实机截图刷新）、`v0.4.1`（标题栏纯图标按钮 + 208px 单行侧栏降噪 + 14 张实机截图刷新）、`v0.4.2`（侧栏开关移至标题栏最左侧 + 实机截图示例会话重设计 + PopupMenu 打开无预选中）、`v0.4.3`（PowerShell 提示符集成修复：PSReadLine 提示符渲染、完整输入与退出码、`Restricted` 策略加载）、`v0.4.4`（MSIX 渠道 Windows 11 新式文件夹右键菜单：独立 COM 扩展、打包注入与身份校验、MSIX 下禁用 HKCU 注册表通道）。每个里程碑有 `[Tracking]` issue 汇总范围与发布出口。
- **标签**：优先级 `p0` / `p1` / `p2`，领域 `terminal` / `workspace` / `input` / `ci` / `docs` / `security`，类型沿用 `bug` / `enhancement` / `documentation`，调研加 `spike`。新 issue 请从模板创建并挂到对应里程碑。
- **分支命名**：`feat/<issue或主题>`、`fix/<issue或主题>`、`docs/<主题>`、`chore/<主题>`；一个分支只做一件事，必要时在分支内小步提交。
- **提交 PR**：PR 模板必须填写概述、`Closes #N`（或 `Refs #N`）与验证结果；需要关闭的 issue 在 PR 合并后自动关闭。PR 通过 `windows-rust` 与 `windows-nsh` 两个必需状态检查后合并，合并后自动删除 head branch。
- **版本与发布**：版本号（`nsh.json`、`Cargo.toml`、`website/package.json`）只在发布 PR 中统一更新；tag `vX.Y.Z` 触发 Release workflow。0.2.x 的功能 PR 不修改已发布 tag/Release。推送 tag 前，先等待发布提交在 `main` 上的 `CI`（`windows-nsh-check` / `windows-nsh-test`）与 `Release runner cache` 成功完成，使 tag Release 精确命中最新的 v3 缓存；若预热尚未完成，Release 会回退重建，产物一致但耗时会增加。

## 提交 Pull Request

- 保持改动聚焦并有测试。更新 `CHANGELOG.md`（新版本节或 `Unreleased`）并同步 `CHANGELOG.en.md`。
- 提交前确保 `cargo fmt --check`、`cargo clippy -- -D warnings`、`cargo test`、`nsh check`、`nsh build`、`nsh test App.test.tsx --headless`、官网 `npm run build` 与 `node scripts/check-links.mjs` 全部通过。
- 非显而易见的架构决策在 `docs/DECISIONS.md` 新增 ADR，并同步英文版 `docs/DECISIONS.en.md`。
- UI 改动必须重新运行 `NativeShot.test.tsx` 生成真实截图，并同步 `website/public/screenshots/` 与 `website/public/og-image.png`；禁止伪造或手工修图。
